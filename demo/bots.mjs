// Demo bots: demo1-demo5 vote and listen at random moments in each voting window, from round 3 on.
// Pause/resume: npm run demo:bots:pause | npm run demo:bots:resume (a flag file, checked every second).
import { existsSync } from 'node:fs'
import { BOT_TASTES, BOTS_PAUSED_FLAG, DEMO_USERS, chainNowMs, contractAbi, ethers, localProvider, reason, sleep } from './config.mjs'

const FIRST_BOT_ROUND = 3n // round 2 is scripted
const VOTE_CHANCE = 0.8, LISTEN_CHANCE = 0.35, FAVORITE_CHANCE = 0.7
const MARGIN_MS = 3000

const address = process.argv[2] || process.env.JUKECOIN_ADDRESS
if (!ethers.isAddress(address)) throw new Error('Pass the CommunityJukebox address.')
const provider = await localProvider()
const { abi } = contractAbi()
const reader = new ethers.Contract(address, abi, provider)
const bots = await Promise.all(DEMO_USERS.map(async user => ({ ...user, box: reader.connect(await provider.getSigner(user.account)) })))
const pick = list => list[Math.floor(Math.random() * list.length)]
let stopped = false, paused = null, plannedRound = 0n, plan = []
process.on('SIGINT', () => { stopped = true })
process.on('SIGTERM', () => { stopped = true })

// All moments are chain time, the clock the contract's voting cutoff uses.
function planRound(roundId, closesAtMs, now) {
  const from = now + MARGIN_MS, until = closesAtMs - MARGIN_MS
  plan = []
  if (until <= from) return
  const moment = () => from + Math.random() * (until - from)
  for (const bot of bots) {
    if (Math.random() < VOTE_CHANCE) plan.push({ at: moment(), bot, kind: 'vote', quantity: Math.random() < 0.7 ? 1 : 2 })
    if (Math.random() < LISTEN_CHANCE) plan.push({ at: moment(), bot, kind: 'listen' })
  }
  plan.sort((a, b) => a.at - b.at)
  console.log(`Round ${roundId}: ${plan.filter(a => a.kind === 'vote').length} bot votes and ${plan.filter(a => a.kind === 'listen').length} listens planned`)
}

async function act(action, roundId) {
  const songCount = Number(await reader.songCount())
  if (action.kind === 'listen') {
    const song = 1 + Math.floor(Math.random() * songCount)
    await (await action.bot.box.listen(song, ethers.hexlify(ethers.randomBytes(32)))).wait()
    return `${action.bot.name} listened to song #${song}`
  }
  // The round right before cannot be voted for: it plays just before this one.
  const blocked = new Set((await reader.getRound(roundId - 1n))[2].map(Number))
  const eligible = Array.from({ length: songCount }, (_, i) => i + 1).filter(id => !blocked.has(id))
  const favorites = (BOT_TASTES[action.bot.name] || []).filter(id => eligible.includes(id))
  const song = favorites.length && Math.random() < FAVORITE_CHANCE ? pick(favorites) : pick(eligible)
  await (await action.bot.box.vote(roundId, song, action.quantity)).wait()
  return `${action.bot.name} voted ${action.quantity}x for song #${song} (round ${roundId})`
}

console.log('Demo bots running. Local chain only; they follow the same contract rules as every user.')
while (!stopped) {
  try {
    const nowPaused = existsSync(BOTS_PAUSED_FLAG)
    if (nowPaused !== paused) { paused = nowPaused; console.log(paused ? 'Bots paused.' : 'Bots active.') }
    const status = await reader.getVotingStatus()
    const roundId = status.roundId
    if (!paused && roundId >= FIRST_BOT_ROUND && status.open) {
      const now = await chainNowMs(provider)
      if (roundId !== plannedRound) { plannedRound = roundId; planRound(roundId, Number(status.closesAtMs), now) }
      while (plan.length && plan[0].at <= now && !stopped) {
        const action = plan.shift()
        try { console.log(await act(action, roundId)) }
        catch (err) { console.log(`${action.bot.name} skipped a ${action.kind}: ${reason(err)}`) }
      }
    }
  } catch (err) { console.error(reason(err)) }
  await sleep(1000)
}
provider.destroy()
