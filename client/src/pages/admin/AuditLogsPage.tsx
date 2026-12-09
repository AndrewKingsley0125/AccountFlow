import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { Badge, EmptyState, ErrorState, PageHeader, Pagination, SearchInput, Skeleton, Table, Td, Th } from '@/components/ui';
import type { Paged } from '@/types';

interface LogRow {
  id: number;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
  actor: { id: number; fullName: string; email: string } | null;
}

const toneFor = (action: string) =>
  action.includes('failed') || action.includes('rejected') || action.includes('deleted') || action.includes('deactivated')
    ? 'red'
    : action.includes('revealed')
      ? 'amber'
      : action.includes('verified') || action.includes('created') || action.includes('complete')
        ? 'green'
        : 'slate';

export default function AuditLogsPage() {
  const [search, setSearch] = useState('');
  const [entityType, setEntityType] = useState('');
  const [page, setPage] = useState(1);
  const params = { page, pageSize: 30, search: search || undefined, entityType: entityType || undefined };
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['audit', params],
    queryFn: () => unwrap(api.get<Paged<LogRow>>('/admin/audit-logs', { params })),
    placeholderData: (p) => p,
  });

  return (
    <div>
      <PageHeader
        title="Audit Logs"
        subtitle="Every sensitive action is recorded with actor, time and IP address"
        actions={
          <>
            <SearchInput value={search} onChange={(v) => (setSearch(v), setPage(1))} placeholder="Action, actor, entity ID…" className="w-64" />
            <select className="input h-9 w-auto" value={entityType} onChange={(e) => (setEntityType(e.target.value), setPage(1))}>
              <option value="">All entities</option>
              {['Order', 'BankAccount', 'User', 'Wallet'].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </>
        }
      />
      {isError ? (
        <ErrorState message="Could not load audit logs." onRetry={() => refetch()} />
      ) : (
        <div className="card overflow-hidden">
          <Table
            head={
              <tr>
                <Th>Time</Th>
                <Th>Actor</Th>
                <Th>Action</Th>
                <Th>Entity</Th>
                <Th>Details</Th>
                <Th>IP</Th>
              </tr>
            }
            empty={!isLoading && data?.items.length === 0 ? <EmptyState title="No log entries" /> : undefined}
          >
            {isLoading || !data
              ? Array.from({ length: 10 }).map((_, i) => <tr key={i}><Td colSpan={6}><Skeleton className="h-7" /></Td></tr>)
              : data.items.map((l) => (
                  <tr key={l.id}>
                    <Td className="whitespace-nowrap text-slate-600">{formatDateTime(l.createdAt)}</Td>
                    <Td>{l.actor ? <><p className="font-medium text-slate-800">{l.actor.fullName}</p><p className="text-[12px] text-slate-500">{l.actor.email}</p></> : <span className="text-slate-400">System</span>}</Td>
                    <Td><Badge tone={toneFor(l.action)}>{l.action}</Badge></Td>
                    <Td className="whitespace-nowrap">{l.entityType}{l.entityId ? ` #${l.entityId}` : ''}</Td>
                    <Td className="max-w-[340px]">
                      {l.metadata ? (
                        <code className="block truncate text-[11.5px] text-slate-500" title={JSON.stringify(l.metadata)}>
                          {Object.entries(l.metadata).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(' · ')}
                        </code>
                      ) : '—'}
                    </Td>
                    <Td className="font-mono text-[12px] text-slate-500">{l.ipAddress ?? '—'}</Td>
                  </tr>
                ))}
          </Table>
          {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
        </div>
      )}
    </div>
  );
}
