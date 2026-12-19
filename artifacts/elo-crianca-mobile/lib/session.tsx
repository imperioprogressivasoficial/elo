import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import {
  getCurrentUser,
  login as loginRequest,
  logout as logoutRequest,
  register as registerRequest,
  setAuthTokenGetter,
  type LoginInput,
  type RegisterInput,
  type User,
} from '@workspace/api-client-react';
import { clearReminderNotifications } from '@/lib/reminderNotifications';

const TOKEN_KEY = 'elo.session.token';
let currentToken: string | null = null;

setAuthTokenGetter(() => currentToken);

type SessionContextValue = {
  booting: boolean;
  token: string | null;
  user: User | null;
  login: (data: LoginInput) => Promise<void>;
  register: (data: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: (user: User) => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

async function persistToken(token: string | null) {
  currentToken = token;
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') return;
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
    return;
  }
  if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

async function readStoredToken() {
  if (Platform.OS === 'web') {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(TOKEN_KEY);
  }
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [booting, setBooting] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const stored = await readStoredToken();
      currentToken = stored;
      if (!stored) {
        if (active) setBooting(false);
        return;
      }
      try {
        const restoredUser = await getCurrentUser();
        if (!active) return;
        setToken(stored);
        setUser(restoredUser);
      } catch {
        await persistToken(null);
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const applySession = useCallback(async (nextToken: string, nextUser: User) => {
    await persistToken(nextToken);
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const login = useCallback(async (data: LoginInput) => {
    const session = await loginRequest(data);
    await applySession(session.token, session.user);
  }, [applySession]);

  const register = useCallback(async (data: RegisterInput) => {
    const session = await registerRequest(data);
    await applySession(session.token, session.user);
  }, [applySession]);

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } finally {
      try {
        await clearReminderNotifications();
      } catch {
        // Logout must still clear the authenticated session if native cleanup is unavailable.
      }
      await persistToken(null);
      setToken(null);
      setUser(null);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const nextUser = await getCurrentUser();
    setUser(nextUser);
  }, []);

  const value = useMemo<SessionContextValue>(() => ({
    booting, token, user, login, register, logout, refreshUser, setUser,
  }), [booting, token, user, login, register, logout, refreshUser]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession precisa estar dentro de SessionProvider');
  return value;
}

export function getSessionToken() {
  return currentToken;
}