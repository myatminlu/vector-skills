/**
 * Pictures that show movement to someone who cannot watch it: frames in a row, poses on top of each other, and the timing as
 * a drawing. Used by render-motion.mjs and motion-check.mjs.
 *
 * A source is { args, fps, count, grid, squeezed }: args make ffmpeg read it, for example ['-framerate', '30', '-i', 'frames/%05d.png'].
 * grid is for films whose frames do not come evenly: the filter that lays them on even times, with a comma at its end.
 * squeezed: read from a compressed film, where also a picture that stands still changes a little.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { ffmpeg, rawFrames } from './media.mjs';
import { workFolder } from './scene.mjs';
import { drawSheets, escapeHtml } from './sheet.mjs';

const THUMB = [160, 90];

/** drawSheets takes a # in an address for its end, and folders are called "Client #3": it draws in a place of its own, then the pictures move. */
export async function sheetsInto(browser, { folder, ...options }) {
  const own = workFolder();
  const names = await drawSheets(browser, { ...options, folder: own });
  fs.mkdirSync(folder, { recursive: true });
  for (const name of names) fs.copyFileSync(path.join(own, name), path.join(folder, name));
  return names;
}

/**
 * How much of the picture changes from one frame to the next (0 = nothing, 255 = black to white everywhere), which frames are
 * empty ('flat' = one colour from edge to edge, 'clear' = nothing at all), and how far the last frame is from the first (seam).
 * hard: in how many of the 14,400 cells the seam is plain to see. Compression alone changes none by more than 20 steps, measured
 * down to a poor quality. still: does the picture stand? In a film that includes the breathing of the compression (measured: no cell
 * by more than 8 steps) and the whole pictures it sends now and then. area: the part of the picture in which something moves, as
 * shares of its width and height: [left, top, right, bottom].
 */
export async function measureChange(source) {
  const [w, h] = THUMB;
  const change = [];
  const peaks = [];
  const empty = [];
  let first = null;
  let before = null;
  let peak = 0;
  const box = [w, h, 0, 0];
  const plain = source.squeezed ? 20 : 6;
  const apart = (a, b) => {
    let sum = 0;
    peak = 0;
    for (let i = 0; i < a.length; i += 1) {
      const step = Math.abs(a[i] - b[i]);
      sum += step;
      if (step > peak) peak = step;
      if (step > plain) { const [x, y] = [(i >> 2) % w, Math.floor((i >> 2) / w)]; if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x >= box[2]) box[2] = x + 1; if (y >= box[3]) box[3] = y + 1; }
    }
    return (sum * 4) / 3 / a.length;
  };
  await rawFrames([...source.args, '-fps_mode', 'passthrough', '-vf', `${source.grid ?? ''}scale=${w}:${h}:flags=area,format=rgba`], w * h * 4, (bytes) => {
    const frame = Buffer.from(bytes);
    const low = [255, 255, 255, 255];
    const high = [0, 0, 0, 0];
    for (let i = 0; i < frame.length; i += 1) {
      const c = i & 3;
      if (frame[i] < low[c]) low[c] = frame[i];
      if (frame[i] > high[c]) high[c] = frame[i];
    }
    change.push(before ? apart(frame, before) : 0);
    peaks.push(peak);
    empty.push(high[3] === 0 ? 'clear' : high.every((value, c) => value - low[c] < 5) ? 'flat' : '');
    first ??= frame;
    before = frame;
  });
  const area = box[2] ? [box[0] / w, box[1] / h, box[2] / w, box[3] / h] : null;
  const hard = before ? Array.from({ length: w * h }, (_, i) => [0, 1, 2, 3].some((c) => Math.abs(before[i * 4 + c] - first[i * 4 + c]) > 20)).filter(Boolean).length : 0;
  const calm = change.map((value, i) => value <= STILL || (!!source.squeezed && value < 0.2 && peaks[i] <= 8));
  const still = calm.map((is, i) => is || (!!source.squeezed && change[i] < 1 && peaks[i] <= 20 && (calm[i - 1] ?? true) && (calm[i + 1] ?? true)));
  return { change, still, empty, seam: before ? apart(before, first) : 0, hard, area };
}

/**
 * What a film does that should stand still: the largest change of a single pixel from one frame to the next, from frame `from` on, in
 * steps of 255. At full size, because it happens at the edges and is gone in a small picture.
 */
export async function largestChange(source, { from, width, height, transparent = false }) {
  let [most, before] = [0, null];
  await rawFrames([...source.args, '-fps_mode', 'passthrough', '-vf', `${source.grid ?? ''}select=gte(n\\,${from}),format=rgba${transparent ? ',premultiply=inplace=1' : ''}`], width * height * 4, (frame) => {
    if (before && !frame.equals(before)) for (let i = 0; i < frame.length; i += 1) most = Math.max(most, Math.abs(frame[i] - before[i]));
    before = Buffer.from(frame);
  });
  return most;
}

/** Below this, two frames look the same: a 160th of the picture has hardly changed. */
export const STILL = 0.004;

/** The stretches in which something moves: [{ from, to }] in frames. Pauses shorter than `gap` frames do not count. */
export function movements(change, still, gap = 4) {
  const found = [];
  still.forEach((stands, i) => {
    if (stands) return;
    if (found.length && i - found.at(-1).to <= gap) found.at(-1).to = i;
    else found.push({ from: i - 1, to: i });
  });
  // Browsers draw some edges a shade differently now and then, also when nothing moves.
  return found.filter(({ from, to }) => to - from > 3 || Math.max(...change.slice(from + 1, to + 1)) > 0.02);
}

/** The beats of a part of a scene. The one that is running when it begins belongs to it, too. */
export const beatsIn = (beats, from, until) => beats.filter((beat, i) => beat.at < until && (beats[i + 1]?.at ?? Infinity) > from).map((beat) => ({ ...beat, at: Math.max(beat.at, from) }));

/** What the rows of the sheets are about: the beats of the scene, or where something moves when it has none. */
export function sectionsOf({ change, still, fps, beats = [], gap, zero = 0 }) {
  const last = change.length - 1;
  if (!beats.length) return movements(change, still, gap).map(({ from, to }, i) => ({ name: `movement ${i + 1}`, note: '', from, to }));
  const largest = Math.max(...change);
  return beats.flatMap(({ name, at, note }, i) => {
    const from = Math.min(last, Math.max(0, Math.round((at - zero) * fps) - 1));
    const until = i + 1 < beats.length ? Math.min(last, Math.round((beats[i + 1].at - zero) * fps)) : last;
    let to = until;
    while (to > from && still[to]) to -= 1;
    const tail = to - from <= 3 && Math.max(...change.slice(from + 1, to + 1)) < largest * 0.15; // the last movement creeps in here, nothing new
    return to > from && !tail ? [{ name, note, from, to }] : [];
  });
}

/**
 * Moments of a movement for whole rows of a sheet: as many as there is room for, or fewer when it is short. They lie closer where
 * more changes, or a sheet that shuts in 0.2 s falls between two pictures while a colour goes on fading for a second.
 */
function moments({ from, to }, change, columns) {
  const wanted = { 4: [7, 3], 6: [11, 5], 8: [7] }[columns];
  const count = wanted.find((some) => to - from + 1 >= some) ?? wanted.at(-1);
  const last = change.length - 1;
  while (to - from + 1 < count && (from > 0 || to < last)) { from = Math.max(0, from - 1); to = Math.min(last, to + 1); }
  if (to - from + 1 <= count) return spread(from, to, count);
  const steps = change.slice(from + 1, to + 1);
  const whole = steps.reduce((a, b) => a + b, 0) || 1;
  const way = [0]; // half time, half change; a cut may not swallow several pictures
  for (const step of steps) way.push(way.at(-1) + 0.5 / steps.length + Math.min((0.5 * step) / whole, 0.6 / (count - 1)));
  const found = [];
  for (let i = 0; i < count; i += 1) {
    const frame = from + way.findIndex((value) => value >= (way.at(-1) * i) / (count - 1) - 1e-9);
    found.push(Math.min(to - (count - 1 - i), Math.max(frame, (found.at(-1) ?? from - 1) + 1)));
  }
  return found;
}

const spread = (from, to, count) => [...new Set(Array.from({ length: count }, (_, i) => Math.round(from + ((to - from) * i) / Math.max(1, count - 1))))];

/**
 * Writes the frames with these numbers as small pictures and returns number → path. They are marked as sRGB: ffmpeg would write
 * the film's own curve into the PNG, and the browser that draws the sheet would then shift every colour. cut is a filter that
 * leaves a part of each, with a comma at its end.
 */
export async function pick(source, numbers, folder, width, cut = '') {
  const wanted = [...new Set(numbers)].sort((a, b) => a - b);
  fs.mkdirSync(folder, { recursive: true });
  await ffmpeg(['-v', 'error', '-y', ...source.args, '-fps_mode', 'passthrough', '-vf', `${source.grid ?? ''}select=${wanted.map((n) => `eq(n\\,${n})`).join('+')},${cut}scale=min(${width}\\,iw):-2:flags=area+accurate_rnd+full_chroma_int,format=rgba,setparams=color_trc=iec61966-2-1:color_primaries=bt709`, path.join(folder.replaceAll('%', '%%'), '%04d.png')]);
  return new Map(wanted.map((n, i) => [n, path.join(folder, `${String(i + 1).padStart(4, '0')}.png`)]));
}

/**
 * All poses in one picture: the last one full, and the earlier ones, the paler the older, wherever something was on its way.
 * A pixel that only goes from one colour to another, as in a fade, shows the last pose alone, unless nothing is left there.
 */
export async function onionSkin(files, target) {
  const { width, height } = pngSize(files[0]);
  const poses = await Promise.all(files.map(async (file) => (await ffmpeg(['-v', 'error', '-i', file, '-pix_fmt', 'rgba', '-f', 'rawvideo', '-'])).stdout));
  const [first, last] = [poses[0], poses.at(-1)];
  const apart = (a, b, i) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) + Math.abs(a[i + 3] - b[i + 3]);
  const colour = (pose, i) => ((pose[i] & 240) << 8) | ((pose[i + 1] & 240) << 4) | (pose[i + 2] & 240) | (pose[i + 3] >> 4);
  // Which colours belong to the thing that moves? Those that are often there only on the way, neither at the start nor at the end.
  const [passes, stays] = [new Uint32Array(65536), new Uint32Array(65536)];
  for (let i = 0; i < first.length; i += 4) {
    stays[colour(first, i)] += 1;
    stays[colour(last, i)] += 1;
    for (let k = 1; k < poses.length - 1; k += 1) if (apart(poses[k], first, i) > 40 && apart(poses[k], last, i) > 40) passes[colour(poses[k], i)] += 1;
  }
  // Counted together with the shades next to them: a compressed film has many yellows where one was drawn.
  const beside = [-1, 0, 1].flatMap((r) => [-1, 0, 1].flatMap((g) => [-1, 0, 1].map((b) => [r, g, b])));
  const around = (list, key) => beside.reduce((sum, [r, g, b]) => {
    const [red, green, blue] = [(key >> 12) + r, ((key >> 8) & 15) + g, ((key >> 4) & 15) + b];
    return Math.min(red, green, blue) < 0 || Math.max(red, green, blue) > 15 ? sum : sum + list[(red << 12) | (green << 8) | (blue << 4) | (key & 15)];
  }, 0);
  const thing = Float32Array.from(passes, (count, key) => { const all = count && around(passes, key); return all ? all / (all + around(stays, key) + 1) : 0; });
  const out = Buffer.from(last);
  for (let i = 0; i < out.length; i += 4) {
    const change = apart(first, last, i);
    let [walked, least] = [0, 1];
    for (let k = 0; k < poses.length; k += 1) {
      if (k) walked += apart(poses[k], poses[k - 1], i);
      least = Math.min(least, thing[colour(poses[k], i)]);
    }
    const end = colour(last, i);
    // The thing itself stands here at the end, or its soft edge, whose mixed colour is rare.
    if (walked < 24 || thing[end] > least + 0.05 || (change > 24 && stays[end] < out.length / 8000)) continue;
    const once = walked < change * 1.35; // one change and no way back
    const gone = last[i + 3] < 8; // a transparent film, and what was here has left
    let [most, shown, strength] = [0, null, 0];
    for (let k = 0; k < poses.length - 1; k += 1) {
      const [away, come] = [apart(poses[k], last, i), apart(poses[k], first, i)];
      const likely = thing[colour(poses[k], i)] > thing[end] + 0.1;
      const edge = come > 24 && come + away < change * 1.2; // a mixture of start and end: a soft edge that passes, not a pose
      if (away < 60 || !(gone || (once ? likely && come < 24 : !edge && (likely || come > 60)))) continue;
      const share = 0.35 + (0.65 * k) / (poses.length - 1);
      if (away * share >= most) [most, shown, strength] = [away * share, poses[k], share];
    }
    if (shown) for (let c = 0; c < 4; c += 1) out[i + c] = last[i + c] + (shown[i + c] - last[i + c]) * strength;
  }
  await ffmpeg(['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-i', '-', '-frames:v', '1', '-update', '1', target], { input: out });
  return target;
}

/** Width and height from the head of a PNG. */
export function pngSize(file) {
  const head = Buffer.alloc(24);
  const handle = fs.openSync(file, 'r');
  fs.readSync(handle, head, 0, 24, 0);
  fs.closeSync(handle);
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
}

/** When only a small part of a picture moves: that part with room around it, as a filter with its size. Otherwise null. */
function closeUp(area, width, height) {
  if (!area) return null;
  const side = (from, to, full) => { const [a, b] = [Math.max(0, from * full - 24), Math.min(full, to * full + 24)]; return [Math.floor(a), Math.ceil(b - a)]; };
  const [[x, w], [y, h]] = [side(area[0], area[2], width), side(area[1], area[3], height)];
  return w * h < width * height * 0.3 ? { cut: `crop=${w}:${h}:${x}:${y}:exact=1,`, width: w, height: h } : null;
}

/** A row of four keeps wide pictures large enough to read; upright ones are narrow, so eight fit. */
const inRow = (width, height) => (width >= height * 1.2 ? 4 : width >= height * 0.9 ? 6 : 8);

/**
 * name-overview: up to 24 frames over the whole length. name-moves: for every section its moments and all of them in one
 * picture, chosen by change (from measureChange); when only a small part of the picture moves, just that part, larger (area, from measureChange). every: also
 * name-frames, each single frame. zero is the time of the first frame when this is only a part of a scene: then all numbers are
 * those of the whole scene. Returns the file names.
 */
export async function lookSheets(browser, { source, sections, change, beats = [], folder, name, width, height, area = null, clear = false, every = false, zero = 0 }) {
  const scratch = workFolder();
  const last = source.count - 1;
  const time = (n) => `${(zero + n / source.fps).toFixed(2)} s`;
  const beatAt = (n) => beats.findLast(({ at }) => at <= zero + n / source.fps + 0.0005)?.name;
  const columns = inRow(width, height);
  const overview = spread(0, last, Math.min(source.count, columns * (columns === 4 ? 6 : 3)));
  const close = closeUp(area, width, height);
  const across = close ? inRow(close.width, close.height) : columns;
  const rows = sections.map((section) => ({ ...section, numbers: moments(section, change, across) }));
  const inRows = rows.flatMap((row) => row.numbers);
  const pictures = await pick(source, [...overview, ...(close ? [] : inRows), ...(every ? Array.from({ length: Math.min(source.count, 480) }, (_, i) => i) : [])], scratch, Math.round(1600 / columns));
  const parts = close && inRows.length ? await pick(source, inRows, path.join(scratch, 'close'), Math.round(1600 / across), close.cut) : pictures;
  const cell = (n, from = pictures) => ({ image: from.get(n), badge: n + Math.round(zero * source.fps), text: time(n) });
  const names = await sheetsInto(browser, { folder, name: `${name}-overview`, title: `${name} · ${zero ? `${time(0)} to` : 'the whole length ·'} ${zero ? `${time(source.count)} · ${source.count} frames` : `${source.count} frames, ${time(source.count)}`}`, columns, clear, cells: overview.map((n) => ({ ...cell(n), note: beatAt(n) })) });
  const cells = [];
  for (const [i, { name: section, note, numbers }] of rows.entries()) {
    const all = await onionSkin(numbers.map((n) => parts.get(n)), path.join(scratch, `all-${i}.png`));
    cells.push(...numbers.map((n, k) => ({ ...cell(n, parts), note: k ? '' : [section, note].filter(Boolean).join(' · ') })));
    cells.push({ image: all, badge: 'all', text: 'poses in one, the last one full' });
    while (cells.length % across) cells.push(cell(numbers.at(-1), parts)); // only a film of a few frames comes to this
  }
  names.push(...await sheetsInto(browser, { folder, name: `${name}-moves`, title: `${name} · each movement from its start to its end, and all poses in one picture${close ? ' · only the part that moves' : ''}`, columns: across, rows: across === 8 ? 4 : 6, clear, cells }));
  if (every) names.push(...await sheetsInto(browser, { folder, name: `${name}-frames`, title: `${name} · every frame`, columns: columns === 4 ? 6 : 10, rows: 8, clear, cells: Array.from({ length: Math.min(source.count, 480) }, (_, n) => cell(n)) }));
  return names;
}

const PIECE = [256, 144]; // shown at 200 % in a row of three

/** Where a see-through picture has its softest edges: left and top of the piece with the most pixels that are neither solid nor empty. */
async function softest(image) {
  const { width, height } = pngSize(image);
  const [across, down, w, h] = [width, height, ...PIECE].map((side) => Math.ceil(side / 16));
  const { stdout } = await ffmpeg(['-v', 'error', '-i', image, '-vf', `format=rgba,alphaextract,lut=y='if(between(val,16,239),255,0)',scale=${across}:${down}:flags=area,format=gray`, '-f', 'rawvideo', '-']);
  let [most, place] = [-1, [0, 0]];
  for (let y = 0; y <= Math.max(0, down - h); y += 1) for (let x = 0; x <= Math.max(0, across - w); x += 1) {
    let sum = 0;
    for (let row = y; row < Math.min(down, y + h); row += 1) for (let i = x; i < Math.min(across, x + w); i += 1) sum += stdout[row * across + i];
    if (sum > most) [most, place] = [sum, [x * 16, y * 16]];
  }
  return place;
}

/**
 * name-grounds: a transparent picture on white, grey and black, because nobody knows on what it will lie. Below it the softest edges of the
 * frame in which most moves, at 200 % and read from the finished film (a source): a dark or light rim shows there. Also returns on which
 * ground how much is lost: the share of what is opaque and has a contrast below 2:1 to it.
 */
export async function groundsSheet(browser, { image, film, at, zero = 0, folder, name }) {
  const grounds = { white: 255, grey: 128, black: 0 };
  const { stdout } = await ffmpeg(['-v', 'error', '-i', image, '-vf', 'scale=480:-2:flags=area,format=rgba', '-f', 'rawvideo', '-']);
  const light = (value) => (value / 255 <= 0.04045 ? value / 3294.6 : ((value / 255 + 0.055) / 1.055) ** 2.4);
  const seen = [];
  for (let i = 0; i < stdout.length; i += 4) if (stdout[i + 3] > 200) seen.push(0.2126 * light(stdout[i]) + 0.7152 * light(stdout[i + 1]) + 0.0722 * light(stdout[i + 2]) + 0.05);
  const lost = Object.entries(grounds).map(([ground, value]) => [ground, seen.filter((one) => Math.max(one, light(value) + 0.05) / Math.min(one, light(value) + 0.05) < 2).length / (seen.length || 1)]);
  const scratch = workFolder();
  const whole = (await pick(film, [at], path.join(scratch, 'whole'), 1e5)).get(at);
  const [x, y] = await softest(whole);
  const piece = (await pick(film, [at], path.join(scratch, 'piece'), 1e5, `crop=min(${PIECE[0]}\\,iw):min(${PIECE[1]}\\,ih):${x}:${y}:exact=1,`)).get(at);
  const busy = 'repeating-linear-gradient(105deg,#e9e2d0 0 18px,#7d8f69 18px 44px,#31424f 44px 62px,#c08a5a 62px 94px)'; // light, dark and coloured, as a photo is
  const css = ['#fff', '#808080', '#000', '#fff', busy, '#000'].map((ground, i) => `figure:nth-child(${i + 1}) img{background:${ground}${i > 2 ? ';image-rendering:pixelated' : ''}}`).join('');
  const cells = [...lost.map(([ground]) => ({ image, badge: ground })), ...['white', 'busy', 'black'].map((ground) => ({ image: piece, badge: `${ground}, 200 %`, text: `${(zero + at / film.fps).toFixed(2)} s, the softest edges` }))];
  const [sheet] = await sheetsInto(browser, { folder, name: `${name}-grounds`, title: `${name} · on white, grey and black`, columns: 3, css, cells });
  return { sheet, lost };
}

/** Loudness over time as numbers from 0 to 1, `count` of them. */
export async function soundShape(file, seconds, count = 1200) {
  const { stdout } = await ffmpeg(['-v', 'error', '-i', file, '-t', String(seconds), '-map', '0:a:0', '-ac', '1', '-ar', '8000', '-f', 's16le', '-']);
  const border = (i) => Math.min(Math.round((i * seconds * 8000) / count), stdout.length / 2); // rounded each time, so it does not drift away from the cues
  return Array.from({ length: count }, (_, i) => {
    let peak = 0;
    for (let k = border(i); k < border(i + 1); k += 1) peak = Math.max(peak, Math.abs(stdout.readInt16LE(k * 2)));
    return peak / 32768;
  });
}

/** Finds the first of a few rows in which a word has room beside the ones before it, or -1. */
function rowsFor(count) {
  const ends = Array(count).fill(-Infinity);
  return (at, text) => {
    const row = ends.findIndex((end) => end <= at);
    if (row >= 0) ends[row] = at + text.length * 7.6 + 12;
    return row;
  };
}

/** Twelve crates that arrive one after the other are one row, not twelve, as if they had been moved with `each`. */
function together(moves) {
  const kind = ({ what, props, seconds, ease }) => JSON.stringify([what, props, seconds, ease]);
  const list = [];
  for (const row of moves) {
    const last = list.at(-1);
    if (last && kind(last) === kind(row) && row.start >= last.start && row.start <= last.start + last.spread + last.seconds) Object.assign(last, { count: last.count + row.count, spread: row.start + row.spread - last.start });
    else list.push({ ...row });
  }
  return list;
}

/**
 * name-timing: beats, every move as a bar, how much changes in each frame, and the sound, all on one line of time.
 * moves are the rows a scene made with assets/stage gives; any other page has none, and the drawing shows the rest.
 */
export async function timingSheet(browser, { folder, name, seconds, fps, beats = [], moves = [], cues = [], change, sound, loop, zero = 0 }) {
  const [width, left, right] = [1600, 430, 40];
  const x = (t) => Math.min(width - right, Math.max(left, left + ((t - zero) / seconds) * (width - left - right)));
  const step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 30, 60].find((s) => seconds / s <= 16) ?? 120;
  const parts = [];
  let y = 64;
  // Names stand where they have room. Without it the line alone says when.
  const said = (at, text, row, top, down, color) => (row < 0 ? '' : `<text x="${x(at) + 5}" y="${top + row * down}" fill="${color}">${escapeHtml(text)}</text>`);
  const beatRow = rowsFor(3);
  for (const { name: beat, at } of beats) {
    const text = `${beat} ${+at.toFixed(2)}`;
    parts.push(`<line x1="${x(at)}" x2="${x(at)}" y1="${y - 6}" y2="BOTTOM" stroke="#1c1c1c" stroke-opacity=".35"/>${said(at, text, beatRow(x(at), text), y - 10, -16, '#1c1c1c')}`);
  }
  for (const row of together(moves)) {
    if (row.start >= zero + seconds || row.start + row.spread + row.seconds <= zero) continue;
    const what = [`${row.what}${row.count > 1 ? ` ×${row.count}` : ''}`, Object.entries(row.props).map(([prop, [a, b]]) => `${prop} ${a} → ${b}`).join(', ')].filter(Boolean).join(' · ');
    const fits = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
    parts.push(`<text x="${left - 12}" y="${y + 14}" text-anchor="end">${escapeHtml(fits(what, 62))}</text>`);
    if (row.spread) parts.push(`<rect x="${x(row.start)}" y="${y + 2}" width="${Math.max(2, x(row.start + row.spread + row.seconds) - x(row.start))}" height="16" fill="#35618e" fill-opacity=".3"/>`);
    parts.push(`<rect x="${x(row.start)}" y="${y + 2}" width="${Math.max(2, x(row.start + row.seconds) - x(row.start))}" height="16" fill="#35618e"/>`);
    const [begin, end] = [x(row.start), x(row.start + row.spread + row.seconds)];
    const room = end < width - 190;
    parts.push(`<text x="${room ? end + 6 : begin - 6}" y="${y + 14}" fill="#5c5c5c"${room ? '' : ' text-anchor="end"'}>${row.seconds ? `${row.seconds.toFixed(2)} s ${escapeHtml(row.ease)}` : 'at once'}</text>`);
    y += 24;
  }
  const most = Math.max(...change, 0.001);
  y += 70;
  parts.push(`<text x="${left - 12}" y="${y - 4}" text-anchor="end">change in each frame</text>`);
  const bar = Math.max(1, x(zero + 1 / fps) - x(zero) - 0.6);
  change.forEach((value, i) => { if (value > STILL) parts.push(`<rect x="${x(zero + i / fps).toFixed(1)}" y="${(y - (value / most) * 60).toFixed(1)}" width="${bar.toFixed(1)}" height="${((value / most) * 60).toFixed(1)}" fill="#7d7d7d"/>`); });
  parts.push(`<line x1="${left}" x2="${width - right}" y1="${y}" y2="${y}" stroke="#9a9a9a"/>`);
  if (sound || cues.length) {
    y += 52;
    parts.push(`<text x="${left - 12}" y="${y + 4}" text-anchor="end">sound${cues.length ? ` and ${cues.length} cue${cues.length > 1 ? 's' : ''}` : ''}</text>`);
    if (sound) parts.push(`<path d="${sound.map((peak, i) => { const at = x(zero + (i / sound.length) * seconds).toFixed(1); return `M${at} ${(y - peak * 36).toFixed(1)}V${(y + peak * 36 + 0.5).toFixed(1)}`; }).join('')}" stroke="#35618e"/>`);
    const cueRow = rowsFor(3);
    for (const { name: cue, at } of [...cues].sort((a, b) => a.at - b.at)) {
      const text = `${cue} ${at.toFixed(2)}`;
      parts.push(`<path d="M${x(at)} ${y - 40}V${y + 40}" stroke="#b3261e" stroke-width="2"/>${said(at, text, cueRow(x(at), text), y + 36, 16, '#b3261e')}`);
    }
    y += 70;
  }
  y += 24;
  for (let t = Math.ceil(zero / step - 0.0001) * step; t <= zero + seconds + 0.0001; t += step) parts.push(`<line x1="${x(t)}" x2="${x(t)}" y1="40" y2="${y - 14}" stroke="#000" stroke-opacity=".08"/><text x="${x(t)}" y="${y}" text-anchor="middle" fill="#5c5c5c">${+t.toFixed(2)}</text>`);
  const page = await browser.newPage({ width, height: 900 });
  const html = path.join(workFolder(), 'timing.html');
  try {
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#fff}text{font:14px system-ui;fill:#1c1c1c}</style><svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${y + 20}"><text x="16" y="28" style="font-size:19px;font-weight:600">${escapeHtml(name)} · timing · ${+seconds.toFixed(2)} s at ${+fps.toFixed(2)} fps${loop ? ', a loop' : ''}</text>${parts.join('').replaceAll('BOTTOM', y - 14).replace(/<text ([^>]*?)fill="([^"]+)"/g, '<text $1style="fill:$2"')}</svg>`);
    await page.goto(pathToFileURL(html).href, { settle: 0 });
    await page.screenshot({ path: path.join(folder, `${name}-timing.png`), clip: { x: 0, y: 0, width, height: y + 20 } });
  } finally {
    await page.close();
  }
  return `${name}-timing.png`;
}
