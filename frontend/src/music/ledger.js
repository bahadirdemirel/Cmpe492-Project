// Turns the contract's events into the admin panel's transactions table, totals and round results.
import { formatUnits } from 'ethers'

/** JUKE wei → "1,234.5"; empty values → "—". */
export const juke = value => value === null || value === undefined ? '—'
  : Number(formatUnits(value, 18)).toLocaleString('en-US', { maximumFractionDigits: 3 })
/** Epoch milliseconds → "14:05:09". */
export const timeOf = ms => ms ? new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—'

// Where JUKE comes from or goes to when it is not a user's wallet.
export const MINT = 'mint'
export const ESCROW = 'escrow'

export const TYPE_LABELS = {
  faucet: 'Faucet claim', upload: 'Upload fee', vote: 'Vote', delegated: 'Delegated vote', golden: 'Golden vote', listen: 'Paid listen',
  payout: 'Creator payout', refund: 'Refund', round: 'Round fixed', start: 'Broadcast started', delegation: 'Delegation set',
  room_fee: 'Room fee', room_vote: 'Room vote', room_payout: 'Room payout', room_refund: 'Room refund',
  transfer: 'Token transfer',
}

const lower = value => value.toLowerCase()

/**
 * One row per money movement or system step, oldest first.
 * `events` are parsed logs: { name, args, tx, block, index, at }. `local` ({ address, treasury }) names the
 * local jukebox, whose room payments get their own types; local round numbers stay in `localRound`.
 */
export function ledgerRows(events, escrowAddress = '', local = null) {
  // A delegated vote emits VotesPurchased and DelegatedVotesPurchased in the same transaction: keep one row.
  const delegatedTx = new Set(events.filter(event => event.name === 'DelegatedVotesPurchased').map(event => event.tx))
  const suno = new Set(events.filter(event => event.name === 'SunoSongRegistered').map(event => Number(event.args.songId)))
  const rows = []
  for (const event of events) {
    const a = event.args
    const row = { key: `${event.tx}:${event.index}`, tx: event.tx, block: event.block, index: event.index, at: event.at, from: null, to: null, amount: null }
    const song = a.songId !== undefined ? Number(a.songId) : null
    const round = a.roundId !== undefined ? Number(a.roundId) : null
    switch (event.name) {
      case 'FaucetClaimed': rows.push({ ...row, type: 'faucet', from: MINT, to: lower(a.account), amount: a.amount }); break
      case 'SongRegistrationPaid': rows.push({ ...row, type: 'upload', from: lower(a.uploader), to: lower(a.treasury), amount: a.amount, songId: song, suno: suno.has(song) }); break
      case 'VotesPurchased':
        if (!delegatedTx.has(event.tx)) rows.push({ ...row, type: 'vote', from: lower(a.voter), to: ESCROW, amount: a.amount, songId: song, roundId: round, quantity: Number(a.quantity) })
        break
      case 'DelegatedVotesPurchased':
        rows.push({ ...row, type: 'delegated', from: lower(a.voter), to: ESCROW, by: lower(a.delegate), amount: a.amount, songId: song, roundId: round, quantity: Number(a.quantity) })
        break
      // One purchase splits into the uploader's share and platform income.
      case 'GoldenVotePurchased':
        rows.push({ ...row, type: 'golden', from: lower(a.voter), to: lower(a.uploader), amount: a.amount, creatorShare: a.creatorShare,
          treasury: lower(a.treasury), platformShare: a.platformShare, songId: song, roundId: round })
        break
      case 'ListenPaid': rows.push({ ...row, type: 'listen', from: lower(a.listener), to: lower(a.uploader), amount: a.amount, songId: song }); break
      case 'CreatorPaid': rows.push({ ...row, type: 'payout', from: ESCROW, to: lower(a.uploader), amount: a.amount, songId: song, roundId: round }); break
      case 'VoteRefunded': rows.push({ ...row, type: 'refund', from: ESCROW, to: lower(a.voter), amount: a.amount, songId: song, roundId: round }); break
      case 'RoundFinalized':
        rows.push({ ...row, type: 'round', roundId: round, selected: a.selected.map(Number), votedCount: Number(a.votedCount),
          startMs: Number(a.startMs), endMs: Number(a.endMs) })
        break
      case 'BroadcastStarted': rows.push({ ...row, type: 'start' }); break
      case 'VotingDelegateSet':
        rows.push({ ...row, type: 'delegation', from: lower(a.owner), to: lower(a.delegate), votesPerRound: Number(a.votesPerRound) })
        break
    }
    if (!local) continue
    const room = a.roomId !== undefined ? { roomId: Number(a.roomId), localRound: a.roundId !== undefined ? Number(a.roundId) : null } : {}
    switch (event.name) {
      case 'RoomCreated': rows.push({ ...row, ...room, type: 'room_fee', from: lower(a.owner), to: local.treasury, amount: a.amount }); break
      case 'RoomVotesPurchased':
        rows.push({ ...row, ...room, type: 'room_vote', from: lower(a.voter), to: local.address, amount: a.amount, songId: Number(a.songId), quantity: Number(a.quantity) })
        break
      case 'LocalCreatorPaid': rows.push({ ...row, ...room, type: 'room_payout', from: local.address, to: lower(a.uploader), amount: a.amount, songId: Number(a.songId) }); break
      case 'LocalVoteRefunded': rows.push({ ...row, ...room, type: 'room_refund', from: local.address, to: lower(a.voter), amount: a.amount, songId: Number(a.songId) }); break
    }
  }
  // Application events describe their matching Transfer once; retain every other real token movement.
  const zero = '0x' + '00'.repeat(20), used = new Set()
  const transfers = events.filter(event => event.name === 'Transfer')
  const addressOf = party => party === MINT ? zero : party === ESCROW ? escrowAddress.toLowerCase() : party
  const claim = (tx, from, to, amount) => {
    const index = transfers.findIndex((event, index) => !used.has(index) && event.tx === tx &&
      lower(event.args.from) === addressOf(from) && lower(event.args.to) === addressOf(to) && event.args.value === amount)
    if (index >= 0) used.add(index)
  }
  for (const row of rows) {
    if (row.amount === null) continue
    // Absorb both real transfers once, even when payer, uploader or treasury coincide.
    if (row.type === 'golden') { claim(row.tx, row.from, row.to, row.creatorShare); claim(row.tx, row.from, row.treasury, row.platformShare) }
    else claim(row.tx, row.from, row.to, row.amount)
  }
  transfers.forEach((event, index) => {
    if (!used.has(index)) rows.push({ key: `${event.tx}:${event.index}`, tx: event.tx, block: event.block, index: event.index, at: event.at,
      type: 'transfer', from: lower(event.args.from), to: lower(event.args.to), amount: event.args.value })
  })
  return rows.sort((a, b) => a.block - b.block || a.index - b.index)
}

/** Local jukebox totals, kept apart from the global numbers. Amounts are in JUKE wei (bigint). */
export function roomTotals(rows) {
  const totals = { rooms: 0, fees: 0n, votes: 0, voteAmount: 0n, paidOut: 0n, refunded: 0n }
  for (const row of rows) {
    if (row.type === 'room_fee') { totals.rooms += 1; totals.fees += row.amount }
    if (row.type === 'room_vote') { totals.votes += row.quantity; totals.voteAmount += row.amount }
    if (row.type === 'room_payout') totals.paidOut += row.amount
    if (row.type === 'room_refund') totals.refunded += row.amount
  }
  return totals
}

/** All-time totals for the key numbers. Amounts are in JUKE wei (bigint). */
export function ledgerTotals(rows) {
  const totals = { minted: 0n, claims: 0, platformIncome: 0n, uploads: 0, listens: 0, listenAmount: 0n, votes: 0, voteAmount: 0n,
    paidOut: 0n, refunded: 0n, rounds: 0, golden: 0, goldenPlatform: 0n }
  for (const row of rows) {
    if (row.type === 'faucet') { totals.minted += row.amount; totals.claims += 1 }
    if (row.type === 'upload') { totals.platformIncome += row.amount; totals.uploads += 1 }
    if (row.type === 'room_fee') totals.platformIncome += row.amount
    if (row.type === 'golden') { totals.platformIncome += row.platformShare; totals.goldenPlatform += row.platformShare; totals.golden += 1 }
    if (row.type === 'listen') { totals.listens += 1; totals.listenAmount += row.amount }
    if (row.type === 'vote' || row.type === 'delegated') { totals.votes += row.quantity; totals.voteAmount += row.amount }
    if (row.type === 'payout') totals.paidOut += row.amount
    if (row.type === 'refund') totals.refunded += row.amount
    if (row.type === 'round') totals.rounds += 1
  }
  return totals
}

/**
 * One result per fixed round, newest first. Listens count toward the round that was playing when they were paid.
 * `nextPayout` is the first round whose payments are not processed yet (null when all are done).
 */
export function roundResults(rows, nextPayout) {
  const rounds = rows.filter(row => row.type === 'round')
  return rounds.map(round => {
    const inRound = rows.filter(row => row.roundId === round.roundId)
    const votes = inRound.filter(row => row.type === 'vote' || row.type === 'delegated')
    const songVotes = {}
    for (const row of votes) songVotes[row.songId] = (songVotes[row.songId] || 0) + row.quantity
    const golden = inRound.find(row => row.type === 'golden')
    return {
      id: round.roundId, startMs: round.startMs, endMs: round.endMs, selected: round.selected, votedCount: round.votedCount, songVotes,
      golden: golden ? { songId: golden.songId, voter: golden.from } : null,
      votes: votes.reduce((sum, row) => sum + row.quantity, 0),
      voters: new Set(votes.map(row => row.from)).size,
      listens: rows.filter(row => row.type === 'listen' && row.at >= round.startMs && row.at < round.endMs).length,
      paidOut: inRound.filter(row => row.type === 'payout').reduce((sum, row) => sum + row.amount, 0n),
      refunded: inRound.filter(row => row.type === 'refund').reduce((sum, row) => sum + row.amount, 0n),
      paymentsDone: nextPayout === null || round.roundId < nextPayout,
    }
  }).reverse()
}

const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0n)

/**
 * Everything about one fixed round, for its detail page; null if the round is not fixed yet.
 * Votes for round N are bought while round N-1 plays; listens count while round N itself plays.
 */
export function roundDetail(rows, roundId, nextPayout) {
  const round = rows.find(row => row.type === 'round' && row.roundId === roundId)
  if (!round) return null
  const inRound = rows.filter(row => row.roundId === roundId)
  const votes = inRound.filter(row => row.type === 'vote' || row.type === 'delegated')
  const refunds = inRound.filter(row => row.type === 'refund')
  const payouts = inRound.filter(row => row.type === 'payout')
  const goldenRow = inRound.find(row => row.type === 'golden')
  const golden = goldenRow ? { songId: goldenRow.songId, voter: goldenRow.from, at: goldenRow.at, tx: goldenRow.tx, amount: goldenRow.amount,
    creatorShare: goldenRow.creatorShare, platformShare: goldenRow.platformShare, treasury: goldenRow.treasury, uploader: goldenRow.to } : null
  const playedVoted = round.selected.slice(0, round.votedCount)
  const paymentsDone = nextPayout === null || roundId < nextPayout

  // Ranking like the contract: most votes first; a tie goes to the song whose first vote came earlier.
  const songs = new Map()
  votes.forEach((row, order) => {
    const song = songs.get(row.songId) || { id: row.songId, votes: 0, voters: new Set(), firstOrder: order, firstAt: row.at }
    song.votes += row.quantity
    song.voters.add(row.from)
    songs.set(row.songId, song)
  })
  const ranked = [...songs.values()].sort((a, b) => b.votes - a.votes || a.firstOrder - b.firstOrder)
  const lowestPlayed = Math.min(...playedVoted.map(id => songs.get(id)?.votes ?? Infinity))
  const ranking = ranked.map((song, index) => {
    const played = playedVoted.includes(song.id)
    // A song left out with as many votes as a played one lost the tie on its later first vote.
    const tieWith = !played && song.votes === lowestPlayed
      ? playedVoted.filter(id => songs.get(id)?.votes === song.votes).map(id => songs.get(id)) : []
    return { id: song.id, rank: index + 1, votes: song.votes, voters: song.voters.size, firstAt: song.firstAt, played,
      tieLostTo: tieWith.map(other => other.id),
      paidOut: sum(payouts.filter(row => row.songId === song.id), row => row.amount),
      refunded: sum(refunds.filter(row => row.songId === song.id), row => row.amount) }
  })

  const voteRows = votes.map(row => {
    const played = playedVoted.includes(row.songId)
    return { ...row, outcome: played ? 'paid' : 'refund', settled: paymentsDone }
  })

  const voters = new Map()
  for (const row of votes) {
    const voter = voters.get(row.from) || { address: row.from, votes: 0, spent: 0n, toCreators: 0n, refunded: 0n, songs: new Set() }
    voter.votes += row.quantity
    voter.spent += row.amount
    voter.songs.add(row.songId)
    if (playedVoted.includes(row.songId)) voter.toCreators += row.amount
    voters.set(row.from, voter)
  }
  for (const row of refunds) if (voters.has(row.to)) voters.get(row.to).refunded += row.amount

  const listens = rows.filter(row => row.type === 'listen' && row.at >= round.startMs && row.at < round.endMs)
  const lineup = round.selected.map((id, index) => ({ id, order: index + 1, voted: index < round.votedCount, votes: songs.get(id)?.votes || 0,
    golden: golden?.songId === id, paidOut: sum(payouts.filter(row => row.songId === id), row => row.amount) }))

  return {
    id: roundId, startMs: round.startMs, endMs: round.endMs, votedCount: round.votedCount, paymentsDone, lineup, ranking, golden,
    votes: voteRows, listens,
    voters: [...voters.values()].map(voter => ({ ...voter, songs: voter.songs.size })).sort((a, b) => b.votes - a.votes),
    totals: { votes: votes.reduce((total, row) => total + row.quantity, 0), spent: sum(votes, row => row.amount),
      paidOut: sum(payouts, row => row.amount), refunded: sum(refunds, row => row.amount),
      listens: listens.length, listenAmount: sum(listens, row => row.amount) },
  }
}

/** Songs ranked by all-time votes, then paid listens. */
export function songTotals(rows) {
  const songs = new Map()
  const entry = id => songs.get(id) || songs.set(id, { id, votes: 0, listens: 0 }).get(id)
  for (const row of rows) {
    if (row.type === 'vote' || row.type === 'delegated') entry(row.songId).votes += row.quantity
    if (row.type === 'listen') entry(row.songId).listens += 1
  }
  return [...songs.values()].sort((a, b) => b.votes - a.votes || b.listens - a.listens || a.id - b.id)
}

/** Uploaders ranked by JUKE received: paid listens, creator payouts and Golden Vote shares. */
export function uploaderTotals(rows) {
  const owners = new Map()
  for (const row of rows) {
    if (row.type !== 'listen' && row.type !== 'payout' && row.type !== 'golden') continue
    const owner = owners.get(row.to) || { address: row.to, earned: 0n, listens: 0, payouts: 0 }
    owner.earned += row.type === 'golden' ? row.creatorShare : row.amount
    if (row.type === 'listen') owner.listens += 1
    else owner.payouts += 1
    owners.set(row.to, owner)
  }
  return [...owners.values()].sort((a, b) => (b.earned > a.earned ? 1 : b.earned < a.earned ? -1 : 0))
}
