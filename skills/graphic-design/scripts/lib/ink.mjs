/**
 * What people really see of the words. The artwork is photographed with its ink and without it, and both pictures are
 * compared pixel by pixel where the letters should be. So a letter under a sticker, white type on a white cloud and a
 * see-through layer that lies above the words are all found, whatever colour the style sheet gives.
 */
import { takePicture } from './browser.mjs';
import { contrast, over, parseColor } from './color.mjs';
import { decodePng } from './image.mjs';

// Whose words are these? Latin letters, letters of any other script, or, like a price in figures, everybody's: ''.
const OWN = ['\\p{Script=Latin}{2}', '[^\\p{Script=Latin}\\p{Script=Common}\\p{Script=Inherited}]'];
const readerOf = (text) => { const [latin, other] = OWN.map((own) => new RegExp(own, 'u').test(text)); return latin === other ? '' : latin ? 'Latin' : 'other'; };

/** Takes the ink off the page, all of it or only that of one reader, and puts it back. Shadows and outlines stay: they are part of what is behind the letters. An outline in the colour of the letters only makes them fatter, so it goes with them. */
const toggleInk = (page, off, reader = '') => page.evaluate((hide, only, own) => {
  if (!hide) { for (const el of document.querySelectorAll('[data-ink-off]')) { const old = el.getAttribute('data-ink-off'); if (old) el.setAttribute('style', old); else el.removeAttribute('style'); el.removeAttribute('data-ink-off'); } return; }
  const wordsOf = (el) => [...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data).join(' ');
  const mine = (text) => { const [latin, other] = own.map((one) => new RegExp(one, 'u').test(text)); return latin !== other && (only === 'Latin') === latin; };
  const list = [document.body, ...document.querySelectorAll('body *')].filter((el) => wordsOf(el).trim() && (!only || mine(wordsOf(el))));
  const looks = list.map((el) => { const { fill, stroke, webkitTextFillColor, webkitTextStrokeColor, backgroundClip } = getComputedStyle(el); const [inside, outline] = el instanceof SVGElement ? [fill, stroke] : [webkitTextFillColor, webkitTextStrokeColor]; return { fill: inside, fatter: outline === inside, clipped: backgroundClip === 'text' }; });
  list.forEach((el, i) => {
    el.setAttribute('data-ink-off', el.getAttribute('style') ?? '');
    const none = /^none$|^transparent$|^rgba\(.*, 0\)$/.test(looks[i].fill);
    const set = (key, value) => el.style.setProperty(key, value, 'important');
    if (el.closest('[data-decor]')) { set(el instanceof SVGElement ? 'fill' : '-webkit-text-fill-color', looks[i].fill); return; } // an ornament is part of the ground
    if (looks[i].clipped) set('background', 'none');
    const outlineToo = none || looks[i].fatter;
    if (el instanceof SVGElement) { if (!none) set('fill', 'transparent'); if (outlineToo) set('stroke', 'transparent'); } else { set('-webkit-text-fill-color', 'transparent'); set('text-decoration-color', 'transparent'); if (outlineToo) set('-webkit-text-stroke-color', 'transparent'); }
  });
}, off, reader, OWN);

/** Shows nothing but the texts with these numbers in data-solo, black on white, however they are turned or set. */
const soloInk = (page, numbers) => page.evaluate((only) => {
  document.getElementById('solo-ink')?.remove();
  if (!only) return;
  const style = Object.assign(document.createElement('style'), { id: 'solo-ink' });
  style.textContent = `html,html *,html *::before,html *::after{visibility:hidden!important;background:none!important;box-shadow:none!important;border-color:transparent!important;text-shadow:none!important;opacity:1!important;mask:none!important;clip-path:none!important;mix-blend-mode:normal!important}
    ${only.map((number) => `html [data-solo="${number}"][data-solo]`).join()}{visibility:visible!important;-webkit-text-fill-color:#000!important;-webkit-text-stroke:0!important;fill:#000!important;stroke:none!important;text-decoration-color:transparent!important}`;
  document.head.append(style);
}, numbers);

/** The pictures of a board that everything here is read from. `lines` come from readText. With `twice` a piece in two scripts is also taken as somebody sees it who reads only one of them. */
export async function inkPictures(page, board, detail, lines, twice = false) {
  const clip = { x: board.x, y: board.y, width: board.width, height: board.height, scale: 1 };
  const beyond = !await page.shows(clip);
  const look = async (looks) => {
    const take = async () => Buffer.from((await page.call('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, captureBeyondViewport: beyond, clip }, 60_000)).data, 'base64');
    const png = await takePicture(take, { width: board.width * detail, height: board.height * detail, kind: 'rough', looks });
    return { ...decodePng(png), png };
  };
  const full = await look(4);
  await toggleInk(page, true);
  const bare = await look();
  await toggleInk(page, false);
  const readers = [];
  const has = (reader) => lines.some(({ text }) => readerOf(text) === reader);
  if (twice && has('Latin') && has('other')) for (const [reader, hidden] of [['other', 'Latin'], ['Latin', 'other']]) {
    await toggleInk(page, true, hidden);
    readers.push({ reader, png: (await look()).png, words: lines.map(({ text }) => text.trim()).filter((text) => readerOf(text) !== hidden) });
    await toggleInk(page, false);
  }
  // Lines that a canvas could not draw are photographed alone. The box of a turned line reaches over its neighbours, so
  // lines whose boxes meet never share a photograph.
  const apart = (a, b) => a.x > b.x + b.width || b.x > a.x + a.width || a.y > b.y + b.height || b.y > a.y + a.height;
  const groups = [];
  for (const line of lines) if (!line.mask && !line.outline) {
    const free = groups.length < 12 ? groups.find((group) => group.every((other) => other.solo === line.solo || apart(other.box, line.box))) : groups.at(-1);
    if (free) free.push(line); else groups.push([line]);
  }
  for (const group of groups) {
    await soloInk(page, [...new Set(group.map(({ solo }) => solo))]);
    // One line on an empty board is next to nothing. Only when no line is in the picture, something may be wrong with it.
    const alone = (solo) => group.map((line) => maskFrom({ solo, detail }, line));
    let masks = alone(await look(1));
    if (!masks.some(Boolean)) masks = alone(await look(2));
    group.forEach((line, i) => { line.alone = masks[i]; });
  }
  if (groups.length) await soloInk(page, null);
  return { full, bare, detail, readers };
}

const at = ({ width, channels, data }, x, y) => { const i = (y * width + x) * channels; return { r: data[i] / 255, g: data[i + 1] / 255, b: data[i + 2] / 255, a: 1 }; };
/** Is there ink in this pixel? */
const differs = ({ full, bare }, x, y) => { if (x < 0 || y < 0 || x >= full.width || y >= full.height) return false; const [i, j] = [(y * full.width + x) * full.channels, (y * bare.width + x) * bare.channels]; return Math.abs(full.data[i] - bare.data[j]) + Math.abs(full.data[i + 1] - bare.data[j + 1]) + Math.abs(full.data[i + 2] - bare.data[j + 2]) > 14; };

/** The bitmap of a line that a canvas cannot draw (turned, on a curve, with table figures), read from its photograph. */
function maskFrom({ solo, detail }, line) {
  const [x, y] = [Math.max(0, Math.floor(line.box.x * detail) - 1), Math.max(0, Math.floor(line.box.y * detail))];
  const [w, h] = [Math.min(solo.width - x, Math.ceil(line.box.width * detail) + 2), Math.min(solo.height - y, Math.ceil(line.box.height * detail))];
  if (!(w > 0 && h > 0)) return null;
  const dark = (i) => 255 - solo.data[((y + Math.floor(i / w)) * solo.width + x + (i % w)) * solo.channels];
  let most = 0;
  for (let i = 0; i < w * h; i += 1) most = Math.max(most, dark(i));
  if (most < 40) return null;
  const bits = new Uint8Array(Math.ceil((w * h) / 8));
  let [left, right, top, bottom] = [w, 0, h, 0];
  for (let i = 0; i < w * h; i += 1) if (dark(i) > most / 2) {
    bits[i >> 3] |= 1 << (i & 7);
    left = Math.min(left, i % w); right = Math.max(right, (i % w) + 1); top = Math.min(top, Math.floor(i / w)); bottom = Math.max(bottom, Math.floor(i / w) + 1);
  }
  return { x, y, w, h, bits, solid: most / 255, box: { x: (x + left) / detail, y: (y + top) / detail, width: (right - left) / detail, height: (bottom - top) / detail } };
}

const inked = ({ w, bits }, column, row) => { const i = row * w + column; return !!(bits[i >> 3] & (1 << (i & 7))); };

/** How far the ink of a bitmap reaches from a point, all in its own pixels. The corners of a box lie farther out than the letters in it. */
export function farthest(mask, x, y) {
  let far = 0;
  for (let row = 0; row < mask.h; row += 1) for (let column = 0; column < mask.w; column += 1) if (inked(mask, column, row)) far = Math.max(far, Math.hypot(mask.x + column + 0.5 - x, mask.y + row + 0.5 - y));
  return far;
}

/**
 * The smallest distance between the ink of two lines of which `above` stands over `below`, in the pixels of their bitmaps;
 * `most` when it is not smaller than that. What faces the other line is all that counts: in every column the lowest ink of the
 * upper line and the highest of the lower one.
 */
export function inkDistance(above, below, most) {
  const facing = (mask, fromBelow) => Array.from({ length: mask.w }, (_, column) => {
    for (let i = 0; i < mask.h; i += 1) { const row = fromBelow ? mask.h - 1 - i : i; if (inked(mask, column, row)) return mask.y + row; }
    return null;
  });
  const [lowest, highest] = [facing(above, true), facing(below, false)];
  let best = most;
  lowest.forEach((foot, column) => {
    if (foot === null) return;
    const x = above.x + column - below.x; // the same column in the lower line
    for (let other = Math.max(0, Math.ceil(x - best)); other <= Math.min(below.w - 1, x + best); other += 1) {
      const head = highest[other];
      // Two pixels next to each other are 1 apart, and nothing lies between them.
      if (head !== null) best = Math.min(best, Math.hypot(Math.max(0, Math.abs(other - x) - 1), Math.max(0, head - foot - 1)));
    }
  });
  return best;
}

const quantile = (sorted, share) => sorted[Math.floor(sorted.length * share)];

/** Without any bitmap: what was painted inside the box of the line, as letters that are only an outline need it. */
function fromPictures(pictures, { box }) {
  const { full, bare, detail } = pictures;
  const found = [];
  const reach = [Infinity, Infinity, -Infinity, -Infinity];
  for (let y = Math.max(0, Math.floor(box.y * detail)); y < Math.min(full.height, Math.ceil((box.y + box.height) * detail)); y += 1) {
    for (let x = Math.max(0, Math.floor(box.x * detail)); x < Math.min(full.width, Math.ceil((box.x + box.width) * detail)); x += 1) {
      if (!differs(pictures, x, y)) continue;
      found.push(contrast(at(full, x, y), at(bare, x, y)));
      [reach[0], reach[1], reach[2], reach[3]] = [Math.min(reach[0], x), Math.min(reach[1], y), Math.max(reach[2], x + 1), Math.max(reach[3], y + 1)];
    }
  }
  // Edges are blends, so only the full tones count.
  return { drawn: found.length ? { x: reach[0] / detail, y: reach[1] / detail, width: (reach[2] - reach[0]) / detail, height: (reach[3] - reach[1]) / detail } : null, visible: found.length ? 1 : 0, contrast: found.length ? quantile(found.sort((a, b) => a - b), 0.6) : null, lost: '' };
}

/** How different two colours are, in the channel where they differ most. */
const near = (a, b) => Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b));

/** Every inked pixel of a line with the colour behind it. */
function spotsOf(bare, { x, y, w, h, bits }) {
  const spots = [];
  for (let i = 0; i < w * h; i += 1) {
    const [px, py] = [x + (i % w), y + Math.floor(i / w)];
    if (bits[i >> 3] & (1 << (i & 7)) && px >= 0 && py >= 0 && px < bare.width && py < bare.height) spots.push({ x: px, y: py, ground: at(bare, px, py) });
  }
  return spots;
}

/** The colour most of these spots stand on. */
function field(spots) {
  const bins = new Map();
  for (const { ground } of spots) { const key = [ground.r, ground.g, ground.b].map((value) => Math.round(value * 12)).join(); const bin = bins.get(key) ?? { n: 0, ground }; bin.n += 1; bins.set(key, bin); }
  return [...bins.values()].sort((a, b) => b.n - a.n)[0]?.ground;
}

/**
 * The share of a line that slips from one flat colour into another, or 0. A photo and a gradient have no flat colours, a
 * ruled ground has only thin lines of the second one, and a marker stroke or a label ends with the line: none of them counts.
 */
function slips({ bare }, { x, y, w, h }, spots, size) {
  const inside = (px, py) => px >= 0 && py >= 0 && px < bare.width && py < bare.height;
  const main = field(spots);
  if (!main) return 0;
  const rest = spots.filter(({ ground }) => near(ground, main) > 0.08);
  const other = field(rest);
  if (!other || near(main, other) < 0.2) return 0;
  const over_ = rest.filter(({ ground }) => near(ground, other) <= 0.08);
  if (rest.length - over_.length > spots.length * 0.06) return 0;
  const [far, across] = [Math.round(size * 0.6), Array.from({ length: 60 }, (_, i) => x + Math.round((w * (i + 0.5)) / 60))];
  const goesOn = [y - far, y + h + far].some((py) => across.filter((px) => inside(px, py) && near(at(bare, px, py), other) <= 0.08).length > 1);
  if (!goesOn) return 0;
  const step = Math.max(2, Math.round(size * 0.12));
  const wide = over_.filter((spot) => [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => [spot.x + dx * step, spot.y + dy * step])).filter(([px, py]) => inside(px, py) && near(at(bare, px, py), other) <= 0.08).length > 3);
  const share = wide.length / spots.length;
  return Math.min(share, 1 - share);
}

/**
 * Where a line that is not turned almost touches the edge of the flat colour it stands on: { side, gap } in pixels, or null.
 * Almost is less than a sixth of the type size; words that touch the edge are taken for a decision. An edge counts when it
 * runs along most of that side and the other colour goes on behind it, so a thin rule is none.
 */
function almostOut({ bare }, spots, size) {
  const main = field(spots);
  if (!main || spots.filter(({ ground }) => near(ground, main) <= 0.08).length < spots.length * 0.95) return null;
  const [left, right, top, bottom] = spots.reduce(([a, b, c, d], { x, y }) => [Math.min(a, x), Math.max(b, x), Math.min(c, y), Math.max(d, y)], [Infinity, -Infinity, Infinity, -Infinity]);
  const other = (x, y) => x >= 0 && y >= 0 && x < bare.width && y < bare.height && near(at(bare, x, y), main) > 0.2;
  const [reach, behind, steps] = [Math.ceil(size / 6), Math.round(size * 0.3), 24];
  const sides = { left: [left, top, -1, 0, bottom - top], right: [right, top, 1, 0, bottom - top], top: [left, top, 0, -1, right - left], bottom: [left, bottom, 0, 1, right - left] };
  const found = Object.entries(sides).map(([side, [x, y, dx, dy, long]]) => {
    const gaps = Array.from({ length: steps }, (_, i) => {
      const along = Math.round((long * (i + 0.5)) / steps);
      const [px, py] = dx ? [x, y + along] : [x + along, y];
      for (let far = 1; far <= reach; far += 1) if (other(px + dx * far, py + dy * far) && other(px + dx * (far + behind), py + dy * (far + behind))) return far - 1;
      return null;
    }).filter((gap) => gap !== null).sort((a, b) => a - b);
    return gaps.length < steps * 0.6 ? null : { side, gap: gaps[gaps.length >> 1] };
  }).filter((one) => one && one.gap > Math.max(1, size * 0.02));
  return found.sort((a, b) => a.gap - b.gap)[0] ?? null;
}

/**
 * What can be seen of one line: { visible: share of its ink, contrast: at its weakest place, spot: where that is, lost: the
 * letters nobody can make out, veiled: true when a see-through layer lies above it, slips: the share that stands on another
 * colour than the rest, tight: where it almost touches the edge of its colour field, drawn: where its ink is, when no canvas
 * could tell }.
 */
export function seeInk(pictures, line) {
  const { full, bare, detail } = pictures;
  const own = line.alone;
  const mask = own ?? line.mask;
  if (!mask || line.outline) return fromPictures(pictures, line);
  const { x, y, w, h, bits, solid } = mask;
  const ink = line.colour && parseColor(line.colour);
  const meantAt = (behind) => over({ ...ink, a: ink.a * line.see }, behind);
  // Letters with an outline of another colour stand on that outline, so white on white can be right.
  const ring = ink && line.ring && parseColor(line.ring.colour);
  const arrives = !ring ? (px, py) => differs(pictures, px, py) : (px, py) => {
    if (px < 0 || py < 0 || px >= full.width || py >= full.height) return false;
    const [real, meant] = [at(full, px, py), meantAt(at(bare, px, py))];
    return Math.max(Math.abs(real.r - meant.r), Math.abs(real.g - meant.g), Math.abs(real.b - meant.b)) < 0.1;
  };
  const letters = line.cells.map(([text, left, right, top, bottom]) => ({ text, x: (left + right) / 2, y: (top + bottom) / 2, left, right, all: 0, seen: 0, ratios: [], spots: [], strength: new Uint32Array(41) }));
  const nearest = (px, py) => letters.reduce((best, letter) => { const far = line.upright ? Math.max(letter.left - px, px - letter.right, 0) : Math.hypot(letter.x - px, letter.y - py); return far < best.far ? { far, letter } : best; }, { far: Infinity, letter: letters[0] }).letter;
  const columns = line.upright ? Array.from({ length: w }, (_, i) => nearest((x + i + 0.5) / detail, 0)) : null;
  let [all, seen] = [0, 0];
  for (let i = 0; i < w * h; i += 1) {
    if (!(bits[i >> 3] & (1 << (i & 7)))) continue;
    const [px, py] = [x + (i % w), y + Math.floor(i / w)];
    const letter = columns?.[i % w] ?? nearest((px + 0.5) / detail, (py + 0.5) / detail);
    const here = arrives(px, py);
    all += 1;
    letter.all += 1;
    if (here || arrives(px - 1, py) || arrives(px + 1, py) || arrives(px, py - 1) || arrives(px, py + 1)) { seen += 1; letter.seen += 1; }
    if (px < 0 || py < 0 || px >= full.width || py >= full.height) continue;
    const behind = at(bare, px, py);
    if (ink) {
      const meant = meantAt(behind);
      letter.ratios.push(Math.max(contrast(meant, behind), ring ? contrast(meant, ring) : 0));
      letter.spots.push(i);
      // How much of the wanted colour arrives? 1 when nothing lies above the words.
      const real = at(full, px, py);
      const way = [meant.r - behind.r, meant.g - behind.g, meant.b - behind.b];
      const long = way[0] ** 2 + way[1] ** 2 + way[2] ** 2;
      if (long > 0.01) letter.strength[Math.max(0, Math.min(40, Math.round((40 * ((real.r - behind.r) * way[0] + (real.g - behind.g) * way[1] + (real.b - behind.b) * way[2])) / long / solid)))] += 1;
    } else if (here) letter.ratios.push(contrast(at(full, px, py), behind));
  }
  // The strongest tenth of a letter is its solid core. Small letters have few pixels, so they borrow from their neighbours.
  const core = (counts) => { let rest = counts.reduce((sum, n) => sum + n, 0) * 0.1; if (!rest) return 1; for (let i = 40; i >= 0; i -= 1) { rest -= counts[i]; if (rest <= 0) return i / 40; } return 0; };
  let veiled = false;
  letters.forEach((letter, i) => {
    const around = letter.all >= 60 ? [letter] : letters.slice(Math.max(0, i - 1), i + 2);
    const through = core(letter.strength.map((_, bin) => around.reduce((sum, one) => sum + one.strength[bin], 0)));
    if (through >= 0.9) return;
    veiled = true;
    letter.ratios = letter.spots.map((spot) => {
      const behind = at(bare, x + (spot % w), y + Math.floor(spot / w));
      const meant = meantAt(behind);
      return contrast({ r: behind.r + through * (meant.r - behind.r), g: behind.g + through * (meant.g - behind.g), b: behind.b + through * (meant.b - behind.b), a: 1 }, behind);
    });
  });
  for (const letter of letters) letter.ratios.sort((a, b) => a - b);
  const ratios = letters.flatMap((letter) => letter.ratios).sort((a, b) => a - b);
  // A line is as good as its weakest letter: one hidden digit changes a price. Dots and commas are too small to tell, and
  // when most of the line is lost, its contrast says more than a list of letters.
  const told = letters.filter((letter) => letter.text.trim() && letter.all > 12);
  const lost = told.filter((letter) => letter.seen < letter.all * 0.6 || quantile(letter.ratios, 0.5) < 1.4);
  const names = lost.length > told.length / 2 ? '' : letters.map((letter) => (lost.includes(letter) ? letter.text : ' ')).join('').trim().replace(/\s+/g, ' … ');
  const weakest = told.reduce((best, letter) => (!best || quantile(letter.ratios, 0.5) < quantile(best.ratios, 0.5) ? letter : best), null);
  const spots = spotsOf(bare, mask);
  // Otherwise the weakest twentieth counts, not the average: a word that is lost on one side of a photo is lost.
  return { drawn: own?.box, visible: all ? seen / all : 1, contrast: ratios.length ? quantile(ratios, 0.05) : null, spot: weakest && { x: weakest.x, y: weakest.y }, veiled, lost: names, slips: slips(pictures, mask, spots, line.size * detail), tight: line.upright ? almostOut(pictures, spots, line.size * detail) : null };
}
