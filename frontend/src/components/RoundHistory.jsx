import { useEffect, useState } from 'react'
import { readArchive } from '../web3/jukebox.js'
import { rankOwners, rankSongs } from '../music/charts.js'

export function RoundHistory({ snapshot, account }) {
  const [roundId, setRoundId] = useState('')
  const [result, setResult] = useState(null)
  const [revision, setRevision] = useState(0)
  const latest = (snapshot?.rounds.current.id || 1) - 1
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
  return <section><h1>Round history & charts</h1>
    <p className="section-help">Charts rank total paid votes, then paid listens, then newer registrations. Delegated votes are already included in total votes. Broadcast selection keeps its vote-only order.</p>
    {latest < 1 ? <p>No completed voting windows yet.</p> : <>
      <form className="toolbar" onSubmit={event => { event.preventDefault(); setRevision(value => value + 1) }}>
        <label>Completed round<input aria-label="History round" type="number" min="1" max={latest} value={roundId || latest} onChange={event => setRoundId(event.target.value)} /></label>
        <button className="button" disabled={loading}>Refresh round</button>
        <button className="button" type="button" disabled={loading || selected <= 1} onClick={() => setRoundId(String(selected - 1))}>Older</button>
        <button className="button" type="button" disabled={loading || selected >= latest} onClick={() => setRoundId(String(selected + 1))}>Newer</button>
      </form>
      {loading && <p role="status">Reading on-chain history…</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
      {archive && <>
        <p className="notice">Round #{archive.round.id} · voting ended {new Date(archive.round.ends_at).toLocaleString()} · {archive.round.finalized ? `${archive.round.used_seconds}s selected / ${archive.windowSeconds}s` : 'Awaiting finalization'} · {archive.round.payouts_complete ? 'Payments/refunds complete' : 'Payments/refunds pending'}</p>
        <h2>Song chart</h2>
        <ol className="track-list">{chart.map((item, index) => <li className="track" key={item.id}>
          <span className="track-number">{index + 1}</span><div className="track-info"><strong>{item.song.title}</strong>
            <span className="muted">{item.votes} votes ({item.delegated} delegated) · {item.listens} paid listens</span>
            <span>{!item.votes ? 'Listens only' : !archive.round.finalized ? 'Awaiting selection' : archive.round.selected.includes(item.id)
              ? `Selected · creator payment ${archive.round.payouts_complete ? 'complete' : 'pending'}`
              : `Excluded · full JUKE refund ${archive.round.payouts_complete ? 'complete' : 'pending'}`}</span>
          </div></li>)}</ol>{!chart.length && <p>No paid votes or listens in this round.</p>}
        <h2>Uploader chart</h2><ol className="track-list">{owners.map((owner, index) => <li className="track" key={owner.address}>
          <span className="track-number">{index + 1}</span><div className="track-info"><strong className="transaction-hash">{owner.address}</strong>
            <span className="muted">{owner.votes} votes ({owner.delegated} delegated) · {owner.listens} paid listens · {owner.tracks} active tracks</span></div>
        </li>)}</ol>
        <h2>Selected playback order</h2><ol>{archive.round.selected.map(id => <li key={id}>{archive.stats.find(item => item.id === id)?.song.title}</li>)}</ol>
        <h2>Your vote results</h2>{archive.round.candidates.filter(item => item.my_votes > 0).map(item => <p key={item.id}>
          {item.song.title} · {item.my_votes} votes funded by your wallet · {!archive.round.finalized ? 'Selection pending'
            : item.selected ? `Uploader payment ${archive.round.payouts_complete ? 'complete' : 'pending'}`
            : `Full JUKE refund to your wallet ${archive.round.payouts_complete ? 'complete' : 'pending'}`}
        </p>)}
      </>}
    </>}
  </section>
}
