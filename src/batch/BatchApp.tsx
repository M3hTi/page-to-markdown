import { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/popup/components/ui/button';
import { Card, CardContent } from '@/popup/components/ui/card';
import { Label } from '@/popup/components/ui/label';
import { useSettings } from '@/popup/hooks/useSettings';
import { extractFromTab } from '@/popup/hooks/useExtraction';
import { convertToMarkdown } from '@/markdown/converter';
import { siteSelectorsForUrl } from '@/utils/site-overrides';
import { downloadMarkdown } from '@/utils/download';
import { hasAllUrlsPermission, requestAllUrlsPermission } from '@/utils/host-permission';
import {
  batchFilename,
  concatenateExports,
  exportableTabs,
  runBatchExport,
  uniqueFilename,
  type BatchTab,
  type TabExportResult,
} from '@/batch/batch-logic';

type OutputMode = 'per-tab' | 'single-file';

const STATUS_LABEL: Record<TabExportResult['status'], string> = {
  ok: 'Exported',
  'no-content': 'No readable content',
  failed: 'Failed',
};

const STATUS_CLASS: Record<TabExportResult['status'], string> = {
  ok: 'text-muted-foreground',
  'no-content': 'text-muted-foreground',
  failed: 'text-destructive',
};

interface BatchAppProps {
  /** Injected in tests; defaults to the real chrome.tabs query. */
  loadTabs?: () => Promise<chrome.tabs.Tab[]>;
}

export function BatchApp({
  loadTabs = () => chrome.tabs.query({ currentWindow: true }),
}: BatchAppProps = {}) {
  const { settings, loaded } = useSettings();
  const [tabs, setTabs] = useState<BatchTab[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [mode, setMode] = useState<OutputMode>('per-tab');
  const [results, setResults] = useState<Map<number, TabExportResult['status']>>(new Map());
  const [running, setRunning] = useState(false);
  const [denied, setDenied] = useState(false);

  const refresh = useCallback(() => {
    loadTabs()
      .then((all) => {
        const usable = exportableTabs(all);
        setTabs(usable);
        setSelected(new Set(usable.map((t) => t.id)));
        setResults(new Map());
      })
      .catch((err) => {
        console.error('Failed to list tabs', err);
        toast.error('Could not list open tabs');
      });
  }, [loadTabs]);

  useEffect(refresh, [refresh]);

  // Only to clear a stale "declined" notice when the grant is already in place.
  useEffect(() => {
    hasAllUrlsPermission()
      .then((granted) => granted && setDenied(false))
      .catch(() => {});
  }, []);

  const toggle = useCallback((id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const exportSelected = useCallback(async () => {
    const chosen = tabs.filter((t) => selected.has(t.id));
    if (chosen.length === 0 || running) return;

    // Straight from the click, as chrome.permissions.request requires. A no
    // here disables batch export and nothing else.
    if (!(await requestAllUrlsPermission())) {
      setDenied(true);
      toast.error('Batch export needs access to your open tabs');
      return;
    }
    setDenied(false);
    setRunning(true);
    setResults(new Map());

    // ponytail: batch never downloads images, whatever the P2-2 toggle says —
    // one export of many tabs would be a download storm, and the per-page
    // assets/ layout has no meaning in a concatenated file. Wire it per-tab if
    // anyone actually wants it.
    const exportSettings = {
      ...settings,
      downloadImages: false,
      includeMetadata: mode === 'single-file' ? false : settings.includeMetadata,
    };

    try {
      const finished = await runBatchExport(chosen, {
        convertTab: async (tab) => {
          const siteSelectors = await siteSelectorsForUrl(tab.url);
          const outcome = await extractFromTab(tab.id, siteSelectors);
          if (outcome.status === 'injection-failed') throw new Error('injection failed');
          if (outcome.status === 'no-content') return null;
          return convertToMarkdown(outcome.payload, exportSettings);
        },
        onResult: (result) =>
          setResults((prev) => new Map(prev).set(result.tab.id, result.status)),
      });

      const exported = finished.filter((r) => r.markdown !== null);
      if (exported.length === 0) {
        toast.error('Nothing could be exported');
        return;
      }

      if (mode === 'single-file') {
        await downloadMarkdown(concatenateExports(finished), batchFilename());
      } else {
        const taken = new Set<string>();
        for (const result of exported) {
          await downloadMarkdown(result.markdown!, uniqueFilename(result.tab.title, taken));
        }
      }

      const skipped = finished.length - exported.length;
      toast.success(
        skipped === 0
          ? `Exported ${exported.length} ${exported.length === 1 ? 'tab' : 'tabs'}`
          : `Exported ${exported.length} of ${finished.length} tabs — ${skipped} skipped`,
      );
    } catch (err) {
      console.error('Batch export failed', err);
      toast.error('Batch export failed');
    } finally {
      setRunning(false);
    }
  }, [mode, running, selected, settings, tabs]);

  const selectedCount = selected.size;

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6">
      <header>
        <h1 className="text-lg font-semibold">Batch export</h1>
        <p className="text-sm text-muted-foreground">
          Convert several open tabs at once. Tabs are exported one at a time; a tab that fails is
          reported and skipped, never aborting the rest.
        </p>
      </header>

      {denied && (
        <p className="text-sm text-destructive">
          Batch export needs permission to read your open tabs. Click Export again to grant it — the
          single-tab converter in the popup is unaffected either way.
        </p>
      )}

      <Card>
        <CardContent className="space-y-1 p-4">
          {tabs.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No exportable tabs in this window. Only http(s) pages can be converted.
            </p>
          ) : (
            tabs.map((tab) => {
              const status = results.get(tab.id);
              return (
                <div key={tab.id} className="flex items-center gap-3 py-1">
                  <input
                    type="checkbox"
                    id={`tab-${tab.id}`}
                    checked={selected.has(tab.id)}
                    onChange={() => toggle(tab.id)}
                    disabled={running}
                    className="size-4 shrink-0 accent-primary"
                  />
                  <Label
                    htmlFor={`tab-${tab.id}`}
                    className="min-w-0 flex-1 cursor-pointer truncate font-normal"
                    title={tab.url}
                  >
                    {tab.title}
                  </Label>
                  {status && (
                    <span className={`shrink-0 text-xs ${STATUS_CLASS[status]}`}>
                      {STATUS_LABEL[status]}
                    </span>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Output</legend>
        <div className="flex items-center gap-2">
          <input
            type="radio"
            id="per-tab"
            name="output"
            checked={mode === 'per-tab'}
            onChange={() => setMode('per-tab')}
            disabled={running}
            className="size-4 accent-primary"
          />
          <Label htmlFor="per-tab" className="cursor-pointer font-normal">
            One .md file per tab
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="radio"
            id="single-file"
            name="output"
            checked={mode === 'single-file'}
            onChange={() => setMode('single-file')}
            disabled={running}
            className="size-4 accent-primary"
          />
          <Label htmlFor="single-file" className="cursor-pointer font-normal">
            One file, sections split by a rule (frontmatter omitted)
          </Label>
        </div>
      </fieldset>

      <div className="flex gap-2">
        <Button onClick={exportSelected} disabled={running || !loaded || selectedCount === 0}>
          <Download aria-hidden />
          {running ? 'Exporting…' : `Export ${selectedCount} ${selectedCount === 1 ? 'tab' : 'tabs'}`}
        </Button>
        <Button variant="secondary" onClick={refresh} disabled={running}>
          <RefreshCw aria-hidden />
          Refresh
        </Button>
      </div>
    </main>
  );
}
