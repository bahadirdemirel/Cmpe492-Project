import { formatUnits, parseUnits } from 'ethers'
import { useState } from 'react'
import { useAuth } from '../auth/auth-context.js'
import { describeError, useWallet } from '../web3/wallet-context.js'
import { CHAIN_ID, CHAIN_NAME, CHAIN_RPC_URL, LOCAL_CHAIN } from '../web3/config.js'

// Below this, the local demo tops the wallet up with test ETH for transaction fees.
const LOW_GAS = parseUnits('0.01', 18)
const amount = (value, digits) => value === null ? '—' : Number(formatUnits(value, 18)).toLocaleString(undefined, { maximumFractionDigits: digits })

/** Wallet status and actions: connect, switch network, link, claim JUKE and (local demo) test ETH. Lives in the account menu. */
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
      <strong>MetaMask is needed for paid listening, voting and uploads.</strong>
      <p>This browser has no wallet extension. Open the app in Chrome or Edge with MetaMask installed. Live listening, favorites and playlists work without a wallet.</p>
      <label className="field-label">App address, to copy<input readOnly aria-label="App address" value={window.location.origin} onFocus={event => event.target.select()} /></label>
      {CHAIN_ID === 31337 && <p className="card-help small">Demo network: RPC <code>{CHAIN_RPC_URL}</code> · chain ID {CHAIN_ID}. Your linked wallet: <span className="mono">{user.wallet_address || 'not linked yet'}</span></p>}
    </div> : !wallet.account ?
      <button type="button" className="btn primary wide" disabled={wallet.connecting} onClick={() => run(wallet.connect)}>Connect wallet</button> : !wallet.onCorrectChain ?
      <button type="button" className="btn primary wide" disabled={busy} onClick={() => run(wallet.switchNetwork)}>Switch to {CHAIN_NAME}</button> : <>
        <dl className="wallet-stats">
          <div><dt>Wallet</dt><dd className="mono">{wallet.account.slice(0, 6)}…{wallet.account.slice(-4)}</dd></div>
          <div><dt>JUKE</dt><dd className="balance">{amount(wallet.balance, 3)}</dd></div>
          <div><dt>{LOCAL_CHAIN ? 'Test ETH (fees)' : 'ETH (fees)'}</dt><dd>{amount(wallet.ethBalance, 4)}</dd></div>
        </dl>
        <div className="button-row">
          <button type="button" className="btn" disabled={busy || !wallet.canClaim} onClick={() => run(claim, 'Claim confirmed. Your balance refreshes automatically.')}>{!faucetLoaded ? 'Checking faucet…' : wallet.canClaim ? `Claim 1000 JUKE${needsGas ? ' + test ETH' : ''}` : 'Faucet on cooldown'}</button>
          {needsGas && linkedHere && <button type="button" className="btn" disabled={busy} onClick={() => run(topUpGas, 'Test ETH added for fees. The balance refreshes in a few seconds.')}>Get test ETH</button>}
          {!user.wallet_address && <button type="button" className="btn primary" disabled={busy} onClick={() => run(() => walletSession(wallet, 'link'), 'Wallet linked.')}>Link wallet to account</button>}
        </div>
        {needsGas && !linkedHere && <p className="card-help small">This wallet has no ETH for fees. Link it to your account, then the faucet adds test ETH (local demo only).</p>}
        {faucetLoaded && !wallet.canClaim && <p className="card-help small">Already claimed. Next claim: {new Date(wallet.nextClaimAt * 1000).toLocaleString()}.</p>}
        {user.wallet_address && !linkedHere && <p className="field-error">Switch MetaMask to your linked wallet: <span className="mono">{user.wallet_address}</span></p>}
      </>}
    <p className="card-help small">Payments come straight from your wallet. There is no platform deposit or stored balance.</p>
    {wallet.readError && <p className="field-error">{wallet.readError}</p>}
    {message && <p className="wallet-message" role="status">{message}</p>}
  </section>
}
