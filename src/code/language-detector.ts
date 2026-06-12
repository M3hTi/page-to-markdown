import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import xml from 'highlight.js/lib/languages/xml';
import css from 'highlight.js/lib/languages/css';
import json from 'highlight.js/lib/languages/json';
import bash from 'highlight.js/lib/languages/bash';
import shell from 'highlight.js/lib/languages/shell';
import sql from 'highlight.js/lib/languages/sql';
import java from 'highlight.js/lib/languages/java';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import go from 'highlight.js/lib/languages/go';
import rust from 'highlight.js/lib/languages/rust';
import php from 'highlight.js/lib/languages/php';
import ruby from 'highlight.js/lib/languages/ruby';
import yaml from 'highlight.js/lib/languages/yaml';
import markdown from 'highlight.js/lib/languages/markdown';

const LANGUAGES: Record<string, Parameters<typeof hljs.registerLanguage>[1]> = {
  javascript,
  typescript,
  python,
  xml,
  css,
  json,
  bash,
  shell,
  sql,
  java,
  c,
  cpp,
  csharp,
  go,
  rust,
  php,
  ruby,
  yaml,
  markdown,
};

for (const [name, lang] of Object.entries(LANGUAGES)) {
  hljs.registerLanguage(name, lang);
}

const SUBSET = Object.keys(LANGUAGES);

/** Common aliases mapped to canonical fence tags. */
const ALIASES: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  node: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  python3: 'python',
  html: 'html',
  xhtml: 'html',
  xml: 'xml',
  svg: 'xml',
  sh: 'bash',
  zsh: 'bash',
  shell: 'shell',
  console: 'shell',
  'c++': 'cpp',
  cc: 'cpp',
  hpp: 'cpp',
  'c#': 'csharp',
  cs: 'csharp',
  golang: 'go',
  rs: 'rust',
  rb: 'ruby',
  yml: 'yaml',
  md: 'markdown',
};

export function normalizeLanguage(hint: string): string {
  const lower = hint.toLowerCase();
  return ALIASES[lower] ?? lower;
}

const CLASS_HINT_RE = /(?:^|\s)(?:language-|lang-|hljs-)([\w+#-]+)/i;

/**
 * Extracts an explicit language hint from a class string
 * (language-js, lang-python, hljs-typescript ...). Returns null if none.
 */
export function languageFromClass(className: string | null | undefined): string | null {
  if (!className) return null;
  const m = className.match(CLASS_HINT_RE);
  if (!m) return null;
  const normalized = normalizeLanguage(m[1]);
  // hljs- classes also cover token names (hljs-keyword); only accept real hints.
  if (/^hljs-/i.test(m[0].trim()) && !SUBSET.includes(normalized) && normalized !== 'html') {
    return null;
  }
  return normalized;
}

/** Minimum highlightAuto relevance to trust auto-detection. */
export const MIN_RELEVANCE = 5;

/**
 * Auto-detects a language with highlight.js restricted to the allowed subset.
 * Returns null when confidence is low (relevance < 5).
 */
export function detectLanguage(code: string): string | null {
  const trimmed = code.trim();
  if (!trimmed) return null;
  const result = hljs.highlightAuto(trimmed, SUBSET);
  if (!result.language || result.relevance < MIN_RELEVANCE) return null;
  return result.language;
}
