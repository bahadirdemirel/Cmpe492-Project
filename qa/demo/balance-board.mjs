import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { context, ethers, localUrl } from './common.mjs'

const { manifest, provider, box } = await context(process.argv[2])
const port = Number(localUrl(manifest.boardUrl).port)
const html = await readFile(new URL('./balance-board.html', import.meta.url))
let cached, inFlight
async function snapshot() {
  if (cached && Date.now() - cached.at < 1500) return cached.value
  if (inFlight) return inFlight
  inFlight = (async () => {
    const block = await provider.getBlock('latest'), options = { blockTag: block.number }
    const active = Number(await box.currentVotingRound(options))
    const epoch = Number(await box.epoch(options))
    if (epoch !== manifest.epoch) throw new Error('Demo chain changed. Prepare a fresh demo.')
    const [users, escrow, current, previous] = await Promise.all([
      Promise.all(manifest.users.map(async person => {
        const [juke, native] = await Promise.all([box.balanceOf(person.address, options), provider.getBalance(person.address, block.number)])
        return { ...person, jukeWei: String(juke), eth: ethers.formatEther(native),
          deltaWei: String(juke - BigInt(person.baselineJukeWei)) }
      })), box.balanceOf(manifest.contract, options), box.getRound(active, options),
      active > 1 ? box.getRound(active - 1, options) : null,
    ])
    const roundData = (id, data) => data ? { id, finalized: data[3], settled: data[4], usedSeconds: Number(data[6]) / 1000,
      votes: Object.fromEntries(data[0].map((song, i) => [Number(song), Number(data[1][i])])), selected: data[2].map(Number) } : null
    const value = { preparedAt: manifest.preparedAt, webUrl: manifest.webUrl, rpcUrl: manifest.rpcUrl, contract: manifest.contract,
      epoch, block: block.number, chainTime: block.timestamp, deadline: epoch + active * manifest.windowSeconds,
      users, escrow: ethers.formatEther(escrow), current: roundData(active, current), previous: roundData(active - 1, previous),
      songs: manifest.songs, playlists: manifest.playlists, expected: manifest.expected, votes: manifest.votes }
    cached = { at: Date.now(), value }
    return value
  })()
  try { return await inFlight } finally { inFlight = null }
}
const server = createServer(async (req, res) => {
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' }
  if (req.method !== 'GET') { res.writeHead(405, headers); res.end(); return }
  if (req.url === '/' || req.url === '/index.html') {
    res.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); return
  }
  if (req.url === '/snapshot') {
    try { res.writeHead(200, { ...headers, 'Content-Type': 'application/json' }); res.end(JSON.stringify(await snapshot())) }
    catch (err) { res.writeHead(503, { ...headers, 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: err.shortMessage || err.message })) }
    return
  }
  res.writeHead(404, headers); res.end('Not found')
})
server.listen(port, '127.0.0.1', () => console.log(`Read-only five-wallet board: ${manifest.boardUrl}`))
function stop() { server.close(); provider.destroy() }
process.on('SIGINT', stop); process.on('SIGTERM', stop)
