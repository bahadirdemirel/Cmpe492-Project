import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { juke, timeOf, TYPE_LABELS } from '../music/ledger.js'

const PAGE = 50
// Colour groups for the type badges: money moving between people, coins created or destroyed, and system steps.
const TONE = { faucet: 'mint', upload: 'pay', vote: 'pay', delegated: 'pay', golden: 'gold', listen: 'pay', payout: 'back', refund: 'back',
  round: 'system', start: 'system', delegation: 'system', transfer: 'pay',
  room_fee: 'pay', room_vote: 'pay', room_payout: 'back', room_refund: 'back' }

/** A username with its short address, a plain address, or a system party such as "Voting escrow". */
export function Party({ party }) {
  if (!party) return <span className="faint">—</span>
  return <span className={`party ${party.kind}`}><strong>{party.label}</strong>{party.address && <span className="mono">{party.address}</span>}</span>
}

function details(row, titleOf, nameOf, roomOf) {
  if (row.type === 'round') return row.selected.map(titleOf).join(', ')
  if (row.type === 'delegation') return `Up to ${row.votesPerRound} votes per round`
  const song = row.songId ? titleOf(row.songId) : ''
  if (row.roomId) {
    const room = `${roomOf(row.roomId)}${row.localRound ? ` · round #${row.localRound}` : ''}`
    if (row.type === 'room_fee') return `${room} created`
    return `${room} · ${row.type === 'room_vote' ? `${row.quantity} × ` : ''}${song}`
  }
  if (row.type === 'vote' || row.type === 'delegated') {
    const by = row.type === 'delegated' ? ` · placed by ${nameOf(row.by).label}` : ''
    return `${row.quantity} × ${song}${by}`
  }
  if (row.type === 'golden') return `★ ${song} plays first · ${juke(row.creatorShare)} to the uploader, ${juke(row.platformShare)} to the platform`
  if (row.type === 'upload') return `${song}${row.suno ? ' · Suno' : ''}`
  return song
}

/** Every money movement and system step, newest first, with a type filter and a pause for reading. */
export function TransactionsTable({ rows, titleOf, nameOf, roomOf }) {
  const [filter, setFilter] = useState('all')
  const [frozen, setFrozen] = useState(null)
  const [limit, setLimit] = useState(PAGE)
  const source = frozen || rows
  const counts = source.reduce((all, row) => ({ ...all, [row.type]: (all[row.type] || 0) + 1 }), {})
  const shown = (filter === 'all' ? source : source.filter(row => row.type === filter))
  const types = Object.keys(TYPE_LABELS).filter(type => counts[type])
  return <div className="card flush">
    <div className="card-head padded">
      <div><h2>Live Transactions</h2>
        <p className="card-help">Every JUKE movement on the global and local jukeboxes, newest first. {frozen ? 'Paused: new transactions are not added.' : 'Updates every few seconds.'}</p></div>
      <button type="button" className={`btn small ${frozen ? 'primary' : ''}`} onClick={() => setFrozen(frozen ? null : rows)}>
        {frozen ? '▶ Resume live updates' : '❚❚ Pause'}</button>
    </div>
    <div className="type-filter" role="group" aria-label="Transaction type">
      <button type="button" className={filter === 'all' ? 'on' : ''} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All ({source.length})</button>
      {types.map(type => <button key={type} type="button" className={filter === type ? 'on' : ''} aria-pressed={filter === type}
        onClick={() => setFilter(type)}>{TYPE_LABELS[type]} ({counts[type]})</button>)}
    </div>
    <div className="table-scroll">
      <table className="data-table">
        <thead><tr><th>Time</th><th>Type</th><th>From</th><th>To</th><th className="num">Amount</th><th>Details</th><th className="num">Round</th><th>Transaction</th></tr></thead>
        <tbody>{shown.slice(0, limit).map(row => <tr key={row.key} className="fresh">
          <td className="mono">{timeOf(row.at)}</td>
          <td><span className={`type-badge ${TONE[row.type]}`}>{TYPE_LABELS[row.type]}</span></td>
          <td><Party party={row.from && nameOf(row.from)} /></td>
          <td><Party party={row.to && nameOf(row.to)} /></td>
          <td className="num mono">{row.amount === null ? '—' : `${juke(row.amount)} JUKE`}</td>
          <td className="details">{details(row, titleOf, nameOf, roomOf)}</td>
          <td className="num">{row.roundId ? `#${row.roundId}` : '—'}</td>
          <td className="mono faint" title={row.tx}>{row.tx.slice(0, 10)}…</td>
        </tr>)}</tbody>
      </table>
      {!shown.length && <p className="empty-note">No transactions yet.</p>}
    </div>
    {shown.length > limit && <div className="table-more"><button type="button" className="btn small" onClick={() => setLimit(limit + PAGE)}>
      Show {Math.min(PAGE, shown.length - limit)} more</button></div>}
  </div>
}

/** Results of every fixed round, newest first. */
export function RoundsTable({ results, titleOf, now }) {
  const [limit, setLimit] = useState(15)
  const navigate = useNavigate()
  return <div className="card flush">
    <div className="card-head padded"><div><h2>Past Round Results</h2>
      <p className="card-help">Voted songs are marked ★ with their votes in brackets; a gold Golden tag marks the Golden Vote song; the rest came from the rotation line. Click a finished round for every vote, voter and paid listen.</p></div></div>
    <div className="table-scroll">
      <table className="data-table">
        <thead><tr><th>Round</th><th>Played</th><th>Songs</th><th className="num">Votes</th><th className="num">Voters</th>
          <th className="num">Listens</th><th className="num">To Creators</th><th className="num">Refunded</th><th>Payments</th><th>Details</th></tr></thead>
        <tbody>{results.slice(0, limit).map(round => {
          const state = round.startMs > now ? 'Upcoming' : round.endMs > now ? 'Playing' : null
          const open = () => { if (!state) navigate(`/admin-panel/rounds/${round.id}`) }
          return <tr key={round.id} className={state ? '' : 'clickable'} onClick={open}>
            <td><strong>#{round.id}</strong></td>
            <td className="mono">{timeOf(round.startMs)}–{timeOf(round.endMs)}{state && <span className={`type-badge round-state ${state === 'Playing' ? 'live' : 'system'}`}>{state}</span>}</td>
            <td className="details">{round.selected.map((id, index) => <span key={id} className={index < round.votedCount ? 'voted-song' : ''}>
              {round.golden?.songId === id ? <span className="golden-pill" title="Golden Vote">★ Golden</span>
                : index < round.votedCount ? '★ ' : ''}{titleOf(id)}{index < round.votedCount ? ` (${round.songVotes[id] || 0})` : ''}
              {index < round.selected.length - 1 ? ', ' : ''}</span>)}</td>
            <td className="num">{round.votes}</td><td className="num">{round.voters}</td><td className="num">{round.listens}</td>
            <td className="num">{juke(round.paidOut)}</td><td className="num">{juke(round.refunded)}</td>
            <td>{state ? <span className="faint">—</span> : round.paymentsDone
              ? <span className="health good">✓ Complete</span> : <span className="health warn">! Pending</span>}</td>
            <td>{state ? <span className="faint">After the round</span>
              : <Link to={`/admin-panel/rounds/${round.id}`} className="details-link" onClick={event => event.stopPropagation()}>Details →</Link>}</td>
          </tr>
        })}</tbody>
      </table>
      {!results.length && <p className="empty-note">No rounds yet.</p>}
    </div>
    {results.length > limit && <div className="table-more"><button type="button" className="btn small" onClick={() => setLimit(results.length)}>
      Show all {results.length} rounds</button></div>}
  </div>
}
