// One command for a fresh demo: chain, contract, 10 songs, demo users, API, keeper, web, scripted round 2 votes and bots.
// Everything is reset on every start: a new chain and a new demo database (backend/demo.sqlite3).
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, createWriteStream, existsSync, mkdirSync, rmSync } from 'node:fs'
import { connect } from 'node:net'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import {
  API_URL, BACKEND, BOTS_PAUSED_FLAG, CONTRACTS, DEMO_DB, DEMO_PASSWORD, DEMO_USERS, FRONTEND, RPC_URL, RUNTIME,
  SCRIPTED_VOTES, SONG_COUNT, SONGS_DIR, WEB_URL, chainNowMs, contractAbi, ethers, localProvider, reason, sleep, songOwner, songUrl, wavDurationMs,
} from './config.mjs'

const python = process.platform === 'win32' ? join(BACKEND, '.venv', 'Scripts', 'python.exe') : join(BACKEND, '.venv', 'bin', 'python')
const hardhat = join(CONTRACTS, 'node_modules', 'hardhat', 'dist', 'src', 'cli.js')
const vite = join(FRONTEND, 'node_modules', 'vite', 'bin', 'vite.js')
// Optional development runner, e.g. WSL when Windows cannot load Hardhat's native module.
const hardhatRunner = process.env.DEMO_HARDHAT_RUNNER ? JSON.parse(process.env.DEMO_HARDHAT_RUNNER) : { command: process.execPath, args: [hardhat] }
if (typeof hardhatRunner.command !== 'string' || !Array.isArray(hardhatRunner.args) || hardhatRunner.args.some(value => typeof value !== 'string')) throw new Error('Invalid DEMO_HARDHAT_RUNNER configuration.')
const children = []
let stopping = false
const rpcPort = Number(new URL(RPC_URL).port || 80), apiPort = Number(new URL(API_URL).port || 80), webPort = Number(new URL(WEB_URL).port || 80)

function log(message) { console.log(`[demo] ${message}`) }
function fail(message) { console.error(`\n[demo] ${message}\n`); shutdown(1) }

function shutdown(code = 0) {
  if (stopping) return
  stopping = true
  for (const child of children.reverse()) if (child.exitCode === null) child.kill()
  setTimeout(() => process.exit(code), 500)
}
process.on('SIGINT', () => { log('Stopping...'); shutdown(0) })
process.on('SIGTERM', () => shutdown(0))

function start(name, command, args, options = {}) {
  const output = createWriteStream(join(RUNTIME, `${name}.log`))
  const child = spawn(command, args, { cwd: options.cwd, env: { ...process.env, ...options.env }, stdio: ['ignore', 'pipe', 'pipe'] })
  child.stdout.pipe(output); child.stderr.pipe(output)
  if (options.echo) { child.stdout.on('data', data => process.stdout.write(`[${name}] ${data}`)); child.stderr.pipe(process.stderr) }
  child.on('exit', code => { if (!stopping) fail(`${name} stopped unexpectedly (exit ${code}). See demo/.runtime/${name}.log`) })
  children.push(child)
  return child
}

function run(name, command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: options.cwd, env: { ...process.env, ...options.env }, encoding: 'utf8' })
  if (result.status !== 0) throw new Error(`${name} failed:\n${result.stdout}\n${result.stderr}`)
  return result.stdout
}

function portInUse(port) {
  return new Promise(resolve => {
    const socket = connect({ port, host: '127.0.0.1' })
    socket.once('connect', () => { socket.destroy(); resolve(true) })
    socket.once('error', () => resolve(false))
  })
}

async function waitFor(name, check, seconds = 60) {
  for (let i = 0; i < seconds * 4; i++) {
    try { if (await check()) return } catch { /* not ready yet */ }
    await sleep(250)
  }
  throw new Error(`${name} did not start in ${seconds} s. See demo/.runtime/`)
}

async function main() {
  for (const [path, hint] of [[python, 'cd backend; python -m venv .venv; .venv pip install -r requirements.txt'],
    [hardhat, 'cd contracts; npm ci'], [vite, 'cd frontend; npm ci']]) {
    if (!existsSync(path)) throw new Error(`Missing ${path}\nRun the first-time setup from the README (${hint}).`)
  }
  for (const port of [rpcPort, apiPort, webPort]) {
    if (await portInUse(port)) throw new Error(`Port ${port} is already in use. Stop the other chain/API/web server first.`)
  }
  mkdirSync(RUNTIME, { recursive: true })
  rmSync(BOTS_PAUSED_FLAG, { force: true })

  log('Compiling contracts...')
  run('Contract build', hardhatRunner.command, [...hardhatRunner.args, 'build'], { cwd: CONTRACTS })
  if (process.env.DEMO_CONTRACT_ARTIFACTS) cpSync(process.env.DEMO_CONTRACT_ARTIFACTS, join(CONTRACTS, 'artifacts'), { recursive: true })
  log('Starting a fresh local chain...')
  start('chain', hardhatRunner.command, [...hardhatRunner.args, 'node', '--hostname', '127.0.0.1', '--port', String(rpcPort)], { cwd: CONTRACTS })
  await waitFor('Chain', async () => (await fetch(RPC_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }) })).ok)
  const provider = await localProvider()
  const { abi, bytecode } = contractAbi()
  const treasury = await (await provider.getSigner(17)).getAddress()
  const box = await new ethers.ContractFactory(abi, bytecode, await provider.getSigner(0)).deploy(treasury)
  await box.waitForDeployment()
  const address = await box.getAddress()
  log(`CommunityJukebox deployed at ${address}`)
  const localArtifact = JSON.parse(await import('node:fs/promises').then(fs => fs.readFile(join(CONTRACTS, 'artifacts/contracts/LocalJukebox.sol/LocalJukebox.json'), 'utf8')))
  const local = await new ethers.ContractFactory(localArtifact.abi, localArtifact.bytecode, await provider.getSigner(0))
    .deploy(address, treasury, await (await provider.getSigner(18)).getAddress())
  await local.waitForDeployment()
  const localAddress = await local.getAddress()
  log(`LocalJukebox deployed at ${localAddress}; platform fees: account 17; admission signer: account 18.`)

  const users = await Promise.all(DEMO_USERS.map(async user => ({ ...user, signer: await provider.getSigner(user.account) })))
  const byName = Object.fromEntries(users.map(user => [user.name, user]))
  const djangoEnv = {
    DJANGO_SECRET_KEY: process.env.DJANGO_SECRET_KEY || `local-demo-${randomBytes(24).toString('hex')}`,
    DJANGO_DEBUG: 'True', DJANGO_ALLOWED_HOSTS: 'localhost,127.0.0.1',
    CORS_ALLOWED_ORIGINS: `${WEB_URL},http://127.0.0.1:${webPort},http://localhost:${webPort}`, DJANGO_DB_PATH: DEMO_DB,
    CHAIN_RPC_URL: RPC_URL, CHAIN_ID: '31337', JUKECOIN_ADDRESS: address, WALLET_LOGIN_DOMAIN: new URL(WEB_URL).host,
    LOCAL_JUKEBOX_ADDRESS: localAddress, LOCAL_ADMISSION_PRIVATE_KEY: '',
    DEMO_BOTS_FLAG: BOTS_PAUSED_FLAG,
  }
  log('Resetting the demo database and creating demo1-demo5...')
  for (const suffix of ['', '-journal', '-wal', '-shm']) rmSync(DEMO_DB + suffix, { force: true })
  run('Database migration', python, ['manage.py', 'migrate', '--noinput'], { cwd: BACKEND, env: djangoEnv })
  run('Demo users', python, ['manage.py', 'setup_demo_users', '--password', DEMO_PASSWORD,
    ...await Promise.all(users.map(user => user.signer.getAddress()))], { cwd: BACKEND, env: djangoEnv })

  log('Registering JukeBoxDemo1-10 from the demo users...')
  for (const user of users) await (await box.connect(user.signer).claimTokens()).wait()
  for (let n = 1; n <= SONG_COUNT; n++) {
    const owner = byName[songOwner(n).name]
    const durationMs = wavDurationMs(join(SONGS_DIR, `JukeBoxDemo${n}.wav`))
    await (await box.connect(owner.signer).registerSong(songUrl(n), `JukeBoxDemo${n}`, owner.name, durationMs)).wait()
  }

  start('api', python, ['manage.py', 'runserver', `127.0.0.1:${apiPort}`, '--noreload'], { cwd: BACKEND, env: djangoEnv })
  start('web', process.execPath, [vite, '--host', new URL(WEB_URL).hostname, '--port', String(webPort), '--strictPort'], { cwd: FRONTEND, env: {
    VITE_API_URL: API_URL, VITE_JUKECOIN_ADDRESS: address, VITE_CHAIN_ID: '31337',
    VITE_CHAIN_NAME: 'Hardhat Local', VITE_CHAIN_RPC_URL: RPC_URL,
  } })
  await waitFor('API', async () => (await fetch(`${API_URL}/health/`)).ok)
  await waitFor('Web app', async () => (await fetch(WEB_URL)).ok)
  // Start round 1 only now, so nobody misses the scripted part while services boot.
  await (await box.connect(users[0].signer).startBroadcast()).wait()
  start('keeper', process.execPath, [join(CONTRACTS, 'scripts', 'keeper.mjs')], { cwd: CONTRACTS,
    env: { JUKECOIN_ADDRESS: address, LOCAL_JUKEBOX_ADDRESS: localAddress, CHAIN_RPC_URL: RPC_URL } })
  const first = await box.getRound(1)
  const roundStart = Number(first[5])

  // Plain ASCII: some Windows consoles cannot show box-drawing characters.
  console.log(`
  ===================================================================
    Jukebox demo is running: ${WEB_URL}
    Log in as demo1 ... demo5   password: ${DEMO_PASSWORD}
    Admin panel: log in as admin / admin (pause or resume the demo users there)
    Round 1: JukeBoxDemo1-3 (${(Number(first[6]) - roundStart) / 1000} s). Round 2 votes arrive live.
    Bots vote and listen from round 3:  npm run demo:bots:pause | demo:bots:resume
    MetaMask: network "Hardhat Local", RPC ${RPC_URL}, chain ID 31337.
    After a restart: MetaMask > Settings > Advanced > Clear activity tab data.
    Logs: demo/.runtime/      Stop: Ctrl+C
  ===================================================================
`)

  // Timed by chain time, the clock the contract's voting cutoff uses.
  for (const vote of SCRIPTED_VOTES) {
    while (!stopping && await chainNowMs(provider) < roundStart + vote.at * 1000) await sleep(500)
    if (stopping) return
    try {
      await (await box.connect(byName[vote.user].signer).vote(2, vote.song, 1)).wait()
      log(`${vote.user} voted for JukeBoxDemo${vote.song} (round 2)`)
    } catch (err) { log(`Scripted vote by ${vote.user} failed: ${reason(err)}`) }
  }
  start('bots', process.execPath, [join(import.meta.dirname, 'bots.mjs'), address], { cwd: CONTRACTS, echo: true,
    env: { DEMO_RPC_URL: RPC_URL, DEMO_API_URL: API_URL, DEMO_WEB_URL: WEB_URL } })
}

main().catch(err => fail(err.message))
