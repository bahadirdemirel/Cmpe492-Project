import { mmss as clock } from '../music/rounds.js'
import { Equalizer, FavoriteButton, PlayIcon } from './ui.jsx'

/** The persistent bottom bar: track info and a LIVE / ON-DEMAND badge on the left, controls on the right. */
export function PlayerBar({ mode, title, subtitle, playing, onToggle, toggleLabel, toggleDisabled, progress, duration, favorite, hint, extra, error, golden = false, children }) {
  const percent = duration > 0 ? Math.min(100, (progress / duration) * 100) : 0
  return <footer className={`player-bar ${golden ? 'golden' : ''}`}>
    <div className="player-inner">
      <div className="player-track">
        <span className="player-art"><Equalizer playing={playing} /></span>
        <div className="player-text">
          <div className="player-title-row">
            <strong className="player-title">{title}</strong>
            <span className={`mode-badge ${mode}`}>{mode === 'live' ? 'Live' : 'On-demand'}</span>
            {golden && <span className="mode-badge gold"><span aria-hidden="true">★ </span>Golden Vote</span>}
          </div>
          <span className="player-subtitle">{subtitle}</span>
        </div>
        {favorite && <FavoriteButton active={favorite.active} onClick={favorite.onClick} disabled={favorite.disabled} label={`Favorite ${title}`} />}
      </div>
      <div className="player-controls">
        <button type="button" className="play-button" onClick={onToggle} disabled={toggleDisabled} aria-label={toggleLabel} title={toggleLabel}>
          <PlayIcon playing={playing} />
        </button>
        <div className="player-progress">
          <span className="player-time">{clock(progress)}</span>
          {/* Neither the live broadcast nor a paid single play can be scrubbed. */}
          <div className="progress-track" role="progressbar" aria-label="Playback progress" aria-valuemin={0}
            aria-valuemax={Math.round(duration || 0)} aria-valuenow={Math.round(progress || 0)}>
            <div className="progress-fill" style={{ width: `${percent}%` }} />
          </div>
          <span className="player-time total">{clock(duration)}</span>
        </div>
        {extra}
      </div>
    </div>
    {(hint || error) && <p className={`player-note ${error ? 'error' : ''}`} role={error ? 'alert' : undefined}>{error || hint}</p>}
    {children}
  </footer>
}
