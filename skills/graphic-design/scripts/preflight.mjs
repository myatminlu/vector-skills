#!/usr/bin/env node
/**
 * Reads finished files the way a store, a network or a printer will, and says what they would refuse.
 *
 *   node preflight.mjs artwork                                  a folder and all inside; names like poster-story.png tell the format
 *   node preflight.mjs a.png b.jpg --for ig-portrait            pictures against one format of assets/sizes.json
 *   node preflight.mjs flyer.pdf --print --mm 148x210           a PDF against the rules of the press
 *   node preflight.mjs photo.jpg --print --mm 297x420           is this picture large enough for that size on paper?
 *   node preflight.mjs logo.svg                                 will this SVG look the same on another computer?
 *
 * Options
 *   --print             rules for paper: boxes, bleed, inks, resolution, smallest type and lines. A picture named after a
 *                       screen format (poster-story.png) keeps the rules of that format
 *   --mm <w>x<h>        trimmed size it must have (or --for a5)        --bleed <mm>  default 3 (or as in sizes.json)
 *   --round             the piece is cut to a circle as wide as --mm: words and bleed are measured against that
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
import { launch, runMain, UserError } from './lib/browser.mjs';
import { crispest, decodePng, encodePng, readImage, svgText } from './lib/image.mjs';
import { aboutPdf, apply, blankPdf, glyphShape, isWhite, leftovers, MM, onGrey, openPdf, walkPage } from './lib/pdf.mjs';
import { drawHtml } from './lib/review.mjs';
import { svgFaults, svgInk } from './lib/svg-copy.mjs';
import { drawSheets, escapeHtml } from './lib/sheet.mjs';

const show = (file) => path.relative(process.cwd(), file) || '.';
const kb = (bytes) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(1)} MB`);
const mm = (points) => `${(points * MM).toFixed(1)} mm`;
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const holds = (a, b) => a.x < b.x + 0.5 && a.y < b.y + 0.5 && a.x + a.width > b.x + b.width - 0.5 && a.y + a.height > b.y + b.height - 0.5;
const hexOf = (rgb) => `#${rgb.map((value) => Math.round(value * 255).toString(16).padStart(2, '0')).join('')}`;

/** Which format a file belongs to: the one that was asked for, or the one named last in its own name. */
function formatOf(file, asked) {
  if (asked) return asked;
  const name = path.basename(file).toLowerCase();
  // render.mjs writes the format last, so in "our-story-a4.pdf" it is a4: the match that ends last wins, then the longest.
  const found = Object.keys(TABLE.formats).flatMap((key) => [...name.matchAll(new RegExp(`(?<=^|[-_ ])${key}(?=[-_ .]|$)`, 'g'))].map(({ index }) => ({ key, end: index + key.length })));
  const [best] = found.sort((a, b) => b.end - a.end || b.key.length - a.key.length);
  if (best) return format({ name: best.key });
  const [, mm, round] = name.match(/(?<=^|[-_ ])(\d+(?:\.\d+)?x\d+(?:\.\d+)?)mm(-round)?(?=[-_ .]|$)/) ?? []; // from render.mjs --mm
  return mm ? format({ mm, round: !!round }) : null;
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
    const small = decodePng(await page.screenshot({ clip: box, transparent: true, looks: 4 }));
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
function checkPdf(file, { print, paper, round, bleed, safe, maxInk, distance }, say) {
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
  let [smallest, letters, most] = [Infinity, 0, 0];
  const several = ({ space, values }) => /CMYK/.test(space) && values.filter((value) => value > 0.2).length > 2;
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
    /** The room between some points and the cut; negative outside of it. */
    const near = (points) => (round ? trim.width / 2 - Math.max(...points.map(([x, y]) => Math.hypot(x - trim.x - trim.width / 2, y - trim.y - trim.height / 2)))
      : Math.min(...points.map(([x, y]) => Math.min(x - trim.x, y - trim.y, trim.x + trim.width - x, trim.y + trim.height - y))));
    const corners = ({ x, y, width, height }) => [[x, y], [x + width, y], [x, y + height], [x + width, y + height]];
    const colour = (kind, { space, values, stops = [] }, box) => {
      const key = space.replace(/^gradient /, '');
      const entry = spaces.get(key) ?? { text: 0, shape: 0, picture: 0 };
      entry[kind] += 1;
      spaces.set(key, entry);
      if (space.startsWith('spot ')) spots.add(space.slice(5));
      const mixes = [values, ...stops].filter((mix) => mix.length === 4);
      if (/^(Device|ICC )?CMYK$/.test(key) && mixes.length) {
        const ink = Math.max(...mixes.map((mix) => mix.reduce((sum, value) => sum + value, 0))) * 100;
        most = Math.max(most, ink);
        if (ink >= 399) hit('registration', page, -ink, '', box);
        else if (ink > maxInk + 0.5) hit('ink', page, -ink, `${Math.round(ink)}%`, box);
      }
      if (/^spot All$/i.test(space)) hit('registration', page, 0, '', box);
    };
    // Kerning cuts words into pieces, so pieces that stand next to each other are one line again, whichever way it runs.
    const lines = [];
    const grounds = []; // filled areas in the order they are painted, to know what a white line is cut out of and what lies under black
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
      if (several(ink) && values[3] <= 0.8 && size < 10) hit('many-inks', page, size, `${example} in ${values.map((value, i) => (value ? `${'CMYK'[i]}${Math.round(value * 100)}` : '')).filter(Boolean).join(' ')}`, box);
      if (!print || near(corners(box)) * MM >= safe + size * 0.2) return;
      let [real, points] = [box, corners(box)];
      try {
        const shapes = parts.flatMap(({ font, glyphs }) => glyphs.flatMap(({ code, matrix }) => glyphShape(pdf, font, code).flatMap(([, ...n]) => Array.from({ length: n.length / 2 }, (_, i) => apply(matrix, n[i * 2], n[i * 2 + 1])))));
        if (shapes.length) { const [xs, ys] = [shapes.map(([x]) => x), shapes.map(([, y]) => y)]; points = shapes; real = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }; }
      } catch { /* without the letter shapes the box of the line has to do */ }
      const gap = near(points) * MM;
      // Letters far outside belong to printer's marks and notes, not to the artwork.
      const away = real.x > trim.x + trim.width || real.x + real.width < trim.x || real.y > trim.y + trim.height || real.y + real.height < trim.y;
      if (gap < safe - 0.05 && !away) hit('edge', page, gap, `${quote} is ${gap < 0 ? 'cut' : `${gap.toFixed(1)} mm from the ${round ? 'round ' : ''}cut`}`, real);
    };
    walkPage(pdf, page, {
      text: ({ font, glyphs, words: text, size, colour: ink, hidden, box }) => {
        if (hidden || !glyphs.length || size < 0.2) return;
        page.art = true;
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
      paint: ({ kind, colour: fill, width, overprint, box }) => {
        if (!box || box.width * box.height === 0 && kind !== 'line') return;
        if (kind === 'line' && fill.space.startsWith('spot ')) page.cut = true; else page.art = true;
        colour('shape', fill, box);
        const thin = kind === 'line' ? width : kind === 'fill' ? Math.min(box.width, box.height) : Infinity;
        const long = Math.max(box.width, box.height) > 6;
        if (long && thin < 0.245) hit('hairline', page, thin, `${thin.toFixed(2)} pt`, box);
        else if (long && thin < 0.49 && isWhite(fill)) hit('white-line', page, thin, `${thin.toFixed(2)} pt`, box);
        else if (long && thin < 0.99 && isWhite(fill) && grounds.findLast(({ box: ground }) => overlaps(ground, box))?.inked) hit('white-inks', page, thin, `${thin.toFixed(2)} pt`, box);
        const inks = JSON.stringify(fill);
        const below = overprint && kind === 'fill' ? grounds.filter((ground) => ground.inks !== inks && overlaps(ground.box, box)) : [];
        if (Math.min(box.width, box.height) * MM > 5 && below.some((ground) => !holds(ground.box, box))) hit('see-through', page, -Math.min(box.width, box.height), `${Math.round(box.width * MM)} x ${Math.round(box.height * MM)} mm`, box);
        if (kind === 'fill') grounds.push({ box, inks, inked: several(fill), bare: isWhite(fill) });
        const area = (box.width * box.height) / (trim.width * trim.height);
        const { space, values } = fill;
        if (kind === 'fill' && area > 0.12 && below.every(({ bare }) => bare) && ((/CMYK/.test(space) && values[3] > 0.95 && values[0] + values[1] + values[2] < 0.05) || (/^DeviceGray$/.test(space) && values[0] < 0.05))) hit('flat-black', page, 0, '', null);
      },
      picture: ({ width, height, space, ppi, box }) => {
        page.art = true;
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
  if (spaces.size) console.log(`  colour ${[...spaces].map(([name, { text, shape, picture }]) => `${name} (${[text && many(text, 'text'), shape && many(shape, 'shape'), picture && many(picture, 'picture')].filter(Boolean).join(', ')})`).join(', ')}${print && most ? `, most ink ${Math.round(most)}%${effects.has('overprint') ? ' and what overprints on top of it' : ''}` : ''}`);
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
  tell('see-through', 'warn', (e) => `${many(e.n, 'large area')} overprint${e.n === 1 ? 's' : ''}, up to ${e.example}${where(e)}, and the edge of another colour lies below: on paper it shows through. Give the area a colour of its own without overprint, for black C60 M40 Y40 K100.`);
  tell('hairline', 'fault', (e) => `${many(e.n, 'line')} thinner than 0.25 pt, down to ${e.example}${where(e)}. It breaks up or disappears.`);
  tell('white-line', 'warn', (e) => `${many(e.n, 'white line')} thinner than 0.5 pt, down to ${e.example}${where(e)}. The ink around it runs in.`);
  tell('white-inks', 'warn', (e) => `${many(e.n, 'white line')} thinner than 1 pt on a ground of three or more inks, down to ${e.example}${where(e)}. When the plates shift by a tenth of a millimetre, colour runs into them. Draw them 1 pt or wider.`);
  tell('small', 'fault', (e) => `${many(e.n, 'line')} of text below 6 pt: ${e.example}${where(e)}.`);
  tell('small-white', 'warn', (e) => `White text below 8 pt: ${e.example}${where(e)}. Ink fills it in; use 8 pt or more, not a thin weight.`);
  tell('ppi', 'fault', (e) => `${many(e.n, 'picture')} too coarse: ${e.example}${where(e)}.`);
  tell('ppi-low', 'warn', (e) => `${many(e.n, 'picture')} a little coarse: ${e.example}${where(e)}.`);
  tell('flat-black', 'warn', () => 'A large black area is K100 alone and prints as a dark grey. C60 M40 Y40 K100 is a usual deep black; ask the printer.');
  const rgb = [...spaces].filter(([name]) => /RGB|Lab|sRGB/i.test(name));
  if (rgb.length) { const [text, shape, picture] = ['text', 'shape', 'picture'].map((key) => rgb.reduce((sum, [, entry]) => sum + entry[key], 0)); say('warn', `Still RGB: ${[text && many(text, 'text'), shape && many(shape, 'shape'), picture && many(picture, 'picture')].filter(Boolean).join(', ')}. The printer converts it, and bright blue, green and pink turn duller. Send it only to a shop that said it takes RGB.`); }
  const old = leftovers(pdf);
  if (old.rgb) say('warn', `An earlier version of the drawing is still inside the file, in RGB (${many(old.rgb, 'stream')}). No page shows it, but a shop that looks into the file finds it. Write the file anew: render.mjs does, other programs with "save as" in place of "save".`);
  else if (old.replaced) say('note', `The file was saved again on top of an earlier version (${many(old.replaced, 'object')} are there twice). Harmless, but a new export is smaller and cleaner.`);
  if (spaces.has('ICC grey')) say('warn', 'Grey with a profile (Typst\'s luma, black or white). Some presses make it from four inks: write cmyk(0%, 0%, 0%, …%).');
  const drawn = [...fonts].filter(([, { kind }]) => kind === 'Type3').map(([name]) => name);
  if (drawn.length) say('warn', `Letters stored as drawings (Type 3): ${drawn.join(', ')}. Some printers refuse that. A static .ttf in place of an .otf or variable font avoids it.`);
  each('note', (page) => (page.cut && !page.art ? `there is nothing on it but lines in a spot colour (${[...spots].join(', ')}): a cut line, which needs no bleed.` : ''));
  if (spots.size && pages.some(({ art }) => art)) say('note', `Extra inks: ${[...spots].join(', ')}. Each one costs a plate; the printer must know what each is for.`);
  const soft = [...effects].filter((name) => /opacity|blending|soft|group/.test(name));
  if (soft.length) say('note', `It holds live transparency (${soft.join(', ')}). Fine for PDF/X-4, not for PDF/X-1a.`);
  if (effects.has('overprint')) say('note', 'Some objects overprint what is below them. Intended for black type and cutting lines only.');
  if (about.layers.length) say('note', `Layers: ${about.layers.slice(0, 8).join(', ')}.`);
  if (about.label && ((/X-1a/.test(about.label) && (rgb.length || soft.length)) || (rgb.some(([name]) => name === 'DeviceRGB')))) say('fault', `It calls itself ${about.label}, but holds ${rgb.length ? 'RGB colour without a profile' : 'live transparency'}. The label is wrong.`);
  else say('note', about.label ? `It calls itself ${about.label}${about.intent ? `, made for ${about.intent}` : ''}. Nobody has certified that here.` : 'It is not a PDF/X file. If the shop asks for one, make it in Affinity, InDesign, Scribus or WeasyPrint (references/print.md).');
  return { pdf, pages };
}

/** How light a pixel is, by its first channel: enough for white, grey and black. */
const light = ({ data, width, channels }, x, y) => data[(y * width + x) * channels];

/** Where the viewer of the browser puts the paper, by the sizes of all pages and the number of the one that is shown. */
const papers = new Map();

/** The same pages, but empty, show where the paper lies: white on the dark ground of the viewer. Null when it is not shown. */
async function paperOf(browser, pages, { number, media }, folder) {
  const zoom = 1300 / Math.max(media.width, media.height);
  const [width, height] = [media.width, media.height].map((side) => Math.round(side * zoom) + 80);
  const blank = path.join(folder, `blank-${number}.pdf`);
  fs.writeFileSync(blank, blankPdf(pages.map((page) => page.media)));
  const image = await browser.pdfPicture(blank, { number, width, height, ready: (shot) => { const seen = decodePng(shot); return light(seen, seen.width >> 1, seen.height >> 1) > 250; } });
  if (!image) return null;
  const empty = decodePng(image);
  const [cx, cy] = [empty.width >> 1, empty.height >> 1];
  let [left, right, top, bottom] = [cx, cx, cy, cy];
  while (left > 0 && light(empty, left - 1, cy) > 250) left -= 1;
  while (right < empty.width - 1 && light(empty, right + 1, cy) > 250) right += 1;
  while (top > 0 && light(empty, cx, top - 1) > 250) top -= 1;
  while (bottom < empty.height - 1 && light(empty, cx, bottom + 1) > 250) bottom += 1;
  return right - left < 100 ? null : { image, ground: light(empty, 4, 4), width, height, left, right, top, bottom };
}

/** Pictures of the pages with these numbers, by pdftoppm when it is there, else by the PDF viewer of the browser: { shots: Map number → file, by }. */
async function photograph(browser, file, pages, folder, numbers) {
  const poppler = spawnSync('pdftoppm', ['-v'], { encoding: 'utf8' }).status === 0;
  const shots = new Map();
  fs.mkdirSync(folder, { recursive: true });
  const wanted = pages.filter(({ number }) => numbers.includes(number));
  const one = async (page) => {
    const { width, height } = page.media;
    const target = path.join(folder, `page-${page.number}`);
    if (poppler) {
      // Large sheets get at least 60 dpi, or their bleed is two pixels wide and nobody can see whether it is filled.
      const dpi = Math.min(300, Math.max((1400 / Math.max(width, height)) * 72, Math.min(60, 72 * Math.sqrt(40e6 / (width * height)))));
      if (spawnSync('pdftoppm', ['-r', dpi.toFixed(2), '-png', '-singlefile', '-f', String(page.number), '-l', String(page.number), file, target]).status === 0) return `${target}.png`;
    }
    const key = `${page.number} of ${pages.map(({ media }) => `${media.width}x${media.height}`)}`;
    if (!papers.has(key)) papers.set(key, paperOf(browser, pages, page, folder));
    const paper = await papers.get(key);
    if (!paper) return null;
    const { ground, left, right, top, bottom } = paper;
    const image = await browser.pdfPicture(file, {
      number: page.number, width: paper.width, height: paper.height,
      ready(shot, ms) {
        // First comes the dark ground, then the paper, then what stands on it. A page that is still bare after three seconds is empty.
        if (ms < 3000 && shot.equals(paper.image)) return false;
        const seen = decodePng(shot);
        let n = 0;
        for (let y = top; y < bottom; y += 9) for (let x = left; x < right; x += 9) if (light(seen, x, y) !== ground) n += 1;
        return n > 40;
      },
    });
    if (!image) return null;
    const { width: across, channels, data } = decodePng(image);
    const [wide, high] = [right - left + 1, bottom - top + 1];
    const paperOnly = Buffer.concat(Array.from({ length: high }, (_, y) => data.subarray(((top + y) * across + left) * channels, ((top + y) * across + left + wide) * channels)));
    fs.writeFileSync(`${target}.png`, encodePng({ width: wide, height: high, channels, data: paperOnly }));
    return `${target}.png`;
  };
  let next = 0;
  await Promise.all([0, 1, 2].map(async () => {
    while (next < wanted.length) {
      const page = wanted[next];
      next += 1;
      const shot = await one(page);
      if (shot) shots.set(page.number, shot);
    }
  }));
  return { shots, by: poppler ? 'pdftoppm' : 'the browser' };
}

const readPicture = (name) => decodePng(fs.readFileSync(name));

/** A page of one colour. Its outermost pixels do not count: there a ground is blended with the paper around it. */
function isBlank({ width, height, channels, data }) {
  const rows = Array.from({ length: Math.max(1, height - 6) }, (_, y) => data.subarray(((y + 3) * width + 3) * channels, ((y + 4) * width - 3) * channels));
  return isFlat({ channels, data: Buffer.concat(rows) });
}

/**
 * Colour that stops at the cut: inside the line there is something, one millimetre outside there is only white. Null when it is
 * too small to see. `grey` is the same page on a grey ground: what is white there too was painted white. That is a gap only
 * where its edge runs along the cut; elsewhere it is a white shape that crosses the line.
 */
function shortBleed(picture, { media, trim }, { round, grey }) {
  const { width, height } = picture;
  const zoom = width / media.width;
  if ((media.width - trim.width) * zoom < 7) return null;
  const white = ({ data, channels }, x, y) => { const at = (Math.min(height - 1, Math.max(0, Math.round(y))) * width + Math.min(width - 1, Math.max(0, Math.round(x)))) * channels; return Math.min(data[at], data[at + 1], data[at + 2]) > 247; };
  const [left, right, top, bottom] = [trim.x - media.x, trim.x + trim.width - media.x, media.y + media.height - trim.y - trim.height, media.y + media.height - trim.y].map((value) => value * zoom);
  const [inside, out] = [Math.max(1.5, (0.6 / MM) * zoom), Math.max(1.5, (1.5 / MM) * zoom)];
  const straight = Math.max(8, (2.5 / MM) * zoom);
  /** The share of a side that is short. A ray for each of its pixels: point(t) lies t pixels outside of the cut. */
  const share = (rays) => {
    const edges = rays.map((point) => {
      if (white(picture, ...point(-inside)) || !white(picture, ...point(out))) return null;
      let t = out;
      while (t > -inside && white(picture, ...point(t - 1))) t -= 1;
      return { t, bare: !grey || !white(grey, ...point(out)) };
    });
    let short = 0;
    for (let i = 0, end; i < edges.length; i = end) {
      end = i + 1;
      if (!edges[i]) continue;
      while (edges[end] && Math.abs(edges[end].t - edges[i].t) <= 1) end += 1;
      short += end - i >= straight ? end - i : edges.slice(i, end).filter(({ bare }) => bare).length;
    }
    return short / rays.length;
  };
  const percent = (part) => `${Math.round(part * 100)}%`;
  if (round) {
    const [x, y, r] = [(left + right) / 2, (top + bottom) / 2, (right - left) / 2];
    const part = share(Array.from({ length: Math.ceil(2 * Math.PI * r) }, (_, i) => (t) => [x + (r + t) * Math.cos(i / r), y + (r + t) * Math.sin(i / r)]));
    return part > 0.02 ? [`along ${percent(part)} of the circle`] : [];
  }
  const along = (from, to, ray) => Array.from({ length: Math.max(1, Math.floor(to - from - 4 * inside)) }, (_, i) => ray(from + 2 * inside + i));
  const sides = {
    left: along(top, bottom, (at) => (t) => [left - t, at]), right: along(top, bottom, (at) => (t) => [right + t, at]),
    top: along(left, right, (at) => (t) => [at, top - t]), bottom: along(left, right, (at) => (t) => [at, bottom + t]),
  };
  return Object.entries(sides).map(([name, rays]) => [name, share(rays)]).filter(([, part]) => part > 0.02).map(([name, part]) => `on the ${name} (${percent(part)} of the side)`);
}

// ------------------------------------------------------------------------------------------------ main

process.stdout.on('error', () => {}); // "| head" stops reading early; the files are finished all the same
await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: { for: { type: 'string' }, print: { type: 'boolean' }, mm: { type: 'string' }, round: { type: 'boolean' }, bleed: { type: 'string' }, safe: { type: 'string', default: '3' }, 'max-ink': { type: 'string', default: '300' }, distance: { type: 'string' }, out: { type: 'string', default: 'artwork/preflight' }, browser: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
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
  if (values.round && !values.mm && !values.for) throw new UserError('How large is the round piece? Give --mm 60x60 --round.');
  const asked = values.for || values.mm ? format({ name: values.for, mm: values.mm, round: values.round, bleed, distance }) : null;
  const print = !!values.print || !!asked?.mm;
  const [other, working] = [[], []];
  const out = path.resolve(values.out);
  /** All files of a folder and of the folders inside it, but no hidden ones, no packages and nothing this script wrote. */
  const below = (folder) => fs.readdirSync(folder, { withFileTypes: true }).filter((one) => !/^\.|^(node_modules|preflight)$/.test(one.name)).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((one) => {
    const full = path.join(folder, one.name);
    return one.isDirectory() ? (path.resolve(full) === out ? [] : below(full)) : one.isFile() ? [full] : [];
  });
  const files = positionals.flatMap((name) => {
    if (!fs.existsSync(name)) throw new UserError(`No such file: ${name}`);
    if (!fs.statSync(name).isDirectory()) { if (!['font', 'html'].includes(readImage(name).kind)) return [name]; other.push(name); return []; }
    const all = below(name);
    const ours = /(^|-)(review|overview|close)\.jpg$|-mark-sheet\.png$|^type-sheet\.jpg$/;
    working.push(...all.filter((one) => ours.test(path.basename(one))).map((one) => path.relative(name, one)));
    const inside = all.filter((one) => !ours.test(path.basename(one)));
    const known = inside.filter((one) => /\.(png|jpe?g|webp|gif|svg|pdf|ico)$/i.test(one));
    other.push(...inside.filter((one) => !known.includes(one)).map((one) => path.relative(name, one)));
    return known;
  });
  if (!files.length) throw new UserError(`No finished pictures, SVG or PDF files in ${positionals.join(', ')}.`);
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
      const rules = { print: info.kind === 'pdf' ? print || !!form?.mm : print && (!form || !!form.mm), paper, round: !!form?.round, bleed: bleed ?? asked?.bleed ?? form?.bleed ?? 3, safe, maxInk, distance: distance ?? form?.distance ?? 0.4 };
      try {
        const ending = path.extname(file).slice(1).toLowerCase().replace('jpeg', 'jpg');
        if (info.whole === false) say('fault', 'The file breaks off before its end, as after a stopped download. Get it again.');
        else if (info.kind !== 'unknown' && ending !== info.kind) say('fault', `The name says ${ending || 'nothing'}, but it is a ${info.kind} file. Uploads refuse that: give it the right ending.`);
        if (info.kind === 'pdf') {
          const { pdf, pages } = checkPdf(file, rules, say);
          const { shots, by } = await photograph(browser, file, pages, path.join(temp, 'pages'), pages.slice(0, 12).map(({ number }) => number));
          if (!shots.size) say('note', 'No picture of the pages could be made here. Open the PDF and look at every page.');
          const seen = pages.filter(({ number }) => shots.has(number)).map((page) => {
            const picture = readPicture(shots.get(page.number));
            const edge = (grey) => (rules.print && !(page.cut && !page.art) && page.media.width - page.trim.width > 2 ? shortBleed(picture, page, { round: rules.round, grey }) : []);
            return { page, flat: isBlank(picture), edge, short: edge() };
          });
          // White ink and bare paper look alike. Where that decides, the page is looked at again with a grey ground below it.
          const doubtful = seen.filter(({ flat, short }) => flat || short?.length);
          if (doubtful.length) {
            const copy = path.join(temp, 'on-grey.pdf');
            fs.writeFileSync(copy, onGrey(pdf));
            const again = await photograph(browser, copy, pages, path.join(temp, 'grey'), doubtful.map(({ page }) => page.number));
            for (const one of doubtful.filter(({ page }) => again.shots.has(page.number))) {
              const grey = readPicture(again.shots.get(one.page.number));
              one.short = one.edge(grey);
              one.white = one.flat && !isBlank(grey);
              if (one.white) shots.set(one.page.number, again.shots.get(one.page.number));
            }
          }
          const named = (list) => (pages.length === 1 ? 'the page' : `page${list.length > 1 ? 's' : ''} ${list.map(({ page }) => page.number).join(', ')}`);
          const [empty, white] = [seen.filter(({ flat, white: ink }) => flat && !ink), seen.filter((one) => one.white)];
          if (empty.length) say(empty.length === pages.length ? 'fault' : 'warn', `${named(empty).replace(/^p/, 'P').replace(/^t/, 'T')} ${empty.length > 1 ? 'are' : 'is'} empty: one flat colour and nothing on it.`);
          if (white.length) say('note', `Everything on ${named(white)} is white, as in the version of a logo for dark grounds. The sheet shows it on grey.`);
          for (const { page, short, flat } of seen) {
            if (!short) say('note', 'It is too large to see here whether colour fills the bleed. Look at the edges in a PDF program.');
            else if (short.length && !flat) say('fault', `Page ${page.number}: colour stops at the cut ${short.join(', ')}. Run it out to the bleed, or a white edge shows after cutting.`);
          }
          if (seen.length) {
            const stem = files.filter((name) => /\.pdf$/i.test(name)).length > 1 ? `pages-${path.basename(file).replace(/\.pdf$/i, '')}` : 'pages';
            taken.set(stem, (taken.get(stem) ?? 0) + 1);
            const sheet = path.join(out, `${stem}${taken.get(stem) > 1 ? `-${taken.get(stem)}` : ''}.jpg`);
            fs.mkdirSync(out, { recursive: true });
            const wide = pages.length === 1 ? 900 : 460;
            await drawHtml(browser, sheet, `<h1>${escapeHtml(path.basename(file))}</h1><main>${seen.map(({ page: { number: n, media, trim, marks = [] } }) => {
              const width = Math.min(wide, (900 * media.width) / media.height);
              const flip = (box) => `x="${box.x - media.x}" y="${media.y + media.height - box.y - box.height}" width="${box.width}" height="${box.height}"`;
              const line = media.width / 500;
              return `<figure style="width:${width}px"><img src="${pathToFileURL(shots.get(n)).href}"><svg class="over" viewBox="0 0 ${media.width} ${media.height}">${rules.print ? `<rect ${flip(trim)} ${rules.round ? `rx="${trim.width / 2}" ` : ''}fill="none" stroke="#e5007a" stroke-width="${line}"/>` : ''}${marks.filter(({ key }) => key !== 'flat-black').slice(0, 60).map((box) => `<rect ${flip(box)} fill="none" stroke="#d0021b" stroke-width="${line * 1.5}"/>`).join('')}</svg><figcaption>Page ${n}${rules.print ? '. Pink = cut line' : ''}${marks.length ? ', red = named in the terminal' : ''}</figcaption></figure>`;
            }).join('')}</main>`);
            sheets.push(sheet);
            console.log(`  · page pictures by ${by}${pages.length > seen.length ? `, ${seen.length} of ${pages.length}` : ''}`);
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
