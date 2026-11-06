import { isBuiltInNoise } from '@/content/safety';
import { buildCandidates, coveredBy, friendlyName, type Candidate, type PickResult } from '@/picker/selector';
import { addSiteSelector, getSiteOverrides, removeSiteSelector } from '@/utils/site-overrides';

/*
 * The in-page element picker (spec §3, §8). Injected on demand by the popup
 * (activeTab), it lets the user point at the part of the page they don't want,
 * shows what a rule would remove, and saves it as a per-site override.
 *
 * Isolation: one host element with a CLOSED shadow root holds every node we
 * draw, so page CSS can't reach in and ours can't leak out. Events are
 * intercepted on window in the capture phase. That stops listeners on
 * document and elements, and window-capture listeners added after ours, but
 * NOT page listeners added earlier on window in the capture phase, which run
 * first (a QA check, not a guarantee; spec §8).
 */

const COPY = {
  hovering: "Click the part of the page you don't want in your Markdown. Esc to cancel.",
  wholePage: "That's the whole page. Pick something inside it.",
  noise: 'This is already removed automatically. No rule needed.',
  rule: 'You already have a rule that removes this.',
  tooMuch: 'This would remove most of the page. Try Smaller.',
  noStable: "Can't make a reliable rule for this exact part. Try Bigger.",
  saved: 'Saved. Open Page to Markdown again to see the cleaner result.',
  quota: 'Your site rules are full. Remove some in Settings → Per-site overrides.',
  writeFailed: "Couldn't save the rule. Please try again.",
};

// One rules object feeds both styling paths, so they cannot drift apart.
const STYLES = {
  layer: { position: 'fixed', inset: '0', pointerEvents: 'none' },
  hover: {
    position: 'fixed',
    border: '2px solid #2563eb',
    background: 'rgba(37, 99, 235, 0.12)',
    borderRadius: '2px',
    pointerEvents: 'none',
    boxSizing: 'border-box',
  },
  tint: {
    position: 'fixed',
    background: 'rgba(220, 38, 38, 0.18)',
    outline: '2px solid rgba(220, 38, 38, 0.8)',
    pointerEvents: 'none',
  },
  chip: {
    position: 'absolute',
    left: '-2px',
    bottom: '100%',
    maxWidth: '360px',
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    textOverflow: 'ellipsis',
    padding: '2px 6px',
    background: '#2563eb',
    color: '#ffffff',
    font: '12px/1.4 system-ui, sans-serif',
    borderRadius: '3px 3px 0 0',
    direction: 'ltr',
  },
  panel: {
    position: 'fixed',
    left: '50%',
    bottom: '16px',
    transform: 'translateX(-50%)',
    width: 'min(560px, calc(100vw - 32px))',
    boxSizing: 'border-box',
    padding: '12px 14px',
    background: '#ffffff',
    color: '#111827',
    border: '1px solid #d1d5db',
    borderRadius: '8px',
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
    font: '14px/1.45 system-ui, sans-serif',
    textAlign: 'left',
    direction: 'ltr',
    pointerEvents: 'auto',
  },
  message: { margin: '0 0 8px', overflowWrap: 'anywhere' },
  choice: { display: 'flex', flexWrap: 'wrap', gap: '4px 16px', margin: '0 0 8px' },
  row: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' },
  button: {
    padding: '4px 10px',
    border: '1px solid #9ca3af',
    borderRadius: '6px',
    background: '#f9fafb',
    color: '#111827',
    font: 'inherit',
    cursor: 'pointer',
  },
  primary: {
    padding: '4px 10px',
    border: '1px solid #1d4ed8',
    borderRadius: '6px',
    background: '#2563eb',
    color: '#ffffff',
    font: 'inherit',
    cursor: 'pointer',
  },
  advanced: { margin: '8px 0 0', fontSize: '12px', color: '#4b5563' },
  code: { font: '12px ui-monospace, monospace', overflowWrap: 'anywhere' },
} satisfies Record<string, Record<string, string>>;
type StyleName = keyof typeof STYLES;

const kebab = (prop: string) => prop.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const PICKER_CSS = Object.entries(STYLES)
  .map(([name, rules]) => `.${name}{${Object.entries(rules).map(([k, v]) => `${kebab(k)}:${v}`).join(';')}}`)
  .join('');

const MAX_TINTS = 50;
const KEY_EVENTS = ['keydown', 'keypress', 'keyup'] as const;
const OWN_KEYS = new Set(['Escape', 'ArrowUp', 'ArrowDown', 'Enter']);
const BLOCKED = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'auxclick', 'dblclick', 'contextmenu', 'pointermove', 'mousemove'];

type Status = 'ok' | 'noise' | 'rule' | 'too-much' | 'no-stable';
interface Locked {
  path: Element[];
  index: number;
  status: Status;
  pick: PickResult;
  choice: 'exact' | 'similar';
}
type State =
  | { kind: 'hovering'; note: string | null }
  | ({ kind: 'locked'; saving: boolean; error: string | null } & Locked)
  | { kind: 'saved'; selector: string; locked: Locked };

const NO_PICK: PickResult = { exact: null, similar: null };

/** The candidate a locked pick would save, by the chosen scope. */
function chosen(locked: Locked): Candidate | null {
  const { exact, similar } = locked.pick;
  return locked.choice === 'similar' ? similar ?? exact : exact ?? similar;
}
const chosenSelector = (locked: Locked) => chosen(locked)?.selector ?? null;

export interface PickerOptions {
  /** Test seam: jsdom can't create trusted events. Defaults to event.isTrusted. */
  isTrusted?: (event: Event) => boolean;
  /** Test hook: skip the constructable stylesheet and style inline (the CSP fallback). */
  forceInlineStyles?: boolean;
}

let active: (() => void) | null = null;

function start(options: PickerOptions = {}): void {
  if (active) return; // a second click on the popup link must not stack overlays
  active = createPicker(options);
}

function createPicker({ isTrusted = (event) => event.isTrusted, forceInlineStyles = false }: PickerOptions): () => void {
  const hostname = location.hostname;
  let rules: string[] = [];
  getSiteOverrides().then(
    (overrides) => {
      rules = overrides[hostname] ?? [];
    },
    () => {},
  );

  // --- DOM -----------------------------------------------------------------
  const host = document.createElement('div');
  host.setAttribute('data-page-to-markdown-picker', '');
  // CSSOM property writes, not a style attribute, so page CSP can't block them.
  Object.assign(host.style, { position: 'fixed', inset: '0', zIndex: '2147483647', pointerEvents: 'none' });
  const root = host.attachShadow({ mode: 'closed' });

  let inline = false;
  const make = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    style: StyleName | null,
    attrs: Record<string, string> = {},
    text = '',
  ): HTMLElementTagNameMap[K] => {
    const node = document.createElement(tag);
    if (style) {
      node.className = style;
      if (inline) Object.assign(node.style, STYLES[style]);
    }
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    if (text) node.textContent = text;
    return node;
  };
  const button = (name: string, label: string, style: StyleName = 'button') =>
    make('button', style, { type: 'button', 'data-action': name }, label);

  const tints = make('div', 'layer', { 'data-part': 'tints' });
  const hover = make('div', 'hover', { 'data-part': 'hover' });
  const chip = make('div', 'chip', { 'data-part': 'chip' });
  hover.append(chip);
  const panel = make('div', 'panel', {
    'data-part': 'panel',
    role: 'dialog',
    'aria-label': 'Page to Markdown: remove parts of this page',
  });
  const message = make('p', 'message', { 'data-part': 'message', 'aria-live': 'polite' });
  // Flex rows sit in unstyled wrappers that carry `hidden`: an author display
  // rule on the row itself would override [hidden] and keep it visible.
  const choiceWrap = make('div', null, { 'data-part': 'choice' });
  const choice = make('div', 'choice', { role: 'radiogroup' });
  choiceWrap.append(choice);
  const radio = (value: 'exact' | 'similar') => {
    const label = make('label', null);
    const input = make('input', null, { type: 'radio', name: 'scope', value });
    const text = make('span', null);
    label.append(input, ' ', text);
    input.addEventListener('change', () => {
      if (state.kind === 'locked') setState({ ...state, choice: value });
    });
    return { label, input, text };
  };
  const exactRadio = radio('exact');
  const similarRadio = radio('similar');
  exactRadio.text.textContent = 'Just this one';
  choice.append(exactRadio.label, similarRadio.label);
  const sizeWrap = make('div', null);
  const sizeRow = make('div', 'row');
  const bigger = button('bigger', 'Bigger');
  const smaller = button('smaller', 'Smaller');
  sizeRow.append(bigger, smaller);
  sizeWrap.append(sizeRow);
  const actionRow = make('div', 'row');
  const confirm = button('confirm', 'Confirm', 'primary');
  const pickAgain = button('pick-again', 'Pick again');
  const cancel = button('cancel', 'Cancel');
  const undo = button('undo', 'Undo');
  const pickAnother = button('pick-another', 'Pick another');
  const done = button('done', 'Done', 'primary');
  actionRow.append(confirm, pickAgain, undo, pickAnother, done, cancel);
  const advanced = make('details', 'advanced', { 'data-part': 'advanced' });
  const code = make('code', 'code', { 'data-part': 'selector' });
  advanced.append(make('summary', null, {}, 'Advanced'), code);
  panel.append(message, choiceWrap, sizeWrap, actionRow, advanced);
  root.append(tints, hover, panel);
  document.documentElement.append(host);

  // --- Styling: constructable stylesheet first, inline styles as the fallback.
  let adopted = false;
  if (!forceInlineStyles) {
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(PICKER_CSS);
      (root as ShadowRoot & { adoptedStyleSheets: CSSStyleSheet[] }).adoptedStyleSheets = [sheet];
      adopted = true;
    } catch {
      // Older engine or a page that broke the constructor: fall through.
    }
  }
  if (!adopted || window.getComputedStyle(panel).position !== 'fixed') {
    inline = true;
    for (const node of Array.from(root.querySelectorAll<HTMLElement>('[class]'))) {
      Object.assign(node.style, STYLES[node.className as StyleName]);
    }
  }

  // --- State ---------------------------------------------------------------
  let state: State = { kind: 'hovering', note: null };
  let hovered: Element | null = null;

  const evaluate = (path: Element[], index: number, choiceWanted?: Locked['choice']): Locked => {
    const el = path[index];
    let status: Status = 'ok';
    let pick = NO_PICK;
    if (isBuiltInNoise(el)) status = 'noise'; // extraction's own rule, callout asides included
    else if (coveredBy(el, rules)) status = 'rule';
    else {
      pick = buildCandidates(el, document);
      if (!pick.exact && !pick.similar) {
        const loose = buildCandidates(el, document, { ignoreSize: true });
        status = loose.exact || loose.similar ? 'too-much' : 'no-stable';
      }
    }
    const fallback: Locked['choice'] = pick.similar ? 'similar' : 'exact';
    const choice = choiceWanted && pick[choiceWanted] ? choiceWanted : fallback;
    return { path, index, status, pick, choice };
  };
  const lock = (path: Element[], index: number, choiceWanted?: Locked['choice']) =>
    setState({ kind: 'locked', saving: false, error: null, ...evaluate(path, index, choiceWanted) });

  function setState(next: State) {
    state = next;
    render();
  }

  const box = (target: HTMLElement, el: Element) => {
    const r = el.getBoundingClientRect();
    Object.assign(target.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  };

  function place() {
    const target = state.kind === 'hovering' ? hovered : state.kind === 'locked' ? state.path[state.index] : null;
    hover.hidden = !target;
    if (target) box(hover, target);
    tints.replaceChildren();
    const selector = state.kind === 'locked' && state.status === 'ok' ? chosenSelector(state) : null;
    if (!selector) return;
    for (const match of Array.from(document.querySelectorAll(selector)).slice(0, MAX_TINTS)) {
      const tint = make('div', 'tint', { 'data-part': 'tint' });
      box(tint, match);
      tints.append(tint);
    }
  }

  // A disabled button must also look disabled. Neither styling path has a
  // :disabled rule (the inline fallback can't express one), so this writes the
  // look inline, which both paths honour.
  function setEnabled(button: HTMLButtonElement, enabled: boolean) {
    button.disabled = !enabled;
    const normal = inline ? (STYLES[button.className as StyleName] as Record<string, string>) : {};
    button.style.opacity = enabled ? normal.opacity ?? '' : '0.45';
    button.style.cursor = enabled ? normal.cursor ?? '' : 'not-allowed';
  }

  function render() {
    const locked = state.kind === 'locked' ? state : null;
    const ok = locked?.status === 'ok';
    const target = state.kind === 'hovering' ? hovered : locked ? locked.path[locked.index] : null;
    chip.textContent = target ? friendlyName(target) : '';

    if (state.kind === 'hovering') message.textContent = state.note ?? COPY.hovering;
    else if (state.kind === 'saved') message.textContent = COPY.saved;
    else if (locked!.error) message.textContent = locked!.error;
    else if (ok) {
      // The sentence states what the rule removes: every match, not just the click.
      const name = friendlyName(locked!.path[locked!.index]);
      const count = chosen(locked!)?.matchCount ?? 1;
      const kind = name.split(' · ')[0].toLowerCase();
      message.textContent =
        count > 1
          ? `Remove these ${count} similar ${kind.endsWith('x') ? `${kind}es` : `${kind}s`} (highlighted) from future conversions of ${hostname}?`
          : `Remove this ${name[0].toLowerCase()}${name.slice(1)} from future conversions of ${hostname}?`;
    } else {
      message.textContent = {
        noise: COPY.noise,
        rule: COPY.rule,
        'too-much': COPY.tooMuch,
        'no-stable': COPY.noStable,
      }[locked!.status as Exclude<Status, 'ok'>];
    }

    const { exact, similar } = locked?.pick ?? NO_PICK;
    choiceWrap.hidden = !(ok && exact && similar && exact.selector !== similar.selector);
    if (similar) similarRadio.text.textContent = `All ${similar.matchCount} similar items (highlighted)`;
    exactRadio.input.checked = locked?.choice === 'exact';
    similarRadio.input.checked = locked?.choice === 'similar';

    sizeWrap.hidden = !locked;
    setEnabled(bigger, !!locked && locked.index < locked.path.length - 1);
    setEnabled(smaller, !!locked && locked.index > 0);
    confirm.hidden = !locked;
    setEnabled(confirm, ok && !locked!.saving);
    pickAgain.hidden = !locked;
    cancel.hidden = state.kind === 'saved';
    undo.hidden = pickAnother.hidden = done.hidden = state.kind !== 'saved';
    advanced.hidden = !ok;
    code.textContent = locked && ok ? chosenSelector(locked) ?? '' : '';
    place();
  }

  // --- Actions -------------------------------------------------------------
  async function save() {
    if (state.kind !== 'locked' || state.status !== 'ok' || state.saving) return;
    const locked: Locked = state;
    const selector = chosenSelector(locked);
    if (!selector) return;
    setState({ ...state, saving: true, error: null });
    let error = COPY.writeFailed;
    try {
      const result = await addSiteSelector(hostname, selector);
      if (result.ok) {
        rules = result.overrides[hostname] ?? rules;
        setState({ kind: 'saved', selector, locked });
        return;
      }
      if (result.reason === 'quota') error = COPY.quota;
      if (result.reason === 'duplicate') error = COPY.rule;
    } catch {
      // Storage write failed; keep the pick so the user can retry.
    }
    setState({ ...locked, kind: 'locked', saving: false, error });
  }

  async function revert() {
    if (state.kind !== 'saved') return;
    const { selector, locked } = state;
    try {
      await removeSiteSelector(hostname, selector);
      rules = rules.filter((r) => r !== selector);
      lock(locked.path, locked.index, locked.choice);
    } catch {
      message.textContent = COPY.writeFailed;
    }
  }

  const resize = (delta: 1 | -1) => {
    if (state.kind !== 'locked') return;
    const index = state.index + delta;
    if (index < 0 || index >= state.path.length) return;
    lock(state.path, index); // a new element starts from the default scope
  };

  bigger.addEventListener('click', () => resize(1));
  smaller.addEventListener('click', () => resize(-1));
  confirm.addEventListener('click', () => void save());
  undo.addEventListener('click', () => void revert());
  pickAgain.addEventListener('click', () => setState({ kind: 'hovering', note: null }));
  pickAnother.addEventListener('click', () => setState({ kind: 'hovering', note: null }));
  cancel.addEventListener('click', () => teardown());
  done.addEventListener('click', () => teardown());

  // --- Page events ---------------------------------------------------------
  const ours = (event: Event) => event.composedPath().includes(host);

  function onPageClick(target: Element) {
    if (state.kind !== 'hovering') return;
    if (target === document.documentElement || target === document.body) {
      setState({ kind: 'hovering', note: COPY.wholePage });
      return;
    }
    const path: Element[] = [];
    for (let node: Element | null = target; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
      path.push(node);
    }
    lock(path, 0);
    confirm.focus();
  }

  const onPointer = (event: Event) => {
    if (ours(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (event.type === 'mousemove' && state.kind === 'hovering' && event.target instanceof Element) {
      hovered = event.target;
      render();
    }
    // A page script's synthetic click (GitHub's "/" clicks its search button)
    // is blocked like any other, but only the user's own click picks.
    if (event.type === 'click' && event.target instanceof Element && isTrusted(event)) {
      onPageClick(event.target);
    }
  };

  // Keys (spec §8). This is the picker's ONLY key handler. Every key stops
  // here, wherever focus is, so no page listener (no site shortcut) sees it.
  // Stopping propagation doesn't cancel defaults, so our panel controls still
  // work natively: button activation, Tab, the radios' arrow keys. Defaults
  // are cancelled only for the keys the picker itself handles, so browser
  // shortcuts (Ctrl+T/W/F, F5) keep working.
  const onKey = (event: KeyboardEvent) => {
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (event.type !== 'keydown' || !OWN_KEYS.has(event.key)) return;
    // composedPath() can't see into our closed root; root.activeElement can.
    const focused = ours(event) ? root.activeElement : null;
    if (event.key === 'Escape') {
      event.preventDefault();
      teardown();
    } else if (event.key === 'Enter') {
      if (focused && focused !== confirm) return; // activates the focused control natively
      event.preventDefault(); // on the page or on Confirm: confirm once, no second native click
      void save();
    } else {
      if (focused instanceof HTMLInputElement && focused.type === 'radio') return; // its own arrows
      event.preventDefault(); // never scroll the page
      resize(event.key === 'ArrowUp' ? 1 : -1);
    }
  };

  let frame = 0;
  const onViewportChange = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      place();
    });
  };

  for (const type of BLOCKED) window.addEventListener(type, onPointer, true);
  for (const type of KEY_EVENTS) window.addEventListener(type, onKey, true);
  window.addEventListener('scroll', onViewportChange, true);
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('pagehide', teardown);

  function teardown() {
    for (const type of BLOCKED) window.removeEventListener(type, onPointer, true);
    for (const type of KEY_EVENTS) window.removeEventListener(type, onKey, true);
    window.removeEventListener('scroll', onViewportChange, true);
    window.removeEventListener('resize', onViewportChange);
    window.removeEventListener('pagehide', teardown);
    if (frame) cancelAnimationFrame(frame);
    host.remove();
    active = null;
  }

  render();
  return teardown;
}

// The popup injects this bundle, then calls start() with a second
// executeScript({ func }), the same two-step pattern as content/extract.js.
declare global {
  interface Window {
    __pageToMarkdownPicker?: { start(options?: PickerOptions): void };
  }
}
window.__pageToMarkdownPicker = { start };
