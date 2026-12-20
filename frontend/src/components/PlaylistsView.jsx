import { useEffect, useState } from 'react'
import { mmss as clock, plural } from '../music/rounds.js'
import { TrackHeader, TrackRow } from './TrackRow.jsx'

const totalLength = songs => songs.reduce((sum, song) => sum + (song.duration || 0), 0)

/** Create a playlist with songs, or add songs to an existing one. Uses the existing playlist endpoints. */
function PlaylistModal({ mode, library, busy, onClose, onSubmit }) {
  const adding = mode !== 'create'
  const [title, setTitle] = useState('')
  const [picked, setPicked] = useState(() => new Set())
  const [problem, setProblem] = useState('')
  const choices = adding ? library.filter(song => !mode.songs.some(item => item.id === song.id)) : library
  useEffect(() => {
    const onKey = event => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  function toggle(id) { setPicked(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next }) }
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <form className="modal" role="dialog" aria-modal="true" aria-labelledby="playlist-modal-title" onSubmit={event => {
      event.preventDefault()
      if (!adding && !title.trim()) { setProblem('Enter a playlist name.'); return }
      if (adding && !picked.size) { setProblem('Select at least one song.'); return }
      onSubmit({ title: title.trim(), songIds: [...picked] })
    }}>
      <div className="modal-head">
        <div><h3 id="playlist-modal-title">{adding ? `Add Songs To “${mode.title}”` : 'Create Playlist'}</h3>
          <p className="card-help">{adding ? 'Pick the songs to add.' : 'Name it and pick songs now, or add them later.'}</p></div>
        <button type="button" className="toast-close" aria-label="Close" onClick={onClose}>×</button>
      </div>
      {!adding && <label className="field-label">Playlist name<input autoFocus required maxLength={120} value={title} onChange={event => setTitle(event.target.value)} placeholder="e.g. Late night drives" /></label>}
      <div className="field-label">Songs{picked.size ? ` · ${picked.size} selected` : ''}</div>
      <div className="pick-list">{choices.map(song => <label key={song.id} className="pick">
        <input type="checkbox" checked={picked.has(song.id)} onChange={() => toggle(song.id)} />
        <span className="pick-text"><strong>{song.title}</strong><span>{song.artist || 'Unknown artist'}</span></span>
        <span className="pick-length">{clock(song.duration)}</span>
      </label>)}
        {!choices.length && <p className="empty-note">{adding ? 'Every library song is already in this playlist.' : 'The library is empty.'}</p>}
      </div>
      {problem && <p className="field-error" role="alert">{problem}</p>}
      <div className="modal-actions">
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={busy}>{adding ? 'Add songs' : 'Create playlist'}</button>
      </div>
    </form>
  </div>
}

export function PlaylistsView({ playlists, library, busy, rowFor, actions, golden = false }) {
  const [open, setOpen] = useState(() => new Set(playlists[0] ? [playlists[0].id] : []))
  const [modal, setModal] = useState(null)
  const [copied, setCopied] = useState(null)
  const toggle = id => setOpen(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next })
  async function copy(item) {
    try { await navigator.clipboard.writeText(`${window.location.origin}/playlist/${item.share_token}`); setCopied(item.id); setTimeout(() => setCopied(null), 2000) }
    catch { /* Clipboard access can be refused; the link stays visible to copy by hand. */ }
  }
  return <section className="page">
    <div className="page-head">
      <div><h1>Playlists</h1><p className="card-help">Group songs, share a playlist by link, and vote for its songs in the next round.</p></div>
      <button type="button" className="btn primary" onClick={() => setModal('create')}>+ Create playlist</button>
    </div>
    {!playlists.length && <div className="card empty-card"><p>No playlists yet. Create one and pick some songs.</p></div>}
    <div className="playlist-list">{playlists.map(item => {
      const expanded = open.has(item.id)
      return <article key={item.id} className="card">
        <div className="playlist-head">
          <div className="playlist-info">
            <h2>{item.title}</h2>
            <p className="track-meta">{plural(item.songs.length, 'track')} · {clock(totalLength(item.songs))} · <span className={`share-state ${item.is_public ? 'on' : ''}`}>{item.is_public ? 'Shared by link' : 'Private'}</span></p>
          </div>
          <div className="button-row">
            <button type="button" className="btn" onClick={() => toggle(item.id)} aria-expanded={expanded}>{expanded ? 'Hide tracks' : 'View tracks'}</button>
            <button type="button" className="btn" disabled={busy} onClick={() => setModal(item)}>Add songs</button>
            <button type="button" className="btn" disabled={busy} onClick={() => actions.toggleShare(item)}>{item.is_public ? 'Make private' : 'Share'}</button>
            <button type="button" className="btn danger" disabled={busy} onClick={() => actions.remove(item)}>Delete</button>
          </div>
        </div>
        {item.is_public && <div className="share-link">
          <a href={`/playlist/${item.share_token}`} target="_blank" rel="noreferrer">{window.location.origin}/playlist/{item.share_token}</a>
          <button type="button" className="btn small" onClick={() => copy(item)}>{copied === item.id ? 'Copied' : 'Copy link'}</button>
        </div>}
        {expanded && (item.songs.length ? <div className="nested-rows"><TrackHeader extraLabel="Order / Remove" golden={golden} />
          <ol className="track-rows">{item.songs.map((song, index) => <TrackRow key={song.id} song={song} {...rowFor(song)}
            extra={<span className="playlist-order"><button type="button" className="icon-button" disabled={busy || index === 0}
              aria-label={`Move ${song.title} up`} onClick={() => actions.reorderSong(item, index, -1)}>↑</button>
              <button type="button" className="icon-button" disabled={busy || index === item.songs.length - 1}
                aria-label={`Move ${song.title} down`} onClick={() => actions.reorderSong(item, index, 1)}>↓</button>
              <button type="button" className="icon-button remove" disabled={busy} aria-label={`Remove ${song.title} from ${item.title}`} title="Remove from playlist"
                onClick={() => actions.removeSong(item, song)}>×</button></span>} />)}</ol></div>
          : <p className="empty-note">This playlist is empty. Use “Add songs”.</p>)}
      </article>
    })}</div>
    {modal && <PlaylistModal mode={modal} library={library} busy={busy} onClose={() => setModal(null)} onSubmit={async data => {
      const ok = modal === 'create' ? await actions.create(data.title, data.songIds) : await actions.addSongs(modal, data.songIds)
      if (ok !== false) {
        setModal(null)
        if (modal !== 'create') setOpen(current => new Set(current).add(modal.id))
      }
    }} />}
  </section>
}
