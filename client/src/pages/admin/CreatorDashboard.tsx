import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, ChevronRight, Clock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui';
import { api, unwrap } from '@/lib/api';
import { formatDateTime, timeAgo } from '@/lib/format';
import { qk } from '@/lib/queries';
import type { OrderCard } from '@/types';

interface DashboardSection {
  total: number;
  orders: Pick<OrderCard, 'id' | 'orderNumber' | 'fullName' | 'statusChangedAt'>[];
}

interface DashboardData {
  inProgress: DashboardSection;
  completed: DashboardSection;
}

const sections = [
  { key: 'inProgress', title: 'In Progress', icon: Clock, accent: 'bg-brand-50 text-brand-700', empty: 'No in-progress orders' },
  { key: 'completed', title: 'Completed by you', icon: CheckCircle2, accent: 'bg-emerald-50 text-emerald-700', empty: 'No completed orders yet' },
] as const;

export default function CreatorDashboard() {
  const { data, isError, refetch } = useQuery({
    queryKey: qk.creatorDashboard,
    queryFn: ({ signal }) => unwrap(api.get<DashboardData>('/admin/orders/creator-dashboard', { signal })),
    refetchInterval: 60_000,
  });

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle="See orders ready to work on and the orders you’ve completed."
        actions={
          <Link to="/admin/orders" className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand-600 px-4 font-medium text-white shadow-sm hover:bg-brand-700">
            Open order board <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        }
      />

      {isError && !data ? (
        <ErrorState message="Could not load your dashboard." onRetry={() => refetch()} />
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-2" aria-busy={!data}>
          {sections.map(({ key, title, icon: Icon, accent, empty }) => {
            const section = data?.[key];
            return (
              <section key={key} className="card min-w-0" aria-labelledby={`${key}-orders`}>
                <div className="flex items-center gap-3 border-b border-slate-100 p-5">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${accent}`}>
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h2 id={`${key}-orders`} className="flex-1 text-[15px] font-semibold text-slate-900">{title}</h2>
                  {section ? <span className="text-2xl font-semibold tabular-nums text-slate-900">{section.total}</span> : <Skeleton className="h-7 w-8" />}
                </div>
                {!section ? (
                  <div className="space-y-3 p-5">
                    <Skeleton className="h-10" />
                    <Skeleton className="h-10" />
                  </div>
                ) : section.orders.length === 0 ? (
                  <EmptyState icon={<Icon className="h-5 w-5" />} title={empty} />
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {section.orders.map((order) => (
                      <li key={order.id}>
                        <Link to={`/admin/orders?order=${order.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
                          <div className="min-w-0 flex-1">
                            <p className="break-words font-medium text-slate-800">{order.fullName}</p>
                            <p className="text-[12px] text-slate-500">{order.orderNumber}</p>
                          </div>
                          <time dateTime={order.statusChangedAt} title={formatDateTime(order.statusChangedAt)} className="shrink-0 text-[12px] text-slate-500">
                            {timeAgo(order.statusChangedAt)}
                          </time>
                          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
