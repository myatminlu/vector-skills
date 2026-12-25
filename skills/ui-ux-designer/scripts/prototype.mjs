#!/usr/bin/env node
/**
 * A clickable prototype in plain HTML: start one, look at every screen of it, send it to someone.
 *
 *   node prototype.mjs new design/prototype [--tokens design/tokens.json]
 *   node prototype.mjs check design/prototype [--out design/review] [--screens cart,pay] [--no-dark] [--wide 1280]
 *   node prototype.mjs bundle design/prototype [--out design/prototype.html]
 *
 * `new` copies the shell, the base styles, the icons and two example screens. Without a tokens file it makes a grey one,
 * so that the flow is settled before the looks are.
 * `check` opens every screen in every state, on a phone and in a wide window, in light and dark and in every language of
 * the prototype. It writes pictures to look at (one row for each flow, one sheet for the states, one for each other view,
 * one with the colours and type) and check.md: links to nowhere, dead ends, screens nobody can reach, text that is hard to
 * read, small targets, cut or overflowing text, controls without a name, missing translations, placeholder text.
 * `bundle` puts everything into one HTML file.
 *
 * Exit code of check: 0 nothing that must be fixed, 1 something must be fixed, 2 it could not run.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { launch, runMain, sleep, UserError } from './lib/browser.mjs';
import { fontsUsed, LAST_RESORT, LOWEST_LINE, measure, prepare, tallScript, textContrast, unnamed } from './lib/measure.mjs';
import { drawSheets } from './lib/sheet.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHELL = path.join(HERE, '..', 'assets', 'prototype');
const show = (file) => path.relative(process.cwd(), file) || '.';

// ------------------------------------------------------------------------------------------------ new

function create(folder, tokensFile) {
  if (fs.existsSync(path.join(folder, 'index.html'))) throw new UserError(`${show(folder)} already holds a prototype.`);
  const tokens = path.resolve(tokensFile ?? path.join(folder, '..', 'tokens.json'));
  fs.mkdirSync(folder, { recursive: true });
  for (const name of fs.readdirSync(SHELL)) fs.copyFileSync(path.join(SHELL, name), path.join(folder, name));
  const run = (...args) => execFileSync(process.execPath, [path.join(HERE, 'tokens.mjs'), ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
  if (!fs.existsSync(tokens)) {
    run('new', '--accent', '#24292f', '--neutral', 'none', '--out', tokens);
    console.log(`→ ${show(tokens)} (grey on purpose: settle the flow first, then \`tokens.mjs new --accent "#…" --out ${show(tokens)} --force\`)`);
  }
  run('build', tokens, '--css', path.join(folder, 'tokens.css'));
  console.log(`→ ${show(path.join(folder, 'index.html'))}: open it in a browser; the comments in it and at the top of shell.js say how screens, states and flows are written`);
}

// ------------------------------------------------------------------------------------------------ check

const MUST = ['link', 'dead-end', 'contrast', 'sideways-scroll', 'no-name', 'no-label', 'error', 'target-too-small', 'cut-text', 'lines-touch'];
const MEANING = {
  link: 'Links to a screen or state that does not exist',
  'dead-end': 'Nothing leads on from here, and nothing leads back',
  unreachable: 'No link and no flow leads here',
  'no-action': 'Buttons that do nothing in the prototype',
  error: 'Errors of the page',
  contrast: 'Text that is hard to read',
  'contrast-uneven': 'Text on an uneven background: look at it',
  'sideways-scroll': 'The page is wider than the window',
  'cut-text': 'Text that is cut off',
  'lines-touch': 'Lines whose stacked marks run into each other: raise the line height',
  'low-lines': 'Line height too small for this script as soon as the text wraps',
  'target-too-small': 'Targets under 24 px that crowd each other',
  'target-small-for-touch': 'Touch targets under 44 px',
  'no-name': 'Controls without a name for screen readers',
  'no-label': 'Fields without a label',
  words: 'Placeholder text',
  'no-font': 'This machine has no font for these letters, so the pictures show a stand-in: install one, or load one with @font-face',
  translation: 'Words without a translation (the first language is shown)',
  'no-key': 'Words of the interface without data-t, so no language can change them',
};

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
      if (links.some((el) => el.localName === 'dialog')) targets.push({ target: `#/${name}`, words: 'close' });
      const idle = [...root.querySelectorAll('button:not([data-go]):not([popovertarget]):not([command])')].filter((el) => inState(el, state) && !el.onclick && !(el.form && (el.type === 'reset' || el.form.dataset.go || el.form.method === 'dialog')) && !el.closest('details,dialog form[method=dialog]'));
      places.push({ screen: name, state, targets, idle: idle.map((el) => (el.innerText || el.getAttribute('aria-label') || 'button').trim().slice(0, 40)) });
    }
  }
  const steps = config.flows.flatMap((flow) => flow.steps.map((step) => ({ flow: flow.name, target: [step].flat()[0] })));
  return { places, broken: [...places.flatMap(({ screen, state, targets }) => targets.filter(({ target }) => !known(target)).map((link) => ({ screen, state, ...link }))), ...steps.filter(({ target }) => !known(target)).map(({ flow, target }) => ({ screen: `flow "${flow}"`, target, words: '' }))],
    ownScript: [...document.scripts].some((script) => !script.src && !script.type.includes('json') && script.textContent.trim()) || [...document.scripts].some((script) => script.src && !/\/(icons|shell)\.js$/.test(script.src)) };
}

/** Runs inside the page: words that stay in the first language. Titles and names out of the data are left alone. */
function readWords() {
  const screen = document.querySelector('[data-screen]:not([hidden])');
  const fixed = new Set();
  for (const el of screen.querySelectorAll('button,nav a,a.button,label,legend,th,option,summary,[role=tab],.hint,.error')) {
    if (!el.checkVisibility()) continue;
    for (const node of el.childNodes) if (node.nodeType === 3 && /\p{L}{2}/u.test(node.data) && !el.closest('[data-t]')) fixed.add(node.data.trim().slice(0, 40));
    for (const child of el.querySelectorAll('span,b,strong')) if (!child.childElementCount && /\p{L}{2}/u.test(child.textContent) && !child.closest('[data-t]')) fixed.add(child.textContent.trim().slice(0, 40));
  }
  for (const el of screen.querySelectorAll('[placeholder]:not([data-t-placeholder]),[aria-label]:not([data-t-aria-label])')) if (el.checkVisibility()) fixed.add((el.getAttribute('placeholder') ?? el.getAttribute('aria-label')).slice(0, 40));
  return { untranslated: [...window.prototype.missing], fixed: [...fixed] };
}

const PLACEHOLDER = /lorem ipsum|\btodo\b|\btbd\b|placeholder|john doe|jane doe|example\.com|\bfoo\b|\bxxx+\b|untitled|your (text|title|heading) here|item \d+$|^(title|heading|subtitle|label|button|description)$/i;

async function check(folder, values) {
  const index = path.join(folder, 'index.html');
  if (!fs.existsSync(index)) throw new UserError(`No index.html in ${show(folder)}. Start one with: node prototype.mjs new ${show(folder)}`);
  const out = path.resolve(values.out ?? path.join(folder, '..', 'review'));
  fs.mkdirSync(out, { recursive: true });
  const browser = await launch({ browser: values.browser });
  try {
    const url = (route) => `${new URL(`file://${path.resolve(index).split(path.sep).map(encodeURIComponent).join('/').replace(/^([^/])/, '/$1').replace('%3A', ':')}`)}?raw${route}`;
    const first = await browser.newPage({ width: 390, height: 844, mobile: true, scale: 1, reducedMotion: true });
    await first.goto(url('#/'));
    const info = await first.evaluate(() => { const p = window.prototype; return p && { screens: p.screens, flows: p.config.flows, device: p.config.device, widths: p.config.widths, languages: p.languages }; });
    if (!info) throw new UserError(`${show(index)} did not start: ${first.problems[0]?.text ?? 'is shell.js still the last script in it?'}`);
    if (!info.screens.length) throw new UserError(`${show(index)} has no element with data-screen.`);
    const only = values.screens?.split(',').map((name) => name.trim());
    const unknown = only?.filter((name) => !info.screens.some((screen) => screen.name === name)) ?? [];
    if (unknown.length) throw new UserError(`No screen ${unknown.join(', ')}. There are: ${info.screens.map((screen) => screen.name).join(', ')}.`);
    const screens = info.screens.filter((screen) => !only || only.includes(screen.name));
    const signals = [];
    const add = (kind, place, what, detail = '') => signals.push({ kind, place, what, detail });

    // Structure: what leads where.
    const { places, broken, ownScript } = await first.evaluate(readLinks);
    for (const { screen, state, target, words } of broken) add('link', [screen, state].filter(Boolean).join(' '), words ? `"${words}"` : 'step', target);
    const reached = new Set();
    const visit = (route) => {
      const [, name, query] = route.match(/^#?\/?([^?]*)\??(.*)$/);
      const screen = info.screens.find((item) => item.name === name);
      if (!screen) return;
      const state = new URLSearchParams(query).get('state') ?? screen.states[0];
      if (reached.has(`${name} ${state}`)) return;
      reached.add(`${name} ${state}`);
      for (const { target } of places.find((place) => place.screen === name && place.state === state)?.targets ?? []) if (target !== 'back') visit(target);
    };
    visit(info.screens[0].name);
    for (const flow of info.flows) for (const step of flow.steps) visit([step].flat()[0]);
    for (const { screen, state, targets, idle } of places) {
      if (only && !only.includes(screen)) continue;
      const here = `${screen} ${state}`;
      if (!targets.some(({ target }) => target.replace(/^#\/?/, '') !== screen || state !== info.screens.find((item) => item.name === screen).states[0])) add('dead-end', here, 'no way on');
      // Loading, empty, error and offline come from the outside, so nothing in the prototype has to lead to them.
      if (!reached.has(here) && !/^(loading|empty|error|offline|slow|no-|not-|partial|full|long)/.test(state)) add('unreachable', here, 'open it by its address only');
      if (idle.length && !ownScript) add('no-action', here, idle.map((words) => `"${words}"`).join(', '));
    }

    // Looks: every screen and state in every view.
    const phone = info.widths.phone ?? [390, 844];
    const wide = values.wide ? [Number(values.wide), 800] : info.widths.desktop ?? [1280, 800];
    if (!(wide[0] >= 240 && wide[0] <= 3840)) throw new UserError('--wide needs a number from 240 to 3840.');
    const main = info.device === 'desktop' ? 'wide' : 'phone';
    const views = [
      { name: 'phone', size: phone, theme: 'light', lang: info.languages[0] },
      { name: 'wide', size: wide, theme: 'light', lang: info.languages[0] },
      ...(values.dark ? [{ name: 'dark', size: main === 'wide' ? wide : phone, theme: 'dark', lang: info.languages[0] }] : []),
      ...info.languages.slice(1).map((lang) => ({ name: lang, size: main === 'wide' ? wide : phone, theme: 'light', lang })),
    ];
    const jobs = views.flatMap((view) => screens.flatMap((screen) => screen.states.map((state) => ({ view, screen, state, key: `${view.name}/${screen.name}-${state}` }))));
    const work = path.join(out, 'screens');
    for (const view of views) fs.mkdirSync(path.join(work, view.name), { recursive: true });
    const missing = new Set();
    const fonts = new Map();
    const worker = async () => {
      const lens = await browser.newPage({ width: 100, height: 100 });
      let page;
      let open = null;
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const { view, screen, state, key } = job;
        const touch = view.size[0] < 1000;
        const query = new URLSearchParams({ state, theme: view.theme, lang: view.lang, still: '1' });
        const route = `#/${screen.name}?${query}`;
        if (open !== view) {
          await page?.close();
          page = await browser.newPage({ width: view.size[0], height: view.size[1], mobile: touch, scale: 1, reducedMotion: true });
          await page.goto(url(route));
          open = view;
        } else await page.evaluate((next) => { location.hash = next; window.prototype.go(next); }, route);
        await prepare(page);
        await page.evaluate(() => document.fonts.ready.then(() => Promise.all([...document.images].filter((image) => !image.complete && image.offsetParent).map((image) => image.decode().catch(() => {})))));
        await sleep(40);
        const here = `${screen.name} ${state}`;
        const where = view.name === 'phone' ? '' : ` (${view.name})`;
        await page.screenshot({ path: path.join(work, `${key}.jpg`), quality: 84 });

        const { extra, culprits } = await measure(page, 'overflow');
        if (extra) add('sideways-scroll', here, culprits.map((item) => `\`${item.selector}\``).slice(0, 3).join(', ') || 'page', `${extra} px too wide${where}`);
        for (const item of await measure(page, 'clipped')) if (!item.intended) add('cut-text', here, `"${item.text.slice(0, 40)}"`, `${item.how}, \`${item.selector}\`${where}`);
        for (const item of await measure(page, 'targets')) {
          if (item.disabled || item.native || item.inline) continue;
          const size = `${Math.round(item.width)} × ${Math.round(item.height)} px${where}`;
          if (item.under24 && item.crowdedBy) add('target-too-small', here, `"${item.text.slice(0, 40) || item.selector}"`, size);
          else if (touch && (item.width < 43.5 || item.height < 43.5)) add('target-small-for-touch', here, `"${item.text.slice(0, 40) || item.selector}"`, size);
        }
        for (const run of await textContrast(page, lens)) {
          if (run.overlap > 1) add('lines-touch', here, `"${run.text.slice(0, 40)}"`, `${Math.round(run.overlap)} px into the next line${where}`);
          else if (run.wraps && run.lineHeight / run.px < LOWEST_LINE[tallScript(run.text)]) add('low-lines', here, `"${run.text.slice(0, 40)}"`, `${(run.lineHeight / run.px).toFixed(2)} times the text size${where}`);
          if (run.disabled || run.ariaHidden || run.separator || !run.contrast) continue;
          const { ratio, worst, text, background } = run.contrast;
          const cut = (value) => (Math.floor(value * 100) / 100).toFixed(2);
          if (ratio < run.need) add('contrast', here, `"${run.text.slice(0, 40)}"`, `${cut(ratio)}:1, needs ${run.need}:1, ${text} on ${background}${where}`);
          else if (worst < run.need) add('contrast-uneven', here, `"${run.text.slice(0, 40)}"`, `${cut(worst)}:1 in the worst places${where}`);
          if (view.name === main && PLACEHOLDER.test(run.text)) add('words', here, `"${run.text.slice(0, 60)}"`);
        }
        if (view.name === main) {
          for (const item of await unnamed(page)) add('no-name', here, `\`${item.selector}\``, item.role);
          for (const field of await measure(page, 'fields')) if (!field.label) add('no-label', here, `\`${field.selector}\``, field.placeholder ? `only the placeholder "${field.placeholder}"` : field.type);
        }
        if (view.lang !== info.languages[0]) {
          const { untranslated, fixed } = await page.evaluate(readWords);
          untranslated.forEach((key) => missing.add(key));
          fixed.forEach((words) => add('no-key', here, `"${words}"`));
        }
        for (const { family, own, sample } of await fontsUsed(page)) {
          fonts.set(view.lang, (fonts.get(view.lang) ?? new Set()).add(own ? `${family} (loaded)` : family));
          if (LAST_RESORT.test(family)) add('no-font', view.lang, `"${sample}"`, `drawn with ${family}`);
        }
        for (const problem of page.problems.splice(0)) add('error', here, `${problem.kind}: ${problem.text}`, where);
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, worker));
    for (const key of missing) add('translation', key.split(': ')[0], key.split(': ')[1]);

    // Pictures to look at.
    const tall = main === 'phone';
    const sheets = [];
    const draw = async (name, title, cells, columns, rows) => {
      const files = await drawSheets(browser, { folder: out, name, title, columns, rows, cells: cells.map(([key, text, action]) => ({ image: path.join(work, `${key}.jpg`), text, note: action && `→ ${action}` })) });
      sheets.push(...files.map((file) => [file, title]));
    };
    const taken = (key) => fs.existsSync(path.join(work, `${key}.jpg`));
    let number = 0;
    for (const flow of info.flows) {
      number += 1;
      const cells = flow.steps.map((step, i) => {
        const [route, action] = [step].flat();
        const [, name, query] = route.match(/^#?\/?([^?]*)\??(.*)$/);
        const state = new URLSearchParams(query).get('state') ?? info.screens.find((item) => item.name === name)?.states[0];
        return [`${main}/${name}-${state}`, `${i + 1}. ${name}, ${state}`, action];
      }).filter(([key]) => taken(key));
      await draw(`flow-${number}`, `${number}. ${flow.name}`, cells, tall ? 6 : 3, tall ? 1 : 2);
    }
    const every = screens.flatMap((screen) => screen.states.map((state) => [screen, state]));
    await draw('states', 'Every screen in every state', every.map(([screen, state]) => [`${main}/${screen.name}-${state}`, `${screen.name}, ${state}`]), tall ? 6 : 3, tall ? 2 : 3);
    for (const view of views.filter((item) => item.name !== main)) {
      const upright = view.size[0] < view.size[1];
      await draw(view.name, { phone: 'On a phone', wide: `In a window of ${view.size[0]} px`, dark: 'Dark' }[view.name] ?? `Language: ${view.lang}`, screens.map((screen) => [`${view.name}/${screen.name}-${screen.states[0]}`, screen.title]), upright ? 6 : 3, upright ? 2 : 3);
    }

    await draw('style', 'Colours, type, spaces and corners', await drawStyle(browser, folder, work, values.dark ? ['light', 'dark'] : ['light'], info.languages), 2);

    // The same thing in five states and two themes is one line.
    const groups = new Map();
    for (const { kind, place, what, detail } of signals) {
      const key = [kind, what, detail.replace(/^\d+(\.\d+)?(:1| px (?:too wide|into))/, '').replace(/ \([\w-]+\)$/, '')].join('|');
      const group = groups.get(key) ?? { kind, what, detail, places: new Set() };
      group.places.add(place);
      groups.set(key, group);
    }
    const list = [...groups.values()];
    const lines = ['# Check', '', `${screens.length} screens, ${every.length} states, ${info.flows.length} flows, views: ${views.map((view) => view.name).join(', ')}.`, `Fonts that were drawn: ${[...fonts].map(([lang, families]) => `${lang}: ${[...families].join(', ')}`).join(' · ')}. A font you named and do not see here was not there.`, '', 'Look at every sheet before you read on. A script finds what can be measured; it does not see whether the screen is clear, whether the words are right or whether it looks like anything.', '', ...sheets.map(([file, title]) => `- [${file}](${file}): ${title}`), ''];
    for (const [kind, meaning] of Object.entries(MEANING)) {
      const items = list.filter((item) => item.kind === kind);
      if (!items.length) continue;
      lines.push(`## ${meaning}${MUST.includes(kind) ? '' : ' (decide)'}`, '', ...items.slice(0, 40).map((item) => `- ${item.what}${item.detail ? `: ${item.detail.trim()}` : ''} — ${[...item.places].slice(0, 6).join('; ')}${item.places.size > 6 ? ` and ${item.places.size - 6} more` : ''}`), ...(items.length > 40 ? [`- … ${items.length - 40} more`] : []), '');
    }
    lines.push('## States', '', '| Screen | States |', '|---|---|', ...info.screens.map((screen) => `| ${screen.title} (\`${screen.name}\`) | ${screen.states.join(', ')} |`), '', 'Does each screen that loads something have loading, empty and error? Does each action have its busy, done and failed?', '');
    fs.writeFileSync(path.join(out, 'check.md'), lines.join('\n'));
    const bad = list.filter((item) => MUST.includes(item.kind));
    const count = (items) => [...new Set(items.map((item) => item.kind))].map((kind) => `${kind} ${items.filter((item) => item.kind === kind).length}`).join(', ');
    console.log(`${every.length} states in ${views.length} views. Must be fixed: ${count(bad) || 'nothing found'}.${list.length > bad.length ? ` To decide: ${count(list.filter((item) => !MUST.includes(item.kind)))}.` : ''}`);
    console.log(`→ ${show(path.join(out, 'check.md'))}, then look at ${sheets.map(([file]) => file).join(', ')}`);
    return bad.length ? 1 : 0;
  } finally {
    await browser.close();
  }
}

/** The design system in one picture for each theme, read out of tokens.css, so that it shows what the prototype really uses. */
async function drawStyle(browser, folder, work, themes, languages) {
  const css = path.join(folder, 'tokens.css');
  if (!fs.existsSync(css)) return [];
  const page = await browser.newPage({ width: 776, height: 900 });
  const file = path.join(work, 'style.html');
  const cells = [];
  for (const theme of themes) {
    fs.writeFileSync(file, `<!doctype html><html data-theme="${theme}"><meta charset="utf-8"><title>Style</title><style>${fs.readFileSync(css, 'utf8')}</style><style>
      *{box-sizing:border-box;margin:0} body{width:776px;background:var(--color-bg);color:var(--color-text);padding:20px;font-family:var(--font-body);display:grid;gap:24px}
      .colours{display:grid;grid-template-columns:repeat(6,1fr);gap:10px} .colours div{height:48px;border-radius:8px;border:1px solid rgb(128 128 128/.35)} code{font:11px/1.35 ui-monospace,monospace;color:var(--color-text-muted);display:block;overflow-wrap:anywhere}
      .type{display:grid;gap:12px} .row{display:flex;gap:14px;align-items:flex-end;flex-wrap:wrap} .space{background:var(--color-accent);height:14px} .corner{width:64px;height:44px;border:2px solid var(--color-accent-text);border-right:0;border-bottom:0}</style>
      <div class="colours"></div><div class="type"></div><div class="row"></div><div class="row"></div>`);
    await page.goto(file);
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
      return Math.ceil(document.body.getBoundingClientRect().height);
    }, languages);
    await page.screenshot({ path: path.join(work, `style-${theme}.jpg`), clip: { x: 0, y: 0, width: 776, height }, quality: 90 });
    cells.push([`style-${theme}`, theme]);
  }
  await page.close();
  fs.rmSync(file);
  return cells;
}

// ------------------------------------------------------------------------------------------------ bundle

const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', svg: 'image/svg+xml', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm' };

function bundle(folder, target) {
  const file = path.join(folder, 'index.html');
  if (!fs.existsSync(file)) throw new UserError(`No index.html in ${show(folder)}.`);
  const outside = [];
  const read = (name, from) => {
    if (/^(https?:|\/\/)/.test(name)) { outside.push(name); return null; }
    if (/^(data:|#|blob:)/.test(name)) return null;
    const found = path.resolve(from, decodeURIComponent(name.replace(/[?#].*$/, '')));
    if (!fs.existsSync(found)) throw new UserError(`${name} is used and does not exist.`);
    return found;
  };
  const asData = (name, from) => {
    const found = read(name, from);
    return found ? `data:${TYPES[path.extname(found).slice(1).toLowerCase()] ?? 'application/octet-stream'};base64,${fs.readFileSync(found).toString('base64')}` : name;
  };
  const inCss = (css, from) => css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (all, quote, name) => `url("${asData(name, from)}")`);
  const html = fs.readFileSync(file, 'utf8')
    .replace(/<link\b[^>]*rel="?stylesheet"?[^>]*>/g, (tag) => { const name = tag.match(/href="([^"]+)"/)?.[1]; const found = name && read(name, folder); return found ? `<style>\n${inCss(fs.readFileSync(found, 'utf8'), path.dirname(found))}</style>` : tag; })
    .replace(/<script\b([^>]*)\bsrc="([^"]+)"([^>]*)><\/script>/g, (tag, before, name, after) => { const found = read(name, folder); return found ? `<script${before}${after}>\n${fs.readFileSync(found, 'utf8').replaceAll('</script', '<\\/script')}</script>` : tag; })
    .replace(/(<(?:img|source|video)\b[^>]*?\s(?:src|poster)=")([^"]+)"/g, (all, start, name) => `${start}${asData(name, folder)}"`);
  const out = path.resolve(target ?? `${path.resolve(folder)}.html`);
  fs.writeFileSync(out, html);
  console.log(`→ ${show(out)} (${Math.round(fs.statSync(out).size / 1024)} KB)${outside.length ? `. Still loaded from the network: ${[...new Set(outside)].join(', ')}` : ''}`);
}

// ------------------------------------------------------------------------------------------------

await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, allowNegative: true, options: { tokens: { type: 'string' }, out: { type: 'string' }, screens: { type: 'string' }, dark: { type: 'boolean', default: true }, wide: { type: 'string' }, browser: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) {
    throw new UserError(error.message);
  }
  const { values, positionals: [command, folder] } = parsed;
  if (values.help || !command) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  if (!['new', 'check', 'bundle'].includes(command)) throw new UserError(`There is new, check and bundle (got "${command}").`);
  if (!folder) throw new UserError(`Which folder? For example: node prototype.mjs ${command} design/prototype`);
  if (command === 'new') create(path.resolve(folder), values.tokens);
  if (command === 'bundle') bundle(path.resolve(folder), values.out);
  return command === 'check' ? check(path.resolve(folder), values) : 0;
});
