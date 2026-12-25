/**
 * Where the good sound of a recorder belongs under the picture of a camera. Both have heard the same voice, so their sound
 * is compared: first over the whole length, then to a fraction of a millisecond at up to twelve places, because no two
 * clocks run equally fast.
 *
 *   node sync.mjs camera.mp4 recorder.wav                                 prints the lines for "sources" in edit.json
 *   node sync.mjs camA.mp4 camB.mp4 recorder.wav --edit edit/edit.json    writes them into the file, or makes it
 *   node sync.mjs camB.mp4 camA.mp4                                       no recorder: camera B is heard through camera A
 *
 * The last file is the sound that the film will have. Options
 *   --edit edit/edit.json   takes the values into this file. What it knows about the recorder (side, noise, transcript) goes
 *                           to the cameras; everything else stays as it is
 *   --track 2               sound track of the last file, when it has several
 *
 * offset = seconds after the start of the picture at which the recorder begins (negative: it was running already);
 * drift = how much faster its clock runs, in millionths. No clap is needed, but the camera must have recorded sound too.
 * It compares sound with sound and does not see lips: let a person watch one sentence near the beginning and one near the end.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { UserError } from './lib/browser.mjs';
import { checkFields, numbers, oneLine, openMedia, readJson, run, show, writeJson } from './lib/edit.mjs';
import { STEP } from './lib/hear.mjs';
import { clock, ffmpeg } from './lib/media.mjs';
import { survey } from './lib/survey.mjs';
import { wordsBeside } from './lib/words.mjs';

const RATE = 8000; // samples a second: enough for a voice, small enough for hours
const HOP = RATE * STEP;

await run(async () => {
  let options;
  try {
    options = parseArgs({ allowPositionals: true, options: { edit: { type: 'string' }, track: { type: 'string', default: '1' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) { throw new UserError(`${error.message}. See --help.`); }
  const { values, positionals } = options;
  if (values.help || !positionals.length) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  if (positionals.length < 2) throw new UserError('Give at least two files: the camera, and last the recording with the good sound.');
  const target = path.resolve(values.edit ?? path.join('edit', 'edit.json'));
  const edit = values.edit && fs.existsSync(target) ? readJson(target) : { sources: {} };
  checkFields(target, edit);
  numbers(values, { track: [1, 64, 2] });
  const place = (file) => path.relative(path.dirname(target), path.resolve(file)).split(path.sep).join('/');

  const master = await open(positionals.at(-1), values.track);
  const lineOf = (file) => Object.entries(edit.sources ?? {}).find(([, source]) => path.resolve(path.dirname(target), source.file ?? '') === file);
  // What is known about the good sound (its one good side, its noise, its transcript) counts for every camera that is heard through it.
  const [recorder, own] = lineOf(master.file) ?? [];
  if (own?.sound?.file) throw new UserError(`${recorder} is itself heard through ${path.basename(own.sound.file)}. Compare with that recording: node sync.mjs ${positionals.slice(0, -1).join(' ')} ${show(path.resolve(path.dirname(target), own.sound.file))} --edit ${show(target)}`);
  const seen = await survey(master.file);
  const known = { ...(own ? own.sound : seen.sound) };
  const said = own?.transcript ?? wordsBeside(master.file).map(place)[0];
  const lines = {};
  let unsure = 0;
  for (const file of positionals.slice(0, -1)) {
    const camera = await open(file, 1);
    const found = compare(camera, master);
    console.log(`${camera.name} and ${master.name}`);
    if (!found) {
      unsure += 1;
      console.log('  No place where the two sound the same. Were they running at the same time, and did the camera record sound?');
      continue;
    }
    const { offset, drift, good, all, apart, alike, clear } = found;
    console.log(`  offset ${offset} s: ${offset < 0 ? 'the sound was running already when the camera started' : offset > 0 ? 'the camera was running already when the sound started' : 'both started together'}${drift ? `; drift ${drift}, that is ${(Math.abs(drift) * 0.0036).toFixed(2)} s in an hour` : ''}`);
    console.log(`  ${good} of ${all} places agree, at most ${apart.toFixed(1)} ms apart; the two sound ${alike > 0.6 ? 'very alike' : alike > 0.3 ? 'alike' : 'different, but the beats fall together'} (${alike.toFixed(2)})`);
    if (Math.abs(drift) > 300) console.log('  Clocks differ by less than 100. A difference of about 1000 (0.1 %) is another speed: sound for 24 pictures a second beside 23.976. The value corrects it; the pitch moves by 0.1 % with it.');
    const doubt = good < Math.max(2, all * 0.6) ? 'too few places agree' : clear < 1.2 ? 'another place fits almost as well, as with a jingle or music that repeats' : null;
    if (doubt) { unsure += 1; console.log(`  Not sure: ${doubt}. Check a sentence near the beginning and one near the end before you rely on it.`); }
    // A source keeps the name it has in edit.json, and what is written there about this sound; "left side only" of the camera does not count for a recorder.
    const name = lineOf(camera.file)?.[0] ?? path.basename(file).replace(/\.\w+$/, '').replace(/\s+/g, '-');
    const old = edit.sources?.[name] ?? { file: place(file) };
    const { file: _, offset: __, drift: ___, ...kept } = old.sound?.file ? old.sound : {};
    lines[name] = { ...old, sound: { file: place(positionals.at(-1)), offset, drift: drift || undefined, ...known, ...(said ? { transcript: said } : {}), ...kept, ...(values.track === 1 ? {} : { track: values.track }) } };
  }
  if (!Object.keys(lines).length) return 1;
  for (const { ask, text } of seen.troubles) if (ask) console.log(`\n${master.name}: ${text}`);
  if (values.edit) {
    const sources = { ...edit.sources, ...lines };
    // The recorder is no speaker of its own any more. Its line goes, unless something in the film calls it by name.
    const called = ['pieces', 'over', 'sounds'].some((key) => edit[key]?.some((item) => item.source === recorder));
    if (recorder && !master.picture && !called && !unsure) { delete sources[recorder]; console.log(`\n"${recorder}" is now the sound of ${Object.keys(lines).join(' and ')} and no longer a source of its own`); }
    writeJson(target, { ...edit, sources });
    console.log(`\nWrote ${show(target)}${edit.pieces?.length ? '. Its pieces stay as they are' : `. Next: node rough-cut.mjs ${show(target)}`}`);
  } else {
    console.log(`\nFor "sources" in ${show(target)}:\n${Object.entries(lines).map(([name, source]) => `    ${JSON.stringify(name)}: ${oneLine(source)}`).join(',\n')}`);
  }
  return unsure ? 1 : 0;
});

/** The sound of a file as 8000 numbers a second, and how much louder it gets every 10 ms: the beats of the speech. */
async function open(file, track) {
  const media = await openMedia(path.resolve(file));
  if (!media.audio.length) throw new UserError(`${file} has no sound. Without it there is nothing to compare; look for a moment that is seen and heard (a clap) and set "offset" by hand.`);
  if (!media.audio[track - 1]) throw new UserError(`${file} has ${media.audio.length} sound track${media.audio.length > 1 ? 's' : ''}, not ${track}.`);
  const parts = [];
  await ffmpeg(['-v', 'error', '-i', media.file, '-map', `0:a:${track - 1}`, '-af', `highpass=f=150,aresample=${RATE}:async=1:first_pts=0`, '-ac', '1', '-f', 's16le', '-'], { onData: (part) => parts.push(part) });
  const bytes = Buffer.concat(parts);
  const samples = new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length - (bytes.length % 2)));
  const loud = Float64Array.from({ length: Math.floor(samples.length / HOP) }, (_, i) => { let sum = 0; for (let k = i * HOP; k < (i + 1) * HOP; k += 1) sum += Math.abs(samples[k]); return Math.log(1 + sum / HOP); });
  const beats = loud.map((level, i) => (i < 3 ? 0 : Math.max(0, level - loud[i - 3])));
  const usual = beats.reduce((a, b) => a + b, 0) / Math.max(1, beats.length);
  return { file: media.file, name: path.basename(file), picture: !!media.video, samples, beats: beats.map((beat) => beat - usual) };
}

/** { offset, drift, … } of the sound against the camera, or null. */
function compare(camera, sound) {
  // Roughly: excerpts of a minute from the shorter recording, each searched in the whole of the longer one.
  const turned = camera.beats.length < sound.beats.length;
  const [long, short] = turned ? [sound.beats, camera.beats] : [camera.beats, sound.beats];
  const length = Math.min(short.length, 60 / STEP);
  const many = Math.min(12, Math.ceil(short.length / length));
  const guesses = Array.from({ length: many }, (_, i) => {
    const start = many === 1 ? 0 : Math.round((i * (short.length - length)) / (many - 1));
    const { lag, clear } = search(long, short.subarray(start, start + length), 0.3 / STEP);
    return { clear, shift: (turned ? start - lag : lag - start) * STEP };
  });
  let rough = guesses.reduce((best, guess) => (guess.clear > best.clear ? guess : best));
  if (!rough.clear) return null;
  // Music that repeats fits at several places; the likely one is where most of the two recordings falls together.
  const together = ({ shift }) => { const lag = Math.round(shift / STEP); let sum = 0; for (let k = Math.max(0, lag); k < Math.min(camera.beats.length, lag + sound.beats.length); k += 1) sum += camera.beats[k] * sound.beats[k - lag]; return sum; };
  if (rough.clear < 1.2) rough = guesses.reduce((best, guess) => (together(guess) > together(best) ? guess : best));

  // Exactly: a few seconds at places all over the common stretch. The line time there = time here * (1 + slope) + ground runs
  // through the places that most of them agree on; a cough in one microphone does not pull it away. The second round knows
  // the slope already and compares at the right speed.
  const [from, to] = [Math.max(0, rough.shift * RATE), Math.min(camera.samples.length, rough.shift * RATE + sound.samples.length)].map(Math.round);
  const wide = Math.min(6 * RATE, Math.floor((to - from) / 3));
  if (wide < RATE / 2) return null;
  const places = Math.min(12, Math.floor((to - from) / wide));
  const middle = (list) => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)];
  let [slope, ground, hits, good] = [0, -rough.shift, [], []];
  for (const reach of [4, 0.25]) {
    hits = [];
    for (let i = 0; i < places; i += 1) {
      const start = from + Math.round((i * (to - from - wide)) / (places - 1));
      const piece = Float64Array.from(camera.samples.subarray(start, start + wide));
      const begin = ((start / RATE) * (1 + slope) + ground - reach) * RATE;
      const there = Float64Array.from({ length: wide + 2 * reach * RATE }, (_, k) => { const at = begin + k * (1 + slope); const whole = Math.floor(at); return (sound.samples[whole] ?? 0) * (whole + 1 - at) + (sound.samples[whole + 1] ?? 0) * (at - whole); });
      const { lag, top } = search(there, piece, RATE / 200);
      if (lag < 0) continue;
      let [a, b] = [0, 0];
      for (let k = 0; k < wide; k += 1) { a += piece[k] ** 2; b += (there[Math.round(lag) + k] ?? 0) ** 2; }
      if (a / wide > 4 && b / wide > 4) hits.push({ at: (start + wide / 2) / RATE, there: (begin + (lag + wide / 2) * (1 + slope)) / RATE, alike: top / Math.sqrt(a * b) });
    }
    if (hits.length < 2) return null;
    const span = hits.at(-1).at - hits[0].at;
    const slopes = hits.flatMap((a, i) => hits.slice(i + 1).filter((b) => b.at - a.at > span / 4).map((b) => (b.there - a.there) / (b.at - a.at) - 1));
    slope = middle(slopes);
    if (Math.abs(slope * span) < 0.002) slope = 0; // less than two milliseconds over the whole recording is the error of this measurement
    ground = middle(hits.map(({ at, there }) => there - at * (1 + slope)));
    good = hits.map(({ at, there }) => Math.abs(there - at * (1 + slope) - ground) * 1000).filter((error) => error < 3);
  }
  if (good.length < 2 || Math.abs(slope) > 0.002) return null;
  return { offset: Number((-ground / (1 + slope)).toFixed(3)), drift: Math.round(slope * 1e6), good: good.length, all: places, apart: Math.max(...good), alike: middle(hits.map(({ alike }) => alike)), clear: rough.clear };
}

/** Where `part` fits best into `whole`: { lag, top, clear }. clear = how much higher this place stands than the best one farther away than `near`. */
function search(whole, part, near) {
  const size = 2 ** Math.ceil(Math.log2(whole.length + part.length));
  const [re, im] = [new Float64Array(size), new Float64Array(size)];
  re.set(whole);
  im.set(part);
  transform(re, im);
  // Both were real numbers, so one transform holds both: whole in the even half, part in the odd one.
  const [x, y] = [new Float64Array(size), new Float64Array(size)];
  for (let k = 0; k < size; k += 1) {
    const m = (size - k) % size;
    x[k] = ((re[k] + re[m]) * (im[k] + im[m]) - (im[k] - im[m]) * (re[k] - re[m])) / 4;
    y[k] = -(re[k] ** 2 - re[m] ** 2 + im[k] ** 2 - im[m] ** 2) / 4;
  }
  transform(x, y);
  let best = 0;
  for (let k = 1; k < size; k += 1) if (x[k] > x[best]) best = k;
  let next = 1e-9;
  for (let k = 0; k < size; k += 1) { const away = Math.abs(k - best); if (Math.min(away, size - away) > near && x[k] > next) next = x[k]; }
  const [left, top, right] = [-1, 0, 1].map((d) => x[(best + d + size) % size] / size);
  const between = left + right - 2 * top < 0 ? (left - right) / (2 * (left + right - 2 * top)) : 0;
  return { lag: (best < whole.length ? best : best - size) + between, top, clear: (top * size) / next };
}

/** Fast Fourier transform in place; the length is a power of two. */
function transform(re, im) {
  const size = re.length;
  for (let i = 1, j = 0; i < size; i += 1) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  const [cos, sin] = [new Float64Array(size / 2), new Float64Array(size / 2)];
  for (let k = 0; k < size / 2; k += 1) { cos[k] = Math.cos((2 * Math.PI * k) / size); sin[k] = Math.sin((2 * Math.PI * k) / size); }
  for (let half = 1, step = size / 2; half < size; half *= 2, step /= 2) {
    for (let start = 0; start < size; start += 2 * half) {
      for (let k = 0; k < half; k += 1) {
        const [c, s, a, b] = [cos[k * step], sin[k * step], start + k, start + k + half];
        const p = re[b] * c + im[b] * s;
        const q = im[b] * c - re[b] * s;
        re[b] = re[a] - p; im[b] = im[a] - q;
        re[a] += p; im[a] += q;
      }
    }
  }
}
