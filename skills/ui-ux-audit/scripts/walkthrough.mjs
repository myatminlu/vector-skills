#!/usr/bin/env node
/**
 * Turns a screen recording of someone using or reviewing a product into evidence: one picture of every different screen,
 * contact sheets to look through, and a timeline that puts what was said next to what was on screen.
 *
 *   node walkthrough.mjs review.mov                             every different screen, with times, long stays and returns
 *   node walkthrough.mjs review.mov --transcript review.srt     the same, and what was on the screen at every remark
 *   node walkthrough.mjs review.mov --strip 0:44-0:50           what happened in these seconds, twice a second, on one sheet
 *   node walkthrough.mjs review.mov --at 1:28,5:37.5,12:04      full-size stills for the report
 *
 * Options: --out <dir> (default ux-audit/walkthrough) · --max <n> most pictures to keep (default 120) · --browser <path>
 *          --columns <n> pictures in a row of a sheet: fewer are larger (default 4, for an upright recording 6)
 *
 * The transcript is .srt, .vtt, or Whisper .json. Writes timeline.md, timeline.json, screens/*.jpg, sheet-*.jpg, and with a
 * transcript said/*.jpg and said-*.jpg; with --at only stills/*.png, with --strip only strip-*.jpg.
 * Needs ffmpeg and ffprobe. Any build will do.
 *
 * A long stay or a return to an earlier screen is a place to look, not yet a finding: people also stop to read or talk.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { launch, resultPath, runMain, UserError } from './lib/browser.mjs';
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

/** Lines of a transcript that belong together: until the sentence ends, a pause comes, or 12 seconds are over. */
function remarksOf(cues) {
  const remarks = [];
  for (const cue of cues) {
    const last = remarks.at(-1);
    if (last && cue.start - last.end < 0.8 && cue.end - last.start < 12 && !/[.!?။…]["”’]?$/.test(last.text)) { last.end = cue.end; last.text += ` ${cue.text}`; } else remarks.push({ start: cue.start, end: cue.end, text: cue.text });
  }
  return remarks;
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
    parsed = parseArgs({ allowPositionals: true, options: { out: { type: 'string', default: 'ux-audit/walkthrough' }, transcript: { type: 'string' }, at: { type: 'string' }, strip: { type: 'string' }, columns: { type: 'string' }, max: { type: 'string', default: '120' }, browser: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) {
    throw new UserError(error.message);
  }
  const { values, positionals: [file] } = parsed;
  if (values.help || !file) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  const out = resultPath(values.out);
  const { video, audio, duration } = await probe(file);
  if (!video) throw new UserError(`${file} has no picture.`);
  const info = { duration, width: video.width, height: video.height, sound: audio.length > 0 };
  const wide = info.width >= info.height;
  const columns = Number(values.columns ?? (wide ? 4 : 6));
  if (!(columns >= 1 && columns <= 12)) throw new UserError('--columns needs a number from 1 to 12.');
  const show = (name) => path.relative(process.cwd(), path.join(out, name));

  if (values.strip) {
    const [from, to] = values.strip.split('-').map(seconds);
    if (!(to > from) || from >= duration) throw new UserError('--strip takes two times, such as 0:44-0:50.');
    const step = Math.max(0.5, (Math.min(to, duration) - from) / 40);
    const times = Array.from({ length: Math.floor((Math.min(to, duration) - from) / step) + 1 }, (_, i) => from + i * step).filter((time) => time < duration - 0.05);
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-strip-'));
    const browser = await launch({ browser: values.browser });
    try {
      const cells = await inTurns(times.map((time, i) => async () => { const image = path.join(folder, `${i}.jpg`); await grab(file, time, image, { width: 1200, video }); return { image, text: clock(time, true).replace(/00$/, '') }; }));
      const sheets = await drawSheets(browser, { folder: out, name: `strip-${clock(from).replaceAll(':', '-')}`, columns, rows: 4, cells });
      console.log(`${times.length} pictures, one every ${Math.round(step * 10) / 10} s\n→ ${sheets.map(show).join(', ')}`);
    } finally {
      await browser.close();
      fs.rmSync(folder, { recursive: true, force: true });
    }
    return 0;
  }

  if (values.at) {
    const times = values.at.split(',').filter(Boolean).map(seconds);
    const late = times.find((time) => time > info.duration);
    if (late !== undefined) throw new UserError(`${clock(late)} is after the end (${clock(info.duration)}).`);
    fs.mkdirSync(path.join(out, 'stills'), { recursive: true });
    const names = await inTurns(times.map((time) => async () => {
      const name = `${clock(time).replaceAll(':', '-')}${time % 1 ? `.${String(Math.round((time % 1) * 10))}` : ''}.png`;
      await grab(file, Math.min(time, Math.max(0, duration - 0.1)), path.join(out, 'stills', name), { video });
      return show(path.join('stills', name));
    }));
    console.log(names.join('\n'));
    return 0;
  }

  const cues = values.transcript ? readTranscript(values.transcript) : null;
  const limit = Number(values.max);
  if (!(limit >= 2)) throw new UserError('--max needs a number of 2 or more.');
  console.error(`… reading ${clock(info.duration)} of ${info.width} × ${info.height} video`);
  const samples = await sample(file, info);
  const screens = findScreens(samples, limit);
  for (const screen of screens) {
    screen.file = screen.sameAs ? screens[screen.sameAs - 1].file : `${String(screen.n).padStart(3, '0')}-${clock(screen.at).replaceAll(':', '-')}.jpg`;
    screen.said = cues?.filter((cue) => { const middle = (cue.start + cue.end) / 2; return middle >= screen.start && middle < screen.end; }).map((cue) => cue.text).join(' ') ?? null;
    screen.long = screen.end - screen.start >= LONG_STAY && !screen.said;
  }
  const pictures = screens.filter((screen) => !screen.sameAs);

  // A remark is about what the person had in front of them while speaking, and the screen often changes in the middle of
  // it: a picture from its beginning, from every new screen in it, and from its middle, as far as they differ.
  const remarks = cues ? remarksOf(cues) : [];
  const sampleAt = (time) => samples[Math.min(samples.length - 1, Math.max(0, Math.round(time * RATE)))];
  for (const remark of remarks) {
    remark.screens = screens.filter((screen) => screen.start < remark.end && screen.end > remark.start).map((screen) => screen.n);
    const middle = (remark.start + remark.end) / 2;
    const times = [remark.start + 0.2, ...screens.filter((screen) => screen.start > remark.start && screen.start < remark.end - 0.5).map((screen) => screen.start + 0.5), middle].sort((a, b) => a - b);
    remark.pictures = times.filter((time, i) => i === times.length - 1 || difference(sampleAt(time), sampleAt(times[i + 1])) > 0.002).map((time) => ({ time, file: `${clock(time, true).replace(/\d\d$/, '').replaceAll(':', '-')}.jpg` }));
  }
  const spoken = remarks.flatMap((remark, i) => remark.pictures.map((picture, n) => ({ ...picture, text: n ? '' : remark.text, badge: i + 1 })));

  // Pictures of an earlier run would mix with the new ones. Only files this script named are removed.
  const clear = (folder, pattern) => { fs.mkdirSync(folder, { recursive: true }); for (const name of fs.readdirSync(folder)) if (pattern.test(name)) fs.rmSync(path.join(folder, name)); };
  clear(path.join(out, 'screens'), /^\d{3}(-\d+){2,3}\.jpg$/);
  clear(out, /^(sheet|said)(-\d+)?\.jpg$/);
  if (spoken.length) clear(path.join(out, 'said'), /^\d+(-\d+){1,2}\.\d\.jpg$/);
  const latest = Math.max(0, info.duration - 0.2);
  await inTurns([
    ...pictures.map((screen) => () => grab(file, Math.min(screen.at, latest), path.join(out, 'screens', screen.file), { width: 1600, video })),
    ...spoken.map((picture) => () => grab(file, Math.min(picture.time, latest), path.join(out, 'said', picture.file), { width: 1600, video })),
  ]);
  const browser = await launch({ browser: values.browser });
  let sheets;
  let talk;
  try {
    sheets = await drawSheets(browser, { folder: out, name: 'sheet', columns, rows: wide ? 4 : 3, quality: 82, cells: pictures.map((screen) => ({ image: path.join(out, 'screens', screen.file), badge: screen.n, text: `${clock(screen.at)}${screen.long ? ` · ${Math.round(screen.end - screen.start)} s` : ''}` })) });
    talk = await drawSheets(browser, { folder: out, name: 'said', columns, rows: wide ? 3 : 2, quality: 82, cells: spoken.map((picture) => ({ image: path.join(out, 'said', picture.file), badge: picture.badge, text: `${clock(picture.time)} ${picture.text}` })) });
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
    '', `Look at ${[...talk, ...sheets].map((name) => `\`${name}\``).join(', ')} first, then open single pictures. They show the recording as it is, with every name and number in it: keep this folder to yourself.`, '',
    ...(remarks.length ? ['## What was said', '', '| Remark | From | To | Words | On screen | Pictures |', '|---|---|---|---|---|---|',
      ...remarks.map((remark, i) => `| ${i + 1} | ${clock(remark.start)} | ${clock(remark.end)} | ${remark.text.replaceAll('|', '\\|')} | ${remark.screens.join(', ')} | ${remark.pictures.map((picture) => `\`said/${picture.file}\``).join(', ')} |`), '', '## What was on the screen', ''] : []),
    '| # | From | For | Picture | Notes |', '|---|---|---|---|---|',
    ...screens.map((s) => `| ${s.n} | ${clock(s.start)} | ${Math.round(s.end - s.start)} s | \`screens/${s.file}\` | ${[s.returnTo && `back to ${s.returnTo}`, s.long && (cues ? 'silent' : 'long')].filter(Boolean).join(', ')} |`),
  ];
  fs.writeFileSync(path.join(out, 'timeline.md'), `${lines.join('\n')}\n`);
  fs.writeFileSync(path.join(out, 'timeline.json'), `${JSON.stringify({ file: path.basename(file), ...info, screens: screens.map(({ n, start, end, at, file: picture, returnTo, long: longStay, said }) => ({ n, start, end, at, picture, returnTo, longStay, said })), ...(cues ? { remarks: remarks.map(({ start, end, text, screens: on, pictures: shown }) => ({ start, end, text, screens: on, pictures: shown.map((picture) => `said/${picture.file}`) })) } : {}) }, null, 2)}\n`);
  console.log(`${pictures.length} different screens, ${returns} returns, ${stays}${remarks.length ? `, ${remarks.length} remarks` : ''}\n→ ${[show('timeline.md'), ...[...talk, ...sheets].map(show)].join(', ')}`);
  return 0;
});
