import { Contract, Interface, JsonRpcProvider, toBeHex, zeroPadValue } from 'ethers'
import { CHAIN_ID, CHAIN_RPC_URL, JUKECOIN_ABI, JUKECOIN_ADDRESS } from './config.js'

const provider = new JsonRpcProvider(CHAIN_RPC_URL, undefined, { cacheTimeout: -1 })
let cacheEpoch = null
const songs = new Map()
const blockTimes = new Map()
let clock = null
// The local keeper mines about one block per second, so this covers several minutes of activity.
const ACTIVITY_BLOCKS = 600
const ACTIVITY_LIMIT = 30

async function readRound(contract, id, account, options) {
  if (!id || id < 1) return null
  const data = await contract.getRound(id, options)
  const candidates = await Promise.all(data[0].map(async (songId, index) => ({
    id: Number(songId), song: songs.get(Number(songId)), votes: Number(data[1][index]),
    my_votes: account ? Number(await contract.voteQuantity(id, songId, account, options)) : 0,
    selected: data[2].some(value => value === songId),
  })))
  const startsAt = Number(data[5]), endsAt = Number(data[6])
  return { id, candidates, selected: data[2].map(Number), finalized: data[3], payouts_complete: data[4],
    starts_at: startsAt, ends_at: endsAt, voted_count: Number(data[7]), seconds: (endsAt - startsAt) / 1000 }
}

/** Tracks of a fixed round with their start and end times. */
function scheduleOf(round) {
  if (!round?.finalized) return []
  let cursor = round.starts_at
  return round.selected.map((id, index) => {
    const song = songs.get(id), entry = { key: `${round.id}:${index}`, round: round.id, song,
      starts_at: cursor, ends_at: cursor + song.duration * 1000, source: index < round.voted_count ? 'voted' : 'default' }
    cursor = entry.ends_at
    return entry
  })
}

async function readActivity(contract, blockNumber) {
  const logs = await provider.getLogs({ address: JUKECOIN_ADDRESS, fromBlock: Math.max(0, blockNumber - ACTIVITY_BLOCKS), toBlock: blockNumber })
  const delegatedTx = new Set(), events = []
  // parseLog returns null for events outside the ABI (e.g. ERC-20 Transfer); skip those.
  const parsed = logs.map(log => { try { return { log, event: contract.interface.parseLog(log) } } catch { return null } })
    .filter(item => item?.event)
  for (const { log, event } of parsed) if (event.name === 'DelegatedVotesPurchased') delegatedTx.add(log.transactionHash)
  for (const { log, event } of parsed) {
    const a = event.args, base = { key: `${log.transactionHash}:${log.index}`, block: log.blockNumber }
    switch (event.name) {
      case 'VotesPurchased':
        if (!delegatedTx.has(log.transactionHash)) events.push({ ...base, kind: 'vote', actor: a.voter, songId: Number(a.songId), roundId: Number(a.roundId), quantity: Number(a.quantity) })
        break
      case 'DelegatedVotesPurchased': events.push({ ...base, kind: 'delegated', actor: a.voter, delegate: a.delegate, songId: Number(a.songId), roundId: Number(a.roundId), quantity: Number(a.quantity) }); break
      case 'ListenPaid': events.push({ ...base, kind: 'listen', actor: a.listener, songId: Number(a.songId) }); break
      case 'SongRegistered': events.push({ ...base, kind: 'upload', actor: a.uploader, songId: Number(a.songId) }); break
      // Round 1 is fixed by startBroadcast itself, so it reads as the start of the broadcast.
      case 'RoundFinalized': events.push({ ...base, kind: a.roundId === 1n ? 'start' : 'round', roundId: Number(a.roundId), selected: a.selected.map(Number) }); break
      case 'VoteRefunded': events.push({ ...base, kind: 'refund', actor: a.voter, songId: Number(a.songId), roundId: Number(a.roundId) }); break
      case 'CreatorPaid': events.push({ ...base, kind: 'paid', actor: a.uploader, songId: Number(a.songId), roundId: Number(a.roundId) }); break
    }
  }
  const recent = events.slice(-ACTIVITY_LIMIT).reverse()
  await Promise.all([...new Set(recent.map(item => item.block))].filter(block => !blockTimes.has(block))
    .map(async block => blockTimes.set(block, (await provider.getBlock(block)).timestamp * 1000)))
  return recent.map(item => ({ ...item, actor: item.actor?.toLowerCase(), delegate: item.delegate?.toLowerCase(), at: blockTimes.get(item.block) }))
}

async function readStats(contract, roundId, options) {
  const ids = [...songs.keys()], entries = []
  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = ids.slice(offset, offset + 100)
    const data = await contract.getSongStats(roundId, batch, options)
    batch.forEach((id, index) => entries.push({ id, song: songs.get(id), votes: Number(data[0][index]),
      delegated: Number(data[1][index]), listens: Number(data[2][index]), registeredAt: Number(data[3][index]),
      lastSelected: Number(data[4][index]) }))
  }
  return entries
}

async function readDelegation(contract, owner, roundId, options) {
  if (!owner) return null
  const data = await contract.getDelegation(owner, roundId, options)
  return { owner, delegate: data[0].toLowerCase(), limit: Number(data[1]), expires: Number(data[2]),
    spent: Number(data[3]), remaining: Number(data[4]), balance: await contract.balanceOf(owner, options) }
}

export async function readSnapshot(account, representedOwner) {
  if (!JUKECOIN_ADDRESS) throw new Error('Configure the deployed CommunityJukebox address first.')
  const block = await provider.getBlock('latest')
  const network = await provider.getNetwork()
  if (network.chainId !== BigInt(CHAIN_ID)) throw new Error('The RPC is connected to another network.')
  const contract = new Contract(JUKECOIN_ADDRESS, JUKECOIN_ABI, provider)
  const options = { blockTag: block.number }
  const [epochValue, count, broadcast, finalizedValue, payoutValue, status, line, finalizable] = await Promise.all([
    contract.epoch(options), contract.songCount(options), contract.getBroadcast(options),
    contract.lastFinalizedRound(options), contract.nextPayoutRound(options), contract.getVotingStatus(options),
    contract.getLine(100, options), contract.canFinalize(options),
  ])
  const epoch = Number(epochValue), lastFinalized = Number(finalizedValue), votingId = Number(status.roundId)
  const supportsSunoImport = await contract.supportsSunoImport(options)
  let supportsBatchVoting = false
  try { supportsBatchVoting = await contract.supportsBatchVoting(options) } catch { /* Older deployment. */ }
  if (cacheEpoch !== epoch) { songs.clear(); blockTimes.clear(); clock = null; cacheEpoch = epoch }
  if (!clock || block.number !== clock.block) clock = { block: block.number, epoch: block.timestamp * 1000, at: performance.now() }
  const serverEpoch = clock.epoch + (performance.now() - clock.at)
  const missing = []
  for (let id = 1; id <= Number(count); id++) if (!songs.has(id)) missing.push(id)
  await Promise.all(missing.map(async id => {
    const song = await contract.getSong(id, options)
    songs.set(id, { id, onchain_id: id, title: song.title, artist: song.artist,
      remote_url: song.url, source_url: await contract.sunoSource(id, options),
      duration: Number(song.durationMs) / 1000, uploader_address: song.uploader.toLowerCase() })
  }))
  const statsRound = votingId || 1
  const [current, previous, earlier, stats, delegation, represented, activity] = await Promise.all([
    readRound(contract, votingId, account, options), readRound(contract, lastFinalized, account, options),
    readRound(contract, lastFinalized - 1, account, options), readStats(contract, statsRound, options),
    readDelegation(contract, account, statsRound, options), readDelegation(contract, representedOwner, statsRound, options),
    readActivity(contract, block.number),
  ])
  const [songId, start, end, playingRound, voted] = broadcast
  const entry = songId === 0n ? null : {
    id: `${epoch}:${playingRound}:${songId}:${start}`, song: songs.get(Number(songId)), round: Number(playingRound),
    starts_at: new Date(Number(start)).toISOString(), ends_at: new Date(Number(end)).toISOString(),
    stream_url: songs.get(Number(songId)).remote_url, source: voted ? 'voted' : 'default',
  }
  const schedule = [...scheduleOf(earlier), ...scheduleOf(previous)].filter(item => item.ends_at > serverEpoch)
  const voting = votingId ? { id: votingId, open: status.open, closesAt: Number(status.closesAtMs), startsAt: Number(status.startsAtMs),
    upNext: status.upNext.map(Number), projected: status.projected.map(Number), projectedVoted: Number(status.projectedVoted),
    // The round right before the voting round already plays these: they cannot be voted for now.
    blocked: previous ? previous.selected : [] } : null
  return { epoch, blockNumber: block.number, started: lastFinalized > 0, songs,
    stats, delegation, represented, supportsSunoImport, supportsBatchVoting, lastFinalizedRound: lastFinalized,
    serverEpoch, receivedAt: performance.now(), current: entry, schedule, voting, line: line.map(Number), activity,
    rounds: { current, previous, earlier },
    nextFinalize: finalizable ? lastFinalized + 1 : null,
    payoutRound: lastFinalized && payoutValue <= finalizedValue ? Number(payoutValue) : null }
}

export async function readArchive(roundId, account) {
  const snapshot = await readSnapshot(account)
  if (!Number.isInteger(roundId) || roundId < 1 || roundId > snapshot.lastFinalizedRound) throw new Error('Choose a round that is already fixed.')
  const contract = new Contract(JUKECOIN_ADDRESS, JUKECOIN_ABI, provider)
  const options = { blockTag: snapshot.blockNumber }
  const [round, stats] = await Promise.all([readRound(contract, roundId, account, options), readStats(contract, roundId, options)])
  return { round, stats, epoch: snapshot.epoch }
}

/**
 * All-time totals for some songs, read from the contract's events: paid listens, votes received,
 * JUKE paid to the uploader (listens plus creator payouts) and every round slot with its start time.
 * Call after readSnapshot, which loads the song durations used to time each slot.
 */
export async function readSongHistory(ids) {
  const history = new Map(ids.map(id => [id, { listens: 0, votes: 0, earned: 0n, slots: [] }]))
  if (!ids.length || !JUKECOIN_ADDRESS) return history
  const contract = new Contract(JUKECOIN_ADDRESS, JUKECOIN_ABI, provider)
  const topic = name => contract.interface.getEvent(name).topicHash
  const songTopics = ids.map(id => zeroPadValue(toBeHex(id), 32))
  const logs = topics => provider.getLogs({ address: JUKECOIN_ADDRESS, fromBlock: 0, toBlock: 'latest', topics })
  const [listens, votes, payouts, rounds] = await Promise.all([
    logs([topic('ListenPaid'), null, songTopics]), logs([topic('VotesPurchased'), null, songTopics]),
    logs([topic('CreatorPaid'), null, songTopics]), logs([topic('RoundFinalized')]),
  ])
  const each = (list, apply) => list.forEach(log => {
    const args = contract.interface.parseLog(log).args, item = history.get(Number(args.songId))
    if (item) apply(item, args)
  })
  each(listens, (item, args) => { item.listens += 1; item.earned += args.amount })
  each(votes, (item, args) => { item.votes += Number(args.quantity) })
  each(payouts, (item, args) => { item.earned += args.amount })
  for (const log of rounds) {
    const args = contract.interface.parseLog(log).args
    let cursor = Number(args.startMs)
    for (const id of args.selected.map(Number)) {
      history.get(id)?.slots.push({ round: Number(args.roundId), startsAt: cursor })
      cursor += (songs.get(id)?.duration || 0) * 1000
    }
  }
  return history
}

// Every contract event since deployment, for the admin panel. Kept between calls so a refresh reads only new blocks.
let ledgerCache = { epoch: null, requested: '', local: '', treasury: '', toBlock: -1, events: [] }
const ledgerTimes = new Map()
// The local jukebox's money events; the admin panel lists room payments with their own types.
const localLedger = new Interface(['function treasury() view returns (address)',
  'event RoomCreated(uint256 indexed roomId,address indexed owner,bytes32 indexed requestId,uint256 amount)',
  'event RoomVotesPurchased(uint256 indexed roomId,uint256 indexed session,uint256 indexed roundId,uint256 songId,address voter,uint256 quantity,uint256 amount)',
  'event LocalCreatorPaid(uint256 indexed roomId,uint256 indexed session,uint256 indexed roundId,uint256 songId,address uploader,uint256 amount)',
  'event LocalVoteRefunded(uint256 indexed roomId,uint256 indexed session,uint256 indexed roundId,uint256 songId,address voter,uint256 amount)'])

/**
 * All parsed contract events (oldest first) with block times, plus the JUKE supply and the voting escrow balance.
 * `localAddress` (optional) adds the local jukebox's room payments. A new deployment or a restarted chain
 * (different epoch) starts the history again.
 */
let ledgerLoad = null
export function readLedger(localAddress = '') {
  // Overlapping refreshes share one read, so no block range is appended twice.
  ledgerLoad ||= loadLedger(localAddress.toLowerCase()).finally(() => { ledgerLoad = null })
  return ledgerLoad
}

async function loadLedger(requestedLocal) {
  if (!JUKECOIN_ADDRESS) throw new Error('Configure the deployed CommunityJukebox address first.')
  const contract = new Contract(JUKECOIN_ADDRESS, JUKECOIN_ABI, provider)
  const block = await provider.getBlockNumber()
  const options = { blockTag: block }
  const epoch = Number(await contract.epoch(options))
  if (ledgerCache.epoch !== epoch || ledgerCache.requested !== requestedLocal || block < ledgerCache.toBlock) {
    // A configured address with no local jukebox behind it (e.g. a restarted chain) only drops the room rows.
    let treasury = ''
    if (requestedLocal) try { treasury = (await new Contract(requestedLocal, localLedger, provider).treasury(options)).toLowerCase() } catch { /* Not deployed. */ }
    ledgerCache = { epoch, requested: requestedLocal, local: treasury ? requestedLocal : '', treasury, toBlock: -1, events: [] }; ledgerTimes.clear()
  }
  const localAddress = ledgerCache.local
  const addresses = [JUKECOIN_ADDRESS, ...(localAddress ? [localAddress] : [])]
  for (let from = ledgerCache.toBlock + 1; from <= block; from += 2000) {
    const to = Math.min(block, from + 1999)
    const logs = await provider.getLogs({ address: addresses, fromBlock: from, toBlock: to })
    // Unknown events are ignored; token movements and application events are both retained.
    const parse = log => (log.address.toLowerCase() === localAddress ? localLedger : contract.interface).parseLog(log)
    const parsed = logs.map(log => { try { return { log, event: parse(log) } } catch { return null } })
      .filter(item => item?.event)
    const missing = [...new Set(parsed.map(item => item.log.blockNumber))].filter(number => !ledgerTimes.has(number))
    for (let offset = 0; offset < missing.length; offset += 25) {
      await Promise.all(missing.slice(offset, offset + 25).map(async number => ledgerTimes.set(number, (await provider.getBlock(number)).timestamp * 1000)))
    }
    ledgerCache.events.push(...parsed.map(({ log, event }) => ({ name: event.name, args: event.args, tx: log.transactionHash,
      block: log.blockNumber, index: log.index, at: ledgerTimes.get(log.blockNumber) })))
    ledgerCache.toBlock = to
  }
  const [supply, escrow] = await Promise.all([contract.totalSupply(options), contract.balanceOf(JUKECOIN_ADDRESS, options)])
  return { events: [...ledgerCache.events], supply, escrow, block, escrowAddress: JUKECOIN_ADDRESS.toLowerCase(),
    local: localAddress ? { address: localAddress, treasury: ledgerCache.treasury } : null }
}

export async function transactionReceipt(hash, expectedEvent, account, action) {
  const receipt = await provider.getTransactionReceipt(hash)
  if (!receipt) throw new Error('Transaction is still pending or not found. Check the wallet and retry.')
  if (receipt.status !== 1) throw new Error('This transaction failed on-chain; no JUKE payment was applied.')
  if (account && receipt.from.toLowerCase() !== account.toLowerCase()) throw new Error('This transaction was sent by another wallet.')
  const contract = new Contract(JUKECOIN_ADDRESS, JUKECOIN_ABI, provider)
  if (action?.epoch && await contract.epoch() !== BigInt(action.epoch)) throw new Error('This saved action belongs to an older deployment. Reload before making another payment.')
  const events = receipt.logs.filter(log => log.address.toLowerCase() === JUKECOIN_ADDRESS.toLowerCase())
    .map(log => { try { return contract.interface.parseLog(log) } catch { return null } }).filter(Boolean)
  const event = events.find(item => item.name === expectedEvent)
  if (!event) throw new Error('This transaction does not contain the expected jukebox action.')
  if (['voteBatch', 'voteBatchFor'].includes(action?.method)) {
    const delegated = action.method === 'voteBatchFor', offset = delegated ? 1 : 0
    const payer = delegated ? action.args[0] : account
    const actor = delegated ? event.args.delegate : event.args.payer
    const ids = action.args[offset + 1], quantities = action.args[offset + 2]
    if (actor.toLowerCase() !== account.toLowerCase() || event.args.payer.toLowerCase() !== payer.toLowerCase() ||
      event.args.roundId !== BigInt(action.args[offset]) || ids.length !== event.args.songIds.length || quantities.length !== event.args.quantities.length ||
      ids.some((id, i) => event.args.songIds[i] !== BigInt(id)) || quantities.some((quantity, i) => event.args.quantities[i] !== BigInt(quantity))) {
      throw new Error('This transaction contains a different vote draft.')
    }
  }
  const actor = action?.method === 'voteFor' ? event.args.delegate : event.args.listener || event.args.voter || event.args.uploader || event.args.owner
  if (actor && account && actor.toLowerCase() !== account.toLowerCase()) throw new Error('This transaction belongs to another wallet.')
  if (action?.method === 'listen' && (event.args.songId !== BigInt(action.args[0]) || event.args.listenId !== action.args[1])) {
    throw new Error('This transaction paid for another listen.')
  }
  if (action?.method === 'vote' && (event.args.roundId !== BigInt(action.args[0]) || event.args.songId !== BigInt(action.args[1]) || event.args.quantity !== BigInt(action.args[2]))) {
    throw new Error('This transaction contains a different vote purchase.')
  }
  if (action?.method === 'voteFor' && (event.args.voter.toLowerCase() !== action.args[0].toLowerCase() ||
    event.args.roundId !== BigInt(action.args[1]) || event.args.songId !== BigInt(action.args[2]) || event.args.quantity !== BigInt(action.args[3]))) {
    throw new Error('This transaction contains a different delegated vote purchase.')
  }
  if (action?.method === 'setVotingDelegate' && (event.args.delegate.toLowerCase() !== action.args[0].toLowerCase() ||
    event.args.votesPerRound !== BigInt(action.args[1]) || event.args.expiresAfterRound !== BigInt(action.args[2]))) {
    throw new Error('This transaction contains a different voting mandate.')
  }
  if (['registerSong', 'registerSunoSong'].includes(action?.method)) {
    const song = await contract.getSong(event.args.songId)
    const offset = action.method === 'registerSunoSong' ? 1 : 0
    if (song.url !== action.args[offset] || song.title !== action.args[offset + 1] || song.artist !== action.args[offset + 2] || song.durationMs !== BigInt(action.args[offset + 3])) {
      throw new Error('This transaction registered a different song.')
    }
    if (offset && (event.args.sourceUrl !== action.args[0] || await contract.sunoSource(event.args.songId) !== action.args[0])) {
      throw new Error('This transaction registered a different Suno source.')
    }
  }
  return event
}
