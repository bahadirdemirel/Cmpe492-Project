import { formatUnits } from 'ethers'
import { useState } from 'react'
import { useAuth } from '../auth/auth-context.js'
import { describeError, useWallet } from '../web3/wallet-context.js'
import { CHAIN_NAME } from '../web3/config.js'

export function WalletPanel() {
  const wallet = useWallet()
  const { user, walletSession } = useAuth()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function run(action, success) {
    setBusy(true); setMessage('')
    try { await action(); setMessage(success || '') } catch (err) { setMessage(describeError(err)) }
    finally { setBusy(false) }
  }
  return <section className="wallet-panel" aria-label="Wallet">
    {!wallet.hasWallet ? <p>Install MetaMask for wallet actions. You can browse with your account.</p> : !wallet.account ?
      <button className="button accent" disabled={wallet.connecting} onClick={() => run(wallet.connect)}>Connect wallet</button> : !wallet.onCorrectChain ?
      <button className="button accent" disabled={busy} onClick={() => run(wallet.switchNetwork)}>Switch to {CHAIN_NAME}</button> : <>
        <dl className="wallet-stats"><div><dt>Connected wallet</dt><dd>{wallet.account.slice(0, 6)}…{wallet.account.slice(-4)}</dd></div>
          <div><dt>Wallet JUKE</dt><dd className="balance">{wallet.balance === null ? '—' : Number(formatUnits(wallet.balance, 18)).toLocaleString(undefined, { maximumFractionDigits: 3 })}</dd></div></dl>
        <button className="button" disabled={busy} onClick={() => run(wallet.claim, 'Claim confirmed. Wallet balance refreshes automatically.')}>Claim 1000 JUKE</button>
        {!user.wallet_address && <button className="button" disabled={busy} onClick={() => run(() => walletSession(wallet, 'link'), 'Wallet linked.')}>Link wallet to account</button>}
        {user.wallet_address && wallet.account.toLowerCase() !== user.wallet_address.toLowerCase() &&
          <p className="field-error">Switch to your linked wallet: {user.wallet_address}</p>}
      </>}
    <p className="muted">Payments come directly from your wallet. There is no platform deposit or stored spending balance.</p>
    {wallet.readError && <p className="field-error">{wallet.readError}</p>}
    {message && <p role="status">{message}</p>}
  </section>
}
