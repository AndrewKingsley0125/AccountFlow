import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { toast } from 'sonner';
import { CalendarDays, ChevronDown, Filter, LayoutGrid, List, Plus, RotateCcw } from 'lucide-react';
import { api, errorMessage, unwrap } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { qk, useAssignees } from '@/lib/queries';
import { STATUS_META, canMove, type ColumnId } from '@/lib/status';
import { Button, ErrorState, PageHeader, SearchInput } from '@/components/ui';
import { DeleteRecordDialog } from '@/components/DeleteRecordDialog';
import { EditOrderModal } from '@/components/orders/EditOrderModal';
import { KanbanBoard } from '@/components/orders/KanbanBoard';
import { OrdersTable } from '@/components/orders/OrdersTable';
import { OrderDrawer } from '@/components/orders/OrderDrawer';
import { CompleteOrderModal, CreateOrderModal, HoldModal } from '@/components/orders/modals';
import type { DocumentSummary, OrderCard, OrderRef, OrderStatus } from '@/types';

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => (typeof window !== 'undefined' ? window.matchMedia(query).matches : false));
  useEffect(() => {
    const m = window.matchMedia(query);
    const h = () => setMatches(m.matches);
    h();
    m.addEventListener('change', h);
    return () => m.removeEventListener('change', h);
  }, [query]);
  return matches;
}

function Popover({ button, children, active }: { button: React.ReactNode; children: (close: () => void) => React.ReactNode; active?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className={clsx(
          'inline-flex h-9 items-center gap-2 rounded-lg border bg-white px-3 text-[13.5px] font-medium shadow-sm transition hover:bg-slate-50',
          active ? 'border-brand-300 text-brand-700' : 'border-slate-300 text-slate-700',
        )}
      >
        {button}
      </button>
      {open && <div className="absolute right-0 top-full z-30 mt-2 w-64 animate-fade-in rounded-xl bg-white p-3 shadow-lift ring-1 ring-slate-200">{children(() => setOpen(false))}</div>}
    </div>
  );
}

const DATE_PRESETS = [
  { id: '', label: 'All Dates' },
  { id: 'today', label: 'Today' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'custom', label: 'Custom range' },
] as const;

function presetRange(id: string): { from?: string; to?: string } {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const now = new Date();
  if (id === 'today') return { from: iso(now), to: iso(now) };
  if (id === '7d') return { from: iso(new Date(Date.now() - 6 * 86_400_000)), to: iso(now) };
  if (id === '30d') return { from: iso(new Date(Date.now() - 29 * 86_400_000)), to: iso(now) };
  return {};
}

export default function OrdersPage() {
  const qc = useQueryClient();
  const { hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');
  const [params, setParams] = useSearchParams();
  const { data: staff = [] } = useAssignees();

  // The details panel docks as a sidebar on wide screens, and falls back to an overlay below.
  const dockable = useMediaQuery('(min-width: 1280px)');
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('accountflow.detailsCollapsed') === '1';
    } catch {
      return false;
    }
  });
  const toggleCollapse = useCallback(
    () =>
      setCollapsed((c) => {
        const n = !c;
        try {
          localStorage.setItem('accountflow.detailsCollapsed', n ? '1' : '0');
        } catch {
          /* ignore */
        }
        return n;
      }),
    [],
  );

  // URL state keeps filters shareable and refresh-safe.
  const view = params.get('view') === 'table' ? 'table' : 'board';
  const datePreset = params.get('date') ?? '';
  const reviewerId = params.get('reviewer') ?? '';
  const docFilter = (params.get('docs') ?? '') as DocumentSummary | '';
  const openId = params.get('order') ? Number(params.get('order')) : null;
  const [search, setSearch] = useState(params.get('q') ?? '');
  const debounced = useDebounced(search.trim());
  const [custom, setCustom] = useState({ from: params.get('from') ?? '', to: params.get('to') ?? '' });

  const setParam = useCallback(
    (patch: Record<string, string | null>) =>
      setParams(
        (p) => {
          const n = new URLSearchParams(p);
          for (const [k, v] of Object.entries(patch)) v ? n.set(k, v) : n.delete(k);
          return n;
        },
        { replace: true },
      ),
    [setParams],
  );

  useEffect(() => setParam({ q: debounced || null }), [debounced, setParam]);

  const range = datePreset === 'custom' ? { from: params.get('from') ?? undefined, to: params.get('to') ?? undefined } : presetRange(datePreset);
  const filters = { search: debounced || undefined, reviewerId: reviewerId || undefined, ...range };

  const { data: allOrders = [], isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: qk.orders(filters),
    queryFn: () => unwrap(api.get<{ orders: OrderCard[] }>('/admin/orders', { params: filters })).then((d) => d.orders),
    placeholderData: (prev) => prev,
    refetchInterval: 60_000,
  });
  const orders = useMemo(() => (docFilter ? allOrders.filter((o) => o.documentStatus === docFilter) : allOrders), [allOrders, docFilter]);

  // ── Moves ──
  const [completing, setCompleting] = useState<OrderRef | null>(null);
  const [holding, setHolding] = useState<OrderRef | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<OrderRef | null>(null);
  const [deleting, setDeleting] = useState<OrderRef | null>(null);

  const invalidate = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ['admin-orders'] });
    void qc.invalidateQueries({ queryKey: ['admin-order'] });
    void qc.invalidateQueries({ queryKey: qk.stats });
    void qc.invalidateQueries({ queryKey: qk.creatorDashboard });
  }, [qc]);

  const quickMove = useCallback(
    async (order: OrderRef, status: OrderStatus) => {
      const key = qk.orders(filters);
      const prev = qc.getQueryData<OrderCard[]>(key);
      qc.setQueryData<OrderCard[]>(key, (old) => old?.map((o) => (o.id === order.id ? { ...o, status, statusChangedAt: new Date().toISOString() } : o)));
      try {
        await api.patch(`/admin/orders/${order.id}/status`, { status });
        toast.success(`${order.orderNumber} moved to ${STATUS_META[status].label}`);
      } catch (err) {
        qc.setQueryData(key, prev);
        toast.error(errorMessage(err));
      } finally {
        invalidate();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qc, invalidate, JSON.stringify(filters)],
  );

  const requestMove = useCallback(
    (order: OrderRef, col: ColumnId) => {
      if (!canMove(order.status, col)) {
        toast.error(`${STATUS_META[order.status].label} orders can't be moved there`);
        return;
      }
      if (col === 'COMPLETED') return setCompleting(order);
      if (!isAdmin) return toast.error('Creators can only move orders to Completed');
      if (col === 'HOLD') return setHolding(order);
      void quickMove(order, col as OrderStatus);
    },
    [isAdmin, quickMove],
  );

  // ── Drawer navigation (follows the visible order list) ──
  const ordered = useMemo(() => [...orders].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)), [orders]);
  const idx = openId ? ordered.findIndex((o) => o.id === openId) : -1;
  const openOrder = useCallback((id: number | null) => setParam({ order: id ? String(id) : null }), [setParam]);

  const counts = useMemo(() => ({ total: orders.length }), [orders]);
  const activeFilterCount = [datePreset, reviewerId, docFilter, debounced].filter(Boolean).length;

  return (
    <div>
      <PageHeader
        title="Orders"
        subtitle="Manage bank account applications and processing"
        actions={
          isAdmin && (
            <Button icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
              Create Order
            </Button>
          )
        }
      />

      {/* Toolbar */}
      <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="inline-flex w-fit rounded-lg border border-slate-200 bg-white p-0.5 shadow-sm">
          {(['board', 'table'] as const).map((v) => (
            <button
              key={v}
              onClick={() => setParam({ view: v === 'board' ? null : 'table' })}
              className={clsx('inline-flex h-8 items-center gap-2 rounded-md px-3 text-[13.5px] font-medium transition', view === v ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900')}
            >
              {v === 'board' ? <LayoutGrid className="h-4 w-4" /> : <List className="h-4 w-4" />}
              {v === 'board' ? 'Board View' : 'Table View'}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SearchInput value={search} onChange={setSearch} placeholder="Search by order ID, name, email…" className="w-full sm:w-72" />
          <Popover
            active={!!datePreset}
            button={
              <>
                <CalendarDays className="h-4 w-4" />
                {DATE_PRESETS.find((d) => d.id === datePreset)?.label ?? 'All Dates'}
                <ChevronDown className="h-4 w-4" />
              </>
            }
          >
            {(close) => (
              <div className="space-y-1">
                {DATE_PRESETS.map((d) => (
                  <button
                    key={d.id}
                    className={clsx('block w-full rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-slate-50', datePreset === d.id && 'bg-brand-50 font-medium text-brand-700')}
                    onClick={() => {
                      setParam({ date: d.id || null, ...(d.id !== 'custom' ? { from: null, to: null } : {}) });
                      if (d.id !== 'custom') close();
                    }}
                  >
                    {d.label}
                  </button>
                ))}
                {datePreset === 'custom' && (
                  <div className="space-y-2 border-t border-slate-100 pt-2">
                    <input type="date" className="input h-8" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} aria-label="From date" />
                    <input type="date" className="input h-8" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} aria-label="To date" />
                    <Button size="sm" className="w-full" onClick={() => (setParam({ from: custom.from || null, to: custom.to || null }), close())}>
                      Apply
                    </Button>
                  </div>
                )}
              </div>
            )}
          </Popover>
          <Popover
            active={!!(reviewerId || docFilter)}
            button={
              <>
                <Filter className="h-4 w-4" /> More Filters
                {(reviewerId || docFilter) && <span className="rounded-full bg-brand-600 px-1.5 text-[11px] text-white">{[reviewerId, docFilter].filter(Boolean).length}</span>}
              </>
            }
          >
            {() => (
              <div className="space-y-3">
                <div>
                  <label className="label">Assignee</label>
                  <select className="input h-9" value={reviewerId} onChange={(e) => setParam({ reviewer: e.target.value || null })}>
                    <option value="">Anyone</option>
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Document status</label>
                  <select className="input h-9" value={docFilter} onChange={(e) => setParam({ docs: e.target.value || null })}>
                    <option value="">Any</option>
                    <option value="UPLOADED">Uploaded (pending review)</option>
                    <option value="VERIFIED">Verified</option>
                    <option value="REJECTED">Rejected</option>
                    <option value="PARTIAL">Incomplete</option>
                  </select>
                </div>
              </div>
            )}
          </Popover>
          {activeFilterCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              icon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={() => {
                setSearch('');
                setParam({ date: null, from: null, to: null, reviewer: null, docs: null, q: null });
              }}
            >
              Reset
            </Button>
          )}
        </div>
      </div>

      <div className="flex gap-5">
        <div className="min-w-0 flex-1">
          {isError ? (
            <ErrorState message="Could not load orders." onRetry={() => refetch()} />
          ) : view === 'board' ? (
            <KanbanBoard
              orders={orders}
              loading={isLoading}
              selectedId={openId}
              onOpen={openOrder}
              onMove={requestMove}
              actions={isAdmin ? { onEdit: setEditing, onDelete: setDeleting } : undefined}
            />
          ) : (
            <OrdersTable
              orders={orders}
              staff={staff}
              onOpen={(id) => openOrder(id)}
              onBulkStatus={async (ids, status) => {
                const results = await Promise.allSettled(ids.map((id) => api.patch(`/admin/orders/${id}/status`, { status })));
                const failed = results.filter((r) => r.status === 'rejected').length;
                failed ? toast.error(`${failed} of ${ids.length} orders could not be moved`) : toast.success(`${ids.length} orders moved to ${STATUS_META[status].label}`);
                invalidate();
              }}
              onBulkAssign={async (ids, rid) => {
                await Promise.allSettled(ids.map((id) => api.patch(`/admin/orders/${id}`, { reviewerId: rid })));
                toast.success(`Staff assigned to ${ids.length} orders`);
                invalidate();
              }}
            />
          )}
          {isFetching && !isLoading && <p className="mt-2 text-right text-[11.5px] text-slate-400">Refreshing… · {counts.total} orders</p>}
        </div>

        {/* Docked details sidebar on wide screens */}
        {dockable && (
          <OrderDrawer
            variant="docked"
            collapsed={collapsed}
            onToggleCollapse={toggleCollapse}
            orderId={openId}
            onClose={() => openOrder(null)}
            onPrev={idx > 0 ? () => openOrder(ordered[idx - 1].id) : undefined}
            onNext={idx >= 0 && idx < ordered.length - 1 ? () => openOrder(ordered[idx + 1].id) : undefined}
            onMove={requestMove}
          />
        )}
      </div>

      {/* Overlay details drawer on small screens */}
      {!dockable && (
        <OrderDrawer
          variant="overlay"
          orderId={openId}
          onClose={() => openOrder(null)}
          onPrev={idx > 0 ? () => openOrder(ordered[idx - 1].id) : undefined}
          onNext={idx >= 0 && idx < ordered.length - 1 ? () => openOrder(ordered[idx + 1].id) : undefined}
          onMove={requestMove}
        />
      )}
      <CompleteOrderModal order={completing} onClose={() => setCompleting(null)} onDone={invalidate} />
      <HoldModal order={holding} onClose={() => setHolding(null)} onDone={invalidate} />
      <CreateOrderModal open={creating} onClose={() => setCreating(false)} onDone={invalidate} />
      {editing && <EditOrderModal key={editing.id} order={editing} onClose={() => setEditing(null)} onDone={invalidate} />}
      {deleting && (
        <DeleteRecordDialog
          target={{ resource: 'orders', id: deleting.id, label: deleting.orderNumber }}
          onClose={() => setDeleting(null)}
          onDeleted={() => { if (openId === deleting.id) openOrder(null); }}
        />
      )}
    </div>
  );
}
