import { useEffect, useRef, useState } from 'react'
import { playableAudioUrl } from '../music/audio-source.js'
import { PlayerBar } from './PlayerBar.jsx'

/**
 * Plays one paid track once: no seeking and no replay, but it can be paused.
 * Calls onDone when the track ends or the listener goes back to the live broadcast.
 */
export function PaidPlayer({ track, src, onDone, favorite }) {
  const audioRef = useRef(null)
  const [progress, setProgress] = useState({ current: 0, duration: track.duration || 0 })
  const [playing, setPlaying] = useState(false)
  const [needsGesture, setNeedsGesture] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    // The payment flow takes a while, so the browser may no longer treat this as user-initiated.
    audioRef.current?.play().catch((err) => {
      if (err.name === 'NotAllowedError') setNeedsGesture(true)
    })
  }, [src])

  function toggle() {
    const audio = audioRef.current
    if (!audio) return
    setNeedsGesture(false)
    if (audio.paused) audio.play().catch(() => setError('Playback could not start. Press play again.'))
    else audio.pause()
  }

  return <PlayerBar mode="ondemand" title={track.title} subtitle={`${track.artist || 'Unknown artist'} · Paid listen, plays once`}
    playing={playing} onToggle={toggle} toggleLabel={playing ? 'Pause' : 'Play'}
    progress={progress.current} duration={progress.duration} favorite={favorite}
    hint={needsGesture ? 'Your listen is paid. Press play to start it.' : ''} error={error}
    extra={<button type="button" className="back-live" onClick={onDone}>Back to Live</button>}>
    <audio ref={audioRef} src={playableAudioUrl(src)} preload="auto"
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onTimeUpdate={(e) => setProgress({ current: e.currentTarget.currentTime, duration: e.currentTarget.duration })}
      onLoadedMetadata={(e) => setProgress({ current: 0, duration: e.currentTarget.duration })}
      onEnded={onDone}
      onError={() => setError('The audio could not be loaded. The stream link may have expired.')} />
  </PlayerBar>
}
