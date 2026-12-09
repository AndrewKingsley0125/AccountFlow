import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from './api';
import type { OrderDetail, User } from '@/types';

export const qk = {
  orders: (filters?: object) => ['admin-orders', filters ?? {}] as const,
  order: (id: number) => ['admin-order', id] as const,
  staff: ['staff'] as const,
  stats: ['admin-stats'] as const,
};

export const useStaff = () =>
  useQuery({ queryKey: qk.staff, queryFn: () => unwrap(api.get<{ staff: User[] }>('/admin/staff')).then((d) => d.staff), staleTime: 60_000 });

export const useOrderDetail = (id: number | null) =>
  useQuery({
    queryKey: qk.order(id ?? 0),
    queryFn: () => unwrap(api.get<{ order: OrderDetail }>(`/admin/orders/${id}`)).then((d) => d.order),
    enabled: !!id,
  });
