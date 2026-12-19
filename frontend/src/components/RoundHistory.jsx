import { useEffect, useState } from 'react'
import { readArchive } from '../web3/jukebox.js'
import { rankOwners, rankSongs } from '../music/charts.js'
import { plural } from '../music/rounds.js'

const timeOfDay = ms => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })

export function RoundHistory({ snapshot, account, nameOf = address => address }) {
  const [roundId, setRoundId] = useState('')
  const [result, setResult] = useState(null)
  const [revision, setRevision] = useState(0)
  const latest = snapshot?.lastFinalizedRound || 0
  const selected = Number(roundId || latest)
  const epoch = snapshot?.epoch
  const requestKey = `${epoch}:${selected}:${account}:${revision}`
  const archive = result?.key === requestKey ? result.archive : null
  const error = result?.key === requestKey ? result.error : ''
  const loading = Boolean(selected && epoch && result?.key !== requestKey)
  useEffect(() => {
    if (!selected || !epoch) return
    let active = true
    readArchive(selected, account).then(value => { if (active) setResult({ key: requestKey, archive: value }) })
      .catch(err => { if (active) setResult({ key: requestKey, error: err.shortMessage || err.message }) })
    return () => { active = false }
  }, [selected, epoch, account, requestKey])
  const chart = archive ? rankSongs(archive.stats) : []
  const owners = archive ? rankOwners(archive.stats) : []
  const mine = archive ? archive.round.candidates.filter(item => item.my_votes > 0) : []
  const payouts = archive?.round.payouts_complete ? 'complete' : 'pending'
  return <section className="page">
    <div className="page-head">
      <div><h1>Round history and charts</h1>
        <p className="card-help">Charts rank paid votes, then paid listens, then newer uploads. Delegated votes are included in the totals. Round selection uses votes only.</p></div>
      {latest >= 1 && <form className="history-nav" onSubmit={event => { event.preventDefault(); setRevision(value => value + 1) }}>
        <button className="btn" type="button" disabled={loading || selected <= 1} onClick={() => setRoundId(String(selected - 1))}>← Older</button>
        <label className="round-input">Round<input aria-label="History round" type="number" min="1" max={latest} value={roundId || latest} onChange={event => setRoundId(event.target.value)} /></label>
        <button className="btn" type="button" disabled={loading || selected >= latest} onClick={() => setRoundId(String(selected + 1))}>Newer →</button>
        <button className="btn" disabled={loading}>Refresh</button>
      </form>}
    </div>
    {latest < 1 ? <div className="card empty-card"><p>No finished rounds yet. The history starts with round #1.</p></div> : <>
      {loading && <p className="card-help" role="status">Reading on-chain history…</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
      {archive && <>
        <div className="card summary-card">
          <div><span className="summary-label">Round</span><strong>#{archive.round.id}</strong></div>
          <div><span className="summary-label">Played</span><strong>{timeOfDay(archive.round.starts_at)}–{timeOfDay(archive.round.ends_at)}</strong></div>
          <div><span className="summary-label">Length</span><strong>{archive.round.seconds} s</strong></div>
          <div><span className="summary-label">Songs</span><strong>{archive.round.voted_count} voted · {archive.round.selected.length - archive.round.voted_count} rotation</strong></div>
          <div><span className="summary-label">Payments</span><strong className={archive.round.payouts_complete ? 'good' : ''}>{archive.round.payouts_complete ? 'Complete' : 'Pending'}</strong></div>
        </div>
        <div className="card">
          <h2>Played in order</h2>
          <ol className="played-order">{archive.round.selected.map(id => <li key={id}>{archive.stats.find(item => item.id === id)?.song.title}</li>)}</ol>
        </div>
        <div className="history-grid">
          <div className="card flush"><div className="card-head padded"><h2>Song chart</h2></div>
            <ol className="plain-rows">{chart.map((item, index) => <li key={item.id}><span className="track-index">{index + 1}</span><div>
              <strong>{item.song.title}</strong>
              <span className="track-meta">{plural(item.votes, 'vote')} ({item.delegated} delegated) · {plural(item.listens, 'paid listen')}</span>
              <span className={`result ${archive.round.selected.includes(item.id) ? 'good' : ''}`}>{!item.votes ? 'Listens only' : !archive.round.finalized ? 'Awaiting selection' : archive.round.selected.includes(item.id)
                ? `Played · creator payment ${payouts}` : `Not selected · full refund ${payouts}`}</span>
            </div></li>)}</ol>{!chart.length && <p className="empty-note">No paid votes or listens in this round.</p>}
          </div>
          <div className="card flush"><div className="card-head padded"><h2>Uploader chart</h2></div>
            <ol className="plain-rows">{owners.map((owner, index) => <li key={owner.address}><span className="track-index">{index + 1}</span><div>
              <strong>{nameOf(owner.address)}</strong>
              <span className="track-meta">{plural(owner.votes, 'vote')} ({owner.delegated} delegated) · {plural(owner.listens, 'paid listen')} · {plural(owner.tracks, 'active track')}</span>
            </div></li>)}</ol>{!owners.length && <p className="empty-note">No uploader activity in this round.</p>}
          </div>
        </div>
        <div className="card"><h2>Your votes in this round</h2>
          {mine.length ? <ol className="plain-rows">{mine.map(item => <li key={item.id}><div><strong>{item.song.title}</strong>
            <span className="track-meta">{plural(item.my_votes, 'vote')} from your wallet · {!archive.round.finalized ? 'selection pending'
              : item.selected ? `uploader payment ${payouts}` : `full JUKE refund to your wallet ${payouts}`}</span></div></li>)}</ol>
            : <p className="empty-note">You did not vote in this round.</p>}
        </div>
      </>}
    </>}
  </section>
}
