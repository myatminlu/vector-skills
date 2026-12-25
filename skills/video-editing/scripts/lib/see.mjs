/**
 * What can be measured in pictures without understanding them: where a film stands still, and a line at its outer edge.
 *
 *   await stillsOf(file, { video })                              → [[0, 1.07], [4.84, 5.5]] in seconds, half a second and longer
 *   await rimOf(file, { width, height, moments: [1, 4, 9] })     one recording: all moments are taken together
 *   → { edges: [{ name: 'lower', lines: 8, levels: 25 }], zoom: 1.015 }, null when there is none
 *   await rimsIn(file, { width, height, moments })               a film: every moment alone
 *   → [{ at: 4, edges: […], zoom: 1.015 }, …]
 */
import { ffmpeg, inTurns } from './media.mjs';

/** Pictures are compared in this size, 16 times 9 or 9 times 16. */
export const smallSize = ({ width, height }) => (height > width ? [162, 288] : [288, 162]);

/**
 * Takes the small grey pictures of a film one after the other and finds where it stands still. Not by comparing neighbours:
 * a slow movement changes little from one picture to the next. Each picture is compared with the one half a second earlier;
 * they count as the same when not even one place in a thousand differs visibly. Our own limits, tried on recordings and films.
 */
export function stillness(rate) {
  const back = Math.max(2, Math.round(rate / 2));
  const past = [];
  const runs = [];
  let n = 0;
  return {
    feed(picture) {
      const before = past[n % back];
      if (before) {
        const most = picture.length / 1000;
        let other = 0;
        for (let i = 0; i < picture.length && other <= most; i += 1) if (Math.abs(picture[i] - before[i]) > 4) other += 1;
        if (other <= most) { if (runs.length && runs.at(-1)[1] >= n - back) runs.at(-1)[1] = n + 1; else runs.push([n - back, n + 1]); }
      }
      past[n % back] = Uint8Array.from(picture);
      n += 1;
    },
    /** [[from, to], …] in pictures; `to` is the first one that is different again. */
    runs,
  };
}

/** Where a recording, or a stretch of it, stands still: [[from, to], …] in its own seconds. */
export async function stillsOf(file, { video, from = 0, to }) {
  const [w, h] = smallSize(video);
  const rate = video.average?.value ?? video.fps.value;
  const meter = stillness(rate);
  let rest = Buffer.alloc(0);
  await ffmpeg(['-v', 'error', ...(from ? ['-ss', String(from)] : []), ...(to ? ['-t', String(to - from)] : []), '-i', file, '-map', '0:V:0', '-vf', `scale=${w}:${h}:flags=area,format=gray`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], { onData: (chunk) => {
    let data = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    for (; data.length >= w * h; data = data.subarray(w * h)) meter.feed(data.subarray(0, w * h));
    rest = data;
  } });
  return meter.runs.map((run) => run.map((frame) => from + frame / rate));
}

// ---- the outermost lines. Many cameras and converters leave a lighter or darker line there, a few pixels wide: in a film it
// looks like a scratch along the edge.
const OUTER = 10; // so many lines are looked at
const [FROM, TO] = [14, 34]; // the lines beside them, from which the light at the edge is worked out
const LEVELS = 4; // our own limit, of 255: less is not seen
const SHARE = 0.15; // of the edge: beside a dark table a light line shows, beside a light wall it does not

const middleOf = (list) => { const sorted = Float32Array.from(list).sort(); return sorted[sorted.length >> 1] ?? 0; };

/** One picture in grey, in its own size. */
async function grey(file, at, size) {
  const parts = [];
  await ffmpeg(['-v', 'error', '-ss', String(Math.max(0, at)), '-i', file, '-map', '0:V:0', '-frames:v', '1', '-vf', 'format=gray', '-f', 'rawvideo', '-'], { onData: (part) => parts.push(part) });
  const bytes = Buffer.concat(parts);
  return bytes.length === size ? bytes : null;
}

/** The edges with such a line. Several pictures of one recording are taken together: what moves is not in the middle of them. */
function edgesOf(shots, { width, height }) {
  const ends = [
    { name: 'upper', along: width, across: height, at: (d, i) => d * width + i },
    { name: 'lower', along: width, across: height, at: (d, i) => (height - 1 - d) * width + i },
    { name: 'left', along: height, across: width, at: (d, i) => i * width + d },
    { name: 'right', along: height, across: width, at: (d, i) => i * width + width - 1 - d },
  ];
  const edges = ends.flatMap(({ name, along, across, at }) => {
    const places = Array.from({ length: Math.ceil(along / 4) }, (_, i) => i * 4);
    // For every place along the edge how far each of the outer lines is off, in the middle of all moments.
    const off = places.map((i) => {
      const seen = shots.map((shot) => {
        // The light runs on in a straight line from the lines further inside.
        const centre = (FROM + TO - 1) / 2;
        let [sum, tilt, spread] = [0, 0, 0];
        for (let d = FROM; d < TO; d += 1) { const value = shot[at(d, i)]; sum += value; tilt += (d - centre) * value; spread += (d - centre) ** 2; }
        return Array.from({ length: OUTER }, (_, d) => shot[at(d, i)] - sum / (TO - FROM) - (tilt / spread) * (d - centre));
      });
      return Array.from({ length: OUTER }, (_, d) => middleOf(seen.map((row) => row[d])));
    });
    // Such a line is strongest at the very edge. Grain, leaves and the lines of wood are strong anywhere, lighter or darker.
    const strong = off.filter((row) => row.some((value) => Math.abs(value) > LEVELS));
    const outside = strong.filter(([first, ...others]) => Math.abs(first) > LEVELS && !others.slice(2).some((value) => Math.abs(value) > Math.abs(first) + 2));
    const [light, dark] = [outside.filter(([first]) => first > 0), outside.filter(([first]) => first < 0)];
    const rim = light.length > dark.length ? light : dark;
    if (rim.length < off.length * SHARE || strong.length - rim.length > rim.length * 0.25) return [];
    const levels = Array.from({ length: OUTER }, (_, d) => middleOf(rim.map((row) => row[d])));
    return [{ name, lines: (levels.findIndex((value) => Math.abs(value) < LEVELS) + OUTER + 1) % (OUTER + 1), levels: Math.round(levels[0]), across }];
  });
  if (!edges.length) return null;
  // Enlarged around its middle, so that the lines fall outside on both sides.
  const zoom = Math.max(...edges.map(({ lines, across }) => 1 + (2 * lines) / across));
  return { edges: edges.map(({ name, lines, levels }) => ({ name, lines, levels })), zoom: Math.ceil(zoom * 200) / 200 };
}

export async function rimOf(file, { width, height, moments }) {
  const shots = Math.min(width, height) < 200 ? [] : (await inTurns(moments.map((at) => () => grey(file, at, width * height)), 2)).filter(Boolean);
  return shots.length ? edgesOf(shots, { width, height }) : null;
}

export async function rimsIn(file, { width, height, moments }) {
  if (Math.min(width, height) < 200) return [];
  const found = await inTurns(moments.map((at) => async () => { const shot = await grey(file, at, width * height); const seen = shot && edgesOf([shot], { width, height }); return seen && { at, ...seen }; }), 2);
  return found.filter(Boolean);
}

/** "a lighter line at the lower edge (8 pixels, 13 of 255 levels)" */
export const rimText = ({ edges }) => edges.map(({ name, lines, levels }) => `a ${levels > 0 ? 'lighter' : 'darker'} line at the ${name} edge (${lines} pixel${lines === 1 ? '' : 's'}, ${Math.abs(levels)} of 255 levels)`).join(', ');
