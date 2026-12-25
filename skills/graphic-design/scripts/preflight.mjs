#!/usr/bin/env node
/**
 * Reads finished files the way a store, a network or a printer will, and says what they would refuse.
 *
 *   node preflight.mjs artwork                                  a whole folder; names like poster-story.png tell the format
 *   node preflight.mjs a.png b.jpg --for ig-portrait            pictures against one format of assets/sizes.json
 *   node preflight.mjs flyer.pdf --print --mm 148x210           a PDF against the rules of the press
 *   node preflight.mjs photo.jpg --print --mm 297x420           is this picture large enough for that size on paper?
 *   node preflight.mjs logo.svg                                 will this SVG look the same on another computer?
 *
 * Options
 *   --print             rules for paper: boxes, bleed, inks, resolution, smallest type and lines. A picture named after a
 *                       screen format (poster-story.png) keeps the rules of that format
 *   --mm <w>x<h>        trimmed size it must have (or --for a5)        --bleed <mm>  default 3 (or as in sizes.json)
 *   --safe <mm>         smallest distance of words to the cut, default 3
 *   --max-ink <%>       total ink the paper takes, default 300; the printer's number wins
 *   --distance <m>      how far away it is read: large prints need fewer pixels
 *   --out <dir>         default artwork/preflight                      --browser <path>
 *
 * Reads PNG, JPEG, WebP, GIF, SVG and PDF itself, without other programs. Uses pdftoppm for the page pictures when it is
 * installed, else the browser. Writes preflight.jpg (the pictures) and pages.jpg (PDF pages with the cut line).
 * Exit code: 0 nothing to fix, 1 something must be fixed, 2 it could not run.
 *
 * It cannot read words inside PNG, JPEG and WebP files: whether they are legible and right you must see on the sheet.
 * It notices when a picture was enlarged earlier: artwork from about twice its size, photos from about three times, and
 * only up to 2600 pixels. Look at larger ones at 100%.
 * It is not a certified PDF/X check, it does not measure the ink inside photos, and it cannot know the printer's own rules.
 * Their template, their profile and their proof decide.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { enoughPpi, format, isFlat, placeholder, TABLE } from './lib/artwork.mjs';
import { launch, runMain, sleep, UserError } from './lib/browser.mjs';
import { crispest, decodePng, encodePng, readImage, svgText } from './lib/image.mjs';
import { aboutPdf, apply, blankPdf, glyphShape, isWhite, MM, openPdf, walkPage } from './lib/pdf.mjs';
import { drawHtml } from './lib/review.mjs';
import { svgFaults, svgInk } from './lib/svg-copy.mjs';
import { drawSheets, escapeHtml } from './lib/sheet.mjs';

const show = (file) => path.relative(process.cwd(), file) || '.';
const kb = (bytes) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(1)} MB`);
const mm = (points) => `${(points * MM).toFixed(1)} mm`;
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const hexOf = (rgb) => `#${rgb.map((value) => Math.round(value * 255).toString(16).padStart(2, '0')).join('')}`;

/** Which format a file belongs to: the one that was asked for, or the one named last in its own name. */
function formatOf(file, asked) {
  if (asked) return asked;
  const name = path.basename(file).toLowerCase();
  // render.mjs writes the format last, so in "our-story-a4.pdf" it is a4: the match that ends last wins, then the longest.
  const found = Object.keys(TABLE.formats).flatMap((key) => [...name.matchAll(new RegExp(`(?<=^|[-_ ])${key}(?=[-_ .]|$)`, 'g'))].map(({ index }) => ({ key, end: index + key.length })));
  const [best] = found.sort((a, b) => b.end - a.end || b.key.length - a.key.length);
  return best ? format({ name: best.key }) : null;
}

// ------------------------------------------------------------------------------------------------ pictures

function checkPicture(info, form, { print, paper, distance }, say) {
  const { kind, width, height } = info;
  if (info.quality < 50) say('warn', `It was saved at about quality ${info.quality} of 100. Look for blocks and dirt around letters and edges, and export it again from the artwork.`);
  if (info.colour === 'CMYK' && !print) say('fault', 'It is a CMYK picture. Browsers and apps show wrong colours or nothing: export it as sRGB.');
  if (info.profile && !/srgb|sRGB|embedded/i.test(info.profile) && info.colour !== 'CMYK' && !print) say('warn', `Its colour profile is ${info.profile}. Where profiles are ignored the colours turn dull: convert to sRGB.`);
  if (info.orientation > 1) say('warn', 'It lies on its side and only a tag turns it. Some places ignore the tag: export it upright.');
  if (info.chroma && info.chroma !== '4:4:4' && !print) say('note', `Colour is stored at lower resolution (${info.chroma}). Fine for photos; small red or blue letters get a soft edge.`);

  if (print) {
    if (!paper) { say('note', 'Add --mm to learn whether it has enough pixels for the paper.'); return; }
    const ppi = Math.min(width / (paper[0] / 25.4), height / (paper[1] / 25.4));
    const need = enoughPpi(distance);
    const turned = (width > height) !== (paper[0] > paper[1]) && paper[0] !== paper[1] ? ' It is turned the other way than the paper.' : '';
    say(ppi < need * 0.66 ? 'fault' : ppi < need ? 'warn' : 'note', `${Math.round(ppi)} ppi at ${paper.map((value) => +value.toFixed(1)).join(' x ')} mm${ppi < need ? `, about ${Math.round(need)} are needed read from ${distance} m. Making it larger in a program adds pixels, not detail: ask for the original` : ''}.${turned}`);
    if (info.ppi && Math.abs(info.ppi - ppi) > 20) say('note', `The file says ${info.ppi} ppi. That is only a label; the pixels count.`);
    if (info.colour !== 'CMYK' && info.colour !== 'grey') say('note', 'RGB. Ask the printer whether they convert it, or for the profile to convert to.');
    return;
  }
  if (form?.mm) say('note', `On ${form.mm.join(' x ')} mm of paper it has ${Math.round(width / (form.mm[0] / 25.4))} ppi. Add --print to hold it against the rules of the press.`);
  if (!form || form.mm) return;
  const scale = form.scale ?? 1;
  const exact = [form.size ?? [form.width, form.height], ...(form.also ?? [])].map(([w, h], i) => (i ? [w, h] : [Math.round(w * scale), Math.round(h * scale)]));
  const [w, h] = form.size ?? [form.width, form.height];
  const [across, down] = form.turn && (width > height) !== (w > h) ? [height, width] : [width, height];
  const fits = exact.some((pair) => pair[0] === across && pair[1] === down);
  const least = form.min ?? [w, h];
  const sameShape = Math.abs(across / down / (w / h) - 1) < 0.012;
  if (!fits && (form.exact || !sameShape || across < least[0] - 1 || down < least[1] - 1)) say('fault', `It is ${width} x ${height}; ${form.key} needs ${exact.map((pair) => pair.join(' x ')).join(' or ')}${form.exact ? ' exactly' : form.min ? `, or the same shape down to ${least.join(' x ')}` : ''}.`);
  else if (!fits) say('note', `${width} x ${height} has the right shape; ${exact[0].join(' x ')} is the usual size.`);
  if (form.types && !form.types.includes(kind)) say('fault', `${form.key} takes ${form.types.join(' or ')}, not ${kind}.`);
  if (form.max && info.bytes > form.max) say('fault', `${kb(info.bytes)} is more than the ${kb(form.max)} allowed.`);
  if (form.alpha === 'none' && info.alpha !== 'none') say('fault', info.alpha === 'used' ? 'It is see-through in places, which is refused. Give it a ground.' : 'It has an alpha channel, although nothing is see-through. That alone is refused: save it without.');
  if (form.alpha === 'full' && info.alpha === 'used') say('fault', 'It is see-through in places, which is refused here. Give it a ground.');
  if (!form.alpha && info.alpha === 'used') say('warn', 'It is see-through in places. Apps put white or black behind that: give it a ground, or look at it on both.');
  if (form.alpha === 'use' && info.alpha !== 'used') say('fault', 'It has no see-through ground, and this format needs one.');
  if (form.alpha === '32' && info.colour !== 'RGBA') say('fault', `The PNG is ${info.colour}; a 32-bit PNG (RGBA) is asked for.`);
  if (form.alpha === '32' && info.alpha === 'used') say('warn', 'It is see-through in places. The store shows its own ground there, light or dark: fill the square.');
}

/** A picture as the browser opens it: small, and its middle pixel by pixel. null when it cannot be opened. */
async function glance(browser, file, { width, height }, folder) {
  const zoom = Math.min(1, 600 / Math.max(width, height));
  const box = { x: 0, y: 0, width: Math.max(1, Math.round(width * zoom)), height: Math.max(1, Math.round(height * zoom)) };
  const page = await browser.newPage({ width: 1200, height: 1200 });
  try {
    const html = path.join(folder, 'glance.html');
    fs.writeFileSync(html, `<!doctype html><body style="margin:0"><img src="${pathToFileURL(path.resolve(file)).href}" style="display:block;width:${box.width}px;height:${box.height}px">`);
    await page.goto(html, { settle: 0 });
    const opens = await page.evaluate(() => document.images[0].decode().then(() => true, () => false));
    if (!opens) return null;
    const small = decodePng(await page.screenshot({ clip: box, transparent: true }));
    const middle = await page.evaluate(() => {
      const [{ style, naturalWidth: w, naturalHeight: h }] = document.images;
      Object.assign(style, { width: 'auto', height: 'auto', maxWidth: 'none', position: 'absolute', left: `${Math.min(0, Math.round((1200 - w) / 2))}px`, top: `${Math.min(0, Math.round((1200 - h) / 2))}px` });
      document.body.style.overflow = 'hidden';
      return { x: 0, y: 0, width: Math.min(w, 1200), height: Math.min(h, 1200) };
    });
    return { small, middle: decodePng(await page.screenshot({ clip: middle })) };
  } finally {
    await page.close();
  }
}

// ------------------------------------------------------------------------------------------------ PDF

/** A logo by its name, or by an SVG of the same name beside it. */
function isMark(file) {
  const stem = (name) => name.toLowerCase().replace(/\.[^.]+$/, '').replace(/-outlined$|-\d+x\d+(mm)?$/g, '');
  const own = stem(path.basename(file));
  return /(^|[-_ ])(logo|mark|wordmark|symbol|logotype)([-_ ]|$)/.test(own) || fs.readdirSync(path.dirname(path.resolve(file))).some((name) => /\.svg$/i.test(name) && stem(name) === own);
}

/** Goes through every object of every page. Problems of one kind are one message with a count and the worst example. */
function checkPdf(file, { print, paper, bleed, safe, maxInk, distance }, say) {
  const pdf = openPdf(fs.readFileSync(file));
  const about = aboutPdf(pdf);
  const pages = pdf.pages();
  const found = new Map();
  const hit = (key, page, size, example, box) => {
    const entry = found.get(key) ?? { n: 0, size: Infinity, pages: new Set() };
    entry.n += 1;
    entry.pages.add(page.number);
    if (key === 'rgb-black') (entry.colours ??= new Set()).add(hexOf(box.values));
    if (size < entry.size) Object.assign(entry, { size, example, page: page.number });
    found.set(key, entry);
    if (box?.width) (page.marks ??= []).push({ ...box, key });
  };
  const [spaces, fonts, effects, spots] = [new Map(), new Map(), new Set(), new Set()];
  let [smallest, letters] = [Infinity, 0];
  for (const page of pages) {
    const media = pdf.box(page, 'MediaBox');
    page.media = media;
    page.trim = pdf.box(page, 'TrimBox');
    page.bleedBox = pdf.box(page, 'BleedBox') ?? media;
    page.declared = !!page.trim;
    if (!page.trim) {
      const [w, h] = [media.width * MM, media.height * MM];
      const whole = paper && Math.abs(w - paper[0] - 2 * bleed) < 0.6 && Math.abs(h - paper[1] - 2 * bleed) < 0.6;
      page.trim = whole ? { x: media.x + bleed / MM, y: media.y + bleed / MM, width: media.width - (2 * bleed) / MM, height: media.height - (2 * bleed) / MM } : media;
      page.whole = whole;
    }
    const { trim } = page;
    const near = (box) => Math.min(box.x - trim.x, box.y - trim.y, trim.x + trim.width - box.x - box.width, trim.y + trim.height - box.y - box.height);
    const colour = (kind, { space, values, stops = [] }, box) => {
      const key = space.replace(/^gradient /, '');
      const entry = spaces.get(key) ?? { text: 0, shape: 0, picture: 0 };
      entry[kind] += 1;
      spaces.set(key, entry);
      if (space.startsWith('spot ')) spots.add(space.slice(5));
      const mixes = [values, ...stops].filter((mix) => mix.length === 4);
      if (/^(Device|ICC )?CMYK$/.test(key) && mixes.length) {
        const ink = Math.max(...mixes.map((mix) => mix.reduce((sum, value) => sum + value, 0))) * 100;
        if (ink >= 399) hit('registration', page, -ink, '', box);
        else if (ink > maxInk + 0.5) hit('ink', page, -ink, `${Math.round(ink)}%`, box);
      }
      if (/^spot All$/i.test(space)) hit('registration', page, 0, '', box);
    };
    // Kerning cuts words into pieces, so pieces that stand next to each other are one line again, whichever way it runs.
    const lines = [];
    const judge = ({ parts, text, size, colour: ink, box }) => {
      colour('text', ink, box);
      smallest = Math.min(smallest, size);
      const { space, values } = ink;
      letters += text.replace(/\s/g, '').length;
      const quote = `"${text.trim().replace(/\s+/g, ' ').slice(0, 30)}"`;
      if (placeholder(text)) hit('placeholder', page, 0, quote, box);
      const example = `${quote} at ${size.toFixed(1)} pt`;
      if (size < 5.95) hit('small', page, size, example, box);
      else if (size < 7.95 && isWhite(ink)) hit('small-white', page, size, example, box);
      if (/RGB/.test(space) && values.length === 3 && Math.max(...values) < 0.13) hit('rgb-black', page, size, example, { values });
      if (/CMYK/.test(space) && values[3] > 0.8 && values[0] + values[1] + values[2] > 0.08 && size < 14) hit('rich-text', page, size, example, box);
      const heavy = /CMYK/.test(space) ? values.filter((value) => value > 0.2).length : 0;
      if (heavy > 2 && values[3] <= 0.8 && size < 10) hit('many-inks', page, size, `${example} in ${values.map((value, i) => (value ? `${'CMYK'[i]}${Math.round(value * 100)}` : '')).filter(Boolean).join(' ')}`, box);
      if (!print || near(box) * MM >= safe + size * 0.2) return;
      let real = box;
      try {
        const points = parts.flatMap(({ font, glyphs }) => glyphs.flatMap(({ code, matrix }) => glyphShape(pdf, font, code).flatMap(([, ...n]) => Array.from({ length: n.length / 2 }, (_, i) => apply(matrix, n[i * 2], n[i * 2 + 1])))));
        if (points.length) { const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)]; real = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }; }
      } catch { /* without the letter shapes the box of the line has to do */ }
      const gap = near(real) * MM;
      // Letters far outside belong to printer's marks and notes, not to the artwork.
      const away = real.x > trim.x + trim.width || real.x + real.width < trim.x || real.y > trim.y + trim.height || real.y + real.height < trim.y;
      if (gap < safe - 0.05 && !away) hit('edge', page, gap, `${quote} is ${gap < 0 ? 'cut' : `${gap.toFixed(1)} mm from the cut`}`, real);
    };
    walkPage(pdf, page, {
      text: ({ font, glyphs, words: text, size, colour: ink, hidden, box }) => {
        if (hidden || !glyphs.length || size < 0.2) return;
        fonts.set(font.name, { kind: font.kind, embedded: font.embedded });
        if (!text.trim() && font.kind !== 'Type3') return;
        const last = lines.at(-1);
        const [a, b, , , x, y] = glyphs[0].matrix;
        const [cos, sin] = [a, b].map((value) => value / (Math.hypot(a, b) || 1));
        const base = y * cos - x * sin;
        const ends = (one) => [one.x, one.x + one.width].flatMap((px) => [one.y, one.y + one.height].map((py) => px * cos + py * sin));
        const gap = last ? Math.min(...ends(box)) - Math.max(...ends(last.box)) : 0;
        if (last && Math.abs(last.size - size) < 0.1 && Math.hypot(last.cos - cos, last.sin - sin) < 0.02 && Math.abs(last.base - base) < size * 0.3 && gap < size * 0.6 && gap > -size && JSON.stringify(last.colour) === JSON.stringify(ink)) {
          last.text += (gap > size * 0.12 ? ' ' : '') + text;
          last.parts.push({ font, glyphs });
          const [left, bottom] = [Math.min(last.box.x, box.x), Math.min(last.box.y, box.y)];
          last.box = { x: left, y: bottom, width: Math.max(last.box.x + last.box.width, box.x + box.width) - left, height: Math.max(last.box.y + last.box.height, box.y + box.height) - bottom };
        } else lines.push({ parts: [{ font, glyphs }], text, size, colour: ink, box, base, cos, sin });
      },
      paint: ({ kind, colour: fill, width, box }) => {
        if (!box || box.width * box.height === 0 && kind !== 'line') return;
        colour('shape', fill, box);
        const thin = kind === 'line' ? width : kind === 'fill' ? Math.min(box.width, box.height) : Infinity;
        const long = Math.max(box.width, box.height) > 6;
        if (long && thin < 0.245) hit('hairline', page, thin, `${thin.toFixed(2)} pt`, box);
        else if (long && thin < 0.49 && isWhite(fill)) hit('white-line', page, thin, `${thin.toFixed(2)} pt`, box);
        const area = (box.width * box.height) / (trim.width * trim.height);
        const { space, values } = fill;
        if (kind === 'fill' && area > 0.12 && ((/CMYK/.test(space) && values[3] > 0.95 && values[0] + values[1] + values[2] < 0.05) || (/^DeviceGray$/.test(space) && values[0] < 0.05))) hit('flat-black', page, 0, '', null);
      },
      picture: ({ width, height, space, ppi, box }) => {
        colour('picture', { space, values: [] }, box);
        if (box.width < 3 || box.height < 3) return;
        const need = space === 'mask' ? 550 : enoughPpi(distance);
        if (ppi < need * 0.66) hit('ppi', page, ppi, `${width} x ${height} at ${Math.round(ppi)} ppi`, box);
        else if (ppi < need) hit('ppi-low', page, ppi, `${width} x ${height} at ${Math.round(ppi)} ppi`, box);
      },
      effect: (name) => effects.add(name),
    });
    lines.forEach(judge);
  }

  // What is the same on several pages is said once, with their numbers.
  const which = (list) => (pages.length === 1 ? '' : list.length === pages.length ? 'all pages' : `page${list.length > 1 ? 's' : ''} ${list.slice(0, 6).join(', ')}${list.length > 6 ? ' …' : ''}`);
  const same = (words) => { const groups = new Map(); for (const page of pages) { const text = words(page); if (text) groups.set(text, [...(groups.get(text) ?? []), page.number]); } return [...groups].map(([text, list]) => [text, which(list)]); };
  const each = (level, words) => { for (const [text, list] of same(words)) { const line = `${list && `${list}: `}${text}`; say(level, line[0].toUpperCase() + line.slice(1)); } };
  const size = (box) => `${(box.width * MM).toFixed(2)} x ${(box.height * MM).toFixed(2)} mm`;
  console.log(`  ${many(pages.length, 'page')}, ${same(({ declared, trim, media }) => (declared ? `trimmed ${size(trim)} in a sheet of ${size(media)}` : `sheet ${size(media)}, no trim box`)).map(([text, list]) => `${list && `${list.replace(/^all pages/, 'all')} `}${text}`).join('; ')}, PDF ${about.version}${about.producer ? `, made by ${about.producer}` : ''}`);
  if (fonts.size) console.log(`  fonts ${[...fonts].map(([name, { kind }]) => `${name}${kind === 'Type3' ? ' (as drawings)' : ''}`).join(', ')}${Number.isFinite(smallest) ? `, smallest ${smallest.toFixed(1)} pt` : ''}`);
  if (spaces.size) console.log(`  colour ${[...spaces].map(([name, { text, shape, picture }]) => `${name} (${[text && many(text, 'text'), shape && many(shape, 'shape'), picture && many(picture, 'picture')].filter(Boolean).join(', ')})`).join(', ')}`);
  const where = ({ pages: list }) => (pages.length > 1 ? ` (page ${[...list].slice(0, 6).join(', ')})` : '');
  const tell = (key, level, words) => { const entry = found.get(key); if (entry) say(level, words(entry)); };
  const lost = [...fonts].filter(([, { embedded }]) => !embedded).map(([name]) => name);
  if (lost.length) say('fault', `Not in the file: ${lost.join(', ')}. The printer's computer will put another font in its place.`);
  const off = ({ trim }, [w, h]) => Math.abs(trim.width * MM - w) > 0.3 || Math.abs(trim.height * MM - h) > 0.3;
  const like = paper ?? [pages[0].trim.width * MM, pages[0].trim.height * MM];
  each('note', (page) => (pdf.turned(page) ? `it is turned by ${pdf.turned(page)}° when it is shown. Sizes here are those people see.` : ''));
  if (!paper && pages.some((page) => off(page, like))) say('warn', 'The pages have different sizes.');
  tell('placeholder', 'fault', (e) => `${e.example} still stands in for something that is missing${where(e)}.`);
  // A sign maker or a cutter has neither the font nor any use for it.
  const mark = pages.length === 1 && letters < 60 && [...fonts].filter(([, { kind }]) => kind !== 'Type3').map(([name]) => name);
  if (mark.length && isMark(file)) say('warn', `The mark holds a live font (${mark.join(', ')}). Sign makers, cutters and engravers need shapes: render.mjs logo.svg --type pdf writes them.`);
  if (!print) { say('note', 'Checked as a PDF for screens. Add --print for the rules of the press.'); return { pdf, pages }; }

  each('fault', ({ declared, whole, media }) => (declared ? '' : whole ? `the sheet is ${size(media)}: the size plus ${bleed} mm all round, but no trim box says where to cut. render.mjs --mm writes one.` : `there is no trim box${paper ? ` and the sheet is ${size(media)}, not ${paper.map((value) => value + 2 * bleed).join(' x ')} mm` : ''}. The printer cannot know where to cut.`));
  if (paper) {
    const across = [...paper].reverse();
    each('fault', (page) => (page.declared && off(page, paper) && off(page, across) ? `it is trimmed to ${size(page.trim)}, not to ${paper.join(' x ')} mm.` : ''));
    each(pages.every((page) => off(page, paper)) ? 'note' : 'warn', (page) => (page.declared && off(page, paper) && !off(page, across) ? `it lies the other way than ${paper.join(' x ')} mm.` : ''));
  }
  each('fault', ({ declared, whole, trim, bleedBox: outer }) => {
    const least = Math.min(trim.x - outer.x, trim.y - outer.y, outer.x + outer.width - trim.x - trim.width, outer.y + outer.height - trim.y - trim.height) * MM;
    return (declared || whole) && least < bleed - 0.15 ? `the sheet leaves ${Math.max(0, least).toFixed(1)} mm of bleed; ${bleed} mm are needed on every side.` : '';
  });
  tell('edge', 'fault', (e) => `${many(e.n, 'line')} of text closer than ${safe} mm to the cut: ${e.example}${where(e)}. Cutting shifts by a millimetre or so.`);
  tell('rgb-black', 'fault', (e) => `Black text is RGB (${many(e.n, 'line')}, for example ${e.example}). Converted, it is printed with four inks and gets coloured edges. It must be K100${/Skia/.test(about.producer) ? `: render.mjs ${[...e.colours].map((hex) => `--ink "${hex}=K100"`).join(' ')}` : ', set in the program that made the file'}.`);
  tell('rich-text', 'fault', (e) => `Small black text is made of several inks: ${e.example}${where(e)}. Use K100 alone below about 14 pt.`);
  tell('many-inks', 'warn', (e) => `Small text made of three or more inks: ${e.example}${where(e)}. When the plates shift by a tenth of a millimetre it gets coloured edges. Mix the colour from two inks, or print it as a spot colour.`);
  tell('registration', 'fault', (e) => `${many(e.n, 'object')} in 400% ink or in the registration colour${where(e)}. It never dries. Use C60 M40 Y40 K100 at most.`);
  tell('ink', 'fault', (e) => `${many(e.n, 'object')} with more than ${maxInk}% ink, up to ${e.example}${where(e)}.`);
  if (effects.has('white overprint')) say('fault', 'White is set to overprint: it vanishes on the press although every screen shows it. Turn overprint off for white.');
  tell('hairline', 'fault', (e) => `${many(e.n, 'line')} thinner than 0.25 pt, down to ${e.example}${where(e)}. It breaks up or disappears.`);
  tell('white-line', 'warn', (e) => `${many(e.n, 'white line')} thinner than 0.5 pt, down to ${e.example}${where(e)}. The ink around it runs in.`);
  tell('small', 'fault', (e) => `${many(e.n, 'line')} of text below 6 pt: ${e.example}${where(e)}.`);
  tell('small-white', 'warn', (e) => `White text below 8 pt: ${e.example}${where(e)}. Ink fills it in; use 8 pt or more, not a thin weight.`);
  tell('ppi', 'fault', (e) => `${many(e.n, 'picture')} too coarse: ${e.example}${where(e)}.`);
  tell('ppi-low', 'warn', (e) => `${many(e.n, 'picture')} a little coarse: ${e.example}${where(e)}.`);
  tell('flat-black', 'warn', () => 'A large black area is K100 alone and prints as a dark grey. C60 M40 Y40 K100 is a usual deep black; ask the printer.');
  const rgb = [...spaces].filter(([name]) => /RGB|Lab|sRGB/i.test(name));
  if (rgb.length) { const [text, shape, picture] = ['text', 'shape', 'picture'].map((key) => rgb.reduce((sum, [, entry]) => sum + entry[key], 0)); say('warn', `Still RGB: ${[text && many(text, 'text'), shape && many(shape, 'shape'), picture && many(picture, 'picture')].filter(Boolean).join(', ')}. The printer converts it, and bright blue, green and pink turn duller. Send it only to a shop that said it takes RGB.`); }
  if (spaces.has('ICC grey')) say('warn', 'Grey with a profile (Typst\'s luma, black or white). Some presses make it from four inks: write cmyk(0%, 0%, 0%, …%).');
  const drawn = [...fonts].filter(([, { kind }]) => kind === 'Type3').map(([name]) => name);
  if (drawn.length) say('warn', `Letters stored as drawings (Type 3): ${drawn.join(', ')}. Some printers refuse that. A static .ttf in place of an .otf or variable font avoids it.`);
  if (spots.size) say('note', `Extra inks: ${[...spots].join(', ')}. Each one costs a plate; the printer must know what each is for.`);
  const soft = [...effects].filter((name) => /opacity|blending|soft|group/.test(name));
  if (soft.length) say('note', `It holds live transparency (${soft.join(', ')}). Fine for PDF/X-4, not for PDF/X-1a.`);
  if (effects.has('overprint')) say('note', 'Some objects overprint what is below them. Intended for black type and cutting lines only.');
  if (about.layers.length) say('note', `Layers: ${about.layers.slice(0, 8).join(', ')}.`);
  if (about.label && ((/X-1a/.test(about.label) && (rgb.length || soft.length)) || (rgb.some(([name]) => name === 'DeviceRGB')))) say('fault', `It calls itself ${about.label}, but holds ${rgb.length ? 'RGB colour without a profile' : 'live transparency'}. The label is wrong.`);
  else say('note', about.label ? `It calls itself ${about.label}${about.intent ? `, made for ${about.intent}` : ''}. Nobody has certified that here.` : 'It is not a PDF/X file. If the shop asks for one, make it in Affinity, InDesign, Scribus or WeasyPrint (references/print.md).');
  return { pdf, pages };
}

/** A picture of each page, by pdftoppm when it is there, else photographed in the browser's own PDF viewer. */
async function photograph(browser, file, pages, folder) {
  const list = pages.slice(0, 12);
  const poppler = spawnSync('pdftoppm', ['-v'], { encoding: 'utf8' }).status === 0;
  const pictures = [];
  for (const page of list) {
    const { width, height } = page.media;
    const target = path.join(folder, `page-${page.number}`);
    if (poppler) {
      // Large sheets get at least 60 dpi, or their bleed is two pixels wide and nobody can see whether it is filled.
      const dpi = Math.min(300, Math.max((1400 / Math.max(width, height)) * 72, Math.min(60, 72 * Math.sqrt(40e6 / (width * height)))));
      if (spawnSync('pdftoppm', ['-r', dpi.toFixed(2), '-png', '-singlefile', '-f', String(page.number), '-l', String(page.number), file, target]).status === 0) { pictures.push(`${target}.png`); continue; }
    }
    const zoom = 1300 / Math.max(width, height);
    const [w, h] = [Math.round(width * zoom) + 80, Math.round(height * zoom) + 80];
    const view = await browser.newPage({ width: w, height: h });
    try {
      // The same pages, but empty, show where the viewer puts the paper: white on its dark ground.
      const blank = path.join(folder, 'blank.pdf');
      fs.writeFileSync(blank, blankPdf(pages.map(({ media }) => media)));
      const open = async (what, n, ready) => {
        await view.call('Page.navigate', { url: 'about:blank' }); // else only the part after # changes and the old page stays
        await view.call('Page.navigate', { url: `${pathToFileURL(path.resolve(what)).href}#page=${n}&toolbar=0&navpanes=0&view=Fit` });
        for (let i = 0; i < 25; i += 1) { await sleep(300); const shot = decodePng(await view.screenshot()); if (ready(shot)) return shot; }
        return null;
      };
      const light = ({ data, width: across, channels }, x, y) => data[(y * across + x) * channels];
      const [cx, cy] = [w >> 1, h >> 1];
      const empty = await open(blank, page.number, (shot) => light(shot, cx, cy) > 250);
      if (!empty) continue;
      let [left, right, top, bottom] = [cx, cx, cy, cy];
      while (left > 0 && light(empty, left - 1, cy) > 250) left -= 1;
      while (right < empty.width - 1 && light(empty, right + 1, cy) > 250) right += 1;
      while (top > 0 && light(empty, cx, top - 1) > 250) top -= 1;
      while (bottom < empty.height - 1 && light(empty, cx, bottom + 1) > 250) bottom += 1;
      // Until the page is painted the viewer shows only its own dark ground there.
      const ground = light(empty, 4, 4);
      const painted = (shot) => { let n = 0; for (let y = top; y < bottom; y += 9) for (let x = left; x < right; x += 9) if (light(shot, x, y) !== ground) n += 1; return n > 40; };
      if (right - left < 100 || !(await open(file, page.number, painted))) continue;
      await sleep(300);
      const { width: across, channels, data } = decodePng(await view.screenshot());
      const [wide, high] = [right - left + 1, bottom - top + 1];
      const paperOnly = Buffer.concat(Array.from({ length: high }, (_, y) => data.subarray(((top + y) * across + left) * channels, ((top + y) * across + left + wide) * channels)));
      fs.writeFileSync(`${target}.png`, encodePng({ width: wide, height: high, channels, data: paperOnly }));
      pictures.push(`${target}.png`);
    } finally {
      await view.close();
    }
  }
  return { pictures, by: poppler ? 'pdftoppm' : 'the browser' };
}

/** Colour that stops at the cut: inside the line there is something, one millimetre outside there is only paper. Null when it is too small to see. */
function shortBleed(picture, { media, trim }) {
  const { width, height, channels, data } = decodePng(fs.readFileSync(picture));
  const zoom = width / media.width;
  if ((media.width - trim.width) * zoom < 7) return null;
  const light = (x, y) => { const at = (Math.min(height - 1, Math.max(0, Math.round(y))) * width + Math.min(width - 1, Math.max(0, Math.round(x)))) * channels; return Math.min(data[at], data[at + 1], data[at + 2]) > 247; };
  const box = { left: (trim.x - media.x) * zoom, right: (trim.x + trim.width - media.x) * zoom, top: (media.y + media.height - trim.y - trim.height) * zoom, bottom: (media.y + media.height - trim.y) * zoom };
  const step = Math.max(1.5, (0.6 / MM) * zoom);
  const out = Math.max(1.5, (1.5 / MM) * zoom);
  const sides = { left: [box.left, -1, 0], right: [box.right, 1, 0], top: [box.top, 0, -1], bottom: [box.bottom, 0, 1] };
  const result = [];
  for (const [name, [edge, dx, dy]] of Object.entries(sides)) {
    const [from, to] = dx ? [box.top, box.bottom] : [box.left, box.right];
    let [all, short] = [0, 0];
    for (let at = from + step * 2; at < to - step * 2; at += 1) {
      all += 1;
      const [ix, iy, ox, oy] = dx ? [edge - dx * step, at, edge + dx * out, at] : [at, edge - dy * step, at, edge + dy * out];
      if (!light(ix, iy) && light(ox, oy)) short += 1;
    }
    if (short / all > 0.02) result.push(`${name} (${Math.round((short / all) * 100)}% of the side)`);
  }
  return result;
}

// ------------------------------------------------------------------------------------------------ main

process.stdout.on('error', () => {}); // "| head" stops reading early; the files are finished all the same
await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: { for: { type: 'string' }, print: { type: 'boolean' }, mm: { type: 'string' }, bleed: { type: 'string' }, safe: { type: 'string', default: '3' }, 'max-ink': { type: 'string', default: '300' }, distance: { type: 'string' }, out: { type: 'string', default: 'artwork/preflight' }, browser: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) {
    throw new UserError(error.message);
  }
  const { values, positionals } = parsed;
  if (values.help || !positionals.length) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  const number = (key) => { const value = Number(values[key]); if (values[key] !== undefined && !(value >= 0)) throw new UserError(`--${key} needs a number.`); return values[key] === undefined ? undefined : value; };
  const [bleed, safe, maxInk, distance] = [number('bleed'), number('safe'), number('max-ink'), number('distance')];
  if (values.for && values.mm) throw new UserError('Use --for or --mm, not both.');
  const asked = values.for || values.mm ? format({ name: values.for, mm: values.mm, bleed, distance }) : null;
  const print = !!values.print || !!asked?.mm;
  const [other, working] = [[], []];
  const files = positionals.flatMap((name) => {
    if (!fs.existsSync(name)) throw new UserError(`No such file: ${name}`);
    if (!fs.statSync(name).isDirectory()) { if (!['font', 'html'].includes(readImage(name).kind)) return [name]; other.push(name); return []; }
    const all = fs.readdirSync(name, { withFileTypes: true }).filter((one) => one.isFile() && !one.name.startsWith('.')).map((one) => one.name).sort();
    const ours = /(^|-)(review|overview)\.jpg$|-mark-sheet\.png$|^type-sheet\.jpg$/;
    working.push(...all.filter((one) => ours.test(one)));
    const inside = all.filter((one) => !ours.test(one));
    const known = inside.filter((one) => /\.(png|jpe?g|webp|gif|svg|pdf|ico)$/i.test(one));
    other.push(...inside.filter((one) => !known.includes(one)));
    return known.map((one) => path.join(name, one));
  });
  if (!files.length) throw new UserError(`No finished pictures, SVG or PDF files in ${positionals.join(', ')}.`);

  const out = path.resolve(values.out);
  const browser = await launch({ browser: values.browser });
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'preflight-'));
  let [faults, warnings] = [0, 0];
  const [cells, sheets] = [[], []];
  const taken = new Map(); // two flyer.pdf from different folders each keep their page pictures
  try {
    for (const file of files) {
      const info = readImage(file);
      const form = asked ?? formatOf(file);
      const bad = [];
      const say = (level, text) => { if (level === 'fault') { faults += 1; bad.push(text); } else if (level === 'warn') warnings += 1; console.log(`  ${{ fault: '✖', warn: '!', note: '·' }[level]} ${text}`); };
      const facts = info.width ? [`${info.width} x ${info.height}`, info.kind, info.colour + (info.bits > 8 ? ` ${info.bits} bit` : ''), { used: 'see-through', unused: 'alpha channel, unused' }[info.alpha], info.profile, info.animated && 'animated', kb(info.bytes)] : [info.kind, kb(info.bytes)];
      console.log(`→ ${show(file)}  ${facts.filter(Boolean).join(', ')}${form && !values.for && !values.mm ? `  [${form.key}]` : ''}`);
      const paper = asked?.mm ?? (form?.mm && info.kind === 'pdf' ? form.mm : null);
      // One folder often holds the poster and its posts: with --print a post is still held against its network.
      const rules = { print: info.kind === 'pdf' ? print || !!form?.mm : print && (!form || !!form.mm), paper, bleed: bleed ?? asked?.bleed ?? form?.bleed ?? 3, safe, maxInk, distance: distance ?? form?.distance ?? 0.4 };
      try {
        const ending = path.extname(file).slice(1).toLowerCase().replace('jpeg', 'jpg');
        if (info.whole === false) say('fault', 'The file breaks off before its end, as after a stopped download. Get it again.');
        else if (info.kind !== 'unknown' && ending !== info.kind) say('fault', `The name says ${ending || 'nothing'}, but it is a ${info.kind} file. Uploads refuse that: give it the right ending.`);
        if (info.kind === 'pdf') {
          const { pages } = checkPdf(file, rules, say);
          const { pictures, by } = await photograph(browser, file, pages, temp);
          if (!pictures.length) say('note', 'No picture of the pages could be made here. Open the PDF and look at every page.');
          const empty = pictures.flatMap((picture, i) => (isFlat(decodePng(fs.readFileSync(picture))) ? [pages[i].number] : []));
          if (empty.length) say(empty.length === pages.length ? 'fault' : 'warn', `${pages.length === 1 ? 'The page is' : empty.length === 1 ? `Page ${empty[0]} is` : `Pages ${empty.join(', ')} are`} empty: one flat colour and nothing on it.`);
          if (rules.print) pictures.forEach((picture, i) => { const short = pages[i].media.width - pages[i].trim.width > 2 ? shortBleed(picture, pages[i]) : []; if (!short) say('note', 'It is too large to see here whether colour fills the bleed. Look at the edges in a PDF program.'); if (short?.length) say('fault', `Page ${pages[i].number}: colour stops at the cut on the ${short.join(', ')}. Run it out to the bleed, or a white edge shows after cutting.`); });
          if (pictures.length) {
            const stem = files.filter((name) => /\.pdf$/i.test(name)).length > 1 ? `pages-${path.basename(file).replace(/\.pdf$/i, '')}` : 'pages';
            taken.set(stem, (taken.get(stem) ?? 0) + 1);
            const sheet = path.join(out, `${stem}${taken.get(stem) > 1 ? `-${taken.get(stem)}` : ''}.jpg`);
            fs.mkdirSync(out, { recursive: true });
            const wide = pages.length === 1 ? 900 : 460;
            await drawHtml(browser, sheet, `<h1>${escapeHtml(path.basename(file))}</h1><main>${pictures.map((picture, i) => {
              const { media, trim, marks = [] } = pages[i];
              const width = Math.min(wide, (900 * media.width) / media.height);
              const flip = (box) => `x="${box.x - media.x}" y="${media.y + media.height - box.y - box.height}" width="${box.width}" height="${box.height}"`;
              const line = media.width / 500;
              return `<figure style="width:${width}px"><img src="${pathToFileURL(picture).href}"><svg class="over" viewBox="0 0 ${media.width} ${media.height}">${rules.print ? `<rect ${flip(trim)} fill="none" stroke="#e5007a" stroke-width="${line}"/>` : ''}${marks.filter(({ key }) => key !== 'flat-black').slice(0, 60).map((box) => `<rect ${flip(box)} fill="none" stroke="#d0021b" stroke-width="${line * 1.5}"/>`).join('')}</svg><figcaption>Page ${pages[i].number}${rules.print ? '. Pink = cut line' : ''}${marks.length ? ', red = named in the terminal' : ''}</figcaption></figure>`;
            }).join('')}</main>`);
            sheets.push(sheet);
            console.log(`  · page pictures by ${by}${pages.length > pictures.length ? `, the first ${pictures.length} of ${pages.length}` : ''}`);
          }
        } else if (info.kind === 'svg') {
          for (const { level, text } of await svgFaults(browser, file)) say(level, text);
          const ink = !bad.some((text) => /other files/.test(text)) && await svgInk(browser, svgText(file));
          if (ink && !ink.shows) say('fault', `It shows nothing${ink.fits ? `: its drawing lies outside of its viewBox. This one fits: ${ink.fits}` : '.'}`);
          else if (ink?.inside < 0.5) say('fault', `Its viewBox shows only ${Math.round(ink.inside * 100)}% of the drawing. This one shows all of it: ${ink.fits}`);
          else if (ink?.far > 0.002) say('warn', `The drawing goes on outside of its viewBox at the ${ink.side}. Right for a pattern, but a logo is cut there: ${ink.fits} shows all of it.`);
        } else if (info.width) {
          checkPicture(info, form, { ...rules, paper: asked?.mm ?? form?.mm ?? null }, say);
          const seen = await glance(browser, file, info, temp);
          if (!seen) { if (info.whole) say('fault', 'It cannot be opened: the file is damaged.'); } else if (isFlat(seen.small)) say('fault', seen.small.channels === 4 ? 'It shows nothing: every pixel is see-through.' : 'The picture is one flat colour. Is something missing?');
          else {
            // The full picture of a camera is a little soft everywhere, so only smaller ones are judged.
            const edge = Math.max(info.width, info.height) <= 2600 ? crispest(seen.middle) : null;
            if (edge >= 1.7) say('warn', `Nothing in it is crisp: even the sharpest edges run over ${edge.toFixed(1)} pixels. It looks enlarged from a smaller picture: ask for the original, or export the artwork again at this size.`);
          }
        } else if (info.kind === 'ico') {
          const [odd, square] = [info.sizes.filter(([w, h]) => w !== h), info.sizes.map(([w]) => w)];
          if (odd.length) say('fault', `It holds ${odd.map((pair) => pair.join(' x ')).join(', ')} px. An icon for tabs is square.`);
          say([16, 32].every((size) => square.includes(size)) ? 'note' : 'warn', `It holds ${square.join(', ')} px; a tab needs 16 and 32.`);
        } else say('fault', 'It is no picture, SVG or PDF that can be read here.');
      } catch (error) {
        // One bad file must not hide what is wrong with the others.
        if (info.whole !== false) say('fault', `It cannot be read. ${error.message.split('\n')[0]}`);
      }
      if (/^(png|jpg|webp|gif|svg)$/.test(info.kind)) cells.push({ image: file, text: `${path.basename(file)}\n${info.width ? `${info.width} x ${info.height}, ` : ''}${kb(info.bytes)}`, note: bad.length ? `${bad[0].split(/[.:] /)[0].replace(/[.:]$/, '')}${bad.length > 1 ? ` and ${bad.length - 1} more` : ''}` : undefined });
    }
    if (cells.length) {
      const names = await drawSheets(browser, { folder: out, name: 'preflight', title: 'Finished files', cells, columns: Math.min(5, Math.max(3, cells.length)), rows: 5, clear: true, css: 'body{background:#d4d4d0;color:#1c1c1a;padding:22px}main:not(.own) img{width:auto;max-height:560px;border-radius:0}figcaption{white-space:pre-line}i{color:#c0021b}' });
      sheets.push(...names.map((name) => path.join(out, name)));
      if (cells.some(({ image }) => !/\.svg$/i.test(image))) console.log(`→ words inside pictures are not read here: whether they are right, large enough and stand out from their ground, look at ${sheets.slice(-names.length).map(show).join(', ')}`);
    }
  } finally {
    await browser.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
  if (working.length) console.log(`→ made for looking only, do not send along: ${working.slice(0, 8).join(', ')}${working.length > 8 ? ` and ${working.length - 8} more` : ''}`);
  if (other.length) console.log(`→ not looked at: ${other.slice(0, 8).join(', ')}${other.length > 8 ? ` and ${other.length - 8} more` : ''}`);
  if (sheets.length) console.log(`→ look at ${sheets.map(show).join(', ')}`);
  console.log(faults ? `✖ ${faults} to fix${warnings ? `, ${warnings} to look at` : ''} in ${many(files.length, 'file')}` : `✓ ${many(files.length, 'file')}: nothing that must be fixed${warnings ? `, ${warnings} to look at` : ''}`);
  return faults ? 1 : 0;
});
