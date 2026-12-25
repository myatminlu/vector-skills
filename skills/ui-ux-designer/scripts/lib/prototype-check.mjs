/**
 * Looks at every screen of a prototype in every state and view, walks its flows, and writes pictures and check.md.
 * Used by prototype.mjs. This file says what is looked at and in which order; how one screen is looked at stands in
 * prototype-look.mjs, how a flow is walked in walk.mjs, what is written down in prototype-report.mjs, and why a screen
 * that has not changed is not looked at again in prototype-notes.mjs.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { launch, toUrl, UserError } from './browser.mjs';
import { breakpoints, widthsBetween } from './measure.mjs';
import { goTo, lookAt, lookBetween, UNFRAMED } from './prototype-look.mjs';
import { hash, openNotes, stampsFor } from './prototype-notes.mjs';
import { count, drawAll, drawStyle, many, sortOut, writeReport } from './prototype-report.mjs';
import { canWalk, together, walkFlow, wrongWays } from './walk.mjs';

const show = (file) => path.relative(process.cwd(), file) || '.';
const SHELL = fileURLToPath(new URL('../../assets/prototype/', import.meta.url));

/** Runs inside the page: where every control leads, for each screen and state. */
function readLinks() {
  const { screens, parse, config, strings, languages } = window.prototype;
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
      const idle = [...root.querySelectorAll('button:not([data-go]):not([popovertarget]):not([command])')].filter((el) => inState(el, state) && !el.onclick && !(el.form && (el.type === 'reset' || el.form.dataset.go || el.form.method === 'dialog')) && !el.closest('details,dialog form[method=dialog],.stepper'));
      // What is still loading leads on by itself.
      const busy = [...root.querySelectorAll('[aria-busy="true"]')].some((el) => inState(el, state));
      places.push({ screen: name, state, targets, dialog, form: !!root.querySelector('form[data-go]'), busy, idle: idle.map((el) => (el.innerText || el.getAttribute('aria-label') || 'button').trim().slice(0, 40)) });
    }
  }
  const steps = config.flows.flatMap((flow) => flow.steps.map((step) => ({ flow: flow.name, target: [step].flat()[0] })));
  const scripts = [...document.scripts].filter((script) => (script.src ? !/\/(icons(-\w+)?|shell|guide)\.js$/.test(script.src) : !script.type.includes('json') && script.textContent.trim()));
  const shell = [...document.scripts].find((script) => /\/shell\.js$/.test(script.src));
  const keys = new Set([...document.querySelectorAll('*')].flatMap((el) => [...el.attributes].filter(({ name }) => /^data-t(-|$)/.test(name)).map(({ value }) => value)));
  return {
    places, ownScript: scripts.length > 0, late: scripts.some((script) => shell && shell.compareDocumentPosition(script) & Node.DOCUMENT_POSITION_FOLLOWING),
    broken: [...places.flatMap(({ screen, state, targets }) => targets.filter(({ target }) => !known(target)).map((link) => ({ screen, state, ...link }))), ...steps.filter(({ target }) => !known(target)).map(({ flow, target }) => ({ screen: `flow "${flow}"`, target, words: '' }))],
    keys: [...keys], untranslated: languages.slice(1).flatMap((lang) => [...keys].filter((key) => strings[lang]?.[key] === undefined).map((key) => ({ lang, key }))),
  };
}

/** Runs inside the page: the fonts it loads, with whole addresses, so that sheets and captions are set in them too. */
function readFonts() {
  const rules = [...document.styleSheets].flatMap((sheet) => { try { return [...sheet.cssRules].filter((rule) => rule instanceof CSSFontFaceRule).map((rule) => ({ rule, base: sheet.href ?? document.baseURI })); } catch { return []; } });
  const families = [...new Set(rules.map(({ rule }) => rule.style.getPropertyValue('font-family')))];
  return `${rules.map(({ rule, base }) => rule.cssText.replace(/url\("?([^")]+)"?\)/g, (all, address) => `url("${new URL(address, base).href}")`)).join('\n')}\nbody{font-family:system-ui,${[...families, 'sans-serif'].join(',')}}`;
}

/** The places of a prototype and what stands in its first JSON block. */
async function readPrototype(page, index) {
  const info = await page.evaluate(() => { const p = window.prototype; return p && { screens: p.screens, begin: p.begin, languages: p.languages, sizes: Object.fromEntries(p.config.platforms.map((name) => [name, p.sizeOf('phone', name)])), ...p.config }; });
  if (!info) throw new UserError(`${show(index)} did not start: ${page.problems[0]?.text ?? 'is shell.js still the last script in it?'}`);
  if (!info.screens.length) throw new UserError(`${show(index)} has no element with data-screen.`);
  // A prototype with an older shell.js knows one device for all its screens.
  for (const screen of info.screens) screen.device ??= info.device;
  // Each flow has a result, a picture and a test of its own, all under its name.
  const names = new Set();
  for (const flow of info.flows) {
    const { name } = flow;
    for (let i = 2; names.has(flow.name); i += 1) flow.name = `${name} (${i})`;
    names.add(flow.name);
  }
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

/** The window in which somebody walks through the screens of a device, and whether they press with a finger. */
export function windowFor(info, wide = info.widths.desktop) {
  return (device, platform = info.platforms[0]) => {
    const size = { phone: info.sizes[platform], desktop: wide }[device] ?? info.widths[device];
    return { size, touch: size[0] < 1000 };
  };
}

// ---------------------------------------------------------------------------------------------- what is looked at

const SYSTEMS = { ios: 'iPhone', android: 'Android', web: 'the web' };
const EVERYTHING = ['native', 'contrast', 'targets', 'habits', 'names', 'words', 'splits', 'fonts'];

/**
 * The screens of one device belong together. Their first view asks for everything, the others for what can be different
 * there: the contrast in the dark, the lines in another language. Whether everything fits is asked everywhere.
 */
function viewsOf(info, values) {
  const wide = values.wide ? [Number(values.wide), 800] : info.widths.desktop;
  if (!(wide[0] >= 240 && wide[0] <= 3840)) throw new UserError('--wide needs a number from 240 to 3840.');
  const place = windowFor(info, wide);
  return [...new Set(info.screens.map(({ device }) => device))].map((device, i) => {
    const systems = device === 'desktop' ? ['web'] : info.platforms;
    const native = systems[0] !== 'web';
    const main = { main: true, name: device, where: '', title: 'Every screen in every state', platform: systems[0], system: SYSTEMS[systems[0]], ...place(device, systems[0]), theme: 'light', lang: info.languages[0], states: 'all', pictures: 'all', measures: EVERYTHING };
    const view = (name, where, title, change) => ({ ...main, main: false, name, where, title, ...change });
    const on = (name, platform) => (platform === systems[0] ? name : `${name}-${platform}`);
    const also = (platform) => (platform === systems[0] ? '' : ` on ${SYSTEMS[platform]}`);
    const windows = Object.keys(info.widths).filter((name) => name !== device && !(name === 'desktop' && native) && !(name === 'phone' && device === 'tablet')).sort((a, b) => (b === 'desktop') - (a === 'desktop'));
    return {
      device, systems, main, suffix: i ? `-${device}` : '', screens: info.screens.filter((screen) => screen.device === device),
      views: [
        main,
        ...systems.slice(1).map((platform) => view(platform, SYSTEMS[platform], SYSTEMS[platform], { platform, ...place(device, platform), measures: ['native', 'contrast', 'targets', 'splits', 'fonts'] })),
        ...windows.map((name) => {
          const { size, touch } = place(name, systems[0]);
          const every = ['desktop', 'phone'].includes(name) ? 'all' : 'first';
          return view(name === 'desktop' ? 'wide' : name, `${size[0]} px wide`, `In a window of ${size[0]} px`, { size, touch, states: every, measures: ['contrast', 'targets'] });
        }),
        ...(values.dark ? systems.map((platform) => view(on('dark', platform), `dark${also(platform)}`, `In the dark${also(platform)}`, { platform, ...place(device, platform), theme: 'dark', measures: ['native', 'contrast'] })) : []),
        ...info.languages.slice(1).map((lang) => view(lang, `language ${lang}`, `Language: ${lang}`, { lang, measures: ['words', 'splits', 'fonts'] })),
        ...systems.flatMap((platform) => [
          view(on('narrow', platform), `320 px wide${also(platform)}`, `In a window of 320 px${also(platform)}`, { platform, size: [320, 640], touch: true, pictures: 'first', measures: [] }),
          view(on('large', platform), `text at 200 %${also(platform)}`, `Text at 200 %${also(platform)}`, { platform, ...place(device, platform), pictures: 'first', measures: [], css: 'html{font-size:200%!important}' }),
        ]),
      ],
    };
  });
}

/**
 * Everything the check does, as a list of jobs: { key, kind, name, screens, quick, stamp, files, run }. `quick` is what
 * --fast does; `name` says in the report what was left out; `stamp` and `files` belong to prototype-notes.mjs.
 */
function plan({ info, groups, structure, stamps, points, url, work, css, folder }) {
  const [flows, forms, looks, widths, style] = [[], [], [], [], []];
  const [lang] = info.languages;
  const native = info.platforms[0] !== 'web';
  const wide = groups.find(({ device }) => device === 'desktop')?.main.size;
  const place = windowFor(info, wide);
  const broken = new Set(structure.broken.map(({ screen }) => screen));

  for (const flow of info.flows) {
    if (!canWalk(flow) || broken.has(`flow "${flow.name}"`)) continue;
    const { budget, ...rest } = flow;
    const names = flow.steps.map((step) => splitRoute([step].flat()[0]).name);
    const devices = new Set(names.map((name) => flow.device ?? info.screens.find((screen) => screen.name === name)?.device));
    const systems = [...devices].every((device) => device === 'desktop') ? info.platforms.slice(0, 1) : info.platforms;
    for (const platform of systems) for (const keyboard of platform === systems[0] ? [false, true] : [false]) {
      const pictures = keyboard || platform !== systems[0] ? undefined : `flow-${hash(flow.name).slice(0, 6)}`;
      flows.push({
        flow, platform, keyboard, folder: pictures, kind: keyboard ? 'keyboard' : 'flow', key: `flow ${flow.name} on ${platform}${keyboard ? ' with the keyboard' : ''}`, name: platform === systems[0] ? `the flow "${flow.name}"` : `the flows on ${SYSTEMS[platform]}`,
        where: platform === systems[0] ? '' : SYSTEMS[platform], screens: names, quick: platform === systems[0],
        stamp: ({ passed = [] }) => hash(rest, platform, keyboard, [...devices].map((device) => place(device, platform)), passed.map((name) => stamps(name, lang))),
        files: ({ record = [] }) => (pictures ? record.flatMap(({ shot, filled }) => [shot, filled]).filter(Boolean).map((shot) => `${pictures}/${shot.file}`) : []),
        async run({ browser }) {
          const to = pictures && path.join(work, pictures);
          if (to) { fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(to, { recursive: true }); }
          return walkFlow(browser, { url, flow, screens: info.screens, viewOf: (device) => place(device, platform), lang, platform: native ? platform : undefined, keyboard, pictures: to });
        },
      });
    }
  }

  for (const screen of info.screens) {
    const mine = structure.places.filter((item) => item.screen === screen.name);
    const dialogs = mine.filter(({ dialog }) => dialog).map(({ screen: name, state }) => ({ screen: name, state }));
    if (!dialogs.length && !mine.some(({ form }) => form)) continue;
    forms.push({
      kind: 'forms', key: `forms ${screen.name}`, name: 'forms and dialogs', where: '', screens: [screen.name], quick: true, files: () => [],
      stamp: () => hash('forms', stamps(screen.name, lang), place(screen.device)),
      run: async ({ browser }) => ({ problems: await wrongWays(browser, { url, viewOf: place, lang, platform: native ? info.platforms[0] : undefined, screens: [screen], dialogs }) }),
    });
  }

  for (const { device, main, views, screens } of groups) {
    /** Brings the page of this worker to a screen in this view. */
    const open = async (desk, view, screen, state) => {
      const query = new URLSearchParams({ state, theme: view.theme, lang: view.lang, still: '1', ...(info.platforms.length > 1 && device !== 'desktop' ? { platform: view.platform } : {}) });
      if (desk.view === view && desk.page) return goTo(desk.page, `#/${screen.name}?${query}`);
      await desk.page?.close();
      desk.page = null;
      const page = await desk.browser.newPage({ width: view.size[0], height: view.size[1], mobile: view.touch, scale: 1, reducedMotion: true });
      await page.goto(url(`#/${screen.name}?${query}`), { settle: 100 });
      await page.addStyle(UNFRAMED + (view.css ?? ''));
      Object.assign(desk, { page, view });
      return true;
    };
    for (const view of views) for (const screen of screens) for (const [i, state] of screen.states.entries()) {
      if (i && view.states === 'first') continue;
      const picture = `${view.name}/${screen.name}-${state}`;
      looks.push({
        view, screen, state, first: !i, kind: view.main ? 'look' : view.measures.length ? 'glance' : 'fit', key: `look ${picture}`, name: view.where || `the ${device}`, where: view.where, screens: [screen.name], quick: view.main, picture: `${picture}.jpg`,
        stamp: () => hash(view, state, stamps(screen.name, view.lang)),
        files: ({ long }) => [...(!i || view.pictures === 'all' ? [`${picture}.jpg`] : []), ...(long ? [`${picture}-long.jpg`] : [])],
        async run(desk) {
          await open(desk, view, screen, state);
          desk.lens ??= await desk.browser.newPage({ width: 100, height: 100 });
          fs.mkdirSync(path.join(work, view.name), { recursive: true });
          const file = path.join(work, picture);
          return lookAt(desk.page, desk.lens, { view, screen, state, picture: !i || view.pictures === 'all' ? `${file}.jpg` : undefined, longPicture: view.main && !i ? `${file}-long.jpg` : undefined, fonts: !i && view.measures.includes('fonts') });
        },
      });
    }
    const between = widthsBetween(points, 320, Math.max(...views.map(({ size }) => size[0])));
    if (main.platform === 'web' && between.length) for (const screen of screens) {
      const [state] = screen.states;
      widths.push({
        kind: 'widths', key: `widths ${screen.name}`, name: 'the widths in between', where: '', screens: [screen.name], quick: false, files: () => [],
        stamp: () => hash(between, main, stamps(screen.name, lang)),
        async run(desk) { await open(desk, main, screen, state); return lookBetween(desk.page, { screen, state, view: main, widths: between }); },
      });
    }
  }

  const tokens = path.join(folder, 'tokens.css');
  if (fs.existsSync(tokens)) for (const theme of groups[0].views.some(({ name }) => name === 'dark') ? ['light', 'dark'] : ['light']) {
    style.push({
      theme, kind: 'style', key: `style ${theme}`, name: 'the colours and type', where: '', screens: [], quick: false, picture: `style-${theme}.jpg`, files: () => [`style-${theme}.jpg`],
      stamp: () => hash(theme, css, info.languages, fs.readFileSync(tokens, 'utf8'), stamps.common),
      run: async ({ browser }) => { await drawStyle(browser, { tokens, picture: path.join(work, `style-${theme}.jpg`), theme, languages: info.languages, css }); return {}; },
    });
  }
  // The longest first; then view by view, so that a worker can keep its page.
  return [...flows, ...forms, ...looks.filter(({ quick }) => quick), ...widths, ...looks.filter(({ quick }) => !quick), ...style];
}

/** Does the jobs, a few at a time. What fails is a finding of its own and does not take the rest with it. */
async function work(browser, jobs, notes) {
  const hands = Math.min(jobs.length, Math.max(2, Math.min(8, os.availableParallelism())));
  const guess = { flow: 5000, keyboard: 6000, forms: 1500, look: 700, glance: 400, fit: 200, widths: 1000, style: 500 };
  const seconds = Math.round(jobs.reduce((sum, { kind }) => sum + notes.usual(kind, guess[kind]), 0) / hands / 1000);
  if (seconds > 10) console.error(`${jobs.length} looks and walks, about ${seconds < 90 ? `${seconds} seconds` : `${Math.round(seconds / 60)} minutes`}. If it is broken off, the next run goes on from there.`);
  const queue = [...jobs];
  let done = 0;
  const clock = setInterval(() => console.error(`… ${done} of ${jobs.length}`), 15_000);
  try {
    await Promise.all(Array.from({ length: hands }, async () => {
      const desk = { browser, page: null, view: null, lens: null };
      for (let job = queue.shift(); job; job = queue.shift()) {
        const began = Date.now();
        let result;
        try {
          result = await job.run(desk);
        } catch (error) {
          if (error instanceof UserError) throw error;
          await desk.page?.close().catch(() => {});
          desk.page = null;
          result = { failed: true, signals: [{ kind: 'error', place: job.screens.join(', '), what: 'could not be looked at', detail: error.message.split('\n')[0] }] };
        }
        notes.put(job, { ...result, ms: Date.now() - began });
        done += 1;
      }
      await desk.page?.close();
      await desk.lens?.close();
    }));
  } finally {
    clearInterval(clock);
    notes.save();
  }
}

// ---------------------------------------------------------------------------------------------- what comes out of it

/** What can be read from the links alone: dead ends, screens nobody reaches, buttons that do nothing. */
function readStructure(info, { places, broken, ownScript, late, untranslated }, older) {
  const signals = [];
  const add = (kind, place, what, detail = '') => signals.push({ kind, place, what, detail });
  if (late) add('error', 'index.html', 'your own script stands after shell.js', 'the board and the bundled file then run without it: put it before shell.js');
  if (older.length) add('shell', older.join(' and '), older.length > 1 ? 'are not those of this version' : 'is not the one of this version', `copy ${older.map((name) => show(path.join(SHELL, name))).join(' and ')} into the folder; what you changed in there belongs into a script of your own`);
  for (const { screen, state, target, words } of broken) add('link', [screen, state].filter(Boolean).join(' '), words ? `"${words}"` : 'step', target);
  for (const { lang, key } of untranslated) add('translation', lang, key);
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
  if (ownScript) return signals; // it may lead on where no link can be seen
  for (const { screen, state, targets, busy, idle } of places) {
    const here = `${screen} ${state}`;
    if (!busy && !targets.some(({ target }) => target.replace(/^#\/?/, '') !== screen || state !== info.screens.find((item) => item.name === screen).states[0])) add('dead-end', here, 'no way on');
    // Loading, empty, error and offline come from the outside, so nothing in the prototype has to lead to them.
    if (!reached.has(here) && !/^(loading|empty|error|offline|slow|no-|not-|partial|full|long)/.test(state)) add('unreachable', here, 'open it by its address only');
    if (idle.length) add('no-action', here, idle.map((words) => `"${words}"`).join(', '));
  }
  return signals;
}

/** Words that no table of translations knows, and words that read the same in every language because one was forgotten. */
function readLanguages(info, looks, structure) {
  const signals = [];
  const known = new Set(structure.keys);
  const [first] = info.languages;
  const plain = new Map(looks.filter(({ job, result }) => job.view.main && result.words).map(({ job, result }) => [`${job.screen.name} ${job.state}`, result.words.fixed]));
  for (const { job, result } of looks) {
    for (const entry of result.words?.untranslated ?? []) { const [lang, key] = entry.split(': '); if (!known.has(key)) signals.push({ kind: 'translation', place: lang, what: key }); }
    if (job.view.lang === first || !result.words) continue;
    const place = `${job.screen.name} ${job.state}`;
    for (const words of result.words.fixed) if (plain.get(place)?.includes(words)) signals.push({ kind: 'no-key', place, what: `"${words}"`, detail: `the same in ${first} and ${job.view.lang}` });
  }
  return signals;
}

/** The sheets, in the order in which they are read: the flows, the states, then the other views. */
function sheetsOf({ info, groups, found, work, flows }) {
  const at = (file) => path.join(work, file);
  const shown = new Map(found.filter(({ job, result }) => job.picture && job.files(result).includes(job.picture)).map(({ job, result }) => [job.picture, result]));
  const cell = (file, text, more) => (shown.has(file) ? [{ image: at(file), text, ...more }] : []);
  const grid = ([width, height]) => (width < height ? { columns: 6, rows: 2 } : { columns: 3, rows: 3 });
  const stories = info.flows.map((flow, i) => {
    const walked = flows.find((item) => item.flow === flow);
    const steps = flow.steps.map((step) => {
      const [route, action] = [step].flat();
      const { name, state } = splitRoute(route);
      const screen = info.screens.find((item) => item.name === name);
      return { action, device: flow.device ?? screen?.device, name, state: state ?? screen?.states[0] };
    });
    const label = ({ name, state }, k) => `${k + 1}. ${name}, ${state}`;
    const arrow = (words) => words && `→ ${words}`;
    const cells = walked
      // What really stood there when somebody walked through it, with what they had typed.
      ? walked.record.flatMap((entry, k) => {
        const next = walked.record[k + 1];
        const words = next && arrow(next.action || next.pressed?.map(({ name }) => name).join(', '));
        const picture = (shot, text, note) => (shot ? [{ image: at(`${walked.folder}/${shot.file}`), wide: shot.wide, text, note }] : []); // a step that failed has none
        return [...picture(entry.shot, label(steps[k], k), next?.filled ? undefined : words), ...picture(next?.filled, `${k + 1}. filled in`, words)];
      })
      : steps.flatMap((step, k) => cell(`${groups.find(({ device }) => device === step.device)?.main.name}/${step.name}-${step.state}.jpg`, label(step, k), { wide: step.device === 'desktop', note: arrow(step.action) }));
    const all = cells.length > 0 && cells.every(({ wide }) => wide);
    return { name: `flow-${i + 1}`, title: `${i + 1}. ${flow.name}`, columns: all ? 3 : 6, rows: 2, cells: cells.map(({ wide, ...rest }) => (wide && !all ? { ...rest, span: 3 } : rest)) };
  });
  return [
    ...stories,
    ...groups.flatMap(({ device, main, views, screens, suffix }) => [
      { name: `states${suffix}`, title: `${main.title}${groups.length > 1 ? `, on ${device}` : ''}`, ...grid(main.size), cells: screens.flatMap((screen) => screen.states.flatMap((state) => cell(`${main.name}/${screen.name}-${state}.jpg`, `${screen.name}, ${state}`))) },
      { name: `long${suffix}`, title: 'Screens longer than the window, at full length', columns: 6, rows: 1, cells: screens.flatMap((screen) => { const file = `${main.name}/${screen.name}-${screen.states[0]}`; return shown.get(`${file}.jpg`)?.long ? [{ image: at(`${file}-long.jpg`), text: screen.title }] : []; }) },
      ...views.slice(1).map((view) => ({ name: `${view.name}${suffix}`, title: `${view.title}${groups.length > 1 ? ` (screens for ${device})` : ''}`, ...grid(view.size), cells: screens.flatMap((screen) => cell(`${view.name}/${screen.name}-${screen.states[0]}.jpg`, screen.title)) })),
    ]),
    { name: 'style', title: 'Colours, type, spaces and corners', columns: 2, rows: 1, cells: ['light', 'dark'].flatMap((theme) => cell(`style-${theme}.jpg`, theme)) },
  ];
}

export async function check(folder, values) {
  const out = path.resolve(values.out ?? path.join(folder, '..', 'review'));
  const pictures = path.join(out, 'screens');
  const { browser, page, url, index, info } = await openPrototype(folder, values);
  try {
    const only = values.screens?.split(',').map((name) => name.trim());
    const unknown = only?.filter((name) => !info.screens.some((screen) => screen.name === name)) ?? [];
    if (unknown.length) throw new UserError(`No screen ${unknown.join(', ')}. There are: ${info.screens.map((screen) => screen.name).join(', ')}.`);
    const groups = viewsOf(info, values);
    fs.mkdirSync(pictures, { recursive: true });
    const [structure, css, points, stamps] = [await page.evaluate(readLinks), await page.evaluate(readFonts), await breakpoints(page), await stampsFor({ page, browser, folder, index, except: out })];
    await page.close();
    const jobs = plan({ info, groups, structure, stamps, points, url, work: pictures, css, folder });

    // What failed, and a flow or form in which something was found, is asked again: somebody is just working on it.
    const notes = openNotes(pictures, { afresh: values.all });
    const settled = (job) => { const entry = notes.get(job); return entry && !entry.failed && !entry.problems?.length; };
    const todo = jobs.filter((job) => (!values.fast || job.quick) && (!only || job.screens.some((name) => only.includes(name))) && !settled(job));
    await work(browser, todo, notes);
    notes.tidy(jobs);

    const all = jobs.map((job) => ({ job, result: notes.get(job) }));
    const found = all.filter(({ result }) => result);
    const left = [...new Set(all.filter(({ result }) => !result).map(({ job }) => job.name))];
    const flows = info.flows.flatMap((flow) => {
      const [pressed, typed] = [false, true].map((keyboard) => found.find(({ job, result }) => job.flow === flow && !job.where && job.keyboard === keyboard && result.record));
      return pressed && typed ? [{ ...together([pressed.result, typed.result]), flow, folder: pressed.job.folder, budget: flow.budget }] : [];
    });
    const signals = [
      ...readStructure(info, structure, ['shell.js', 'guide.js'].filter((name) => { const own = path.join(folder, name); return !fs.existsSync(own) || !fs.readFileSync(own).equals(fs.readFileSync(path.join(SHELL, name))); })),
      ...found.flatMap(({ result }) => result.signals ?? []),
      ...flows.flatMap(({ problems }) => problems),
      ...found.filter(({ job }) => job.kind === 'forms' || (job.flow && job.where)).flatMap(({ job, result }) => (result.problems ?? []).map((problem) => ({ ...problem, where: job.where }))),
      ...readLanguages(info, found.filter(({ job }) => job.view), structure),
      ...flows.flatMap(({ name, presses, seconds, budget = {} }) => [
        ...(presses > (budget.presses ?? Infinity) ? [{ kind: 'over-budget', place: name, what: many(presses, 'press', 'presses'), detail: `${budget.presses} agreed` }] : []),
        ...(seconds > (budget.seconds ?? Infinity) ? [{ kind: 'over-budget', place: name, what: `about ${seconds} s`, detail: `${budget.seconds} s agreed` }] : []),
      ]),
    ];
    const drawn = new Map();
    for (const { job, result } of found) if (result.fonts) drawn.set(job.view.lang, new Set([...(drawn.get(job.view.lang) ?? []), ...result.fonts]));

    const sheets = await drawAll(browser, { out, notes, css, sheets: sheetsOf({ info, groups, found, work: pictures, flows }) });
    notes.save();
    const answers = sortOut(signals, info.decided);
    writeReport(path.join(out, 'check.md'), { info, groups, flows, sheets, found: answers, drawn, left, reused: todo.length < found.length ? { all: found.length, now: todo.length } : null });

    const { must, decide } = answers;
    const states = info.screens.flatMap((screen) => screen.states).length;
    console.log(`${states} states in ${groups.flatMap(({ views }) => views).length} views, ${flows.length} flows walked. Must be fixed: ${count(must) || 'nothing found'}.${decide.length ? ` To decide: ${count(decide)}.` : ''}`);
    for (const { name, presses, characters, seconds } of flows) console.log(`  ${name}: ${many(presses, 'press', 'presses')}, ${many(characters, 'character', 'characters')}, about ${seconds} s`);
    if (left.length) console.log(`Not looked at since the last change: ${left.length > 9 ? `${left.slice(0, 8).join(', ')} and ${left.length - 8} more` : left.join(', ')}.`);
    const fresh = sheets.filter((sheet) => sheet.fresh).map(({ file }) => file);
    const same = sheets.length - fresh.length;
    console.log(`→ ${show(path.join(out, 'check.md'))}${fresh.length ? `, then look at ${fresh.join(', ')}` : ''}${same ? `${fresh.length ? '. ' : ': '}${fresh.length ? `The other ${same}` : `All ${same} sheets`} show what they showed before` : ''}`);
    return must.length ? 1 : 0;
  } finally {
    await browser.close();
  }
}
