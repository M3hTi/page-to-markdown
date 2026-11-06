import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import { runSelectionCapture, type SelectionOutcome } from '@/popup/selection-logic';
import type { ExtractionResult, ExtractionSuccess, Settings } from '@/types';
import { detectLanguage, languageFromClass } from '@/code/language-detector';
import { renderFrontmatter } from '@/markdown/metadata';
import { buildToc } from '@/markdown/toc';
import { calloutKind } from '@/markdown/callouts';
import { isComplexTable, tableToPlainText } from '@/markdown/tables';
import { imageAltText, resolveImageUrl } from '@/markdown/images';

const CALLOUT_CONTAINERS = new Set(['DIV', 'SECTION', 'ASIDE', 'P', 'BLOCKQUOTE']);

/** Containers used by syntax highlighters whose classes may carry a hint. */
const HIGHLIGHT_ANCESTOR_SELECTOR =
  '[class*="language-"], [class*="lang-"], .highlight, .hljs, .codehilite, .sourceCode';

function codeLanguage(pre: Element, settings: Settings): string {
  if (!settings.detectCodeLanguage) return '';

  const codeEl = pre.querySelector('code');
  // 1. Explicit class hints on <code>, <pre>, or a highlighter ancestor.
  const hint =
    languageFromClass(codeEl?.getAttribute('class')) ??
    languageFromClass(pre.getAttribute('class')) ??
    languageFromClass(pre.closest(HIGHLIGHT_ANCESTOR_SELECTOR)?.getAttribute('class'));
  if (hint) return hint;

  // 2. highlight.js auto-detection over the restricted subset;
  //    low confidence yields '' (untagged fence).
  return detectLanguage((codeEl ?? pre).textContent ?? '') ?? '';
}

function fencedCodeBlock(pre: Element, settings: Settings): string {
  const text = ((pre.querySelector('code') ?? pre).textContent ?? '').replace(/\n$/, '');
  const longestRun = text.match(/`+/g)?.reduce((m, r) => Math.max(m, r.length), 0) ?? 0;
  const fence = '`'.repeat(Math.max(3, longestRun + 1));
  return `\n\n${fence}${codeLanguage(pre, settings)}\n${text}\n${fence}\n\n`;
}

export function createTurndown(settings: Settings, baseUrl: string): TurndownService {
  const service = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '*',
    hr: '---',
  });
  service.remove(['script', 'style']);

  // Rule order matters: rules added later take precedence over earlier ones,
  // so custom rules come after the GFM plugin to override its table handling.
  gfm(service);

  // Turndown's default list prefix is "-   " (three spaces); emit the
  // conventional single space instead, keeping nested-list indentation valid.
  service.addRule('listItem', {
    filter: 'li',
    replacement: (content, node, options) => {
      const body = content
        .replace(/^\n+/, '')
        .replace(/\n+$/, '\n')
        .replace(/\n/gm, '\n    ');
      let prefix = `${options.bulletListMarker} `;
      const parent = node.parentNode as HTMLElement | null;
      if (parent?.nodeName === 'OL') {
        const start = parent.getAttribute('start');
        const index = Array.prototype.indexOf.call(parent.children, node);
        prefix = `${start ? Number(start) + index : index + 1}. `;
      }
      return prefix + body + (node.nextSibling && !/\n$/.test(body) ? '\n' : '');
    },
  });

  service.addRule('complexTableFallback', {
    filter: (node) => node.nodeName === 'TABLE' && isComplexTable(node),
    replacement: (_content, node) => `\n\n${tableToPlainText(node as Element)}\n\n`,
  });

  service.addRule('fencedCodeWithLanguage', {
    filter: (node) =>
      node.nodeName === 'PRE' ||
      // Bare <code> blocks that are direct children of highlighter containers.
      (node.nodeName === 'CODE' &&
        node.parentElement?.nodeName !== 'PRE' &&
        /\n/.test(node.textContent ?? '')),
    replacement: (_content, node) => fencedCodeBlock(node as Element, settings),
  });

  // Callouts use GitHub alert syntax (> [!WARNING]), which GitHub, GitLab,
  // Obsidian etc. render with icons and colored borders; other renderers
  // degrade gracefully to a plain blockquote.
  service.addRule('callout', {
    filter: (node) =>
      CALLOUT_CONTAINERS.has(node.nodeName) && calloutKind(node as Element) !== null,
    replacement: (content, node) => {
      const kind = calloutKind(node as Element) ?? 'NOTE';
      const body = content.trim().replace(/^>\s?/gm, '');
      if (!body) return '';
      const quoted = body
        .split('\n')
        .map((line) => (line.trim() ? `> ${line}` : '>'))
        .join('\n');
      return `\n\n> [!${kind}]\n${quoted}\n\n`;
    },
  });

  service.addRule('image', {
    filter: 'img',
    replacement: (_content, node) => {
      if (!settings.preserveImages) return '';
      const url = resolveImageUrl(node as Element, baseUrl);
      if (!url) return '';
      const alt = imageAltText(node as Element).replace(/([[\]])/g, '\\$1');
      return `![${alt}](${url})`;
    },
  });

  service.addRule('link', {
    filter: (node) => node.nodeName === 'A',
    replacement: (content, node) => {
      if (!settings.preserveLinks) return content;
      const href = (node as Element).getAttribute('href');
      if (!href || href.startsWith('javascript:')) return content;
      let absolute: string;
      try {
        absolute = new URL(href, baseUrl).href;
      } catch {
        return content;
      }
      return content.trim() ? `[${content}](${absolute})` : '';
    },
  });

  return service;
}

/**
 * Full pipeline: article HTML → Markdown body, plus optional frontmatter,
 * title heading, and table of contents according to the settings.
 */
export function convertToMarkdown(
  payload: ExtractionSuccess,
  settings: Settings,
  now: Date = new Date(),
  // prependTitleHeading: true for whole-page capture (default, unchanged
  // behavior); selection capture passes false so a clipped fragment isn't
  // given the page's title as an h1.
  options: { prependTitleHeading?: boolean } = {},
): string {
  const { prependTitleHeading = true } = options;
  const service = createTurndown(settings, payload.url);
  let body = service.turndown(payload.html).trim();

  // Readability strips the page <h1>; restore the title so the heading
  // hierarchy starts at h1 (skip if the content already leads with one, or if
  // the caller opted out via prependTitleHeading: false).
  if (prependTitleHeading && payload.title && !/^#\s/.test(body)) {
    body = `# ${payload.title}\n\n${body}`;
  }

  const content: string[] = [];
  if (settings.includeToc) {
    const toc = buildToc(body);
    if (toc) content.push(toc);
  }
  content.push(body);
  let main = content.join('\n\n');
  // An HTML block makes renderers lay RTL content out right-to-left; the blank
  // lines inside it keep the Markdown in between parsed as Markdown.
  if (payload.dir === 'rtl' && settings.rtlWrapper) main = `<div dir="rtl">\n\n${main}\n\n</div>`;

  const parts: string[] = [];
  if (settings.includeMetadata) {
    parts.push(
      renderFrontmatter(settings.frontmatterTemplate, {
        title: payload.title,
        url: payload.url,
        byline: payload.byline,
        date: now,
      }),
    );
  }
  parts.push(main);

  return `${parts.join('\n\n')}\n`;
}

/**
 * The ONE selection-conversion pipeline (#19): resolve the captured selection,
 * convert it without the page-title h1, apply the empty-output gate. Both
 * popup entries — the "Convert selection" button and a pending context-menu
 * capture — dispatch here; the context-menu path must never fork its own
 * conversion (pinned by the identity test in converter.test.ts).
 */
export function convertCapturedSelection(
  result: ExtractionResult,
  settings: Settings,
  now?: Date,
): SelectionOutcome {
  return runSelectionCapture(result, (p) =>
    convertToMarkdown(p, settings, now, { prependTitleHeading: false }),
  );
}
