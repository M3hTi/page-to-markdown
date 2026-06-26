import { FileText, Loader2, TextSelect } from 'lucide-react';
import { Button } from '@/popup/components/ui/button';
import type { Affordance } from '@/popup/selection-logic';

interface CaptureActionsProps {
  affordance: Affordance;
  loading: boolean;
  disabled: boolean;
  onConvertSelection: () => void;
  onWholePage: () => void;
}

/**
 * Presentational capture controls. Renders the affordance the popup decided
 * (selectionAffordance) and dispatches to the supplied handlers — it makes no
 * decisions of its own. The whole-page-only branch is the existing
 * "Generate Markdown" action, unchanged.
 */
export function CaptureActions({
  affordance,
  loading,
  disabled,
  onConvertSelection,
  onWholePage,
}: CaptureActionsProps) {
  if (affordance === 'offer-both') {
    return (
      <div className="flex flex-col gap-2">
        <Button onClick={onConvertSelection} disabled={disabled}>
          {loading ? <Loader2 className="animate-spin" aria-hidden /> : <TextSelect aria-hidden />}
          Convert selection
        </Button>
        <Button variant="secondary" onClick={onWholePage} disabled={disabled}>
          <FileText aria-hidden />
          Convert whole page
        </Button>
      </div>
    );
  }

  return (
    <Button onClick={onWholePage} disabled={disabled}>
      {loading ? <Loader2 className="animate-spin" aria-hidden /> : <FileText aria-hidden />}
      {loading ? 'Extracting…' : 'Generate Markdown'}
    </Button>
  );
}
