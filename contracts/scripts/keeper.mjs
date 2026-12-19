import { Contract, JsonRpcProvider } from 'ethers'
import { readFile } from 'node:fs/promises'

const rpc = process.env.CHAIN_RPC_URL || 'http://127.0.0.1:8545'
const address = process.env.JUKECOIN_ADDRESS || '0x5FbDB2315678afecb367f032d93F642f64180aa3'
const url = new URL(rpc)
if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('This keeper is restricted to a local development chain.')
const provider = new JsonRpcProvider(rpc, undefined, { cacheTimeout: -1 })
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
const abi = JSON.parse(await readFile(new URL('../artifacts/contracts/CommunityJukebox.sol/CommunityJukebox.json', import.meta.url), 'utf8')).abi
const localAddress = process.env.LOCAL_JUKEBOX_ADDRESS
const localAbi = localAddress ? JSON.parse(await readFile(new URL('../artifacts/contracts/LocalJukebox.sol/LocalJukebox.json', import.meta.url), 'utf8')).abi : null
let roomCursor = 1n
let stopped = false
process.on('SIGINT', () => { stopped = true })
process.on('SIGTERM', () => { stopped = true })
console.log('Local keeper: starts the broadcast, fixes each round in its 15 s break, pays creators and refunds voters; gas paid by unlocked Hardhat account 19.')
try {
  while (!stopped) {
    try {
      if ((await provider.getNetwork()).chainId !== 31337n) throw new Error('Only Hardhat chain 31337 is permitted.')
      if (await provider.getCode(address) !== '0x') {
        // Hardhat otherwise leaves its timestamp unchanged while no user sends transactions.
        await provider.send('evm_mine', [])
        const signer = await provider.getSigner(19)
        const box = new Contract(address, abi, signer)
        if (await box.lastFinalizedRound() === 0n) {
          if (await box.songCount() >= await box.MIN_LIBRARY()) {
            await (await box.startBroadcast()).wait()
            console.log('Broadcast started with round 1')
          }
        } else if (await box.canFinalize()) {
          await (await box.advance()).wait()
          console.log(`Fixed round ${await box.lastFinalizedRound()}`)
        }
        for (let i = 0; i < 8; i++) {
          const next = await box.nextPayoutRound()
          if (next > await box.lastFinalizedRound()) break
          await (await box.processPayouts(next, 32)).wait()
          console.log(`Processed payouts/refunds for round ${next}`)
        }
        if (localAddress && await provider.getCode(localAddress) !== '0x') {
          const local = new Contract(localAddress, localAbi, signer)
          const count = await local.roomCount()
          // Bounded work per tick; round-robin across rooms so one busy room cannot starve the rest.
          for (let i = 0; i < 8 && BigInt(i) < count; i++) {
            if (roomCursor > count) roomCursor = 1n
            const id = roomCursor++
            try {
              if (await local.canAdvance(id)) await (await local.advance(id)).wait()
              for (let batch = 0; batch < 4; batch++) {
                const payment = await local.nextPayment(id)
                if (payment.roundId === 0n) break
                await (await local.processPayouts(id, payment.generation, payment.roundId, 32)).wait()
              }
            } catch (error) { console.error(`Local room ${id}: ${error.revert?.name || error.shortMessage || error.message}`) }
          }
        }
      }
    } catch (err) { console.error(err.revert?.name || err.shortMessage || err.message) }
    await delay(1000)
  }
} finally { provider.destroy() }
