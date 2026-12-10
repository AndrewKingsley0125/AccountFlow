import { useState } from 'react';
import { toast } from 'sonner';
import { AddressAutocomplete } from '@/components/AddressAutocomplete';
import { isPhoneValid, PhoneInput, phoneFromE164, phoneToE164, type PhoneValue } from '@/components/PhoneInput';
import { Button, ErrorState, Field, Modal, Skeleton } from '@/components/ui';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { useOrderDetail } from '@/lib/queries';
import type { OrderRef } from '@/types';

type OrderFields = { fullName: string; bankEmail: string; recoveryPhone: string; address: string };

export function EditOrderModal({ order, onClose, onDone }: { order: OrderRef; onClose: () => void; onDone: () => void }) {
  const { data, isLoading, refetch } = useOrderDetail(order.id);
  const [draft, setDraft] = useState<Partial<Omit<OrderFields, 'recoveryPhone'>>>({});
  const [phone, setPhone] = useState<PhoneValue>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!data || busy) return;

    const changes: Partial<OrderFields> = {};
    const fullName = draft.fullName?.trim();
    const bankEmail = draft.bankEmail?.trim().toLowerCase();
    const address = draft.address?.trim();
    if (fullName !== undefined && fullName !== data.fullName) changes.fullName = fullName;
    if (bankEmail !== undefined && bankEmail !== (data.bankEmail ?? '')) changes.bankEmail = bankEmail;
    if (address !== undefined && address !== (data.address ?? '')) changes.address = address;
    if (phone) {
      const original = phoneFromE164(data.recoveryPhone);
      if (phone.country !== original.country || phone.national.trim() !== original.national.trim()) {
        if (!isPhoneValid(phone)) {
          setErrors({ recoveryPhone: 'Enter a valid phone number for the selected country' });
          return;
        }
        const recoveryPhone = phoneToE164(phone);
        if (recoveryPhone !== data.recoveryPhone) changes.recoveryPhone = recoveryPhone;
      }
    }
    if (!Object.keys(changes).length) {
      onClose();
      return;
    }

    setBusy(true);
    setErrors({});
    try {
      await api.patch(`/admin/orders/${order.id}/details`, changes);
      toast.success(`${order.orderNumber} updated`);
      onDone();
      onClose();
    } catch (error) {
      setErrors(fieldErrors(error));
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={() => { if (!busy) onClose(); }} size="lg" title="Edit order" description={order.orderNumber} footer={
      <>
        <Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button loading={busy} disabled={!data} onClick={save}>Save changes</Button>
      </>
    }>
      {isLoading ? <Skeleton className="h-40" /> : !data ? (
        <ErrorState message="Could not load this order." onRetry={() => refetch()} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Beneficiary name" className="sm:col-span-2" required error={errors.fullName}>
            <input aria-label="Beneficiary name" className="input" value={draft.fullName ?? data.fullName} onChange={(e) => setDraft({ ...draft, fullName: e.target.value })} maxLength={120} />
          </Field>
          <Field label="Email" error={errors.bankEmail}>
            <input aria-label="Email" className="input" type="email" autoComplete="off" value={draft.bankEmail ?? data.bankEmail ?? ''} onChange={(e) => setDraft({ ...draft, bankEmail: e.target.value })} maxLength={191} />
          </Field>
          <Field label="Phone" error={errors.recoveryPhone}>
            <PhoneInput value={phone ?? phoneFromE164(data.recoveryPhone)} onChange={setPhone} error={!!errors.recoveryPhone} />
          </Field>
          <Field label="Address" className="sm:col-span-2" error={errors.address}>
            <AddressAutocomplete kind="order" value={draft.address ?? data.address ?? ''} onChange={(address) => setDraft({ ...draft, address })} error={!!errors.address} placeholder="Search by street, city, or ZIP code" />
          </Field>
        </div>
      )}
    </Modal>
  );
}
