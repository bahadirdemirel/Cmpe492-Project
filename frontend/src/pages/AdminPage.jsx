import { formatUnits } from 'ethers'
import { useCallback, useMemo, useState } from 'react'
import { useAuth } from '../auth/auth-context.js'
import { RankBars, RoundBars } from '../components/AdminCharts.jsx'
import { AdminHeader } from '../components/AdminHeader.jsx'
import { SERIES } from '../components/chart-colors.js'
import { RoundsTable, TransactionsTable } from '../components/AdminTables.jsx'
import { juke, ledgerTotals, roomTotals, roundResults, songTotals, uploaderTotals } from '../music/ledger.js'
import { formatClock, mmss, plural, votingPhase } from '../music/rounds.js'
import { useAdminData, usePoll } from './useAdminData.js'

const LINE_PREVIEW = 5

function since(thenMs, nowMs) {
  const seconds = Math.max(0, Math.round((nowMs - thenMs) / 1000))
  return seconds < 60 ? `${seconds} s ago` : seconds < 3600 ? `${Math.floor(seconds / 60)} min ago` : `${Math.floor(seconds / 3600)} h ago`
}

function Stat({ label, value, sub, accent }) {
  return <div className="admin-stat"><dt>{label}</dt><dd className={accent || ''}>{value}</dd>{sub && <span>{sub}</span>}</div>
}

function DemoUsersSwitch({ state, busy, toggle, error }) {
  if (!state) return <p className="card-help" role="status">Checking demo users…</p>
  if (!state.available) return <p className="demo-off">System is started without demo option</p>
  const active = !state.paused
  return <div className="demo-switch">
    <button type="button" role="switch" aria-checked={active} className={`switch ${active ? 'on' : ''}`} disabled={busy}
      onClick={() => toggle(active)}><span className="switch-knob" /></button>
    <div><strong>{active ? 'Active' : 'Paused'}</strong>
      <span className="card-help small">{active ? 'demo1–demo5 vote and listen on their own from round 3.' : 'demo1–demo5 are idle until you turn them back on.'}</span></div>
    {error && <p className="field-error" role="alert">{error}</p>}
  </div>
}

function LiveRound({ snapshot, now, titleOf }) {
  if (!snapshot) return <p className="card-help" role="status">Reading the jukebox…</p>
  const { current, voting } = snapshot
  if (!current || !voting) return <p className="empty-note">The broadcast has not started yet.</p>
  const rounds = [snapshot.rounds.earlier, snapshot.rounds.previous, snapshot.rounds.current]
  const playing = rounds.find(round => round?.id === current.round)
  // In the last seconds the keeper may already have fixed the next round.
  const fixedNext = voting.id > current.round + 1 ? rounds.find(round => round?.id === current.round + 1) : null
  const phase = votingPhase(voting, now)
  const open = phase.phase === 'open' && !fixedNext
  const seconds = open ? phase.secondsLeft : Math.max(0, ((playing?.ends_at || 0) - now) / 1000)
  const next = fixedNext
    ? fixedNext.selected.map((id, index) => ({ id, votes: fixedNext.candidates.find(item => item.id === id)?.votes || 0, voted: index < fixedNext.voted_count }))
    : voting.projected.map((id, index) => ({ id, votes: snapshot.rounds.current?.candidates.find(item => item.id === id)?.votes || 0, voted: index < voting.projectedVoted }))
  const start = Date.parse(current.starts_at), end = Date.parse(current.ends_at)
  const nowIndex = playing ? playing.selected.indexOf(current.song.id) : -1
  return <div className="admin-live">
    <div className="now-playing">
      <span className="card-help small">Now Playing</span>
      <strong>{current.song.title}</strong>
      <span className="track-meta">{current.song.artist} · {current.source === 'voted' ? 'Community vote' : 'Rotation line'}</span>
      <span className="progress-track" aria-hidden="true"><span className="progress-fill" style={{ width: `${Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100))}%` }} /></span>
      <span className="mono faint">{mmss((now - start) / 1000)} / {mmss((end - start) / 1000)}</span>
    </div>
    <div className={`status-pill ${open ? 'open' : 'locked'}`}><span className="dot" />{open ? 'Voting open for the next round' : 'Voting closed · the next round is fixed'}</div>
    <div className="countdown-box small"><span className="countdown-label">{open ? 'Voting closes in' : 'Next round starts in'}</span>
      <span className={`countdown ${open ? '' : 'locked'}`}>{formatClock(seconds)}</span></div>
    <div className="admin-lineups">
      <div><h3>Current Round</h3><ol className="lineup-list">{(playing?.selected || [current.song.id]).map((id, index) =>
        <li key={id} className={index === nowIndex ? 'now' : ''}><span>{titleOf(id)}</span>
          <span className="faint">{index < nowIndex ? 'Played' : index === nowIndex ? 'Now playing' : 'Up next'}</span></li>)}</ol></div>
      <div><h3>Next Round</h3><ol className="lineup-list">{next.map(item => <li key={item.id}><span>{titleOf(item.id)}</span>
        <span className="faint">{item.voted ? plural(item.votes, 'vote') : 'Rotation'}</span></li>)}</ol></div>
    </div>
  </div>
}

export default function AdminPage() {
  const { authedRequest } = useAuth()
  const [bots, setBots] = useState(null)
  const [botsBusy, setBotsBusy] = useState(false)
  const [botsError, setBotsError] = useState('')
  const [showLine, setShowLine] = useState(false)
  const { snapshot, ledger, stats, rows, chainNow, titleOf, nameOf, roomOf, errors } = useAdminData()
  const botsState = usePoll(useCallback(() => authedRequest('/admin-panel/demo-users/'), [authedRequest]), 5000)

  const newestFirst = useMemo(() => [...rows].reverse(), [rows])
  const totals = useMemo(() => ledgerTotals(rows), [rows])
  const rooms = useMemo(() => roomTotals(rows), [rows])
  const nextPayout = snapshot ? snapshot.payoutRound : null
  const results = useMemo(() => roundResults(rows, nextPayout), [rows, nextPayout])

  const botsView = bots || botsState.value
  async function toggleBots(active) {
    setBotsBusy(true); setBotsError('')
    try { setBots(await authedRequest('/admin-panel/demo-users/', { method: 'POST', body: { paused: active } })) }
    catch (err) { setBotsError(err.message) }
    finally { setBotsBusy(false) }
  }

  const songs = snapshot ? [...snapshot.songs.values()] : []
  const suno = songs.filter(song => song.source_url).length
  const lastRound = rows.findLast(row => row.type === 'round')
  const backlog = results.filter(round => round.endMs < chainNow && !round.paymentsDone).length
  const recentRounds = results.slice(0, 12).reverse()
  const topSongs = songTotals(rows).filter(song => song.votes > 0).slice(0, 8)
  const topUploaders = uploaderTotals(rows).slice(0, 6)
  const error = errors.chain

  return <div className="admin-shell">
    <AdminHeader onAir={Boolean(snapshot?.current)} />

    <main className="admin-main">
      <div className="page-head"><div><h1>Admin Panel</h1>
        <p className="card-help">Overview of users, songs, JUKE transfers and global rounds. Local jukebox rooms have their own tile and transaction types; they are not included in the global totals. Numbers update every few seconds.</p></div></div>
      {error && <p className="alert-strip error" role="alert">Could not read the blockchain: {error}</p>}

      <dl className="admin-stats">
        <Stat label="Songs" value={snapshot ? songs.length : '…'} sub={`${suno} from Suno · ${songs.length - suno} direct`} />
        <Stat label="Users" value={stats ? `${stats.users}${stats.demo_users ? ` (${stats.demo_users} demo)` : ''}` : '…'}
          sub={stats && `${stats.linked_wallets} wallets linked · ${stats.new_today} new today`} />
        <Stat label="JUKE From Faucet" value={ledger ? juke(totals.minted) : '…'} sub={plural(totals.claims, 'claim')} accent="cyan" />
        <Stat label="JUKE Burned" value={ledger ? juke(totals.burned) : '…'} sub={`${plural(totals.uploads, 'upload fee')} · ${plural(totals.golden, 'Golden Vote')}`} />
        <Stat label="JUKE In Global Voting Escrow" value={ledger ? juke(ledger.escrow) : '…'} sub="waiting to be paid out or refunded" />
        <Stat label="Paid Listens" value={ledger ? totals.listens : '…'} sub={`${juke(totals.listenAmount)} JUKE to uploaders`} />
        <Stat label="Global Votes" value={ledger ? totals.votes : '…'} sub={`${juke(totals.paidOut)} JUKE to creators · ${juke(totals.refunded)} refunded`} />
        <Stat label="JUKE In Circulation" value={ledger ? juke(ledger.supply) : '…'} sub="all wallets and contracts" />
        <Stat label="Playlists" value={stats ? stats.playlists : '…'} sub={stats && `${stats.public_playlists} shared · ${plural(stats.favorites, 'favorite')}`} />
        {stats?.local_jukebox && <Stat label="Local Rooms" value={ledger?.local ? rooms.rooms : '…'}
          sub={`${juke(rooms.fees)} JUKE room fees · ${plural(rooms.votes, 'room vote')}`} />}
      </dl>

      <div className="admin-grid">
        <section className="card"><div className="card-head"><h2>Global Live Broadcast</h2></div>
          <LiveRound snapshot={snapshot} now={chainNow} titleOf={titleOf} /></section>
        <div className="admin-side">
          <section className="card"><div className="card-head"><h2>Demo Users</h2></div>
            <DemoUsersSwitch state={botsView} busy={botsBusy} toggle={toggleBots} error={botsError || botsState.error} /></section>
          <section className="card"><div className="card-head"><h2>System Health</h2></div>
            <ul className="health-list">
              <li><span>Blockchain</span>{ledger ? <span className="health good">✓ Block #{ledger.block}</span> : <span className="health warn">! Not reachable</span>}</li>
              <li><span>Backend</span>{errors.stats ? <span className="health warn">! {errors.stats}</span> : <span className="health good">✓ Connected</span>}</li>
              <li><span>Last Round Fixed</span><span>{lastRound ? `#${lastRound.roundId} · ${since(lastRound.at, chainNow)}` : '—'}</span></li>
              <li><span>Keeper</span>{snapshot?.nextFinalize ? <span className="health warn">! Round #{snapshot.nextFinalize} waiting to be fixed</span>
                : <span className="health good">✓ Up to date</span>}</li>
              <li><span>Payments</span>{backlog ? <span className="health warn">! {plural(backlog, 'round')} waiting</span>
                : <span className="health good">✓ Up to date</span>}</li>
            </ul></section>
        </div>
      </div>

      <TransactionsTable rows={newestFirst} titleOf={titleOf} nameOf={nameOf} roomOf={roomOf} />

      <div className="admin-charts">
        <section className="card wide"><div className="card-head"><div><h2>Votes And Paid Listens Per Round</h2>
          <p className="card-help">The last {recentRounds.length} rounds. Hover a round for its numbers.</p></div></div>
          <RoundBars rounds={recentRounds.map(round => ({ id: round.id, votes: round.votes, listens: round.listens }))} /></section>
        <section className="card"><div className="card-head"><h2>Top Songs By Votes</h2></div>
          <RankBars color={SERIES.votes} empty="No votes yet."
            items={topSongs.map(song => ({ key: song.id, label: titleOf(song.id), value: song.votes, valueLabel: song.votes,
              detail: `${plural(song.votes, 'vote')} · ${plural(song.listens, 'paid listen')}` }))} /></section>
        <section className="card"><div className="card-head"><h2>Top Uploaders By JUKE Earned</h2></div>
          <RankBars color={SERIES.earned} empty="No earnings yet."
            items={topUploaders.map(owner => ({ key: owner.address, label: nameOf(owner.address).label, value: Number(formatUnits(owner.earned, 18)),
              valueLabel: juke(owner.earned), detail: `${plural(owner.listens, 'paid listen')} · ${plural(owner.payouts, 'creator payout')}` }))} /></section>
      </div>

      <RoundsTable results={results} titleOf={titleOf} now={chainNow} />

      <section className="card"><div className="card-head"><div><h2>Rotation Line</h2>
        <p className="card-help">Free places in a round come from the front of this line, so the first songs play next. Songs that play move to the end; new uploads join the end.</p></div></div>
        {snapshot ? <>
          <ol className="rotation-line">{(showLine ? snapshot.line : snapshot.line.slice(0, LINE_PREVIEW)).map((id, index) =>
            <li key={id}><span className="track-index">{index + 1}</span>
              <div><strong>{titleOf(id)}</strong><span className="track-meta">{snapshot.songs.get(id)?.artist}</span></div></li>)}</ol>
          {!snapshot.line.length && <p className="empty-note">No songs in the line yet.</p>}
          {snapshot.line.length > LINE_PREVIEW && <div className="table-more"><button type="button" className="btn small" onClick={() => setShowLine(!showLine)}>
            {showLine ? `Show first ${LINE_PREVIEW} only` : `Show all ${snapshot.line.length} songs`}</button></div>}
        </> : <p className="card-help">Reading…</p>}
      </section>
    </main>
  </div>
}
