/**
 * Measures a mark (a logo, a symbol, an icon) from its pixels: the thinnest line, the smallest gap, where its weight lies,
 * and how much of it exists only as a difference between two colours and is lost in one colour or in grey.
 */
import { contrast, over, toOklch } from './color.mjs';

/** How different two colours look: 0.02 is hardly visible, 0.1 is another colour. */
export function difference(a, b) {
  const [p, q] = [toOklch(a), toOklch(b)];
  const turn = (Math.min(p.c, q.c) * Math.abs(((p.h - q.h + 540) % 360) - 180) * Math.PI) / 180;
  return Math.hypot(p.l - q.l, p.c - q.c, turn);
}

/** Squared distance of every pixel to the nearest pixel that is not in the mask (Felzenszwalb and Huttenlocher). */
function distances(mask, width, height) {
  const far = 1e12;
  const field = new Float64Array(width * height);
  for (let i = 0; i < field.length; i += 1) field[i] = mask[i] ? far : 0;
  const size = Math.max(width, height);
  const [line, result, at, from] = [new Float64Array(size), new Float64Array(size), new Int32Array(size), new Float64Array(size + 1)];
  const pass = (start, step, n) => {
    for (let i = 0; i < n; i += 1) line[i] = field[start + i * step];
    let k = 0;
    at[0] = 0;
    from[0] = -Infinity;
    from[1] = Infinity;
    for (let q = 1; q < n; q += 1) {
      let s;
      do { const v = at[k]; s = (line[q] + q * q - line[v] - v * v) / (2 * q - 2 * v); } while (s <= from[k] && (k -= 1) > -1);
      k += 1;
      at[k] = q;
      from[k] = s;
      from[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < n; q += 1) { while (from[k + 1] < q) k += 1; result[q] = (q - at[k]) ** 2 + line[at[k]]; }
    for (let i = 0; i < n; i += 1) field[start + i * step] = result[i];
  };
  for (let x = 0; x < width; x += 1) pass(x, width, height);
  for (let y = 0; y < height; y += 1) pass(y * width, 1, width);
  return field;
}

/** What disappears when a pen of this radius draws the mask: { lost, pieces: [{ area, box }] }, in pixels. */
function lostTo(radius, mask, depth, width, height) {
  const core = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i += 1) core[i] = depth[i] > radius * radius ? 0 : 1;
  const reach = distances(core, width, height);
  const lost = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i += 1) lost[i] = mask[i] && reach[i] > (radius + 0.6) ** 2 ? 1 : 0;
  const pieces = [];
  const stack = [];
  for (let start = 0; start < lost.length; start += 1) {
    if (lost[start] !== 1) continue;
    let [x0, x1, y0, y1] = [width, 0, height, 0];
    const own = [];
    stack.push(start);
    lost[start] = 2;
    while (stack.length) {
      const i = stack.pop();
      const [x, y] = [i % width, Math.floor(i / width)];
      own.push(i);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [nx, ny] = [x + dx, y + dy];
        const j = ny * width + nx;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height && lost[j] === 1) { lost[j] = 2; stack.push(j); }
      }
    }
    if (own.length >= 4 * radius * radius) pieces.push({ own, box: { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 } });
  }
  return { lost, pieces: pieces.sort((a, b) => b.own.length - a.own.length) };
}

/**
 * The thinnest line of a mask that is at least as long as it is wide: { width, box } in pixels, or null when nothing is
 * thinner than `limit`. Sharp tips (in an M, an A, a star) are thin by nature and do not count: what a pen cannot reach in a
 * tip grows steadily with the pen, while a line is there with a thin pen and gone with a thicker one.
 */
export function thinnest(mask, width, height, limit) {
  const depth = distances(mask, width, height);
  const least = limit * 0.07; // about 1% of the mark; shorter pieces are only the steps of the pixels
  let before = lostTo(0.6, mask, depth, width, height).lost;
  const test = (radius) => {
    const now = lostTo(radius, mask, depth, width, height);
    const line = now.pieces.find(({ own, box }) => Math.max(box.width, box.height) > least && own.reduce((sum, i) => sum + (before[i] ? 1 : 0), 0) < 0.3 * own.length);
    return { lost: now.lost, hit: line && { width: radius * 2, box: line.box } };
  };
  let [low, found] = [0.6, null];
  for (let radius = 0.81; radius * 2 <= limit; radius *= 1.35) {
    const { lost, hit } = test(radius);
    if (hit) { found = hit; break; }
    [low, before] = [radius, lost];
  }
  if (!found) return null;
  for (let i = 0; i < 4; i += 1) { const middle = (low + found.width / 2) / 2; const { hit } = test(middle); if (hit) found = hit; else low = middle; }
  return found;
}

/** How many separate pieces of ink there are, without specks. A symbol has a few, a written name has one for each letter. */
function countPieces(mask, width, height) {
  const seen = new Uint8Array(mask.length);
  let count = 0;
  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || seen[start]) continue;
    const stack = [start];
    let area = 0;
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop();
      area += 1;
      const x = i % width;
      for (const j of [x && i - 1, x < width - 1 && i + 1, i - width, i + width]) if (j > 0 && j < mask.length && mask[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
    }
    if (area > mask.length * 0.0004) count += 1;
  }
  return count;
}

/**
 * Where two openings of a mask, or an opening and the outside, come closest: { width, box } in pixels, or null. The openings
 * grow until two of them meet. In small sizes they meet there, although no line of the mark is that thin.
 */
export function bridge(mask, width, height, limit) {
  const depth = distances(mask, width, height);
  const [parent, size] = [new Int32Array(mask.length).fill(-1), new Uint32Array(mask.length)];
  const least = width * height * 0.0004; // an opening, not a stray pixel
  const root = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const order = [];
  for (let i = 0; i < mask.length; i += 1) if (depth[i] <= (limit / 2) ** 2) order.push(i);
  order.sort((a, b) => depth[a] - depth[b]);
  for (const i of order) {
    parent[i] = i;
    size[i] = mask[i] ? 0 : 1;
    const [x, y] = [i % width, Math.floor(i / width)];
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const [nx, ny] = [x + dx, y + dy];
      const j = ny * width + nx;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= width || ny >= height || parent[j] < 0) continue;
      const [a, b] = [root(i), root(j)];
      if (a === b) continue;
      const wide = 2 * Math.sqrt(depth[i]);
      if (mask[i] && size[a] >= least && size[b] >= least) return { width: wide, box: { x: x - wide / 2, y: y - wide / 2, width: wide, height: wide } };
      parent[a] = b;
      size[b] += size[a];
    }
  }
  return null;
}

/**
 * Reads a picture { width, height, channels: 4, data }. Colours are taken where at least half of a pixel is covered.
 * Returns { box, centre, colours: [{ hex, share }], line, gap, neck, pieces, inner, greyed, opaque }, lengths in pixels.
 */
export function readMark({ width, height, data }) {
  const ink = new Uint8Array(width * height);
  const seen = new Map();
  let [x0, x1, y0, y1, sum, sx, sy, count] = [width, -1, height, -1, 0, 0, 0, 0];
  for (let i = 0; i < ink.length; i += 1) {
    const alpha = data[i * 4 + 3] / 255;
    if (alpha > 0) { sum += alpha; sx += (i % width) * alpha; sy += Math.floor(i / width) * alpha; }
    if (alpha < 0.5) continue;
    ink[i] = 1;
    count += 1;
    const [x, y] = [i % width, Math.floor(i / width)];
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    const key = ((data[i * 4] >> 3) << 10) | ((data[i * 4 + 1] >> 3) << 5) | (data[i * 4 + 2] >> 3);
    const entry = seen.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    entry.n += 1; entry.r += data[i * 4]; entry.g += data[i * 4 + 1]; entry.b += data[i * 4 + 2];
    seen.set(key, entry);
  }
  if (!count) return null;
  const colourAt = (i) => ({ r: data[i * 4] / 255, g: data[i * 4 + 1] / 255, b: data[i * 4 + 2] / 255, a: 1 });
  const colours = [...seen.values()].sort((a, b) => b.n - a.n).slice(0, 24).map(({ n, r, g, b }) => ({ share: n / count, colour: { r: r / n / 255, g: g / n / 255, b: b / n / 255, a: 1 } }));
  // A line of ink that is thinner than everything else, and a line of ground between two pieces of ink.
  const limit = Math.max(x1 - x0, y1 - y0) / 6;
  const pad = Math.ceil(limit / 2) + 4; // wider than the largest pen, or the strip around the mark itself counts as a gap
  const [w, h] = [x1 - x0 + 1 + 2 * pad, y1 - y0 + 1 + 2 * pad];
  const [inside, outside] = [new Uint8Array(w * h), new Uint8Array(w * h).fill(1)];
  for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) if (ink[y * width + x]) { const j = (y - y0 + pad) * w + x - x0 + pad; inside[j] = 1; outside[j] = 0; }
  const place = (hit) => hit && { width: hit.width, box: { ...hit.box, x: hit.box.x + x0 - pad, y: hit.box.y + y0 - pad } };
  let line = thinnest(inside, w, h, limit);
  // In flat artwork every colour is measured too: a white line on a red shape is a line, although the shape is solid.
  const flat = colours.reduce((list, { share, colour }) => { const near = list.find((item) => difference(item.colour, colour) < 0.07); if (near) near.share += share; else list.push({ share, colour }); return list; }, []).filter(({ share }) => share > 0.004);
  if (flat.length > 1 && flat.length < 7) {
    const masks = flat.map(() => new Uint8Array(w * h));
    const known = new Map();
    let covered = 0;
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) {
      const i = y * width + x;
      if (!ink[i]) continue;
      const key = (data[i * 4] << 16) | (data[i * 4 + 1] << 8) | data[i * 4 + 2];
      if (!known.has(key)) known.set(key, flat.findIndex(({ colour }) => difference(colour, colourAt(i)) < 0.06));
      const which = known.get(key);
      if (which < 0) continue;
      covered += 1;
      masks[which][(y - y0 + pad) * w + x - x0 + pad] = 1;
    }
    // In a gradient the areas would only be steps of it.
    if (covered > 0.94 * count) for (const mask of masks) { const hit = thinnest(mask, w, h, line?.width ?? limit); if (hit && hit.width > 2.5 && (!line || hit.width < line.width)) line = hit; }
  }
  // Edges between two colours inside the mark, against its outline.
  let [outline, inner, greyed] = [0, 0, 0];
  const step = 3; // a soft edge is about two pixels wide
  for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) {
    const i = y * width + x;
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const [nx, ny] = [x + dx, y + dy];
      if (ink[i] !== (nx < width && ny < height ? ink[ny * width + nx] : 0)) outline += 1;
      const j = (y + dy * step) * width + x + dx * step;
      if (!ink[i] || x + dx * step > x1 || y + dy * step > y1 || !ink[j]) continue;
      if (Math.abs(data[i * 4] - data[j * 4]) + Math.abs(data[i * 4 + 1] - data[j * 4 + 1]) + Math.abs(data[i * 4 + 2] - data[j * 4 + 2]) < 40) continue;
      const [a, b] = [colourAt(i), colourAt(j)];
      if (difference(a, b) < 0.1) continue;
      inner += 1 / step;
      if (contrast(a, b) < 1.35) greyed += 1 / step;
    }
  }
  return {
    box: { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }, centre: { x: sx / sum, y: sy / sum }, colours, filled: count / ((x1 - x0 + 1) * (y1 - y0 + 1)),
    line: place(line), gap: place(thinnest(outside, w, h, limit)), neck: place(bridge(inside, w, h, limit)), pieces: countPieces(ink, width, height), inner: inner / outline, greyed: inner ? greyed / inner : 0, opaque: count > 0.995 * width * height,
  };
}

/** Share of the mark that is weaker than this contrast on a ground. */
export const weakOn = ({ colours }, ground, least = 2) => colours.reduce((sum, { share, colour }) => sum + (contrast(over(colour, ground), ground) < least ? share : 0), 0);
