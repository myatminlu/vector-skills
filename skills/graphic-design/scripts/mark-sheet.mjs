#!/usr/bin/env node
/**
 * Puts a logo, a symbol or an app icon through everything that will be done to it, in one picture, and measures it.
 *
 *   node mark-sheet.mjs symbol.svg wordmark.svg                 one sheet for each file
 *   node mark-sheet.mjs symbol.svg --on "#0a5c4a" --photo shop.jpg --beside other-1.svg,other-2.png
 *   node mark-sheet.mjs icon.svg --icon                         full square with its ground: masks and home screens
 *
 * Options
 *   --on <colour>      ground of the brand, default the main colour of the mark
 *   --photo <file>     a real photo to lie on; without one a made-up busy ground is used
 *   --beside <files>   marks it will stand next to (competitors, partners), comma separated
 *   --one <file>       your own one-colour version; without it the mark is filled with one colour
 *   --icon             treat it as an app icon (automatic for a full square without see-through parts)
 *   --out <dir>        default artwork            --browser <path>
 *
 * Takes SVG, or PNG, JPEG and WebP of an old logo. Writes <name>-mark-sheet.png.
 * Measures the thinnest line and the smallest gap (and so the smallest size it can be used at), where its weight lies, what
 * is lost in one colour and in grey, how weak it is on light and dark grounds, how far it reaches into the masks of phones,
 * and what in the SVG breaks on another computer. Exit code: 0 fine, 1 something must be fixed, 2 it could not run.
 *
 * It cannot tell whether somebody else already has this mark, or whether it means something bad in another language.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { format, openArtwork, svgSize } from './lib/artwork.mjs';
import { launch, runMain, UserError } from './lib/browser.mjs';
import { contrast, parseColor, ratioText, toHex } from './lib/color.mjs';
import { decodePng, encodePng, readImage, withChannels } from './lib/image.mjs';
import { drawHtml } from './lib/review.mjs';
import { difference, readMark, thinnest, weakOn } from './lib/shape.mjs';
import { escapeHtml } from './lib/sheet.mjs';
import { svgCopy, svgFaults, svgInk } from './lib/svg-copy.mjs';

const show = (file) => path.relative(process.cwd(), file) || '.';
const link = (file) => pathToFileURL(path.resolve(file)).href.replaceAll("'", '%27');
const percent = (share) => `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`;
const WHITE = { r: 1, g: 1, b: 1, a: 1 };
const BLACK = { r: 0.07, g: 0.07, b: 0.07, a: 1 };

/** The mark drawn at a width in pixels, without a ground. */
async function draw(page, src, width, ratio) {
  const height = Math.max(1, Math.round(width / ratio));
  await page.evaluate(async (from, w, h) => {
    document.body.innerHTML = `<img src="${from}" style="position:absolute;left:0;top:0;width:${w}px;height:${h}px">`;
    document.body.style.margin = '0';
    await document.images[0].decode();
  }, src, width, height);
  return withChannels(decodePng(await page.screenshot({ transparent: true, clip: { x: 0, y: 0, width, height } })), 4);
}

/**
 * Finds the mark on the ground of an app icon. The ground is guessed from the four corners, so a flat colour and a soft
 * gradient work; on a photo or a pattern this gives null.
 */
function onGround({ width, height, data }) {
  const at = (x, y) => { const i = (y * width + x) * 4; return { r: data[i] / 255, g: data[i + 1] / 255, b: data[i + 2] / 255, a: 1 }; };
  const [l, r, t, b] = [Math.round(width * 0.04), Math.round(width * 0.96) - 1, Math.round(height * 0.04), Math.round(height * 0.96) - 1];
  const corners = [at(l, t), at(r, t), at(l, b), at(r, b)];
  const guess = (x, y) => { const [u, v] = [(x - l) / (r - l), (y - t) / (b - t)]; return Object.fromEntries(['r', 'g', 'b'].map((c) => [c, (corners[0][c] * (1 - u) + corners[1][c] * u) * (1 - v) + (corners[2][c] * (1 - u) + corners[3][c] * u) * v])); };
  const mask = new Uint8Array(width * height);
  let [edge, reach, x0, x1, y0, y1, count] = [0, 0, width, 0, height, 0, 0];
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    if (difference(at(x, y), guess(x, y)) < 0.09) continue;
    mask[y * width + x] = 1;
    count += 1;
    if (x < l || x > r || y < t || y > b) edge += 1;
    reach = Math.max(reach, Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2));
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (!count || edge > 0.02 * width * height || count > 0.75 * width * height) return null;
  return { reach: (reach * 2) / width, wide: (x1 - x0 + 1) / width, high: (y1 - y0 + 1) / height, left: x0 / width, right: 1 - (x1 + 1) / width, top: y0 / height, bottom: 1 - (y1 + 1) / height, line: thinnest(mask, width, height, width / 8) };
}

process.stdout.on('error', () => {}); // "| head" stops reading early; the files are finished all the same
await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: { on: { type: 'string' }, photo: { type: 'string' }, beside: { type: 'string' }, one: { type: 'string' }, icon: { type: 'boolean' }, out: { type: 'string', default: 'artwork' }, browser: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) {
    throw new UserError(error.message);
  }
  const { values, positionals } = parsed;
  if (values.help || !positionals.length) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  const beside = (values.beside ?? '').split(',').map((name) => name.trim()).filter(Boolean);
  for (const file of [...positionals, ...beside, values.photo, values.one].filter(Boolean)) if (!fs.existsSync(file)) throw new UserError(`No such file: ${file}`);
  const brand = values.on && parseColor(values.on);
  if (values.one && positionals.length > 1) throw new UserError('--one belongs to a single file. Run the marks one after the other.');
  if (values.on && !brand) throw new UserError(`--on "${values.on}" is not a colour.`);

  const browser = await launch({ browser: values.browser });
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mark-'));
  let [faults, warnings] = [0, 0];
  const sheets = [];
  try {
    for (const [n, file] of positionals.entries()) {
      const vector = /\.svg$/i.test(file);
      const say = (level, text) => { if (level === 'fault') faults += 1; else if (level === 'warn') warnings += 1; console.log(`  ${{ fault: '✖', warn: '!', note: '·' }[level]} ${text}`); };
      const info = readImage(file);
      const [w, h] = (vector ? svgSize(file) : [info.width, info.height]) ?? [];
      if (!w || !h) throw new UserError(vector ? `${file} has neither a viewBox nor a width and height.` : `${file} is not a picture that can be read here.`);
      const ratio = w / h;
      let src = link(file);
      let plainSvg = null;
      const problems = vector ? await svgFaults(browser, file) : [];
      if (vector) {
        // Its own fonts and variables are resolved first, so that every cell shows the mark as it is meant.
        const page = await openArtwork(browser, file, format({ size: `${w}x${h}` }));
        try {
          const copy = path.join(temp, `copy-${n}.svg`);
          plainSvg = (await svgCopy(page, {})).svg;
          fs.writeFileSync(copy, plainSvg);
          src = link(copy);
        } finally {
          await page.close();
        }
      }

      const page = await browser.newPage({ width: 1100, height: 1100 });
      const blank = path.join(temp, 'blank.html');
      fs.writeFileSync(blank, '<!doctype html><meta charset="utf-8"><body></body>');
      await page.goto(blank, { settle: 0 });
      const big = await draw(page, src, ratio >= 1 ? 1000 : Math.max(60, Math.round(1000 * ratio)), ratio);
      const ink = plainSvg && await svgInk(browser, plainSvg);
      const cut = ink?.far > 0.002;
      const mark = readMark(big);
      if (!mark) throw new UserError(cut ? `${file} shows nothing, because its drawing lies outside of its viewBox. This one fits: ${ink.fits}` : `${file} shows nothing: every pixel is see-through.`);
      if (cut) problems.push({ level: 'fault', text: `The drawing goes beyond its viewBox and is cut at the ${ink.side}, by ${percent(ink.far)} of its width. This one fits: ${ink.fits}` });
      const unit = big.width; // measured lengths are shares of the width of the file
      const icon = values.icon || (mark.opaque && Math.abs(ratio - 1) < 0.02);
      const symbol = ratio < 1.35 && mark.pieces < 8; // more pieces than that are the letters of a name
      const main = mark.colours.reduce((list, { share, colour }) => { const near = list.find((item) => difference(item.colour, colour) < 0.07); if (near) near.share += share; else list.push({ share, colour }); return list; }, []).filter(({ share }) => share > 0.03).sort((a, b) => b.share - a.share);
      const ground = brand ?? main[0].colour;
      const plain = contrast(WHITE, ground) > 2.2 ? 'white' : 'black';
      console.log(`→ ${show(file)}  ${+w.toFixed(1)} x ${+h.toFixed(1)}, ${main.slice(0, 6).map(({ share, colour }) => `${toHex(colour)} ${Math.round(share * 100)}%`).join(', ')}`);
      if (!vector && !icon) problems.push({ level: 'warn', text: 'It is made of pixels. A logo needs shapes: draw it again as SVG, or ask for the original vector file.' });
      for (const { level, text } of problems) say(level, text);

      const found = icon ? onGround(await draw(page, src, 512, 1)) : null;
      const part = (item) => item && { share: item.width / unit, box: item.box };
      const [line, gap] = icon ? [found?.line && { share: found.line.width / 512 }, null] : [part(mark.line), part(mark.gap)];
      // In a word the joints of the letters are thin everywhere and may close; in a symbol two openings must stay two.
      const neck = !icon && symbol && mark.neck && mark.neck.width < Math.min(mark.line?.width ?? Infinity, mark.gap?.width ?? Infinity) * 0.8 ? part(mark.neck) : null;
      if (icon) {
        if (!mark.opaque) say('warn', 'Parts of the square are see-through. Apple and the web app icon want a full ground.');
        if (found) {
          say('note', `The mark fills ${percent(found.wide)} of the width and ${percent(found.high)} of the height${line ? `, thinnest line ${percent(line.share)}: ${(line.share * 60).toFixed(1)} px on a phone's home screen` : ''}.`);
          if (found.reach > 0.8) say('warn', `It reaches ${percent(found.reach)} of the width, measured from the middle. A web app icon cut to a circle keeps 80%: make a second file with a smaller mark for that (pwa-maskable).`);
          if (Math.max(found.wide, found.high) < 0.42) say('warn', 'The mark is small in its square. Next to other icons it will look timid; 50 to 70% is common.');
          const [across, down] = [(found.left - found.right) / 2, (found.top - found.bottom) / 2];
          if (Math.max(Math.abs(across), Math.abs(down)) > 0.02) say('note', `Its outer edges are not centred: ${percent(Math.abs(across))} to the ${across > 0 ? 'right' : 'left'}, ${percent(Math.abs(down))} ${down > 0 ? 'down' : 'up'}. Right for shapes like a play sign, wrong for most others.`);
          if (line && line.share * 60 < 1.5) say('warn', 'Its thinnest line is under 1.5 px on a home screen and will look grey. Make it bolder or leave it out.');
        } else say('note', 'The ground is not plain, so the mark on it could not be measured. Judge the masks by eye.');
      } else {
        const thin = Math.min(line?.share ?? 1, neck?.share ?? 1);
        const screen = Math.ceil(1 / Math.min(thin, gap?.share ?? 1));
        const paper = Math.max(0.088 / thin, 0.176 / (gap?.share ?? 1));
        const reversed = Math.max(0.176 / thin, 0.088 / (gap?.share ?? 1));
        const parts = [line && `thinnest line ${percent(line.share)}`, neck && `narrowest bridge between two openings ${percent(neck.share)}`, gap && `smallest gap ${percent(gap.share)}`].filter(Boolean).join(', ');
        if (parts) say('note', `${parts[0].toUpperCase()}${parts.slice(1)} of the width. Below ${screen} px wide on a screen, ${Math.ceil(paper)} mm in print or ${Math.ceil(reversed)} mm in white on a dark ground, parts of it disappear or run together.`);
        if (screen > (symbol ? 40 : 160)) say('warn', symbol ? `A symbol is used at 16 to 32 px. This one needs ${screen} px: draw a simpler, bolder version for small sizes.` : `${screen} px is wide for the head of a phone page. Open the gaps and thicken the thin lines, or make a small version.`);
        const box = mark.box;
        const [dx, dy] = [(mark.centre.x - box.x - box.width / 2) / box.width, (mark.centre.y - box.y - box.height / 2) / box.height];
        if (symbol && Math.max(Math.abs(dx), Math.abs(dy)) > 0.035) say('note', `Its weight lies ${[Math.abs(dx) > 0.035 && `${percent(Math.abs(dx))} to the ${dx > 0 ? 'right' : 'left'}`, Math.abs(dy) > 0.035 && `${percent(Math.abs(dy))} ${dy > 0 ? 'low' : 'high'}`].filter(Boolean).join(' and ')} of the middle. In a circle or a square centre it by eye, not by its box.`);
        const margins = [box.x / big.width, 1 - (box.x + box.width) / big.width, box.y / big.height, 1 - (box.y + box.height) / big.height];
        if (!cut && Math.max(...margins) - Math.min(...margins) > 0.03 && Math.max(...margins) > 0.04) say('warn', `The file has uneven empty edges (left ${percent(margins[0])}, right ${percent(margins[1])}, top ${percent(margins[2])}, bottom ${percent(margins[3])}). Whoever places it will centre it wrongly.${ink ? ` This one fits: ${ink.fits}` : ' Trim it.'}`);
        if (mark.opaque) say('warn', 'It carries its own ground. Deliver the mark without it too.');
        else if (!values.one && mark.inner > 0.12) say('warn', 'Part of the drawing exists only as a change of colour. In one colour it melts into a blob: draw a one-colour version of its own and show it with --one.');
        if (mark.inner > 0.12 && mark.greyed > 0.35) say('warn', 'Some of its colours have the same lightness. In grey, on a fax or a photocopy, and for colour-blind eyes, they become one.');
        for (const [name, colour] of [['white', WHITE], ['black', BLACK], ...(brand ? [[toHex(brand), brand]] : [])]) {
          const weak = weakOn(mark, colour);
          if (weak > 0.15) say('note', `On ${name}, ${percent(weak)} of it is weaker than 2:1${main.length ? ` (${main.map(({ colour: own }) => ({ own, ratio: contrast(own, colour) })).sort((a, b) => a.ratio - b.ratio).slice(0, 1).map(({ own, ratio: value }) => `${toHex(own)} has ${ratioText(value)}`)})` : ''}. It needs a version for that ground.`);
        }
      }

      // ---------------------------------------------------------------------------------------- the sheet
      const tall = (width) => Math.round(width / ratio);
      const img = (width, style = '', from = src) => `<img src="${from}" style="width:${width}px;height:auto;${style}">`;
      const cell = (width, inner, words) => `<figure style="width:${width}px">${inner}<figcaption>${words}</figcaption></figure>`;
      const on = (colour, inner, height = 170, width = 230) => `<div class="on" style="background:${colour};width:${width}px;height:${height}px">${inner}</div>`;
      const fit = symbol ? Math.round(110 * Math.min(1, ratio)) : Math.min(180, Math.round(110 * ratio));
      const single = values.one ? link(values.one) : src;
      const flat = (colour) => (colour === 'white' ? 'filter:brightness(0) invert(1)' : 'filter:brightness(0)');
      const small = [];
      for (const size of icon || symbol ? [48, 32, 24, 16] : [140, 100, 70]) {
        const width = icon || ratio >= 1 ? size : Math.max(1, Math.round(size * ratio));
        const picture = await draw(page, src, width, ratio);
        const target = path.join(temp, `small-${n}-${size}.png`);
        fs.writeFileSync(target, encodePng(picture));
        // On white and on dark, as in a browser tab: on the grey of the sheet nobody can tell a blurred opening from the ground.
        const zoom = symbol || icon ? 4 : 2;
        const both = `<img src="${link(target)}" style="width:${width}px"><img src="${link(target)}" style="width:${width * zoom}px;image-rendering:pixelated">`;
        const wide = zoom === 4 ? width * 5 + 30 : width * 2 + 20;
        small.push(cell(wide, icon ? `<div class="small">${both}</div>` : `<div class="small" style="background:#fff">${both}</div><div class="small" style="background:#121212">${both}</div>`, `${size} px`));
      }
      await page.close();
      const frame = (item, colour) => (item?.box ? `<rect x="${item.box.x - 6}" y="${item.box.y - 6}" width="${item.box.width + 12}" height="${item.box.height + 12}" fill="none" stroke="${colour}" stroke-width="4"/>` : '');
      const over = `<svg class="over" viewBox="0 0 ${big.width} ${big.height}">${icon ? `<circle cx="${big.width / 2}" cy="${big.width / 2}" r="${big.width * 0.4}" fill="none" stroke="#e5007a" stroke-width="4" stroke-dasharray="14"/><circle cx="${big.width / 2}" cy="${big.width / 2}" r="${big.width * 0.3056}" fill="none" stroke="#0077ff" stroke-width="4" stroke-dasharray="14"/>` : `${frame(line, '#e5007a')}${frame(neck, '#e5007a')}${frame(gap, '#0077ff')}<path d="M${mark.box.x + mark.box.width / 2} 0V${big.height}M0 ${mark.box.y + mark.box.height / 2}H${big.width}" stroke="#888" stroke-width="2"/><circle cx="${mark.centre.x}" cy="${mark.centre.y}" r="9" fill="#e5007a"/>`}</svg>`;
      const scaleDown = Math.min(1, 460 / tall(420));
      const cells = [cell(Math.round(420 * scaleDown), `${img(Math.round(420 * scaleDown), 'background:#fff')}${over}`, icon ? '<b>The square.</b> Pink circle: what a web app icon keeps. Blue: safe on Android.' : `<b>The mark.</b> ${[(line || neck) && 'Pink frame: where it is thinnest', gap && 'blue frame: smallest gap', 'pink dot: where its weight lies'].filter(Boolean).join(', ')}.`), ...small];
      const masked = (width, radius, extra = '') => `<img src="${src}" style="width:${width}px;height:${width}px;border-radius:${radius};${extra}">`;
      if (icon) {
        const others = beside.length ? beside.map((other) => `<img src="${link(other)}" style="width:60px;height:60px;border-radius:22.5%">`) : ['#3478f6', '#f4f4f2', '#34a853', '#1c1c1e', '#ff9500', '#c8c8cc', '#af52de'].map((colour) => `<i style="background:${colour}"></i>`);
        const home = (colour) => `<div class="home" style="background:${colour}">${[...others.slice(0, 4), masked(60, '22.5%'), ...others.slice(4)].slice(0, 8).join('')}</div>`;
        cells.push(
          cell(340, home('linear-gradient(160deg,#dfe7ee,#a9bccb)'), '<b>Home screen,</b> true size on a phone, light.'), cell(340, home('linear-gradient(160deg,#1b2430,#05070a)'), '<b>Home screen,</b> dark. Does its edge vanish?'),
          cell(150, masked(150, '22.5%'), 'iOS (corner approximate)'), cell(150, masked(150, '30%'), 'Google Play'), cell(150, masked(150, '50%'), 'Circle'),
          cell(150, `<div style="width:150px;height:150px;border-radius:50%;overflow:hidden">${masked(188, '0', 'margin:-19px')}</div>`, 'Web app, 80% shown'),
          cell(150, masked(150, '22.5%', 'filter:grayscale(1)'), 'Grey'), cell(150, masked(150, '22.5%', 'filter:blur(4px)'), '<b>Squint.</b> Which shape is left?'), cell(150, masked(150, '22.5%', 'filter:url(#green)'), 'Green-blind'), cell(150, masked(150, '22.5%', 'filter:url(#red)'), 'Red-blind'),
        );
      } else {
        const busy = `background:url('data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="230" height="170"><filter id="f"><feTurbulence type="fractalNoise" baseFrequency=".02 .05" numOctaves="4" seed="7"/><feColorMatrix values="1.6 0 0 0 -.3 0 1.5 0 0 -.3 0 0 1.2 0 -.2 0 0 0 0 1"/></filter><rect width="230" height="170" filter="url(#f)"/></svg>')}')`;
        const photo = values.photo ? `background:url('${link(values.photo)}') center/cover` : busy;
        const plate = (style, inner) => `<div class="on" style="${style};width:230px;height:170px">${inner}</div>`;
        cells.push(
          cell(230, on('#fff', img(fit)), 'On white'), cell(230, on('#121212', img(fit)), 'On black'), ...(weakOn(mark, ground, 1.15) < 0.9 ? [cell(230, on(toHex(ground), img(fit)), `On ${toHex(ground)}`)] : []), cell(230, on(toHex(ground), img(fit, flat(plain), single)), `${plain === 'white' ? 'White' : 'Black'} on ${toHex(ground)}`),
          cell(230, plate(photo, img(fit)), values.photo ? 'On the photo' : 'On a busy ground'), cell(230, plate(photo, img(fit, flat('white'), single)), 'The same, in white'),
          cell(230, on('#fff', img(fit, flat('black'), single)), `<b>One colour${values.one ? ', own version' : ''}.</b> Stamp, engraving, invoice.`), cell(230, on('#fff', img(fit, 'filter:grayscale(1)')), 'Grey'),
          cell(230, on('#fff', img(fit, 'filter:blur(5px)')), '<b>Squint.</b> Which shape is left?'), cell(230, on('#fff', img(fit, 'filter:url(#green)')), 'Green-blind'), cell(230, on('#fff', img(fit, 'filter:url(#red)')), 'Red-blind'),
        );
        const round = (size) => { const inside = ratio > 1 ? size * 0.7 : size * 0.6 * ratio; return `<div class="round" style="width:${size}px;height:${size}px">${img(Math.round(inside))}</div>`; };
        cells.push(cell(230, `<div class="on" style="background:#e9ebee;width:230px;height:170px;gap:16px">${round(96)}${round(48)}</div>`, 'Profile picture'));
        if (symbol) cells.push(cell(330, [['#dee1e6', '#ffffff', '#222'], ['#202124', '#3c4043', '#eee']].map(([bar, tab, ink]) => `<div class="tab" style="background:${bar}"><span style="background:${tab};color:${ink}">${`<img src="${src}" style="width:16px;height:16px;object-fit:contain">`}Example shop</span></div>`).join(''), '<b>In a browser tab,</b> 16 px.'));
      }
      if (beside.length && !icon) cells.push(cell(900, `<div class="row">${[...beside.slice(0, Math.ceil(beside.length / 2)).map(link), src, ...beside.slice(Math.ceil(beside.length / 2)).map(link)].map((from) => `<img src="${from}">`).join('')}</div><div class="row grey">${[...beside.map(link).slice(0, Math.ceil(beside.length / 2)), src, ...beside.map(link).slice(Math.ceil(beside.length / 2))].map((from) => `<img src="${from}">`).join('')}</div>`, '<b>In company.</b> Can it be told apart at once, also without colour?'));
      const css = `<style>main{align-items:flex-end}figure img{width:auto}.on{display:flex;align-items:center;justify-content:center}.small{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px;padding:10px}.home{display:grid;grid-template-columns:repeat(4,60px);gap:20px;padding:20px;border-radius:14px;width:340px}.home i{width:60px;height:60px;border-radius:22.5%}
        .round{border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden}.tab{padding:8px 10px 0;margin-bottom:8px}.tab span{display:flex;gap:9px;align-items:center;border-radius:9px 9px 0 0;padding:9px 12px;font-size:12px}
        .row{display:flex;gap:44px;align-items:center;background:#fff;padding:22px 26px}.row img{height:64px!important;max-width:200px;object-fit:contain}.grey{filter:grayscale(1)}</style>`;
      const sheet = path.join(path.resolve(values.out), `${path.basename(file).replace(/\.\w+$/, '')}-mark-sheet.png`);
      fs.mkdirSync(path.dirname(sheet), { recursive: true });
      await drawHtml(browser, sheet, `${css}<h1>${escapeHtml(path.basename(file))}</h1><main>${cells.join('')}</main>`);
      sheets.push(sheet);
    }
  } finally {
    await browser.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
  console.log(`→ look at ${sheets.map(show).join(', ')}`);
  console.log(faults ? `✖ ${faults} to fix${warnings ? `, ${warnings} to look at` : ''}` : `✓ nothing in the ${sheets.length > 1 ? 'files' : 'file'} that must be fixed${warnings ? `, ${warnings} to look at` : ''}. Whether it is a good mark, the sheet shows`);
  return faults ? 1 : 0;
});
