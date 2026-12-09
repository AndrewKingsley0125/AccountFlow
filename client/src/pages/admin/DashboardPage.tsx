import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { AlertTriangle, ArrowRight, CheckCircle2, Clock, FileSearch, Inbox, Timer, Users } from 'lucide-react';
import { api, unwrap } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { qk } from '@/lib/queries';
import { STATUS_META, TONE } from '@/lib/status';
import { formatShort, money, timeAgo } from '@/lib/format';
import { Button, EmptyState, ErrorState, PageHeader, Skeleton, StatusBadge } from '@/components/ui';
import type { OrderStatus } from '@/types';

interface Stats {
  total: number;
  counts: Partial<Record<OrderStatus, number>>;
  completedThisMonth: number;
  avgProcessingHours: number;
  customers: number;
  paymentsCompleted: string | number;
  daily: { date: string; count: number }[];
  recentActivity: { id: number; fromStatus: OrderStatus | null; toStatus: OrderStatus; createdAt: string; reason: string | null; changedBy: { fullName: string } | null; order: { id: number; orderNumber: string; fullName: string } }[];
  attention: { id: number; orderNumber: string; fullName: string; status: OrderStatus; holdReason: string | null; statusChangedAt: string }[];
}

function StatTile({ label, value, sub, icon, accent }: { label: string; value: React.ReactNode; sub?: string; icon: React.ReactNode; accent: string }) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-medium text-slate-500">{label}</p>
        <span className={clsx('flex h-9 w-9 items-center justify-center rounded-lg', accent)}>{icon}</span>
      </div>
      <p className="mt-3 text-[28px] font-bold tracking-tight text-slate-900">{value}</p>
      {sub && <p className="mt-0.5 text-[12.5px] text-slate-500">{sub}</p>}
    </div>
  );
}

/** Single-series column chart: one hue, rounded data-ends on the baseline, 2px gaps, per-bar hover tooltip. */
function DailyChart({ data }: { data: Stats['daily'] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(4, ...data.map((d) => d.count));
  const niceMax = Math.ceil(max / 4) * 4;
  const ticks = [0, niceMax / 2, niceMax];
  return (
    <div className="relative">
      <div className="flex h-52 gap-3">
        <div className="flex flex-col justify-between pb-6 text-right text-[11px] tabular-nums text-slate-400">
          {[...ticks].reverse().map((t) => (
            <span key={t}>{t}</span>
          ))}
        </div>
        <div className="relative flex-1">
          <div className="absolute inset-x-0 bottom-6 top-0 flex flex-col justify-between">
            {ticks.map((t) => (
              <div key={t} className={clsx('border-t', t === 0 ? 'border-slate-300' : 'border-dashed border-slate-200')} />
            ))}
          </div>
          <div className="absolute inset-x-0 bottom-6 top-0 flex items-end gap-[2px]" role="img" aria-label="Orders received per day, last 14 days">
            {data.map((d, i) => (
              <div
                key={d.date}
                className="group relative flex h-full flex-1 cursor-default items-end justify-center"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              >
                <div
                  className={clsx('w-full max-w-[28px] rounded-t-[4px] transition-colors', hover === i ? 'bg-brand-700' : 'bg-brand-500')}
                  style={{ height: `${(d.count / niceMax) * 100}%`, minHeight: d.count ? 3 : 0 }}
                />
                {hover === i && (
                  <div className="pointer-events-none absolute bottom-full z-10 mb-2 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-[12px] text-white shadow-lg" style={{ bottom: `${(d.count / niceMax) * 100}%` }}>
                    <span className="font-semibold">{d.count}</span> {d.count === 1 ? 'order' : 'orders'} · {formatShort(`${d.date}T12:00:00Z`)}
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="absolute inset-x-0 bottom-0 flex gap-[2px] text-[11px] text-slate-400">
            {data.map((d, i) => (
              <span key={d.date} className="flex-1 text-center">
                {i % 2 === 0 || i === data.length - 1 ? formatShort(`${d.date}T12:00:00Z`).replace(/^\w+ /, '') : ''}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const PIPELINE: { status: OrderStatus[]; label: string; color: string; textured?: boolean }[] = [
  { status: ['NEW'], label: 'New', color: '#94a3b8' },
  { status: ['IN_PROGRESS'], label: 'In Progress', color: '#3469ee' },
  { status: ['COMPLETED'], label: 'Completed', color: '#10b981' },
  // Texture separates this segment from the adjacent green for color-vision deficiency.
  { status: ['ON_HOLD', 'REJECTED'], label: 'On Hold / Rejected', color: '#f43f5e', textured: true },
];

function PipelineBar({ counts, total }: { counts: Stats['counts']; total: number }) {
  const segs = PIPELINE.map((p) => ({ ...p, value: p.status.reduce((a, s) => a + (counts[s] ?? 0), 0) }));
  return (
    <div>
      <div className="flex h-3.5 w-full gap-[2px] overflow-hidden rounded-full bg-slate-100">
        {segs
          .filter((s) => s.value > 0)
          .map((s) => (
            <div
              key={s.label}
              title={`${s.label}: ${s.value} (${Math.round((s.value / Math.max(total, 1)) * 100)}%)`}
              style={{
                width: `${(s.value / Math.max(total, 1)) * 100}%`,
                backgroundColor: s.color,
                backgroundImage: s.textured ? 'repeating-linear-gradient(45deg, rgba(255,255,255,.45) 0 2px, transparent 2px 6px)' : undefined,
              }}
            />
          ))}
      </div>
      <ul className="mt-5 grid grid-cols-2 gap-x-8 gap-y-3">
        {segs.map((s) => (
          <li key={s.label} className="flex items-center gap-2 text-[13px]">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-sm"
              style={{ backgroundColor: s.color, backgroundImage: s.textured ? 'repeating-linear-gradient(45deg, rgba(255,255,255,.5) 0 1px, transparent 1px 3px)' : undefined }}
            />
            <span className="text-slate-600">{s.label}</span>
            <span className="ml-auto font-semibold tabular-nums text-slate-900">{s.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function AdminDashboard() {
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: qk.stats, queryFn: () => unwrap(api.get<Stats>('/admin/stats')), refetchInterval: 60_000 });

  if (isError) return <ErrorState message="Could not load dashboard statistics." onRetry={() => refetch()} />;

  const c = data?.counts ?? {};
  const pending = c.NEW ?? 0;
  const avg = data?.avgProcessingHours ?? 0;

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={`Welcome back, ${user?.fullName.split(' ')[0]}. Here's what's happening with your orders.`}
        actions={
          <Link to="/admin/orders">
            <Button icon={<ArrowRight className="h-4 w-4" />}>Open order board</Button>
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {isLoading || !data ? (
          Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-[126px] rounded-xl" />)
        ) : (
          <>
            <StatTile label="Total orders" value={data.total} sub={`${data.customers} customers`} icon={<Inbox className="h-5 w-5 text-slate-600" />} accent="bg-slate-100" />
            <StatTile label="New orders" value={pending} sub="Awaiting action" icon={<FileSearch className="h-5 w-5 text-amber-600" />} accent="bg-amber-50" />
            <StatTile label="In progress" value={c.IN_PROGRESS ?? 0} sub="Accounts being created" icon={<Clock className="h-5 w-5 text-brand-600" />} accent="bg-brand-50" />
            <StatTile label="Completed this month" value={data.completedThisMonth} sub={`${money(data.paymentsCompleted)} paid out to date`} icon={<CheckCircle2 className="h-5 w-5 text-emerald-600" />} accent="bg-emerald-50" />
            <StatTile
              label="Avg. processing time"
              value={avg >= 48 ? `${(avg / 24).toFixed(1)}d` : `${avg}h`}
              sub="Submission to completion"
              icon={<Timer className="h-5 w-5 text-violet-600" />}
              accent="bg-violet-50"
            />
          </>
        )}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <div className="card p-5 xl:col-span-2">
          <div className="mb-5 flex items-baseline justify-between">
            <div>
              <h3 className="text-[15px] font-semibold text-slate-900">Orders received</h3>
              <p className="text-[12.5px] text-slate-500">Last 14 days</p>
            </div>
            {data && <p className="text-[13px] text-slate-500"><span className="font-semibold text-slate-900">{data.daily.reduce((a, d) => a + d.count, 0)}</span> total</p>}
          </div>
          {data ? <DailyChart data={data.daily} /> : <Skeleton className="h-52" />}
        </div>

        <div className="card p-5">
          <h3 className="text-[15px] font-semibold text-slate-900">Pipeline</h3>
          <p className="mb-5 text-[12.5px] text-slate-500">Orders by status</p>
          {data ? <PipelineBar counts={data.counts} total={data.total} /> : <Skeleton className="h-24" />}
        </div>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <div className="card">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h3 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
              <AlertTriangle className="h-4 w-4 text-amber-500" /> Needs attention
            </h3>
            <span className="text-[12px] text-slate-500">On hold, stale, or rejected documents</span>
          </div>
          {!data ? (
            <div className="space-y-3 p-5">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
          ) : data.attention.length === 0 ? (
            <EmptyState icon={<CheckCircle2 className="h-5 w-5" />} title="All clear" description="No orders need attention right now." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.attention.map((o) => (
                <li key={o.id}>
                  <Link to={`/admin/orders?order=${o.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-medium text-slate-800">
                        {o.orderNumber} · {o.fullName}
                      </p>
                      <p className="truncate text-[12.5px] text-slate-500">{o.holdReason ?? `${STATUS_META[o.status].label} since ${timeAgo(o.statusChangedAt)}`}</p>
                    </div>
                    <StatusBadge status={o.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h3 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
              <Users className="h-4 w-4 text-slate-500" /> Recent activity
            </h3>
          </div>
          {!data ? (
            <div className="space-y-3 p-5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.recentActivity.map((a) => (
                <li key={a.id}>
                  <Link to={`/admin/orders?order=${a.order.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
                    <span className={clsx('h-2 w-2 shrink-0 rounded-full', TONE[STATUS_META[a.toStatus].tone].dot)} />
                    <div className="min-w-0 flex-1 text-[13px]">
                      <p className="text-slate-800">
                        <span className="font-medium">{a.order.orderNumber}</span> {a.fromStatus ? <>moved to <b>{STATUS_META[a.toStatus].label}</b></> : 'submitted'}
                      </p>
                      <p className="text-[12px] text-slate-500">
                        {a.order.fullName} · {a.changedBy?.fullName ?? 'System'}
                      </p>
                    </div>
                    <span className="whitespace-nowrap text-[12px] text-slate-400">{timeAgo(a.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
