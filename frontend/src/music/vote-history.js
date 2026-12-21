// Vote History: the votes this account paid for or placed, newest first, each with its result.
// Only this account's own data: other people's votes never become entries.
// `events` are parsed logs { name, args, tx, block, index, at } from the global and local jukebox contracts.

const lower = value => String(value || '').toLowerCase()
const ZERO = '0x' + '00'.repeat(20)

/**
 * One entry per purchase. `placedBy` is the delegate who placed a vote paid by this account;
 * `forOwner` is the account this account placed a vote for (they paid, so it stays out of this account's totals).
 * result: 'played' | 'refunded' | 'waiting' | 'golden'; settled: the payment or refund has been sent.
 */
export function voteHistory(events, account) {
  const me = lower(account)
  const selected = new Map(), paid = new Set(), refunds = new Set()
  const delegates = new Map(), batches = new Map()
  for (const { name, args: a, tx } of events) {
    switch (name) {
      case 'RoundFinalized': selected.set(`g:${a.roundId}`, a.selected.map(Number)); break
      case 'CreatorPaid': paid.add(`g:${a.roundId}:${a.songId}`); break
      case 'VoteRefunded': refunds.add(`g:${a.roundId}:${a.songId}:${lower(a.voter)}`); break
      case 'DelegatedVotesPurchased': delegates.set(`${tx}:${a.roundId}:${a.songId}:${lower(a.voter)}`, lower(a.delegate)); break
      case 'BatchVotesPurchased': batches.set(tx, { payer: lower(a.payer), delegate: lower(a.delegate) }); break
      case 'LocalRoundFinalized': selected.set(`l:${a.roomId}:${a.session}:${a.roundId}`, a.selected.map(Number)); break
      case 'LocalCreatorPaid': paid.add(`l:${a.roomId}:${a.session}:${a.roundId}:${a.songId}`); break
      case 'LocalVoteRefunded': refunds.add(`l:${a.roomId}:${a.session}:${a.roundId}:${a.songId}:${lower(a.voter)}`); break
    }
  }
  // Refund first: a refund event settles it even if the round was later cancelled; then the payout; then the fixed lineup.
  const outcome = (round, songId, payer) => {
    if (refunds.has(`${round}:${songId}:${payer}`)) return { result: 'refunded', settled: true }
    if (paid.has(`${round}:${songId}`)) return { result: 'played', settled: true }
    const lineup = selected.get(round)
    if (!lineup) return { result: 'waiting', settled: false }
    return { result: lineup.includes(songId) ? 'played' : 'refunded', settled: false }
  }

  const entries = []
  for (const { name, args: a, tx, block, index, at } of events) {
    const base = { key: `${tx}:${index}`, tx, block, index, at, golden: false, placedBy: null, forOwner: null }
    const round = Number(a.roundId ?? 0), songId = Number(a.songId ?? 0)
    if (name === 'VotesPurchased' && lower(a.voter) === me) {
      const batch = batches.get(tx)
      const placedBy = delegates.get(`${tx}:${a.roundId}:${a.songId}:${me}`) ||
        (batch && batch.payer === me && batch.delegate !== ZERO ? batch.delegate : null)
      entries.push({ ...base, scope: 'global', round, songId, quantity: Number(a.quantity), amount: a.amount, placedBy,
        ...outcome(`g:${round}`, songId, me) })
    }
    if (name === 'DelegatedVotesPurchased' && lower(a.delegate) === me && lower(a.voter) !== me) {
      const owner = lower(a.voter)
      entries.push({ ...base, scope: 'global', round, songId, quantity: Number(a.quantity), amount: a.amount, forOwner: owner,
        ...outcome(`g:${round}`, songId, owner) })
    }
    if (name === 'BatchVotesPurchased' && lower(a.delegate) === me && lower(a.payer) !== me) {
      const owner = lower(a.payer), total = a.quantities.reduce((sum, value) => sum + value, 0n)
      a.songIds.forEach((id, i) => {
        // Current contracts also emit a per-song delegated event; the batch is only a fallback.
        if (delegates.has(`${tx}:${a.roundId}:${id}:${owner}`)) return
        entries.push({ ...base, key: `${tx}:${index}:${i}`, scope: 'global', round, songId: Number(id),
          quantity: Number(a.quantities[i]), amount: total ? a.amount * a.quantities[i] / total : 0n, forOwner: owner,
          ...outcome(`g:${round}`, Number(id), owner) })
      })
    }
    if (name === 'GoldenVotePurchased' && lower(a.voter) === me) {
      entries.push({ ...base, scope: 'global', round, songId, quantity: 0, amount: a.amount, golden: true,
        creatorShare: a.creatorShare, platformShare: a.platformShare, result: 'golden', settled: true })
    }
    if (name === 'RoomVotesPurchased' && lower(a.voter) === me) {
      const roomId = Number(a.roomId), session = Number(a.session)
      entries.push({ ...base, scope: 'local', roomId, session, round, songId, quantity: Number(a.quantity), amount: a.amount,
        ...outcome(`l:${roomId}:${session}:${round}`, songId, me) })
    }
  }
  return entries.sort((a, b) => b.block - a.block || b.index - a.index || a.key.localeCompare(b.key))
}

/** Totals over this account's own votes; votes placed for someone else are left out, since they paid. */
export function voteTotals(entries) {
  const totals = { votes: 0, golden: 0, spent: 0n, refunded: 0n, toUploaders: 0n, toPlatform: 0n, played: 0, decided: 0, pending: 0n }
  const played = new Set(), decided = new Set()
  for (const entry of entries) {
    if (entry.forOwner) continue
    totals.spent += entry.amount
    if (entry.golden) { totals.golden += 1; totals.toUploaders += entry.creatorShare; totals.toPlatform += entry.platformShare; continue }
    totals.votes += entry.quantity
    if (entry.settled && entry.result === 'refunded') totals.refunded += entry.amount
    if (entry.settled && entry.result === 'played') totals.toUploaders += entry.amount
    if (!entry.settled) totals.pending += entry.amount
    // A song counts once per round, however many purchases it took.
    const song = `${entry.scope}:${entry.roomId ?? ''}:${entry.session ?? ''}:${entry.round}:${entry.songId}`
    if (entry.result !== 'waiting') decided.add(song)
    if (entry.result === 'played') played.add(song)
  }
  return { ...totals, played: played.size, decided: decided.size }
}
