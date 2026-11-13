import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import type { Track } from '../types';
import { useTheme } from '../theme';
import { Body, Button } from './UI';

const formatTime = (seconds: number) => Number.isFinite(seconds)
  ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` : '0:00';

export function PaidPlayer({ track, src, onDone }: { track: Track; src: string; onDone(): void }) {
  const { styles } = useTheme();
  const source = useMemo(() => ({ uri: src }), [src]);
  const player = useAudioPlayer(source, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const [error, setError] = useState('');
  const started = useRef(false);

  const start = useCallback(async () => {
    try {
      await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false, interruptionMode: 'doNotMix' });
      player.loop = false;
      player.play();
      setError('');
    } catch { setError('The audio could not be loaded. The stream link may have expired.'); }
  }, [player]);

  useEffect(() => {
    if (status.isLoaded && !started.current) { started.current = true; void start(); }
  }, [status.isLoaded, start]);
  useEffect(() => { if (status.didJustFinish) onDone(); }, [status.didJustFinish, onDone]);
  useEffect(() => {
    if (status.error || status.playbackState === 'error') setError('The audio could not be loaded. The stream link may have expired.');
  }, [status.error, status.playbackState]);
  // useAudioPlayer releases native playback on unmount, including logout and track changes.
  const progress = status.duration > 0 ? Math.min(1, Math.max(0, status.currentTime / status.duration)) : 0;
  return <View style={styles.player}>
    <View>
      <Body style={styles.muted}>Now playing (paid, 1 play)</Body>
      <Body style={styles.trackTitle} numberOfLines={1}>{track.title}{track.artist ? ` · ${track.artist}` : ''}</Body>
    </View>
    <View style={styles.playerControls}>
      {!status.playing && status.isLoaded && !status.didJustFinish && !status.isBuffering ?
        <Button accent onPress={() => { void start(); }}>Start playback</Button> :
        <>
          <View style={styles.progress} accessibilityRole="progressbar" accessibilityLabel="Playback progress"
            accessibilityValue={{ min: 0, max: 100, now: Math.floor(progress * 100) }}>
            <View style={[styles.progressValue, { width: `${progress * 100}%` }]} />
          </View>
          <Body style={styles.playerTime}>{formatTime(status.currentTime)} / {formatTime(status.duration)}</Body>
        </>}
      <Button onPress={() => { player.pause(); onDone(); }}>Stop</Button>
    </View>
    {Boolean(error) && <Body style={styles.error} accessibilityRole="alert">{error}</Body>}
  </View>;
}
