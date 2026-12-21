import { Contract } from 'ethers'

// Local chains may share both chain ID and contract address. Compare the
// deployment epoch before reading balances or sending a wallet transaction.
const paidGlobal = new Set(['registerSong', 'registerSunoSong', 'listen', 'payForPlay', 'vote', 'voteFor', 'voteBatch', 'voteBatchFor', 'goldenVote'])
const paidLocal = new Set(['createRoom', 'vote', 'approve'])
export const requiresCurrentFees = (method, local = false) => (local ? paidLocal : paidGlobal).has(method)

function incompatibleFees() {
  const error = new Error('This deployment uses an older payment model. Deploy the current contracts and refresh the application configuration before paying.')
  error.code = 'INCOMPATIBLE_PAYMENT_MODEL'
  return error
}

export async function assertCurrentFees(contract, fees) {
  try {
    if (!await contract.supportsRevenueDistribution()) throw incompatibleFees()
    const entries = Object.entries(fees)
    const values = await Promise.all(entries.map(([name]) => contract[name]()))
    if (values.some((value, index) => value !== entries[index][1])) throw incompatibleFees()
  } catch (error) {
    if (error.code === 'CALL_EXCEPTION' || error.code === 'BAD_DATA') throw incompatibleFees()
    throw error
  }
}

/** Immutable prices are checked once per RPC/deployment/expected model, only before spending. */
export function createFeeValidator() {
  const byProvider = new WeakMap()
  return (contract, fees, { provider, chainId, address, epoch }) => {
    const key = JSON.stringify([chainId, address.toLowerCase(), String(epoch), Object.entries(fees).map(([name, value]) => [name, String(value)])])
    let entry = byProvider.get(provider)
    if (!entry || entry.key !== key) {
      entry = { key }
      entry.promise = assertCurrentFees(contract, fees).catch(error => {
        // A temporary RPC failure must be retryable; a known incompatible immutable model stays blocked.
        if (error.code !== 'INCOMPATIBLE_PAYMENT_MODEL' && byProvider.get(provider) === entry) byProvider.delete(provider)
        throw error
      })
      byProvider.set(provider, entry)
    }
    return entry.promise
  }
}

const validateFees = createFeeValidator()

export async function assertWalletDeployment(provider, referenceProvider, { chainId, address, abi, rpcUrl, fees }) {
  const [network, referenceNetwork] = await Promise.all([provider.getNetwork(), referenceProvider.getNetwork()])
  if (referenceNetwork.chainId !== BigInt(chainId)) throw new Error('The application RPC has the wrong chain ID. Check the demo configuration.')
  if (network.chainId !== BigInt(chainId)) throw new Error('Switch MetaMask to the configured demo network.')
  const reference = new Contract(address, abi, referenceProvider)
  let expectedEpoch
  try { expectedEpoch = await reference.epoch() }
  catch { throw new Error(`Cannot read the configured demo at ${rpcUrl}. Check that the demo services are running.`) }
  const contract = new Contract(address, abi, provider)
  let walletEpoch
  try { walletEpoch = await contract.epoch() } catch { /* Missing or different contract on the wallet RPC. */ }
  if (walletEpoch !== expectedEpoch) {
    throw new Error(`MetaMask is not connected to this demo deployment. Set the selected network’s Default RPC URL to ${rpcUrl} (chain ID ${chainId}), then refresh this page.`)
  }
  if (fees) await validateFees(contract, fees, { provider: referenceProvider, chainId, address, epoch: expectedEpoch })
  return contract
}
