import { useEffect, useState } from 'react'
import { formatJuke } from '../music/amounts.js'
import { draftQuote, readDraft } from '../music/vote-draft.js'
import { VOTE_PRICE } from '../web3/config.js'

export function VoteDraft({ storageKey, songs, snapshot, open = snapshot.voting?.open, balance, remaining, representedOwner, canPay, busy, submit }) {
  const [draft, setDraft] = useState(() => { try { return readDraft(localStorage.getItem(storageKey)) || { round: snapshot.voting?.id || 0, entries: [] } } catch { return { round: 0, entries: [] } } })
  const [storageWarning, setStorageWarning] = useState('')
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(draft)) }
    catch { const timer = setTimeout(() => setStorageWarning('Browser storage is unavailable. Keep this page open to retain the draft.'), 0); return () => clearTimeout(timer) }
  }, [storageKey, draft])
  const favorites = songs.filter(song => song.is_favorite)
  let quote, error = ''
  try { quote = draftQuote(draft.entries, { songs, roundId: snapshot.voting?.id, targetRound: draft.round, open,
    blocked: snapshot.voting?.blocked, balance, remaining, candidates: snapshot.rounds.current?.candidates.map(row => row.id) }) }
  catch (problem) { error = problem.message }
  const total = draft.entries.reduce((sum, row) => sum + (Number.isSafeInteger(Number(row.quantity)) && Number(row.quantity) > 0 && Number(row.quantity) <= 1000 ? Number(row.quantity) : 0), 0)
  return <article className="card vote-draft"><h2>Favorite Vote Draft</h2>
    <p>Choose several favorites, review the total and submit them in one wallet transaction. If any vote is invalid, the entire purchase fails without a JUKE charge.</p>
    <p>Target round #{draft.round || '—'} · {draft.entries.length}/24 songs · {total} votes · {formatJuke(BigInt(total) * VOTE_PRICE, 18)} JUKE.</p>
    {representedOwner && <p>Paying owner: {representedOwner}. Your delegate allowance applies to the whole draft.</p>}
    <button className="button" disabled={busy || !snapshot.voting?.id} onClick={() => setDraft({ ...draft, round: snapshot.voting.id })}>Review for current round #{snapshot.voting?.id}</button>
    <ul className="track-list compact">{favorites.map(song => {
      const selected = draft.entries.find(row => row.id === song.onchain_id)
      return <li className="track" key={song.id}><label><input type="checkbox" checked={Boolean(selected)} disabled={busy || (!selected && draft.entries.length >= 24)}
        onChange={event => setDraft({ round: draft.round || snapshot.voting?.id || 0, entries: event.target.checked
          ? [...draft.entries, { id: song.onchain_id, quantity: '1' }] : draft.entries.filter(row => row.id !== song.onchain_id) })} />{song.title}</label>
        {selected && <label>Votes for {song.title}<input type="number" min="1" max="1000" value={selected.quantity} disabled={busy}
          onChange={event => setDraft({ ...draft, entries: draft.entries.map(row => row.id === song.onchain_id ? { ...row, quantity: event.target.value } : row) })} /></label>}
      </li>
    })}</ul>
    {draft.entries.filter(row => !favorites.some(song => song.onchain_id === row.id)).map(row => <p key={row.id}>Song #{row.id} is no longer a favorite. <button className="button" disabled={busy} onClick={() => setDraft({ ...draft, entries: draft.entries.filter(entry => entry.id !== row.id) })}>Remove from draft</button></p>)}
    {!favorites.length && <p>Add songs to Favorites first.</p>}
    {error && <p className="section-help">{error}</p>}{storageWarning && <p className="field-error">{storageWarning}</p>}
    {!snapshot.supportsBatchVoting && <p>This deployment needs the updated voting contract to submit a draft.</p>}
    <button className="button accent" disabled={busy || !canPay || !quote || !snapshot.supportsBatchVoting}
      onClick={() => submit(draft)}>Buy all draft votes · {quote ? formatJuke(quote.cost, 18) : '—'} JUKE</button>
    <button className="button" disabled={busy} onClick={() => setDraft({ round: snapshot.voting?.id || 0, entries: [] })}>Clear draft</button>
  </article>
}
