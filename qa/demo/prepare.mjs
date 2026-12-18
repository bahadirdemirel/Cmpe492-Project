import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { ethers, personas, votePlan, localUrl, request, sleep } from './common.mjs'

const runPath = resolve(process.argv[2] || '.')
const services = JSON.parse((await readFile(resolve(runPath, 'services.json'), 'utf8')).replace(/^\uFEFF/, ''))
const api = services.api_url, rpc = services.chain_url, web = services.web_url
const boardUrl = `http://127.0.0.1:${Number(process.argv[3] || 18001)}`
for (const value of [api, rpc, web, boardUrl]) localUrl(value)
const provider = new ethers.JsonRpcProvider(rpc, undefined, { cacheTimeout: -1 })
try {
  for (let retry = 0; ; retry++) {
    try { await request(api, '/health/'); await provider.getBlockNumber(); break }
    catch (err) { if (retry >= 50) throw err; await sleep(200) }
  }
  assert.equal((await provider.getNetwork()).chainId, 31337n)
  const deployer = await provider.getSigner(0)
  assert.equal(await provider.getTransactionCount(await deployer.getAddress()), 0, 'Use a fresh isolated demo chain')
  assert.equal(await provider.getCode('0x5FbDB2315678afecb367f032d93F642f64180aa3'), '0x')
  // Public Hardhat development mnemonic. These wallets must never hold real assets.
  const credentials = personas.map((person, i) => {
    const wallet = ethers.HDNodeWallet.fromPhrase('test test test test test test test test test test test junk', undefined, `m/44'/60'/0'/0/${i + 1}`)
    return { ...person, username: `demo_${person.key}`, password: `Juke492-${randomBytes(5).toString('hex')}!`,
      walletIndex: i + 1, address: wallet.address, privateKey: wallet.privateKey, wallet }
  })
  const urls = ['https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3',
    'https://samplelib.com/lib/preview/mp3/sample-30s.mp3', 'https://samplelib.com/lib/preview/mp3/sample-6s.mp3']
  const { stdout } = await promisify(execFile)(fileURLToPath(new URL('../../backend/.venv/Scripts/python.exe', import.meta.url)),
    [fileURLToPath(new URL('./probe_audio.py', import.meta.url)), ...urls], { timeout: 50000 })
  const media = JSON.parse(stdout)
  assert.ok(media[0].durationMs + media[2].durationMs < 600000)
  assert.ok(media[0].durationMs + media[1].durationMs > 600000)
  console.log('Audio URLs and real durations verified in client memory.')
  const artifact = JSON.parse(await readFile(new URL('../../contracts/artifacts/contracts/CommunityJukebox.sol/CommunityJukebox.json', import.meta.url), 'utf8'))
  const box = await new ethers.ContractFactory(artifact.abi, artifact.bytecode, deployer).deploy(600)
  await box.waitForDeployment()
  const address = await box.getAddress()
  assert.equal(address.toLowerCase(), '0x5fbdb2315678afecb367f032d93f642f64180aa3')
  const sessions = new Map(), signers = new Map()
  for (const person of credentials) {
    const signer = await provider.getSigner(person.walletIndex)
    assert.equal((await signer.getAddress()).toLowerCase(), person.address.toLowerCase())
    signers.set(person.key, signer)
    const session = await request(api, '/auth/register/', { method: 'POST', expected: 201,
      body: { username: person.username, password: person.password } })
    const challenge = await request(api, '/auth/wallet/challenge/', { method: 'POST', token: session.token,
      body: { address: person.address, intent: 'link' } })
    const linked = await request(api, '/auth/wallet/verify/', { method: 'POST', token: session.token,
      body: { challenge_id: challenge.challenge_id, signature: await person.wallet.signMessage(challenge.message) } })
    assert.equal(linked.user.wallet_address, person.address.toLowerCase())
    sessions.set(person.key, linked)
    await (await box.connect(signer).claimTokens()).wait()
  }
  const titles = ['A · Gece Yolculuğu', 'B · Uzun Yol', 'C · Kısa Bir Mola']
  const songs = []
  for (let i = 0; i < 3; i++) {
    const person = credentials[i]
    await (await box.connect(signers.get(person.key)).registerSong(media[i].url, titles[i],
      i === 2 ? 'Samplelib · demo örneği' : 'SoundHelix · demo örneği', media[i].durationMs)).wait()
    songs.push({ key: ['A', 'B', 'C'][i], id: Number(await box.songCount()), owner: person.key,
      title: titles[i], ...media[i] })
  }
  const library = await request(api, '/library/', { token: sessions.get('ayse').token })
  assert.equal(library.length, 3)
  const indexed = key => library.find(song => song.onchain_id === songs.find(song => song.key === key).id).id
  const favorites = { ayse: ['A', 'C'], bora: ['B'], cem: ['A', 'C'], deniz: ['A', 'B', 'C'], elif: ['A', 'B', 'C'] }
  for (const [key, tracks] of Object.entries(favorites)) for (const track of tracks) {
    await request(api, `/favorites/${indexed(track)}/`, { method: 'PUT', token: sessions.get(key).token })
  }
  const playlists = []
  for (const [key, title, isPublic, tracks] of [
    ['ayse', 'Demo · Topluluk Seçkisi', true, ['A', 'B', 'C']],
    ['elif', 'Elif · Özel Liste', false, ['C', 'A']],
  ]) {
    const token = sessions.get(key).token
    const playlist = await request(api, '/playlists/', { method: 'POST', token, expected: 201, body: { title, is_public: isPublic } })
    for (const track of tracks) await request(api, `/playlists/${playlist.id}/songs/${indexed(track)}/`, { method: 'PUT', token })
    playlists.push({ owner: key, id: playlist.id, title, isPublic, url: `${web}/playlist/${playlist.share_token}` })
  }
  const users = await Promise.all(credentials.map(async ({ wallet, privateKey, password, ...person }) => ({
    ...person, baselineJukeWei: String(await box.balanceOf(person.address)),
  })))
  const manifest = { kind: 'jukebox-local-demo-v1', preparedAt: new Date().toISOString(), rpcUrl: rpc, apiUrl: api,
    webUrl: web, boardUrl, contract: address, epoch: Number(await box.epoch()), windowSeconds: 600,
    users, songs, playlists, votes: votePlan, extraUpload: { title: 'D · Elif’in Yeni Kaydı', ...media[3] },
    expected: { votes: { A: 8, B: 7, C: 3 }, selected: ['A', 'C'], escrowJuke: '0.018',
      finalJuke: { ayse: '999.996', bora: '999.99', cem: '999.989', deniz: '999.999', elif: '999.996' } } }
  await writeFile(resolve(runPath, 'demo-public.json'), JSON.stringify(manifest, null, 2))
  await writeFile(resolve(runPath, 'demo-credentials.json'), JSON.stringify(credentials.map(({ wallet, ...person }) => person), null, 2))
  const accountRows = credentials.map(p => `| ${p.name} | ${p.username} | ${p.password} | ${p.walletIndex} | ${p.address} |`).join('\n')
  const keys = credentials.map(p => `### ${p.name}\n\n[MetaMask için düz metin anahtar — 64 karakter](${p.key.toUpperCase()}-PRIVATE-KEY.txt)\n\n\`\`\`text\n${p.privateKey}\n\`\`\``).join('\n\n')
  await writeFile(resolve(runPath, 'DEMO-ACCOUNTS.md'), `# Yalnızca yerel demo hesapları\n\nWeb: ${web}\nBakiye panosu: ${boardUrl}\nRPC: ${rpc}\nChain ID: 31337\nToken: ${address}\nJUKE decimals: 18\n\nBu anahtarlar herkese açık Hardhat test hesaplarıdır. Gerçek varlık veya canlı ağ hesabı kullanma.\n\n| Kişi | Kullanıcı adı | Şifre | Hardhat hesap indeksi | Cüzdan |\n| --- | --- | --- | --- | --- |\n${accountRows}\n\n## MetaMask özel anahtarları\n\nHer hesabı ayrı MetaMask hesabı olarak içe aktar ve aynı isimle etiketle.\n\n${keys}\n`)
  await writeFile(resolve(runPath, 'OPEN-DEMO.md'), `# Hazır demo\n\n- Uygulama: ${web}\n- Beş cüzdanın canlı bakiyesi: ${boardUrl}\n- Hesaplar ve test cüzdan anahtarları: [DEMO-ACCOUNTS.md](DEMO-ACCOUNTS.md)\n- Paylaşılan liste: ${playlists[0].url}\n- Tüm adımlar: [DEMO-GUIDE.md](../../../../docs/DEMO-GUIDE.md)\n\nÇalışma klasörü: \`${runPath}\`\n\nTuru beklemeden kapatmak için repo kökünde:\n\n\`\`\`powershell\nnode qa/demo/control.mjs settle "${runPath}"\n\`\`\`\n`)
  console.log(`Prepared 5 linked users, 1000 JUKE faucets, 3 URL songs, favorites and 2 playlists. Run folder: ${runPath}`)
} finally { provider.destroy() }
