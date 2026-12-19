import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { formatUnits } from 'ethers'
import { useAuth } from '../auth/auth-context.js'
import { useWallet, describeError } from '../web3/wallet-context.js'
import { WalletPanel } from '../components/WalletPanel.jsx'
import { GlobalPlayer } from '../components/GlobalPlayer.jsx'
import { LocalRoomEditor } from '../components/LocalRoomEditor.jsx'
import { RoomMembers } from '../components/RoomMembers.jsx'
import { parseInvite } from '../music/local-rooms.js'
import { confirmLocalAction, localAllowance, localErrorName, parseLocalAction, readLocalRound, readLocalSnapshot, roomForDraft } from '../web3/local-jukebox.js'

function messageFor(error) {
  return ({ OwnerOnly: 'Only the room owner can do that.', RoomIsClosed: 'This room is closed.', RoomRunning: 'Pause the room before changing its playlist or rules.',
    MemberOnly: 'Enable voting for your wallet first.', InvalidAdmission: 'The invitation permission expired. Enable voting again.',
    VoteLimit: 'This purchase exceeds the remaining vote cap for your wallet.', InvalidSong: 'This song is not eligible in this room and round.',
    ERC20InsufficientAllowance: 'Approve the required JUKE amount before this payment.',
    InvalidConfiguration: 'Check the room playlist and rules.' })[localErrorName(error)] || describeError(error)
}

export default function LocalJukeboxPage() {
  const { user, authedRequest } = useAuth()
  const route = useParams()
  const [config, setConfig] = useState(null), [error, setError] = useState('')
  useEffect(() => {
    let active = true
    authedRequest('/local/config/').then(value => { if (active) setConfig(value) }).catch(error => { if (active) setError(error.message) })
    return () => { active = false }
  }, [authedRequest])
  if (!config) return <main className="app-main local-workspace"><Link to="/dashboard">← Global jukebox</Link><h1>Local jukebox</h1>
    {error ? <p className="field-error" role="alert">{error}</p> : <p>Loading rooms…</p>}</main>
  return <LocalWorkspace key={`${user.id}:${config.contract_address}:${config.chain_epoch}:${route.roomId || route.invite || 'list'}`} config={config} />
}

function LocalWorkspace({ config }) {
  const { user, authedRequest, logout } = useAuth(), wallet = useWallet(), navigate = useNavigate()
  const location = useLocation()
  const { roomId, invite } = useParams()
  const [rooms, setRooms] = useState([]), [library, setLibrary] = useState([]), [playlists, setPlaylists] = useState([])
  const [room, setRoom] = useState(null), [snapshot, setSnapshot] = useState(null)
  const [title, setTitle] = useState(''), [joinCode, setJoinCode] = useState(invite || ''), [inviteCode, setInviteCode] = useState(location.state?.inviteCode || '')
  const [quantity, setQuantity] = useState('1'), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const [historySession, setHistorySession] = useState(''), [historyRound, setHistoryRound] = useState(''), [history, setHistory] = useState(null)
  const actionLock = useRef(false), pollLock = useRef(false)
  const key = `jukebox.local-action.${user.id}.${config.contract_address}.${config.chain_epoch}`
  const [pending, setPending] = useState(() => { try { return parseLocalAction(localStorage.getItem(key)) } catch { return null } })
  const pendingRef = useRef(pending)
  const canPay = wallet.ready && user.wallet_address?.toLowerCase() === wallet.account?.toLowerCase()
  const refreshList = useCallback(async () => {
    const [list, songs, profile] = await Promise.all([authedRequest('/local/rooms/'), authedRequest('/library/'), authedRequest('/profile/')])
    setRooms(list); setLibrary(songs); setPlaylists(profile.playlists)
  }, [authedRequest])
  useEffect(() => {
    const timer = setTimeout(() => { void refreshList().catch(error => setError(error.message)) }, 0)
    return () => clearTimeout(timer)
  }, [refreshList])
  const refreshRoom = useCallback(async () => {
    if (!roomId || !library.length || pollLock.current) return
    pollLock.current = true
    try {
      const metadata = await authedRequest(`/local/rooms/${roomId}/`)
      if (metadata.contract_address !== config.contract_address || metadata.chain_epoch !== config.chain_epoch) throw new Error('This room belongs to another deployment.')
      const value = metadata.onchain_id ? await readLocalSnapshot(config, metadata.onchain_id, user.wallet_address, library) : null
      // Route changes can finish an older request; only install it when it is still the requested room.
      setRoom({ ...metadata, requestRoute: roomId }); setSnapshot(value)
    } catch (error) {
      if (error.status === 403 || error.status === 404) { setRoom(null); setSnapshot(null) }
      throw error
    } finally { pollLock.current = false }
  }, [roomId, library, authedRequest, config, user.wallet_address])
  useEffect(() => {
    const update = () => refreshRoom().catch(error => setError(error.message))
    void update()
    const timer = setInterval(update, 2500)
    return () => clearInterval(timer)
  }, [refreshRoom])

  function save(action) {
    pendingRef.current = action; setPending(action)
    try { localStorage.setItem(key, JSON.stringify(action)) } catch { /* Retain the hash in memory. */ }
  }
  function clear() {
    pendingRef.current = null; setPending(null)
    try { localStorage.removeItem(key) } catch { /* A retained action can be checked again. */ }
  }
  function requireWallet() { if (!canPay) throw new Error('Connect the wallet linked to this account on the demo network.') }
  async function finish(action) {
    let current = action
    if (!current.hash) {
      requireWallet()
      setNotice('Confirm the transaction in MetaMask…')
      await wallet.sendLocal(config, current.method, current.args, async hash => { current = { ...current, hash }; save(current); setNotice('Waiting for the blockchain…') })
    }
    const event = await confirmLocalAction(config, current)
    if (current.method === 'createRoom') {
      const result = await authedRequest(`/local/rooms/${current.draft}/activate/`, { method: 'POST' })
      if (result.invite_code) setInviteCode(result.invite_code)
      navigate(`/local/rooms/${result.room.id}`, { state: { inviteCode: result.invite_code } })
    }
    clear(); setNotice('Confirmed.'); return event
  }
  async function transact(method, args, extra = {}) {
    requireWallet()
    if (pendingRef.current) throw new Error('Check or clear the saved action before starting another transaction.')
    const action = { method, args, ...extra, wallet: wallet.account.toLowerCase(), contract: config.contract_address, epoch: config.chain_epoch, hash: null }
    save(action); return finish(action)
  }
  async function approve(cost) {
    if (cost > 0n && await localAllowance(config, wallet.account) < cost) {
      setNotice(`Approve exactly ${formatUnits(cost, 18)} JUKE for this payment, then confirm the room action.`)
      await transact('approve', [cost.toString()])
    }
  }
  async function run(action) {
    if (actionLock.current) return
    actionLock.current = true; setBusy(true); setError(''); setNotice('')
    try { await action(); await refreshList(); await refreshRoom() }
    catch (error) { setError(messageFor(error)) }
    finally { actionLock.current = false; setBusy(false) }
  }
  async function activateDraft(draft) {
    const existing = await roomForDraft(config, user.wallet_address, draft.creation_key)
    if (existing === 0n) return false
    const result = await authedRequest(`/local/rooms/${draft.id}/activate/`, { method: 'POST' })
    navigate(`/local/rooms/${result.room.id}`, { state: { inviteCode: result.invite_code } })
    if (result.invite_code) setInviteCode(result.invite_code)
    return true
  }
  async function createRoom(selection) {
    requireWallet()
    if (!title.trim()) throw new Error('Enter a room name.')
    const draft = await authedRequest('/local/rooms/', { method: 'POST', body: { title: title.trim() } })
    if (await activateDraft(draft)) return
    await approve(BigInt(config.creation_price))
    await transact('createRoom', [draft.creation_key, selection.playlist, selection.rules], { draft: draft.id })
  }
  async function join() {
    const code = parseInvite(joinCode, window.location.origin)
    const result = await authedRequest('/local/join/', { method: 'POST', body: { code } })
    navigate(`/local/rooms/${result.id}`)
  }
  const visibleRoom = room?.requestRoute === roomId ? room : null
  const owner = visibleRoom?.is_owner && snapshot?.owner === user.wallet_address?.toLowerCase()
  const running = snapshot?.started && !snapshot.stopped && !snapshot.closed
  const votes = Number(quantity)
  const validQuantity = Number.isInteger(votes) && votes >= 1 && votes <= 1000
  const songTitle = id => library.find(song => song.onchain_id === id)?.title || `Song #${id}`
  const codeLink = code => `${window.location.origin}/local/join/${code}`
  return <div className="app-shell local-shell"><header className="app-header"><div className="header-inner"><Link className="brand-name" to="/local">Local jukebox</Link>
    <nav className="button-row" aria-label="Local navigation"><Link className="btn" to="/dashboard">Global jukebox</Link><Link className="btn" to="/transactions">Transactions</Link><span>{user.username}</span><button className="btn" onClick={logout}>Log out</button></nav></div></header>
    <main className="app-main local-workspace"><details className="card fold"><summary>Wallet</summary><WalletPanel /></details>
      {error && <p className="field-error" role="alert">{error}</p>}{notice && <p className="field-success" role="status">{notice}</p>}
      {pending && <article className="panel"><h2>Saved room transaction</h2><p>{pending.method} · {pending.hash || 'Awaiting wallet confirmation'}</p>
        <button className="button accent" disabled={busy} onClick={() => run(() => finish(pendingRef.current))}>Check / continue saved action</button>
        <button className="button" disabled={busy} onClick={() => { if (!pending.hash || window.confirm('Check the transaction before clearing it. Room creation can also be recovered from My rooms. Clear this record?')) clear() }}>Clear saved action</button></article>}
      {!roomId ? <>
        <section className="panel"><h1>Join a local jukebox</h1><p>Enter the invitation code or link from the room owner.</p>
          <form className="toolbar" onSubmit={event => { event.preventDefault(); void run(join) }}>
            <input aria-label="Room invitation code or link" required value={joinCode} onChange={event => setJoinCode(event.target.value)} placeholder="Invitation code or link" />
            <button className="button accent" disabled={busy}>Join room</button></form></section>
        <section><h2>My rooms</h2>{!rooms.length && <p>You have not created or joined a room yet.</p>}
          <ul className="track-list">{rooms.map(item => <li className="track" key={item.id}><div><strong>{item.title}</strong><p>{item.is_owner ? 'You own this room' : `Hosted by ${item.owner}`}</p></div>
            {item.onchain_id ? <Link className="button" to={`/local/rooms/${item.id}`}>Open room</Link> : <button className="button" disabled={busy || !canPay} onClick={() => run(async () => {
              if (!await activateDraft(item)) { setTitle(item.title); setNotice('This room has not been paid for yet. Complete the creation form below.') }
            })}>Recover creation</button>}</li>)}</ul></section>
        <section className="panel"><h2>Create a local jukebox · {formatUnits(config.creation_price, 18)} JUKE</h2>
          <p>One payment from your wallet to the platform. The room stays available until you close it; joining and live listening are free.</p>
          <p className="muted">An invite controls access in this app. Song URLs and on-chain activity remain public.</p>
          <label>Room name<input maxLength="120" value={title} disabled={busy} onChange={event => setTitle(event.target.value)} /></label>
          {library.length > 0 && <LocalRoomEditor library={library} playlists={playlists} disabled={busy} canSubmit={canPay}
            submit={selection => run(() => createRoom(selection))} label="Create room from wallet" />}
        </section>
      </> : !visibleRoom ? <p>Loading the room…</p> : !visibleRoom.onchain_id ? <p>This room is awaiting creation. <Link to="/local">Recover setup</Link></p> : <>
        <section><Link to="/local">← My rooms</Link><h1>{visibleRoom.title}</h1><p>Hosted by {visibleRoom.owner} · Session #{snapshot?.session}</p>
          {!owner && <button className="button" disabled={busy || (snapshot?.member && !canPay)} onClick={() => run(async () => {
            if (!window.confirm('Leave this room? Your existing votes and refund rights stay recorded. You can rejoin with a valid invite.')) return
            if (snapshot?.member) await transact('leaveRoom', [visibleRoom.onchain_id])
            await authedRequest(`/local/rooms/${roomId}/leave/`, { method: 'POST' })
            navigate('/local')
          })}>Leave room</button>}
          {snapshot?.closed ? <p className="notice">This room is closed. Existing results and payments remain available.</p> : <>
            <p className="notice">{running ? 'Live' : 'Paused / not started'} · {snapshot?.rules.tracksPerRound} songs per round · {snapshot && formatUnits(snapshot.rules.votePrice, 18)} JUKE per vote · cap {snapshot?.rules.maxVotes} votes per member per round.</p>
            {!snapshot?.member && <button className="button accent" disabled={busy || !canPay} onClick={() => run(async () => {
              const permit = await authedRequest(`/local/rooms/${roomId}/admission/`, { method: 'POST' })
              await transact('joinRoom', [visibleRoom.onchain_id, permit.expires_at, permit.nonce, permit.signature])
            })}>Enable voting for my wallet · no JUKE fee</button>}
            {owner && <div className="toolbar"><button className="button accent" disabled={busy || !canPay} onClick={() => run(() => transact(running ? 'pauseRoom' : 'startRoom', [visibleRoom.onchain_id]))}>{running ? 'Pause room' : 'Start room'}</button>
              <button className="button" disabled={busy || !canPay} onClick={() => run(async () => {
                if (!window.confirm('Close this room permanently? Unselected pending votes will be refunded. Already finalized selections keep their payments.')) return
                await transact('closeRoom', [visibleRoom.onchain_id])
              })}>Close room permanently</button>
              <button className="button" disabled={busy} onClick={() => run(async () => { const result = await authedRequest(`/local/rooms/${roomId}/invite/`, { method: 'POST' }); setInviteCode(result.invite_code) })}>Generate new invite</button></div>}
            {owner && inviteCode && <div className="panel"><p>Save this code now. Generating another invite disables this one for new joins; existing members stay joined.</p>
              <label>Invitation code<input readOnly value={inviteCode} onFocus={event => event.target.select()} /></label>
              <label>Invitation link<input readOnly value={codeLink(inviteCode)} onFocus={event => event.target.select()} /></label>
              <button className="button" onClick={() => run(async () => { await navigator.clipboard.writeText(codeLink(inviteCode)); setNotice('Invitation copied.') })}>Copy link</button></div>}
          </>}
        </section>
        {running && <section className="panel"><h2>Vote for local round #{snapshot.voting.id}</h2>
          <p>{snapshot.voting.open ? 'Voting is open. Highest votes play first; excluded votes return to their paying wallet.' : 'Voting is closed. Live playback continues while round updates finish.'}</p>
          <p>Projected next round: {snapshot.voting.projected.map(songTitle).join(' → ')}</p>
          <label>Votes per transaction<input type="number" min="1" max="1000" value={quantity} onChange={e => setQuantity(e.target.value)} /></label>
          <p>{snapshot.round?.spent || 0}/{snapshot.rules.maxVotes} votes used this round.</p>
          <ol className="track-list">{snapshot.playlist.map(id => {
            const candidate = snapshot.round?.candidates.find(item => item.id === id)
            return <li className="track" key={id}><div><strong>{songTitle(id)}</strong><p>{candidate?.votes || 0} votes · yours: {candidate?.mine || 0}</p></div>
              {snapshot.blocked.includes(id) ? <span className="badge plain">Vote in a later round</span> : <button className="button accent" disabled={busy || !canPay || !snapshot.member || !snapshot.voting.open || !validQuantity ||
                (snapshot.round?.spent || 0) + votes > snapshot.rules.maxVotes || wallet.balance < BigInt(votes) * snapshot.rules.votePrice} onClick={() => run(async () => {
                  await approve(BigInt(votes) * snapshot.rules.votePrice)
                  await transact('vote', [visibleRoom.onchain_id, snapshot.session, snapshot.voting.id, id, votes])
                })}>Vote +{quantity || 1}</button>}</li>
          })}</ol></section>}
        {owner && snapshot && !running && !snapshot.closed && <section className="panel"><h2>Playlist & room rules</h2>
          <p>Saving starts a new session version. Unselected votes from the paused session are refunded under that session’s original rules.</p>
          <LocalRoomEditor key={`${roomId}:${snapshot.session}`} library={library} playlists={playlists} initial={snapshot} disabled={busy} canSubmit={canPay}
            submit={selection => run(() => transact('configureRoom', [visibleRoom.onchain_id, selection.playlist, selection.rules]))} label="Save playlist and rules" />
        </section>}
        {owner && snapshot && <RoomMembers room={visibleRoom} closed={snapshot.closed} canPay={canPay} busy={busy} request={authedRequest} transact={transact} run={run} />}
        {snapshot && <section className="panel"><h2>Room results</h2><form className="toolbar" onSubmit={event => { event.preventDefault(); void run(async () => {
          const session = Number(historySession || snapshot.session), round = Number(historyRound || snapshot.lastFinalized)
          if (!Number.isInteger(session) || session < 1 || session > snapshot.session || !Number.isInteger(round) || round < 1) throw new Error('Enter valid session and round numbers.')
          setHistory(await readLocalRound(config, visibleRoom.onchain_id, session, round, user.wallet_address))
        }) }}>
          <label>Session<input type="number" min="1" max={snapshot.session} value={historySession || snapshot.session} onChange={e => setHistorySession(e.target.value)} /></label>
          <label>Round<input type="number" min="1" value={historyRound || snapshot.lastFinalized || 1} onChange={e => setHistoryRound(e.target.value)} /></label>
          <button className="button" disabled={busy}>Read results</button></form>
          {history && <><p>{history.cancelled ? 'Cancelled: pending votes refunded.' : `Selected: ${history.selected.map(songTitle).join(' → ')}`}</p>
            <p>{history.paid ? 'Payments and refunds complete.' : 'Payments/refunds pending.'}</p>
            {history.candidates.map(item => <p key={item.id}>{songTitle(item.id)} · {item.votes} votes · yours: {item.mine} · {history.finalized ? history.selected.includes(item.id) ? 'Uploader payment' : 'Full JUKE refund' : 'Awaiting selection'}</p>)}</>}
          {snapshot.canAdvance && <button className="button" disabled={busy || !canPay} onClick={() => run(async () => { requireWallet(); await wallet.sendLocal(config, 'advance', [visibleRoom.onchain_id]) })}>Update local rounds</button>}
          {snapshot.payment.round > 0 && <button className="button" disabled={busy || !canPay} onClick={() => run(async () => {
            requireWallet(); await wallet.sendLocal(config, 'processPayouts', [visibleRoom.onchain_id, snapshot.payment.session, snapshot.payment.round, 32])
          })}>Process room payments / refunds</button>}
        </section>}
      </>}
    </main>{visibleRoom && <GlobalPlayer broadcast={snapshot} refresh={refreshRoom} label={`LOCAL JUKEBOX · ${visibleRoom.title}`} />}
  </div>
}
