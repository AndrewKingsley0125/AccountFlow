import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { api, unwrap } from '@/lib/api';
import { formatDay, maskAddress, money } from '@/lib/format';
import { TXN_TONE } from '@/lib/status';
import { Badge, EmptyState, ErrorState, PageHeader, Pagination, Skeleton, Table, Td, Th } from '@/components/ui';
import type { Paged, Transaction } from '@/types';

export default function PaymentHistoryPage() {
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const params = { page, pageSize: 20, type: type || undefined };
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['my-transactions', params],
    queryFn: () => unwrap(api.get<Paged<Transaction>>('/customer/transactions', { params })),
    placeholderData: (p) => p,
  });

  return (
    <div>
      <PageHeader
        title="Payment History"
        subtitle="All payments and transfers on your account"
        actions={
          <select className="input h-9 w-auto" value={type} onChange={(e) => (setType(e.target.value), setPage(1))} aria-label="Filter by type">
            <option value="">All transactions</option>
            <option value="PAYMENT">Payments</option>
            <option value="TRANSFER">Transfers</option>
          </select>
        }
      />
      {isError ? (
        <ErrorState message="Could not load payment history." onRetry={() => refetch()} />
      ) : (
        <div className="card overflow-hidden">
          <Table
            head={
              <tr>
                <Th>Date</Th>
                <Th>Description</Th>
                <Th>Reference</Th>
                <Th>Status</Th>
                <Th className="text-right">Amount</Th>
              </tr>
            }
            empty={!isLoading && data?.items.length === 0 ? <EmptyState title="No transactions yet" description="Payments appear here once your schedule begins." /> : undefined}
          >
            {isLoading || !data
              ? Array.from({ length: 6 }).map((_, i) => <tr key={i}><Td colSpan={5}><Skeleton className="h-8" /></Td></tr>)
              : data.items.map((t) => (
                  <tr key={t.id}>
                    <Td className="whitespace-nowrap">{formatDay(t.scheduledFor ?? t.processedAt ?? t.createdAt)}</Td>
                    <Td>
                      <span className="flex items-center gap-2">
                        {t.type === 'TRANSFER' ? <ArrowUpRight className="h-4 w-4 text-violet-500" /> : <ArrowDownLeft className="h-4 w-4 text-emerald-600" />}
                        <span>
                          <span className="font-medium text-slate-800">{t.type === 'TRANSFER' ? 'Transfer to wallet' : (t.description ?? 'Payment')}</span>
                          <span className="block text-[12px] text-slate-500">{t.wallet ? maskAddress(t.wallet.address) : `${t.bankAccount.bankName} ****${t.bankAccount.accountLast4}`}</span>
                        </span>
                      </span>
                    </Td>
                    <Td className="font-mono text-[12.5px] text-slate-500">{t.reference}</Td>
                    <Td><Badge tone={TXN_TONE[t.status]}>{t.status.charAt(0) + t.status.slice(1).toLowerCase()}</Badge></Td>
                    <Td className="whitespace-nowrap text-right font-semibold tabular-nums text-slate-900">{money(t.amount, t.currency)}</Td>
                  </tr>
                ))}
          </Table>
          {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
        </div>
      )}
    </div>
  );
}
