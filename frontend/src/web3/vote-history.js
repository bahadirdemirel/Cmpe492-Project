import { Interface, JsonRpcProvider, zeroPadValue } from 'ethers'
import { CHAIN_RPC_URL, JUKECOIN_ABI, JUKECOIN_ADDRESS } from './config.js'
import { localReader } from './local-jukebox.js'
import { voteHistory } from '../music/vote-history.js'

const provider = new JsonRpcProvider(CHAIN_RPC_URL, undefined, { cacheTimeout: -1 })
const token = new Interface(JUKECOIN_ABI)
const local = new Interface([
  'event RoomVotesPurchased(uint256 indexed roomId,uint256 indexed session,uint256 indexed roundId,uint256 songId,address voter,uint256 quantity,uint256 amount)',
  'event LocalRoundFinalized(uint256 indexed roomId,uint256 indexed session,uint256 indexed roundId,uint256[] selected)',
  'event LocalCreatorPaid(uint256 indexed roomId,uint256 indexed session,uint256 indexed roundId,uint256 songId,address uploader,uint256 amount)',
  'event LocalVoteRefunded(uint256 indexed roomId,uint256 indexed session,uint256 indexed roundId,uint256 songId,address voter,uint256 amount)',
])
// Block times by block hash: a restarted demo chain reuses block numbers, never hashes.
const times = new Map()

async function read(iface, address, name, rest = []) {
  const logs = await provider.getLogs({ address, fromBlock: 0, toBlock: 'latest', topics: [iface.getEvent(name).topicHash, ...rest] })
  return logs.filter(log => !log.removed).map(log => ({ name, args: iface.parseLog(log).args, tx: log.transactionHash,
    block: log.blockNumber, blockHash: log.blockHash, index: log.index }))
}

/**
 * This account's votes on the global jukebox and in local rooms, straight from the chain, newest first.
 * Local rooms are skipped (with `localError`) when their contract cannot be read; global votes still load.
 */
export async function readVoteHistory(account, localConfig = null) {
  if (!account || !JUKECOIN_ADDRESS) return { entries: [], localError: '' }
  const me = zeroPadValue(account.toLowerCase(), 32)
  const global = (name, rest) => read(token, JUKECOIN_ADDRESS, name, rest)
  // Delegated votes name their delegate in an unindexed field, so those are read whole and filtered.
  const groups = await Promise.all([
    global('VotesPurchased', [null, null, me]), global('DelegatedVotesPurchased'),
    global('BatchVotesPurchased', [null, me]), global('BatchVotesPurchased', [null, null, me]),
    global('GoldenVotePurchased', [null, null, me]), global('RoundFinalized'), global('CreatorPaid'),
  ])
  const placedFor = new Set([
    ...groups[1].filter(item => item.args.delegate.toLowerCase() === account.toLowerCase()).map(item => item.args.voter.toLowerCase()),
    ...groups[3].map(item => item.args.payer.toLowerCase()),
  ])
  const payers = [me, ...[...placedFor].map(address => zeroPadValue(address, 32))]
  groups.push(await global('VoteRefunded', [null, null, payers]))

  let localError = ''
  if (localConfig?.contract_address) {
    try {
      await localReader(localConfig)
      const room = name => read(local, localConfig.contract_address, name)
      groups.push(...await Promise.all(['RoomVotesPurchased', 'LocalRoundFinalized', 'LocalCreatorPaid', 'LocalVoteRefunded'].map(room)))
    } catch (error) { localError = error.shortMessage || error.message }
  }

  const events = groups.flat()
  const entries = voteHistory(events, account)
  const hashOf = new Map(events.map(event => [event.tx, event.blockHash]))
  const missing = [...new Set(entries.map(entry => hashOf.get(entry.tx)))].filter(hash => !times.has(hash))
  for (let offset = 0; offset < missing.length; offset += 25) {
    await Promise.all(missing.slice(offset, offset + 25).map(async hash => times.set(hash, (await provider.getBlock(hash)).timestamp * 1000)))
  }
  return { entries: entries.map(entry => ({ ...entry, at: times.get(hashOf.get(entry.tx)) })), localError }
}
