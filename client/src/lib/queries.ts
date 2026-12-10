import { queryOptions, useQuery } from '@tanstack/react-query';
import { api, unwrap } from './api';
import type { BankAccountRow, OrderDetail, StaffAssignee, User } from '@/types';

export const qk = {
  orders: (filters?: object) => ['admin-orders', filters ?? {}] as const,
  order: (id: number) => ['admin-order', id] as const,
  staff: ['staff'] as const,
  creatorDashboard: ['creator-dashboard'] as const,
  stats: ['admin-stats'] as const,
  customerDirectory: ['customer-directory'] as const,
};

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

export const useAssignees = () =>
  useQuery({
    queryKey: [...qk.staff, 'assignees'],
    queryFn: () => unwrap(api.get<{ assignees: StaffAssignee[] }>('/admin/staff/assignees')).then((d) => d.assignees),
    staleTime: 60_000,
  });

export const useOrderDetail = (id: number | null) =>
  useQuery({
    queryKey: qk.order(id ?? 0),
    queryFn: () => unwrap(api.get<{ order: OrderDetail }>(`/admin/orders/${id}`)).then((d) => d.order),
    enabled: !!id,
  });
