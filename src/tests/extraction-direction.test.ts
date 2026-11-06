import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { CaptureMode, ExtractionResult, ExtractionSuccess } from '@/types';

// Extraction reports the text direction of what it captured, so the output
// can be laid out right-to-left for Persian, Arabic, Hebrew… pages.

type Extract = (mode?: CaptureMode, siteSelectors?: string[]) => ExtractionResult;
let extract: Extract;
beforeAll(async () => {
  await import('@/content/extract');
  extract = (window as unknown as { __pageToMarkdownExtract: Extract }).__pageToMarkdownExtract;
});
afterEach(() => {
  document.documentElement.removeAttribute('dir');
  window.getSelection()?.removeAllRanges();
});

const FA = Array(30)
  .fill('<p>کواتموک کاردناس سیاستمدار مکزیکی است که در سال ۱۹۳۴ در مکزیکو سیتی به دنیا آمد و بعدها رهبر حزب شد.</p>')
  .join('');
const EN = Array(30)
  .fill('<p>Closures let a function keep using the variables of the scope it was created in, long after it returned.</p>')
  .join('');

function page(htmlDir: string | null, body: string): ExtractionSuccess {
  if (htmlDir) document.documentElement.setAttribute('dir', htmlDir);
  document.title = 'Page';
  document.body.innerHTML = body;
  const result = extract('whole-page');
  if (!result.ok) throw new Error('expected content');
  return result;
}

function selection(htmlDir: string | null, body: string, selectId: string): ExtractionSuccess {
  if (htmlDir) document.documentElement.setAttribute('dir', htmlDir);
  document.body.innerHTML = body;
  const range = document.createRange();
  range.selectNodeContents(document.getElementById(selectId)!);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
  const result = extract('selection');
  if (!result.ok) throw new Error('expected a selection');
  return result;
}

describe('whole-page extraction reports the direction of the content it picked', () => {
  it('an RTL page (<html dir="rtl">) is rtl', () => {
    expect(page('rtl', `<article><h1>کاردناس</h1>${FA}</article>`).dir).toBe('rtl');
  });

  it('an LTR page is ltr, with or without <html dir>', () => {
    expect(page('ltr', `<article><h1>Closures</h1>${EN}</article>`).dir).toBe('ltr');
    expect(page(null, `<article><h1>Closures</h1>${EN}</article>`).dir).toBe('ltr');
  });

  it('the picked content decides over <html dir>: RTL content in an LTR page, and vice versa', () => {
    expect(page('ltr', `<nav>Home About</nav><article dir="rtl"><h1>کاردناس</h1>${FA}</article>`).dir).toBe('rtl');
    expect(page('rtl', `<nav>خانه</nav><article dir="ltr"><h1>Closures</h1>${EN}</article>`).dir).toBe('ltr');
  });
});

describe('selection capture reports the direction at the selection', () => {
  it('an RTL selection inside an LTR page is rtl', () => {
    const body = `<p>Some English text.</p><div dir="rtl"><p id="pick">متن فارسی انتخاب‌شده</p></div>`;
    expect(selection('ltr', body, 'pick').dir).toBe('rtl');
  });

  it('an LTR selection inside an RTL page is ltr', () => {
    const body = `<p>متن فارسی</p><div dir="ltr"><p id="pick">Selected English text</p></div>`;
    expect(selection('rtl', body, 'pick').dir).toBe('ltr');
  });

  it('a selection with no dir anywhere is ltr', () => {
    expect(selection(null, '<p id="pick">Plain text</p>', 'pick').dir).toBe('ltr');
  });
});
