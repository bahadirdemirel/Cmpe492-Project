import { hexlify, randomBytes } from 'ethers'
import { formatJuke } from '../music/amounts.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '../auth/auth-context.js'
import { AppShell } from '../components/AppShell.jsx'
import { dashboardSection, routeSection, sectionLocation } from '../music/navigation.js'
import { GlobalPlayer } from '../components/GlobalPlayer.jsx'
import { LiveStream } from '../components/LiveStream.jsx'
import { LocalJukebox } from '../components/LocalJukebox.jsx'
import { TransactionHistory } from '../components/TransactionHistory.jsx'
import { PaidPlayer } from '../components/PaidPlayer.jsx'
import { PlaylistsView } from '../components/PlaylistsView.jsx'
import { RemoteUploadForm } from '../components/RemoteUploadForm.jsx'
import { VoteHistory } from '../components/VoteHistory.jsx'
import { TrackHeader, TrackRow } from '../components/TrackRow.jsx'
import { HeartIcon, QuantityStepper, SearchIcon, Toasts } from '../components/ui.jsx'
import { VotingDelegation } from '../components/VotingDelegation.jsx'
import { YourMusic } from '../components/YourMusic.jsx'
import { VoteDraft } from '../components/VoteDraft.jsx'
import { draftQuote } from '../music/vote-draft.js'
import { describeError, useWallet } from '../web3/wallet-context.js'
import { CHAIN_ID, GOLDEN_VOTE_PRICE, JUKECOIN_ADDRESS, PLAY_PRICE, VOTE_PRICE, UPLOAD_PRICE } from '../web3/config.js'
import { readSnapshot, transactionReceipt } from '../web3/jukebox.js'
import { actionEvent, executeAction, parseAction } from '../music/wallet-actions.js'
import { plural, votingPhase } from '../music/rounds.js'

function storedAction(key) { try { return parseAction(localStorage.getItem(key)) } catch { return null } }
const short = value => value ? `${value.slice(0, 6)}…${value.slice(-4)}` : 'Not linked'
const SUCCESS = { listen: 'Listen paid directly to the uploader.', vote: 'Paid votes recorded on-chain.', voteFor: 'Delegated votes recorded on-chain.',
  goldenVote: 'Golden Vote recorded: your song plays first in the next round.',
  setVotingDelegate: 'Voting delegation updated on-chain.', registerSong: 'Track registered on-chain.', registerSunoSong: 'Suno track registered on-chain.' }

export default function JukeboxPage({ sharedPlaylist = null }) {
  const { user, authedRequest } = useAuth()
  const wallet = useWallet()
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation(), navigate = useNavigate()
  // /local… and /transactions render this same page, so the bottom player keeps playing across sections.
  const tab = routeSection(location.pathname) || dashboardSection(searchParams.get('tab'), Boolean(sharedPlaylist))
  const setTab = useCallback(value => {
    if (sharedPlaylist && !routeSection(sectionLocation(value))) setSearchParams(current => {
      const next = new URLSearchParams(current); next.set('tab', value); return next
    })
    else navigate(sectionLocation(value))
  }, [sharedPlaylist, setSearchParams, navigate])
  const [roomPlayer, setRoomPlayer] = useState(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [representedOwner, setRepresentedOwner] = useState('')
  const [songs, setSongs] = useState([])
  const [profile, setProfile] = useState({ uploads: [], playlists: [] })
  const [snapshot, setSnapshot] = useState(null)
  const [personal, setPersonal] = useState(null)
  const [query, setQuery] = useState('')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [quantity, setQuantity] = useState('1')
  const [recoveryHash, setRecoveryHash] = useState('')
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState('')
  const [toasts, setToasts] = useState([])
  const [liveError, setLiveError] = useState('')
  const [registered, setRegistered] = useState(null)
  const [draftVersion, setDraftVersion] = useState(0)
  const [uploadKey, setUploadKey] = useState(0)
  const [now, setNow] = useState(() => performance.now())
  const [names, setNames] = useState({})
  const actionLock = useRef(false), liveLock = useRef(false), toastId = useRef(0)
  const key = `jukebox.wallet-action.${user.id}.${CHAIN_ID}.${JUKECOIN_ADDRESS.toLowerCase()}`
  const [pending, setPending] = useState(() => storedAction(key))
  const pendingRef = useRef(pending)
  const playlists = profile.playlists

  const dismiss = useCallback(id => setToasts(list => list.filter(item => item.id !== id)), [])
  const notify = useCallback((text, type = 'success', action = null) => {
    const id = ++toastId.current
    setToasts(list => [...list.slice(-3), { id, text, type, action }])
    if (type !== 'error') setTimeout(() => dismiss(id), 4500)
  }, [dismiss])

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
  const refreshAll = useCallback(() => Promise.allSettled([refreshData(), refreshLive()]), [refreshData, refreshLive])
  useEffect(() => {
    const start = setTimeout(() => {
      refreshData().catch(err => notify(err.message, 'error', { label: 'Retry', run: () => { void refreshAll() } }))
      void refreshLive()
    }, 0)
    const timer = setInterval(() => { void refreshLive() }, 2500)
    const clock = setInterval(() => setNow(performance.now()), 1000)
    // New wallet owners (e.g. a tutor who just linked MetaMask) get a name in the activity feed.
    const directory = setInterval(() => { refreshNames().catch(() => {}) }, 15000)
    return () => { clearTimeout(start); clearInterval(timer); clearInterval(clock); clearInterval(directory) }
  }, [refreshData, refreshLive, refreshNames, refreshAll, notify])

  async function run(action) {
    if (actionLock.current) return false
    actionLock.current = true; setBusy(true); setStep('')
    try { await action(); return true }
    catch (err) { notify(describeError(err), 'error', { label: 'Refresh', run: () => { void refreshAll() } }); return false }
    finally { actionLock.current = false; setBusy(false); setStep('') }
  }
  function ensureWallet() {
    if (!wallet.ready) throw new Error('Connect MetaMask to the configured network.')
    if (!user.wallet_address || user.wallet_address.toLowerCase() !== wallet.account?.toLowerCase()) throw new Error('Link this account to the selected wallet, or switch to its linked wallet.')
  }
  function save(value) { pendingRef.current = value; setPending(value); localStorage.setItem(key, JSON.stringify(value)) }
  function clearPending() { pendingRef.current = null; setPending(null); try { localStorage.removeItem(key) } catch { /* A retained record can safely be checked again. */ } }
  async function finish(action) {
    if (!action.hash) ensureWallet()
    await executeAction(action, { send: wallet.send, save, receipt: transactionReceipt, step: setStep })
    clearPending()
    if (['voteBatch', 'voteBatchFor'].includes(action.method)) {
      const payer = action.method === 'voteBatchFor' ? action.args[0] : user.wallet_address
      try { localStorage.removeItem(`jukebox.vote-draft.${user.id}.${CHAIN_ID}.${JUKECOIN_ADDRESS}.${action.epoch}.${payer}`) } catch { /* Receipt remains authoritative. */ }
      setDraftVersion(value => value + 1)
    }
    if (action.method === 'listen') setPersonal({ track: action.song, src: action.song.remote_url })
    if (action.method === 'registerSong' || action.method === 'registerSunoSong') {
      setRegistered({ title: action.args[action.method === 'registerSunoSong' ? 2 : 1] }); setUploadKey(value => value + 1)
    }
    notify(['voteBatch', 'voteBatchFor'].includes(action.method) ? 'All draft votes recorded on-chain.' : SUCCESS[action.method] || 'Transaction confirmed.')
    await refreshAll()
  }
  async function start(method, args, title, song = null) {
    ensureWallet()
    if (pendingRef.current) throw new Error('Finish or clear the pending transaction first.')
    if (!snapshot?.epoch) throw new Error('Wait for the current deployment to load.')
    const action = { method, args, title, song, epoch: snapshot.epoch, event: actionEvent(method), wallet: wallet.account.toLowerCase(), hash: null }
    save(action); await finish(action)
  }

  const canPay = wallet.ready && user.wallet_address?.toLowerCase() === wallet.account?.toLowerCase()
  const walletProblem = wallet.readError || (!wallet.hasWallet ? 'Open this app in Chrome or Edge with MetaMask installed.'
    : !wallet.account ? 'Connect your wallet first.' : !wallet.onCorrectChain ? 'Switch MetaMask to the demo network.'
    : !user.wallet_address ? 'Link your wallet to this account first.'
    : user.wallet_address.toLowerCase() !== wallet.account.toLowerCase() ? `Select your linked wallet: ${short(user.wallet_address)}`
    : !wallet.ready ? 'Waiting for the wallet balance and network to be verified.' : '')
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
  // Listeners only see two rounds: the current one and the next. Once the keeper has fixed the next round
  // (in the current round's last seconds), the contract already accepts votes for the round after it;
  // the page waits until the next round actually starts, so "next round" keeps meaning one thing.
  const playingRound = snapshot?.current?.round
  const nextFixed = Boolean(voting && playingRound && voting.id > playingRound + 1)
  const votingOpen = phase.phase === 'open' && !nextFixed
  const currentEnds = [snapshot?.rounds.earlier, snapshot?.rounds.previous].find(round => round?.id === playingRound)?.ends_at
  const secondsLeft = votingOpen ? phase.secondsLeft : currentEnds ? Math.max(0, (currentEnds - chainNow) / 1000) : phase.secondsLeft
  const blocked = new Set(voting?.blocked || [])
  const songOf = id => snapshot?.songs.get(id)
  const titleOf = id => songOf(id)?.title || `Song #${id}`
  const nameOf = address => (address && names[address]) || short(address)
  const librarySong = id => songs.find(item => item.onchain_id === id && activeSong(item))
  const activeSongs = songs.filter(activeSong)
  // Quick vote lists favorites first; the sort is stable, so each group keeps the library order.
  const favoritesFirst = [...activeSongs].sort((a, b) => Number(Boolean(b.is_favorite)) - Number(Boolean(a.is_favorite)))

  function voteBlockReason(song) {
    if (!activeSong(song)) return 'This track belongs to another deployment. Refresh the library.'
    if (!voting) return 'Voting opens when the broadcast starts.'
    if (blocked.has(song.onchain_id)) return nextFixed ? 'This song plays in the next round. Vote for it later.' : 'This song plays in the current round. Vote for it in a later round.'
    if (!votingOpen) return 'Voting is closed: the next round is fixed. Voting reopens when it starts.'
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
  function voteAction(song) {
    const reason = voteBlockReason(song)
    if (voting && blocked.has(song.onchain_id)) return { label: 'Vote later', disabled: true, muted: true, title: reason }
    return { label: `${representedOwner ? 'Delegate' : 'Vote'} +${validQuantity ? votes : 1}`, disabled: busy || !canVote || Boolean(reason),
      title: !canPay ? walletProblem : reason || (!canVote ? 'Choose a valid number of votes within the paying wallet’s balance and any delegated cap.' : `Vote for ${song.title} in the next round`),
      onClick: () => run(() => voteFor(song)) }
  }
  // One Golden Vote per round, first come first served, paid by the owner's own wallet only.
  const golden = snapshot?.golden
  function goldenBlockReason(song) {
    if (!snapshot?.supportsGoldenVote) return 'This deployment has no Golden Vote.'
    if (representedOwner) return 'A Golden Vote cannot be delegated. Switch back to your own wallet.'
    const reason = song ? voteBlockReason(song) : !voting ? 'Voting opens when the broadcast starts.' : !votingOpen ? 'Voting is closed: the next round is fixed.' : ''
    if (reason) return reason
    if (golden?.taken) return `${nameOf(golden.taken.voter)} already used the Golden Vote for this round.`
    if (golden?.cooldown) return `You used the Golden Vote in round #${golden.lastRound}. You can use it again from round #${golden.lastRound + 2}.`
    if (!canPay) return walletProblem
    if (wallet.balance === null || wallet.balance < GOLDEN_VOTE_PRICE) return 'A Golden Vote costs 10 JUKE. Claim JUKE from the wallet menu.'
    return ''
  }
  const goldenVote = song => run(() => {
    const reason = goldenBlockReason(song)
    if (reason) throw new Error(reason)
    return start('goldenVote', [voting.id, song.onchain_id], `Golden Vote for ${song.title}`)
  })
  // The button next to "Vote +1"; undefined (no column) on deployments without the Golden Vote.
  function goldenAction(song) {
    if (!snapshot?.supportsGoldenVote) return undefined
    // Once someone has used this round's Golden Vote, every Golden button says so.
    const taken = golden?.taken
    if (taken) return { label: 'Golden Vote Used', disabled: true, used: true,
      title: `${nameOf(taken.voter)} used the Golden Vote for ${titleOf(taken.songId)}: it plays first in the next round.` }
    const reason = goldenBlockReason(song)
    return { label: '★ Golden Vote', disabled: busy || Boolean(reason),
      title: reason || `Golden Vote · 10 JUKE: 1 to the uploader, 9 to the platform. Put ${song.title} first in the next round`, onClick: () => goldenVote(song) }
  }
  async function submitDraft(draft) {
    ensureWallet()
    const [fresh, latestSongs] = await Promise.all([readSnapshot(user.wallet_address, representedOwner), authedRequest('/library/')])
    if (fresh.epoch !== snapshot.epoch || !fresh.supportsBatchVoting) throw new Error('The voting deployment changed. Reload and review the draft.')
    if (representedOwner && fresh.represented?.delegate !== wallet.account?.toLowerCase()) throw new Error('Your wallet is not the selected owner’s voting delegate.')
    const open = fresh.voting?.open && !(fresh.current?.round && fresh.voting.id > fresh.current.round + 1)
    const quote = draftQuote(draft.entries, { songs: latestSongs, roundId: fresh.voting?.id, targetRound: draft.round,
      open, blocked: fresh.voting?.blocked, balance: (representedOwner ? fresh.represented : fresh.delegation)?.balance,
      remaining: representedOwner ? fresh.represented?.remaining : null, candidates: fresh.rounds.current?.candidates.map(row => row.id) })
    await start(representedOwner ? 'voteBatchFor' : 'voteBatch', [...(representedOwner ? [representedOwner] : []), draft.round, quote.ids, quote.quantities],
      `${quote.votes} votes across ${quote.ids.length} favorites for round #${draft.round}`)
  }
  function listenAction(song) {
    return { label: '▶ Listen · 1', disabled: busy || !canPay || !activeSong(song) || wallet.balance === null || wallet.balance < PLAY_PRICE,
      title: !canPay ? walletProblem : !activeSong(song) ? 'This track belongs to another deployment.' : 'Pay 1 JUKE to the uploader and play this song once',
      onClick: () => run(() => start('listen', [song.onchain_id, hexlify(randomBytes(32))], `Listen: ${song.title}`, song)) }
  }
  function favoriteAction(song) {
    // Playlist and shared-playlist entries take their favorite flag from the library.
    const active = songs.find(item => item.id === song.id)?.is_favorite ?? Boolean(song.is_favorite)
    return { active, disabled: busy, onClick: () => run(async () => {
      await authedRequest(`/favorites/${song.id}/`, { method: active ? 'DELETE' : 'PUT' }); await refreshData()
    }) }
  }
  const favoriteFor = id => { const song = librarySong(id); return song ? favoriteAction(song) : null }
  const metaFor = song => <>{song.artist || 'Unknown artist'}{song.uploader_address && ` · uploaded by ${nameOf(song.uploader_address)}`}
    {song.source_url && <> · <a href={song.source_url} target="_blank" rel="noreferrer">Suno ↗</a></>}</>
  const rowFor = song => ({ meta: metaFor(song), vote: voteAction(song), golden: goldenAction(song), listen: listenAction(song), favorite: favoriteAction(song) })
  const goldenColumn = Boolean(snapshot?.supportsGoldenVote)

  const playlistActions = {
    create: (title, songIds) => run(async () => {
      const created = await authedRequest('/playlists/', { method: 'POST', body: { title } })
      for (const id of songIds) await authedRequest(`/playlists/${created.id}/songs/${id}/`, { method: 'PUT' })
      await refreshData(); notify(`Playlist “${title}” created.`)
    }),
    addSongs: (item, songIds) => run(async () => {
      for (const id of songIds) await authedRequest(`/playlists/${item.id}/songs/${id}/`, { method: 'PUT' })
      await refreshData(); notify(`${plural(songIds.length, 'song')} added to “${item.title}”.`)
    }),
    removeSong: (item, song) => run(async () => { await authedRequest(`/playlists/${item.id}/songs/${song.id}/`, { method: 'DELETE' }); await refreshData() }),
    reorderSong: (item, index, delta) => run(async () => {
      const ids = item.songs.map(song => song.id), other = index + delta
      if (other < 0 || other >= ids.length) return
      ;[ids[index], ids[other]] = [ids[other], ids[index]]
      await authedRequest(`/playlists/${item.id}/order/`, { method: 'PUT', body: { song_ids: ids } })
      await refreshData(); notify('Playlist order saved.')
    }),
    toggleShare: item => run(async () => { await authedRequest(`/playlists/${item.id}/`, { method: 'PATCH', body: { is_public: !item.is_public } }); await refreshData() }),
    remove: item => run(async () => {
      if (!window.confirm(`Delete playlist “${item.title}”?`)) return
      await authedRequest(`/playlists/${item.id}/`, { method: 'DELETE' }); await refreshData(); notify(`Playlist “${item.title}” deleted.`)
    }),
  }

  const stepper = <QuantityStepper value={quantity} onChange={setQuantity} total={validQuantity ? formatJuke(BigInt(votes) * VOTE_PRICE, 18) : '—'} />
  const favoriteCount = songs.filter(song => song.is_favorite).length
  const shown = songs.filter(song => (!favoritesOnly || song.is_favorite) && `${song.title} ${song.artist}`.toLowerCase().includes(query.toLowerCase()))
  const liveSong = librarySong(snapshot?.current?.song.id)
  const tabs = [...(sharedPlaylist ? ['shared'] : []), 'live', 'library', 'playlists', 'upload']
  const toastItems = [...(busy && step ? [{ id: 'step', type: 'progress', text: step }] : []), ...toasts]
  // One player for both stations: a playing local room while it is open, the global radio everywhere else.
  const room = tab === 'local' ? roomPlayer : null
  const station = room ? room.broadcast : snapshot

  return <AppShell section={tab} tabs={tabs} onSectionChange={setTab} onAir={Boolean(station?.current)} menuOpen={menuOpen} setMenuOpen={setMenuOpen}
    footer={<>{personal
      ? <PaidPlayer key={personal.src} track={personal.track} src={personal.src} onDone={() => setPersonal(null)} favorite={favoriteAction(personal.track)} />
      : <GlobalPlayer broadcast={station} refresh={room ? room.refresh : refreshLive} label={room ? room.label : ''} nameOf={nameOf}
        favorite={!room && liveSong ? favoriteAction(liveSong) : null} />}
      <Toasts items={toastItems} dismiss={dismiss} /></>}>
      {liveError && <p className="alert-strip error" role="alert">Blockchain updates paused: {liveError}</p>}
      {!canPay && <div className="alert-strip">
        <span><strong>Live listening, favorites and playlists are ready.</strong> To vote, upload or pay for a listen: {walletProblem}</span>
        <button type="button" className="btn small" onClick={() => setMenuOpen(true)}>Open wallet</button>
      </div>}
      {representedOwner && <div className="alert-strip info">
        <span>Delegated voting · JUKE is charged to {nameOf(representedOwner)}.</span>
        <button type="button" className="btn small" onClick={() => setRepresentedOwner('')}>Use my wallet</button>
      </div>}
      {pending && <section className="card pending-card">
        <h2>Pending: {pending.title}</h2>
        <p className="card-help">{pending.hash ? 'The transaction was sent. Check its result without paying again.' : 'The action is prepared; no transaction has been sent yet.'}</p>
        {pending.hash && <p className="mono small">{pending.hash}</p>}
        <div className="button-row">
          <button type="button" className="btn primary" disabled={busy} onClick={() => run(() => finish(pendingRef.current))}>{pending.hash ? 'Check transaction' : 'Continue in wallet'}</button>
          {!pending.hash && <button type="button" className="btn" disabled={busy} onClick={clearPending}>Discard</button>}
        </div>
        <form className="input-row" onSubmit={event => { event.preventDefault(); run(async () => {
          if (!/^0x[0-9a-f]{64}$/i.test(recoveryHash)) throw new Error('Enter a valid transaction hash.')
          const value = { ...pending, hash: recoveryHash.toLowerCase() }; save(value); await finish(value); setRecoveryHash('')
        }) }}><input aria-label="Recovery transaction hash" placeholder="Or paste the correct transaction hash" value={recoveryHash} onChange={event => setRecoveryHash(event.target.value)} />
          <button className="btn" disabled={busy}>Recover</button></form>
      </section>}

      {tab === 'live' && <LiveStream snapshot={snapshot} open={votingOpen} secondsLeft={secondsLeft} songOf={songOf} titleOf={titleOf}
        librarySongs={favoritesFirst} voteAction={voteAction} favoriteFor={favoriteFor} stepper={stepper} nameOf={nameOf}
        goldenAction={goldenAction} onOpenLibrary={() => setTab('library')}
        keeper={{ canRun: !busy && canPay,
          finalize: () => run(async () => { ensureWallet(); await wallet.send('finalizeRound', [snapshot.nextFinalize]); await refreshLive() }),
          payouts: () => run(async () => { ensureWallet(); await wallet.send('processPayouts', [snapshot.payoutRound, 32]); await refreshLive() }) }} />}

      {tab === 'shared' && sharedPlaylist && <section className="page">
        <div className="page-head">
          <div><h1>{sharedPlaylist.title}</h1>
            <p className="card-help">Shared by {sharedPlaylist.owner} · {plural(sharedPlaylist.songs.length, 'track')}. Votes from here count for the next round, with the same cost, deadline and refunds. Only the owner can edit it.</p></div>
          {stepper}
        </div>
        <div className="card flush"><TrackHeader golden={goldenColumn} /><ol className="track-rows">{sharedPlaylist.songs.map(song => <TrackRow key={song.id} song={song} {...rowFor(song)} />)}</ol></div>
      </section>}

      {tab === 'library' && <section className="page">
        <div className="page-head">
          <div><h1>Music Library</h1><p className="card-help">Search songs, save favorites, vote for the next round, or pay 1 JUKE to the uploader to play a song on demand.</p></div>
          {stepper}
        </div>
        <div className="library-tools">
          <label className="search"><SearchIcon /><input aria-label="Search music" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by song title or artist…" /></label>
          <button type="button" className={`filter-button ${favoritesOnly ? 'on' : ''}`} aria-pressed={favoritesOnly} onClick={() => setFavoritesOnly(value => !value)}>
            <HeartIcon filled={favoritesOnly} />Favorites ({favoriteCount})</button>
        </div>
        {favoritesOnly && snapshot && <VoteDraft key={`${snapshot.epoch}:${representedOwner || user.wallet_address}:${draftVersion}`}
          storageKey={`jukebox.vote-draft.${user.id}.${CHAIN_ID}.${JUKECOIN_ADDRESS}.${snapshot.epoch}.${representedOwner || user.wallet_address}`}
          songs={songs} snapshot={snapshot} open={votingOpen} balance={payerBalance} remaining={representedOwner ? represented?.remaining || 0 : null}
          representedOwner={representedOwner} canPay={canPay} busy={busy} submit={draft => run(() => submitDraft(draft))} />}
        <div className="card flush"><TrackHeader golden={goldenColumn} />
          <ol className="track-rows">{shown.map(song => <TrackRow key={song.id} song={song} {...rowFor(song)} playing={personal?.track.id === song.id} />)}</ol>
          {!shown.length && <p className="empty-note">{!songs.length ? 'No songs yet. Register a public audio URL in Upload.' : favoritesOnly ? 'No favorites match. Tap the heart on a song to save it.' : 'No songs match your search.'}</p>}
        </div>
      </section>}

      {tab === 'playlists' && <PlaylistsView playlists={playlists} library={activeSongs} busy={busy} rowFor={rowFor} golden={goldenColumn} actions={playlistActions} />}

      {tab === 'upload' && <RemoteUploadForm key={uploadKey} busy={busy}
        canPay={canPay && wallet.balance !== null && wallet.balance >= UPLOAD_PRICE}
        payProblem={!canPay ? walletProblem : 'Your wallet needs at least 10 JUKE. Claim JUKE from the wallet menu.'}
        supportsSunoImport={snapshot?.supportsSunoImport} registered={registered} onOpenLibrary={() => setTab('library')}
        inspectSuno={(url, signal) => authedRequest('/sources/suno/', { method: 'POST', body: { url }, signal })}
        submit={data => run(() => data.sourceUrl
          ? start('registerSunoSong', [data.sourceUrl, data.url, data.title, data.artist, data.durationMs], `Register Suno: ${data.title}`)
          : start('registerSong', [data.url, data.title, data.artist, data.durationMs], `Register: ${data.title}`))} />}

      {tab === 'mine' && <YourMusic snapshot={snapshot} now={chainNow} address={user.wallet_address} onUpload={() => setTab('upload')} />}

      {tab === 'history' && <VoteHistory account={user.wallet_address} titleOf={titleOf} nameOf={nameOf} />}

      {tab === 'local' && <LocalJukebox onBroadcast={setRoomPlayer} />}

      {tab === 'transactions' && <TransactionHistory titleOf={titleOf} />}

      {tab === 'profile' && <section className="page">
        <div className="card profile-card">
          <span className="avatar large" aria-hidden="true">{user.username.slice(0, 1).toUpperCase()}</span>
          <div className="profile-name"><h1>{user.username}</h1><p className="mono">{user.wallet_address || 'No wallet linked yet'}</p></div>
          <dl className="profile-stats"><div><dt>Uploads</dt><dd>{profile.uploads.length}</dd></div><div><dt>Playlists</dt><dd>{playlists.length}</dd></div><div><dt>Favorites</dt><dd>{favoriteCount}</dd></div></dl>
        </div>
        <VotingDelegation snapshot={snapshot} account={wallet.account} canPay={canPay} busy={busy} run={run} start={start}
          representedOwner={representedOwner} setRepresentedOwner={setRepresentedOwner} />
        <div className="card flush"><div className="card-head padded"><h2>Your Uploads ({profile.uploads.length})</h2></div>
          {profile.uploads.length ? <><TrackHeader golden={goldenColumn} /><ol className="track-rows">{profile.uploads.map(song => <TrackRow key={song.id} song={song} {...rowFor(song)} />)}</ol></>
            : <p className="empty-note">No songs registered by your linked wallet on this deployment yet.</p>}
        </div>
        <div className="card"><div className="card-head"><h2>Your Playlists ({playlists.length})</h2>
          <button type="button" className="btn small" onClick={() => setTab('playlists')}>Manage playlists</button></div>
          {playlists.length ? <ol className="plain-rows">{playlists.map(item => <li key={item.id}><div><strong>{item.title}</strong>
            <span className="track-meta">{plural(item.songs.length, 'track')} · {item.is_public ? 'shared by link' : 'private'}</span></div></li>)}</ol>
            : <p className="empty-note">No playlists yet.</p>}
        </div>
      </section>}
  </AppShell>
}
