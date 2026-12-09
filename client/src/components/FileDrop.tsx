import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { ImagePlus, RefreshCw, X } from 'lucide-react';

const MAX_MB = 5;
const ACCEPT = ['image/jpeg', 'image/png', 'image/webp'];

export function FileDrop({
  label,
  file,
  onFile,
  error,
  compact,
}: {
  label: string;
  file: File | null;
  onFile: (f: File | null) => void;
  error?: string;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [localError, setLocalError] = useState('');
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function accept(f?: File | null) {
    setLocalError('');
    if (!f) return;
    if (!ACCEPT.includes(f.type)) return setLocalError('Use a JPEG, PNG or WebP image');
    if (f.size > MAX_MB * 1024 * 1024) return setLocalError(`Image must be under ${MAX_MB} MB`);
    onFile(f);
  }

  const shownError = localError || error;

  return (
    <div>
      <p className="label">{label}</p>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          accept(e.dataTransfer.files?.[0]);
        }}
        className={clsx(
          'relative overflow-hidden rounded-xl border-2 border-dashed transition',
          drag ? 'border-brand-500 bg-brand-50' : shownError ? 'border-rose-300 bg-rose-50/40' : 'border-slate-300 bg-slate-50/50 hover:border-brand-300',
          compact ? 'h-32' : 'h-44',
        )}
      >
        {preview ? (
          <>
            <img src={preview} alt={label} className="h-full w-full object-contain p-2" />
            <div className="absolute right-2 top-2 flex gap-1">
              <button type="button" onClick={() => input.current?.click()} className="rounded-md bg-white/90 p-1.5 text-slate-600 shadow hover:text-brand-700" aria-label="Replace image">
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => onFile(null)} className="rounded-md bg-white/90 p-1.5 text-slate-600 shadow hover:text-rose-600" aria-label="Remove image">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="absolute bottom-0 left-0 right-0 truncate bg-white/90 px-2 py-1 text-[11.5px] text-slate-600">
              {file?.name} · {((file?.size ?? 0) / 1024).toFixed(0)} KB
            </p>
          </>
        ) : (
          <button type="button" onClick={() => input.current?.click()} className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-center">
            <ImagePlus className="h-6 w-6 text-slate-400" />
            <span className="text-[13px] font-medium text-slate-700">
              <span className="text-brand-600">Click to upload</span> or drag and drop
            </span>
            <span className="text-[11.5px] text-slate-400">JPEG, PNG or WebP · max {MAX_MB} MB</span>
          </button>
        )}
        <input ref={input} type="file" accept={ACCEPT.join(',')} className="hidden" onChange={(e) => (accept(e.target.files?.[0]), (e.target.value = ''))} />
      </div>
      {shownError && <p className="mt-1.5 text-[12.5px] text-rose-600">{shownError}</p>}
    </div>
  );
}
