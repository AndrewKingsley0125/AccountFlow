import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Eye, EyeOff } from 'lucide-react';
import { api, errorMessage, unwrap } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FREQUENCY_LABEL, formatDate, formatDay } from '@/lib/format';
import { EmptyState, ErrorState, IconButton, PageHeader, SearchInput, Skeleton, Table, Td, Th } from '@/components/ui';
import type { BankAccount } from '@/types';

interface Row extends BankAccount {
  owner: { id: number; fullName: string; email: string };
  order: { id: number; orderNumber: string };
  _count: { wallets: number; transactions: number };
}

function AccountNumber({ acc, canReveal }: { acc: Row; canReveal: boolean }) {
  const [value, setValue] = useState<string | null>(null);
  async function reveal() {
    try {
      const { data } = await api.post<{ accountNumber: string }>(`/admin/bank-accounts/${acc.id}/reveal`);
      setValue(data.accountNumber);
      setTimeout(() => setValue(null), 30_000);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }
  return (
    <span className="flex items-center gap-1 font-mono">
      {value ?? `****${acc.accountLast4}`}
      {canReveal && (
        <IconButton label={value ? 'Hide' : 'Reveal (audited)'} className="h-6 w-6" onClick={() => (value ? setValue(null) : reveal())}>
          {value ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </IconButton>
      )}
    </span>
  );
}

export default function BankAccountsPage() {
  const { hasRole } = useAuth();
  const [search, setSearch] = useState('');
  const { data = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['bank-accounts', search],
    queryFn: () => unwrap(api.get<{ accounts: Row[] }>('/admin/bank-accounts', { params: { search: search || undefined } })).then((d) => d.accounts),
    placeholderData: (p) => p,
  });

  return (
    <div>
      <PageHeader title="Bank Accounts" subtitle="Verified accounts created through completed orders" actions={<SearchInput value={search} onChange={setSearch} placeholder="Search bank, holder, last 4…" className="w-72" />} />
      {isError ? (
        <ErrorState message="Could not load bank accounts." onRetry={() => refetch()} />
      ) : (
        <div className="card overflow-hidden">
          <Table
            head={
              <tr>
                <Th>Account holder</Th>
                <Th>Bank</Th>
                <Th>Account</Th>
                <Th>Routing</Th>
                <Th>Schedule</Th>
                <Th>Next payment</Th>
                <Th>Order</Th>
                <Th>Verified</Th>
              </tr>
            }
            empty={!isLoading && data.length === 0 ? <EmptyState title="No bank accounts yet" description="Accounts appear here once orders are completed." /> : undefined}
          >
            {isLoading
              ? Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}><Td colSpan={9}><Skeleton className="h-8" /></Td></tr>
                ))
              : data.map((a) => (
                  <tr key={a.id}>
                    <Td>
                      <p className="font-medium text-slate-800">{a.accountHolderName}</p>
                      <p className="text-[12px] text-slate-500">{a.owner.email}</p>
                    </Td>
                    <Td>
                      {a.bankName}
                      <p className="text-[12px] text-slate-500">
                        {a.accountType === 'CHECKING' ? 'Checking' : 'Savings'} · {a.currency}
                      </p>
                      {a.bankAddress && <p className="max-w-[220px] truncate text-[12px] text-slate-400" title={a.bankAddress}>{a.bankAddress}</p>}
                    </Td>
                    <Td><AccountNumber acc={a} canReveal={hasRole('ADMIN')} /></Td>
                    <Td className="font-mono">{a.routingNumber}</Td>
                    <Td className="whitespace-nowrap">{a.schedule ? FREQUENCY_LABEL[a.schedule.frequency] : '—'}</Td>
                    <Td className="whitespace-nowrap">{formatDay(a.nextPaymentDate)}</Td>
                    <Td><Link className="font-medium text-brand-700 hover:underline" to={`/admin/orders?order=${a.order.id}`}>{a.order.orderNumber}</Link></Td>
                    <Td className="whitespace-nowrap text-slate-500">{formatDate(a.verifiedAt)}</Td>
                  </tr>
                ))}
          </Table>
        </div>
      )}
    </div>
  );
}
