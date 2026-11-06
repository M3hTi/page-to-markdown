import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildCandidates,
  coveredBy,
  friendlyName,
  isStableClass,
  isStableToken,
  type PickResult,
} from '@/picker/selector';
import { isValidSelector } from '@/options/site-overrides-logic';
import { NOISE_SELECTORS } from '@/content/noise';

// Picker build step 5 (spec §5, §11): turn the element the user clicked into a
// rule that survives other pages of the same site, never removes the article,
// and reads sensibly in the options page. No structural nth-of-type fallback.

const ARTICLE_TEXT = Array(40)
  .fill('<p>Closures let a function keep using the variables of the scope it was created in.</p>')
  .join('');

/** A page with a big article, so small picks are well under the 50% limit. */
function page(extra: string): void {
  document.body.innerHTML = `<main><article class="post-body">${ARTICLE_TEXT}</article>${extra}</main>`;
}

const $ = (selector: string) => document.querySelector(selector)!;
const emitted: string[] = [];

/** buildCandidates, recording every selector it emits for the global checks below. */
function pick(el: Element): PickResult {
  const result = buildCandidates(el, document);
  for (const c of [result.exact, result.similar]) if (c) emitted.push(c.selector);
  return result;
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('stable-token rules (§5)', () => {
  it.each(['related-posts', 'sidebar', 'promo_box', 'nav-2', 'h264'])('accepts %j', (token) => {
    expect(isStableClass(token)).toBe(true);
  });

  it.each([
    ['css-1x2y3z', 'CSS-in-JS (emotion)'],
    ['sc-bdVaJa', 'styled-components'],
    ['Header_nav__3fGh2', 'CSS modules hash'],
    ['is-active', 'state'],
    ['open', 'state'],
    ['flex', 'generic'],
    ['container', 'generic'],
    ['ad-12345678', 'long digit run'],
    ['x-a1b2c', 'mixed letters+digits segment'],
    ['md:flex', 'not a plain identifier'],
    ['w-1/2', 'not a plain identifier'],
    ['a'.repeat(41), 'too long'],
  ])('rejects %j as a class (%s)', (token) => {
    expect(isStableClass(token)).toBe(false);
  });

  it('applies the state/generic lists to classes only, not to ids', () => {
    expect(isStableToken('main')).toBe(true);
    expect(isStableClass('main')).toBe(false);
  });
});

describe('buildCandidates — ids (§5 step 1)', () => {
  it('uses a unique stable id', () => {
    page('<div id="newsletter-box"><p>Sign up for our newsletter.</p></div>');
    expect(pick($('#newsletter-box')).exact).toEqual({ selector: '#newsletter-box', matchCount: 1 });
  });

  it.each([':r1:', 'ember1234'])('rejects the generated id %j', (id) => {
    page(`<div><p>Promo text.</p></div>`);
    const el = $('main > div');
    el.id = id;
    expect(pick(el)).toEqual({ exact: null, similar: null });
  });

  it('rejects a duplicated id', () => {
    page('<div id="promo"><p>One.</p></div><div id="promo"><p>Two.</p></div>');
    expect(pick(document.querySelectorAll('#promo')[0])).toEqual({ exact: null, similar: null });
  });
});

describe('buildCandidates — classes and attributes (§5 steps 2–4)', () => {
  it('rejects a pick whose only classes are generated, state or generic', () => {
    page('<div class="css-1x2y3z sc-bdVaJa Header_nav__3fGh2 is-active flex"><p>Junk.</p></div>');
    expect(pick($('main > div'))).toEqual({ exact: null, similar: null });
  });

  it('aside.related-posts repeated 4×: similar matches 4, exact matches the one', () => {
    page(
      '<aside class="related-posts" id="related-top"><p>Related one.</p></aside>' +
        '<aside class="related-posts"><p>Related two.</p></aside>'.repeat(3),
    );
    expect(pick($('#related-top'))).toEqual({
      exact: { selector: '#related-top', matchCount: 1 },
      similar: { selector: 'aside.related-posts', matchCount: 4 },
    });
  });

  it('a single class matching only the pick is the exact candidate', () => {
    page('<div class="author-bio"><p>About the author.</p></div>');
    expect(pick($('.author-bio'))).toEqual({
      exact: { selector: 'div.author-bio', matchCount: 1 },
      similar: null,
    });
  });

  it('uses data-testid when there are no stable classes', () => {
    page('<div class="css-9z8y7x" data-testid="share-bar"><p>Share this.</p></div>');
    expect(pick($('[data-testid]')).exact).toEqual({
      selector: 'div[data-testid="share-bar"]',
      matchCount: 1,
    });
  });

  it('uses role and a short aria-label, and skips an aria-label that needs escaping', () => {
    page('<section role="complementary" aria-label="Sponsored links"><p>Ads.</p></section>');
    expect(pick($('section')).exact?.selector).toBe('section[role="complementary"]');

    page('<section aria-label="Say &quot;hi&quot;"><p>Ads.</p></section>');
    expect(pick($('section'))).toEqual({ exact: null, similar: null });
  });

  it('skips a too-broad single class and uses one that qualifies, without building pairs', () => {
    // Every .card together is most of the page, so div.card is dropped by the
    // 50% check; div.promo qualifies on its own.
    const cards = Array(12).fill(`<div class="card">${ARTICLE_TEXT}</div>`).join('');
    document.body.innerHTML = `<main>${cards}<div class="card promo"><p>Buy now.</p></div></main>`;
    expect(pick($('.promo')).exact).toEqual({ selector: 'div.promo', matchCount: 1 });

    document.body.innerHTML = `<main>${cards}<div class="card sponsor"><p>Buy now.</p></div></main>`;
    // "sponsor" alone qualifies too, so no pair is built.
    expect(pick($('.sponsor')).exact?.selector).toBe('div.sponsor');
  });

  it('builds no pair when single classes qualify, even if a pair would be narrower', () => {
    // Both singles qualify as "similar" (several matches each), so per §5 no
    // pair is tried; div.sponsor.gold would have matched the pick alone.
    page(
      '<div class="sponsor gold" id="x-1a2b3c"><p>Gold sponsor.</p></div>' +
        '<div class="sponsor gold-x"><p>Sponsor.</p></div><div class="sponsor"><p>Sponsor.</p></div>' +
        '<div class="gold"><p>Gold.</p></div>',
    );
    expect(pick($('main > div.sponsor.gold'))).toEqual({
      exact: null,
      similar: { selector: 'div.sponsor', matchCount: 3 },
    });
  });

  it('builds a pair when each single class is too broad', () => {
    // div.card also matches the outer wrapper (100% of the text) and div.teaser
    // the middle one (~75%), so both singles fail; only the pair is narrow.
    document.body.innerHTML = `<div class="card"><article>${ARTICLE_TEXT}</article>
      <div class="teaser">${ARTICLE_TEXT}${ARTICLE_TEXT}${ARTICLE_TEXT}
        <div class="card teaser"><p>Buy now.</p></div></div></div>`;
    expect(pick($('.card.teaser'))).toEqual({
      exact: { selector: 'div.card.teaser', matchCount: 1 },
      similar: null,
    });
  });

  it('reads SVG classes (className is not a string there)', () => {
    page('<svg class="share-icon"><path d="M0 0h1"></path></svg>');
    expect(pick($('svg')).exact?.selector).toBe('svg.share-icon');
  });
});

describe('buildCandidates — no structural fallback (§5 decision)', () => {
  it('returns an empty result when the element has no stable id, class or attribute', () => {
    page('<div class="widget-box"><div><span>Tiny unnamed thing</span></div></div>');
    expect(pick($('.widget-box span'))).toEqual({ exact: null, similar: null });
    // ...and Bigger reaches a parent with a stable class.
    expect(pick($('.widget-box')).exact?.selector).toBe('div.widget-box');
  });
});

describe('buildCandidates — the 50% pick-time check (§5, §5a)', () => {
  it('drops a candidate matching the main article, so picking the article gives nothing', () => {
    page('<div class="related"><p>Related.</p></div>');
    expect(pick($('article.post-body'))).toEqual({ exact: null, similar: null });
  });

  it('never matches html or body', () => {
    document.body.className = 'page-home';
    document.body.innerHTML = '<p>Text.</p>';
    expect(pick(document.body)).toEqual({ exact: null, similar: null });
    document.body.className = '';
  });
});

describe('every emitted selector (§11)', () => {
  it('passes isValidSelector and never uses :nth-of-type / :nth-child', () => {
    // Runs after the suites above have filled `emitted`.
    expect(emitted.length).toBeGreaterThan(8);
    for (const selector of emitted) {
      expect(isValidSelector(selector), selector).toBe(true);
      expect(selector).not.toMatch(/:nth-(of-type|child)/);
    }
  });
});

describe('coveredBy (§5)', () => {
  it('returns the first selector matching the element or an ancestor', () => {
    page('<div class="sidebar"><section><p id="target">Inside.</p></section></div>');
    expect(coveredBy($('#target'), ['.missing', '.sidebar', 'section'])).toBe('.sidebar');
    expect(coveredBy($('#target'), ['#target'])).toBe('#target');
    expect(coveredBy($('#target'), ['.missing'])).toBeNull();
  });

  it('skips an invalid selector instead of throwing', () => {
    page('<div class="sidebar"><p id="target">Inside.</p></div>');
    expect(coveredBy($('#target'), ['div[', '.sidebar'])).toBe('.sidebar');
  });

  it('recognises content the built-in noise removal already strips', () => {
    page('<nav><ul><li id="target">Home</li></ul></nav>');
    expect(coveredBy($('#target'), NOISE_SELECTORS)).toBe('nav');
  });
});

describe('friendlyName (§3)', () => {
  it('maps aside to "Sidebar · <text>"', () => {
    page('<aside><h3>Related articles</h3></aside>');
    expect(friendlyName($('aside'))).toBe('Sidebar · Related articles');
  });

  it('collapses whitespace and cuts the text at 40 characters', () => {
    page('<aside>\n  Related   articles you might like about JavaScript scope  </aside>');
    expect(friendlyName($('aside'))).toBe('Sidebar · Related articles you might like about Ja…');
  });

  it.each([
    ['<nav>x</nav>', 'nav', 'Navigation menu · x'],
    ['<header>x</header>', 'header', 'Header · x'],
    ['<footer>x</footer>', 'footer', 'Footer · x'],
    ['<form>x</form>', 'form', 'Form · x'],
    ['<img alt="a">', 'img', 'Image'],
    ['<picture></picture>', 'picture', 'Image'],
    ['<figure>x</figure>', 'figure', 'Figure · x'],
    ['<video></video>', 'video', 'Video'],
    ['<iframe></iframe>', 'iframe', 'Embedded frame'],
    ['<table><tbody><tr><td>x</td></tr></tbody></table>', 'table', 'Table · x'],
    ['<ul><li>x</li></ul>', 'ul', 'List · x'],
    ['<ol><li>x</li></ol>', 'ol', 'List · x'],
    ['<button>x</button>', 'button', 'Button · x'],
    ['<a href="#">x</a>', 'a', 'Link · x'],
    ['<h2>x</h2>', 'h2', 'Heading · x'],
    ['<p>x</p>', 'p', 'Paragraph · x'],
    ['<div role="dialog">x</div>', 'div', 'Pop-up · x'],
    ['<div>x</div>', 'div', 'Box · x'],
    ['<section></section>', 'section', 'Box'],
  ])('%s → %j', (html, selector, expected) => {
    page(html);
    expect(friendlyName(document.querySelector(`main > ${selector}`)!)).toBe(expected);
  });
});

describe('BEM element classes are not mistaken for CSS-modules hashes (item 4)', () => {
  // `block__element` is ordinary BEM; a CSS-modules hash after `__` mixes in a
  // digit or an uppercase letter. Seen on MDN: layout__content was rejected.
  it.each(['layout__content', 'card__title', 'site-header__nav-item', 'post__body'])('accepts %j', (cls) => {
    expect(isStableClass(cls)).toBe(true);
  });

  it.each(['Header_nav__3fGh2', 'Header_nav__aBcDe', 'button__x9kLm', 'title__ABCDE'])(
    'still rejects the hash %j',
    (cls) => {
      expect(isStableClass(cls)).toBe(false);
    },
  );

  it('a BEM class becomes a rule', () => {
    page('<div class="card__title"><p>Promo title.</p></div>');
    expect(pick($('.card__title')).exact?.selector).toBe('div.card__title');
  });
});
