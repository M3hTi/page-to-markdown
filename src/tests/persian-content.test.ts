import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { convertToMarkdown } from '@/markdown/converter';
import { buildToc } from '@/markdown/toc';
import { githubSlug } from '@/utils/slug';
import { DEFAULT_SETTINGS, type ExtractionResult, type ExtractionSuccess } from '@/types';

// RTL item 4: Persian content survives the real pipeline. The fixture is the
// fa.wikipedia article on Cuauhtémoc Cárdenas (<html dir="rtl">, ZWNJ-heavy,
// MediaWiki TemplateStyles <style> blocks inside the content), trimmed to <main>.

const FIXTURE = resolve(__dirname, 'fixtures/fa-wikipedia-cuauhtemoc-cardenas.html');
let payload: ExtractionSuccess;
let markdown: string;

beforeAll(async () => {
  const parsed = new DOMParser().parseFromString(readFileSync(FIXTURE, 'utf-8'), 'text/html');
  for (const a of Array.from(parsed.documentElement.attributes)) {
    document.documentElement.setAttribute(a.name, a.value);
  }
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
  await import('@/content/extract');
  const result = (window as unknown as { __pageToMarkdownExtract: () => ExtractionResult }).__pageToMarkdownExtract();
  if (!result.ok) throw new Error('expected content');
  payload = result;
  markdown = convertToMarkdown(payload, DEFAULT_SETTINGS, new Date('2026-11-06T12:00:00Z'));
});

const body = () => markdown.slice(markdown.indexOf('<div dir="rtl">'));

describe('the fa.wikipedia fixture end to end', () => {
  it('is detected as RTL and wrapped, frontmatter outside', () => {
    expect(payload.dir).toBe('rtl');
    expect(markdown.startsWith('---\ntitle: "کواتموک کاردناس')).toBe(true); // Readability keeps the site suffix here
    expect(markdown).toContain('---\n\n<div dir="rtl">\n\n## Table of Contents');
    expect(markdown.endsWith('\n\n</div>\n')).toBe(true);
  });

  it('keeps ZWNJ (U+200C) in the body text', () => {
    expect(body()).toContain('ویکی‌پدیا'); // "Wikipedia", spelled with a ZWNJ
    expect((body().match(/‌/g) ?? []).length).toBeGreaterThan(20);
  });

  it('table-of-contents anchors point at real headings, e.g. "اوایل زندگی و تحصیلات"', () => {
    expect(markdown).toContain('[اوایل زندگی و تحصیلات](#اوایل-زندگی-و-تحصیلات)');
    expect(body()).toContain('\n## اوایل زندگی و تحصیلات\n');
    const headings = [...body().matchAll(/^#{1,6} (.+)$/gm)].map((m) => githubSlug(m[1]));
    const anchors = [...markdown.matchAll(/\]\(#([^)]+)\)/g)].map((m) => m[1]);
    expect(anchors.length).toBeGreaterThan(0);
    for (const anchor of anchors) expect(headings, anchor).toContain(anchor);
  });

  it('carries no CSS text from the inline <style> blocks', () => {
    expect(markdown).not.toContain('IPA-label-small');
    expect(markdown).not.toContain('.mw-parser-output');
    expect(markdown).not.toMatch(/\{[^}\n]*(font-size|display|margin)\s*:/);
  });
});

describe("anchors match GitHub's format for Persian headings", () => {
  // Expected values are github-slugger 2.0.0's output (the reference
  // implementation of GitHub's heading anchors), checked 2026-11-06.
  it.each([
    ['اوایل زندگی و تحصیلات', 'اوایل-زندگی-و-تحصیلات'],
    ['تاریخچهٔ کاردناس', 'تاریخچهٔ-کاردناس'], // ezafe U+0654 is a combining mark: GitHub keeps it
    ['زندگی‌نامه', 'زندگینامه'], // ZWNJ is a format character: GitHub drops it
    ['آغاز فعالیت سیاسی', 'آغاز-فعالیت-سیاسی'],
  ])('%j -> %j', (heading, anchor) => {
    expect(githubSlug(heading)).toBe(anchor);
  });

  it('the TOC keeps the ezafe mark in its link, so it reaches the heading on GitHub', () => {
    expect(buildToc('## تاریخچهٔ کاردناس\n\ntext')).toContain('[تاریخچهٔ کاردناس](#تاریخچهٔ-کاردناس)');
  });
});
