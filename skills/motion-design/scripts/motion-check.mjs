#!/usr/bin/env node
/**
 * Looks at something that moves, says what is wrong with it as far as that can be measured, and draws the pictures from which
 * the rest can be judged.
 *
 *   node motion-check.mjs film.mp4                     flashes, jumps, doubled and empty frames (mp4, mov, webm, gif, webp, apng, avif);
 *                                                      in the recording of a phone's screen also where a movement hangs
 *   node motion-check.mjs film.mp4 --loop              also whether the end meets the start (a gif that repeats says so itself)
 *   node motion-check.mjs scene.html                   a scene made with assets/stage: also how far things go in one frame, how
 *                                                      long each text can be read, its size and its contrast
 *   node motion-check.mjs page.html                    an interface: what moves and how long, slow properties, loops nobody can
 *                                                      stop, and whether everything is there for people who asked for less motion
 *   node motion-check.mjs page.html --do "click #menu" --interrupt 120
 *                                                      what an action sets off, and what happens when it comes again after 120 ms
 *   node motion-check.mjs logo.svg                     an SVG that moves by itself, as a film that fills the picture
 *   node motion-check.mjs icon.json --for web,ios,android        what the players of a Lottie file will not show
 *
 * Film:    --from <s> · --until <s>    only this part of a film or scene, for long ones; the times printed are those of the whole
 * Page:    --do <steps>  "click #a; click 200,60; wait 300; press Escape; hover .card; scroll 600"
 *          --interrupt <ms>  the last step once more after so long, or another one: --interrupt "120 press Escape"
 *          --shape <name> or --size <WxH> (default: the scene's first, or 1280x800) · --seconds <n>  after the last step (default 1.5)
 *          --fps <n>  for a page the frames it is judged at; for a recorded screen the even grid its frames are laid on
 *          --film  judge a page made without assets/stage as a film
 * Lottie:  --for <list>  web, ios, android, windows (default web,ios,android) · --player <lottie.min.js>  (else the one in node_modules)
 * Rest:    --out <dir> (default motion/check) · --browser <path>
 *
 * Writes <name>-overview.jpg, -moves.jpg, -timing.png and, for a page, -spacing.png. Exit code 1: something must be fixed.
 * Needs ffmpeg with ffprobe (FFMPEG_PATH and FFPROBE_PATH name others than the installed ones) and Chrome, Edge, Brave or Chromium.
 *
 * It measures; it does not see whether a movement is beautiful, has weight or tells the story, and stripes that shimmer are not
 * found. Look at the pictures, and let a person watch it once at full size and speed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { launch, runMain, UserError } from './lib/browser.mjs';
import { findFlashes } from './lib/flash.mjs';
import { at, judgeInterface, nameIn, readSteps, record, several, short } from './lib/interface.mjs';
import { beatsIn, largestChange, lookSheets, measureChange, movements, sectionsOf, STILL, timingSheet } from './lib/look.mjs';
import { findPlayer, inspect, playerPage, readLottie } from './lib/lottie.mjs';
import { textContrast } from './lib/measure.mjs';
import { probe, tools } from './lib/media.mjs';
import { allFrames, calledAs, errorsOf, frameName, openScene, pageAt, serve, shapeOf, takeFrames, workFolder } from './lib/scene.mjs';
import { alike, spacingSheet } from './lib/spacing.mjs';
import { fastest, movementsOf, readable } from './lib/track.mjs';

const show = (file) => { const near = path.relative(process.cwd(), file); return near.startsWith('..') ? file : near || '.'; };

/** What was found: wrong must be fixed, look is worth a look, facts are just printed. */
const found = { wrong: [], look: [], facts: [] };
/** What was asked for with --from and --until. ends: the part ends before the film does. */
const part = { from: 0, ends: false };
/** Seconds since the first frame that was looked at → the time in the whole film. */
const when = (seconds) => at(part.from + seconds);
const span = (seconds) => (part.from || part.ends ? `${when(0)} to ${when(seconds)}` : at(seconds));

/** Cuts the part out of a film that is so long, and says how long the rest is. */
function takePart(o, seconds) {
  const until = Math.min(o.until ?? seconds, seconds);
  part.from = o.from ?? 0;
  part.ends = until < seconds - 0.02;
  if (until <= part.from) throw new UserError(`Nothing lies between ${part.from} s and ${until} s. The film is ${+seconds.toFixed(2)} s long.`);
  if (o.loop && (part.from || part.ends)) throw new UserError('Whether a loop closes shows only in the whole film: leave --from and --until out.');
  return until - part.from;
}

// ------------------------------------------------------------------------------------------------ frames, from a film or a page

/** Up to a quarter of a second without a change between two pictures that do move: [first still frame, how many]. */
function findHangs(change, moving) {
  const hangs = [];
  let last = 0;
  change.forEach((value, i) => {
    if (value <= moving) return;
    const still = change.slice(last + 1, i);
    if (last && still.length && still.length <= 15 && still.every((small) => small < 0.1 * Math.min(change[last], value))) hangs.push([last + 1, still.length]);
    last = i;
  });
  return hangs;
}

/** Flashes, jumps, doubled and empty frames and the seam of a loop, and the sheets. */
async function judgeFrames(browser, { source, width, height, loops, film, recorded, beats = [], moves = [], cues = [], folder, name, clear }) {
  const { fps } = source;
  const { change, still, empty, seam, hard, area } = await measureChange(source);
  const largest = Math.max(...change);
  Object.assign(source, { count: change.length, moves: largest > STILL });
  if (change.length < 2) throw new UserError('It has only one frame.');

  const { general, red } = await findFlashes({ ...source, width, height }, { loops });
  for (const [kind, result] of [['Flashes', general], ['Red flashes', red]]) if (result.fails) found.wrong.push(`${kind}: more than three in one second on a large part of the picture, ${result.spans.map(([a, b]) => `${when(a)} to ${when(b)}`).join(', ')}. This can cause seizures: leave it out, make it much smaller, or lower its contrast.`);
  if (!general.fails && general.flashes >= (film ? 2.5 : 3)) found.look.push(`The picture flashes ${general.flashes} times within a second around ${when(general.at)}. Three are the limit.`);

  if (film) {
    const runs = movements(change, still);
    const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;
    const doubled = [];
    const jumps = [];
    const hangs = recorded ? findHangs(change, Math.max(0.08, largest * 0.1)) : [];
    for (let i = 2; i < change.length - 2; i += 1) {
      const near = [change[i - 1], change[i + 1]];
      const usual = middle([change[i - 2], change[i - 1], change[i + 1], change[i + 2]]);
      // Not where a movement creeps to its end: there a frame without a change is normal.
      if (Math.min(...near) > Math.max(0.08, largest * 0.1) && change[i] < 0.1 * Math.min(...near)) doubled.push(i);
      else if (change[i] > 6 && change[i] > 5 * usual && change[i] > 3 * Math.max(...near) && !hangs.some(([n, frames]) => n + frames === i)) jumps.push(i);
    }
    const gaps = doubled.slice(1).map((n, i) => n - doubled[i]);
    const usual = middle(gaps);
    if (hangs.length) found.look.push(`The movement hangs at ${several(hangs.map(([n, frames]) => `${when(n / fps)} for ${Math.round((frames * 1000) / fps)} ms`))}. The app did not draw in time, or the recorder left pictures out: record it again before you look for the cause in the code.`);
    else if (doubled.length >= 3 && gaps.filter((gap) => gap === usual).length >= gaps.length * 0.6) found.look.push(`Every ${usual === 2 ? 'second' : `${usual}th`} frame repeats the one before: this was made at ${+((fps * (usual - 1)) / usual).toFixed(2)} frames a second and stutters at ${+fps.toFixed(2)}. Render it at its real rate, unless it is meant to move in steps.`);
    else if (doubled.length) found.look.push(`The movement stands still for one frame at ${several(doubled.map((n) => when(n / fps)))}.`);
    if (jumps.length) found.look.push(`The picture changes all at once at ${several(jumps.map((n) => when(n / fps)))}: a cut, or something that should have moved.`);
    const holes = empty.flatMap((is, i) => (is && i > 0 && i < empty.length - 1 && !empty.slice(0, i).every(Boolean) && !empty.slice(i).every(Boolean) ? [i] : []));
    if (holes.length) found.look.push(`${holes.length} empty frame${holes.length > 1 ? 's' : ''} in the middle, from ${when(holes[0] / fps)}.`);
    if (empty[0] === 'flat' && !part.from) found.look.push('The first frame is empty. It is what people see before the film plays, so choose a cover or start with something there. Only a title that will lie on top of another film begins like this.');
    const rests = runs.slice(1).map((run, i) => [runs[i].to, run.from]).filter(([a, b]) => (b - a) / fps >= 0.4);
    const stands = change.length / fps - (runs.at(-1)?.to ?? 0) / fps; // the still end
    const end = part.ends ? `${when(change.length / fps - stands)} to ${when(change.length / fps)}` : `the last ${at(stands)}`;
    found.facts.push(`Rests: ${several([...rests.map(([a, b]) => `${when(a / fps)} to ${when(b / fps)}`), ...(stands >= 0.4 && runs.length ? [end] : [])], 6) || 'none longer than 0.4 s'}`);
    // A third of a second later: until then the last movement creeps to its end, and the compression makes up for what it left out.
    const from = change.length - Math.floor((stands - 0.3) * fps);
    if (source.squeezed && runs.length && stands >= 0.6) {
      const most = await largestChange(source, { from, width, height, transparent: clear });
      found.facts.push(`Still end: ${most > 2 ? `from frame to frame single pixels change by up to ${most} of 255` : 'it really stands, no pixel changes by more than 2 of 255'}`);
      if (most > 24) found.look.push(`The end does not stand still: until the last frame single pixels change by up to ${most} of 255. The film is pressed too hard, or its frames were drawn anew each time. Use one picture for the whole rest, with a key frame where it begins; render-motion.mjs does that.`);
    }

    if (loops) {
      const beside = [change[1], change.at(-1)];
      const near = (beside[0] + beside[1]) / 2;
      if (Math.min(...beside) > 0.02 && seam < Math.min(...beside) * 0.25) found.wrong.push('The loop stops for one frame: its last frame is the first one again. A loop of n frames shows frames 0 to n-1, never n.');
      else if (seam > Math.max(near * 2.5, 0.15) && (hard > 3 || seam > 2)) found.wrong.push(`The loop jumps: its last frame does not lead into the first (a step of ${seam.toFixed(1)}, where its neighbours are ${near.toFixed(1)}).`);
      else if (largest > 0.2 && near < largest * 0.15 && runs[0]?.from <= 1 && runs.at(-1).to >= change.length - 2) found.look.push('The loop closes, but everything slows down to a stop at the seam, so it reads as one beat for each turn and not as one flowing movement.');
      else found.facts.push('Loop: the last frame leads into the first');
    }
  }
  const zero = part.from;
  const sections = sectionsOf({ change, still, fps, beats, gap: recorded ? 16 : undefined, zero }); // a movement that hangs is still one movement
  const sheets = await lookSheets(browser, { source, sections, change, beats, folder, name, width, height, area, clear, zero });
  sheets.push(await timingSheet(browser, { folder, name, seconds: change.length / fps, fps, loop: loops, beats, moves, cues, change, zero }));
  return sheets;
}

/**
 * Takes a gif, webp, apng or avif apart the way a browser shows it, into frames of equal length. ffmpeg cannot read every moving
 * webp, and the frames of such files may each stand for another time.
 */
async function unpack(browser, file, folder) {
  const server = await serve(file);
  const page = await browser.newPage({ width: 200, height: 200 });
  try {
    await page.goto(server.url, { settle: 0 });
    const { count, forever } = await page.evaluate(async () => {
      const answer = await fetch(location.href);
      window.decoder = new ImageDecoder({ data: await answer.arrayBuffer(), type: answer.headers.get('content-type') });
      await decoder.tracks.ready;
      await decoder.completed;
      return { count: decoder.tracks.selectedTrack.frameCount, forever: decoder.tracks.selectedTrack.repetitionCount === Infinity };
    });
    if (count < 2) throw new UserError(`${show(file)} is a still picture.`);
    const lengths = [];
    let size;
    for (let i = 0; i < count; i += 1) {
      const frame = await page.evaluate(async (frameIndex) => {
        const { image } = await decoder.decode({ frameIndex });
        const canvas = new OffscreenCanvas(image.displayWidth, image.displayHeight);
        canvas.getContext('2d').drawImage(image, 0, 0);
        const bytes = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
        let text = '';
        for (let k = 0; k < bytes.length; k += 32768) text += String.fromCharCode(...bytes.subarray(k, k + 32768));
        return { data: btoa(text), ms: image.duration / 1000, size: [canvas.width, canvas.height] };
      }, i);
      fs.writeFileSync(path.join(folder, `one-${i}.png`), Buffer.from(frame.data, 'base64'));
      lengths.push(frame.ms);
      size = frame.size;
    }
    if (/\.gif$/i.test(file) && Math.min(...lengths) <= 10) found.wrong.push('Some frames stand for 10 ms or less. Browsers show such frames for 100 ms, so it plays far too slowly: 20 ms (50 fps) is the shortest.');
    const shown = lengths.map((ms) => (ms <= 10 ? 100 : ms));
    const total = shown.reduce((sum, ms) => sum + ms, 0);
    const [low, high] = [Math.min(...shown), Math.max(...shown)];
    const even = high - low <= 15; // a gif counts in steps of 10 ms, so 30 fps is a mixture of 30 and 40
    // Encoders keep a picture that does not change as one long frame. The rate is that of the others, whose lengths are rounded.
    const single = shown.filter((ms) => ms <= low + 15);
    const length = single.reduce((sum, ms) => sum + ms, 0) / single.length;
    const usual = [60, 50, 30, 25, 24, 20, 15, 12, 10].find((rate) => Math.abs(1000 / rate - length) < (single.length > 9 ? 1 : 0.7));
    const fps = usual ?? (even ? 1000 / length : Math.min(50, 1000 / low));
    let from = 0;
    const ends = shown.map((ms) => (from += ms));
    const frames = even ? count : Math.round((total / 1000) * fps);
    for (let i = 0; i < frames; i += 1) {
      const which = even ? i : ends.findIndex((end) => end > ((i + 0.5) * 1000) / fps);
      fs.copyFileSync(path.join(folder, `one-${which}.png`), path.join(folder, frameName(i)));
    }
    return { fps, width: size[0], height: size[1], forever };
  } finally {
    server.close();
    await page.close();
  }
}

async function checkFilm(browser, file, o, folder, name) {
  const report = (width, height, source, loops) => console.log(`${show(file)} · ${width}x${height} · ${span(source.count / source.fps)} · ${source.count} frames, ${+source.fps.toFixed(2)} fps${loops ? ' · repeats' : ''}`);
  if (/\.(gif|a?png|webp|avif)$/i.test(file)) {
    const temp = workFolder();
    const { fps, width, height, forever } = await unpack(browser, file, temp);
    const count = fs.readdirSync(temp).filter((one) => /^\d+\.png$/.test(one)).length;
    const seconds = takePart(o, count / fps);
    const source = { args: ['-framerate', String(fps), '-start_number', String(Math.round(part.from * fps)), '-t', String(seconds), '-i', allFrames(temp)], fps, squeezed: true };
    const loops = (o.loop || forever) && !part.from && !part.ends;
    const sheets = await judgeFrames(browser, { source, width, height, loops, film: true, folder, name });
    report(width, height, source, loops);
    return sheets;
  }
  const { video, duration } = await probe(file);
  if (!video) throw new UserError(`${show(file)} has no picture.`);
  const seconds = o.from || o.until ? takePart(o, video.duration ?? duration) : 0;
  const cut = seconds ? ['-t', String(seconds), '-ss', String(part.from)] : [];
  // A recorded screen has no even frames. On an even grid the times are right, and a frame the phone left out shows as standing still.
  const fps = o.fps ?? (video.uneven && video.fps === video.average ? 60 : video.fps.value);
  // A picture that does not change is one long frame, which would reach beyond the end of a part.
  const grid = video.uneven || o.fps ? `fps=${fps}:start_time=0,${seconds ? `trim=duration=${seconds},` : ''}` : '';
  if (video.uneven) found.facts.push(`The frames do not come evenly, as in recordings of a screen: read as ${+fps.toFixed(2)} a second (--fps changes that)`);
  if (video.hdr) found.look.push(`An HDR film (${video.hdr}). It is read here like an ordinary one: its colours look paler than on an HDR screen, and flashes have limits of their own there (WCAG 2.3.1), which this does not measure.`);
  const reader = video.alpha && { vp9: 'libvpx-vp9', vp8: 'libvpx' }[video.codec]; // only these see the transparency
  const source = { args: [...(reader ? ['-c:v', reader] : []), ...cut, '-i', file], fps, grid, squeezed: true };
  const sheets = await judgeFrames(browser, { source, width: video.width, height: video.height, loops: o.loop, film: true, recorded: video.uneven, folder, name, clear: video.alpha });
  report(video.width, video.height, source, o.loop);
  return sheets;
}

// ------------------------------------------------------------------------------------------------ pages

function describeMovement(move, fps, zero = 0) {
  const time = (frame) => ((frame - zero) / fps).toFixed(2);
  return `${time(move.from)} to ${time(move.to)} s  ${nameIn(move.name, 40)}  ${Math.round(move.travel)} px${move.returns ? ' there and back' : ''}${move.way > move.travel * 1.3 ? ` on a way of ${Math.round(move.way)}` : ''}, largest step ${Math.round(move.largest)} px (${Math.round(move.share * 100)} %) at ${time(move.at)}${move.over > 0.02 ? `, goes ${Math.round(move.over * 100)} % too far and comes back` : ''}`;
}

/** What was measured as bars for the timing picture, for scenes that paint with draw() and for any other page. */
const asRows = (moves, fps) => moves.slice(0, 12).map((move) => ({ what: `${nameIn(move.name, 40)} · ${Math.round(move.travel)} px`, count: 1, start: part.from + move.from / fps, seconds: (move.to - move.from) / fps, spread: 0, ease: '', props: {} }));

/** Movement of a film: is each frame close enough to the one before, and does it come to rest softly? */
function judgeSteps(moves, tracks, fps, { width, height }) {
  const pops = moves.filter((move) => move.travel > width * 0.04 && move.share > 0.25 && move.largest > Math.min(width, height) * 0.02 && move.to - move.from > 1);
  const sizeAt = (move) => { const box = move.boxes[move.at - move.from]; return Math.max(box[2] - box[0], box[3] - box[1], 24); };
  const far = moves.filter((move) => !pops.includes(move) && move.largest > sizeAt(move) * 1.1 && move.largest > width * 0.03);
  const list = (some, tell) => several(some.sort((a, b) => b.share - a.share).map((move) => `${nameIn(move.name)} (${tell(move)} at ${when(move.at / fps)})`), 3);
  if (pops.length) found.look.push(`Does more than a quarter of its way in one frame, so it pops: ${list(pops, (move) => `${Math.round(move.share * 100)} %, ${Math.round(move.largest)} px`)}. At ${fps} fps give it more time, or a calmer start than an interface curve has.`);
  if (far.length) found.look.push(`Jumps farther than its own size from one frame to the next, so the eye sees several of it: ${list(far, (move) => `${Math.round(move.largest)} px`)}. Slow it down, or render with --blur 12.`);

  // Our own working rule for films of 24 to 30 frames a second, in a picture whose shorter side is 1080: a large shape goes up to 40 px in
  // one frame, and what comes to rest was already slower than 20.
  const unit = Math.min(width, height) / 1080;
  const speeds = fastest(tracks);
  if (speeds.length) found.facts.push(`Fastest: a corner of ${nameIn(speeds[0].name)}, ${Math.round(speeds[0].step)} px in one frame at ${when(speeds[0].at / fps)}`);
  if (fps > 30 || Math.min(width, height) < 400) return; // what is so small stands in a page and does not fill a screen
  const fast = speeds.filter(({ name, step, size }) => step > 40 * unit && size[0] > 160 * unit && size[1] > 50 * unit && ![...pops, ...far].some((move) => move.name === name));
  if (fast.length) found.look.push(`Large and fast, so at ${fps} fps one sees single pictures: ${several(fast.map(({ name, step, at: frame }) => `${nameIn(name)} (${Math.round(step)} px in one frame at ${when(frame / fps)})`), 3)}. Up to ${Math.round(40 * unit)} px look like movement here. Give it more time or a shorter way, or render with --blur 12.`);
  const dead = moves.filter(({ id, to, steps }) => {
    const [before, last] = steps.slice(-2);
    // It may stop between two frames: then the last step is a part of the one before it.
    const speed = steps.length > 1 && before >= 0.9 * (steps.at(-3) ?? 0) ? Math.max(before, last) : last;
    return steps.length > 1 && speed >= 20 * unit && tracks[id].frames[to + 1]?.[5];
  });
  if (dead.length) found.look.push(`Stops dead, from full speed to nothing: ${several(dead.map((move) => `${nameIn(move.name)} (${Math.round(Math.max(...move.steps.slice(-2)))} px in one frame, then none, at ${when(move.to / fps)})`), 3)}. What lands settles: a few pixels too far and back within 3 to 5 frames, or a small tilt.`);
}

/**
 * Texts of a film: is there time to read them, one after the other? Our own working rule: 3 words a second (180 a minute) and at
 * least 0.83 s are comfortable, more than 5 words a second cannot be read by anyone who did not write them. What people want to keep
 * (a price, a date, an hour, a number to call, an address on the web) takes longer: 0.2 s a word and 2 s on top.
 */
const KEPT = /\p{Sc}\s?\d|\d\s?\p{Sc}|(?<![\d.,:])\d{1,2}[:.]\d{2}(?![\d.,:]|\s?%)|\b\d{1,2}[./]\d{1,2}[./]\d|(?:\d[\s()/.-]{0,2}){7,}|\b\d{1,2}(?:st|nd|rd|th|\.)? (?:Jan|Feb|Mar|Apr|May|June?|July?|Aug|Sep|Oct|Nov|Dec)[a-z]*\b|\b(?:Jan|Feb|Mar|Apr|May|June?|July?|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}\b|\bwww\.|[a-z0-9-]\.(?:com|org|net|app)\b/u;
function judgeTexts(texts, { seconds, loops, width, height }) {
  const shorter = Math.min(width, height);
  const readers = {}; // one for each language: whoever reads the Burmese line does not need the English one
  const late = [];
  const small = [];
  const hidden = [];
  const first = (text) => text.runs[0]?.from ?? 0;
  for (const text of [...texts].sort((a, b) => first(a) - first(b))) {
    const words = `“${short(text.text, 40)}” (${text.words} word${text.words === 1 ? '' : 's'})`;
    if (text.from === null) {
      const elsewhere = texts.some((other) => other.text === text.text && other.from !== null); // an echo, or a strip of it
      if (!elsewhere && !text.cutOff) found.wrong.push(`${words} can never be read: it is never still, whole and in sight at the same moment.`);
      continue;
    }
    found.facts.push(`Text  ${several(text.runs.filter((run) => run.seconds >= 0.2 || run.from === text.from).map((run) => `${run.from.toFixed(2)} to ${(run.from + run.seconds).toFixed(2)} s`))}  ${words}${text.cutOff ? ', goes on outside this part and is not judged' : ''}`);
    if (!text.cutOff && !(loops && text.total >= seconds * 0.98)) {
      const needs = Math.max(0.83, text.words / 3);
      const line = `${words} can be read for ${at(text.seconds)} and needs about ${at(needs)}.`;
      // Someone reads one text after the other, each as soon as it is there for long enough.
      const takes = Math.max(0.4, text.words / 3);
      const free = readers[text.lang] ?? 0;
      const chance = text.runs.find((run) => Math.max(free, run.from) + takes <= run.from + run.seconds + 0.1);
      const done = readers[text.lang] = Math.max(free, (chance ?? text).from) + takes;
      if (text.seconds < Math.max(0.25, text.words / 5)) found.wrong.push(line);
      else if (text.seconds < needs - 0.05) found.look.push(`${line} Less is possible only for one to three words in a place where the eye already is.`);
      else if (KEPT.test(text.text) && text.seconds < 1.95 + text.words * 0.2) found.look.push(`${words} can be read for ${at(text.seconds)}. People want to keep a price, a date, an hour, a number or an address: 0.2 s a word and 2 s on top, here ${at(2 + text.words * 0.2)}.`);
      else if (!chance) late.push(`${words} at ${at(done)}, and it leaves at ${at(text.from + text.seconds)}`);
    }
    if (text.size < shorter * 0.026) small.push(`${words} is ${Math.round(text.size)} px high`);
    const air = text.size * 0.4; // a line is higher than its letters
    if (height > width * 1.5 && text.box && (text.box[0] + air < height * 0.14 || text.box[1] - air > height * 0.75)) hidden.push(words);
  }
  if (small.length) found.look.push(`Too small on a phone: ${several(small, 3)}, on a picture of ${shorter}. Our own working rule is 3 % of the shorter side, ${Math.round(shorter * 0.03)} px.`);
  if (hidden.length) found.look.push(`Stories, reels and shorts may put their own buttons and names over ${several(hidden, 3)}: keep words out of the top 14 % and the bottom 25 %.`);
  if (late.length) found.look.push(`Too much to read in the time: someone who reads one text after the other gets through ${late[0]}${late.length > 1 ? `; ${late.length - 1} more come after that` : ''}.`);
}

/** Of a part only the texts that show up in it, at the times of the whole film. What a border cuts off says nothing about its time. */
function inPart({ samples, beside }, texts) {
  if (!part.from && !part.ends) return texts;
  const seen = (sample) => (sample?.texts ?? []).filter(([, opacity, share]) => opacity > 0.05 && share > 0.02).map(([id]) => id);
  const ever = new Set(samples.flatMap(seen));
  const both = (one, other) => seen(one).filter((id) => seen(other).includes(id));
  const cutOff = new Set([...both(beside.before, samples[0]), ...both(samples.at(-1), beside.after)]);
  return texts.filter(({ id }) => ever.has(id)).map((text) => ({ ...text, cutOff: cutOff.has(text.id), from: text.from === null ? null : text.from + part.from, runs: text.runs.map((run) => ({ ...run, from: run.from + part.from })) }));
}

async function checkPage(browser, target, o, folder, name) {
  const server = await serve(target);
  const temp = workFolder();
  try {
    // ---- what is it?
    const asked = o.shape ?? o.size;
    const first = await openScene(browser, server.url, asked && /^\d+x\d+$/.test(asked) ? shapeOf(asked) : { width: 1280, height: 800 });
    const { scene, warnings, missing } = first;
    await first.to(0);
    const [broken] = errorsOf(first);
    await first.close();
    if (broken) throw new UserError(broken);
    found.wrong.push(...missing);
    const film = scene.stage || o.film || /\.svg$/i.test(target);
    const shape = asked ? shapeOf(asked, scene.shapes) : film ? shapeOf(Object.keys(scene.shapes)[0] ?? 'wide', scene.shapes) : { name: '', width: 1280, height: 800 };
    const called = calledAs(name, shape, scene);
    const view = { width: shape.width, height: shape.height, shape: scene.stage ? shape.name : undefined, mobile: !film && shape.width < 600 };
    const steps = readSteps(o.do);
    if (o.interrupt && !steps.length) throw new UserError('--interrupt needs an action before it: --do "click #menu"');
    const fps = o.fps ?? (film ? scene.fps ?? 30 : 60);
    const length = o.seconds ?? (film ? scene.seconds : steps.length ? 1.5 : Math.min(6, Math.max(1, (scene.loop ? 3 : scene.seconds ?? 2) + 0.2)));
    if (!length) throw new UserError('How long is it? The page does not say: add --seconds 4');
    if (!film && (o.from || o.until)) throw new UserError('--from and --until are for films. An interface is judged from its action on: --do "click #menu" --seconds 2');
    const seconds = film ? takePart(o, length) : length;
    const loops = (o.loop ?? scene.loop ?? false) && !part.from && !part.ends;
    if (seconds > 120) throw new UserError('More than two minutes. Check it in parts, --from 0 --until 60, or check the rendered film.');

    // ---- run it
    const page = await openScene(browser, server.url, view);
    let sheets;
    let run;
    if (film) {
      for (const warning of warnings) found.look.push(warning);
      const count = Math.round(seconds * fps);
      const times = Array.from({ length: count }, (_, i) => part.from * 1000 + (loops ? (i * seconds * 1000) / count : (i * 1000) / fps));
      const before = Array.from({ length: Math.round(part.from * fps) }, (_, i) => (i * 1000) / fps);
      const [recorded] = await Promise.all([
        record(page, { fps, seconds, ...part }),
        takeFrames(() => openScene(browser, server.url, view), { times, before, folder: temp }), // full size: below that Chrome draws edges a shade differently from frame to frame
      ]);
      run = recorded;
      const listed = scene.moves.length ? scene.moves : asRows(movementsOf(run.tracks), fps);
      sheets = await judgeFrames(browser, { source: { args: ['-framerate', String(fps), '-i', allFrames(temp)], fps }, width: shape.width, height: shape.height, loops, film, beats: beatsIn(scene.beats, part.from, part.from + seconds), moves: listed, cues: scene.cues.filter((cue) => cue.at >= part.from && cue.at < part.from + seconds), folder, name: called });
    } else {
      run = await record(page, { fps, seconds, steps, interrupt: o.interrupt, pictures: temp, settle: Math.min(6000, (scene.loop ? 1 : scene.seconds ?? 1) * 1000 + 300) });
      const source = { args: ['-framerate', String(fps / 2), '-i', allFrames(temp)], fps: fps / 2 };
      sheets = await judgeFrames(browser, { source, width: shape.width, height: shape.height, loops: false, film: false, folder, name: called });
      run.moved = source.moves;
    }
    found.wrong.push(...errorsOf(page));
    const moves = movementsOf(run.tracks);
    console.log(`${show(target)} · ${shape.width}x${shape.height} · ${film ? `${span(seconds)} at ${fps} fps${loops ? ' · a loop' : ''}` : `${steps.length ? `after ${o.do}` : 'after loading'}, ${at(seconds)}${steps.filter(({ verb }) => verb !== 'wait').length > 1 ? ' · 0 s is the last action' : ''}`}`);
    const zero = film ? -part.from * fps : run.actedAt;
    const lines = alike(moves).sort(([a], [b]) => a.from - b.from).map((group) => `  ${describeMovement(group[0], fps, zero)}${group.length > 1 ? `; ${group.length - 1} more like it${group.at(-1).to > group[0].to ? ` until ${((group.at(-1).to - zero) / fps).toFixed(2)} s` : ''}` : ''}`);
    for (const line of lines.slice(0, 14)) console.log(line);
    if (lines.length > 14) console.log(`  … and ${lines.length - 14} more`);
    if (moves.length) sheets.push(await spacingSheet(browser, { folder, name: called, moves, fps, first: Math.round(part.from * fps), width: shape.width, height: shape.height, ground: path.join(temp, frameName((film ? run.samples.length : Math.ceil(run.samples.length / 2)) - 1)) }));

    if (film) {
      judgeSteps(moves, run.tracks, fps, shape);
      const texts = inPart(run, readable(run.samples, run.texts, fps, Math.min(shape.width, shape.height) * 0.02));
      judgeTexts(texts, { seconds, loops, ...shape });
      await judgeContrast(browser, () => openScene(browser, server.url, view), texts);
    } else {
      await judgeInterface(found, { quiet: () => launch({ browser: o.browser, args: ['--force-prefers-reduced-motion'] }), url: server.url, page, view, run, moves, moved: run.moved, fps, steps, seconds });
    }
    await page.close();
    return sheets;
  } finally {
    server.close();
  }
}

/** Contrast of each text of a film at the middle of the time it can be read. */
async function judgeContrast(browser, open, texts) {
  const moments = [...new Set(texts.filter((text) => text.from !== null).map((text) => Math.round((text.from + text.seconds / 2) * 4) / 4))].slice(0, 5);
  if (!moments.length) return;
  const lens = await browser.newPage({});
  const said = new Set();
  for (const moment of moments) {
    const page = await open();
    await page.to(moment * 1000);
    const there = texts.filter(({ runs }) => runs.some((run) => run.from <= moment && run.from + run.seconds >= moment)).map(({ text }) => text.replace(/\s+/g, ''));
    for (const item of await textContrast(page, lens)) {
      if (!there.some((text) => text.includes(item.text.replace(/\s+/g, '')))) continue; // behind a mask, or not there to be read
      if (!item.contrast || item.odd || item.gradientText || item.opacity < 0.85 || item.contrast.ratio >= item.need || said.has(item.text)) continue;
      said.add(item.text);
      found.wrong.push(`“${short(item.text, 40)}” has a contrast of ${item.contrast.ratio.toFixed(1)}:1 at ${at(moment)} (${item.contrast.text} on ${item.contrast.background}) and needs ${item.need}:1.`);
    }
    await page.close();
  }
  await lens.close();
}

// ------------------------------------------------------------------------------------------------ Lottie

async function checkLottie(browser, file, o, folder, name) {
  const players = (o.for ?? 'web,ios,android').split(',').map((text) => text.trim().toLowerCase());
  const unknown = players.find((player) => !['web', 'ios', 'android', 'windows'].includes(player));
  if (unknown) throw new UserError(`No player "${unknown}". There are web, ios, android and windows.`);
  const { bytes, animations, pictures } = readLottie(file);
  const player = findPlayer(o.player);
  const sheets = [];
  for (const animation of animations) {
    const { facts, missing, notes, web, pictures: used } = inspect(animation, pictures);
    const own = animations.length > 1 ? `${name}-${path.basename(animation.name, '.json')}` : name;
    const size = (n) => `${(n / 1024).toFixed(1)} KB`;
    console.log(`${show(file)}${animations.length > 1 ? ` › ${animation.name}` : ''} · ${facts.width}x${facts.height} · ${facts.seconds.toFixed(2)} s, ${facts.frames} frames at ${facts.fps} fps · ${facts.layers} layer${facts.layers === 1 ? '' : 's'} · ${size(facts.raw)}, ${size(facts.gzip)} gzipped${bytes === animation.bytes ? '' : `, the .lottie file ${size(bytes.length)}`}`);
    if (!(facts.frames > 0) || !facts.fps) { found.wrong.push('It has no length: "op" must be greater than "ip", and "fr" greater than 0.'); continue; }
    for (const { where, what, places, instead } of missing) {
      const hit = places.filter((place) => players.includes(place));
      const say = (list) => list.map((place) => ({ ios: 'iOS', android: 'Android', windows: 'Windows' })[place] ?? place).join(', ');
      if (hit.length) found.wrong.push(`“${where}” uses ${what}. Not shown by the player for ${say(hit)}: ${instead}.`);
      else found.look.push(`“${where}” uses ${what}. Not shown by the player for ${say(places)}, which you did not ask for.`);
    }
    found.look.push(...notes, ...(players.includes('web') ? web : []));
    for (const picture of used) {
      if (picture.file && picture.bytes === null) found.wrong.push(`The picture ${picture.file} is a file of its own. Put it into the export (“include in JSON”), or deliver it together with the animation.`);
      else found.look.push(`Contains a pixel picture, ${picture.width}x${picture.height}, ${size(picture.bytes)}: it does not get sharper on large screens and makes the file heavy.`);
    }
    if (facts.fps % 1) found.look.push(`The frame rate ${facts.fps} is not a whole number. Set the composition to 30 or 60 before the export.`);
    if (facts.gzip > 100 * 1024) found.look.push(`${size(facts.gzip)} is heavy for an icon or a small scene. Fewer points and layers, no pixel pictures, or a film.`);
    if (!facts.quiet && players.some((name) => name !== 'web')) found.look.push('It has no marker named “reduced motion”. With that setting iOS plays the whole animation and Android jumps to the last frame: decide which picture people should see, and set the marker or handle it in the app. On the web it plays on as well: stop it yourself.');
    if (player) {
      const temp = workFolder();
      const scale = Math.min(1, 960 / Math.max(facts.width, facts.height));
      const view = { width: Math.round(facts.width * scale), height: Math.round(facts.height * scale) };
      const server = await serve(playerPage(path.join(temp, 'page'), animation, pictures, player));
      const fps = Math.min(60, facts.fps);
      const count = Math.round(facts.seconds * fps);
      try { await takeFrames(() => openScene(browser, server.url, view), { times: Array.from({ length: count }, (_, i) => (i * 1000) / fps), folder: path.join(temp, 'frames') }); } finally { server.close(); }
      sheets.push(...await judgeFrames(browser, { source: { args: ['-framerate', String(fps), '-i', allFrames(path.join(temp, 'frames'))], fps }, ...view, loops: o.loop, film: true, folder, name: own }));
    } else found.look.push('No web player was found, so nobody has looked at it yet: npm i lottie-web in the project, or --player <path to lottie.min.js>.');
  }
  return sheets;
}

// ------------------------------------------------------------------------------------------------ start

await runMain(async () => {
  let parsed;
  const text = ['shape', 'size', 'seconds', 'from', 'until', 'fps', 'do', 'interrupt', 'for', 'player', 'out', 'browser'];
  try {
    parsed = parseArgs({ allowPositionals: true, options: { ...Object.fromEntries(text.map((name) => [name, { type: 'string' }])), loop: { type: 'boolean' }, film: { type: 'boolean' }, help: { type: 'boolean' } } });
  } catch (error) {
    throw new UserError(`${error.message.split(/\.?(?: |$|\n)(?=[A-Z]|$)/)[0]}. See --help.`);
  }
  const { values: o, positionals } = parsed;
  if (o.help) { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim()); return 0; }
  if (positionals.length !== 1) throw new UserError('Name one film, page or Lottie file: node motion-check.mjs scene.html. See --help.');
  for (const name of ['seconds', 'fps', 'until']) if (o[name] !== undefined && !((o[name] = Number(o[name])) > 0)) throw new UserError(`--${name} takes a number above 0.`);
  if (o.from !== undefined && !((o.from = Number(o.from)) >= 0)) throw new UserError('--from takes a time in seconds.');
  if (o.interrupt !== undefined) {
    const [, ms, action] = o.interrupt.match(/^\s*(\d+)\s*(.*)$/) ?? [];
    if (!(ms > 0)) throw new UserError('--interrupt takes milliseconds, and perhaps another step: --interrupt "120 press Escape"');
    o.interrupt = { ms: Number(ms), item: action ? readSteps(action)[0] : null };
  }
  const [target] = positionals;
  const isUrl = /^https?:/i.test(target);
  const bare = isUrl ? new URL(target).pathname : pageAt(target).file;
  if (!isUrl && !fs.existsSync(bare)) throw new UserError(`No such file: ${target}`);
  tools();
  const folder = path.resolve(o.out ?? path.join('motion', 'check'));
  const base = path.basename(bare).replace(/\.[a-z0-9]+$/i, '');
  const above = path.basename(path.dirname(bare));
  const name = (/^(index|scene|)$/i.test(base) && !isUrl ? above : base || 'page').replace(/[<>:"|?*#%]/g, '-');
  const browser = await launch({ browser: o.browser });
  let sheets;
  try {
    const check = isUrl || /\.(x?html?|svg)$/i.test(bare) ? checkPage : /\.(json|lottie)$/i.test(bare) ? checkLottie : checkFilm;
    if (check === checkLottie && (o.from || o.until)) throw new UserError('--from and --until are for films. A Lottie file is checked as a whole.');
    sheets = await check(browser, check === checkPage ? target : bare, o, folder, name);
  } finally {
    await browser.close();
  }
  for (const line of found.facts) console.log(`  ${line}`);
  if (sheets.length) console.log(`Look at ${sheets.map((sheet) => show(path.join(folder, sheet))).join(', ')}`);
  for (const line of [...new Set(found.look)]) console.log(`Worth a look: ${line}`);
  for (const line of [...new Set(found.wrong)]) console.log(`Must be fixed: ${line}`);
  if (!found.wrong.length) console.log('Nothing that must be fixed was measured. Now look at the pictures.');
  return found.wrong.length ? 1 : 0;
});
