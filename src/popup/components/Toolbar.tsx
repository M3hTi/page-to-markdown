import { Copy, Download, RefreshCw } from 'lucide-react';
import { Button } from '@/popup/components/ui/button';

interface ToolbarProps {
  onCopy: () => void;
  onDownload: () => void;
  onRegenerate: () => void;
  busy: boolean;
}

export function Toolbar({ onCopy, onDownload, onRegenerate, busy }: ToolbarProps) {
  return (
    <div className="flex gap-2">
      <Button variant="secondary" size="sm" className="flex-1" onClick={onCopy} disabled={busy}>
        <Copy aria-hidden />
        Copy
      </Button>
      <Button variant="secondary" size="sm" className="flex-1" onClick={onDownload} disabled={busy}>
        <Download aria-hidden />
        Download
      </Button>
      <Button variant="outline" size="sm" className="flex-1" onClick={onRegenerate} disabled={busy}>
        <RefreshCw aria-hidden className={busy ? 'animate-spin' : undefined} />
        Regenerate
      </Button>
    </div>
  );
}
