import { useCallback, useState } from 'react';
import { FileText, Loader2, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/popup/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/popup/components/ui/card';
import { MarkdownTabs } from '@/popup/components/MarkdownTabs';
import { SettingsPanel } from '@/popup/components/SettingsPanel';
import { Toolbar } from '@/popup/components/Toolbar';
import { useActiveTab, useExtraction } from '@/popup/hooks/useExtraction';
import { useSettings } from '@/popup/hooks/useSettings';
import { convertToMarkdown } from '@/markdown/converter';
import { markdownFilename } from '@/utils/filename';
import { copyText } from '@/utils/clipboard';
import { downloadMarkdown } from '@/utils/download';
import type { ExtractionSuccess } from '@/types';

type ViewState =
  | { kind: 'idle' }
  | { kind: 'ready'; markdown: string; title: string; thin: boolean }
  | { kind: 'no-content' };

export function Popup() {
  const { tab, restricted } = useActiveTab();
  const { extract, loading } = useExtraction(tab?.id);
  const { settings, updateSetting, loaded } = useSettings();
  const [view, setView] = useState<ViewState>({ kind: 'idle' });
  const [payload, setPayload] = useState<ExtractionSuccess | null>(null);

  const generate = useCallback(async () => {
    const outcome = await extract();

    if (outcome.status === 'injection-failed') {
      toast.error('Could not access page');
      return;
    }
    if (outcome.status === 'no-content') {
      setView({ kind: 'no-content' });
      return;
    }

    try {
      const markdown = convertToMarkdown(outcome.payload, settings);
      setPayload(outcome.payload);
      setView({ kind: 'ready', markdown, title: outcome.payload.title, thin: outcome.thin });
    } catch (err) {
      console.error('Markdown generation failed', err);
      toast.error('Markdown generation failed');
    }
  }, [extract, settings]);

  const handleSettingChange = useCallback(
    <K extends keyof typeof settings>(key: K, value: (typeof settings)[K]) => {
      updateSetting(key, value);
      // Re-render existing output with the new settings without re-injecting.
      if (payload && view.kind === 'ready') {
        try {
          const markdown = convertToMarkdown(payload, { ...settings, [key]: value });
          setView({ ...view, markdown });
        } catch (err) {
          console.error('Markdown generation failed', err);
          toast.error('Markdown generation failed');
        }
      }
    },
    [payload, settings, updateSetting, view],
  );

  const handleCopy = useCallback(async () => {
    if (view.kind !== 'ready') return;
    try {
      await copyText(view.markdown);
      toast.success('Markdown copied');
    } catch (err) {
      console.error('Copy failed', err);
      toast.error('Copy failed — select the Markdown text and copy manually');
    }
  }, [view]);

  const handleDownload = useCallback(async () => {
    if (view.kind !== 'ready') return;
    try {
      await downloadMarkdown(view.markdown, markdownFilename(view.title));
      toast.success('Markdown downloaded');
    } catch (err) {
      console.error('Download failed', err);
      toast.error(`Download failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    }
  }, [view]);

  return (
    <main className="flex max-h-[600px] min-h-[560px] flex-col gap-3 overflow-y-auto p-3">
      <header className="flex items-center gap-2">
        <FileText className="size-5 text-primary" aria-hidden />
        <h1 className="text-base font-semibold">Page to Markdown</h1>
      </header>

      {restricted ? (
        <Card>
          <CardContent className="p-4 text-sm text-muted-foreground">
            This page can&apos;t be converted. Browser-internal pages and the Chrome Web Store do
            not allow content extraction.
          </CardContent>
        </Card>
      ) : (
        <>
          {view.kind !== 'ready' && (
            <Button onClick={generate} disabled={loading || !tab}>
              {loading ? <Loader2 className="animate-spin" aria-hidden /> : <FileText aria-hidden />}
              {loading ? 'Extracting…' : 'Generate Markdown'}
            </Button>
          )}

          {view.kind === 'no-content' && (
            <Card>
              <CardContent className="p-4 text-sm text-muted-foreground">
                No readable content found on this page. Try an article or documentation page
                instead.
              </CardContent>
            </Card>
          )}

          {view.kind === 'ready' && (
            <>
              <Toolbar
                onCopy={handleCopy}
                onDownload={handleDownload}
                onRegenerate={generate}
                busy={loading}
              />
              {view.thin && (
                <p className="flex items-start gap-1.5 rounded-md border border-yellow-300 bg-yellow-50 p-2 text-xs text-yellow-800">
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  Very little content was extracted — the page may render dynamically.
                </p>
              )}
              <MarkdownTabs markdown={view.markdown} />
            </>
          )}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Settings</CardTitle>
            </CardHeader>
            <CardContent>
              {loaded && <SettingsPanel settings={settings} onChange={handleSettingChange} />}
            </CardContent>
          </Card>
        </>
      )}
    </main>
  );
}
