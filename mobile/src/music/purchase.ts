import type { RequestOptions } from '../api/client.ts';
import type { Play, Stream, Track } from '../types.ts';

export type Request = <T>(path: string, options?: RequestOptions) => Promise<T>;
export type PendingPayment = { track: Track; playId: number; txHash: string };
export type PaymentStep = 'reserving' | 'wallet' | 'mining' | 'verifying';
export type Pay = (songId: number, playId: string, submitted: (hash: string) => Promise<void>) => Promise<string>;

export class PurchaseError extends Error {
  original: unknown;
  pending: PendingPayment | null;
  constructor(original: unknown, pending: PendingPayment | null) {
    super(original instanceof Error ? original.message : 'Payment failed.');
    this.name = 'PurchaseError';
    this.original = original;
    this.pending = pending;
  }
}

// Keep the hash as soon as the wallet broadcasts. A mining timeout or app switch
// must offer verification of that payment rather than charge the user again.
export async function purchaseTrack(track: Track, request: Request, pay: Pay,
  onStep: (step: PaymentStep) => void, savePending: (pending: PendingPayment) => Promise<void>) {
  let pending: PendingPayment | null = null;
  try {
    onStep('reserving');
    const play = await request<Play>(`/tracks/${track.id}/plays/`, { method: 'POST' });
    onStep('wallet');
    const txHash = await pay(play.song_id, play.play_id, async hash => {
      pending = { track, playId: play.id, txHash: hash };
      onStep('mining');
      await savePending(pending);
    });
    pending = { track, playId: play.id, txHash };
    return pending;
  } catch (error) {
    throw new PurchaseError(error, pending);
  }
}

export async function confirmPayment(pending: PendingPayment, request: Request): Promise<Stream> {
  return request<Stream>(`/plays/${pending.playId}/confirm/`, { method: 'POST', body: { tx_hash: pending.txHash } });
}

export function parsePendingPayment(value: string | null): PendingPayment | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as PendingPayment;
    if (!parsed || !Number.isInteger(parsed.playId) || parsed.playId <= 0 ||
      !/^0x[0-9a-fA-F]{64}$/.test(parsed.txHash) || !parsed.track ||
      !Number.isInteger(parsed.track.id) || typeof parsed.track.title !== 'string' || typeof parsed.track.artist !== 'string') return null;
    return parsed;
  } catch { return null; }
}
