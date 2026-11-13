export type User = { id: number; username: string; email: string; wallet_address: string | null };
export type Session = { token: string; user: User };
export type Track = { id: number; title: string; artist: string };
export type Play = { id: number; song_id: number; play_id: string };
export type Stream = { stream_url: string; expires_in: number };
export type Registration = { username: string; email: string; password: string };
