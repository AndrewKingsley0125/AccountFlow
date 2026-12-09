import { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import type { BankAccount } from '@/types';
import { IconButton } from './ui';

export function BankAccountNumber({ account, canReveal }: { account: Pick<BankAccount, 'id' | 'accountLast4'>; canReveal: boolean }) {
  const [value, setValue] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!value) return;
    const timeout = setTimeout(() => setValue(null), 30_000);
    return () => clearTimeout(timeout);
  }, [value]);

  async function reveal() {
    setLoading(true);
    try {
      const { data } = await api.post<{ accountNumber: string }>(`/admin/bank-accounts/${account.id}/reveal`);
      setValue(data.accountNumber);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap font-mono">
      {value ?? `****${account.accountLast4}`}
      {canReveal && (
        <IconButton label={value ? 'Hide account number' : 'Reveal account number (audited)'} className="h-6 w-6" disabled={loading} onClick={() => (value ? setValue(null) : reveal())}>
          {value ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </IconButton>
      )}
    </span>
  );
}
