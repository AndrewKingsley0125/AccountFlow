import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from './api';
import type { BankAccountRow, OrderDetail, User } from '@/types';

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

export function useRecordReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, kind, version }: { id: number; kind: 'ORDER' | 'BANK_ACCOUNT' | 'PAYMENT_SCHEDULE' | 'PAYMENT'; version: string }) =>
      api.post(`/admin/reviews/${id}`, { kind, version }),
    onSuccess: (_, { kind }) => {
      void qc.invalidateQueries({ queryKey: qk.reviewCounts });
      if (kind === 'PAYMENT_SCHEDULE') void qc.invalidateQueries({ queryKey: ['schedules'] });
      if (kind === 'PAYMENT') void qc.invalidateQueries({ queryKey: ['transactions'] });
    },
  });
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
