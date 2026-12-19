import { mmss as clock } from '../music/rounds.js'
import { FavoriteButton } from './ui.jsx'

/** The Golden Vote button that sits next to "Vote +1" ({ label, disabled, title, onClick }). */
export function GoldenButton({ action }) {
  return <button type="button" className={`golden-button ${action.used ? 'used' : ''}`} disabled={action.disabled} title={action.title}
    onClick={action.onClick}>{action.label}</button>
}

/** Column titles that line up with TrackRow's action columns. */
export function TrackHeader({ extraLabel = '', golden = false }) {
  // Same structure as TrackRow (main column + action group), so every title sits exactly above its column.
  return <div className="track-header" aria-hidden="true">
    <span className="col-main">Track / Artist</span>
    <span className="track-actions">
      <span className="col-length">Length</span>
      <span className="col-vote">Next round</span>
      {golden && <span className="col-golden">Golden Vote</span>}
      <span className="col-play">Playback</span>
      <span className="col-fav">Fav</span>
      {extraLabel && <span className="col-extra">{extraLabel}</span>}
    </span>
  </div>
}

/**
 * One song with strictly aligned columns: length, vote, paid listen and favorite.
 * `vote`, `golden` and `listen` describe the buttons ({ label, disabled, title, onClick, muted }); each can be omitted.
 */
export function TrackRow({ song, meta, vote, golden, listen, favorite, extra, number, playing = false, compact = false }) {
  return <li className={`track-row ${playing ? 'playing' : ''} ${compact ? 'compact' : ''}`}>
    {number !== undefined && <span className="track-index">{number}</span>}
    <div className="col-main">
      <strong className="track-name">{song.title}</strong>
      <span className="track-meta">{meta ?? (song.artist || 'Unknown artist')}</span>
    </div>
    <div className="track-actions">
      <span className="col-length">{clock(song.duration)}</span>
      {vote !== undefined && <span className="col-vote">{vote && <button type="button" className={`vote-button ${vote.muted ? 'muted' : ''}`}
        disabled={vote.disabled} title={vote.title} onClick={vote.onClick}>{vote.label}</button>}</span>}
      {golden !== undefined && <span className="col-golden">{golden && <GoldenButton action={golden} />}</span>}
      {listen !== undefined && <span className="col-play">{listen && <button type="button" className="listen-button"
        disabled={listen.disabled} title={listen.title} onClick={listen.onClick}>{listen.label}</button>}</span>}
      {favorite !== undefined && <span className="col-fav">{favorite && <FavoriteButton active={favorite.active} disabled={favorite.disabled}
        onClick={favorite.onClick} label={`Favorite ${song.title}`} />}</span>}
      {extra && <span className="col-extra">{extra}</span>}
    </div>
  </li>
}
