/**
 * Opens artwork (an HTML page or an SVG) at the size of one format and measures what a picture alone does not tell:
 * which font really drew each word, how large text is where people see it, its contrast against the pixels behind it,
 * whether it is cut, covered, touching the next line or under the buttons of an app.
 *
 * What the page gets, on <html>, before anything of it runs:
 *   data-format="story"  data-shape="tall | portrait | square | landscape | banner"  data-print (paper only)  data-round
 *   --w --h  the format without bleed · --bleed · --safe-top --safe-right --safe-bottom --safe-left  measured from the
 *   edge of the format (from the trimmed edge on paper)
 * What the page can say: data-artboard="front" on several pieces in one page, data-decor on text that is only ornament,
 * data-keep on a logo, a button or a code that must stay inside the safe area.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { UserError } from './browser.mjs';
import { ratioText } from './color.mjs';
import { svgText } from './image.mjs';
import { farthest, inkDistance, inkPictures, seeInk } from './ink.mjs';
import { tallScript } from './measure.mjs';
import { escapeHtml } from './sheet.mjs';

export const TABLE = JSON.parse(fs.readFileSync(new URL('../../assets/sizes.json', import.meta.url), 'utf8'));
export const PX = 96 / 25.4; // CSS pixels in one millimetre
/** Pixels per inch a printed picture needs, by reading distance in metres: 225 in the hand, 150 at 1 m, 75 at 2 m. */
export const enoughPpi = (distance) => (distance > 0.6 ? Math.min(225, Math.max(50, 150 / distance)) : 225);
const SMALL = 11; // smallest text as people see it, in CSS pixels; a working rule, about 7 pt at 40 cm

// ------------------------------------------------------------------------------------------------ formats

const shapeOf = (ratio) => (ratio > 2.6 ? 'banner' : ratio > 1.25 ? 'landscape' : ratio > 0.9 ? 'square' : ratio > 0.65 ? 'portrait' : 'tall');

/**
 * Turns a name of sizes.json, '1080x1350' or a paper size into one description that every script uses. `round` is a piece of
 * paper that is cut to a circle. `mark` says that the size is the drawing's own: a logo has no margins to keep.
 */
export function format({ name, size, mm, bleed, distance, shown, safe, round = false, mark = false }) {
  const row = name ? TABLE.formats[name] : {};
  if (!row) {
    const parts = name.toLowerCase().split(/[-_\s]+/).filter((part) => part.length > 1);
    const close = Object.entries(TABLE.formats).filter(([key, about]) => parts.some((part) => `${key} ${about.name}`.toLowerCase().includes(part))).map(([key]) => key);
    throw new UserError(`No format "${name}" in sizes.json.${close.length ? ` Did you mean ${close.slice(0, 6).join(', ')}?` : ' See them with: node render.mjs --list'}`);
  }
  const pair = (text, what) => {
    const [, a, b] = String(text).match(/^(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)$/i) ?? [];
    if (!(a > 0 && b > 0)) throw new UserError(`${what} needs width x height, for example ${what === '--mm' ? '210x297' : '1080x1350'}.`);
    return [Number(a), Number(b)];
  };
  const paper = mm ? pair(mm, '--mm') : row.mm;
  const circle = round ? 1 : row.circle;
  if (round && !(paper && paper[0] === paper[1])) throw new UserError('--round is for paper with one diameter, for example --mm 60x60.');
  if (paper) {
    const cut = bleed ?? row.bleed ?? 3;
    const far = distance ?? row.distance ?? (Math.max(...paper) > 1000 ? 2 : Math.max(...paper) > 400 ? 1 : 0.4);
    const margin = safe ?? 3; // millimetres inside the cut, a working rule; printers ask for 3 to 5
    return { ...row, key: name ?? `${paper.join('x')}mm${round ? '-round' : ''}`, mm: paper, circle, round: circle === 1, bleed: cut, distance: far, width: paper[0] * PX, height: paper[1] * PX, edge: cut * PX, seen: 0.5 / far, safe: paper.flatMap(() => [margin * PX, margin * PX]), shape: shapeOf(paper[0] / paper[1]) };
  }
  const [width, height] = size ? pair(size, '--size') : row.size;
  const wide = shown ?? row.shown ?? Math.min(width, width > height * 1.15 ? 640 : 393);
  const [top, right, bottom, left] = row.safe ?? [0, 0, 0, 0];
  return { ...row, key: name ?? `${width}x${height}`, mark, width, height, bleed: 0, edge: 0, shown: wide, seen: wide / width, safe: [top * height, right * width, bottom * height, left * width], shape: shapeOf(width / height) };
}

// ------------------------------------------------------------------------------------------------ opening

/** An SVG is put into a page of its own, so that it is measured and exported like any other artwork. */
function wrapSvg(file, folder) {
  const text = svgText(file);
  const from = text.search(/<svg[\s>]/);
  if (from < 0) throw new UserError(`${file} holds no <svg>.`);
  const base = pathToFileURL(path.dirname(path.resolve(file)) + path.sep).href;
  const absolute = (link) => (/^(#|data:|https?:|file:|about:|$)/i.test(link) ? link : new URL(link, base).href);
  const svg = text.slice(from).replace(/((?:xlink:)?href|src)\s*=\s*"([^"]*)"/g, (_, key, link) => `${key}="${absolute(link)}"`).replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (_, mark, link) => `url(${mark}${absolute(link)}${mark})`);
  const page = path.join(folder, 'svg.html');
  // The title travels into the PDF, where the window of a viewer shows it.
  const title = svg.match(/<title[^>]*>([^<]*)<\/title>/)?.[1].trim() || escapeHtml(path.basename(file).replace(/\.svg$/i, ''));
  fs.writeFileSync(page, `<!doctype html><html data-svg><meta charset="utf-8"><title>${title}</title><style>html,body{margin:0}body>svg{display:block;width:calc(var(--w) + 2*var(--bleed))!important;height:calc(var(--h) + 2*var(--bleed))!important}</style><body>${svg}</body></html>`);
  return page;
}

/** The size an SVG gives itself, or null. */
export function svgSize(file) {
  const tag = svgText(file).match(/<svg[^>]*>/)?.[0];
  if (!tag) throw new UserError(`${file} holds no <svg>.`);
  const box = tag.match(/viewBox\s*=\s*["']\s*[-\d.eE]+[\s,]+[-\d.eE]+[\s,]+([\d.eE+]+)[\s,]+([\d.eE+]+)/);
  const own = ['width', 'height'].map((key) => Number(tag.match(new RegExp(`\\s${key}\\s*=\\s*["']([\\d.]+)(?:px)?["']`))?.[1]));
  return box ? [Number(box[1]), Number(box[2])] : own.every((value) => value > 0) ? own : null;
}

/** One page of the browser that shows the artwork in this format. `boards` are its pieces: { name, x, y, width, height }. */
export async function openArtwork(browser, file, form, { scale = 1, media = 'screen' } = {}) {
  if (!fs.existsSync(file)) throw new UserError(`No such file: ${file}`);
  const [width, height] = [form.width + 2 * form.edge, form.height + 2 * form.edge];
  const page = await browser.newPage({ width: Math.ceil(width - 0.01), height: Math.ceil(height - 0.01), scale, media });
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'artwork-'));
  try {
    const unit = (value) => (form.mm ? `${+(value / PX).toFixed(4)}mm` : `${+value.toFixed(3)}px`);
    const set = { w: unit(form.width), h: unit(form.height), bleed: unit(form.edge), 'safe-top': unit(form.safe[0]), 'safe-right': unit(form.safe[1]), 'safe-bottom': unit(form.safe[2]), 'safe-left': unit(form.safe[3]) };
    await page.addInitScript(`(${function mark(about, values) {
      const write = () => {
        Object.assign(document.documentElement.dataset, about);
        for (const [key, value] of Object.entries(values)) document.documentElement.style.setProperty(`--${key}`, value);
      };
      if (document.documentElement) write(); else new MutationObserver((_, watch) => { if (document.documentElement) { watch.disconnect(); write(); } }).observe(document, { childList: true });
    }})(${JSON.stringify({ format: form.key, shape: form.shape, ...(form.mm ? { print: '' } : {}), ...(form.round ? { round: '' } : {}) })},${JSON.stringify(set)})`);
    await page.goto(/\.svg$/i.test(file) ? wrapSvg(file, folder) : file, { settle: 250 });
    const broken = await page.evaluate(async () => {
      await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
      return [...[...document.images].filter((image) => !image.naturalWidth).map((image) => image.getAttribute('src') || 'a picture without src'), ...[...document.fonts].filter((face) => face.status === 'error').map((face) => `font ${face.family}`)];
    });
    const lost = page.problems.filter(({ kind }) => kind === 'request').map(({ text }) => decodeURI(text).replace(/^net::/, ''));
    if (lost.length || broken.length) throw new UserError(`The page asks for something that is not there, so nothing was made:\n  ${[...new Set(lost.length ? lost : broken)].join('\n  ')}`);
    const boards = await page.evaluate(() => [...document.querySelectorAll('[data-artboard]')].map((el, i) => {
      const { x, y, width: w, height: h } = el.getBoundingClientRect();
      return { name: el.dataset.artboard || String(i + 1), x: x + scrollX, y: y + scrollY, width: w, height: h, row: /flex/.test(getComputedStyle(el.parentElement).display) };
    }));
    for (const board of boards) if (Math.abs(board.width - width) > 1.5 || Math.abs(board.height - height) > 1.5) throw new UserError(`Artboard "${board.name}" is ${Math.round(board.width)}x${Math.round(board.height)} px, but ${form.key} needs ${Math.round(width)}x${Math.round(height)}. Give it width: calc(var(--w) + 2*var(--bleed)) and height: calc(var(--h) + 2*var(--bleed))${board.row ? ', and flex: none, or it shrinks in its row' : ''}.`);
    page.boards = boards.length ? boards : [{ name: '', x: 0, y: 0, width, height }];
    page.form = form;
    return page;
  } catch (error) {
    await page.close();
    throw error;
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

// ------------------------------------------------------------------------------------------------ reading the text

/** Runs in the page. One entry per line of text of a board, with a bitmap of where its ink should be. */
function readText(index, scale) {
  const board = document.querySelectorAll('[data-artboard]')[index] ?? document.documentElement;
  const start = document.querySelector('[data-artboard]') ? board.getBoundingClientRect() : { x: -scrollX, y: -scrollY };
  const clusters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const walker = document.createTreeWalker(board, NodeFilter.SHOW_TEXT);
  const [lines, blocks, owners] = [[], [], []];
  document.querySelectorAll('[data-solo]').forEach((el) => el.removeAttribute('data-solo'));
  let decor = 0;
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!node.data.trim() || /^(script|style|title|desc|noscript|template)$/i.test(el.localName) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    if (el.closest('[data-decor]')) { decor += 1; continue; }
    const style = getComputedStyle(el);
    const svg = el instanceof SVGElement;
    let matrix = new DOMMatrix();
    if (svg) matrix = el.getScreenCTM();
    else for (let up = el; up; up = up.parentElement) {
      const own = getComputedStyle(up);
      if (own.transform !== 'none') matrix = new DOMMatrix(own.transform).multiply(matrix);
      if (own.scale !== 'none') matrix = new DOMMatrix(`scale(${own.scale.split(' ').join(',')})`).multiply(matrix);
      if (own.rotate !== 'none') matrix = new DOMMatrix(`rotate(${own.rotate})`).multiply(matrix);
    }
    const grow = Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c)) * (svg ? 1 : el.currentCSSZoom ?? 1);
    // upright: a canvas can draw it. flat: turned by four degrees at most, so its neighbours on the row are still neighbours.
    const turned = matrix.a > 0 && matrix.d > 0 && !el.closest('textPath') && !/vertical|sideways/.test(style.writingMode) ? (Math.abs(matrix.b) + Math.abs(matrix.c)) / grow : Infinity;
    const [upright, flat] = [turned < 0.01, turned < 0.14];
    // Colour: a plain fill can be calculated with, anything else is read from the picture.
    const paint = svg ? style.fill : style.webkitTextFillColor;
    const outline = svg ? style.stroke !== 'none' && parseFloat(style.strokeWidth) > 0 : parseFloat(style.webkitTextStrokeWidth) > 0;
    const empty = /^none$|^transparent$|^rgba\(.*, 0\)$/.test(paint);
    const edge = svg ? style.stroke : style.webkitTextStrokeColor;
    let see = svg ? Number(style.fillOpacity) : 1;
    let odd = !/^(rgb|color\(srgb)/.test(paint) || empty || style.backgroundClip === 'text';
    let limit = null;
    for (let up = el; up; up = up.parentElement) {
      const own = getComputedStyle(up);
      see *= Number(own.opacity);
      if (own.mixBlendMode !== 'normal' || own.filter !== 'none' || own.maskImage !== 'none') odd = true;
      if (up !== document.documentElement && up !== document.body && own.overflowX !== 'visible') {
        const box = up.getBoundingClientRect();
        limit = limit ? { left: Math.max(limit.left, box.left), top: Math.max(limit.top, box.top), right: Math.min(limit.right, box.right), bottom: Math.min(limit.bottom, box.bottom) } : { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
      }
      if (up === board) break;
    }
    let block = el;
    while (block.parentElement && (svg ? block.localName !== 'text' : getComputedStyle(block).display.startsWith('inline'))) block = block.parentElement;
    if (!blocks.includes(block)) blocks.push(block);
    if (!owners.includes(el)) owners.push(el);
    let line = null;
    for (const { segment, index: at } of clusters.segment(node.data)) {
      range.setStart(node, at);
      range.setEnd(node, at + segment.length);
      const box = [...range.getClientRects()].find(({ width }) => width > 0);
      if (!box) continue;
      if (!line || (upright && Math.abs(box.top - line.top) > box.height * 0.4)) {
        line = { text: '', cells: [], owner: el, left: box.left, right: box.right, top: box.top, bottom: box.bottom };
        lines.push(Object.assign(line, {
          el: el.localName + (el.classList[0] ? `.${el.classList[0]}` : ''), block: blocks.indexOf(block), solo: owners.indexOf(el), upright, flat, svg, see, colour: odd ? null : paint, limit,
          size: parseFloat(style.fontSize) * grow, asked: parseFloat(style.fontSize), weight: Number(style.fontWeight), italic: style.fontStyle !== 'normal', family: style.fontFamily, stretch: style.fontStretch, direction: style.direction, caps: style.fontVariantCaps, features: style.fontKerning,
          spacing: style.letterSpacing === 'normal' ? 0 : parseFloat(style.letterSpacing) * grow, height: parseFloat(style.lineHeight) / parseFloat(style.fontSize) || null, upper: style.textTransform, outline: outline && empty, ring: outline && !empty && edge !== paint ? { colour: edge, width: parseFloat(svg ? style.strokeWidth : style.webkitTextStrokeWidth) * grow } : null, hidden: empty && !outline && style.backgroundClip !== 'text',
          // A canvas cannot draw these: alternates, axes set by hand, and old or lining figures (which only matter where there are figures).
          figures: style.fontVariantNumeric, plain: [style.fontFeatureSettings, style.fontVariationSettings, style.fontVariantLigatures, style.fontVariantAlternates, style.fontVariantEastAsian, style.fontVariantPosition].every((value) => !value || value === 'normal'), words: style.wordSpacing,
        }));
      }
      line.text += segment;
      line.cells.push([segment, box.left - start.x, box.right - start.x, box.top - start.y, box.bottom - start.y]);
      line.left = Math.min(line.left, box.left);
      line.right = Math.max(line.right, box.right);
      line.top = Math.min(line.top, box.top);
      line.bottom = Math.max(line.bottom, box.bottom);
    }
    if (line && !upright && !svg) { range.selectNodeContents(node); line.wraps = range.getClientRects().length > 1; }
  }
  const canvas = new OffscreenCanvas(1, 1);
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  for (const line of lines) {
    line.box = { x: line.left - start.x, y: line.top - start.y, width: line.right - line.left, height: line.bottom - line.top };
    if (line.limit) line.limit = { x: line.limit.left - start.x, y: line.limit.top - start.y, width: line.limit.right - line.limit.left, height: line.limit.bottom - line.limit.top };
    // Until a canvas has drawn the line, its owner is marked: ink.mjs then photographs it alone.
    line.owner.setAttribute('data-solo', line.solo);
    const words = line.upper === 'uppercase' ? line.text.toUpperCase() : line.upper === 'lowercase' ? line.text.toLowerCase() : line.text;
    if (!line.upright || !line.plain || line.upper === 'capitalize' || (line.figures !== 'normal' && /\p{N}/u.test(line.text))) continue;
    const set = () => {
      pen.font = `${line.italic ? 'italic ' : ''}${line.weight} ${line.size * scale}px ${line.family}`;
      pen.letterSpacing = `${line.spacing * scale}px`;
      pen.wordSpacing = `${parseFloat(line.words) * (line.size / line.asked) * scale || 0}px`;
      if (line.caps !== 'normal') pen.fontVariantCaps = line.caps;
      pen.fontKerning = line.features;
      pen.textBaseline = 'alphabetic';
      [pen.direction, pen.textAlign] = [line.direction, 'left']; // a space at the end of Arabic stands at its left
    };
    set();
    const m = pen.measureText(words);
    // Set differently from the page (justified, a size axis of the font): such a bitmap would accuse the wrong pixels.
    if (Math.abs(m.width - line.box.width * scale) > Math.max(2, 0.01 * m.width)) continue;
    // The height of a text box is the font's own ascent and descent, whatever the line height is.
    const baseline = line.box.y * scale + m.fontBoundingBoxAscent;
    const [x, y] = [Math.floor(line.box.x * scale - m.actualBoundingBoxLeft) - 1, Math.floor(baseline - m.actualBoundingBoxAscent) - 1];
    const [w, h] = [Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight) + 3, Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) + 3];
    if (!(w > 3 && h > 3) || w * h > 60e6) continue;
    [canvas.width, canvas.height] = [w, h];
    set();
    pen.fillText(words, line.box.x * scale - x, baseline - y);
    const pixels = pen.getImageData(0, 0, w, h).data;
    const bits = new Uint8Array(Math.ceil((w * h) / 8));
    let [left, right, top, bottom, solid] = [w, 0, h, 0, 0];
    for (let i = 0; i < w * h; i += 1) if (pixels[i * 4 + 3] > 127) {
      bits[i >> 3] |= 1 << (i & 7);
      solid = Math.max(solid, pixels[i * 4 + 3] / 255);
      const [px, py] = [i % w, Math.floor(i / w)];
      left = Math.min(left, px); right = Math.max(right, px + 1); top = Math.min(top, py); bottom = Math.max(bottom, py + 1);
    }
    if (right <= left) continue;
    line.ink = { x: (x + left) / scale, y: (y + top) / scale, width: (right - left) / scale, height: (bottom - top) / scale };
    let packed = '';
    for (let i = 0; i < bits.length; i += 8192) packed += String.fromCharCode(...bits.subarray(i, i + 8192));
    line.mask = { x, y, w, h, solid, bits: btoa(packed) };
    if (!lines.some((other) => other.owner === line.owner && !other.mask)) line.owner.removeAttribute('data-solo');
  }
  for (const line of lines) delete line.owner;
  // Words that only the style sheet holds are not in the document, so nothing here can check them.
  const generated = [...board.querySelectorAll('*')].flatMap((el) => ['::before', '::after'].map((part) => getComputedStyle(el, part).content)).filter((text) => /^".*\p{L}.*"$/u.test(text)).length;
  const keep = [...board.querySelectorAll('[data-keep]')].map((el) => { const b = el.getBoundingClientRect(); return { name: el.dataset.keep || el.localName, x: b.x - start.x, y: b.y - start.y, width: b.width, height: b.height }; });
  const pictures = [...board.querySelectorAll('img, image')].filter((el) => el.checkVisibility()).map((el) => {
    const box = el.getBoundingClientRect();
    const own = getComputedStyle(el);
    return { src: decodeURI((el.currentSrc || el.getAttribute('src') || el.getAttribute('href') || el.getAttribute('xlink:href') || '').slice(0, 300)).split(/[\\/]/).pop().slice(0, 60), url: el.currentSrc || el.getAttribute('href') || el.getAttribute('xlink:href'), box: { x: box.x - start.x, y: box.y - start.y, width: box.width, height: box.height }, fit: el.localName === 'img' ? own.objectFit : /none/.test(el.getAttribute('preserveAspectRatio') ?? '') ? 'fill' : 'contain', natural: [el.naturalWidth, el.naturalHeight] };
  });
  return { lines: lines.filter((line) => line.text.trim()), decor, generated, keep, pictures };
}

/** Real sizes of pictures inside an SVG, which does not tell them itself. */
const naturalSizes = (page, urls) => page.evaluate((list) => Promise.all(list.map((url) => new Promise((resolve) => {
  const image = new Image();
  image.onload = () => resolve([image.naturalWidth, image.naturalHeight]);
  image.onerror = () => resolve([0, 0]);
  image.src = url;
}))), urls);

/** Which font really drew the words of each element, next to the families the page asked for. */
async function fontsDrawn(page) {
  await page.call('CSS.enable');
  const asked = await page.evaluate(() => {
    document.querySelectorAll('[data-words]').forEach((el) => el.removeAttribute('data-words'));
    const boards = [...document.querySelectorAll('[data-artboard]')];
    const list = [document.body, ...document.querySelectorAll('body *')].filter((el) => !/^(script|style|title|desc)$/i.test(el.localName) && [...el.childNodes].some((node) => node.nodeType === 3 && node.data.trim()) && el.checkVisibility({ visibilityProperty: true }));
    const faces = [...document.fonts].map((face) => ({ family: face.family.replace(/^["']|["']$/g, ''), weight: face.weight, style: face.style }));
    return list.map((el, i) => {
      el.setAttribute('data-words', i);
      const style = getComputedStyle(el);
      const families = style.fontFamily.split(',').map((name) => name.trim().replace(/^["']|["']$/g, ''));
      const mine = faces.filter(({ family }) => family === families.find((name) => faces.some((face) => face.family === name)));
      const heavy = mine.map(({ weight }) => weight.replace('normal', '400').replace('bold', '700').split(' ').map(Number));
      const weight = Number(style.fontWeight);
      const heaviest = Math.max(...heavy.map((range) => range.at(-1)));
      return {
        board: boards.indexOf(el.closest('[data-artboard]')), text: [...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data).join(' ').replace(/\s+/g, ' ').trim(), families, weight, slant: style.fontStyle, decor: !!el.closest('[data-decor]'), synthesis: style.fontSynthesis,
        // The browser takes the nearest file without a word: 300 asked for, 800 drawn.
        far: mine.length > 0 && heavy.every((range) => Math.max(range[0] - weight, weight - range.at(-1)) >= 200) ? [...new Set(heavy.map((range) => range.join(' to ')))].sort().join(', ') : '',
        fauxBold: mine.length > 0 && weight >= 600 && heaviest < 600 ? weight : 0, fauxItalic: mine.length > 0 && style.fontStyle !== 'normal' && !mine.some((face) => face.style !== 'normal'),
      };
    });
  });
  const { root } = await page.call('DOM.getDocument', { depth: 0 });
  const { nodeIds } = await page.call('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-words]' });
  await Promise.all(nodeIds.map(async (nodeId, i) => {
    const { fonts } = await page.call('CSS.getPlatformFontsForNode', { nodeId }).catch(() => ({ fonts: [] }));
    asked[i].drawn = fonts.map(({ familyName, isCustomFont, glyphCount }) => ({ family: familyName, own: isCustomFont, glyphs: glyphCount }));
  }));
  const same = (a, b) => a.toLowerCase().startsWith(b.toLowerCase()) || b.toLowerCase().startsWith(a.toLowerCase());
  for (const item of asked) item.wrong = (item.drawn ?? []).filter(({ family, own }) => !own && !item.families.some((name) => same(name, family)));
  // Which characters did the stand-in draw? Each one is set alone and asked again, once for every list of families.
  const letters = (text) => [...new Set([...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map(({ segment }) => segment))].filter((c) => c.trim());
  const groups = new Map();
  for (const item of asked.filter(({ wrong }) => wrong.length)) { const key = [item.families, item.weight, item.slant].join(); groups.set(key, [...(groups.get(key) ?? []), item]); }
  for (const items of groups.values()) {
    const list = [...new Set(items.flatMap(({ text }) => letters(text)))].slice(0, 200);
    await page.evaluate((families, look, all) => {
      const box = document.createElement('div');
      box.id = 'letter-probe';
      for (const c of all) { const one = document.createElement('i'); one.style.cssText = `font:${look} 16px ${families}`; one.textContent = c; box.append(one); }
      document.body.append(box);
      return box.offsetHeight;
    }, items[0].families.map((name) => (/^[a-z-]+$/.test(name) ? name : JSON.stringify(name))).join(','), `${items[0].slant} ${items[0].weight}`, list);
    const { nodeIds: probes } = await page.call('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '#letter-probe i' });
    const found = await Promise.all(probes.map((nodeId) => page.call('CSS.getPlatformFontsForNode', { nodeId }).catch(() => ({ fonts: [] }))));
    const lost = new Set(list.filter((_, i) => found[i]?.fonts.some(({ familyName, isCustomFont }) => !isCustomFont && items.some(({ wrong }) => wrong.some(({ family }) => family === familyName)))));
    for (const item of items) { const own = letters(item.text); item.letters = own.filter((c) => lost.has(c)); item.whole = item.letters.length >= own.length * 0.8; }
    await page.evaluate(() => document.getElementById('letter-probe').remove());
  }
  // A thin space from another font changes nothing that anybody could see.
  for (const item of asked) if (item.letters && !item.letters.length && item.wrong.every(({ glyphs }) => glyphs <= (item.text.match(/\s/g) ?? []).length)) item.wrong = [];
  return asked.filter(({ text }) => text);
}

// ------------------------------------------------------------------------------------------------ judging

/** Words that stand where a fact is still to come. */
export const placeholder = (text) => /\bMISSING\b/.test(text) || /lorem ipsum/i.test(text);

/** Zawgyi typed for the old encoding looks right in a Zawgyi font only. Right on 306 of 308 test lines; Burmese only, not Shan, Mon or Karen. */
export const zawgyi = (text) => /[\u1000-\u109f]/.test(text) && (/(^|[^\u1000-\u102A\u1039\u103B-\u103F\u1050-\u1055\u105A-\u105D\u1061\u1065\u1066\u106E-\u1070\u1075-\u1082\u108E\uAA60-\uAA7F\uA9E0-\uA9FF])\u1031/.test(text)
  || /[\u1060-\u1064\u1067-\u106D\u1071-\u1074\u1083-\u108D\u108F-\u1097]/.test(text) || /(^|\s)[\u103B\u103C]/.test(text) || /\u1039(?![\u1000-\u1021])/.test(text));

const short = (text) => { const one = text.replace(/\s+/g, ' ').trim(); return `"${one.length > 42 ? `${one.slice(0, 40)}…` : one}"`; };

/**
 * Checks one board. Returns { lines, faults: [{ level: 'fault' | 'warn', text, box, line }], fonts, sizes, … }.
 * `detail` is how many pixels per CSS pixel are looked at; 2 for paper, where small text is the rule. `twice` adds what
 * people see who read only one of two scripts.
 */
export async function inspect(page, board, { detail = 1, twice = false } = {}) {
  const { form } = page;
  const index = page.boards.indexOf(board);
  await page.setView({ scale: detail });
  const { lines, decor, generated, keep, pictures } = await page.evaluate(readText, index, detail);
  for (const { mask } of lines) if (mask) mask.bits = Buffer.from(mask.bits, 'base64');
  const seen = await inkPictures(page, board, detail, lines, twice);

  const faults = [];
  const add = (level, topic, line, text, box = line?.ink ?? line?.box) => faults.push({ level, topic, text, box });
  const say = (line) => (form.mm ? `${(line.size * 0.75).toFixed(1).replace('.0', '')} pt` : `${line.size < 20 ? line.size.toFixed(1).replace('.0', '') : Math.round(line.size)} px`);
  const trim = { x: form.edge, y: form.edge, width: form.width, height: form.height };
  const within = ([top, right, bottom, left]) => ({ x: trim.x + left, y: trim.y + top, width: trim.width - left - right, height: trim.height - top - bottom });
  const inside = within(form.safe);
  // Where no app covers an edge, words still need air: a fortieth of the short side, a working rule.
  const air = form.mm || form.mark ? 0 : Math.min(form.width, form.height) / 40;
  const calm = within(form.safe.map((side) => side || air));
  // A round sticker and a profile picture lose their corners: there the distance counts from the middle.
  const middle = [trim.x + trim.width / 2, trim.y + trim.height / 2];
  const circle = form.circle && !form.mark ? (form.circle * trim.width) / 2 : null;
  /** How much room is left between a text and the circle; negative when it crosses. */
  const toRim = (line, box) => {
    const mask = line.alone ?? line.mask;
    const [x, y] = middle;
    return circle - (mask ? farthest(mask, x * detail, y * detail) / detail : Math.max(...[box.x, box.x + box.width].flatMap((px) => [box.y, box.y + box.height].map((py) => Math.hypot(px - x, py - y)))));
  };
  /** How far a box sticks out, as [side, pixels] for the worst side, or null. */
  const beyond = (box, area, slack = 1) => {
    const sides = [['top', area.y - box.y], ['right', box.x + box.width - area.x - area.width], ['bottom', box.y + box.height - area.y - area.height], ['left', area.x - box.x]].sort((a, b) => b[1] - a[1]);
    return sides[0][1] > slack ? sides[0] : null;
  };
  const length = (px) => (form.mm ? `${(px / PX).toFixed(1)} mm` : `${Math.round(px)} px`);
  const [cropped, close] = [[], []];

  for (const line of lines) {
    line.shown = line.size * form.seen;
    line.script = tallScript(line.text);
    if (line.ring && line.ring.width * form.seen < 1.5) line.ring = null; // half of it lies inside the letters
    const ink = seeInk(seen, line);
    Object.assign(line, { drawn: ink.drawn, visible: ink.visible, contrast: ink.contrast, spot: ink.spot, slips: ink.lost || ink.visible < 0.85 ? 0 : ink.slips ?? 0, tight: ink.tight });
    const box = line.ink ?? line.box;
    const slack = line.ink ? 1 : line.size * 0.25; // without a bitmap only the text box is known, which is taller than the ink
    const cut = beyond(box, { x: 0, y: 0, width: board.width, height: board.height }, slack) ?? (line.limit && beyond(box, line.limit, slack));
    const rim = circle ? toRim(line, box) : Infinity;
    if (cut) add('fault', 'cut', line, `${short(line.text)} is cut at the ${cut[0]}, ${length(cut[1])} are missing. Make it smaller, break the line or move it.`);
    else if (form.mm && (form.round ? rim < -slack : beyond(box, trim, slack))) add('fault', 'cut', line, `${short(line.text)} crosses the ${form.round ? 'round ' : ''}cut line and will be trimmed off.`);
    else if (form.round) {
      if (rim < form.safe[0] - 1) add('fault', 'safe', line, `${short(line.text)} is ${length(Math.max(0, rim))} from the round cut; keep ${length(form.safe[0])}, because cutting shifts.`);
    } else {
      const tight = line.ink ?? line.drawn ?? box;
      const out = beyond(tight, inside);
      const near = air && !out && (rim < air ? ['round', air - rim] : beyond(tight, calm, 0));
      if (rim < -slack) add('fault', 'safe', line, `${short(line.text)} reaches ${length(-rim)} out of the circle that is left of ${form.key}.`);
      else if (near) close.push({ line, near });
      if (out && form.mm) add('fault', 'safe', line, `${short(line.text)} is ${length(form.safe[0] - out[1])} from the ${out[0]} cut; keep ${length(form.safe[0])}, because cutting shifts.`);
      else if (out) add('fault', 'safe', line, `${short(line.text)} reaches ${length(out[1])} into the ${out[0]} area that the app covers in ${form.key}.`);
      else if (form.crop && !form.mm) {
        const [x, y, w, h] = form.crop.box;
        const lost = beyond(tight, { x: x * board.width, y: y * board.height, width: w * board.width, height: h * board.height });
        if (lost) cropped.push({ line, lost });
      }
      if (form.covered && !form.mm) {
        const [x, y, w, h] = form.covered.box.map((share, i) => share * (i % 2 ? board.height : board.width));
        if (tight.x < x + w && tight.x + tight.width > x && tight.y < y + h && tight.y + tight.height > y) add('fault', 'safe', line, `${short(line.text)} lies under the ${form.covered.label}.`);
      }
    }

    if (line.hidden) add('warn', 'hidden', line, `${short(line.text)} has no visible colour.`);
    else if (ink.lost && !cut) add('fault', 'hidden', line, `"${ink.lost}" in ${short(line.text)} cannot be made out: something covers it, or it has the colour of its ground.`);
    else if (line.visible < 0.85 && !cut) add('fault', 'hidden', line, `${short(line.text)} is covered or has the colour of its ground: ${Math.round(line.visible * 100)}% of it can be seen.`);
    else if (line.contrast && !cut) {
      const large = line.shown >= 24 || (line.shown >= 18.66 && line.weight >= 700);
      const need = large ? 3 : 4.5;
      if (line.contrast < need - 0.005) add(line.contrast < need * 0.8 ? 'fault' : 'warn', 'contrast', line, `${short(line.text)} has ${ratioText(line.contrast)} against the weakest part behind it; ${need}:1 is needed at the size it is seen (${Math.round(line.shown)} px).${ink.veiled ? ' A see-through layer lies above the words: put it below them (z-index).' : ''}`);
    }

    if (form.mm && line.size * 0.75 < 5.95) add('fault', 'size', line, `${short(line.text)} is ${say(line)}. Below 6 pt ink fills the letters.`);
    else if (form.mm && line.shown < SMALL - 0.05) add('warn', 'size', line, `${short(line.text)} is ${say(line)}: people can read it from ${Math.round((line.size * 50) / SMALL)} cm, not from ${form.distance} m.`);
    else if (line.shown < SMALL - 0.05) add('fault', 'size', line, `${short(line.text)} is ${say(line)}${form.seen < 0.98 ? ` here but ${line.shown.toFixed(1)} px where people see it` : ''}. It needs ${Math.ceil(SMALL / form.seen)} px or more.`);

    if (line.script) {
      if (Math.abs(line.spacing) > 0.01 * line.size) add('fault', 'script', line, `${short(line.text)} has letter-spacing. ${line.script} letters belong together: set it to 0.`);
      if (line.italic) add('fault', 'script', line, `${short(line.text)} is slanted. ${line.script} has no italic: use weight, size or colour.`);
    }
    if (placeholder(line.text)) add('fault', 'words', line, `${short(line.text)} is a placeholder. Ask for the fact before this leaves the house.`);
    if (zawgyi(line.text)) add('fault', 'zawgyi', line, `${short(line.text)} looks like Zawgyi, not Unicode. Ask for the text again or convert it, and have it read by someone who knows the language.`);
  }

  // Large letters may lie across two colours when it is plain that they are meant to. A small line, or a little of a large one, looks like an accident.
  const largest = Math.max(...lines.map(({ size }) => size));
  for (const line of lines) if (line.slips > 0.02 && (line.size < largest / 2 || line.slips < 0.15)) add('warn', 'slips', line, `${short(line.text)} slips over the edge of a colour field with ${Math.round(line.slips * 100)}% of its letters. Move it off the edge${line.size < largest / 2 ? '' : ', or across by half'}.`);

  // Words on a label, a card, a thing in the picture: room inside it is what makes them look placed.
  const tight = lines.filter((line) => line.tight).sort((a, b) => a.tight.gap / a.size - b.tight.gap / b.size);
  if (tight.length) {
    const { tight: { side, gap }, text, size } = tight[0];
    add('warn', 'tight', tight[0], `${short(text)}${tight.length > 1 ? ` and ${tight.length - 1} more stand` : ' stands'} ${length(gap / detail)} from the ${side} edge of the colour field, ${(gap / detail / size).toFixed(2)} of the type size, as if by mistake. Leave a third of the size or more, or let it clearly cross.`);
  }

  if (cropped.length) {
    const worst = cropped.sort((a, b) => b.lost[1] - a.lost[1])[0];
    add('warn', 'crop', worst.line, `The ${form.crop.label} cuts ${short(worst.line.text)}${cropped.length > 1 ? ` and ${cropped.length - 1} more` : ''}: ${length(worst.lost[1])} at the ${worst.lost[0]}.`);
  }

  if (close.length) {
    const worst = close.sort((a, b) => b.near[1] - a.near[1])[0];
    add('warn', 'edge', worst.line, `${short(worst.line.text)}${close.length > 1 ? ` and ${close.length - 1} more` : ''} ${close.length > 1 ? 'stand' : 'stands'} ${length(Math.max(0, air - worst.near[1]))} from the ${worst.near[0]} edge. Give it ${Math.ceil(air)} px of air, or mark it data-decor if it is meant to touch.`);
  }

  // Two texts side by side with less than a word space between them read as one: "Coffee1200". Single letters are set by hand.
  const inkOf = (line) => line.ink ?? line.drawn;
  const row = form.mark ? [] : lines.filter((line) => line.flat && inkOf(line) && (/\d/.test(line.text) || [...line.text.trim()].length > 1)).sort((a, b) => inkOf(a).x - inkOf(b).x);
  row.forEach((a, i) => {
    for (const b of row.slice(i + 1)) {
      const [p, q, small, large] = [inkOf(a), inkOf(b), Math.min(a.size, b.size), Math.max(a.size, b.size)];
      const gap = q.x - p.x - p.width;
      const level = Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y);
      if (a.block !== b.block && gap >= 0 && gap < 0.2 * small && large < 1.6 * small && level > 0.5 * Math.min(p.height, q.height)) add('warn', 'touch', b, `${short(a.text)} and ${short(b.text)} stand ${length(gap)} apart and read as one word. Give them a clear gap or a line of their own.`);
    }
  });

  // Letters that share pixels: two lines of one paragraph, or two texts that lie on top of each other.
  // A photograph shows all lines of its element at once, so turned lines of one element cannot be told apart.
  const maskOf = (line) => (line.alone && (line.wraps || lines.some((other) => other !== line && other.solo === line.solo)) ? null : line.alone ?? line.mask);
  const drawn = lines.filter((line) => maskOf(line) && !line.outline);
  const on = (mask, x, y) => { const { bits } = mask; const [px, py] = [x - mask.x, y - mask.y]; if (px < 0 || py < 0 || px >= mask.w || py >= mask.h) return false; const k = py * mask.w + px; return !!(bits[k >> 3] & (1 << (k & 7))); };
  /** Pixels both have, counted up to `enough`. With `gap` 1 lines that only touch count as well. */
  const shared = (a, b, enough, gap = 0) => {
    const [m, n] = [maskOf(a), maskOf(b)];
    let count = 0;
    for (let y = Math.max(m.y, n.y) - gap; y <= Math.min(m.y + m.h, n.y + n.h); y += 1) for (let x = Math.max(m.x, n.x); x < Math.min(m.x + m.w, n.x + n.w); x += 1) {
      if (on(n, x, y) && (on(m, x, y) || (gap && on(m, x, y - 1)))) count += 1;
      if (count >= enough) return count;
    }
    return count;
  };
  drawn.forEach((a, i) => {
    const rest = drawn.slice(i + 1);
    const b = rest.find((other) => other.block === a.block && other.box.y > a.box.y + a.size * 0.3);
    const touching = b && inkOf(a).y + inkOf(a).height >= inkOf(b).y - 1 / detail && shared(a, b, 1, 1);
    if (touching) add(a.script || b.script ? 'fault' : 'warn', 'touch', b, `${short(a.text)} and the line below it touch. Raise line-height${b.height ? ` (now ${b.height.toFixed(2)})` : ''}.`);
    for (const other of rest) {
      const [p, q] = [inkOf(a), inkOf(other)];
      const over = other.block !== a.block && !(p.x > q.x + q.width || q.x > p.x + p.width || p.y > q.y + q.height || q.y > p.y + p.height) && shared(a, other, 6) >= 6;
      if (over) {
        const [large, little] = a.size > other.size ? [a, other] : [other, a];
        add('fault', 'touch', little, `${short(little.text)} and ${short(large.text)} lie on top of each other. Move one of them. If ${short(large.text)} is meant as a picture, mark it data-decor.`);
      }
      if (over || (touching && other === b) || !(a.script || other.script) || !a.flat || !other.flat) continue;
      // Signs below one line and signs above the next one run together long before they touch.
      const size = Math.min(a.size, other.size);
      const need = 0.1 * size;
      const level = Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y); // how far the two stand side by side
      if (level > Math.min(p.height, q.height) / 3 || level < -need || Math.max(p.x, q.x) - Math.min(p.x + p.width, q.x + q.width) > need) continue;
      const [upper, lower] = p.y + p.height / 2 < q.y + q.height / 2 ? [a, other] : [other, a];
      const gap = inkDistance(maskOf(upper), maskOf(lower), need * detail) / detail;
      if (gap >= need) continue;
      const closeness = gap ? `stand ${length(gap)} apart at the closest place, ${(gap / size).toFixed(2)} of the type size` : 'touch';
      add(gap < need / 2 ? 'fault' : 'warn', 'touch', lower, `${short(upper.text)} and ${short(lower.text)} below it ${closeness}; ${upper.script || lower.script} needs 0.1. ${upper.block === lower.block && lower.height ? `Raise line-height (now ${lower.height.toFixed(2)}) or break the lines elsewhere` : 'Move them apart'}.`);
    }
  });
  // A last line that holds one short word looks like a mistake in large type.
  for (const block of new Set(lines.map((line) => line.block))) {
    const own = lines.filter((line) => line.block === block);
    const rows = own.reduce((list, line) => { if (list.length && Math.abs(list.at(-1).y - line.box.y) < line.size * 0.5) { list.at(-1).text += line.text; list.at(-1).width += line.box.width; } else list.push({ y: line.box.y, text: line.text, width: line.box.width, line }); return list; }, []);
    if (rows.length > 1 && !/\s/.test(rows.at(-1).text.trim()) && rows.at(-1).width < 0.22 * Math.max(...rows.map(({ width }) => width))) add('warn', 'widow', rows.at(-1).line, `${short(rows.at(-1).text)} stands alone on the last line. Break the lines by hand or use text-wrap: balance.`);
  }

  for (const item of keep) {
    if (circle) {
      // What a box holds at its corners is not known, so only the middles of its sides are sure to be drawn on.
      const [dx, dy] = [Math.abs(item.x + item.width / 2 - middle[0]), Math.abs(item.y + item.height / 2 - middle[1])];
      const need = form.round ? form.safe[0] : 0;
      const rim = circle - Math.max(Math.hypot(dx + item.width / 2, dy), Math.hypot(dx, dy + item.height / 2));
      if (rim < need - 1) add('fault', 'safe', null, `"${item.name}" (data-keep) ${rim < 0 ? `reaches ${length(-rim)} over the circle` : `is ${length(rim)} from the round cut; keep ${length(need)}`}.`, item);
      else if (circle - Math.hypot(dx + item.width / 2, dy + item.height / 2) < need - 1) add('warn', 'safe', null, `The corners of "${item.name}" (data-keep) come too close to the circle. If something is drawn there, make it smaller.`, item);
      if (form.round) continue;
    }
    const out = beyond(item, inside);
    const near = air && !out && beyond(item, calm, 0);
    if (out) add('fault', 'safe', null, `"${item.name}" (data-keep) reaches ${length(out[1])} beyond the safe area at the ${out[0]}.`, item);
    else if (near) add('warn', 'edge', null, `"${item.name}" (data-keep) stands ${length(Math.max(0, air - near[1]))} from the ${near[0]} edge. Give it ${Math.ceil(air)} px of air.`, item);
  }
  const unknown = pictures.filter(({ natural, url }) => !natural[0] && url);
  const sizes = await naturalSizes(page, unknown.map(({ url }) => url));
  unknown.forEach((picture, i) => { picture.natural = sizes[i]; });
  for (const { src, box, natural: [width, height], fit } of pictures) {
    if (!width || /\.svg$/i.test(src) || box.width < 2) continue;
    const grow = fit === 'cover' ? Math.max(box.width / width, box.height / height) : fit === 'fill' ? Math.max(box.width / width, box.height / height) : Math.min(box.width / width, box.height / height);
    const bend = box.width / box.height / (width / height);
    if (fit === 'fill' && Math.abs(bend - 1) > 0.02) add('fault', 'picture', null, `${src} is distorted: its sides are ${(width / height).toFixed(2)}:1, it is drawn ${(box.width / box.height).toFixed(2)}:1. Use object-fit: cover.`, box);
    if (form.mm) {
      const ppi = 96 / grow;
      const need = enoughPpi(form.distance);
      if (ppi < need * 0.66) add('fault', 'picture', null, `${src} has ${Math.round(ppi)} ppi at this size; it needs about ${Math.round(need)}. Use a larger original or print it smaller.`, box);
      else if (ppi < need) add('warn', 'picture', null, `${src} has ${Math.round(ppi)} ppi at this size, a little below ${Math.round(need)}.`, box);
    } else if (grow * (form.scale ?? 1) > 1.25) add('warn', 'picture', null, `${src} is enlarged ${(grow * (form.scale ?? 1)).toFixed(1)} times and will look soft.`, box);
  }

  const all = await fontsDrawn(page);
  const fonts = board.name ? all.filter((item) => item.board === index) : all;
  const lineOf = (text) => lines.find((line) => text.includes(line.text.trim()));
  // One cause, one message: every text that the same stand-in drew because the same fonts lack the letters.
  const causes = new Map();
  for (const item of fonts.filter(({ wrong }) => wrong.length)) { const key = `${item.families}|${item.wrong.map(({ family }) => family)}`; causes.set(key, [...(causes.get(key) ?? []), item]); }
  for (const items of causes.values()) {
    const [{ families, wrong, text }] = items;
    const named = families.filter((name) => !/^(sans-serif|serif|monospace|system-ui|ui-.*|cursive|fantasy)$/.test(name));
    const lost = [...new Set(items.flatMap(({ letters }) => letters))];
    const what = items.every(({ whole }) => whole) ? '' : `${lost.slice(0, 14).join(' ')}${lost.length > 14 ? ' …' : ''} in `;
    add('fault', 'font', lineOf(text), `${[...new Set(wrong.map(({ family }) => family))].join(' and ')} drew ${what}${short(text)}${items.length > 1 ? ` and ${items.length - 1} more` : ''}: a stand-in this computer chose, because ${named.length ? `${named.join(', ')} ${named.length > 1 ? 'have' : 'has'} no such letters or did not load` : `"${families[0]}" names no font`}. Load a font file that has them.`);
  }
  // Bold and italic that no file provides are made up by the browser: smeared and slanted letters.
  const faked = (test, words) => {
    const byFamily = new Map();
    for (const item of fonts.filter((one) => !one.decor && test(one))) byFamily.set(item.families[0], [...(byFamily.get(item.families[0]) ?? []), item]);
    for (const [family, items] of byFamily) add('warn', 'font', lineOf(items[0].text), `${short(items[0].text)}${items.length > 1 ? ` and ${items.length - 1} more` : ''}: ${words(family, items[0])}`);
  };
  faked(({ fauxBold, synthesis }) => fauxBold && /weight/.test(synthesis), (family, { fauxBold }) => `weight ${fauxBold} is faked, no file of "${family}" says it is that heavy. Load the bold file and give its @font-face font-weight: ${fauxBold}.`);
  faked(({ far, fauxBold, synthesis }) => far && !(fauxBold && /weight/.test(synthesis)), (family, { far, weight }) => `weight ${weight} is asked for, but "${family}" is loaded in ${far} only and is drawn like that. Load the file of that weight or ask for one you have.`);
  faked(({ fauxItalic, synthesis, text }) => fauxItalic && /style/.test(synthesis) && !tallScript(text), (family) => `the italic is the upright slanted by the browser. Load the italic of "${family}" or drop it.`);
  const order = { fault: 0, warn: 1 };
  faults.sort((a, b) => order[a.level] - order[b.level]);
  const once = faults.filter(({ text }, i) => faults.findIndex((other) => other.text === text) === i);
  return { board, lines, unsure: lines.length - drawn.length, faults: once, fonts, decor, generated, keep, pictures, trim, inside, wordless: lines.length && !isFlat(seen.bare) ? seen.bare.png : null, readers: seen.readers };
}

/** One colour from edge to edge. */
export function isFlat({ data, channels }) {
  for (let i = channels; i < data.length; i += channels) for (let c = 0; c < channels; c += 1) if (Math.abs(data[i + c] - data[c]) > 2) return false;
  return true;
}

/** The families that drew something, most used first, with where each came from. */
export function fontList(fonts) {
  const all = new Map();
  for (const { drawn = [], wrong } of fonts) for (const { family, own, glyphs } of drawn) {
    const entry = all.get(family) ?? { family, own, glyphs: 0, wrong: false };
    entry.glyphs += glyphs;
    entry.wrong ||= wrong.some((item) => item.family === family);
    all.set(family, entry);
  }
  return [...all.values()].sort((a, b) => b.glyphs - a.glyphs);
}
