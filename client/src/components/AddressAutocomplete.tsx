import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Loader2, MapPin } from 'lucide-react';

import { api } from '@/lib/api';

export function AddressAutocomplete({
  value,
  onChange,
  error,
  placeholder,
  id,
  kind = 'bank',
}: {
  value: string;
  onChange: (v: string) => void;
  error?: boolean;
  placeholder?: string;
  id?: string;
  kind?: 'order' | 'bank';
}) {
  const [items, setItems] = useState<string[]>([]);
  const [provider, setProvider] = useState<'geoapify' | 'arcgis' | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [active, setActive] = useState(-1);
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const controller = useRef<AbortController>();

  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      controller.current?.abort();
    },
    [],
  );

  function search(q: string) {
    clearTimeout(timer.current);
    controller.current?.abort();
    setMessage('');
    if (q.trim().length < 3) {
      setItems([]);
      setOpen(false);
      setLoading(false);
      return;
    }
    setItems([]);
    setOpen(false);
    setLoading(true);
    timer.current = setTimeout(async () => {
      const ctrl = new AbortController();
      controller.current = ctrl;
      try {
        const { data } = await api.post<{ addresses: string[]; provider: 'geoapify' | 'arcgis' | null; unavailable: boolean }>(
          '/admin/addresses/search', { query: q.trim(), kind }, { signal: ctrl.signal },
        );
        if (ctrl.signal.aborted) return;
        setItems(data.addresses);
        setProvider(data.provider);
        if (!data.addresses.length) setMessage(data.unavailable ? 'Address search is unavailable. Enter the address manually.' : 'No matching addresses.');
        setOpen(data.addresses.length > 0);
        setActive(-1);
      } catch {
        if (!ctrl.signal.aborted) {
          setItems([]);
          setOpen(false);
          setMessage('Address search is unavailable. Enter the address manually.');
        }
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 400);
  }

  function pick(label: string) {
    onChange(label);
    setOpen(false);
    setItems([]);
  }

  return (
    <div ref={ref} className="relative">
      <div className="relative">
        <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          id={id}
          className={clsx('input h-10 pl-9', error && 'input-error')}
          value={value}
          autoComplete="off"
          maxLength={255}
          placeholder={placeholder}
          onChange={(e) => {
            onChange(e.target.value);
            search(e.target.value);
          }}
          onFocus={() => items.length && setOpen(true)}
          onKeyDown={(e) => {
            if (!open) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((i) => Math.min(items.length - 1, i + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => Math.max(0, i - 1));
            } else if (e.key === 'Enter' && active >= 0) {
              e.preventDefault();
              pick(items[active]);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
        {loading && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400" />}
      </div>
      {message && <p className="mt-1 text-xs text-slate-500" role="status">{message}</p>}
      {open && items.length > 0 && (
        <ul className="absolute left-0 right-0 top-full z-40 mt-1 max-h-60 animate-fade-in overflow-y-auto rounded-xl bg-white py-1 shadow-lift ring-1 ring-slate-200" role="listbox">
          {items.map((address, i) => (
            <li key={address}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(address)}
                className={clsx('flex w-full items-start gap-2 px-3 py-2 text-left text-[13px] text-slate-700', i === active ? 'bg-brand-50' : 'hover:bg-slate-50')}
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span>{address}</span>
              </button>
            </li>
          ))}
          {provider && <li className="px-3 pt-1 text-[10.5px] text-slate-500">
            {provider === 'geoapify' ? (
              <>Suggestions by <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Geoapify</a>
                {' and '}<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a></>
            ) : <a href="https://www.esri.com/" target="_blank" rel="noreferrer">Powered by Esri</a>}
          </li>}
        </ul>
      )}
    </div>
  );
}
