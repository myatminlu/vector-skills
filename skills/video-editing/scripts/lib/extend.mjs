/**
 * Continues a plain wall or table where a recording does not reach the edge of the frame. What is added is one still picture
 * for a take: the colour of the outermost lines goes on, a gradient runs out softly, and the structure of the wall or the
 * wood goes on as in a mirror. It lies over the recording and fades out inside it, so no seam shows and a hand that crosses
 * the edge ends softly. Made only from the recording itself: nothing is invented.
 *
 *   const plate = await continued(film, item, { folder: '.cache', workable, table });
 *   → { file: 'plate-….mkv', key, grain: 1.4, notes: ['something crosses the upper edge …'] }, null when nothing has to be
 *     continued. grain = how strongly the noise of the camera moves there, in levels: picture.mjs lets it go on moving
 */
import fs from 'node:fs';
import path from 'node:path';

import { UserError } from './browser.mjs';
import { boxOf, digest, windowOf, writeHalf } from './edit.mjs';
import { ffmpeg } from './media.mjs';
import { stretchGraph } from './picture.mjs';

const RIM = 10; // the outermost lines of a recording are often lighter or darker: the edge filter of the camera
const DEEP = 220; // so many lines beside the edge are looked at
const OTHER = [32, 14, 14]; // levels of difference from the wall in light and colour: more than grain, a crack or the lines of wood
const MOST_LIGHT = 4; // levels by which the light at the edge may change under one still picture
const LOOKS = 16; // so often a recording is looked at, evenly over its length

const middleOf = (list) => list.sort((a, b) => a - b)[list.length >> 1];

/** Softens a row of numbers over about `reach` places to both sides: three running means, close to a bell curve. */
function softened(row, reach) {
  const n = row.length;
  let from = row;
  for (let round = 0; round < 3; round += 1) {
    const to = new Float64Array(n);
    const half = Math.max(1, Math.round(reach * 0.6));
    let sum = 0;
    const at = (i) => from[Math.min(n - 1, Math.max(0, i))];
    for (let i = -half; i <= half; i += 1) sum += at(i);
    for (let i = 0; i < n; i += 1) { to[i] = sum / (2 * half + 1); sum += at(i + half + 1) - at(i - half); }
    from = to;
  }
  return from;
}

/**
 * Moments at which the edge of a take is looked at: evenly over the recording, as far as the film shows it in this place.
 * They do not hang on the exact cuts, so that a piece that becomes a little shorter does not draw everything again.
 */
function momentsOf(film, items) {
  const [{ media, kind, from }] = items;
  if (kind !== 'film') return [from];
  const last = media.duration - 0.15;
  const parts = items.map((item) => [item.from, item.from + film.time(item.frames) * item.speed]);
  const step = Math.max(0.5, media.duration / LOOKS);
  const even = Array.from({ length: Math.ceil(media.duration / step) }, (_, i) => (i + 0.5) * step).filter((at) => parts.some(([a, b]) => at >= a && at <= b));
  const found = even.length > 2 ? even : [...even, ...parts.slice(0, 5).flatMap(([a, b]) => [0.1, 0.5, 0.9].map((share) => a + (b - a) * share))];
  return [...new Set(found.map((at) => Number(Math.max(0, Math.min(at, last)).toFixed(2))))].sort((a, b) => a - b);
}

/** The visible part of a recording as it will look in the film: a picture for each moment, as bytes in planes of Y, U and V. */
async function pictures(film, item, moments, wide, high, view, { workable, table }) {
  const { video } = item.media;
  const zoom = view.size / Math.max(wide / video.width, high / video.height);
  const focus = [view.x + view.width / 2, view.y + view.height / 2];
  const found = [];
  for (const at of moments) {
    const bare = { ...item, kind: item.kind === 'film' ? 'freeze' : item.kind, from: at, start: 0, frames: 1, fit: 'fill', zoom: [zoom, zoom], focus: [focus, focus], join: {} };
    const { args } = stretchGraph({ ...film, pieces: [bare], over: [], fade: [0, 0] }, { from: 0, to: 1 }, { width: wide, height: high, draw: 'yuv420p', workable, table });
    const parts = [];
    await ffmpeg(['-v', 'error', ...args, '-f', 'rawvideo', '-pix_fmt', 'yuv444p', '-'], { onData: (part) => parts.push(part) });
    const bytes = Buffer.concat(parts);
    if (bytes.length === wide * high * 3) found.push(bytes);
  }
  return found;
}

/**
 * One edge, seen from outside: line 0 is the outermost, `along` runs along the edge, at(line, i) = place in a plane of `size`.
 * Returns colour(line, i, channel) for lines inside (from 0) and outside (below 0), soft = lines over which it fades into the
 * recording, and what is not plain there: things = [[from, to], …] in shares of the edge, moving, light.
 */
function edgeModel(shots, { along, deep, at, rim, size }) {
  const lines = Math.min(DEEP, deep - rim);
  const still = new Float64Array(lines * along * 3); // the middle value of all moments: what passes by is not in it
  const values = shots.map(() => 0);
  for (let d = 0; d < lines; d += 1) for (let i = 0; i < along; i += 1) for (let c = 0; c < 3; c += 1) {
    const place = at(d + rim, i) + c * size;
    shots.forEach((shot, k) => { values[k] = shot[place]; });
    still[(d * along + i) * 3 + c] = shots.length > 1 ? middleOf([...values]) : values[0];
  }
  const seen = (d, i, c) => still[(d * along + i) * 3 + c];
  const channel = (make) => [0, 1, 2].map((c) => Float64Array.from({ length: along }, (_, i) => make(i, c)));

  // How far does the wall go before something else fills it? Lines of wood and cracks belong to it. What stands in front of
  // it in some places, a leaf or a head, is bridged from both sides.
  const near = channel((i, c) => { let sum = 0; for (let d = 0; d < 12; d += 1) sum += seen(Math.min(d, lines - 1), i, c); return sum / 12; }).map((row) => softened(row, 6));
  const wall = new Float64Array(lines * along * 3);
  const thing = new Uint8Array((lines + 1) * along);
  for (let d = 0; d < lines; d += 1) for (let i = 0; i < along; i += 1) thing[d * along + i] = Number([0, 1, 2].some((c) => Math.abs(seen(d, i, c) - near[c][i]) > OTHER[c]));
  let used = 0;
  for (; used < lines; used += 1) {
    // A little wider than the thing itself: its rim is half wall, half leaf.
    const other = new Uint8Array(along);
    for (let i = 0; i < along; i += 1) if ([0, 2, 4, 6].some((more) => thing[Math.min(lines, used + more) * along + i] || (used >= more && thing[(used - more) * along + i]))) other.fill(1, Math.max(0, i - 6), i + 7);
    const many = other.reduce((sum, value) => sum + value, 0);
    if (many > along * 0.4 && used >= 12) break;
    for (let i = 0; i < along; i += 1) {
      let [a, b] = [i, i];
      while (other[a] && a > 0) a -= 1;
      while (other[b] && b < along - 1) b += 1;
      if (other[a]) a = b;
      if (other[b]) b = a;
      const share = b > a ? (i - a) / (b - a) : 0;
      for (let c = 0; c < 3; c += 1) {
        const from = (row) => (other[a] ? near[c][i] : row(a) - near[c][a] + (row(b) - near[c][b] - row(a) + near[c][a]) * share + near[c][i]);
        wall[(used * along + i) * 3 + c] = from((k) => seen(used, k, c));
      }
    }
  }

  // Colour at the edge and its slope for every place along it. The slope is smoothed strongly: it is the light, not the grain.
  const centre = (used - 1) / 2;
  const spread = ((used - 1) * used * (used + 1)) / 12;
  const [mean, slope] = [channel((i, c) => { let sum = 0; for (let d = 0; d < used; d += 1) sum += wall[(d * along + i) * 3 + c]; return sum / used; }),
    channel((i, c) => { let sum = 0; for (let d = 0; d < used; d += 1) sum += (d - centre) * wall[(d * along + i) * 3 + c]; return (sum / spread) * Math.min(1, used / 60) ** 2; }).map((row) => softened(row, 80))];
  const base = mean.map((row, c) => softened(row.map((value, i) => value - slope[c][i] * centre), 5));
  const soft = Math.min(60, used);
  const run = 60;
  const colour = (line, i, c) => {
    const d = line - rim;
    if (d >= 0) return seen(Math.min(d, lines - 1), i, c);
    const away = -d - 1;
    const turn = away % (2 * used);
    const back = turn < used ? turn : 2 * used - 1 - turn;
    const detail = wall[(back * along + i) * 3 + c] - base[c][i] - slope[c][i] * back;
    return base[c][i] - slope[c][i] * run * (1 - Math.exp(-(away + 1) / run)) + Math.max(-OTHER[c], Math.min(OTHER[c], detail)) * Math.min(1, used / 24);
  };

  // What crosses the edge would be drawn out into a streak; what moves there ends in the wall.
  const smooth = near.map((row) => softened(row, along / 14));
  const things = [];
  for (let i = 0; i < along; i += 1) if ([0, 1, 2].some((c) => Math.abs(near[c][i] - smooth[c][i]) > OTHER[c] / 2)) { if (things.length && i / along - things.at(-1)[1] < 0.03) things.at(-1)[1] = i / along; else things.push([i / along, i / along]); }
  const outer = Math.min(24, lines);
  const [busy, levels, noise] = [[], [], []];
  for (const shot of shots) {
    let [moved, sum, squares, count] = [0, 0, 0, 0];
    for (let d = 0; d < outer; d += 1) for (let i = 0; i < along; i += 2) { const off = shot[at(d + rim, i)] - seen(d, i, 0); if (Math.abs(off) > OTHER[0]) moved += 1; else { sum += off; squares += off * off; } count += 1; }
    busy.push(moved / count);
    levels.push(sum / count);
    // What is left without the light of this moment, and without the rounding of both pictures.
    noise.push(Math.sqrt(Math.max(0, squares / count - (sum / count) ** 2 - 1 / 6)));
  }
  return { colour, soft: soft + rim, things: things.filter(([from, to]) => to - from > 0.004), moving: Math.max(...busy) > 0.01, light: Math.max(...levels) - Math.min(...levels), grain: shots.length > 2 ? middleOf(noise) : 0 };
}

const running = new Map(); // pieces of one take need the same plate and are drawn side by side

/** The plate of an item. All pieces of a take that stand alike share one, so that the wall does not change at a cut. */
export function continued(film, item, options) {
  if (item.fit !== 'extend' || !item.media?.video) return null;
  const place = (other) => { const [w, h] = boxOf(other, film.width, film.height); return JSON.stringify([other.media.file, other.kind, other.color, w, h, windowOf(other, w, h)]); };
  const own = place(item);
  return plateOf(film, [...film.pieces, ...film.over].filter((other) => other.fit === 'extend' && other.media?.video && place(other) === own), options);
}

async function plateOf(film, items, options) {
  const [item] = items;
  const [w, h] = boxOf(item, film.width, film.height);
  const view = windowOf(item, w, h);
  if (view.across > 0.999 && view.down > 0.999) return null;
  const moments = momentsOf(film, items);
  const key = digest('plate 6', item.media.file, item.media.stamp, item.kind, moments, film.fps.num, film.fps.den, w, h, view, item.color, item.art?.key ?? '');
  const [file, note] = [path.join(options.folder, `plate-${key}.mkv`), path.join(options.folder, `plate-${key}.json`)];
  if (!running.has(key)) running.set(key, fs.existsSync(note) && fs.existsSync(file) ? null : draw(film, item, moments, { w, h, view, file, note, ...options }));
  await running.get(key);
  const { notes, light, grain } = JSON.parse(fs.readFileSync(note, 'utf8'));
  // The light changed between two pieces of the take: each of them gets its own wall.
  if (light > MOST_LIGHT && items.length > 1) return plateOf(film, items.filter((other) => other === item), options);
  return { file, key, grain, notes: light > MOST_LIGHT ? [...notes, `the light changes by ${light.toFixed(0)} levels at the edge of ${item.media.name}, and the continued part does not go along. Divide the piece where it changes`] : notes };
}

async function draw(film, item, moments, { w, h, view, file, note, folder, workable = (media) => media.file, table }) {
  const [left, top, wide, high] = view.pixels;
  const shots = await pictures(film, item, moments, wide, high, view, { workable, table });
  if (!shots.length) throw new UserError(`${item.media.name} gives no picture at ${moments.join(', ')} s, so its edge cannot be continued. Play it at that place.`);
  const rim = Math.max(3, Math.round(RIM * view.size));
  const ends = [
    { name: 'upper', open: top, along: wide, deep: high, at: (d, i) => d * wide + i, place: (d, i) => (top + d) * w + left + i },
    { name: 'lower', open: h - top - high, along: wide, deep: high, at: (d, i) => (high - 1 - d) * wide + i, place: (d, i) => (top + high - 1 - d) * w + left + i },
    { name: 'left', open: left, along: high, deep: wide, at: (d, i) => i * wide + d, place: (d, i) => (top + i) * w + left + d },
    { name: 'right', open: w - left - wide, along: high, deep: wide, at: (d, i) => i * wide + wide - 1 - d, place: (d, i) => (top + i) * w + left + wide - 1 - d },
  ].filter(({ open }) => open > 0);
  const plate = Buffer.alloc(w * h * 4); // Y, U, V and how opaque it is, the colours of the film without a detour through RGB
  let seed = 7;
  const dither = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const notes = [];
  let [light, grain] = [0, 0];
  for (const end of ends) {
    const model = edgeModel(shots, { ...end, rim, size: wide * high });
    for (let line = -end.open; line < model.soft; line += 1) {
      const share = line < rim ? 1 : 1 - (line - rim + 1) / (model.soft - rim + 1);
      const opaque = Math.round(255 * share * share * (3 - 2 * share));
      for (let i = 0; i < end.along; i += 1) {
        const place = end.place(line, i);
        for (let c = 0; c < 3; c += 1) plate[c * w * h + place] = Math.max(16, Math.min(c ? 240 : 235, Math.floor(model.colour(line, i, c) + dither())));
        plate[3 * w * h + place] = opaque;
      }
    }
    light = Math.max(light, model.light);
    grain = Math.max(grain, model.grain);
    const where = `the ${end.name} edge of ${item.media.name}`;
    if (model.things.length) notes.push(`something crosses ${where} at ${model.things.slice(0, 4).map(([a, b]) => `${Math.round((a + b) * 50)} %`).join(', ')} of the ${/upper|lower/.test(end.name) ? 'width' : 'height'}: look whether it ends well in the continued part. A tighter "keep", or another part of the take, avoids it`);
    if (model.moving) notes.push(`something moves across ${where}: it ends softly in the continued part. Look at it in the preview`);
  }
  const open = 1 - (wide * high) / (w * h);
  if (open > 0.6) notes.push(`${Math.round(open * 100)} % of the frame would be continued wall: a tighter "keep" shows more of the recording`);
  fs.mkdirSync(folder, { recursive: true });
  const half = `${file}.${process.pid}.part`;
  await writeHalf(['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'yuva444p', '-s', `${w}x${h}`, '-i', '-', '-frames:v', '1', '-c:v', 'ffv1', '-f', 'matroska'], half, { input: [plate] });
  fs.renameSync(half, file);
  fs.writeFileSync(note, JSON.stringify({ notes, light, grain: grain > 0.5 ? grain : 0 }));
}
