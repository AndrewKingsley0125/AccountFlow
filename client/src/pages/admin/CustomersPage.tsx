import { useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Ban, Landmark, Pencil, Plus, Trash2, UserCheck } from 'lucide-react';
import { api, errorMessage, fieldErrors, unwrap } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { bankAccountsQuery, qk } from '@/lib/queries';
import { FREQUENCY_LABEL, formatDate, formatDay, formatPhone, money } from '@/lib/format';
import { Avatar, Badge, Button, ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHeader, SearchInput, Skeleton, StatusBadge, Table, Td, Th } from '@/components/ui';
import { BankAccountNumber } from '@/components/BankAccountNumber';
import { isPhoneValid, PhoneInput, phoneFromE164, phoneToE164, type PhoneValue } from '@/components/PhoneInput';
import type { OrderStatus, User } from '@/types';

interface CustomerRow extends User {
  telegramId: string | null;
  counts: { orders: number; bankAccounts: number; wallets: number };
  latestOrder: { id: number; orderNumber: string; status: OrderStatus } | null;
}

function CustomerForm({ customer, onClose, onSaved }: { customer: CustomerRow | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    fullName: customer?.fullName ?? '',
    email: customer?.email ?? '',
    telegramId: customer?.telegramId ?? '',
  });
  const [editedPhone, setEditedPhone] = useState<PhoneValue>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function save() {
    const hasNumber = !!editedPhone?.national.trim();
    if (editedPhone && hasNumber && !isPhoneValid(editedPhone)) {
      setErrors({ phone: 'Enter a valid phone number for the selected country' });
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      const details = {
        ...form,
        phone: editedPhone ? (hasNumber ? phoneToE164(editedPhone) : null) : undefined,
        telegramId: form.telegramId.trim() || null,
      };
      if (customer) {
        await api.patch('/admin/customers/' + customer.id, details);
      } else {
        await api.post('/admin/customers', details);
      }
      toast.success(customer ? 'Customer updated' : 'Customer created');
      onSaved();
      onClose();
    } catch (error) {
      setErrors(fieldErrors(error));
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={customer ? 'Edit customer' : 'Add customer'} footer={
      <>
        <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button onClick={save} loading={busy}>{customer ? 'Save changes' : 'Add customer'}</Button>
      </>
    }>
      <div className="space-y-4">
        <Field label="Full name" required error={errors.fullName}>
          <input className="input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} maxLength={120} />
        </Field>
        <Field label="Email" required error={errors.email}>
          <input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} maxLength={191} />
        </Field>
        <Field label="Phone" error={errors.phone}>
          <PhoneInput value={editedPhone ?? phoneFromE164(customer?.phone)} onChange={setEditedPhone} error={!!errors.phone} />
        </Field>
        <Field label="Telegram ID" error={errors.telegramId}>
          <input className="input" placeholder="Numeric ID or @username" value={form.telegramId} onChange={(e) => setForm({ ...form, telegramId: e.target.value })} maxLength={64} />
        </Field>
      </div>
    </Modal>
  );
}

function CustomerAccountsModal({ customer, canReveal, onClose }: { customer: CustomerRow; canReveal: boolean; onClose: () => void }) {
  const { data: accounts = [], isPending, isError, refetch } = useQuery(bankAccountsQuery('', String(customer.id)));

  return (
    <Modal open onClose={onClose} title="Customer bank accounts" description={customer.fullName} size="2xl" footer={
      <Button variant="secondary" onClick={onClose}>Close</Button>
    }>
      {isPending ? <Skeleton className="h-20" /> : isError ? (
        <ErrorState message="Could not load this customer's bank accounts." onRetry={() => refetch()} />
      ) : accounts.length ? (
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <Table head={
            <tr>
              <Th>Account name</Th>
              <Th>Bank</Th>
              <Th>Account number</Th>
              <Th>Routing number</Th>
              <Th>Pay schedule</Th>
              <Th>Verification</Th>
            </tr>
          }>
            {accounts.map((account) => (
              <tr key={account.id} className="transition-colors hover:bg-slate-50">
                <Td className="!align-top [overflow-wrap:anywhere]">
                  <p className="font-medium text-slate-800">{account.order.fullName}</p>
                  {account.accountHolderName !== account.order.fullName && (
                    <p className="text-xs text-slate-500">Holder: {account.accountHolderName}</p>
                  )}
                  <p className="text-xs text-slate-500">{account.order.orderNumber}</p>
                </Td>
                <Td className="!align-top [overflow-wrap:anywhere]">
                  <p className="font-medium text-slate-800">{account.bankName}</p>
                  {account.bankAddress && <p className="text-xs text-slate-500">{account.bankAddress}</p>}
                </Td>
                <Td className="!align-top">
                  <BankAccountNumber account={account} canReveal={canReveal} />
                  <p className="whitespace-nowrap text-xs text-slate-500">
                    {account.accountType === 'CHECKING' ? 'Checking' : 'Savings'} · {account.currency}
                  </p>
                </Td>
                <Td className="whitespace-nowrap !align-top font-mono">{account.routingNumber}</Td>
                <Td className="!align-top">
                  {account.schedule ? (
                    <>
                      <p className="whitespace-nowrap">{FREQUENCY_LABEL[account.schedule.frequency]}{!account.schedule.isActive && ' (inactive)'}</p>
                      <p className="whitespace-nowrap text-xs text-slate-500">First: {formatDay(account.schedule.firstPaymentDate)}</p>
                      {account.nextPaymentDate && <p className="whitespace-nowrap text-xs text-slate-500">Next: {formatDay(account.nextPaymentDate)}</p>}
                      {account.schedule.amount !== null && <p className="text-xs text-slate-500">{money(account.schedule.amount, account.schedule.currency)}</p>}
                    </>
                  ) : '—'}
                </Td>
                <Td className="!align-top [overflow-wrap:anywhere]">
                  <p className="whitespace-nowrap">{formatDate(account.verifiedAt)}</p>
                  {account.verifiedBy && <p className="text-xs text-slate-500">{account.verifiedBy.fullName}</p>}
                  {account.verificationReference && <p className="text-xs text-slate-500">{account.verificationReference}</p>}
                </Td>
              </tr>
            ))}
          </Table>
        </div>
      ) : <EmptyState title="No bank accounts for this customer" />}
    </Modal>
  );
}

export default function CustomersPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [accountCustomer, setAccountCustomer] = useState<CustomerRow | null>(null);
  const [editing, setEditing] = useState<CustomerRow | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<CustomerRow | null>(null);
  const [toggling, setToggling] = useState<CustomerRow | null>(null);
  const [busy, setBusy] = useState(false);
  const { data = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['customers', search],
    queryFn: () => unwrap(api.get<{ customers: CustomerRow[] }>('/admin/customers', { params: { search: search || undefined } })).then((d) => d.customers),
    placeholderData: (p) => p,
  });

  function refreshCustomers() {
    void qc.invalidateQueries({ queryKey: qk.customerDirectory, refetchType: 'all' });
    for (const key of ['customers', 'admin-orders', 'admin-order', 'admin-stats', 'bank-accounts', 'wallets', 'schedules', 'transactions', 'audit']) {
      void qc.invalidateQueries({ queryKey: [key] });
    }
  }

  async function deleteCustomer() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api.delete('/admin/customers/' + deleting.id);
      toast.success('Customer deleted');
      refreshCustomers();
      setDeleting(null);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function toggle() {
    if (!toggling) return;
    setBusy(true);
    try {
      await api.patch(`/admin/users/${toggling.id}/status`, { isActive: !toggling.isActive });
      toast.success(toggling.isActive ? 'Customer disabled' : 'Customer re-enabled');
      refreshCustomers();
      setToggling(null);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader title="Customers" actions={
        <>
          <SearchInput value={search} onChange={setSearch} placeholder="Search customers…" className="w-64" />
          {isAdmin && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEditing(null)}>Add customer</Button>}
        </>
      } />
      {isError ? (
        <ErrorState message="Could not load customers." onRetry={() => refetch()} />
      ) : (
        <div className="card overflow-hidden">
          <Table
            head={
              <tr>
                <Th>Customer</Th>
                <Th>Phone</Th>
                <Th>Telegram ID</Th>
                <Th>Orders</Th>
                <Th>Latest order</Th>
                <Th>Accounts</Th>
                <Th>Joined</Th>
                {isAdmin && <Th>Actions</Th>}
              </tr>
            }
            empty={!isLoading && data.length === 0 ? <EmptyState title="No customers found" /> : undefined}
          >
            {isLoading
              ? Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <Td colSpan={isAdmin ? 8 : 7}><Skeleton className="h-8" /></Td>
                  </tr>
                ))
              : data.map((c) => {
                const hasLinkedRecords = Object.values(c.counts).some((count) => count > 0);
                return (
                  <tr key={c.id} className={clsx('transition-colors hover:bg-slate-50 focus-within:bg-slate-50', !c.isActive && 'opacity-60')}>
                    <Td>
                      <div className="flex items-center gap-3">
                        <Avatar name={c.fullName} />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-medium text-slate-800">{c.fullName}</p>
                            {!c.isActive && <Badge tone="red">Disabled</Badge>}
                          </div>
                          <p className="text-[12px] text-slate-500">{c.email}</p>
                        </div>
                      </div>
                    </Td>
                    <Td className="whitespace-nowrap">{formatPhone(c.phone)}</Td>
                    <Td className="whitespace-nowrap">{c.telegramId ?? '—'}</Td>
                    <Td>{c.counts.orders}</Td>
                    <Td>
                      {c.latestOrder ? (
                        <Link to={`/admin/orders?order=${c.latestOrder.id}`} className="flex items-center gap-2 hover:underline">
                          <span className="font-medium">{c.latestOrder.orderNumber}</span>
                          <StatusBadge status={c.latestOrder.status} />
                        </Link>
                      ) : (
                        '—'
                      )}
                    </Td>
                    <Td>
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Landmark aria-hidden="true" className="h-3.5 w-3.5" />}
                        onClick={() => setAccountCustomer(c)}
                        aria-label={'View accounts for ' + c.fullName + ' (' + c.counts.bankAccounts + ')'}
                        aria-haspopup="dialog"
                      >
                        View accounts
                        <Badge>{c.counts.bankAccounts}</Badge>
                      </Button>
                    </Td>
                    <Td className="whitespace-nowrap">{formatDate(c.createdAt)}</Td>
                    {isAdmin && (
                      <Td>
                        <div className="flex items-center gap-2">
                          <Button size="sm" variant="secondary" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditing(c)}>
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            className={c.isActive ? '!text-amber-700' : '!text-emerald-700'}
                            icon={c.isActive ? <Ban className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                            onClick={() => setToggling(c)}
                          >
                            {c.isActive ? 'Disable' : 'Enable'}
                          </Button>
                          <span title={hasLinkedRecords ? 'Disable this customer to preserve linked records' : undefined}>
                            <Button
                              size="sm"
                              variant="secondary"
                              className="!text-rose-700 disabled:!text-slate-400 disabled:pointer-events-none"
                              icon={<Trash2 className="h-3.5 w-3.5" />}
                              disabled={hasLinkedRecords}
                              onClick={() => setDeleting(c)}
                            >
                              Delete
                            </Button>
                          </span>
                        </div>
                      </Td>
                    )}
                  </tr>
                );
              })}
          </Table>
        </div>
      )}
      {accountCustomer && <CustomerAccountsModal customer={accountCustomer} canReveal={isAdmin} onClose={() => setAccountCustomer(null)} />}
      {editing !== undefined && <CustomerForm key={editing?.id ?? 'new'} customer={editing} onClose={() => setEditing(undefined)} onSaved={refreshCustomers} />}
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={deleteCustomer}
        loading={busy}
        tone="danger"
        title="Delete customer?"
        confirmLabel="Delete"
        message={'Permanently delete ' + (deleting?.fullName ?? 'this customer') + ' from the Customers list?'}
      />
      <ConfirmDialog
        open={!!toggling}
        onClose={() => setToggling(null)}
        onConfirm={toggle}
        loading={busy}
        tone={toggling?.isActive ? 'danger' : 'primary'}
        title={toggling?.isActive ? 'Disable customer?' : 'Enable customer?'}
        confirmLabel={toggling?.isActive ? 'Disable' : 'Enable'}
        message={toggling?.isActive ? `${toggling?.fullName} will be signed out and unable to log in.` : `${toggling?.fullName} will be able to sign in again.`}
      />
    </div>
  );
}
