import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Interface } from 'ethers'
import { assertCurrentFees, assertWalletDeployment, createFeeValidator, requiresCurrentFees } from '../src/web3/wallet-network.js'

const abi = ['function epoch() view returns (uint256)']
const iface = new Interface(abi)
const settings = { chainId: 31337, address: '0x5FbDB2315678afecb367f032d93F642f64180aa3', abi, rpcUrl: 'http://127.0.0.1:18555' }
const provider = (epoch, chainId = 31337n) => ({
  getNetwork: async () => ({ chainId }),
  call: async () => {
    if (epoch === null) throw new Error('missing revert data')
    return iface.encodeFunctionResult('epoch', [epoch])
  },
})

test('wallet must match the configured deployment even when chain ID and contract address match', async () => {
  const expected = provider(1797239420)
  const contract = await assertWalletDeployment(provider(1797239420), expected, settings)
  assert.equal(contract.target, settings.address)
  await assert.rejects(assertWalletDeployment(provider(1797238000), expected, settings), /Default RPC URL to http:\/\/127\.0\.0\.1:18555/)
  await assert.rejects(assertWalletDeployment(provider(null), expected, settings), /not connected to this demo deployment/)
})

test('wallet network validation distinguishes a wrong network from an unavailable application deployment', async () => {
  await assert.rejects(assertWalletDeployment(provider(1, 1n), provider(1), settings), /Switch MetaMask/)
  await assert.rejects(assertWalletDeployment(provider(1), provider(1, 1n), settings), /application RPC has the wrong chain ID/)
  await assert.rejects(assertWalletDeployment(provider(1), provider(null), settings), /demo services are running/)
})

test('payments reject old or incorrectly priced contracts before wallet submission', async () => {
  const fees = { PLAY_PRICE: 1n, VOTE_PRICE: 1n, UPLOAD_PRICE: 10n, GOLDEN_VOTE_PRICE: 10n }
  const contract = { supportsRevenueDistribution: async () => true, ...Object.fromEntries(Object.entries(fees).map(([name, value]) => [name, async () => value])) }
  await assertCurrentFees(contract, fees)
  await assert.rejects(assertCurrentFees({ ...contract, supportsRevenueDistribution: async () => { throw Object.assign(new Error('missing method'), { code: 'CALL_EXCEPTION' }) } }, fees), /older payment model/)
  await assert.rejects(assertCurrentFees({ ...contract, PLAY_PRICE: async () => 0n }, fees), /older payment model/)
})

test('read-only deployment checks and non-payment actions do not require the new fee model', async () => {
  const old = provider(100)
  assert.equal((await assertWalletDeployment(old, old, settings)).target, settings.address)
  for (const method of ['claimTokens', 'advance', 'processPayouts', 'startBroadcast', 'setVotingDelegate']) assert.equal(requiresCurrentFees(method), false)
  for (const method of ['joinRoom', 'leaveRoom', 'pauseRoom', 'closeRoom', 'configureRoom', 'processPayouts']) assert.equal(requiresCurrentFees(method, true), false)
  for (const method of ['listen', 'registerSong', 'registerSunoSong', 'vote', 'voteFor', 'voteBatch', 'voteBatchFor', 'goldenVote']) assert.equal(requiresCurrentFees(method), true)
  for (const method of ['createRoom', 'vote', 'approve']) assert.equal(requiresCurrentFees(method, true), true)
})

test('concurrent payments share one fee read and a new deployment is validated again', async () => {
  const validate = createFeeValidator(), rpc = {}, fees = { PLAY_PRICE: 1n }
  const scope = { provider: rpc, chainId: 31337, address: settings.address, epoch: 100 }
  let reads = 0
  const contract = { supportsRevenueDistribution: async () => true, PLAY_PRICE: async () => { reads++; return 1n } }
  await Promise.all([validate(contract, fees, scope), validate(contract, fees, scope)])
  await validate(contract, fees, scope)
  assert.equal(reads, 1)
  await validate(contract, fees, { ...scope, epoch: 101 })
  await validate(contract, fees, { ...scope, provider: {} })
  assert.equal(reads, 3)
})

test('an incompatible deployment stays blocked while temporary RPC errors can recover', async () => {
  const validate = createFeeValidator(), scope = { provider: {}, chainId: 31337, address: settings.address, epoch: 100 }
  const fees = { PLAY_PRICE: 1n }
  let attempts = 0
  const contract = { supportsRevenueDistribution: async () => { attempts++; return false } }
  for (let i = 0; i < 2; i++) await assert.rejects(validate(contract, fees, scope), /older payment model/)
  assert.equal(attempts, 1)
  const recoveredScope = { ...scope, epoch: 101 }
  let fail = true
  const flaky = { supportsRevenueDistribution: async () => { if (fail) throw new Error('RPC unavailable'); return true }, PLAY_PRICE: async () => 1n }
  await assert.rejects(validate(flaky, fees, recoveredScope), /RPC unavailable/)
  fail = false
  await validate(flaky, fees, recoveredScope)
  await assert.rejects(validate(flaky, { PLAY_PRICE: 2n }, recoveredScope), /older payment model/)
})
