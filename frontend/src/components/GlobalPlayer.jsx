import { useCallback, useEffect, useRef, useState } from 'react'
import { playableAudioUrl } from '../music/audio-source.js'

const formatTime = value => `${Math.floor(Math.max(0, value) / 60)}:${String(Math.floor(Math.max(0, value) % 60)).padStart(2, '0')}`

export function GlobalPlayer({ broadcast, refresh, label = 'GLOBAL JUKEBOX' }) {
  const audioRef = useRef(null)
  const snapshot = useRef(broadcast)
  useEffect(() => { snapshot.current = broadcast }, [broadcast])
  const joinedRef = useRef(false)
  const [joined, setJoined] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(0)
  const entryId = broadcast?.current?.id

  const synchronize = useCallback((force = false) => {
    const data = snapshot.current
    const audio = audioRef.current
    if (!audio || !data?.current || !Number.isFinite(audio.duration)) return
    const now = data.serverEpoch + (performance.now() - data.receivedAt)
    const expected = Math.max(0, Math.min(audio.duration - 0.05, (now - Date.parse(data.current.starts_at)) / 1000))
    if (force || Math.abs(audio.currentTime - expected) > 1.5) audio.currentTime = expected
    setProgress(expected)
  }, [])

  useEffect(() => {
    const audio = audioRef.current
    const current = snapshot.current?.current
    if (!audio) return
    if (!current) { audio.pause(); audio.removeAttribute('src'); audio.load(); return }
    audio.src = playableAudioUrl(current.stream_url)
    audio.load()
    if (joinedRef.current) audio.play().catch(() => setError('Click Join live to resume audio.'))
  }, [entryId])

  useEffect(() => {
    const interval = setInterval(synchronize, 1000)
    return () => clearInterval(interval)
  }, [synchronize])

  async function join() {
    const audio = audioRef.current
    if (!audio || !snapshot.current?.current) return
    setError('')
    joinedRef.current = true
    setJoined(true)
    if (audio.error) { audio.src = playableAudioUrl(snapshot.current.current.stream_url); audio.load() }
    synchronize(true)
    try { await audio.play() } catch { setError('Playback could not start. Check the connection and try Join live again.') }
  }
  function leave() {
    joinedRef.current = false
    setJoined(false)
    audioRef.current?.pause()
  }
  const current = broadcast?.current
  return <footer className="player global-player">
    <div className="track-info">
      <span className="live-label">● {label}</span>
      <strong>{current ? current.song.title : 'Waiting for playable music'}</strong>
      {current && <span className="muted">{current.song.artist || 'Unknown artist'} · Round #{current.round} · {current.source === 'voted' ? 'Community vote' : 'Rotation line'}</span>}
    </div>
    <div className="player-controls">
      <progress value={progress} max={current?.song.duration || 1} aria-label="Live playback progress" />
      <span className="player-time muted">{formatTime(progress)} / {formatTime(current?.song.duration || 0)}</span>
      <button className="button accent" disabled={!current} onClick={join}>{joined ? 'Rejoin live' : 'Join live'}</button>
      {joined && <button className="button" onClick={leave}>Stop listening</button>}
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
    <audio ref={audioRef} preload="metadata" onLoadedMetadata={() => { setError(''); synchronize(true) }}
      onTimeUpdate={event => setProgress(event.currentTarget.currentTime)}
      onEnded={() => { void refresh() }} onError={() => setError('Audio unavailable. Refresh the broadcast and rejoin.')} />
  </footer>
}
