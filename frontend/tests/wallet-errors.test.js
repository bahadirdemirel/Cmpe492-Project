import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Interface } from 'ethers'
import { JUKECOIN_ABI } from '../src/web3/config.js'
import { describeError } from '../src/web3/wallet-context.js'

const abi = new Interface(JUKECOIN_ABI)
test('RPC estimateGas errors decode custom jukebox errors even without ethers revert metadata', () => {
  assert.match(describeError({ data: abi.encodeErrorResult('DelegationLimitExceeded') }), /remaining delegated votes/)
  assert.match(describeError({ info: { error: { data: abi.encodeErrorResult('VotingClosed') } } }), /voting window has closed/)
  assert.equal(describeError({ data: '0x1234', message: 'RPC unavailable' }), 'RPC unavailable')
})

test('MetaMask nested RPC errors reveal the faucet cooldown instead of could not coalesce error', () => {
  const data = abi.encodeErrorResult('FaucetCooldownActive', [1797325821])
  for (const nested of [{ data }, { data: { data } }, { data: { originalError: { data } } }]) {
    assert.match(describeError({ code: 'UNKNOWN_ERROR', shortMessage: 'could not coalesce error', info: { error: nested } }), /already claimed today/)
  }
  const cyclic = { message: 'RPC unavailable' }
  cyclic.cause = cyclic
  assert.equal(describeError(cyclic), 'RPC unavailable')
})

test('a stale local MetaMask nonce explains the wallet recovery steps', () => {
  const message = describeError({ code: 'UNKNOWN_ERROR', shortMessage: 'could not coalesce error',
    info: { error: { message: 'Nonce too high. Expected nonce to be 2 but got 6.' } } })
  assert.match(message, /outdated transaction nonce/)
  assert.match(message, /Developer tools/)
  assert.match(message, /unsigned action/)
})
