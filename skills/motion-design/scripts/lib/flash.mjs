/**
 * Counts flashes the way WCAG 2.3.1 defines them, in a film that fills the screen. Used by motion-check.mjs.
 *
 * General flash: a pair of opposite changes of relative luminance by 0.1 or more, where the darker state is below 0.8.
 * Red flash: a pair of changes to and from saturated red. More than three flashes within one second fail when they happen
 * together on more than a quarter of any 341 × 256 pixel window of a 1024 × 768 screen: 21,824 square pixels.
 * It does not judge stripes and other regular patterns, which can also harm.
 */
import { rawFrames } from './media.mjs';

const CELL = 8; // one measuring point for 8 × 8 pixels of the 1024 × 768 screen
const ENOUGH = 21_824 / CELL ** 2;
const TOO_MANY = 7; // more than three pairs of changes

const linear = Float64Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

/** source: { args, fps, width, height }. loops: a film that repeats is looked at twice in a row, because its seam can flash too. */
export async function findFlashes(source, { loops = false } = {}) {
  const scale = Math.min(1024 / source.width, 768 / source.height);
  const [columns, rows] = [source.width, source.height].map((side) => Math.max(1, Math.round((side * scale) / CELL)));
  const cells = columns * rows;
  const [windowWide, windowHigh] = [Math.min(columns, Math.ceil(341 / CELL)), Math.min(rows, Math.ceil(256 / CELL))];
  const [acrossWindows, downWindows] = [columns - windowWide + 1, rows - windowHigh + 1];
  const windows = acrossWindows * downWindows;
  const together = Math.max(1, Math.round(source.fps / 30)); // changes within a thirtieth of a second count as one

  const track = () => ({
    lastUp: new Int32Array(cells).fill(-99), lastDown: new Int32Array(cells).fill(-99),
    direction: new Int8Array(windows), times: new Float64Array(windows * TOO_MANY).fill(-1e9), next: new Uint8Array(windows),
    most: 0, mostAt: 0, spans: [],
  });
  const general = { ...track(), direction_: new Int8Array(cells), extreme: new Float64Array(cells), low: new Float64Array(cells).fill(9), high: new Float64Array(cells).fill(-9) };
  // For red, the state before and the farthest colour in it, in CIE 1976 u'v'.
  const red = { ...track(), is: new Int8Array(cells).fill(-1), share: new Float64Array(cells), u: new Float64Array(cells), v: new Float64Array(cells), otherU: new Float64Array(cells).fill(0.1978), otherV: new Float64Array(cells).fill(0.4683), otherFar: new Float64Array(cells).fill(-1) };
  const sums = new Int32Array((columns + 1) * (rows + 1));
  let frame = 0;

  /** Notes for every window in which enough cells have just changed in this direction. */
  const countWindows = (kind, last, direction) => {
    let any = 0;
    for (let y = 0; y < rows; y += 1) {
      let row = 0;
      for (let x = 0; x < columns; x += 1) {
        if (frame - last[y * columns + x] < together) { row += 1; any += 1; }
        sums[(y + 1) * (columns + 1) + x + 1] = sums[y * (columns + 1) + x + 1] + row;
      }
    }
    if (any < ENOUGH) return;
    const now = frame / source.fps;
    for (let y = 0; y < downWindows; y += 1) {
      for (let x = 0; x < acrossWindows; x += 1) {
        const w = y * acrossWindows + x;
        if (kind.direction[w] === direction) continue;
        const [top, bottom] = [y * (columns + 1) + x, (y + windowHigh) * (columns + 1) + x];
        if (sums[bottom + windowWide] - sums[top + windowWide] - sums[bottom] + sums[top] < ENOUGH) continue;
        kind.direction[w] = direction;
        kind.times[w * TOO_MANY + kind.next[w]] = now;
        kind.next[w] = (kind.next[w] + 1) % TOO_MANY;
        let count = 0;
        for (let i = 0; i < TOO_MANY; i += 1) if (now - kind.times[w * TOO_MANY + i] < 1 - 1e-6) count += 1;
        if (count > kind.most) { kind.most = count; kind.mostAt = now; }
        if (count >= TOO_MANY) {
          const span = kind.spans.at(-1);
          if (span && now - span[1] < 1) span[1] = now; else kind.spans.push([Math.max(0, now - 1), now]);
        }
      }
    }
  };

  const look = (pixels) => {
    for (let i = 0, j = 0; i < cells; i += 1, j += 3) {
      const [r, g, b] = [linear[pixels[j]], linear[pixels[j + 1]], linear[pixels[j + 2]]];
      const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const { direction_: way, extreme, low, high } = general;
      if (way[i] === 0) {
        low[i] = Math.min(low[i], light);
        high[i] = Math.max(high[i], light);
        if (light - low[i] >= 0.1 && low[i] < 0.8) { way[i] = 1; extreme[i] = light; general.lastUp[i] = frame; } else if (high[i] - light >= 0.1 && light < 0.8) { way[i] = -1; extreme[i] = light; general.lastDown[i] = frame; }
      } else if (way[i] === 1) {
        if (light > extreme[i]) extreme[i] = light;
        else if (extreme[i] - light >= 0.1 && light < 0.8) { way[i] = -1; extreme[i] = light; general.lastDown[i] = frame; }
      } else if (light < extreme[i]) extreme[i] = light;
      else if (light - extreme[i] >= 0.1 && extreme[i] < 0.8) { way[i] = 1; extreme[i] = light; general.lastUp[i] = frame; }

      const sum = r + g + b;
      const [X, Y, Z] = [0.4124564 * r + 0.3575761 * g + 0.1804375 * b, 0.2126729 * r + 0.7151522 * g + 0.072175 * b, 0.0193339 * r + 0.119192 * g + 0.9503041 * b];
      const parts = X + 15 * Y + 3 * Z;
      const black = sum < 0.003;
      const [u, v, share] = black ? [0.1978, 0.4683, 0] : [(4 * X) / parts, (9 * Y) / parts, r / sum];
      if (share >= 0.8) {
        if (red.is[i] === 0 && Math.hypot(u - red.otherU[i], v - red.otherV[i]) > 0.2) { red.lastUp[i] = frame; red.is[i] = 1; red.share[i] = 0; } else if (red.is[i] === -1) { red.is[i] = 1; red.share[i] = 0; }
        if (red.is[i] === 1 && share > red.share[i]) { red.share[i] = share; red.u[i] = u; red.v[i] = v; }
      } else {
        if (red.is[i] === 1 && Math.hypot(u - red.u[i], v - red.v[i]) > 0.2) { red.lastDown[i] = frame; red.is[i] = 0; red.otherFar[i] = -1; } else if (red.is[i] === -1) { red.is[i] = 0; red.otherFar[i] = -1; }
        const far = Math.hypot(u - 0.4507, v - 0.5229);
        if (red.is[i] === 0 && far > red.otherFar[i]) { red.otherFar[i] = far; red.otherU[i] = u; red.otherV[i] = v; }
      }
    }
    countWindows(general, general.lastUp, 1);
    countWindows(general, general.lastDown, -1);
    countWindows(red, red.lastUp, 1);
    countWindows(red, red.lastDown, -1);
    frame += 1;
  };

  await rawFrames([...(loops ? ['-stream_loop', '1'] : []), ...source.args, '-vf', `scale=${columns}:${rows}:flags=area,format=rgb24`, '-fps_mode', 'cfr', '-r', String(source.fps)], cells * 3, look);
  const result = (kind) => ({ fails: kind.most >= TOO_MANY, flashes: kind.most / 2, at: kind.mostAt, spans: kind.spans });
  return { general: result(general), red: result(red) };
}
