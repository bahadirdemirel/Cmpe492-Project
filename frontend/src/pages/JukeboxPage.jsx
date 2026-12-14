import { hexlify, randomBytes, formatUnits } from 'ethers'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/auth-context.js'
import { GlobalPlayer } from '../components/GlobalPlayer.jsx'
import { PaidPlayer } from '../components/PaidPlayer.jsx'
import { RemoteUploadForm } from '../components/RemoteUploadForm.jsx'
import { WalletPanel } from '../components/WalletPanel.jsx'
import { RoundHistory } from '../components/RoundHistory.jsx'
import { VotingDelegation } from '../components/VotingDelegation.jsx'
import { describeError, useWallet } from '../web3/wallet-context.js'
import { CHAIN_ID, JUKECOIN_ADDRESS, PLAY_PRICE, VOTE_PRICE, UPLOAD_PRICE } from '../web3/config.js'
import { readSnapshot, transactionReceipt } from '../web3/jukebox.js'
import { actionEvent, executeAction, parseAction } from '../music/wallet-actions.js'

function storedAction(key) { try { return parseAction(localStorage.getItem(key)) } catch { return null } }
const short = value => value ? `${value.slice(0, 6)}…${value.slice(-4)}` : 'Not linked'

export default function JukeboxPage({ sharedPlaylist = null }) {
  const { user, logout, authedRequest } = useAuth()
  const wallet = useWallet()
  const [tab, setTab] = useState(sharedPlaylist ? 'shared' : 'library')
  const [representedOwner, setRepresentedOwner] = useState('')
  const [songs, setSongs] = useState([])
  const [profile, setProfile] = useState({ uploads: [], playlists: [] })
  const [snapshot, setSnapshot] = useState(null)
  const [personal, setPersonal] = useState(null)
  const [query, setQuery] = useState('')
  const [playlistId, setPlaylistId] = useState('')
  const [playlistTitle, setPlaylistTitle] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [recoveryHash, setRecoveryHash] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [liveError, setLiveError] = useState('')
  const [message, setMessage] = useState('')
  const [now, setNow] = useState(() => performance.now())
  const actionLock = useRef(false), liveLock = useRef(false)
  const key = `jukebox.wallet-action.${user.id}.${CHAIN_ID}.${JUKECOIN_ADDRESS.toLowerCase()}`
  const [pending, setPending] = useState(() => storedAction(key))
  const pendingRef = useRef(pending)
  const playlists = profile.playlists

  const refreshData = useCallback(async () => {
    const [library, own] = await Promise.all([authedRequest('/library/'), authedRequest('/profile/')])
    setSongs(library); setProfile(own)
  }, [authedRequest])
  const refreshLive = useCallback(async () => {
    if (liveLock.current) return
    liveLock.current = true
    try { setSnapshot(await readSnapshot(user.wallet_address, representedOwner)); setLiveError('') }
    catch (err) { setLiveError(err.shortMessage || err.message) }
    finally { liveLock.current = false }
  }, [user.wallet_address, representedOwner])
  useEffect(() => {
    const start = setTimeout(() => { refreshData().catch(err => setError(err.message)); void refreshLive() }, 0)
    const timer = setInterval(() => { void refreshLive() }, 2500)
    const clock = setInterval(() => setNow(performance.now()), 1000)
    return () => { clearTimeout(start); clearInterval(timer); clearInterval(clock) }
  }, [refreshData, refreshLive])

  async function run(action) {
    if (actionLock.current) return
    actionLock.current = true; setBusy(true); setError(''); setMessage('')
    try { await action() } catch (err) { setError(describeError(err)) }
    finally { actionLock.current = false; setBusy(false) }
  }
  function ensureWallet() {
    if (!wallet.ready) throw new Error('Connect MetaMask to the configured network.')
    if (!user.wallet_address || user.wallet_address.toLowerCase() !== wallet.account?.toLowerCase()) throw new Error('Link this account to the selected wallet, or switch to its linked wallet.')
  }
  function save(value) { pendingRef.current = value; setPending(value); localStorage.setItem(key, JSON.stringify(value)) }
  async function finish(action) {
    if (!action.hash) ensureWallet()
    await executeAction(action, { send: wallet.send, save, receipt: transactionReceipt, step: setMessage })
    pendingRef.current = null; setPending(null)
    try { localStorage.removeItem(key) } catch { /* A retained record can safely be checked again. */ }
    if (action.method === 'listen') setPersonal({ track: action.song, src: action.song.remote_url })
    setMessage(action.method === 'listen' ? 'Listen paid directly to the uploader.' : ['vote', 'voteFor'].includes(action.method) ? 'Paid votes recorded on-chain.' : action.method === 'setVotingDelegate' ? 'Voting mandate updated on-chain.' : 'Music URL registered on-chain.')
    await Promise.allSettled([refreshData(), refreshLive()])
  }
  async function start(method, args, title, song = null) {
    ensureWallet()
    if (pendingRef.current) throw new Error('Finish or clear the pending transaction first.')
    const action = { method, args, title, song, event: actionEvent(method), wallet: wallet.account.toLowerCase(), hash: null }
    save(action); await finish(action)
  }
  const canPay = wallet.ready && user.wallet_address?.toLowerCase() === wallet.account?.toLowerCase()
  const walletProblem = wallet.readError || (!wallet.hasWallet ? 'Open this demo in Chrome or Edge with MetaMask installed.'
    : !wallet.account ? 'Connect your wallet first.' : !wallet.onCorrectChain ? 'Switch MetaMask to the demo network.'
    : !user.wallet_address ? 'Link your wallet to this account first.'
    : user.wallet_address.toLowerCase() !== wallet.account.toLowerCase() ? `Select your linked wallet: ${user.wallet_address}`
    : !wallet.ready ? 'Waiting for the wallet balance and demo network to be verified.' : '')
  const activeSong = song => song.contract_address?.toLowerCase() === JUKECOIN_ADDRESS.toLowerCase() && song.chain_epoch === snapshot?.epoch
  const votes = Number(quantity)
  const validQuantity = Number.isInteger(votes) && votes >= 1 && votes <= 1000
  const represented = snapshot?.represented?.owner === representedOwner ? snapshot.represented : null
  const payerBalance = representedOwner ? represented?.balance : wallet.balance
  const canVote = canPay && validQuantity && payerBalance !== null && payerBalance !== undefined && payerBalance >= BigInt(validQuantity ? votes : 0) * VOTE_PRICE &&
    (!representedOwner || (represented?.delegate === wallet.account?.toLowerCase() && represented.remaining >= votes))
  function voteFor(song) {
    if (!validQuantity) throw new Error('Choose between 1 and 1000 votes.')
    if (!activeSong(song)) throw new Error('This track belongs to another deployment. Refresh the library.')
    if (!canVote) throw new Error('Check the paying wallet balance and the delegate’s remaining authorization.')
    if (representedOwner) return start('voteFor', [representedOwner, snapshot.rounds.current.id, song.onchain_id, votes], `${votes} delegated votes for ${song.title}`)
    return start('vote', [snapshot.rounds.current.id, song.onchain_id, votes], `${votes} votes for ${song.title}`)
  }
  function list(items, removeFrom = null) {
    return <ol className="track-list">{items.map(song => <li className="track" key={song.id}>
      <div className="track-info"><strong>{song.title}</strong><span className="muted">{song.artist || 'Unknown artist'} · {song.duration.toFixed(1)} sec · creator {short(song.uploader_address)}</span>
        {song.source_url && <a href={song.source_url} target="_blank" rel="noreferrer">Suno source ↗</a>}
      </div>
      <div className="track-actions">
        <button className="button" disabled={busy} aria-label={`Favorite ${song.title}`} onClick={() => run(async () => {
          await authedRequest(`/favorites/${song.id}/`, { method: song.is_favorite ? 'DELETE' : 'PUT' }); await refreshData()
        })}>{song.is_favorite ? '♥' : '♡'}</button>
        {removeFrom ? <button className="button" disabled={busy} onClick={() => run(async () => {
          await authedRequest(`/playlists/${removeFrom}/songs/${song.id}/`, { method: 'DELETE' }); await refreshData()
        })}>Remove</button> : <button className="button" disabled={busy || !playlistId} onClick={() => run(async () => {
          await authedRequest(`/playlists/${playlistId}/songs/${song.id}/`, { method: 'PUT' }); await refreshData(); setMessage('Added to playlist.')
        })} title={!playlistId ? 'Choose a target playlist above first.' : 'Add this track to your selected playlist.'}>+ Playlist</button>}
        <button className="button" disabled={busy || !canPay || !activeSong(song) || wallet.balance === null || wallet.balance < PLAY_PRICE}
          title={!canPay ? walletProblem : undefined}
          onClick={() => run(() => start('listen', [song.onchain_id, hexlify(randomBytes(32))], `Listen: ${song.title}`, song))}>Listen · 0.001 JUKE</button>
        <button className="button accent" disabled={busy || !canVote || !activeSong(song) || !snapshot?.rounds.current || song.duration > snapshot.windowSeconds}
          title={!canPay ? walletProblem : undefined}
          onClick={() => run(() => voteFor(song))}>{representedOwner ? 'Delegate vote' : 'Vote'} +{quantity || 1}</button>
      </div></li>)}</ol>
  }
  const filtered = songs.filter(song => `${song.title} ${song.artist}`.toLowerCase().includes(query.toLowerCase()))
  const current = snapshot?.rounds.current, previous = snapshot?.rounds.previous
  const chainNow = snapshot ? snapshot.serverEpoch + Math.max(0, now - snapshot.receivedAt) : 0
  const remaining = current ? Math.max(0, Math.ceil((Date.parse(current.ends_at) - chainNow) / 1000)) : 0
  const done = () => setPersonal(null)

  return <div className="dashboard"><header className="topbar"><p className="brand">Jukebox · Community Radio</p>
    <div className="topbar-user"><span>{user.username}</span><button className="button" onClick={logout}>Log out</button></div></header>
    <main className="library jukebox-main"><WalletPanel />
      <div className="notice">Individual listens pay 0.001 JUKE directly to the uploader. Each paid vote costs 0.001 JUKE from your wallet; you can buy multiple votes. Votes for tracks outside the time budget are refunded on-chain.</div>
      {error && <div className="form-error" role="alert">{error}<button className="button" disabled={busy} onClick={() => run(async () => { await refreshData(); await refreshLive() })}>Refresh data</button></div>}
      {message && <p className="field-success" role="status">{message}</p>}
      {liveError && <p className="field-error" role="alert">Blockchain updates: {liveError}</p>}
      {pending && <section className="panel"><h2>Pending: {pending.title}</h2>
        <p>{pending.hash ? 'The transaction was broadcast. Check its result without paying again.' : 'The action is prepared; no transaction hash is saved.'}</p>
        {pending.hash && <p className="transaction-hash">{pending.hash}</p>}
        <button className="button accent" disabled={busy} onClick={() => run(() => finish(pendingRef.current))}>{pending.hash ? 'Check transaction' : 'Continue wallet action'}</button>
        {!pending.hash && <button className="button" disabled={busy} onClick={() => { pendingRef.current = null; setPending(null); try { localStorage.removeItem(key) } catch { /* optional storage */ } }}>Clear unsigned action</button>}
        <form className="toolbar" onSubmit={event => { event.preventDefault(); run(async () => {
          if (!/^0x[0-9a-f]{64}$/i.test(recoveryHash)) throw new Error('Enter a valid transaction hash.')
          const value = { ...pending, hash: recoveryHash.toLowerCase() }; save(value); await finish(value); setRecoveryHash('')
        }) }}><input aria-label="Recovery transaction hash" placeholder="Recover the correct transaction hash" value={recoveryHash} onChange={event => setRecoveryHash(event.target.value)} /><button className="button" disabled={busy}>Recover transaction</button></form>
      </section>}
      <nav className="tabs" aria-label="Jukebox sections">{[...(sharedPlaylist ? ['shared'] : []), 'library', 'favorites', 'playlists', 'voting', 'history', 'upload', 'queue', 'profile'].map(name =>
        <button key={name} className={`button ${tab === name ? 'accent' : ''}`} onClick={() => setTab(name)} aria-current={tab === name ? 'page' : undefined}>{name[0].toUpperCase() + name.slice(1)}</button>)}</nav>
      {['shared', 'library', 'favorites', 'playlists', 'voting', 'profile'].includes(tab) && <div className="toolbar">
        <label>Votes per transaction<input aria-label="Votes per transaction" type="number" min="1" max="1000" step="1" value={quantity} onChange={event => setQuantity(event.target.value)} /></label>
        <span className="muted">Total: {validQuantity ? formatUnits(BigInt(votes) * VOTE_PRICE, 18) : '—'} JUKE. Votes support the next {snapshot ? snapshot.windowSeconds / 60 : 10}-minute slot.</span>
        {representedOwner && <p className="notice">Delegated voting · JUKE charged to {short(representedOwner)}. <button className="button" onClick={() => setRepresentedOwner('')}>Use my wallet</button></p>}
        {!canPay && <span className="field-error">Voting unavailable: {walletProblem}</span>}
        {!canVote && canPay && <span className="field-error">Choose a valid quantity within the wallet balance and any delegated cap.</span>}
      </div>}
      {tab === 'shared' && sharedPlaylist && <section><h1>{sharedPlaylist.title}</h1>
        <p className="notice">Shared by {sharedPlaylist.owner}. Votes from this playlist support the global next slot, with the same cost, deadline and refunds. Editing is available only to the owner.</p>
        {list(sharedPlaylist.songs.map(song => ({ ...song, is_favorite: songs.find(item => item.id === song.id)?.is_favorite || false })))}
      </section>}
      {(tab === 'library' || tab === 'favorites') && <section><h1>{tab === 'library' ? 'Music library' : 'Your favorites'}</h1>
        <div className="toolbar"><input aria-label="Search music" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search title or artist" />
          <select aria-label="Target playlist" value={playlistId} onChange={event => setPlaylistId(event.target.value)}><option value="">Choose playlist</option>{playlists.map(item => <option value={item.id} key={item.id}>{item.title}</option>)}</select></div>
        {list(tab === 'favorites' ? filtered.filter(song => song.is_favorite) : filtered)}
        {!songs.length && <p className="empty">No on-chain songs yet. Register a public audio URL in Upload.</p>}
      </section>}
      {tab === 'upload' && <RemoteUploadForm busy={busy} canPay={canPay && wallet.balance !== null && wallet.balance >= UPLOAD_PRICE}
        supportsSunoImport={snapshot?.supportsSunoImport}
        inspectSuno={(url, signal) => authedRequest('/sources/suno/', { method: 'POST', body: { url }, signal })}
        submit={data => run(() => data.sourceUrl
          ? start('registerSunoSong', [data.sourceUrl, data.url, data.title, data.artist, data.durationMs], `Register Suno: ${data.title}`)
          : start('registerSong', [data.url, data.title, data.artist, data.durationMs], `Register: ${data.title}`))} />}
      {tab === 'profile' && <section><h1>Your profile</h1><p className="muted section-help">{user.username} · {short(user.wallet_address)}</p>
        <VotingDelegation snapshot={snapshot} account={wallet.account} canPay={canPay} busy={busy} run={run} start={start}
          representedOwner={representedOwner} setRepresentedOwner={setRepresentedOwner} />
        <article className="panel"><h2>Your uploaded songs ({profile.uploads.length})</h2>{list(profile.uploads)}
          {!profile.uploads.length && <p>No URLs registered by your linked wallet on this deployment yet.</p>}</article>
        <article className="panel"><h2>Your playlists ({playlists.length})</h2>{playlists.map(item => <div className="toolbar" key={item.id}>
          <strong>{item.title}</strong><span>{item.songs.length} tracks · {item.is_public ? 'Shared' : 'Private'}</span><button className="button" onClick={() => setTab('playlists')}>Manage playlists</button></div>)}</article>
      </section>}
      {tab === 'playlists' && <section><h1>Your playlists</h1><form className="toolbar" onSubmit={event => { event.preventDefault(); run(async () => {
        const created = await authedRequest('/playlists/', { method: 'POST', body: { title: playlistTitle } }); setPlaylistTitle(''); setPlaylistId(String(created.id)); await refreshData()
      }) }}><input required aria-label="New playlist title" maxLength={120} value={playlistTitle} onChange={event => setPlaylistTitle(event.target.value)} placeholder="Playlist name" /><button className="button accent" disabled={busy}>Create playlist</button></form>
        {playlists.map(item => <article className="panel" key={item.id}><div className="library-header"><h2>{item.title}</h2><div className="toolbar">
          <button className="button" disabled={busy} onClick={() => run(async () => { await authedRequest(`/playlists/${item.id}/`, { method: 'PATCH', body: { is_public: !item.is_public } }); await refreshData() })}>{item.is_public ? 'Make private' : 'Enable sharing'}</button>
          <button className="button" disabled={busy} onClick={() => run(async () => { if (!window.confirm(`Delete playlist “${item.title}”?`)) return; await authedRequest(`/playlists/${item.id}/`, { method: 'DELETE' }); await refreshData() })}>Delete playlist</button>
        </div></div>{item.is_public && <p className="section-help"><a href={`/playlist/${item.share_token}`} target="_blank" rel="noreferrer">{window.location.origin}/playlist/{item.share_token}</a></p>}{list(item.songs, item.id)}</article>)}
      </section>}
      {tab === 'voting' && <section><h1>Voting for the next broadcast slot</h1>
        <p className="section-help">Tracks can play in consecutive slots. Each slot has its own paid votes and time budget.</p>
        {current && <><p className="notice">Round #{current.id} · {remaining}s left · next slot: {snapshot.windowSeconds / 60} minutes. Current music keeps playing.</p>
          <ol className="track-list">{[...current.candidates].sort((a, b) => b.votes - a.votes).map(candidate => {
            const song = songs.find(item => item.onchain_id === candidate.id && activeSong(item))
            return <li className="track" key={candidate.id}><div className="track-info"><strong>{candidate.song.title}</strong><span className="muted">{candidate.votes} votes · yours: {candidate.my_votes} · {candidate.song.duration.toFixed(1)} sec</span></div>
              <button className="button accent" disabled={busy || !canVote || !song || !remaining} onClick={() => run(() => voteFor(song))}>{representedOwner ? 'Delegate' : 'Buy'} +{quantity || 1} votes</button></li>
          })}</ol>{!current.candidates.length && <p className="empty">The first paid vote adds a track to this round. Choose a song in Library or Favorites.</p>}</>}
        {previous && <article className="panel"><h2>Round #{previous.id} results</h2><p>{previous.finalized ? `Selected duration: ${previous.used_seconds}s / ${snapshot.windowSeconds}s` : 'Awaiting an on-chain finalization transaction.'}</p>
          <p>{previous.payouts_complete ? 'Creator payments and refunds complete.' : 'Creator payments/refunds are pending on-chain processing.'}</p>
          {previous.candidates.map(item => <p key={item.id}>{item.song.title} · {item.votes} votes · {previous.finalized ? item.selected ? `Selected — creator payment ${previous.payouts_complete ? 'complete' : 'pending'}` : `Not selected — ${item.my_votes} of your votes ${previous.payouts_complete ? 'refunded' : 'awaiting refund'}` : 'Pending selection'}</p>)}</article>}
        <p className="muted section-help">Selected-track vote funds go to the uploader. Votes on tracks that do not fit are returned in full. The local keeper sends finalization/refund transactions; anybody can also execute them below.</p>
        {snapshot?.nextFinalize && <button className="button" disabled={busy || !canPay} onClick={() => run(async () => { ensureWallet(); await wallet.send('finalizeRound', [snapshot.nextFinalize]); await refreshLive() })}>Finalize ended round #{snapshot.nextFinalize}</button>}
        {snapshot?.payoutRound && <button className="button" disabled={busy || !canPay} onClick={() => run(async () => { ensureWallet(); await wallet.send('processPayouts', [snapshot.payoutRound, 32]); await refreshLive() })}>Process payments/refunds #{snapshot.payoutRound}</button>}
      </section>}
      {tab === 'history' && <RoundHistory snapshot={snapshot} account={user.wallet_address} />}
      {tab === 'queue' && <section><h1>Global broadcast</h1><p className="notice">Fixed {snapshot ? snapshot.windowSeconds / 60 : 10}-minute slots. Only voted tracks that fit are selected; unused time has library filler.</p>
        {snapshot?.current && <p className="section-help">Now: {snapshot.current.song.title}</p>}
        <ol className="track-list">{snapshot?.upcoming.map(item => <li className="track" key={item.id}><div className="track-info"><strong>{item.song.title}</strong><span className="muted">{new Date(item.starts_at).toLocaleTimeString()}</span></div></li>)}</ol>
      </section>}
    </main>{personal ? <PaidPlayer key={personal.src} track={personal.track} src={personal.src} onDone={done} /> : <GlobalPlayer broadcast={snapshot} refresh={refreshLive} />}
  </div>
}
