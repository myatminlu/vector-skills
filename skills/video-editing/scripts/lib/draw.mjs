/**
 * Everything in the film that is drawn and not recorded: photos, titles and cards from HTML, the strip under the preview,
 * the picture of the sound. The browser draws, so every script is shaped correctly, whatever ffmpeg was built with.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { UserError } from './browser.mjs';
import { boxOf, pieceAt, show } from './edit.mjs';
import { LAST_RESORT, fontsUsed } from './measure.mjs';
import { clock, ffmpeg } from './media.mjs';
import { escapeHtml } from './sheet.mjs';

const pixels = async (file, format = 'rgb24') => (await ffmpeg(['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', format, '-'])).stdout;

/** A photo as PNG: turned the way it was taken, wide-gamut colours converted, at most 4096 px. ffmpeg before version 8 does neither. */
export async function drawStill(browser, file, target) {
  const page = await browser.newPage({ width: 800, height: 600 });
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const html = `${target}.html`;
    fs.writeFileSync(html, `<!doctype html><style>body{margin:0}img{display:block}</style><img src="${pathToFileURL(file).href}">`);
    await page.goto(html, { settle: 0 });
    fs.rmSync(html);
    const size = await page.evaluate(() => { const [img] = document.images; const k = Math.min(1, 4096 / Math.max(img.naturalWidth, img.naturalHeight)); const box = [Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k)]; img.style.cssText = `width:${box[0]}px;height:${box[1]}px`; return box; });
    if (!size[0]) throw new UserError(`The browser cannot show ${show(file)}. Save it as JPG or PNG first.`);
    await page.setView({ width: size[0], height: size[1] });
    await page.screenshot({ path: target, clip: { x: 0, y: 0, width: size[0], height: size[1] }, transparent: true });
    return { width: size[0], height: size[1] };
  } finally {
    await page.close();
  }
}

/**
 * A title, card or lower third from an HTML file. `words` fills the elements with data-word="name". CSS animations are
 * stepped picture by picture until they end; the last picture then stays. onTop = it lies over a picture: html[data-over] is
 * set. covered = what the app covers. Returns { count, notes, lines }: how many pictures, and where every line of words
 * stands, as [left, top, right, bottom] in shares of the page.
 */
export async function drawPage(browser, { html, words = {}, width, height, frames, rate, folder, onTop = false, covered = null }) {
  const page = await browser.newPage({ width, height });
  try {
    await page.goto(html, { settle: 100 });
    const named = await page.evaluate(async ([given, onTop]) => {
      if (onTop) document.documentElement.dataset.over = '';
      const places = [...document.querySelectorAll('[data-word]')];
      const names = [...new Set(places.map((el) => el.dataset.word))];
      // Thai, Lao, Burmese and Khmer put spaces between phrases, not words: a line ends there, or the browser cuts words in two.
      const phrases = (text) => text.split(' ').flatMap((part, i) => [...(i ? [' '] : []), Object.assign(document.createElement('span'), { textContent: part, style: 'display:inline-block' })]);
      for (const el of places) if (el.dataset.word in given) {
        const text = String(given[el.dataset.word]);
        el.replaceChildren(...(/[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff]/.test(text) ? phrases(text) : [text]));
        if (!text) el.style.display = 'none';
      }
      // Burmese, Thai, Khmer, Lao, Tibetan and the Indic scripts stack signs above and below the letters.
      if (/[\u0900-\u0fff\u1000-\u109f\u1780-\u17ff]/.test(places.map((el) => el.textContent).join(' '))) document.documentElement.dataset.tall = '';
      await document.fonts.ready;
      window.moves = document.getAnimations();
      for (const move of window.moves) move.pause();
      const ends = window.moves.map((move) => move.effect.getComputedTiming().endTime / 1000);
      return { names, end: Math.max(0, ...ends) };
    }, [words, onTop]);
    const unknown = Object.keys(words).filter((name) => !named.names.includes(name));
    if (unknown.length) throw new UserError(`${show(html)} has no place for the words "${unknown.join('", "')}". It has: ${named.names.join(', ') || 'none (add data-word="name" to an element)'}`);
    const count = Math.max(1, Math.min(frames, named.end ? Math.ceil(named.end * rate) + 1 : 1));
    fs.mkdirSync(folder, { recursive: true });
    let last = {}; // an empty picture among full ones would be a flash in the film
    for (let k = 0; k < count; k += 1) {
      await page.evaluate((time) => { for (const move of window.moves) move.currentTime = time; }, (k / rate) * 1000);
      last = await page.screenshot({ path: path.join(folder, `${String(k).padStart(5, '0')}.png`), transparent: true, looks: last.empty ? 2 : 4 });
    }
    const strange = (await fontsUsed(page)).filter((font) => LAST_RESORT.test(font.family)).map((font) => `no font for the letters of "${font.sample}": set one with @font-face in the page, from a file beside it`);
    const placed = await page.evaluate(() => [...document.querySelectorAll('[data-word]')].filter((el) => el.checkVisibility()).map((el) => {
      const box = el.getBoundingClientRect();
      const letters = document.createRange();
      letters.selectNodeContents(el);
      return { text: el.textContent.trim().slice(0, 40), out: box.left < -1 || box.top < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1 || el.scrollWidth > el.clientWidth + 2,
        lines: [...letters.getClientRects()].filter((line) => line.width > 1).map((line) => [line.left / innerWidth, line.top / innerHeight, line.right / innerWidth, line.bottom / innerHeight]) };
    }));
    const notes = placed.flatMap(({ text, out, lines }) => (out ? [`the words "${text}" run out of their place: shorten them or make the type smaller`]
      : covered && lines.some((line) => outside(line, covered)) ? [`the words "${text}" reach into the part where the app lays its own words and buttons: keep them between x ${Math.ceil(covered.left * width)} and ${Math.floor((1 - covered.right) * width)}, y ${Math.ceil(covered.top * height)} and ${Math.floor((1 - covered.bottom) * height)}`] : []));
    return { count, lines: placed.flatMap(({ lines }) => lines), notes: [...strange, ...notes, ...page.problems.map((problem) => problem.text).slice(0, 2)] };
  } finally {
    await page.close();
  }
}

/** Does this line of words reach out of what the app leaves free? Both in shares of the frame; a hair's breadth does not count. */
const outside = ([x1, y1, x2, y2], { top = 0, bottom = 0, left = 0, right = 0, buttons }) => x1 < left - 0.004 || y1 < top - 0.004 || x2 > 1 - right + 0.004 || y2 > 1 - bottom + 0.004 || (!!buttons && x2 > buttons[0] + 0.004 && y2 > buttons[1] && y1 < buttons[3]);

/** The strip under the preview: film time, piece and time in the source, so that a person can say "at 0:42, piece 7". */
export async function labelStrip(browser, film, width, height, folder) {
  const page = await browser.newPage({ width, height: 600 });
  const cell = Math.round(height * 0.42);
  const signs = '0123456789:.';
  const css = `body{margin:0;background:#15181d;color:#dfe3e8;font:${Math.round(height * 0.54)}px/${height}px system-ui,sans-serif}p{margin:0;height:${height}px;display:flex;gap:${cell}px;padding:0 ${cell * 9}px 0 ${cell * 9}px;white-space:nowrap;overflow:hidden}b{color:#ffd479}span{flex:1;overflow:hidden;text-overflow:ellipsis;color:#aab2bd}q{quotes:none;color:#aab2bd}`;
  const draw = async (name, body, tall) => {
    const file = path.join(folder, `${name}.png`);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(`${file}.html`, `<!doctype html><meta charset="utf-8"><style>${css}</style>${body}`);
    await page.goto(`${file}.html`, { settle: 0 });
    await page.screenshot({ path: file, clip: { x: 0, y: 0, width: tall ? width : cell * signs.length, height: tall ?? height } });
    return pixels(file);
  };
  try {
    const digits = await draw('digits', `<div style="display:grid;grid-template-columns:repeat(${signs.length},${cell}px);text-align:center;color:#fff">${[...signs].map((sign) => `<i style="font-style:normal">${sign}</i>`).join('')}</div>`);
    const rows = [];
    for (let i = 0; i < film.pieces.length; i += 400) {
      const part = film.pieces.slice(i, i + 400);
      const all = await draw(`rows-${i}`, part.map((piece) => `<p><b>piece ${escapeHtml(piece.id)}</b><span>${escapeHtml(piece.says || piece.note || '')}</span><q>${escapeHtml(piece.media?.name.slice(0, 24) ?? piece.kind)}</q></p>`).join(''), part.length * height);
      part.forEach((_, k) => rows.push(all.subarray(k * width * height * 3, (k + 1) * width * height * 3)));
    }
    const write = (target, text, x) => [...text].forEach((sign, i) => {
      const from = signs.indexOf(sign) * cell;
      for (let y = 0; y < height; y += 1) digits.copy(target, (y * width + x + i * cell) * 3, (y * cell * signs.length + from) * 3, (y * cell * signs.length + from + cell) * 3);
    });
    const tenth = (time) => clock(Math.floor(time * 10 + 1e-6) / 10, true).slice(0, -2);
    return (frame) => {
      const piece = pieceAt(film, frame);
      const strip = Buffer.from(rows[piece.index]);
      write(strip, tenth(film.time(frame)), Math.round(cell / 2));
      if (piece.kind === 'film') { const text = tenth(piece.from + film.time(frame - piece.start) * piece.speed); write(strip, text, width - (text.length + 1) * cell); }
      return strip;
    };
  } finally {
    await page.close();
  }
}

/**
 * A picture (.jpg) with a grid from 0 to 1 over it, as the text of an .svg: so that a place in it can be named. marks = more
 * SVG; room = [above, below] in pixels, for a frame that reaches beyond the picture.
 */
export function gridded(image, w, h, marks = '', [above, below] = [0, 0]) {
  const size = Math.round(w / 36);
  const lines = Array.from({ length: 9 }, (_, i) => (i + 1) / 10).map((x) => `<path d="M${x * w} 0V${h}M0 ${x * h}H${w}" stroke="#fff" stroke-opacity="${x === 0.5 ? 0.8 : 0.35}"/><g stroke="#000" stroke-width="4" style="paint-order:stroke"><text x="${x * w + 4}" y="${size}">${x}</text><text x="4" y="${x * h - 4}">${x}</text></g>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${-above} ${w} ${h + above + below}" width="${w}" height="${h + above + below}"><rect y="${-above}" width="${w}" height="${h + above + below}" fill="#8b9197"/><image href="data:image/jpeg;base64,${fs.readFileSync(image).toString('base64')}" width="${w}" height="${h}" preserveAspectRatio="none"/>${marks}<g fill="#fff" font-size="${size}" font-family="sans-serif">${lines}</g></svg>`;
}

/**
 * What an app lays its own buttons and words over, for a sheet: darkened, with a thin line around the part that stays free.
 * An SVG fragment; `covered` comes from assets/targets.json.
 */
export function coveredZone(covered, width, height) {
  const free = freeArea(covered, width, height);
  return `<path fill="#000" fill-opacity=".45" fill-rule="evenodd" d="M0 0H${width}V${height}H0Z${free}"/><path fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="${width / 200}" d="${free}"/>`;
}
/** The outline of the free part alone. */
export function freeArea({ top = 0, bottom = 0, left = 0, right = 0, buttons }, width, height) {
  const [x1, y1, x2, y2] = [left * width, top * height, (1 - right) * width, (1 - bottom) * height];
  const beside = buttons && buttons[1] * height < y2 ? `V${buttons[1] * height}H${buttons[0] * width}V${Math.min(buttons[3] * height, y2)}${buttons[3] * height < y2 ? `H${x2}V${y2}` : ''}` : `V${y2}`;
  return `M${x1} ${y1}H${x2}${beside}H${x1}Z`;
}

/** Titles and small pictures that a caption lies on: [{ place, time }]. Compared by what is drawn, at an eighth of the size. */
export async function collisions(film, captions) {
  /** lines = where a page has its words; what fills the whole page behind them is ground, and a caption may lie on it. */
  const drawn = async (files, [width, height, left, top], lines = []) => {
    const [w, h, x, y] = [width, height, left, top].map((value) => Math.round(value / 8));
    const parts = await Promise.all(files.map(async (file) => (await ffmpeg(['-v', 'error', '-i', file, '-vf', `alphaextract,scale=${w}:${h}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'])).stdout));
    const word = (a, b) => lines.some(([x1, y1, x2, y2]) => a >= x + x1 * w - 1 && a < x + x2 * w && b >= y + y1 * h - 1 && b < y + y2 * h);
    return { w, h, x, y, solid: (a, b) => a >= x && b >= y && a < x + w && b < y + h && (!parts.length || word(a, b) || parts.some((part) => part[(b - y) * w + a - x] > 60 + (lines.length ? part[0] : 0))) };
  };
  const found = [];
  // Half a frame is a picture of its own, and a caption may lie on it.
  const small = (item) => { const [w, h] = boxOf(item, film.width, film.height); return w * h < film.width * film.height * 0.3; };
  for (const item of [...film.pieces, ...film.over]) if (item.kind === 'html' || (item.box && item.media && small(item))) {
    const near = captions.images.filter(([from, to]) => from < item.start + item.frames && to > item.start);
    if (!near.length) continue;
    // A page is fullest at its end, or in the middle when it goes away by itself.
    const pages = item.kind === 'html' ? [item.art.count - 1, item.art.count >> 1].map((k) => path.join(item.art.folder, `${String(k).padStart(5, '0')}.png`)) : [];
    const title = await drawn(pages, boxOf(item, film.width, film.height), item.art?.lines);
    for (const [from, , name] of near.filter((_, i) => i % Math.ceil(near.length / 40) === 0)) {
      const words = await drawn([path.join(captions.folder, name)], [captions.width, captions.high, 0, captions.top]);
      let both = 0;
      for (let b = words.y; b < words.y + words.h; b += 1) for (let a = 0; a < words.w; a += 1) if (title.solid(a, b) && words.solid(a, b)) both += 1;
      if (both > 2) { found.push({ place: `${item.id ? `piece ${item.id}` : item.place} (${path.basename(item.html ?? item.media.file)})`, time: film.time(Math.max(from, item.start)) }); break; }
    }
  }
  return found;
}

/** Writes a page of HTML as one picture, as high as it needs to be. */
export async function paint(browser, body, css, target, width) {
  const page = await browser.newPage({ width, height: 800 });
  const html = `${target}.html`;
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:14px;font:14px/1.4 system-ui;box-sizing:border-box;width:${width}px}${css}</style>${body}`);
    await page.goto(html, { settle: 0 });
    const height = await page.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height));
    await page.screenshot({ path: target, clip: { x: 0, y: 0, width, height }, quality: 88 });
  } finally {
    fs.rmSync(html, { force: true });
    await page.close();
  }
}

/**
 * Levels over time in rows, as one block of HTML. layers = [{ list, colour }] with one level in dB for every `every` seconds,
 * -60 to 0 dB; cuts = [{ time, label, faint }]; grounds = [[from, to, colour], …] behind the levels.
 */
export function soundRows(total, { every, layers, cuts = [], grounds = [], width = 1560, high = 88, row = total <= 90 ? 15 : total <= 300 ? 30 : total <= 900 ? 60 : Math.ceil(total / 900) * 60 }) {
  const tall = (level) => Math.max(0, Math.min(1, (level + 60) / 60)) * (high / 2 - 4);
  const wide = (seconds) => ((seconds / row) * width).toFixed(1);
  return Array.from({ length: Math.max(1, Math.ceil(total / row - 1e-6)) }, (_, r) => {
    const [from, to] = [r * row, Math.min(total, (r + 1) * row)];
    const [a, b] = [Math.round(from / every), Math.round(to / every)];
    const shape = (list) => { const line = (sign) => list.slice(a, b).map((level, i) => `${wide(i * every)},${(high / 2 - sign * tall(level)).toFixed(1)}`); return `<polygon points="${[...line(1), ...line(-1).reverse()].join(' ')}"/>`; };
    let last = -100;
    return `<div class="row"><time>${clock(from)}</time><svg width="${width}" height="${high + 18}" viewBox="0 -18 ${width} ${high + 18}"><rect width="${wide(to - from)}" height="${high}" fill="#fff"/>
      ${grounds.filter(([start, end]) => end > from && start < to).map(([start, end, colour]) => `<rect x="${wide(Math.max(start, from) - from)}" width="${wide(Math.min(end, to) - Math.max(start, from))}" height="${high}" fill="${colour}"/>`).join('')}
      ${[-20, -40].map((level) => `<path d="M0 ${high / 2 - tall(level)}H${wide(to - from)}M0 ${high / 2 + tall(level)}H${wide(to - from)}" stroke="#d5d9df" stroke-dasharray="2 6"/>`).join('')}
      ${layers.map(({ list, colour }) => `<g fill="${colour}" fill-opacity=".8">${shape(list)}</g>`).join('')}
      ${cuts.filter(({ time }) => time >= from && time < to).map(({ time, label, faint }) => { const at = Number(wide(time - from)); const room = at - last > 22; if (room) last = at; return `<path d="M${at} -4V${high}" stroke="${faint ? '#b8bec7' : '#23262b'}"/>${room ? `<text x="${at + 2}" y="-5" font-size="12" fill="#444">${escapeHtml(label)}</text>` : ''}`; }).join('')}</svg></div>`;
  }).join('');
}
export const ROWS = '.row{display:flex;gap:6px;align-items:end;margin-bottom:8px}.row time{width:46px;color:#444}svg{display:block}h1{font-size:17px;margin:0 0 4px}';

/** The sound of the film as a picture: voices, music, cuts, holes. What an agent has in place of ears. */
export async function drawSound(browser, film, mix, target) {
  const { every, voices, music } = mix.levels;
  const layers = [...(music ? [{ list: music, colour: '#e0861a' }] : []), { list: voices, colour: '#2463c4' }];
  const rows = soundRows(film.duration, { every, layers, cuts: film.pieces.map((piece) => ({ time: film.time(piece.start), label: piece.id, faint: piece.continues })), grounds: mix.holes.map(([from, to]) => [from, to, '#ffc9c9']) });
  await paint(browser, `<h1>${escapeHtml(path.basename(target).replace(/-sound\.jpg$/, ''))}: ${mix.silent ? 'no sound' : `${mix.after.loudness.toFixed(1)} LUFS, true peak ${mix.after.peak.toFixed(1)} dB`}</h1>Blue = voices, orange = music and effects, dark lines = cuts with the number of the piece, red ground = complete silence. Dashed lines: -20 and -40 dB.<br><br>${rows}`, `body{background:#fff;color:#1c1c1c}${ROWS}`, target, 1640);
}
