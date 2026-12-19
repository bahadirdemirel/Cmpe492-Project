import { useCallback, useEffect, useRef, useState } from 'react'
import { formatUnits } from 'ethers'
import { useAuth } from '../auth/auth-context.js'
import { historyDescription, historyTotals } from '../music/transaction-history.js'
import { readTransactionPage } from '../web3/transaction-history.js'

export function TransactionHistory() {
  const { user, authedRequest } = useAuth()
  const [rows, setRows] = useState([]), [cursor, setCursor] = useState(null), [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [filter, setFilter] = useState('all')
  const lock = useRef(false), active = useRef(true)
  const load = useCallback(async (next = null) => {
    if (lock.current || !user.wallet_address) return
    lock.current = true; setBusy(true); setError('')
    try {
      const config = await authedRequest('/local/config/').catch(() => null)
      const result = await readTransactionPage(user.wallet_address, next, config)
      if (active.current) {
        setRows(current => [...new Map([...(next ? current : []), ...result.rows].map(row => [row.key, row])).values()])
        setCursor(result.next); setLoaded(true)
      }
    } catch (problem) { if (active.current) setError(problem.message) }
    finally { lock.current = false; if (active.current) setBusy(false) }
  }, [user.wallet_address, authedRequest])
  useEffect(() => {
    active.current = true
    const timer = setTimeout(() => { void load() }, 0)
    return () => { active.current = false; clearTimeout(timer) }
  }, [load])
  const visible = rows.filter(row => filter === 'all' || (filter === 'paid' ? row.paid > 0n : filter === 'received' ? row.received > 0n : row.kind === filter))
  const totals = historyTotals(visible)
  return <section className="card transaction-history"><h1>Transactions & income</h1>
    <p>Confirmed JUKE movements and spending approvals for your linked wallet. Read directly from the chain. Totals cover the loaded transactions; ETH gas is separate.</p>
    {!user.wallet_address ? <p>Link your wallet to read its activity.</p> : <>
      <p className="transaction-hash">{user.wallet_address}</p>
      <div className="toolbar"><label>Activity type<select value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="all">All activity</option><option value="paid">JUKE paid</option><option value="received">JUKE received</option>
        <option value="refund">Refunds</option><option value="creator">Selected-song income</option><option value="listen">Individual listens / income</option>
        <option value="room_fee">Room creation fees</option><option value="approval">Approvals</option></select></label>
        <button className="button" disabled={busy} onClick={() => { void load() }}>Refresh activity</button></div>
      <dl className="wallet-stats"><div><dt>Paid</dt><dd>{formatUnits(totals.paid, 18)} JUKE</dd></div>
        <div><dt>Received</dt><dd>{formatUnits(totals.received, 18)} JUKE</dd></div><div><dt>Net</dt><dd>{formatUnits(totals.net, 18)} JUKE</dd></div>
        <div><dt>Your gas for these transactions</dt><dd>{formatUnits(totals.gas, 18)} ETH</dd></div></dl>
      {error && <p className="field-error" role="alert">{error}</p>}
      <ol className="track-list">{visible.map(row => <li className="track" key={row.key}><div className="track-info">
        <strong>{historyDescription(row)}</strong><span>{new Date(row.timestamp).toLocaleString()} · block {row.block}</span>
        <span>Paid {formatUnits(row.paid, 18)} · received {formatUnits(row.received, 18)} JUKE</span>
        {row.kind === 'approval' && <span>Spending allowance: {formatUnits(row.allowance, 18)} JUKE. Approval is not a payment.</span>}
        <span className="transaction-hash" title={row.hash}>{row.hash}</span></div></li>)}</ol>
      {loaded && !visible.length && <p>No matching activity in the loaded ranges. Older transactions may be available below.</p>}
      {busy && <p role="status">Reading blockchain activity…</p>}
      <button className="button" disabled={busy || !cursor} onClick={() => { void load(cursor) }}>Load older activity</button>
    </>}
  </section>
}
