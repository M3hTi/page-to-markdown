import { isValidSelector } from '@/options/site-overrides-logic';
import { prepareRuleCheck, type RuleCheck } from '@/content/safety';

/*
 * Element picker, selector generation (spec §5). Turns the element the user
 * clicked into a site rule that keeps matching on other pages of the same
 * site, never takes the article with it, and reads sensibly in the options
 * page. Every rule is built from names the site chose (id, class, test
 * attribute); there is deliberately no position-based (nth-of-type) fallback.
 * When nothing stable exists the result is empty and the panel says "Try Bigger".
 */

// Only plain identifiers: no escaping is ever needed, and odd characters
// (`md:flex`, `w-1/2`, React's `:r1:` ids) are generated/utility tokens anyway.
const SAFE_IDENT = /^-?[A-Za-z_][A-Za-z0-9_-]*$/;

const STATE =
  /^(is|has)-|^(active|open|opened|closed|show|shown|hidden|visible|selected|current|focus|focused|hover|expanded|collapsed|loaded|loading|sticky|fixed|scrolled)$/;
const GENERIC =
  /^(container|wrapper|wrap|inner|outer|content|row|col|clearfix|flex|grid|block|box|main|section|item)$/;

/** A token a site is unlikely to regenerate between builds or page loads. */
export function isStableToken(token: string): boolean {
  if (!SAFE_IDENT.test(token) || token.length > 40) return false;
  if (/^(css|sc|jsx|svelte|astro|emotion)-/.test(token)) return false; // CSS-in-JS
  // CSS-modules hash: `__` + 5+ chars with a digit or capital (BEM's block__element has neither)
  if (/__(?=[a-z]*[0-9A-Z])[A-Za-z0-9]{5,}$/.test(token)) return false;
  if (/\d{4,}/.test(token)) return false; // ad-12345678, ember1234
  // any -/_ segment of 5+ chars mixing letters and digits: "3fGh2", "a1b2c"
  return !token.split(/[-_]/).some((s) => s.length >= 5 && /\d/.test(s) && /[a-z]/i.test(s));
}

/** Stable, and not a state toggle or a layout word every page uses. */
export const isStableClass = (c: string): boolean => isStableToken(c) && !STATE.test(c) && !GENERIC.test(c);

/** Attributes sites keep stable on purpose, in preference order. */
const STABLE_ATTRS = [
  'data-testid',
  'data-test',
  'data-qa',
  'data-component',
  'data-module',
  'itemprop',
  'role',
  'aria-label',
] as const;
/** aria-label is prose; allow what can sit in `[attr="…"]` without escaping. */
const ARIA_LABEL_VALUE = /^[\w .,'-]{1,40}$/;

export interface Candidate {
  selector: string;
  matchCount: number;
}

export interface PickResult {
  /** First kept candidate matching only the picked element. */
  exact: Candidate | null;
  /** First kept class/attribute candidate matching more than one element.
   * Its tag is part of the selector, so every match has the same tag. */
  similar: Candidate | null;
}

type Kind = 'id' | 'class' | 'attr';

/** The candidate if it is safe to offer, else null (spec §5 "kept only if").
 * `check` is null only for the ignoreSize classification pass. */
function keep(el: Element, doc: Document, selector: string, check: RuleCheck | null): Candidate | null {
  if (!isValidSelector(selector)) return null;
  let matches: Element[];
  try {
    matches = Array.from(doc.querySelectorAll(selector));
  } catch {
    return null;
  }
  if (!matches.includes(el)) return null;
  // The same check extraction runs, so a rule offered here is never skipped
  // there. It also keeps html/body out: they count as the whole page.
  if (check?.removesTooMuch(selector)) return null;
  return { selector, matchCount: matches.length };
}

/**
 * `ignoreSize` skips only the 50% check. It tells the picker whether an empty
 * result means "too much" (stable names exist but every rule is too big) or
 * "no stable rule"; its result must never be offered for saving.
 */
export function buildCandidates(
  el: Element,
  doc: Document = el.ownerDocument,
  { ignoreSize = false }: { ignoreSize?: boolean } = {},
): PickResult {
  const tag = el.localName;
  const check = ignoreSize ? null : prepareRuleCheck(doc);
  const kept: Array<Candidate & { kind: Kind }> = [];
  const add = (selector: string, kind: Kind) => {
    const candidate = keep(el, doc, selector, check);
    if (candidate) kept.push({ ...candidate, kind });
    return candidate;
  };

  // 1. A unique stable id.
  const id = el.getAttribute('id');
  if (id && isStableToken(id)) {
    const candidate = keep(el, doc, `#${id}`, check);
    if (candidate?.matchCount === 1) kept.push({ ...candidate, kind: 'id' });
  }

  // 2. tag.class for each stable class; 3. pairs only if no single one qualified.
  const classes = Array.from(el.classList).filter(isStableClass);
  const singles = classes.map((c) => add(`${tag}.${c}`, 'class')).filter(Boolean);
  if (singles.length === 0) {
    for (let i = 0; i < classes.length; i += 1) {
      for (let j = i + 1; j < classes.length; j += 1) add(`${tag}.${classes[i]}.${classes[j]}`, 'class');
    }
  }

  // 4. Stable attributes.
  for (const attr of STABLE_ATTRS) {
    const value = el.getAttribute(attr);
    if (value === null) continue;
    const quotable = attr === 'aria-label' ? ARIA_LABEL_VALUE.test(value) : SAFE_IDENT.test(value);
    if (quotable) add(`${tag}[${attr}="${value}"]`, 'attr');
  }

  const strip = (c: (Candidate & { kind: Kind }) | undefined): Candidate | null =>
    c ? { selector: c.selector, matchCount: c.matchCount } : null;
  return {
    exact: strip(kept.find((c) => c.matchCount === 1)),
    similar: strip(kept.find((c) => c.kind !== 'id' && c.matchCount > 1)),
  };
}

const KIND_NAMES: Record<string, string> = {
  nav: 'navigation menu',
  aside: 'sidebar',
  header: 'header',
  footer: 'footer',
  form: 'form',
  img: 'image',
  picture: 'image',
  figure: 'figure',
  video: 'video',
  iframe: 'embedded frame',
  table: 'table',
  ul: 'list',
  ol: 'list',
  button: 'button',
  a: 'link',
  p: 'paragraph',
};

const SNIPPET_CHARS = 40;

/** "Sidebar · Related articles…": what the element is, in words, plus its text. */
export function friendlyName(el: Element): string {
  const role = el.getAttribute('role');
  const kind =
    role === 'dialog' || role === 'alertdialog'
      ? 'pop-up'
      : /^h[1-6]$/.test(el.localName)
        ? 'heading'
        : (KIND_NAMES[el.localName] ?? 'box');
  const name = kind[0].toUpperCase() + kind.slice(1);
  const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const snippet = text.length > SNIPPET_CHARS ? `${text.slice(0, SNIPPET_CHARS).trimEnd()}…` : text;
  return snippet ? `${name} · ${snippet}` : name;
}

/** The first selector matching the element or an ancestor (removing a parent
 * removes the child), or null. An invalid selector is skipped. */
export function coveredBy(el: Element, selectors: readonly string[]): string | null {
  for (const selector of selectors) {
    try {
      if (el.closest(selector)) return selector;
    } catch {
      // Not a selector this browser accepts; it can't cover anything.
    }
  }
  return null;
}
