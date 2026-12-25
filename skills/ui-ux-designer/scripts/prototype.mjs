#!/usr/bin/env node
/**
 * A clickable prototype in plain HTML: start one, look at every screen of it, walk its flows, send it to someone.
 *
 *   node prototype.mjs new design/prototype [--lang my] [--platform ios,android] [--tokens design/tokens.json]
 *   node prototype.mjs check design/prototype [--fast] [--screens cart,pay] [--no-dark] [--wide 1280] [--all] [--out design/review]
 *   node prototype.mjs bundle design/prototype [--start home] [--board] [--out design/prototype.html]
 *   node prototype.mjs texts design/prototype [--out design/TEXTS.csv]
 *   node prototype.mjs tests design/prototype [--app com.example.shop] [--url http://localhost:3000] [--out design/tests]
 *   node prototype.mjs parts design/prototype [--framework swiftui,compose | expo | flutter | uikit] [--out design/parts.md]
 *
 * `new` copies the shell, the base styles, the icons and two example screens. --lang makes that language the first one.
 * --platform draws the screens with the parts of iPhone or Android and lets you switch between them. Without a tokens file
 * it makes a grey one, so that the flow is settled before the looks are.
 * `check` opens every screen in every state, on a phone and in a wide window, in light and dark, in every language, on
 * 320 px, in the widths between and with text at 200 %. It walks every flow by pressing, by keyboard and back again, and
 * counts what it takes. It writes pictures to look at (the story of each flow, one sheet for the states, one for each other
 * view, one with the colours and type) and check.md. What has not changed since the last time is not looked at again;
 * --all does everything anew. --fast does the first view and the flows only, while you work.
 * `bundle` puts everything into one HTML file. It opens as the product, on the first screen of the first flow or on the
 * one that --start names; ?board behind its address shows the board with every screen. --board makes that the first view.
 * `texts` writes every text in every language as a table.
 * `tests` writes each flow as a test for the finished product, with the words of this prototype: Maestro for an app
 * (--app), Playwright for a website (--url).
 * `parts` lists what every screen of an iPhone or Android design consists of, with the name of each part in the framework
 * it will be built with, and the own parts (data-own) with what they owe.
 *
 * Exit code of check: 0 nothing that must be fixed, 1 something must be fixed, 2 it could not run.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { resultPath, runMain, UserError } from './lib/browser.mjs';
import { check, openPrototype, windowFor } from './lib/prototype-check.mjs';
import { writeParts } from './lib/native.mjs';
import { walkAll } from './lib/walk.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHELL = path.join(HERE, '..', 'assets', 'prototype');
const show = (file) => path.relative(process.cwd(), file) || '.';
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); console.log(`→ ${show(file)}`); };

// ------------------------------------------------------------------------------------------------ new

/** The example in another first language: its words change places with the English ones. */
function inLanguage(html, lang) {
  const block = html.match(/<script type="application\/json" id="strings">([\s\S]*?)<\/script>/);
  const words = JSON.parse(block[1]);
  const theirs = words[lang];
  if (!theirs) return { html: html.replace('<html lang="en">', `<html lang="${lang}">`).replace(block[0], '<script type="application/json" id="strings">\n{}\n</script>'), known: false };
  const english = {};
  const swap = (key, text) => { english[key] ??= text; return theirs[key] ?? text; };
  const turned = html.replace('<html lang="en">', `<html lang="${lang}">`)
    .replace(/(<[^>]*\sdata-t="([^"]+)"[^>]*>)([^<]+)/g, (all, tag, key, text) => tag + swap(key, text))
    .replace(/(\s([\w-]+)=")([^"]*)("(?=[^>]*\sdata-t-\2="([^"]+)"))/g, (all, start, name, text, end, key) => start + swap(key, text) + end);
  const others = { en: english, ...Object.fromEntries(Object.entries(words).filter(([code]) => code !== lang)) };
  return { html: turned.replace(block[1], () => `\n${JSON.stringify(others, null, 2)}\n`), known: true };
}

function create(folder, { tokens: tokensFile, lang, platform }) {
  if (fs.existsSync(path.join(folder, 'index.html'))) throw new UserError(`${show(folder)} already holds a prototype.`);
  const platforms = platform?.split(',').map((name) => name.trim()) ?? [];
  const odd = platforms.filter((name) => !['ios', 'android', 'web'].includes(name));
  if (odd.length) throw new UserError(`--platform knows ios, android and web (got "${odd.join(', ')}").`);
  if (lang && !/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(lang)) throw new UserError(`--lang needs a language code such as my, th or pt-BR (got "${lang}").`);
  const tokens = path.resolve(tokensFile ?? path.join(folder, '..', 'tokens.json'));
  fs.mkdirSync(folder, { recursive: true });
  for (const name of fs.readdirSync(SHELL)) {
    const system = name.match(/^(?:icons-)?(ios|android)\.(?:css|js)$/)?.[1];
    if (!system || platforms.includes(system)) fs.copyFileSync(path.join(SHELL, name), path.join(folder, name));
  }
  const index = path.join(folder, 'index.html');
  let html = fs.readFileSync(index, 'utf8');
  if (platforms.length) {
    const native = platforms.filter((name) => name !== 'web');
    html = html.replace('  "device": "phone",', `  "device": "phone",\n  "platforms": ${JSON.stringify(platforms)},`)
      .replace('<link rel="stylesheet" href="base.css">', ['base', ...native].map((name) => `<link rel="stylesheet" href="${name}.css">`).join('\n'))
      .replace('<script src="icons.js"></script>', ['icons', ...native.map((name) => `icons-${name}`)].map((name) => `<script src="${name}.js"></script>`).join('\n'));
  }
  let example = 'my'; // the second language of the example
  if (lang && lang !== 'en') {
    const turned = inLanguage(html, lang);
    html = turned.html;
    if (!turned.known) {
      example = undefined;
      console.log(`The example has no words in "${lang}" and stays in English: write yours straight away.`);
    }
  }
  fs.writeFileSync(index, html);
  const run = (...args) => execFileSync(process.execPath, [path.join(HERE, 'tokens.mjs'), ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
  if (!fs.existsSync(tokens)) {
    const script = { my: 'my', th: 'th', km: 'km', lo: 'lo', hi: 'hi', mr: 'hi', ne: 'hi', bn: 'bn', bo: 'bo', ar: 'ar', fa: 'ar', ur: 'ur' }[lang?.slice(0, 2)];
    const scripts = [...new Set([script, example])].filter(Boolean);
    run('new', '--accent', '#24292f', '--neutral', 'none', ...(scripts.length ? ['--script', scripts.join()] : []), '--out', tokens);
    console.log(`→ ${show(tokens)} (grey on purpose: settle the flow first, then \`tokens.mjs new --accent "#…"${script ? ` --script ${script}` : ''} --out ${show(tokens)} --force\`)`);
  }
  run('build', tokens, '--css', path.join(folder, 'tokens.css'));
  const faces = { ios: 'Inter', android: 'Roboto' };
  const missing = platforms.filter((name) => faces[name]).map((name) => faces[name]);
  if (missing.length) console.log(`The typeface of a phone is not on every computer: \`fonts.mjs ${show(folder)} ${missing.join(' ')}\` puts ${missing.length > 1 ? 'free ones' : 'a free one'} beside the page, so that everybody sees the same.`);
  console.log(`→ ${show(index)}: open it in a browser; the comments in it and at the top of shell.js say how screens, states and flows are written`);
}

// ------------------------------------------------------------------------------------------------ bundle

const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', svg: 'image/svg+xml', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm' };

function bundle(folder, { out: target, start, board }) {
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
  let page = fs.readFileSync(file, 'utf8');
  const settings = JSON.parse(page.match(/<script type="application\/json" id="prototype">([\s\S]*?)<\/script>/)?.[1] ?? '{}');
  const begin = board ? undefined : start ?? settings.start ?? [settings.flows?.[0]?.steps?.[0]].flat()[0] ?? page.match(/data-screen="([^"]+)"/)?.[1];
  if (begin && !page.includes(`data-screen="${begin.replace(/^#?\/?/, '').replace(/\?.*$/, '')}"`)) throw new UserError(`No screen "${begin}" to start with.`);
  if (settings.start !== begin) page = page.replace(/(<script type="application\/json" id="prototype">)[\s\S]*?(<\/script>)/, (all, open, close) => `${open}\n${JSON.stringify({ ...settings, start: begin }, null, 2)}\n${close}`);
  const html = page
    .replace(/<link\b[^>]*rel="?stylesheet"?[^>]*>/g, (tag) => { const name = tag.match(/href="([^"]+)"/)?.[1]; const found = name && read(name, folder); return found ? `<style>\n${inCss(fs.readFileSync(found, 'utf8'), path.dirname(found))}</style>` : tag; })
    .replace(/<script\b([^>]*)\bsrc="([^"]+)"([^>]*)><\/script>/g, (tag, before, name, after) => { const found = read(name, folder); return found ? `<script${before}${after}>\n${fs.readFileSync(found, 'utf8').replaceAll('</script', '<\\/script')}</script>` : tag; })
    .replace(/(<(?:img|source|video)\b[^>]*?\s(?:src|poster)=")([^"]+)"/g, (all, start, name) => `${start}${asData(name, folder)}"`);
  const out = path.resolve(target ?? `${path.resolve(folder)}.html`);
  fs.writeFileSync(out, html);
  console.log(`→ ${show(out)} (${Math.round(fs.statSync(out).size / 1024)} KB): opens ${begin ? `"${begin}", like the product; ?board behind the address shows every screen` : 'the board with every screen'}${outside.length ? `. Still loaded from the network: ${[...new Set(outside)].join(', ')}` : ''}`);
}

// ------------------------------------------------------------------------------------------------ texts and tests

/** Every text with its key, where it stands, and its words in every language, longest first. */
async function texts(folder, values) {
  const { browser, page, info } = await openPrototype(folder, values);
  try {
    const rows = await page.evaluate(() => {
      const { strings, languages } = window.prototype;
      const found = new Map();
      const note = (key, words, el) => {
        const entry = found.get(key) ?? { words, screens: new Set() };
        const screen = el.closest('[data-screen]')?.dataset.screen ?? (el.closest('[data-use]') ? 'shared part' : '');
        if (screen) entry.screens.add(screen);
        found.set(key, entry);
      };
      for (const el of document.querySelectorAll('*')) for (const { name, value } of [...el.attributes]) if (/^data-t(-|$)/.test(name)) note(value, name === 'data-t' ? el.textContent.trim() : el.getAttribute(name.slice(7)), el);
      for (const lang of languages.slice(1)) for (const key of Object.keys(strings[lang])) if (!found.has(key)) found.set(key, { words: '', screens: new Set(['(own script)']) });
      return [...found].map(([key, { words, screens }]) => [key, [...screens].join(' '), words, ...languages.slice(1).map((lang) => strings[lang][key] ?? '')]);
    });
    rows.sort((a, b) => Math.max(...b.slice(2).map((text) => text.length)) - Math.max(...a.slice(2).map((text) => text.length)));
    const cell = (text) => { const plain = text.replaceAll('\u2060', ''); return /[",\n]/.test(plain) ? `"${plain.replaceAll('"', '""')}"` : plain; }; // U+2060 only guides the line breaks on the screen
    // The mark at the start tells a spreadsheet that this is Unicode.
    write(path.resolve(values.out ?? path.join(folder, '..', 'TEXTS.csv')), `\ufeff${[['key', 'screens', ...info.languages], ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`);
    const own = rows.filter((row) => row[1] === '(own script)').length;
    const open = rows.filter((row) => row[1] !== '(own script)' && row.slice(2).some((text) => !text)).length;
    console.log(`${rows.length} texts in ${info.languages.join(', ')}${open ? `, ${open} of them not in every language` : ''}.${own ? ` ${own} belong to your own script: add their words in ${info.languages[0]} yourself.` : ''}`);
    return 0;
  } finally {
    await browser.close();
  }
}

/** The flows as tests for the finished product, in the words that were found while walking them. */
async function tests(folder, values) {
  const { browser, url, info } = await openPrototype(folder, values);
  try {
    if (!info.flows.length) throw new UserError('This prototype names no flows.');
    const [platform] = info.platforms;
    const flows = await walkAll(browser, { url, viewOf: windowFor(info), lang: info.languages[0], platform: platform === 'web' ? undefined : platform, screens: info.screens, flows: info.flows });
    const broken = flows.flatMap(({ problems }) => problems).filter(({ kind }) => kind === 'flow-broken');
    if (broken.length) throw new UserError(`These flows do not work in the prototype yet, so there is nothing to test: ${[...new Set(broken.map(({ what }) => what))].join('; ')}. Run check.`);
    const out = path.resolve(values.out ?? path.join(folder, '..', 'tests'));
    const quote = (text) => JSON.stringify(text);
    const outside = 'Nobody presses anything here: bring it into this state with test data.';
    const elsewhere = 'This opens another program, so it is not pressed here.';
    const start = (flow) => (flow.record[0].from === flows[0].record[0].from ? [] : [`Starts at "${flow.record[0].from}": get there with a link, a signed-in account or test data.`]);
    const site = values.url ?? (values.app ? null : 'http://localhost:3000');
    if (values.app) {
      // Maestro reads the words as a regular expression that must match the whole text.
      const words = (text) => quote(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      const type = ({ field, value, set }) => [`- tapOn: ${words(field)}`, ...(value === null ? [] : set === 'picker' ? [`# choose ${value} here`] : [set ? `- tapOn: ${words(value)}` : `- inputText: ${quote(value)}`])];
      flows.forEach((flow, i) => {
        const lines = [`appId: ${values.app}`, `name: ${quote(flow.name)}`, '---', '- launchApp:', '    clearState: true', ...start(flow).map((text) => `# ${text}`), ...flow.record.flatMap((step) => [
          ...(step.action ? [`# ${step.action}`] : []), ...(step.outside ? [`# ${outside}`] : []),
          ...(step.typed ?? []).flatMap(type), ...(step.typed?.some(({ value, set }) => value !== null && !set) ? ['- hideKeyboard'] : []),
          ...(step.pressed ?? []).flatMap(({ name, first, opens }) => { const seen = first === name ? words(name) : `${words(first).slice(0, -1)}.*"`; return opens ? [`# ${elsewhere}`, `- assertVisible: ${seen}`] : [`- tapOn: ${seen}`]; }), ...(step.sign ? [`- assertVisible: ${words(step.sign.text)}`] : []),
          ...(step.sees ?? []).map((text) => `- assertVisible: ".*${words(text).slice(1, -1)}.*"`),
        ])];
        write(path.join(out, `${String(i + 1).padStart(2, '0')}-${flow.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'flow'}.yaml`), `${lines.join('\n')}\n`);
      });
    }
    if (site) {
      const type = ({ field, value, set }) => `  await page.getByLabel(${quote(field)}).${value === null ? 'check()' : set === 'list' ? `selectOption(${quote(value)})` : `fill(${quote(value)})`};`;
      const step = ({ action, typed = [], pressed = [], sign, sees = [], outside: alone }) => [
        ...(action ? [`  // ${action}`] : []), ...(alone ? [`  // ${outside}`] : []), ...typed.map(type),
        ...pressed.flatMap(({ first, role, opens }) => {
          const control = `page.getByRole(${quote(role)}, { name: ${quote(first)} }).first()`;
          return opens ? [`  // ${elsewhere}`, `  await expect(${control}).${opens === true ? 'toBeVisible()' : `toHaveAttribute('href', ${quote(opens)})`};`] : [`  await ${control}.click();`];
        }),
        ...(sign ? [`  await expect(page.${sign.heading ? `getByRole('heading', { name: ${quote(sign.text)} })` : `getByText(${quote(sign.text)})`}.first()).toBeVisible();`] : []),
        ...sees.map((text) => `  await expect(page.getByText(${quote(text)}).first()).toBeVisible();`),
      ];
      const body = flows.map((flow) => [`test(${quote(flow.name)}, async ({ page }) => {`, `  await page.goto(${quote(site)});`, ...start(flow).map((text) => `  // ${text}`), ...flow.record.flatMap(step), '});'].join('\n'));
      write(path.join(out, 'flows.spec.ts'), `import { expect, test } from '@playwright/test';\n\n${body.join('\n\n')}\n`);
    }
    console.log('They look for the words of the prototype: give the product the same words or change them here, and give it the sample data the flows need.');
    return 0;
  } finally {
    await browser.close();
  }
}

// ------------------------------------------------------------------------------------------------

const OPTIONS = {
  new: { lang: { type: 'string' }, platform: { type: 'string' }, tokens: { type: 'string' } },
  check: { fast: { type: 'boolean' }, all: { type: 'boolean' }, screens: { type: 'string' }, dark: { type: 'boolean', default: true }, wide: { type: 'string' }, out: { type: 'string' }, browser: { type: 'string' } },
  bundle: { start: { type: 'string' }, board: { type: 'boolean' }, out: { type: 'string' } },
  texts: { out: { type: 'string' }, browser: { type: 'string' } },
  tests: { app: { type: 'string' }, url: { type: 'string' }, out: { type: 'string' }, browser: { type: 'string' } },
  parts: { framework: { type: 'string' }, out: { type: 'string' }, browser: { type: 'string' } },
};

await runMain(async () => {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || ['--help', '-h', 'help'].includes(command) || rest.includes('--help')) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return command ? 0 : 2;
  }
  if (!OPTIONS[command]) throw new UserError(`There is ${Object.keys(OPTIONS).join(', ')} (got "${command}").`);
  let parsed;
  try {
    parsed = parseArgs({ args: rest, allowPositionals: true, allowNegative: true, options: OPTIONS[command] });
  } catch (error) {
    throw new UserError(error.message);
  }
  const { values, positionals: [name] } = parsed;
  if (!name) throw new UserError(`Which folder? For example: node prototype.mjs ${command} design/prototype`);
  const folder = resultPath(name);
  if (command === 'new') { create(folder, values); return 0; }
  if (command === 'bundle') { bundle(folder, values); return 0; }
  if (command === 'parts') return writeParts(await openPrototype(folder, values), values, folder);
  return { check, texts, tests }[command](folder, values);
});
