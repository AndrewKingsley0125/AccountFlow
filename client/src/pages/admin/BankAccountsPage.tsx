import { useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileText, Trash2 } from 'lucide-react';
import { BankAccountNumber } from '@/components/BankAccountNumber';
import { DeleteRecordDialog } from '@/components/DeleteRecordDialog';
import { RibbonCell } from '@/components/ReviewRibbon';
import { useAuth } from '@/lib/auth';
import { bankAccountsQuery, useViewPageRecords } from '@/lib/queries';
import { FREQUENCY_LABEL, formatDate, formatDay, money } from '@/lib/format';
import { Button, EmptyState, ErrorState, ActionButton, InfoItem, Modal, PageHeader, SearchInput, SectionTitle, Skeleton, Table, Td, Th } from '@/components/ui';
import type { BankAccountRow as Row } from '@/types';

function BankAccountDetails({ account, canReveal, onClose }: {
  account: Row;
  canReveal: boolean;
  onClose: () => void;
}) {
  const { owner, order, schedule } = account;
  return (
    <Modal open onClose={onClose} title="Bank account details" size="lg" footer={
      <Button variant="secondary" onClick={onClose}>Close</Button>
    }>
      <div className="space-y-5">
        <section>
          <SectionTitle>Beneficiary Info</SectionTitle>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            <InfoItem label="Beneficiary name">{order.fullName}</InfoItem>
          </dl>
        </section>
        <section className="border-t border-slate-200 pt-5">
          <SectionTitle>Owner Info</SectionTitle>
          {owner ? (
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <InfoItem label="Name">{owner.fullName}</InfoItem>
              <InfoItem label="Email">{owner.email}</InfoItem>
            </dl>
          ) : <p className="text-sm text-slate-500">No customer is linked to this account.</p>}
        </section>
        <section className="border-t border-slate-200 pt-5">
          <SectionTitle>Bank Info</SectionTitle>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            <InfoItem label="Bank">{account.bankName}</InfoItem>
            <InfoItem label="Routing number"><span className="font-mono">{account.routingNumber}</span></InfoItem>
            <InfoItem label="Bank address" className="sm:col-span-2">{account.bankAddress || '—'}</InfoItem>
            <InfoItem label="Bank beneficiary name">{account.accountHolderName}</InfoItem>
            <InfoItem label="Account number"><BankAccountNumber account={account} canReveal={canReveal} /></InfoItem>
            <InfoItem label="Account type">{account.accountType === 'CHECKING' ? 'Checking' : 'Savings'}</InfoItem>
            <InfoItem label="Currency">{account.currency}</InfoItem>
            <InfoItem label="Order">
              <Link className="text-brand-700 hover:underline" to={'/admin/orders?order=' + order.id}>{order.orderNumber}</Link>
            </InfoItem>
            <InfoItem label="Payment schedule">
              {schedule ? FREQUENCY_LABEL[schedule.frequency] + (schedule.isActive ? '' : ' (inactive)') : '—'}
            </InfoItem>
            {schedule && (
              <>
                <InfoItem label="First payment">{formatDay(schedule.firstPaymentDate)}</InfoItem>
                <InfoItem label="Next payment">{formatDay(account.nextPaymentDate)}</InfoItem>
                <InfoItem label="Scheduled amount">{money(schedule.amount, schedule.currency)}</InfoItem>
              </>
            )}
            <InfoItem label="Verified date">{formatDate(account.verifiedAt)}</InfoItem>
            <InfoItem label="Verified by">{account.verifiedBy?.fullName ?? '—'}</InfoItem>
            <InfoItem label="Verification reference" className="sm:col-span-2">{account.verificationReference || '—'}</InfoItem>
          </dl>
        </section>
      </div>
    </Modal>
  );
}

export default function BankAccountsPage() {
  const { hasRole } = useAuth();
  const [params] = useSearchParams();
  const ownerId = params.get('ownerId') || undefined;
  const location = useLocation();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const canReveal = hasRole('ADMIN');
  const { data = [], isLoading, isError, isPlaceholderData, refetch } = useQuery({
    ...bankAccountsQuery(search, ownerId),
    placeholderData: (previous, query) => query?.queryKey[2] === ownerId ? previous : undefined,
  });
  const showRibbon = useViewPageRecords('BANK_ACCOUNT', isError || isPlaceholderData ? undefined : data);
  const ownerName = data[0]?.owner?.fullName ?? (location.state as { ownerName?: string } | null)?.ownerName;

  return (
    <div>
      <PageHeader
        title="Bank Accounts"
        subtitle={ownerId ? (ownerName ? 'Accounts for ' + ownerName : 'Accounts for the selected customer') : 'Verified accounts created through completed orders'}
        actions={
          <>
            {ownerId && <Link to="/admin/bank-accounts" className="text-sm font-semibold text-brand-700 hover:underline">Show all accounts</Link>}
            <SearchInput value={search} onChange={setSearch} placeholder="Search account, owner, bank…" className="w-72" />
          </>
        }
      />
      {isError ? (
        <ErrorState message="Could not load bank accounts." onRetry={() => refetch()} />
      ) : (
        <div className="card overflow-hidden">
          <Table
            head={
              <tr>
                <Th>Beneficiary name</Th>
                <Th>Owner</Th>
                <Th>Bank</Th>
                <Th>Account</Th>
                <Th>Routing</Th>
                <Th>Schedule</Th>
                <Th>Next payment</Th>
                <Th>Order</Th>
                <Th>Verified</Th>
                <Th>Actions</Th>
              </tr>
            }
            empty={!isLoading && data.length === 0 ? (
              <EmptyState
                title={search ? 'No matching bank accounts' : ownerId ? 'No accounts for this customer' : 'No bank accounts yet'}
                description={search ? undefined : 'Accounts appear here once orders are completed.'}
              />
            ) : undefined}
          >
            {isLoading
              ? Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}><Td colSpan={10}><Skeleton className="h-8" /></Td></tr>
                ))
              : data.map((a) => (
                  <tr key={a.id}>
                    <RibbonCell label={showRibbon(a) ? 'NEW' : undefined} className="font-medium text-slate-800">{a.order.fullName}</RibbonCell>
                    <Td>
                      {a.owner ? (
                        <>
                          <p className="font-medium text-slate-800">{a.owner.fullName}</p>
                          <p className="text-[12px] text-slate-500">{a.owner.email}</p>
                        </>
                      ) : '—'}
                    </Td>
                    <Td>
                      {a.bankName}
                      <p className="text-[12px] text-slate-500">
                        {a.accountType === 'CHECKING' ? 'Checking' : 'Savings'} · {a.currency}
                      </p>
                      {a.bankAddress && <p className="max-w-[220px] truncate text-[12px] text-slate-400" title={a.bankAddress}>{a.bankAddress}</p>}
                    </Td>
                    <Td><BankAccountNumber account={a} canReveal={canReveal} /></Td>
                    <Td className="font-mono">{a.routingNumber}</Td>
                    <Td className="whitespace-nowrap">{a.schedule ? FREQUENCY_LABEL[a.schedule.frequency] : '—'}</Td>
                    <Td className="whitespace-nowrap">{formatDay(a.nextPaymentDate)}</Td>
                    <Td><Link className="font-medium text-brand-700 hover:underline" to={`/admin/orders?order=${a.order.id}`}>{a.order.orderNumber}</Link></Td>
                    <Td className="whitespace-nowrap text-slate-500">{formatDate(a.verifiedAt)}</Td>
                    <Td className="whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <ActionButton label="View bank account details" tone="blue" aria-haspopup="dialog" onClick={() => setSelected(a)}>
                          <FileText aria-hidden="true" className="h-4 w-4" />
                        </ActionButton>
                        {canReveal && <ActionButton label="Delete bank account" tone="red" aria-haspopup="dialog" onClick={() => setDeleting(a)}><Trash2 aria-hidden="true" className="h-4 w-4" /></ActionButton>}
                      </div>
                    </Td>
                  </tr>
                ))}
          </Table>
        </div>
      )}
      {selected && <BankAccountDetails key={selected.id} account={selected} canReveal={canReveal} onClose={() => setSelected(null)} />}
      {deleting && (
        <DeleteRecordDialog target={{ resource: 'bank-accounts', id: deleting.id, label: `${deleting.bankName} · ${deleting.order.fullName} · ••••${deleting.accountLast4}` }} onClose={() => setDeleting(null)} />
      )}
    </div>
  );
}
