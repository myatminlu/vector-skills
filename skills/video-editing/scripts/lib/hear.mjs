/**
 * What a script can know about sound without ears: how loud it is over time, where somebody speaks, and the loudness in
 * LUFS. The threshold between speech and pause is taken from the recording itself, because a fixed one fits no second room.
 *
 *   const { levels, peak } = await listen('take.mov');          // one level in dB for every 10 ms
 *   const { floor, speech, stretches } = speechIn(levels);      // [[from, to], …] in seconds
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { damageIn } from './edit.mjs';
import { ffmpeg } from './media.mjs';

export const STEP = 0.01; // seconds in one level
const QUIET = -120;
const decibels = (power) => (power > 1e-12 ? 10 * Math.log10(power) : QUIET);

/** The value below which `share` of the numbers lie. */
export function percentile(values, share) {
  const sorted = Float64Array.from(values).sort();
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] : QUIET;
}

/**
 * Levels of one sound track: { levels (all channels together), sides: [left, right], peak, clipped, flat, alike }.
 * Rumble below 100 Hz is taken out for `levels`, or an air conditioner would count as speech. `clipped` = seconds with
 * samples at the very top; `flat` = the loud parts have cut-off tops although they are not loud any more: overdriven first and
 * turned down later. `alike` = how much left and right are the same, from -1 (opposite) to 1. filters = ffmpeg filters that
 * the sound goes through first.
 */
export async function listen(file, { track = 1, channels = 2, from = 0, length, filters = [] } = {}) {
  const rate = 16_000;
  const block = rate * STEP;
  const many = Math.min(2, channels);
  const [levels, sides] = [[], [[], []]];
  let [peak, clipped, cross, power, filled, rest] = [0, 0, 0, [0, 0], 0, Buffer.alloc(0)];
  let [sum, low, flat, both] = [[0, 0], [0, 0], [0, 0], 0];
  const hold = [new Float32Array(block), new Float32Array(block)];
  const tops = [];
  const onData = (chunk) => {
    const data = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    const whole = data.length - (data.length % (4 * many));
    for (let i = 0; i < whole; i += 4 * many) {
      for (let c = 0; c < many; c += 1) {
        const value = data.readFloatLE(i + c * 4);
        low[c] += (value - low[c]) * 0.0385; // one-pole high-pass at 100 Hz
        sum[c] += value * value;
        both += (value - low[c]) ** 2;
        const size = Math.abs(value);
        hold[c][filled] = size;
        if (size > peak) peak = size;
        flat[c] = size > 0.985 ? flat[c] + 1 : 0;
        if (flat[c] === 3) clipped += 1;
      }
      if (many === 2) cross += data.readFloatLE(i) * data.readFloatLE(i + 4);
      filled += 1;
      if (filled < block) continue;
      levels.push(decibels(both / block / many));
      const high = hold.map((part) => part.reduce((most, size) => Math.max(most, size), 0));
      const c = high[1] > high[0] ? 1 : 0;
      tops.push([high[c], hold[c].reduce((count, size) => count + (size > high[c] * 0.9 ? 1 : 0), 0) / block]);
      for (let c = 0; c < many; c += 1) { sides[c].push(decibels(sum[c] / block)); power[c] += sum[c]; }
      [sum, both, filled] = [[0, 0], 0, 0];
    }
    rest = data.subarray(whole);
  };
  const { stderr } = await ffmpeg(['-v', 'error', ...(from ? ['-ss', from.toFixed(3)] : []), ...(length ? ['-t', length.toFixed(3)] : []), '-i', file, '-map', `0:a:${track - 1}`, '-af', [...filters, `aresample=${rate}:async=1:first_pts=0`].join(','), '-ac', String(many), '-f', 'f32le', '-'], { onData });
  // In ordinary speech and music 2 to 7 of 100 samples lie near the top of their 10 ms, with heavy compression 11; cut-off tops have 20 and more.
  const loud = levels.map((level, i) => [level, ...tops[i]]).sort((a, b) => b[0] - a[0]).slice(0, levels.length >> 2);
  const cut = loud.length > 50 && percentile(loud.map(([, , share]) => share), 0.5) > 0.15 && percentile(loud.map(([, high]) => high), 0.2) > 0.8 * percentile(loud.map(([, high]) => high), 0.95);
  const damage = damageIn(stderr);
  // One or two bad packets are normal where a file was cut without encoding it again; nobody hears them.
  return { levels, damage: damage === 'ends' || stderr.split('\n').length > 4 ? damage : null, flat: cut, sides: sides.slice(0, many), peak: 20 * Math.log10(peak || 1e-6), clipped: clipped * 0.01, alike: many === 2 && power[0] && power[1] ? cross / Math.sqrt(power[0] * power[1]) : 1 };
}

/**
 * Levels of a source in the clock of its camera: { levels, left, right }, the last two only for a stereo recording. Kept in
 * the cache beside edit.json, because listening to an hour takes a while.
 */
export async function levelsOf(heard, { track = 1, offset = 0, drift = 0, file: separate }, duration, cache) {
  const file = path.join(cache, `levels-${createHash('sha256').update(`2 ${heard.file} ${heard.stamp} ${track}`).digest('hex').slice(0, 16)}.bin`);
  const rows = heard.audio[track - 1]?.channels > 1 ? 3 : 1;
  if (!fs.existsSync(file)) {
    const { levels, sides } = await listen(heard.file, { track, channels: heard.audio[track - 1]?.channels });
    fs.mkdirSync(cache, { recursive: true });
    fs.writeFileSync(file, Buffer.from(Int16Array.from(rows > 1 ? [levels, ...sides].flat() : levels, (level) => Math.round(level * 100)).buffer));
  }
  const bytes = fs.readFileSync(file);
  const own = new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  const long = own.length / rows;
  const [levels, left, right] = Array.from({ length: rows }, (_, k) => {
    const row = own.subarray(k * long, (k + 1) * long);
    if (!separate) return Array.from(row, (value) => value / 100);
    return Array.from({ length: Math.floor(duration / STEP) }, (_, i) => (row[Math.round((i * STEP - offset) * (1 + drift / 1e6) / STEP)] ?? -12_000) / 100);
  });
  return { levels, left, right };
}

/**
 * Where somebody speaks. floor = the quietest tenth of the recording, speech = its loudest tenth, and the threshold lies
 * between them. Our own rule, found with test voices, not a standard: look at the paper edit before you trust it.
 * Levels over 50 ms, so that the short stop inside "stop" or "back" is no pause.
 */
export function speechIn(levels, { shortest = 0.08 } = {}) {
  const wide = levels.map((_, i) => { let total = 0; let n = 0; for (let k = Math.max(0, i - 2); k <= Math.min(levels.length - 1, i + 2); k += 1) { total += 10 ** (levels[k] / 10); n += 1; } return decibels(total / n); });
  const sounding = wide.filter((level) => level > -90); // digital silence says nothing about the room
  const [floor, speech] = [percentile(sounding, 0.1), percentile(sounding, 0.9)];
  const threshold = Math.max(floor + 6, Math.min(speech - 20, floor + 0.45 * (speech - floor)));
  const stretches = [];
  let start = -1;
  for (let i = 0; i <= wide.length; i += 1) {
    const loud = i < wide.length && wide[i] > threshold;
    if (loud && start < 0) start = i;
    if (!loud && start >= 0) { if ((i - start) * STEP >= shortest) stretches.push([start * STEP, i * STEP]); start = -1; }
  }
  return { floor, speech, threshold, stretches };
}

/** One channel out of a recording: its good side, or the middle of both. */
export const oneSide = (side, channels) => `pan=mono|c0=${channels < 2 || side === 'left' ? 'c0' : side === 'right' ? 'c1' : '0.5*c0+0.5*c1'}`;

/**
 * Takes the hum of the mains out: everything below the voice goes, and a narrow notch is cut at every tone. `hum` is 50 or 60,
 * or a list with the overtones that buzz as well, [50, 100, 150].
 */
export const withoutHum = (hum) => ['highpass=f=80', 'highpass=f=80', ...[hum].flat().map((tone) => `bandreject=f=${tone}:width_type=h:width=${tone > 60 ? Math.max(4, tone / 40) : 6}`)];

/** One track as one channel, as plain numbers: what tones are looked for in. */
async function samplesOf(file, track, rate, filters = [], seconds = 900) {
  const parts = [];
  await ffmpeg(['-v', 'error', '-t', String(seconds), '-i', file, '-map', `0:a:${track - 1}`, '-af', [...filters, `aresample=${rate}:async=1:first_pts=0`].join(','), '-ac', '1', '-f', 'f32le', '-'], { onData: (part) => parts.push(part) });
  const bytes = Buffer.concat(parts);
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length - (bytes.length % 4)));
}

/**
 * The hum of the mains, looked for where nobody speaks: { hum: 50 or [50, 100, …], level } with the level of its loudest tone
 * in dB, or null. A tone counts when it stands out from the frequencies beside it in nearly every pause and stays equally
 * loud there; a bass or a machine does not. quiet = [[from, to], …], loud = the level of the voice.
 */
export async function humIn(file, { track = 1, channels = 1, side, quiet, loud }) {
  const rate = 2000;
  const long = rate / 2; // half a second tells tones apart that lie 4 Hz from each other
  const samples = await samplesOf(file, track, rate, [oneSide(side, channels)]);
  const places = quiet.flatMap(([from, to]) => { const [a, b] = [Math.ceil((from + 0.08) * rate), Math.floor((to - 0.08) * rate)]; return Array.from({ length: Math.max(0, Math.floor((b - a) / long)) }, (_, i) => a + i * long); }).filter((at) => at + long <= samples.length);
  const windows = places.filter((_, i) => i % Math.ceil(places.length / 40) === 0);
  if (windows.length < 3) return null;
  /** Level of one frequency in a window, in dB. */
  const tone = (at, frequency) => {
    let [re, im, weight] = [0, 0, 0];
    for (let i = 0; i < long; i += 1) { const [part, turn] = [1 - Math.cos((2 * Math.PI * i) / long), (2 * Math.PI * frequency * i) / rate]; re += samples[at + i] * part * Math.cos(turn); im += samples[at + i] * part * Math.sin(turn); weight += part; }
    return decibels((2 * (re * re + im * im)) / (weight * weight));
  };
  const found = [50, 60].map((mains) => {
    const tones = Array.from({ length: 8 }, (_, k) => mains * (k + 1)).map((frequency) => {
      const list = windows.map((at) => tone(at, frequency));
      const beside = windows.map((at) => Math.max(...[-9, -6, 6, 9].map((away) => tone(at, frequency + away)))); // the loudest: a tone close by is no mains
      return { frequency, level: percentile(list, 0.5), over: percentile(list, 0.25) - percentile(beside, 0.5), swing: percentile(list, 0.9) - percentile(list, 0.1) };
    }).filter(({ level, over, swing }) => over > 9 && swing < 8 && level > loud - 45);
    return { tones, clear: tones.filter(({ frequency }) => frequency <= 3 * mains).reduce((sum, { over }) => sum + over, 0) };
  }).sort((a, b) => b.clear - a.clear)[0];
  if (!found.clear) return null;
  const list = found.tones.map(({ frequency }) => frequency);
  return { hum: list.length === 1 && list[0] <= 60 ? list[0] : list, level: Math.max(...found.tones.map(({ level }) => level)) };
}

/**
 * How long music takes until it comes round again: { round, from, to } in seconds, or null when nothing in it does. Between
 * from and to lie as many whole rounds as it plays at full level, so a loop over them starts again on a full bar. Every
 * twentieth of a second is described by the tones of three octaves; music that repeats is like itself one round later.
 */
export async function roundOf(file, track = 1) {
  const [rate, long, hop, tones] = [4000, 800, 200, 36];
  const samples = await samplesOf(file, track, rate, [], 600);
  const count = Math.floor((samples.length - long) / hop);
  if (count < 100) return null;
  const waves = Array.from({ length: tones * 2 }, (_, k) => Float32Array.from({ length: long }, (_, i) => { const turn = (2 * Math.PI * 110 * 2 ** ((k >> 1) / 12) * i) / rate; return (1 - Math.cos((2 * Math.PI * i) / long)) * (k % 2 ? Math.sin(turn) : Math.cos(turn)); }));
  const [rows, loud] = [[], []];
  for (let n = 0; n < count; n += 1) {
    const sums = waves.map((wave) => { let sum = 0; for (let i = 0; i < long; i += 1) sum += wave[i] * samples[n * hop + i]; return sum; });
    const row = Float32Array.from({ length: tones }, (_, k) => (sums[2 * k] ** 2 + sums[2 * k + 1] ** 2) ** 0.25);
    const size = Math.sqrt(row.reduce((sum, value) => sum + value * value, 0));
    rows.push(row.map((value) => value / (size || 1)));
    loud.push(40 * Math.log10(size || 1e-6));
  }
  const like = (a, b) => { let sum = 0; for (let k = 0; k < tones; k += 1) sum += a[k] * b[k]; return sum; };
  const [least, most] = [30, Math.min(1800, Math.floor(count * 0.6))]; // 1.5 to 90 s
  const scores = Array.from({ length: most }, (_, lag) => { if (lag < least) return 0; let sum = 0; for (let n = 0; n + lag < count; n += 1) sum += like(rows[n], rows[n + lag]); return sum / (count - lag); });
  const [best, middle] = [Math.max(...scores), percentile(scores.slice(least), 0.5)];
  // Measured: chords, a band and drums lie 0.2 to 0.7 above their own middle; speech, noise and wandering notes at most 0.07.
  if (best < 0.6 || best - middle < 0.15) return null;
  const lag = scores.findIndex((score, i) => i > least && score > best - 0.03 && score >= scores[i - 1] && score >= (scores[i + 1] ?? 0));
  if (lag < 0) return null;

  // The longest stretch that comes again one round later, as loud as before: no opening is in it, and no fading end.
  const mean = (value, from, to) => { let sum = 0; for (let i = from; i < to; i += 1) sum += value(i); return sum / (to - from || 1); };
  const again = (from, to) => mean((i) => like(rows[i], rows[i + lag]), from, to) > (best + middle) / 2 && Math.abs(mean((i) => loud[i] - loud[i + lag], from, to)) < 4;
  let [start, end, open] = [0, 0, -1];
  for (let n = 0; n <= count - lag; n += 1) {
    const inside = n < count - lag && again(Math.max(0, n - 20), Math.min(count - lag, n + 20));
    if (inside && open < 0) open = n;
    if (!inside && open >= 0) { if (n - open > end - start) [start, end] = [open, n]; open = -1; }
  }
  if (end - start < 20) return null;
  // After an opening the first strong change of the chord is taken, so that nothing of the opening is repeated.
  const change = (n) => 1 - like(rows[n], rows[n + 8] ?? rows[n]);
  if (start > 10) start = Array.from({ length: Math.min(80, lag >> 1, end - start) }, (_, i) => start + 4 + i).reduce((top, n) => (change(n) > change(top) ? n : top)) + 6; else start = 0;

  // Twentieths of a second are too coarse for a beat: the notes set in again one round later, to 2.5 ms. The level is taken over
  // 25 ms, longer than a wave of the lowest tone, or it would tremble with the tones themselves.
  const level = Array.from({ length: Math.floor((samples.length - 100) / 10) }, (_, i) => Math.sqrt(mean((k) => samples[k] ** 2, i * 10, i * 10 + 100)));
  const notes = level.map((value, i) => Math.max(0, value - (level[i - 10] ?? value)));
  const fit = Array.from({ length: 49 }, (_, k) => { let sum = 0; for (let i = start * 20; i < end * 20; i += 1) sum += notes[i] * (notes[i + lag * 20 + k - 24] ?? 0); return sum; });
  const exact = (lag * 20 + fit.indexOf(Math.max(...fit)) - 24) / 400;
  // As many rounds as end at full level: their last second sounds like the one a round before.
  let whole = Math.max(1, Math.floor((end + lag + 20 - start) / lag));
  while (whole > 1 && !again(start + (whole - 1) * lag - 24, Math.min(count - lag, start + (whole - 1) * lag - 4))) whole -= 1;
  const from = Number((start * 0.05).toFixed(2));
  return { round: exact, from, to: Number((from + whole * exact).toFixed(3)) };
}

/** Pauses shorter than `gap` belong to the sentence: joins the stretches around them. */
export const joined = (stretches, gap) => stretches.reduce((list, [from, to]) => { const last = list.at(-1); if (last && from - last[1] < gap) last[1] = Math.max(last[1], to); else list.push([from, to]); return list; }, []);

/** Loudness in LUFS after ITU-R BS.1770 for 48 kHz stereo that arrives piece by piece: feed(samples, from, to), then loudness(). */
export function loudnessMeter() {
  const state = new Float64Array(16);
  const tenths = [];
  let [sum, count] = [0, 0];
  return {
    feed(samples, from = 0, to = samples.length) {
      for (let i = from; i < to; i += 2) {
        for (let c = 0; c < 2; c += 1) {
          const s = c * 8;
          const x = samples[i + c];
          const shelf = 1.53512485958697 * x - 2.69169618940638 * state[s] + 1.19839281085285 * state[s + 1] + 1.69065929318241 * state[s + 2] - 0.73248077421585 * state[s + 3];
          state[s + 1] = state[s]; state[s] = x; state[s + 3] = state[s + 2]; state[s + 2] = shelf;
          const y = shelf - 2 * state[s + 4] + state[s + 5] + 1.99004745483398 * state[s + 6] - 0.99007225036621 * state[s + 7];
          state[s + 5] = state[s + 4]; state[s + 4] = shelf; state[s + 7] = state[s + 6]; state[s + 6] = y;
          sum += y * y;
        }
        count += 1;
        if (count === 4800) { tenths.push(sum / 4800); [sum, count] = [0, 0]; }
      }
    },
    loudness() {
      const blocks = tenths.length < 4 ? [tenths.reduce((a, b) => a + b, 0) / Math.max(1, tenths.length)] : tenths.slice(3).map((_, i) => (tenths[i] + tenths[i + 1] + tenths[i + 2] + tenths[i + 3]) / 4);
      const lufs = (list) => (list.length ? -0.691 + decibels(list.reduce((a, b) => a + b, 0) / list.length) : QUIET);
      const heard = blocks.filter((power) => -0.691 + decibels(power) > -70);
      const gate = lufs(heard) - 10;
      return lufs(heard.filter((power) => -0.691 + decibels(power) > gate));
    },
  };
}

/** Integrated loudness, range and true peak of anything ffmpeg can read. args = the input, for example ['-i', file]. */
export async function measure(args, filter = '') {
  const { stderr } = await ffmpeg(['-v', 'info', '-nostats', ...args, '-vn', '-af', `${filter}ebur128=peak=true:framelog=quiet`, '-f', 'null', '-']);
  const summary = stderr.slice(stderr.lastIndexOf('Summary:'));
  const value = (name) => Number(summary.match(new RegExp(`${name}:\\s+(-?[\\d.]+)`))?.[1] ?? -Infinity);
  return { loudness: value('I'), range: value('LRA'), peak: value('Peak') };
}
