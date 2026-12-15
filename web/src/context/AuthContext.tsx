import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import { clearCartelWarSessionCache } from '../lib/cw';
import { signInWithGoogle } from '../lib/firebase';
import type { AuthUser } from '../lib/types';

interface AuthContextValue {
  user: AuthUser | null;
  ready: boolean;
  csrfReady: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  loginWithGoogle: () => Promise<AuthUser>;
  register: (input: {
    email: string;
    password: string;
    displayName: string;
    studioName?: string;
    website?: string;
  }) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  becomeDeveloper: (input: { studioName: string; website?: string }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);
  const [csrfReady, setCsrfReady] = useState(false);

  const loadMe = useCallback(async () => {
    try {
      const data = await api.get<{ user: AuthUser | null; csrfToken?: string }>('/auth/me');
      setUser(data.user);
      setCsrfReady(Boolean(data.csrfToken) || !data.user);
    } catch {
      setUser(null);
      setCsrfReady(true);
    }
  }, []);

  useEffect(() => {
    clearCartelWarSessionCache();
  }, [user?.id]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await loadMe();
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadMe]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await api.post<{ user: AuthUser; csrfToken: string }>('/auth/login', { email, password });
    setUser(data.user);
    setCsrfReady(true);
    return data.user;
  }, []);

  const loginWithGoogle = useCallback(async () => {
    const idToken = await signInWithGoogle();
    const data = await api.post<{ user: AuthUser; csrfToken: string }>('/auth/google', { idToken });
    setUser(data.user);
    setCsrfReady(true);
    return data.user;
  }, []);

  const register = useCallback(
    async (input: { email: string; password: string; displayName: string; studioName?: string; website?: string }) => {
      const data = await api.post<{ user: AuthUser; csrfToken: string }>('/auth/register', input);
      setUser(data.user);
      setCsrfReady(true);
      return data.user;
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setUser(null);
    }
  }, []);

  const becomeDeveloper = useCallback(
    async (input: { studioName: string; website?: string }) => {
      await api.post('/auth/become-developer', input);
      await loadMe();
    },
    [loadMe],
  );

  const value = useMemo<AuthContextValue>(
    () => ({ user, ready, csrfReady, login, loginWithGoogle, register, logout, refresh: loadMe, becomeDeveloper }),
    [user, ready, csrfReady, login, loginWithGoogle, register, logout, loadMe, becomeDeveloper],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

export function hasRole(user: AuthUser | null, ...roles: string[]): boolean {
  if (!user) return false;
  return roles.some((role) => user.roles.includes(role));
}
