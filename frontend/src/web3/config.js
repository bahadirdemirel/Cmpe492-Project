import { parseUnits } from 'ethers'

export const JUKECOIN_ADDRESS = import.meta.env?.VITE_JUKECOIN_ADDRESS || ''
export const CHAIN_ID = Number(import.meta.env?.VITE_CHAIN_ID || 31337)
export const CHAIN_NAME = import.meta.env?.VITE_CHAIN_NAME || 'Hardhat Local'
export const CHAIN_RPC_URL = import.meta.env?.VITE_CHAIN_RPC_URL || 'http://127.0.0.1:8545'
export const LOCAL_CHAIN = CHAIN_ID === 31337
export const TOKEN_DECIMALS = 18
export const PLAY_PRICE = parseUnits('1', 18)
export const VOTE_PRICE = parseUnits('1', 18)
export const UPLOAD_PRICE = parseUnits('10', 18)
// Golden Vote pays 1 JUKE to the uploader and 9 JUKE to the platform.
export const GOLDEN_VOTE_PRICE = parseUnits('10', 18)
export const PAYMENT_FEES = { PLAY_PRICE, VOTE_PRICE, UPLOAD_PRICE, GOLDEN_VOTE_PRICE }
export const FAUCET_AMOUNT = parseUnits('1000', 18)
// Mirrors CommunityJukebox constants.
export const SONGS_PER_ROUND = 3
export const VOTING_CUTOFF_SECONDS = 15
export const MIN_SONG_SECONDS = 15
export const MAX_SONG_SECONDS = 300
export const JUKECOIN_ABI = [
  'function balanceOf(address) view returns (uint256)',
  'function totalSupply() view returns (uint256)',
  'function treasury() view returns (address)',
  'function supportsRevenueDistribution() pure returns (bool)',
  'function PLAY_PRICE() view returns (uint256)',
  'function VOTE_PRICE() view returns (uint256)',
  'function UPLOAD_PRICE() view returns (uint256)',
  'function GOLDEN_VOTE_PRICE() view returns (uint256)',
  'function claimTokens()',
  'function nextClaimAt(address) view returns (uint256)',
  'function epoch() view returns (uint256)',
  'function songCount() view returns (uint256)',
  'function getSong(uint256) view returns (tuple(string url,string title,string artist,uint32 durationMs,address uploader))',
  'function registerSong(string,string,string,uint32) returns (uint256)',
  'function registerSunoSong(string,string,string,string,uint32) returns (uint256)',
  'function supportsSunoImport() pure returns (bool)',
  'function sunoSource(uint256) view returns (string)',
  'function listen(uint256,bytes32)',
  'function currentVotingRound() view returns (uint256)',
  'function votingClosesAt() view returns (uint256)',
  'function canFinalize() view returns (bool)',
  'function vote(uint256,uint256,uint256)',
  'function supportsBatchVoting() pure returns(bool)',
  'function voteBatch(uint256,uint256[],uint256[])',
  'function voteBatchFor(address,uint256,uint256[],uint256[])',
  'function voteFor(address,uint256,uint256,uint256)',
  'function supportsGoldenVote() pure returns (bool)',
  'function goldenVote(uint256,uint256)',
  'function goldenVotes(uint256) view returns (address voter,uint256 songId)',
  'function lastGoldenRound(address) view returns (uint256)',
  'function setVotingDelegate(address,uint256,uint256)',
  'function getDelegation(address,uint256) view returns (address,uint256,uint256,uint256,uint256)',
  'function getSongStats(uint256,uint256[]) view returns (uint256[],uint256[],uint256[],uint256[],uint256[])',
  'function voteQuantity(uint256,uint256,address) view returns (uint256)',
  'function getRound(uint256) view returns (uint256[],uint256[],uint256[],bool,bool,uint256,uint256,uint256)',
  'function getVotingStatus() view returns (uint256 roundId,bool open,uint256 closesAtMs,uint256 startsAtMs,uint256[] upNext,uint256[] projected,uint256 projectedVoted)',
  'function getLine(uint256) view returns (uint256[])',
  'function lastFinalizedRound() view returns (uint256)',
  'function nextPayoutRound() view returns (uint256)',
  'function startBroadcast()',
  'function finalizeRound(uint256)',
  'function advance()',
  'function processPayouts(uint256,uint256)',
  'function getBroadcast() view returns (uint256,uint256,uint256,uint256,bool)',
  'event SongRegistered(uint256 indexed songId,address indexed uploader)',
  'event SongRegistrationPaid(uint256 indexed songId,address indexed uploader,address treasury,uint256 amount)',
  'event SunoSongRegistered(uint256 indexed songId,address indexed uploader,string sourceUrl)',
  'event ListenPaid(address indexed listener,uint256 indexed songId,bytes32 indexed listenId,address uploader,uint256 amount)',
  'event VotesPurchased(uint256 indexed roundId,uint256 indexed songId,address indexed voter,uint256 quantity,uint256 amount)',
  'event BatchVotesPurchased(uint256 indexed roundId,address indexed payer,address indexed delegate,uint256[] songIds,uint256[] quantities,uint256 amount)',
  'event BroadcastStarted(uint256 startMs)',
  'event RoundFinalized(uint256 indexed roundId,uint256[] selected,uint256 votedCount,uint256 startMs,uint256 endMs)',
  'event VoteRefunded(uint256 indexed roundId,uint256 indexed songId,address indexed voter,uint256 amount)',
  'event CreatorPaid(uint256 indexed roundId,uint256 indexed songId,address indexed uploader,uint256 amount)',
  'event VotingDelegateSet(address indexed owner,address indexed delegate,uint256 votesPerRound,uint256 expiresAfterRound)',
  'event FaucetClaimed(address indexed account,uint256 amount)',
  'event Transfer(address indexed from,address indexed to,uint256 value)',
  'event DelegatedVotesPurchased(uint256 indexed roundId,uint256 indexed songId,address indexed voter,address delegate,uint256 quantity,uint256 amount)',
  'event GoldenVotePurchased(uint256 indexed roundId,uint256 indexed songId,address indexed voter,address uploader,address treasury,uint256 amount,uint256 creatorShare,uint256 platformShare)',
  'error FaucetCooldownActive(uint256 nextClaimAt)',
  'error GoldenVoteTaken()', 'error GoldenVoteCooldown()',
  'error ERC20InsufficientBalance(address sender,uint256 balance,uint256 needed)',
  'error VotingClosed()', 'error SongUnavailable()', 'error InvalidSong()', 'error InvalidMetadata()', 'error InvalidListen()',
  'error InvalidVoteQuantity()', 'error InvalidVoteBatch()', 'error CapacityReached()', 'error RoundNotReady()',
  'error InvalidDelegation()', 'error DelegationLimitExceeded()',
]
