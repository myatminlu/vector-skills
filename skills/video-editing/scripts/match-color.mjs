/**
 * Two cameras, one colour. Reads the same thing in both pictures (a wall, a shirt, the same person's skin) and works out the
 * "color" that makes the second recording look like the first. Closer than comparing two pictures by looking at them.
 *
 *   node match-color.mjs edit/edit.json camA@1:20 camB@0:33       1. a picture of both with a grid: choose what is in both
 *   node match-color.mjs edit/edit.json camA@1:20 camB@0:33 --same 0.73,0.18=0.70,0.20 --same 0.45,0.6=0.41,0.7
 *                                                                 2. the values: place in camA = place in camB, across,down
 *
 * The first recording is the one that looks right. Names are those in "sources"; the times count in the recordings, as on the
 * sheets of media-report.mjs. Without edit.json name two files: footage/a.mov@1:20 footage/b.mov@0:33.
 * One place sets brightness, warmth and tint. With two or three places (light, dark, coloured) contrast and saturation follow.
 *
 * Writes match-<name>.jpg beside edit.json, prints the line for edit.json and changes nothing. Needs ffmpeg, and Chrome, Edge or
 * another Chromium. It compares numbers, not moods: evening light that is meant to be warm stays warm only if you leave it alone.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { UserError, launch } from './lib/browser.mjs';
import { QUIET, gridded } from './lib/draw.mjs';
import { oneLine, openMedia, readEdit, run, show, workFolder } from './lib/edit.mjs';
import { develop, lookTable } from './lib/look.mjs';
import { clock, ffmpeg, seconds } from './lib/media.mjs';
import { inFilter, readAs } from './lib/picture.mjs';
import { drawSheets } from './lib/sheet.mjs';

const WIDTH = 900;

await run(async () => {
  let options;
  try {
    options = parseArgs({ allowPositionals: true, options: { same: { type: 'string', multiple: true, default: [] }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) { throw new UserError(`${error.message}. See --help.`); }
  const { values, positionals } = options;
  if (values.help || !positionals.length) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  const edit = /\.json$/i.test(positionals[0]) ? path.resolve(positionals.shift()) : null;
  if (positionals.length !== 2) throw new UserError('Name two recordings with a time each: first the one that looks right, then the one to change. For example camA@1:20 camB@0:33');
  const pairs = values.same.map((text) => {
    const numbers = text.split(/[=,]/).map(Number);
    if (!/^[\d., ]+=[\d., ]+$/.test(text) || numbers.length !== 4 || numbers.some((value) => !(value >= 0 && value <= 1))) throw new UserError(`--same ${text}: write two places from 0 to 1, across,down in the first picture = across,down in the second, like 0.73,0.18=0.70,0.20`);
    return [numbers.slice(0, 2), numbers.slice(2)];
  });
  const folder = edit ? path.dirname(edit) : path.resolve('edit');
  fs.mkdirSync(folder, { recursive: true });
  const work = workFolder(folder, '.match-');
  let browser;
  try {
    const [right, other] = await Promise.all(positionals.map((text) => picture(text, edit && readEdit(edit).sources, folder, work)));
    browser = await launch();
    const marks = (which, { width, height }) => pairs.map((pair, i) => { const [x, y] = [pair[which][0] * width, pair[which][1] * height]; return `<rect x="${x - width * 0.02}" y="${y - width * 0.02}" width="${width * 0.04}" height="${width * 0.04}" fill="none" stroke="#ffd400" stroke-width="3"/><text x="${x + width * 0.026}" y="${y + 9}" font-size="26" font-weight="700" font-family="sans-serif" fill="#ffd400" stroke="#000" stroke-width="4" style="paint-order:stroke">${i + 1}</text>`; }).join('');
    const cell = async (shot, color, which, badge, note) => {
      const [jpg, svg] = ['jpg', 'svg'].map((ending) => path.join(work, `${badge.replace(/\W+/g, '-')}.${ending}`));
      const look = develop(shot.profile, color);
      const out = Buffer.alloc(shot.data.length);
      for (let i = 0; i < out.length; i += 3) look([shot.data[i] / 65535, shot.data[i + 1] / 65535, shot.data[i + 2] / 65535]).forEach((value, k) => { out[i + k] = Math.round(value * 255); });
      await ffmpeg(['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${shot.width}x${shot.height}`, '-i', '-', '-q:v', '3', jpg], { input: out });
      fs.writeFileSync(svg, gridded(jpg, shot.width, shot.height, marks(which, shot)));
      return { image: svg, badge, text: `${shot.name} ${clock(shot.at, true).slice(0, -2)}`, note };
    };
    const sheet = async (cells) => { const [name] = await drawSheets(browser, { folder, name: `match-${other.name.replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')}`, title: 'The same thing must have the same colour. Places are [across, down], 0 to 1', cells, columns: cells.length, width: 1960, css: QUIET }); return show(path.join(folder, name)); };

    if (!pairs.length) {
      console.log(`Look at ${await sheet([await cell(right, right.color, 0, 'looks right'), await cell(other, other.color, 1, 'to change')])}\nChoose one to three plain things that are in both pictures and get the same light: a wall, a shirt, paper, the same person's skin.\nNever the skin of two different people. Then add --same across,down=across,down for each of them.`);
      return 0;
    }

    const notes = [];
    const read = (shot, [x, y], n) => {
      const patch = sample(shot, x, y);
      if (patch.spread > 0.05) notes.push(`place ${n} in ${shot.name} is not one plain colour: move it off the edge`);
      if (Math.max(...patch.mean) > 0.98 || Math.max(...patch.mean) < 0.03) notes.push(`place ${n} in ${shot.name} is ${Math.max(...patch.mean) < 0.03 ? 'black' : 'burnt out'}: there is no colour left to compare`);
      return patch.mean;
    };
    const wanted = pairs.map(([place], i) => develop(right.profile, right.color)(read(right, place, i + 1)));
    const found = pairs.map(([, place], i) => read(other, place, i + 1));
    const color = fit(other.profile, found, wanted);
    const apart = (change) => found.map((rgb, i) => Math.max(...develop(other.profile, change)(rgb).map((value, k) => Math.abs(value - wanted[i][k]) * 255)));
    const [before, after] = [apart(other.color), apart(color)].map((list) => Math.round(Math.max(...list)));
    const numbers = (rgb) => rgb.map((value) => Math.round(value * 255)).join(',');
    pairs.forEach((_, i) => console.log(`  ${i + 1}  ${right.name} ${numbers(wanted[i])} · ${other.name} ${numbers(develop(other.profile, other.color)(found[i]))} → ${numbers(develop(other.profile, color)(found[i]))}`));
    const line = `"color": ${oneLine({ ...(other.lut ? { lut: other.lut } : {}), ...color })}`;
    console.log(`${after} of 255 apart at most, ${before} before. For the source ${other.name}${Object.keys(other.color).length ? ', in place of the color it has now' : ''}:\n  ${line}`);
    if (Math.abs(color.exposure ?? 0) > 1.5 || Math.max(...['warmth', 'tint', 'contrast', 'saturation'].map((key) => Math.abs(color[key] ?? 0))) > 50) notes.push('a very large change: do the places really show the same thing in the same light?');
    if (after > 8) notes.push('one setting does not make all places alike: different light in the two pictures, or not the same thing. Take the place that matters most, usually the skin');
    if (notes.length) console.log(notes.map((note) => `  - ${note}`).join('\n'));
    console.log(`\nLook at ${await sheet([await cell(right, right.color, 0, 'looks right'), await cell(other, other.color, 1, 'now'), await cell(other, color, 1, 'then', line)])}, then at a cut between the two in the preview.`);
    return 0;
  } finally {
    await browser?.close();
    fs.rmSync(work, { recursive: true, force: true });
  }
});

/** One picture of a recording as numbers, before any correction, together with what edit.json says about its colour. */
async function picture(text, sources, folder, work) {
  const [, name, time] = text.match(/^(.+?)(?:@([\d:.]+))?$/);
  if (sources && !sources[name]) throw new UserError(`There is no source "${name}" in edit.json (there are ${Object.keys(sources).join(', ')}).`);
  const file = path.resolve(sources ? folder : '.', sources?.[name].file ?? name);
  const media = await openMedia(file);
  if (media.kind !== 'film') throw new UserError(`${text} is not a film. Photos are corrected by eye with "color", or in an image program.`);
  const at = time ? seconds(time) : media.duration / 2;
  if (!(at <= media.duration)) throw new UserError(`${text}: this recording is ${clock(media.duration, true)} long.`);
  const { video } = media;
  const [width, height] = [WIDTH, Math.round((WIDTH * video.height) / video.width / 2) * 2];
  const { lut, ...color } = sources?.[name].color ?? {};
  const profile = { transfer: video.transfer, primaries: video.primaries };
  // As in the film: the table of a camera maker comes first, the corrections after it.
  const tables = lut ? [video.hdr ? lookTable(profile) : null, path.resolve(folder, lut)].filter(Boolean).map((entry, i) => { if (!entry.startsWith('LUT_3D_SIZE')) return entry; const cube = path.join(work, `${i}.cube`); fs.writeFileSync(cube, entry); return cube; }) : [];
  const parts = [];
  await ffmpeg(['-v', 'error', '-ss', at.toFixed(3), '-i', file, '-map', '0:V:0', '-frames:v', '1', '-vf', [`scale=${width}:${height}:flags=area+accurate_rnd+full_chroma_int${readAs(video)}`, 'format=gbrp10le', ...tables.map((cube) => `lut3d=file=${inFilter(cube)}`), 'format=rgb48le'].join(','), '-f', 'rawvideo', '-'], { onData: (part) => parts.push(part) });
  const bytes = Buffer.concat(parts);
  if (bytes.length < width * height * 6) throw new UserError(`${text}: there is no picture at this time.`);
  return { name: sources ? name : path.basename(name).replace(/\.\w+$/, ''), at, width, height, color, lut, profile: lut ? {} : profile, data: new Uint16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + width * height * 6)) };
}

/** The mean colour of a small square (4 % of the width), and how much the points in it differ. */
function sample({ data, width, height }, x, y) {
  const half = Math.round(width * 0.02);
  const [cx, cy] = [Math.round(x * width), Math.round(y * height)].map((value, axis) => Math.min([width, height][axis] - half, Math.max(half, value)));
  const points = [];
  for (let b = cy - half; b < cy + half; b += 1) for (let a = cx - half; a < cx + half; a += 1) points.push([0, 1, 2].map((k) => data[(b * width + a) * 3 + k] / 65535));
  const mean = [0, 1, 2].map((k) => points.reduce((sum, point) => sum + point[k], 0) / points.length);
  return { mean, spread: Math.max(...mean.map((value, k) => Math.sqrt(points.reduce((sum, point) => sum + (point[k] - value) ** 2, 0) / points.length))) };
}

/** The smallest change that brings the found colours to the wanted ones: tries steps in every direction, then smaller ones. */
function fit(profile, found, wanted) {
  const steps = { exposure: 0.5, warmth: 20, tint: 20, ...(found.length > 1 ? { contrast: 16, saturation: 16 } : {}) };
  // Contrast and saturation cost a little, so that they stay at 0 unless the colours really ask for them.
  const cost = (change) => { const look = develop(profile, change); return found.reduce((sum, rgb, i) => sum + look(rgb).reduce((all, value, k) => all + ((value - wanted[i][k]) * 255) ** 2, 0), 0) + ((change.contrast ?? 0) / 10) ** 2 + ((change.saturation ?? 0) / 10) ** 2; };
  let best = Object.fromEntries(Object.keys(steps).map((key) => [key, 0]));
  let least = cost(best);
  for (let size = 1; size > 0.002; size /= 2) for (let moved = true; moved;) {
    moved = false;
    for (const key of Object.keys(steps)) for (const way of [1, -1]) {
      const limit = key === 'exposure' ? 4 : 100;
      const next = { ...best, [key]: Math.max(-limit, Math.min(limit, best[key] + way * size * steps[key])) };
      const now = cost(next);
      if (now < least - 1e-6) { [best, least, moved] = [next, now, true]; }
    }
  }
  return Object.fromEntries(Object.entries(best).map(([key, value]) => [key, Number(value.toFixed(key === 'exposure' ? 2 : 0))]).filter(([, value]) => value));
}
