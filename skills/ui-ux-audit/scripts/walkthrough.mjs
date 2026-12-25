#!/usr/bin/env node
/**
 * Turns a screen recording of someone using or reviewing a product into evidence: one picture of every different screen,
 * contact sheets to look through, and a timeline that puts what was said next to what was on screen.
 *
 *   node walkthrough.mjs review.mov                             every different screen, with times, long stays and returns
 *   node walkthrough.mjs review.mov --transcript review.srt     the same, with the words (.srt, .vtt, or Whisper .json)
 *   node walkthrough.mjs review.mov --at 1:28,5:37.5,12:04      full-size stills for the report
 *
 * Options: --out <dir> (default ux-audit/walkthrough) · --max <n> most pictures to keep (default 120) · --browser <path>
 *
 * Writes timeline.md, timeline.json, screens/*.jpg and sheet-*.jpg; with --at only stills/*.png.
 * Needs ffmpeg and ffprobe. Any build will do.
 *
 * A long stay or a return to an earlier screen is a place to look, not yet a finding: people also stop to read or talk.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { launch, runMain, UserError } from './lib/browser.mjs';
import { clock, ffmpeg, grab, inTurns, probe, readTranscript, seconds } from './lib/media.mjs';
import { drawSheets } from './lib/sheet.mjs';

const RATE = 2; // samples per second
const LONG_STAY = 6; // seconds on one screen

/** Two tiny grey pictures per second, enough to see that a screen changed and not that the pointer moved. */
async function sample(file, info) {
  const width = info.width >= info.height ? 128 : 72;
  const height = Math.max(2, Math.round((width * info.height) / info.width));
  const size = width * height;
  const read = async (from, length) => {
    const { stdout: bytes } = await ffmpeg(['-v', 'error', '-hwaccel', 'auto', '-ss', String(from), '-t', String(length), '-i', file, '-an', '-sn', '-vf', `fps=${RATE},scale=${width}:${height}:flags=area,format=gray`, '-f', 'rawvideo', '-']);
    const count = Math.floor(bytes.length / size);
    if (!count) throw new UserError(`ffmpeg found no picture in ${file}.`);
    // Every part must hold exactly its share, or the times after it would drift.
    return Array.from({ length: Math.ceil(length * RATE) }, (_, i) => bytes.subarray(Math.min(i, count - 1) * size, (Math.min(i, count - 1) + 1) * size));
  };
  // Long recordings are read in parts side by side: decoding is what takes the time.
  const parts = info.duration > 120 ? Math.min(4, os.availableParallelism()) : 1;
  const share = Math.ceil(info.duration / parts);
  const starts = Array.from({ length: parts }, (_, i) => i * share).filter((from) => from < info.duration);
  return (await Promise.all(starts.map((from) => read(from, Math.min(share, info.duration - from))))).flat();
}

/** Share of the picture that is clearly different. */
function difference(a, b) {
  let changed = 0;
  for (let i = 0; i < a.length; i += 1) if (Math.abs(a[i] - b[i]) > 14) changed += 1;
  return changed / a.length;
}

/**
 * A new screen starts when the picture differs from the last one and has come to rest, or keeps moving for 4 s.
 * A screen that was there before points back to it. The picture is taken at the end of the stay, when fields are filled
 * in and messages are up. When there are more different screens than `limit`, small changes stop counting.
 */
function findScreens(samples, limit) {
  for (let threshold = 0.008; ; threshold *= 1.3) {
    const stays = [{ first: 0, from: 0 }];
    let movingSince = null;
    for (let i = 1; i < samples.length; i += 1) {
      if (difference(samples[i], samples[stays.at(-1).first]) <= threshold) { movingSince = null; continue; }
      movingSince ??= i;
      const atRest = difference(samples[i], samples[i - 1]) <= threshold / 2;
      if (atRest || i - movingSince >= 4 * RATE) { stays.push({ first: i, from: movingSince }); movingSince = null; }
    }
    const originals = [];
    const screens = stays.map(({ first, from }, i) => {
      const end = stays[i + 1]?.from ?? samples.length;
      const last = Math.max(first, end - 1);
      const same = originals.find((earlier) => difference(samples[earlier.last], samples[last]) <= threshold);
      if (!same) originals.push({ n: i + 1, last });
      return { n: i + 1, at: last / RATE, start: from / RATE, end: end / RATE, returnTo: same && same.n < i ? same.n : null, sameAs: same?.n ?? null };
    });
    if (originals.length <= limit) return screens;
  }
}

await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: { out: { type: 'string', default: 'ux-audit/walkthrough' }, transcript: { type: 'string' }, at: { type: 'string' }, max: { type: 'string', default: '120' }, browser: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) {
    throw new UserError(error.message);
  }
  const { values, positionals: [file] } = parsed;
  if (values.help || !file) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  const out = path.resolve(values.out);
  const { video, audio, duration } = await probe(file);
  if (!video) throw new UserError(`${file} has no picture.`);
  const info = { duration, width: video.width, height: video.height, sound: audio.length > 0 };

  if (values.at) {
    const times = values.at.split(',').filter(Boolean).map(seconds);
    const late = times.find((time) => time > info.duration);
    if (late !== undefined) throw new UserError(`${clock(late)} is after the end (${clock(info.duration)}).`);
    fs.mkdirSync(path.join(out, 'stills'), { recursive: true });
    const names = await inTurns(times.map((time) => async () => {
      const name = `${clock(time).replaceAll(':', '-')}${time % 1 ? `.${String(Math.round((time % 1) * 10))}` : ''}.png`;
      await grab(file, time, path.join(out, 'stills', name));
      return path.relative(process.cwd(), path.join(out, 'stills', name));
    }));
    console.log(names.join('\n'));
    return 0;
  }

  const cues = values.transcript ? readTranscript(values.transcript) : null;
  const limit = Number(values.max);
  if (!(limit >= 2)) throw new UserError('--max needs a number of 2 or more.');
  console.error(`… reading ${clock(info.duration)} of ${info.width} × ${info.height} video`);
  const screens = findScreens(await sample(file, info), limit);
  for (const screen of screens) {
    screen.file = screen.sameAs ? screens[screen.sameAs - 1].file : `${String(screen.n).padStart(3, '0')}-${clock(screen.at).replaceAll(':', '-')}.jpg`;
    screen.said = cues?.filter((cue) => { const middle = (cue.start + cue.end) / 2; return middle >= screen.start && middle < screen.end; }).map((cue) => cue.text).join(' ') ?? null;
    screen.long = screen.end - screen.start >= LONG_STAY && !screen.said;
  }
  const pictures = screens.filter((screen) => !screen.sameAs);

  fs.mkdirSync(path.join(out, 'screens'), { recursive: true });
  // Pictures of an earlier run would mix with the new ones. Only files this script named are removed.
  for (const name of fs.readdirSync(path.join(out, 'screens'))) if (/^\d{3}(-\d+){2,3}\.jpg$/.test(name)) fs.rmSync(path.join(out, 'screens', name));
  await inTurns(pictures.map((screen) => () => grab(file, Math.min(screen.at, Math.max(0, info.duration - 0.2)), path.join(out, 'screens', screen.file), { width: 1600 })));
  const browser = await launch({ browser: values.browser });
  let sheets;
  try {
    const wide = info.width >= info.height;
    sheets = await drawSheets(browser, { folder: out, name: 'sheet', columns: wide ? 4 : 8, rows: wide ? 4 : 3, quality: 82, cells: pictures.map((screen) => ({ image: path.join(out, 'screens', screen.file), badge: screen.n, text: `${clock(screen.at)}${screen.long ? ` · ${Math.round(screen.end - screen.start)} s` : ''}` })) });
  } finally {
    await browser.close();
  }

  const returns = screens.filter((screen) => screen.returnTo).length;
  const long = screens.filter((screen) => screen.long).length;
  const stays = cues ? `${long} silent stays of ${LONG_STAY} s or more` : `${long} stays of ${LONG_STAY} s or more`;
  const lines = [
    '# Walkthrough', '',
    `\`${path.basename(file)}\`: ${clock(info.duration)}, ${info.width} × ${info.height}, ${pictures.length} different screens, ${returns} returns to an earlier one, ${stays}.`,
    ...(cues ? [] : ['', info.sound ? 'The recording has sound and no transcript was given. If someone speaks in it, get the words first: they say what the picture cannot.' : 'The recording has no sound.']),
    '', `Look at ${sheets.map((name) => `\`${name}\``).join(', ')} first, then open single screens.`, '',
    '| # | From | For | Picture | Notes | Said |', '|---|---|---|---|---|---|',
    ...screens.map((s) => `| ${s.n} | ${clock(s.start)} | ${Math.round(s.end - s.start)} s | \`screens/${s.file}\` | ${[s.returnTo && `back to ${s.returnTo}`, s.long && (cues ? 'silent' : 'long')].filter(Boolean).join(', ')} | ${(s.said ?? '').replaceAll('|', '\\|')} |`),
  ];
  fs.writeFileSync(path.join(out, 'timeline.md'), `${lines.join('\n')}\n`);
  fs.writeFileSync(path.join(out, 'timeline.json'), `${JSON.stringify({ file: path.basename(file), ...info, screens: screens.map(({ n, start, end, at, file: picture, returnTo, long: longStay, said }) => ({ n, start, end, at, picture, returnTo, longStay, said })) }, null, 2)}\n`);
  console.log(`${pictures.length} different screens, ${returns} returns, ${stays}\n→ ${path.relative(process.cwd(), path.join(out, 'timeline.md'))}, ${sheets.length} contact sheet${sheets.length > 1 ? 's' : ''}`);
  return 0;
});
