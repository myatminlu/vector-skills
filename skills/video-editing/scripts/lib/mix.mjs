/**
 * The sound of the film: every piece from its original recording, cut on the sample, with short fades at the cuts, music
 * that goes down under speech, and the loudness of the target. Done here and not in one long ffmpeg graph, because so a
 * film with 300 cuts stays exact and every level can be measured on the way.
 *
 *   const mix = await mixSound(film, { cache, workable });   // mix.file = raw 48 kHz stereo floats, exactly as long as the film
 */
import fs from 'node:fs';
import path from 'node:path';

import { RATE, digest, workFolder, writeHalf } from './edit.mjs';
import { STEP, joined, listen, loudnessMeter, measure, oneSide, percentile, speechIn, withoutHum } from './hear.mjs';
import { clock, ffmpeg, inTurns } from './media.mjs';

const BLOCK = 5 * RATE; // samples mixed at a time: memory stays small however long the film is
const CUT = 192; // 4 ms on both sides of a cut: a hard cut clicks, this does not, and nobody hears a fade
const SEAM = 1440; // 30 ms where a loop starts again
const HISS = 36; // the room may be heard so far below the loudness of the film: -50 at -14 LUFS, -52 at -16. Louder than that it hisses
const gainOf = (decibels) => 10 ** (decibels / 20);
const level = (power) => (power > 1e-10 ? 10 * Math.log10(power) : -100);

/** How loud a clip is `k` samples after its start: rises over [0, up), falls over the last `down` samples. */
const curve = (share, power) => (power ? Math.sin((share * Math.PI) / 2) : share);
function envelope(clip, k) {
  let gain = 1;
  if (k < clip.up) gain = curve((k + 0.5) / clip.up, clip.powerUp);
  if (k >= clip.length - clip.down) gain *= curve((clip.length - k - 0.5) / clip.down, clip.powerDown);
  return gain;
}

/** One clip for every stretch of sound that runs on without a jump. */
function voices(film) {
  const sample = (frame) => Math.round((frame * film.fps.den * RATE) / film.fps.num);
  const clips = [];
  let open = null;
  film.pieces.forEach((piece, i) => {
    const next = film.pieces[i + 1];
    const { crossfade, black, sound } = piece.join;
    const same = open && piece.continues && piece.heard === open.heard && piece.gain === open.piece.gain && !sound && !crossfade && !black;
    const start = sample(piece.start + sound);
    const end = sample(next ? next.start + next.join.sound : film.frames);
    if (!piece.heard) { open = null; return; }
    const side = (join, name) => (join ? sample(join[name]) : 0);
    // A cut overlaps both sounds for a moment, a crossfade for its whole length; a dip to black lets one end before the next begins.
    const leave = next?.join.crossfade ? side(next.join.crossfade, 'after') : next && !next.join.black ? CUT : 0;
    const fall = next?.join.crossfade ? leave + side(next.join.crossfade, 'before') : next?.join.black ? side(next.join.black, 'before') : 2 * CUT;
    if (same) { Object.assign(open, { end: end + leave, down: fall, powerDown: !!next?.join.crossfade }); open.length = open.end - open.start; return; }
    const early = crossfade ? side(crossfade, 'before') : i > 0 && !black ? CUT : 0;
    const rise = crossfade ? early + side(crossfade, 'after') : black ? side(black, 'after') : 2 * CUT;
    open = { piece, heard: piece.heard, name: piece.media.name, speed: piece.speed, gain: gainOf(piece.gain + piece.heard.gain), start: start - early, end: end + leave, up: rise, down: fall, powerUp: !!crossfade, powerDown: !!next?.join.crossfade };
    open.from = piece.from + ((open.start - sample(piece.start)) / RATE) * piece.speed;
    open.length = open.end - open.start;
    clips.push(open);
  });
  for (const layer of film.over) if (layer.heard) {
    const [start, end] = [sample(layer.start), sample(layer.start + layer.frames)];
    clips.push({ heard: layer.heard, name: layer.media.name, speed: layer.speed, gain: gainOf(layer.gain + layer.heard.gain), start, end, length: end - start, from: layer.from, up: Math.max(2 * CUT, sample(layer.fade[0])), down: Math.max(2 * CUT, sample(layer.fade[1])) });
  }
  return clips;
}

/** Writes the sound that a clip needs into a raw file and tells where in it the clip begins. */
async function decode(clip, folder, name, { workable, floors }) {
  const { heard, speed } = clip;
  const ratio = 1 + heard.drift / 1e6;
  const from = (clip.from - heard.offset) * ratio;
  const start = Math.max(0, from - 1); // filters need a moment to settle
  const chain = [`aresample=${RATE}:async=1:first_pts=0`];
  const channels = heard.media.audio[heard.track - 1].channels;
  const take = { left: 'pan=stereo|c0=c0|c1=c0', right: 'pan=stereo|c0=c1|c1=c1', mix: 'pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1' }[channels > 1 ? heard.side : 'left'];
  chain.push(take ?? 'aformat=channel_layouts=stereo');
  if (heard.hum) chain.push(...withoutHum(heard.hum));
  if (heard.clean) {
    const [amount, above] = heard.clean === 'strong' ? [20, 15] : [12, 11]; // above the quietest tenth; measured with a known voice
    if (!heard.hum) chain.push('highpass=f=80');
    chain.push(`afftdn=nr=${amount}:nf=${Math.min(-20, Math.max(-80, await floors(heard) + above)).toFixed(0)}`);
  }
  for (let left = speed; Math.abs(left - 1) > 1e-6;) { const step = Math.min(2, Math.max(0.5, left)); chain.push(`atempo=${step}`); left /= step; }
  const seconds = ((clip.length / RATE) * speed * ratio) + (from - start) + 0.3;
  const file = path.join(folder, `${name}.f32`);
  if (seconds > 0) await ffmpeg(['-v', 'error', '-y', '-ss', start.toFixed(6), '-t', seconds.toFixed(6), '-i', await workable(heard.media), '-map', `0:a:${heard.track - 1}`, '-af', chain.join(','), '-ac', '2', '-f', 'f32le', file]);
  else fs.writeFileSync(file, '');
  // afftdn hands everything over 25 ms late and does not say so.
  return { file, skip: ((from - start) * RATE + (heard.clean ? RATE / 40 : 0)) / speed, ratio };
}

/** Reads samples of a raw file from anywhere, counted from `skip`; outside the file there is silence. */
function reader(file, skip = 0) {
  const handle = fs.openSync(file);
  const total = fs.fstatSync(handle).size / 8 - skip;
  return {
    total,
    read(from, count) {
      const out = new Float32Array(count * 2);
      const [a, b] = [Math.max(-skip, from), Math.min(total, from + count)];
      if (b > a) fs.readSync(handle, new Uint8Array(out.buffer, (a - from) * 8, (b - a) * 8), 0, (b - a) * 8, (a + skip) * 8);
      return out;
    },
    close: () => fs.closeSync(handle),
  };
}

/** Adds the part of a clip that falls into the block starting at sample `at`. */
function add(target, at, clip, meter) {
  const [a, b] = [Math.max(at, clip.start), Math.min(at + target.length / 2, clip.start + clip.length)];
  if (b <= a) return;
  const stretch = clip.ratio !== 1;
  const first = clip.skip + (a - clip.start) * clip.ratio;
  const base = Math.floor(first);
  const data = clip.reader.read(base, Math.ceil((b - a) * clip.ratio) + 3);
  const part = new Float32Array((b - a) * 2);
  for (let i = 0; i < b - a; i += 1) {
    const k = a - clip.start + i;
    const gain = clip.gain * (k < clip.up || k >= clip.length - clip.down ? envelope(clip, k) : 1);
    const place = stretch ? first - base + i * clip.ratio : i;
    const [whole, rest] = stretch ? [Math.floor(place), place % 1] : [place, 0];
    for (let c = 0; c < 2; c += 1) {
      const value = rest ? data[whole * 2 + c] * (1 - rest) + data[whole * 2 + 2 + c] * rest : data[whole * 2 + c];
      part[i * 2 + c] = value * gain;
      target[(a - at + i) * 2 + c] += value * gain;
    }
  }
  meter?.feed(part);
}

/** Decibels to take off the music for every 10 ms: down before somebody speaks, up again only in real pauses. */
export function duckCurve(levels, amount) {
  const down = new Float32Array(levels.length);
  for (const [from, to] of joined(speechIn(levels).stretches, 1.2)) down.fill(-amount, Math.round(from / STEP), Math.round(to / STEP));
  const [before, after] = [(amount / 0.3) * STEP, (amount / 0.8) * STEP];
  for (let i = 1; i < down.length; i += 1) down[i] = Math.min(down[i], down[i - 1] + after);
  for (let i = down.length - 2; i >= 0; i -= 1) down[i] = Math.min(down[i], down[i + 1] + before);
  return down;
}

async function pass(total, clips, write) {
  const active = clips.toSorted((a, b) => a.start - b.start);
  for (let at = 0; at < total; at += BLOCK) {
    const target = new Float32Array(Math.min(BLOCK, total - at) * 2);
    for (const clip of active) {
      if (clip.start >= at + BLOCK || clip.start + clip.length <= at) continue;
      clip.reader ??= reader(clip.file);
      add(target, at, clip, clip.meter);
      if (clip.start + clip.length <= at + BLOCK) { clip.reader.close(); clip.reader = null; }
    }
    write(target, at);
  }
}

export async function mixSound(film, { cache, jobs = 3, workable = (media) => media.file, loudness = -14, peak = -1 }) {
  const clips = voices(film);
  const total = Math.round((film.frames * film.fps.den * RATE) / film.fps.num);
  const plain = (clip) => ({ ...clip, piece: clip.piece?.id, heard: { ...clip.heard, media: clip.heard.media.file, stamp: clip.heard.media.stamp } });
  const key = digest('sound 5', clips.map(plain), film.sounds.map(({ media, ...rest }) => [media.file, plain(rest)]), film.fade, total, loudness, peak);
  const [file, note] = [path.join(cache, `sound-${key}.f32`), path.join(cache, `sound-${key}.json`)];
  if (fs.existsSync(file) && fs.existsSync(note) && fs.statSync(file).size === total * 8) return JSON.parse(fs.readFileSync(note, 'utf8'));

  fs.mkdirSync(cache, { recursive: true });
  const folder = workFolder(cache, 'parts-');
  const unfinished = `${file}.${process.pid}.part`;
  try {
    const known = new Map();
    const floors = (heard) => { // room noise of a recording as the noise reduction gets it, measured once
      const name = [heard.media.file, heard.track, heard.side, heard.hum].join('#');
      const filters = [oneSide(heard.side, heard.media.audio[heard.track - 1].channels), ...(heard.hum ? withoutHum(heard.hum) : [])];
      if (!known.has(name)) known.set(name, listen(heard.media.file, { track: heard.track, channels: 1, length: 600, filters }).then(({ levels }) => Math.max(-86, percentile(levels.filter((value) => value > -90), 0.1))));
      return known.get(name);
    };
    await inTurns(clips.map((clip, i) => async () => { Object.assign(clip, await decode(clip, folder, `v${i}`, { workable, floors }), { meter: loudnessMeter() }); }), jobs);

    // First the voices alone: their loudness decides how loud music may be, and their pauses when it comes up.
    const bus = path.join(folder, 'voices.f32');
    const out = fs.openSync(bus, 'w');
    const all = loudnessMeter();
    const spoken = [];
    const tick = RATE * STEP;
    await pass(total, clips, (block) => {
      all.feed(block);
      for (let i = 0; i < block.length; i += tick * 2) { let sum = 0; const end = Math.min(block.length, i + tick * 2); for (let k = i; k < end; k += 1) sum += block[k] * block[k]; spoken.push(level(sum / (end - i))); }
      fs.writeSync(out, new Uint8Array(block.buffer));
    });
    fs.closeSync(out);
    const voice = clips.length ? all.loudness() : -Infinity;

    let mixed = bus;
    const background = [];
    if (film.sounds.length) {
      const tunes = await inTurns(film.sounds.map((item, i) => async () => {
        const range = Math.min(item.media.duration, item.to ?? Infinity) - item.from;
        const { file: source, skip } = await decode({ heard: item.heard, speed: 1, from: item.from, length: ((item.loop ? range : item.length) + 0.1) * RATE }, folder, `s${i}`, { workable, floors });
        const own = await measure(['-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-ss', (skip / RATE).toFixed(6), '-i', source]);
        // "18 below": under speech this many LU quieter than the voices, whatever level the file came with.
        const gain = item.below === null || voice < -60 ? item.gain : voice - item.below + item.duck - own.loudness;
        const down = item.duck && voice > -60 ? duckCurve(spoken, item.duck) : null;
        const length = Math.round(item.length * RATE);
        return { place: item.place, name: item.media.name, own: own.loudness, gain, down, reader: reader(source, Math.round(skip)), period: item.loop ? Math.round(range * RATE) : 0, start: Math.round(item.start * RATE), length, up: Math.max(CUT, item.fade[0] * RATE), down2: Math.max(CUT, item.fade[1] * RATE), meter: loudnessMeter() };
      }), jobs);
      mixed = path.join(folder, 'mixed.f32');
      const [base, target] = [reader(bus), fs.openSync(mixed, 'w')];
      const heard = [];
      for (let at = 0; at < total; at += BLOCK) {
        const count = Math.min(BLOCK, total - at);
        const block = base.read(at, count);
        const music = new Float32Array(count * 2);
        for (const tune of tunes) {
          const [a, b] = [Math.max(at, tune.start), Math.min(at + count, tune.start + tune.length)];
          if (b <= a) continue;
          const part = new Float32Array((b - a) * 2);
          const fixed = gainOf(tune.gain);
          for (let i = a; i < b;) {
            // A loop is read turn by turn; the end of one turn runs out under the start of the next.
            const k = i - tune.start;
            const inside = tune.period ? k % tune.period : k;
            const count2 = Math.min(b - i, tune.period ? tune.period - inside : b - i);
            const data = tune.reader.read(inside, count2);
            const tail = tune.period && k >= tune.period && inside < SEAM && tune.reader.total >= tune.period + SEAM ? tune.reader.read(tune.period + inside, Math.min(count2, SEAM - inside)) : null;
            for (let j = 0; j < count2; j += 1) {
              const place = k + j;
              const edge = Math.min(1, (place + 0.5) / tune.up, (tune.length - place - 0.5) / tune.down2);
              const dip = tune.down ? gainOf(tune.down[Math.min(tune.down.length - 1, Math.floor((i + j) / tick))]) : 1;
              const seam = tail && j < tail.length / 2 ? (inside + j) / SEAM : 1;
              for (let c = 0; c < 2; c += 1) {
                let value = data[j * 2 + c];
                if (seam < 1) value = value * Math.sin((seam * Math.PI) / 2) + tail[j * 2 + c] * Math.cos((seam * Math.PI) / 2);
                part[(i - a + j) * 2 + c] = value * fixed * edge * dip;
              }
            }
            i += count2;
          }
          for (let i = 0; i < part.length; i += 1) { music[(a - at) * 2 + i] += part[i]; block[(a - at) * 2 + i] += part[i]; }
          tune.meter.feed(part);
        }
        for (let i = 0; i < music.length; i += tick * 2) { let sum = 0; const end = Math.min(music.length, i + tick * 2); for (let k = i; k < end; k += 1) sum += music[k] * music[k]; heard.push(level(sum / (end - i))); }
        fs.writeSync(target, new Uint8Array(block.buffer));
      }
      base.close(); fs.closeSync(target);
      for (const tune of tunes) { tune.reader.close(); background.push({ place: tune.place, name: tune.name, seconds: tune.length / RATE, loudness: tune.meter.loudness(), gain: tune.gain }); }
      background.levels = heard;
    }

    // Loudness: one fixed gain where the peaks allow it; a limiter at four times the rate only where they do not, because
    // it is the peak between the samples that distorts. Limiting costs loudness, so measure again and correct.
    const raw = ['-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i'];
    const before = await measure([...raw, mixed]);
    const silent = !(before.loudness > -69);
    const ceiling = peak - 0.5; // AAC adds a little to the peaks
    let gain = silent ? 0 : loudness - before.loudness;
    const limited = !silent && before.peak + gain > ceiling;
    const fades = [film.fade[0] ? `afade=t=in:st=0:d=${film.time(film.fade[0]).toFixed(6)}` : '', film.fade[1] ? `afade=t=out:st=${film.time(film.frames - film.fade[1]).toFixed(6)}:d=${film.time(film.fade[1]).toFixed(6)}` : ''].filter(Boolean);
    const chain = () => [`volume=${gain.toFixed(3)}dB`, ...(limited ? ['aresample=192000', `alimiter=limit=${gainOf(ceiling).toFixed(4)}:level=false:attack=5:release=80:latency=1`, `aresample=${RATE}`] : []), ...fades, `apad=whole_len=${total}`, `atrim=end_sample=${total}`].join(',');
    for (let turn = 0; limited && turn < 3; turn += 1) {
      const now = await measure([...raw, mixed], `${chain()},`);
      if (Math.abs(loudness - now.loudness) < 0.2) break;
      gain += loudness - now.loudness;
    }
    await writeHalf(['-v', 'error', '-y', ...raw, mixed, '-af', chain(), '-ac', '2', '-ar', String(RATE), '-f', 'f32le'], unfinished);
    const after = silent ? before : await measure([...raw, unfinished]);

    // What the ear would notice first: speakers at different levels, and holes where the room falls silent.
    const bySource = new Map();
    for (const clip of clips) if (clip.piece && clip.length > RATE) (bySource.get(clip.name) ?? bySource.set(clip.name, []).get(clip.name)).push({ id: clip.piece.id, loudness: clip.meter.loudness(), length: clip.length / RATE });
    const middle = (list) => { const sorted = list.toSorted((a, b) => a.loudness - b.loudness); let rest = sorted.reduce((sum, item) => sum + item.length, 0) / 2; return sorted.find((item) => (rest -= item.length) <= 0)?.loudness ?? -100; };
    const lift = silent ? 0 : gain;
    const sum = spoken.map((value, i) => level(10 ** (value / 10) + 10 ** ((background.levels?.[i] ?? -100) / 10)) + lift);
    const holes = [];
    for (let i = 0, start = -1; i <= sum.length; i += 1) { const dead = i < sum.length && sum[i] < -75; if (dead && start < 0) start = i; if (!dead && start >= 0) { if ((i - start) * STEP > 0.25) holes.push([start * STEP, i * STEP]); start = -1; } }
    const talk = speechIn(spoken).stretches;
    const hiss = silent ? [] : hissIn(spoken, background.levels, talk, clips).map((item) => ({ ...item, level: item.level + lift })).filter((item) => item.level > loudness - HISS && item.level > -75);
    const [opening, closing] = film.fade.map((frames) => film.time(frames));
    const faded = [opening && talk[0]?.[0] < opening * 0.7 && 'opening', closing && talk.at(-1)?.[1] > total / RATE - closing * 0.7 && 'closing'].filter(Boolean);
    const coarse = (list) => list && Array.from({ length: Math.ceil(list.length / 5) }, (_, i) => Math.round(Math.max(...list.slice(i * 5, i * 5 + 5)) + (silent ? 0 : gain)));
    const result = {
      file, samples: total, silent, limited, target: loudness, ceiling: peak, before, after, gain: Number(gain.toFixed(2)), voice, background: background.map((item) => ({ ...item })),
      sources: [...bySource].map(([name, list]) => ({ name, loudness: middle(list), odd: list.filter((item) => item.length > 2 && Math.abs(item.loudness - middle(list)) > 6) })),
      holes, hiss, joins: joinsOf(film.sounds), faded, levels: { every: STEP * 5, voices: coarse(spoken), music: coarse(background.levels) },
    };
    fs.renameSync(unfinished, file);
    fs.writeFileSync(note, JSON.stringify(result));
    return result;
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

const places = (times, most = 8) => `${times.slice(0, most).map((time) => clock(time, true).slice(0, -2)).join(', ')}${times.length > most ? ` and ${times.length - most} more` : ''}`;

/** Pauses of a third of a second and more in which only the room is heard, no music: [{ from, to, level, name, clean, hum }]. */
function hissIn(spoken, music, talk, clips) {
  const pauses = [...talk, [spoken.length * STEP, 0]].map(([to], i) => [talk[i - 1]?.[1] ?? 0, to]);
  return pauses.flatMap(([from, to]) => {
    const [a, b] = [Math.round(from / STEP) + 5, Math.round(to / STEP) - 5];
    const clip = clips.find((item) => item.start <= a * STEP * RATE && item.start + item.length >= b * STEP * RATE);
    if (b - a < 23 || !clip) return [];
    const room = percentile(spoken.slice(a, b), 0.5);
    if (music && percentile(music.slice(a, b), 0.5) > room - 3) return [];
    return [{ from, to, level: room, name: clip.name, clean: clip.heard.clean, hum: !!clip.heard.hum }];
  });
}

/** Where music starts again, as [{ name, time }]: at every turn of a loop, and where a second line of the same recording takes over. */
export function joinsOf(sounds) {
  return sounds.flatMap((item) => {
    const range = Math.min(item.media.duration, item.to ?? Infinity) - item.from;
    const turns = item.loop ? Array.from({ length: Math.ceil(item.length / range - 1e-6) - 1 }, (_, i) => item.start + range * (i + 1)) : [];
    const before = sounds.find((other) => other !== item && other.media.file === item.media.file && other.start < item.start && other.start + other.length > item.start - 1);
    const goesOn = before && Math.abs(before.from + item.start - before.start - item.from) < 0.02;
    return [...(before && !goesOn ? [item.start] : []), ...turns].map((time) => ({ name: item.media.name, time }));
  });
}

/** The findings of the mix as sentences, each with what to do. */
export function soundNotes(mix) {
  if (mix.silent) return ['the film has no sound; the file gets a silent track, because some players and platforms stumble without one'];
  const notes = [];
  const [loudest, ...others] = mix.sources.toSorted((a, b) => b.loudness - a.loudness);
  for (const source of others) if (loudest.loudness - source.loudness > 2) notes.push(`${source.name} is ${(loudest.loudness - source.loudness).toFixed(1)} LU quieter than ${loudest.name}: set sources.${source.name}.sound.gain about ${Math.round(loudest.loudness - source.loudness)} dB higher, unless the difference is wanted`);
  for (const source of mix.sources) if (source.odd.length) notes.push(`${source.name}: ${source.odd.slice(0, 8).map((item) => `piece ${item.id} is ${Math.abs(item.loudness - source.loudness).toFixed(0)} LU ${item.loudness < source.loudness ? 'quieter' : 'louder'}`).join(', ')} than the rest; gain in that piece corrects it`);
  if (mix.holes.length) notes.push(`complete silence at ${mix.holes.slice(0, 6).map(([from, to]) => `${clock(from, true)}–${clock(to, true)}`).join(', ')}${mix.holes.length > 6 ? ` and ${mix.holes.length - 6} more` : ''}: the room seems to switch off there; put room tone or music under it`);
  if (mix.hiss.length) {
    const worst = Math.max(...mix.hiss.map((item) => item.level));
    const [first] = mix.hiss;
    const cure = first.clean === 'strong' ? 'it is cleaned already, so put steady room tone or quiet music under it' : first.clean ? '"clean": "strong" takes more, and somebody should listen to the voice then; or put quiet music under it' : `sources.${first.name}.sound gets ${first.hum ? '' : 'the "hum" that media-report.mjs names, if there is one, and '}"clean": "light"`;
    notes.push(`the room is heard between the sentences, ${worst.toFixed(0)} dB at ${places(mix.hiss.map((item) => item.from))} (${(mix.target - HISS).toFixed(0)} is the limit): ${cure}. Leave it when the place is meant to be heard`);
  }
  if (mix.joins.length) notes.push(`music starts again at ${places(mix.joins.map((item) => item.time))} (${[...new Set(mix.joins.map((item) => item.name))].join(', ')}). It must do that on a full bar. Ask a person to listen there, and name every one of these times to the client`);
  for (const name of mix.faded) notes.push(`the ${name} fade lies on ${name === 'closing' ? 'the last words: let the last piece run on a little ("to")' : 'the first words: begin the first piece a little earlier ("from")'}, or shorten the fade`);
  if (mix.limited && mix.before.peak + mix.gain - mix.ceiling > 7) notes.push(`the peaks were ${(mix.before.peak + mix.gain - mix.ceiling).toFixed(0)} dB too high for ${mix.target} LUFS and the limiter works hard: turn down single loud moments with gain`);
  return notes;
}
