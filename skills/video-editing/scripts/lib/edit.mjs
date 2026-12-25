/**
 * edit.json: reads it, says what is wrong with it in words that help, and turns every time into whole frames of the film.
 * All scripts go through here, so that the preview, the captions, the final file and the export agree on every cut.
 * references/edit-file.md explains the format; assets/edit.example.json shows every field once.
 *
 *   const film = await planEdit('edit/edit.json');
 *   film.pieces[3]   → { id, media, from, start, frames, … }   from = seconds in the source, start and frames = film frames
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { UserError, runMain } from './browser.mjs';
import { LARGEST, bandOf, coveredBy, framed, isTall } from './frame.mjs';
import { clock, ffmpeg, fraction, probe, tools } from './media.mjs';

export const RATE = 48_000; // samples per second of everything the scripts mix
export const show = (file) => path.relative(process.cwd(), file) || '.';
/** A folder for this run. Whoever makes it removes it; when the run is stopped, it goes as well. */
export function workFolder(parent, name) {
  const folder = fs.mkdtempSync(path.join(parent, name));
  process.on('exit', () => fs.rmSync(folder, { recursive: true, force: true }));
  return folder;
}
const halves = new Set();
process.on('exit', () => { for (const file of halves) fs.rmSync(file, { force: true }); });
/** ffmpeg writes a film under another name first. If that fails or the run is stopped, the half film goes: it would fill the disk. */
export async function writeHalf(args, file, options) {
  halves.add(file);
  const result = await ffmpeg([...args, file], options);
  halves.delete(file);
  return result;
}
export const digest = (...parts) => { const hash = createHash('sha256'); for (const part of parts) hash.update(typeof part === 'string' || Buffer.isBuffer(part) ? part : JSON.stringify(part)).update('\0'); return hash.digest('hex').slice(0, 16); };

const REFUSED = { ENOENT: 'there is no such file or folder', EISDIR: 'this is a folder, a file is needed', ENOTDIR: 'this is a file, a folder is needed', EEXIST: 'this is a file, a folder is needed', EACCES: 'no permission to read or write this',
  EPERM: 'this may not be written, or another program has it open', EBUSY: 'another program has this open', EROFS: 'this disk can only be read', ENOSPC: 'the disk is full' };

/** A build of ffmpeg that crashes says nothing at all. Its file is mostly in order. */
export const crashed = (error) => error instanceof UserError && /^ff\w+ failed: exit code null/.test(error.message) && `ffmpeg crashed or was stopped and did not say why. Some builds do that with some files, and too little memory does it too: try another build of ffmpeg (now: ${tools().ffmpeg})`;

/** Runs a script. What the disk refuses is for the person to solve, so it is told in a sentence and without a stack trace. */
export const run = (main) => runMain(() => main().catch((error) => {
  if (crashed(error)) throw new UserError(`${crashed(error)}.`);
  const [disk] = (error instanceof UserError && error.message.match(/No space left on device|Read-only file system/)) || [];
  if (disk) throw new UserError(`Nothing can be written: the disk ${disk.startsWith('No') ? 'is full' : 'can only be read'}.`);
  const why = error.syscall === 'mkdir' && error.code === 'ENOENT' ? 'this folder cannot be made. Is the disk connected, and may it be written?' : error.syscall && REFUSED[error.code];
  if (!why) throw error;
  const place = error.dest ?? error.path;
  throw new UserError(`${place ? show(path.resolve(place)) : 'A file'}: ${why}${/\?$/.test(why) ? '' : '.'}`);
}));

/** The text of a file that somebody has named. */
export function readText(file) {
  if (!fs.existsSync(file)) throw new UserError(`No such file: ${show(path.resolve(file))}`);
  if (fs.statSync(file).isDirectory()) throw new UserError(`${show(path.resolve(file))} is a folder. Name the file in it.`);
  return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
}

// ------------------------------------------------------------------------------------------------ what the file may say

/** 88.5, "88.5", "1:28.5" or "1:02:03,5" as seconds; null when it is no time. */
export function toSeconds(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !/^\d+(:\d{1,2}){0,2}([.,]\d+)?$/.test(value.trim())) return null;
  return value.trim().replace(',', '.').split(':').reduce((total, part) => total * 60 + Number(part), 0);
}

const number = (low, high) => ({ ok: (v) => typeof v === 'number' && v >= low && v <= high, means: `a number from ${low} to ${high}` });
const words = { ok: (v) => typeof v === 'string' && v.trim() !== '', means: 'text' };
const time = { ok: (v) => toSeconds(v) !== null && toSeconds(v) >= 0, means: 'a time: seconds (88.5) or "1:28.5"' };
const shift = { ok: (v) => toSeconds(v) !== null, means: 'a time: seconds (88.5, or -0.5 for earlier) or "1:28.5"' };
const one = (...list) => ({ ok: (v) => list.includes(v), means: list.map((item) => JSON.stringify(item)).join(', ').replace(/, ([^,]*)$/, ' or $1') });
const either = (...kinds) => ({ ok: (v) => kinds.some((kind) => kind.ok(v)), means: kinds.map((kind) => kind.means).join(', or ') });
const colour = { ok: (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v), means: 'a colour like "#101418"' };
const point = { ok: (v) => Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number' && x >= 0 && x <= 1), means: 'a point [across, down] with numbers from 0 to 1' };
const twice = (kind, example) => either(kind, { ok: (v) => Array.isArray(v) && v.length === 2 && v.every(kind.ok), means: `two of them to move from the first to the second, ${example}` });
const any = { ok: () => true, means: 'anything' };
const id = { ok: (v) => ['string', 'number'].includes(typeof v) && String(v).trim() !== '', means: 'a number or a short name' };
const fades = either(number(0, 30), { ok: (v) => Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number' && x >= 0 && x <= 30), means: '[in, out] in seconds' });
const group = (fields) => ({ fields, means: `{ ${Object.keys(fields).join(', ')} }` });

const view = {
  fit: one('fill', 'whole', 'blur', 'extend'), focus: twice(point, '[[0.3, 0.4], [0.6, 0.4]]'), zoom: twice(number(0.3, 8), '[1, 1.1]'),
  keep: { ok: (v) => Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === 'number' && x >= 0 && x <= 1) && v[0] < v[2] && v[1] < v[3], means: '[left, top, right, bottom] with numbers from 0 to 1, for example [0.2, 0.1, 0.5, 0.7]' },
  color: group({ exposure: number(-4, 4), contrast: number(-100, 100), saturation: number(-100, 100), warmth: number(-100, 100), tint: number(-100, 100), lut: words }),
};
const FIELDS = {
  title: words, note: any, captions: words, fixes: { ok: (v) => v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every((x) => typeof x === 'string'), means: '{ "wrong words": "right words" }' },
  output: group({ size: { ok: (v) => typeof v === 'string' && /^\d{2,4}x\d{2,4}$/.test(v), means: 'a size like "1920x1080"' }, fps: { ok: (v) => toRate(v) !== null, means: 'a frame rate like 25, 29.97 or "30000/1001"' }, for: words, max: { ok: (v) => toSeconds(v) > 0, means: 'the longest that the film may last: seconds (45) or "1:30"' }, loudness: number(-40, -5), peak: number(-9, 0), background: colour, fade: fades }),
  sources: { map: { file: words, transcript: words, ...view, note: any,
    sound: { ...group({ file: words, transcript: words, offset: number(-36_000, 36_000), drift: number(-2000, 2000), track: number(1, 32), side: one('left', 'right', 'mix', 'both'), hum: { ok: (v) => [v].flat().length > 0 && [v].flat().every((tone) => typeof tone === 'number' && tone >= 40 && tone <= 1000), means: '50 or 60 (the mains), or a list of tones like [50, 100, 150]' }, clean: one('light', 'strong'), gain: number(-60, 60) }), or: one(false) } } },
  pieces: { list: { id, source: words, html: words, card: colour, words: any, from: time, to: time, for: time, freeze: one(true, false), speed: number(0.1, 100), gain: number(-60, 60), sound: one(true, false), ...view, says: any, note: any,
    join: group({ crossfade: number(0.04, 10), black: number(0.04, 10), jcut: number(0.02, 10), lcut: number(0.02, 10) }) } },
  over: { list: { source: words, html: words, card: colour, words: any, piece: id, at: shift, from: time, to: time, for: time, freeze: one(true, false), speed: number(0.1, 100), gain: number(-60, 60), ...view, opacity: number(0, 1), fade: fades,
    box: group({ x: number(-1, 2), y: number(-1, 2), width: number(0.01, 3), height: number(0.01, 3) }), licence: words, license: words, note: any } },
  sounds: { list: { source: words, piece: id, at: shift, from: time, to: time, for: time, gain: number(-60, 60), below: number(0, 60), duck: number(0, 40), fade: fades, loop: one(true, false), licence: words, license: words, note: any } },
};

/** The allowed name that looks most like the wrong one: letters changed, left out, or swapped as in "form". */
function closest(name, names) {
  const distance = (a, b) => {
    const steps = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => i || j));
    for (let i = 1; i <= a.length; i += 1) for (let j = 1; j <= b.length; j += 1) {
      steps[i][j] = Math.min(steps[i - 1][j] + 1, (j > 1 ? steps[i][j - 1] : i) + 1, (j > 1 ? steps[i - 1][j - 1] : i - 1) + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) steps[i][j] = Math.min(steps[i][j], (j > 2 ? steps[i - 2][j - 2] : i - 2) + 1);
    }
    return steps[a.length][b.length] + (a.length === b.length ? 0 : 0.5);
  };
  const [best] = names.map((other) => [distance(name.toLowerCase(), other.toLowerCase()), other]).sort((a, b) => a[0] - b[0]);
  return best && best[0] <= Math.max(2, name.length / 3) ? best[1] : null;
}

function check(value, rule, place, problems) {
  const at = (key) => (place ? `${place}.${key}` : key);
  const fields = rule.fields ?? rule.map ?? rule.list;
  if (rule.or?.ok(value)) return;
  if (!fields) { if (!rule.ok(value)) problems.push(`${place} must be ${rule.means}, not ${JSON.stringify(value)}`); return; }
  if (rule.list) {
    if (!Array.isArray(value)) problems.push(`${place} must be a list [ … ]`);
    else value.forEach((item, i) => check(item, { fields }, `${place}[${i}]`, problems));
    return;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) { problems.push(`${place || 'The file'} must be ${rule.means ?? '{ … }'}, not ${JSON.stringify(value)}`); return; }
  for (const [key, item] of Object.entries(value)) {
    if (rule.map) { check(item, { fields }, at(key), problems); continue; }
    const next = fields[key];
    if (!next) { const like = closest(key, Object.keys(fields)); problems.push(`${at(key)} is not a field${like ? `; did you mean ${like}?` : `. Allowed here: ${Object.keys(fields).join(', ')}`}`); } else check(item, next, at(key), problems);
  }
}

/** Stops with all mistakes at once, so that nobody has to run the script once for each of them. */
function refuse(file, problems) {
  const list = [...new Set(problems)];
  if (list.length) throw new UserError(`${show(path.resolve(file))}: ${list.length === 1 ? list[0] : `${list.length} mistakes\n  - ${list.slice(0, 20).join('\n  - ')}`}`);
}

/** Turns the numbers among the options of a script into numbers: { quality: [0, 51, 18] } = from 0 to 51, for example 18. */
export function numbers(values, limits) {
  for (const [name, [least, most, example]] of Object.entries(limits)) {
    if (values[name] === undefined) continue;
    const value = values[name].trim() ? Number(values[name]) : NaN;
    if (!(value >= least && value <= most)) throw new UserError(`--${name} ${values[name]}: a number from ${least} to ${most}, for example ${example}.`);
    values[name] = value;
  }
}

/** What a .json file holds, or a message that names the line where it is broken. */
export function readJson(file) {
  const text = readText(file);
  try {
    return JSON.parse(text);
  } catch (error) {
    // Node does not always say where. The first lines are fine as long as only their end is missed.
    const lines = text.split('\n');
    const fine = (count) => { const part = lines.slice(0, count).join('\n'); try { JSON.parse(part); return true; } catch ({ message }) { const at = message.match(/position (\d+)/)?.[1]; return at ? Number(at) >= part.length : /end of JSON/.test(message); } };
    let [good, bad] = [0, lines.length];
    while (bad - good > 1) { const middle = (good + bad) >> 1; if (fine(middle)) good = middle; else bad = middle; }
    throw new UserError(`${show(path.resolve(file))} is not valid JSON near line ${bad}: ${lines[bad - 1].trim().slice(0, 80)}\n  Often a comma that is missing, or one too many before ] or }. ${error.message.replace(/\s+/g, ' ')}`);
  }
}

/** The names and values of all fields, also in a file that has no pieces yet. */
export function checkFields(file, edit) {
  const problems = [];
  check(edit, { fields: FIELDS, means: '{ "sources": { … }, "pieces": [ … ] }' }, '', problems);
  refuse(file, problems);
}

/** Reads the file and reports every mistake at once, each with its place and what is allowed there. */
export function readEdit(file) {
  if (!fs.existsSync(file)) throw new UserError(`No such file: ${file}. Make one with rough-cut.mjs, or copy assets/edit.example.json.`);
  const edit = readJson(file);
  const problems = [];
  check(edit, { fields: FIELDS, means: '{ "pieces": [ … ] }' }, '', problems);
  if (!problems.length && !edit.pieces?.length) problems.push('pieces is empty: the film needs at least one piece');
  const seen = new Set();
  for (const [i, piece] of (Array.isArray(edit.pieces) ? edit.pieces : []).entries()) {
    const name = String(piece?.id ?? i + 1);
    if (seen.has(name)) problems.push(`pieces[${i}].id: "${name}" is used twice`);
    seen.add(name);
    const pictures = ['source', 'html', 'card'].filter((key) => piece?.[key] !== undefined);
    if (pictures.length !== 1) problems.push(`pieces[${i}] needs exactly one of source, html or card`);
    if ((piece?.html || piece?.card || piece?.freeze) && piece.for === undefined) problems.push(`pieces[${i}] needs "for": how many seconds it stays`);
    if (piece?.to !== undefined && piece?.for !== undefined) problems.push(`pieces[${i}] has both to and for: use one`);
    if (piece?.join && i === 0) problems.push('pieces[0].join: the first piece has nothing before it; use output.fade');
    if (piece?.join && ['crossfade', 'black'].every((key) => piece.join[key])) problems.push(`pieces[${i}].join has both crossfade and black: use one`);
    if (piece?.join && ['jcut', 'lcut'].every((key) => piece.join[key])) problems.push(`pieces[${i}].join has both jcut and lcut: use one`);
  }
  for (const key of ['over', 'sounds']) for (const [i, item] of (Array.isArray(edit[key]) ? edit[key] : []).entries()) {
    if (item?.piece !== undefined && !seen.has(String(item.piece))) problems.push(`${key}[${i}].piece: there is no piece "${item.piece}" (there are ${[...seen].slice(0, 12).join(', ')}${seen.size > 12 ? ', …' : ''})`);
    if (key === 'over' && ['source', 'html', 'card'].filter((name) => item?.[name] !== undefined).length !== 1) problems.push(`over[${i}] needs exactly one of source, html or card`);
    if (key === 'sounds' && !item?.source) problems.push(`sounds[${i}] needs a source`);
  }
  refuse(file, problems);
  return edit;
}

// ------------------------------------------------------------------------------------------------ frame rates and media

const STANDARD = [[24000, 1001], [24, 1], [25, 1], [30000, 1001], [30, 1], [48, 1], [50, 1], [60000, 1001], [60, 1]].map(([num, den]) => ({ num, den, value: num / den }));

/** 29.97, "29.97" or "30000/1001" as an exact fraction. 23.976, 29.97 and 59.94 are rounded names, never exact values. */
export function toRate(value) {
  const rate = fraction(String(value));
  if (!rate || rate.value < 5 || rate.value > 120) return null;
  if (String(value).includes('/')) return rate;
  return STANDARD.find((item) => Math.abs(item.value - rate.value) < 0.006) ?? (Number.isInteger(rate.value) ? rate : { num: Math.round(rate.value * 1000), den: 1000, value: rate.value });
}

/** The ordinary rate next to what a camera or a screen recorder wrote (29.98, 30.02, 17.4 …). */
export const usualRate = (rate) => STANDARD.reduce((best, item) => (Math.abs(item.value - rate) < Math.abs(best.value - rate) ? item : best));
/**
 * The rate a recording was made for. Phones leave pictures out in the dark and screen recorders where nothing moves, so the
 * average lies below it; a single short interval makes ffprobe report twice the rate, or a very high one.
 */
export const madeFor = ({ fps, average, uneven }) => {
  const [told, real] = [fps.value, average?.value ?? fps.value];
  return usualRate(!uneven || told > 61 ? real : real > told * 0.6 || told < 45 ? told : told / 2);
};

const PICTURE = /\.(png|jpe?g|webp|bmp|tiff?|gif|avif)$/i;
const opened = new Map();

/** Phones store a photo lying down and add how to turn it; ffmpeg before version 8 does not look. True = height and width change places. */
function lyingDown(file) {
  const bytes = Buffer.alloc(65_536);
  const handle = fs.openSync(file);
  try { fs.readSync(handle, bytes, 0, bytes.length, 0); } finally { fs.closeSync(handle); }
  const at = bytes.indexOf('Exif\0\0');
  if (at < 0) return false;
  const [head, little] = [at + 6, bytes[at + 6] === 0x49];
  const two = (i) => (little ? bytes.readUInt16LE(i) : bytes.readUInt16BE(i));
  const table = head + (little ? bytes.readUInt32LE(head + 4) : bytes.readUInt32BE(head + 4));
  if (table + 2 > bytes.length) return false;
  for (let i = 0, count = two(table); i < count && table + 14 + i * 12 <= bytes.length; i += 1) if (two(table + 2 + i * 12) === 0x0112) return two(table + 10 + i * 12) >= 5;
  return false;
}

/** What ffmpeg says of a file that it can read only in part: "ends" when the file breaks off, "hurt" when places in it are damaged. */
export const damageIn = (said) => (/partial file|ended prematurely/i.test(said) ? 'ends' : /error (while decoding|submitting|splitting)|conceal|corrupt|invalid nal/i.test(said) ? 'hurt' : null);

/** Recordings made in a browser and those of a recorder that crashed do not say how long they are: their last packets do. */
async function measureEnds(file) {
  const ends = new Map();
  let rest = '';
  await ffmpeg(['-v', 'error', '-show_entries', 'packet=stream_index,pts_time,duration_time', '-of', 'csv=p=0', file], { tool: 'ffprobe', onData: (chunk) => {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop();
    for (const line of lines) { const [index, at, long] = line.split(',').map(Number); if (at >= 0) ends.set(index, Math.max(ends.get(index) ?? 0, at + (long || 0))); }
  } });
  return ends;
}

/** What is in a file, with the things the renderer has to know on top of probe(). Every file is looked at once. */
export function openMedia(file) {
  if (!opened.has(file)) opened.set(file, (async () => {
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) throw new UserError(`${show(file)} is a folder. Name the files in it.`);
    if (fs.existsSync(file) && !fs.statSync(file).size) throw new UserError(`${show(file)} is empty (0 bytes). Copy it again.`);
    const info = await probe(file).catch((error) => {
      if (!(error instanceof UserError)) throw error;
      const [, reason] = error.message.replace(/\[[^\]]*@ 0x[0-9a-f]+\]\s*/g, '').match(/^ffprobe failed: ([\s\S]*)/) ?? [];
      if (!reason) throw new UserError(error.message.replaceAll(file, show(file)));
      const unfinished = /moov atom not found/.test(reason);
      throw new UserError(`${show(file)} cannot be read as film, sound or picture: ${unfinished ? 'its index is missing' : reason.replaceAll(`${file}: `, '').slice(0, 160)}. Copy it from the card or the phone again.${unfinished ? ' A recording that was never closed (empty battery) can often be repaired with a healthy file from the same camera; ask before that is tried.' : ''}`);
    });
    const more = JSON.parse((await ffmpeg(['-v', 'error', '-show_entries', 'format=start_time:format_tags=creation_time:stream=index,field_order', '-of', 'json', file], { tool: 'ffprobe' })).stdout);
    const zero = Number(more.format.start_time) || 0;
    const { mtimeMs, size } = fs.statSync(file);
    const kind = info.video && PICTURE.test(file) ? 'still' : info.video ? 'film' : 'sound';
    if (kind === 'sound' && !info.audio.length) throw new UserError(`${show(file)} has neither picture nor sound.`);
    if (kind !== 'still' && !info.duration) {
      const ends = await measureEnds(file);
      if (!ends.size) throw new UserError(`${show(file)} holds no picture and no sound, only its beginning. Copy it again.`);
      info.duration = Math.max(...ends.values()) - zero;
      for (const stream of [info.video, ...info.audio].filter(Boolean)) stream.duration = Math.max(0, (ends.get(stream.index) ?? 0) - stream.start);
    }
    const field = more.streams.find((stream) => stream.index === info.video?.index)?.field_order;
    if (kind === 'still' && !info.video.rotation && lyingDown(file)) [info.video.width, info.video.height] = [info.video.height, info.video.width];
    return { ...info, kind, stamp: `${size}-${Math.round(mtimeMs)}`, taken: more.format.tags?.creation_time ?? null,
      // Times in edit.json count from the start of the file. In some files the picture starts a little later than that.
      pictureStart: info.video ? Math.max(0, info.video.start - zero) : 0, soundStart: info.audio[0] ? info.audio[0].start - zero : 0,
      interlaced: ['tt', 'bb', 'tb', 'bt'].includes(field), seekable: !/mpeg|^avi/.test(info.format) };
  })());
  return opened.get(file);
}

// ------------------------------------------------------------------------------------------------ the plan

const two = (value, fallback) => (value === undefined ? fallback : Array.isArray(value) && (Array.isArray(value[0]) || typeof fallback[0] === 'number') ? value : [value, value]);
const inOut = (value) => (value === undefined ? [0, 0] : Array.isArray(value) ? value : [value, value]);

/**
 * How a picture stands in a frame of `width` x `height` pixels, at `progress` 0 to 1 of a move. "fill" covers the frame;
 * "whole" and "blur" show everything, and zoom enlarges them until the sides are cut off; "extend" is measured like "fill",
 * but the recording may end inside the frame.
 * { x, y, width, height } = the part of the source that is seen, { left, top, across, down } = the part of the frame it
 * takes, all as fractions; pixels = the same place in even pixels; size = pixels of the film for one pixel of the source.
 */
export function windowOf(item, width, height, progress = 0) {
  const { video } = item.media;
  const between = (pair) => pair[0] + (pair[1] - pair[0]) * progress;
  const shares = [width / video.width, height / video.height];
  const size = (['whole', 'blur'].includes(item.fit) ? Math.min(...shares) : Math.max(...shares)) * between(item.zoom);
  // Only on the side on which the recording is smaller than the frame it may end inside it.
  const free = item.fit === 'extend' ? Number(shares[1] >= shares[0]) : -1;
  const [x, y] = [0, 1].map((axis) => {
    const part = shares[axis] / size;
    const aim = between([item.focus[0][axis], item.focus[1][axis]]) - part / 2;
    const start = axis === free ? aim : part < 1 ? Math.min(1 - part, Math.max(0, aim)) : (1 - part) / 2;
    const [from, to] = [Math.max(0, start), Math.min(1, start + part)];
    return { from, seen: to - from, place: (from - start) / part, share: (to - from) / part };
  });
  const even = (value) => Math.round(value / 2) * 2;
  const [left, top] = [even(x.place * width), even(y.place * height)];
  return { x: x.from, y: y.from, width: x.seen, height: y.seen, left: x.place, top: y.place, across: x.share, down: y.share, size,
    pixels: [left, top, Math.min(width - left, Math.max(2, even(x.share * width))), Math.min(height - top, Math.max(2, even(y.share * height)))] };
}

/** Where the part that has to be seen whole lies in the frame: [left, top, right, bottom] in shares of it. */
export function keptIn(item, width, height, progress = 0) {
  if (!item.keep) return null;
  const view = windowOf(item, width, height, progress);
  const at = (axis, value) => (axis ? view.top + ((value - view.y) / view.height) * view.down : view.left + ((value - view.x) / view.width) * view.across);
  return item.keep.map((value, i) => at(i % 2, value));
}

/** Where a layer stands in a film of this size, in even pixels: [width, height, left, top]. A box without a height takes the shape of its picture. */
export function boxOf({ box, media }, width, height) {
  if (!box) return [width, height, 0, 0];
  const even = (value) => Math.max(2, Math.round(value / 2) * 2);
  const [w, h] = [even(box.width * width), even(box.height ? box.height * height : (box.width * width) / (media ? media.video.width / media.video.height : width / height))];
  const place = (share, size, whole) => Math.round((share === undefined ? (whole - size) / 2 : share * whole) / 2) * 2;
  return [w, h, place(box.x, w, width), place(box.y, h, height)];
}

export async function planEdit(file, override = {}) {
  const edit = readEdit(file);
  const folder = path.dirname(path.resolve(file));
  const problems = [];
  const warnings = [];
  const sources = edit.sources ?? {};
  const locate = (name) => path.resolve(folder, name);

  const find = async (item, place) => {
    const known = item.source !== undefined && Object.hasOwn(sources, item.source) ? sources[item.source] : null;
    const target = locate(known ? known.file ?? '' : item.source);
    if (known && !known.file) { problems.push(`sources.${item.source} needs a file`); return null; }
    if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      const names = Object.keys(sources);
      problems.push(known ? `sources.${item.source}.file: no such file ${show(target)}` : `${place}.source: "${item.source}" is neither a name in sources${names.length ? ` (${names.join(', ')})` : ''} nor a file (${show(target)})`);
      return null;
    }
    const media = await openMedia(target);
    const settings = known ?? {};
    const sound = settings.sound || {};
    const lost = [settings.transcript, sound.file, sound.transcript, settings.color?.lut, item.color?.lut].filter((name) => name && !fs.existsSync(locate(name)));
    if (lost.length) { problems.push(`${known ? `sources.${item.source}` : place}: no such file ${lost.map((name) => show(locate(name))).join(', ')}`); return null; }
    const recorder = sound.file ? await openMedia(locate(sound.file)) : media;
    if ((sound.track ?? 1) > recorder.audio.length && (sound.track || sound.file)) problems.push(`sources.${item.source}.sound: ${recorder.name} has ${recorder.audio.length || 'no'} sound track${recorder.audio.length === 1 ? '' : 's'}`);
    const heard = settings.sound === false || !recorder.audio.length ? null : { media: recorder, track: sound.track ?? 1, side: sound.side ?? 'both', hum: sound.hum ?? null, clean: sound.clean ?? null, gain: sound.gain ?? 0, offset: sound.file ? sound.offset ?? 0 : 0, drift: sound.file ? sound.drift ?? 0 : 0 };
    return { ...media, name: known ? item.source : path.basename(target), settings, heard };
  };

  // Look at every file first, side by side; the rest of the plan needs no waiting.
  const all = [...edit.pieces.map((item, i) => [item, `pieces[${i}]`]), ...(edit.over ?? []).map((item, i) => [item, `over[${i}]`]), ...(edit.sounds ?? []).map((item, i) => [item, `sounds[${i}]`])];
  const media = new Map(await Promise.all(all.filter(([item]) => item.source !== undefined).map(async ([item, place]) => [item, await find(item, place)])));
  for (const [item, place] of all) if (item.html && !fs.existsSync(locate(item.html))) problems.push(`${place}.html: no such file ${show(locate(item.html))}. Copy a page from assets/titles of the skill into the folder of edit.json, or write one`);
  refuse(file, problems);

  const output = { ...edit.output, ...override };
  const first = [...media.values()].find((item) => item.kind === 'film') ?? [...media.values()].find((item) => item.video);
  const even = (value) => Math.max(2, Math.round(value / 2) * 2);
  const [width, height] = (output.size ?? (first ? `${first.video.width}x${first.video.height}` : '1920x1080')).split('x').map((value) => even(Number(value)));
  const fps = toRate(output.fps ?? 0) ?? (first?.video.fps && first.kind === 'film' ? madeFor(first.video) : toRate(30));
  const frames = (time) => Math.round((time * fps.num) / fps.den + 1e-6);
  const time = (count) => (count * fps.den) / fps.num;

  const look = (item, from) => {
    const settings = from?.settings ?? {};
    const pick = (key) => item[key] ?? settings[key];
    const color = { ...settings.color, ...item.color };
    const view = { fit: pick('fit') ?? 'fill', focus: two(pick('focus'), [[0.5, 0.5], [0.5, 0.5]]), zoom: two(pick('zoom'), [1, 1]), keep: pick('keep') ?? null };
    // What has to be seen decides size and place, unless somebody set the place by hand.
    const byHand = item.focus !== undefined || (!item.keep && settings.focus !== undefined) || ['whole', 'blur'].includes(view.fit);
    if (view.keep && from?.video && !byHand) {
      const [w, h] = boxOf({ box: item.box, media: from }, width, height);
      const [first, last] = view.zoom.map((zoom) => framed(from.video, view.keep, w, h, { purpose: output.for, zoom, boxed: !!item.box }));
      if (pick('fit') === 'fill') view.focus = [first.focus, last.focus];
      else Object.assign(view, { fit: [first.fit, last.fit].includes('extend') ? 'extend' : 'fill', zoom: [first.zoom, last.zoom], focus: [first.focus, last.focus] });
    }
    return { ...view, byHand, color: { ...color, ...(color.lut ? { lut: locate(color.lut) } : {}) }, aimed: ['focus', 'fit', 'keep'].some((key) => pick(key) !== undefined) };
  };
  /** The time of a real picture of the source: cutting between two pictures would shift sound against picture. */
  const snap = (item, at) => {
    const { video, pictureStart } = item;
    if (item.kind !== 'film' || video.uneven || !video.fps) return at;
    return Math.max(0, pictureStart + (Math.round(((at - pictureStart) * video.fps.num) / video.fps.den + 1e-6) * video.fps.den) / video.fps.num);
  };
  const sized = (item, source, place) => {
    const kind = item.html ? 'html' : item.card ? 'card' : item.freeze ? 'freeze' : source.kind;
    const speed = item.speed ?? 1;
    const from = source && kind !== 'still' ? snap(source, toSeconds(item.from ?? 0)) : 0;
    const base = { kind, media: source ?? null, speed, from, html: item.html ? locate(item.html) : null, card: item.card ?? null, words: item.words ?? {}, ...(source || item.html ? look(item, source) : { fit: 'fill', color: {} }) };
    if (source && ['film', 'freeze', 'sound'].includes(kind) && from >= source.duration) problems.push(`${place}.from: ${clock(from, true)} is after the end of ${source.name} (${clock(source.duration, true)})`);
    if (base.zoom && base.fit !== 'extend' && Math.min(...base.zoom) < 1) problems.push(`${place}: "zoom" below 1 leaves a part of the frame empty. Name what has to be seen as "keep", or write "fit": "extend" (references/picture.md)`);
    if (source?.kind === 'sound' && !place.startsWith('sounds')) problems.push(`${place}.source: ${source.name} has no picture; ${place.startsWith('over') ? 'put it in sounds' : 'show a card, a still or a html page, and put this file in sounds'}`);
    return base;
  };

  // The main line: pieces one after the other, without gaps.
  let total = 0;
  const pieces = [];
  edit.pieces.forEach((item, i) => {
    const source = media.get(item) ?? null;
    const place = `pieces[${i}]`;
    const piece = { id: String(item.id ?? i + 1), index: i, place, ...sized(item, source, place), gain: item.gain ?? 0, says: item.says ?? '', note: item.note ?? '', start: total, continues: false };
    piece.heard = piece.kind === 'film' && item.sound !== false ? source.heard : null;
    const previous = pieces.at(-1);
    let length;
    if (item.for !== undefined) length = toSeconds(item.for);
    else if (piece.kind === 'still') { problems.push(`${place} is a picture and needs "for": how many seconds it stays`); return; } else {
      let to = item.to === undefined ? source.duration : toSeconds(item.to);
      if (to > source.duration) { if (to > source.duration + 0.5) problems.push(`${place}.to: ${clock(to, true)} is after the end of ${source.name} (${clock(source.duration, true)})`); to = source.duration; }
      if (to <= toSeconds(item.from ?? 0)) { problems.push(`${place}.to: ${clock(to, true)} is not after from (${clock(toSeconds(item.from ?? 0), true)})`); return; }
      piece.to = to;
      // A piece that goes on where the one before stopped is no cut: keep counting from there, so that nothing jumps.
      const start = toSeconds(item.from ?? 0);
      if (previous?.to !== undefined && previous.media.file === source.file && previous.speed === piece.speed && Math.abs(previous.to - start) < 0.5 / fps.value && !item.join) {
        piece.from = previous.from + time(previous.frames) * previous.speed;
        piece.continues = true;
      }
      length = (to - piece.from) / piece.speed;
    }
    piece.frames = Math.max(1, frames(length));
    if (item.for !== undefined && piece.kind === 'film') piece.to = piece.from + length * piece.speed;
    const split = (seconds) => { const count = Math.max(2, frames(seconds)); return { before: Math.floor(count / 2), after: count - Math.floor(count / 2) }; };
    const { crossfade, black, jcut, lcut } = item.join ?? {};
    piece.join = { crossfade: crossfade ? split(crossfade) : null, black: black ? split(black) : null, sound: jcut ? -frames(jcut) : lcut ? frames(lcut) : 0 };
    total += piece.frames;
    pieces.push(piece);
  });

  // J and L cuts: from and to say what is heard, so no word moves; only the picture changes later or earlier than the sound.
  for (const [i, piece] of pieces.entries()) {
    const later = -piece.join.sound;
    if (later >= piece.frames) problems.push(`${piece.place}.join.jcut must be shorter than the piece itself (${time(piece.frames).toFixed(2)} s)`);
    else if (later && -later >= pieces[i - 1].frames) problems.push(`${piece.place}.join.lcut must be shorter than the piece before it (${time(pieces[i - 1].frames).toFixed(2)} s)`);
    else if (later) {
      pieces[i - 1].frames += later;
      piece.start += later;
      piece.frames -= later;
      if (piece.kind === 'film') piece.from += time(later) * piece.speed;
    }
  }
  for (const [i, piece] of pieces.entries()) {
    const next = pieces[i + 1];
    const needed = (piece.join.crossfade ?? piece.join.black)?.after ?? 0;
    const leaving = (next?.join.crossfade ?? next?.join.black)?.before ?? 0;
    if (needed + leaving > piece.frames) problems.push(`${piece.place} lasts ${time(piece.frames).toFixed(2)} s, too short for the transitions at its ends`);
    if (piece.kind !== 'film') continue;
    const early = time(piece.join.crossfade?.before ?? 0) - piece.from / piece.speed;
    const late = time(piece.frames + (next?.join.crossfade?.after ?? 0)) - (piece.media.duration - piece.from) / piece.speed;
    if (early > 0.1) warnings.push(`piece ${piece.id}: ${piece.media.name} begins ${early.toFixed(1)} s too late for the transition, so its first picture stands still that long`);
    if (late > 0.1) warnings.push(`piece ${piece.id}: ${piece.media.name} ends ${late.toFixed(1)} s too early for the transition, so its last picture stands still that long`);
  }

  // Layers and sounds belong to words, so they count from where their piece begins to be heard.
  const anchor = (item) => { const home = item.piece === undefined ? null : pieces.find((piece) => piece.id === String(item.piece)); return home ? home.start + home.join.sound : 0; };
  const over = (edit.over ?? []).flatMap((item, i) => {
    const place = `over[${i}]`;
    const source = media.get(item) ?? null;
    const layer = { place, index: i, ...sized(item, source, place), gain: item.gain ?? 0, heard: item.gain === undefined ? null : source?.heard ?? null, box: item.box ?? null, opacity: item.opacity ?? 1, fade: inOut(item.fade).map(frames), licence: item.licence ?? item.license ?? null };
    const at = toSeconds(item.at ?? 0);
    layer.start = anchor(item) + frames(at);
    const home = item.piece === undefined ? null : pieces.find((piece) => piece.id === String(item.piece));
    const rest = layer.kind === 'film' ? frames((source.duration - layer.from) / layer.speed) : (home ? home.start + home.frames : total) - layer.start;
    if (item.to !== undefined && item.for !== undefined) problems.push(`${place} has both to and for: use one`);
    if (item.to !== undefined && toSeconds(item.to) <= layer.from) { problems.push(`${place}.to is not after from`); return []; }
    // The end is rounded, not the length: layers whose times add up follow each other without a gap, and end on the cut.
    const lasting = (seconds) => Math.max(1, frames(at + seconds) - frames(at));
    layer.frames = item.for !== undefined ? lasting(toSeconds(item.for)) : item.to !== undefined ? lasting((toSeconds(item.to) - layer.from) / layer.speed) : rest;
    if (layer.kind === 'film' && layer.frames > rest + 1) warnings.push(`${place}: ${source.name} gives ${time(rest).toFixed(2)} s from there${layer.speed === 1 ? '' : ` at "speed": ${layer.speed}`}, and ${time(layer.frames).toFixed(2)} s are asked for: its last picture would stand still for ${time(layer.frames - rest).toFixed(1)} s. With "for": ${(Math.floor(time(rest) * 100) / 100).toFixed(2)} the film goes back to the speaker for the last words; or begin it ${layer.from > 0.2 ? 'earlier' : 'later'}, or lay another picture over the rest`);
    if (layer.start < 0) { layer.from += time(-layer.start) * layer.speed; layer.frames += layer.start; layer.start = 0; }
    layer.frames = Math.min(layer.frames, total - layer.start);
    if (layer.frames < 1) { warnings.push(`${place} starts after the end of the film and is not shown`); return []; }
    const [w, h, x, y] = boxOf(layer, width, height);
    if (item.box && (x < -1 || y < -1 || x + w > width + 1 || y + h > height + 1)) warnings.push(`${place}: its box reaches out of the frame, so a part of it is not seen`);
    return [layer];
  });

  const sounds = (edit.sounds ?? []).flatMap((item, i) => {
    const place = `sounds[${i}]`;
    const source = media.get(item);
    // A named recording is heard here as in the film: from its recorder, its one good side, cleaned. So its pauses fit as room tone.
    const heard = source.heard ?? (source.audio.length ? { media: source, track: 1, side: 'both', hum: null, clean: null, gain: 0, offset: 0, drift: 0 } : null);
    if (!heard) { problems.push(`${place}.source: ${source.name} has no sound`); return []; }
    const from = toSeconds(item.from ?? 0);
    if (from >= source.duration) { problems.push(`${place}.from is after the end of ${source.name} (${clock(source.duration, true)})`); return []; }
    const to = item.to === undefined ? null : toSeconds(item.to);
    if (to !== null && to <= from) { problems.push(`${place}.to is not after from`); return []; }
    const start = Math.max(0, time(anchor(item)) + toSeconds(item.at ?? 0));
    const rest = item.loop ? Infinity : Math.min(source.duration, to ?? Infinity) - from;
    const length = Math.min(item.for === undefined ? rest : Math.min(rest, toSeconds(item.for)), time(total) - start);
    if (length <= 0) { warnings.push(`${place} starts after the end of the film and is not heard`); return []; }
    const licence = item.licence ?? item.license ?? null;
    if (!licence) warnings.push(`${place}: ${source.name} has no licence line; write down where it comes from and what it may be used for`);
    return [{ place, media: source, heard, from, to, start, length, gain: (item.gain ?? 0) + heard.gain, below: item.below ?? null, duck: item.duck ?? (item.below === undefined ? 0 : 6), fade: inOut(item.fade), loop: item.loop ?? false, licence }];
  });
  for (const { place, media: { name }, start, length } of sounds) {
    const [item, end] = [edit.sounds[place.match(/\d+/)[0]], start + length];
    // Its end was not chosen by anybody, and no other line goes on from there.
    if (item.for === undefined && item.piece === undefined && end < time(total) - 1 && !sounds.some((next) => next.place !== place && next.start < end + 0.5 && next.start + next.length > end + 1)) warnings.push(`${place}: ${name} ends at ${clock(end)}, the film at ${clock(time(total))}`);
  }

  // What will look wrong although the file is right.
  const seen = new Set();
  const once = (key, text) => { if (!seen.has(key)) { seen.add(key); warnings.push(text); } };
  const app = coveredBy(width, height, output.for);
  for (const item of [...pieces, ...over]) {
    const picture = item.media?.video;
    if (!picture || item.box || item.kind === 'sound') continue;
    const name = item.id ? `piece ${item.id}` : item.place;
    const shapes = [picture.width / picture.height, width / height];
    if (Math.max(...shapes) / Math.min(...shapes) > 1.02 && !item.aimed) once(`aim-${item.media.file}`, `${name} (${item.media.name}): ${picture.width} × ${picture.height} is cropped to ${width} × ${height} around the middle, because nobody said what has to be seen. Look at \`render-edit.mjs … --frames\` and write it as "keep" (references/picture.md)`);
    const views = [0, 1].map((progress) => windowOf(item, width, height, progress));
    const near = views[0].size > views[1].size ? views[0] : views[1];
    if (near.size > (isTall(width, height) ? LARGEST + 0.05 : 1.4)) once(`soft-${item.media.file}`, `${name} (${item.media.name}) is enlarged ${near.size.toFixed(1)} times and will look soft: only ${Math.round(near.width * picture.width)} × ${Math.round(near.height * picture.height)} source pixels are seen`);
    const kept = item.keep ? [0, 1].map((progress) => keptIn(item, width, height, progress)) : [];
    const lost = kept.flatMap(([a, b, c, d]) => [[-a, 'left'], [-b, 'upper'], [c - 1, 'right'], [d - 1, 'lower']]).filter(([out]) => out > 0.004);
    if (lost.length) once(`keep-${item.place}`, `${name} (${item.media.name}): the ${[...new Set(lost.map(([, side]) => side))].join(' and ')} side of "keep" is cut off by up to ${Math.ceil(Math.max(...lost.map(([out]) => out)) * 100)} % of the frame: a smaller zoom, a tighter "keep", or no "fit" and "focus" of its own`);
    // A chin may reach a little into the part where the app writes; the thing that is shown may not.
    else if (app && kept.some(([, , , low]) => low > 1 - app.bottom + 0.12)) once(`low-${item.place}`, `${name} (${item.media.name}): the lower part of "keep" lies where the app writes its words. A narrower "keep" makes it larger and moves it up`);
    if (views.some((view) => Math.min(view.across, view.down) < 0.99) && ['x', 'y', 'width', 'height', 'size'].some((key) => Math.abs(views[1][key] - views[0][key]) > 1e-6)) once(`rest-${item.place}`, `${name}: a picture ${item.fit === 'extend' ? 'whose edge is continued' : `with "fit": "${item.fit}"`} stands still; of zoom and focus only the first value counts. "fill" can move`);
    if (item.kind === 'film' && item.speed < 1 && picture.fps && picture.fps.value * item.speed < fps.value * 0.9) once(`slow-${item.place}`, `${name} runs at ${item.speed} speed from ${picture.fps.value.toFixed(0)} pictures a second: movement will stutter`);
  }
  // A picture on top that ends three frames before the cut below it: the picture underneath flashes up.
  const full = over.filter((layer) => !layer.box && layer.kind !== 'html' && layer.opacity === 1);
  const marks = [...new Set([0, total, ...pieces.map((piece) => piece.start), ...full.flatMap((layer) => [layer.start, layer.start + layer.frames])])].sort((a, b) => a - b);
  let run = null;
  for (const mark of marks) {
    const item = mark === total ? null : full.findLast((layer) => layer.start <= mark && layer.start + layer.frames > mark) ?? pieces.findLast((piece) => piece.start <= mark);
    // Two pieces without a cut between them are one picture.
    if (run && item && (item === run.item || (item.continues && pieces[item.index - 1] === run.item))) { run.item = item; continue; }
    if (run && mark - run.from < 6) warnings.push(`${run.item.id ? `piece ${run.item.id}` : run.item.place} is seen for only ${mark - run.from} frame${mark - run.from === 1 ? '' : 's'} at ${clock(time(run.from), true)}, which looks like a mistake. ${run.item.frames < 6 ? 'Make it longer or take it out' : 'Let the picture on top begin or end exactly on the cut'}`);
    run = { from: mark, item };
  }
  refuse(file, problems);

  const max = output.max === undefined ? null : toSeconds(output.max);
  if (max && total > frames(max)) warnings.unshift(`the film lasts ${time(total).toFixed(1)} s and may last ${max} s ("max" in output): ${(time(total) - max).toFixed(1)} s still have to go. Take out sentences that only lead from one thought to the next before you shorten the pauses`);
  const changes = changesOf({ pieces, over, width, height, frames: total });
  return {
    file: path.resolve(file), folder, name: path.basename(file).replace(/\.json$/i, ''), edit, title: edit.title ?? path.basename(file).replace(/\.json$/i, ''),
    width, height, fps, background: output.background ?? '#000000', fade: inOut(output.fade).map(frames), target: output.for ?? null, max, loudness: output.loudness ?? null, peak: output.peak ?? null,
    frames: total, duration: time(total), time, count: frames, pieces, over, sounds, changes, warnings, captions: edit.captions ? locate(edit.captions) : null,
    // Changes whenever a word or a picture under it would move: captions made for another cut must not end up on this one.
    print: digest(changes, pieces.map((piece) => [piece.media?.name ?? piece.kind, Number((piece.from + time(piece.join.sound) * piece.speed).toFixed(3)), piece.start + piece.join.sound, piece.speed, piece.heard?.offset ?? 0, piece.says]), edit.fixes ?? {}, total, fps.num, fps.den),
  };
}

/** Number of real cuts: where the picture or the sound jumps. */
export const cutsOf = (film) => film.pieces.filter((piece, i) => i > 0 && !piece.continues).length;

/** Name of a result: final.mp4 for edit.json, clip-1-final.mp4 for clip-1.json. Several films in one folder keep apart. */
export const resultOf = (film, text) => (film.name === 'edit' ? text : `${film.name}-${text}`);

/** The piece that is on screen at a frame of the film. */
export const pieceAt = (film, frame) => film.pieces.findLast((piece) => piece.start <= frame) ?? film.pieces[0];

/** Does the picture run on from one piece into the next, as if nobody had cut there? */
export const runsOn = (before, piece) => piece.continues && before.zoom?.[1] === piece.zoom?.[0] && String(before.focus?.[1]) === String(piece.focus?.[0]) && before.fit === piece.fit;

/**
 * Frames at which the eye sees another picture: every cut, also one inside a recording that only changes the crop, and the
 * beginning and end of a large picture laid over the speaker. What happens under a picture that hides everything is no change.
 */
function changesOf({ pieces, over, width, height, frames }) {
  const large = over.filter((layer) => { const [w, h] = boxOf(layer, width, height); return layer.kind !== 'html' && layer.opacity > 0.5 && w * h >= 0.3 * width * height; });
  const hidden = (frame, above) => large.some((layer) => layer.index > above && !layer.box && layer.opacity === 1 && layer.start < frame && layer.start + layer.frames > frame);
  const marks = [...pieces.filter((piece, i) => i && !runsOn(pieces[i - 1], piece)).map((piece) => [piece.start, -1]), ...large.flatMap(({ start, frames: length, index }) => [[start, index], [start + length, index]])];
  return [...new Set(marks.filter(([frame, above]) => frame > 0 && frame < frames && !hidden(frame, above)).map(([frame]) => frame))].sort((a, b) => a - b);
}

/** What is on screen at a frame, from the back to the front: the piece, or the last picture that hides everything below it, and what lies on it. */
export function visibleAt(film, frame) {
  const layers = film.over.filter((layer) => layer.kind !== 'html' && layer.start <= frame && layer.start + layer.frames > frame);
  const full = layers.findLastIndex((layer) => !layer.box && layer.opacity === 1);
  return [layers[full] ?? pieceAt(film, frame), ...layers.slice(full + 1)];
}

/**
 * Where captions of this height hide least of what has to be seen whole: { place: 'top' or 'bottom', hides: { top, bottom } }
 * with the frames of the film at which each place lies on a "keep". Without any "keep" nobody can tell, and they stand below.
 */
export function captionPlace(film, high, covered = coveredBy(film.width, film.height, film.target)) {
  const bands = Object.fromEntries(['top', 'bottom'].map((place) => [place, bandOf(place, high, film.height, covered)]));
  const hides = { top: [], bottom: [] };
  let known = false;
  for (let frame = 0; frame < film.frames; frame += film.count(0.25)) for (const item of visibleAt(film, frame)) {
    if (!item.keep || !item.media?.video) continue;
    known = true;
    const [w, h, , y] = boxOf(item, film.width, film.height);
    const [, from, , to] = keptIn(item, w, h, Math.min(1, (frame - item.start) / item.frames)).map((value) => value * h + y);
    for (const place of ['top', 'bottom']) if (Math.min(to, bands[place].bottom) - Math.max(from, bands[place].top) > 0.012 * film.height) hides[place].push(frame);
  }
  return { place: known && hides.top.length <= hides.bottom.length ? 'top' : 'bottom', hides, known };
}

/** One value on one line, with spaces where a person expects them. */
export function oneLine(value) {
  if (Array.isArray(value)) return `[${value.map(oneLine).join(', ')}]`;
  if (value && typeof value === 'object') return `{ ${Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => `${JSON.stringify(key)}: ${oneLine(item)}`).join(', ')} }`;
  return JSON.stringify(value);
}

/** One piece, layer or sound on one line: a change is one line, and a person can read the cut from top to bottom. */
export function writeJson(file, data) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const parts = Object.entries(data).filter(([, value]) => value !== undefined).map(([key, value]) => {
    const rows = Array.isArray(value) ? value.map((item) => `\n    ${oneLine(item)}`) : value && typeof value === 'object' && Object.values(value).some((item) => item && typeof item === 'object' && !Array.isArray(item)) ? Object.entries(value).map(([name, item]) => `\n    ${JSON.stringify(name)}: ${oneLine(item)}`) : null;
    if (!rows?.length) return `  ${JSON.stringify(key)}: ${oneLine(value)}`;
    return `  ${JSON.stringify(key)}: ${Array.isArray(value) ? `[${rows.join(',')}\n  ]` : `{${rows.join(',')}\n  }`}`;
  });
  fs.writeFileSync(file, `{\n${parts.join(',\n')}\n}\n`);
}
