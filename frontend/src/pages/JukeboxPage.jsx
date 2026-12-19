import { hexlify, randomBytes, formatUnits } from 'ethers'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/auth-context.js'
import { GlobalPlayer } from '../components/GlobalPlayer.jsx'
import { PaidPlayer } from '../components/PaidPlayer.jsx'
import { RemoteUploadForm } from '../components/RemoteUploadForm.jsx'
import { WalletPanel } from '../components/WalletPanel.jsx'
import { RoundHistory } from '../components/RoundHistory.jsx'
import { VotingDelegation } from '../components/VotingDelegation.jsx'
import { VoteDraft } from '../components/VoteDraft.jsx'
import { TransactionHistory } from '../components/TransactionHistory.jsx'
import { draftQuote } from '../music/vote-draft.js'
import { describeError, useWallet } from '../web3/wallet-context.js'
import { CHAIN_ID, JUKECOIN_ADDRESS, PLAY_PRICE, SONGS_PER_ROUND, VOTE_PRICE, VOTING_CUTOFF_SECONDS, UPLOAD_PRICE } from '../web3/config.js'
import { readSnapshot, transactionReceipt } from '../web3/jukebox.js'
import { actionEvent, executeAction, parseAction } from '../music/wallet-actions.js'
import { ago, describeActivity, formatClock, labelProjection, plural, rankCandidates, votingPhase } from '../music/rounds.js'

function storedAction(key) { try { return parseAction(localStorage.getItem(key)) } catch { return null } }
const short = value => value ? `${value.slice(0, 6)}…${value.slice(-4)}` : 'Not linked'
const clockTime = ms => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })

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
  const [draftVersion, setDraftVersion] = useState(0)
  const [now, setNow] = useState(() => performance.now())
  const [names, setNames] = useState({})
  const actionLock = useRef(false), liveLock = useRef(false)
  const key = `jukebox.wallet-action.${user.id}.${CHAIN_ID}.${JUKECOIN_ADDRESS.toLowerCase()}`
  const [pending, setPending] = useState(() => storedAction(key))
  const pendingRef = useRef(pending)
  const playlists = profile.playlists

  const refreshNames = useCallback(async () => { setNames(await authedRequest('/auth/wallet/names/')) }, [authedRequest])
  const refreshData = useCallback(async () => {
    const [library, own] = await Promise.all([authedRequest('/library/'), authedRequest('/profile/'), refreshNames()])
    setSongs(library); setProfile(own)
  }, [authedRequest, refreshNames])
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
    // New wallet owners (e.g. a tutor who just linked MetaMask) get a name in the activity feed.
    const directory = setInterval(() => { refreshNames().catch(() => {}) }, 15000)
    return () => { clearTimeout(start); clearInterval(timer); clearInterval(clock); clearInterval(directory) }
  }, [refreshData, refreshLive, refreshNames])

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
    if (['voteBatch', 'voteBatchFor'].includes(action.method)) {
      const payer = action.method === 'voteBatchFor' ? action.args[0] : user.wallet_address
      try { localStorage.removeItem(`jukebox.vote-draft.${user.id}.${CHAIN_ID}.${JUKECOIN_ADDRESS}.${action.epoch}.${payer}`) } catch { /* Receipt remains authoritative. */ }
      setDraftVersion(value => value + 1)
    }
    if (action.method === 'listen') setPersonal({ track: action.song, src: action.song.remote_url })
    setMessage(action.method === 'listen' ? 'Listen paid directly to the uploader.' : ['vote', 'voteFor', 'voteBatch', 'voteBatchFor'].includes(action.method) ? 'Paid votes recorded on-chain.' : action.method === 'setVotingDelegate' ? 'Voting mandate updated on-chain.' : 'Music URL registered on-chain.')
    await Promise.allSettled([refreshData(), refreshLive()])
  }
  async function start(method, args, title, song = null) {
    ensureWallet()
    if (pendingRef.current) throw new Error('Finish or clear the pending transaction first.')
    if (!snapshot?.epoch) throw new Error('Wait for the current deployment to load.')
    const action = { method, args, title, song, epoch: snapshot.epoch, event: actionEvent(method), wallet: wallet.account.toLowerCase(), hash: null }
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
  const voting = snapshot?.voting
  const chainNow = snapshot ? snapshot.serverEpoch + Math.max(0, now - snapshot.receivedAt) : 0
  const phase = votingPhase(voting, chainNow)
  const votingOpen = phase.phase === 'open'
  const blocked = new Set(voting?.blocked || [])
  const titleOf = id => snapshot?.songs.get(id)?.title || `Song #${id}`
  const nameOf = address => (address && names[address]) || short(address)
  function voteBlockReason(song) {
    if (!activeSong(song)) return 'This track belongs to another deployment. Refresh the library.'
    if (!voting) return 'Voting opens when the broadcast starts.'
    if (blocked.has(song.onchain_id)) return `Plays in round #${voting.id - 1}, right before. Vote for it in a later round.`
    if (!votingOpen) return 'Voting is closed while the next round is fixed. It reopens in a few seconds.'
    return ''
  }
  function voteFor(song) {
    if (!validQuantity) throw new Error('Choose between 1 and 1000 votes.')
    const reason = voteBlockReason(song)
    if (reason) throw new Error(reason)
    if (!canVote) throw new Error('Check the paying wallet balance and the delegate’s remaining authorization.')
    if (representedOwner) return start('voteFor', [representedOwner, voting.id, song.onchain_id, votes], `${votes} delegated votes for ${song.title}`)
    return start('vote', [voting.id, song.onchain_id, votes], `${votes} votes for ${song.title}`)
  }
  function voteButton(song, label = null) {
    const reason = voteBlockReason(song)
    if (voting && blocked.has(song.onchain_id)) return <span className="badge plain" title={reason}>In round #{voting.id - 1} · vote later</span>
    return <button className="button accent" disabled={busy || !canVote || Boolean(reason)} title={!canPay ? walletProblem : reason || undefined}
      onClick={() => run(() => voteFor(song))}>{label || `${representedOwner ? 'Delegate vote' : 'Vote'} +${quantity || 1}`}</button>
  }
  async function submitDraft(draft) {
    ensureWallet()
    const [fresh, latestSongs] = await Promise.all([readSnapshot(user.wallet_address, representedOwner), authedRequest('/library/')])
    if (fresh.epoch !== snapshot.epoch || !fresh.supportsBatchVoting) throw new Error('The voting deployment changed. Reload and review the draft.')
    if (representedOwner && fresh.represented?.delegate !== wallet.account?.toLowerCase()) throw new Error('Your wallet is not the selected owner’s voting delegate.')
    const quote = draftQuote(draft.entries, { songs: latestSongs, roundId: fresh.voting?.id, targetRound: draft.round,
      open: fresh.voting?.open, blocked: fresh.voting?.blocked, balance: (representedOwner ? fresh.represented : fresh.delegation)?.balance,
      remaining: representedOwner ? fresh.represented?.remaining : null, candidates: fresh.rounds.current?.candidates.map(row => row.id) })
    await start(representedOwner ? 'voteBatchFor' : 'voteBatch', [...(representedOwner ? [representedOwner] : []), draft.round, quote.ids, quote.quantities],
      `${quote.votes} votes across ${quote.ids.length} favorites for round #${draft.round}`)
  }
  async function reorderPlaylist(id, items, index, delta) {
    const ids = items.map(item => item.id), other = index + delta
    if (other < 0 || other >= ids.length) return
    ;[ids[index], ids[other]] = [ids[other], ids[index]]
    await authedRequest(`/playlists/${id}/order/`, { method: 'PUT', body: { song_ids: ids } })
    await refreshData(); setMessage('Playlist order saved.')
  }
  function list(items, removeFrom = null) {
    return <ol className="track-list">{items.map((song, index) => <li className="track" key={song.id}>
      <div className="track-info"><strong>{song.title}</strong><span className="muted">{song.artist || 'Unknown artist'} · {song.duration.toFixed(1)} sec · creator {short(song.uploader_address)}</span>
        {song.source_url && <a href={song.source_url} target="_blank" rel="noreferrer">Suno source ↗</a>}
      </div>
      <div className="track-actions">
        {removeFrom && <><button className="button" aria-label={`Move ${song.title} up`} disabled={busy || index === 0}
          onClick={() => run(() => reorderPlaylist(removeFrom, items, index, -1))}>↑</button>
          <button className="button" aria-label={`Move ${song.title} down`} disabled={busy || index === items.length - 1}
            onClick={() => run(() => reorderPlaylist(removeFrom, items, index, 1))}>↓</button></>}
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
        {voteButton(song)}
      </div></li>)}</ol>
  }
  const filtered = songs.filter(song => `${song.title} ${song.artist}`.toLowerCase().includes(query.toLowerCase()))
  const current = snapshot?.rounds.current, previous = snapshot?.rounds.previous
  const ranked = current ? rankCandidates(current.candidates) : []
  const maxVotes = Math.max(1, ...ranked.map(item => item.votes))
  const projection = voting ? labelProjection(voting.projected, voting.projectedVoted) : []
  const votesFor = id => current?.candidates.find(item => item.id === id)?.votes || 0
  const librarySong = id => songs.find(item => item.onchain_id === id && activeSong(item))
  const done = () => setPersonal(null)

  return <div className="dashboard"><header className="topbar"><p className="brand">Jukebox · Community Radio</p>
    <div className="topbar-user"><a className="button" href="/local">Local jukebox</a><span>{user.username}</span><button className="button" onClick={logout}>Log out</button></div></header>
    <main className="library jukebox-main"><WalletPanel />
      <div className="notice">Every round plays {SONGS_PER_ROUND} songs. While one round plays, vote for the next: the {SONGS_PER_ROUND} most-voted songs play, the rest are refunded in full, and free places come from the rotation line. A vote costs 0.001 JUKE; a listen pays 0.001 JUKE to the uploader.</div>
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
      <nav className="tabs" aria-label="Jukebox sections">{[...(sharedPlaylist ? ['shared'] : []), 'library', 'favorites', 'playlists', 'voting', 'history', 'transactions', 'upload', 'queue', 'profile'].map(name =>
        <button key={name} className={`button ${tab === name ? 'accent' : ''}`} onClick={() => setTab(name)} aria-current={tab === name ? 'page' : undefined}>{name[0].toUpperCase() + name.slice(1)}</button>)}</nav>
      {['shared', 'library', 'favorites', 'playlists', 'voting', 'profile'].includes(tab) && <div className="toolbar">
        <label>Votes per transaction<input aria-label="Votes per transaction" type="number" min="1" max="1000" step="1" value={quantity} onChange={event => setQuantity(event.target.value)} /></label>
        <span className="muted">Total: {validQuantity ? formatUnits(BigInt(votes) * VOTE_PRICE, 18) : '—'} JUKE. {voting ? votingOpen
          ? `Votes go to round #${voting.id} · ${formatClock(phase.secondsLeft)} left.` : `Voting for round #${voting.id} is closed; the next round opens in a few seconds.` : 'Voting opens when the broadcast starts.'}</span>
        {representedOwner && <p className="notice">Delegated voting · JUKE charged to {short(representedOwner)}. <button className="button" onClick={() => setRepresentedOwner('')}>Use my wallet</button></p>}
        {!canPay && <span className="field-error">Voting unavailable: {walletProblem}</span>}
        {!canVote && canPay && <span className="field-error">Choose a valid quantity within the wallet balance and any delegated cap.</span>}
      </div>}
      {tab === 'shared' && sharedPlaylist && <section><h1>{sharedPlaylist.title}</h1>
        <p className="notice">Shared by {sharedPlaylist.owner}. Votes from this playlist support the global next slot, with the same cost, deadline and refunds. Editing is available only to the owner.</p>
        {list(sharedPlaylist.songs.map(song => ({ ...song, is_favorite: songs.find(item => item.id === song.id)?.is_favorite || false })))}
      </section>}
      {(tab === 'library' || tab === 'favorites') && <section><h1>{tab === 'library' ? 'Music library' : 'Your favorites'}</h1>
        {tab === 'favorites' && snapshot && <VoteDraft key={`${snapshot.epoch}:${representedOwner || user.wallet_address}:${draftVersion}`}
          storageKey={`jukebox.vote-draft.${user.id}.${CHAIN_ID}.${JUKECOIN_ADDRESS}.${snapshot.epoch}.${representedOwner || user.wallet_address}`}
          songs={songs} snapshot={snapshot} balance={payerBalance} remaining={representedOwner ? represented?.remaining || 0 : null}
          representedOwner={representedOwner} canPay={canPay} busy={busy} submit={draft => run(() => submitDraft(draft))} />}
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
      {tab === 'voting' && <section><h1>{voting ? `Vote for round #${voting.id}` : 'Voting'}</h1>
        {!snapshot ? <p role="status">Reading the jukebox…</p> : !voting ? <p className="empty">The broadcast has not started yet. It starts once the library has at least {2 * SONGS_PER_ROUND} songs.</p> : <>
          <div className={`round-banner ${phase.phase}`} role="status">
            <span className="countdown">{formatClock(phase.secondsLeft)}</span>
            {votingOpen
              ? <span>left to vote for <strong>round #{voting.id}</strong>. The top {SONGS_PER_ROUND} songs play next; every other vote is refunded.</span>
              : <span><strong>Voting closed.</strong> Round #{voting.id} starts in a moment: {voting.projected.map(titleOf).join(', ')}.</span>}
          </div>
          <div className="voting-grid">
            <article className="panel"><h2>Round #{voting.id} right now</h2>
              <ol className="next-round">{projection.map((item, index) => <li key={item.id} className={item.source}>
                <span className="track-number">{index + 1}</span><strong>{titleOf(item.id)}</strong>
                <span className="badge">{item.source === 'voted' ? plural(votesFor(item.id), 'vote') : 'default'}</span></li>)}</ol>
              <p className="muted section-help">Up next if nobody votes: {voting.upNext.map(titleOf).join(', ')}. Each voted song replaces one of these.</p>
            </article>
            <article className="panel"><h2>Live activity</h2>
              <ol className="activity-feed">{snapshot.activity.map(item => <li key={item.key} className={item.kind}>
                <span>{describeActivity(item, nameOf, titleOf)}</span><span className="muted">{ago(item.at, chainNow)}</span></li>)}</ol>
              {!snapshot.activity.length && <p className="muted">Votes, listens and round results appear here live.</p>}
            </article>
          </div>
          <h2>Votes for round #{voting.id}</h2>
          {ranked.length ? <ol className="track-list ranking">{ranked.flatMap((candidate, index) => {
            const song = librarySong(candidate.id)
            const row = <li className={`track ${index < SONGS_PER_ROUND ? 'winning' : 'losing'}`} key={candidate.id}>
              <span className="track-number">{index + 1}</span>
              <div className="track-info"><strong>{candidate.song.title}</strong>
                <span className="muted">{candidate.song.artist} · {plural(candidate.votes, 'vote')}{candidate.my_votes ? ` · yours: ${candidate.my_votes}` : ''}</span>
                <span className="vote-bar" aria-hidden="true"><span style={{ width: `${(candidate.votes / maxVotes) * 100}%` }} /></span></div>
              {song && voteButton(song)}</li>
            return index === SONGS_PER_ROUND - 1 && ranked.length > SONGS_PER_ROUND
              ? [row, <li className="top-line" key="top-line">Top {SONGS_PER_ROUND} play · votes below this line are refunded</li>] : [row]
          })}</ol> : <p className="empty">No votes for round #{voting.id} yet. Vote for any song below, or the defaults play.</p>}
          <h2>Vote for a song</h2>
          <ol className="track-list compact">{songs.filter(activeSong).map(song => <li className="track" key={song.id}>
            <div className="track-info"><strong>{song.title}</strong><span className="muted">{song.artist || 'Unknown artist'} · {Math.round(song.duration)} s</span></div>
            {voteButton(song)}</li>)}</ol>
          {previous && previous.id > 1 && <article className="panel"><h2>Round #{previous.id} results</h2>
            <p>{previous.selected.map(titleOf).join(', ')} · {previous.voted_count} voted, {SONGS_PER_ROUND - previous.voted_count} from the line · {previous.seconds} s</p>
            <p>{previous.payouts_complete ? 'Creator payments and refunds complete.' : 'Creator payments and refunds are being processed on-chain.'}</p>
            {previous.candidates.map(item => <p key={item.id}>{item.song.title} · {plural(item.votes, 'vote')} · {item.selected
              ? `Plays — uploader payment ${previous.payouts_complete ? 'complete' : 'pending'}`
              : `Not in the top ${SONGS_PER_ROUND}${item.my_votes ? ` — your ${item.my_votes} votes ${previous.payouts_complete ? 'refunded' : 'awaiting refund'}` : ' — votes refunded'}`}</p>)}</article>}
          <p className="muted section-help">The local keeper fixes each round in the {VOTING_CUTOFF_SECONDS}-second break and sends payments and refunds. Anybody can also run these steps:</p>
          {snapshot.nextFinalize && <button className="button" disabled={busy || !canPay} onClick={() => run(async () => { ensureWallet(); await wallet.send('finalizeRound', [snapshot.nextFinalize]); await refreshLive() })}>Fix round #{snapshot.nextFinalize}</button>}
          {snapshot.payoutRound && <button className="button" disabled={busy || !canPay} onClick={() => run(async () => { ensureWallet(); await wallet.send('processPayouts', [snapshot.payoutRound, 32]); await refreshLive() })}>Process payments/refunds #{snapshot.payoutRound}</button>}
        </>}
      </section>}
      {tab === 'history' && <RoundHistory snapshot={snapshot} account={user.wallet_address} />}
      {tab === 'transactions' && <TransactionHistory />}
      {tab === 'queue' && <section><h1>Global broadcast</h1>
        <p className="notice">Each round plays {SONGS_PER_ROUND} songs back to back, so its length is the length of its songs. Voted songs play first; free places come from the front of the rotation line.</p>
        <h2>Now and next</h2>
        {snapshot?.schedule.length ? <ol className="track-list">{snapshot.schedule.map(item => {
          const playing = snapshot.current?.round === item.round && snapshot.current?.song.id === item.song.id
          return <li className={`track ${playing ? 'playing' : ''}`} key={item.key}><span className="track-number">#{item.round}</span>
            <div className="track-info"><strong>{item.song.title}{playing ? ' · now playing' : ''}</strong>
              <span className="muted">{item.song.artist} · {clockTime(item.starts_at)}–{clockTime(item.ends_at)} · {item.source === 'voted' ? 'community vote' : 'rotation'}</span></div></li>
        })}</ol> : <p className="empty">Nothing scheduled yet.</p>}
        {voting && <><h2>Round #{voting.id} so far</h2>
          <p className="muted section-help">{votingOpen ? `Voting is open for ${formatClock(phase.secondsLeft)}. If it ended now, round #${voting.id} would play:` : `Voting closed. Round #${voting.id} plays:`}</p>
          <ol className="track-list compact">{projection.map((item, index) => <li className="track" key={item.id}><span className="track-number">{index + 1}</span>
            <div className="track-info"><strong>{titleOf(item.id)}</strong><span className="muted">{item.source === 'voted' ? `community vote · ${plural(votesFor(item.id), 'vote')}` : 'rotation line'}</span></div></li>)}</ol></>}
        <h2>Rotation line</h2>
        <p className="muted section-help">Played songs move to the end and new uploads join the end. Songs voted out of a round keep their place.</p>
        <ol className="track-list compact">{snapshot?.line.map((id, index) => <li className="track" key={id}><span className="track-number">{index + 1}</span>
          <div className="track-info"><strong>{titleOf(id)}</strong><span className="muted">{snapshot.songs.get(id)?.artist}</span></div></li>)}</ol>
      </section>}
    </main>{personal ? <PaidPlayer key={personal.src} track={personal.track} src={personal.src} onDone={done} /> : <GlobalPlayer broadcast={snapshot} refresh={refreshLive} />}
  </div>
}
