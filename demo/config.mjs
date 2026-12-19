// Shared settings for the local demo (`npm run demo`). Local Hardhat chain only.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

export const ROOT = fileURLToPath(new URL('..', import.meta.url))
export const CONTRACTS = join(ROOT, 'contracts')
export const BACKEND = join(ROOT, 'backend')
export const FRONTEND = join(ROOT, 'frontend')
export const RUNTIME = join(ROOT, 'demo', '.runtime')
export const BOTS_PAUSED_FLAG = join(RUNTIME, 'bots-paused')
export const DEMO_DB = join(BACKEND, 'demo.sqlite3')
export const SONGS_DIR = join(BACKEND, 'demo_songs')

export const RPC_URL = process.env.DEMO_RPC_URL || 'http://127.0.0.1:8545'
export const API_URL = process.env.DEMO_API_URL || 'http://localhost:8000/api'
export const WEB_URL = process.env.DEMO_WEB_URL || 'http://localhost:5173'
for (const address of [RPC_URL, API_URL, WEB_URL]) {
  const url = new URL(address)
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.username || url.password) throw new Error('Demo URLs must use a local HTTP address.')
}
export const CHAIN_ID = 31337n

export const DEMO_PASSWORD = 'demo.user!1'
/** demoN uses unlocked Hardhat account #N; the keeper uses #19. */
export const DEMO_USERS = [1, 2, 3, 4, 5].map(n => ({ name: `demo${n}`, account: n }))
export const SONG_COUNT = 10
/** JukeBoxDemoN is uploaded by demo((N - 1) % 5 + 1), who is also its artist. */
export const songOwner = n => DEMO_USERS[(n - 1) % DEMO_USERS.length]
export const songUrl = n => `${API_URL}/demo-songs/JukeBoxDemo${n}.wav`

/** Round 2 votes, cast during round 1 at these offsets (seconds after round 1 starts). */
export const SCRIPTED_VOTES = [
  { user: 'demo1', song: 7, at: 15 },
  { user: 'demo3', song: 9, at: 35 },
  { user: 'demo5', song: 7, at: 55 },
  { user: 'demo2', song: 8, at: 75 },
  { user: 'demo4', song: 10, at: 95 },
]
/** Bots favour these songs; they still vote for others now and then. */
export const BOT_TASTES = { demo1: [3, 7, 9], demo2: [1, 5, 8], demo3: [2, 6, 10], demo4: [4, 7, 9], demo5: [1, 8, 10] }

export const { ethers } = createRequire(join(CONTRACTS, 'package.json'))('ethers')

export function contractAbi() {
  const path = join(CONTRACTS, 'artifacts', 'contracts', 'CommunityJukebox.sol', 'CommunityJukebox.json')
  return JSON.parse(readFileSync(path, 'utf8'))
}

/** Refuse anything that is not the Hardhat chain on this machine: the demo wallets use public keys. */
export async function localProvider(rpc = RPC_URL) {
  const url = new URL(rpc)
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('The demo only runs against a local chain.')
  }
  const provider = new ethers.JsonRpcProvider(rpc, undefined, { cacheTimeout: -1 })
  if ((await provider.getNetwork()).chainId !== CHAIN_ID) throw new Error('The demo only runs on Hardhat chain 31337.')
  return provider
}

/** Exact length of a PCM WAV file in milliseconds. */
export function wavDurationMs(path) {
  const data = readFileSync(path)
  if (data.toString('ascii', 0, 4) !== 'RIFF' || data.toString('ascii', 8, 12) !== 'WAVE') throw new Error(`${path} is not a WAV file`)
  let byteRate = 0
  for (let offset = 12; offset + 8 <= data.length;) {
    const id = data.toString('ascii', offset, offset + 4), size = data.readUInt32LE(offset + 4)
    if (id === 'fmt ') byteRate = data.readUInt32LE(offset + 16)
    if (id === 'data') {
      if (!byteRate) break
      return Math.round(size / byteRate * 1000)
    }
    offset += 8 + size + (size % 2)
  }
  throw new Error(`${path} has no readable audio data`)
}

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/** Readable reason for a failed call: the contract's custom error name when there is one. */
export const reason = err => err.revert?.name || err.shortMessage || err.message

/** Chain time in ms (the contract's clock; the keeper mines a block every second). */
export async function chainNowMs(provider) {
  return Number((await provider.getBlock('latest')).timestamp) * 1000
}
