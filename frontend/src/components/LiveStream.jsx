import { SONGS_PER_ROUND, VOTING_CUTOFF_SECONDS } from '../web3/config.js'
import { formatClock, mmss as clock, plural } from '../music/rounds.js'
import { TrackRow } from './TrackRow.jsx'
import { Equalizer, FavoriteButton } from './ui.jsx'

/** One song card; the current and the next round use the same look. */
export function SongCard({ index, title, artist, duration, badge, highlight, playing, votes, maxVotes, favorite, vote, foot }) {
  return <article className={`slot ${highlight ? 'voted' : ''} ${playing ? 'now' : ''}`}>
    <div className="slot-top">
      <span className="slot-number">{playing ? <Equalizer playing /> : index + 1}</span>
      <span className={`slot-badge ${highlight ? 'voted' : ''} ${playing ? 'live' : ''}`}>{badge}</span>
      {favorite && <FavoriteButton active={favorite.active} disabled={favorite.disabled} onClick={favorite.onClick} label={`Favorite ${title}`} />}
    </div>
    <div><strong className="slot-title">{title}</strong><span className="slot-artist">{artist || 'Unknown artist'}</span></div>
    {votes !== undefined && <span className="vote-bar" aria-hidden="true"><span style={{ width: `${maxVotes ? (votes / maxVotes) * 100 : 0}%` }} /></span>}
    <div className="slot-foot"><span>{clock(duration)}</span><span>{foot}</span></div>
    {vote && <button type="button" className={`vote-button ${vote.muted ? 'muted' : ''}`} disabled={vote.disabled} title={vote.title} onClick={vote.onClick}>{vote.label}</button>}
  </article>
}

/**
 * The live broadcast as listeners see it: the current round and the next round, nothing more.
 * `open` and `secondsLeft` come from the page, which also keeps voting closed once the next round is fixed.
 */
export function LiveStream({ snapshot, open, secondsLeft, songOf, titleOf, librarySongs, voteAction, favoriteFor, stepper, keeper }) {
  if (!snapshot) return <section className="card empty-card" role="status">Reading the jukebox…</section>
  const voting = snapshot.voting
  if (!voting) return <section className="card empty-card">
    <h1>The broadcast has not started yet</h1>
    <p>It starts once the library has at least {2 * SONGS_PER_ROUND} songs. Upload a song to help it start.</p>
  </section>

  const { earlier, previous, current } = snapshot.rounds
  const playingId = snapshot.current?.round
  const roundById = id => [earlier, previous, current].find(round => round?.id === id)
  const playingRound = playingId ? roundById(playingId) : null
  // In the last seconds the keeper may already have fixed the next round; then show that fixed lineup.
  const fixedNext = playingId && voting.id > playingId + 1 ? roundById(playingId + 1) : null
  const next = fixedNext
    ? { ids: fixedNext.selected, voted: fixedNext.voted_count, candidates: fixedNext.candidates }
    : { ids: voting.projected, voted: voting.projectedVoted, candidates: current?.candidates || [] }
  const votesOf = (round, id) => round?.candidates.find(item => item.id === id)?.votes || 0
  const nextVotes = id => next.candidates.find(item => item.id === id)?.votes || 0
  const maxNext = Math.max(0, ...next.ids.slice(0, next.voted).map(nextVotes))
  const songFor = id => librarySongs.find(song => song.onchain_id === id)
  const nowId = snapshot.current?.song.id
  const nowIndex = playingRound ? playingRound.selected.indexOf(nowId) : -1

  return <section className="live">
    <div className="card round-header">
      <div>
        <div className="round-title">
          <h1>Live now</h1>
          <span className={`status-pill ${open ? 'open' : 'locked'}`}>
            <span className="dot" />{open ? 'Voting open for the next round' : 'Voting closed · the next round is fixed'}
          </span>
        </div>
        <p className="card-help">Each round plays {SONGS_PER_ROUND} songs back to back. While the current round plays, vote for the next one until {VOTING_CUTOFF_SECONDS} seconds before it ends. The top {SONGS_PER_ROUND} play; every other vote is refunded in full.</p>
      </div>
      <div className="countdown-box" role="timer" aria-live="off">
        <span className="countdown-label">{open ? 'Voting closes in' : 'Next round starts in'}</span>
        <span className={`countdown ${open ? '' : 'locked'}`}>{formatClock(secondsLeft)}</span>
      </div>
    </div>

    <div className="card">
      <div className="card-head"><div><h2>Current round</h2><p className="card-help">Playing now, in this order.</p></div></div>
      <div className="lineup">{playingRound ? playingRound.selected.map((id, index) => {
        const song = songOf(id), voted = index < playingRound.voted_count, playing = id === nowId
        return <SongCard key={id} index={index} title={titleOf(id)} artist={song?.artist} duration={song?.duration}
          playing={playing} highlight={playing}
          badge={playing ? 'Now playing' : index < nowIndex ? 'Played' : 'Up next'}
          favorite={favoriteFor(id)}
          foot={voted ? `Community vote · ${plural(votesOf(playingRound, id), 'vote')}` : 'From the rotation line'} />
      }) : snapshot.current ? <SongCard index={0} title={snapshot.current.song.title} artist={snapshot.current.song.artist}
        duration={snapshot.current.song.duration} playing highlight badge="Now playing" favorite={favoriteFor(nowId)}
        foot={snapshot.current.source === 'voted' ? 'Community vote' : 'From the rotation line'} />
        : <p className="empty-note">Nothing is playing right now.</p>}</div>
    </div>

    <div className="card">
      <div className="card-head">
        <div><h2>Next round</h2>
          <p className="card-help">{open ? `The ${SONGS_PER_ROUND} most-voted songs play next. Empty places come from the rotation line.` : 'Fixed. These songs play when the current round ends.'}</p></div>
      </div>
      <div className="lineup">{next.ids.map((id, index) => {
        const song = songOf(id), voted = index < next.voted, library = songFor(id)
        return <SongCard key={id} index={index} title={titleOf(id)} artist={song?.artist} duration={song?.duration}
          highlight={voted} badge={voted ? plural(nextVotes(id), 'vote') : 'Rotation default'}
          votes={voted ? nextVotes(id) : undefined} maxVotes={maxNext} favorite={favoriteFor(id)}
          foot={voted ? 'Chosen by voters' : 'From the rotation line'}
          vote={open && library ? voteAction(library) : null} />
      })}</div>
      {open && <p className="card-help small">Only the top {SONGS_PER_ROUND} play; votes for other songs are refunded in full. If nobody votes: {voting.upNext.map(titleOf).join(', ')}.</p>}
    </div>

    <div className="card flush">
      <div className="card-head padded">
        <div><h2>Quick vote</h2><p className="card-help">Your favorites come first. Each vote costs 0.001 JUKE and counts for the next round.</p></div>
        {stepper}
      </div>
      <ol className="track-rows">{librarySongs.map(song => <TrackRow key={song.id} song={song} compact
        vote={voteAction(song)} favorite={favoriteFor(song.onchain_id)} />)}</ol>
      {!librarySongs.length && <p className="empty-note">No songs on this deployment yet.</p>}
    </div>

    {(snapshot.nextFinalize || snapshot.payoutRound) && <details className="card fold">
      <summary>Keeper tools</summary>
      <p className="card-help">The keeper fixes each round in its {VOTING_CUTOFF_SECONDS}-second break and sends payments and refunds. Anybody can run these steps.</p>
      <div className="button-row">
        {snapshot.nextFinalize && <button type="button" className="btn" disabled={!keeper.canRun} onClick={keeper.finalize}>Fix the next round</button>}
        {snapshot.payoutRound && <button type="button" className="btn" disabled={!keeper.canRun} onClick={keeper.payouts}>Process payments and refunds</button>}
      </div>
    </details>}
  </section>
}
