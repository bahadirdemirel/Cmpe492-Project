// Demo controls: node demo/control.mjs bots pause|resume|status
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { BOTS_PAUSED_FLAG, RUNTIME } from './config.mjs'

const [target, action] = process.argv.slice(2)
if (target !== 'bots' || !['pause', 'resume', 'status'].includes(action)) {
  console.error('Usage: node demo/control.mjs bots pause|resume|status')
  process.exit(1)
}
if (action === 'pause') { mkdirSync(RUNTIME, { recursive: true }); writeFileSync(BOTS_PAUSED_FLAG, new Date().toISOString()) }
if (action === 'resume') rmSync(BOTS_PAUSED_FLAG, { force: true })
console.log(`Demo bots are ${existsSync(BOTS_PAUSED_FLAG) ? 'paused' : 'active'}.`)
