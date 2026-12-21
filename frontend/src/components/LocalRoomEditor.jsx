import { useState } from 'react'
import { formatJuke } from '../music/amounts.js'
import { roomConfiguration } from '../music/local-rooms.js'
import { TrackRow } from './TrackRow.jsx'

export function LocalRoomEditor({ library, playlists, initial, disabled, canSubmit = true, submit, label }) {
  const [ids, setIds] = useState(() => initial?.playlist || library.slice(0, 6).map(song => song.onchain_id))
  const [rules, setRules] = useState(() => initial ? { ...initial.rules, votePrice: formatJuke(initial.rules.votePrice, 18) }
    : { votePrice: '1', maxVotes: 100, tracksPerRound: 3, votingEnabled: true, allowRepeats: false })
  const [error, setError] = useState('')
  function move(index, delta) {
    const updated = [...ids], other = index + delta
    if (other < 0 || other >= ids.length) return
    ;[updated[index], updated[other]] = [updated[other], updated[index]]
    setIds(updated)
  }
  return <form className="stack" onSubmit={event => {
    event.preventDefault(); setError('')
    try { submit(roomConfiguration(ids, rules, library)) } catch (error) { setError(error.message) }
  }}>
    <div className="form-grid">
      <label className="field-label">Songs per round<input type="number" min="1" max="5" value={rules.tracksPerRound} disabled={disabled} onChange={e => setRules({ ...rules, tracksPerRound: e.target.value })} /></label>
      <label className="field-label">JUKE per vote<input type="text" inputMode="numeric" value={rules.votePrice} disabled={disabled} onChange={e => setRules({ ...rules, votePrice: e.target.value })} /></label>
      <label className="field-label">Votes per member per round<input type="number" min="1" max="1000" value={rules.maxVotes} disabled={disabled} onChange={e => setRules({ ...rules, maxVotes: e.target.value })} /></label>
    </div>
    <label className="check-field"><input type="checkbox" checked={rules.votingEnabled} disabled={disabled} onChange={e => setRules({ ...rules, votingEnabled: e.target.checked })} /> Members can vote</label>
    <label className="check-field"><input type="checkbox" checked={rules.allowRepeats} disabled={disabled} onChange={e => setRules({ ...rules, allowRepeats: e.target.checked })} /> Allow the same song in consecutive rounds</label>
    <p className="card-help">Set the vote price to 0 for free voting. When voting is off, your playlist rotates in its saved order. Songs remain on their original hosts.</p>
    {playlists.length > 0 && <label className="field-label">Start from one of my playlists<select defaultValue="" disabled={disabled} onChange={event => {
      const playlist = playlists.find(item => String(item.id) === event.target.value)
      if (playlist) setIds(playlist.songs.filter(song => library.some(item => item.id === song.id)).map(song => song.onchain_id))
    }}><option value="">Choose a playlist…</option>{playlists.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
    <h3>Room Playlist · {ids.length}/50</h3>
    <div className="card flush nested-rows"><ol className="track-rows">{ids.map((id, index) => {
      const song = library.find(song => song.onchain_id === id) || { title: `Song #${id}`, duration: 0 }
      return <TrackRow key={id} song={song} number={index + 1} extra={<span className="playlist-order">
        <button type="button" className="icon-button" aria-label={`Move ${song.title} up in room`} disabled={disabled || index === 0} onClick={() => move(index, -1)}>↑</button>
        <button type="button" className="icon-button" aria-label={`Move ${song.title} down in room`} disabled={disabled || index === ids.length - 1} onClick={() => move(index, 1)}>↓</button>
        <button type="button" className="icon-button remove" aria-label={`Remove ${song.title} from room`} disabled={disabled} onClick={() => setIds(ids.filter(value => value !== id))}>×</button>
      </span>} />
    })}</ol></div>
    <label className="field-label">Add a song<select value="" disabled={disabled || ids.length >= 50} onChange={e => { if (e.target.value) setIds([...ids, Number(e.target.value)]) }}>
      <option value="">Choose from the library…</option>{library.filter(song => !ids.includes(song.onchain_id)).map(song => <option key={song.id} value={song.onchain_id}>{song.title} · {song.artist}</option>)}
    </select></label>
    {!rules.allowRepeats && <p className="card-help small">Choose at least {2 * Number(rules.tracksPerRound || 0)} songs to keep consecutive rounds different.</p>}
    {error && <p role="alert" className="field-error">{error}</p>}
    <div className="button-row"><button className="btn primary" disabled={disabled || !canSubmit}>{label}</button></div>
  </form>
}
