import { formatUnits } from 'ethers'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/auth-context.js'
import { plural } from '../music/rounds.js'
import { voteTotals } from '../music/vote-history.js'
import { readVoteHistory } from '../web3/vote-history.js'

const REFRESH_MS = 10000, PAGE = 10
const FILTERS = [['all', 'All'], ['global', 'Global'], ['local', 'Local rooms']]
const juke = value => Number(formatUnits(value, 18)).toLocaleString('en-US', { maximumFractionDigits: 3 })
const when = ms => ms ? new Date(ms).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—'

function resultOf(entry, nameOf) {
  if (entry.golden) return { tone: 'gold', text: `Plays first → ${juke(entry.creatorShare)} JUKE to the uploader, ${juke(entry.platformShare)} to the platform` }
  if (entry.result === 'waiting') return { tone: '', text: 'Waiting for the round to be fixed' }
  if (entry.result === 'played') return { tone: 'good', text: 'Played → paid to the uploader' }
  return { tone: 'back', text: entry.forOwner ? `Not chosen → refunded to ${nameOf(entry.forOwner)}` : 'Not chosen → refunded' }
}

/** The signed-in account's own votes: global and local, its delegate's votes for it, and votes it placed for others. */
export function VoteHistory({ account, titleOf, nameOf }) {
  const { authedRequest } = useAuth()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [rooms, setRooms] = useState({})
  const lock = useRef(false)

  const load = useCallback(async () => {
    if (lock.current || !account) return
    lock.current = true
    try {
      const [config, list] = await Promise.all([authedRequest('/local/config/').catch(() => null), authedRequest('/local/rooms/').catch(() => [])])
      setRooms(Object.fromEntries(list.filter(room => room.onchain_id).map(room => [room.onchain_id, room.title])))
      setData(await readVoteHistory(account, config)); setError('')
    } catch (problem) { setError(problem.shortMessage || problem.message) }
    finally { lock.current = false }
  }, [account, authedRequest])
  useEffect(() => {
    const first = setTimeout(() => { void load() }, 0)
    const timer = setInterval(() => { void load() }, REFRESH_MS)
    return () => { clearTimeout(first); clearInterval(timer) }
  }, [load])

  const entries = data?.entries || []
  const totals = voteTotals(entries)
  const shown = filter === 'all' ? entries : entries.filter(entry => entry.scope === filter)
  // Ten votes per page, newest first; a page past the end (after a filter change) shows the last page.
  const pages = Math.max(1, Math.ceil(shown.length / PAGE))
  const current = Math.min(page, pages)
  const count = scope => scope === 'all' ? entries.length : entries.filter(entry => entry.scope === scope).length
  const where = entry => entry.scope === 'local'
    ? `${rooms[entry.roomId] || `Local room #${entry.roomId}`}${entry.session > 1 ? ` · session #${entry.session}` : ''} · round #${entry.round}`
    : `Global · round #${entry.round}`

  return <section className="page">
    <div className="page-head">
      <div><h1>Vote History</h1>
        <p className="card-help">Only your own votes: on the global radio and in local rooms, including votes your delegate placed for you and votes you placed for someone else. Read from the blockchain; updates every few seconds.</p></div>
      <button type="button" className="btn" onClick={() => { void load() }} disabled={!account}>Refresh</button>
    </div>

    {!account ? <div className="card empty-card"><p>Link a wallet to your account to see your votes.</p></div>
      : !data && !error ? <p className="card-help" role="status">Reading your votes from the blockchain…</p>
      : <>
        {error && <p className="field-error" role="alert">Could not read your votes: {error}</p>}
        {data?.localError && <p className="alert-strip">Local room votes could not be read: {data.localError}</p>}
        <dl className="card music-totals">
          <div><dt>Votes</dt><dd>{totals.votes}</dd>{totals.golden > 0 && <span className="golden-text">+ ★ {plural(totals.golden, 'Golden Vote')}</span>}</div>
          <div><dt>JUKE Spent</dt><dd>{juke(totals.spent)}</dd>{totals.toPlatform > 0 && <span>{juke(totals.toPlatform)} to the platform from Golden Votes</span>}</div>
          <div><dt>JUKE Refunded</dt><dd>{juke(totals.refunded)}</dd>{totals.pending > 0 && <span>{juke(totals.pending)} still pending</span>}</div>
          <div><dt>JUKE To Uploaders</dt><dd className="cyan">{juke(totals.toUploaders)}</dd></div>
          <div><dt>Voted Songs Played</dt><dd>{totals.played} of {totals.decided}</dd><span>rounds already fixed</span></div>
        </dl>

        <div className="type-filter" role="group" aria-label="Where the vote was">
          {FILTERS.map(([value, label]) => <button key={value} type="button" className={filter === value ? 'on' : ''} aria-pressed={filter === value}
            onClick={() => { setFilter(value); setPage(1) }}>{label} ({count(value)})</button>)}
        </div>

        <ol className="card flush vote-history">{shown.slice((current - 1) * PAGE, current * PAGE).map(entry => {
          const result = resultOf(entry, nameOf)
          return <li key={entry.key} className={entry.golden ? 'golden' : ''}>
            <span className="vote-when mono">{when(entry.at)}</span>
            <div className="vote-what">
              <strong>{entry.golden && <span className="golden-pill">★ Golden Vote</span>}{titleOf(entry.songId)}</strong>
              <span className="track-meta">{where(entry)}{entry.golden ? '' : ` · ${plural(entry.quantity, 'vote')}`} · {juke(entry.amount)} JUKE
                {entry.placedBy && <> · <span className="vote-by">placed by {nameOf(entry.placedBy)}</span></>}
                {entry.forOwner && <> · <span className="vote-by">for {nameOf(entry.forOwner)} · paid by {nameOf(entry.forOwner)}</span></>}</span>
            </div>
            <div className="vote-result">
              <span className={`result ${result.tone}`}>{result.text}</span>
              <span className={`health ${entry.settled ? 'good' : 'warn'}`}>{entry.settled ? '✓ Payment complete' : '! Payment pending'}</span>
            </div>
          </li>
        })}</ol>
        {data && !shown.length && <div className="card empty-card"><p>{entries.length ? 'No votes match this filter.' : 'You have not voted yet.'}</p></div>}
        {pages > 1 && <nav className="pager" aria-label="Vote History pages">
          <button type="button" className="btn small" disabled={current <= 1} onClick={() => setPage(current - 1)}>← Newer</button>
          <span className="pager-status">Page {current} of {pages} · {plural(shown.length, 'vote')}</span>
          <button type="button" className="btn small" disabled={current >= pages} onClick={() => setPage(current + 1)}>Older →</button>
        </nav>}
      </>}
  </section>
}
