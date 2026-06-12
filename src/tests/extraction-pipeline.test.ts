import { describe, expect, it } from 'vitest';
import { Readability } from '@mozilla/readability';
import { convertToMarkdown } from '@/markdown/converter';
import { DEFAULT_SETTINGS, type ExtractionSuccess } from '@/types';

// End-to-end: Readability (configured as in content/extract.ts) must keep
// the class hints the popup-side converter relies on for callouts and
// code-language detection. Readability strips classes unless keepClasses
// is set — this test guards that wiring.

const filler = Array(40)
  .fill('<p>JavaScript variables are named storage for data, and this sentence pads the article body so Readability accepts it as real content.</p>')
  .join('\n');

const PAGE = `<!doctype html><html><head><title>Variables</title></head><body>
  <article>
    <h1>Variables</h1>
    ${filler}
    <div class="important important_warn">
      <div class="important__header">Reserved names</div>
      <div class="important__content"><p>There is a list of reserved words.</p></div>
    </div>
    <pre><code class="language-js">let message = 'Hello';</code></pre>
    ${filler}
  </article>
</body></html>`;

function extractLikeContentScript(html: string): ExtractionSuccess {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const article = new Readability(doc, { keepClasses: true }).parse();
  if (!article?.content) throw new Error('Readability found no content');
  return {
    ok: true,
    title: article.title ?? 'Variables',
    byline: article.byline ?? null,
    url: 'https://javascript.info/variables',
    html: article.content,
    textLength: article.textContent?.trim().length ?? 0,
  };
}

describe('extraction → conversion pipeline', () => {
  it('keeps callout and code-language class hints through Readability', () => {
    const md = convertToMarkdown(extractLikeContentScript(PAGE), {
      ...DEFAULT_SETTINGS,
      includeMetadata: false,
      includeToc: false,
    });
    expect(md).toContain('> [!WARNING]');
    expect(md).toContain('> There is a list of reserved words.');
    expect(md).toContain("```javascript\nlet message = 'Hello';\n```");
  });
});
