#!/usr/bin/env node
/**
 * A clickable prototype in plain HTML: start one, look at every screen of it, walk its flows, send it to someone.
 *
 *   node prototype.mjs new design/prototype [--lang my] [--platform ios,android] [--tokens design/tokens.json]
 *   node prototype.mjs check design/prototype [--fast] [--screens cart,pay] [--no-dark] [--wide 1280] [--all] [--out design/review]
 *   node prototype.mjs bundle design/prototype [--start home] [--board] [--out design/prototype.html]
 *   node prototype.mjs texts design/prototype [--out design/TEXTS.csv | --in design/TEXTS.csv]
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
 * `bundle` puts everything into one HTML file for others. It opens as the product, on the first screen of the first flow or
 * on the one that --start names; ?board behind its address shows the board with every screen, --board makes that the first
 * view. In a window of 1000 px or more a guide stands beside it, with the flows to try step by step; `"guide": false` in the
 * first JSON block of the page leaves it out. What is only for you stays out as well: the comments of the page and the styles,
 * and the reasons in "decided". Those in your own scripts go with it. A picture gets in when a page, a style or a script names
 * its file in full; the others are listed.
 * To try it on a phone put the file at a web address: an iPhone opens an HTML file out of a mail as a preview in which, as
 * its users report, scripts do not run.
 * `texts` writes every text in every language as a table for a spreadsheet, in the order of the screens, with what a
 * translator has to know. --in takes a corrected table back: its words go into index.html, and what has changed is listed.
 * A new column such as "Thai (th)" adds a language.
 * `tests` writes each flow as a test for the finished product, with the words of this prototype: Maestro for an app
 * (--app), Playwright for a website (--url). A test says at its top what the product needs so that it can run, such as a
 * test build in which the seat is taken. What the product will not have, such as the payment page of another company
 * (data-only-model), is neither pressed nor expected.
 * `parts` lists what every screen of an iPhone or Android design consists of, with the name of each part in the framework
 * it will be built with, the way out of each page and sheet, the icons, and the own parts (data-own) with what they owe.
 * Without --framework it takes the one that <html data-framework="expo"> names.
 *
 * check, texts, tests and parts use the installed Chrome, Edge, Brave or Chromium; --browser <path> names another one.
 * Exit code of check: 0 nothing that must be fixed, 1 something must be fixed, 2 it could not run.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { resultPath, runMain, UserError } from './lib/browser.mjs';
import { writeTests } from './lib/flow-tests.mjs';
import { writeParts } from './lib/parts.mjs';
import { commentsIn, encodeValue, fileOf, lineOf, PARTS_OF_CSS, patch, readElements, says, unquoted } from './lib/markup.mjs';
import { check, openPrototype } from './lib/prototype-check.mjs';
import { takeTexts, writeTexts } from './lib/texts.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHELL = path.join(HERE, '..', 'assets', 'prototype');
const show = (file) => path.relative(process.cwd(), file) || '.';
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); console.log(`→ ${show(file)}`); };

// ------------------------------------------------------------------------------------------------ new

/** What the guide, the board and the table of texts say about the example, in the first languages it has words for. */
const ABOUT = {
  my: (word) => ({
    'Saved books': word['books.title'], Book: 'စာအုပ်',
    'Remove a book by mistake and get it back': 'စာအုပ်ကို မှားဖယ်မိပြီး ပြန်ယူခြင်း', 'Nothing is lost by one wrong tap.': 'တစ်ချက် မှားနှိပ်မိလည်း ဘာမှ မပျောက်ပါ။',
    'taps a book': 'စာအုပ်တစ်အုပ်ကို နှိပ်ပါ', 'taps Remove': `“${word['book.remove']}” ကို နှိပ်ပါ`, confirms: 'အတည်ပြုပါ', 'taps Undo': `“${word['books.undo']}” ကို နှိပ်ပါ`,
  }),
};

/** The example in another first language: its words change places with the English ones. */
function inLanguage(html, lang) {
  const block = html.match(/<script type="application\/json" id="strings">([\s\S]*?)<\/script>/);
  const words = JSON.parse(block[1]);
  const theirs = words[lang];
  if (!theirs) return { html: html.replace('<html lang="en">', `<html lang="${lang}">`).replace(block[0], '<script type="application/json" id="strings">\n{}\n</script>'), known: false };
  const english = {};
  // A word that this language does not have stands in a comment of the page, as an example of how things are written.
  const swap = (key, text) => { if (theirs[key] === undefined) return text; english[key] ??= text; return theirs[key]; };
  const about = Object.entries(ABOUT[lang]?.(theirs) ?? {}).reduce((page, [text, own]) => page.replaceAll(`"${text}"`, () => `"${own}"`).replace(`<title>${text}<`, () => `<title>${own}<`), html);
  const turned = about.replace('<html lang="en">', `<html lang="${lang}">`)
    .replace(/(<[^>]*\sdata-t="([^"]+)"[^>]*>)([^<]+)/g, (all, tag, key, text) => tag + swap(key, text))
    .replace(/(\s([\w-]+)=")([^"]*)("(?=[^>]*\sdata-t-\2="([^"]+)"))/g, (all, start, name, text, end, key) => start + swap(key, text) + end);
  // What stands in no page stays in the block, in the first language as well: the guide reads the names of the states there.
  const rest = Object.fromEntries(Object.entries(theirs).filter(([key]) => english[key] === undefined));
  const { [lang]: gone, en, ...others } = words;
  const turnedWords = { [lang]: rest, en: { ...english, ...en }, ...others };
  return { html: turned.replace(block[1], () => `\n${JSON.stringify(turnedWords, null, 2)}\n`), known: true };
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
const PICTURE = /\.(png|jpe?g|webp|avif|gif|svg|mp4|webm)$/i;
/** A picture named in a script: between quotes, the nearest two of a kind, or in url( ) without any. */
const NAMED_IN_CODE = [/(["'`])((?:(?!\1)[^\n<>{}])+\.(?:png|jpe?g|webp|avif|gif|svg|mp4|webm))\1/gi, /(url\()([^\s"'`()<>{}]+\.(?:png|jpe?g|webp|avif|gif|svg|mp4|webm))(?=\))/gi];

/** Styles in the blocks that mean the same as the conditions behind an @import: layer(…), supports(…), then the media. */
function inBlocks(css, conditions) {
  const [, layer, name, supports, media] = conditions.match(/^\s*(layer\b(?:\(([^)]*)\))?)?\s*(?:supports\(((?:[^()]|\([^()]*\))*)\))?\s*([\s\S]*?)\s*$/);
  const blocks = [media && `@media ${media}`, supports && `@supports (${supports})`, layer && `@layer ${name ?? ''}`];
  return blocks.filter(Boolean).reduce((text, block) => `${block} {\n${text}\n}`, css);
}

/** Comments are for whoever works on a file; the reader of the bundle gets none. The head with a licence travels with its code. */
const licence = (comment) => (/^\S{2,4}!|@licen[cs]e|@preserve|\b[A-Z]\w+ Licen[cs]e\b|Licen[cs]ed under|Copyright/.test(comment) ? comment : '');
/** A script of the shell without the comments that have lines of their own. */
const withoutComments = (code) => code.replace(/^[ \t]*(?:\/\/.*|\/\*(?:(?!\*\/)[\s\S])*\*\/)[ \t]*\n/gm, licence);

function bundle(folder, { out: target, start, board }) {
  const index = path.join(folder, 'index.html');
  if (!fs.existsSync(index)) throw new UserError(`No index.html in ${show(folder)}.`);
  const page = fs.readFileSync(index, 'utf8');
  const outside = new Set(); // what comes from the network
  const inside = new Set(); // the files that are in the bundle
  /** The file that is named at this place of `from`, or null when the name leads somewhere else. */
  const locate = (name, from, line) => {
    if (/^(https?:|\/\/)/.test(name)) { outside.add(name); return null; }
    if (/^(data:|#|blob:)|[{}]/.test(name)) return null; // with braces it is a place for a script to fill in
    const found = fileOf(name, from);
    if (!fs.existsSync(found)) throw new UserError(`${show(from)}, line ${line}: there is no file ${name}.`);
    return found;
  };
  const data = (file) => { inside.add(file); return `data:${TYPES[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream'};base64,${fs.readFileSync(file).toString('base64')}`; };
  /** Styles with their pictures, their fonts and the sheets they import in them. `lineAt` tells in which line of the file a place stands. */
  const styles = (css, from, lineAt = (at) => lineOf(css, at), above = [from]) => css.replace(PARTS_OF_CSS, (all, ...found) => {
    if (all.startsWith('/*')) return licence(all);
    const { imports, when, url } = found.at(-1);
    const name = unquoted(imports ?? url);
    const file = name && locate(name, from, lineAt(found.at(-3)));
    if (!file) return all;
    if (!imports) return `url("${data(file)}")`;
    return above.includes(file) ? '' : inBlocks(styles(fs.readFileSync(file, 'utf8'), file, undefined, [...above, file]), when);
  });
  /** The designer's own code with its pictures in it: a string counts as a file only when there is one of that name. */
  const embed = (code) => NAMED_IN_CODE.reduce((text, names) => text.replace(names, (all, before, name) => { const found = fileOf(name, index); return fs.existsSync(found) ? `${before}${data(found)}${all.slice(before.length + name.length)}` : all; }), code);
  const script = (file, attributes = '') => {
    const code = fs.readFileSync(file, 'utf8');
    const text = fs.existsSync(path.join(SHELL, path.basename(file))) ? withoutComments(code) : embed(code);
    return `<script${attributes}>\n${text.replaceAll('</script', '<\\/script')}</script>`;
  };
  /** The guide beside the phones, for a shell that calls it: the shell loads it by itself, but in one file it has to stand before it. */
  const guideOf = (shell) => {
    const guide = [folder, SHELL].map((place) => path.join(place, 'guide.js')).find((file) => fs.existsSync(file));
    return guide && fs.readFileSync(shell, 'utf8').includes('prototypeGuide') ? `${script(guide)}\n` : '';
  };

  const settings = JSON.parse(page.match(/<script type="application\/json" id="prototype">([\s\S]*?)<\/script>/)?.[1] ?? '{}');
  const begin = board ? undefined : start ?? settings.start ?? [settings.flows?.[0]?.steps?.[0]].flat()[0] ?? page.match(/data-screen="([^"]+)"/)?.[1];
  if (begin && !page.includes(`data-screen="${begin.replace(/^#?\/?/, '').replace(/\?.*$/, '')}"`)) throw new UserError(`No screen "${begin}" to start with.`);

  const pieces = commentsIn(page).map(({ from, to }) => ({ from, to, text: licence(page.slice(from, to)) }));
  const elements = readElements(page);
  const later = []; // scripts with "defer" run when the whole page is there; written into the page they would not wait
  for (const element of elements) {
    const { name, attributes, at, start: from, end: to } = element;
    const line = lineOf(page, at);
    const file = (attribute) => (says(element, attribute) ? locate(says(element, attribute), index, line) : null);
    const style = attributes.get('style');
    if (style?.value.includes('url(')) pieces.push({ ...style, text: `"${encodeValue(styles(style.value, index, () => line))}"` });
    if (name === 'link' && /\bstylesheet\b/i.test(says(element, 'rel') ?? '')) {
      const found = file('href');
      if (found) pieces.push({ from: at, to: from, text: `<style${says(element, 'media') ? ` media="${says(element, 'media')}"` : ''}>\n${styles(fs.readFileSync(found, 'utf8'), found)}</style>` });
    } else if (name === 'style') pieces.push({ from, to, text: styles(page.slice(from, to), index, (place) => lineOf(page, from + place)) });
    else if (name === 'script' && says(element, 'id') === 'prototype') {
      const { decided, ...rest } = settings; // the reasons are the designer's own
      pieces.push({ from, to, text: `\n${JSON.stringify({ ...rest, start: begin }, null, 2).replaceAll('</', '<\\/')}\n` });
    } else if (name === 'script') {
      const found = file('src');
      const others = [...attributes].filter(([key]) => !['src', 'defer', 'async'].includes(key)).map(([key, { value }]) => ` ${key}${value ? `="${encodeValue(value)}"` : ''}`).join('');
      const before = found && path.basename(found) === 'shell.js' ? guideOf(found) : '';
      const waits = found && ['defer', 'async'].some((key) => attributes.has(key));
      if (waits) later.push(script(found, others));
      pieces.push(found ? { from: at, to: page.indexOf('>', to) + 1, text: waits ? '' : before + script(found, others) } : { from, to, text: embed(page.slice(from, to)) });
    } else if (/^(img|source|video|audio)$/.test(name)) {
      for (const attribute of ['src', 'poster']) { const found = file(attribute); if (found) pieces.push({ ...attributes.get(attribute), text: `"${data(found)}"` }); }
      const sizes = says(element, 'srcset')?.replace(/(^|,)(\s*)(\S*[^\s,])/g, (all, comma, space, picture) => { const found = locate(picture, index, line); return `${comma}${space}${found ? data(found) : picture}`; });
      if (sizes) pieces.push({ ...attributes.get('srcset'), text: `"${encodeValue(sizes)}"` });
    } else if (name === 'image' || (name === 'link' && /\bicon\b/i.test(says(element, 'rel') ?? ''))) {
      const found = file('href');
      if (found) pieces.push({ ...attributes.get('href'), text: `"${data(found)}"` });
    }
  }
  if (later.length) { const { end } = elements.find(({ name }) => name === 'body') ?? { end: page.length }; pieces.push({ from: end, to: end, text: `${later.join('\n')}\n` }); }
  const out = path.resolve(target ?? `${path.resolve(folder)}.html`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, patch(page, pieces));
  console.log(`→ ${show(out)} (${Math.round(fs.statSync(out).size / 1024)} KB): opens ${begin ? `"${begin}", like the product; ?board behind the address shows every screen` : 'the board with every screen'}${outside.size ? `. Still loaded from the network: ${[...outside].join(', ')}` : ''}`);
  const left = fs.readdirSync(folder, { recursive: true }).map((name) => path.resolve(folder, name)).filter((file) => PICTURE.test(file) && !inside.has(file));
  if (left.length) console.log(`Not in it, because nothing names them in full: ${left.map(show).join(', ')}.`);
}

// ------------------------------------------------------------------------------------------------

const OPTIONS = {
  new: { lang: { type: 'string' }, platform: { type: 'string' }, tokens: { type: 'string' } },
  check: { fast: { type: 'boolean' }, all: { type: 'boolean' }, screens: { type: 'string' }, dark: { type: 'boolean', default: true }, wide: { type: 'string' }, out: { type: 'string' }, browser: { type: 'string' } },
  bundle: { start: { type: 'string' }, board: { type: 'boolean' }, out: { type: 'string' } },
  texts: { in: { type: 'string' }, out: { type: 'string' }, browser: { type: 'string' } },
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
  if (command === 'tests') return writeTests(await openPrototype(folder, values), values, folder);
  if (command === 'texts') return values.in ? takeTexts(folder, path.resolve(values.in)) : writeTexts(folder, values);
  return check(folder, values);
});
