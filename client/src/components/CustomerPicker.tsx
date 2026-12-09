import { useEffect, useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { customerDirectoryQuery } from '@/lib/queries';

export function CustomerPicker({ value, onChange, label, error }: {
  value: number | null;
  onChange: (id: number | null) => void;
  label: string;
  error?: boolean;
}) {
  const listId = useId();
  const { data: customers, isPending, isError } = useQuery(customerDirectoryQuery);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const selected = customers?.find((customer) => customer.id === value);
  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (customers ?? []).filter((customer) => {
    const text = (customer.fullName + ' ' + customer.email).toLowerCase();
    return terms.every((term) => text.includes(term));
  }).slice(0, 25);

  useEffect(() => {
    if (value !== null && customers && !selected) onChange(null);
  }, [customers, onChange, selected, value]);

  const activeId = open && matches[active] ? listId + '-' + matches[active].id : undefined;
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  function select(id: number) {
    onChange(id);
    setSearch('');
    setActive(-1);
    setOpen(false);
  }

  return (
    <div className="relative">
      <input
        className={clsx('input', error && 'input-error')}
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={activeId}
        aria-invalid={error || undefined}
        autoComplete="off"
        placeholder="Search by name or email"
        value={selected?.fullName ?? search}
        onFocus={(event) => {
          if (selected) event.currentTarget.select();
          setOpen(true);
        }}
        onBlur={() => { setOpen(false); setActive(-1); }}
        onChange={(event) => {
          onChange(null);
          setSearch(event.target.value);
          setActive(-1);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
            const last = matches.length - 1;
            if (last < 0) return;
            setActive((index) => event.key === 'ArrowDown' ? Math.min(index + 1, last) : index <= 0 ? last : index - 1);
          } else if (event.key === 'Enter' && open && matches[active]) {
            event.preventDefault();
            select(matches[active].id);
          } else if (event.key === 'Escape' && open) {
            event.stopPropagation();
            setOpen(false);
            setActive(-1);
          }
        }}
      />
      {open && (
        <div className="absolute inset-x-0 top-full z-40 mt-1 overflow-hidden rounded-xl bg-white shadow-lift ring-1 ring-slate-200">
          <ul id={listId} role="listbox" aria-label={label + ' suggestions'} className="max-h-56 overflow-y-auto py-1">
            {matches.map((customer, index) => (
              <li
                key={customer.id}
                id={listId + '-' + customer.id}
                role="option"
                aria-selected={customer.id === value}
                className={clsx('cursor-pointer px-3 py-2 text-sm', index === active ? 'bg-brand-50' : 'hover:bg-slate-50')}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => select(customer.id)}
              >
                <div className="font-medium text-slate-800">{customer.fullName}</div>
                <div className="truncate text-xs text-slate-500">{customer.email}</div>
              </li>
            ))}
          </ul>
          {!matches.length && (
            <p role="status" className="px-3 pb-2 text-sm text-slate-500">
              {isPending ? 'Loading customers…' : isError ? 'Unable to load customers' : 'No matching customers'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
