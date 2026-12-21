import { Contract, Interface } from 'ethers'
import { JUKECOIN_ABI } from './config.js'

const localLedger = new Interface(['function treasury() view returns (address)',
  'event RoomCreated(uint256 indexed roomId,address indexed owner,bytes32 indexed requestId,uint256 amount)',
  'event RoomVotesPurchased(uint256 indexed roomId,uint256 indexed session,uint256 indexed roundId,uint256 songId,address voter,uint256 quantity,uint256 amount)',
  'event LocalCreatorPaid(uint256 indexed roomId,uint256 indexed session,uint256 indexed roundId,uint256 songId,address uploader,uint256 amount)',
  'event LocalVoteRefunded(uint256 indexed roomId,uint256 indexed session,uint256 indexed roundId,uint256 songId,address voter,uint256 amount)'])

/** Incremental event reader, scoped to one application RPC and token deployment. */
export function createLedgerReader(provider, tokenAddress) {
  let cache = { epoch: null, requested: '', local: '', treasury: '', toBlock: -1, events: [] }
  const times = new Map()
  let inFlight = null

  function reset(epoch, requested, local = '', treasury = '') {
    cache = { epoch, requested, local, treasury, toBlock: -1, events: [] }
    times.clear()
  }

  async function load(requestedLocal) {
    if (!tokenAddress) throw new Error('Configure the deployed CommunityJukebox address first.')
    const contract = new Contract(tokenAddress, JUKECOIN_ABI, provider)
    const block = await provider.getBlockNumber(), options = { blockTag: block }
    const epoch = Number(await contract.epoch(options))
    if (cache.epoch !== epoch || cache.requested !== requestedLocal || block < cache.toBlock) reset(epoch, requestedLocal)
    if (requestedLocal && !cache.local) {
      let treasury = ''
      try { treasury = (await new Contract(requestedLocal, localLedger, provider).treasury(options)).toLowerCase() }
      catch { /* Keep global data available and retry local discovery on the next refresh. */ }
      // Recovery must reread earlier blocks too: their local events were missing while discovery failed.
      if (treasury) reset(epoch, requestedLocal, requestedLocal, treasury)
    }
    const addresses = [tokenAddress, ...(cache.local ? [cache.local] : [])]
    for (let from = cache.toBlock + 1; from <= block; from += 2000) {
      const to = Math.min(block, from + 1999)
      const logs = await provider.getLogs({ address: addresses, fromBlock: from, toBlock: to })
      const parse = log => (log.address.toLowerCase() === cache.local ? localLedger : contract.interface).parseLog(log)
      const parsed = logs.map(log => { try { return { log, event: parse(log) } } catch { return null } }).filter(item => item?.event)
      const missing = [...new Set(parsed.map(item => item.log.blockNumber))].filter(number => !times.has(number))
      for (let offset = 0; offset < missing.length; offset += 25) {
        await Promise.all(missing.slice(offset, offset + 25).map(async number => times.set(number, (await provider.getBlock(number)).timestamp * 1000)))
      }
      cache.events.push(...parsed.map(({ log, event }) => ({ name: event.name, args: event.args, tx: log.transactionHash,
        block: log.blockNumber, index: log.index, at: times.get(log.blockNumber) })))
      cache.toBlock = to
    }
    const [supply, escrow, treasury] = await Promise.all([contract.totalSupply(options), contract.balanceOf(tokenAddress, options),
      contract.treasury(options).catch(() => '')]) // Older contracts have no treasury getter; their public history still works.
    return { events: [...cache.events], supply, escrow, block, treasury: treasury.toLowerCase(), escrowAddress: tokenAddress.toLowerCase(),
      local: cache.local ? { address: cache.local, treasury: cache.treasury } : null }
  }

  return function readLedger(localAddress = '') {
    inFlight ||= load(localAddress.toLowerCase()).finally(() => { inFlight = null })
    return inFlight
  }
}
