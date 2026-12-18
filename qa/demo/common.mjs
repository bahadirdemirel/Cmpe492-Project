import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

export const { ethers } = createRequire(new URL('../../contracts/package.json', import.meta.url))('ethers')
export const personas = [
  { key: 'ayse', name: 'Ayşe', role: 'A yükleyicisi; kendi şarkısına oy ve dinleme geliri' },
  { key: 'bora', name: 'Bora', role: 'B yükleyicisi; süreye sığmayan şarkının oy iadesi' },
  { key: 'cem', name: 'Cem', role: 'C yükleyicisi; dinleme, çoklu oy ve yükleyici sıralaması' },
  { key: 'deniz', name: 'Deniz', role: 'Kendi oyları ve Elif adına sınırlı delege oyu' },
  { key: 'elif', name: 'Elif', role: 'Yetki veren dinleyici; iade ve sonradan URL yükleme' },
]
export const votePlan = [
  { owner: 'ayse', song: 'A', quantity: 3 },
  { owner: 'bora', song: 'B', quantity: 4 },
  { owner: 'cem', song: 'A', quantity: 2 },
  { owner: 'cem', song: 'C', quantity: 2 },
  { owner: 'deniz', song: 'B', quantity: 2 },
  { owner: 'deniz', song: 'C', quantity: 1 },
  { owner: 'elif', delegate: 'deniz', song: 'A', quantity: 3 },
  { owner: 'elif', song: 'B', quantity: 1 },
]
export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
export function localUrl(value) {
  const url = new URL(value)
  assert.equal(url.protocol, 'http:', 'Demo requires local HTTP')
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Demo is restricted to loopback')
  return url
}
export async function request(api, path, { token, method = 'GET', body, expected = 200 } = {}) {
  const response = await fetch(api + path, { method, headers: {
    ...(token ? { Authorization: `Token ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}),
  }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) })
  const data = response.status === 204 ? null : await response.json()
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(data)}`)
  return data
}
export async function context(runPath) {
  assert.ok(runPath, 'Pass the demo run_path as the first argument')
  const path = resolve(runPath)
  const manifest = JSON.parse(await readFile(resolve(path, 'demo-public.json'), 'utf8'))
  assert.equal(manifest.kind, 'jukebox-local-demo-v1')
  for (const url of [manifest.rpcUrl, manifest.apiUrl, manifest.webUrl, manifest.boardUrl]) localUrl(url)
  const provider = new ethers.JsonRpcProvider(manifest.rpcUrl, undefined, { cacheTimeout: -1 })
  try {
    assert.equal((await provider.getNetwork()).chainId, 31337n)
    const artifact = JSON.parse(await readFile(new URL('../../contracts/artifacts/contracts/CommunityJukebox.sol/CommunityJukebox.json', import.meta.url), 'utf8'))
    const box = new ethers.Contract(manifest.contract, artifact.abi, provider)
    assert.equal(Number(await box.epoch()), manifest.epoch, 'The demo chain was restarted; prepare a fresh demo')
    return { path, manifest, provider, box }
  } catch (err) { provider.destroy(); throw err }
}
