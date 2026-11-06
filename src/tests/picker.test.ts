import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SITE_OVERRIDES_STORAGE_KEY } from '@/utils/site-overrides';

// Picker build step 6 (spec §3, §8): the in-page runtime. jsdom renders the
// shadow DOM but no layout, so these tests cover structure, state, events and
// storage; real overlay placement and CSP are manual QA (§11).

type Picker = { start(options?: { isTrusted?: (event: Event) => boolean }): void };
let picker: Picker;
let root: ShadowRoot | null;
let stored: Record<string, unknown>;
let syncSet: ReturnType<typeof vi.fn>;

const ARTICLE = Array(40)
  .fill('<p>Closures let a function keep using the variables of the scope it was created in.</p>')
  .join('');
const PAGE = `
  <header class="site-header"><nav><a id="home" href="/">Home</a></nav></header>
  <main>
    <article class="post-body"><h1>Closures</h1>${ARTICLE}</article>
    <div class="related-posts" id="related-top"><h3>Related articles</h3>
      <p id="related-p">First related.</p></div>
    <div class="related-posts"><p>Second related.</p></div>
    <div class="css-1x2y3z"><p id="unnamed-p">Only generated class names here.</p></div>
    <a id="js-link" href="#away">Away</a>
  </main>`;

const HOST = location.hostname; // jsdom: "localhost"

beforeAll(async () => {
  await import('@/content/picker');
  picker = (window as unknown as { __pageToMarkdownPicker: Picker }).__pageToMarkdownPicker;
});

beforeEach(() => {
  document.body.innerHTML = PAGE;
  stored = {};
  syncSet = vi.fn(async (items: Record<string, unknown>) => {
    stored = { ...stored, ...items };
  });
  vi.stubGlobal('chrome', {
    storage: {
      sync: {
        QUOTA_BYTES_PER_ITEM: 8192,
        get: async (key: string) => ({ [key]: stored[key] }),
        set: syncSet,
      },
    },
  });
  root = null;
  const attach = Element.prototype.attachShadow;
  vi.spyOn(Element.prototype, 'attachShadow').mockImplementation(function (this: Element, init) {
    root = attach.call(this, init);
    return root;
  });
});

afterEach(() => {
  key('Escape'); // tear down whatever a test left running
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function flush() {
  for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
}
async function start(rules?: string[]) {
  if (rules) stored[SITE_OVERRIDES_STORAGE_KEY] = { [HOST]: rules };
  // jsdom can't create trusted events; tests act as the user, so their clicks count as trusted.
  picker.start({ isTrusted: () => true });
  await flush(); // existing rules load
}

const hosts = () => document.querySelectorAll('[data-page-to-markdown-picker]');
const part = (name: string) => root!.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
const action = (name: string) => root!.querySelector<HTMLButtonElement>(`[data-action="${name}"]`)!;
const message = () => part('message').textContent ?? '';
const shown = (el: HTMLElement) => !el.hidden;

function click(target: Element) {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
  target.dispatchEvent(event);
  return event;
}
// Keys go to the focused element, as in a browser (document.activeElement is our host when focus is in the panel).
function key(k: string, target: EventTarget = document.activeElement ?? document.body) {
  const event = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, composed: true });
  target.dispatchEvent(event);
  return event;
}
async function press(name: string) {
  action(name).click();
  await flush();
}
const $ = (s: string) => document.querySelector(s)!;
const storedRules = () => (stored[SITE_OVERRIDES_STORAGE_KEY] as Record<string, string[]> | undefined) ?? {};

describe('lifecycle', () => {
  it('mounts one host with a closed shadow root, and a second start() does nothing', async () => {
    await start();
    picker.start();
    expect(hosts()).toHaveLength(1);
    expect(Element.prototype.attachShadow).toHaveBeenCalledWith({ mode: 'closed' });
    expect(message()).toContain("Click the part of the page you don't want");
  });

  it('Esc tears everything down, and page clicks work again afterwards', async () => {
    const onClick = vi.fn();
    $('#js-link').addEventListener('click', onClick);
    await start();
    const esc = key('Escape');
    expect(esc.defaultPrevented).toBe(true);
    expect(hosts()).toHaveLength(0);
    click($('#js-link'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('Cancel, Done and pagehide tear down too', async () => {
    await start();
    await press('cancel');
    expect(hosts()).toHaveLength(0);

    await start();
    window.dispatchEvent(new Event('pagehide'));
    expect(hosts()).toHaveLength(0);
  });
});

describe('event handling (§8)', () => {
  it('a click on a page link reaches neither the element nor document, and its default is prevented', async () => {
    const onElement = vi.fn();
    const onDocument = vi.fn();
    $('#js-link').addEventListener('click', onElement);
    document.addEventListener('click', onDocument);
    await start();
    const event = click($('#js-link'));
    expect(event.defaultPrevented).toBe(true);
    expect(onElement).not.toHaveBeenCalled();
    expect(onDocument).not.toHaveBeenCalled();
    document.removeEventListener('click', onDocument);
  });

  it('documented limit: a window capture listener added BEFORE start() still runs first', async () => {
    const early = vi.fn();
    window.addEventListener('click', early, true);
    await start();
    click($('#js-link'));
    expect(early).toHaveBeenCalledTimes(1);
    window.removeEventListener('click', early, true);
  });


  it('panel buttons still work while page clicks are blocked', async () => {
    await start();
    click($('#related-p'));
    await press('pick-again');
    expect(message()).toContain("Click the part of the page you don't want");
  });

  it('hovering shows the friendly name of the element under the pointer', async () => {
    await start();
    $('#related-p').dispatchEvent(new MouseEvent('mousemove', { bubbles: true, composed: true }));
    expect(part('chip').textContent).toBe('Paragraph · First related.');
    expect(shown(part('hover'))).toBe(true);
  });
});

describe('states (§3)', () => {
  it('"whole page": clicking body or html is detected by the runtime and keeps hovering', async () => {
    await start();
    click(document.body);
    expect(message()).toBe("That's the whole page. Pick something inside it.");
    expect(shown(action('confirm'))).toBe(false);
    click(document.documentElement);
    expect(message()).toBe("That's the whole page. Pick something inside it.");
    // Still hovering: the next real pick locks normally.
    click($('#related-top'));
    expect(shown(action('confirm'))).toBe(true);
  });

  it('"already removed automatically" for content inside built-in noise', async () => {
    await start();
    click($('#home'));
    expect(message()).toBe('This is already removed automatically. No rule needed.');
    expect(action('confirm').disabled).toBe(true);
  });

  it('"already a rule" when an existing rule for this site covers it', async () => {
    await start(['div.related-posts']);
    click($('#related-p'));
    expect(message()).toBe('You already have a rule that removes this.');
    expect(action('confirm').disabled).toBe(true);
  });

  it('"no stable rule" and then "too much" walking up from a paragraph of the article', async () => {
    await start();
    click($('article p'));
    expect(message()).toBe("Can't make a reliable rule for this exact part. Try Bigger.");
    expect(action('confirm').disabled).toBe(true);
    key('ArrowUp'); // -> article.post-body
    expect(message()).toBe('This would remove most of the page. Try Smaller.');
    expect(action('confirm').disabled).toBe(true);
  });

  it('a pickable element: sentence, both scopes, the selector under Advanced', async () => {
    await start();
    click($('#related-top'));
    expect(message()).toBe(
      `Remove these 2 similar boxes (highlighted) from future conversions of ${HOST}?`,
    );
    expect(action('confirm').disabled).toBe(false);
    expect(shown(part('choice'))).toBe(true);
    expect(part('choice').textContent).toContain('All 2 similar items (highlighted)');
    expect(part('selector').textContent).toBe('div.related-posts'); // similar is the default
    root!.querySelector<HTMLInputElement>('input[value="exact"]')!.click();
    expect(part('selector').textContent).toBe('#related-top');
  });
});

describe('Bigger and Smaller', () => {
  it('walk the clicked path, never below the clicked element and never up to body', async () => {
    await start();
    click($('#related-p')); // path: p -> div#related-top -> main
    expect(action('smaller').disabled).toBe(true);
    key('ArrowUp');
    expect(part('selector').textContent).toBe('div.related-posts');
    await press('bigger'); // main
    expect(action('bigger').disabled).toBe(true);
    key('ArrowUp'); // stays on main
    await press('smaller');
    key('ArrowDown'); // back to the clicked paragraph, which has a stable id
    expect(part('selector').textContent).toBe('#related-p');
    expect(action('smaller').disabled).toBe(true);
  });
});

describe('Confirm, Undo and write errors', () => {
  it('Confirm writes through addSiteSelector, then Undo removes it again', async () => {
    await start(['.ad']);
    click($('#related-top'));
    await press('confirm');
    expect(storedRules()).toEqual({ [HOST]: ['.ad', 'div.related-posts'] });
    expect(message()).toBe('Saved. Open Page to Markdown again to see the cleaner result.');
    expect(shown(action('undo'))).toBe(true);

    await press('undo');
    expect(storedRules()).toEqual({ [HOST]: ['.ad'] });
    expect(shown(action('confirm'))).toBe(true);
    expect(action('confirm').disabled).toBe(false);
  });

  it('Enter confirms a pickable element', async () => {
    await start();
    click($('#related-top'));
    key('Enter');
    await flush();
    expect(storedRules()).toEqual({ [HOST]: ['div.related-posts'] });
  });

  it('Pick another goes back to hovering; the saved rule then counts as "already a rule"', async () => {
    await start();
    click($('#related-top'));
    await press('confirm');
    await press('pick-another');
    click($('#related-p'));
    expect(message()).toBe('You already have a rule that removes this.');
  });

  it('Done after saving tears down', async () => {
    await start();
    click($('#related-top'));
    await press('confirm');
    expect(shown(action('done'))).toBe(true);
    await press('done');
    expect(hosts()).toHaveLength(0);
  });

  it('a failed write keeps the pick and says so', async () => {
    syncSet.mockRejectedValueOnce(new Error('MAX_WRITE_OPERATIONS_PER_MINUTE'));
    await start();
    click($('#related-top'));
    await press('confirm');
    expect(message()).toBe("Couldn't save the rule. Please try again.");
    expect(action('confirm').disabled).toBe(false);
  });

  it('a full quota says where to make room', async () => {
    (chrome.storage.sync as { QUOTA_BYTES_PER_ITEM: number }).QUOTA_BYTES_PER_ITEM = 10;
    await start();
    click($('#related-top'));
    await press('confirm');
    expect(message()).toBe('Your site rules are full. Remove some in Settings → Per-site overrides.');
    expect(syncSet).not.toHaveBeenCalled();
  });
});

describe('styling (§8): constructable stylesheet first, inline styles as the fallback', () => {
  it('falls back to inline styles when CSSStyleSheet cannot be constructed', async () => {
    vi.stubGlobal('CSSStyleSheet', function () {
      throw new TypeError('Illegal constructor');
    });
    await start();
    expect(part('panel').style.position).toBe('fixed');
  });

  it('uses adoptedStyleSheets, with no inline styles, when the sheet applies', async () => {
    const sheets: string[] = [];
    class FakeSheet {
      replaceSync(css: string) {
        sheets.push(css);
      }
    }
    vi.stubGlobal('CSSStyleSheet', FakeSheet);
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) =>
      el.getAttribute('data-part') === 'panel'
        ? ({ position: 'fixed' } as CSSStyleDeclaration)
        : real(el),
    );
    await start();
    expect(sheets[0]).toContain('.panel{');
    expect((root as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets[0]).toBeInstanceOf(
      FakeSheet,
    );
    expect(part('panel').style.position).toBe('');
  });

  it('falls back when the adopted sheet does not actually apply', async () => {
    vi.stubGlobal('CSSStyleSheet', class {
      replaceSync() {}
    });
    await start(); // jsdom's computed style never reports position: fixed here
    expect(part('panel').style.position).toBe('fixed');
  });
});

describe('controls hidden with the hidden attribute are really hidden (bug 1)', () => {
  // An author `display` rule beats the browser's own [hidden] { display: none },
  // so a hidden element with one stays visible (seen live on github.com). jsdom
  // takes the inline-style fallback, so any display rule shows up inline here.
  it('no element the picker toggles with hidden has a display rule', async () => {
    await start();
    const seen = new Set<HTMLElement>();
    const collect = () => root!.querySelectorAll<HTMLElement>('[hidden]').forEach((el) => seen.add(el));
    collect(); // hovering
    click($('#related-top'));
    collect(); // locked, both scopes
    await press('pick-again');
    click($('article p'));
    collect(); // locked, no stable rule
    await press('pick-again');
    click($('#related-top'));
    await press('confirm');
    collect(); // saved
    expect(seen.size).toBeGreaterThan(5);
    for (const el of seen) {
      expect(el.style.display, `${el.tagName}.${el.className} [${el.getAttribute('data-part') ?? ''}]`).toBe('');
    }
  });

  it('does not offer "Just this one" when there is no exact match', async () => {
    await start();
    click(document.querySelectorAll('.related-posts')[1]); // no id: only the similar rule
    expect(part('selector').textContent).toBe('div.related-posts');
    const exactRadio = root!.querySelector<HTMLInputElement>('input[value="exact"]')!;
    expect(exactRadio.closest('[hidden]')).not.toBeNull();
  });
});

describe('input handling (bug 2, spec §8)', () => {
  function pageKeyListeners() {
    const seen: string[] = [];
    const record = (e: Event) => seen.push(`${e.type}:${(e as KeyboardEvent).key}`);
    for (const type of ['keydown', 'keypress', 'keyup']) document.addEventListener(type, record);
    return {
      seen,
      remove: () => {
        for (const type of ['keydown', 'keypress', 'keyup']) document.removeEventListener(type, record);
      },
    };
  }
  function keyEvent(
    type: string,
    k: string,
    target: EventTarget = document.activeElement ?? document.body,
    init: KeyboardEventInit = {},
  ) {
    const event = new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true, composed: true, ...init });
    target.dispatchEvent(event);
    return event;
  }

  it('a script (untrusted) click is blocked but never becomes a pick', async () => {
    const onClick = vi.fn();
    $('#related-top').addEventListener('click', onClick);
    picker.start(); // the real trust check: jsdom's dispatched events are untrusted
    await flush();
    const event = click($('#related-top'));
    expect(event.defaultPrevented).toBe(true);
    expect(onClick).not.toHaveBeenCalled();
    expect(message()).toContain("Click the part of the page you don't want"); // still hovering
  });

  it('with focus on the page, no key reaches page listeners; browser shortcuts keep their default', async () => {
    const page = pageKeyListeners();
    await start();
    const s = keyEvent('keydown', 's');
    const slash = keyEvent('keydown', '/');
    const find = keyEvent('keydown', 'f', document.activeElement!, { ctrlKey: true });
    const f5 = keyEvent('keydown', 'F5');
    keyEvent('keypress', 's');
    keyEvent('keyup', 's');
    expect(page.seen).toEqual([]);
    expect([s, slash, find, f5].map((e) => e.defaultPrevented)).toEqual([false, false, false, false]);
    page.remove();
  });

  it('cancels the default only for Esc, the arrows and Enter', async () => {
    await start();
    expect(keyEvent('keydown', 'ArrowDown').defaultPrevented).toBe(true); // hovering: no page scroll
    click($('#related-p'));
    expect(keyEvent('keydown', 'ArrowUp').defaultPrevented).toBe(true); // locked: Bigger
    expect(part('selector').textContent).toBe('div.related-posts');
    const enter = keyEvent('keydown', 'Enter');
    expect(enter.defaultPrevented).toBe(true);
    await flush();
    expect(message()).toBe('Saved. Open Page to Markdown again to see the cleaner result.');
    expect(keyEvent('keydown', 'Escape').defaultPrevented).toBe(true);
    expect(hosts()).toHaveLength(0);
  });

  it('with focus in the panel, keys behave normally there and are not turned into picker actions', async () => {
    await start();
    click($('#related-top'));
    const radio = root!.querySelector<HTMLInputElement>('input[value="similar"]')!;
    radio.focus();
    const up = keyEvent('keydown', 'ArrowUp');
    expect(up.defaultPrevented).toBe(false); // the radio group's own arrow handling
    expect(part('selector').textContent).toBe('div.related-posts'); // no Bigger
    action('pick-again').focus();
    const enter = keyEvent('keydown', 'Enter');
    expect(enter.defaultPrevented).toBe(false); // activates the focused button natively
    expect(storedRules()).toEqual({}); // not a Confirm
    expect(keyEvent('keydown', 's').defaultPrevented).toBe(false);
    // Esc still cancels from anywhere.
    keyEvent('keydown', 'Escape');
    expect(hosts()).toHaveLength(0);
  });

  it('documented limit: a window capture key listener added BEFORE start() still sees keys first', async () => {
    const early = vi.fn();
    window.addEventListener('keydown', early, true);
    await start();
    keyEvent('keydown', 's');
    expect(early).toHaveBeenCalledTimes(1);
    window.removeEventListener('keydown', early, true);
  });
});

describe('"already removed automatically" agrees with extraction for asides (item 3)', () => {
  it('a callout aside is not reported as removed; a plain sidebar aside still is', async () => {
    document.body.innerHTML = `<main><article class="post-body"><h1>Closures</h1>${ARTICLE}
      <aside class="warning" id="callout"><p>Reserved words must not be used.</p></aside></article>
      <aside class="sidebar" id="plain"><p>Popular posts this week.</p></aside></main>`;
    await start();
    click($('#callout'));
    expect(message()).not.toBe('This is already removed automatically. No rule needed.');
    expect(part('selector').textContent).toBe('#callout');
    await press('pick-again');
    click($('#plain'));
    expect(message()).toBe('This is already removed automatically. No rule needed.');
  });
});

describe('forced inline-style fallback (item 5)', () => {
  it('forceInlineStyles skips the stylesheet even where it would apply, and styles inline', async () => {
    const sheets: string[] = [];
    vi.stubGlobal('CSSStyleSheet', class {
      replaceSync(css: string) {
        sheets.push(css);
      }
    });
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) =>
      el.getAttribute('data-part') === 'panel' ? ({ position: 'fixed' } as CSSStyleDeclaration) : real(el),
    );
    (picker.start as (o: object) => void)({ isTrusted: () => true, forceInlineStyles: true });
    await flush();

    expect(sheets).toEqual([]);
    expect((root as unknown as { adoptedStyleSheets?: unknown[] }).adoptedStyleSheets ?? []).toEqual([]);
    expect(part('panel').style.position).toBe('fixed');
    expect(part('hover').style.border).toContain('solid');
    expect(action('confirm').style.background).not.toBe('');
    // The fallback path still keeps hidden controls hidden (bug 1).
    click($('#related-top'));
    for (const el of root!.querySelectorAll<HTMLElement>('[hidden]')) expect(el.style.display).toBe('');
    expect(part('selector').textContent).toBe('div.related-posts');
  });
});

describe('keys with a pick locked: focus is on Confirm, inside the panel (live github.com failure)', () => {
  // After a click locks a pick, focus moves to Confirm. Live on github.com that
  // let every key reach the page and made the arrows scroll instead of resize.
  function pageKeys() {
    const seen: string[] = [];
    const record = (e: Event) => seen.push(`${e.type}:${(e as KeyboardEvent).key}`);
    for (const type of ['keydown', 'keypress', 'keyup']) document.addEventListener(type, record);
    return {
      seen,
      remove: () => {
        for (const type of ['keydown', 'keypress', 'keyup']) document.removeEventListener(type, record);
      },
    };
  }
  function send(type: string, k: string) {
    const event = new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true, composed: true });
    (document.activeElement ?? document.body).dispatchEvent(event);
    return event;
  }

  it('a click that locks a pick moves focus to Confirm, inside the picker', async () => {
    await start();
    click($('#related-top'));
    expect(document.activeElement).toBe(hosts()[0]);
    expect(root!.activeElement).toBe(action('confirm'));
  });

  it('s, / and t do not reach the page while a pick is locked', async () => {
    const page = pageKeys();
    await start();
    click($('#related-top'));
    for (const k of ['s', '/', 't']) {
      send('keydown', k);
      send('keypress', k);
      send('keyup', k);
    }
    expect(page.seen).toEqual([]);
    expect(message()).toContain('Remove these 2 similar boxes'); // still locked, nothing else happened
    page.remove();
  });

  it('↑/↓ with focus on Confirm change the pick and cancel scrolling, unseen by the page', async () => {
    const page = pageKeys();
    await start();
    click($('#related-p'));
    expect(part('selector').textContent).toBe('#related-p');
    const up = send('keydown', 'ArrowUp');
    expect(up.defaultPrevented).toBe(true);
    expect(part('selector').textContent).toBe('div.related-posts');
    const down = send('keydown', 'ArrowDown');
    expect(down.defaultPrevented).toBe(true);
    expect(part('selector').textContent).toBe('#related-p');
    expect(page.seen).toEqual([]);
    page.remove();
  });

  it('↑/↓ on a focused scope radio keep the radio group\'s own behaviour', async () => {
    await start();
    click($('#related-top'));
    root!.querySelector<HTMLInputElement>('input[value="similar"]')!.focus();
    const up = send('keydown', 'ArrowUp');
    expect(up.defaultPrevented).toBe(false);
    expect(part('selector').textContent).toBe('div.related-posts'); // no Bigger
  });

  it('Enter on Confirm confirms; Tab keeps its default (moves through the panel), unseen by the page', async () => {
    const page = pageKeys();
    await start();
    click($('#related-top'));
    const tab = send('keydown', 'Tab');
    expect(tab.defaultPrevented).toBe(false);
    action('confirm').focus();
    const enter = send('keydown', 'Enter');
    await flush();
    expect(enter.defaultPrevented).toBe(true); // handled once, by the picker: no second native click
    expect(storedRules()).toEqual({ [HOST]: ['div.related-posts'] });
    expect(message()).toBe('Saved. Open Page to Markdown again to see the cleaner result.');
    expect(page.seen).toEqual([]);
    page.remove();
  });
});

describe('the message states the real scope of the rule (bug A)', () => {
  // Live on github.com: "Remove this link · README.md" while 34 links were
  // tinted and the saved rule would remove all of them.
  it('when only a similar candidate exists, the message gives the count', async () => {
    await start();
    click(document.querySelectorAll('.related-posts')[1]); // no id: only div.related-posts (2)
    expect(shown(part('choice'))).toBe(false); // no radio, the count still shows
    expect(message()).toBe(`Remove these 2 similar boxes (highlighted) from future conversions of ${HOST}?`);
  });

  it('switching to "Just this one" makes it singular, and back to similar plural again', async () => {
    await start();
    click($('#related-top'));
    root!.querySelector<HTMLInputElement>('input[value="exact"]')!.click();
    expect(message()).toBe(
      `Remove this box · Related articles First related. from future conversions of ${HOST}?`,
    );
    root!.querySelector<HTMLInputElement>('input[value="similar"]')!.click();
    expect(message()).toBe(`Remove these 2 similar boxes (highlighted) from future conversions of ${HOST}?`);
  });

  it('an exact-only pick stays singular', async () => {
    await start();
    click($('#related-p'));
    expect(part('selector').textContent).toBe('#related-p');
    expect(message()).toBe(`Remove this paragraph · First related. from future conversions of ${HOST}?`);
  });

  it('pluralises other kinds, e.g. links', async () => {
    document.body.innerHTML = `<main><article class="post-body">${ARTICLE}</article>
      <ul><li><a class="file-link" href="#a">a.md</a></li><li><a class="file-link" href="#b">b.md</a></li>
      <li><a class="file-link" href="#c">c.md</a></li></ul></main>`;
    await start();
    click(document.querySelectorAll('.file-link')[1]);
    expect(message()).toBe(`Remove these 3 similar links (highlighted) from future conversions of ${HOST}?`);
  });
});

describe('Confirm is disabled, and looks disabled, whenever nothing safe can be saved (bug B)', () => {
  // Live on github.com: "Can't make a reliable rule … Try Bigger." with Confirm
  // drawn as an active blue button. It was disabled, but nothing showed it.
  const looksDisabled = (b: HTMLButtonElement) =>
    b.disabled && b.style.opacity === '0.45' && b.style.cursor === 'not-allowed';

  async function expectNothingSaved() {
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, composed: true });
    (document.activeElement ?? document.body).dispatchEvent(enter);
    await flush();
    expect(syncSet).not.toHaveBeenCalled();
  }

  it.each([
    ['no stable rule', async () => click($('article p'))],
    ['too much', async () => {
      click($('article p'));
      key('ArrowUp'); // -> article.post-body
    }],
    ['already removed automatically', async () => click($('#home'))],
  ])('%s', async (_state, act) => {
    await start();
    await act();
    expect(looksDisabled(action('confirm'))).toBe(true);
    await expectNothingSaved();
  });

  it('already a rule', async () => {
    await start(['div.related-posts']);
    click($('#related-p'));
    expect(message()).toBe('You already have a rule that removes this.');
    expect(looksDisabled(action('confirm'))).toBe(true);
    await expectNothingSaved();
  });

  it('whole page: Confirm is hidden and disabled, and Enter saves nothing', async () => {
    await start();
    click(document.body);
    expect(message()).toBe("That's the whole page. Pick something inside it.");
    expect(action('confirm').hidden).toBe(true);
    expect(looksDisabled(action('confirm'))).toBe(true);
    await expectNothingSaved();
  });

  it('a savable pick has an enabled Confirm that looks enabled; Bigger/Smaller look disabled at their ends', async () => {
    await start();
    click($('#related-p'));
    const confirm = action('confirm');
    expect(confirm.disabled).toBe(false);
    expect(confirm.style.opacity).toBe('');
    expect(confirm.style.cursor).not.toBe('not-allowed');
    expect(looksDisabled(action('smaller'))).toBe(true); // at the clicked element
    expect(action('bigger').disabled).toBe(false);
    expect(action('bigger').style.opacity).toBe('');
  });
});
