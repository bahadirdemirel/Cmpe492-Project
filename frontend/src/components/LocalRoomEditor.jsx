import { useState } from 'react'
import { formatUnits } from 'ethers'
import { roomConfiguration } from '../music/local-rooms.js'

export function LocalRoomEditor({ library, playlists, initial, disabled, canSubmit = true, submit, label }) {
  const [ids, setIds] = useState(() => initial?.playlist || library.slice(0, 6).map(song => song.onchain_id))
  const [rules, setRules] = useState(() => initial ? { ...initial.rules, votePrice: formatUnits(initial.rules.votePrice, 18) }
    : { votePrice: '0.001', maxVotes: 100, tracksPerRound: 3, votingEnabled: true, allowRepeats: false })
  const [error, setError] = useState('')
  function move(index, delta) {
    const updated = [...ids], other = index + delta
    if (other < 0 || other >= ids.length) return
    ;[updated[index], updated[other]] = [updated[other], updated[index]]
    setIds(updated)
  }
  return <form className="stack-form" onSubmit={event => {
    event.preventDefault(); setError('')
    try { submit(roomConfiguration(ids, rules, library)) } catch (error) { setError(error.message) }
  }}>
    <div className="toolbar">
      <label>Songs per round<input type="number" min="1" max="5" value={rules.tracksPerRound} disabled={disabled} onChange={e => setRules({ ...rules, tracksPerRound: e.target.value })} /></label>
      <label>JUKE per vote<input type="text" inputMode="decimal" value={rules.votePrice} disabled={disabled} onChange={e => setRules({ ...rules, votePrice: e.target.value })} /></label>
      <label>Votes per member per round<input type="number" min="1" max="1000" value={rules.maxVotes} disabled={disabled} onChange={e => setRules({ ...rules, maxVotes: e.target.value })} /></label>
    </div>
    <label><input type="checkbox" checked={rules.votingEnabled} disabled={disabled} onChange={e => setRules({ ...rules, votingEnabled: e.target.checked })} /> Members can vote</label>
    <label><input type="checkbox" checked={rules.allowRepeats} disabled={disabled} onChange={e => setRules({ ...rules, allowRepeats: e.target.checked })} /> Allow the same song in consecutive rounds</label>
    <p className="muted">Set the vote price to 0 for free voting. When voting is off, your playlist rotates in its saved order. Songs remain on their original hosts.</p>
    {playlists.length > 0 && <label>Start from one of my playlists<select defaultValue="" disabled={disabled} onChange={event => {
      const playlist = playlists.find(item => String(item.id) === event.target.value)
      if (playlist) setIds(playlist.songs.filter(song => library.some(item => item.id === song.id)).map(song => song.onchain_id))
    }}><option value="">Choose a playlist…</option>{playlists.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
    <h3>Room playlist · {ids.length}/50</h3>
    <ol className="track-list compact">{ids.map((id, index) => <li className="track" key={id}>
      <span>{index + 1}. {library.find(song => song.onchain_id === id)?.title || `Song #${id}`}</span>
      <div className="track-actions"><button type="button" className="button" disabled={disabled || index === 0} onClick={() => move(index, -1)}>↑</button>
        <button type="button" className="button" disabled={disabled || index === ids.length - 1} onClick={() => move(index, 1)}>↓</button>
        <button type="button" className="button" disabled={disabled} onClick={() => setIds(ids.filter(value => value !== id))}>Remove</button></div>
    </li>)}</ol>
    <label>Add a song<select value="" disabled={disabled || ids.length >= 50} onChange={e => { if (e.target.value) setIds([...ids, Number(e.target.value)]) }}>
      <option value="">Choose from the library…</option>{library.filter(song => !ids.includes(song.onchain_id)).map(song => <option key={song.id} value={song.onchain_id}>{song.title} · {song.artist}</option>)}
    </select></label>
    {!rules.allowRepeats && <p className="muted">Choose at least {2 * Number(rules.tracksPerRound || 0)} songs to keep consecutive rounds different.</p>}
    {error && <p role="alert" className="field-error">{error}</p>}
    <button className="button accent" disabled={disabled || !canSubmit}>{label}</button>
  </form>
}
