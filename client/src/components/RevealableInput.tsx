import { useState, type ComponentPropsWithoutRef } from 'react';
import clsx from 'clsx';
import { Eye, EyeOff } from 'lucide-react';
import { IconButton } from '@/components/ui';

export function RevealableInput({ label, className, ...props }: Omit<ComponentPropsWithoutRef<'input'>, 'type'> & { label: string }) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;

  return (
    <div className="relative">
      <input {...props} aria-label={label} type={visible ? 'text' : 'password'} className={clsx('input pr-10', className)} />
      <IconButton
        label={`${visible ? 'Hide' : 'Show'} ${label}`}
        className="absolute right-1 top-1/2 -translate-y-1/2"
        disabled={props.disabled}
        onClick={() => setVisible((shown) => !shown)}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </IconButton>
    </div>
  );
}
