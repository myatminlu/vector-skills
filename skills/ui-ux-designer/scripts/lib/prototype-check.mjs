/**
 * Looks at every screen of a prototype in every state and view, walks its flows, and writes pictures and check.md.
 * Used by prototype.mjs. What it measures comes from measure.mjs, how it walks from walk.mjs.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { launch, sleep, toUrl, UserError } from './browser.mjs';
import { fontsUsed, HABITS, LAST_RESORT, LOWEST_LINE, measure, prepare, tallScript, textContrast, unnamed } from './measure.mjs';
import { nativeSigns } from './native.mjs';
import { drawSheets } from './sheet.mjs';
import { walk } from './walk.mjs';

const MUST = ['link', 'flow-broken', 'covered', 'no-dialog', 'back', 'dead-end', 'form-silent', 'keyboard', 'contrast', 'sideways-scroll', 'text-over-text', 'no-name', 'no-label', 'error', 'target-too-small', 'cut-text', 'lines-touch'];
const MEANING = {
  link: 'Links to a screen or state that does not exist',
  'flow-broken': 'The flow stops here',
  covered: 'Something lies over a control of the flow',
  'no-dialog': 'A state whose dialog does not open',
  back: 'The back button leads into something that is over',
  'dead-end': 'Nothing leads on from here, and nothing leads back',
  'form-silent': 'A form that takes wrong input, or refuses it without a word',
  keyboard: 'The flow cannot be done with the keyboard',
  'form-no-button': 'Forms without a button that sends them',
  'focus-lost': 'Keyboard and screen reader do not arrive on the next screen',
  escape: 'Dialogs that Escape does not close',
  'over-budget': 'Flows that take more than was agreed',
  unreachable: 'No link and no flow leads here',
  'no-action': 'Buttons that do nothing in the prototype',
  error: 'Errors of the page',
  contrast: 'Text that is hard to read',
  'contrast-uneven': 'Text on an uneven background: look at it',
  'sideways-scroll': 'The page is wider than the window',
  'large-text': 'With text at 200 % the page is wider than the window',
  'text-over-text': 'Texts drawn over each other',
  'cut-text': 'Text that is cut off',
  'lines-touch': 'Lines whose stacked marks run into each other: raise the line height',
  'low-lines': 'Line height too small for this script as soon as the text wraps',
  'split-phrase': 'A line ends inside a phrase (| marks the place)',
  'target-too-small': 'Targets under 24 px that crowd each other',
  'target-small-for-touch': 'Touch targets under 44 px (Android: 48)',
  'no-name': 'Controls without a name for screen readers',
  'no-label': 'Fields without a label',
  native: 'Not the way iPhone or Android does it',
  habit: 'Looks that make a design seem machine-made: keep one only if you can say what it is for (visual-direction.md, section 8)',
  words: 'Placeholder text',
  'no-font': 'This machine has no font for these letters, so the pictures show a stand-in: load one with fonts.mjs',
  translation: 'Words without a translation (the first language is shown)',
  'no-key': 'Words of the interface that stay the same in every language',
};
const PLACEHOLDER = /lorem ipsum|\btodo\b|\btbd\b|placeholder|john doe|jane doe|example\.com|\bfoo\b|\bxxx+\b|untitled|your (text|title|heading) here|item \d+$|^(title|heading|subtitle|label|button|description)$/i;
const show = (file) => path.relative(process.cwd(), file) || '.';

/** Runs inside the page: where every control leads, for each screen and state. */
function readLinks() {
  const { screens, parse, config } = window.prototype;
  const targetsOf = (el) => [el.getAttribute('href')?.startsWith('#/') && el.getAttribute('href'), el.dataset.go, el.dataset.after?.trim().split(/\s+/)[1], el.dataset.back].filter(Boolean);
  const inState = (el, state) => { for (let node = el; node; node = node.parentElement) if (node.dataset?.when && !node.dataset.when.split(/[\s,]+/).includes(state)) return false; return true; };
  const known = (target) => { if (target === 'back') return true; const { screen, state } = parse(target); const hit = screens.find((item) => item.name === screen); return !!hit && (!state || hit.states.includes(state)); };
  const places = [];
  for (const { name, states } of screens) {
    const root = document.querySelector(`[data-screen="${name}"]`);
    for (const state of states) {
      const links = [...root.querySelectorAll('a[href^="#/"],[data-go],[data-after],dialog[data-when]')].filter((el) => inState(el, state));
      const targets = links.flatMap((el) => targetsOf(el).map((target) => ({ target, words: (el.innerText || el.textContent || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 40) })));
      // A dialog can be closed, which leads back to its screen.
      const dialog = links.some((el) => el.localName === 'dialog');
      if (dialog) targets.push({ target: `#/${name}`, words: 'close' });
      const idle = [...root.querySelectorAll('button:not([data-go]):not([popovertarget]):not([command])')].filter((el) => inState(el, state) && !el.onclick && !(el.form && (el.type === 'reset' || el.form.dataset.go || el.form.method === 'dialog')) && !el.closest('details,dialog form[method=dialog]'));
      // What is still loading leads on by itself.
      const busy = [...root.querySelectorAll('[aria-busy="true"]')].some((el) => inState(el, state));
      places.push({ screen: name, state, targets, dialog, busy, idle: idle.map((el) => (el.innerText || el.getAttribute('aria-label') || 'button').trim().slice(0, 40)) });
    }
  }
  const steps = config.flows.flatMap((flow) => flow.steps.map((step) => ({ flow: flow.name, target: [step].flat()[0] })));
  const scripts = [...document.scripts].filter((script) => (script.src ? !/\/(icons(-\w+)?|shell)\.js$/.test(script.src) : !script.type.includes('json') && script.textContent.trim()));
  const shell = [...document.scripts].find((script) => /\/shell\.js$/.test(script.src));
  return {
    places, ownScript: scripts.length > 0, late: scripts.some((script) => shell && shell.compareDocumentPosition(script) & Node.DOCUMENT_POSITION_FOLLOWING),
    broken: [...places.flatMap(({ screen, state, targets }) => targets.filter(({ target }) => !known(target)).map((link) => ({ screen, state, ...link }))), ...steps.filter(({ target }) => !known(target)).map(({ flow, target }) => ({ screen: `flow "${flow}"`, target, words: '' }))],
  };
}

/** Runs inside the page: words of controls and headings that carry no data-t. Titles and names out of the data are left alone. */
function readWords() {
  const screen = document.querySelector('[data-screen]:not([hidden])');
  const fixed = new Set();
  for (const el of screen.querySelectorAll('button,nav a,a.button,label,legend,th,option,summary,[role=tab],.hint,.error')) {
    if (!el.checkVisibility()) continue;
    for (const node of el.childNodes) if ((node.nodeType === 3 || node.localName === 'whole-text') && /\p{L}{2}/u.test(node.textContent) && !el.closest('[data-t]')) fixed.add(node.textContent.trim().slice(0, 40));
    for (const child of el.querySelectorAll('span,b,strong')) if (!child.childElementCount && /\p{L}{2}/u.test(child.textContent) && !child.closest('[data-t]')) fixed.add(child.textContent.trim().slice(0, 40));
  }
  for (const el of screen.querySelectorAll('[placeholder]:not([data-t-placeholder]),[aria-label]:not([data-t-aria-label])')) if (el.checkVisibility()) fixed.add((el.getAttribute('placeholder') ?? el.getAttribute('aria-label')).slice(0, 40));
  return { untranslated: [...window.prototype.missing], fixed: [...fixed] };
}

/** Runs inside the page: the fonts it loads, with whole addresses, so that sheets and captions are set in them too. */
function readFonts() {
  const rules = [...document.styleSheets].flatMap((sheet) => { try { return [...sheet.cssRules].filter((rule) => rule instanceof CSSFontFaceRule).map((rule) => ({ rule, base: sheet.href ?? document.baseURI })); } catch { return []; } });
  const families = [...new Set(rules.map(({ rule }) => rule.style.getPropertyValue('font-family')))];
  return { css: rules.map(({ rule, base }) => rule.cssText.replace(/url\("?([^")]+)"?\)/g, (all, address) => `url("${new URL(address, base).href}")`)).join('\n'), families };
}

/** The places of a prototype and what stands in its first JSON block. */
async function readPrototype(page, index) {
  const info = await page.evaluate(() => { const p = window.prototype; return p && { screens: p.screens, begin: p.begin, languages: p.languages, sizes: Object.fromEntries(p.config.platforms.map((name) => [name, p.sizeOf('phone', name)])), ...p.config }; });
  if (!info) throw new UserError(`${show(index)} did not start: ${page.problems[0]?.text ?? 'is shell.js still the last script in it?'}`);
  if (!info.screens.length) throw new UserError(`${show(index)} has no element with data-screen.`);
  return info;
}

const splitRoute = (route) => { const [, name, query] = route.match(/^#?\/?([^?]*)\??(.*)$/); return { name, state: new URLSearchParams(query).get('state') }; };

export async function openPrototype(folder, values) {
  const index = path.join(folder, 'index.html');
  if (!fs.existsSync(index)) throw new UserError(`No index.html in ${show(folder)}. Start one with: node prototype.mjs new ${show(folder)}`);
  const browser = await launch({ browser: values.browser });
  try {
    const url = (route) => `${toUrl(index)}?raw${route}`;
    const page = await browser.newPage({ width: 390, height: 844, mobile: true, scale: 1, reducedMotion: true });
    await page.goto(url('#/'), { settle: 100 });
    return { browser, page, url, index, info: await readPrototype(page, index) };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

/** Which views are photographed (`look`) and which are only measured for whether everything fits (`fit`). */
function viewsOf(info, values) {
  const [platform] = info.platforms;
  const native = platform !== 'web';
  const desk = info.device === 'desktop';
  const wide = values.wide ? [Number(values.wide), 800] : info.widths.desktop;
  if (!(wide[0] >= 240 && wide[0] <= 3840)) throw new UserError('--wide needs a number from 240 to 3840.');
  const base = { platform, theme: 'light', lang: info.languages[0], states: 'all', look: true };
  const phone = { ...base, name: 'phone', size: info.sizes[platform] };
  const window_ = { ...base, name: 'wide', size: wide };
  const main = desk ? window_ : info.device === 'tablet' ? { ...base, name: 'tablet', size: info.widths.tablet } : phone;
  const others = [
    ...info.platforms.slice(1).map((name) => ({ ...phone, name, platform: name, size: info.sizes[name] })),
    ...(desk ? [phone] : native ? [] : [window_]),
    ...Object.entries(info.widths).filter(([name]) => !['phone', 'desktop'].includes(name) && name !== main.name).map(([name, size]) => ({ ...base, name, size, states: 'first' })),
    ...(values.dark ? [{ ...main, name: 'dark', theme: 'dark' }] : []),
    ...info.languages.slice(1).map((lang) => ({ ...main, name: lang, lang })),
    { ...main, name: 'narrow', size: [320, 640], look: false },
    { ...main, name: 'large', look: false, css: 'html{font-size:200%!important}' },
  ];
  return [main, ...(values.fast ? [] : others)].map((view) => ({ ...view, touch: view.size[0] < 1000 }));
}
const TITLES = { phone: 'On a phone', dark: 'Dark', ios: 'iPhone', android: 'Android', web: 'Web' };
const WHERE = { narrow: '320 px wide', large: 'text at 200 %' };

export async function check(folder, values) {
  const out = path.resolve(values.out ?? path.join(folder, '..', 'review'));
  const { browser, page: first, url, info } = await openPrototype(folder, values);
  try {
    fs.mkdirSync(out, { recursive: true });
    const only = values.screens?.split(',').map((name) => name.trim());
    const unknown = only?.filter((name) => !info.screens.some((screen) => screen.name === name)) ?? [];
    if (unknown.length) throw new UserError(`No screen ${unknown.join(', ')}. There are: ${info.screens.map((screen) => screen.name).join(', ')}.`);
    const screens = info.screens.filter((screen) => !only || only.includes(screen.name));
    const signals = [];
    const add = (kind, place, what, detail = '') => signals.push({ kind, place, what, detail });
    const fonts = await first.evaluate(readFonts);
    const fontCss = `${fonts.css}\nbody{font-family:system-ui,${[...fonts.families, 'sans-serif'].join(',')}}`;

    // Structure: what leads where.
    const { places, broken, ownScript, late } = await first.evaluate(readLinks);
    if (late) add('error', 'index.html', 'your own script stands after shell.js', 'the board and the bundled file then run without it: put it before shell.js');
    for (const { screen, state, target, words } of broken) add('link', [screen, state].filter(Boolean).join(' '), words ? `"${words}"` : 'step', target);
    const reached = new Set();
    const visit = (route) => {
      const { name, state: asked } = splitRoute(route);
      const screen = info.screens.find((item) => item.name === name);
      if (!screen) return;
      const state = asked ?? screen.states[0];
      if (reached.has(`${name} ${state}`)) return;
      reached.add(`${name} ${state}`);
      for (const { target } of places.find((place) => place.screen === name && place.state === state)?.targets ?? []) if (target !== 'back') visit(target);
    };
    visit(info.begin);
    for (const flow of info.flows) for (const step of flow.steps) visit([step].flat()[0]);
    for (const { screen, state, targets, busy, idle } of places) {
      if (only && !only.includes(screen)) continue;
      const here = `${screen} ${state}`;
      if (!ownScript && !busy && !targets.some(({ target }) => target.replace(/^#\/?/, '') !== screen || state !== info.screens.find((item) => item.name === screen).states[0])) add('dead-end', here, 'no way on');
      // Loading, empty, error and offline come from the outside, so nothing in the prototype has to lead to them.
      if (!ownScript && !reached.has(here) && !/^(loading|empty|error|offline|slow|no-|not-|partial|full|long)/.test(state)) add('unreachable', here, 'open it by its address only');
      if (idle.length && !ownScript) add('no-action', here, idle.map((words) => `"${words}"`).join(', '));
    }

    const views = viewsOf(info, values);
    const [main] = views;
    const walked = walk(browser, { url, view: main, lang: main.lang, platform: main.platform === 'web' ? undefined : main.platform, screens, flows: only ? [] : info.flows.filter((flow) => !broken.some(({ screen }) => screen === `flow "${flow.name}"`)), dialogs: places.filter(({ screen, dialog }) => dialog && (!only || only.includes(screen))) });

    // Looks: every screen and state in every view.
    const jobs = views.flatMap((view) => screens.flatMap((screen) => (view.states === 'all' ? screen.states : screen.states.slice(0, 1)).map((state) => ({ view, screen, state, key: `${view.name}/${screen.name}-${state}` }))));
    const work = path.join(out, 'screens');
    fs.rmSync(work, { recursive: true, force: true });
    for (const view of views) if (view.look) fs.mkdirSync(path.join(work, view.name), { recursive: true });
    const missing = new Set();
    const unkeyed = new Map();
    const drawn = new Map();
    const long = [];
    const worker = async () => {
      const lens = await browser.newPage({ width: 100, height: 100 });
      let page;
      let open = null;
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const { view, screen, state, key } = job;
        const { touch } = view;
        const query = new URLSearchParams({ state, theme: view.theme, lang: view.lang, still: '1', ...(info.platforms.length > 1 ? { platform: view.platform } : {}) });
        const route = `#/${screen.name}?${query}`;
        if (open !== view) {
          await page?.close();
          page = await browser.newPage({ width: view.size[0], height: view.size[1], mobile: touch, scale: 1, reducedMotion: true });
          await page.goto(url(route), { settle: 100 });
          if (view.css) await page.addStyle(view.css);
          open = view;
        } else {
          await page.evaluate((next) => new Promise((resolve) => {
            document.addEventListener('screen', resolve, { once: true });
            setTimeout(resolve, 1000);
            window.prototype.go(next, { replace: true });
          }).then(() => true), route);
        }
        await prepare(page);
        await page.evaluate(() => document.fonts.ready.then(() => Promise.all([...document.images].filter((image) => !image.complete && image.offsetParent).map((image) => image.decode().catch(() => {})))));
        await sleep(30);
        const here = `${screen.name} ${state}`;
        const where = view === main ? '' : ` (${WHERE[view.name] ?? view.name})`;

        const { extra, culprits } = await measure(page, 'overflow');
        if (extra) add(view.name === 'large' ? 'large-text' : 'sideways-scroll', here, culprits.map((item) => `\`${item.selector}\``).slice(0, 3).join(', ') || 'page', `${extra} px too wide${where}`);
        for (const item of await measure(page, 'clipped')) if (!item.intended) add('cut-text', here, `"${item.text.slice(0, 40)}"`, `${item.how}, \`${item.selector}\`${where}`);
        if (view.look && view.platform !== 'web') for (const { what, detail } of await page.evaluate(nativeSigns)) add('native', here, what, `${detail}${where}`);
        const pile = (run) => { if (run.over) add('text-over-text', here, `"${run.text.slice(0, 40)}"`, `over "${run.over.text.slice(0, 40)}"${where}`); };
        if (!view.look) { (await measure(page, 'texts')).forEach(pile); page.problems.length = 0; continue; }

        await page.screenshot({ path: path.join(work, `${key}.jpg`), quality: 84 });
        if (view === main && state === screen.states[0]) {
          const height = await page.evaluate(() => document.scrollingElement.scrollHeight);
          if (height > view.size[1] * 1.15) {
            await page.setView({ height: Math.min(height, 6000) });
            await page.screenshot({ path: path.join(work, `${key}-long.jpg`), quality: 84 });
            await page.setView({ height: view.size[1] });
            long.push([`${key}-long`, screen.title]);
          }
        }
        for (const item of await measure(page, 'targets')) {
          if (item.disabled || item.native || item.inline) continue;
          const size = `${Math.round(item.width)} × ${Math.round(item.height)} px${where}`;
          if (item.under24 && item.crowdedBy) add('target-too-small', here, `"${item.text.slice(0, 40) || item.selector}"`, size);
          else if (touch && Math.min(item.width, item.height) < (view.platform === 'android' ? 47.5 : 43.5)) add('target-small-for-touch', here, `"${item.text.slice(0, 40) || item.selector}"`, size);
        }
        for (const run of await textContrast(page, lens)) {
          pile(run);
          if (run.overlap > 1) add('lines-touch', here, `"${run.text.slice(0, 40)}"`, `${Math.round(run.overlap)} px into the next line${where}`);
          else if (run.wraps && run.lineHeight / run.px < LOWEST_LINE[tallScript(run.text)]) add('low-lines', here, `"${run.text.slice(0, 40)}"`, `${(run.lineHeight / run.px).toFixed(2)} times the text size${where}`);
          if (run.disabled || run.ariaHidden || run.separator || !run.contrast) continue;
          const { ratio, worst, text, background } = run.contrast;
          const cut = (value) => (Math.floor(value * 100) / 100).toFixed(2);
          if (ratio < run.need) add('contrast', here, `"${run.text.slice(0, 40)}"`, `${cut(ratio)}:1, needs ${run.need}:1, ${text} on ${background}${where}`);
          else if (worst < run.need) add('contrast-uneven', here, `"${run.text.slice(0, 40)}"`, `${cut(worst)}:1 in the worst places${where}`);
          if (view === main && PLACEHOLDER.test(run.text)) add('words', here, `"${run.text.slice(0, 60)}"`);
        }
        if (view === main || view.lang !== main.lang) for (const { text } of await measure(page, 'splits')) add('split-phrase', here, `"${text}"`, where.trim());
        if (view === main) {
          for (const { habit } of await measure(page, 'habits')) add('habit', here, HABITS[habit]);
          for (const item of await unnamed(page)) add('no-name', here, `\`${item.selector}\``, item.role);
          for (const field of await measure(page, 'fields')) if (!field.label) add('no-label', here, `\`${field.selector}\``, field.placeholder ? `only the placeholder "${field.placeholder}"` : field.type);
        }
        if (info.languages.length > 1 && (view === main || view.lang !== main.lang)) {
          const { untranslated, fixed } = await page.evaluate(readWords);
          untranslated.forEach((words) => missing.add(words));
          unkeyed.set(`${view.lang}/${here}`, { here, lang: view.lang, fixed });
        }
        for (const { family, own, sample } of await fontsUsed(page)) {
          drawn.set(view.lang, (drawn.get(view.lang) ?? new Set()).add(own ? `${family} (loaded)` : family));
          if (LAST_RESORT.test(family)) add('no-font', view.lang, `"${sample}"`, `drawn with ${family}`);
        }
        for (const problem of page.problems.splice(0)) add('error', here, `${problem.kind}: ${problem.text}`, where);
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, worker));
    for (const key of missing) add('translation', key.split(': ')[0], key.split(': ')[1]);
    // A script of the prototype may write its words in the right language. What reads the same in both was forgotten.
    for (const { here, lang, fixed } of unkeyed.values()) {
      if (lang === info.languages[0]) continue;
      const before = unkeyed.get(`${info.languages[0]}/${here}`)?.fixed ?? [];
      for (const words of fixed) if (before.includes(words)) add('no-key', here, `"${words}"`, `the same in ${info.languages[0]} and ${lang}`);
    }
    const { flows, problems } = await walked;
    for (const { kind, place, what, detail } of problems) add(kind, place, what, detail);
    for (const { name, presses, seconds, budget = {} } of flows) {
      if (presses > (budget.presses ?? Infinity)) add('over-budget', name, `${presses} presses`, `${budget.presses} were agreed`);
      if (seconds > (budget.seconds ?? Infinity)) add('over-budget', name, `about ${seconds} s`, `${budget.seconds} s were agreed`);
    }

    // Pictures to look at.
    const tall = main.size[0] < main.size[1];
    const sheets = [];
    const draw = async (name, title, cells, columns, rows) => {
      const files = await drawSheets(browser, { folder: out, name, title, columns, rows, css: fontCss, cells: cells.map(([key, text, action]) => ({ image: path.join(work, `${key}.jpg`), text, note: action && `→ ${action}` })) });
      sheets.push(...files.map((file) => [file, title]));
    };
    const every = screens.flatMap((screen) => screen.states.map((state) => [screen, state]));
    await Promise.all([
      ...info.flows.map((flow, i) => draw(`flow-${i + 1}`, `${i + 1}. ${flow.name}`, flow.steps.map((step, k) => {
        const [route, action] = [step].flat();
        const { name, state } = splitRoute(route);
        const shown = state ?? info.screens.find((item) => item.name === name)?.states[0];
        return [`${main.name}/${name}-${shown}`, `${k + 1}. ${name}, ${shown}`, action];
      }).filter(([key]) => fs.existsSync(path.join(work, `${key}.jpg`))), tall ? 6 : 3, tall ? 1 : 2)),
      draw('states', 'Every screen in every state', every.map(([screen, state]) => [`${main.name}/${screen.name}-${state}`, `${screen.name}, ${state}`]), tall ? 6 : 3, tall ? 2 : 3),
      draw('long', 'Screens longer than the window, at full length', long, 6, 1),
      ...views.slice(1).filter((view) => view.look).map((view) => {
        const upright = view.size[0] < view.size[1];
        return draw(view.name, TITLES[view.name] ?? (view.lang === main.lang ? `In a window of ${view.size[0]} px` : `Language: ${view.lang}`), screens.map((screen) => [`${view.name}/${screen.name}-${screen.states[0]}`, screen.title]), upright ? 6 : 3, upright ? 2 : 3);
      }),
      ...(values.fast ? [] : [drawStyle(browser, folder, work, values.dark ? ['light', 'dark'] : ['light'], info.languages, fontCss).then((cells) => draw('style', 'Colours, type, spaces and corners', cells, 2))]),
    ]);
    const order = ['flow', 'states', 'long', ...views.map((view) => view.name), 'style'];
    sheets.sort(([a], [b]) => order.indexOf(a.replace(/(-\d+)*\.jpg$/, '')) - order.indexOf(b.replace(/(-\d+)*\.jpg$/, '')) || a.localeCompare(b, 'en', { numeric: true }));

    // The same thing in five states and two themes is one line.
    const groups = new Map();
    for (const { kind, place, what, detail } of signals) {
      const plain = [kind, what, detail.replace(/^\d+(\.\d+)?(:1| px (?:too wide|into))/, '').replace(/ \([\w %-]+\)$/, '')].join('|');
      const group = groups.get(plain) ?? { kind, what, detail, places: new Set(), key: createHash('sha1').update(plain).digest('hex').slice(0, 5) };
      group.places.add(place);
      groups.set(plain, group);
    }
    const decided = info.decided ?? {};
    const all = [...groups.values()];
    const list = all.filter((item) => MUST.includes(item.kind) || !(item.key in decided));
    const old = all.filter((item) => !list.includes(item));
    const line = (item) => `- ${item.what}${item.detail ? `: ${item.detail.trim()}` : ''} — ${[...item.places].slice(0, 6).join('; ')}${item.places.size > 6 ? ` and ${item.places.size - 6} more` : ''}`;
    const lines = ['# Check', '', `${screens.length} screens, ${every.length} states, ${info.flows.length} flows, views: ${views.map((view) => WHERE[view.name] ?? view.name).join(', ')}.`,
      `Fonts that were drawn: ${[...drawn].map(([lang, families]) => `${lang}: ${[...families].join(', ')}`).join(' · ')}. A font you named and do not see here was not there.`, '',
      'Look at every sheet before you read on. A script finds what can be measured; it does not see whether the screen is clear, whether the words are right or whether it looks like anything.', '', ...sheets.map(([file, title]) => `- [${file}](${file}): ${title}`), ''];
    if (flows.length) {
      lines.push('## The flows, walked', '', 'Every step was pressed and typed, then done again with Tab and Enter, then left with the back button.', '', '| Flow | Screens | Presses | Fields | Characters | Practised, about | Agreed |', '|---|---|---|---|---|---|---|',
        ...flows.map(({ name, screens: count, presses, fields, characters, seconds, budget = {} }) => `| ${name} | ${count} | ${presses} | ${fields} | ${characters} | ${seconds} s | ${[budget.presses && `${budget.presses} presses`, budget.seconds && `${budget.seconds} s`].filter(Boolean).join(', ') || '–'} |`), '',
        'The seconds are a model for somebody who knows the way: use them to compare two versions of a flow, not as a promise.', '');
    }
    for (const [kind, meaning] of Object.entries(MEANING)) {
      const items = list.filter((item) => item.kind === kind);
      if (!items.length) continue;
      const must = MUST.includes(kind);
      lines.push(`## ${meaning}${must ? '' : ' (decide)'}`, '', ...items.slice(0, 40).map((item) => `${line(item)}${must ? '' : ` [${item.key}]`}`), ...(items.length > 40 ? [`- … ${items.length - 40} more`] : []), '');
    }
    if (list.some((item) => !MUST.includes(item.kind))) lines.push('A point that is right as it is goes into the first JSON block of index.html with its reason, `"decided": { "' + list.find((item) => !MUST.includes(item.kind)).key + '": "because …" }`, and is not asked again.', '');
    if (old.length) lines.push('## Decided earlier', '', ...old.map((item) => `${line(item)}. ${decided[item.key]}`), '');
    lines.push('## States', '', '| Screen | States |', '|---|---|', ...info.screens.map((screen) => `| ${screen.title} (\`${screen.name}\`) | ${screen.states.join(', ')} |`), '', 'Does each screen that loads something have loading, empty and error? Does each action have its busy, done and failed?', '');
    fs.writeFileSync(path.join(out, 'check.md'), lines.join('\n'));
    const bad = list.filter((item) => MUST.includes(item.kind));
    const count = (items) => [...new Set(items.map((item) => item.kind))].map((kind) => `${kind} ${items.filter((item) => item.kind === kind).length}`).join(', ');
    console.log(`${every.length} states in ${views.length} views, ${flows.length} flows walked. Must be fixed: ${count(bad) || 'nothing found'}.${list.length > bad.length ? ` To decide: ${count(list.filter((item) => !MUST.includes(item.kind)))}.` : ''}`);
    for (const { name, presses, characters, seconds } of flows) console.log(`  ${name}: ${presses} presses, ${characters} characters, about ${seconds} s`);
    console.log(`→ ${show(path.join(out, 'check.md'))}, then look at ${sheets.map(([file]) => file).join(', ')}`);
    return bad.length ? 1 : 0;
  } finally {
    await browser.close();
  }
}

/** The design system in one picture for each theme, read out of tokens.css, so that it shows what the prototype really uses. */
async function drawStyle(browser, folder, work, themes, languages, fontCss) {
  const css = path.join(folder, 'tokens.css');
  if (!fs.existsSync(css)) return [];
  return Promise.all(themes.map(async (theme) => {
    const page = await browser.newPage({ width: 776, height: 900 });
    const file = path.join(work, `style-${theme}.html`);
    fs.writeFileSync(file, `<!doctype html><html data-theme="${theme}"><meta charset="utf-8"><title>Style</title><style>${fs.readFileSync(css, 'utf8')}</style><style>${fontCss}
      *{box-sizing:border-box;margin:0} body{width:776px;background:var(--color-bg);color:var(--color-text);padding:20px;font-family:var(--font-body);display:grid;gap:24px}
      .colours{display:grid;grid-template-columns:repeat(6,1fr);gap:10px} .colours div{height:48px;border-radius:8px;border:1px solid rgb(128 128 128/.35)} code{font:11px/1.35 ui-monospace,monospace;color:var(--color-text-muted);display:block;overflow-wrap:anywhere}
      .type{display:grid;gap:12px} .row{display:flex;gap:14px;align-items:flex-end;flex-wrap:wrap} .space{background:var(--color-accent);height:14px} .corner{width:64px;height:44px;border:2px solid var(--color-accent-text);border-right:0;border-bottom:0}</style>
      <div class="colours"></div><div class="type"></div><div class="row"></div><div class="row"></div>`);
    await page.goto(file, { settle: 0 });
    const height = await page.evaluate((codes) => {
      const words = { my: 'မြန်မာစာ နမူနာ စာကြောင်း', th: 'ตัวอย่างข้อความภาษาไทย', km: 'អត្ថបទគំរូជាភាសាខ្មែរ', lo: 'ຕົວຢ່າງຂໍ້ຄວາມ', hi: 'हिन्दी में नमूना पाठ', bn: 'বাংলায় নমুনা লেখা', ta: 'தமிழ் மாதிரி உரை', ar: 'نص تجريبي بالعربية', ur: 'اردو میں نمونہ متن', ja: '日本語の見本の文', zh: '中文示例文字', ko: '한국어 예시 문장', vi: 'Chữ mẫu tiếng Việt', ru: 'Пример русского текста' };
      const rules = [...document.styleSheets[0].cssRules];
      const names = [...new Set(rules.flatMap((rule) => [...(rule.style ?? [])]).filter((name) => name.startsWith('--')))];
      const classes = [...new Set(rules.map((rule) => rule.selectorText?.match(/^\.(text-[\w-]+)$/)?.[1]).filter(Boolean))];
      const value = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      const [colours, type, spaces, corners] = document.querySelectorAll('body > div');
      const fill = (box, prefix, draw) => names.filter((name) => name.startsWith(prefix)).forEach((name) => box.insertAdjacentHTML('beforeend', `<figure>${draw(name)}<code>${name.slice(prefix.length)}<br>${value(name)}</code></figure>`));
      fill(colours, '--color-', (name) => `<div style="background:var(${name})"></div>`);
      fill(spaces, '--space-', (name) => `<div class="space" style="width:var(${name})"></div>`);
      fill(corners, '--radius-', (name) => `<div class="corner" style="border-top-left-radius:var(${name})"></div>`);
      for (const name of classes) type.insertAdjacentHTML('beforeend', `<figure><code>${name.slice(5)}</code>${codes.map((code) => `<p class="${name}" lang="${code}">${words[code.slice(0, 2)] ?? 'The quick brown fox 0123'}</p>`).join('')}</figure>`);
      return document.fonts.ready.then(() => Math.ceil(document.body.getBoundingClientRect().height));
    }, languages);
    await page.screenshot({ path: path.join(work, `style-${theme}.jpg`), clip: { x: 0, y: 0, width: 776, height }, quality: 90 });
    await page.close();
    fs.rmSync(file);
    return [`style-${theme}`, theme];
  }));
}
