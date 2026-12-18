import { isAddress, ZeroAddress, formatUnits } from 'ethers'
import { useState } from 'react'
import { VOTE_PRICE } from '../web3/config.js'

export function VotingDelegation({ snapshot, account, canPay, busy, run, start, representedOwner, setRepresentedOwner }) {
  const [delegate, setDelegate] = useState('')
  const [limit, setLimit] = useState('5')
  const [periods, setPeriods] = useState('1')
  const [ownerInput, setOwnerInput] = useState('')
  const mandate = snapshot?.delegation, represented = snapshot?.represented
  const currentRound = snapshot?.rounds.current.id
  const active = mandate && mandate.delegate !== ZeroAddress && mandate.expires >= currentRound
  return <section className="panel"><h2>Voting delegation</h2>
    <p>Authorize one trusted wallet to choose paid votes from your wallet. Set a cap per round and an expiry (1–144 rounds). The delegate pays gas. You can still vote yourself; your direct votes are separate from this cap.</p>
    {mandate && <p>{active ? <>Delegate: <span className="transaction-hash">{mandate.delegate}</span> · {mandate.remaining}/{mandate.limit} votes left this round · expires after round #{mandate.expires}</> : 'No active voting delegate.'}</p>}
    <form className="stack-form" onSubmit={event => { event.preventDefault(); run(async () => {
      if (!isAddress(delegate) || delegate.toLowerCase() === ZeroAddress || delegate.toLowerCase() === account?.toLowerCase()) throw new Error('Enter another wallet’s valid address.')
      const cap = Number(limit), rounds = Number(periods)
      if (!Number.isInteger(cap) || cap < 1 || cap > 1000 || !Number.isInteger(rounds) || rounds < 1 || rounds > 144) throw new Error('Use a cap of 1–1000 votes and 1–144 rounds.')
      await start('setVotingDelegate', [delegate, cap, currentRound + rounds - 1], 'Authorize voting delegate')
    }) }}>
      <label>Trusted delegate address<input required aria-label="Delegate address" value={delegate} onChange={event => setDelegate(event.target.value)} placeholder="0x…" /></label>
      <div className="toolbar"><label>Votes per round<input required type="number" min="1" max="1000" step="1" value={limit} onChange={event => setLimit(event.target.value)} /></label>
        <label>Active rounds, including this round<input required type="number" min="1" max="144" step="1" value={periods} onChange={event => setPeriods(event.target.value)} /></label></div>
      <p className="muted">Maximum {Number.isInteger(Number(limit)) && Number(limit) >= 0 && Number(limit) <= 1000 ? formatUnits(BigInt(Number(limit)) * VOTE_PRICE, 18) : '—'} JUKE per round. Renewing or changing a delegate keeps the votes already spent in that round.</p>
      <div className="toolbar"><button className="button accent" disabled={busy || !canPay || !currentRound}>Authorize / update delegate</button>
        <button className="button" type="button" disabled={busy || !canPay || !active} onClick={() => run(() => start('setVotingDelegate', [ZeroAddress, 0, 0], 'Revoke voting delegate'))}>Revoke delegation</button></div>
    </form>
    <h3>Cast votes as a delegate</h3><p>Enter the owner who authorized your wallet. Vote buttons will use that owner’s JUKE and their remaining cap; refunds return to that owner.</p>
    <form className="toolbar" onSubmit={event => { event.preventDefault(); run(async () => {
      if (!isAddress(ownerInput) || ownerInput.toLowerCase() === ZeroAddress || ownerInput.toLowerCase() === account?.toLowerCase()) throw new Error('Enter the authorizing owner’s wallet address.')
      setRepresentedOwner(ownerInput.toLowerCase())
    }) }}><input aria-label="Represented owner address" required value={ownerInput} onChange={event => setOwnerInput(event.target.value)} placeholder="Owner wallet 0x…" />
      <button className="button" disabled={busy || !canPay}>Use delegated voting</button>
      {representedOwner && <button className="button" type="button" onClick={() => setRepresentedOwner('')}>Use my own votes</button>}
    </form>
    {representedOwner && <p className="notice">Voting owner: <span className="transaction-hash">{representedOwner}</span> · {represented?.owner === representedOwner && represented.delegate === account?.toLowerCase() && represented.remaining > 0 ? `${represented.remaining} delegated votes left · ${formatUnits(represented.balance, 18)} JUKE available` : 'No usable mandate for this wallet in the current round, or awaiting refresh.'}</p>}
  </section>
}
