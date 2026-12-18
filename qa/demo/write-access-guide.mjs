import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, relative, resolve, sep } from 'node:path'
import { ethers } from './common.mjs'

const runPath = resolve(process.argv[2] || '.')
const manifest = JSON.parse(await readFile(resolve(runPath, 'demo-public.json'), 'utf8'))
const accounts = JSON.parse(await readFile(resolve(runPath, 'demo-credentials.json'), 'utf8'))
assert.equal(manifest.kind, 'jukebox-local-demo-v1')
assert.equal(accounts.length, 5)
const accountGuidePath = resolve(runPath, 'DEMO-ACCOUNTS.md')
let accountGuide = (await readFile(accountGuidePath, 'utf8')).replace(/\r\n/g, '\n')
const keystorePassword = 'JukeDemo492!'
for (const account of accounts) {
  assert.match(account.key, /^[a-z]+$/)
  assert.match(account.privateKey, /^0x[a-fA-F0-9]{64}$/)
  const wallet = new ethers.Wallet(account.privateKey)
  assert.equal(wallet.address, ethers.getAddress(account.address))
  assert.equal(wallet.address, ethers.getAddress(manifest.users.find(user => user.key === account.key)?.address))
  const filename = `${account.key.toUpperCase()}-PRIVATE-KEY.txt`
  // Plain hex, without prefix, quotes, Markdown or a trailing newline.
  await writeFile(resolve(runPath, filename), account.privateKey.slice(2), 'ascii')
  if (!accountGuide.includes(`](${filename})`)) {
    const heading = `### ${account.name}\n\n`
    accountGuide = accountGuide.replace(heading, `${heading}[MetaMask için düz metin anahtar — 64 karakter](${filename})\n\n`)
  }
  const jsonFilename = `${account.key.toUpperCase()}-METAMASK.json`
  const jsonPath = resolve(runPath, jsonFilename)
  let keystore, isNew = false
  try { keystore = await readFile(jsonPath, 'utf8') } catch (error) {
    if (error.code !== 'ENOENT') throw error
    keystore = await wallet.encrypt(keystorePassword)
    isNew = true
  }
  const restored = await ethers.Wallet.fromEncryptedJson(keystore, keystorePassword)
  assert.equal(restored.address, wallet.address, 'MetaMask JSON must restore the existing demo account')
  if (isNew) await writeFile(jsonPath, keystore, 'utf8')
  if (!accountGuide.includes(`](${jsonFilename})`)) {
    const heading = `### ${account.name}\n\n`
    accountGuide = accountGuide.replace(heading, `${heading}[MetaMask JSON dosyası](${jsonFilename}) — dosya şifresi: \`${keystorePassword}\`. Chrome uzantısında Import an account → Select Type: JSON File.\n\n`)
  }
}
await writeFile(accountGuidePath, accountGuide)
const start = '<!-- DEMO-ACCESS:START -->', end = '<!-- DEMO-ACCESS:END -->'
const rows = accounts.map(account => {
  assert.match(account.username, /^demo_[a-z]+$/)
  assert.match(account.password, /^Juke492-[a-f0-9]{10}!$/)
  return `| ${account.name} | \`${account.username}\` | \`${account.password}\` |`
}).join('\n')
for (const target of [resolve(runPath, 'OPEN-DEMO.md')]) {
  const keysLink = relative(dirname(target), resolve(runPath, 'DEMO-ACCOUNTS.md')).split(sep).join('/')
  const section = `${start}\n## Güncel demo giriş bilgileri\n\nBu tablo son kurulan yerel demoya aittir. Eski demo ortamlarının şifreleri farklı olabilir.\n\n- **Giriş:** [${manifest.webUrl}](${manifest.webUrl})\n- **Bakiye panosu:** [${manifest.boardUrl}](${manifest.boardUrl})\n- **MetaMask RPC:** \`${manifest.rpcUrl}\`, chain ID **31337**\n\n| Kişi | Kullanıcı adı | Şifre |\n| --- | --- | --- |\n${rows}\n\nMetaMask test anahtarları: [DEMO-ACCOUNTS.md](${keysLink}). Bu hesaplar yalnızca yerel demo içindir.\n\nYeni demo kurulduğunda bu bölüm otomatik güncellenir; mevcut hesapların şifreleri değiştirilmez.\n${end}`
  const text = await readFile(target, 'utf8')
  const firstLine = text.indexOf('\n')
  const updated = text.includes(start) && text.includes(end)
    ? text.slice(0, text.indexOf(start)) + section + text.slice(text.indexOf(end) + end.length)
    : text.slice(0, firstLine + 1) + '\n' + section + '\n' + text.slice(firstLine + 1)
  await writeFile(target, updated)
}
console.log('Verified 5 wallet addresses and encrypted JSON imports; updated demo access guides. No accounts or login passwords changed.')
