import { describe, expect, it } from 'vitest';
import { convertCapturedSelection, convertToMarkdown } from '@/markdown/converter';
import { runSelectionCapture } from '@/popup/selection-logic';
import { calloutKind } from '@/markdown/callouts';
import { isComplexTable, tableToPlainText } from '@/markdown/tables';
import { imageAltText, resolveImageUrl } from '@/markdown/images';
import { DEFAULT_SETTINGS, type ExtractionSuccess, type Settings } from '@/types';

const BASE_URL = 'https://example.com/articles/post';

function payload(html: string, title = 'Test Article'): ExtractionSuccess {
  return { ok: true, title, byline: null, url: BASE_URL, html, textLength: 1000 };
}

function settings(overrides: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, ...overrides };
}

function el(html: string): Element {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div.firstElementChild as Element;
}

const NO_EXTRAS: Partial<Settings> = { includeMetadata: false, includeToc: false };

describe('convertToMarkdown', () => {
  it('converts headings, paragraphs and lists', () => {
    const md = convertToMarkdown(
      payload('<h2>Section</h2><p>Hello <strong>world</strong></p><ul><li>a</li><li>b</li></ul>'),
      settings(NO_EXTRAS),
    );
    expect(md).toContain('# Test Article');
    expect(md).toContain('## Section');
    expect(md).toContain('Hello **world**');
    expect(md).toContain('- a\n- b');
  });

  it('does not duplicate the title when content starts with an h1', () => {
    const md = convertToMarkdown(payload('<h1>Test Article</h1><p>x</p>'), settings(NO_EXTRAS));
    expect(md.match(/^# /gm)).toHaveLength(1);
  });

  it('prepends frontmatter when includeMetadata is on', () => {
    const md = convertToMarkdown(
      payload('<p>x</p>'),
      settings({ includeToc: false }),
      new Date('2026-06-12T00:00:00Z'),
    );
    expect(md.startsWith('---\ntitle: "Test Article"\n')).toBe(true);
    expect(md).toContain('source: "https://example.com/articles/post"');
    expect(md).toContain('exported_at: "2026-06-12"');
  });

  it('inserts a TOC after frontmatter when includeToc is on', () => {
    const md = convertToMarkdown(
      payload('<h2>Alpha</h2><p>x</p><h2>Beta</h2>'),
      settings({ includeMetadata: false }),
    );
    const tocIndex = md.indexOf('## Table of Contents');
    expect(tocIndex).toBeGreaterThanOrEqual(0);
    expect(tocIndex).toBeLessThan(md.indexOf('# Test Article'));
    expect(md).toContain('- [Alpha](#alpha)');
    expect(md).toContain('- [Beta](#beta)');
  });

  it('resolves relative links to absolute when preserveLinks is on', () => {
    const md = convertToMarkdown(
      payload('<p><a href="/about">About</a></p>'),
      settings(NO_EXTRAS),
    );
    expect(md).toContain('[About](https://example.com/about)');
  });

  it('unwraps links to plain text when preserveLinks is off', () => {
    const md = convertToMarkdown(
      payload('<p><a href="/about">About</a> page</p>'),
      settings({ ...NO_EXTRAS, preserveLinks: false }),
    );
    expect(md).toContain('About page');
    expect(md).not.toContain('[About]');
  });

  it('resolves image URLs and falls back to data-src, with default alt', () => {
    const md = convertToMarkdown(
      payload('<p><img src="../img/cat.png" alt="A cat"><img data-src="lazy.png"></p>'),
      settings(NO_EXTRAS),
    );
    expect(md).toContain('![A cat](https://example.com/img/cat.png)');
    expect(md).toContain('![Image](https://example.com/articles/lazy.png)');
  });

  it('drops images when preserveImages is off', () => {
    const md = convertToMarkdown(
      payload('<p>before <img src="x.png" alt="pic"> after</p>'),
      settings({ ...NO_EXTRAS, preserveImages: false }),
    );
    expect(md).not.toContain('![');
    expect(md).toContain('before  after');
  });

  it('preserves an explicit empty alt as ![](src) (decorative image)', () => {
    const md = convertToMarkdown(payload('<p><img src="/logo.png" alt=""></p>'), settings(NO_EXTRAS));
    expect(md).toContain('![](https://example.com/logo.png)');
  });

  it('uses the "Image" fallback only when the alt attribute is missing', () => {
    const md = convertToMarkdown(payload('<p><img src="/logo.png"></p>'), settings(NO_EXTRAS));
    expect(md).toContain('![Image](https://example.com/logo.png)');
  });

  it('emits a language-tagged fence from an explicit class hint', () => {
    const md = convertToMarkdown(
      payload('<pre><code class="language-js">const x = 1;</code></pre>'),
      settings(NO_EXTRAS),
    );
    expect(md).toContain('```javascript\nconst x = 1;\n```');
  });

  it('auto-detects obvious code when there is no class hint', () => {
    const code = 'def greet(name):\n    print(f"hello {name}")\n\nif __name__ == "__main__":\n    greet("world")';
    const md = convertToMarkdown(
      payload(`<pre><code>${code}</code></pre>`),
      settings(NO_EXTRAS),
    );
    expect(md).toContain('```python\n');
  });

  it('emits untagged fences when detectCodeLanguage is off', () => {
    const md = convertToMarkdown(
      payload('<pre><code class="language-js">const x = 1;</code></pre>'),
      settings({ ...NO_EXTRAS, detectCodeLanguage: false }),
    );
    expect(md).toContain('```\nconst x = 1;\n```');
    expect(md).not.toContain('```javascript');
  });

  it('emits untagged fences for low-confidence snippets', () => {
    const md = convertToMarkdown(
      payload('<pre><code>plain words here</code></pre>'),
      settings(NO_EXTRAS),
    );
    expect(md).toContain('```\nplain words here\n```');
  });

  it('converts simple tables to GFM', () => {
    const md = convertToMarkdown(
      payload(
        '<table><thead><tr><th>Name</th><th>Age</th></tr></thead><tbody><tr><td>Ann</td><td>3</td></tr></tbody></table>',
      ),
      settings(NO_EXTRAS),
    );
    expect(md).toContain('| Name | Age |');
    expect(md).toContain('| Ann | 3 |');
  });

  it('downgrades complex tables (colspan) to plain-text lines', () => {
    const md = convertToMarkdown(
      payload(
        '<table><tr><td colspan="2">Header</td></tr><tr><td>a</td><td>b</td></tr></table>',
      ),
      settings(NO_EXTRAS),
    );
    expect(md).not.toContain('|');
    expect(md).toContain('Header');
    expect(md).toContain('a — b');
  });

  it('converts blockquotes', () => {
    const md = convertToMarkdown(payload('<blockquote>quoted text</blockquote>'), settings(NO_EXTRAS));
    expect(md).toContain('> quoted text');
  });

  it('renders callout boxes as GitHub alerts', () => {
    const md = convertToMarkdown(
      payload('<div class="alert warning">Mind the gap.</div>'),
      settings(NO_EXTRAS),
    );
    expect(md).toContain('> [!WARNING]\n> Mind the gap.');
  });

  it('renders generic callout/admonition boxes as NOTE alerts', () => {
    const md = convertToMarkdown(
      payload('<div class="admonition">Heads up.</div>'),
      settings(NO_EXTRAS),
    );
    expect(md).toContain('> [!NOTE]\n> Heads up.');
  });

  it('keeps multi-paragraph callouts inside one alert', () => {
    const md = convertToMarkdown(
      payload('<div class="warning"><p>First.</p><p>Second.</p></div>'),
      settings(NO_EXTRAS),
    );
    expect(md).toContain('> [!WARNING]\n> First.\n>\n> Second.');
  });
});

describe('callout helpers', () => {
  it('maps classes and roles to alert kinds', () => {
    expect(calloutKind(el('<div class="callout-important">x</div>'))).toBe('IMPORTANT');
    expect(calloutKind(el('<div role="note">x</div>'))).toBe('NOTE');
    expect(calloutKind(el('<div class="alert alert-warning">x</div>'))).toBe('WARNING');
    expect(calloutKind(el('<div class="danger">x</div>'))).toBe('CAUTION');
    expect(calloutKind(el('<div class="hint">x</div>'))).toBe('TIP');
    expect(calloutKind(el('<div class="content">x</div>'))).toBeNull();
  });

  it('tokenizes BEM-style class names', () => {
    expect(calloutKind(el('<div class="important important_warn">x</div>'))).toBe('WARNING');
  });

  it('does not fire on incidental keyword substrings in compound class names', () => {
    // Regression for #2: ordinary elements whose class merely contains a generic
    // keyword as a sub-token (info, alert, error) must NOT become callouts.
    expect(calloutKind(el('<div class="related-info">x</div>'))).toBeNull();
    expect(calloutKind(el('<p class="alert-dismissible">x</p>'))).toBeNull();
    expect(calloutKind(el('<div class="error-message">x</div>'))).toBeNull();
    expect(calloutKind(el('<div class="form-error">x</div>'))).toBeNull();
    expect(calloutKind(el('<div class="user-info-panel">x</div>'))).toBeNull();
  });

  it('still detects genuine callout classes, including standalone generic words', () => {
    // Standalone generic words ARE callouts (e.g. a doc-framework `.info` box)...
    expect(calloutKind(el('<div class="info">x</div>'))).toBe('NOTE');
    expect(calloutKind(el('<div class="alert">x</div>'))).toBe('NOTE');
    // 'error' has no GitHub alert kind; it maps to CAUTION by design.
    expect(calloutKind(el('<div class="error">x</div>'))).toBe('CAUTION');
    // ...and the framework/BEM compounds that pair a container with a kind.
    expect(calloutKind(el('<div class="callout-important">x</div>'))).toBe('IMPORTANT');
  });

  it('resolves Bootstrap multi-class alerts via the standalone "alert" token', () => {
    // Real-world Bootstrap markup: the standalone `alert` matches in the
    // space-split, and the specific kind wins by priority order.
    expect(calloutKind(el('<div class="alert alert-warning">x</div>'))).toBe('WARNING');
    expect(calloutKind(el('<div class="alert alert-info">x</div>'))).toBe('NOTE');
  });
});

describe('table helpers', () => {
  it('flags rowspan/colspan and nested tables as complex', () => {
    expect(isComplexTable(el('<table><tr><td rowspan="2">x</td></tr></table>'))).toBe(true);
    expect(isComplexTable(el('<table><tr><td><table></table></td></tr></table>'))).toBe(true);
    expect(isComplexTable(el('<table><tr><td>x</td></tr></table>'))).toBe(false);
  });

  it('renders plain-text rows', () => {
    expect(
      tableToPlainText(el('<table><tr><td>a</td><td>b</td></tr><tr><td>c</td></tr></table>')),
    ).toBe('a — b\nc');
  });
});

describe('image helpers', () => {
  it('resolves relative srcs against the base URL', () => {
    expect(resolveImageUrl(el('<img src="/a.png">'), BASE_URL)).toBe('https://example.com/a.png');
  });

  it('uses the first srcset candidate when src is missing', () => {
    expect(resolveImageUrl(el('<img srcset="small.png 480w, big.png 800w">'), BASE_URL)).toBe(
      'https://example.com/articles/small.png',
    );
  });

  it('returns null when no source exists', () => {
    expect(resolveImageUrl(el('<img alt="x">'), BASE_URL)).toBeNull();
  });

  it('falls back to "Image" only for a missing alt; preserves an explicit empty alt', () => {
    expect(imageAltText(el('<img src="x.png">'))).toBe('Image'); // no alt attribute
    expect(imageAltText(el('<img src="x.png" alt="Cat">'))).toBe('Cat');
    expect(imageAltText(el('<img src="x.png" alt="">'))).toBe(''); // decorative → ![](src)
  });
});

describe('convertToMarkdown — prependTitleHeading option (#11)', () => {
  it('suppresses the page-title h1 when prependTitleHeading is false', () => {
    const md = convertToMarkdown(
      payload('<p>Just a paragraph with no heading.</p>'),
      settings(NO_EXTRAS),
      new Date(),
      { prependTitleHeading: false },
    );
    expect(md).not.toContain('# Test Article');
    expect(md.trimStart().startsWith('# ')).toBe(false);
  });

  it('prepends the page-title h1 by default (no-op for existing behavior)', () => {
    const md = convertToMarkdown(payload('<p>x</p>'), settings(NO_EXTRAS));
    expect(md).toContain('# Test Article');
  });

  it('prepends the page-title h1 when prependTitleHeading is explicitly true', () => {
    const md = convertToMarkdown(
      payload('<p>x</p>'),
      settings(NO_EXTRAS),
      new Date(),
      { prependTitleHeading: true },
    );
    expect(md).toContain('# Test Article');
  });

  it('keeps title/url in frontmatter even when the title h1 is suppressed', () => {
    const md = convertToMarkdown(
      payload('<p>x</p>'),
      settings({ includeToc: false }), // includeMetadata stays on (default true)
      new Date('2026-06-12T00:00:00Z'),
      { prependTitleHeading: false },
    );
    expect(md).toContain('title: "Test Article"'); // frontmatter source preserved
    expect(md).toContain('source: "https://example.com/articles/post"');
    expect(md).not.toContain('# Test Article'); // ...but no title heading
  });
});

// #21 acceptance pin (conversion layer): auto-generate and the manual
// Generate button both dispatch the popup's single generate() callback, so at
// this layer "identical output" means the whole-page conversion is one
// deterministic function of (payload, settings, date). This is a pin, not new
// logic — it fails if whole-page conversion ever gains hidden state or an
// entry-point-dependent branch.
describe('whole-page conversion — auto vs manual identity (#21)', () => {
  it('produces byte-identical output for the same payload, settings and date', () => {
    const p = payload('<h2>Section</h2><p>Body text</p><pre><code>let x = 1;</code></pre>');
    const fixed = new Date('2026-07-04T00:00:00Z');
    const viaAutoGenerate = convertToMarkdown(p, settings(), fixed);
    const viaManualGenerate = convertToMarkdown(p, settings(), fixed);
    expect(viaAutoGenerate).toBe(viaManualGenerate);
    expect(viaAutoGenerate).toContain('# Test Article'); // whole-page keeps the title h1
  });
});

// #19 acceptance: the context menu and the popup button must share ONE
// selection-conversion pipeline. convertCapturedSelection is that pipeline;
// this pins its output byte-for-byte against the popup-button expression it
// replaced, so any future fork of the context-menu path fails here.
describe('convertCapturedSelection — single selection pipeline (#19)', () => {
  const fixed = new Date('2026-07-04T00:00:00Z');
  const selection = payload('<p>Selected <strong>fragment</strong> only.</p>', 'Big Page Title');

  it('produces output byte-identical to the popup-button selection pipeline', () => {
    const viaButton = runSelectionCapture(selection, (p) =>
      convertToMarkdown(p, settings(), fixed, { prependTitleHeading: false }),
    );
    const viaContextMenu = convertCapturedSelection(selection, settings(), fixed);
    expect(viaContextMenu).toEqual(viaButton);
    expect(viaContextMenu.kind).toBe('ready');
    if (viaContextMenu.kind === 'ready' && viaButton.kind === 'ready') {
      expect(viaContextMenu.markdown).toBe(viaButton.markdown);
    }
  });

  it('keeps selection semantics: converts the selection only, no page-title h1', () => {
    const outcome = convertCapturedSelection(selection, settings(NO_EXTRAS));
    expect(outcome.kind).toBe('ready');
    if (outcome.kind === 'ready') {
      expect(outcome.markdown).toContain('Selected **fragment** only.');
      expect(outcome.markdown).not.toContain('# Big Page Title');
    }
  });

  it('surfaces the no-selection race unchanged (never a whole-page fallback)', () => {
    expect(convertCapturedSelection({ ok: false, reason: 'no-content' }, settings())).toEqual({
      kind: 'no-selection',
    });
  });
});
