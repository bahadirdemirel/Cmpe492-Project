import { formatJuke } from '../music/amounts.js'
import { useEffect, useState } from 'react'
import { SongCard } from './LiveStream.jsx'
import { TrackRow } from './TrackRow.jsx'
import { QuantityStepper } from './ui.jsx'
import { formatClock, plural } from '../music/rounds.js'

/** Local and global broadcasts use the same song cards, track rows and vote controls. */
export function LocalRoomBroadcast({ snapshot, library, quantity, setQuantity, voteAction }) {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => { const timer = setInterval(() => setNow(performance.now()), 1000); return () => clearInterval(timer) }, [])
  const songOf = id => library.find(song => song.onchain_id === id)
  const current = snapshot.current, playing = snapshot.playingRound
  const playingIds = playing?.selected.length ? playing.selected : current ? [current.song.onchain_id] : []
  const playingIndex = playingIds.indexOf(current?.song.onchain_id)
  const ids = snapshot.voting.projected
  const votesOf = id => snapshot.round?.candidates.find(item => item.id === id)?.votes || 0
  const maxVotes = Math.max(1, ...ids.map(votesOf))
  const count = Number(quantity), valid = Number.isInteger(count) && count >= 1 && count <= 1000
  const chainNow = snapshot.serverEpoch + Math.max(0, now - snapshot.receivedAt)
  const secondsLeft = Math.max(0, (snapshot.voting.closesAt - chainNow) / 1000)
  return <section className="live">
    <div className="card round-header"><div><div className="round-title"><h2>Live Now</h2>
      <span className={`status-pill ${snapshot.voting.open ? 'open' : 'locked'}`}><span className="dot" />
        {snapshot.rules.votingEnabled ? snapshot.voting.open ? 'Voting open' : 'Voting closed' : 'Playlist rotation'}</span></div>
      <p className="card-help">{snapshot.rules.tracksPerRound} songs per round · {formatJuke(snapshot.rules.votePrice, 18)} JUKE per vote · {snapshot.round?.spent || 0}/{snapshot.rules.maxVotes} votes used this round.</p>
    </div><div className="countdown-box" role="timer"><span className="countdown-label">Voting closes in</span><span className="countdown">{formatClock(secondsLeft)}</span></div></div>
    <div className="card"><div className="card-head"><div><h2>Current Round</h2><p className="card-help">Playing now, in this order.</p></div></div>
      <div className="lineup">{playingIds.map((id, index) => {
        const song = songOf(id), active = id === current?.song.onchain_id
        return <SongCard key={id} index={index} title={song?.title || `Song #${id}`} artist={song?.artist} duration={song?.duration}
          playing={active} highlight={active} badge={active ? 'Now playing' : index < playingIndex ? 'Played' : 'Up next'}
          foot={index < (playing?.votedCount || 0) ? 'Community vote' : 'From the room playlist'} />
      })}</div></div>
    <div className="card"><div className="card-head"><div><h2>Vote For Local Round #{snapshot.voting.id}</h2>
      <p className="card-help">Highest votes play first. Excluded votes return to their paying wallets.</p></div></div>
      <div className="lineup">{ids.map((id, index) => {
        const song = songOf(id), voted = index < snapshot.voting.voted
        return <SongCard key={id} index={index} title={song?.title || `Song #${id}`} artist={song?.artist} duration={song?.duration}
          highlight={voted} badge={voted ? plural(votesOf(id), 'vote') : 'Rotation default'} votes={voted ? votesOf(id) : undefined}
          maxVotes={maxVotes} foot={voted ? 'Chosen by voters' : 'From the room playlist'} vote={snapshot.voting.open ? voteAction(id) : null} />
      })}</div></div>
    <div className="card flush"><div className="card-head padded"><div><h2>Room Playlist</h2>
      <p className="card-help">Vote from the owner’s playlist. Your votes count toward this room’s current limit.</p></div>
      <QuantityStepper value={quantity} onChange={setQuantity} total={valid ? formatJuke(BigInt(count) * snapshot.rules.votePrice, 18) : '—'} /></div>
      <ol className="track-rows">{snapshot.playlist.map(id => {
        const song = songOf(id), yours = snapshot.round?.candidates.find(item => item.id === id)?.mine || 0
        return song && <TrackRow key={id} song={song} playing={id === current?.song.onchain_id}
          meta={`${song.artist || 'Unknown artist'} · ${plural(votesOf(id), 'vote')} · yours: ${yours}`} vote={voteAction(id)} />
      })}</ol></div>
  </section>
}
