import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseInvite, roomConfiguration } from '../src/music/local-rooms.js'
import { parseLocalAction } from '../src/web3/local-jukebox.js'
import { LOCAL_ABI, localErrorName } from '../src/web3/local-jukebox.js'
import { Interface } from 'ethers'

const code = 'ABCDEFGHJKLMNPQR'
test('invites accept normalized codes and this application’s links, and reject unrelated URLs', () => {
  assert.equal(parseInvite('abcd-efgh-jklm-npqr', 'http://localhost:5173'), code)
  assert.equal(parseInvite(`http://localhost:5173/local/join/${code}`, 'http://localhost:5173'), code)
  for (const bad of [`https://example.com/local/join/${code}`, `http://localhost:5173/local/join/${code}?x=1`, '12345']) {
    assert.throws(() => parseInvite(bad, 'http://localhost:5173'))
  }
})
const library = Array.from({ length: 6 }, (_, i) => ({ onchain_id: i + 1, duration: 20 }))
const rules = { votePrice: '1', maxVotes: 100, tracksPerRound: 3, votingEnabled: true, allowRepeats: false }
test('room configuration validates ordered unique songs, repeat policy and exact JUKE price', () => {
  assert.deepEqual(roomConfiguration([6, 5, 4, 3, 2, 1], rules, library), { playlist: [6, 5, 4, 3, 2, 1], rules: ['1000000000000000000', 100, 3, true, false] })
  assert.throws(() => roomConfiguration([1, 2, 3], rules, library))
  assert.throws(() => roomConfiguration([1, 2, 3, 4, 5, 5], rules, library))
  assert.throws(() => roomConfiguration([1, 2, 3, 4, 5, 99], rules, library))
  assert.throws(() => roomConfiguration([1, 2, 3, 4, 5, 6], { ...rules, votePrice: '-1' }, library))
  assert.equal(roomConfiguration([1, 2, 3], { ...rules, allowRepeats: true, votePrice: '0' }, library).rules[0], '0')
  assert.equal(roomConfiguration([1, 2, 3], { ...rules, allowRepeats: true, votePrice: '5' }, library).rules[0], '5000000000000000000')
  for (const votePrice of ['0.1', '1.5', '1.0', '1e2', 'NaN', '340282366920938463464']) assert.throws(() => roomConfiguration([1, 2, 3], { ...rules, allowRepeats: true, votePrice }, library))
})
test('one-track rounds leave a real voting window and caps stay bounded', () => {
  assert.throws(() => roomConfiguration([1, 2], { ...rules, tracksPerRound: 1 }, [{ onchain_id: 1, duration: 15 }, { onchain_id: 2, duration: 20 }]))
  assert.throws(() => roomConfiguration([1, 2, 3, 4, 5, 6], { ...rules, maxVotes: 1001 }, library))
})
test('saved local actions bind wallet, deployment and epoch and reject arbitrary token operations', () => {
  const action = { method: 'vote', wallet: '0x' + '11'.repeat(20), contract: '0x' + '22'.repeat(20), epoch: 123, args: [1, 1, 2, 7, 3], hash: '0x' + '33'.repeat(32) }
  assert.deepEqual(parseLocalAction(JSON.stringify(action)), action)
  assert.equal(parseLocalAction(JSON.stringify({ ...action, method: 'transfer' })), null)
  assert.equal(parseLocalAction(JSON.stringify({ ...action, epoch: '123' })), null)
  assert.equal(parseLocalAction('broken'), null)
})

test('local room wallet errors decode nested RPC revert data', () => {
  const data = new Interface(LOCAL_ABI).encodeErrorResult('VoteLimit')
  assert.equal(localErrorName({ info: { error: { data: { originalError: { data } } } } }), 'VoteLimit')
})
