import { isRestrictedUrl } from '@/utils/restricted';
import { slugifyTitle } from '@/utils/filename';

/** One open tab the batch can address. */
export interface BatchTab {
  id: number;
  title: string;
  url: string;
}

/**
 * The open tabs a batch can actually script (P3-1). http(s) only — the
 * optional <all_urls> grant covers nothing else — and never a restricted page,
 * which would fail injection for the same reason the single-tab flow disables
 * Generate on it.
 */
export function exportableTabs(tabs: chrome.tabs.Tab[]): BatchTab[] {
  return tabs.flatMap((tab) => {
    const { id, url } = tab;
    if (id === undefined || !url || !/^https?:\/\//i.test(url)) return [];
    if (isRestrictedUrl(url)) return [];
    return [{ id, title: tab.title?.trim() || url, url }];
  });
}

export type TabExportStatus = 'ok' | 'no-content' | 'failed';

export interface TabExportResult {
  tab: BatchTab;
  status: TabExportStatus;
  /** The converted Markdown; null unless status is 'ok'. */
  markdown: string | null;
}

export interface BatchDeps {
  /** Resolves the tab's Markdown, or null when the page yielded no content.
   *  A throw is a failed tab, never a failed batch. */
  convertTab: (tab: BatchTab) => Promise<string | null>;
  onResult?: (result: TabExportResult, done: number, total: number) => void;
}

/**
 * Runs the tabs one at a time, in order. Sequential on purpose: parallel
 * injection across every open tab is a good way to make a browser unusable,
 * and the status list is only readable if it fills in order. One tab failing
 * never aborts the rest.
 */
export async function runBatchExport(
  tabs: BatchTab[],
  { convertTab, onResult }: BatchDeps,
): Promise<TabExportResult[]> {
  const results: TabExportResult[] = [];
  for (const tab of tabs) {
    let result: TabExportResult;
    try {
      const markdown = await convertTab(tab);
      result =
        markdown === null
          ? { tab, status: 'no-content', markdown: null }
          : { tab, status: 'ok', markdown };
    } catch (err) {
      console.error('Batch export failed for', tab.url, err);
      result = { tab, status: 'failed', markdown: null };
    }
    results.push(result);
    onResult?.(result, results.length, tabs.length);
  }
  return results;
}

/**
 * Single-file output: each page's Markdown, already led by its own `# Title`,
 * separated by a horizontal rule.
 *
 * ponytail: the caller converts with includeMetadata off for this mode — a YAML
 * frontmatter block is only meaningful at the top of a file, so per-section
 * blocks would be junk to every parser. That loses the per-page source URL;
 * emit it under each H1 if anyone misses it.
 */
export function concatenateExports(results: TabExportResult[]): string {
  const sections = results
    .filter((r): r is TabExportResult & { markdown: string } => r.markdown !== null)
    .map((r) => r.markdown.trim());
  return sections.length === 0 ? '' : `${sections.join('\n\n---\n\n')}\n`;
}

/** Filename for the single-file mode: dated, so repeat exports don't collide. */
export function batchFilename(date: Date = new Date()): string {
  return `page-to-markdown-export-${date.toISOString().slice(0, 10)}.md`;
}

/**
 * Per-file mode filename. Chrome appends " (1)" on collision, but two tabs of
 * the same title in one batch read better numbered than silently re-suffixed,
 * so disambiguate here against the names already used.
 */
export function uniqueFilename(title: string, taken: Set<string>): string {
  const base = slugifyTitle(title);
  let candidate = `${base}.md`;
  for (let n = 2; taken.has(candidate); n += 1) candidate = `${base}-${n}.md`;
  taken.add(candidate);
  return candidate;
}
