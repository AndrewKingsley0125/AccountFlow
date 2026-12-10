import { useEffect, useRef, useState } from 'react';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from './api';
import type { BankAccountRow, OrderCard, OrderDetail, User } from '@/types';

export const qk = {
  orders: (filters?: object) => ['admin-orders', filters ?? {}] as const,
  order: (id: number) => ['admin-order', id] as const,
  staff: ['staff'] as const,
  creatorDashboard: ['creator-dashboard'] as const,
  stats: ['admin-stats'] as const,
  customerDirectory: ['customer-directory'] as const,
  reviewCounts: ['review-counts'] as const,
};

export type ReviewCounts = { orders: number; bankAccounts: number; schedules: number; payments: number };

export function useOrderReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: number; version: string }) =>
      api.post(`/admin/reviews/${id}`, { kind: 'ORDER', version }),
    onSuccess: (_, { id, version }) => {
      qc.setQueriesData<OrderCard[]>({ queryKey: ['admin-orders'] }, (orders) =>
        orders?.map((order) => order.id === id && order.statusChangedAt === version ? { ...order, unread: false } : order),
      );
      void qc.invalidateQueries({ queryKey: ['admin-orders'] });
      void qc.invalidateQueries({ queryKey: qk.reviewCounts });
    },
  });
}

const viewedPageQuery = { BANK_ACCOUNT: 'bank-accounts', PAYMENT_SCHEDULE: 'schedules', PAYMENT: 'transactions' } as const;
type ViewedRow = { id: number; unread: boolean; reviewVersion: string | null };
type PageRecord = { id: number; version: string };

const viewKey = (id: number, version: string) => `${id}:${version}`;

export function useViewPageRecords(kind: keyof typeof viewedPageQuery, rows: readonly ViewedRow[] | undefined) {
  const qc = useQueryClient();
  const submitted = useRef(new Set<string>());
  const [newThisVisit, setNewThisVisit] = useState(() => new Set<string>());
  const { mutate } = useMutation({
    mutationFn: async (records: PageRecord[]) => {
      for (let i = 0; i < records.length; i += 100) {
        await api.post('/admin/reviews/viewed', { kind, records: records.slice(i, i + 100) });
      }
    },
    retry: 1,
    onError: (_, records) => {
      for (const { id, version } of records) submitted.current.delete(viewKey(id, version));
    },
    onSettled: (_, error) => {
      void qc.invalidateQueries({ queryKey: qk.reviewCounts });
      if (!error) void qc.invalidateQueries({ queryKey: [viewedPageQuery[kind]] });
    },
  });

  useEffect(() => {
    if (!rows?.length) return;
    function markDisplayedRows() {
      if (document.visibilityState !== 'visible') return;
      const records: PageRecord[] = [];
      const keys: string[] = [];
      for (const { id, unread, reviewVersion } of rows ?? []) {
        if (!unread || !reviewVersion) continue;
        const key = viewKey(id, reviewVersion);
        if (submitted.current.has(key)) continue;
        submitted.current.add(key);
        keys.push(key);
        records.push({ id, version: reviewVersion });
      }
      if (records.length) {
        setNewThisVisit((previous) => new Set([...previous, ...keys]));
        mutate(records);
      }
    }
    markDisplayedRows();
    document.addEventListener('visibilitychange', markDisplayedRows);
    return () => document.removeEventListener('visibilitychange', markDisplayedRows);
  }, [rows, mutate]);

  return ({ id, unread, reviewVersion }: ViewedRow) =>
    !!reviewVersion && (unread || newThisVisit.has(viewKey(id, reviewVersion)));
}

type CustomerOption = Pick<User, 'id' | 'fullName' | 'email'>;

export const customerDirectoryQuery = queryOptions({
  queryKey: qk.customerDirectory,
  queryFn: ({ signal }) => unwrap(api.get<{ customers: CustomerOption[] }>('/admin/customer-directory', { signal })).then((data) => data.customers),
  staleTime: Infinity,
  gcTime: Infinity,
});

export const bankAccountsQuery = (search = '', ownerId?: string) => queryOptions({
  queryKey: ['bank-accounts', search, ownerId] as const,
  queryFn: ({ signal }) => unwrap(api.get<{ accounts: BankAccountRow[] }>('/admin/bank-accounts', {
    params: { search: search || undefined, ownerId },
    signal,
  })).then((data) => data.accounts),
});

export const useStaff = () =>
  useQuery({ queryKey: qk.staff, queryFn: () => unwrap(api.get<{ staff: User[] }>('/admin/staff')).then((d) => d.staff), staleTime: 60_000 });

export const useOrderDetail = (id: number | null) =>
  useQuery({
    queryKey: qk.order(id ?? 0),
    queryFn: () => unwrap(api.get<{ order: OrderDetail }>(`/admin/orders/${id}`)).then((d) => d.order),
    enabled: !!id,
  });
