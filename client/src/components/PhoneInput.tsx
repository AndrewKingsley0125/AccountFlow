import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { ChevronDown, Search } from 'lucide-react';
import { getCountries, getCountryCallingCode, isValidPhoneNumber, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

/** Flag emoji from an ISO-3166 alpha-2 code (regional indicator symbols). */
const flagOf = (c: string) => c.toUpperCase().replace(/./g, (ch) => String.fromCodePoint(127397 + ch.charCodeAt(0)));

const regionName = (() => {
  try {
    const dn = new Intl.DisplayNames(['en'], { type: 'region' });
    return (c: string) => dn.of(c) ?? c;
  } catch {
    return (c: string) => c;
  }
})();

const COUNTRIES = getCountries()
  .map((code) => ({ code, name: regionName(code), dial: getCountryCallingCode(code) }))
  .sort((a, b) => a.name.localeCompare(b.name));

export interface PhoneValue {
  country: CountryCode;
  national: string;
}

export const emptyPhone = (country: CountryCode = 'US'): PhoneValue => ({ country, national: '' });
export function phoneFromE164(value?: string | null): PhoneValue {
  if (!value) return emptyPhone();
  const parsed = parsePhoneNumberFromString(value);
  return parsed?.country ? { country: parsed.country, national: parsed.nationalNumber } : { country: 'US', national: value };
}
export const isPhoneValid = (v: PhoneValue) => !!v.national.trim() && isValidPhoneNumber(v.national, v.country);
export const phoneToE164 = (v: PhoneValue) => parsePhoneNumberFromString(v.national, v.country)?.number ?? '';
export const phoneDisplay = (v: PhoneValue) => parsePhoneNumberFromString(v.national, v.country)?.formatInternational() ?? v.national;

export function PhoneInput({ value, onChange, error }: { value: PhoneValue; onChange: (v: PhoneValue) => void; error?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  useEffect(() => {
    if (open) setTimeout(() => searchRef.current?.focus(), 20);
  }, [open]);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return COUNTRIES;
    const digits = s.replace(/\D/g, '');
    return COUNTRIES.filter((c) => c.name.toLowerCase().includes(s) || c.code.toLowerCase().includes(s) || (digits && c.dial.includes(digits)));
  }, [q]);

  const current = COUNTRIES.find((c) => c.code === value.country);

  return (
    <div className="flex gap-2">
      <div ref={ref} className="relative">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={clsx('input h-10 flex w-[118px] items-center gap-1.5 px-2.5', error && 'input-error')}
          aria-label="Country calling code"
          aria-expanded={open}
        >
          <span className="text-base leading-none">{flagOf(value.country)}</span>
          <span className="text-[13px] font-medium">+{current?.dial}</span>
          <ChevronDown className="ml-auto h-4 w-4 text-slate-400" />
        </button>
        {open && (
          <div className="absolute left-0 top-full z-40 mt-1 w-72 animate-fade-in overflow-hidden rounded-xl bg-white shadow-lift ring-1 ring-slate-200">
            <div className="border-b border-slate-100 p-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input ref={searchRef} className="input h-8 pl-8" placeholder="Search country or code" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
            </div>
            <ul className="scrollbar-thin max-h-64 overflow-y-auto py-1" role="listbox">
              {list.length === 0 ? (
                <li className="px-3 py-2 text-[13px] text-slate-400">No match</li>
              ) : (
                list.map((c) => (
                  <li key={c.code}>
                    <button
                      type="button"
                      onClick={() => {
                        onChange({ ...value, country: c.code });
                        setOpen(false);
                        setQ('');
                      }}
                      className={clsx('flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[13px] hover:bg-slate-50', c.code === value.country && 'bg-brand-50')}
                    >
                      <span className="text-base leading-none">{flagOf(c.code)}</span>
                      <span className="flex-1 truncate text-slate-700">{c.name}</span>
                      <span className="text-slate-400">+{c.dial}</span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          </div>
        )}
      </div>
      <input
        className={clsx('input h-10 flex-1', error && 'input-error')}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        value={value.national}
        onChange={(e) => onChange({ ...value, national: e.target.value })}
        placeholder="Phone number"
      />
    </div>
  );
}
