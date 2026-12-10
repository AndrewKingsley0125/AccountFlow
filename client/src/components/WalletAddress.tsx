import { CopyButton } from '@/components/ui';

export function WalletAddress({ address }: { address: string }) {
  return (
    <div className="mt-0.5 flex w-full items-start gap-2 font-mono text-[12.5px] text-slate-500">
      <span className="min-w-0 flex-1 break-all py-0.5 leading-5">{address}</span>
      <CopyButton value={address} label="Copy address" className="h-6 w-6 shrink-0" />
    </div>
  );
}
