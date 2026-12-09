import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, ArrowRight, CalendarDays, CheckCircle2, Eye, EyeOff, FilePlus2, Landmark, Wallet } from 'lucide-react';
import { api, errorMessage, unwrap } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FREQUENCY_LABEL, formatDay, maskAddress, money } from '@/lib/format';
import { CUSTOMER_STEPS, STATUS_META, TXN_TONE } from '@/lib/status';
import { Badge, Button, CopyButton, EmptyState, ErrorState, IconButton, PageHeader, Skeleton, StatusBadge } from '@/components/ui';
import type { BankAccount, OrderStatus, Transaction, Wallet as WalletT } from '@/types';

interface Overview {
  accounts: (BankAccount & { order: { orderNumber: string; statusChangedAt: string } })[];
  orders: { id: number; orderNumber: string; status: OrderStatus; holdReason: string | null; createdAt: string; statusChangedAt: string }[];
  wallets: WalletT[];
  recentTransactions: Transaction[];
  upcomingPayment: Transaction | null;
  totals: { paidAmount: string | number; paidCount: number };
}

function daysUntil(d: string) {
  const target = new Date(d);
  const today = new Date();
  const a = Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate());
  const b = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((a - b) / 86_400_000);
}

function AccountNumber({ account }: { account: BankAccount }) {
  const [value, setValue] = useState<string | null>(null);
  async function reveal() {
    try {
      const { data } = await api.post<{ accountNumber: string }>(`/customer/bank-accounts/${account.id}/reveal`);
      setValue(data.accountNumber);
      setTimeout(() => setValue(null), 20_000);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }
  return (
    <span className="flex items-center gap-1 font-mono">
      {value ?? `****${account.accountLast4}`}
      <IconButton label={value ? 'Hide account number' : 'Show account number'} className="h-6 w-6" onClick={() => (value ? setValue(null) : reveal())}>
        {value ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      </IconButton>
    </span>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[12px] text-slate-500">{label}</p>
      <div className="mt-0.5 text-[14px] font-medium text-slate-900">{children}</div>
    </div>
  );
}

function OrderProgress({ order }: { order: Overview['orders'][number] }) {
  const halted = order.status === 'ON_HOLD' || order.status === 'REJECTED';
  const idx = CUSTOMER_STEPS.findIndex((s) => s.status === order.status);
  return (
    <div className="card p-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[13px] text-slate-500">Latest order</p>
          <p className="text-[18px] font-semibold text-slate-900">{order.orderNumber}</p>
        </div>
        <StatusBadge status={order.status} />
      </div>
      {halted ? (
        <div className="mt-4 flex gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-[13px] text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">{STATUS_META[order.status].label}</p>
            <p>{order.holdReason}</p>
            {order.status === 'ON_HOLD' && (
              <Link to="/portal/orders" className="mt-1 inline-block font-medium underline">
                Fix and re-submit
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-4 gap-2">
          {CUSTOMER_STEPS.map((s, i) => (
            <div key={s.status}>
              <div className={`h-1.5 rounded-full ${i <= idx ? (i === idx && order.status !== 'COMPLETED' ? 'bg-brand-500' : 'bg-emerald-500') : 'bg-slate-200'}`} />
              <p className={`mt-2 text-[12px] ${i === idx ? 'font-semibold text-slate-900' : 'text-slate-500'}`}>{s.label}</p>
            </div>
          ))}
        </div>
      )}
      <Link to="/portal/orders" className="mt-5 inline-flex items-center gap-1 text-[13px] font-medium text-brand-600 hover:text-brand-700">
        Track order <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

export default function CustomerDashboard() {
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['customer-overview'], queryFn: () => unwrap(api.get<Overview>('/customer/overview')) });
  const first = user?.fullName.split(' ')[0];

  if (isError) return <ErrorState message="Could not load your dashboard." onRetry={() => refetch()} />;
  if (isLoading || !data)
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-72" />
        <Skeleton className="h-20" />
        <Skeleton className="h-64" />
      </div>
    );

  const account = data.accounts[0];
  const wallet = data.wallets.find((w) => w.bankAccountId === account?.id) ?? data.wallets[0];
  const openOrder = data.orders.find((o) => o.status !== 'COMPLETED' && o.status !== 'REJECTED') ?? (!account ? data.orders[0] : undefined);

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={`Welcome back, ${first}!`}
        actions={
          <Link to="/portal/submit">
            <Button variant={account ? 'secondary' : 'primary'} icon={<FilePlus2 className="h-4 w-4" />}>
              New order
            </Button>
          </Link>
        }
      />

      {!account && data.orders.length === 0 && (
        <div className="card">
          <EmptyState
            icon={<Landmark className="h-5 w-5" />}
            title="Order your bank account"
            description="It takes about 3 minutes. You'll need your driver's license and access to the email you want to use with the bank."
            action={
              <Link to="/portal/submit">
                <Button icon={<FilePlus2 className="h-4 w-4" />}>Start application</Button>
              </Link>
            }
          />
        </div>
      )}

      {account && (
        <>
          <div className="mb-5 flex items-center gap-4 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
              <CheckCircle2 className="h-6 w-6" />
            </span>
            <div>
              <p className="text-[15px] font-semibold text-slate-900">Your bank account is ready!</p>
              <p className="text-[13px] text-slate-600">Your order {account.order.orderNumber} has been completed.</p>
            </div>
          </div>

          <div className="card grid gap-0 md:grid-cols-2">
            <div className="flex gap-4 border-b border-slate-100 p-6 md:border-b-0 md:border-r">
              <Landmark className="mt-0.5 h-6 w-6 shrink-0 text-slate-700" />
              <div className="flex-1 space-y-4">
                <p className="text-[15px] font-semibold text-slate-900">Bank Account</p>
                <Detail label="Bank Name">{account.bankName}</Detail>
                <Detail label="Account Number">
                  <AccountNumber account={account} />
                </Detail>
                <Detail label="Routing Number">
                  <span className="flex items-center gap-1 font-mono">
                    {account.routingNumber} <CopyButton value={account.routingNumber} className="h-6 w-6" />
                  </span>
                </Detail>
                <Detail label="Account Type">{account.accountType === 'CHECKING' ? 'Checking' : 'Savings'}</Detail>
                <Detail label="Beneficiary Account Currency">{account.currency}</Detail>
                {account.bankAddress && <Detail label="Bank Address">{account.bankAddress}</Detail>}
              </div>
            </div>
            <div className="space-y-6 p-6">
              <div className="flex gap-4">
                <CalendarDays className="mt-0.5 h-6 w-6 shrink-0 text-slate-700" />
                <div>
                  <p className="text-[15px] font-semibold text-slate-900">Payment Schedule</p>
                  {account.schedule ? (
                    <>
                      <p className="text-[13.5px] font-medium text-slate-800">{FREQUENCY_LABEL[account.schedule.frequency]}</p>
                      <p className="text-[12.5px] text-slate-500">First Pay Date: {formatDay(account.schedule.firstPaymentDate)}</p>
                      {account.schedule.amount && <p className="text-[12.5px] text-slate-500">Amount: {money(account.schedule.amount, account.schedule.currency)}</p>}
                    </>
                  ) : (
                    <p className="text-[13.5px] text-slate-500">Being configured</p>
                  )}
                </div>
              </div>
              <div className="flex gap-4">
                <Wallet className="mt-0.5 h-6 w-6 shrink-0 text-slate-700" />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-slate-900">Wallet Address</p>
                  {wallet ? (
                    <p className="flex items-center justify-between gap-2 font-mono text-[13.5px] text-slate-700">
                      {maskAddress(wallet.address)}
                      <CopyButton value={wallet.address} label="Copy wallet address" />
                    </p>
                  ) : (
                    <p className="text-[13.5px] text-slate-500">No verified wallet yet</p>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-3">
            <div className="card p-6">
              <p className="text-[13px] text-slate-500">Upcoming payment</p>
              {account.nextPaymentDate ? (
                <>
                  <p className="mt-1 text-[28px] font-bold tracking-tight text-slate-900">
                    {(() => {
                      const d = daysUntil(account.nextPaymentDate);
                      return d <= 0 ? 'Today' : d === 1 ? 'Tomorrow' : `in ${d} days`;
                    })()}
                  </p>
                  <p className="text-[13px] text-slate-500">
                    {formatDay(account.nextPaymentDate)}
                    {account.schedule?.amount && <> · {money(account.schedule.amount, account.schedule.currency)}</>}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-[15px] font-medium text-slate-700">No payments scheduled</p>
              )}
              <div className="mt-4 border-t border-slate-100 pt-3 text-[12.5px] text-slate-500">
                Received to date: <span className="font-semibold text-slate-800">{money(data.totals.paidAmount)}</span> in {data.totals.paidCount} payment{data.totals.paidCount === 1 ? '' : 's'}
              </div>
            </div>
            <div className="card lg:col-span-2">
              <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                <p className="text-[15px] font-semibold text-slate-900">Recent activity</p>
                <Link to="/portal/payments" className="text-[13px] font-medium text-brand-600 hover:text-brand-700">
                  View all
                </Link>
              </div>
              {data.recentTransactions.length === 0 ? (
                <EmptyState title="No payments yet" description="Payments will appear here once your schedule starts." className="py-8" />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {data.recentTransactions.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-3 px-6 py-3 text-[13.5px]">
                      <div>
                        <p className="font-medium text-slate-800">{t.type === 'TRANSFER' ? `Transfer to ${t.wallet ? maskAddress(t.wallet.address) : 'wallet'}` : (t.description ?? 'Payment')}</p>
                        <p className="text-[12px] text-slate-500">{formatDay(t.scheduledFor ?? t.processedAt ?? t.createdAt)}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <Badge tone={TXN_TONE[t.status]}>{t.status.charAt(0) + t.status.slice(1).toLowerCase()}</Badge>
                        <span className="w-24 text-right font-semibold tabular-nums text-slate-900">{money(t.amount, t.currency)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}

      {openOrder && (
        <div className={account ? 'mt-5' : ''}>
          <OrderProgress order={openOrder} />
        </div>
      )}
    </div>
  );
}
