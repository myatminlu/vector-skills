/**
 * What flow-walk.mjs needs to walk a task through the page of a stranger: the flow file, a visitor with a browser of their
 * own who finds things by the words on them, and two looks at a page compared.
 *
 *   const setup = { start: 'http://localhost:3000/', view: { width: 390, height: 844, scale: 2, touch: true }, origins: new Set() };
 *   const visitor = await newVisitor(browser, setup);
 *   await visitor.open(setup.start);
 *   await visitor.find('Search');                    // by the words on it, else by CSS selector; throws a Stop with what is there
 *   await visitor.act(() => visitor.press());        // presses it and waits until the page that follows stands
 *   const look = await visitor.look();               // the lines, fields and choices a person sees now
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

import { cookiesFor, sleep, toUrl, UserError } from './browser.mjs';

/** The step cannot be done: kind says why, the message is for people. */
export class Stop extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

// ------------------------------------------------------------------------------------------------ the flow file

export const EXAMPLE = {
  start: 'http://localhost:3000/',
  flows: [
    {
      name: 'Reserve a ladder as a guest',
      steps: [
        { type: { Search: 'ladder' }, press: 'Search' },
        { press: 'Step ladder', sees: 'Free today' },
        { press: 'Reserve', in: 'Step ladder' },
        { type: { Name: 'Su Su', Phone: '09 123 456', 'I have read the rules': true }, press: 'Confirm reservation', sees: ['Thank you', 'TS-'] },
        { note: 'the SMS with the number arrives' },
        { reload: true, sees: 'Step ladder', seesNot: 'Error' },
      ],
    },
    {
      name: 'Open an account',
      steps: [
        { open: '/sign-up', type: { 'E-mail': 'su-{n}@example.com', Password: 'correct horse 7' }, press: 'Create account', sees: 'Welcome' },
        { back: true, seesNot: 'Create account' },
      ],
    },
  ],
};

export const KEYS = ['Tab', 'Shift+Tab', 'Enter', 'Escape', 'Space', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'];
const ONE_OR_MORE = (value) => (typeof value === 'string' && value.trim()) || (Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string' && item.trim()));
/** What a step may say, how its value is checked, and what to write when it is wrong. */
const STEP = {
  open: [(value) => typeof value === 'string' && value.trim(), 'takes an address, "/tools" or "https://…"'],
  type: [(value) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0 && Object.values(value).every((item) => ['string', 'number', 'boolean'].includes(typeof item)), 'takes { "the field": "what goes into it" }, or true and false for a box to tick'],
  press: [ONE_OR_MORE, 'takes the words on the control, or a list of them'],
  in: [ONE_OR_MORE, 'takes words of the card or row that holds the control'],
  key: [(value) => KEYS.includes(value), `takes one of ${KEYS.join(', ')}`],
  back: [(value) => value === true, 'takes true'],
  reload: [(value) => value === true, 'takes true'],
  wait: [(value) => (typeof value === 'number' && value > 0 && value <= 60) || ONE_OR_MORE(value), 'takes words that must appear, or seconds up to 60'],
  sees: [ONE_OR_MORE, 'takes words that must stand there after the step, or a list of them'],
  seesNot: [ONE_OR_MORE, 'takes words that must not stand there after the step, or a list of them'],
  note: [(value) => typeof value === 'string' && value.trim(), 'takes a sentence about what happens outside'],
};
const list = (value) => (value === undefined ? [] : [value].flat());
/** Fields that are filled in one after the other belong together. A box to tick stands alone: ticking it may send something. */
const inTurn = (fields) => Object.entries(fields).reduce((runs, [name, value]) => { const last = runs.at(-1); if (last && typeof value !== 'boolean' && typeof last[0][1] !== 'boolean') last.push([name, value]); else runs.push([[name, value]]); return runs; }, []);

/** A word from this list that looks like the wrong one, or nothing. */
function meant(word, words) {
  const near = (a, b) => {
    const row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i += 1) for (let j = 1, corner = row[0]++; j <= b.length; j += 1) [corner, row[j]] = [row[j], Math.min(row[j] + 1, row[j - 1] + 1, corner + (a[i - 1] === b[j - 1] ? 0 : 1))];
    return row[b.length];
  };
  const best = words.map((name) => [near(word.toLowerCase(), name.toLowerCase()), name]).sort((a, b) => a[0] - b[0])[0];
  return best[0] <= 2 ? ` Is it "${best[1]}"?` : '';
}

/** Reads and checks the file: { start, flows: [{ name, start, steps: [{ …, moves }] }] }. A move is one thing that is done at a time. */
export function readFlows(file) {
  if (!fs.existsSync(file)) throw new UserError(`No such file: ${file}. \`node flow-walk.mjs --example > flows.json\` writes one to start from.`);
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\ufeff/, '')); } catch (error) { throw new UserError(`${file} is not JSON: ${error.message}`); }
  const wrong = (text) => { throw new UserError(`${file}: ${text}`); };
  const only = (object, names, where) => {
    if (!object || typeof object !== 'object' || Array.isArray(object)) wrong(`${where} must be { … }.`);
    for (const key of Object.keys(object)) if (!names.includes(key)) wrong(`${where} has an unknown key "${key}".${meant(key, names)} It may have ${names.join(', ')}.`);
  };
  only(data, ['start', 'flows'], 'the file');
  if (!Array.isArray(data.flows) || !data.flows.length) wrong('"flows" is empty. It needs at least one { "name": "…", "steps": [ … ] }.');
  const address = (value, base, where) => {
    try { const url = new URL(value, base); if (/^(https?|file):$/.test(url.protocol)) return url.href; } catch { /* no base yet, or a file */ }
    try { return toUrl(value); } catch { return wrong(`${where}: "${value}" is no address. Write it with http:// at the front, or give the file a "start".`); }
  };
  const start = data.start === undefined ? undefined : address(String(data.start), undefined, '"start"');
  const flows = data.flows.map((flow, i) => {
    only(flow, ['name', 'start', 'steps'], `flow ${i + 1}`);
    const name = typeof flow.name === 'string' && flow.name.trim() ? flow.name.trim() : wrong(`flow ${i + 1} has no name.`);
    if (!Array.isArray(flow.steps) || !flow.steps.length) wrong(`"${name}" has no steps.`);
    const from = flow.start === undefined ? start : address(String(flow.start), start, `"${name}"`);
    if (!from && !flow.steps[0]?.open) wrong(`"${name}" has no place to begin: give the file a "start", or the first step an "open".`);
    const steps = flow.steps.map((step, k) => {
      const where = `"${name}", step ${k + 1}`;
      only(step, Object.keys(STEP), where);
      if (!Object.keys(step).length) wrong(`${where} is empty.`);
      for (const [key, value] of Object.entries(step)) if (!STEP[key][0](value)) wrong(`${where}: "${key}" ${STEP[key][1]}, not ${JSON.stringify(value)}.`);
      if (step.in !== undefined && step.press === undefined && step.type === undefined) wrong(`${where}: "in" says where to find what "press" or "type" names, and there is neither.`);
      const moves = [
        ...(step.open === undefined ? [] : [{ kind: 'open', to: address(step.open, from, where) }]),
        ...(step.type === undefined ? [] : inTurn(step.type).map((fields) => ({ kind: 'type', fields, in: list(step.in), tick: typeof fields[0][1] === 'boolean' }))),
        ...list(step.press).map((words) => ({ kind: 'press', words, in: list(step.in) })),
        ...(step.key === undefined ? [] : [{ kind: 'key', key: step.key }]),
        ...(step.back ? [{ kind: 'back' }] : []), ...(step.reload ? [{ kind: 'reload' }] : []),
        ...(step.wait === undefined ? [] : [typeof step.wait === 'number' ? { kind: 'wait', seconds: step.wait } : { kind: 'wait', words: list(step.wait) }]),
      ];
      // A step that only looks, or that tells what happens outside, is a moment of waiting.
      return { n: k + 1, note: step.note, sees: list(step.sees), seesNot: list(step.seesNot), moves: moves.length ? moves : [{ kind: 'wait', outside: true }] };
    });
    return { n: i + 1, name, start: from, steps };
  });
  return { start, flows };
}

/** A host name in two parts: ['staging', 'shop.example'], ['', 'shop.co.uk']. */
function nameParts(host) {
  const names = host.split('.');
  const own = /^(co|com|org|net|gov|edu|ac|or|ne|go)$/.test(names.at(-2)) && names.at(-1).length === 2 ? 3 : 2;
  return [names.slice(0, -own).join('.'), names.slice(-own).join('.')];
}

/** Does this address belong to the site that is walked? The same machine with another port does, and so does api.shop.example beside www.shop.example. */
export function isOwn({ origins, api }, address) {
  if (api && address.includes(api)) return true;
  const host = new URL(address).hostname;
  return [...origins].some((origin) => {
    const own = new URL(origin).hostname;
    return own === host || (!!host && /[a-z]$/i.test(host) && host.includes('.') && nameParts(own)[1] === nameParts(host)[1]);
  });
}

/** Localhost, an address of a private network, or a name that says it is a test system. */
export function looksLikeTest(address) {
  const { protocol, hostname } = new URL(address);
  if (!/^https?:$/.test(protocol)) return true;
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (/^(localhost|0\.0\.0\.0|::1?|127\.\d+\.\d+\.\d+)$/.test(host) || /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)[\d.]+$/.test(host) || /^f[cde][0-9a-f]{0,2}:/.test(host)) return true;
  if (!host.includes('.') && !host.includes(':')) return true;
  if (/\.(localhost|local|test|internal|lan|home|example|invalid|home\.arpa)$/.test(host)) return true;
  // "staging.shop.example" says so, "dev.to" is only called that.
  return nameParts(host)[0].split(/[.-]/).some((word) => /^(test|tests|testing|tst|stage|staging|stg|dev|develop|development|demo|preview|sandbox|qa|uat|preprod|playground)\d*$/.test(word));
}

// ------------------------------------------------------------------------------------------------ inside the page

/** Runs in every page before its own scripts. It must not use anything from this file's scope. */
function install() {
  if (window !== window.top || window.__flow) return;
  const clean = (text) => String(text ?? '').normalize('NFC').replace(/[\u200b\u2060\u00ad\ufeff\u200e\u200f]/g, '').replace(/\s+/g, ' ').trim();
  const low = (text) => clean(text).toLowerCase();
  const BUTTON = 'a[href],button,summary,input[type=submit],input[type=button],input[type=reset],input[type=image],[role=button],[role=link],[role=tab],[role=option],[role=menuitem],[role=menuitemradio],[role=menuitemcheckbox],[role=treeitem]';
  const CHOICE = 'input[type=checkbox],input[type=radio],[role=checkbox],[role=radio],[role=switch]';
  const TEXT = 'textarea,select,input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]):not([type=checkbox]):not([type=radio]),[contenteditable=""],[contenteditable=true],[contenteditable=plaintext-only],[role=textbox],[role=searchbox],[role=combobox],[role=spinbutton],[role=listbox][tabindex]';
  const CONTROL = `${BUTTON},${CHOICE},${TEXT},label`;
  const LIKE = '[tabindex]:not([tabindex^="-"]),[onclick]';
  const HEADING = 'h1,h2,h3,h4,[role=heading]';

  // The page as it is drawn: through slots and out of shadow roots.
  const parentOf = (node) => node.assignedSlot ?? node.parentElement ?? node.getRootNode?.().host ?? null;
  const up = (el, test) => { for (let node = el; node; node = parentOf(node)) if (test(node)) return node; return null; };
  const holds = (outer, el) => !!up(el, (node) => node === outer);
  const closest = (el, selector) => up(el, (node) => node.matches?.(selector));
  const roots = () => { const found = [document]; for (const root of found) for (const el of root.querySelectorAll('*')) if (el.shadowRoot) found.push(el.shadowRoot); return found; };
  const all = (selector) => roots().flatMap((root) => [...root.querySelectorAll(selector)]);
  const area = (el) => { const box = el.getBoundingClientRect(); return box.width * box.height; };

  /** Closed folds, menus parked outside the window and words for screen readers are in the page, and nobody sees them. */
  const hidden = (el) => {
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true })) return true;
    const box = el.getBoundingClientRect();
    let node = el;
    let style = getComputedStyle(el);
    if (/inset\((50|100)%/.test(style.clipPath) || /rect\((0|1)(px)?[, ]/.test(style.clip)) return true;
    for (let how = style.position; ;) {
      if (how === 'fixed') return box.right <= 0 || box.left >= innerWidth || box.bottom <= 0 || box.top >= innerHeight;
      node = parentOf(node);
      if (!node || node === document.body || node === document.documentElement) break;
      style = getComputedStyle(node);
      if (/inset\((50|100)%/.test(style.clipPath)) return true;
      if (how === 'absolute' && style.position === 'static') continue; // its place comes from further out
      if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
        const frame = node.getBoundingClientRect();
        if (frame.width <= 1 || frame.height <= 1) return true;
        if (/hidden|clip/.test(style.overflowY) && (box.bottom <= frame.top || box.top >= frame.bottom)) return true;
        if (/hidden|clip/.test(style.overflowX) && (box.right <= frame.left || box.left >= frame.right)) return true;
      }
      how = style.position;
    }
    return box.right + scrollX <= 0 || box.bottom + scrollY <= 0;
  };
  const shown = (el) => { const box = el.getBoundingClientRect(); return box.width > 1 && box.height > 1 && !hidden(el); };
  /** A box to tick that hides behind its own drawing is pressed on its label. */
  const drawn = (el) => (shown(el) ? el : [...(el.labels ?? [])].find(shown) ?? null);

  const slotted = (el) => [...el.querySelectorAll('slot')].flatMap((slot) => slot.assignedNodes({ flatten: true })).map((node) => node.innerText ?? node.textContent).join(' ');
  const inner = (el) => (el.matches('input,select,textarea') ? '' : clean(el.innerText) || clean(slotted(el)));
  const labelled = (el, others) => clean((el.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => (id ? el.getRootNode().getElementById?.(id) : null)).filter((part) => part && !(others && el.contains(part))).map((part) => part.innerText ?? '').join(' '));
  /** The words without the parts that are marked as decoration, an arrow or the "Off" beside a switch, and without what can be chosen in a list that stands in its own label. */
  const spoken = (el) => {
    let text = el.innerText ?? '';
    for (const part of el.querySelectorAll('[aria-hidden=true],select')) { const words = part.innerText?.trim(); const at = words ? text.lastIndexOf(words) : -1; if (at >= 0) text = `${text.slice(0, at)} ${text.slice(at + words.length)}`; }
    return clean(text) || clean(el.innerText);
  };
  const labels = (el) => clean([...(el.labels ?? [])].map((label) => spoken(label) || label.textContent).join(' '));
  /** One label as a Playwright test reads it: with the star that screen readers skip. None when its field brings words of its own into it. */
  const labelFor = (el) => {
    const parts = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => (id ? el.getRootNode().getElementById?.(id) : null)).filter(Boolean);
    if (parts.length) return clean((parts.find((part) => !el.contains(part)) ?? parts[0]).textContent);
    const [label] = el.labels ?? [];
    return clean(el.getAttribute('aria-label')) || (label && !label.querySelector('select,textarea') ? clean(label.textContent) : '');
  };
  const pictured = (el) => clean([...el.querySelectorAll('img[alt],svg[aria-label],[role=img][aria-label]')].map((node) => node.getAttribute('aria-label') ?? node.alt).join(' ') || el.querySelector('svg title')?.textContent);
  /** Every name a control goes by, the one that people read first at the front. */
  const names = (el) => [...new Set([
    labels(el), ...(el.matches('[role=combobox],[role=listbox],[role=textbox],[role=searchbox],[role=spinbutton],[role=switch]') ? [labelled(el, true), clean(el.getAttribute('aria-label'))] : []), el.matches('input[type=submit],input[type=button],input[type=reset]') ? clean(el.value) : '', el.matches('input,select,textarea') ? '' : spoken(el), inner(el), clean(el.getAttribute('aria-label')), labelled(el), pictured(el), clean(el.getAttribute('alt')), clean(el.title), clean(el.placeholder),
  ])].filter(Boolean);
  const nameOf = (el) => (names(el)[0] ?? '').slice(0, 80) || (el.getAttribute('name') ?? '') || el.localName;
  /** The name that a screen reader and a Playwright test know. */
  const accessible = (el) => labelled(el) || clean(el.getAttribute('aria-label')) || labels(el) || (el.matches('input') ? clean(el.value && /submit|button|reset/.test(el.type) ? el.value : el.alt) : (el.matches('select,textarea') ? '' : spoken(el)) || inner(el) || pictured(el)) || clean(el.title) || clean(el.placeholder);
  const roleOf = (el) => el.getAttribute('role') ?? { a: 'link', button: 'button', select: 'combobox', textarea: 'textbox', summary: 'summary', option: 'option', input: { submit: 'button', button: 'button', reset: 'button', image: 'button', checkbox: 'checkbox', radio: 'radio', search: 'searchbox', number: 'spinbutton', range: 'slider' }[el.type] ?? 'textbox' }[el.localName] ?? null;
  const isOff = (el) => el.matches(':disabled') || !!closest(el, '[aria-disabled=true]') || !!closest(el, '[inert]');
  const isOn = (el) => (el.matches('input') ? el.checked : ['aria-checked', 'aria-pressed', 'aria-selected'].some((name) => el.getAttribute(name) === 'true'));

  const LETTER = /[\p{L}\p{M}\p{N}]/u;
  /** 4 the same words, 3 begins with them, 2 has them as whole words, 1 has them somewhere, 0 not at all. Burmese and Thai have no gaps between words: 1.5 for the front. */
  const rank = (name, wanted) => {
    const text = low(name);
    if (!wanted || !text) return 0;
    if (text === wanted) return 4;
    const at = text.indexOf(wanted);
    if (at < 0) return 0;
    for (let i = at; i >= 0; i = text.indexOf(wanted, i + 1)) {
      const whole = !(LETTER.test(text[i - 1] ?? ' ') && LETTER.test(wanted[0])) && !(LETTER.test(text[i + wanted.length] ?? ' ') && LETTER.test(wanted.at(-1)));
      if (whole) return i === 0 ? 3 : 2;
    }
    return at === 0 ? 1.5 : 1;
  };
  const best = (el, wanted) => Math.max(0, ...names(el).map((name) => rank(name, wanted)));

  /** Things without words of their own that stand between words: a field parts its label from the next one. */
  const BETWEEN = /^(br|hr|input|select|textarea|img|svg|video|iframe)$/;
  /** What people read, line by line: a paragraph with its links is one line, a row of links is as many. */
  const lines = () => {
    const rows = new Map();
    const gone = new Map();
    const inLine = (el) => /^(inline|contents|ruby.*)$/.test(getComputedStyle(el).display);
    const ownLine = (el) => /^(block|flex|grid|table|list-item)$/.test(getComputedStyle(el).display);
    for (const root of roots()) {
      if (!(root.body ?? root)) continue;
      const texts = document.createTreeWalker(root.body ?? root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: (node) => (node.nodeType === 3 || BETWEEN.test(node.localName) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
      let last = null;
      for (let node = texts.nextNode(); node; node = texts.nextNode()) {
        if (node.nodeType !== 3) {
          const row = rows.get(up(parentOf(node), (el) => !inLine(el)));
          if (row?.at(-1)) row.push(node.localName === 'br' || ownLine(node) ? null : { text: ' ', own: row.at(-1).own });
          continue;
        }
        if (!/[^\s\u200b\u2060\ufeff]/.test(node.data)) continue;
        const holder = parentOf(node);
        if (!holder || (node.parentElement?.shadowRoot && !node.assignedSlot) || holder.closest('script,style,noscript,template,textarea,select,datalist,title')) continue;
        const block = up(holder, (el) => !inLine(el));
        if (!block) continue;
        const visible = getComputedStyle(holder).display === 'contents' ? block : holder;
        if (!gone.has(visible)) gone.set(visible, hidden(visible));
        if (gone.get(visible)) continue;
        const control = closest(holder, BUTTON);
        if (!rows.has(block)) rows.set(block, []); else if (last !== block && holds(block, last) && ownLine(last)) rows.get(block).push(null);
        last = block;
        rows.get(block).push({ text: node.data, own: control && control !== block && holds(block, control) ? control : null });
      }
    }
    const out = [];
    const split = (parts) => parts.reduce((list, part) => { if (part) list.at(-1).push(part); else list.push([]); return list; }, [[]]).filter((list) => list.length);
    for (const [block, parts] of [...rows].flatMap(([el, all]) => split(all).map((list) => [el, list]))) {
      if (parts.length > 1 && parts.every(({ own }) => own)) for (const own of new Set(parts.map((part) => part.own))) out.push({ el: own, text: clean(parts.filter((part) => part.own === own).map(({ text }) => text).join('')) });
      else out.push({ el: block, text: clean(parts.map(({ text }) => text).join('')) });
    }
    return out.filter(({ text }) => text);
  };

  const state = { target: null, called: '', place: 0, count: 0, before: '', invalid: [], programs: [] };
  // A telephone number or a mail: the browser would ask which program takes it, and answers no press until somebody says so.
  window.navigation?.addEventListener('navigate', (event) => {
    const { url } = event.destination;
    if (/^(?!https?:|blob:|data:|javascript:|file:|about:)[a-z][a-z0-9+.-]*:/i.test(url)) { event.preventDefault(); state.programs.push(url); }
  });
  const alike = (tag, name) => all(tag).filter((el) => nameOf(el) === name && drawn(el));
  const remember = (el) => { const [called, twins] = [nameOf(el), alike(el.localName, nameOf(el))]; Object.assign(state, { target: el, called, place: twins.indexOf(el), count: twins.length, list: null, stirs: false }); };
  /**
   * The control that was found. A page that draws itself anew has another one in its place by now: the same of as many
   * with this name. When there are fewer, ours has gone, and the next "Delete" belongs to somebody else.
   */
  const target = () => {
    if (state.target && !state.target.isConnected) { const twins = alike(state.target.localName, state.called); if (twins.length === state.count) state.target = twins[state.place] ?? state.target; }
    return state.target;
  };
  const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
  let changed = 0;
  let watched = false;
  const watcher = new MutationObserver(() => { changed = performance.now(); });
  addEventListener('invalid', ({ target }) => { state.invalid.push({ name: nameOf(target), says: target.validationMessage }); }, true);

  /** The dialog that lies over everything else, or null. A box at the edge that leaves the page usable is none. */
  const dialog = () => all('dialog[open],[role=dialog],[role=alertdialog]').filter((el) => shown(el) && (el.matches('dialog') ? el.matches(':modal') : el.getAttribute('aria-modal') === 'true')).at(-1) ?? null;
  const active = () => { let el = document.activeElement; while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement; return el && el !== document.body && el !== document.documentElement ? el : null; };
  /** The part that people scroll: the window, or a pane that fills most of it. */
  const pane = () => {
    const page = document.scrollingElement;
    if (page && page.scrollHeight > innerHeight + 40) return page;
    return all('main,div,section,ul,ol').filter((el) => el.scrollHeight > el.clientHeight + 40 && el.clientHeight > innerHeight * 0.4 && /auto|scroll/.test(getComputedStyle(el).overflowY)).sort((a, b) => area(b) - area(a))[0] ?? page;
  };

  const BUSY = '[role=progressbar],[aria-busy=true],progress,[class*=spinner i],[class*=skeleton i],[class*=loading i],[class*=shimmer i]';
  const busy = () => [
    ...all(BUSY).filter(shown).map((el) => `${el.localName}.${String(el.className?.baseVal ?? el.className)}`),
    ...document.getAnimations().filter((item) => item.playState === 'running' && item.effect?.getTiming().iterations === Infinity && item.effect.target?.isConnected && shown(item.effect.target)).map((item) => `moving ${item.effect.target.localName}.${String(item.effect.target.className?.baseVal ?? item.effect.target.className)}`),
  ];

  const valueOf = (el) => {
    if (el.localName === 'select') return clean([...el.selectedOptions].map((option) => option.text).join(', '));
    if (el.type === 'password') return el.value ? '•••' : '';
    if (el.matches('[role=combobox][data-placeholder],[role=listbox][data-placeholder]')) return ''; // "Choose one" is no choice
    if (el.type === 'file') return [...el.files].map((file) => file.name).join(', ');
    return clean(el.matches('input,textarea') ? el.value : el.innerText);
  };
  const fields = () => {
    const met = new Map();
    return all(`${TEXT},${CHOICE}`).filter((el) => !up(parentOf(el), (node) => node.matches?.('[role=combobox],[role=textbox],[contenteditable=true]'))).map((el) => {
      const choice = el.matches(CHOICE);
      const name = nameOf(el);
      const id = /^[^:]*$/.test(el.id) && !/\d{3,}/.test(el.id) ? el.id : ''; // others are made up anew every time
      const base = `${el.getAttribute('name') || id || name}|${choice ? (el.localName === 'input' && el.value !== 'on' ? el.value : id || name) : ''}`;
      met.set(base, (met.get(base) ?? 0) + 1);
      return { key: `${base}|${met.get(base)}`, name, kind: el.localName === 'input' ? el.type : el.getAttribute('role') ?? el.localName, choice, value: choice ? '' : valueOf(el), on: choice ? isOn(el) : undefined, shown: !!drawn(el) };
    });
  };
  /** What is chosen without being a field: the pressed filter, the open tab. */
  const chosen = () => all('[aria-pressed=true],[aria-selected=true]').filter(shown).map(nameOf);

  const boxOf = (el, more) => { const { x, y, width, height } = el.getBoundingClientRect(); return [x - more, y - more, width + 2 * more, height + 2 * more]; };
  const ALERT = '[role=alert],[role=alertdialog],[role=status],[aria-live=assertive],[aria-live=polite],output';
  /** Is a class of its own box or of one around it called error or the like? A box with that name around half the page says nothing. */
  const redDress = (node) => {
    for (let one = node, i = 0; one && i < 4 && one !== document.body; one = parentOf(one), i += 1) {
      const name = String(one.className?.baseVal ?? one.className ?? '');
      if (/(^|[\s_-])(error|danger|invalid|destructive|failed)/i.test(name) && !/danger[-_]?(zone|area)|error[-_]?boundary/i.test(name)) return clean(one.textContent).length < 240;
    }
    return false;
  };
  /** The head and the foot that stand on every page. */
  const framed = (node) => !!closest(node, 'nav,[role=navigation],[role=banner],[role=contentinfo]') || (!!closest(node, 'header,footer') && !closest(node, 'main,article,section,[role=main]'));
  /** In them, or in anything that stays in the window while the page moves. */
  const inBar = (el) => framed(el) || !!up(el, (node) => /^(fixed|sticky)$/.test(getComputedStyle(node).position));
  const look = () => {
    const main = pane();
    const over = dialog();
    const level = (el) => Number(el.ariaLevel ?? el.localName[1]) || 2;
    const headings = all(HEADING).filter((el) => shown(el) && (!over || holds(over, el))).sort((a, b) => level(a) - level(b));
    const focus = active();
    const el = target();
    return {
      url: location.href, born: performance.timeOrigin, title: clean(document.title), lang: document.documentElement.lang, heading: headings[0] ? inner(headings[0]).slice(0, 120) : '', dialog: over ? clean(over.getAttribute('aria-label')) || labelled(over) || inner(over.querySelector(HEADING) ?? over).slice(0, 60) : null,
      y: Math.round(main?.scrollTop ?? 0), room: Math.round((main?.scrollHeight ?? 0) - (main?.clientHeight ?? 0)), height: innerHeight,
      lines: lines().map(({ el: node, text }) => {
        const box = node.getBoundingClientRect();
        return {
          text: text.slice(0, 300), top: Math.round(box.top), seen: box.bottom > 4 && box.top < innerHeight - 4 && box.right > 0 && box.left < innerWidth,
          ...(closest(node, BUTTON) ? { control: true } : {}), ...(framed(node) ? { frame: true } : {}), ...(closest(node, HEADING) ? { heading: true } : {}), ...(closest(node, ALERT) ? { alert: true } : {}), ...(redDress(node) ? { error: true } : {}),
        };
      }),
      // What a screen reader is told by itself, also in a box that nobody sees.
      aloud: all(ALERT).filter((node) => node.checkVisibility({ visibilityProperty: true })).map((node) => clean(node.innerText)).filter(Boolean),
      fields: fields(), chosen: chosen(), busy: busy(), invalid: state.invalid.slice(), programs: state.programs.slice(), entries: history.length,
      focus: focus ? { name: nameOf(focus), field: focus.matches(TEXT), inDialog: !over || holds(over, focus), box: boxOf(focus, 6) } : null,
      pressed: el ? { name: nameOf(el), gone: !el.isConnected || !drawn(el), off: isOff(el), busy: el.getAttribute('aria-busy') === 'true', changed: el.isConnected && el.outerHTML !== state.before, on: el.matches(CHOICE) || el.hasAttribute('aria-pressed') ? isOn(el) : undefined, box: boxOf(drawn(el) ?? el, 0) } : null,
    };
  };

  /**
   * Do the words and the control stand in two rows of one list, or in two cards? Then the row with the words has no such
   * control (any more), and the one that was found belongs to somebody else. Cells of one row and the parts of one card are no rows.
   */
  const otherRow = (box, anchor, control) => {
    const inBox = (el) => up(el, (node) => parentOf(node) === box);
    const [row, other] = [inBox(anchor), inBox(control)];
    if (!row || !other || row === other || row.localName !== other.localName || row.matches('td,th,dd,dt,[role=cell],[role=gridcell],a,button,label')) return null;
    const styles = [row, other].map((el) => [...el.classList]);
    const shared = styles[0].filter((name) => styles[1].includes(name)).length;
    if (!row.matches('li,tr,article,section,fieldset,[role=listitem],[role=row]') && !(shared > 0 && shared >= 0.6 * Math.max(styles[0].length, styles[1].length))) return null;
    const words = (el) => (control.contains(el) ? '' : clean(clean(el.innerText).replace(clean(control.innerText), '')).slice(0, 40));
    if (row !== anchor) { // its words stand in the same kind of line as ours
      const way = [];
      for (let node = anchor; node !== row; node = parentOf(node)) way.unshift(node.localName);
      const line = way.reduce((found, name) => found.flatMap((el) => [...el.children].filter((child) => child.localName === name)), [other]).find((el) => words(el).length > 1);
      return line ? words(line) : null;
    }
    const [a, b] = [row.getBoundingClientRect(), other.getBoundingClientRect()];
    return words(other).length > 1 && (a.bottom <= b.top + 1 || b.bottom <= a.top + 1) ? words(other) : null;
  };

  /** Among controls of the same name, the one that shares the smallest box with these words. */
  const nearest = (candidates, words) => {
    const rows = lines();
    let left = candidates;
    for (const phrase of words) {
      const wanted = low(phrase);
      const ranked = rows.map((row) => ({ ...row, rank: rank(row.text, wanted) })).filter((row) => row.rank);
      const top = Math.max(0, ...ranked.map((row) => row.rank));
      const anchors = ranked.filter((row) => row.rank === top);
      if (!anchors.length) return { missing: phrase };
      const scored = left.flatMap((candidate) => anchors.map((anchor) => {
        const box = up(anchor.el, (node) => holds(node, candidate.el)) ?? document.body;
        const [a, b] = [candidate.el.getBoundingClientRect(), anchor.el.getBoundingClientRect()];
        const apart = Math.max(0, a.top - b.bottom, b.top - a.bottom) * 4 + Math.max(0, a.left - b.right, b.left - a.right) + (a.bottom < b.top ? 40 : 0);
        return { ...candidate, box, anchor: anchor.el, size: box === document.body || box === document.documentElement ? Infinity : area(box), apart };
      }));
      scored.sort((a, b) => a.size - b.size || a.apart - b.apart);
      const near = scored.filter((item) => item.size === scored[0].size);
      const others = near.map((item) => otherRow(item.box, item.anchor, item.el));
      if (others.every(Boolean)) return { missing: phrase, belongs: others[0] };
      left = [...new Map(near.map((item) => [item.el, item])).values()];
    }
    return { left };
  };

  /** Everything that can be pressed, and whether it is really a control or only behaves like one. */
  const pressable = () => {
    const real = all(CONTROL).filter((el) => drawn(el));
    const known = new Set(real);
    const pointers = roots().flatMap((root) => [...root.querySelectorAll('div,span,li,td,tr,p,img,svg,article,section,figure,i,b,h2,h3,h4')])
      .filter((el) => !known.has(el) && (el.matches(LIKE) || (getComputedStyle(el).cursor === 'pointer' && getComputedStyle(parentOf(el) ?? el).cursor !== 'pointer')) && !closest(el, CONTROL) && shown(el));
    return [...real.map((el) => ({ el, kind: 2 })), ...pointers.map((el) => ({ el, kind: 1 }))];
  };
  const NOTHING = ['html', 'body', 'main'];

  const describe = (el, extra) => {
    const role = roleOf(el);
    const name = accessible(el);
    // The controls of the same role in the order in which a Playwright test counts them: without the hidden ones.
    const twins = role && name ? all('*').filter((other) => roleOf(other) === role && other.checkVisibility({ visibilityProperty: true }) && !closest(other, '[aria-hidden=true]')) : [];
    return {
      name: nameOf(el), role, accessible: name, tag: el.localName, id: el.id && !/\d{3,}|:/.test(el.id) ? el.id : null, off: isOff(el), twins: twins.length, ...extra,
      twin: twins.indexOf(el), twinNames: twins.map(accessible), real: el.matches(`${CONTROL},[role]`) || !!closest(el, BUTTON),
      password: el.type === 'password', kind: el.localName === 'input' ? el.type : el.localName, single: el.maxLength === 1,
    };
  };

  /** Finds a control by its words, else by CSS selector, and remembers it. Returns null, or { missing } when the words of `in` are not there. */
  const find = (words, where) => {
    const wanted = low(words);
    const over = dialog();
    let hits = pressable().map((item) => ({ ...item, rank: best(item.el, wanted) })).filter((item) => item.rank && (item.kind === 2 || item.rank > 2 || inner(item.el).length < 200));
    // The innermost of two that say the same: a label holds its box, a row holds its button. But a link keeps its heading.
    hits = hits.filter((item) => !hits.some((other) => other !== item && item.el.contains(other.el) && other.rank >= item.rank && (other.kind >= item.kind) && !item.el.matches('a[href],button')));
    hits = hits.filter((item) => !(item.el.matches('label') && item.el.control && hits.some((other) => other.el === item.el.control)));
    if (!hits.some((item) => item.rank > 1 || item.kind === 2)) hits.push(...lines().map(({ el, text }) => ({ el, kind: 0, rank: rank(text, wanted) })).filter((item) => item.rank && !NOTHING.includes(item.el.localName)));
    if (!hits.length) {
      let css = [];
      try { css = all(words).filter((el) => drawn(el)); } catch { /* words, no selector */ }
      hits = css.map((el) => ({ el, kind: el.matches(CONTROL) ? 2 : 1, rank: 4, css: true }));
    }
    if (!hits.length) return null;
    let count = hits.length;
    if (where?.length) {
      const strong = hits.filter((item) => item.rank > 1 && item.kind);
      const { left, missing, belongs } = nearest(strong.length ? strong : hits, where);
      if (missing) return { missing, belongs };
      hits = left;
      count = 1;
    }
    const inWindow = (el) => { const box = drawn(el)?.getBoundingClientRect(); return !!box && box.top >= 0 && box.bottom <= innerHeight; };
    const score = (item) => (over && holds(over, item.el) ? 1000 : 0) + (item.kind ? item.rank * 100 + item.kind * 10 : item.rank) + (isOff(item.el) ? 0 : 5) + (!where?.length && inWindow(item.el) ? 1 : 0);
    const [first] = hits.map((item) => ({ ...item, score: score(item) })).sort((a, b) => b.score - a.score);
    const same = where?.length ? 1 : hits.filter((item) => item.rank === first.rank && item.kind === first.kind && !item.el.contains(first.el) && !first.el.contains(item.el)).length + 1;
    remember(first.el);
    let depth = 0;
    if (first.box) up(first.box, () => { depth += 1; return false; });
    const box = first.box && !NOTHING.includes(first.box.localName) ? { tag: first.box.localName, style: [...first.box.classList].find((name) => name.length < 24 && !/[[\]:/@!.]|^(css|sc|jsx)-|\d{3,}/.test(name)) ?? null } : null;
    return describe(first.el, { same: Math.min(same, count), onlyText: !first.kind, css: !!first.css, box, depth });
  };

  /** Finds the field that these words belong to: its label, its placeholder, its name, a selector, or the words that stand beside it. */
  const findField = (words, value, where) => {
    const wanted = low(words);
    const usable = all(`${TEXT},${CHOICE}`).filter((el) => drawn(el) && !(el.matches('[role]') && el.querySelector('input,textarea,select')));
    const beside = (el) => { for (let node = parentOf(el), i = 0; node && i < 3; node = parentOf(node), i += 1) { const held = usable.filter((other) => holds(node, other)); if (held.length > 1) return ''; const text = inner(node); if (text) return text; } return ''; };
    const score = (el) => {
      const byName = Math.max(rank(labels(el), wanted), rank(el.getAttribute('aria-label'), wanted), rank(labelled(el), wanted), el.matches('[role]') ? rank(inner(el), wanted) : 0);
      if (byName) return byName * 10 + (typeof value === 'boolean') * (el.matches(CHOICE) ? 5 : 0);
      const byHint = Math.max(rank(el.placeholder, wanted), rank(el.title, wanted));
      if (byHint) return byHint * 10 - 3;
      if ([el.getAttribute('name'), el.id, el.getAttribute('autocomplete')].some((name) => name && low(name) === wanted)) return 9;
      return rank(beside(el), wanted) > 1 ? 5 : 0;
    };
    let hits = usable.map((el) => ({ el, rank: score(el), kind: 2 })).filter((item) => item.rank);
    // The words over a group of radio buttons: the value says which one.
    if (typeof value === 'string' && (!hits.length || hits[0].el.matches(CHOICE))) {
      const groups = all('fieldset,[role=radiogroup],[role=group]').filter((el) => shown(el) && rank(clean(el.querySelector('legend')?.innerText) || clean(el.getAttribute('aria-label')) || labelled(el), wanted) > 1);
      const options = groups.flatMap((group) => usable.filter((el) => el.matches(CHOICE) && holds(group, el))).map((el) => ({ el, rank: best(el, low(value)), kind: 2 })).filter((item) => item.rank).sort((a, b) => b.rank - a.rank);
      if (options.length) { remember(options[0].el); return describe(options[0].el, { choose: true, words: nameOf(options[0].el), label: labelFor(options[0].el), unseen: !shown(options[0].el) }); }
      if (groups.length) return { options: groups.flatMap((group) => usable.filter((el) => el.matches(CHOICE) && holds(group, el))).map(nameOf) };
    }
    if (!hits.length) try { hits = all(words).filter((el) => drawn(el)).map((el) => ({ el, rank: 4, kind: 2 })); } catch { /* words, no selector */ }
    if (!hits.length) return null;
    if (where?.length) { const { left, missing, belongs } = nearest(hits, where); if (belongs) return { missing, belongs }; if (left?.length) hits = left; }
    const over = dialog();
    const [first] = hits.sort((a, b) => (over ? holds(over, b.el) - holds(over, a.el) : 0) || b.rank - a.rank);
    remember(first.el);
    return describe(first.el, { words: accessible(first.el) ? nameOf(first.el) : words, unseen: !shown(first.el), attribute: first.el.getAttribute('name'), label: labelFor(first.el), hint: clean(first.el.placeholder), value: valueOf(first.el), on: isOn(first.el) });
  };

  const frames = (n) => new Promise((resolve) => { const next = (left) => (left ? requestAnimationFrame(() => next(left - 1)) : resolve()); next(n); setTimeout(resolve, 60 * n); });
  /** Brings the remembered control into the window, as people do, and says where to press and what lies over it. */
  const spot = async () => {
    const el = target();
    let part = el?.isConnected ? drawn(el) : null;
    if (!part) return null;
    const box = () => part.getBoundingClientRect();
    const first = box();
    const out = first.height > innerHeight ? 0 : first.top < 0 ? Math.round(first.top) : first.bottom > innerHeight ? Math.round(first.bottom - innerHeight) : 0;
    const hit = (x, y) => { let top = document.elementFromPoint(x, y); while (top?.shadowRoot) { const deeper = top.shadowRoot.elementFromPoint(x, y); if (!deeper || deeper === top) break; top = deeper; } return top; };
    const mine = (top) => !!top && (holds(part, top) || holds(el, top) || (top.contains(part) && !top.matches('body,html,main')) || closest(top, 'label')?.control === el);
    const points = () => {
      const line = [...part.getClientRects()].find((r) => r.width > 1 && r.height > 1) ?? box();
      const [left, right, top, bottom] = [Math.max(0, line.left), Math.min(innerWidth, line.right), Math.max(0, line.top), Math.min(innerHeight, line.bottom)];
      if (right - left < 1 || bottom - top < 1) return [];
      const front = part === el ? [] : [[left + Math.min(12, (right - left) / 2), top + Math.min(12, (bottom - top) / 2)]]; // where the box is drawn
      return [...front, ...[[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.2], [0.5, 0.8]].map(([a, b]) => [left + (right - left) * a, top + (bottom - top) * b])];
    };
    // A link in the label of a box is no place to tick it, and a finger opens it from 10 px away.
    const link = (x, y) => part !== el && [[0, 0], [-12, 0], [12, 0], [0, -12], [0, 12]].some(([a, b]) => up(hit(x + a, y + b), (node) => node !== part && !!node.matches?.('a[href],button') && holds(part, node)));
    const free = () => points().findIndex(([x, y]) => mine(hit(x, y)) && !link(x, y));
    let scrolled = false;
    if (out || free() !== 0) {
      const from = [scrollX, scrollY, box().top];
      part.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      await frames(2);
      scrolled = !!out || Math.abs(box().top - from[2]) > 4;
    }
    for (let i = 0, last = null; i < 12; i += 1) { // what still slides or loads must stand first
      const now = box();
      if (last && Math.abs(now.top - last.top) < 0.5 && Math.abs(now.left - last.left) < 0.5) break;
      last = now;
      await frames(2);
      if (!part.isConnected) { part = el.isConnected ? drawn(el) : null; if (!part) return null; }
    }
    const spots = points();
    if (!spots.length) return { x: 0, y: 0, out, scrolled, coveredBy: 'the edge of the window' };
    const n = free();
    const [x, y] = spots[Math.max(0, n)];
    const cover = n === 0 ? null : hit(...spots[0]);
    const lid = cover && !mine(cover) ? up(cover, (node) => { const { position } = getComputedStyle(node); return (position === 'fixed' || position === 'sticky' || node.matches('dialog,[role=dialog]')) && !holds(node, el); }) ?? cover : null;
    state.before = el.outerHTML;
    const called = lid && (inner(lid).slice(0, 60) || clean(lid.getAttribute('aria-label')) || `<${lid.localName}${lid.id ? ` id="${lid.id}"` : lid.classList.length ? ` class="${lid.classList}"` : ''}>`);
    return { x, y, out, scrolled, coveredBy: n < 0 ? called : null, half: n > 0 ? called : null, exits: n < 0 && lid ? pressable().filter((item) => holds(lid, item.el) && !isOff(item.el)).map((item) => nameOf(item.el).slice(0, 40)) : [] };
  };

  const ids = new Map();
  const setter = (el, name) => Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), name)?.set;
  window.__flow = {
    look, find, findField, spot,
    /** Which of these words can be read here, in a text or in a field? For each: null, or { in, seen, top }. */
    where(words) {
      const rows = lines();
      const page = low(rows.map(({ text }) => text).join(' '));
      const typed = all(TEXT).filter((el) => drawn(el)).map((el) => ({ el, text: low(valueOf(el)) }));
      return words.map((phrase) => {
        const wanted = low(phrase);
        const row = rows.map((item) => ({ ...item, rank: rank(item.text, wanted) })).filter((item) => item.rank).sort((a, b) => b.rank - a.rank)[0];
        if (row) { const box = row.el.getBoundingClientRect(); return { in: row.el.closest(HEADING) ? 'heading' : 'text', seen: box.bottom > 0 && box.top < innerHeight, top: Math.round(box.top) }; }
        if (page.includes(wanted)) return { in: 'page', seen: true, top: 0 };
        const field = typed.find(({ text }) => text.includes(wanted));
        return field ? { in: 'field', name: accessible(field.el), seen: true, top: 0 } : null;
      });
    },
    /** What can be pressed here, for the sentence that says what is there instead. */
    offers(max = 10) {
      const over = dialog();
      return [...new Set(pressable().filter(({ el }) => !el.matches(TEXT) && !(el.matches('label') && el.control) && !isOff(el) && (!over || holds(over, el))).map(({ el }) => names(el)[0]).filter(Boolean).map((name) => name.slice(0, 40)))].slice(0, max);
    },
    /** Everything that can be pressed here, once: `name` as a press finds it, `says` as people call it, and whether it stands in a bar. */
    controls() {
      const over = dialog();
      const met = new Map();
      for (const { el } of pressable()) {
        if (el.matches(TEXT) || (el.matches('label') && el.control) || isOff(el) || (over && !holds(over, el))) continue;
        const name = nameOf(el);
        const says = /[\p{L}\p{N}]{2}/u.test(name) && names(el).length ? name : accessible(el) || `<${el.localName}>`;
        if (!met.has(low(name))) met.set(low(name), { name, says: says.slice(0, 60), bar: inBar(el) });
      }
      return [...met.values()];
    },
    /** What can be pressed or filled in in the head, the foot and the bars that stay in the window. By the names that are read out: a button with a picture has no words. */
    bars() {
      return [...new Set(all(CONTROL).filter((el) => !el.matches('label') && drawn(el) && inBar(el)).map((el) => accessible(el).slice(0, 60) || `<${el.localName}>`))].sort((a, b) => a.startsWith('<') - b.startsWith('<'));
    },
    /** The frames people see: what stands in them is another page. */
    frames: () => all('iframe').filter((el) => shown(el) && area(el) > 4000).map((el) => clean(el.title) || (el.getAttribute('src') ?? '').slice(0, 60) || 'without a name'),
    /** The fields people see, for the same sentence. */
    asks: () => all(`${TEXT},${CHOICE}`).filter((el) => drawn(el)).map(nameOf).slice(0, 12),
    /** Why a button may be switched off: what the form still wants. */
    wants: () => { const form = state.target?.form ?? closest(state.target, 'form') ?? document; return [...form.querySelectorAll('input,select,textarea')].filter((el) => el.willValidate && !el.validity.valid && drawn(el)).map(nameOf); },
    /** Sets what people choose from a wheel or a list. Returns the words that are now chosen, or what there is to choose from. */
    set(value) {
      const el = state.target;
      if (el.localName === 'select') {
        const wanted = low(value);
        const [option] = [...el.options].filter((item) => !item.disabled).map((item) => ({ item, rank: Math.max(rank(item.text, wanted), item.value === String(value) ? 4 : 0) })).filter((item) => item.rank).sort((a, b) => b.rank - a.rank);
        if (!option) return { options: [...el.options].map((item) => clean(item.text)).filter(Boolean) };
        setter(el, 'value').call(el, option.item.value);
      } else setter(el, 'value').call(el, value);
      if (value !== '' && el.value === '') return { refused: true };
      for (const type of ['input', 'change']) el.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
      return { value: valueOf(el) };
    },
    /** Marks what stands in the field, so that typing replaces it. */
    mark() { const el = state.target; if (el.select) el.select(); else { const range = document.createRange(); range.selectNodeContents(el); const now = getSelection(); now.removeAllRanges(); now.addRange(range); } return !!active() && holds(el, active()); },
    empty() { const el = state.target; const set = el.matches('input,textarea') ? setter(el, 'value') : null; if (set) set.call(el, ''); else el.textContent = ''; el.dispatchEvent(new Event('input', { bubbles: true, composed: true })); },
    node: () => target(),
    value: () => (target().type === 'password' ? state.target.value : valueOf(state.target)),
    /** Is the focus on the remembered control? In a group of choices or a list the arrows lead on from any of them. */
    focused() {
      const [el, now] = [target(), active()];
      if (!now || !el?.isConnected) return { on: false, nowhere: !now };
      if (!ids.has(now)) ids.set(now, ids.size + 1);
      if (now === el || holds(el, now) || (el.localName === 'label' && el.control === now)) return { on: true };
      // A list where the focus stays in its field and only a mark goes from line to line.
      const marked = now.getAttribute('aria-activedescendant');
      if (marked && marked === el.id) return { on: true };
      const list = now.getAttribute('aria-controls') ?? now.getAttribute('aria-owns');
      const entry = up(el, (node) => /^(listbox|menu|tree|grid)$/.test(node.getAttribute?.('role') ?? ''));
      if (entry) { state.list ??= entry.outerHTML; state.stirs ||= entry.outerHTML !== state.list; }
      if (/^(option|menuitem|treeitem|gridcell)$/.test(el.getAttribute('role') ?? '') && (marked !== null || now.getAttribute('aria-expanded') === 'true' || (list && up(el, (node) => node.id === list)))) return { on: false, at: ids.get(now), arrows: true };
      const group = el.type === 'radio' && now.type === 'radio' && now.name && now.name === el.name && now.form === el.form;
      const roving = ['radio', 'tab', 'option', 'menuitem', 'menuitemradio', 'treeitem'].includes(el.getAttribute('role')) && up(el, (node) => /^(radiogroup|tablist|listbox|menu|menubar|tree)$/.test(node.getAttribute?.('role') ?? ''));
      return { on: false, at: ids.get(now), arrows: group || (!!roving && holds(roving, now)), after: !!(now.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) };
    },
    /** Why Tab does not stop at the remembered control. `certain` when it cannot, whatever people press. */
    keyless() {
      const el = target().matches('label') ? state.target.control ?? state.target : state.target;
      const tag = `<${el.localName}${el.getAttribute('role') ? ` role="${el.getAttribute('role')}"` : ''}>`;
      if (el.matches('[role=option]')) return { why: state.stirs ? 'the arrows change something in the list, but neither the focus nor aria-activedescendant comes to it' : 'Tab passes it, and the arrows change nothing in the list', certain: !state.stirs };
      if (el.matches('[tabindex^="-"]')) return { why: `it is a ${tag} with tabindex="${el.getAttribute('tabindex')}"`, certain: true };
      if (el.matches('a:not([href])')) return { why: 'it is an <a> without an href', certain: true };
      if (!el.checkVisibility({ visibilityProperty: true })) return { why: `the ${tag} behind it is switched to display: none or visibility: hidden, so the keyboard does not find it either`, certain: true };
      if (el.tabIndex < 0 && !el.isContentEditable) return { why: `it is a ${tag} without a tabindex${el.getAttribute('role') ? '' : ', no button and no link'}`, certain: true };
      if (closest(el, '[inert]')) return { why: 'it lies in a part of the page that is marked inert', certain: true };
      return { why: `it is a ${tag} that could take the focus`, certain: false };
    },
    focusHere: () => { const el = target(); (el.matches('label') ? el.control ?? el : el).focus({ preventScroll: true }); },
    /** Out of the field that was typed into, as somebody who presses beside it: its suggestions close. */
    leave() { const el = active(); if (!el?.matches(TEXT) || el === state.target) return false; el.blur(); return true; },
    /**
     * Sends a look at this page after so many ms, also when the page is already on its way to the next one. The time goes in
     * small steps: on a machine that is busy with other things each step takes longer, and the page gets as many turns as always.
     */
    watch(ms, at) {
      let left = Math.round(ms / 100);
      const under = () => { const el = at && closest(document.elementFromPoint(at.x, at.y), `${CONTROL},[role]`); return el ? { name: nameOf(el), itself: el === state.target } : null; };
      const next = () => { left -= 1; if (left > 0) setTimeout(next, 100); else window.__flowTell?.(JSON.stringify({ ...look(), under: under() })); };
      setTimeout(next, 100);
    },
    /** The same clock for whoever waits outside. */
    async pause(ms) { for (let left = Math.round(ms / 100); left > 0; left -= 1) await pause(100); return true; },
    /** What the site keeps on this device: its storage as text, and whether it has a database. */
    async stored() {
      try {
        const bases = await indexedDB.databases?.() ?? [];
        return { text: [localStorage, sessionStorage].map((store) => JSON.stringify(Object.entries(store).sort())).join(), base: bases.length > 0 };
      } catch { return { text: '', base: false }; } // a page without an origin has none
    },
    /** Whatever ends by itself has ended: letters are there, moves are over, and nothing has changed for `ms`. */
    async calm(ms) {
      if (!watched) changed = performance.now();
      watched = true;
      for (const root of roots()) watcher.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
      await document.fonts.ready;
      await Promise.race([Promise.allSettled(document.getAnimations().filter((item) => item.effect?.getComputedTiming().endTime < 3000).map((item) => item.finished)), pause(1200)]);
      await frames(2);
      for (const end = performance.now() + ms * 5; performance.now() < end && performance.now() - changed < ms;) await pause(Math.min(ms, 40)); // a clock that ticks never rests
      return true;
    },
  };
}

// ------------------------------------------------------------------------------------------------ a visitor

/** What the browser answers when a page goes away while something is still asked of it. */
const GONE = /navigated or closed|context was destroyed|Cannot find (default )?(execution )?context|context with specified id/i;
/** Counting visitors is no part of a task. */
const TRACKING = /(^|[/._-])(analytics|telemetry|beacon|pixel|insights|web-vitals|rum|csp-report|cdn-cgi|sentry|envelope|gtm|gtag)([/._-]|$)|\/(track|collect)\/?$/i;
/** Asking something with POST: a search, and what a script asks while people type. */
const ASKING = /\/(_?search|query|queries|lookup)\/?$/i;
const TYPING = /\/(suggest(ions)?|autocomplete|typeahead)\/?$/i;
/** What a page sends by itself to learn again who is there: a new key for the one that has run out. */
export const KNOWS = /\/(sessions?|auth|token|refresh|me)(\/|$)|refresh/i;
const PATIENCE = { control: 3000, words: 5000, wait: 30_000, data: 10_000, page: 30_000 }; // ms
const SET_DIRECTLY = ['select', 'select-one', 'select-multiple', 'date', 'time', 'datetime-local', 'month', 'week', 'color', 'range'];
const FORMAT = { date: '2027-03-15', time: '10:30', 'datetime-local': '2027-03-15T10:30', month: '2027-03', week: '2027-W11', color: '#336699', range: '5' };
const quoted = (names) => names.map((name) => `"${name}"`).join(', ');

export const pathOf = (url) => { try { const { pathname, search, hash } = new URL(url); return decodeURI(pathname + search + hash); } catch { return url; } };
/** The same address with another number in it is the same kind of request. */
const kindOf = (method, url) => `${method} ${new URL(url).pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27}|\d+/gi, '0')}`;

/** What a body says, field by field: JSON or a form. */
function partsOf(body) {
  const parts = new Map();
  const collect = (value, at) => { if (value && typeof value === 'object') for (const [name, item] of Object.entries(value)) collect(item, `${at}.${name}`); else parts.set(at, String(value)); };
  try { collect(JSON.parse(body), ''); } catch { for (const [name, value] of new URLSearchParams(/form-data; name=/.test(body) ? '' : body)) parts.set(name, value); }
  return parts;
}
/** A time or a key that is made up anew for every press says nothing about what is sent. */
const MADE_UP = /^\d{10,}$|^\d{4}-\d\d-\d\dT|^(?=.*\d)[\w=+/-]{12,}$|^\S{20,}$/;
/** Is this the name of a number by which records are told apart? */
export const isId = (key) => /(^|[_-])(id|uuid|guid|number|no|nr|code|ref|reference|slug)$|(Id|ID|Number|Code|Ref|Reference|Slug)$/.test(key) && !/token|session|csrf|nonce|trace|request|country|currency|status|zip|postal|phone/i.test(key);
/** Two writes of one page: do they ask for the same thing, or at least speak of the same record? "Delete number 5" and "delete number 6" do neither. */
export function compareWrites(a, b) {
  const plain = ({ method, path }) => `${method} ${path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, '0')}`;
  const [one, two] = [partsOf(a.body), partsOf(b.body)];
  const equal = (at) => one.get(at) === two.get(at) || (MADE_UP.test(one.get(at) ?? '') && MADE_UP.test(two.get(at) ?? ''));
  const names = [...new Set([...one.keys(), ...two.keys()])];
  const here = plain(a) === plain(b);
  return { same: here && names.every(equal), record: here && names.filter((at) => isId(at.split('.').at(-1))).every(equal) };
}
export const sameWrite = (a, b) => compareWrites(a, b).same;

let lastNumber = 0;
/** For addresses that may exist only once: eight figures that no other run gets. */
const nextNumber = () => { lastNumber = Math.max(lastNumber + 1, Date.now() % 100_000_000); return String(lastNumber).padStart(8, '0'); };

/**
 * One person with a browser of their own: cookies and storage of a private window, a page, and a list of everything the
 * page asks the server for. `setup` is shared by all visitors of a run: { view: { width, height, scale, touch }, start,
 * origins: Set, api, lang, cookies, profile: { cookies, origin, storage }, endless: Set, background: Set, sent: Map, others: Map }.
 *
 * What a write is, is decided here: a request by script or a form that is neither GET, HEAD nor OPTIONS and goes to the
 * site itself. setMode() says what happens to it: 'go' it is sent, 'hold' it waits for release(), 'keep' it is never sent
 * and never answered, 'error' it is answered with a 500 and never sent, 'offline' there is no connection at all, and 'lose'
 * it is sent, the server does it, and the answer is lost on its way back (once, then the mode is 'go' again). `first`
 * marks the visitor who learns what the page writes by itself, while nobody presses anything: that is nobody's doing and
 * stays out of everything.
 */
export async function newVisitor(browser, setup, { keyboard = false, quiet = 400, first = false } = {}) {
  const { view } = setup;
  const context = await browser.newContext();
  const number = nextNumber();
  const requests = [];
  const byId = new Map();
  const writes = [];
  const held = [];
  const told = [];
  const files = [];
  let mode = 'go';
  let losing = null; // the kind of request whose answer is to be lost, or null for the first one
  let turning = null; // Back, Forward or Reload of the browser is at work
  let asked = false; // a reload would have sent a form again
  let moving = false;
  let here = 'about:blank'; // the address of the page, also when it answers no questions
  let last = Date.now();
  let opened = null;
  let busyHands = false;
  let lastHands = 0; // when something was done by hand for the last time
  let page;
  let seed = null;

  const ownWrite = (request, form) => {
    if (/^(GET|HEAD|OPTIONS)$/i.test(request.method)) return null;
    const url = new URL(request.url);
    const body = request.postData ?? '';
    // A question to GraphQL is asked with POST too.
    if (TRACKING.test(url.pathname) || ASKING.test(url.pathname) || (!form && TYPING.test(url.pathname)) || (/graphql/i.test(url.pathname) && !/mutation/i.test(body)) || (/^\s*[[{]/.test(body) && /"query"\s*:\s*"\s*(query\b|\{|fragment\b)/.test(body) && !/"\s*mutation\b/.test(body))) return null;
    return isOwn(setup, request.url) ? 'own' : 'other';
  };
  const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  const send = (write) => {
    write.at = Date.now();
    write.sent = true;
    last = write.at;
    const item = byId.get(write.id);
    if (item) item.at = write.at; // its patience begins now, not when it was held
    count(setup.sent, `${write.method} ${write.path}`);
    return page.call('Fetch.continueRequest', { requestId: write.paused, interceptResponse: true });
  };

  /** What the server says to a write, read before the page gets it. */
  const answerOf = async (window, { requestId, responseStatusCode, responseErrorReason, responseHeaders = [] }) => {
    const body = await window.call('Fetch.getResponseBody', { requestId }).catch(() => null); // a redirect has none
    return {
      status: responseStatusCode ?? null, failed: responseErrorReason ?? null, location: responseHeaders.find(({ name }) => /^location$/i.test(name))?.value ?? null,
      answer: body ? Buffer.from(body.body, body.base64Encoded ? 'base64' : 'utf8').toString('utf8').slice(0, 50_000) : '',
    };
  };

  const paused = async (event) => {
    const { requestId, networkId, redirectedRequestId, request, resourceType } = event;
    const go = () => page.call('Fetch.continueRequest', { requestId });
    if (event.responseStatusCode !== undefined || event.responseErrorReason) {
      const write = writes.findLast((item) => item.id === networkId);
      if (write) { write.ms = Date.now() - write.at; Object.assign(write, await answerOf(page, event)); }
      if (write?.cut && ![307, 308].includes(write.status)) return page.call('Fetch.failRequest', { requestId, errorReason: 'ConnectionReset' });
      return go();
    }
    // The page was the answer to a form. Back takes it from the memory of the browser, or shows a page of its own; a reload would send the form again.
    if (turning && resourceType === 'Document' && request.method !== 'GET') {
      if (turning !== 'reload') return go();
      asked = true;
      return page.call('Fetch.failRequest', { requestId, errorReason: 'Aborted' });
    }
    const kind = ownWrite(request, resourceType === 'Document');
    const { pathname, origin: site } = new URL(request.url);
    // Everything goes to one address with GraphQL. What it does is in its name.
    const called = /graphql/i.test(pathname) ? (request.postData?.match(/"operationName"\s*:\s*"(\w+)"/) ?? request.postData?.match(/\bmutation\s+(\w+)/))?.[1] : null;
    const key = `${kindOf(request.method, request.url)}${called ? ` ${called}` : ''}`;
    if (kind === 'own' && redirectedRequestId && writes.some((item) => item.id === networkId && item.sent)) return page.call('Fetch.continueRequest', { requestId, interceptResponse: true }); // 307: the same write at another address
    if (kind === 'other' && busyHands) count(setup.others, `${request.method} ${site}${pathname}`);
    // It writes although nobody has done anything yet, or for three seconds: a visit that is counted, a sign of life.
    if (kind === 'own' && first && !busyHands && Date.now() - lastHands > 3000 && !writes.some((item) => item.key === key)) setup.background.add(key);
    if (kind !== 'own' || setup.background.has(key) || byId.get(networkId)?.clock) return mode === 'offline' ? page.call('Fetch.failRequest', { requestId, errorReason: 'InternetDisconnected' }) : go();
    const type = Object.entries(request.headers).find(([name]) => /^content-type$/i.test(name))?.[1];
    const write = { id: networkId, paused: requestId, method: request.method, url: request.url, path: `${pathname}${called ? ` ${called}` : ''}`, key, body: request.postData ?? '', type, form: resourceType === 'Document', unread: (!!request.hasPostData && !request.postData) || /;\s*filename="[^"]/.test(request.postData ?? ''), at: Date.now(), sent: false, status: null, dialogs: page.dialogs.length };
    writes.push(write);
    // A page whose form is on its way answers no questions any more, so nobody may wait for it.
    if (mode === 'hold' || (mode === 'keep' && write.form)) { held.push(write); return null; }
    if (mode === 'keep') { write.kept = true; return null; }
    if (mode === 'offline') return page.call('Fetch.failRequest', { requestId, errorReason: 'InternetDisconnected' });
    if (mode === 'error') {
      write.status = 500;
      const origin = Object.entries(request.headers).find(([name]) => /^origin$/i.test(name))?.[1];
      return page.call('Fetch.fulfillRequest', {
        requestId, responseCode: 500,
        responseHeaders: [{ name: 'content-type', value: write.form ? 'text/html' : 'application/json' }, ...(origin ? [{ name: 'access-control-allow-origin', value: origin }, { name: 'access-control-allow-credentials', value: 'true' }] : [])],
        body: Buffer.from(write.form ? '<!doctype html><title>500</title><h1>500</h1><p>This page comes from flow-walk.mjs in the place of the server\'s own error page.</p>' : '{"statusCode":500,"error":"Internal Server Error"}').toString('base64'),
      });
    }
    if (mode === 'lose' && (!losing || key === losing)) { write.cut = true; mode = 'go'; }
    return send(write);
  };

  /** Asks the page something; a page that is just going away is asked again when the next one stands. */
  const ask = async (fn, ...args) => {
    for (let tries = 0; ; tries += 1) {
      try { return await page.evaluate(fn, ...args); } catch (error) {
        if (tries > 25 || !GONE.test(error.message)) throw error;
        await sleep(80);
      }
    }
  };
  const inPage = (name, ...args) => ask((method, list) => window.__flow?.[method](...list) ?? null, name, args);
  const known = (value) => JSON.parse(JSON.stringify(value).replaceAll(number, '{n}'));

  /** The requests that are still worth waiting for. */
  const waiting = () => requests.filter((item) => {
    if (item.done || setup.endless.has(item.key)) return false;
    const write = writes.find(({ id }) => id === item.id);
    if (write?.kept) return false;
    // A stream or a long question never ends: it is waited for once. A write is worth any patience.
    if (!write && item.type !== 'Document' && Date.now() - item.at > PATIENCE.data) { setup.endless.add(item.key); return false; }
    return true;
  });

  /**
   * Does something and waits until what follows stands: no page on its way, every request answered, `quiet` ms of rest on
   * the line and in the page, letters loaded and moves at their end. Returns 'held' as soon as a write waits for release().
   */
  const act = async (what, { quiet: calm = visitor.pace, hands = true } = {}) => {
    const from = Date.now();
    last = from;
    busyHands = hands;
    try {
      await what().catch((error) => { if (!GONE.test(error.message)) throw error; });
      for (let rested = null; Date.now() - from < PATIENCE.page;) {
        await sleep(15);
        if (held.length) { if (Date.now() - held.at(-1).at > 150) return 'held'; continue; }
        if (moving || Date.now() - last < calm || waiting().length) continue;
        if (rested === last) break; // the page has come to rest, and asked for nothing more meanwhile
        rested = last;
        await inPage('calm', Math.min(calm, 150));
      }
      if (opened) { // a second window: go on there, as people do
        const url = opened;
        opened = null;
        visitor.windows.push(url);
        if (/^https?:/.test(url)) return await act(() => page.call('Page.navigate', { url }), { quiet: calm });
      }
      return 'calm';
    } finally {
      busyHands = false;
      if (hands) lastHands = Date.now();
    }
  };

  const place = async () => {
    const { heading, url } = await visitor.look();
    return `${heading ? `"${heading}", ` : ''}${pathOf(url)}`;
  };

  const visitor = {
    number, requests, writes, held, told, files, windows: [], keyboard, act, ask, known,
    patience: PATIENCE.control,
    pace: quiet, // ms of rest after everything that is done
    get page() { return page; },
    set hands(value) { busyHands = value; },
    async setMode(next, key = null) {
      if ((mode === 'offline') !== (next === 'offline')) await page.call('Network.emulateNetworkConditions', { offline: next === 'offline', latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      mode = next;
      losing = key;
    },
    /** Sends what was held, one after the other with `gap` ms between them. */
    release: async (gap = 0) => { for (const [i, write] of held.splice(0).entries()) { if (i && gap) await sleep(gap); await send(write).catch(() => { write.lost = true; }); } },
    pause: (ms) => inPage('pause', ms),
    stored: async () => await inPage('stored') ?? { text: '', base: false },
    /**
     * A second window of the same visitor that sends a form once more, as the second of two presses does. The browser drops
     * the answer to the first of two forms, so this is the only way to see both, and the second is what people see then.
     */
    async twin() {
      const from = here;
      const other = await browser.newPage({ context, width: view.width, height: view.height, scale: view.scale, mobile: view.touch, lang: setup.lang, reducedMotion: true });
      // An empty page at the address of the form: the server is not asked for it.
      let answer = null;
      let sent = null;
      other.on('Fetch.requestPaused', async (event) => {
        if (sent && event.request.method === sent) answer ??= await answerOf(other, event);
        await (sent ? other.call('Fetch.continueRequest', { requestId: event.requestId }) : other.call('Fetch.fulfillRequest', { requestId: event.requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'text/html; charset=utf-8' }], body: '' })).catch(() => {});
      });
      await other.call('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
      await other.goto(from, { settle: 0 });
      return {
        page: other, ask: other.evaluate, picture: (file) => other.screenshot({ path: file }), close: other.close,
        /** The answer of the server, or null when this form cannot be made again. */
        async send({ method, url, type, body }) {
          sent = method;
          await other.call('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Response' }] });
          const made = await other.evaluate(async (to, text, as) => {
            const data = await new Response(text, { headers: { 'content-type': as } }).formData().catch(() => null);
            if (!data) return false;
            const form = Object.assign(document.createElement('form'), { method: 'post', action: to, enctype: as.split(';')[0], acceptCharset: 'utf-8' });
            for (const [name, value] of data) form.append(Object.assign(document.createElement('input'), typeof value === 'string' ? { type: 'hidden', name, value } : { type: 'file', name }));
            document.documentElement.append(form);
            window.__again = () => HTMLFormElement.prototype.submit.call(form);
            return true;
          }, url, body, type ?? 'application/x-www-form-urlencoded');
          if (!made) return null;
          count(setup.sent, `${method} ${new URL(url).pathname}`);
          await other.act(() => other.evaluate(() => { window.__again(); }));
          return answer;
        },
      };
    },

    bars: async () => await inPage('bars') ?? [],

    /**
     * The page as somebody meets it who opens its address: another window of the same person. Nothing is written from it,
     * except what tells the page again who that is. Returns { page, look, bars, close }; `look` also knows the status.
     */
    async afresh() {
      const other = await browser.newPage({ context, width: view.width, height: view.height, scale: view.scale, mobile: view.touch && !keyboard, lang: setup.lang, reducedMotion: true });
      let status = null;
      other.on('Network.responseReceived', ({ type, response }) => { if (type === 'Document') status = response.status; });
      other.on('Fetch.requestPaused', ({ requestId, request, resourceType }) => {
        const writes = ownWrite(request, resourceType === 'Document');
        const goes = !writes || KNOWS.test(new URL(request.url).pathname) || setup.background.has(kindOf(request.method, request.url));
        if (writes && goes) count(writes === 'own' ? setup.sent : setup.others, `${request.method} ${writes === 'own' ? '' : new URL(request.url).origin}${new URL(request.url).pathname}`);
        other.call(...(goes ? ['Fetch.continueRequest', { requestId }] : ['Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }])).catch(() => {});
      });
      await Promise.all([
        other.addInitScript(install), other.call('Network.setBypassServiceWorker', { bypass: true }),
        other.call('Fetch.enable', { patterns: ['XHR', 'Fetch', 'Document'].map((resourceType) => ({ urlPattern: '*', resourceType, requestStage: 'Request' })) }),
      ]);
      await other.goto(here, { limit: PATIENCE.wait }).catch((error) => { if (!(error instanceof UserError)) throw error; }); // the page of the browser itself says why
      const askOther = (name) => other.evaluate((method) => window.__flow?.[method]() ?? null, name).catch((error) => { if (!GONE.test(error.message)) throw error; return null; });
      return {
        page: other, close: other.close,
        look: async () => ({ status, ...known(await askOther('look') ?? { url: 'chrome-error:', heading: '', title: '', lines: [], fields: [] }) }),
        bars: async () => await askOther('bars') ?? [],
      };
    },

    async open(url) {
      let failed;
      await act(async () => { failed = (await page.call('Page.navigate', { url }, PATIENCE.page)).errorText; }, { hands: false });
      if (failed && !/ERR_ABORTED/.test(failed)) throw new UserError(`Could not open ${url}: ${failed}`);
      if (seed) { await page.call('Page.removeScriptToEvaluateOnNewDocument', { identifier: seed }).catch(() => {}); seed = null; }
    },

    /** 'back', 'forward' and 'reload' of the browser. False when the browser would ask first whether a form shall be sent again: then the page stays. */
    async turn(how) {
      turning = how;
      asked = false;
      await page.refuse();
      try { await act(() => (how === 'reload' ? page.call('Page.reload') : ask((steps) => { history.go(steps); }, how === 'back' ? -1 : 1))); } finally { turning = null; }
      return !asked;
    },

    async look() {
      const seen = await ask(() => (window.__flow ? window.__flow.look() : null));
      return known(seen ?? { url: await ask(() => location.href), title: '', heading: '', dialog: null, y: 0, room: 0, height: view.height, lines: [], aloud: [], fields: [], chosen: [], busy: [], invalid: [], programs: [], focus: null, pressed: null });
    },

    /** The control that goes by these words. Waits a little for it, and tells what is there instead. */
    async find(words, where = []) {
      const from = Date.now();
      for (;;) {
        const found = await inPage('find', words, where);
        if (found && !found.missing && !found.off && (!found.onlyText || Date.now() - from > 900)) return found;
        if (Date.now() - from > visitor.patience) {
          if (found?.off) {
            const wants = await inPage('wants');
            throw new Stop('off', `"${found.name}" is switched off${wants?.length ? `: the form still wants ${quoted(wants)}` : ''}`);
          }
          const [offers, frames] = [await inPage('offers') ?? [], await inPage('frames') ?? []];
          if (found?.belongs) throw new Stop('missing', `"${found.missing}" has no "${words}": the nearest one belongs to "${found.belongs}"`);
          throw new Stop('missing', `${found?.missing ? `"${found.missing}" stands nowhere here, so "${words}" cannot be looked for beside it` : `no control "${words}" on ${await place()}`}. ${offers.length ? `There is ${quoted(offers)}` : 'There is nothing else that can be pressed'}${frames.length ? `. The page holds a frame (${quoted(frames)}), and this script does not look into frames` : ''}`);
        }
        await sleep(100);
      }
    },

    /** Brings the control that was found into the window and says where to press. */
    async spot(found) {
      let spot = await inPage('spot');
      if (spot?.coveredBy && await inPage('leave')) { await act(async () => {}, { quiet: 250 }); spot = await inPage('spot'); }
      if (!spot) throw new Stop('missing', `"${found.name}" went away before it could be pressed`);
      if (spot.coveredBy) throw Object.assign(new Stop('covered', `"${found.name}" lies under "${spot.coveredBy}": the ${view.touch ? 'finger' : 'mouse'} lands on that`), { exits: [...new Set(spot.exits)] });
      return spot;
    },

    press: ({ x, y }) => page.click(x, y, { touch: view.touch && !keyboard }),

    /**
     * Goes to the control that was found with Tab and Shift+Tab, and with the arrows inside a group.
     * Returns { tabs }, with `lost` when a whole round did not lead there.
     */
    async reach() {
      let round = null;
      let nowhere = 0;
      let before = null;
      const met = new Set();
      for (let tabs = 0, arrows = 0; ;) {
        const now = await inPage('focused');
        if (!now || now.on) return { tabs };
        if (now.nowhere && (nowhere += 1) > 2) return { tabs, lost: true };
        if (tabs > 150) return { tabs, lost: true };
        if (now.arrows && arrows < 40) { arrows += 1; await page.press(arrows % 20 === 0 ? 'ArrowRight' : 'ArrowDown'); continue; }
        // Past it without a stop: once round the whole page, then it is certain.
        if (!round && before && before.after !== undefined && now.after !== undefined && before.after !== now.after) round = now.at;
        else if (round && now.at === round && met.size > 1) return { tabs, lost: true };
        if (round && now.at) met.add(now.at);
        before = now;
        await page.press(round || now.nowhere || now.after ? 'Tab' : 'Shift+Tab');
        tabs += 1;
      }
    },

    /** Puts something into a field, the way it is done by hand. Returns what it cost and what was noticed. `press` as in make(). */
    async fill(words, given, where, press = (target, go) => act(go, { quiet: 60 })) {
      const value = typeof given === 'number' ? String(given) : typeof given === 'string' ? given.replaceAll('{n}', number) : given;
      const result = { field: words, value: typeof given === 'boolean' ? given : String(given), presses: 0, characters: 0, scrolls: 0, out: 0, tabs: 0 };
      let found;
      for (const end = Date.now() + visitor.patience; ;) {
        found = await inPage('findField', words, value, where);
        if ((found && !found.off && !found.belongs) || Date.now() > end) break;
        await sleep(100);
      }
      if (found?.belongs) throw new Stop('missing', `"${found.missing}" has no field "${words}": the nearest one belongs to "${found.belongs}"`);
      if (!found) throw new Stop('missing', `no field "${words}" on ${await place()}. There is ${quoted(await inPage('asks') ?? []) || 'no field at all'}`);
      if (found.options) throw new Stop('missing', `"${words}" has no "${value}". There is ${quoted(found.options)}`);
      if (found.off) throw new Stop('off', `the field "${found.name}" is switched off`);
      Object.assign(result, { field: found.words, found, kind: found.kind });
      const choice = /^(checkbox|radio|switch)$/.test(found.role ?? '') || /^(checkbox|radio)$/.test(found.kind);
      const go = async (hook = (target, what) => act(what, { quiet: 60 })) => {
        if (keyboard) { const way = await visitor.reach(); result.tabs += way.tabs; if (way.lost) { result.unreached = await inPage('keyless'); await ask(() => window.__flow.focusHere()); } return; }
        const spot = await visitor.spot(found);
        if (spot.scrolled) { result.scrolls += 1; result.out = spot.out; }
        await hook({ ...found, spot }, () => visitor.press(spot));
      };
      if (choice) {
        const wanted = found.choose || (value !== false && value !== 'false');
        result.value = wanted;
        if (found.on === wanted) return result;
        await go(press);
        if (keyboard && (await inPage('findField', words, value, where))?.on !== wanted) await act(() => page.press('Space'), { quiet: 60 });
        result.presses += 1;
        return result;
      }
      if (found.kind === 'file') {
        const { result: node } = await page.call('Runtime.evaluate', { expression: 'window.__flow.node()' });
        await act(() => page.call('DOM.setFileInputFiles', { objectId: node.objectId, files: [value] }), { quiet: 150 });
        return Object.assign(result, { presses: 2, set: 'file', value: path.basename(value) });
      }
      if (SET_DIRECTLY.includes(found.kind)) { // a wheel or a list of the system: chosen, not typed
        if (keyboard) await go(); else { const spot = await visitor.spot(found); if (spot.scrolled) { result.scrolls += 1; result.out = spot.out; } }
        const set = await ask((text) => window.__flow.set(text), value);
        if (set.options) throw new Stop('missing', `"${found.name}" has no "${value}". There is ${quoted(set.options)}`);
        if (set.refused) throw new UserError(`"${found.name}" is a ${found.kind} field and does not take "${value}". It wants the form ${FORMAT[found.kind]}.`);
        await act(async () => {}, { quiet: 60 });
        return Object.assign(result, { presses: 2, set: found.kind.startsWith('select') ? 'list' : 'picker', value: set.value });
      }
      await go();
      result.presses += 1;
      if (/^(combobox|listbox)$/.test(found.role ?? '') && !['input', 'textarea'].includes(found.tag)) { // a list that the page draws itself
        if (keyboard) await act(() => page.press('Enter'), { quiet: 60 });
        const option = await visitor.find(value);
        if (keyboard) { const way = await visitor.reach(); if (way.lost) result.unreached = { ...await inPage('keyless'), entry: option.name }; await act(() => page.press('Enter'), { quiet: 60 }); } else { const spot = await visitor.spot(option); await act(() => visitor.press(spot), { quiet: 60 }); }
        return Object.assign(result, { presses: 2, set: 'own' });
      }
      await inPage('mark');
      if (value === '') await inPage('empty');
      else if (found.single && value.length > 1) for (const letter of value) { await page.type(letter); await sleep(25); }
      else await act(() => page.type(value), { quiet: 60 });
      result.characters = value.length;
      if (found.password) { result.value = '•'.repeat(8); result.secret = true; }
      const letters = (text) => String(text ?? '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
      const kept = letters(await inPage('value'));
      if (!found.single && kept.length < letters(value).length * 0.8) result.cut = kept ? `keeps only ${kept.length} of ${letters(value).length} characters` : 'stays empty';
      return result;
    },

    /** Waits until all these words stand there, or none of them. Returns the ones for which that did not happen. */
    async words(list, { gone = false, patience = PATIENCE.words } = {}) {
      const plain = list.map((phrase) => phrase.replaceAll('{n}', number));
      for (const end = Date.now() + patience; ;) {
        const places = await inPage('where', plain) ?? plain.map(() => null);
        const open = list.filter((_, i) => !!places[i] === gone);
        if (!open.length || Date.now() > end) return { open, places };
        await sleep(120);
      }
    },

    /** The picture of what a person sees now: written to `file`, or a quick one for comparing. */
    picture: (file) => page.screenshot(file ? { path: file } : { rough: true }),

    async close() {
      await page?.close();
      await browser.closeContext(context);
    },
  };

  try {
    // A file that comes is noted, not kept.
    await browser.call('Browser.setDownloadBehavior', { behavior: 'deny', browserContextId: context, eventsEnabled: true }).catch(() => {});
    if (setup.profile?.cookies.length) await browser.call('Storage.setCookies', { cookies: setup.profile.cookies, browserContextId: context });
    page = await browser.newPage({ context, width: view.width, height: view.height, scale: view.scale, mobile: view.touch && !keyboard, lang: setup.lang, reducedMotion: true, cookies: cookiesFor(setup.cookies, setup.start) });
    const main = (await page.call('Page.getFrameTree')).frameTree.frame.id;
    page.on('Page.frameStartedLoading', ({ frameId }) => { if (frameId === main) { moving = true; last = Date.now(); } });
    page.on('Page.frameStoppedLoading', ({ frameId }) => { if (frameId === main) { moving = false; last = Date.now(); } });
    // What the last page still waited for has gone with it, also when it was held back and no event says so.
    page.on('Page.frameNavigated', ({ frame }) => {
      if (frame.id !== main) return;
      here = frame.url;
      for (const item of requests) if (item.loader !== frame.loaderId) item.done = true;
    });
    page.on('Page.navigatedWithinDocument', ({ frameId, url }) => { if (frameId === main) here = url; });
    page.on('Page.windowOpen', ({ url }) => { opened = url; });
    page.on('Page.downloadWillBegin', ({ suggestedFilename }) => { files.push(suggestedFilename); });
    page.on('Network.requestWillBeSent', ({ requestId, loaderId, type, request, redirectResponse, initiator }) => {
      if (['EventSource', 'WebSocket', 'Ping', 'Preflight'].includes(type) || !/^https?:/.test(request.url)) return;
      last = Date.now();
      const before = byId.get(requestId);
      if (before && redirectResponse) Object.assign(before, { done: true, status: redirectResponse.status, ms: last - before.at });
      let clock = false; // a sign of life that the page sends every so many seconds
      for (let stack = initiator?.stack; stack; stack = stack.parent) clock ||= stack.description === 'setInterval';
      const item = { id: requestId, loader: loaderId, clock, method: request.method, url: request.url, key: kindOf(request.method, request.url), type, at: last, done: false, status: null, ms: null, failed: null };
      byId.set(requestId, item);
      requests.push(item);
    });
    page.on('Network.responseReceived', ({ requestId, response }) => {
      const item = byId.get(requestId);
      if (item) Object.assign(item, { status: response.status, ms: Date.now() - item.at, ...(/event-stream/.test(response.mimeType) ? { done: true } : {}) });
    });
    page.on('Network.loadingFinished', ({ requestId }) => { const item = byId.get(requestId); if (item) { item.done = true; last = Date.now(); } });
    page.on('Network.loadingFailed', ({ requestId, errorText, canceled }) => {
      const item = byId.get(requestId);
      if (item) { Object.assign(item, { done: true, failed: canceled ? null : errorText, cancelled: canceled }); last = Date.now(); }
      const write = writes.findLast((one) => one.id === requestId);
      if (write && canceled) { write.cancelled = true; const i = held.indexOf(write); if (i >= 0) { held.splice(i, 1); write.lost = true; } }
    });
    page.on('Runtime.bindingCalled', ({ name, payload }) => { if (name === '__flowTell') told.push(known(JSON.parse(payload))); });
    page.on('Fetch.requestPaused', (event) => { paused(event).catch(() => {}); });
    await Promise.all([
      page.call('Runtime.addBinding', { name: '__flowTell' }),
      page.call('Runtime.setAsyncCallStackDepth', { maxDepth: 16 }).catch(() => {}), // else no request says that a clock sent it
      page.addInitScript(install),
      // A service worker would answer in the place of the server, and out of sight.
      page.call('Network.setBypassServiceWorker', { bypass: true }),
      page.call('Fetch.enable', { patterns: ['XHR', 'Fetch', 'Document'].map((resourceType) => ({ urlPattern: '*', resourceType, requestStage: 'Request' })) }),
    ]);
    if (setup.profile?.storage.length) {
      const { origin, storage } = setup.profile;
      seed = (await page.addInitScript(`if (location.origin === ${JSON.stringify(origin)}) for (const [key, value] of ${JSON.stringify(storage)}) if (localStorage.getItem(key) === null) localStorage.setItem(key, value);`)).identifier;
    }
    return visitor;
  } catch (error) {
    await visitor.close().catch(() => {});
    throw error;
  }
}

// ------------------------------------------------------------------------------------------------ two looks compared

/** The colours of a PNG as Chrome writes it: 8 bits, not interlaced. */
function pixels(png) {
  const [width, height, step] = [png.readUInt32BE(16), png.readUInt32BE(20), png[25] === 6 ? 4 : 3];
  const parts = [];
  for (let at = 8; at < png.length;) { const size = png.readUInt32BE(at); if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + size)); at += size + 12; }
  const raw = zlib.inflateSync(Buffer.concat(parts));
  const line = width * step;
  const out = Buffer.alloc(line * height);
  for (let y = 0; y < height; y += 1) {
    const [filter, from, to] = [raw[y * (line + 1)], y * (line + 1) + 1, y * line];
    for (let i = 0; i < line; i += 1) {
      const left = i >= step ? out[to + i - step] : 0;
      const up = y ? out[to + i - line] : 0;
      let guess = 0;
      if (filter === 1) guess = left; else if (filter === 2) guess = up; else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) { const corner = y && i >= step ? out[to + i - line - step] : 0; const [a, b, c] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)]; guess = a <= b && a <= c ? left : b <= c ? up : corner; }
      out[to + i] = raw[from + i] + guess;
    }
  }
  return { width, height, step, out };
}

/** How many CSS px look different in two pictures of the same window, leaving out boxes [x, y, width, height]. */
export function difference(before, after, scale, skip = []) {
  if (before.equals(after)) return 0;
  const [a, b] = [pixels(before), pixels(after)];
  if (a.width !== b.width || a.height !== b.height) return Infinity;
  let count = 0;
  for (let y = 0; y < a.height; y += scale) {
    for (let x = 0; x < a.width; x += scale) {
      const at = (y * a.width + x) * a.step;
      if (Math.abs(a.out[at] - b.out[at]) + Math.abs(a.out[at + 1] - b.out[at + 1]) + Math.abs(a.out[at + 2] - b.out[at + 2]) < 24) continue;
      if (!skip.some(([left, top, width, height]) => x / scale >= left && x / scale <= left + width && y / scale >= top && y / scale <= top + height)) count += 1;
    }
  }
  return count;
}

// ------------------------------------------------------------------------------------------------ how a run begins

const VIEWS = { phone: { width: 390, height: 844, scale: 2, touch: true }, desktop: { width: 1280, height: 800, scale: 1, touch: false } };
/** "phone", "desktop" or a size, as the numbers of a window. */
export function viewOf(text) {
  const [, width, height] = text.match(/^(\d{3,4})x(\d{3,4})$/) ?? [];
  if (!VIEWS[text] && !width) throw new UserError(`--view takes phone, desktop or a size such as 768x1024, not "${text}".`);
  const view = VIEWS[text] ?? { width: Number(width), height: Number(height), scale: width < 900 ? 2 : 1, touch: width < 900 };
  return { ...view, label: `${VIEWS[text] ? `${text} ` : ''}${view.width} × ${view.height}`, short: VIEWS[text] ? text : `${width}x${height}` };
}

/** Cookies and storage of a profile that is signed in, for the windows of this run. Stops when the site keeps its session somewhere else. */
export async function carry(browser, setup, folder) {
  const { origin } = new URL(setup.start);
  const { cookies } = await browser.call('Storage.getCookies');
  const page = await browser.newPage({ width: setup.view.width, height: setup.view.height, mobile: setup.view.touch, lang: setup.lang });
  const signs = () => ({ path: location.pathname, words: document.body.innerText.replace(/\s+/g, ' ').trim().toLowerCase() });
  let there;
  try {
    await page.goto(setup.start);
    there = await page.evaluate(signs);
    const [storage, short] = await page.evaluate(() => [Object.entries(localStorage), sessionStorage.length]);
    setup.profile = { origin, storage, short, cookies: cookies.map(({ size, session, ...cookie }) => ({ ...cookie, ...(session ? { expires: undefined } : {}) })) };
  } finally { await page.close(); }
  const visitor = await newVisitor(browser, setup);
  try {
    await visitor.open(setup.start);
    const here = await visitor.ask(signs);
    const [a, b] = [there, here].map(({ words }) => new Set(words.split(' ')));
    if (there.path !== here.path || [...a].filter((word) => b.has(word)).length < a.size * 0.7) throw new UserError(`The session of ${folder} does not live in the cookies and the local storage of ${origin}, so the fresh windows of this script are not signed in (they came to ${here.path}, the profile to ${there.path}). Let the flow begin with the steps that sign in.`);
  } finally { await visitor.close(); }
}
