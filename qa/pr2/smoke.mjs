// Run from the repository root: node qa/pr2/smoke.mjs
// Uses only a loopback API and chain 31337. Creates a disposable QA user,
// funds a fresh test wallet, and spends local test tokens. Never resets the chain.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Contract, JsonRpcProvider, Wallet, parseEther, parseUnits } from '../../contracts/node_modules/ethers/lib.esm/index.js';

const root = new URL('../../', import.meta.url);
function parseEnv(text) {
  return Object.fromEntries(text.split(/\r?\n/).flatMap(line => {
    const match = line.match(/^([A-Z_]+)\s*=\s*(.*?)\s*$/);
    return match ? [[match[1], match[2].replace(/^(['"])(.*)\1$/, '$2')]] : [];
  }));
}
const config = parseEnv(await readFile(new URL('backend/.env', root), 'utf8'));
const front = parseEnv(await readFile(new URL('frontend/.env.local', root), 'utf8'));
const api = front.VITE_API_URL || 'http://localhost:8000/api';
const rpc = config.CHAIN_RPC_URL || 'http://127.0.0.1:8545';
for (const url of [api, rpc]) {
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname), 'QA must use loopback services');
}
const results = [];
let token;
const username = `pr2qa_${Date.now()}`;
const password = `QA_${Wallet.createRandom().privateKey}`;
// Hardhat mines instantly; disable ethers' short RPC cache so successive
// transactions and immediate balance assertions observe the latest block.
const provider = new JsonRpcProvider(rpc, undefined, { cacheTimeout: -1 });
async function check(name, action) {
  try {
    await action();
    results.push({ name, status: 'PASS' });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, status: 'FAIL', detail: error.message });
    console.log(`FAIL ${name}: ${error.message}`);
  }
}
async function request(path, { method = 'GET', body, auth = token, headers = {} } = {}) {
  const response = await fetch(`${api}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(auth ? { Authorization: `Token ${auth}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => null);
  return { status: response.status, data, headers: response.headers };
}
let track, play, streamUrl, contract, wallet, paidHash;
try {
  assert.equal((await provider.getNetwork()).chainId, 31337n, 'Only the local test chain is allowed');
  assert.equal(config.JUKECOIN_ADDRESS?.toLowerCase(), front.VITE_JUKECOIN_ADDRESS?.toLowerCase(), 'API and frontend contract addresses must match');
  assert.notEqual(await provider.getCode(config.JUKECOIN_ADDRESS), '0x', 'JukeCoin must be deployed');
  const artifact = JSON.parse(await readFile(new URL('contracts/artifacts/contracts/JukeCoin.sol/JukeCoin.json', root), 'utf8'));
  wallet = Wallet.createRandom().connect(provider);
  contract = new Contract(config.JUKECOIN_ADDRESS, artifact.abi, wallet);
  await check('Health endpoint is public', async () => assert.equal((await request('/health/', { auth: null })).status, 200));
  await check('Anonymous library access is denied', async () => assert.equal((await request('/tracks/', { auth: null })).status, 401));
  await check('Invalid token is denied', async () => assert.equal((await request('/auth/me/', { auth: 'invalid' })).status, 401));
  await check('Frontend origin receives CORS permission', async () => {
    const response = await request('/health/', { headers: { Origin: 'http://localhost:5173' } });
    assert.equal(response.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  });
  await check('Unapproved origin receives no CORS permission', async () => {
    const response = await request('/health/', { headers: { Origin: 'http://example.invalid' } });
    assert.equal(response.headers.get('access-control-allow-origin'), null);
  });
  await check('Registration rejects weak passwords', async () => {
    assert.equal((await request('/auth/register/', { method: 'POST', body: { username, password: '123' } })).status, 400);
  });
  await check('Registration creates a session without exposing password', async () => {
    const response = await request('/auth/register/', { method: 'POST', body: { username, password } });
    assert.equal(response.status, 201);
    token = response.data.token;
    assert.ok(token);
    assert.equal(response.data.user.username, username);
    assert.ok(!('password' in response.data.user));
  });
  assert.ok(token, 'Registration is required for the remaining checks');
  await check('Duplicate usernames are rejected', async () => {
    assert.equal((await request('/auth/register/', { method: 'POST', body: { username, password } })).status, 400);
  });
  await check('Wrong login password is rejected', async () => {
    assert.equal((await request('/auth/login/', { method: 'POST', body: { username, password: 'wrong' } })).status, 400);
  });
  await check('Valid login returns a working token', async () => {
    const response = await request('/auth/login/', { method: 'POST', body: { username, password } });
    assert.equal(response.status, 200);
    token = response.data.token;
    assert.equal((await request('/auth/me/')).data.username, username);
  });
  await check('Library contains tracks and no public audio paths', async () => {
    const response = await request('/tracks/');
    assert.equal(response.status, 200);
    assert.ok(response.data.length > 0, 'Add audio and run sync_music first');
    for (const item of response.data) assert.deepEqual(Object.keys(item).sort(), ['artist', 'id', 'title']);
    track = response.data[0];
  });
  assert.ok(track, 'A library track is required for paid playback');
  await check('Unknown track returns 404', async () => {
    assert.equal((await request('/tracks/2147483647/plays/', { method: 'POST' })).status, 404);
  });
  await check('Anonymous user cannot reserve a play', async () => {
    assert.equal((await request(`/tracks/${track.id}/plays/`, { method: 'POST', auth: null })).status, 401);
  });
  await check('Reserve a play with a bytes32 identifier', async () => {
    const response = await request(`/tracks/${track.id}/plays/`, { method: 'POST' });
    assert.equal(response.status, 201);
    play = response.data;
    assert.match(play.play_id, /^0x[0-9a-f]{64}$/);
  });
  assert.ok(play);
  await check('Malformed transaction hash is rejected', async () => {
    assert.equal((await request(`/plays/${play.id}/confirm/`, { method: 'POST', body: { tx_hash: '0x123' } })).status, 400);
  });
  await check('Unknown transaction is rejected by the real RPC', async () => {
    assert.equal((await request(`/plays/${play.id}/confirm/`, { method: 'POST', body: { tx_hash: '0x' + '12'.repeat(32) } })).status, 400);
  });
  await check('Unpaid stream without a signed token is denied', async () => {
    assert.equal((await request(`/plays/${play.id}/stream/`, { auth: null })).status, 403);
  });
  // Funding comes from a Hardhat-provided local account; no private user key is used.
  await (await (await provider.getSigner(19)).sendTransaction({ to: wallet.address, value: parseEther('0.01') })).wait();
  await check('Wallet without JUKE cannot pay', async () => {
    await assert.rejects(contract.payForPlay.staticCall(track.id, play.play_id), /ERC20InsufficientBalance/);
  });
  await check('Faucet mints exactly 1000 JUKE', async () => {
    await (await contract.claimTokens()).wait();
    assert.equal(await contract.balanceOf(wallet.address), parseUnits('1000', 18));
  });
  await check('Second faucet claim is rejected during cooldown', async () => {
    await assert.rejects(contract.claimTokens.staticCall(), /FaucetCooldownActive/);
  });
  await check('Real paid play burns exactly 0.001 JUKE', async () => {
    const before = await contract.balanceOf(wallet.address);
    const receipt = await (await contract.payForPlay(track.id, play.play_id)).wait();
    paidHash = receipt.hash;
    assert.equal(before - await contract.balanceOf(wallet.address), parseUnits('0.001', 18));
  });
  assert.ok(paidHash);
  await check('Django verifies the real on-chain receipt', async () => {
    const response = await request(`/plays/${play.id}/confirm/`, { method: 'POST', body: { tx_hash: paidHash } });
    assert.equal(response.status, 200);
    assert.equal(response.data.expires_in, 600);
    streamUrl = response.data.stream_url;
    assert.equal(new URL(streamUrl).origin, new URL(api).origin);
  });
  assert.ok(streamUrl);
  let firstAudio;
  await check('Paid audio stream returns nonempty audio', async () => {
    const response = await fetch(streamUrl);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^audio\//);
    firstAudio = Buffer.from(await response.arrayBuffer());
    assert.ok(firstAudio.length > 0);
  });
  await check('A paid stream URL cannot be replayed (one-payment-one-listen requirement)', async () => {
    const response = await fetch(streamUrl);
    const replay = Buffer.from(await response.arrayBuffer());
    assert.ok(response.status !== 200 || !replay.equals(firstAudio), 'The same signed URL returned the entire identical audio a second time without payment');
  });
  await check('Tampered stream token is rejected', async () => {
    const url = new URL(streamUrl);
    url.searchParams.set('token', url.searchParams.get('token') + 'x');
    assert.equal((await fetch(url)).status, 403);
  });
  await check('Repeat confirmation is rejected', async () => {
    assert.equal((await request(`/plays/${play.id}/confirm/`, { method: 'POST', body: { tx_hash: paidHash } })).status, 409);
  });
  await check('Transaction cannot be reused for another play', async () => {
    const second = await request(`/tracks/${track.id}/plays/`, { method: 'POST' });
    assert.equal(second.status, 201);
    assert.equal((await request(`/plays/${second.data.id}/confirm/`, { method: 'POST', body: { tx_hash: paidHash } })).status, 409);
  });
  await check('Logout invalidates the server token', async () => {
    assert.equal((await request('/auth/logout/', { method: 'POST' })).status, 204);
    assert.equal((await request('/auth/me/')).status, 401);
  });
} catch (error) {
  results.push({ name: 'Smoke-test prerequisites', status: 'BLOCKED', detail: error.message });
  console.log(`BLOCKED ${error.message}`);
} finally {
  provider.destroy();
  const report = { testedAt: new Date().toISOString(), username, wallet: wallet?.address, playId: play?.id, transaction: paidHash, results };
  await writeFile(new URL('results.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
  console.log(`Results saved to ${fileURLToPath(new URL('results.json', import.meta.url))}`);
  console.log(`QA user: ${username} (no existing user was changed)`);
  process.exitCode = results.some(item => item.status !== 'PASS') ? 1 : 0;
}
