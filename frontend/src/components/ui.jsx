// Small presentational pieces shared by the RadioJuke screens. Inline SVG only: the app works offline.

export function LogoMark() {
  return <span className="logo-mark" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 18V5l12-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zm12-2a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  </span>
}

export function HeartIcon({ filled }) {
  return filled
    ? <svg className="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" /></svg>
    : <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" /></svg>
}

export function PlayIcon({ playing }) {
  return playing
    ? <svg className="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6V5zm8 0h4v14h-4V5z" /></svg>
    : <svg className="icon play-glyph" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
}

export function SearchIcon() {
  return <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" /></svg>
}

export function CheckIcon() {
  return <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
}

/** Three animated bars; they freeze when nothing is playing. */
export function Equalizer({ playing }) {
  return <span className={`equalizer ${playing ? '' : 'paused'}`} aria-hidden="true"><span /><span /><span /></span>
}

export function FavoriteButton({ active, onClick, disabled, label }) {
  return <button type="button" className={`icon-button favorite ${active ? 'on' : ''}`} disabled={disabled} onClick={onClick}
    aria-pressed={active} aria-label={label} title={active ? 'Remove from favorites' : 'Add to favorites'}>
    <HeartIcon filled={active} />
  </button>
}

/** Votes per click, shared by every vote button on the page. */
export function QuantityStepper({ value, onChange, total }) {
  const number = Number(value)
  const step = delta => onChange(String(Math.min(1000, Math.max(1, (Number.isInteger(number) ? number : 1) + delta))))
  return <div className="stepper">
    <span className="stepper-label">Votes per click</span>
    <div className="stepper-control">
      <button type="button" onClick={() => step(-1)} aria-label="One vote less" disabled={number <= 1}>−</button>
      <input aria-label="Votes per click" type="number" min="1" max="1000" step="1" value={value} onChange={event => onChange(event.target.value)} />
      <button type="button" onClick={() => step(1)} aria-label="One vote more" disabled={number >= 1000}>+</button>
    </div>
    <span className="stepper-total">{total} JUKE</span>
  </div>
}

/** Top-right notifications. Successes fade on their own; problems stay until closed. */
export function Toasts({ items, dismiss }) {
  return <div className="toasts" aria-live="polite">
    {items.map(item => <div key={item.id} className={`toast ${item.type}`} role={item.type === 'error' ? 'alert' : 'status'}>
      <span>{item.text}</span>
      {item.action && <button type="button" className="toast-action" onClick={item.action.run}>{item.action.label}</button>}
      <button type="button" className="toast-close" aria-label="Dismiss" onClick={() => dismiss(item.id)}>×</button>
    </div>)}
  </div>
}
