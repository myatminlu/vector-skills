/**
 * Counts flashes the way WCAG 2.3.1 defines them, in a film that fills the screen. Used by motion-check.mjs.
 *
 * General flash: a pair of opposite changes of relative luminance by 0.1 or more, where the darker state is below 0.8.
 * Red flash: a pair of changes to and from saturated red. More than three flashes within one second fail when they happen
 * together on more than a quarter of any 341 × 256 pixel window of a 1024 × 768 screen: 21,824 square pixels.
 * Every place counts its own changes, and only those that enough of its neighbours make with it: at a cut between two pictures one
 * part gets lighter and another darker, which is one change for each, not two; and letters that pass by change a place, too, but
 * not a whole field at once. It does not judge stripes and other regular patterns, which can also harm.
 */
import { rawFrames } from './media.mjs';

const CELL = 8; // one measuring point for 8 × 8 pixels of the 1024 × 768 screen
const ENOUGH = 21_824 / CELL ** 2;
const TOO_MANY = 7; // more than three pairs of changes
const TOGETHER = 0.05; // seconds within which changes belong to one event. With 0.07, lines of text that roll by count as flashes

const linear = Float64Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

/** source: { args, fps, width, height }. loops: a film that repeats is looked at twice in a row, because its seam can flash too. */
export async function findFlashes(source, { loops = false } = {}) {
  const scale = Math.min(1024 / source.width, 768 / source.height);
  const [columns, rows] = [source.width, source.height].map((side) => Math.max(1, Math.round((side * scale) / CELL)));
  const cells = columns * rows;
  const [windowWide, windowHigh] = [Math.min(columns, Math.ceil(341 / CELL)), Math.min(rows, Math.ceil(256 / CELL))];

  const track = () => ({ times: new Float64Array(cells * TOO_MANY).fill(-1e9), next: new Uint8Array(cells), fresh: [new Float64Array(cells).fill(-1e9), new Float64Array(cells).fill(-1e9)], newest: [-1e9, -1e9], changed: false, most: 0, mostAt: 0, spans: [] });
  const general = { ...track(), way: new Int8Array(cells), extreme: new Float64Array(cells), low: new Float64Array(cells).fill(9), high: new Float64Array(cells).fill(-9) };
  // For red, the state before and the farthest colour in it, in CIE 1976 u'v'.
  const red = { ...track(), is: new Int8Array(cells).fill(-1), share: new Float64Array(cells), u: new Float64Array(cells), v: new Float64Array(cells), otherU: new Float64Array(cells).fill(0.1978), otherV: new Float64Array(cells).fill(0.4683), otherFar: new Float64Array(cells).fill(-1) };
  const wide = columns + 1;
  const sums = new Int32Array(wide * (rows + 1));
  const inside = new Int32Array(wide * (rows + 1));
  const lately = new Uint8Array(cells); // how often a cell has changed within the last second
  let now = 0;
  let frame = 0;

  /** A place has changed: up = 1 lighter or red, 0 darker or no longer red. It counts once enough others have done the same. */
  const note = (kind, i, up) => { kind.fresh[up][i] = now; kind.newest[up] = now; };

  /** Calls found(x, y) for each window in which test(cell) is true for enough cells, until found returns true. */
  const windows = (test, found) => {
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0, row = 0; x < columns; x += 1) {
        if (test(y * columns + x)) row += 1;
        sums[(y + 1) * wide + x + 1] = sums[y * wide + x + 1] + row;
      }
    }
    if (sums[sums.length - 1] < ENOUGH) return false;
    for (let y = 0; y + windowHigh <= rows; y += 1) {
      for (let x = 0; x + windowWide <= columns; x += 1) {
        const [top, bottom] = [y * wide + x, (y + windowHigh) * wide + x];
        if (sums[bottom + windowWide] - sums[top + windowWide] - sums[bottom] + sums[top] >= ENOUGH && found(x, y)) return true;
      }
    }
    return false;
  };
  const enough = (often) => windows((i) => lately[i] >= often, () => true);

  /** Takes over the changes that enough places of one window have made together. */
  const settle = (kind, up) => {
    const fresh = kind.fresh[up];
    if (now - kind.newest[up] >= TOGETHER) return;
    inside.fill(0);
    let any = false;
    windows((i) => now - fresh[i] < TOGETHER, (x, y) => {
      const [top, bottom] = [y * wide + x, (y + windowHigh) * wide + x];
      inside[top] += 1; inside[top + windowWide] -= 1; inside[bottom] -= 1; inside[bottom + windowWide] += 1;
      any = true;
      return false;
    });
    if (!any) return;
    for (let y = 0, i = 0; y < rows; y += 1) {
      for (let x = 0; x < columns; x += 1, i += 1) {
        const k = y * wide + x;
        inside[k] += (x ? inside[k - 1] : 0) + (y ? inside[k - wide] : 0) - (x && y ? inside[k - wide - 1] : 0);
        if (!inside[k] || now - fresh[i] >= TOGETHER) continue;
        kind.times[i * TOO_MANY + kind.next[i]] = fresh[i];
        kind.next[i] = (kind.next[i] + 1) % TOO_MANY;
        fresh[i] = -1e9; // counted
        kind.changed = true;
      }
    }
  };

  const count = (kind) => {
    settle(kind, 0);
    settle(kind, 1);
    if (!kind.changed) return;
    kind.changed = false;
    for (let i = 0; i < cells; i += 1) {
      lately[i] = 0;
      for (let k = i * TOO_MANY; k < (i + 1) * TOO_MANY; k += 1) if (now - kind.times[k] < 1 - 1e-6) lately[i] += 1;
    }
    while (kind.most < TOO_MANY && enough(kind.most + 1)) { kind.most += 1; kind.mostAt = now; }
    if (kind.most === TOO_MANY && enough(TOO_MANY)) {
      const span = kind.spans.at(-1);
      if (span && now - span[1] < 1) span[1] = now; else kind.spans.push([Math.max(0, now - 1), now]);
    }
  };

  const look = (pixels) => {
    now = frame / source.fps;
    for (let i = 0, j = 0; i < cells; i += 1, j += 3) {
      const [r, g, b] = [linear[pixels[j]], linear[pixels[j + 1]], linear[pixels[j + 2]]];
      const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const { way, extreme, low, high } = general;
      if (way[i] === 0) {
        low[i] = Math.min(low[i], light);
        high[i] = Math.max(high[i], light);
        if (light - low[i] >= 0.1 && low[i] < 0.8) { way[i] = 1; extreme[i] = light; note(general, i, 1); } else if (high[i] - light >= 0.1 && light < 0.8) { way[i] = -1; extreme[i] = light; note(general, i, 0); }
      } else if (way[i] === 1) {
        if (light > extreme[i]) extreme[i] = light;
        else if (extreme[i] - light >= 0.1 && light < 0.8) { way[i] = -1; extreme[i] = light; note(general, i, 0); }
      } else if (light < extreme[i]) extreme[i] = light;
      else if (light - extreme[i] >= 0.1 && extreme[i] < 0.8) { way[i] = 1; extreme[i] = light; note(general, i, 1); }

      const sum = r + g + b;
      const [X, Y, Z] = [0.4124564 * r + 0.3575761 * g + 0.1804375 * b, 0.2126729 * r + 0.7151522 * g + 0.072175 * b, 0.0193339 * r + 0.119192 * g + 0.9503041 * b];
      const parts = X + 15 * Y + 3 * Z;
      const black = sum < 0.003;
      const [u, v, share] = black ? [0.1978, 0.4683, 0] : [(4 * X) / parts, (9 * Y) / parts, r / sum];
      if (share >= 0.8) {
        if (red.is[i] === 0 && Math.hypot(u - red.otherU[i], v - red.otherV[i]) > 0.2) { note(red, i, 1); red.is[i] = 1; red.share[i] = 0; } else if (red.is[i] === -1) { red.is[i] = 1; red.share[i] = 0; }
        if (red.is[i] === 1 && share > red.share[i]) { red.share[i] = share; red.u[i] = u; red.v[i] = v; }
      } else {
        if (red.is[i] === 1 && Math.hypot(u - red.u[i], v - red.v[i]) > 0.2) { note(red, i, 0); red.is[i] = 0; red.otherFar[i] = -1; } else if (red.is[i] === -1) { red.is[i] = 0; red.otherFar[i] = -1; }
        const far = Math.hypot(u - 0.4507, v - 0.5229);
        if (red.is[i] === 0 && far > red.otherFar[i]) { red.otherFar[i] = far; red.otherU[i] = u; red.otherV[i] = v; }
      }
    }
    count(general);
    count(red);
    frame += 1;
  };

  await rawFrames([...(loops ? ['-stream_loop', '1'] : []), ...source.args, '-vf', `scale=${columns}:${rows}:flags=area,format=rgb24`, '-fps_mode', 'cfr', '-r', String(source.fps)], cells * 3, look);
  const result = (kind) => ({ fails: kind.most >= TOO_MANY, flashes: kind.most / 2, at: kind.mostAt, spans: kind.spans });
  return { general: result(general), red: result(red) };
}
