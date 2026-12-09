import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { Download, ImageOff, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { api } from '@/lib/api';
import { Button, Modal, Skeleton } from './ui';

/** Documents require auth, so they are fetched as blobs and shown via object URLs (never cached publicly). */
export function useDocumentUrl(id: number | null | undefined, version?: string) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!id) return;
    let revoked = false;
    let objectUrl: string | null = null;
    setError(false);
    setUrl(null);
    api
      .get(`/documents/${id}`, { responseType: 'blob' })
      .then((r) => {
        if (revoked) return;
        objectUrl = URL.createObjectURL(r.data as Blob);
        setUrl(objectUrl);
      })
      .catch(() => !revoked && setError(true));
    return () => {
      revoked = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, version]);
  return { url, error };
}

export function DocumentThumb({ id, version, alt, onClick, className }: { id: number; version?: string; alt: string; onClick?: () => void; className?: string }) {
  const { url, error } = useDocumentUrl(id, version);
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx('group relative block aspect-[8/5] w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-50 shadow-sm transition hover:border-brand-300 hover:shadow-md', className)}
      aria-label={`Open ${alt}`}
    >
      {error ? (
        <span className="flex h-full items-center justify-center text-slate-400">
          <ImageOff className="h-5 w-5" />
        </span>
      ) : url ? (
        <img src={url} alt={alt} className="h-full w-full object-cover transition group-hover:scale-[1.02]" />
      ) : (
        <Skeleton className="h-full w-full rounded-none" />
      )}
    </button>
  );
}

export function DocumentViewer({
  open,
  onClose,
  id,
  version,
  title,
  downloadName,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  id: number | null;
  version?: string;
  title: string;
  downloadName?: string;
  actions?: React.ReactNode;
}) {
  const { url, error } = useDocumentUrl(open ? id : null, version);
  const [zoom, setZoom] = useState(1);
  const [rotate, setRotate] = useState(0);

  function download() {
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadName || `${title.replace(/[^\w.-]+/g, '_')}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  useEffect(() => {
    if (open) {
      setZoom(1);
      setRotate(0);
    }
  }, [open, id]);
  return (
    <Modal open={open} onClose={onClose} title={title} size="xl" footer={actions}>
      <div className="mb-3 flex items-center gap-2">
        <Button size="sm" variant="secondary" icon={<ZoomOut className="h-4 w-4" />} onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}>
          Zoom out
        </Button>
        <Button size="sm" variant="secondary" icon={<ZoomIn className="h-4 w-4" />} onClick={() => setZoom((z) => Math.min(3, z + 0.25))}>
          Zoom in
        </Button>
        <Button size="sm" variant="secondary" icon={<RotateCw className="h-4 w-4" />} onClick={() => setRotate((r) => (r + 90) % 360)}>
          Rotate
        </Button>
        <Button size="sm" variant="secondary" icon={<Download className="h-4 w-4" />} disabled={!url} onClick={download}>
          Download
        </Button>
        <span className="ml-auto text-[12px] text-slate-500">{Math.round(zoom * 100)}%</span>
      </div>
      <div className="flex h-[58vh] items-center justify-center overflow-auto rounded-xl bg-slate-900/95 p-4">
        {error ? (
          <p className="text-sm text-slate-300">Could not load document.</p>
        ) : url ? (
          <img src={url} alt={title} style={{ transform: `scale(${zoom}) rotate(${rotate}deg)` }} className="max-h-full max-w-full rounded-md transition-transform duration-200" />
        ) : (
          <Skeleton className="h-64 w-96 bg-slate-700" />
        )}
      </div>
    </Modal>
  );
}
