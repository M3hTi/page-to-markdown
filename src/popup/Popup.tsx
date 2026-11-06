import { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/popup/components/ui/card';
import { CaptureActions } from '@/popup/components/CaptureActions';
import { MarkdownTabs } from '@/popup/components/MarkdownTabs';
import { SettingsPanel } from '@/popup/components/SettingsPanel';
import { Toolbar } from '@/popup/components/Toolbar';
import {
  useActiveTab,
  useExtraction,
  probeSelectionPresent,
  startPicker,
} from '@/popup/hooks/useExtraction';
import { useSettings } from '@/popup/hooks/useSettings';
import { selectionAffordance } from '@/popup/selection-logic';
import { resolveOpenAction } from '@/popup/open-action';
import { consumePendingSelectionCapture } from '@/utils/pending-capture';
import { convertCapturedSelection, convertToMarkdown } from '@/markdown/converter';
import { validateFrontmatterTemplate } from '@/markdown/metadata';
import { copyText } from '@/utils/clipboard';
import { downloadImageAssets, downloadMarkdown } from '@/utils/download';
import { applyAssetOutcomes, planDownload } from '@/utils/image-assets';
import { siteSelectorsForUrl } from '@/utils/site-overrides';
import type { CaptureMode, ExtractionResult, ExtractionSuccess, Settings } from '@/types';

type ViewState =
  | { kind: 'idle' }
  | { kind: 'ready'; markdown: string; title: string; thin: boolean }
  | { kind: 'no-content' }
  | { kind: 'no-selection' }
  | { kind: 'selection-empty' };

export function Popup() {
  const { tab, restricted } = useActiveTab();
  const { extract, captureSelection, loading } = useExtraction(tab?.id);
  const { settings, updateSetting, loaded } = useSettings();
  const [view, setView] = useState<ViewState>({ kind: 'idle' });
  const [payload, setPayload] = useState<ExtractionSuccess | null>(null);
  const [captureMode, setCaptureMode] = useState<CaptureMode>('whole-page');
  const [selectionPresent, setSelectionPresent] = useState(false);
  /** This site's removal rules for the current whole-page output (null: none apply). */
  const [siteRules, setSiteRules] = useState<{ total: number; skipped: number } | null>(null);
  /** The settings the current output was converted with (see the re-render effect). */
  const renderedWith = useRef<Settings | null>(null);

  // Probe the page's selection on open to decide which affordance to offer.
  useEffect(() => {
    if (tab?.id === undefined || restricted) return;
    probeSelectionPresent(tab.id)
      .then(setSelectionPresent)
      .catch(() => setSelectionPresent(false));
  }, [tab?.id, restricted]);

  const affordance = selectionAffordance(selectionPresent);

  // A stored template can be invalid (edited in another version, synced from
  // another device). Conversion silently falls back to the default; say so
  // once, so the missing fields aren't a mystery.
  useEffect(() => {
    if (!loaded || !settings.includeMetadata) return;
    const error = validateFrontmatterTemplate(settings.frontmatterTemplate);
    if (error) toast.warning(`Frontmatter template ignored: ${error}`);
  }, [loaded, settings.includeMetadata, settings.frontmatterTemplate]);

  // Whole-page capture — unchanged from before.
  const generate = useCallback(async () => {
    const siteSelectors = await siteSelectorsForUrl(tab?.url);
    const outcome = await extract(siteSelectors);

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
      renderedWith.current = settings;
      setPayload(outcome.payload);
      setCaptureMode('whole-page');
      setSiteRules(
        siteSelectors.length > 0
          ? { total: siteSelectors.length, skipped: outcome.payload.skippedSiteSelectors?.length ?? 0 }
          : null,
      );
      setView({ kind: 'ready', markdown, title: outcome.payload.title, thin: outcome.thin });
    } catch (err) {
      console.error('Markdown generation failed', err);
      toast.error('Markdown generation failed');
    }
  }, [extract, settings, tab?.url]);

  // Selection capture — authoritative re-read, then the pure orchestrator decides.
  const convertSelection = useCallback(async () => {
    let result: ExtractionResult;
    try {
      result = await captureSelection();
    } catch (err) {
      console.error('Selection capture failed', err);
      toast.error('Could not access page');
      return;
    }

    try {
      // The single selection pipeline (#19) — shared with the context-menu path.
      const outcome = convertCapturedSelection(result, settings);
      if (outcome.kind === 'no-selection') {
        setView({ kind: 'no-selection' });
        return;
      }
      if (outcome.kind === 'empty') {
        setView({ kind: 'selection-empty' });
        return;
      }
      renderedWith.current = settings;
      setPayload(outcome.payload);
      setCaptureMode('selection');
      setSiteRules(null); // rules never apply to a selection
      setView({ kind: 'ready', markdown: outcome.markdown, title: outcome.payload.title, thin: false });
    } catch (err) {
      console.error('Markdown generation failed', err);
      toast.error('Markdown generation failed');
    }
  }, [captureSelection, settings]);

  // On-open dispatch (#19, #21): consume a pending context-menu capture (at
  // most once per popup lifetime), then let the pure resolver pick between the
  // SAME selection/whole-page flows the buttons use. Gated on `loaded` so
  // conversion uses the user's stored settings, and on the resolved tab so
  // restricted pages stay on the v1 restricted UI.
  const openDispatched = useRef(false);
  useEffect(() => {
    if (openDispatched.current || tab?.id === undefined || !loaded) return;
    openDispatched.current = true;
    const tabId = tab.id;
    // Clear a fallback badge left by the worker regardless of what we do next.
    chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
    consumePendingSelectionCapture()
      .then((pendingSelection) => {
        const action = resolveOpenAction({
          pendingSelection,
          autoGenerate: settings.autoGenerate,
          restricted,
        });
        if (action === 'capture-selection') void convertSelection();
        else if (action === 'generate') void generate();
      })
      .catch(() => {});
  }, [tab?.id, restricted, loaded, settings.autoGenerate, convertSelection, generate]);

  // Re-render existing output whenever the settings change, without
  // re-injecting, honoring the capture mode the output came from. `settings`
  // arrives with the Obsidian preset already resolved, so a toggle can never
  // be rendered against a half-applied preset. renderedWith skips the pass a
  // fresh conversion just did with these same settings.
  useEffect(() => {
    if (!payload || renderedWith.current === settings) return;
    renderedWith.current = settings;
    try {
      const markdown = convertToMarkdown(payload, settings, undefined, {
        prependTitleHeading: captureMode !== 'selection',
      });
      setView((current) => (current.kind === 'ready' ? { ...current, markdown } : current));
    } catch (err) {
      console.error('Markdown generation failed', err);
      toast.error('Markdown generation failed');
    }
  }, [captureMode, payload, settings]);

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

  // With images on the export becomes a <slug>/ folder holding the .md and an
  // assets/ directory (P2-2). preserveImages gates it: with images stripped from
  // the output there is nothing to save.
  const handleDownload = useCallback(async () => {
    if (view.kind !== 'ready') return;
    const plan = planDownload(
      view.markdown,
      view.title,
      settings.downloadImages && settings.preserveImages,
    );
    try {
      if (plan.assets.length === 0) {
        await downloadMarkdown(plan.markdown, plan.mdFilename);
        toast.success('Markdown downloaded');
        return;
      }

      // Images first: Chrome corrects extensions and uniquifies collisions, so
      // the real names have to be known before the .md that links to them is
      // written. A failed image gets its absolute URL back.
      const pending = toast.loading(`Saving ${plan.assets.length} images…`);
      const { failed, misplaced, outcomes } = await downloadImageAssets(plan.assets);
      await downloadMarkdown(applyAssetOutcomes(plan.markdown, outcomes), plan.mdFilename);
      toast.dismiss(pending);

      if (failed > 0) {
        toast.warning(
          `Downloaded — ${failed} of ${plan.assets.length} images could not be saved` +
            (misplaced > 0
              ? '. Another extension changed where downloads go, so they link to the web instead.'
              : ''),
        );
      } else {
        toast.success(`Downloaded with ${plan.assets.length} images`);
      }
    } catch (err) {
      console.error('Download failed', err);
      toast.error(`Download failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    }
  }, [settings.downloadImages, settings.preserveImages, view]);

  // The picker runs in the page; close so the user sees it. The popup would
  // close on the first click into the page anyway.
  const pickElements = useCallback(async () => {
    if (tab?.id === undefined) return;
    try {
      await startPicker(tab.id);
      window.close();
    } catch (err) {
      console.error('Picker injection failed', err);
      toast.error('Could not access page');
    }
  }, [tab?.id]);

  const messages: Partial<Record<ViewState['kind'], string>> = {
    'no-content': 'No readable content found on this page. Try an article or documentation page instead.',
    'no-selection': 'No text selected — highlight something on the page, then reopen and try again.',
    'selection-empty': "Your selection didn't produce any usable content. Try selecting a different part of the page.",
  };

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
            <>
              <CaptureActions
                affordance={affordance}
                loading={loading}
                disabled={loading || !tab}
                onConvertSelection={convertSelection}
                onWholePage={generate}
              />
              {affordance === 'whole-page-only' && (
                <p className="text-xs text-muted-foreground">
                  Tip: highlight text on the page to convert just your selection.
                </p>
              )}
            </>
          )}

          {messages[view.kind] && (
            <Card>
              <CardContent className="p-4 text-sm text-muted-foreground">
                {messages[view.kind]}
              </CardContent>
            </Card>
          )}

          {view.kind === 'ready' && (
            <>
              <Toolbar
                onCopy={handleCopy}
                onDownload={handleDownload}
                onRegenerate={captureMode === 'selection' ? convertSelection : generate}
                busy={loading}
              />
              {view.thin && (
                <p className="flex items-start gap-1.5 rounded-md border border-yellow-300 bg-yellow-50 p-2 text-xs text-yellow-800">
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  Very little content was extracted — the page may render dynamically.
                </p>
              )}
              {siteRules && <SiteRulesLine {...siteRules} />}
              <MarkdownTabs markdown={view.markdown} dir={payload?.dir} />
            </>
          )}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Settings</CardTitle>
            </CardHeader>
            <CardContent>
              {loaded && <SettingsPanel settings={settings} onChange={updateSetting} />}
              <div className="mt-3 flex flex-col items-start gap-1">
                <button
                  type="button"
                  onClick={pickElements}
                  disabled={!tab}
                  className="text-xs text-primary underline-offset-2 hover:underline"
                >
                  Pick elements to remove →
                </button>
                <button
                  type="button"
                  onClick={() => chrome.runtime.openOptionsPage()}
                  className="text-xs text-primary underline-offset-2 hover:underline"
                >
                  Manage per-site overrides →
                </button>
                {/* Opened as a real tab, not in here: the popup closes on any
                    focus loss, which would abandon a batch mid-run. */}
                <button
                  type="button"
                  onClick={() =>
                    chrome.tabs.create({ url: chrome.runtime.getURL('src/batch/index.html') })
                  }
                  className="text-xs text-primary underline-offset-2 hover:underline"
                >
                  Export open tabs →
                </button>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </main>
  );
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** "2 removal rules active on this site · 1 skipped because … · Manage" (spec §5a, §7). */
function SiteRulesLine({ total, skipped }: { total: number; skipped: number }) {
  const active = total - skipped;
  return (
    <p className="text-xs text-muted-foreground">
      {active} removal {plural(active, 'rule', 'rules')} active on this site
      {skipped > 0 && (
        <span className="text-yellow-800">
          {' · '}
          {skipped} skipped because {plural(skipped, 'it', 'they')} would have removed most of the
          page
        </span>
      )}
      {' · '}
      <button
        type="button"
        onClick={() => chrome.runtime.openOptionsPage()}
        className="text-primary underline-offset-2 hover:underline"
      >
        Manage
      </button>
    </p>
  );
}
