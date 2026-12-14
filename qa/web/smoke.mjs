import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile, writeFile, mkdir } from 'node:fs/promises'

const { ethers } = createRequire(new URL('../../contracts/package.json', import.meta.url))('ethers')
const api = process.env.QA_API_URL || 'http://127.0.0.1:18000/api'
const rpc = process.env.QA_CHAIN_URL || 'http://127.0.0.1:18545'
for (const value of [api, rpc]) {
  const url = new URL(value)
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Only loopback test services are allowed')
  assert.equal(url.protocol, 'http:')
}
const provider = new ethers.JsonRpcProvider(rpc, undefined, { cacheTimeout: -1 })
const results = []
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const amount = value => ethers.parseEther(value)
const sunoSource = 'https://suno.com/song/8ef28503-54d3-4d9d-bced-e3c4c3234017'
async function check(name, callback) { await callback(); results.push({ name, passed: true }); console.log(`PASS ${name}`) }
async function request(path, { token, method = 'GET', body, expected = 200 } = {}) {
  const response = await fetch(api + path, { method, headers: { ...(token ? { Authorization: `Token ${token}` } : {}),
    ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const data = response.status === 204 ? null : response.headers.get('content-type')?.includes('application/json') ? await response.json() : await response.text()
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(data)}`)
  return data
}
async function session(wallet) {
  const challenge = await request('/auth/wallet/challenge/', { method: 'POST', body: { address: wallet.address } })
  return request('/auth/wallet/verify/', { method: 'POST', body: {
    challenge_id: challenge.challenge_id, signature: await wallet.signMessage(challenge.message),
  } })
}
async function sample(seconds) {
  const url = `https://samplelib.com/wav/sample-${seconds}s.wav`
  const response = await fetch(url)
  assert.equal(response.status, 200, 'Public sample audio unavailable')
  const data = Buffer.from(await response.arrayBuffer())
  assert.equal(data.toString('ascii', 0, 4), 'RIFF')
  let byteRate, dataBytes
  for (let offset = 12; offset + 8 <= data.length;) {
    const tag = data.toString('ascii', offset, offset + 4), size = data.readUInt32LE(offset + 4)
    if (tag === 'fmt ') byteRate = data.readUInt32LE(offset + 16)
    if (tag === 'data') { dataBytes = size; break }
    offset += 8 + size + size % 2
  }
  assert.ok(byteRate && dataBytes)
  return { url, durationMs: Math.ceil(dataBytes / byteRate * 1000) }
}

try {
  // Samples are read in this test client to obtain truthful durations; no audio is saved on the API server.
  const media = await Promise.all([sample(12), sample(15), sample(6)])
  assert.ok(media.reduce((sum, item) => sum + item.durationMs, 0) > 30000, 'Samples must overflow the demo slot')
  for (let attempt = 0; attempt < 50; attempt++) {
    try { await request('/health/'); await provider.getBlockNumber(); break }
    catch (err) { if (attempt === 49) throw err; await sleep(200) }
  }
  assert.equal((await provider.getNetwork()).chainId, 31337n)
  const artifact = JSON.parse(await readFile(new URL('../../contracts/artifacts/contracts/CommunityJukebox.sol/CommunityJukebox.json', import.meta.url), 'utf8'))
  const owner = await provider.getSigner(0)
  const box = await new ethers.ContractFactory(artifact.abi, artifact.bytecode, owner).deploy(30)
  await box.waitForDeployment()
  assert.equal((await box.getAddress()).toLowerCase(), '0x5fbdb2315678afecb367f032d93f642f64180aa3', 'Use a fresh isolated node')
  const wallets = [ethers.Wallet.createRandom(), ethers.Wallet.createRandom(), ethers.Wallet.createRandom()]
  const signers = wallets.map(wallet => new ethers.NonceManager(wallet.connect(provider)))
  const sessions = await Promise.all(wallets.map(session))
  for (let i = 0; i < wallets.length; i++) {
    await (await owner.sendTransaction({ to: wallets[i].address, value: amount('1') })).wait()
    await (await box.connect(signers[i]).claimTokens()).wait()
  }
  const [creator, alice, bob] = wallets
  const [creatorSigner, aliceSigner, bobSigner] = signers
  await check('wallet signature login restores the same on-chain wallet identity', async () => {
    assert.equal((await session(creator)).user.id, sessions[0].user.id)
  })
  const ids = []
  await check('URLs, uploader and durations register on-chain without a server upload', async () => {
    for (let i = 0; i < media.length; i++) {
      const item = media[i]
      // QA A uses test audio to exercise Suno provenance; it is not the actual Suno recording.
      const tx = i === 0 ? await box.connect(creatorSigner).registerSunoSong(sunoSource, item.url, 'QA A · Suno import test', 'QA test media', item.durationMs)
        : await box.connect(creatorSigner).registerSong(item.url, `QA ${['A', 'B', 'C'][i]}`, 'QA Creator', item.durationMs)
      await tx.wait()
      ids.push(Number(await box.songCount()))
    }
    const library = await request('/library/', { token: sessions[0].token })
    assert.equal(library.length, 3)
    assert.equal(library[0].remote_url, media[0].url)
    assert.equal(library[0].uploader_address, creator.address.toLowerCase())
    assert.equal(library[0].source_url, sunoSource)
    assert.equal(await box.sunoSource(ids[0]), sunoSource)
    await request('/uploads/', { method: 'POST', token: sessions[0].token, body: {}, expected: 404 })
  })
  await check('Suno lookup rejects other hosts and supports canonical/manual metadata fallback', async () => {
    await request('/sources/suno/', { method: 'POST', token: sessions[0].token, body: { url: 'https://example.com/not-suno' }, expected: 400 })
    const data = await request('/sources/suno/', { method: 'POST', token: sessions[0].token, body: { url: sunoSource } })
    assert.equal(data.url, sunoSource)
    assert.equal(data.short, false)
  })
  await check('profile shows only the owner uploads and playlists', async () => {
    const profile = await request('/profile/', { token: sessions[0].token })
    assert.equal(profile.uploads.length, 3)
    assert.equal((await request('/profile/', { token: sessions[1].token })).uploads.length, 0)
    const playlist = await request('/playlists/', { method: 'POST', token: sessions[0].token, body: { title: 'My on-chain songs' }, expected: 201 })
    await request(`/playlists/${playlist.id}/songs/${profile.uploads[0].id}/`, { method: 'PUT', token: sessions[0].token })
    assert.equal((await request('/profile/', { token: sessions[0].token })).playlists[0].songs.length, 1)
    assert.equal((await request('/profile/', { token: sessions[1].token })).playlists.length, 0)
  })
  const creatorBefore = await box.balanceOf(creator.address)
  await check('individual listening transfers JUKE directly to the uploader wallet', async () => {
    const id = ethers.id('qa-individual-listen')
    await (await box.connect(aliceSigner).listen(ids[0], id)).wait()
    assert.equal(await box.balanceOf(creator.address), creatorBefore + amount('0.001'))
    assert.equal(await box.balanceOf(alice.address), amount('999.999'))
    assert.equal(await box.balanceOf(await box.getAddress()), 0n)
  })
  let round = await box.currentVotingRound()
  const latest = await provider.getBlock('latest')
  const deadline = Number(await box.epoch()) + Number(round) * 30
  if (deadline - latest.timestamp < 18) {
    console.log('Waiting for the next complete voting window…')
    while (await box.currentVotingRound() === round) await sleep(500)
    round = await box.currentVotingRound()
  }
  await check('one wallet buys several paid votes and can vote for several songs', async () => {
    await (await box.connect(aliceSigner).setVotingDelegate(bob.address, 3, round)).wait()
    await (await box.connect(bobSigner).voteFor(alice.address, round, ids[0], 3)).wait()
    await (await box.connect(bobSigner).vote(round, ids[0], 2)).wait()
    await (await box.connect(aliceSigner).vote(round, ids[1], 2)).wait()
    await (await box.connect(bobSigner).vote(round, ids[1], 2)).wait()
    await (await box.connect(aliceSigner).vote(round, ids[2], 1)).wait()
    await (await box.connect(bobSigner).vote(round, ids[2], 1)).wait()
    assert.equal(await box.voteQuantity(round, ids[0], alice.address), 3n)
    assert.equal(await box.balanceOf(await box.getAddress()), amount('0.011'))
  })
  await check('delegation uses the owner cap and is revocable without resetting spent votes', async () => {
    assert.equal(await box.delegatedSpent(round, alice.address), 3n)
    assert.equal((await box.getDelegation(alice.address, round))[4], 0n)
    assert.equal(await box.balanceOf(alice.address), amount('999.993'))
    assert.equal(await box.balanceOf(bob.address), amount('999.995'))
    await (await box.connect(aliceSigner).setVotingDelegate(ethers.ZeroAddress, 0, 0)).wait()
    assert.equal((await box.getDelegation(alice.address, round))[0], ethers.ZeroAddress)
    assert.equal(await box.delegatedSpent(round, alice.address), 3n)
  })
  await check('favorites remain personal and playlists stay private until shared', async () => {
    const library = await request('/library/', { token: sessions[1].token })
    await request(`/favorites/${library[0].id}/`, { method: 'PUT', token: sessions[1].token })
    assert.equal((await request('/favorites/', { token: sessions[1].token })).length, 1)
    assert.equal((await request('/favorites/', { token: sessions[2].token })).length, 0)
    const playlist = (await request('/profile/', { token: sessions[0].token })).playlists[0]
    await request(`/shared/playlists/${playlist.share_token}/`, { expected: 404 })
    await request(`/playlists/${playlist.id}/`, { method: 'PATCH', token: sessions[0].token, body: { is_public: true } })
    assert.equal((await request(`/shared/playlists/${playlist.share_token}/`)).songs.length, 1)
  })
  console.log(`Waiting for keeper finalization and automatic wallet refunds for round ${round}…`)
  const waitUntil = Date.now() + 70000
  while (!(await box.getRound(round))[4]) {
    assert.ok(Date.now() < waitUntil, 'The keeper did not finish the round payouts')
    await sleep(500)
  }
  await check('time-budget selection excludes overflowing songs and refunds every affected voter', async () => {
    const result = await box.getRound(round)
    const selected = []
    let used = 0
    for (let i = 0; i < ids.length; i++) if (used + media[i].durationMs <= 30000) { selected.push(i); used += media[i].durationMs }
    assert.deepEqual(result[2].map(Number), selected.map(index => ids[index]))
    assert.ok(result[6] <= 30000n)
    const aliceSpent = selected.reduce((sum, index) => sum + [3, 2, 1][index], 0)
    const bobSpent = selected.reduce((sum, index) => sum + [2, 2, 1][index], 0)
    assert.equal(await box.balanceOf(alice.address), amount('999.999') - BigInt(aliceSpent) * amount('0.001'))
    assert.equal(await box.balanceOf(bob.address), amount('1000') - BigInt(bobSpent) * amount('0.001'))
    assert.equal(await box.balanceOf(creator.address), creatorBefore + amount('0.001') + BigInt(aliceSpent + bobSpent) * amount('0.001'))
    for (let index = 0; index < ids.length; index++) if (!selected.includes(index)) {
      assert.equal(await box.refunded(round, ids[index], alice.address), true)
      assert.equal(await box.refunded(round, ids[index], bob.address), true)
    }
    assert.equal(await box.balanceOf(await box.getAddress()), 0n)
  })
  await check('the global broadcast and next voting window advance on-chain', async () => {
    assert.ok(await box.currentVotingRound() > round)
    const broadcast = await box.getBroadcast()
    assert.equal(broadcast[3], round)
    assert.equal(broadcast[4], true)
    assert.ok((await box.getRound(round))[2].includes(broadcast[0]))
  })
  await check('historical charts preserve total votes and their delegated subset on-chain', async () => {
    const stats = await box.getSongStats(round, ids)
    assert.deepEqual(stats[0].map(Number), [5, 4, 2])
    assert.deepEqual(stats[1].map(Number), [3, 0, 0])
    const selected = (await box.getRound(round))[2]
    for (const id of selected) {
      assert.equal(await box.lastSelectedRound(id), round)
      await box.connect(signers[1]).vote.staticCall(await box.currentVotingRound(), id, 1)
    }
  })
  const browser = await request('/auth/register/', { method: 'POST', body: { username: 'web_ui_qa', password: 'Jukebox-Demo-2026!' }, expected: 201 })
  assert.ok(browser.user.id)
  await mkdir(new URL('./runtime/', import.meta.url), { recursive: true })
  await writeFile(new URL('./runtime/latest-results.json', import.meta.url), JSON.stringify({ checked_at: new Date().toISOString(), results }, null, 2))
  console.log(`All ${results.length} live checks passed.`)
} finally { provider.destroy() }
