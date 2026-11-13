import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import * as SecureStore from 'expo-secure-store';
import { ApiError, apiRequest, type RequestOptions } from '../api/client';
import type { Registration, Session, User } from '../types';

const TOKEN_KEY = 'jukebox.authToken';
type Auth = {
  user: User | null;
  restoring: boolean;
  login(username: string, password: string): Promise<void>;
  register(fields: Registration): Promise<void>;
  logout(): Promise<void>;
  authedRequest<T>(path: string, options?: RequestOptions): Promise<T>;
};
const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [restoring, setRestoring] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    async function restore() {
      try {
        const saved = await SecureStore.getItemAsync(TOKEN_KEY);
        if (!saved || !active) return;
        const me = await apiRequest<User>('/auth/me/', { token: saved, signal: controller.signal });
        if (active) { setToken(saved); setUser(me); }
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) await SecureStore.deleteItemAsync(TOKEN_KEY);
      } finally {
        if (active) setRestoring(false);
      }
    }
    void restore();
    return () => { active = false; controller.abort(); };
  }, []);

  const startSession = useCallback(async ({ token: next, user: me }: Session) => {
    await SecureStore.setItemAsync(TOKEN_KEY, next);
    setToken(next);
    setUser(me);
  }, []);
  const endSession = useCallback(async () => {
    setToken(null);
    setUser(null);
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  }, []);
  const login = useCallback(async (username: string, password: string) => {
    await startSession(await apiRequest<Session>('/auth/login/', { method: 'POST', body: { username, password } }));
  }, [startSession]);
  const register = useCallback(async (fields: Registration) => {
    await startSession(await apiRequest<Session>('/auth/register/', { method: 'POST', body: fields }));
  }, [startSession]);
  const logout = useCallback(async () => {
    const current = token;
    try { await endSession(); } finally {
      try { await apiRequest('/auth/logout/', { method: 'POST', token: current }); } catch { /* Local session is already gone. */ }
    }
  }, [token, endSession]);
  const authedRequest = useCallback(async <T,>(path: string, options: RequestOptions = {}): Promise<T> => {
    try {
      return await apiRequest<T>(path, { ...options, token });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await endSession();
      throw error;
    }
  }, [token, endSession]);
  const value = useMemo(() => ({ user, restoring, login, register, logout, authedRequest }),
    [user, restoring, login, register, logout, authedRequest]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used inside AuthProvider');
  return auth;
}
