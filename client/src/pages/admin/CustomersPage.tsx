import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BadgeCheck, Clock } from 'lucide-react';
import { api, errorMessage, unwrap } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, formatPhone, timeAgo } from '@/lib/format';
import { Avatar, Badge, Button, ConfirmDialog, EmptyState, ErrorState, PageHeader, SearchInput, Skeleton, StatusBadge, Table, Td, Th } from '@/components/ui';
import type { OrderStatus, User } from '@/types';

interface CustomerRow extends User {
  counts: { orders: number; bankAccounts: number; wallets: number };
  latestOrder: { id: number; orderNumber: string; status: OrderStatus } | null;
}

export default function CustomersPage() {
  const { hasRole } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [toggling, setToggling] = useState<CustomerRow | null>(null);
  const [busy, setBusy] = useState(false);
  const { data = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['customers', search],
    queryFn: () => unwrap(api.get<{ customers: CustomerRow[] }>('/admin/customers', { params: { search: search || undefined } })).then((d) => d.customers),
    placeholderData: (p) => p,
  });

  async function toggle() {
    if (!toggling) return;
    setBusy(true);
    try {
      await api.patch(`/admin/users/${toggling.id}/status`, { isActive: !toggling.isActive });
      toast.success(toggling.isActive ? 'Customer disabled' : 'Customer re-enabled');
      void qc.invalidateQueries({ queryKey: ['customers'] });
      setToggling(null);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader title="Customers" subtitle="Everyone who has registered on the customer portal" actions={<SearchInput value={search} onChange={setSearch} placeholder="Search name, email, phone…" className="w-72" />} />
      {isError ? (
        <ErrorState message="Could not load customers." onRetry={() => refetch()} />
      ) : (
        <div className="card overflow-hidden">
          <Table
            head={
              <tr>
                <Th>Customer</Th>
                <Th>Phone</Th>
                <Th>Email</Th>
                <Th>Orders</Th>
                <Th>Latest order</Th>
                <Th>Accounts</Th>
                <Th>Joined</Th>
                <Th>Last login</Th>
                {hasRole('ADMIN') && <Th />}
              </tr>
            }
            empty={!isLoading && data.length === 0 ? <EmptyState title="No customers found" /> : undefined}
          >
            {isLoading
              ? Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <Td colSpan={9}><Skeleton className="h-8" /></Td>
                  </tr>
                ))
              : data.map((c) => (
                  <tr key={c.id} className={c.isActive ? '' : 'opacity-60'}>
                    <Td>
                      <div className="flex items-center gap-3">
                        <Avatar name={c.fullName} />
                        <div>
                          <p className="font-medium text-slate-800">{c.fullName}</p>
                          <p className="text-[12px] text-slate-500">{c.email}</p>
                        </div>
                      </div>
                    </Td>
                    <Td className="whitespace-nowrap">{formatPhone(c.phone)}</Td>
                    <Td>
                      {c.emailVerifiedAt ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700"><BadgeCheck className="h-4 w-4" /> Verified</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700"><Clock className="h-4 w-4" /> Pending</span>
                      )}
                    </Td>
                    <Td>{c.counts.orders}</Td>
                    <Td>
                      {c.latestOrder ? (
                        <Link to={`/admin/orders?order=${c.latestOrder.id}`} className="flex items-center gap-2 hover:underline">
                          <span className="font-medium">{c.latestOrder.orderNumber}</span>
                          <StatusBadge status={c.latestOrder.status} />
                        </Link>
                      ) : (
                        '—'
                      )}
                    </Td>
                    <Td>{c.counts.bankAccounts}</Td>
                    <Td className="whitespace-nowrap">{formatDate(c.createdAt)}</Td>
                    <Td className="whitespace-nowrap text-slate-500">{c.lastLoginAt ? timeAgo(c.lastLoginAt) : 'Never'}</Td>
                    {hasRole('ADMIN') && (
                      <Td>
                        {!c.isActive && <Badge tone="red" className="mr-2">Disabled</Badge>}
                        <Button size="sm" variant="ghost" onClick={() => setToggling(c)}>
                          {c.isActive ? 'Disable' : 'Enable'}
                        </Button>
                      </Td>
                    )}
                  </tr>
                ))}
          </Table>
        </div>
      )}
      <ConfirmDialog
        open={!!toggling}
        onClose={() => setToggling(null)}
        onConfirm={toggle}
        loading={busy}
        tone={toggling?.isActive ? 'danger' : 'primary'}
        title={toggling?.isActive ? 'Disable customer?' : 'Enable customer?'}
        confirmLabel={toggling?.isActive ? 'Disable' : 'Enable'}
        message={toggling?.isActive ? `${toggling?.fullName} will be signed out and unable to log in.` : `${toggling?.fullName} will be able to sign in again.`}
      />
    </div>
  );
}
