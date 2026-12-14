import { Contract, JsonRpcProvider } from 'ethers'
import { readFile } from 'node:fs/promises'

const rpc = process.env.CHAIN_RPC_URL || 'http://127.0.0.1:8545'
const address = process.env.JUKECOIN_ADDRESS || '0x5FbDB2315678afecb367f032d93F642f64180aa3'
const url = new URL(rpc)
if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('This keeper is restricted to a local development chain.')
const provider = new JsonRpcProvider(rpc, undefined, { cacheTimeout: -1 })
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
const abi = JSON.parse(await readFile(new URL('../artifacts/contracts/CommunityJukebox.sol/CommunityJukebox.json', import.meta.url), 'utf8')).abi
let stopped = false
process.on('SIGINT', () => { stopped = true })
process.on('SIGTERM', () => { stopped = true })
console.log('Local keeper: finalization, creator payouts and refunds; gas paid by unlocked Hardhat account 19.')
try {
  while (!stopped) {
    try {
      if ((await provider.getNetwork()).chainId !== 31337n) throw new Error('Only Hardhat chain 31337 is permitted.')
      if (await provider.getCode(address) !== '0x') {
        // Hardhat otherwise leaves its timestamp unchanged while no user sends transactions.
        await provider.send('evm_mine', [])
        const signer = await provider.getSigner(19)
        const box = new Contract(address, abi, signer)
        const active = await box.currentVotingRound()
        for (let i = 0; i < 8; i++) {
          const next = await box.lastFinalizedRound() + 1n
          if (next >= active) break
          await (await box.finalizeRound(next)).wait()
          console.log(`Finalized round ${next}`)
        }
        for (let i = 0; i < 8; i++) {
          const next = await box.nextPayoutRound()
          if (next > await box.lastFinalizedRound()) break
          await (await box.processPayouts(next, 32)).wait()
          console.log(`Processed payouts/refunds for round ${next}`)
        }
      }
    } catch (err) { console.error(err.shortMessage || err.message) }
    await delay(1500)
  }
} finally { provider.destroy() }
