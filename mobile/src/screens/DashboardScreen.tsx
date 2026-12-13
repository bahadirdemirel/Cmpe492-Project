import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../auth/AuthProvider';
import { Body, Button } from '../components/UI';
import { WalletPanel } from '../components/WalletPanel';
import { PaidPlayer } from '../components/PaidPlayer';
import { confirmPayment, parsePendingPayment, purchaseTrack, PurchaseError, type PaymentStep, type PendingPayment } from '../music/purchase';
import { useTheme } from '../theme';
import type { Track } from '../types';
import { PLAY_PRICE } from '../web3/config';
import { useWallet } from '../web3/WalletProvider';
import { describeError } from '../web3/errors';

const STEP_LABELS: Record<PaymentStep, string> = {
  reserving: 'Preparing…', wallet: 'Confirm the payment in MetaMask…',
  mining: 'Waiting for the transaction…', verifying: 'Verifying payment…',
};
type Purchase = { trackId: number; step: PaymentStep | 'error'; error?: string; pending?: PendingPayment };

export function DashboardScreen() {
  const { user, logout, authedRequest } = useAuth();
  const wallet = useWallet();
  const { styles } = useTheme();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [restoringPayment, setRestoringPayment] = useState(true);
  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const [nowPlaying, setNowPlaying] = useState<{ track: Track; src: string } | null>(null);
  const purchaseLock = useRef(false);
  const pendingKey = `jukebox.pendingPayment.${user!.id}`;

  useEffect(() => {
    const controller = new AbortController();
    authedRequest<Track[]>('/tracks/', { signal: controller.signal })
      .then(data => { setTracks(data); setStatus('ready'); })
      .catch(err => {
        if (err.name === 'AbortError') return;
        setError(err.message);
        setStatus('error');
      });
    return () => controller.abort();
  }, [authedRequest, reloadKey]);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(pendingKey).then(value => {
      const pending = parsePendingPayment(value);
      if (pending && active) setPurchase({ trackId: pending.track.id, step: 'error', pending,
        error: 'A payment was submitted earlier. Retry verification before paying again.' });
    }).catch(() => { /* Fresh payments still work if no saved attempt can be read. */ })
      .finally(() => { if (active) setRestoringPayment(false); });
    return () => { active = false; };
  }, [pendingKey]);

  const done = useCallback(() => setNowPlaying(null), []);
  const savePending = useCallback(async (pending: PendingPayment) => {
    await AsyncStorage.setItem(pendingKey, JSON.stringify(pending));
  }, [pendingKey]);
  async function verify(pending: PendingPayment) {
    setPurchase({ trackId: pending.track.id, step: 'verifying' });
    try {
      const result = await confirmPayment(pending, authedRequest);
      // Removing a recovery record must never turn a successful charge into an
      // apparent payment failure or hide the stream URL we already received.
      await AsyncStorage.removeItem(pendingKey).catch(() => {});
      setPurchase(null);
      setNowPlaying({ track: pending.track, src: result.stream_url });
    } catch (err) {
      setPurchase({ trackId: pending.track.id, step: 'error', error: describeError(err), pending });
    }
  }
  async function retryVerification(pending: PendingPayment) {
    if (purchaseLock.current) return;
    purchaseLock.current = true;
    try { await verify(pending); } finally { purchaseLock.current = false; }
  }
  async function payAndPlay(track: Track) {
    if (purchaseLock.current || restoringPayment) return;
    purchaseLock.current = true;
    setNowPlaying(null);
    try {
      const pending = await purchaseTrack(track, authedRequest, wallet.payForPlay,
        step => setPurchase({ trackId: track.id, step }), savePending);
      await verify(pending);
    } catch (err) {
      const failure = err instanceof PurchaseError ? err : new PurchaseError(err, null);
      setPurchase({ trackId: track.id, step: 'error', error: describeError(failure.original), pending: failure.pending || undefined });
    } finally { purchaseLock.current = false; }
  }
  function paymentError(current: Purchase) {
    return <>
      <Body style={styles.error} accessibilityRole="alert">{current.error}</Body>
      {current.pending && <Body style={styles.link} accessibilityRole="button"
        onPress={() => { void retryVerification(current.pending!); }}>Retry verification</Body>}
    </>;
  }

  const busy = restoringPayment || (purchase !== null && purchase.step !== 'error');
  const canAfford = wallet.balance !== null && wallet.balance >= PLAY_PRICE;
  const hint = !wallet.ready ? 'Connect your wallet to play songs.'
    : !canAfford ? 'You need at least 0.001 JUKE to play a song. Claim some above.' : '';

  return <View style={styles.fill}>
    <View style={styles.topbar}>
      <Body style={styles.brand}>Jukebox</Body>
      <View style={styles.topbarUser}>
        <Body style={styles.muted}>Signed in as <Body style={styles.trackTitle}>{user!.username}</Body></Body>
        <Button onPress={() => { void logout().catch(() => {}); }}>Log out</Button>
      </View>
    </View>
    <ScrollView style={styles.fill} contentContainerStyle={styles.library}>
      <WalletPanel />
      <View style={styles.libraryHeader}>
        <Body style={styles.title} accessibilityRole="header">Music library</Body>
        {status === 'ready' && <Body style={styles.muted}>{tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}</Body>}
      </View>
      {status === 'loading' && <Body style={styles.pageStatus}>Loading tracks…</Body>}
      {status === 'error' && <View style={styles.errorBox}>
        <Body style={styles.error} accessibilityRole="alert">Could not load tracks: {error}</Body>
        <Button onPress={() => { setStatus('loading'); setReloadKey(k => k + 1); }}>Try again</Button>
      </View>}
      {status === 'ready' && tracks.length === 0 && <View style={styles.empty}>
        <Body style={styles.centered}>No tracks yet.</Body>
        <Body style={[styles.muted, styles.centered]}>Drop audio files into backend/media/music/, then run python manage.py sync_music.</Body>
      </View>}
      {purchase?.step === 'error' && !tracks.some(track => track.id === purchase.trackId) &&
        <View style={styles.errorBox}>{paymentError(purchase)}</View>}
      {status === 'ready' && tracks.length > 0 && <>
        {Boolean(hint) && <Body style={[styles.muted, styles.libraryHint]}>{hint}</Body>}
        <View style={styles.trackList}>
          {tracks.map((track, index) => {
            const playing = nowPlaying?.track.id === track.id;
            const mine = purchase?.trackId === track.id ? purchase : null;
            return <View key={track.id} style={[styles.track, index > 0 && styles.trackBorder, playing && styles.trackPlaying]}>
              <Body style={styles.trackNumber}>{index + 1}</Body>
              <View style={styles.trackInfo}>
                <Body style={styles.trackTitle}>{track.title}</Body>
                <Body style={styles.muted}>{track.artist || 'Unknown artist'}</Body>
                {mine && mine.step !== 'error' && <Body style={styles.trackStatus} accessibilityLiveRegion="polite">{STEP_LABELS[mine.step]}</Body>}
                {mine?.step === 'error' && paymentError(mine)}
              </View>
              <Button disabled={!wallet.ready || !canAfford || busy || playing}
                accessibilityLabel={`Play ${track.title} for 0.001 JukeCoin`} onPress={() => { void payAndPlay(track); }}>
                {playing ? 'Playing' : 'Play (0.001 JukeCoin)'}
              </Button>
            </View>;
          })}
        </View>
      </>}
    </ScrollView>
    {nowPlaying && <PaidPlayer key={nowPlaying.src} track={nowPlaying.track} src={nowPlaying.src} onDone={done} />}
  </View>;
}
