import { useCallback, useEffect, useRef, useState } from 'react'
import { playableAudioUrl } from '../music/audio-source.js'
import { PlayerBar } from './PlayerBar.jsx'

export function GlobalPlayer({ broadcast, refresh, favorite, label = '', nameOf = null }) {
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
    if (joinedRef.current) audio.play().catch(() => setError('Press play to resume the live broadcast.'))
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
    try { await audio.play() } catch { setError('Playback could not start. Check the connection and press play again.') }
  }
  // Pausing only mutes this browser: the broadcast and the round clock keep running.
  function leave() {
    joinedRef.current = false
    setJoined(false)
    audioRef.current?.pause()
  }
  const current = broadcast?.current, golden = current?.golden
  const source = golden ? `Golden Vote${nameOf ? ` by ${nameOf(golden.voter)}` : ''}` : current?.source === 'voted' ? 'Community vote' : 'Rotation line'
  return <PlayerBar mode="live" title={current ? current.song.title : 'Waiting for playable music'} golden={Boolean(golden)}
    subtitle={current ? `${label ? `${label} · ` : ''}${current.song.artist || 'Unknown artist'}${label ? ` · Round #${current.round}` : ''} · ${source}` : label ? 'The room is paused, closed or waiting to start.' : 'The broadcast starts once the library has enough songs.'}
    playing={joined} onToggle={joined ? leave : join} toggleDisabled={!current}
    toggleLabel={joined ? 'Pause the live broadcast' : 'Join the live broadcast'}
    progress={progress} duration={current?.song.duration || 0} favorite={current ? favorite : null}
    hint={current && !joined ? 'Press play to join the live broadcast. Listening live is free.' : ''} error={error}>
    <audio ref={audioRef} preload="metadata" onLoadedMetadata={() => { setError(''); synchronize(true) }}
      onTimeUpdate={event => setProgress(event.currentTarget.currentTime)}
      onEnded={() => { void refresh() }} onError={() => { if (snapshot.current?.current) setError('Audio unavailable. Refresh the page and press play again.') }} />
  </PlayerBar>
}
