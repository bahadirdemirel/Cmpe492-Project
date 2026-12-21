import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Interface } from 'ethers'
import { assertCurrentFees, assertWalletDeployment } from '../src/web3/wallet-network.js'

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
  await assert.rejects(assertCurrentFees({ ...contract, supportsRevenueDistribution: async () => { throw new Error('missing method') } }, fees), /older payment model/)
  await assert.rejects(assertCurrentFees({ ...contract, PLAY_PRICE: async () => 0n }, fees), /older payment model/)
})
