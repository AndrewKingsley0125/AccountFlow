import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { toast } from 'sonner';
import {
  AlertTriangle,
  BadgeCheck,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Eye,
  EyeOff,
  FileText,
  IdCard,
  Inbox,
  ListChecks,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Trash2,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAssignees, useOrderDetail } from '@/lib/queries';
import { COLUMNS, STATUS_META, TRANSITIONS, columnOf, type ColumnId } from '@/lib/status';
import { formatDate, formatDateTime, formatPhone, timeAgo } from '@/lib/format';
import { Avatar, Badge, Button, CopyButton, Field, IconButton, InfoItem, Modal, SectionTitle, Skeleton, StatusBadge, Tabs } from '@/components/ui';
import { DocumentThumb, DocumentViewer } from '@/components/DocumentImage';
import { DeleteRecordDialog } from '@/components/DeleteRecordDialog';
import type { ActivityEntry, DocumentMeta, OrderDetail, OrderRef, OrderStatus } from '@/types';
import { AccountSetupTab } from './AccountSetupTab';

type TabId = 'overview' | 'account' | 'activity';

// ── Processing stepper ──────────────────────────────────────────
const STEPS: { status: OrderStatus; label: string }[] = [
  { status: 'NEW', label: 'Submitted' },
  { status: 'IN_PROGRESS', label: 'In Progress' },
  { status: 'COMPLETED', label: 'Completed' },
];

function ProcessingStepper({ order }: { order: OrderDetail }) {
  const halted = order.status === 'ON_HOLD' || order.status === 'REJECTED';
  // For halted orders, show progress up to the last regular step reached.
  const reached = halted
    ? Math.max(0, ...order.history.map((h) => STEPS.findIndex((s) => s.status === h.toStatus)).filter((i) => i >= 0))
    : STEPS.findIndex((s) => s.status === order.status);
  return (
    <div>
      <div className="flex items-start">
        {STEPS.map((s, i) => {
          const done = i < reached || (i === reached && order.status === 'COMPLETED');
          const current = i === reached && !done;
          return (
            <Fragment key={s.status}>
              <div className="flex w-16 shrink-0 flex-col items-center text-center">
                <span
                  className={clsx(
                    'flex h-7 w-7 items-center justify-center rounded-full border-2',
                    done && 'border-emerald-500 bg-emerald-500 text-white',
                    current && !halted && 'border-brand-600 bg-white text-brand-600',
                    current && halted && 'border-rose-500 bg-white text-rose-500',
                    !done && !current && 'border-slate-300 bg-white',
                  )}
                >
                  {done ? <Check className="h-4 w-4" strokeWidth={3} /> : current ? halted ? <AlertTriangle className="h-3.5 w-3.5" /> : <CircleDot className="h-4 w-4" /> : null}
                </span>
                <span className={clsx('mt-2 text-[12px] leading-tight', done ? 'text-emerald-700' : current ? (halted ? 'font-medium text-rose-600' : 'font-medium text-brand-700') : 'text-slate-500')}>{s.label}</span>
              </div>
              {i < STEPS.length - 1 && <div className={clsx('mt-3.5 h-0.5 flex-1 rounded', i < reached ? 'bg-emerald-500' : i === reached && !halted && !done ? 'bg-gradient-to-r from-brand-500 to-slate-200' : 'bg-slate-200')} />}
            </Fragment>
          );
        })}
      </div>
      {halted && (
        <div className="mt-4 flex gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-[13px] text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong>{STATUS_META[order.status].label}:</strong> {order.holdReason}
          </span>
        </div>
      )}
    </div>
  );
}

// ── Collapsible section ─────────────────────────────────────────
function Collapsible({ title, icon, children, defaultOpen = true }: { title: string; icon: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-t border-slate-100 pt-5">
      <button className="mb-4 flex w-full items-center justify-between" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
          <span className="text-slate-500">{icon}</span>
          {title}
        </span>
        <ChevronDown className={clsx('h-4 w-4 text-slate-400 transition', !open && '-rotate-90')} />
      </button>
      {open && children}
    </section>
  );
}

// ── Document review ─────────────────────────────────────────────
function LicenseSection({ order }: { order: OrderDetail }) {
  const qc = useQueryClient();
  const [viewing, setViewing] = useState<DocumentMeta | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = order.status === 'COMPLETED';
  const hasSsn = order.customerId === null || order.documents.some((doc) => doc.type === 'SSN_COPY');
  const types = hasSsn ? ['DL_FRONT', 'DL_BACK', 'SSN_COPY'] as const : ['DL_FRONT', 'DL_BACK'] as const;
  const docs = types.map((type) => ({ type, doc: order.documents.find((d) => d.type === type) }));

  async function review(doc: DocumentMeta, status: 'VERIFIED' | 'REJECTED') {
    setBusy(true);
    try {
      await api.patch(`/admin/documents/${doc.id}`, { status, reason: status === 'REJECTED' ? reason : undefined });
      toast.success(status === 'VERIFIED' ? 'Document verified' : 'Document rejected');
      setViewing(null);
      setRejecting(false);
      setReason('');
      void qc.invalidateQueries({ queryKey: ['admin-order', order.id] });
      void qc.invalidateQueries({ queryKey: ['admin-orders'] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-4">
        {docs.map(({ type, doc }) => (
          <div key={type}>
            {doc ? (
              <DocumentThumb id={doc.id} version={doc.updatedAt} alt={DOC_LABEL[type]} onClick={() => setViewing(doc)} />
            ) : (
              <div className="flex aspect-[8/5] items-center justify-center rounded-lg border border-dashed border-slate-300 text-[12px] text-slate-400">Not uploaded</div>
            )}
            <div className="mt-2 flex items-center justify-between gap-1">
              <span className="text-[12px] text-slate-500">{DOC_LABEL[type]}</span>
              {doc && <Badge tone={doc.status === 'VERIFIED' ? 'green' : doc.status === 'REJECTED' ? 'red' : 'slate'}>{doc.status === 'UPLOADED' ? 'Pending review' : doc.status.toLowerCase()}</Badge>}
            </div>
            {doc?.rejectionReason && <p className="mt-1 text-[12px] text-rose-600">{doc.rejectionReason}</p>}
          </div>
        ))}
      </div>
      <DocumentViewer
        open={!!viewing}
        onClose={() => {
          setViewing(null);
          setRejecting(false);
        }}
        id={viewing?.id ?? null}
        version={viewing?.updatedAt}
        title={viewing ? DOC_LABEL[viewing.type] + ' · ' + order.orderNumber : order.orderNumber}
        downloadName={viewing ? order.orderNumber + '-' + viewing.type.toLowerCase() + '.' +
          (viewing.mimeType === 'image/png' ? 'png' : viewing.mimeType === 'image/webp' ? 'webp' : 'jpg') : undefined}
        actions={
          viewing && !locked ? (
            rejecting ? (
              <div className="flex w-full flex-wrap items-center gap-2">
                <input className="input h-9 min-w-[220px] flex-1" placeholder="Reason for rejection" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
                <Button variant="secondary" onClick={() => setRejecting(false)}>
                  Back
                </Button>
                <Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={() => review(viewing, 'REJECTED')}>
                  Reject document
                </Button>
              </div>
            ) : (
              <>
                <Button variant="secondary" onClick={() => setRejecting(true)}>
                  Reject
                </Button>
                <Button variant="success" icon={<BadgeCheck className="h-4 w-4" />} loading={busy} disabled={viewing.status === 'VERIFIED'} onClick={() => review(viewing, 'VERIFIED')}>
                  {viewing.status === 'VERIFIED' ? 'Verified' : 'Mark verified'}
                </Button>
              </>
            )
          ) : undefined
        }
      />
    </>
  );
}

// ── Activity ────────────────────────────────────────────────────
const DOC_LABEL = { DL_FRONT: 'Driver’s license front', DL_BACK: 'Driver’s license back', SSN_COPY: 'SSN document copy' };
function describe(a: ActivityEntry, order: OrderDetail, staffName: (id: number) => string | undefined): { text: React.ReactNode; tone: string } {
  const m = (a.metadata ?? {}) as Record<string, string | null | undefined | string[]>;
  const st = (s?: unknown) => (typeof s === 'string' && s in STATUS_META ? STATUS_META[s as OrderStatus].label : String(s));
  switch (a.action) {
    case 'order.created':
      return { text: `Order submitted via ${m.source ?? 'portal'}`, tone: 'bg-slate-400' };
    case 'order.status_changed':
      return { text: <>Moved from <b>{st(m.from)}</b> to <b>{st(m.to)}</b>{m.reason ? <> — “{String(m.reason)}”</> : null}</>, tone: m.to === 'COMPLETED' ? 'bg-emerald-500' : m.to === 'ON_HOLD' || m.to === 'REJECTED' ? 'bg-rose-500' : 'bg-brand-500' };
    case 'order.note_added': {
      const note = order.notes.find((n) => String(n.id) === String(m.noteId));
      return { text: <>Added a note{note ? <>: <span className="text-slate-600">“{note.body}”</span></> : null}</>, tone: 'bg-violet-500' };
    }
    case 'order.details_updated':
      return { text: 'Updated order details', tone: 'bg-brand-500' };
    case 'order.reviewer_assigned':
      return { text: m.reviewerId ? `Assigned staff member ${staffName(Number(m.reviewerId)) ?? ''}` : 'Removed assignee', tone: 'bg-slate-400' };
    case 'document.verified':
      return { text: `Verified ${DOC_LABEL[m.type as keyof typeof DOC_LABEL] ?? 'document'}`, tone: 'bg-emerald-500' };
    case 'document.rejected':
      return { text: `Rejected ${DOC_LABEL[m.type as keyof typeof DOC_LABEL] ?? 'document'}${m.reason ? ` — “${m.reason}”` : ''}`, tone: 'bg-rose-500' };
    case 'document.resubmitted':
    case 'document.uploaded':
      return { text: 'Uploaded new license images', tone: 'bg-brand-500' };
    case 'bank_account.created':
      return { text: `Recorded verified bank account ****${m.last4 ?? ''}`, tone: 'bg-emerald-500' };
    case 'bank_account.updated':
      return { text: 'Updated bank account details', tone: 'bg-brand-500' };
    case 'bank_account.revealed':
      return { text: 'Revealed full account number', tone: 'bg-amber-500' };
    case 'schedule.updated':
      return { text: `Payment schedule set (${String(m.frequency ?? '').toLowerCase().replace('_', '-')} from ${m.firstPaymentDate ?? '—'})`, tone: 'bg-cyan-500' };
    case 'wallet.created':
      return { text: 'Added wallet', tone: 'bg-slate-400' };
    case 'wallet.verified':
      return { text: 'Verified wallet ownership', tone: 'bg-emerald-500' };
    default:
      if (a.action.startsWith('transaction.')) return { text: `Transaction ${m.reference ?? ''} ${a.action.split('.')[1]}`, tone: 'bg-cyan-500' };
      return { text: a.action, tone: 'bg-slate-400' };
  }
}

function ActivityTab({ order }: { order: OrderDetail }) {
  const { data: staff = [] } = useAssignees();
  const staffName = (id: number) => staff.find((s) => s.id === id)?.fullName;
  if (!order.activity.length) return <p className="text-[13px] text-slate-500">No activity yet.</p>;
  return (
    <ol className="relative ml-2 border-l border-slate-200">
      {order.activity.map((a) => {
        const d = describe(a, order, staffName);
        return (
          <li key={a.id} className="mb-5 ml-5">
            <span className={clsx('absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white', d.tone)} />
            <p className="text-[13.5px] text-slate-800">{d.text}</p>
            <p className="mt-0.5 text-[12px] text-slate-500">
              {a.actor?.fullName ?? 'System'} · <span title={formatDateTime(a.createdAt)}>{timeAgo(a.createdAt)}</span>
            </p>
          </li>
        );
      })}
    </ol>
  );
}

// ── Audited password reveal ──
function CredentialReveal({ order, field }: { order: OrderDetail; field: 'password' | 'twoFactor' | 'ssn' }) {
  const [value, setValue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!value) return;
    const t = setTimeout(() => setValue(null), 30_000);
    return () => clearTimeout(t);
  }, [value]);
  const available = { password: order.hasPassword, twoFactor: order.hasTwoFactor, ssn: order.hasSsn }[field];
  if (!available) return <span className="font-normal text-slate-400">Not provided</span>;
  async function reveal() {
    setBusy(true);
    try {
      const endpoint = { password: 'password', twoFactor: '2fa', ssn: 'ssn' }[field];
      const { data } = await api.post<Partial<Record<typeof field, string | null>>>(`/admin/orders/${order.id}/reveal-${endpoint}`);
      setValue(data[field] ?? '');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="flex items-center gap-1">
      <span className="font-mono">{value ?? '••••••••'}</span>
      {value && <CopyButton value={value} label="Copy" className="h-6 w-6" />}
      <button onClick={() => (value ? setValue(null) : reveal())} className="text-slate-400 hover:text-slate-700" aria-label={value ? 'Hide' : 'Reveal (audited)'} title="Reveal (audited)" disabled={busy}>
        {value ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      </button>
    </span>
  );
}

// ── Overview ────────────────────────────────────────────────────
function OverviewTab({ order, assignment, setAssignment }: { order: OrderDetail; assignment: { reviewerId: number | null }; setAssignment: (a: { reviewerId: number | null }) => void }) {
  const { data: staff = [] } = useAssignees();
  const { hasRole } = useAuth();
  return (
    <div className="space-y-5">
      {order.customer && <section>
        <SectionTitle icon={<UserRound className="h-4 w-4" />}>Owner</SectionTitle>
        <p className="mb-3 -mt-1 text-[12px] text-slate-500">The customer associated with this order.</p>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
          <InfoItem label="Name">{order.customer?.fullName ?? order.ownerName ?? '—'}</InfoItem>
          <InfoItem label="Customer email">
            <span className="flex items-center gap-1">
              <span className="truncate">{order.customer?.email ?? '—'}</span>
              {order.customer?.emailVerifiedAt && <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-600" />}
              {order.customer?.email && <CopyButton value={order.customer.email} label="Copy email" className="h-6 w-6" />}
            </span>
          </InfoItem>
          <InfoItem label="Customer phone">{formatPhone(order.customer?.phone)}</InfoItem>
          <InfoItem label="Member since">{formatDate(order.customer?.createdAt)}</InfoItem>
        </dl>
      </section>}

      <section className="border-t border-slate-100 pt-5">
        <SectionTitle icon={<FileText className="h-4 w-4" />}>Account Application</SectionTitle>
        <p className="mb-3 -mt-1 text-[12px] text-slate-500">Details for the bank account requested in this order.</p>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
          <InfoItem label="Account Name">{order.fullName}</InfoItem>
          <InfoItem label="Submitted">{formatDateTime(order.createdAt)}</InfoItem>
          <InfoItem label="Email">
            <span className="flex items-center gap-1">
              <span className="truncate">{order.bankEmail}</span>
              {order.bankEmail && <CopyButton value={order.bankEmail} label="Copy email" className="h-6 w-6" />}
            </span>
          </InfoItem>
          {order.recoveryPhone && <InfoItem label="Recovery Phone">
            <span className="flex items-center gap-1">
              {formatPhone(order.recoveryPhone)}
              <CopyButton value={order.recoveryPhone} label="Copy phone" className="h-6 w-6" />
            </span>
          </InfoItem>}
          {order.address && <InfoItem label="Address">{order.address}</InfoItem>}
          {(hasRole('ADMIN') || order.status !== 'COMPLETED') && (
            <InfoItem label="Password">
              <CredentialReveal key={order.id} order={order} field="password" />
            </InfoItem>
          )}
          {order.hasSsn && <InfoItem label="SSN">
            <CredentialReveal key={order.id} order={order} field="ssn" />
          </InfoItem>}
          {order.hasTwoFactor && <InfoItem label="2FA">
            <CredentialReveal key={order.id} order={order} field="twoFactor" />
          </InfoItem>}
          {order.additionalInfo && (
            <InfoItem label="Additional information" className="col-span-2">
              <span className="whitespace-pre-wrap font-normal text-slate-700">{order.additionalInfo}</span>
            </InfoItem>
          )}
        </dl>
      </section>

      {(hasRole('ADMIN') || order.status !== 'COMPLETED') && (
        <Collapsible title="Identity documents" icon={<IdCard className="h-4 w-4" />}>
          <LicenseSection order={order} />
        </Collapsible>
      )}

      <Collapsible title="Processing Status" icon={<ListChecks className="h-4 w-4" />}>
        <ProcessingStepper order={order} />
      </Collapsible>

      {hasRole('ADMIN') && <Collapsible title="Assignment" icon={<Users className="h-4 w-4" />}>
        <Field label="Assignee">
          <select className="input" value={assignment.reviewerId ?? ''} onChange={(e) => setAssignment({ reviewerId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Unassigned</option>
            {staff
              .filter((s) => s.isActive)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName}
                </option>
              ))}
          </select>
        </Field>
      </Collapsible>}

      <Collapsible title={`Notes (${order.notes.length})`} icon={<MessageSquare className="h-4 w-4" />} defaultOpen={order.notes.length > 0}>
        {order.notes.length === 0 ? (
          <p className="text-[13px] text-slate-500">No notes yet. Use “Add Note” below.</p>
        ) : (
          <ul className="space-y-3">
            {order.notes.map((n) => (
              <li key={n.id} className="flex gap-3">
                <Avatar name={n.author.fullName} size="sm" className="mt-0.5 h-7 w-7" />
                <div className="min-w-0 flex-1 rounded-lg bg-slate-50 px-3 py-2">
                  <p className="text-[12px] text-slate-500">
                    <span className="font-medium text-slate-700">{n.author.fullName}</span> · {timeAgo(n.createdAt)}
                  </p>
                  <p className="mt-0.5 whitespace-pre-wrap text-[13px] text-slate-800">{n.body}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Collapsible>
    </div>
  );
}

// ── Move-to dropdown ────────────────────────────────────────────
function MoveToMenu({ order, onMove }: { order: OrderDetail; onMove: (order: OrderRef, col: ColumnId) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const { hasRole } = useAuth();
  const allowed = hasRole('ADMIN') ? TRANSITIONS[order.status] : TRANSITIONS[order.status].filter((status) => status === 'COMPLETED');
  const columns = COLUMNS.filter((c) => c.id !== columnOf(order.status) && c.statuses.some((s) => allowed.includes(s)));
  return (
    <div ref={ref} className="relative">
      <Button variant="secondary" disabled={!columns.length} onClick={() => setOpen((o) => !o)}>
        Move to <ChevronDown className="h-4 w-4" />
      </Button>
      {open && (
        <div className="absolute bottom-full left-0 z-10 mb-2 w-52 animate-fade-in overflow-hidden rounded-lg bg-white py-1 shadow-lift ring-1 ring-slate-200">
          {columns.map((c) => (
            <button
              key={c.id}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-slate-700 hover:bg-slate-50"
              onClick={() => {
                setOpen(false);
                onMove(order, c.id);
              }}
            >
              <span className={clsx('h-2 w-2 rounded-full', { slate: 'bg-slate-400', amber: 'bg-amber-500', blue: 'bg-brand-500', green: 'bg-emerald-500', red: 'bg-rose-500' }[c.tone as string])} />
              {c.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Drawer ──────────────────────────────────────────────────────
export function OrderDrawer({
  orderId,
  onClose,
  onPrev,
  onNext,
  onMove,
  variant = 'overlay',
  collapsed = false,
  onToggleCollapse,
}: {
  orderId: number | null;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onMove: (order: OrderRef, col: ColumnId) => void;
  variant?: 'overlay' | 'docked';
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}) {
  const { data: order, isLoading, isError, error, refetch } = useOrderDetail(orderId);
  const { hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');
  const qc = useQueryClient();
  const [tab, setTab] = useState<TabId>('overview');
  const [assignment, setAssignment] = useState<{ reviewerId: number | null }>({ reviewerId: null });
  const [noteOpen, setNoteOpen] = useState(false);
  const [deleting, setDeleting] = useState<OrderRef | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  // If the selected order no longer exists (e.g. a stale ?order= link to a deleted order),
  // close the drawer instead of leaving an empty "couldn't load" panel open.
  const notFound = (error as { response?: { status?: number } } | null)?.response?.status === 404;
  useEffect(() => {
    if (notFound) onClose();
  }, [notFound, onClose]);

  useEffect(() => {
    if (order) setAssignment({ reviewerId: order.reviewer?.id ?? null });
  }, [order?.id, order?.reviewer?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => setTab('overview'), [orderId]);

  // Keyboard: Esc closes, ←/→ navigate (ignored while typing or when a modal is open)
  useEffect(() => {
    if (!orderId) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') onPrev?.();
      if (e.key === 'ArrowRight') onNext?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [orderId, onClose, onPrev, onNext]);

  const dirty = useMemo(() => !!order && assignment.reviewerId !== (order.reviewer?.id ?? null), [order, assignment]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['admin-order', orderId] });
    void qc.invalidateQueries({ queryKey: ['admin-orders'] });
  };

  async function saveAssignment() {
    if (!order) return;
    const body: Record<string, number | null> = {};
    if (assignment.reviewerId !== (order.reviewer?.id ?? null)) body.reviewerId = assignment.reviewerId;
    setBusy(true);
    try {
      await api.patch(`/admin/orders/${order.id}`, body);
      toast.success('Order updated');
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function addNote() {
    if (!order || !note.trim()) return;
    setBusy(true);
    try {
      await api.post(`/admin/orders/${order.id}/notes`, { body: note.trim() });
      toast.success('Note added');
      setNote('');
      setNoteOpen(false);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const hasOrder = !!orderId && !notFound;

  const headerMeta = !hasOrder ? (
    <span className="text-[13px] text-slate-400">No order selected</span>
  ) : order ? (
    <>
      {order.orderNumber}
      <CopyButton value={order.orderNumber} label="Copy order ID" className="h-6 w-6" />
      <StatusBadge status={order.status} />
    </>
  ) : (
    <Skeleton className="h-4 w-24" />
  );

  const tabsRow = (
    <div className="px-6">
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'account', label: 'Account & Setup' },
          { id: 'activity', label: 'Activity' },
        ]}
      />
    </div>
  );

  const body = (
    <div className="scrollbar-thin flex-1 overflow-y-auto px-6 py-5">
      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-32" />
          <Skeleton className="h-20" />
        </div>
      ) : isError || !order ? (
        <div className="text-center">
          <p className="text-sm text-rose-600">Could not load this order.</p>
          <Button size="sm" variant="secondary" className="mt-3" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : tab === 'overview' ? (
        <OverviewTab order={order} assignment={assignment} setAssignment={setAssignment} />
      ) : tab === 'account' ? (
        <AccountSetupTab order={order} />
      ) : (
        <ActivityTab order={order} />
      )}
    </div>
  );

  const footer = order && (isAdmin || order.status !== 'COMPLETED') && (
    <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-6 py-4">
      <MoveToMenu order={order} onMove={onMove} />
      <div className="flex gap-2">
        <Button variant="secondary" icon={<MessageSquare className="h-4 w-4" />} onClick={() => setNoteOpen(true)}>
          Add Note
        </Button>
        {isAdmin && (
          <>
            <Button loading={busy && !noteOpen} disabled={!dirty} onClick={saveAssignment} title={dirty ? 'Save assignment changes' : 'No changes to save'}>
              Update
            </Button>
            <IconButton label="Delete order" className="hover:text-rose-600" disabled={busy} onClick={() => setDeleting(order)}><Trash2 className="h-4 w-4" /></IconButton>
          </>
        )}
      </div>
    </footer>
  );

  const placeholder = (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
        <Inbox className="h-6 w-6" />
      </span>
      <p className="text-[14px] font-medium text-slate-600">No order selected</p>
      <p className="max-w-[220px] text-[12.5px] text-slate-400">Click a card on the board to see its full details here.</p>
    </div>
  );

  const noteModal = (
    <Modal
      open={noteOpen}
      onClose={() => setNoteOpen(false)}
      title="Add note"
      description="Notes are internal and visible to staff only."
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={() => setNoteOpen(false)}>
            Cancel
          </Button>
          <Button loading={busy} disabled={!note.trim()} onClick={addNote}>
            Add note
          </Button>
        </>
      }
    >
      <textarea className="input min-h-[120px]" value={note} onChange={(e) => setNote(e.target.value)} maxLength={4000} placeholder="Write an internal note…" />
    </Modal>
  );

  const deleteDialog = deleting && (
    <DeleteRecordDialog
      target={{ resource: 'orders', id: deleting.id, label: deleting.orderNumber }}
      onClose={() => setDeleting(null)}
      onDeleted={onClose}
    />
  );

  // ── Docked (desktop sidebar) ─────────────────────────────────────
  if (variant === 'docked') {
    if (collapsed) {
      return (
        <aside className="sticky top-[68px] flex h-[calc(100vh-92px)] w-12 shrink-0 flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white py-4" aria-label="Order details (collapsed)">
          <IconButton label="Expand details panel" onClick={onToggleCollapse}>
            <PanelRightOpen className="h-4 w-4" />
          </IconButton>
          <span className="select-none text-[13px] font-semibold text-slate-600 [writing-mode:vertical-rl]">Order Details</span>
        </aside>
      );
    }
    return (
      <aside className="sticky top-[68px] flex h-[calc(100vh-92px)] w-[360px] shrink-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card" aria-label="Order details">
        <header className="flex items-start justify-between gap-3 px-6 pb-2 pt-5">
          <div>
            <h2 className="text-[18px] font-semibold text-slate-900">Order Details</h2>
            <div className="mt-0.5 flex items-center gap-2 text-[14px] text-slate-500">{headerMeta}</div>
          </div>
          <div className="flex items-center gap-1">
            {hasOrder && onPrev && (
              <IconButton label="Previous order (←)" onClick={onPrev}>
                <ChevronLeft className="h-4 w-4" />
              </IconButton>
            )}
            {hasOrder && onNext && (
              <IconButton label="Next order (→)" onClick={onNext}>
                <ChevronRight className="h-4 w-4" />
              </IconButton>
            )}
            {hasOrder && (
              <IconButton label="Clear selection" onClick={onClose}>
                <X className="h-4 w-4" />
              </IconButton>
            )}
            <IconButton label="Collapse panel" onClick={onToggleCollapse}>
              <PanelRightClose className="h-4 w-4" />
            </IconButton>
          </div>
        </header>
        {hasOrder ? (
          <>
            {tabsRow}
            {body}
            {footer}
          </>
        ) : (
          placeholder
        )}
        {noteModal}
        {deleteDialog}
      </aside>
    );
  }

  // ── Overlay (mobile / small screens) ─────────────────────────────
  if (!hasOrder) return null;
  return createPortal(
    <div className="fixed inset-0 z-40">
      <div className="absolute inset-0 animate-fade-in bg-slate-900/20" onClick={onClose} />
      <aside className="absolute inset-y-0 right-0 flex w-full animate-slide-in-right flex-col bg-white shadow-drawer sm:w-[480px] sm:max-w-[92vw]" role="complementary" aria-label="Order details">
        <header className="flex items-start justify-between gap-3 px-6 pb-2 pt-6">
          <div>
            <h2 className="text-[18px] font-semibold text-slate-900">Order Details</h2>
            <div className="mt-0.5 flex items-center gap-2 text-[14px] text-slate-500">{headerMeta}</div>
          </div>
          <div className="flex items-center gap-1">
            {onPrev && (
              <IconButton label="Previous order (←)" onClick={onPrev}>
                <ChevronLeft className="h-4 w-4" />
              </IconButton>
            )}
            {onNext && (
              <IconButton label="Next order (→)" onClick={onNext}>
                <ChevronRight className="h-4 w-4" />
              </IconButton>
            )}
            <IconButton label="Close (Esc)" onClick={onClose}>
              <X className="h-5 w-5" />
            </IconButton>
          </div>
        </header>
        {tabsRow}
        {body}
        {footer}
      </aside>
      {noteModal}
      {deleteDialog}
    </div>,
    document.body,
  );
}

