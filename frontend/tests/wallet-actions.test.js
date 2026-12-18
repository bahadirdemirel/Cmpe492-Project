import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actionEvent, executeAction, parseAction } from '../src/music/wallet-actions.js'

const action = { method: 'vote', args: [1, 2, 3], event: 'VotesPurchased', wallet: '0x' + '11'.repeat(20) }
const hash = '0x' + '22'.repeat(32)

test('broadcast is persisted before mining, and a timeout keeps the recovery hash', async () => {
  let saved
  await assert.rejects(executeAction(action, { send: async (_method, _args, submitted) => {
    await submitted(hash); throw new Error('mining timeout')
  }, save: value => { saved = value }, receipt: () => assert.fail('not mined'), step: () => {} }), /mining timeout/)
  assert.equal(saved.hash, hash)
})

test('checking a saved transaction never sends another wallet payment', async () => {
  const result = await executeAction({ ...action, hash }, { send: () => assert.fail('do not repay'), save: () => {},
    receipt: (value, expected, wallet) => { assert.equal(value, hash); assert.equal(expected, 'VotesPurchased'); assert.equal(wallet, action.wallet); return 42 }, step: () => {} })
  assert.equal(result, 42)
})

test('wallet rejection never invents a receipt or a transaction hash', async () => {
  await assert.rejects(executeAction(action, { send: async () => { throw new Error('rejected') },
    save: () => assert.fail('nothing broadcast'), receipt: () => assert.fail('not paid'), step: () => {} }), /rejected/)
})

test('local storage failure still leaves an in-memory transaction hash', async () => {
  let saved
  await assert.rejects(executeAction(action, { send: async (_method, _args, submitted) => submitted(hash),
    save: value => { saved = value; throw new Error('storage blocked') }, receipt: () => {}, step: () => {} }), /storage blocked/)
  assert.equal(saved.hash, hash)
})

test('recovery accepts only known jukebox actions with matching receipt types', () => {
  assert.deepEqual(parseAction(JSON.stringify({ ...action, hash })), { ...action, hash })
  assert.equal(parseAction('corrupt'), null)
  assert.equal(parseAction(JSON.stringify({ ...action, method: 'transfer' })), null)
  assert.equal(parseAction(JSON.stringify({ ...action, event: 'ListenPaid' })), null)
  assert.equal(actionEvent('listen'), 'ListenPaid')
  const delegated = { ...action, method: 'voteFor', args: [action.wallet, 1, 2, 3], event: 'DelegatedVotesPurchased', hash }
  assert.deepEqual(parseAction(JSON.stringify(delegated)), delegated)
  assert.equal(parseAction(JSON.stringify({ ...delegated, event: 'VotesPurchased' })), null)
  assert.equal(actionEvent('setVotingDelegate'), 'VotingDelegateSet')
  assert.equal(actionEvent('registerSunoSong'), 'SunoSongRegistered')
  assert.equal(parseAction(JSON.stringify({ ...action, method: 'registerSunoSong', event: 'SongRegistered' })), null)
})
