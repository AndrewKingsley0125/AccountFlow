import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, tokenStore } from './api';
import { customerDirectoryQuery } from './queries';
import type { Role, User, VerificationIssued } from '@/types';

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (input: { fullName: string; email: string; password: string; phone?: string }) => Promise<{ user: User; verification: VerificationIssued }>;
  logout: () => void;
  setUser: (u: User) => void;
  hasRole: (...roles: Role[]) => boolean;
  isStaff: boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!tokenStore.get());
  const qc = useQueryClient();

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
    qc.clear();
  }, [qc]);

  useEffect(() => {
    if (!tokenStore.get()) return;
    api
      .get<{ user: User }>('/auth/me')
      .then((r) => setUser(r.data.user))
      .catch(() => tokenStore.clear())
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const onLogout = () => {
      setUser(null);
      qc.clear();
    };
    window.addEventListener('accountflow:logout', onLogout);
    return () => window.removeEventListener('accountflow:logout', onLogout);
  }, [qc]);

  const login = useCallback(async (email: string, password: string) => {
    const { data } = await api.post<{ token: string; user: User }>('/auth/login', { email, password });
    tokenStore.set(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (input: { fullName: string; email: string; password: string; phone?: string }) => {
    const { data } = await api.post<{ token: string; user: User; verification: VerificationIssued }>('/auth/register', input);
    tokenStore.set(data.token);
    setUser(data.user);
    return data;
  }, []);

  const isAdmin = !!user?.roles.includes('ADMIN');
  useEffect(() => {
    if (isAdmin) void qc.prefetchQuery(customerDirectoryQuery);
  }, [isAdmin, qc]);

  const value = useMemo<AuthState>(() => {
    const hasRole = (...roles: Role[]) => !!user?.roles.some((r) => roles.includes(r));
    return { user, loading, login, register, logout, setUser, hasRole, isStaff: hasRole('ADMIN', 'CREATOR') };
  }, [user, loading, login, register, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
