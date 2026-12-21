import { useMemo } from 'react'
import { Link, useParams } from 'react-router'
import { AdminHeader } from '../components/AdminHeader.jsx'
import { Party } from '../components/AdminTables.jsx'
import { juke, roundDetail, timeOf } from '../music/ledger.js'
import { formatClock, plural } from '../music/rounds.js'
import { useAdminData } from './useAdminData.js'

function Outcome({ played, settled }) {
  if (played) return <span className="health good">{settled ? '✓ Paid to creator' : 'Paid to creator · pending'}</span>
  return <span className="health refund">{settled ? '↩ Refunded' : '↩ Refund pending'}</span>
}

function Section({ title, help, children, empty }) {
  return <section className="card flush">
    <div className="card-head padded"><div><h2>{title}</h2>{help && <p className="card-help">{help}</p>}</div></div>
    {empty ? <p className="empty-note">{empty}</p> : <div className="table-scroll">{children}</div>}
  </section>
}

/** One finished round in full: lineup, vote ranking, every vote, every voter and every paid listen. */
export default function AdminRoundPage() {
  const id = Number(useParams().roundId)
  const { snapshot, ledger, rows, chainNow, titleOf, nameOf, errors } = useAdminData()
  const nextPayout = snapshot ? snapshot.payoutRound : null
  const detail = useMemo(() => Number.isInteger(id) ? roundDetail(rows, id, nextPayout) : null, [rows, id, nextPayout])
  const closed = round => round && chainNow && round.endMs <= chainNow
  const nextRound = rows.find(row => row.type === 'round' && row.roundId === id + 1)
  const uploaderOf = songId => snapshot?.songs.get(songId)?.uploader_address

  const nav = <div className="round-nav">
    <Link to="/admin-panel" className="btn small">← Admin Panel</Link>
    {id > 1 ? <Link to={`/admin-panel/rounds/${id - 1}`} className="btn small">← Round #{id - 1}</Link> : <span />}
    {closed(nextRound) ? <Link to={`/admin-panel/rounds/${id + 1}`} className="btn small">Round #{id + 1} →</Link> : <span />}
  </div>

  let body
  if (errors.chain) body = <p className="alert-strip error" role="alert">Could not read the blockchain: {errors.chain}</p>
  else if (!ledger || !snapshot) body = <p className="card-help" role="status">Reading the round from the blockchain…</p>
  else if (!detail) body = <div className="card empty-card"><p>Round #{id} has not been fixed yet.</p></div>
  else if (!closed(detail)) {
    const playing = detail.startMs <= chainNow
    body = <div className="card empty-card wait-card" role="status">
      <strong>Wait until the round is closed.</strong>
      <p>Round #{id} {playing ? 'is still playing' : 'has not started yet'}. Its details, including paid listens, appear when it ends
        at {timeOf(detail.endMs)} (in {formatClock((detail.endMs - chainNow) / 1000)}).</p>
    </div>
  } else body = <>
    <dl className="admin-stats">
      <div className="admin-stat"><dt>Played</dt><dd className="small">{timeOf(detail.startMs)}–{timeOf(detail.endMs)}</dd>
        <span>{plural(Math.round((detail.endMs - detail.startMs) / 1000), 'second')}</span></div>
      <div className="admin-stat"><dt>Songs</dt><dd>{detail.lineup.length}</dd><span>{detail.votedCount} voted · {detail.lineup.length - detail.votedCount} rotation</span></div>
      <div className="admin-stat"><dt>Votes</dt><dd>{detail.totals.votes}</dd><span>from {plural(detail.voters.length, 'voter')} · {juke(detail.totals.spent)} JUKE</span></div>
      <div className="admin-stat"><dt>JUKE To Creators</dt><dd>{juke(detail.totals.paidOut)}</dd><span>votes for the played songs</span></div>
      <div className="admin-stat"><dt>JUKE Refunded</dt><dd>{juke(detail.totals.refunded)}</dd><span>votes for songs that did not play</span></div>
      <div className="admin-stat"><dt>Paid Listens</dt><dd>{detail.totals.listens}</dd><span>{juke(detail.totals.listenAmount)} JUKE to uploaders</span></div>
      <div className="admin-stat"><dt>Payments</dt><dd className={detail.paymentsDone ? 'good' : 'warn'}>{detail.paymentsDone ? '✓ Complete' : '! Pending'}</dd>
        <span>{detail.paymentsDone ? 'payouts and refunds sent' : 'the keeper has not processed them yet'}</span></div>
    </dl>

    <div className={`card golden-line ${detail.golden ? '' : 'none'}`}>
      {detail.golden ? <>
        <span className="golden-star" aria-hidden="true">★</span>
        <p><strong>Golden Vote</strong> · <strong title={detail.golden.voter}>{nameOf(detail.golden.voter).label}</strong> put <strong>{titleOf(detail.golden.songId)}</strong> first
          at {timeOf(detail.golden.at)}. Paid {juke(detail.golden.amount)} JUKE: {juke(detail.golden.creatorShare)} to the uploader, {juke(detail.golden.platformShare)} to the platform.</p>
      </> : <p className="faint">No Golden Vote for this round.</p>}
    </div>

    <Section title="Played Lineup" help="The 3 songs of this round in playing order. A Golden Vote song plays first, then the voted songs; free places come from the rotation line.">
      <table className="data-table">
        <thead><tr><th className="num">#</th><th>Song</th><th>Uploader</th><th>Source</th><th className="num">Votes</th><th className="num">Paid To Creator</th></tr></thead>
        <tbody>{detail.lineup.map(song => <tr key={song.id}>
          <td className="num">{song.order}</td><td><strong>{titleOf(song.id)}</strong></td>
          <td>{uploaderOf(song.id) ? <Party party={nameOf(uploaderOf(song.id))} /> : '—'}</td>
          <td>{song.golden ? <span className="type-badge gold">★ Golden Vote</span> : song.voted ? <span className="type-badge pay">★ Voted</span> : <span className="type-badge system">Rotation</span>}</td>
          <td className="num">{song.votes}</td><td className="num">{song.voted ? `${juke(song.paidOut)} JUKE` : '—'}</td>
        </tr>)}</tbody>
      </table>
    </Section>

    <Section title="Vote Ranking" empty={!detail.ranking.length && 'Nobody voted for this round. All 3 songs came from the rotation line.'}
      help={`Every song that got votes for round #${id}. The top ${detail.votedCount || 3} play; on a tie, the song whose first vote came earlier wins.`}>
      <table className="data-table">
        <thead><tr><th className="num">Rank</th><th>Song</th><th className="num">Votes</th><th className="num">Voters</th><th>First Vote</th><th>Result</th></tr></thead>
        <tbody>{detail.ranking.map(song => <tr key={song.id}>
          <td className="num">{song.rank}</td><td><strong>{titleOf(song.id)}</strong></td>
          <td className="num">{song.votes}</td><td className="num">{song.voters}</td><td className="mono">{timeOf(song.firstAt)}</td>
          <td className="details">{song.played ? <span className="type-badge live">Played</span> : <span className="type-badge system">Not selected</span>}{' '}
            <Outcome played={song.played} settled={detail.paymentsDone} />
            {song.tieLostTo.length > 0 && <span className="tie-note">Tied with {song.tieLostTo.map(titleOf).join(', ')}, whose first vote came earlier.</span>}</td>
        </tr>)}</tbody>
      </table>
    </Section>

    <Section title="Every Vote" empty={!detail.votes.length && 'No votes.'}
      help={`Votes for round #${id} were bought while round #${id - 1} was playing. Each vote costs 1 JUKE.`}>
      <table className="data-table">
        <thead><tr><th>Time</th><th>Voter</th><th>Song</th><th className="num">Votes</th><th className="num">Cost</th><th>Placed By</th><th>Result</th></tr></thead>
        <tbody>{detail.votes.map(row => <tr key={row.key}>
          <td className="mono">{timeOf(row.at)}</td><td><Party party={nameOf(row.from)} /></td><td>{titleOf(row.songId)}</td>
          <td className="num">{row.quantity}</td><td className="num">{juke(row.amount)} JUKE</td>
          <td>{row.by ? <Party party={nameOf(row.by)} /> : <span className="faint">Themselves</span>}</td>
          <td><Outcome played={row.outcome === 'paid'} settled={row.settled} /></td>
        </tr>)}</tbody>
      </table>
    </Section>

    <Section title="Voters" empty={!detail.voters.length && 'No voters.'} help="What each voter spent on this round and where the JUKE went.">
      <table className="data-table">
        <thead><tr><th>Voter</th><th className="num">Votes</th><th className="num">Songs</th><th className="num">Spent</th><th className="num">To Creators</th><th className="num">Refunded</th></tr></thead>
        <tbody>{detail.voters.map(voter => <tr key={voter.address}>
          <td><Party party={nameOf(voter.address)} /></td><td className="num">{voter.votes}</td><td className="num">{voter.songs}</td>
          <td className="num">{juke(voter.spent)} JUKE</td><td className="num">{juke(voter.toCreators)} JUKE</td>
          <td className="num">{detail.paymentsDone ? `${juke(voter.refunded)} JUKE` : 'pending'}</td>
        </tr>)}</tbody>
      </table>
    </Section>

    <Section title="Paid Listens During This Round" empty={!detail.listens.length && 'Nobody paid for a listen while this round played.'}
      help={`Listens paid between ${timeOf(detail.startMs)} and ${timeOf(detail.endMs)}. Each costs 1 JUKE and goes straight to the uploader.`}>
      <table className="data-table">
        <thead><tr><th>Time</th><th>Listener</th><th>Song</th><th>Uploader (Paid)</th><th className="num">Amount</th><th>Transaction</th></tr></thead>
        <tbody>{detail.listens.map(row => <tr key={row.key}>
          <td className="mono">{timeOf(row.at)}</td><td><Party party={nameOf(row.from)} /></td><td>{titleOf(row.songId)}</td>
          <td><Party party={nameOf(row.to)} /></td><td className="num">{juke(row.amount)} JUKE</td>
          <td className="mono faint" title={row.tx}>{row.tx.slice(0, 10)}…</td>
        </tr>)}</tbody>
      </table>
    </Section>
  </>

  return <div className="admin-shell">
    <AdminHeader onAir={Boolean(snapshot?.current)} />
    <main className="admin-main">
      {nav}
      <div className="page-head"><div><h1>Round #{Number.isInteger(id) ? id : '?'}</h1>
        <p className="card-help">Who voted for which song, what played, where every JUKE went, and who paid for a listen while it played.</p></div></div>
      {body}
    </main>
  </div>
}
