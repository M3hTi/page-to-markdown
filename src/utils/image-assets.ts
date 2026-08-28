import { markdownFilename, slugifyTitle } from '@/utils/filename';

/** One image to save next to the .md. `filename` is relative to the downloads
 * folder, which is what chrome.downloads.download() expects. */
export interface ImageAsset {
  url: string;
  filename: string;
}

export interface DownloadPlan {
  /** Markdown with image URLs rewritten to `assets/…` (unchanged if images are off). */
  markdown: string;
  mdFilename: string;
  assets: ImageAsset[];
}

const IMAGE_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'svg',
  'avif',
  'bmp',
  'ico',
]);

/** Start of a Markdown image: `![alt](`. The alt run allows `\]` because the
 * converter escapes brackets in alt text. */
const IMAGE_OPEN = /!\[(?:[^\]\\]|\\.)*\]\(/g;

interface ImageRef {
  start: number;
  end: number;
  url: string;
}

/**
 * Finds every `![alt](url)`, scanning the URL with paren-depth tracking so a
 * URL that legitimately contains parens (`.../File(1).png`) is captured whole
 * rather than truncated at the first `)`. A newline ends the scan — no URL
 * spans lines, and it keeps a stray `(` from running away.
 */
function imageRefs(markdown: string): ImageRef[] {
  const refs: ImageRef[] = [];
  IMAGE_OPEN.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = IMAGE_OPEN.exec(markdown)) !== null) {
    const start = match.index + match[0].length;
    let depth = 1;
    let i = start;

    for (; i < markdown.length; i++) {
      const char = markdown[i];
      if (char === '\n') break;
      if (char === '(') depth++;
      else if (char === ')' && --depth === 0) break;
    }
    if (depth !== 0) continue;

    refs.push({ start, end: i, url: markdown.slice(start, i) });
    IMAGE_OPEN.lastIndex = i + 1;
  }
  return refs;
}

/**
 * Local filename for a remote image: `NN-<slugified-basename>.<ext>`.
 *
 * ponytail: the extension comes from the URL path only. Chrome performs the
 * download, so we never see a Content-Type to sniff, and a URL like
 * `/render?id=42` gives us nothing — those fall back to .png. Upgrade path if
 * it matters: read `mime` off the DownloadItem in downloads.onChanged and
 * rename, which costs a second pass over every file.
 */
function assetName(url: string, index: number): string {
  let lastSegment = '';
  try {
    lastSegment = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() ?? '');
  } catch {
    lastSegment = '';
  }

  const dot = lastSegment.lastIndexOf('.');
  const rawExtension = dot > 0 ? lastSegment.slice(dot + 1).toLowerCase() : '';
  const extension = IMAGE_EXTENSIONS.has(rawExtension) ? rawExtension : 'png';
  // Parens are legal in filenames but not inside `![](…)` — a name carrying one
  // would break the very link we are writing. Drop them before slugifying.
  const rawBase = (dot > 0 ? lastSegment.slice(0, dot) : lastSegment).replace(/[()]/g, '');
  const base = rawBase.trim() ? slugifyTitle(rawBase) : 'image';

  return `${String(index).padStart(2, '0')}-${base}.${extension}`;
}

/**
 * Decides the download layout for one export (P2-2).
 *
 * With images off this is the pre-P2-2 behaviour: `<slug>.md` at the downloads
 * root, Markdown untouched. With images on the export becomes a self-contained
 * folder — `<slug>/<slug>.md` beside `<slug>/assets/` — so the rewritten
 * `assets/…` paths resolve relative to the .md and survive being moved into a
 * vault as a unit.
 *
 * Only absolute http(s) images are collected. `data:` images are already inline
 * and anything unparseable keeps its original URL, which is the same graceful
 * degradation a failed download gets.
 */
export function planDownload(
  markdown: string,
  title: string,
  downloadImages: boolean,
): DownloadPlan {
  const slug = slugifyTitle(title);
  if (!downloadImages) {
    return { markdown, mdFilename: markdownFilename(title), assets: [] };
  }

  const byUrl = new Map<string, ImageAsset>();
  const refs = imageRefs(markdown).filter((ref) => /^https?:\/\//i.test(ref.url));

  for (const ref of refs) {
    if (byUrl.has(ref.url)) continue;
    const name = assetName(ref.url, byUrl.size + 1);
    byUrl.set(ref.url, { url: ref.url, filename: `${slug}/assets/${name}` });
  }

  // Splice from the end so earlier offsets stay valid.
  let rewritten = markdown;
  for (const ref of [...refs].reverse()) {
    const asset = byUrl.get(ref.url);
    if (!asset) continue;
    const relative = `assets/${asset.filename.split('/').pop()}`;
    rewritten = rewritten.slice(0, ref.start) + relative + rewritten.slice(ref.end);
  }

  return {
    markdown: rewritten,
    mdFilename: `${slug}/${slug}.md`,
    assets: [...byUrl.values()],
  };
}
