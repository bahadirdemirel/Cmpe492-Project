import { Contract, Interface, JsonRpcProvider, ZeroAddress } from 'ethers'
import { CHAIN_ID, CHAIN_RPC_URL, JUKECOIN_ADDRESS, JUKECOIN_ABI } from './config.js'

const rulesType = '(uint128 votePrice,uint16 maxVotes,uint8 tracksPerRound,bool votingEnabled,bool allowRepeats)'
export const LOCAL_ABI = [
  'function epoch() view returns(uint256)', 'function registry() view returns(address)',
  'function roomForRequest(address,bytes32) view returns(uint256)',
  `function createRoom(bytes32,uint256[],${rulesType}) returns(uint256)`,
  `function configureRoom(uint256,uint256[],${rulesType})`,
  'function joinRoom(uint256,uint256,uint256,bytes)', 'function startRoom(uint256)',
  'function pauseRoom(uint256)', 'function closeRoom(uint256)',
  'function vote(uint256,uint256,uint256,uint256,uint256)', 'function advance(uint256)',
  'function processPayouts(uint256,uint256,uint256,uint256)',
  'function members(uint256,address) view returns(bool)',
  'function getMember(uint256,address) view returns(bool active,bool blocked,uint256 nonce)',
  'function leaveRoom(uint256)', 'function removeMember(uint256,address)', 'function allowMember(uint256,address)',
  'function getRoom(uint256) view returns(tuple(address owner,bytes32 requestId,uint256 session,uint256 payoutSession,bool closed))',
  `function getSession(uint256,uint256) view returns(${rulesType} rules,uint256[] playlist,uint256 lastFinalized,uint256 nextPayout,bool started,bool stopped)`,
  'function getVoting(uint256) view returns(uint256 generation,uint256 roundId,bool votingOpen,uint256 closesAtMs,uint256[] projected,uint256 voted)',
  'function nextPayment(uint256) view returns(uint256 generation,uint256 roundId)',
  'function canAdvance(uint256) view returns(bool)',
  'function getBroadcast(uint256) view returns(tuple(uint256 songId,uint256 startMs,uint256 endMs,uint256 roundId,bool voted))',
  'function getRound(uint256,uint256,uint256,address) view returns(tuple(uint256[] candidates,uint256[] counts,uint256[] yours,uint256[] selected,bool finalized,bool paid,bool cancelled,uint256 startMs,uint256 endMs,uint256 votedCount,uint256 spent))',
  'event RoomCreated(uint256 indexed roomId,address indexed owner,bytes32 indexed requestId,uint256 amount)',
  'event RoomConfigured(uint256 indexed roomId,uint256 session)', 'event RoomJoined(uint256 indexed roomId,address indexed member)',
  'event RoomStarted(uint256 indexed roomId,uint256 session)', 'event RoomPaused(uint256 indexed roomId,uint256 session)',
  'event RoomClosed(uint256 indexed roomId)',
  'event RoomLeft(uint256 indexed roomId,address indexed member)',
  'event MemberRemoved(uint256 indexed roomId,address indexed member)',
  'event MemberAllowed(uint256 indexed roomId,address indexed member)',
  'event RoomVotesPurchased(uint256 indexed roomId,uint256 indexed session,uint256 indexed roundId,uint256 songId,address voter,uint256 quantity,uint256 amount)',
  'error InvalidRoom()', 'error OwnerOnly()', 'error RoomIsClosed()', 'error RoomRunning()',
  'error InvalidConfiguration()', 'error InvalidAdmission()', 'error MemberOnly()',
  'error VotingClosed()', 'error InvalidSong()', 'error VoteLimit()', 'error CapacityReached()', 'error RoundNotReady()', 'error InvalidMember()',
]
export const TOKEN_LOCAL_ABI = [...JUKECOIN_ABI, 'function allowance(address,address) view returns(uint256)',
  'function approve(address,uint256) returns(bool)', 'event Approval(address indexed owner,address indexed spender,uint256 value)',
  'error ERC20InsufficientAllowance(address spender,uint256 allowance,uint256 needed)']
const provider = new JsonRpcProvider(CHAIN_RPC_URL, undefined, { cacheTimeout: -1 })
let clock = null
export const localEvents = { approve: 'Approval', createRoom: 'RoomCreated', configureRoom: 'RoomConfigured',
  joinRoom: 'RoomJoined', startRoom: 'RoomStarted', pauseRoom: 'RoomPaused', closeRoom: 'RoomClosed', vote: 'RoomVotesPurchased',
  leaveRoom: 'RoomLeft', removeMember: 'MemberRemoved', allowMember: 'MemberAllowed' }

export function localErrorName(error) {
  const abi = new Interface([...LOCAL_ABI, ...TOKEN_LOCAL_ABI]), pending = [error], seen = new Set()
  for (let checked = 0; pending.length && checked < 40; checked++) {
    const value = pending.shift()
    if (typeof value === 'string') {
      try { const parsed = abi.parseError(value); if (parsed) return parsed.name } catch { /* Not revert data. */ }
    } else if (value && typeof value === 'object' && !seen.has(value)) {
      seen.add(value)
      if (value.revert?.name) return value.revert.name
      for (const nested of [value.data, value.error, value.originalError, value.cause, value.info, value.result]) if (nested != null) pending.push(nested)
    }
  }
  return null
}

export function parseLocalAction(value) {
  try {
    const action = JSON.parse(value)
    if (!action || !localEvents[action.method] || !Array.isArray(action.args) || !/^0x[0-9a-f]{40}$/i.test(action.wallet) ||
      !/^0x[0-9a-f]{40}$/i.test(action.contract) || !Number.isSafeInteger(action.epoch) ||
      (action.hash && !/^0x[0-9a-f]{64}$/i.test(action.hash))) return null
    return action
  } catch { return null }
}

export async function localReader(config) {
  if (config.chain_id !== CHAIN_ID || (await provider.getNetwork()).chainId !== BigInt(CHAIN_ID)) throw new Error('Local room network does not match the application.')
  const box = new Contract(config.contract_address, LOCAL_ABI, provider)
  if (await box.epoch() !== BigInt(config.chain_epoch) || (await box.registry()).toLowerCase() !== JUKECOIN_ADDRESS.toLowerCase()) {
    throw new Error('This room belongs to another deployment. Reload the local jukebox page.')
  }
  return box
}
export async function localAllowance(config, account) {
  await localReader(config)
  return new Contract(JUKECOIN_ADDRESS, TOKEN_LOCAL_ABI, provider).allowance(account, config.contract_address)
}
export async function roomForDraft(config, account, key) {
  return (await localReader(config)).roomForRequest(account, key)
}
export async function confirmLocalAction(config, action) {
  await localReader(config)
  if (action.contract.toLowerCase() !== config.contract_address.toLowerCase() || action.epoch !== config.chain_epoch) throw new Error('The saved action belongs to another deployment.')
  const receipt = await provider.getTransactionReceipt(action.hash)
  if (!receipt) throw new Error('Transaction pending or not found. Check the saved hash again; do not pay again.')
  if (receipt.status !== 1) throw new Error('The transaction failed. No room payment was applied.')
  const tx = await provider.getTransaction(action.hash)
  const approval = action.method === 'approve'
  const target = approval ? JUKECOIN_ADDRESS : config.contract_address
  const abi = new Interface(approval ? TOKEN_LOCAL_ABI : LOCAL_ABI)
  const args = approval ? [config.contract_address, ...action.args] : action.args
  if (!tx || tx.from.toLowerCase() !== action.wallet.toLowerCase() || tx.to?.toLowerCase() !== target.toLowerCase() ||
    tx.data.toLowerCase() !== abi.encodeFunctionData(action.method, args).toLowerCase()) throw new Error('This transaction does not match the saved room action.')
  const event = receipt.logs.filter(log => log.address.toLowerCase() === target.toLowerCase())
    .map(log => { try { return abi.parseLog(log) } catch { return null } }).find(event => event?.name === localEvents[action.method])
  if (!event) throw new Error('Expected room event is missing from this receipt.')
  return event
}
export async function readLocalRound(config, roomId, generation, roundId, account, options = {}) {
  const box = await localReader(config)
  const data = await box.getRound(roomId, generation, roundId, account || ZeroAddress, options)
  return { id: roundId, candidates: data.candidates.map((id, i) => ({ id: Number(id), votes: Number(data.counts[i]), mine: Number(data.yours[i]) })),
    selected: data.selected.map(Number), finalized: data.finalized, paid: data.paid, cancelled: data.cancelled,
    startMs: Number(data.startMs), endMs: Number(data.endMs), votedCount: Number(data.votedCount), spent: Number(data.spent) }
}
export async function readLocalSnapshot(config, roomId, account, library) {
  const box = await localReader(config)
  const block = await provider.getBlock('latest'), options = { blockTag: block.number }
  if (!clock || clock.epoch !== config.chain_epoch || clock.block !== block.number) clock = { epoch: config.chain_epoch, block: block.number, time: block.timestamp * 1000, at: performance.now() }
  const state = await box.getRoom(roomId, options)
  const [session, voting, broadcast, joined, payment, canAdvance] = await Promise.all([
    box.getSession(roomId, state.session, options), box.getVoting(roomId, options), box.getBroadcast(roomId, options),
    account ? box.members(roomId, account, options) : false, box.nextPayment(roomId, options), box.canAdvance(roomId, options),
  ])
  const songs = new Map(library.map(song => [song.onchain_id, song]))
  const currentSong = songs.get(Number(broadcast.songId))
  const round = voting.roundId ? await readLocalRound(config, roomId, Number(state.session), Number(voting.roundId), account, options) : null
  const playingRound = broadcast.roundId ? await readLocalRound(config, roomId, Number(state.session), Number(broadcast.roundId), account, options) : null
  const previous = session.lastFinalized ? await box.getRound(roomId, state.session, session.lastFinalized, account || ZeroAddress, options) : null
  return { session: Number(state.session), owner: state.owner.toLowerCase(), closed: state.closed, started: session.started, stopped: session.stopped,
    blocked: !session.rules.allowRepeats && previous ? previous.selected.map(Number) : [],
    playlist: session.playlist.map(Number), lastFinalized: Number(session.lastFinalized), member: joined, canAdvance,
    rules: { votePrice: session.rules.votePrice, maxVotes: Number(session.rules.maxVotes), tracksPerRound: Number(session.rules.tracksPerRound),
      votingEnabled: session.rules.votingEnabled, allowRepeats: session.rules.allowRepeats },
    voting: { id: Number(voting.roundId), open: voting.votingOpen, closesAt: Number(voting.closesAtMs), projected: voting.projected.map(Number), voted: Number(voting.voted) },
    round, playingRound, payment: { session: Number(payment.generation), round: Number(payment.roundId) },
    serverEpoch: clock.time + performance.now() - clock.at, receivedAt: performance.now(),
    current: currentSong ? { id: `${config.chain_epoch}:${roomId}:${state.session}:${broadcast.roundId}:${broadcast.songId}:${broadcast.startMs}`,
      song: currentSong, round: Number(broadcast.roundId), starts_at: new Date(Number(broadcast.startMs)).toISOString(),
      ends_at: new Date(Number(broadcast.endMs)).toISOString(), stream_url: currentSong.remote_url, source: broadcast.voted ? 'voted' : 'default' } : null }
}
