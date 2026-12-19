import { formatUnits, parseUnits } from 'ethers'
import { useState } from 'react'
import { useAuth } from '../auth/auth-context.js'
import { describeError, useWallet } from '../web3/wallet-context.js'
import { CHAIN_ID, CHAIN_NAME, CHAIN_RPC_URL, LOCAL_CHAIN } from '../web3/config.js'

// Below this, the local demo tops the wallet up with test ETH for transaction fees.
const LOW_GAS = parseUnits('0.01', 18)

export function WalletPanel() {
  const wallet = useWallet()
  const { user, walletSession, authedRequest } = useAuth()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const faucetLoaded = wallet.balance !== null && wallet.chainTimestamp !== null
  const linkedHere = Boolean(user.wallet_address && wallet.account?.toLowerCase() === user.wallet_address.toLowerCase())
  const needsGas = LOCAL_CHAIN && wallet.ethBalance !== null && wallet.ethBalance < LOW_GAS
  async function topUpGas() {
    if (!linkedHere) throw new Error('Link this wallet to your account first, so the demo can send it test ETH for fees.')
    await authedRequest('/dev/gas/', { method: 'POST' })
  }
  async function claim() {
    // A claim is a transaction, so a fresh wallet first needs a little ETH for its fee (local demo only).
    if (needsGas) await topUpGas()
    await wallet.claim()
  }
  async function run(action, success) {
    setBusy(true); setMessage('')
    try { await action(); setMessage(success || '') } catch (err) { setMessage(describeError(err)) }
    finally { setBusy(false) }
  }
  return <section className="wallet-panel" aria-label="Wallet">
    {!wallet.hasWallet ? <div className="wallet-required" role="note">
      <strong>MetaMask is required for paid listening, voting and registration.</strong>
      <p>This browser has no wallet extension. Open the demo in Chrome or Edge where MetaMask is installed. The chat’s in-app browser cannot use an extension from another browser.</p>
      <label>Demo address — select and copy<input readOnly aria-label="Demo address" value={window.location.origin} onFocus={event => event.target.select()} /></label>
      <p>Sign in as <strong>{user.username}</strong>, select that user’s MetaMask account, then choose <strong>Connect wallet</strong>. Free live playback, navigation, favorites and playlists work without a wallet.</p>
      {CHAIN_ID === 31337 && <p className="muted">Demo network: RPC <code>{CHAIN_RPC_URL}</code> · chain ID {CHAIN_ID}. Your linked wallet: <span className="transaction-hash">{user.wallet_address || 'Not linked yet'}</span></p>}
    </div> : !wallet.account ?
      <button className="button accent" disabled={wallet.connecting} onClick={() => run(wallet.connect)}>Connect wallet</button> : !wallet.onCorrectChain ?
      <button className="button accent" disabled={busy} onClick={() => run(wallet.switchNetwork)}>Switch to {CHAIN_NAME}</button> : <>
        <dl className="wallet-stats"><div><dt>Connected wallet</dt><dd>{wallet.account.slice(0, 6)}…{wallet.account.slice(-4)}</dd></div>
          <div><dt>Wallet JUKE</dt><dd className="balance">{wallet.balance === null ? '—' : Number(formatUnits(wallet.balance, 18)).toLocaleString(undefined, { maximumFractionDigits: 3 })}</dd></div>
          <div><dt>{LOCAL_CHAIN ? 'Test ETH for fees' : 'ETH for fees'}</dt><dd>{wallet.ethBalance === null ? '—' : Number(formatUnits(wallet.ethBalance, 18)).toLocaleString(undefined, { maximumFractionDigits: 4 })}</dd></div></dl>
        <button className="button" disabled={busy || !wallet.canClaim} onClick={() => run(claim, 'Claim confirmed. Wallet balance refreshes automatically.')}>{!faucetLoaded ? 'Checking faucet…' : wallet.canClaim ? `Claim 1000 JUKE${needsGas ? ' + test ETH' : ''}` : 'Faucet on cooldown'}</button>
        {needsGas && linkedHere && <button className="button" disabled={busy} onClick={() => run(topUpGas, 'Test ETH added for transaction fees. The balance refreshes in a few seconds.')}>Get test ETH</button>}
        {needsGas && !linkedHere && <p className="muted">This wallet has no ETH for fees. Link it to your account, then the faucet adds test ETH (local demo only).</p>}
        {faucetLoaded && !wallet.canClaim && <p className="muted">This wallet has already claimed 1000 JUKE. Next claim: {new Date(wallet.nextClaimAt * 1000).toLocaleString()}. Your current balance is available for listening, voting and uploads.</p>}
        {!user.wallet_address && <button className="button" disabled={busy} onClick={() => run(() => walletSession(wallet, 'link'), 'Wallet linked.')}>Link wallet to account</button>}
        {user.wallet_address && wallet.account.toLowerCase() !== user.wallet_address.toLowerCase() &&
          <p className="field-error">Switch to your linked wallet: {user.wallet_address}</p>}
      </>}
    <p className="muted">Payments come directly from your wallet. There is no platform deposit or stored spending balance.</p>
    {wallet.readError && <p className="field-error">{wallet.readError}</p>}
    {message && <p role="status">{message}</p>}
  </section>
}
