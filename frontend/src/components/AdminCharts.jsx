import { useEffect, useRef, useState } from 'react'
import { SERIES } from './chart-colors.js'

const H = 230, PAD = { top: 12, right: 8, bottom: 28, left: 34 }

/** The element's width in pixels, so the chart draws at its real size and text is never stretched. */
function useWidth(fallback, mounted) {
  const ref = useRef(null)
  const [width, setWidth] = useState(fallback)
  // `mounted` turns true once the measured element is rendered (the chart is hidden while there is no data).
  useEffect(() => {
    if (!mounted || !ref.current) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.round(entry.contentRect.width))))
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [mounted])
  return [ref, width]
}

/** A whole-number step (1, 2, 3, 5 × 10ⁿ) so the axis shows four even steps of counts. */
function tickStep(max) {
  const rough = Math.max(1, max / 4)
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  return [1, 2, 3, 5, 10].map(factor => factor * magnitude).find(step => step >= rough)
}

/** A bar whose data end (the top) is rounded and whose base sits square on the baseline. */
function barPath(x, y, width, height) {
  const r = Math.min(4, width / 2, height)
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`
}

/** Votes and paid listens per round, side by side. One axis: both are counts. */
export function RoundBars({ rounds }) {
  const [hover, setHover] = useState(null)
  const [plotRef, W] = useWidth(640, rounds.length > 0)
  if (!rounds.length) return <p className="empty-note">No finished rounds yet.</p>
  const step = tickStep(Math.max(...rounds.flatMap(round => [round.votes, round.listens])))
  const max = step * 4
  const plotW = W - PAD.left - PAD.right, plotH = H - PAD.top - PAD.bottom
  const slot = plotW / rounds.length
  const bar = Math.min(18, (slot - 10) / 2)
  const y = value => PAD.top + plotH - (value / max) * plotH
  const ticks = [0, 1, 2, 3, 4].map(index => index * step)
  const active = hover === null ? null : rounds[hover]
  return <div className="chart">
    <div className="chart-legend" aria-hidden="true">
      <span><i style={{ background: SERIES.votes }} />Votes</span><span><i style={{ background: SERIES.listens }} />Paid listens</span>
    </div>
    <div className="chart-plot" ref={plotRef}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`Votes and paid listens for the last ${rounds.length} rounds`}
        onMouseLeave={() => setHover(null)}>
        {ticks.map(tick => <g key={tick}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} className="chart-grid" />
          <text x={PAD.left - 6} y={y(tick) + 3} className="chart-axis" textAnchor="end">{tick}</text>
        </g>)}
        {rounds.map((round, index) => {
          const center = PAD.left + slot * index + slot / 2
          return <g key={round.id} className={hover !== null && hover !== index ? 'chart-dim' : ''}>
            {round.votes > 0 && <path d={barPath(center - bar - 1, y(round.votes), bar, y(0) - y(round.votes))} fill={SERIES.votes} />}
            {round.listens > 0 && <path d={barPath(center + 1, y(round.listens), bar, y(0) - y(round.listens))} fill={SERIES.listens} />}
            <text x={center} y={H - 10} className="chart-axis" textAnchor="middle">#{round.id}</text>
            <rect x={PAD.left + slot * index} y={PAD.top} width={slot} height={plotH + 18} fill="transparent"
              onMouseEnter={() => setHover(index)} onFocus={() => setHover(index)} tabIndex={0}
              aria-label={`Round ${round.id}: ${round.votes} votes, ${round.listens} paid listens`} />
          </g>
        })}
      </svg>
      {active && <div className="chart-tip" style={{ left: `${((PAD.left + slot * hover + slot / 2) / W) * 100}%` }}>
        <strong>Round #{active.id}</strong>
        <span><i style={{ background: SERIES.votes }} />{active.votes} votes</span>
        <span><i style={{ background: SERIES.listens }} />{active.listens} paid listens</span>
      </div>}
    </div>
  </div>
}

/** A ranked list as horizontal bars; one measure, one color. The value sits at the end of each bar. */
export function RankBars({ items, color, empty }) {
  const [hover, setHover] = useState(null)
  if (!items.length) return <p className="empty-note">{empty}</p>
  const max = Math.max(...items.map(item => item.value)) || 1
  return <ol className="rank-bars">{items.map((item, index) =>
    <li key={item.key} onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(null)}
      className={hover !== null && hover !== index ? 'chart-dim' : ''}>
      <span className="rank-label" title={item.label}>{item.label}</span>
      <span className="rank-track"><span className="rank-bar" style={{ width: `${Math.max(1.5, (item.value / max) * 100)}%`, background: color }} /></span>
      <span className="rank-value">{item.valueLabel}</span>
      {hover === index && item.detail && <span className="chart-tip inline">{item.detail}</span>}
    </li>)}</ol>
}
