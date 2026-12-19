import { formatUnits } from 'ethers'
import { useEffect, useState } from 'react'
import { readSongHistory } from '../web3/jukebox.js'
import { mmss } from '../music/rounds.js'

const REFRESH_MS = 10000
const juke = value => Number(formatUnits(value, 18)).toLocaleString(undefined, { maximumFractionDigits: 3 })
const uploadedAt = seconds => new Date(seconds * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
function since(thenMs, nowMs) {
  const seconds = Math.max(0, Math.round((nowMs - thenMs) / 1000))
  if (seconds < 60) return `${seconds} s ago`
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`
  return `${Math.floor(seconds / 86400)} d ago`
}

/** Where a song stands right now: playing, fixed for a coming slot, on track for the next round, or waiting in the rotation line. */
function statusOf(id, snapshot, slots, now) {
  const playingRound = snapshot.current?.round
  if (snapshot.current?.song.id === id) return { label: 'Now playing', tone: 'live' }
  const upcoming = slots.find(slot => slot.startsAt > now)
  if (upcoming) return upcoming.round === playingRound ? { label: 'Later in the current round', tone: 'live' } : { label: 'Plays in the next round', tone: 'next' }
  if (snapshot.voting?.projected.includes(id)) return { label: 'On track for the next round', tone: 'next' }
  const place = snapshot.line.indexOf(id)
  return place >= 0 ? { label: `Waiting in the rotation line · #${place + 1}`, tone: '' } : { label: 'Waiting', tone: '' }
}

export function YourMusic({ snapshot, now, addresses, uploads, onUpload }) {
  const [history, setHistory] = useState(null)
  const owners = new Set(addresses.filter(Boolean).map(address => address.toLowerCase()))
  const stats = new Map((snapshot?.stats || []).map(item => [item.id, item]))
  const ids = snapshot ? [...new Set([
    ...[...snapshot.songs.values()].filter(song => owners.has(song.uploader_address)).map(song => song.id),
    ...uploads.map(song => song.onchain_id).filter(id => snapshot.songs.has(id)),
  ])].sort((a, b) => (stats.get(b)?.registeredAt || 0) - (stats.get(a)?.registeredAt || 0) || b - a) : []
  const ready = Boolean(snapshot)
  const idsKey = `${snapshot?.epoch}:${ids.join(',')}`

  // Reload when the set of songs changes, and every few seconds for new listens, votes and rounds.
  useEffect(() => {
    if (!ready) return
    let active = true
    const list = idsKey.slice(idsKey.indexOf(':') + 1).split(',').filter(Boolean).map(Number)
    const load = () => readSongHistory(list).then(value => { if (active) setHistory({ key: idsKey, value }) })
      .catch(err => { if (active) setHistory({ key: idsKey, error: err.shortMessage || err.message }) })
    void load()
    const timer = setInterval(load, REFRESH_MS)
    return () => { active = false; clearInterval(timer) }
  }, [ready, idsKey])

  const totals = history?.key === idsKey ? history.value : null
  const error = history?.key === idsKey ? history.error : ''
  const rows = ids.map(id => {
    const song = snapshot.songs.get(id), all = totals?.get(id) || { listens: 0, votes: 0, earned: 0n, slots: [] }
    const played = all.slots.filter(slot => slot.startsAt <= now)
    return { id, song, all, played, votesNow: stats.get(id)?.votes || 0, registeredAt: stats.get(id)?.registeredAt || 0,
      status: statusOf(id, snapshot, all.slots, now) }
  })
  const sum = pick => rows.reduce((total, row) => total + pick(row), 0)

  return <section className="page">
    <div className="page-head">
      <div><h1>Your Musics</h1>
        <p className="card-help">Songs uploaded from your wallet, with their numbers straight from the blockchain. Updates every few seconds.</p></div>
      <button type="button" className="btn primary" onClick={onUpload}>+ Upload a track</button>
    </div>

    {!owners.size ? <div className="card empty-card"><p>Link a wallet to your account to see the songs you upload.</p></div>
      : !snapshot ? <p className="card-help" role="status">Reading the blockchain…</p>
      : !rows.length ? <div className="card empty-card"><p>You have not uploaded any songs yet.</p>
        <button type="button" className="btn" onClick={onUpload}>Upload your first track</button></div>
      : <>
        <dl className="card music-totals">
          <div><dt>Tracks</dt><dd>{rows.length}</dd></div>
          <div><dt>Direct listens</dt><dd>{totals ? sum(row => row.all.listens) : '…'}</dd></div>
          <div><dt>Round plays</dt><dd>{totals ? sum(row => row.played.length) : '…'}</dd></div>
          <div><dt>Votes now</dt><dd>{sum(row => row.votesNow)}</dd></div>
          <div><dt>Votes all time</dt><dd>{totals ? sum(row => row.all.votes) : '…'}</dd></div>
          <div><dt>JUKE earned</dt><dd className="cyan">{totals ? juke(rows.reduce((total, row) => total + row.all.earned, 0n)) : '…'}</dd></div>
        </dl>
        {error && <p className="field-error" role="alert">Could not read the full history: {error}</p>}

        <ol className="music-list">{rows.map(row => {
          const last = row.played.at(-1)
          return <li key={row.id} className="card music-card">
            <div className="music-head">
              <div className="music-title"><strong>{row.song.title}</strong>
                <span className="track-meta">{row.song.artist || 'Unknown artist'} · {mmss(row.song.duration)}
                  {row.song.source_url && <> · <a href={row.song.source_url} target="_blank" rel="noreferrer">Suno ↗</a></>}</span></div>
              <span className={`slot-badge ${row.status.tone}`}>{row.status.label}</span>
            </div>
            <dl className="music-stats">
              <div><dt>Uploaded</dt><dd>{row.registeredAt ? uploadedAt(row.registeredAt) : '—'}</dd>
                {row.registeredAt > 0 && <span>{since(row.registeredAt * 1000, now)}</span>}</div>
              <div><dt>Direct listens</dt><dd>{totals ? row.all.listens : '…'}</dd><span>paid listens, 0.001 JUKE each</span></div>
              <div><dt>Played in rounds</dt><dd>{totals ? row.played.length : '…'}</dd>
                <span>{last ? `last ${since(last.startsAt, now)}` : 'not played yet'}</span></div>
              <div><dt>Votes now</dt><dd>{row.votesNow}</dd><span>for the next round</span></div>
              <div><dt>Votes all time</dt><dd>{totals ? row.all.votes : '…'}</dd><span>direct and delegated</span></div>
              <div><dt>Earned</dt><dd className="cyan">{totals ? `${juke(row.all.earned)} JUKE` : '…'}</dd><span>listens and played votes</span></div>
            </dl>
          </li>
        })}</ol>
      </>}
  </section>
}
