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

export interface AssetOutcome {
  asset: ImageAsset;
  /** Path Chrome reports for the saved file — absolute, and Windows-separated
   * on Windows — or null when the download failed. */
  savedAs: string | null;
}

/** Last path segment, for either separator. Chrome hands back an OS-native
 * absolute path, and only the filename belongs in a relative Markdown link. */
export function assetBasename(path: string): string {
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return cut === -1 ? path : path.slice(cut + 1);
}

/**
 * True when the image was saved, and inside the folder planDownload asked for.
 * Chrome may change the file's NAME (extension fix, " (1)" suffix), which the
 * link follows. But when another extension's onDeterminingFilename overrides
 * the path, the file lands elsewhere, and an `assets/<name>` link would point
 * at nothing, so that counts as not saved. Paths are compared NFC-normalized
 * (macOS can report decomposed Unicode). A bare name carries no folder to
 * contradict, so it is trusted.
 */
export function savedWhereRequested({ asset, savedAs }: AssetOutcome): boolean {
  if (savedAs === null) return false;
  const saved = savedAs.replace(/\\/g, '/').normalize('NFC');
  const cut = saved.lastIndexOf('/');
  if (cut === -1) return true;
  const savedDir = saved.slice(0, cut);
  const requestedDir = asset.filename.slice(0, asset.filename.lastIndexOf('/')).normalize('NFC');
  return savedDir === requestedDir || savedDir.endsWith(`/${requestedDir}`);
}

/** A destination with spaces or parens has to be angle-bracketed to survive `![](…)`. */
function markdownDestination(path: string): string {
  return /[\s()]/.test(path) ? `<${path}>` : path;
}

/**
 * Reconciles the Markdown with what Chrome actually wrote to disk (P2-2).
 *
 * The names planDownload picks are a *request*, not a promise. Chrome corrects
 * the extension to match the bytes it received — an extension-less CDN URL is
 * asked for as .png and lands as .jpg — and uniquifies a name that already
 * exists into `name (1).jpg`. Writing the requested names into the Markdown
 * therefore produces links to files that do not exist, so the .md is written
 * only after the images have settled and reported their real names.
 *
 * An image that failed gets its absolute URL back, so the link still resolves
 * online instead of pointing at nothing.
 */
export function applyAssetOutcomes(markdown: string, outcomes: AssetOutcome[]): string {
  const replacements = new Map<string, string>();

  for (const outcome of outcomes) {
    const { asset, savedAs } = outcome;
    const requested = `assets/${asset.filename.split('/').pop()}`;
    const actual = savedWhereRequested(outcome) ? `assets/${assetBasename(savedAs!)}` : asset.url;
    if (actual !== requested) replacements.set(requested, markdownDestination(actual));
  }
  if (replacements.size === 0) return markdown;

  // Whole-destination matches only, so `01-p.png` never clobbers `01-p.png.png`.
  let out = markdown;
  for (const ref of imageRefs(markdown).reverse()) {
    const target = replacements.get(ref.url);
    if (target === undefined) continue;
    out = out.slice(0, ref.start) + target + out.slice(ref.end);
  }
  return out;
}
