import assert from 'node:assert/strict'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { context, ethers, request } from './common.mjs'

const { path, manifest, provider, box } = await context(process.argv[2])
const results = [], sessions = new Map(), signers = new Map()
const user = key => manifest.users.find(person => person.key === key)
const song = key => manifest.songs.find(track => track.key === key)
const amount = ethers.parseEther
async function check(name, callback) { await callback(); results.push({ name, passed: true }); console.log(`PASS ${name}`) }
const reverts = name => err => { try { return box.interface.parseError(err.data || err.info?.error?.data)?.name === name } catch { return false } }
try {
  const credentials = JSON.parse(await readFile(resolve(path, 'demo-credentials.json'), 'utf8'))
  for (const person of credentials) {
    sessions.set(person.key, await request(manifest.apiUrl, '/auth/login/', { method: 'POST', body: { username: person.username, password: person.password } }))
    signers.set(person.key, await provider.getSigner(person.walletIndex))
  }
  await check('five password accounts restore their distinct linked wallets and funded baselines', async () => {
    assert.equal(sessions.size, 5)
    for (const person of manifest.users) {
      assert.equal(sessions.get(person.key).user.wallet_address, person.address.toLowerCase())
      assert.equal(String(await box.balanceOf(person.address)), person.baselineJukeWei)
    }
  })
  const api = (key, route, options = {}) => request(manifest.apiUrl, route, { token: sessions.get(key).token, ...options })
  await check('creator profiles, favorites and public/private playlists are ready', async () => {
    for (const person of manifest.users) assert.equal((await api(person.key, '/profile/')).uploads.length, ['ayse', 'bora', 'cem'].includes(person.key) ? 1 : 0)
    assert.equal((await api('elif', '/favorites/')).length, 3)
    const publicList = manifest.playlists.find(item => item.isPublic), privateList = manifest.playlists.find(item => !item.isPublic)
    const route = item => '/shared/playlists/' + item.url.split('/').at(-1) + '/'
    assert.equal((await request(manifest.apiUrl, route(publicList))).songs.length, 3)
    await request(manifest.apiUrl, route(privateList), { expected: 404 })
    await api('deniz', `/playlists/${privateList.id}/`, { method: 'PATCH', body: { title: 'Not allowed' }, expected: 404 })
  })
  const round = await box.currentVotingRound()
  await check('two individual listens pay the two uploaders directly', async () => {
    await (await box.connect(signers.get('cem')).listen(song('A').id, ethers.id('demo-cem-A'))).wait()
    await (await box.connect(signers.get('elif')).listen(song('C').id, ethers.id('demo-elif-C'))).wait()
    assert.equal(await box.balanceOf(user('ayse').address), amount('999.991'))
    assert.equal(await box.balanceOf(user('cem').address), amount('999.99'))
    assert.equal(await box.balanceOf(user('elif').address), amount('999.999'))
  })
  await check('all five users cast the planned 18 votes including Elif delegated through Deniz', async () => {
    await (await box.connect(signers.get('elif')).setVotingDelegate(user('deniz').address, 3, round + 1n)).wait()
    for (const vote of manifest.votes) {
      const tx = vote.delegate ? await box.connect(signers.get(vote.delegate)).voteFor(user(vote.owner).address, round, song(vote.song).id, vote.quantity)
        : await box.connect(signers.get(vote.owner)).vote(round, song(vote.song).id, vote.quantity)
      await tx.wait()
    }
    for (const [key, count] of Object.entries(manifest.expected.votes)) assert.equal(await box.voteCount(round, song(key).id), BigInt(count))
    assert.equal(await box.balanceOf(manifest.contract), amount('0.018'))
  })
  await check('delegate cap rejects excess spend and revocation/renewal cannot reset it', async () => {
    await assert.rejects(box.connect(signers.get('deniz')).voteFor(user('elif').address, round, song('A').id, 1), reverts('DelegationLimitExceeded'))
    await (await box.connect(signers.get('elif')).setVotingDelegate(ethers.ZeroAddress, 0, 0)).wait()
    await assert.rejects(box.connect(signers.get('deniz')).voteFor(user('elif').address, round, song('A').id, 1), reverts('InvalidDelegation'))
    await (await box.connect(signers.get('elif')).setVotingDelegate(user('deniz').address, 3, round + 1n)).wait()
    assert.equal((await box.getDelegation(user('elif').address, round))[4], 0n)
  })
  const { stdout } = await promisify(execFile)(process.execPath, [fileURLToPath(new URL('./control.mjs', import.meta.url)), 'settle', path], { timeout: 40000 })
  console.log(stdout.split('\n')[0])
  await check('keeper selects A+C and returns all seven B votes to their original paying wallets', async () => {
    const result = await box.getRound(round)
    assert.deepEqual(result[2].map(Number), ['A', 'C'].map(key => song(key).id))
    assert.equal(result[4], true)
    for (const [key, expected] of Object.entries(manifest.expected.finalJuke)) assert.equal(await box.balanceOf(user(key).address), amount(expected))
    for (const key of ['bora', 'deniz', 'elif']) assert.equal(await box.refunded(round, song('B').id, user(key).address), true)
    assert.equal(await box.balanceOf(manifest.contract), 0n)
  })
  await check('historical metrics match the plan and selected songs accept next-round direct/delegated votes', async () => {
    const stats = await box.getSongStats(round, manifest.songs.map(item => item.id))
    assert.deepEqual(stats[0].map(Number), [8, 7, 3]); assert.deepEqual(stats[1].map(Number), [3, 0, 0]); assert.deepEqual(stats[2].map(Number), [1, 0, 1])
    const next = await box.currentVotingRound()
    await box.connect(signers.get('ayse')).vote.staticCall(next, song('A').id, 1)
    await box.connect(signers.get('deniz')).voteFor.staticCall(user('elif').address, next, song('C').id, 1)
  })
  await check('Elif can register another URL and immediately see it in her profile', async () => {
    const extra = manifest.extraUpload
    await (await box.connect(signers.get('elif')).registerSong(extra.url, extra.title, 'Samplelib · demo örneği', extra.durationMs)).wait()
    const profile = await api('elif', '/profile/')
    assert.equal(profile.uploads.length, 1); assert.equal(profile.uploads[0].title, extra.title)
    assert.equal(await box.balanceOf(user('elif').address), amount(manifest.expected.finalJuke.elif) - amount('0.01'))
  })
  await writeFile(resolve(path, 'rehearsal-results.json'), JSON.stringify({ checkedAt: new Date().toISOString(), round: Number(round), results }, null, 2))
  console.log(`All ${results.length} five-user rehearsal checks passed. Use a fresh demo for the manual run.`)
} finally { provider.destroy() }
