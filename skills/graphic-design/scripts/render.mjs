#!/usr/bin/env node
/**
 * Renders artwork (HTML or SVG) at the exact size of each format, checks what can be measured, and makes sheets to look at.
 *
 *   node render.mjs poster.html --for ig-portrait,ig-square,story --review    one layout per format, each with a sheet
 *   node render.mjs poster.html --size 1080x1350                               any size in pixels
 *   node render.mjs flyer.html --for a5 --review                               a PDF for print with trim and bleed box
 *   node render.mjs card.html --mm 90x54 --bleed 3 --ink "#c8102e=C0 M100 Y80 K5"
 *   node render.mjs sticker.html --mm 60x60 --round --review                   a round piece, with its cut line in a second PDF
 *   node render.mjs logo.svg logo-white.svg --type svg,pdf,png --scale 3       files of a logo, its text as outlines
 *   node render.mjs --list                                                     every format and set in assets/sizes.json
 *
 * Options
 *   --review            one sheet per piece: marked, as people see it, tiny, without words, squinted at, grey, colour-blind,
 *                       by size, weakest text, and of two languages each one alone
 *   --copy <file>       the approved words, one line for what belongs together; compares them word for word, digit for digit.
 *                       brief.md#social takes the words for one piece: the block that begins with ```copy social
 *   --close <x,y>       repeatable: a place, x% from the left and y% from the top, at four times the size people see it, for
 *                       where shapes meet or end near the edge. Of several pieces in one page: --close back:40,62
 *   --beside <a,b,…>    pictures it will be seen next to, on the review sheet
 *   --type <t,…>        png, jpg, webp, pdf, svg or ico. Without it: PDF for paper, else PNG, or JPEG when PNG is too heavy
 *   --scale <n>         n times the pixels for the same layout
 *   --transparent       leave the ground empty where the artwork paints nothing (logos, stickers, icon layers: always)
 *   --quality <1-100>   JPEG and WebP (default 92; lowered by itself when the format has a weight limit)
 *   --ppi <n>           with --type png or jpg for a paper format (default 300)
 *   --distance <m>      how far away a printed piece is read (default from sizes.json)
 *   --bleed <mm>, --safe <mm>   default 3 and 3
 *   --round             with --mm: the paper is cut to a circle, and words are measured against it. Its PDF comes with a second
 *                       one that holds the cut line alone, in the spot colour CutContour or --cut <the shop's name for it>.
 *                       --type png --bleed 0 makes the finished piece without its corners, to show it
 *   --ink <colour=ink>  PDF only, repeatable: "#1a2b3c=C90 M70 Y30 K40", "#17191b=K100", "#c8a24a=spot:PANTONE 871 C/C20 M36 Y79 K8"
 *                       or a file with one of them in each line; in a brief it is the block that begins with ```ink.
 *                       "#17191b=K100 overprint" is printed over the colours below it instead of leaving them out
 *   --out <dir>         default artwork        --browser <path>
 *
 * The page learns its format from <html data-format data-shape data-print data-round> and from --w --h --bleed --safe-top/
 * right/bottom/left, so one file can lay itself out differently for each. Several pieces in one page: data-artboard="front";
 * on paper they become the pages of one PDF. Ornament made of letters: data-decor. A logo, button or code that must stay in
 * the safe area: data-keep. Drawn letters: data-reads="Our name" tells --copy what they say.
 *
 * Writes <name>-<format>.png (or .jpg, .pdf …), <name>-<format>-review.jpg and, for several pieces, an overview. An SVG
 * without --for, --size or --mm is a mark at its own size and keeps its name: logo.svg, logo.pdf, logo-1800x600.png.
 * Needs Chrome, Edge, Brave or Chromium. Exit code: 0 fine, 1 something must be fixed, 2 it could not run.
 *
 * It measures text, fonts, pictures and edges. Whether the idea is good, whether the picture fits the words and whether
 * the words are true it cannot see: open the sheet and judge.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { fontList, format, inspect, isFlat, openArtwork, PX, svgSize, TABLE } from './lib/artwork.mjs';
import { launch, runMain, UserError } from './lib/browser.mjs';
import { parseColor, toHex } from './lib/color.mjs';
import { approvedWords, readRuns, reportWords } from './lib/copy-check.mjs';
import { decodePng, encodeIco, encodeJpeg, encodePng, jpegBlocks, jpegUnder, readImage, withChannels } from './lib/image.mjs';
import { MM, openPdf, patchPdf, roundCut, walkPage } from './lib/pdf.mjs';
import { CLOSE, closeSheet, overviewSheet, reviewSheet } from './lib/review.mjs';
import { svgCopy } from './lib/svg-copy.mjs';

const show = (file) => path.relative(process.cwd(), file) || '.';
const typed = (file) => (/[^\w./\\:-]/.test(show(file)) ? `"${show(file)}"` : show(file)); // ready to be pasted into a shell
const kb = (bytes) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(1)} MB`);
const LARGEST = 100e6; // pixels; from about 120 million on Chrome leaves blank tiles without saying so

function list() {
  const { formats, sets, checked } = TABLE;
  const row = ([key, f]) => `  ${key.padEnd(26)} ${(f.mm ? `${f.mm.join(' x ')} mm` : `${f.size.map((n) => Math.round(n * (f.scale ?? 1))).join(' x ')}`).padEnd(16)} ${f.name}${f.max ? ` · up to ${kb(f.max)}` : ''}`;
  console.log(`Checked ${checked}. The page behind "source" in assets/sizes.json decides on the day of the job.\n${Object.entries(formats).map(row).join('\n')}\n\nSets\n${Object.entries(sets).map(([key, names]) => `  ${key.padEnd(26)} ${names.join(', ')}`).join('\n')}`);
}

// ------------------------------------------------------------------------------------------------ files

/** "C0 M100 Y80 K5", "K100 overprint" or "spot:NAME/C.. M.. Y.. K.." → what patchPdf takes. `listed`: it stands in a file, which may serve several pieces. */
function readInks(entries, paper) {
  const inks = new Map();
  if (paper) {
    inks.set('#000000', { cmyk: [0, 0, 0, 1], own: true }); // small black type must not be made of four inks
    inks.set('#ffffff', { cmyk: [0, 0, 0, 0], own: true });
  }
  const all = entries.flatMap((entry) => {
    if (entry.includes('=')) return [{ entry }];
    if (!fs.existsSync(entry)) throw new UserError(`--ink "${entry}" is neither an ink such as "#17191b=K100" nor a file.`);
    const text = fs.readFileSync(entry, 'utf8');
    const rows = (text.match(/^```ink[^\n]*\n([\s\S]*?)^```/m)?.[1] ?? text).split(/\r?\n/).filter((row) => /^\s*\S+\s*=/.test(row));
    if (!rows.length) throw new UserError(`${entry} holds no line such as #17191b=K100.`);
    return rows.map((row) => ({ entry: row, listed: true }));
  });
  for (const { entry, listed } of all) {
    const [, colour, words] = entry.match(/^\s*([^=]+?)\s*=\s*(.+)$/) ?? [];
    const [ink, overprint] = [words?.replace(/\s+overprint\s*$/i, ''), /\soverprint\s*$/i.test(words)];
    const [, spot, mix] = ink?.match(/^spot:([^/]+)\/(.+)$/i) ?? [null, undefined, ink];
    const parts = Object.fromEntries([...(mix ?? '').matchAll(/([CMYK])\s*(\d+(?:\.\d+)?)/gi)].map(([, letter, value]) => [letter.toUpperCase(), Number(value) / 100]));
    if (!Object.keys(parts).length || Object.values(parts).some((value) => value > 1)) throw new UserError(`--ink "${entry}" is not clear. Write "#c8102e=C0 M100 Y80 K5" or "#c8a24a=spot:PANTONE 871 C/C20 M36 Y79 K8".`);
    let hex;
    try { hex = toHex(parseColor(colour)); } catch { throw new UserError(`--ink: "${colour}" is not a colour.`); }
    const cmyk = ['C', 'M', 'Y', 'K'].map((letter) => parts[letter] ?? 0);
    if (overprint && !spot && !cmyk.some(Boolean)) throw new UserError(`--ink "${entry}": white that overprints vanishes on the press.`);
    inks.set(hex, { cmyk, spot: spot?.trim(), overprint, listed });
  }
  return inks;
}

/**
 * Chrome places boxes on whole CSS pixels (0.26 mm) and rounds the page. So the page is laid out up to ten times larger and
 * printed that much smaller, on paper a little larger than needed, and the exact boxes are written into the file afterwards.
 * overflow on <html> makes the overflow of <body> count for body itself; else it goes to the window and prints a second page.
 */
async function writePdf(page, file, inks) {
  const { form, boards } = page;
  const [width, height] = [boards[0].width, boards[0].height];
  const { largest, viewport } = await page.evaluate(() => ({
    largest: Math.max(16, ...[...document.querySelectorAll('body *')].map((el) => parseFloat(getComputedStyle(el).fontSize) * (el.getScreenCTM?.()?.a ?? 1))),
    viewport: /\d(vw|vh|vmin|vmax|[sdl]v[hw]|vi|vb)\b/.test([...document.styleSheets].flatMap((sheet) => { try { return [...sheet.cssRules].map((rule) => rule.cssText); } catch { return []; } }).join(' ') + [...document.querySelectorAll('[style]')].map((el) => el.getAttribute('style')).join(' ')),
  }));
  const zoom = viewport ? 1 : [10, 8, 5, 4, 2, 1].find((z) => largest * z < 9000 && Math.max(width, height) * z < 60_000) ?? 1;
  const [w, h] = [width / PX, height / PX];
  await page.addStyle(`@page{size:${(w + 1).toFixed(3)}mm ${(h + 1).toFixed(3)}mm;margin:0}
    html{zoom:${zoom};width:${w}mm!important;height:${h}mm!important;position:relative!important;margin:0!important;overflow:hidden!important;print-color-adjust:exact!important;-webkit-print-color-adjust:exact!important}
    ${boards.length > 1 ? 'html{height:auto!important}body{display:block!important;margin:0!important;padding:0!important}[data-artboard]{margin:0!important;break-inside:avoid}[data-artboard]:not(:last-of-type){break-after:page}' : 'body{break-after:avoid}'}`);
  const { data } = await page.call('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, scale: 1 / zoom, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0, generateTaggedPDF: true }, 120_000);
  const bytes = Buffer.from(data, 'base64');
  const pages = openPdf(bytes).pages();
  if (pages.length !== boards.length) throw new UserError(`The PDF came out with ${pages.length} pages, not ${boards.length}. ${boards.length > 1 ? 'Put the artboards directly into <body>, one after the other.' : 'Something is larger than the format: set overflow: hidden on the artwork and display: block on an <svg>.'}`);
  const edge = form.bleed / MM;
  const result = patchPdf(bytes, {
    inks,
    boxes: (one) => {
      const top = openPdf(bytes).box(one, 'MediaBox').height;
      const media = [0, top - h / MM, w / MM, top];
      return { MediaBox: media, CropBox: media, BleedBox: media, TrimBox: [edge, media[1] + edge, media[2] - edge, top - edge] };
    },
  });
  fs.writeFileSync(file, result.bytes);
  const check = openPdf(fs.readFileSync(file));
  const seen = { fonts: new Set(), drawn: new Set(), rgb: 0 };
  for (const one of check.pages()) {
    const trim = check.box(one, 'TrimBox');
    if (Math.abs(trim.width * MM - form.mm[0]) > 0.02 || Math.abs(trim.height * MM - form.mm[1]) > 0.02) throw new Error('The trim box is not what was asked for.');
    walkPage(check, one, { text: ({ font }) => { (font.kind === 'Type3' ? seen.drawn : seen.fonts).add(font.name); }, picture: ({ space }) => { if (/RGB/.test(space)) seen.rgb += 1; } });
  }
  return { ...result, ...seen, coarse: viewport, pages: pages.length, corner: check.get(check.pages()[0].MediaBox).slice(0, 2) };
}

/** The corners of a round piece taken away, with a soft edge one pixel wide. */
function roundOff(picture) {
  const { width, height, data } = picture;
  for (let i = 0; i < width * height; i += 1) data[i * 4 + 3] *= Math.min(1, Math.max(0, width / 2 - Math.hypot((i % width) + 0.5 - width / 2, Math.floor(i / width) + 0.5 - height / 2) + 0.5));
  return picture;
}

/**
 * Takes the picture of one board and writes it in the lightest way that keeps it right. Returns notes and faults. `seen` is
 * the PNG that was checked, when the file is to be just like it: then that one is handed over, and no other.
 */
async function writePicture(page, board, form, base, { type, scale, clear, quality, ppi, seen, flat }) {
  const [width, height] = [board.width * scale, board.height * scale].map(Math.round);
  if (width * height > LARGEST) throw new UserError(`${width} x ${height} is ${Math.round((width * height) / 1e6)} million pixels. Above ${LARGEST / 1e6} Chrome leaves parts blank. Use a PDF, or a lower --ppi or --scale.`);
  await page.setView({ scale });
  const notes = [];
  const shot = async (as) => {
    const taken = await page.screenshot({ clip: { x: board.x, y: board.y, width: board.width, height: board.height }, transparent: clear, ...BELIEVED, ...as });
    if (!taken.sure && !taken.empty && !notes.length) notes.push(UNSURE);
    return taken;
  };
  const limit = form.max ?? Infinity;
  const png = seen ?? await shot();
  const small = width * height <= 24e6;
  const pixels = small ? form.round && !form.bleed && type === 'png' ? roundOff(withChannels(decodePng(png), 4)) : decodePng(png) : null;
  const faults = [];
  if (!flat && pixels && isFlat(pixels)) faults.push('Chrome gave only empty pictures for this file. Run it again with less going on beside it.');
  if (form.alpha === 'use' && pixels && pixels.channels < 4) faults.push('Nothing in it is see-through, but this format needs an empty ground. Is there a background on html, body or the artwork?');
  if (['none', 'full'].includes(form.alpha) && pixels?.channels === 4) faults.push('It is see-through in places, which this format does not allow. Give it a ground.');
  const write = (ext, bytes, about = '') => { const file = `${base}.${ext}`; fs.writeFileSync(file, bytes); return { file, about }; };
  const heavy = (bytes) => { if (bytes.length > limit) faults.push(`${kb(bytes.length)} is more than the ${kb(limit)} allowed.`); return bytes; };
  const allowed = form.types ?? ['png', 'jpg', 'webp', 'ico'];
  if (type && !allowed.includes(type)) faults.push(`${form.key} takes ${allowed.join(' or ')}, not ${type}.`);

  let result;
  const wanted = type ?? (allowed.includes('png') ? 'png' : allowed[0]);
  if (wanted === 'ico') {
    const sizes = [];
    for (const size of [16, 32, 48]) { await page.setView({ scale: size / board.width }); sizes.push(encodePng(withChannels(decodePng(await shot()), 4))); }
    return { ...write('ico', encodeIco(sizes), '16, 32 and 48 px'), notes, faults, bytes: fs.statSync(`${base}.ico`).size };
  } else if (wanted === 'webp') {
    let bytes = await shot({ format: 'webp', quality: quality ?? 100 }); // 100 keeps every pixel
    let used = quality ?? 100;
    for (let q = 92; !quality && bytes.length > Math.min(limit, 1.5e6) && q >= 60; q -= 8) { bytes = await shot({ format: 'webp', quality: q }); used = q; }
    result = write('webp', heavy(bytes), used === 100 ? 'every pixel kept' : `quality ${used}`);
  } else {
    let out = small ? encodePng(form.alpha === '32' ? withChannels(pixels, 4) : pixels, { ppi }) : png;
    let ext = 'png';
    let about = '';
    if (wanted === 'jpg' || (!type && out.length > limit && allowed.includes('jpg') && pixels?.channels !== 4)) {
      ext = 'jpg';
      if (small) {
        const blocks = jpegBlocks(pixels);
        const best = limit < Infinity ? jpegUnder(blocks, limit, { best: quality ?? 92, ppi }) : { bytes: encodeJpeg(blocks, quality ?? 92, { ppi }), quality: quality ?? 92 };
        if (best && best.quality < 70) faults.push(`It only fits into ${kb(limit)} at quality ${best.quality}, which shows. Calm the picture: fewer photos, less grain, or fewer pixels.`);
        out = best?.bytes ?? encodeJpeg(blocks, 30, { ppi });
        about = `quality ${best?.quality ?? 30}, full colour resolution`;
      } else { out = await shot({ format: 'jpeg', quality: quality ?? 92 }); about = `quality ${quality ?? 92}, colour at half resolution`; }
    }
    result = write(ext, heavy(out), about);
  }
  const back = readImage(result.file);
  if (back.width !== width || back.height !== height) throw new Error(`Asked for ${width}x${height}, got ${back.width}x${back.height}.`);
  return { ...result, notes, faults, width, height, bytes: fs.statSync(result.file).size };
}

/** Places of a board at four times the size people see them: { picture, box, words } for each. */
async function closeUps(page, board, places, name) {
  const { form } = page;
  const zoom = 4 * (form.mm ? 1 : form.seen);
  const [width, height] = [Math.min(board.width, CLOSE[0] / zoom), Math.min(board.height, CLOSE[1] / zoom)];
  await page.setView({ scale: zoom });
  const shots = [];
  for (const [i, { x, y }] of places.entries()) {
    const start = (from, long, share, room, all) => Math.max(0, Math.min(all - room, from + long * share - room / 2));
    const box = { x: start(form.edge, form.width, x, width, board.width), y: start(form.edge, form.height, y, height, board.height), width, height };
    await page.screenshot({ path: name(i), clip: { ...box, x: board.x + box.x, y: board.y + box.y } });
    shots.push({ picture: name(i), box, words: `${+(x * 100).toFixed(1)}% from the left, ${+(y * 100).toFixed(1)}% from the top` });
  }
  return shots;
}

/** The highest and the lowest ink of all words, in whole pixels of the format; null without words. */
function reachOf(lines) {
  const inks = lines.map((line) => line.ink ?? line.drawn ?? line.box);
  return inks.length ? [Math.floor(Math.min(...inks.map(({ y }) => y))), Math.ceil(Math.max(...inks.map(({ y, height }) => y + height)))] : null;
}

/** Share of the pixels that are clearly different in two pictures of the same size. Edges may be off by a shade. */
function differentShare(a, b) {
  if (a.width !== b.width || a.height !== b.height) return 1;
  const value = ({ data, channels }, i, c) => { const see = channels === 4 ? data[i * 4 + 3] / 255 : 1; return c === 3 ? see * 255 : data[i * channels + c] * see; };
  let count = 0;
  for (let i = 0; i < a.width * a.height; i += 1) if ([0, 1, 2, 3].some((c) => Math.abs(value(a, i, c) - value(b, i, c)) > 60)) count += 1;
  return count / (a.width * a.height);
}

/** Do two pictures of one page look the same? Chrome may draw an edge a shade lighter the next time. What is no PNG, or a very large one, only tells its weight. */
function sameLook(one, next) {
  if (one.equals(next)) return true;
  const read = [one, next].every((png) => png.readUInt32BE(0) === 0x89504e47 && png.readUInt32BE(16) * png.readUInt32BE(20) <= 24e6);
  return read ? differentShare(decodePng(one), decodePng(next)) < 2e-5 : Math.abs(one.length - next.length) < one.length / 200;
}
// What goes out has to come twice: on a machine with too much to do a part of the first picture may not be drawn yet.
const BELIEVED = { looks: 5, twice: sameLook };
const UNSURE = 'Chrome drew it differently every time: something in it moves, or a part of it was not drawn yet. Look at the file closely, or run this again with less going on beside it.';

/** The mark once more with its text as outlines, compared with the original. `picture` is the original as PNG. */
async function outline(browser, page, picture, target) {
  const { svg, outlined, pictures } = await svgCopy(page, { title: await page.evaluate(() => document.title) });
  fs.writeFileSync(target, svg);
  const copy = await openArtwork(browser, target, page.form);
  await copy.setView({ scale: picture.width / page.boards[0].width });
  const off = differentShare(picture, decodePng(await copy.screenshot({ clip: page.boards[0], transparent: true })));
  const about = `${outlined ? `${outlined} piece${outlined === 1 ? '' : 's'} of text as outlines` : 'shapes only'}${pictures ? `, ${pictures} picture${pictures > 1 ? 's' : ''} inside` : ''}`;
  return { copy, about, same: off < 0.002 ? 'looks the same as the original' : `${(off * 100).toFixed(1)}% of the pixels differ: compare the two`, faults: off > 0.03 ? ['The copy does not look like the original. Filters, masks and blend modes are the usual cause.'] : [] };
}

// ------------------------------------------------------------------------------------------------ main

const TYPES = ['png', 'jpg', 'webp', 'pdf', 'svg', 'ico'];
process.stdout.on('error', () => {}); // "| head" stops reading early; the files are finished all the same
await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: { for: { type: 'string' }, size: { type: 'string' }, mm: { type: 'string' }, bleed: { type: 'string' }, safe: { type: 'string' }, round: { type: 'boolean' }, cut: { type: 'string' }, distance: { type: 'string' }, type: { type: 'string' }, scale: { type: 'string' }, transparent: { type: 'boolean' }, quality: { type: 'string' }, ppi: { type: 'string' }, review: { type: 'boolean' }, close: { type: 'string', multiple: true, default: [] }, beside: { type: 'string' }, copy: { type: 'string' }, ink: { type: 'string', multiple: true, default: [] }, out: { type: 'string', default: 'artwork' }, browser: { type: 'string' }, list: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) {
    throw new UserError(error.message);
  }
  const { values, positionals: files } = parsed;
  if (values.list) { list(); return 0; }
  if (values.help || !files.length) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  const split = (text) => text?.split(',').map((name) => name.trim()).filter(Boolean) ?? [];
  const number = (key, low, high) => {
    if (values[key] === undefined) return undefined;
    const value = Number(values[key]);
    if (!(value >= low && value <= high)) throw new UserError(`--${key} needs a number from ${low} to ${high}.`);
    return value;
  };
  const [bleed, safe, distance, scale, quality, ppi] = [number('bleed', 0, 50), number('safe', 0, 100), number('distance', 0.1, 100), number('scale', 0.05, 12), number('quality', 1, 100), number('ppi', 36, 1200)];
  const types = [...new Set(split(values.type).map((name) => name.toLowerCase().replace('jpeg', 'jpg')))];
  if (types.some((name) => !TYPES.includes(name)) || (values.type !== undefined && !types.length)) throw new UserError(`--type is ${TYPES.slice(0, -1).join(', ')} or ${TYPES.at(-1)}.`);
  if (types.includes('jpg') && values.transparent) throw new UserError('JPEG cannot be see-through. Use --type png or webp.');
  const beside = split(values.beside);
  for (const name of beside) if (!['png', 'jpg', 'webp', 'gif', 'svg'].includes(fs.existsSync(name) && readImage(name).kind)) throw new UserError(fs.existsSync(name) ? `${name} is not a picture, so nothing can stand beside it.` : `No such file: ${name}`);
  const review = values.review || beside.length > 0;
  const approved = values.copy && approvedWords(values.copy);
  const names = split(values.for).flatMap((name) => TABLE.sets[name] ?? [name]);
  if ((names.length > 0) + (values.size !== undefined) + (values.mm !== undefined) > 1) throw new UserError('Use one of --for, --size and --mm.');
  const places = values.close.map((text) => {
    const [, only, x, y] = text.match(/^(?:(.+):)?\s*(\d+(?:\.\d+)?)%?\s*,\s*(\d+(?:\.\d+)?)%?$/) ?? [];
    if (!(x <= 100 && y <= 100)) throw new UserError(`--close "${text}" is not clear. Write the place in percent from the left and the top: --close 40,62 or --close back:40,62.`);
    return { only, x: x / 100, y: y / 100, words: text, met: false };
  });

  const jobs = files.map((file) => {
    if (!fs.existsSync(file)) throw new UserError(`No such file: ${file}`);
    if (!/\.(html?|svg)$/i.test(file)) throw new UserError(`${path.basename(file)} is not an HTML or SVG file. To check a finished picture or PDF use preflight.mjs.`);
    const isSvg = /\.svg$/i.test(file);
    const own = isSvg ? svgSize(file) : null;
    const mark = isSvg && !names.length && !values.size && !values.mm;
    if (mark && !own) throw new UserError(`${file} has neither a viewBox nor a width and height.`);
    if (!mark && !names.length && !values.size && !values.mm) throw new UserError('Which size? Give --for ig-portrait,story (see --list), --size 1080x1350 or --mm 148x210.');
    const forms = names.length ? names.map((name) => format({ name, bleed, distance, safe, round: values.round })) : [format({ size: values.size ?? (mark ? own.join('x') : undefined), mm: values.mm, bleed, distance, safe, round: values.round, mark })];
    if (values.cut !== undefined && !forms.some(({ round }) => round)) throw new UserError('--cut names the cut line of a round piece (--round). A line of another shape is drawn in a file of its own, see references/print.md.');
    for (const { mm, width, height } of forms) {
      if (width * height > LARGEST) throw new UserError(mm ? `${mm.join(' x ')} mm is too large to be checked in one piece. Build it at 1:10 and write the scale into the file name; printers know that.` : `${width} x ${height} is ${Math.round((width * height) / 1e6)} million pixels. Above ${LARGEST / 1e6} Chrome leaves parts blank.`);
      if (types.includes('ico') && Math.abs(width / height - 1) > 0.01) throw new UserError(`An .ico is square, and this is ${Math.round(width)} x ${Math.round(height)}. Give the icon a layout of its own: --size 512x512.`);
    }
    if (types.includes('svg') && !isSvg && forms.length > 1) throw new UserError('An SVG copy is made for one format at a time.');
    return { file, forms, own, stem: path.basename(file).replace(/\.[^.]+$/, '') };
  });
  const stems = jobs.map(({ stem }) => stem);
  if (new Set(stems).size < stems.length) throw new UserError('Two of the files have the same name, so one result would overwrite the other. Run them with different --out folders.');
  const inks = readInks(values.ink, true);

  const out = path.resolve(values.out);
  fs.mkdirSync(out, { recursive: true });
  const clean = (text) => text.replace(/[\\/:*?"<>|\s]+/g, '-');
  const browser = await launch({ browser: values.browser });
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'render-'));
  const [sheets, cells, words] = [[], [], []];
  const printed = { pdfs: 0, used: new Set(), left: new Set() }; // colours in all PDFs of this call
  let [faults, warnings] = [0, 0];
  const say = (level, number_, text) => { if (level === 'fault') faults += 1; else warnings += 1; console.log(`  ${level === 'fault' ? '✖' : '!'} ${number_ ? `${number_}  ` : ''}${text}`); };
  try {
    for (const { file, forms, own, stem } of jobs) for (const form of forms) {
      const page = await openArtwork(browser, file, form);
      const paper = !!form.mm;
      const kinds = types.length ? types : [paper ? 'pdf' : undefined];
      const vector = kinds.filter((kind) => kind === 'svg' || kind === 'pdf');
      const [a, b] = [own?.[0] / own?.[1], (form.width + 2 * form.edge) / (form.height + 2 * form.edge)];
      if (own && Math.abs(a / b - 1) > 0.02 && Math.abs(a / (form.width / form.height) - 1) > 0.02) say('warn', 0, `The drawing is ${own.join('x')} and sits in the middle of ${form.key}, with empty space around it.`);
      if (page.problems.length) say('fault', 0, `The page reports: ${[...new Set(page.problems.map(({ text }) => text.slice(0, 160)))].slice(0, 3).join(' · ')}`);
      const detail = paper ? Math.max(1, Math.min(2, Math.sqrt(8e6 / (page.boards[0].width * page.boards[0].height)))) : form.width * (form.scale ?? 1) <= 1000 ? form.scale ?? 1 : 1;
      const made = [];
      let first; // the picture of the first board, to compare a copy with
      let words_ = 0;
      if (approved) words.push({ key: clean([jobs.length > 1 && stem, !form.mark && form.key].filter(Boolean).join('-') || stem), runs: await page.evaluate(readRuns) });
      for (const board of page.boards) {
        const result = await inspect(page, board, { detail, twice: review && !form.mark });
        words_ += result.lines.length;
        const name = clean([stem, form.mark ? '' : form.key, board.name].filter(Boolean).join('-'));
        const measure = paper ? `${form.mm.join(' x ')} mm${form.bleed ? ` + ${form.bleed} mm bleed` : ''}` : `${form.width} x ${form.height}`;
        console.log(`→ ${[jobs.length > 1 && path.basename(file), form.key === measure.replaceAll(' ', '') || paper ? null : form.key, measure, board.name].filter(Boolean).join(' · ')}`);
        // Without a ground of its own nobody knows what will lie behind it. A logo is always taken like that: in a white box it is useless.
        const picture = path.join(temp, `${name}.png`);
        await page.setView({ scale: detail });
        const taken = await page.screenshot({ path: picture, clip: board, transparent: values.transparent || form.mark || kinds.includes('svg') || ['use', 'free'].includes(form.alpha), ...BELIEVED });
        if (!taken.sure && !taken.empty) say('warn', 0, UNSURE);
        const seen = decodePng(fs.readFileSync(picture));
        first ??= seen;
        const clear = seen.channels === 4; // Chrome writes no alpha when everything is covered
        const flat = isFlat(seen);
        if (flat) say('fault', 0, 'The picture is one flat colour. Is something missing?');
        else if (values.transparent && !clear) say('warn', 0, 'Nothing in it is see-through: html, body or the artwork has a background.');
        if (clear) result.faults = result.faults.filter(({ topic }) => !/contrast|hidden/.test(topic));
        // How large a mark will be used is not known, and mark-sheet.mjs judges it. Its letters must be right and all there.
        if (form.mark) result.faults = result.faults.filter(({ topic }) => !/size|touch|widow/.test(topic));
        result.faults.forEach(({ level, text }, i) => say(level, i + 1, text));
        const wordless = result.wordless && path.join(temp, `${name}-wordless.png`);
        if (wordless) fs.writeFileSync(wordless, result.wordless);
        const readers = result.readers.map(({ reader, png, words: read }) => { const alone = path.join(temp, `${name}-${reader}.png`); fs.writeFileSync(alone, png); return { reader, picture: alone, words: read }; });
        if (review) {
          const sheet = path.join(out, `${name}-review.jpg`);
          await reviewSheet(browser, sheet, { picture, wordless, readers, result, form, title: `${path.basename(file)} · ${[form.name ?? form.key, board.name].filter(Boolean).join(' · ')}`, beside, clear });
          sheets.push(sheet);
        }
        // Two to four pieces in one page are sketches or sides: does each of them show its subject?
        const few = page.boards.length > 1 && page.boards.length < 5;
        cells.push({ picture, wordless: few && !clear ? wordless : null, words: `${[jobs.length > 1 && stem, form.key, board.name].filter(Boolean).join(' · ')}${form.mark ? '' : ` ${measure}`}`, ratio: board.width / board.height, high: board.height * (form.scale ?? 1) });

        const here = places.filter(({ only }) => !only || only === board.name || only === form.key);
        if (here.length) {
          const sheet = path.join(out, `${name}-close.jpg`);
          here.forEach((place) => { place.met = true; });
          await closeSheet(browser, sheet, { title: `${path.basename(file)} · ${[form.name ?? form.key, board.name].filter(Boolean).join(' · ')}, close`, shots: await closeUps(page, board, here, (i) => path.join(temp, `${name}-close-${i}.png`)), result, form });
          sheets.push(sheet);
        }
        const sizes = result.lines.map(({ size }) => size).sort((p, q) => q - p);
        const free = !form.mm && !form.mark && form.safe.some(Boolean) && reachOf(result.lines);
        if (free) console.log(`  words stand from ${free.join(' to ')} px of ${form.height}; ${form.key} leaves ${Math.ceil(form.safe[0])} to ${Math.floor(form.height - form.safe[2])} free`);
        if (sizes.length) {
          const as = (size) => (paper ? `${(size * 0.75).toFixed(1).replace('.0', '')} pt (to about ${((size * 0.5) / 11).toFixed(1)} m)` : `${Math.round(size)} px (${Math.round(size * form.seen)} as seen)`);
          console.log(`  ${form.mark ? '' : `text from ${as(sizes[0])} to ${as(sizes.at(-1))} · `}fonts ${fontList(result.fonts).map(({ family, own: mine, wrong }) => `${family}${wrong ? ' (stand-in)' : mine ? '' : ' (installed here)'}`).join(', ')}`);
        }
        if (clear && sizes.length && !form.mark) console.log('  its ground is empty, so nobody checked the contrast: look at it on the grounds it will lie on');
        if (result.decor) console.log(`  ${result.decor} ${result.decor > 1 ? 'pieces of text are' : 'piece of text is'} marked data-decor and ${result.decor > 1 ? 'were' : 'was'} not checked`);
        if (result.unsure && !form.mark) console.log(`  ${result.unsure} ${result.unsure > 1 ? 'texts are' : 'text is'} turned, set with special figures or only an outline: whether their lines touch, only you can see`);
        if (result.generated) say('warn', 0, `${result.generated} texts come from CSS content and could not be checked. Put them into the HTML.`);
        for (const kind of kinds.filter((one) => !vector.includes(one))) {
          const zoom = scale ?? (paper ? (ppi ?? 300) / 96 : form.scale ?? 1);
          // The name tells the real size whenever the format does not.
          const size = kind !== 'ico' && (form.mark || scale) ? `-${Math.round(board.width * zoom)}x${Math.round(board.height * zoom)}` : '';
          made.push(await writePicture(page, board, form, path.join(out, `${form.key === `${form.width}x${form.height}` && size ? clean([stem, board.name].filter(Boolean).join('-')) : name}${size}`), {
            type: kind, scale: zoom, clear: clear && kind !== 'jpg', quality, ppi: paper ? ppi ?? 300 : undefined, flat, seen: zoom === detail && !(clear && kind === 'jpg') ? fs.readFileSync(picture) : null,
          }));
        }
      }
      const base = path.join(out, clean([stem, form.mark ? '' : form.key].filter(Boolean).join('-')));
      const outlined = vector.includes('svg') || (form.mark && vector.length && words_) ? await outline(browser, page, first, path.join(temp, 'copy.svg')) : null;
      if (vector.includes('svg')) {
        // Never over the drawing it was made from.
        const target = files.some((one) => path.resolve(one) === `${base}.svg`) ? `${base}-outlined.svg` : `${base}.svg`;
        fs.copyFileSync(path.join(temp, 'copy.svg'), target);
        made.push({ file: target, about: `${outlined.about}, ${outlined.same}`, faults: outlined.faults, bytes: fs.statSync(target).size });
      }
      if (vector.includes('pdf')) {
        // The PDF of a mark goes to printers, sign makers and cutters: they need shapes and do not have the font.
        const source = form.mark && outlined ? outlined.copy : page;
        if (!paper) Object.assign(form, { mm: [form.width / PX, form.height / PX] });
        await source.setView({ scale: 1 });
        const press = paper || values.ink.length > 0;
        const pdf = await writePdf(source, `${base}.pdf`, press ? inks : new Map());
        const notes = [];
        const left = [...pdf.left.keys()];
        printed.pdfs += 1;
        for (const hex of pdf.used.keys()) printed.used.add(hex);
        for (const hex of left) printed.left.add(hex);
        if (press) {
          pdf.used.delete('#ffffff');
          if (pdf.used.size) notes.push(`${[...pdf.used.keys()].map((hex) => { const { cmyk, spot, overprint } = inks.get(hex); return `${hex} → ${spot ?? ['C', 'M', 'Y', 'K'].map((letter, i) => (cmyk[i] ? `${letter}${Math.round(cmyk[i] * 100)}` : '')).filter(Boolean).join(' ')}${overprint ? ' overprint' : ''}`; }).join(', ')}`);
          const many = (n, word) => (n ? [`${n} ${word}${n > 1 ? 's' : ''}`] : []);
          if (left.length || pdf.rgb || pdf.gradients) notes.push(`still RGB: ${[...left.slice(0, 8), ...(left.length > 8 ? [`${left.length - 8} more`] : []), ...many(pdf.gradients, 'gradient'), ...many(pdf.rgb, 'picture')].join(', ')}`);
          if (pdf.drawn.size) notes.push(`letters stored as drawings (Type 3), which some printers refuse: ${[...pdf.drawn].join(', ')}. Use a static .ttf`);
          if (pdf.coarse) notes.push('lines snap to 0.26 mm because the page uses vw or vh; use var(--w), var(--h) or %');
        }
        made.push({ file: `${base}.pdf`, about: `${pdf.pages} page${pdf.pages > 1 ? 's' : ''}${outlined && source !== page ? `, ${outlined.about}` : ''}`, notes, faults: outlined && !vector.includes('svg') ? outlined.faults : [], bytes: fs.statSync(`${base}.pdf`).size, print: paper });
        if (form.round) {
          const spot = values.cut?.trim() || 'CutContour';
          const line = roundCut({ across: form.mm[0] / MM, edge: form.bleed / MM, corner: pdf.corner, spot, title: `${await page.evaluate(() => document.title)}, cut line` });
          fs.writeFileSync(`${base}-cut.pdf`, line);
          made.push({ file: `${base}-cut.pdf`, about: `the cut line alone, ${form.mm[0]} mm across, spot colour ${spot}, on the same sheet`, faults: [], bytes: line.length });
        }
      }
      await outlined?.copy.close();
      for (const { file: name, about, bytes, faults: wrong, notes = [], width, height, print } of made) {
        wrong.forEach((text) => say('fault', 0, text));
        console.log(`  ${show(name)}  ${[width && `${width} x ${height}`, kb(bytes), about].filter(Boolean).join(', ')}`);
        notes.forEach((text) => console.log(`    ${text}`));
        if (print) console.log(`    not checked for the press yet: node preflight.mjs ${typed(name)} --print`);
      }
      await page.close();
    }

    // One list of inks often serves several pieces. Then a colour that this one does not use is worth a word only when another has no ink.
    const idle = [...inks].filter(([hex, ink]) => !ink.own && !printed.used.has(hex) && (!ink.listed || !printed.pdfs || printed.left.size)).map(([hex]) => hex);
    if (idle.length) say('warn', 0, printed.pdfs ? `--ink: ${idle.join(', ')} ${idle.length > 1 ? 'do' : 'does'} not occur in the artwork${printed.left.size ? `. Its colours without an ink are ${[...printed.left].slice(0, 8).join(', ')}` : ''}.` : '--ink counts for PDF only, and no PDF was made.');
    if (approved) {
      console.log(`→ words against ${show(path.resolve(approved.file))}${approved.piece ? `, the ones for ${approved.piece}` : ''}`);
      const { clean: right, without } = reportWords(approved.lines, words, (level, text) => say(level, 0, text));
      if (right) console.log(`  ${without ? 'otherwise ' : ''}every approved line is there, word for word, and nothing was added`);
      if ((!right || without) && !approved.piece && approved.pieces.length) console.log(`  it holds the words of several pieces: --copy ${typed(path.resolve(approved.file))}#${approved.pieces[0]} takes those of one`);
    }
    const nowhere = places.filter(({ met }) => !met).map(({ words: text }) => text);
    if (nowhere.length) say('warn', 0, `--close ${nowhere.join(', ')}: there is no piece of that name.`);
    if (cells.length > 1) { const sheet = path.join(out, jobs.length > 1 ? 'overview.jpg' : `${clean(stems[0])}-overview.jpg`); await overviewSheet(browser, sheet, { title: `${jobs.length > 1 ? `${jobs.length} files` : path.basename(files[0])} · ${cells.length} pieces`, cells }); sheets.push(sheet); }
  } finally {
    await browser.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
  const marks = jobs.every(({ forms }) => forms.every(({ mark }) => mark));
  if (sheets.length) console.log(`→ look at ${sheets.map(show).join(', ')}`);
  console.log(faults ? `✖ ${faults} to fix${warnings ? `, ${warnings} to look at` : ''}` : `${warnings ? `✓ nothing that must be fixed, ${warnings} to look at` : `✓ ${marks ? 'fonts and edges' : 'sizes, fonts and edges'} are right`}${review ? '' : marks ? '; mark-sheet.mjs makes the sheet to judge a mark by' : '; --review makes the sheet to judge it by'}`);
  return faults ? 1 : 0;
});
