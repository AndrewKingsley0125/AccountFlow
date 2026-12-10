import type { DocumentStatus, DocumentType, OrderStatus, PaymentFrequency, WalletNetwork } from '@prisma/client';

export const ROLES = { ADMIN: 'ADMIN', CREATOR: 'CREATOR', CUSTOMER: 'CUSTOMER' } as const;
export type RoleName = (typeof ROLES)[keyof typeof ROLES];
export const STAFF_ROLES: RoleName[] = ['ADMIN', 'CREATOR'];

/** Allowed Kanban transitions. Completed is final. "Under Review" is retired from the workflow
 *  (kept only so historical records still resolve); live orders go New → In Progress directly. */
export const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  NEW: ['IN_PROGRESS', 'ON_HOLD', 'REJECTED'],
  IN_PROGRESS: ['NEW', 'COMPLETED', 'ON_HOLD', 'REJECTED'],
  ON_HOLD: ['NEW', 'IN_PROGRESS', 'REJECTED'],
  REJECTED: ['NEW', 'IN_PROGRESS', 'ON_HOLD'],
  COMPLETED: [],
  // Legacy: lets any pre-existing Under Review order be moved out; nothing transitions INTO it.
  UNDER_REVIEW: ['NEW', 'IN_PROGRESS', 'ON_HOLD', 'REJECTED'],
};

export const STATUS_LABEL: Record<OrderStatus, string> = {
  NEW: 'New',
  UNDER_REVIEW: 'Under Review',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
  ON_HOLD: 'On Hold',
  REJECTED: 'Rejected',
};

export type DocumentSummary = 'MISSING' | 'PARTIAL' | 'UPLOADED' | 'VERIFIED' | 'REJECTED';

export function summarizeDocuments(docs: { type: DocumentType; status: DocumentStatus }[], requiresSsn = false): DocumentSummary {
  if (!docs.length) return 'MISSING';
  if (docs.some((d) => d.status === 'REJECTED')) return 'REJECTED';
  const required: DocumentType[] = ['DL_FRONT', 'DL_BACK'];
  if (requiresSsn) required.push('SSN_COPY');
  if (!required.every((type) => docs.some((d) => d.type === type))) return 'PARTIAL';
  if (docs.every((d) => d.status === 'VERIFIED')) return 'VERIFIED';
  return 'UPLOADED';
}

/** ABA routing number checksum (3-7-1 weighting). */
export function isValidRoutingNumber(rn: string): boolean {
  if (!/^\d{9}$/.test(rn)) return false;
  const d = rn.split('').map(Number);
  const sum = 3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8]);
  return sum % 10 === 0;
}

/** Normalise a phone number to E.164-like "+<digits>". Returns null when invalid. */
export function normalizePhone(input: string): string | null {
  const trimmed = input.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  if (!trimmed.startsWith('+') && digits.length === 10) return `+1${digits}`; // assume US/CA
  return `+${digits}`;
}

const WALLET_PATTERNS: Record<WalletNetwork, RegExp> = {
  ETHEREUM: /^0x[a-fA-F0-9]{40}$/,
  POLYGON: /^0x[a-fA-F0-9]{40}$/,
  BASE: /^0x[a-fA-F0-9]{40}$/,
  BITCOIN: /^(bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/,
  SOLANA: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/,
};
export const isValidWalletAddress = (network: WalletNetwork, address: string) => WALLET_PATTERNS[network].test(address);

/** Looks like a private key or seed phrase – rejected outright. */
export function looksLikeSecret(value: string): boolean {
  const v = value.trim();
  if (/^(0x)?[a-fA-F0-9]{64}$/.test(v)) return true; // raw private key
  if (v.split(/\s+/).length >= 12) return true; // mnemonic
  return false;
}

const DAY = 86_400_000;
const addMonthsUTC = (d: Date, n: number) => {
  const r = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const lastDay = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(d.getUTCDate(), lastDay));
  return r;
};

/** The k-th (0-based) payment date for a schedule. */
export function paymentDateAt(first: Date, frequency: PaymentFrequency, k: number): Date {
  switch (frequency) {
    case 'WEEKLY':
      return new Date(first.getTime() + k * 7 * DAY);
    case 'BIWEEKLY':
      return new Date(first.getTime() + k * 14 * DAY);
    case 'MONTHLY':
      return addMonthsUTC(first, k);
    case 'SEMI_MONTHLY': {
      const base = addMonthsUTC(first, Math.floor(k / 2));
      return k % 2 === 0 ? base : new Date(base.getTime() + 15 * DAY);
    }
  }
}

/** Next payment date on or after `from` (UTC date). */
export function nextPaymentDate(first: Date, frequency: PaymentFrequency, from = new Date()): Date {
  const today = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  for (let k = 0; k < 2000; k++) {
    const d = paymentDateAt(first, frequency, k);
    if (d.getTime() >= today) return d;
  }
  return paymentDateAt(first, frequency, 2000);
}

export const toDateOnly = (s: string) => new Date(`${s}T00:00:00.000Z`);

const paymentCalendar = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function paymentToday(now = new Date()): Date {
  const { year, month, day } = Object.fromEntries(paymentCalendar.formatToParts(now).map(({ type, value }) => [type, value]));
  return toDateOnly(`${year}-${month}-${day}`);
}
