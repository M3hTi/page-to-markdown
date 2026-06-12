import { githubSlug, SlugDeduper } from '@/utils/slug';

export interface TocHeading {
  level: number;
  text: string;
  slug: string;
}

/** Strips inline Markdown formatting so TOC entries read as plain text. */
function plainHeadingText(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1') // images → alt
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // links → text
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/\s*#+\s*$/, '') // trailing closing hashes
    .trim();
}

/** Extracts ATX headings from generated Markdown, skipping fenced code blocks. */
export function extractHeadings(markdown: string): TocHeading[] {
  const headings: TocHeading[] = [];
  const deduper = new SlugDeduper();
  let inFence = false;
  let fenceMarker = '';

  for (const line of markdown.split('\n')) {
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      if (!inFence) {
        inFence = true;
        fenceMarker = fenceMatch[1][0];
      } else if (fenceMatch[1][0] === fenceMarker) {
        inFence = false;
      }
      continue;
    }
    if (inFence) continue;

    const m = line.match(/^(#{1,6})\s+(.+)$/);
    if (!m) continue;
    const text = plainHeadingText(m[2]);
    if (!text) continue;
    headings.push({
      level: m[1].length,
      text,
      slug: deduper.next(githubSlug(text)),
    });
  }
  return headings;
}

/**
 * Builds a "## Table of Contents" section: a nested list mirroring heading
 * levels with GitHub-style anchors. Returns '' when there are no headings.
 * The TOC heading itself is excluded from the list.
 */
export function buildToc(markdown: string): string {
  const headings = extractHeadings(markdown).filter(
    (h) => h.text.toLowerCase() !== 'table of contents',
  );
  if (headings.length === 0) return '';

  const minLevel = Math.min(...headings.map((h) => h.level));
  const lines = headings.map((h) => {
    const indent = '  '.repeat(h.level - minLevel);
    return `${indent}- [${h.text}](#${h.slug})`;
  });
  return `## Table of Contents\n\n${lines.join('\n')}`;
}
