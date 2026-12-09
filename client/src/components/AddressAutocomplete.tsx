import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Loader2, MapPin } from 'lucide-react';

/**
 * Address autocomplete backed by OpenStreetMap Nominatim (free, no API key).
 * The typed text is sent to nominatim.openstreetmap.org to fetch suggestions.
 * Debounced and rate-limited to respect its usage policy.
 */
interface NominatimAddress {
  house_number?: string;
  road?: string;
  suburb?: string;
  neighbourhood?: string;
  city?: string;
  town?: string;
  village?: string;
  county?: string;
  state?: string;
  postcode?: string;
  country?: string;
}
interface NominatimResult {
  place_id: number;
  display_name: string;
  address?: NominatimAddress;
}

/** Build a clean single-line address from Nominatim's structured parts. */
function formatAddress(r: NominatimResult): string {
  const a = r.address;
  if (!a) return r.display_name;
  const line1 = [a.house_number, a.road].filter(Boolean).join(' ') || a.suburb || a.neighbourhood;
  const city = a.city || a.town || a.village || a.county;
  const parts = [line1, city, a.state, a.postcode, a.country].filter(Boolean);
  return parts.join(', ');
}

export function AddressAutocomplete({
  value,
  onChange,
  error,
  placeholder,
  id,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: boolean;
  placeholder?: string;
  id?: string;
}) {
  const [items, setItems] = useState<{ id: number; label: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const controller = useRef<AbortController>();
  const justPicked = useRef(false);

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
    if (q.trim().length < 4) {
      setItems([]);
      setOpen(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    timer.current = setTimeout(async () => {
      const ctrl = new AbortController();
      controller.current = ctrl;
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&accept-language=en&q=${encodeURIComponent(q)}`;
        const res = await fetch(url, { signal: ctrl.signal });
        const data = (await res.json()) as NominatimResult[];
        const seen = new Set<string>();
        const options = data
          .map((r) => ({ id: r.place_id, label: formatAddress(r) }))
          .filter((o) => o.label && !seen.has(o.label) && seen.add(o.label));
        setItems(options);
        setOpen(options.length > 0);
        setActive(-1);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setItems([]);
          setOpen(false);
        }
      } finally {
        setLoading(false);
      }
    }, 450); // debounce ≈ Nominatim's 1 req/sec policy
  }

  function pick(label: string) {
    justPicked.current = true;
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
          placeholder={placeholder}
          onChange={(e) => {
            onChange(e.target.value);
            if (justPicked.current) {
              justPicked.current = false;
              return;
            }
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
              pick(items[active].label);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
        {loading && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400" />}
      </div>
      {open && items.length > 0 && (
        <ul className="absolute left-0 right-0 top-full z-40 mt-1 max-h-60 animate-fade-in overflow-y-auto rounded-xl bg-white py-1 shadow-lift ring-1 ring-slate-200" role="listbox">
          {items.map((o, i) => (
            <li key={o.id}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(o.label)}
                className={clsx('flex w-full items-start gap-2 px-3 py-2 text-left text-[13px] text-slate-700', i === active ? 'bg-brand-50' : 'hover:bg-slate-50')}
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span>{o.label}</span>
              </button>
            </li>
          ))}
          <li className="px-3 pt-1 text-[10.5px] text-slate-400">Suggestions by OpenStreetMap</li>
        </ul>
      )}
    </div>
  );
}
