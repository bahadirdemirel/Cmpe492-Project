const lower = value => String(value || '').toLowerCase()
const zero = '0x' + '00'.repeat(20)

export function transactionWindow(groups, upper, lowerBlock, epoch, cursor = null, limit = 25) {
  const logs = [...new Map(groups.flat().filter(log => !log.removed && (cursor?.beforeTransaction == null || log.blockNumber < upper || log.transactionIndex < cursor.beforeTransaction))
    .map(log => [`${log.transactionHash}:${log.index}`, log])).values()]
    .sort((a, b) => b.blockNumber - a.blockNumber || b.transactionIndex - a.transactionIndex || b.index - a.index)
  const transactions = [], seen = new Set()
  for (const log of logs) if (!seen.has(log.transactionHash)) { seen.add(log.transactionHash); transactions.push(log) }
  const selected = transactions.slice(0, limit)
  let next = lowerBlock > 0 ? { toBlock: lowerBlock - 1, epoch } : null
  if (transactions.length > limit) {
    const last = selected[selected.length - 1]
    next = { toBlock: last.blockNumber, beforeTransaction: last.transactionIndex, epoch }
  }
  return { selected, next }
}

/** Classify real ERC-20 movements using their same-receipt application events, never a server ledger. */
export function receiptActivity(receipt, { account, tokenAddress, localConfig, tokenInterface, localInterface }) {
  account = lower(account); tokenAddress = lower(tokenAddress)
  const tokenLogs = [], localLogs = []
  for (const log of receipt.logs) {
    try {
      if (lower(log.address) === tokenAddress) { const event = tokenInterface.parseLog(log); if (event) tokenLogs.push({ log, event }) }
      else if (localConfig && lower(log.address) === lower(localConfig.contract_address)) { const event = localInterface.parseLog(log); if (event) localLogs.push({ log, event }) }
    } catch { /* Unrelated event. */ }
  }
  const transfers = tokenLogs.filter(row => row.event.name === 'Transfer').map(({ log, event }) => ({ log,
    from: lower(event.args.from), to: lower(event.args.to), amount: BigInt(event.args.value), kind: 'transfer', details: {} }))
  const used = new Set()
  const delegated = new Map(tokenLogs.filter(row => row.event.name === 'DelegatedVotesPurchased').map(({ event }) => [
    `${event.args.roundId}:${event.args.songId}:${lower(event.args.voter)}`, lower(event.args.delegate),
  ]))
  function classify(from, to, amount, kind, details = {}) {
    const movement = transfers.find(row => !used.has(row.log.index) && row.from === lower(from) && row.to === lower(to) && (amount == null || row.amount === BigInt(amount)))
    if (movement) { used.add(movement.log.index); movement.kind = kind; movement.details = details }
  }
  for (const { event } of tokenLogs) {
    const a = event.args
    switch (event.name) {
      case 'FaucetClaimed': classify(zero, a.account, a.amount, 'faucet'); break
      case 'SongRegistrationPaid': classify(a.uploader, a.treasury, a.amount, 'registration', { songId: Number(a.songId) }); break
      case 'ListenPaid': classify(a.listener, a.uploader, a.amount, 'listen', { songId: Number(a.songId) }); break
      case 'VotesPurchased': classify(a.voter, tokenAddress, a.amount, 'vote', { songId: Number(a.songId), round: Number(a.roundId),
        quantity: Number(a.quantity), delegate: delegated.get(`${a.roundId}:${a.songId}:${lower(a.voter)}`) }); break
      case 'GoldenVotePurchased': {
        const details = { songId: Number(a.songId), round: Number(a.roundId) }
        classify(a.voter, a.uploader, a.creatorShare, 'golden', details)
        classify(a.voter, a.treasury, a.platformShare, 'golden_platform', details)
        break
      }
      case 'CreatorPaid': classify(tokenAddress, a.uploader, a.amount, 'creator', { songId: Number(a.songId), round: Number(a.roundId) }); break
      case 'VoteRefunded': classify(tokenAddress, a.voter, a.amount, 'refund', { songId: Number(a.songId), round: Number(a.roundId) }); break
    }
  }
  for (const { event } of localLogs) {
    const a = event.args, localAddress = localConfig.contract_address
    const details = { roomId: Number(a.roomId), session: a.session == null ? null : Number(a.session),
      round: a.roundId == null ? null : Number(a.roundId), songId: a.songId == null ? null : Number(a.songId) }
    switch (event.name) {
      case 'RoomCreated': classify(a.owner, localConfig.treasury, a.amount, 'room_fee', details); break
      case 'RoomVotesPurchased': classify(a.voter, localAddress, a.amount, 'vote', { ...details, quantity: Number(a.quantity) }); break
      case 'LocalCreatorPaid': classify(localAddress, a.uploader, a.amount, 'creator', details); break
      case 'LocalVoteRefunded': classify(localAddress, a.voter, a.amount, 'refund', details); break
    }
  }
  const base = { hash: receipt.hash, block: receipt.blockNumber, transactionIndex: receipt.index ?? 0,
    gas: lower(receipt.from) === account ? BigInt(receipt.gasUsed) * BigInt(receipt.gasPrice ?? 0) : 0n }
  const rows = transfers.filter(row => row.from === account || row.to === account).map(row => ({ ...base,
    key: `${receipt.hash}:${row.log.index}`, index: row.log.index, kind: row.kind, ...row.details,
    from: row.from, to: row.to, paid: row.from === account ? row.amount : 0n, received: row.to === account ? row.amount : 0n }))
  for (const { log, event } of tokenLogs) {
    if (event.name === 'Approval' && lower(event.args.owner) === account) rows.push({ ...base, key: `${receipt.hash}:${log.index}`, index: log.index,
      kind: 'approval', from: account, to: lower(event.args.spender), allowance: BigInt(event.args.value), paid: 0n, received: 0n })
  }
  return rows
}

export function historyTotals(rows) {
  const unique = new Map(rows.map(row => [row.key, row])), gas = new Map()
  let paid = 0n, received = 0n
  for (const row of unique.values()) { paid += row.paid; received += row.received; gas.set(row.hash, row.gas || 0n) }
  return { paid, received, net: received - paid, gas: [...gas.values()].reduce((sum, value) => sum + value, 0n) }
}

/** A row's headline; `titleOf(songId)` names the song (it falls back to "Song #id" while titles load). */
export function historyDescription(row, titleOf = id => `Song #${id}`) {
  const kind = { faucet: 'Faucet claim', registration: 'Song registration', listen: row.paid > 0n ? 'Individual listen' : 'Listening income',
    vote: row.roomId ? 'Local votes' : row.delegate ? 'Delegated votes paid from your wallet' : 'Global votes',
    golden: row.paid > 0n ? 'Golden Vote · uploader’s share' : 'Golden Vote income', golden_platform: row.paid > 0n ? 'Golden Vote · platform share' : 'Golden Vote · platform income',
    creator: 'Selected-song income', refund: 'Vote refund', room_fee: row.paid > 0n ? 'Room creation' : 'Platform room fee income',
    approval: 'JUKE spending approval', transfer: 'Token transfer' }[row.kind] || 'JUKE activity'
  const quantity = row.quantity ? ` · ${row.quantity} ${row.quantity === 1 ? 'vote' : 'votes'}` : ''
  return `${kind}${row.songId ? ` · ${titleOf(row.songId)}` : ''}${row.roomId ? ` · room #${row.roomId}` : ''}${row.session ? ` · session #${row.session}` : ''}${row.round ? ` · round #${row.round}` : ''}${quantity}`
}

/** An 18-decimal amount for people: no trailing ".0", thousands separated, at most `maxDecimals` decimals. */
export function readableAmount(value, maxDecimals = 6) {
  const amount = BigInt(value), negative = amount < 0n, absolute = negative ? -amount : amount
  const whole = absolute / 10n ** 18n, fraction = (absolute % 10n ** 18n).toString().padStart(18, '0').slice(0, maxDecimals).replace(/0+$/, '')
  if (absolute > 0n && whole === 0n && !fraction) return `${negative ? '-' : ''}< 0.${'0'.repeat(maxDecimals - 1)}1`
  return `${negative ? '-' : ''}${whole.toLocaleString('en-US')}${fraction ? `.${fraction}` : ''}`
}
