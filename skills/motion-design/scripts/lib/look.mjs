/**
 * Pictures that show movement to someone who cannot watch it: frames in a row, poses on top of each other, and the timing as
 * a drawing. Used by render-motion.mjs and motion-check.mjs.
 *
 * A source is { args, fps, count, grid }: args make ffmpeg read it, for example ['-framerate', '30', '-i', 'frames/%05d.png'].
 * grid is for films whose frames do not come evenly: the filter that lays them on even times, with a comma at its end.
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
 */
export async function measureChange(source) {
  const [w, h] = THUMB;
  const change = [];
  const empty = [];
  let first = null;
  let before = null;
  const apart = (a, b) => { let sum = 0; for (let i = 0; i < a.length; i += 1) sum += Math.abs(a[i] - b[i]); return (sum * 4) / 3 / a.length; };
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
    empty.push(high[3] === 0 ? 'clear' : high.every((value, c) => value - low[c] < 5) ? 'flat' : '');
    first ??= frame;
    before = frame;
  });
  return { change, empty, seam: before ? apart(before, first) : 0 };
}

/** Below this, two frames look the same: a 160th of the picture has hardly changed. */
export const STILL = 0.004;

/** The stretches in which something moves: [{ from, to }] in frames. Pauses shorter than `gap` frames do not count. */
export function movements(change, gap = 4) {
  const found = [];
  change.forEach((value, i) => {
    if (value <= STILL) return;
    if (found.length && i - found.at(-1).to <= gap) found.at(-1).to = i;
    else found.push({ from: i - 1, to: i });
  });
  // A compressed film breathes a little at some frames, also when nothing moves.
  return found.filter(({ from, to }) => to - from > 3 || Math.max(...change.slice(from + 1, to + 1)) > 0.02);
}

/** The beats of a part of a scene. The one that is running when it begins belongs to it, too. */
export const beatsIn = (beats, from, until) => beats.filter((beat, i) => beat.at < until && (beats[i + 1]?.at ?? Infinity) > from).map((beat) => ({ ...beat, at: Math.max(beat.at, from) }));

/** What the rows of the sheets are about: the beats of the scene, or where something moves when it has none. */
export function sectionsOf({ change, fps, beats = [], gap, zero = 0 }) {
  const last = change.length - 1;
  if (!beats.length) return movements(change, gap).map(({ from, to }, i) => ({ name: `movement ${i + 1}`, note: '', from, to }));
  return beats.flatMap(({ name, at, note }, i) => {
    const from = Math.min(last, Math.max(0, Math.round((at - zero) * fps) - 1));
    const until = i + 1 < beats.length ? Math.min(last, Math.round((beats[i + 1].at - zero) * fps)) : last;
    let to = until;
    while (to > from && change[to] <= STILL) to -= 1;
    return to > from ? [{ name, note, from, to }] : [];
  });
}

const spread = (from, to, count) => [...new Set(Array.from({ length: count }, (_, i) => Math.round(from + ((to - from) * i) / Math.max(1, count - 1))))];

/**
 * Writes the frames with these numbers as small pictures and returns number → path. They are marked as sRGB: ffmpeg would write
 * the film's own curve into the PNG, and the browser that draws the sheet would then shift every colour.
 */
export async function pick(source, numbers, folder, width) {
  const wanted = [...new Set(numbers)].sort((a, b) => a - b);
  fs.mkdirSync(folder, { recursive: true });
  await ffmpeg(['-v', 'error', '-y', ...source.args, '-fps_mode', 'passthrough', '-vf', `${source.grid ?? ''}select=${wanted.map((n) => `eq(n\\,${n})`).join('+')},scale=min(${width}\\,iw):-2:flags=area+accurate_rnd+full_chroma_int,format=rgba,setparams=color_trc=iec61966-2-1:color_primaries=bt709`, path.join(folder.replaceAll('%', '%%'), '%04d.png')]);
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

/**
 * name-overview: up to 24 frames over the whole length. name-moves: for every section seven moments and all of them in one
 * picture. every: also name-frames, each single frame. zero is the time of the first frame when this is only a part of a scene:
 * then all numbers are those of the whole scene. Returns the file names.
 */
export async function lookSheets(browser, { source, sections, beats = [], folder, name, width, height, clear = false, every = false, zero = 0 }) {
  const scratch = workFolder();
  const last = source.count - 1;
  const time = (n) => `${(zero + n / source.fps).toFixed(2)} s`;
  const beatAt = (n) => beats.findLast(({ at }) => at <= zero + n / source.fps + 0.0005)?.name;
  // A row of four keeps wide pictures large enough to read; upright ones are narrow, so eight fit.
  const columns = width >= height * 1.2 ? 4 : width >= height * 0.9 ? 6 : 8;
  const overview = spread(0, last, Math.min(source.count, columns * (columns === 4 ? 6 : 3)));
  const rows = sections.map((section) => ({ ...section, numbers: spread(section.from, section.to, columns === 6 ? 11 : 7) }));
  const pictures = await pick(source, [...overview, ...rows.flatMap((row) => row.numbers), ...(every ? Array.from({ length: Math.min(source.count, 480) }, (_, i) => i) : [])], scratch, Math.round(1600 / columns));
  const cell = (n) => ({ image: pictures.get(n), badge: n + Math.round(zero * source.fps), text: time(n) });
  const names = await sheetsInto(browser, { folder, name: `${name}-overview`, title: `${name} · ${zero ? `${time(0)} to` : 'the whole length ·'} ${zero ? `${time(source.count)} · ${source.count} frames` : `${source.count} frames, ${time(source.count)}`}`, columns, clear, cells: overview.map((n) => ({ ...cell(n), note: beatAt(n) })) });
  const cells = [];
  for (const [i, { name: section, note, numbers }] of rows.entries()) {
    const all = await onionSkin(numbers.map((n) => pictures.get(n)), path.join(scratch, `all-${i}.png`));
    cells.push(...numbers.map((n, k) => ({ ...cell(n), note: k ? '' : [section, note].filter(Boolean).join(' · ') })));
    cells.push({ image: all, badge: 'all', text: `${section}, the last pose full` });
    while (cells.length % columns) cells.push({ image: pictures.get(numbers.at(-1)), text: '(the last one again)' });
  }
  names.push(...await sheetsInto(browser, { folder, name: `${name}-moves`, title: `${name} · each movement from its start to its end, and all poses in one picture`, columns, rows: columns === 8 ? 4 : 6, clear, cells }));
  if (every) names.push(...await sheetsInto(browser, { folder, name: `${name}-frames`, title: `${name} · every frame`, columns: columns === 4 ? 6 : 10, rows: 8, clear, cells: Array.from({ length: Math.min(source.count, 480) }, (_, n) => cell(n)) }));
  return names;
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
  for (const [i, { name: beat, at }] of beats.entries()) parts.push(`<line x1="${x(at)}" x2="${x(at)}" y1="${y - 6}" y2="BOTTOM" stroke="#e5007a" stroke-opacity=".55"/><text x="${x(at) + 4}" y="${y - 10 - (i % 2) * 16}" fill="#ff6bb0">${escapeHtml(beat)} ${+at.toFixed(2)}</text>`);
  for (const row of moves) {
    if (row.start >= zero + seconds || row.start + row.spread + row.seconds <= zero) continue;
    const what = `${row.what}${row.count > 1 ? ` ×${row.count}` : ''} · ${Object.entries(row.props).map(([prop, [a, b]]) => `${prop} ${a} → ${b}`).join(', ')}`;
    const fits = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
    parts.push(`<text x="${left - 12}" y="${y + 14}" text-anchor="end">${escapeHtml(fits(what, 62))}</text>`);
    if (row.spread) parts.push(`<rect x="${x(row.start)}" y="${y + 2}" width="${Math.max(2, x(row.start + row.spread + row.seconds) - x(row.start))}" height="16" rx="3" fill="#6ea8fe" fill-opacity=".35"/>`);
    parts.push(`<rect x="${x(row.start)}" y="${y + 2}" width="${Math.max(2, x(row.start + row.seconds) - x(row.start))}" height="16" rx="3" fill="#6ea8fe"/>`);
    const [begin, end] = [x(row.start), x(row.start + row.spread + row.seconds)];
    const room = end < width - 190;
    parts.push(`<text x="${room ? end + 6 : begin - 6}" y="${y + 14}" fill="#ffd479"${room ? '' : ' text-anchor="end"'}>${row.seconds.toFixed(2)} s ${escapeHtml(row.ease)}</text>`);
    y += 24;
  }
  const most = Math.max(...change, 0.001);
  y += 70;
  parts.push(`<text x="${left - 12}" y="${y - 4}" text-anchor="end">change in each frame</text>`);
  const bar = Math.max(1, x(zero + 1 / fps) - x(zero) - 0.6);
  change.forEach((value, i) => { if (value > STILL) parts.push(`<rect x="${x(zero + i / fps).toFixed(1)}" y="${(y - (value / most) * 60).toFixed(1)}" width="${bar.toFixed(1)}" height="${((value / most) * 60).toFixed(1)}" fill="#9be28f"/>`); });
  parts.push(`<line x1="${left}" x2="${width - right}" y1="${y}" y2="${y}" stroke="#666"/>`);
  if (sound || cues.length) {
    y += 52;
    parts.push(`<text x="${left - 12}" y="${y + 4}" text-anchor="end">sound${cues.length ? ` and ${cues.length} cue${cues.length > 1 ? 's' : ''}` : ''}</text>`);
    if (sound) parts.push(`<path d="${sound.map((peak, i) => { const at = x(zero + (i / sound.length) * seconds).toFixed(1); return `M${at} ${(y - peak * 36).toFixed(1)}V${(y + peak * 36 + 0.5).toFixed(1)}`; }).join('')}" stroke="#7fd0d8"/>`);
    for (const [i, cue] of cues.entries()) parts.push(`<path d="M${x(cue.at)} ${y - 40}V${y + 40}" stroke="#ffd479" stroke-width="2"/><text x="${x(cue.at) + 5}" y="${y + 36 + (i % 3) * 16}" fill="#ffd479">${escapeHtml(cue.name)} ${cue.at.toFixed(2)}</text>`);
    y += 70;
  }
  y += 24;
  for (let t = Math.ceil(zero / step - 0.0001) * step; t <= zero + seconds + 0.0001; t += step) parts.push(`<line x1="${x(t)}" x2="${x(t)}" y1="40" y2="${y - 14}" stroke="#fff" stroke-opacity=".1"/><text x="${x(t)}" y="${y}" text-anchor="middle" fill="#9aa3af">${+t.toFixed(2)}</text>`);
  const page = await browser.newPage({ width, height: 900 });
  const html = path.join(workFolder(), 'timing.html');
  try {
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#23262b}text{font:14px system-ui;fill:#fff}</style><svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${y + 20}"><text x="16" y="28" style="font-size:19px">${escapeHtml(name)} · timing · ${+seconds.toFixed(2)} s at ${+fps.toFixed(2)} fps${loop ? ', a loop' : ''}</text>${parts.join('').replaceAll('BOTTOM', y - 14).replace(/<text ([^>]*?)fill="([^"]+)"/g, '<text $1style="fill:$2"')}</svg>`);
    await page.goto(pathToFileURL(html).href, { settle: 0 });
    await page.screenshot({ path: path.join(folder, `${name}-timing.png`), clip: { x: 0, y: 0, width, height: y + 20 } });
  } finally {
    await page.close();
  }
  return `${name}-timing.png`;
}
