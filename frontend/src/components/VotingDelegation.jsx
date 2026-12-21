import { isAddress, ZeroAddress } from 'ethers'
import { formatJuke } from '../music/amounts.js'
import { useState } from 'react'
import { VOTE_PRICE } from '../web3/config.js'

export function VotingDelegation({ snapshot, account, canPay, busy, run, start, representedOwner, setRepresentedOwner }) {
  const [delegate, setDelegate] = useState('')
  const [limit, setLimit] = useState('5')
  const [periods, setPeriods] = useState('1')
  const [ownerInput, setOwnerInput] = useState('')
  const mandate = snapshot?.delegation, represented = snapshot?.represented
  const currentRound = snapshot?.voting?.id
  const active = mandate && mandate.delegate !== ZeroAddress && mandate.expires >= currentRound
  return <div className="card">
    <h2>Voting Delegation</h2>
    <p className="card-help">Let one trusted wallet spend paid votes from your wallet, with a cap per round and an expiry of 1–144 rounds. The delegate pays gas. Your own votes are separate from this cap.</p>
    {mandate && <p className={`delegate-state ${active ? 'on' : ''}`}>{active ? <>Delegate <span className="mono">{mandate.delegate}</span> · {mandate.remaining}/{mandate.limit} votes left this round · expires after round #{mandate.expires}</> : 'No active voting delegate.'}</p>}
    <form className="stack" onSubmit={event => { event.preventDefault(); run(async () => {
      if (!isAddress(delegate) || delegate.toLowerCase() === ZeroAddress || delegate.toLowerCase() === account?.toLowerCase()) throw new Error('Enter another wallet’s valid address.')
      const cap = Number(limit), rounds = Number(periods)
      if (!Number.isInteger(cap) || cap < 1 || cap > 1000 || !Number.isInteger(rounds) || rounds < 1 || rounds > 144) throw new Error('Use a cap of 1–1000 votes and 1–144 rounds.')
      await start('setVotingDelegate', [delegate, cap, currentRound + rounds - 1], 'Authorize voting delegate')
    }) }}>
      <label className="field-label">Trusted delegate address<input required aria-label="Delegate address" value={delegate} onChange={event => setDelegate(event.target.value)} placeholder="0x…" /></label>
      <div className="form-grid">
        <label className="field-label">Votes per round<input required type="number" min="1" max="1000" step="1" value={limit} onChange={event => setLimit(event.target.value)} /></label>
        <label className="field-label">Active rounds, including this one<input required type="number" min="1" max="144" step="1" value={periods} onChange={event => setPeriods(event.target.value)} /></label>
      </div>
      <p className="card-help small">At most {Number.isInteger(Number(limit)) && Number(limit) >= 0 && Number(limit) <= 1000 ? formatJuke(BigInt(Number(limit)) * VOTE_PRICE, 18) : '—'} JUKE per round. Renewing or changing a delegate keeps the votes already spent this round.</p>
      <div className="button-row"><button className="btn primary" disabled={busy || !canPay || !currentRound}>Authorize or update delegate</button>
        <button className="btn" type="button" disabled={busy || !canPay || !active} onClick={() => run(() => start('setVotingDelegate', [ZeroAddress, 0, 0], 'Revoke voting delegate'))}>Revoke</button></div>
    </form>
    <div className="divider" />
    <h3>Vote On Someone’s Behalf</h3>
    <p className="card-help">Enter the owner who authorized your wallet. Vote buttons then spend that owner’s JUKE within their cap; refunds return to them.</p>
    <form className="input-row" onSubmit={event => { event.preventDefault(); run(async () => {
      if (!isAddress(ownerInput) || ownerInput.toLowerCase() === ZeroAddress || ownerInput.toLowerCase() === account?.toLowerCase()) throw new Error('Enter the authorizing owner’s wallet address.')
      setRepresentedOwner(ownerInput.toLowerCase())
    }) }}><input aria-label="Represented owner address" required value={ownerInput} onChange={event => setOwnerInput(event.target.value)} placeholder="Owner wallet 0x…" />
      <button className="btn" disabled={busy || !canPay}>Use delegated voting</button>
      {representedOwner && <button className="btn" type="button" onClick={() => setRepresentedOwner('')}>Use my own votes</button>}
    </form>
    {representedOwner && <p className="info-strip">Voting for <span className="mono">{representedOwner}</span> · {represented?.owner === representedOwner && represented.delegate === account?.toLowerCase() && represented.remaining > 0 ? `${represented.remaining} delegated votes left · ${formatJuke(represented.balance, 18)} JUKE available` : 'No usable mandate for this wallet this round, or waiting for a refresh.'}</p>}
  </div>
}
