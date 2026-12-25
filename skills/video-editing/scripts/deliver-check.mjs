/**
 * Is this file ready to go out? Measures picture, sound and container, and compares them with the numbers of the platform.
 *
 *   node deliver-check.mjs edit/final.mp4 --for youtube
 *   node deliver-check.mjs edit/final.mp4 --edit edit/edit.json --captions edit/captions/en.srt
 *
 * Options
 *   --for youtube        youtube, short, reel, story, tiktok, vertical (all three), facebook, linkedin, x, threads, podcast, web
 *                        or broadcast; the numbers are in assets/targets.json. Default: output.for in edit.json, or by the shape
 *   --edit edit.json     compares the length with the plan and with its "max", and does not complain about planned cards and fades
 *   --captions film.srt  checks that the lines fit the film and that nobody speaks without one
 *   --max 45             the longest that the film may last, in seconds or as 1:30; default: output.max in edit.json
 *   --out folder         for the picture; default beside the file, or check/ when the file lies outside this folder
 *
 * Writes <name>-check.jpg to look at: first and last pictures, places with trouble, the whole film at a glance, zones that the
 * app covers, sound. Exit code 1 when something must be fixed. Needs ffmpeg and, for the picture, Chrome, Edge or another Chromium.
 * It cannot judge the content, hear whether words are clear, or see whether lips and words fit: somebody has to watch the
 * whole film once, with sound, on the kind of device the audience uses.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { UserError, launch } from './lib/browser.mjs';
import { ROWS, coveredZone, paint, soundRows } from './lib/draw.mjs';
import { damageIn, madeFor, openMedia, planEdit, run, show, toSeconds, visibleAt, workFolder } from './lib/edit.mjs';
import { STEP, joined, listen, measure, percentile, speechIn } from './lib/hear.mjs';
import { clock, ffmpeg, inTurns } from './lib/media.mjs';
import { snapshot } from './lib/picture.mjs';
import { rimText, rimsIn, smallSize, stillness } from './lib/see.mjs';
import { escapeHtml } from './lib/sheet.mjs';
import { cuesOf } from './lib/words.mjs';

/** Grey value of a video picture → light, 0 to 1. */
const LIGHT = Float32Array.from({ length: 256 }, (_, value) => (value / 255) ** 2.4);
const pictures = (count) => `${count} picture${count === 1 ? '' : 's'}`;
const tenths = (time) => clock(Math.max(0, time), true).slice(0, -2);
const some = (list, name) => `${list.slice(0, 8).join(', ')}${list.length > 8 ? ` and ${list.length - 8} more ${name}` : ''}`;

await run(async () => {
  let options;
  try {
    options = parseArgs({ allowPositionals: true, options: { for: { type: 'string' }, edit: { type: 'string' }, captions: { type: 'string' }, max: { type: 'string' }, out: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) { throw new UserError(`${error.message}. See --help.`); }
  const { values, positionals } = options;
  if (values.help || !positionals.length) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  if (positionals.length > 1) throw new UserError('One file at a time.');
  const [file] = positionals;
  const table = JSON.parse(fs.readFileSync(new URL('../assets/targets.json', import.meta.url), 'utf8'));
  const film = values.edit ? await planEdit(values.edit) : null;
  if (values.max && !(toSeconds(values.max) > 0)) throw new UserError(`--max ${values.max}: the longest that the film may last, in seconds (45) or as 1:30.`);
  const longest = values.max ? toSeconds(values.max) : film?.max ?? null;
  const media = await openMedia(path.resolve(file));
  const { video, audio } = media;
  const tall = video && video.height > video.width;
  const purpose = values.for ?? film?.target ?? (!video ? 'podcast' : tall ? 'vertical' : 'youtube');
  const target = table.targets[purpose];
  if (!target) throw new UserError(`--for ${purpose}. Known: ${Object.keys(table.targets).join(', ')}.`);
  const takes = / and |s$/.test(target.name) ? 'take' : 'takes';
  const [must, look] = [[], []];
  let [lists, few] = [null, null];

  // ---- what the file says about itself
  const size = media.bytes / 1e9;
  if (target.gigabytes && size > target.gigabytes) must.push(`${size.toFixed(2)} GB; ${target.name} ${takes} ${target.gigabytes} GB. Render with a higher --quality number (a smaller file)`);
  if (target.seconds && (media.duration < target.seconds[0] || media.duration > target.seconds[1] + 0.05)) must.push(`${tenths(media.duration)} long; ${target.name} ${takes} ${clock(target.seconds[0])} to ${clock(target.seconds[1])}`);
  if (longest && media.duration > longest + 0.05) must.push(`${media.duration.toFixed(1)} s long, and it may last ${longest} s: ${(media.duration - longest).toFixed(1)} s have to go`);
  if (video) {
    const shape = video.width / video.height;
    if (purpose === 'youtube' && shape < 1.01 && media.duration <= table.targets.short.seconds[1]) look.push(`${video.width} × ${video.height} and no longer than 3 minutes: YouTube shows it as a Short. If that is meant, check it again with --for short; the ordinary player wants 1920 × 1080`);
    else if (target.shape && (shape < target.shape[0] - 0.01 || shape > target.shape[1] + 0.01)) must.push(`${video.width} × ${video.height} is the wrong shape for ${target.name}: ${target.size.replace('x', ' × ')} is expected. Render again with --size ${target.size} and look at the focus points`);
    else if (Math.min(video.width, video.height) < Math.min(...target.size.split('x')) * 0.66) look.push(`only ${video.width} × ${video.height}; ${target.name} shows up to ${target.size.replace('x', ' × ')}. Enlarging this file gains nothing: render from the recordings`);
    if (target.widest && Math.max(video.width, video.height) > target.widest) must.push(`${video.width} × ${video.height}: at most ${target.widest} pixels a side for ${target.name}`);
    if (!target.video.includes(video.codec)) must.push(`the picture is ${video.codec}; ${target.name} ${takes} ${target.video.join(', ')}`);
    if (video.codec === 'h264' && !/^yuvj?420p$/.test(video.pixels)) must.push(`the picture is ${video.pixels}: many phones and platforms refuse H.264 that is not yuv420p. Render again with render-edit.mjs, or add -pix_fmt yuv420p`);
    if (video.uneven) (Math.abs(1 - video.average.value / madeFor(video).value) > 0.1 ? must : look).push(`uneven frame rate (${video.average.value.toFixed(2)} on average), as phones and screen recorders write it: each player and platform makes its own guess, movement can stutter and the sound drift. Render it once with render-edit.mjs`);
    else if (video.fps.value < target.fps[0] - 0.1 || video.fps.value > target.fps[1] + 0.1) {
      if (target.fpsFixed) must.push(`${video.fps.value.toFixed(2)} frames a second; ${target.name} ${takes} ${target.fps.join(' to ')}`);
      else look.push(`${video.fps.value.toFixed(2)} frames a second; ${target.fps.join(' to ')} are usual. Right only when it was recorded that way`);
    }
    if (Math.abs(video.pixelShape - 1) > 0.001) must.push('the pixels are not square: some players show the picture squeezed');
    if (media.interlaced && purpose !== 'broadcast') must.push('the picture is interlaced: it shows combs on every screen');
    if (video.hdr) look.push(`HDR (${video.hdr}): right only when it was meant to be. YouTube makes an ordinary version itself, other apps may show it too dark or grey`);
    else if ([video.transfer, video.primaries, video.matrix].some((name) => name !== 'bt709') && Math.min(video.width, video.height) >= 700) look.push(`colour tags ${[video.transfer, video.primaries, video.matrix].map((name) => name ?? 'missing').join('/')} in place of bt709: players guess, and skin can turn a little green or red`);
    if (video.range === 'pc') look.push('full-range picture: some players show it with too much contrast');
    const bits = (video.bitrate ?? (media.bytes * 8) / media.duration) / (video.width * video.height * video.fps.value);
    if (video.codec === 'h264' && bits < 0.012) few = `very few bits (${((bits * video.width * video.height * video.fps.value) / 1e6).toFixed(1)} Mbit/s): look for blocks in dark places and movement`;
  }
  if (/mp4|mov/.test(media.format)) {
    const { late, moved, hev1 } = boxes(path.resolve(file));
    if (late) (purpose === 'web' ? must : look).push(`the index stands at the end of the file: a player has to load all of it before it can start, and several platforms ask for it in front. Without a new encoding: ffmpeg -i ${show(path.resolve(file))} -c copy -movflags +faststart fixed.mp4`);
    if (moved && !target.editLists) lists = `It has an edit list, as nearly every export has; the rules for ${target.name} ask for files without one. At worst the sound sits a few hundredths of a second off. Files from render-edit.mjs have none`;
    if (hev1) must.push('HEVC with the tag hev1: Apple players do not open it. Without a new encoding: add -c copy -tag:v hvc1');
  }
  if (!audio.length) (purpose === 'podcast' ? must : look).push('no sound at all: is that intended?');
  else {
    const [track] = audio;
    if (!target.audio.includes(track.codec.replace(/^pcm_.*/, 'pcm'))) must.push(`the sound is ${track.codec}; ${target.name} ${takes} ${target.audio.join(', ')}`);
    if (track.channels > 2) look.push(`${track.channels} channels: most apps play two. Listen to the stereo version on a phone: is the voice still clear?`);
    if (audio.length > 1) look.push(`${audio.length} sound tracks: platforms play only the first`);
    const ends = video?.duration && track.duration ? video.duration - track.duration : 0;
    if (Math.abs(ends) > 0.12) (Math.abs(ends) > 0.5 ? must : look).push(`the sound ends ${Math.abs(ends).toFixed(2)} s ${ends > 0 ? 'before' : 'after'} the picture`);
    if (video && Math.abs(media.soundStart - media.pictureStart) > 0.045) must.push(`sound and picture start ${Math.abs(media.soundStart - media.pictureStart).toFixed(3)} s apart`);
  }

  // ---- what a pair of eyes and ears would notice, as far as it can be measured
  const [seen, heard, loud, edges] = await Promise.all([video ? watch(media) : null, audio.length ? listen(media.file, { channels: audio[0].channels }) : null, audio.length ? measure(['-i', media.file]) : null, video ? lines(media) : null]);
  const spots = [];
  if (seen) {
    const { rate, frames } = seen;
    const at = (frame) => frame / rate;
    if (seen.damage === 'ends') must.push(`the file breaks off: it says ${tenths(media.duration)}, and the pictures end at ${tenths(at(frames))}. It was cut off while it was written or copied: copy it again, or render it again`);
    else if (seen.damage) must.push('the picture has damaged data: some pictures are missing or patched with their neighbours. Copy the file again, or render it again');
    if (film && Math.abs(frames - film.frames) > 0) must.push(`${frames} frames, but ${path.basename(values.edit)} plans ${film.frames}: this file belongs to another version of the cut`);
    const planned = film ? film.pieces.flatMap((piece) => [...(piece.kind !== 'film' ? [[piece.start, piece.start + piece.frames]] : []), ...(piece.join.black ? [[piece.start - piece.join.black.before, piece.start + piece.join.black.after]] : [])]).concat(film.over.filter((layer) => layer.kind !== 'film').map((layer) => [layer.start, layer.start + layer.frames]), [[0, film.fade[0]], [film.frames - film.fade[1], film.frames]]) : [];
    const free = ([from, to]) => !planned.some(([a, b]) => Math.min(b, to) - Math.max(a, from) > (to - from) * 0.5);
    for (const [from, to] of seen.black) {
      const long = at(to - from);
      if (from === 0) { if (tall || long > 1) must.push(`starts with ${long.toFixed(2)} s of black: in a feed people have scrolled on by then, and the first picture is often the cover`); else if (free([from, to])) look.push(`the first picture is black (${long.toFixed(2)} s)`); } else if (to >= frames - 1) { if (long > 3) must.push(`ends with ${long.toFixed(1)} s of black: cut it off`); } else if (free([from, to])) { (long < 0.5 ? must : look).push(`black for ${pictures(to - from)} at ${clock(at(from), true)}`); spots.push({ at: at(from), text: `black, ${pictures(to - from)}` }); }
    }
    const strays = seen.strays.filter(({ from, to }) => !seen.black.some(([a, b]) => a < to && b > from));
    for (const { from, to, back } of strays.slice(0, 12)) spots.push({ at: at(from), text: `${pictures(to - from)} unlike both sides${back ? ', then the same as before' : ''}` });
    if (strays.length) (strays.length > 12 ? look : must).push(`single pictures between two cuts at ${some(strays.map(({ from, to }) => `${clock(at(from), true)} (${to - from})`), 'places')}: usually a cut that is a few frames off. A camera flash looks the same, so look at the picture`);
    if (seen.flicker.length) must.push(`more than three flashes a second at ${some(seen.flicker.map(([from, to]) => `${tenths(at(from))}–${tenths(at(to))}`), 'places')}: that can trigger seizures (WCAG 2.3.1). Longer shots, or less contrast between them; a television station wants a certified test`);
    for (const [from] of seen.flicker.slice(0, 3)) spots.push({ at: at(from), text: 'flashes' });
    // A person who listens keeps still for a moment. A close-up in which the action stops looks like a fault after half a second.
    const stills = seen.stills.filter(([from, to]) => !seen.black.some(([a, b]) => a < to && b > from)).flatMap(([from, to]) => {
      const moving = film && visibleAt(film, Math.floor((from + to) / 2)).findLast(({ kind }) => kind === 'film');
      // Cards and photographs are meant to stand still.
      return film && !moving ? [] : [{ from: at(from), long: at(to - from), closeUp: moving && !moving.heard ? moving.media.name : null }];
    });
    const [actions, others] = [stills.filter(({ closeUp }) => closeUp), stills.filter(({ closeUp, long }) => !closeUp && long >= 1)];
    // A slide needs hardly any bits.
    if (few && others.reduce((sum, { long }) => sum + long, 0) < at(frames) * 0.5) look.push(few);
    if (actions.length) look.push(`a close-up stands still at ${some(actions.map(({ from, long, closeUp }) => `${clock(from, true).slice(0, -1)} for ${long.toFixed(1)} s (${closeUp})`), 'places')}: begin where something happens, show it shorter and go back to the speaker, or take another picture. Where it has to stay, the note to the client names it`);
    if (others.length) look.push(`the picture stands still at ${some(others.map(({ from, long }) => `${tenths(from)}–${tenths(from + long)}`), 'places')}: right for slides and screen recordings, a mistake anywhere else`);
    for (const { from } of [...actions, ...others].slice(0, 4)) spots.push({ at: from, text: 'stands still' });
    if (edges) {
      look.push(`${edges.text}, seen at ${some(edges.times.map(tenths), 'places')}: the edge of a recording, in a film it looks like a scratch. "zoom": ${edges.zoom} in its source leaves it outside`);
      spots.push({ at: edges.times[0], text: 'a line at the edge' });
    }
    if (seen.bars) look.push(`black bars in the picture (${seen.bars}): players add their own, so they cost size. Crop, or use "fit": "blur"`);
    if (seen.doubled) look.push(`every ${seen.doubled}th picture is shown twice: footage with another frame rate. Movement stutters a little; a film in the rate of the recordings would not`);
  }
  if (heard) {
    const sounding = (level) => level > -50;
    const [first, last] = [heard.levels.findIndex(sounding), heard.levels.findLastIndex(sounding)];
    if (first < 0) (film || purpose === 'podcast' ? must : look).push('the sound track is completely silent: is that intended?');
    else {
      const [before, after] = [first * STEP, (heard.levels.length - 1 - last) * STEP];
      if (before > 1.5) (before > 4 ? must : look).push(`nothing is heard for the first ${before.toFixed(1)} s`);
      if (after > 3) (after > 8 ? must : look).push(`nothing is heard in the last ${after.toFixed(1)} s`);
      const holes = joined(runs(heard.levels, (level) => level < -75, 0.15 / STEP).map(([from, to]) => [from * STEP, to * STEP]), 0).filter(([from, to]) => from > before + 0.1 && to < (last + 1) * STEP);
      if (holes.length) look.push(`complete silence at ${some(holes.map(([from, to]) => `${clock(from, true).slice(0, -1)} (${(to - from).toFixed(2)} s)`), 'places')}: a hole between two takes sounds like a fault. Room tone from the recording closes it`);
      const [left, right] = heard.sides.map((side) => percentile(side, 0.95));
      if (right !== undefined && Math.abs(left - right) > 15) must.push(`only the ${left > right ? 'left' : 'right'} side carries sound: with one earphone the film is silent. "side": "${left > right ? 'left' : 'right'}" in sources puts it in the middle`);
      else if (heard.alike < -0.3) must.push('left and right work against each other (opposite phase): on a phone with one loudspeaker the voice disappears');
      if (heard.damage && !seen?.damage) must.push('the sound has damaged places. Copy the file again, or render it again');
      if (heard.clipped > 0.05) look.push(`the sound is overdriven for ${heard.clipped.toFixed(2)} s in all`);
      else if (heard.flat) look.push('the loud parts of the sound have cut-off tops: it was too loud once (overdriven) and was turned down later. Listen to it; turning it down more does not help, only an earlier version does');
    }
    // Numbers that a client gave and that stand in edit.json count before those of the platform, as in render-edit.mjs.
    const own = values.for ? null : film;
    const [loudness, peak] = [own?.loudness ?? target.loudness, own?.peak ?? target.peak];
    const off = loud.loudness - loudness;
    const kind = typeof own?.loudness === 'number' ? ', set in edit.json' : target.strength.loudness.startsWith('official') ? '' : ', our working target: this platform publishes none';
    if (first >= 0 && Math.abs(off) > (target.tolerance ?? 1)) (off > 2 || off < -3 || !kind.includes('working') ? must : look).push(`${loud.loudness.toFixed(1)} LUFS, ${Math.abs(off).toFixed(1)} LU too ${off > 0 ? 'loud' : 'quiet'} (${loudness} for ${target.name}${kind})`);
    if (first >= 0 && loud.peak > peak + 0.3) (loud.peak > 0 ? must : look).push(`true peak ${loud.peak.toFixed(1)} dB; at most ${peak}, or the platform's own encoder distorts it`);
  }

  // ---- captions
  const speech = heard ? speechIn(heard.levels) : null;
  if (values.captions) readable(values.captions, { media, purpose, speech, spoken: film && spokenIn(film), must, look });
  else if (video && speech && speech.speech - speech.floor > 15 && !media.subtitles.length && !film?.captions) look.push('no captions given: many people watch without sound, and some cannot hear it. Pass --captions, or say that they are burned in');

  // ---- the answer
  console.log(`${show(path.resolve(file))} for ${target.name}${values.for || film?.target ? '' : ' (assumed; say --for)'}. Numbers of ${table.checked}: the platform's current page decides`);
  console.log(`  ${[clock(media.duration, true), seen && `${seen.frames} frames`, video && `${video.width} × ${video.height}`, video && `${Number(video.fps.value.toFixed(3))} a second`, video && `${video.codec} ${video.profile ?? ''} ${video.pixels}`.trim(), `${(media.bytes / 1e6).toFixed(1)} MB`, loud && (loud.peak > -90 ? `${loud.loudness.toFixed(1)} LUFS, true peak ${loud.peak.toFixed(1)} dB, range ${loud.range.toFixed(0)} LU` : 'silent')].filter(Boolean).join(' · ')}`);
  if (must.length) console.log(`\nMust be fixed:\n${must.map((text) => `  - ${text}`).join('\n')}`);
  if (look.length) console.log(`\nLook at it, or decide:\n${look.map((text) => `  - ${text}`).join('\n')}`);
  const hints = [...(target.hints ?? []), ...(lists ? [lists] : [])];
  if (hints.length) console.log(`\nWorth knowing about ${target.name}:\n${hints.map((text) => `  - ${text}`).join('\n')}`);

  const inside = !path.relative(process.cwd(), path.resolve(file)).startsWith('..');
  const folder = path.resolve(values.out ?? (inside ? path.dirname(file) : 'check'));
  const picture = path.join(folder, `${path.basename(file).replace(/\.\w+$/, '')}-check.jpg`);
  const browser = await launch().catch((error) => { console.log(`\nNo picture to look at: ${error.message}`); return null; });
  if (browser) {
    try { await draw(browser, { media, target, seen, heard, spots, must, picture, purpose }); } finally { await browser.close(); }
    console.log(`\nLook at ${show(picture)}`);
  }
  console.log(must.length ? `\nNot ready: ${must.length} thing${must.length > 1 ? 's' : ''} to fix.` : `\nReady, as far as this can be measured. A person should ${video ? 'watch it once from beginning to end, with sound' : 'listen to it once from beginning to end'}.`);
  return must.length ? 1 : 0;
});

/** Runs of values that pass the test, at least `shortest` long: [[from, to], …]. */
function runs(list, test, shortest = 1) {
  const found = [];
  let start = -1;
  for (let i = 0; i <= list.length; i += 1) {
    const yes = i < list.length && test(list[i], i);
    if (yes && start < 0) start = i;
    if (!yes && start >= 0) { if (i - start >= shortest) found.push([start, i]); start = -1; }
  }
  return found;
}

/** Lines at the edge that come back through the film: { text: 'a lighter line at …', times: [2.3, …], zoom }, or null. */
async function lines({ file, video, duration }) {
  const many = Math.max(6, Math.min(14, Math.round(duration / 4)));
  const found = await rimsIn(file, { width: video.width, height: video.height, moments: Array.from({ length: many }, (_, i) => ((i + 0.5) * duration) / many) });
  const kinds = new Map();
  for (const { at, zoom, edges } of found) for (const edge of edges) {
    const key = `${edge.name} ${Math.sign(edge.levels)}`;
    kinds.set(key, [...(kinds.get(key) ?? []), { at, zoom, edge }]);
  }
  // Once or twice it is a thing that happens to touch the edge.
  const often = [...kinds.values()].filter((list) => list.length >= 3);
  if (!often.length) return null;
  return { text: rimText({ edges: often.map(([{ edge }]) => edge) }), times: [...new Set(often.flat().map(({ at }) => at))].sort((a, b) => a - b), zoom: Math.max(...often.flat().map(({ zoom }) => zoom)) };
}

/** Looks at every picture of the film, made small and grey: black, still, doubled and stray pictures, black bars. */
async function watch({ file, video }) {
  const [wide, high] = smallSize(video);
  const [w, h] = [wide / 3, high / 3];
  const size = w * h;
  const rate = video.uneven ? video.average.value : video.fps.value;
  const [mean, top, steps] = [[], [], []]; // brightness, brightest place, difference from the picture before
  const bright = new Uint8Array(size);
  const strays = [];
  // Flashes the way WCAG 2.3.1 counts them: a place gets lighter by a tenth of white and darker again. When more than a quarter
  // of the picture does it together it is a flash; a fence that passes by does it too, but not together.
  const flashes = [];
  const [way, turn] = [new Int8Array(size), new Float32Array(size).fill(-1)];
  let together = 0;
  let [rest, before, edge] = [Buffer.alloc(0), null, null];
  const unlike = (a, b) => { let sum = 0; for (let i = 0; i < size; i += 1) sum += Math.abs(a[i] - b[i]); return sum / size; };
  const meter = stillness(rate);
  // Stands still or not is seen in the larger picture; for everything else three times three points become one.
  const smaller = (picture) => {
    const small = Buffer.alloc(size);
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      let sum = 0;
      for (let row = y * 3 * wide; row < (y * 3 + 3) * wide; row += wide) sum += picture[row + x * 3] + picture[row + x * 3 + 1] + picture[row + x * 3 + 2];
      small[y * w + x] = Math.round(sum / 9);
    }
    return small;
  };
  const onPicture = (large) => {
    meter.feed(large);
    const picture = smaller(large);
    const n = mean.length;
    let [sum, most] = [0, 0];
    for (let i = 0; i < size; i += 1) { const value = picture[i]; sum += value; if (value > most) most = value; if (value > bright[i]) bright[i] = value; }
    mean.push(sum / size);
    top.push(most);
    let changed = 0;
    for (let i = 0; i < size; i += 1) {
      const light = LIGHT[picture[i]];
      if (turn[i] < 0) { turn[i] = light; continue; }
      if (way[i] >= 0 && turn[i] - light >= 0.1 && light < 0.8) { way[i] = -1; turn[i] = light; changed -= 1; } else if (way[i] <= 0 && light - turn[i] >= 0.1 && turn[i] < 0.8) { way[i] = 1; turn[i] = light; changed += 1; } else if (way[i] >= 0 ? light > turn[i] : light < turn[i]) turn[i] = light;
    }
    together = together * 0.6 + changed / size;
    if (Math.abs(together) > 0.25) { if (Math.sign(together) !== flashes.at(-1)?.way) flashes.push({ at: n, way: Math.sign(together) }); together = 0; }
    const step = before ? unlike(picture, before) : 0;
    // A cut is a jump far above the ordinary movement of the last half second.
    const usual = [...steps.slice(-13)].sort((a, b) => a - b)[Math.floor(Math.min(13, steps.length) / 2)] ?? 0;
    if (step > Math.max(9, usual * 4)) {
      if (edge && n - edge.at <= 3) { strays.push({ from: edge.at, to: n, back: unlike(edge.before, picture) < Math.min(step, edge.step) * 0.4 }); edge = null; } else edge = { at: n, step, before: Buffer.from(before) };
    }
    steps.push(step);
    before = picture;
  };
  const { stderr } = await ffmpeg(['-v', 'error', '-i', file, '-map', '0:V:0', '-vf', `scale=${wide}:${high}:flags=area,format=gray`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], { onData: (chunk) => {
    let data = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    for (; data.length >= wide * high; data = data.subarray(wide * high)) onPicture(data.subarray(0, wide * high));
    rest = data;
  } });
  const frames = mean.length;
  if (!frames) throw new UserError(`${show(file)}: no picture could be decoded. The file is damaged; render or copy it again.`);
  const black = runs(mean, (value, i) => value < 24 && top[i] < 48);
  const moving = steps.filter((step) => step > 0.5).length;
  const twins = steps.filter((step, i) => step < 0.03 && steps[i - 1] > 0.5 && steps[i + 1] > 0.5).length;
  // Rows and columns that stay black through the whole film, equally many on both sides: a title on a dark ground has no bars.
  const dark = (cells) => { let count = 0; while (count < cells.length / 2 && cells[count] < 10) count += 1; return count; };
  const rows = Array.from({ length: h }, (_, y) => Math.max(...bright.subarray(y * w, (y + 1) * w)));
  const columns = Array.from({ length: w }, (_, x) => Math.max(...rows.map((_, y) => bright[y * w + x])));
  const [above, below, left, right] = [dark(rows), dark([...rows].reverse()), dark(columns), dark([...columns].reverse())];
  const bar = (one, other, whole, where) => Math.abs(one - other) < 2 && (one + other) / whole > 0.05 && (one + other) / whole < 0.8 && `${Math.round(((one + other) / whole) * 100)} % ${where}`;
  const pairs = [bar(above, below, h, 'above and below'), bar(left, right, w, 'left and right')].filter(Boolean);
  // A quick turn of the head jumps as well, but then the pictures around it jump too; between two cuts it is calm.
  const lonely = strays.filter(({ from, to }) => Math.max(...steps.slice(Math.max(1, from - 6), to + 7).filter((_, i) => ![from, to].includes(i + Math.max(1, from - 6)))) < 0.45 * Math.min(steps[from], steps[to]));
  // More than three flashes, up and down, within one second.
  const flicker = joined(flashes.flatMap(({ at }, i) => (flashes[i + 7] && flashes[i + 7].at - at <= rate ? [[at, flashes[i + 7].at]] : [])), rate / 2);
  return { frames, rate, damage: damageIn(stderr), black, stills: meter.runs, flicker, strays: lonely, bars: Math.max(...bright) > 60 ? pairs.join(', ') : '', doubled: twins > 5 && twins / (moving + twins) > 0.03 && twins / (moving + twins) < 0.4 ? Math.round((moving + twins) / twins) : 0 };
}

/** The order of the parts inside an MP4: index before pictures, moved beginnings (edit list), the name of HEVC. */
function boxes(file) {
  const handle = fs.openSync(file);
  try {
    const { size: end } = fs.fstatSync(handle);
    const head = Buffer.alloc(16);
    const order = [];
    let index = null;
    for (let at = 0; at + 8 <= end;) {
      fs.readSync(handle, head, 0, 16, at);
      const name = head.toString('latin1', 4, 8);
      const long = head.readUInt32BE(0);
      const size = long === 1 ? Number(head.readBigUInt64BE(8)) : long || end - at;
      order.push(name);
      if (name === 'moov') { index = Buffer.alloc(Math.min(size, 64e6)); fs.readSync(handle, index, 0, index.length, at); }
      at += Math.max(8, size);
    }
    let moved = false;
    for (let at = index?.indexOf('elst') ?? -1; at >= 0; at = index.indexOf('elst', at + 4)) {
      const count = index.readUInt32BE(at + 8);
      const start = index[at + 4] === 0 ? index.readInt32BE(at + 16) : Number(index.readBigInt64BE(at + 20));
      if (count > 1 || start !== 0) moved = true;
    }
    return { late: order.indexOf('moov') > order.indexOf('mdat'), moved, hev1: index?.includes('hev1') ?? false };
  } finally {
    fs.closeSync(handle);
  }
}

/** The parts of the film in which a recording is heard, as [[from, to], …] in seconds. Music alone can sound like speech. */
function spokenIn(film) {
  const talking = film.sounds.filter(({ media }) => media.settings.transcript || media.settings.sound?.transcript).map(({ start, length }) => [start, start + length]);
  return joined([...[...film.pieces, ...film.over].filter(({ heard }) => heard).map(({ start, frames }) => [film.time(start), film.time(start + frames)]), ...talking].sort((a, b) => a[0] - b[0]), 0.5);
}

/** Do the lines of a caption file fit this film? spoken = the parts in which somebody can speak, null when nobody knows. */
function readable(file, { media, purpose, speech, spoken, must, look }) {
  const cues = cuesOf(file);
  const name = path.basename(file);
  try { new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(file)); } catch { must.push(`${name} is not UTF-8: Burmese, Thai or Arabic letters turn into signs. Save it again as UTF-8`); }
  const late = cues.filter((cue) => cue.end > media.duration + 0.3);
  if (late.length) must.push(`${late.length === 1 ? 'a line' : `${late.length} lines`} of ${name} after the end of the film: this file belongs to another version of the cut`);
  const crossed = cues.filter((cue, i) => i && cue.start < cues[i - 1].end - 0.001);
  if (crossed.length) must.push(`lines of ${name} overlap at ${some(crossed.map((cue) => tenths(cue.start)), 'places')}`);
  if (purpose === 'facebook' && !/\.[a-z]{2}_[A-Z]{2}\.srt$/.test(name)) must.push(`Facebook takes subtitles only with the language in the name: ${name.replace(/(\.[a-z]{2})?\.\w+$/, '')}.en_US.srt, for Burmese .my_MM.srt`);
  if (purpose === 'web' && !/\.vtt$/i.test(name)) {
    // captions.mjs writes both: the .srt for editors and platforms, the .vtt beside it for the page.
    const beside = file.replace(/\.\w+$/, '.vtt');
    const same = fs.existsSync(beside) && cuesOf(beside).map(({ start, end, text }) => `${start.toFixed(1)} ${end.toFixed(1)} ${text}`).join() === cues.map(({ start, end, text }) => `${start.toFixed(1)} ${end.toFixed(1)} ${text}`).join();
    if (!fs.existsSync(beside)) must.push(`browsers read WebVTT, not ${path.extname(name)}: captions.mjs writes both`);
    else if (!same) must.push(`browsers read ${path.basename(beside)}, and its lines are not those of ${name}: make both again with captions.mjs`);
  }
  if (!speech || speech.speech - speech.floor < 15) return;
  const written = joined(cues.map((cue) => [cue.start, cue.end]).sort((a, b) => a[0] - b[0]), 0.6);
  const sounding = !spoken ? speech.stretches : speech.stretches.flatMap(([from, to]) => spoken.map(([a, b]) => [Math.max(a, from), Math.min(b, to)]).filter(([a, b]) => b > a));
  const open = joined(sounding, 0.6).flatMap(([from, to]) => {
    const inside = written.filter(([a, b]) => b > from && a < to);
    return [[from, inside[0]?.[0] ?? to], ...inside.map(([, end], i) => [end, inside[i + 1]?.[0] ?? to])];
  }).filter(([from, to]) => to - from > 1.5);
  if (open.length) look.push(`sound like speech without a caption at ${some(open.map(([from, to]) => `${tenths(from)}–${tenths(to)}`), 'places')}: words that are missing, or music and noise that deserve a [line]`);
}

/** One picture with everything that somebody should look at before the file goes out. */
async function draw(browser, { media, target, seen, heard, spots, picture, purpose }) {
  const { video, duration } = media;
  fs.mkdirSync(path.dirname(picture), { recursive: true });
  const work = workFolder(path.dirname(picture), '.check-');
  try {
    const sections = [];
    if (video) {
      const tall = video.height > video.width;
      const frame = 1 / seen.rate;
      const end = (seen.frames - 1) * frame;
      const row = async (title, times, columns) => {
        const cells = await inTurns(times.map(({ at, text }, i) => async () => {
          const image = path.join(work, `${sections.length}-${title.length}-${i}.jpg`);
          await snapshot(media, Math.max(0, Math.min(end, at)), image, { width: tall ? 300 : 460, folder: work });
          return `<figure><img src="${pathToFileURL(image).href}">${target.covered && tall ? `<svg class="zone" viewBox="0 0 90 160" preserveAspectRatio="none">${coveredZone(target.covered, 90, 160)}</svg>` : ''}<figcaption>${escapeHtml(text ?? tenths(at))}</figcaption></figure>`;
        }), 4);
        return `<h2>${title}</h2><main style="grid-template-columns:repeat(${columns},1fr)">${cells.join('')}</main>`;
      };
      const wide = tall ? 9 : 6;
      sections.push(await row('Beginning', [0, 0.25, 0.5, 1, 2, 3].filter((at) => at < duration).map((at) => ({ at })), wide));
      if (spots.length) sections.push(await row('Places with trouble', spots.slice(0, 10).flatMap(({ at, text }) => [{ at: at - frame, text: `${clock(at, true)} before` }, { at, text }, { at: at + 4 * frame, text: '4 pictures later' }]), tall ? 9 : 6));
      const many = Math.min(tall ? 27 : 24, Math.max(3, Math.floor(duration)));
      sections.push(await row(`Every ${(duration / many).toFixed(1)} s${target.covered && tall ? `. Dark = covered by the app (${escapeHtml(target.name)})` : ''}`, Array.from({ length: many }, (_, i) => ({ at: ((i + 0.5) * duration) / many })), wide));
      sections.push(await row('End', [3, 2, 1, 0.5, 0.25, 0].filter((back) => back < duration).map((back) => ({ at: end - back, text: back ? tenths(end - back) : 'last picture' })), wide));
    }
    if (heard) {
      const every = Math.max(1, Math.ceil(duration / 1500)) * 0.05;
      const n = Math.round(every / STEP);
      const list = Array.from({ length: Math.ceil(heard.levels.length / n) }, (_, i) => Math.max(...heard.levels.slice(i * n, i * n + n)));
      sections.push(`<h2>Sound. Dashed lines: -20 and -40 dB, red ground: complete silence</h2>${soundRows(duration, { every, layers: [{ list, colour: '#5b93f0' }], grounds: runs(heard.levels, (level) => level < -75, 15).map(([from, to]) => [from * STEP, to * STEP, '#ffc9c9']), width: 1560, high: 70 })}`);
    }
    await paint(browser, `<h1>${escapeHtml(media.name)} for ${escapeHtml(target.name)}</h1>${sections.join('')}`,
      `body{background:#fff;color:#1c1c1c}h2{font-size:15px;margin:14px 0 6px;font-weight:600}main{display:grid;gap:8px}figure{margin:0;position:relative}img{width:100%;display:block;outline:1px solid #d9d9d9}figcaption{font-size:13px;color:#5c5c5c;padding:2px 0}.zone{position:absolute;left:0;top:0;width:100%;height:calc(100% - 23px)}${ROWS}.row time{color:#5c5c5c}h1{font-size:19px;font-weight:600}text{fill:#5c5c5c}`, picture, 1640);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
