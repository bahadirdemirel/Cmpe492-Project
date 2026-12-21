import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../auth/auth-context.js'
import { ESCROW, MINT, ledgerRows } from '../music/ledger.js'
import { readLedger, readSnapshot } from '../web3/jukebox.js'

const short = address => `${address.slice(0, 6)}…${address.slice(-4)}`
const SYSTEM = { [MINT]: 'New coins (faucet)', [ESCROW]: 'Voting escrow' }

/** Calls `load` now and every `ms`; keeps the latest result or error. */
export function usePoll(load, ms) {
  const [state, setState] = useState({ value: null, error: '' })
  useEffect(() => {
    let active = true
    const run = () => load().then(value => { if (active) setState({ value, error: '' }) })
      .catch(err => { if (active) setState(current => ({ ...current, error: err.shortMessage || err.message })) })
    void run()
    const timer = setInterval(run, ms)
    return () => { active = false; clearInterval(timer) }
  }, [load, ms])
  return state
}

/**
 * Everything the admin pages read: the live jukebox state, every contract event (as ledger rows),
 * the backend's user statistics, the chain clock, and helpers that turn ids and addresses into names.
 */
export function useAdminData() {
  const { authedRequest } = useAuth()
  const [now, setNow] = useState(() => performance.now())
  const snapshotState = usePoll(useCallback(() => readSnapshot(null), []), 2500)
  const statsState = usePoll(useCallback(() => authedRequest('/admin-panel/stats/'), [authedRequest]), 10000)
  // The backend says where the local jukebox is; its room payments join the ledger once that is known.
  const localAddress = statsState.value?.local_jukebox || ''
  const ledgerState = usePoll(useCallback(() => readLedger(localAddress), [localAddress]), 3000)
  useEffect(() => { const timer = setInterval(() => setNow(performance.now()), 1000); return () => clearInterval(timer) }, [])
  const snapshot = snapshotState.value, ledger = ledgerState.value, stats = statsState.value
  // The chain clock, which round times use; the demo chain may drift from the computer's clock.
  const chainNow = snapshot ? snapshot.serverEpoch + Math.max(0, now - snapshot.receivedAt) : 0
  const rows = useMemo(() => ledger ? ledgerRows(ledger.events, ledger.escrowAddress, ledger.local) : [], [ledger])
  const titleOf = id => snapshot?.songs.get(id)?.title || `Song #${id}`
  const roomOf = id => stats?.room_names?.[id] || `Room #${id}`
  const nameOf = address => {
    if (SYSTEM[address]) return { label: SYSTEM[address], kind: 'system' }
    if (address === ledger?.escrowAddress) return { label: SYSTEM[ESCROW], kind: 'system' }
    if (address === ledger?.local?.address) return { label: 'Room voting escrow', kind: 'system' }
    if (address === ledger?.treasury || address === ledger?.local?.treasury) return { label: 'Platform treasury', kind: 'system' }
    const name = stats?.names[address]
    return name ? { label: name, address: short(address), kind: 'user' } : { label: short(address), kind: 'address' }
  }
  return { snapshot, ledger, stats, rows, chainNow, titleOf, nameOf, roomOf,
    errors: { chain: snapshotState.error || ledgerState.error, stats: statsState.error } }
}
