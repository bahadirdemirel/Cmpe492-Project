import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { context, sleep } from './common.mjs'

const command = process.argv[2]
if (!['settle', 'status'].includes(command)) throw new Error('Usage: node qa/demo/control.mjs settle|status <run_path>')
const { manifest, path, provider, box } = await context(process.argv[3])
try {
  const round = await box.currentVotingRound()
  if (command === 'settle') {
    const target = manifest.epoch + Number(round) * manifest.windowSeconds
    // Development-only clock jump. No user wallet transaction is sent by this helper.
    try { await provider.send('evm_setNextBlockTimestamp', [target]); await provider.send('evm_mine', []) }
    catch (err) { if ((await provider.getBlock('latest')).timestamp < target) throw err }
    const timeout = Date.now() + 30000
    while (!(await box.getRound(round))[4]) {
      if (Date.now() > timeout) throw new Error('Keeper settlement timed out. Inspect keeper.err.log in the run folder.')
      await sleep(500)
    }
    await writeFile(resolve(path, 'last-settled.json'), JSON.stringify({ round: Number(round), settledAt: new Date().toISOString() }, null, 2))
    console.log(`Round ${round} finalized; uploader payments/refunds complete. Next voting round ${await box.currentVotingRound()}.`)
  }
  for (const user of manifest.users) console.log(`${user.name}: ${await box.balanceOf(user.address)} wei JUKE`)
} finally { provider.destroy() }
