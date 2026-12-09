import type { PaymentFrequency, WalletNetwork } from '@/types';

const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const dateUtcFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const dateTimeFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const shortFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

export const formatDate = (d?: string | Date | null) => (d ? dateFmt.format(new Date(d)) : '—');
/** For date-only values stored at UTC midnight (payment dates). */
export const formatDay = (d?: string | Date | null) => (d ? dateUtcFmt.format(new Date(d)) : '—');
export const formatDateTime = (d?: string | Date | null) => (d ? dateTimeFmt.format(new Date(d)) : '—');
export const formatShort = (d?: string | Date | null) => (d ? shortFmt.format(new Date(d)) : '—');

export function timeAgo(d: string | Date) {
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(d);
}

export const daysSince = (d: string | Date) => Math.floor((Date.now() - new Date(d).getTime()) / 86_400_000);

export function formatPhone(p?: string | null) {
  if (!p) return '—';
  const m = p.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  if (m) return `+1 (${m[1]}) ${m[2]}-${m[3]}`;
  return p;
}

export function money(amount: string | number | null | undefined, currency = 'USD') {
  if (amount == null) return '—';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(Number(amount));
}

export const maskAddress = (a: string) => (a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

export const initials = (name?: string | null) =>
  (name ?? '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');

export const FREQUENCY_LABEL: Record<PaymentFrequency, string> = {
  WEEKLY: 'Every Week',
  BIWEEKLY: 'Every 2 Weeks',
  SEMI_MONTHLY: 'Twice a Month',
  MONTHLY: 'Monthly',
};

export const NETWORK_LABEL: Record<WalletNetwork, string> = {
  ETHEREUM: 'Ethereum',
  POLYGON: 'Polygon',
  BASE: 'Base',
  BITCOIN: 'Bitcoin',
  SOLANA: 'Solana',
};

export const todayISO = () => new Date().toISOString().slice(0, 10);

/** ABA routing number checksum. */
export function isValidRouting(rn: string) {
  if (!/^\d{9}$/.test(rn)) return false;
  const d = rn.split('').map(Number);
  return (3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8])) % 10 === 0;
}

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());
