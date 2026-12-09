import axios from 'axios';

const TOKEN_KEY = 'accountflow.token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL ?? '/api', timeout: 30_000 });

api.interceptors.request.use((cfg) => {
  const t = tokenStore.get();
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (axios.isAxiosError(err) && err.response?.status === 401 && tokenStore.get() && !err.config?.url?.includes('/auth/login')) {
      tokenStore.clear();
      window.dispatchEvent(new Event('accountflow:logout'));
    }
    return Promise.reject(err);
  },
);

interface ApiErrorBody {
  error?: { message?: string; details?: { fields?: Record<string, string[] | undefined> } };
}

export function errorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (axios.isAxiosError(err)) {
    const body = err.response?.data as ApiErrorBody | undefined;
    if (body?.error?.message) return body.error.message;
    if (err.code === 'ERR_NETWORK') return 'Cannot reach the server. Is the API running?';
    if (err.code === 'ECONNABORTED') return 'The request timed out. Please try again.';
    return err.message || fallback;
  }
  return err instanceof Error ? err.message : fallback;
}

export function fieldErrors(err: unknown): Record<string, string> {
  if (!axios.isAxiosError(err)) return {};
  const fields = (err.response?.data as ApiErrorBody | undefined)?.error?.details?.fields ?? {};
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v?.[0] ?? 'Invalid value']));
}

export const unwrap = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);
