import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { qk } from '@/lib/queries';

const records = {
  orders: {
    name: 'order',
    impact: 'This also deletes the order’s documents, notes, bank account, payment schedule, and transactions. Wallets will be detached from the bank account.',
  },
  'bank-accounts': {
    name: 'bank account',
    impact: 'This also deletes its payment schedule and transactions. Wallets will be detached from the bank account.',
  },
  customers: {
    name: 'customer',
    impact: 'This also deletes the customer’s orders, documents, bank accounts, wallets, and any payment schedules and transactions on those accounts.',
  },
  transactions: { name: 'transaction', impact: 'This removes the transaction record from AccountFlow.' },
  'payment-schedules': { name: 'payment schedule', impact: 'This removes the schedule from AccountFlow.' },
  wallets: { name: 'wallet', impact: 'This also removes the wallet link from any related transfer records.' },
} as const;

export function DeleteRecordDialog({ target, onClose, onDeleted }: {
  target: { resource: keyof typeof records; id: number; label: string };
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const details = records[target.resource];

  async function remove() {
    if (busy) return;
    setBusy(true);
    try {
      const params = target.resource === 'customers' ? { includeLinked: true } : undefined;
      await api.delete(`/admin/${target.resource}/${target.id}`, { params });
      toast.success(`${target.label} deleted`);
      onDeleted?.();
      onClose();
      if (target.resource === 'customers') void qc.invalidateQueries({ queryKey: qk.customerDirectory, refetchType: 'all' });
      void qc.invalidateQueries({ queryKey: qk.reviewCounts });
      for (const key of ['customers', 'admin-orders', 'admin-order', 'admin-stats', 'creator-dashboard', 'bank-accounts', 'schedules', 'wallets', 'transactions', 'audit']) {
        void qc.invalidateQueries({ queryKey: [key] });
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open
      title={`Delete ${details.name}?`}
      message={<><p>Permanently delete <strong>{target.label}</strong>?</p><p className="mt-2">{details.impact}</p></>}
      tone="danger"
      confirmLabel="Delete"
      loading={busy}
      onConfirm={remove}
      onClose={() => { if (!busy) onClose(); }}
    />
  );
}
