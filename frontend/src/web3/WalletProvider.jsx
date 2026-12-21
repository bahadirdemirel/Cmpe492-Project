import { BrowserProvider, Contract, JsonRpcProvider, toQuantity } from 'ethers'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { CHAIN_ID, CHAIN_NAME, CHAIN_RPC_URL, JUKECOIN_ABI, JUKECOIN_ADDRESS, PAYMENT_FEES } from './config.js'
import { WalletContext } from './wallet-context.js'
import { assertWalletDeployment, requiresCurrentFees } from './wallet-network.js'
import { LOCAL_ABI, TOKEN_LOCAL_ABI, localEvents } from './local-jukebox.js'

const ethereum = typeof window === 'undefined' ? undefined : window.ethereum
const referenceProvider = new JsonRpcProvider(CHAIN_RPC_URL, undefined, { cacheTimeout: -1 })
const deployment = { chainId: CHAIN_ID, address: JUKECOIN_ADDRESS, abi: JUKECOIN_ABI, rpcUrl: CHAIN_RPC_URL }

export function WalletProvider({ children }) {
  const [account, setAccount] = useState(null)
  const [chainId, setChainId] = useState(null)
  const [balance, setBalance] = useState(null)
  const [ethBalance, setEthBalance] = useState(null)
  const [nextClaimAt, setNextClaimAt] = useState(0)
  const [chainTimestamp, setChainTimestamp] = useState(null)
  const [connecting, setConnecting] = useState(false)
  const [readError, setReadError] = useState('')
  const onCorrectChain = chainId === CHAIN_ID
  const connected = Boolean(account && onCorrectChain && JUKECOIN_ADDRESS)
  const ready = connected && balance !== null && !readError
  const canClaim = ready && balance !== null && chainTimestamp !== null && chainTimestamp >= nextClaimAt

  useEffect(() => {
    if (!ethereum) return
    const accountsChanged = accounts => { setAccount(accounts[0] || null); setBalance(null) }
    const chainChanged = value => { setChainId(Number(value)); setBalance(null) }
    ethereum.request({ method: 'eth_accounts' }).then(accountsChanged).catch(() => {})
    ethereum.request({ method: 'eth_chainId' }).then(chainChanged).catch(() => {})
    ethereum.on?.('accountsChanged', accountsChanged)
    ethereum.on?.('chainChanged', chainChanged)
    return () => { ethereum.removeListener?.('accountsChanged', accountsChanged); ethereum.removeListener?.('chainChanged', chainChanged) }
  }, [])

  const refresh = useCallback(async () => {
    if (!connected) return
    const provider = new BrowserProvider(ethereum)
    try {
      const contract = await assertWalletDeployment(provider, referenceProvider, deployment)
      const block = await provider.getBlock('latest')
      const options = { blockTag: block.number }
      const [value, next, eth] = await Promise.all([contract.balanceOf(account, options), contract.nextClaimAt(account, options),
        provider.getBalance(account, block.number)])
      return { balance: value, next: Number(next), eth, chainTimestamp: block.timestamp }
    } catch (err) { throw new Error(err.shortMessage || err.message || 'Cannot read JUKE balance. Check the deployment.') }
  }, [account, connected])
  useEffect(() => {
    if (!connected) return
    let active = true
    const update = () => refresh().then(value => {
      if (active && value) { setBalance(value.balance); setEthBalance(value.eth); setNextClaimAt(value.next); setChainTimestamp(value.chainTimestamp); setReadError('') }
    }).catch(err => { if (active) { setBalance(null); setReadError(err.message) } })
    void update()
    const timer = setInterval(update, 5000)
    return () => { active = false; clearInterval(timer) }
  }, [connected, refresh])

  const connect = useCallback(async () => {
    if (!ethereum) throw new Error('Install MetaMask to connect a wallet.')
    setConnecting(true)
    try {
      const accounts = await ethereum.request({ method: 'eth_requestAccounts' })
      setAccount(accounts[0] || null)
      setChainId(Number(await ethereum.request({ method: 'eth_chainId' })))
      return accounts[0]
    } finally { setConnecting(false) }
  }, [])
  const signMessage = useCallback(async (message, expectedAddress) => {
    const signer = await new BrowserProvider(ethereum).getSigner()
    if ((await signer.getAddress()).toLowerCase() !== expectedAddress.toLowerCase()) throw new Error('The selected wallet changed. Try again.')
    return signer.signMessage(message)
  }, [])
  const switchNetwork = useCallback(async () => {
    const id = toQuantity(CHAIN_ID)
    try { await ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: id }] }) }
    catch (err) {
      if (err.code !== 4902) throw err
      await ethereum.request({ method: 'wallet_addEthereumChain', params: [{ chainId: id, chainName: CHAIN_NAME,
        rpcUrls: [CHAIN_RPC_URL], nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 } }] })
    }
  }, [])
  const send = useCallback(async (method, args = [], submitted) => {
    const provider = new BrowserProvider(ethereum)
    await assertWalletDeployment(provider, referenceProvider, requiresCurrentFees(method) ? { ...deployment, fees: PAYMENT_FEES } : deployment)
    const signer = await provider.getSigner()
    if ((await signer.getAddress()).toLowerCase() !== account?.toLowerCase()) throw new Error('The selected wallet changed. Retry the action.')
    const contract = new Contract(JUKECOIN_ADDRESS, JUKECOIN_ABI, signer)
    const tx = await contract[method](...args)
    await submitted?.(tx.hash)
    let receipt
    try { receipt = await tx.wait(1, 120_000) }
    catch (err) {
      if (err.code !== 'TRANSACTION_REPLACED' || err.cancelled || !err.receipt) throw err
      receipt = err.receipt; await submitted?.(receipt.hash)
    }
    if (!receipt || receipt.status !== 1) throw new Error('Transaction failed.')
    // The polling effect refreshes balances without racing a wallet/network switch.
    return receipt
  }, [account])
  const sendLocal = useCallback(async (config, method, args = [], submitted) => {
    if (!localEvents[method] && !['advance', 'processPayouts'].includes(method)) throw new Error('Unknown local jukebox action.')
    const provider = new BrowserProvider(ethereum)
    await assertWalletDeployment(provider, referenceProvider, requiresCurrentFees(method, true) ? { ...deployment, fees: PAYMENT_FEES } : deployment)
    if (config.chain_id !== CHAIN_ID) throw new Error('The local room is on another chain.')
    const reference = new Contract(config.contract_address, LOCAL_ABI, referenceProvider)
    const signer = await provider.getSigner()
    if ((await signer.getAddress()).toLowerCase() !== account?.toLowerCase()) throw new Error('The selected wallet changed.')
    const box = new Contract(config.contract_address, LOCAL_ABI, signer)
    const expected = BigInt(config.chain_epoch)
    if (await reference.epoch() !== expected || await box.epoch() !== expected || (await box.registry()).toLowerCase() !== JUKECOIN_ADDRESS.toLowerCase()) throw new Error('This room belongs to another deployment. Reload the page.')
    const target = method === 'approve' ? new Contract(JUKECOIN_ADDRESS, TOKEN_LOCAL_ABI, signer) : box
    const tx = await target[method](...(method === 'approve' ? [config.contract_address, ...args] : args))
    await submitted?.(tx.hash)
    let receipt
    try { receipt = await tx.wait(1, 120000) }
    catch (error) {
      if (error.code !== 'TRANSACTION_REPLACED' || error.cancelled || !error.receipt) throw error
      receipt = error.receipt; await submitted?.(receipt.hash)
    }
    if (!receipt || receipt.status !== 1) throw new Error('Local jukebox transaction failed.')
    return receipt
  }, [account])
  const claim = useCallback(async () => {
    const value = await refresh()
    if (!value) throw new Error('Connect your wallet to the configured network first.')
    if (value.chainTimestamp < value.next) {
      const error = new Error('The faucet is on cooldown.')
      error.revert = { name: 'FaucetCooldownActive', args: [BigInt(value.next)] }
      throw error
    }
    return send('claimTokens')
  }, [refresh, send])
  const value = useMemo(() => ({ hasWallet: Boolean(ethereum), configured: Boolean(JUKECOIN_ADDRESS),
    account, onCorrectChain, ready, balance, ethBalance, nextClaimAt, chainTimestamp, canClaim, connecting, readError, connect, signMessage,
    switchNetwork, claim, send, sendLocal, refresh }),
  [account, onCorrectChain, ready, balance, ethBalance, nextClaimAt, chainTimestamp, canClaim, connecting, readError, connect, signMessage, switchNetwork, claim, send, sendLocal, refresh])
  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
}
