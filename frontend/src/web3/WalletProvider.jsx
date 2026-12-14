import { BrowserProvider, Contract, toQuantity } from 'ethers'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { CHAIN_ID, CHAIN_NAME, CHAIN_RPC_URL, JUKECOIN_ABI, JUKECOIN_ADDRESS } from './config.js'
import { WalletContext } from './wallet-context.js'

const ethereum = typeof window === 'undefined' ? undefined : window.ethereum

export function WalletProvider({ children }) {
  const [account, setAccount] = useState(null)
  const [chainId, setChainId] = useState(null)
  const [balance, setBalance] = useState(null)
  const [nextClaimAt, setNextClaimAt] = useState(0)
  const [connecting, setConnecting] = useState(false)
  const [readError, setReadError] = useState('')
  const onCorrectChain = chainId === CHAIN_ID
  const ready = Boolean(account && onCorrectChain && JUKECOIN_ADDRESS)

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
    if (!ready) return
    const contract = new Contract(JUKECOIN_ADDRESS, JUKECOIN_ABI, new BrowserProvider(ethereum))
    try {
      const [value, next] = await Promise.all([contract.balanceOf(account), contract.nextClaimAt(account)])
      return { balance: value, next: Number(next) }
    } catch (err) { throw new Error(err.shortMessage || 'Cannot read JUKE balance. Check the deployment.') }
  }, [account, ready])
  useEffect(() => {
    if (!ready) return
    let active = true
    const update = () => refresh().then(value => {
      if (active && value) { setBalance(value.balance); setNextClaimAt(value.next); setReadError('') }
    }).catch(err => { if (active) { setBalance(null); setReadError(err.message) } })
    void update()
    const timer = setInterval(update, 5000)
    return () => { active = false; clearInterval(timer) }
  }, [ready, refresh])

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
    if ((await provider.getNetwork()).chainId !== BigInt(CHAIN_ID)) throw new Error('Switch to the configured network.')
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
  const claim = useCallback(() => send('claimTokens'), [send])
  const value = useMemo(() => ({ hasWallet: Boolean(ethereum), configured: Boolean(JUKECOIN_ADDRESS),
    account, onCorrectChain, ready, balance, nextClaimAt, connecting, readError, connect, signMessage,
    switchNetwork, claim, send, refresh }),
  [account, onCorrectChain, ready, balance, nextClaimAt, connecting, readError, connect, signMessage, switchNetwork, claim, send, refresh])
  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
}
