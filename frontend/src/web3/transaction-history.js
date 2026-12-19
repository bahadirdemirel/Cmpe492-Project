import { Contract, Interface, JsonRpcProvider, id, isAddress, zeroPadValue } from 'ethers'
import { CHAIN_ID, CHAIN_RPC_URL, JUKECOIN_ABI, JUKECOIN_ADDRESS } from './config.js'
import { LOCAL_ABI } from './local-jukebox.js'
import { receiptActivity, transactionWindow } from '../music/transaction-history.js'

const provider = new JsonRpcProvider(CHAIN_RPC_URL, undefined, { cacheTimeout: -1 })
const tokenInterface = new Interface([...JUKECOIN_ABI,
  'event Transfer(address indexed from,address indexed to,uint256 value)',
  'event Approval(address indexed owner,address indexed spender,uint256 value)',
  'event FaucetClaimed(address indexed account,uint256 amount)'])
const localInterface = new Interface([...LOCAL_ABI,
  'event LocalCreatorPaid(uint256 indexed roomId,uint256 indexed session,uint256 indexed roundId,uint256 songId,address uploader,uint256 amount)',
  'event LocalVoteRefunded(uint256 indexed roomId,uint256 indexed session,uint256 indexed roundId,uint256 songId,address voter,uint256 amount)'])
const BLOCK_WINDOW = 2000, TX_LIMIT = 25

export async function readTransactionPage(account, cursor = null, localConfig = null) {
  if (!isAddress(account) || !JUKECOIN_ADDRESS) throw new Error('Link your wallet before reading its activity.')
  if ((await provider.getNetwork()).chainId !== BigInt(CHAIN_ID)) throw new Error('The configured RPC is connected to another chain.')
  const epoch = Number(await new Contract(JUKECOIN_ADDRESS, JUKECOIN_ABI, provider).epoch())
  if (cursor && cursor.epoch !== epoch) throw new Error('The deployment changed. Refresh the history before loading older transactions.')
  const latest = await provider.getBlockNumber(), upper = Math.min(cursor?.toBlock ?? latest, latest), lower = Math.max(0, upper - BLOCK_WINDOW + 1)
  const topic = zeroPadValue(account, 32), range = { address: JUKECOIN_ADDRESS, fromBlock: lower, toBlock: upper }
  const groups = await Promise.all([
    provider.getLogs({ ...range, topics: [id('Transfer(address,address,uint256)'), topic] }),
    provider.getLogs({ ...range, topics: [id('Transfer(address,address,uint256)'), null, topic] }),
    provider.getLogs({ ...range, topics: [id('Approval(address,address,uint256)'), topic] }),
  ])
  const { selected, next } = transactionWindow(groups, upper, lower, epoch, cursor, TX_LIMIT), rows = []
  // Small concurrency bounds receipt reads even for a busy wallet.
  for (let offset = 0; offset < selected.length; offset += 4) {
    const batch = await Promise.all(selected.slice(offset, offset + 4).map(async log => {
      const receipt = await provider.getTransactionReceipt(log.transactionHash)
      if (!receipt) throw new Error('A transaction receipt is temporarily unavailable. Refresh and try again.')
      if (receipt.status !== 1) return []
      const block = await provider.getBlock(receipt.blockNumber)
      return receiptActivity(receipt, { account, tokenAddress: JUKECOIN_ADDRESS, localConfig, tokenInterface, localInterface })
        .map(row => ({ ...row, timestamp: block.timestamp * 1000 }))
    }))
    rows.push(...batch.flat())
  }
  rows.sort((a, b) => b.block - a.block || b.transactionIndex - a.transactionIndex || b.index - a.index)
  return { rows, next, epoch, scannedFrom: lower, scannedTo: upper }
}
