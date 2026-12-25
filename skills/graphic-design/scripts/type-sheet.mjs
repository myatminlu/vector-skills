#!/usr/bin/env node
/**
 * Shows your real words in several fonts, side by side, and gets open fonts by name. Choose type by looking, not by name.
 *
 *   node type-sheet.mjs --words "Bring it / broken" --get "Bricolage Grotesque:800, Alfa Slab One, Padauk:700"
 *   node type-sheet.mjs --words "မနက် ၆ နာရီ" fonts/*.ttf brand/Own-Bold.otf
 *
 * Options
 *   --words <text>   the headline as it will be set; " / " starts a new line. Several scripts are fine
 *   --label <text>   small text to try as well (a date, an address), default digits and signs
 *   --get <list>     fonts by name with a weight, comma separated: "Name:700", in italic "Name:700i". They come from Fontsource
 *                    on the npm registry (Google Fonts and other open fonts), as static .ttf with their licence
 *   --into <dir>     where they go, default fonts; writes fonts.css there, ready to link
 *   --out <dir>      default artwork                 --browser <path>
 *
 * Writes type-sheet.jpg. Says which letters a font does not have, the lowest line height at which your lines do not touch (in
 * scripts with signs above and below: at which a tenth of the type size stays free), how large a second script must be set to
 * look equal, the licence and what the file allows, and whether it is a variable font (which a PDF stores as drawings).
 * Exit code: 0 fine, 1 a font has only part of a script, 2 it could not run.
 *
 * It cannot read a licence for you: a font that was bought or found has its own terms.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { launch, runMain, UserError } from './lib/browser.mjs';
import { fetchFont, readFont } from './lib/font.mjs';
import { tallScript } from './lib/measure.mjs';
import { drawHtml } from './lib/review.mjs';
import { escapeHtml } from './lib/sheet.mjs';

const show = (file) => path.relative(process.cwd(), file) || '.';
// The letter whose height is what the x-height is in Latin.
const BODY = [[/\p{Script=Myanmar}/u, 'က'], [/\p{Script=Thai}/u, 'น'], [/\p{Script=Khmer}/u, 'ក'], [/\p{Script=Lao}/u, 'ນ'], [/\p{Script=Devanagari}/u, 'क']];

// Line height for reading: our working values, the same as in references/scripts-and-fonts.md.
const READING = { Burmese: [1.7, 1.9], Khmer: [1.7, 1.9], 'Arabic script': [1.6, 1.8], Thai: [1.6, 1.6], Lao: [1.6, 1.6], 'Indic script': [1.6, 1.6] };

const SCRIPTS = ['Latin', 'Myanmar', 'Thai', 'Khmer', 'Lao', 'Devanagari', 'Bengali', 'Tamil', 'Sinhala', 'Arabic', 'Hebrew', 'Greek', 'Cyrillic', 'Han', 'Hiragana', 'Katakana', 'Hangul'];

/** Runs in the page: how far the ink of every line goes above and below its base line, as shares of the font size. */
async function measure(fonts, lines, body) {
  const pen = document.createElement('canvas').getContext('2d');
  const all = [];
  for (const { css, sample } of fonts) {
    await document.fonts.load(css.replace('SIZE', '20px'), sample);
    pen.font = css.replace('SIZE', '200px');
    const ink = (text) => { const m = pen.measureText(text); return { up: m.actualBoundingBoxAscent / 200, down: m.actualBoundingBoxDescent / 200, width: (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) / 200 }; };
    all.push({ lines: lines.map(ink), x: ink('x').up, capitals: ink('H').up, body: body ? ink(body).up : 0 });
  }
  return all;
}

process.stdout.on('error', () => {}); // "| head" stops reading early; the files are finished all the same
await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: { words: { type: 'string' }, label: { type: 'string', default: '0123456789 & ? ! % – 06:30' }, get: { type: 'string' }, into: { type: 'string', default: 'fonts' }, out: { type: 'string', default: 'artwork' }, browser: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) {
    throw new UserError(error.message);
  }
  const { values, positionals } = parsed;
  if (values.help || (!positionals.length && !values.get)) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  if (!values.words?.trim()) throw new UserError('--words is missing: the headline you want to set. Fonts look alike until they carry your own words.');
  const lines = values.words.split(/\s+\/\s+|\n/).map((line) => line.trim()).filter(Boolean);
  const text = `${lines.join(' ')} ${values.label}`;

  // One entry for every font: its files, and the name it gets on the sheet.
  const fonts = [];
  const [sheetCss, folder] = [[], path.resolve(values.into)];
  for (const wish of (values.get ?? '').split(',').map((one) => one.trim()).filter(Boolean)) {
    const [, name, weight, italic] = wish.match(/^(.+?)(?::(\d{3})?(i)?)?$/) ?? [];
    const got = await fetchFont({ name, weight: weight && Number(weight), italic: !!italic, text }, folder);
    fonts.push({ ...got, title: `${got.family} ${got.weight}${got.italic ? ' italic' : ''}` });
    sheetCss.push(...got.css);
  }
  if (sheetCss.length) {
    const file = path.join(folder, 'fonts.css');
    const known = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
    fs.writeFileSync(file, `${[...new Set([...known, ...sheetCss])].join('\n')}\n`);
  }
  for (const file of positionals) {
    if (!fs.existsSync(file)) throw new UserError(`No such file: ${file}`);
    const about = readFont(file);
    const own = about?.family ?? path.basename(file);
    // Files of one family and weight that hold different letters belong together.
    const same = about && fonts.find((one) => one.given && one.family === own && one.style === about.style && !one.files.includes(file));
    if (same) same.files.push(file); else fonts.push({ given: true, family: own, style: about?.style, weight: about?.weight ?? 400, italic: /italic/i.test(about?.style ?? ''), files: [file], title: `${own}${about ? ` ${about.style}` : ''}` });
  }

  let lacking = 0;
  const wanted = [...new Set([...new Intl.Segmenter().segment(text)].flatMap(({ segment }) => [...segment]))].filter((c) => c.trim() && !/[\u200b-\u200d\u2060\ufe00-\ufe0f]/.test(c));
  const body = BODY.find(([script]) => script.test(text))?.[1];
  const browser = await launch({ browser: values.browser });
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'type-'));
  try {
    fonts.forEach((font, i) => {
      font.id = `sheet-${i}`;
      font.about = font.files.map(readFont);
      font.missing = font.about.every(Boolean) ? wanted.filter((c) => !font.about.some(({ letters }) => letters.has(c.codePointAt(0)))) : [];
      font.faces = font.files.map((file, k) => {
        const codes = font.about[k] && [...font.about[k].letters].filter((code) => wanted.some((c) => c.codePointAt(0) === code) || code === 120 || code === 72 || code === body?.codePointAt(0));
        return `@font-face{font-family:"${font.id}";src:url("${pathToFileURL(path.resolve(file)).href}");${codes?.length && font.files.length > 1 ? `unicode-range:${codes.map((code) => `U+${code.toString(16)}`).join(',')}` : ''}}`;
      }).join('');
    });
    const page = await browser.newPage({ width: 400, height: 200 });
    const probe = path.join(temp, 'probe.html'); // a page without a file of its own may not load fonts from the disk
    fs.writeFileSync(probe, `<!doctype html><meta charset="utf-8"><style>${fonts.map(({ faces }) => faces).join('')}</style>`);
    await page.goto(probe, { settle: 0 });
    const sizes = await page.evaluate(measure, fonts.map(({ id }) => ({ css: `SIZE "${id}"`, sample: `${text}x${body ?? ''}` })), lines, body);
    await page.close();

    // What a font does not have, another one draws in its place: its height says nothing about this one.
    const has = ({ about }, letter) => about.some((file) => file?.letters.has(letter.codePointAt(0)));
    const latin = fonts.findIndex((font) => has(font, 'x') && !font.missing.some((c) => /\p{Script=Latin}/u.test(c)));
    const cards = fonts.map((font, i) => {
      const { lines: ink, x, capitals, body: height } = sizes[i];
      const [first] = font.about;
      const spread = (list) => Math.max(...list.map((line, k) => line.down + (list[k + 1] ?? line).up));
      const tight = spread(ink);
      console.log(`→ ${font.title}  ${font.licence ?? (first ? (first.licenceUrl || first.licence || 'no licence in the file').replace(/\s+/g, ' ').slice(0, 90) : 'WOFF2: only shown, not read')}`);
      // A font without a whole script is one half of a pair. A font that has a script only in part is a trap.
      const list = (letters) => `${letters.slice(0, 16).join(' ')}${letters.length > 16 ? ` and ${letters.length - 16} more` : ''}`;
      const scripts = SCRIPTS.map((name) => ({ name: name === 'Myanmar' ? 'Burmese' : name, all: wanted.filter((c) => new RegExp(`\\p{Script=${name}}`, 'u').test(c)) })).filter(({ all }) => all.length).map((one) => ({ ...one, lost: one.all.filter((c) => font.missing.includes(c)) }));
      const partly = scripts.filter(({ all, lost }) => lost.length && lost.length < all.length);
      const without = scripts.filter(({ all, lost }) => lost.length === all.length);
      const signs = font.missing.filter((c) => !scripts.some(({ all }) => all.includes(c)));
      if (partly.length || (scripts.length && without.length === scripts.length)) { lacking += 1; console.log(`  ✖ it lacks ${list((partly.length ? partly : without).flatMap(({ lost }) => lost))}: another font would draw them in the middle of your words`); }
      else if (without.length) console.log(`  · no ${without.map(({ name }) => name).join(' and ')} in it: it needs a partner for that`);
      if (signs.length) console.log(`  ! no ${list(signs)} in it: the partner font has to draw them`);
      const pair = body && has(font, body) && i !== latin && latin >= 0 ? `next to ${fonts[latin].title} set it at ${Math.round((sizes[latin].x / height) * 100)}% (size-adjust)` : '';
      // Only the lines it can write itself: a stand-in is as high as it likes.
      const own = lines.map((line, k) => ({ line, ink: ink[k] })).filter(({ line }) => !scripts.some(({ lost }) => lost.some((c) => line.includes(c))));
      const tall = own.map(({ line }) => tallScript(line)).find(Boolean);
      const least = own.length ? Math.ceil((spread(own.map((one) => one.ink)) + (tall ? 0.1 : 0)) * 100) / 100 : 0;
      const heights = [['x-height', 'x', x], ['capitals', 'H', capitals]].filter(([, letter]) => has(font, letter)).map(([what, , value]) => `${what} ${value.toFixed(2)}`);
      const [low, high] = READING[tall]?.map((value) => Math.max(value, least)) ?? [];
      const facts = [heights.length && `${heights.join(', ')} of the size`, least && `these words need line-height ${least.toFixed(2)} or more${low ? ` (${tall}: ${low}${high > low ? ` to ${high}` : ''} for running text)` : ''}`, pair].filter(Boolean);
      if (facts.length) console.log(`  · ${facts.join('; ')}`);
      if (first && first.embedding !== 'allowed') console.log(`  ! the file allows embedding: ${first.embedding}. Read its licence before you use it in a PDF, a website or an app`);
      if (font.given && first && !first.licence && !first.licenceUrl) console.log('  ! no licence inside: find out where it comes from before a client pays for work with it');
      if (first?.axes.length) console.log(`  · variable font (${first.axes.join(', ')}). In a PDF its letters become drawings; for print use a static file`);
      const width = Math.max(...ink.map((line) => line.width));
      const size = Math.min(660 / width, 400 / (lines.length * tight)); // all equally wide, as they would be on a poster
      const marked = (text, tag) => [...text].map((c) => (font.missing.includes(c) ? `<${tag} style="fill:#d0021b;color:#d0021b">${escapeHtml(c)}</${tag}>` : escapeHtml(c))).join('');
      // Every line is placed by its ink, so that nothing of it hides behind the next one.
      const rows = lines.map((line, k) => `<text x="0" y="${((ink[0].up + k * (tight + 0.04)) * size).toFixed(1)}">${marked(line, 'tspan')}</text>`).join('');
      const tallest = (ink[0].up + (lines.length - 1) * (tight + 0.04) + ink.at(-1).down) * size;
      return `<figure class="card"><svg width="662" height="${Math.ceil(tallest)}" style="font:${size.toFixed(1)}px '${font.id}'">${rows}</svg><div class="label" dir="auto" style="font:17px/1.7 '${font.id}'">${marked(lines.join(' '), 'span')}<br>${marked(values.label, 'span')}</div><figcaption><b>${escapeHtml(font.title)}</b> ${Math.round(size)} px${font.missing.length ? ', red: letters it does not have' : ''}</figcaption></figure>`;
    });
    const sheet = path.join(path.resolve(values.out), 'type-sheet.jpg');
    fs.mkdirSync(path.dirname(sheet), { recursive: true });
    const css = `<style>${fonts.map(({ faces }) => faces).join('')}main{display:grid;grid-template-columns:1fr 1fr;gap:20px}.card{background:#fff;padding:26px 28px 14px;overflow:hidden}.card svg{display:block;overflow:visible;fill:#111;margin:4px 0 18px}.label{color:#333}figcaption{color:#666;font-size:14px;border-top:1px solid #ddd;margin-top:12px}h1{font-family:Inter,'Segoe UI',Helvetica,${fonts.map(({ id }) => `'${id}'`).join(',')},sans-serif}</style>`;
    await drawHtml(browser, sheet, `${css}<h1>${escapeHtml(lines.join(' / '))}</h1><main>${cards.join('')}</main>`);
    if (sheetCss.length) console.log(`→ the font files, their licences and fonts.css are in ${show(folder)}`);
    console.log(`→ look at ${show(sheet)}`);
  } finally {
    await browser.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
  console.log(lacking ? `✖ ${lacking} of ${fonts.length} fonts lack letters of your words` : `✓ ${fonts.length} font${fonts.length > 1 ? 's' : ''}, no letter is missing by surprise. Which one sounds like the subject?`);
  return lacking ? 1 : 0;
});
