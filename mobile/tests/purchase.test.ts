import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmPayment, parsePendingPayment, purchaseTrack, PurchaseError, type PendingPayment, type Request } from '../src/music/purchase.ts';
import { describeError } from '../src/web3/errors.ts';

const track = { id: 7, title: 'Song', artist: 'Artist' };
const hash = '0x' + 'ab'.repeat(32);
const play = { id: 12, song_id: 42, play_id: '0x' + 'cd'.repeat(32) };
const request: Request = async <T,>() => play as T;

test('reserve, sign, persist hash, and verify use the same play and transaction', async () => {
  const steps: string[] = [];
  const calls: string[] = [];
  const pending = await purchaseTrack(track, async <T,>(path: string) => {
    calls.push(path);
    return play as T;
  }, async (songId, nonce, submitted) => {
    assert.equal(songId, play.song_id);
    assert.equal(nonce, play.play_id);
    await submitted(hash);
    calls.push('mined');
    return hash;
  }, step => steps.push(step), async saved => {
    assert.deepEqual(saved, { track, playId: play.id, txHash: hash });
    calls.push('persisted');
  });
  assert.deepEqual(steps, ['reserving', 'wallet', 'mining']);
  assert.deepEqual(calls, ['/tracks/7/plays/', 'persisted', 'mined']);
  const result = await confirmPayment(pending, async <T,>(path, options) => {
    assert.equal(path, '/plays/12/confirm/');
    assert.deepEqual(options, { method: 'POST', body: { tx_hash: hash } });
    return { stream_url: 'http://server/signed-audio', expires_in: 600 } as T;
  });
  assert.equal(result.expires_in, 600);
});

test('reservation failure never asks the wallet to spend tokens', async () => {
  let paid = false;
  await assert.rejects(purchaseTrack(track, async () => { throw new Error('API offline'); },
    async () => { paid = true; return hash; }, () => {}, async () => {}), /API offline/);
  assert.equal(paid, false);
});

test('wallet rejection does not leave a payment to verify', async () => {
  let saved = false;
  await assert.rejects(purchaseTrack(track, request, async () => { throw { code: 4001 }; },
    () => {}, async () => { saved = true; }), error => {
    assert.ok(error instanceof PurchaseError);
    assert.equal(error.pending, null);
    assert.equal(describeError(error.original), 'You rejected the request in MetaMask.');
    return true;
  });
  assert.equal(saved, false);
});

test('mining timeout retains the broadcast hash for verification without another payment', async () => {
  let saved: PendingPayment | null = null;
  await assert.rejects(purchaseTrack(track, request, async (_, __, submitted) => {
    await submitted(hash);
    throw new Error('Mining timed out');
  }, () => {}, async pending => { saved = pending; }), error => {
    assert.ok(error instanceof PurchaseError);
    assert.deepEqual(error.pending, { track, playId: play.id, txHash: hash });
    return true;
  });
  assert.deepEqual(saved, { track, playId: play.id, txHash: hash });
});

test('storage failure after broadcast still retains an in-memory recovery hash', async () => {
  await assert.rejects(purchaseTrack(track, request, async (_, __, submitted) => {
    await submitted(hash);
    return hash;
  }, () => {}, async () => { throw new Error('Storage unavailable'); }), error => {
    assert.ok(error instanceof PurchaseError);
    assert.equal(error.pending?.txHash, hash);
    return true;
  });
});

test('verification can be retried with the existing transaction', async () => {
  const pending = { track, playId: play.id, txHash: hash };
  let attempts = 0;
  const verify: Request = async <T,>(path, options) => {
    assert.equal(path, '/plays/12/confirm/');
    assert.deepEqual(options?.body, { tx_hash: hash });
    if (++attempts === 1) throw new Error('RPC temporarily unavailable');
    return { stream_url: 'http://server/stream', expires_in: 600 } as T;
  };
  await assert.rejects(confirmPayment(pending, verify), /temporarily unavailable/);
  assert.equal((await confirmPayment(pending, verify)).stream_url, 'http://server/stream');
  assert.equal(attempts, 2);
});

test('recovery accepts a valid saved attempt and ignores corrupt storage', () => {
  const pending = { track, playId: play.id, txHash: hash };
  assert.deepEqual(parsePendingPayment(JSON.stringify(pending)), pending);
  for (const value of [null, 'bad json', '{}', 'null', JSON.stringify({ ...pending, txHash: 'wrong' }),
    JSON.stringify({ ...pending, playId: -1 }), JSON.stringify({ ...pending, track: { id: 7 } })]) {
    assert.equal(parsePendingPayment(value), null);
  }
});

test('contract errors explain cooldown and insufficient tokens', () => {
  assert.match(describeError({ revert: { name: 'FaucetCooldownActive', args: [1800000000n] } }), /You already claimed today/);
  assert.equal(describeError({ revert: { name: 'ERC20InsufficientBalance', args: [] } }), 'Not enough JukeCoin. Claim some from the faucet first.');
  assert.equal(describeError({ code: 'ACTION_REJECTED' }), 'You rejected the request in MetaMask.');
});
