import { Contract, JsonRpcProvider } from 'ethers'
import { CHAIN_ID, CHAIN_RPC_URL, JUKECOIN_ABI, JUKECOIN_ADDRESS } from './config.js'

const provider = new JsonRpcProvider(CHAIN_RPC_URL, undefined, { cacheTimeout: -1 })
let cacheEpoch = null
const songs = new Map()
let clock = null

async function readRound(contract, id, account, options) {
  if (!id) return null
  const data = await contract.getRound(id, options)
  const candidates = await Promise.all(data[0].map(async (songId, index) => ({
    id: Number(songId), song: songs.get(Number(songId)), votes: Number(data[1][index]),
    my_votes: account ? Number(await contract.voteQuantity(id, songId, account, options)) : 0,
    selected: data[2].some(value => value === songId),
  })))
  return { id, candidates, selected: data[2].map(Number), finalized: data[3], payouts_complete: data[4],
    ends_at: new Date(Number(data[5]) * 1000).toISOString(), used_seconds: Number(data[6]) / 1000 }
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
  const [epochValue, windowValue, count, roundValue, broadcast, finalizedValue, payoutValue] = await Promise.all([
    contract.epoch(options), contract.windowSeconds(options), contract.songCount(options),
    contract.currentVotingRound(options), contract.getBroadcast(options),
    contract.lastFinalizedRound(options), contract.nextPayoutRound(options),
  ])
  const epoch = Number(epochValue), windowSeconds = Number(windowValue), roundId = Number(roundValue)
  // Older deployments can keep using direct audio until they are redeployed.
  let supportsSunoImport = false
  try { supportsSunoImport = await contract.supportsSunoImport(options) } catch { /* Legacy CommunityJukebox. */ }
  if (cacheEpoch !== epoch) { songs.clear(); clock = null; cacheEpoch = epoch }
  if (!clock || block.number !== clock.block) clock = { block: block.number, epoch: block.timestamp * 1000, at: performance.now() }
  const serverEpoch = clock.epoch + (performance.now() - clock.at)
  const missing = []
  for (let id = 1; id <= Number(count); id++) if (!songs.has(id)) missing.push(id)
  await Promise.all(missing.map(async id => {
    const song = await contract.getSong(id, options)
    songs.set(id, { id, onchain_id: id, title: song.title, artist: song.artist,
      remote_url: song.url, source_url: supportsSunoImport ? await contract.sunoSource(id, options) : '',
      duration: Number(song.durationMs) / 1000, uploader_address: song.uploader.toLowerCase() })
  }))
  const [current, previous, stats, delegation, represented] = await Promise.all([
    readRound(contract, roundId, account, options), readRound(contract, roundId - 1, account, options),
    readStats(contract, roundId, options), readDelegation(contract, account, roundId, options),
    readDelegation(contract, representedOwner, roundId, options),
  ])
  const [songId, start, end, slotId, voted] = broadcast
  const entry = songId === 0n ? null : {
    id: `${epoch}:${slotId}:${songId}:${start}`, song: songs.get(Number(songId)),
    starts_at: new Date(Number(start)).toISOString(), ends_at: new Date(Number(end)).toISOString(),
    stream_url: songs.get(Number(songId)).remote_url, source: voted ? 'voted' : 'fallback',
  }
  const upcoming = []
  if (previous?.finalized) {
    let cursor = (epoch + previous.id * windowSeconds) * 1000
    for (const id of previous.selected) {
      const song = songs.get(id), ends = cursor + song.duration * 1000
      if (cursor > serverEpoch) upcoming.push({ id: `${previous.id}:${id}`, song,
        starts_at: new Date(cursor).toISOString(), ends_at: new Date(ends).toISOString() })
      cursor = ends
    }
  }
  return { epoch, windowSeconds, blockNumber: block.number,
    stats, delegation, represented, supportsSunoImport, lastFinalizedRound: Number(finalizedValue),
    serverEpoch, receivedAt: performance.now(), current: entry, upcoming,
    rounds: { current, previous }, nextFinalize: Number(finalizedValue) + 1 < roundId ? Number(finalizedValue) + 1 : null,
    payoutRound: payoutValue <= finalizedValue ? Number(payoutValue) : null }
}

export async function readArchive(roundId, account) {
  const snapshot = await readSnapshot(account)
  if (!Number.isInteger(roundId) || roundId < 1 || roundId >= snapshot.rounds.current.id) throw new Error('Choose a completed voting window.')
  const contract = new Contract(JUKECOIN_ADDRESS, JUKECOIN_ABI, provider)
  const options = { blockTag: snapshot.blockNumber }
  const [round, stats] = await Promise.all([readRound(contract, roundId, account, options), readStats(contract, roundId, options)])
  return { round, stats, epoch: snapshot.epoch, windowSeconds: snapshot.windowSeconds }
}

export async function transactionReceipt(hash, expectedEvent, account, action) {
  const receipt = await provider.getTransactionReceipt(hash)
  if (!receipt) throw new Error('Transaction is still pending or not found. Check the wallet and retry.')
  if (receipt.status !== 1) throw new Error('This transaction failed on-chain; no JUKE payment was applied.')
  if (account && receipt.from.toLowerCase() !== account.toLowerCase()) throw new Error('This transaction was sent by another wallet.')
  const contract = new Contract(JUKECOIN_ADDRESS, JUKECOIN_ABI, provider)
  const events = receipt.logs.filter(log => log.address.toLowerCase() === JUKECOIN_ADDRESS.toLowerCase())
    .map(log => { try { return contract.interface.parseLog(log) } catch { return null } }).filter(Boolean)
  const event = events.find(item => item.name === expectedEvent)
  if (!event) throw new Error('This transaction does not contain the expected jukebox action.')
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
