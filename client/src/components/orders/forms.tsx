import { Field } from '@/components/ui';
import { AddressAutocomplete } from '@/components/AddressAutocomplete';
import { FREQUENCY_LABEL, isValidRouting } from '@/lib/format';
import type { PaymentFrequency } from '@/types';

export interface BankAccountValues {
  bankName: string;
  accountHolderName: string;
  accountType: 'CHECKING' | 'SAVINGS';
  currency: string;
  bankAddress: string;
  accountNumber: string;
  routingNumber: string;
  verificationReference: string;
}

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD'];

export const emptyBankAccount = (holder = ''): BankAccountValues => ({
  bankName: '',
  accountHolderName: holder,
  accountType: 'CHECKING',
  currency: 'USD',
  bankAddress: '',
  accountNumber: '',
  routingNumber: '',
  verificationReference: '',
});

export function validateBankAccount(v: BankAccountValues, requireNumber = true) {
  const e: Record<string, string> = {};
  if (v.bankName.trim().length < 2) e.bankName = 'Enter the bank name';
  if (v.accountHolderName.trim().length < 2) e.accountHolderName = 'Enter the account holder name';
  if (v.bankAddress.trim().length < 5) e.bankAddress = 'Enter the bank address';
  if (!/^[A-Z]{3}$/.test(v.currency)) e.currency = 'Choose the account currency';
  if (requireNumber || v.accountNumber) {
    if (!/^\d{6,17}$/.test(v.accountNumber.trim())) e.accountNumber = 'Account number must be 6–17 digits';
  }
  if (!/^\d{9}$/.test(v.routingNumber.trim())) e.routingNumber = 'Routing number must be 9 digits';
  else if (!isValidRouting(v.routingNumber.trim())) e.routingNumber = 'Routing number checksum is invalid';
  return e;
}

export function BankAccountFields({
  value,
  onChange,
  errors,
  accountNumberOptional,
}: {
  value: BankAccountValues;
  onChange: (v: BankAccountValues) => void;
  errors: Record<string, string>;
  accountNumberOptional?: boolean;
}) {
  const set = (k: keyof BankAccountValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange({ ...value, [k]: e.target.value });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Bank name" required error={errors.bankName}>
        <input className="input" value={value.bankName} onChange={set('bankName')} placeholder="Example Bank" />
      </Field>
      <Field label="Account holder" required error={errors.accountHolderName}>
        <input className="input" value={value.accountHolderName} onChange={set('accountHolderName')} />
      </Field>
      <Field
        label="Account number"
        required={!accountNumberOptional}
        error={errors.accountNumber}
        hint={accountNumberOptional ? 'Leave blank to keep the current number' : 'Stored encrypted; only the last 4 digits are displayed'}
      >
        <input className="input font-mono" inputMode="numeric" autoComplete="off" value={value.accountNumber} onChange={set('accountNumber')} placeholder="••••••••" />
      </Field>
      <Field label="Routing number" required error={errors.routingNumber}>
        <input className="input font-mono" inputMode="numeric" maxLength={9} autoComplete="off" value={value.routingNumber} onChange={set('routingNumber')} placeholder="9 digits" />
      </Field>
      <Field label="Bank address" required error={errors.bankAddress} className="sm:col-span-2" hint="Start typing to search, or enter it manually">
        <AddressAutocomplete value={value.bankAddress} onChange={(v) => onChange({ ...value, bankAddress: v })} error={!!errors.bankAddress} placeholder="1801 Main St., Kansas City, MO 64108" />
      </Field>
      <Field label="Beneficiary account currency" required error={errors.currency}>
        <select className="input" value={value.currency} onChange={set('currency')}>
          {CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Account type">
        <select className="input" value={value.accountType} onChange={set('accountType')}>
          <option value="CHECKING">Checking</option>
          <option value="SAVINGS">Savings</option>
        </select>
      </Field>
      <Field label="Verification reference" hint="Reference from the bank's authorized onboarding process">
        <input className="input" value={value.verificationReference} onChange={set('verificationReference')} placeholder="e.g. BNK-20261208-0042" />
      </Field>
    </div>
  );
}

export interface ScheduleValues {
  frequency: PaymentFrequency;
  firstPaymentDate: string;
  amount: string;
}

export const validateSchedule = (s: ScheduleValues) => {
  const e: Record<string, string> = {};
  if (!s.firstPaymentDate) e.firstPaymentDate = 'Choose the first payment date';
  if (s.amount && !(Number(s.amount.replace(/,/g, '')) > 0)) e.amount = 'Amount must be a positive number';
  return e;
};

export const scheduleToPayload = (s: ScheduleValues) => ({
  frequency: s.frequency,
  firstPaymentDate: s.firstPaymentDate,
  amount: s.amount ? Number(s.amount.replace(/,/g, '')) : null,
  currency: 'USD',
  isActive: true,
});

export function ScheduleFields({ value, onChange, errors }: { value: ScheduleValues; onChange: (v: ScheduleValues) => void; errors: Record<string, string> }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-4">
      <Field label="Frequency" required>
        <select className="input" value={value.frequency} onChange={(e) => onChange({ ...value, frequency: e.target.value as PaymentFrequency })}>
          {(Object.keys(FREQUENCY_LABEL) as PaymentFrequency[]).map((f) => (
            <option key={f} value={f}>
              {FREQUENCY_LABEL[f]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="First payment date" required error={errors.firstPaymentDate}>
        <input type="date" className="input min-w-0" value={value.firstPaymentDate} onChange={(e) => onChange({ ...value, firstPaymentDate: e.target.value })} />
      </Field>
      <Field label="Amount (USD)" error={errors.amount} hint="Optional">
        <input className="input" inputMode="decimal" value={value.amount} onChange={(e) => onChange({ ...value, amount: e.target.value })} placeholder="1,250.00" />
      </Field>
    </div>
  );
}

