import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BadgeCheck, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { api, errorMessage, unwrap } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { NETWORK_LABEL, formatDate, maskAddress } from '@/lib/format';
import { Badge, Button, ConfirmDialog, CopyButton, EmptyState, ErrorState, Field, IconButton, Modal, PageHeader, SearchInput, Skeleton, Table, Td, Th } from '@/components/ui';
import type { User, Wallet, WalletNetwork } from '@/types';

interface Row extends Wallet {
  owner: { id: number; fullName: string; email: string };
  bankAccount: { id: number; bankName: string; accountLast4: string } | null;
  _count: { transactions: number };
}

function AddWalletModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [search, setSearch] = useState('');
  const { data: customers = [] } = useQuery({
    queryKey: ['customers-picker', search],
    queryFn: () => unwrap(api.get<{ customers: (User & { counts: { bankAccounts: number } })[] }>('/admin/customers', { params: { search: search || undefined } })).then((d) => d.customers),
    enabled: open,
  });
  const [ownerId, setOwnerId] = useState<number | null>(null);
  const [form, setForm] = useState<{ label: string; network: WalletNetwork; address: string }>({ label: 'Primary wallet', network: 'ETHEREUM', address: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setError('');
    if (!ownerId) return setError('Select the customer who owns this wallet');
    if (form.address.trim().length < 10) return setError('Enter the public wallet address');
    setBusy(true);
    try {
      await api.post('/admin/wallets', { ownerId, label: form.label, network: form.network, address: form.address.trim() });
      toast.success('Wallet added – verify ownership before authorizing transfers');
      onDone();
      onClose();
      setForm({ label: 'Primary wallet', network: 'ETHEREUM', address: '' });
      setOwnerId(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add wallet"
      description="Associate a customer's public wallet address. Private keys and seed phrases are never accepted."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={busy} onClick={save}>Add wallet</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Customer" required>
          <input className="input mb-2" placeholder="Search customers…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="input" size={5} value={ownerId ?? ''} onChange={(e) => setOwnerId(Number(e.target.value))}>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>{c.fullName} · {c.email}</option>
            ))}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Label">
            <input className="input" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
          </Field>
          <Field label="Network">
            <select className="input" value={form.network} onChange={(e) => setForm({ ...form, network: e.target.value as WalletNetwork })}>
              {(Object.keys(NETWORK_LABEL) as WalletNetwork[]).map((n) => <option key={n} value={n}>{NETWORK_LABEL[n]}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Public address" required error={error}>
          <input className="input font-mono" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="0x…" autoComplete="off" />
        </Field>
      </div>
    </Modal>
  );
}

export default function WalletsPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [verifying, setVerifying] = useState<Row | null>(null);
  const [note, setNote] = useState('Ownership confirmed via signed message');
  const [removing, setRemoving] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const { data = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['wallets', search],
    queryFn: () => unwrap(api.get<{ wallets: Row[] }>('/admin/wallets', { params: { search: search || undefined } })).then((d) => d.wallets),
    placeholderData: (p) => p,
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['wallets'] });

  async function act(fn: () => Promise<unknown>, ok: string, after: () => void) {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      after();
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Wallets"
        subtitle="Verified wallet associations used for authorized transfers"
        actions={
          <>
            <SearchInput value={search} onChange={setSearch} placeholder="Search address, label, owner…" className="w-72" />
            {isAdmin && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)}>Add wallet</Button>}
          </>
        }
      />
      <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        AccountFlow stores public addresses only. Never request or record private keys or seed phrases. Transfers are allowed only to verified wallets.
      </div>
      {isError ? (
        <ErrorState message="Could not load wallets." onRetry={() => refetch()} />
      ) : (
        <div className="card overflow-hidden">
          <Table
            head={
              <tr>
                <Th>Owner</Th>
                <Th>Wallet</Th>
                <Th>Network</Th>
                <Th>Linked account</Th>
                <Th>Status</Th>
                <Th>Transfers</Th>
                <Th>Added</Th>
                {isAdmin && <Th />}
              </tr>
            }
            empty={!isLoading && data.length === 0 ? <EmptyState title="No wallets yet" /> : undefined}
          >
            {isLoading
              ? Array.from({ length: 6 }).map((_, i) => <tr key={i}><Td colSpan={8}><Skeleton className="h-8" /></Td></tr>)
              : data.map((w) => (
                  <tr key={w.id}>
                    <Td>
                      <p className="font-medium text-slate-800">{w.owner.fullName}</p>
                      <p className="text-[12px] text-slate-500">{w.owner.email}</p>
                    </Td>
                    <Td>
                      <p className="text-slate-800">{w.label}</p>
                      <p className="flex items-center gap-1 font-mono text-[12px] text-slate-500">
                        {maskAddress(w.address)} <CopyButton value={w.address} className="h-6 w-6" />
                      </p>
                    </Td>
                    <Td>{NETWORK_LABEL[w.network]}</Td>
                    <Td className="whitespace-nowrap">{w.bankAccount ? `${w.bankAccount.bankName} ****${w.bankAccount.accountLast4}` : '—'}</Td>
                    <Td>
                      {w.isVerified ? (
                        <span title={w.verificationNote ?? ''}><Badge tone="green"><BadgeCheck className="h-3 w-3" /> Verified</Badge></span>
                      ) : (
                        <Badge tone="amber">Unverified</Badge>
                      )}
                    </Td>
                    <Td>{w._count.transactions}</Td>
                    <Td className="whitespace-nowrap text-slate-500">{formatDate(w.createdAt)}</Td>
                    {isAdmin && (
                      <Td>
                        <div className="flex justify-end gap-1">
                          {w.isVerified ? (
                            <Button size="sm" variant="ghost" onClick={() => act(() => api.patch(`/admin/wallets/${w.id}/verify`, { isVerified: false }), 'Verification revoked', () => undefined)}>Revoke</Button>
                          ) : (
                            <Button size="sm" variant="secondary" onClick={() => setVerifying(w)}>Verify</Button>
                          )}
                          <IconButton label="Remove wallet" className="hover:text-rose-600" onClick={() => setRemoving(w)}><Trash2 className="h-4 w-4" /></IconButton>
                        </div>
                      </Td>
                    )}
                  </tr>
                ))}
          </Table>
        </div>
      )}
      <AddWalletModal open={adding} onClose={() => setAdding(false)} onDone={refresh} />
      <Modal
        open={!!verifying}
        onClose={() => setVerifying(null)}
        size="sm"
        title="Verify wallet ownership"
        description="Confirm the customer controls this address (e.g. a signed message) before marking it verified."
        footer={
          <>
            <Button variant="secondary" onClick={() => setVerifying(null)}>Cancel</Button>
            <Button loading={busy} onClick={() => act(() => api.patch(`/admin/wallets/${verifying!.id}/verify`, { isVerified: true, verificationNote: note }), 'Wallet verified', () => setVerifying(null))}>Mark verified</Button>
          </>
        }
      >
        <Field label="Verification method" required>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </Modal>
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        loading={busy}
        tone="danger"
        title="Remove wallet?"
        confirmLabel="Remove"
        message={removing?._count.transactions ? 'This wallet has transactions and cannot be removed.' : `Remove ${removing?.label} (${removing ? maskAddress(removing.address) : ''})?`}
        onConfirm={() => act(() => api.delete(`/admin/wallets/${removing!.id}`), 'Wallet removed', () => setRemoving(null))}
      />
    </div>
  );
}
