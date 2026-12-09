import type { DocumentSummary, OrderStatus, TransactionStatus } from '@/types';

export type Tone = 'slate' | 'amber' | 'blue' | 'green' | 'red' | 'violet' | 'emerald' | 'rose' | 'cyan';

export const STATUS_META: Record<OrderStatus, { label: string; short: string; tone: Tone }> = {
  NEW: { label: 'New', short: 'New', tone: 'slate' },
  UNDER_REVIEW: { label: 'Under Review', short: 'Review', tone: 'amber' },
  IN_PROGRESS: { label: 'In Progress', short: 'In Progress', tone: 'blue' },
  COMPLETED: { label: 'Completed', short: 'Completed', tone: 'green' },
  ON_HOLD: { label: 'On Hold', short: 'On Hold', tone: 'red' },
  REJECTED: { label: 'Rejected', short: 'Rejected', tone: 'red' },
};

export type ColumnId = 'NEW' | 'IN_PROGRESS' | 'COMPLETED' | 'HOLD';

export const COLUMNS: { id: ColumnId; title: string; statuses: OrderStatus[]; tone: Tone }[] = [
  { id: 'NEW', title: 'New Orders', statuses: ['NEW'], tone: 'slate' },
  { id: 'IN_PROGRESS', title: 'In Progress', statuses: ['IN_PROGRESS'], tone: 'blue' },
  { id: 'COMPLETED', title: 'Completed', statuses: ['COMPLETED'], tone: 'green' },
  { id: 'HOLD', title: 'Rejected / On Hold', statuses: ['ON_HOLD', 'REJECTED'], tone: 'red' },
];

// Any legacy "Under Review" order falls into the New column.
export const columnOf = (s: OrderStatus): ColumnId =>
  s === 'ON_HOLD' || s === 'REJECTED' ? 'HOLD' : s === 'UNDER_REVIEW' ? 'NEW' : (s as ColumnId);

/** Mirrors the server's transition rules for instant UI feedback. */
export const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  NEW: ['IN_PROGRESS', 'ON_HOLD', 'REJECTED'],
  IN_PROGRESS: ['NEW', 'COMPLETED', 'ON_HOLD', 'REJECTED'],
  ON_HOLD: ['NEW', 'IN_PROGRESS', 'REJECTED'],
  REJECTED: ['NEW', 'IN_PROGRESS', 'ON_HOLD'],
  COMPLETED: [],
  UNDER_REVIEW: ['NEW', 'IN_PROGRESS', 'ON_HOLD', 'REJECTED'], // legacy only
};

export const canMove = (from: OrderStatus, col: ColumnId) =>
  col === 'HOLD' ? TRANSITIONS[from].some((s) => s === 'ON_HOLD' || s === 'REJECTED') : TRANSITIONS[from].includes(col);

export const TONE: Record<Tone, { badge: string; header: string; count: string; dot: string; soft: string; text: string }> = {
  slate: { badge: 'bg-slate-100 text-slate-700 ring-slate-200', header: 'bg-slate-100/80', count: 'bg-slate-200 text-slate-700', dot: 'bg-slate-400', soft: 'bg-slate-50', text: 'text-slate-700' },
  amber: { badge: 'bg-amber-50 text-amber-700 ring-amber-200', header: 'bg-amber-50', count: 'bg-amber-200/70 text-amber-800', dot: 'bg-amber-500', soft: 'bg-amber-50', text: 'text-amber-700' },
  blue: { badge: 'bg-brand-50 text-brand-700 ring-brand-200', header: 'bg-brand-50', count: 'bg-brand-200/70 text-brand-800', dot: 'bg-brand-500', soft: 'bg-brand-50', text: 'text-brand-700' },
  green: { badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200', header: 'bg-emerald-50', count: 'bg-emerald-200/70 text-emerald-800', dot: 'bg-emerald-500', soft: 'bg-emerald-50', text: 'text-emerald-700' },
  red: { badge: 'bg-rose-50 text-rose-700 ring-rose-200', header: 'bg-rose-50', count: 'bg-rose-200/70 text-rose-800', dot: 'bg-rose-500', soft: 'bg-rose-50', text: 'text-rose-700' },
  violet: { badge: 'bg-violet-50 text-violet-700 ring-violet-200', header: 'bg-violet-50', count: 'bg-violet-200 text-violet-800', dot: 'bg-violet-500', soft: 'bg-violet-50', text: 'text-violet-700' },
  emerald: { badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200', header: 'bg-emerald-50', count: 'bg-emerald-200 text-emerald-800', dot: 'bg-emerald-500', soft: 'bg-emerald-50', text: 'text-emerald-700' },
  rose: { badge: 'bg-rose-50 text-rose-700 ring-rose-200', header: 'bg-rose-50', count: 'bg-rose-200 text-rose-800', dot: 'bg-rose-500', soft: 'bg-rose-50', text: 'text-rose-700' },
  cyan: { badge: 'bg-cyan-50 text-cyan-700 ring-cyan-200', header: 'bg-cyan-50', count: 'bg-cyan-200 text-cyan-800', dot: 'bg-cyan-500', soft: 'bg-cyan-50', text: 'text-cyan-700' },
};

export const DOC_META: Record<DocumentSummary, { label: string; tone: 'ok' | 'info' | 'warn' | 'bad' }> = {
  VERIFIED: { label: 'Docs verified', tone: 'ok' },
  UPLOADED: { label: 'Docs uploaded', tone: 'info' },
  PARTIAL: { label: 'Docs incomplete', tone: 'warn' },
  MISSING: { label: 'Docs missing', tone: 'warn' },
  REJECTED: { label: 'Docs rejected', tone: 'bad' },
};

export const TXN_TONE: Record<TransactionStatus, Tone> = {
  PENDING: 'amber',
  AUTHORIZED: 'blue',
  COMPLETED: 'green',
  FAILED: 'red',
  CANCELLED: 'slate',
};

/** Customer-facing steps. */
export const CUSTOMER_STEPS: { status: OrderStatus; label: string; hint: string }[] = [
  { status: 'NEW', label: 'Submitted', hint: 'We received your application' },
  { status: 'IN_PROGRESS', label: 'In Progress', hint: 'Account is being created' },
  { status: 'COMPLETED', label: 'Completed', hint: 'Your bank account is ready' },
];
