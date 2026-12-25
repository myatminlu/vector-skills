/**
 * Reads a PDF with nothing but Node: page boxes, every text, line, area and picture with its size and colour, and the
 * shapes of the letters. It can also write one anew with exact page boxes and with CMYK or spot colours in place of RGB ones.
 *
 *   const pdf = openPdf(fs.readFileSync('flyer.pdf'));
 *   for (const page of pdf.pages()) walkPage(pdf, page, { text: (run) => …, paint: (shape) => …, picture: (image) => … });
 *
 * How values look here: a name is '/Name', a string is a Buffer, a reference is a Ref, a dictionary is a plain object.
 * Not read: encrypted files, LZW and JBIG2 data, form fields, notes.
 */
import zlib from 'node:zlib';

import { UserError } from './browser.mjs';

export const MM = 25.4 / 72; // one point in millimetres

class Ref { constructor(n) { this.n = n; } }
class Operator { constructor(name) { this.name = name; } }
const isDict = (value) => !!value && typeof value === 'object' && !Array.isArray(value) && !Buffer.isBuffer(value) && !(value instanceof Ref) && !(value instanceof Operator);

// ------------------------------------------------------------------------------------------------ reading values

class Reader {
  constructor(text, at = 0) { this.text = text; this.at = at; }

  skip() {
    const space = /(?:[\0\t\n\f\r ]+|%[^\r\n]*)*/y;
    space.lastIndex = this.at;
    space.test(this.text);
    this.at = space.lastIndex;
    return this.at < this.text.length;
  }

  /** The next value, an Operator, or undefined at the end. */
  read() {
    if (!this.skip()) return undefined;
    const { text } = this;
    const c = text[this.at];
    if (c === '/') {
      const word = this.word(1);
      return `/${word.replace(/#([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)))}`;
    }
    if (c === '<' && text[this.at + 1] === '<') {
      this.at += 2;
      const dict = {};
      while (this.skip() && !text.startsWith('>>', this.at)) { const key = this.read(); dict[String(key).slice(1)] = this.read(); }
      this.at += 2;
      return dict;
    }
    if (c === '<') {
      const end = text.indexOf('>', this.at);
      const hex = text.slice(this.at + 1, end).replace(/[^0-9A-Fa-f]/g, '');
      this.at = end + 1;
      return Buffer.from(hex.length % 2 ? `${hex}0` : hex, 'hex');
    }
    if (c === '[') {
      this.at += 1;
      const list = [];
      while (this.skip() && text[this.at] !== ']') list.push(this.read());
      this.at += 1;
      return list;
    }
    if (c === '(') return this.string();
    const word = this.word(0);
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) {
      const reference = /[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+R(?![A-Za-z0-9])/y;
      reference.lastIndex = this.at;
      if (/^\d+$/.test(word) && reference.test(text)) { this.at = reference.lastIndex; return new Ref(Number(word)); }
      return Number(word);
    }
    return word === 'true' ? true : word === 'false' ? false : word === 'null' ? null : new Operator(word);
  }

  word(from) {
    const letters = /[^\0\t\n\f\r ()<>[\]{}/%]*/y;
    letters.lastIndex = this.at + from;
    letters.test(this.text);
    const word = this.text.slice(this.at + from, letters.lastIndex) || (from ? '' : this.text[this.at]);
    this.at = Math.max(letters.lastIndex, this.at + 1);
    return word;
  }

  string() {
    const { text } = this;
    let out = '';
    let depth = 1;
    let at = this.at + 1;
    for (; at < text.length; at += 1) {
      const c = text[at];
      if (c === '\\') {
        const octal = text.slice(at + 1, at + 4).match(/^[0-7]{1,3}/)?.[0];
        if (octal) { out += String.fromCharCode(Number.parseInt(octal, 8) & 255); at += octal.length; continue; }
        at += 1;
        if (text[at] === '\r' && text[at + 1] === '\n') at += 1;
        out += { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '\n': '', '\r': '' }[text[at]] ?? text[at];
        continue;
      }
      if (c === '(') depth += 1;
      if (c === ')') { depth -= 1; if (!depth) break; }
      out += c;
    }
    this.at = at + 1;
    return Buffer.from(out, 'latin1');
  }
}

export function openPdf(bytes) {
  const text = bytes.toString('latin1');
  const objects = new Map(); // number → { value, from, to, at }: where its stream lies, and where it was defined
  const replaced = []; // earlier versions of an object that a later save defined again
  const add = (n, entry) => {
    const known = objects.get(n);
    if (known) replaced.push(known.at > entry.at ? entry : known);
    if (!(known?.at > entry.at)) objects.set(n, entry);
  };
  const find = /(?<![0-9])(\d{1,10})[\0\t\n\f\r ]+\d{1,5}[\0\t\n\f\r ]+obj(?![a-z])/g;
  for (let hit = find.exec(text); hit; hit = find.exec(text)) {
    const reader = new Reader(text, find.lastIndex);
    const entry = { value: reader.read(), at: hit.index };
    reader.skip();
    if (isDict(entry.value) && text.startsWith('stream', reader.at)) {
      entry.from = reader.at + 6;
      if (text[entry.from] === '\r') entry.from += 1;
      if (text[entry.from] === '\n') entry.from += 1;
      const length = entry.value.Length;
      const sure = typeof length === 'number' && /^\s*endstream/.test(text.slice(entry.from + length, entry.from + length + 20));
      entry.to = sure ? entry.from + length : text.indexOf('endstream', entry.from);
      if (entry.to < 0) entry.to = text.length;
      find.lastIndex = entry.to;
    } else find.lastIndex = Math.max(reader.at, find.lastIndex);
    add(Number(hit[1]), entry);
  }
  const trailer = {};
  for (const hit of text.matchAll(/trailer/g)) { const value = new Reader(text, hit.index + 7).read(); if (isDict(value)) Object.assign(trailer, value); }
  for (const { value } of objects.values()) if (value?.Type === '/XRef') Object.assign(trailer, { Root: value.Root, Info: value.Info, ...(value.Encrypt ? { Encrypt: value.Encrypt } : {}) });
  if (trailer.Encrypt) throw new UserError('This PDF is locked with a password or with rights. Ask for one that is not.');

  const pdf = {
    bytes, text, objects, replaced, trailer,
    get(value) { for (let i = 0; value instanceof Ref && i < 20; i += 1) value = objects.get(value.n)?.value; return value ?? null; },
    /** The data of a stream, unpacked; null when it is packed in a way this reader does not know. */
    data: (reference) => pdf.unpack(objects.get(reference?.n)),
    unpack(entry) {
      if (entry?.from === undefined) return null;
      let data = bytes.subarray(entry.from, entry.to);
      for (const filter of [pdf.get(entry.value.Filter) ?? []].flat().map(pdf.get)) {
        try {
          if (filter === '/FlateDecode' || filter === '/Fl') data = zlib.inflateSync(data, { finishFlush: zlib.constants.Z_SYNC_FLUSH });
          else if (filter === '/ASCIIHexDecode' || filter === '/AHx') data = Buffer.from(data.toString('latin1').replace(/[^0-9A-Fa-f]/g, ''), 'hex');
          else if (filter === '/ASCII85Decode' || filter === '/A85') data = ascii85(data.toString('latin1'));
          else return null;
        } catch { return null; }
      }
      return data;
    },
    pages() {
      const root = pdf.get(trailer.Root) ?? [...objects.values()].find(({ value }) => value?.Type === '/Catalog')?.value;
      const list = [];
      const visit = (reference, inherited, depth) => {
        const node = pdf.get(reference);
        if (!isDict(node) || depth > 40) return;
        const own = { ...inherited, ...Object.fromEntries(['MediaBox', 'CropBox', 'Resources', 'Rotate'].filter((key) => key in node).map((key) => [key, node[key]])) };
        if (node.Kids) for (const kid of pdf.get(node.Kids) ?? []) visit(kid, own, depth + 1);
        else list.push({ ...own, ...node, number: list.length + 1, n: reference.n });
      };
      if (root) visit(root.Pages, {}, 0);
      if (!list.length) throw new UserError('No pages found in this PDF. Is it complete?');
      return list;
    },
    /** How far a page is turned when it is shown: 0, 90, 180 or 270 degrees, clockwise. */
    turned: (page) => (((pdf.get(page.Rotate) ?? 0) % 360) + 360) % 360,
    /** From the page as it is written to the page as people see it: turned, and in points of the usual size. */
    view(page) {
      const unit = pdf.get(page.UserUnit) ?? 1;
      return { 90: [0, -unit, unit, 0, 0, 0], 180: [-unit, 0, 0, -unit, 0, 0], 270: [0, unit, -unit, 0, 0, 0] }[pdf.turned(page)] ?? [unit, 0, 0, unit, 0, 0];
    },
    /** A box of a page as people see it: { x, y, width, height } in points, or null. */
    box(page, name) {
      const four = pdf.get(page[name])?.map(pdf.get);
      return four?.length === 4 ? boxOf([apply(pdf.view(page), four[0], four[1]), apply(pdf.view(page), four[2], four[3])]) : null;
    },
  };
  // Newer files keep many small objects packed together in one stream.
  for (const [n, entry] of [...objects]) {
    if (entry.value?.Type !== '/ObjStm') continue;
    const packed = pdf.data(new Ref(n))?.toString('latin1');
    if (!packed) continue;
    const reader = new Reader(packed);
    const places = Array.from({ length: pdf.get(entry.value.N) }, () => [reader.read(), reader.read()]);
    for (const [number, offset] of places) add(number, { value: new Reader(packed, pdf.get(entry.value.First) + offset).read(), at: entry.at });
  }
  return pdf;
}

function ascii85(text) {
  const out = [];
  const digits = text.replace(/\s|~>[\s\S]*$|^<~/g, '').replaceAll('z', '!!!!!');
  for (let i = 0; i < digits.length; i += 5) {
    const five = digits.slice(i, i + 5);
    let value = 0;
    for (const c of five.padEnd(5, 'u')) value = value * 85 + c.charCodeAt(0) - 33;
    out.push(...[value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].slice(0, five.length - 1));
  }
  return Buffer.from(out);
}

// ------------------------------------------------------------------------------------------------ what is on a page

/** First `a`, then `b`. A matrix is [a b c d e f] as PDF writes it. */
export const multiply = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
export const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const scaleOf = (m) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
const boxOf = (points) => { const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)]; const [x, y] = [Math.min(...xs), Math.min(...ys)]; return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }; };
const overlap = (a, b) => { if (!a || !b) return a ?? b; const [x, y] = [Math.max(a.x, b.x), Math.max(a.y, b.y)]; return { x, y, width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x), height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y) }; };

/** A colour space in words: 'DeviceRGB', 'ICC CMYK', 'spot CutContour'. */
function spaceName(pdf, value, resources) {
  let space = pdf.get(value);
  if (typeof space === 'string') space = pdf.get((pdf.get(resources?.ColorSpace) ?? {})[space.slice(1)]) ?? space;
  if (typeof space === 'string') return { '/G': 'DeviceGray', '/RGB': 'DeviceRGB', '/CMYK': 'DeviceCMYK' }[space] ?? space.slice(1);
  const kind = pdf.get(space?.[0]);
  if (kind === '/ICCBased') return `ICC ${{ 1: 'grey', 3: 'RGB', 4: 'CMYK' }[pdf.get(pdf.get(space[1])?.N)] ?? ''}`.trim();
  if (kind === '/Separation' || kind === '/DeviceN') return `spot ${[pdf.get(space[1])].flat().map((name) => pdf.get(name).slice(1)).join(' + ')}`;
  if (kind === '/Indexed') return spaceName(pdf, space[1], resources);
  if (kind === '/Pattern') return 'Pattern';
  return kind ? kind.slice(1) : 'unknown';
}

/** The colours a gradient runs through, when it is written as plain steps from one colour to the next; else an empty list. */
function stopsOf(pdf, value) {
  const fn = pdf.get(value);
  if (fn?.FunctionType === 2) return [fn.C0, fn.C1].map((end) => pdf.get(end)).filter(Array.isArray);
  return fn?.FunctionType === 3 ? (pdf.get(fn.Functions) ?? []).flatMap((part) => stopsOf(pdf, part)) : [];
}

/** Whether a tile, or something inside it, is painted in RGB. */
function paintsRgb(pdf, reference, depth = 0) {
  const tile = pdf.get(reference);
  if (!tile || depth > 6) return false;
  const resources = pdf.get(tile.Resources) ?? {};
  const all = (kind) => Object.values(pdf.get(resources[kind]) ?? {});
  if (PAINTS_RGB.test(pdf.data(reference)?.toString('latin1') ?? '')) return true;
  if (all('Pattern').some((one) => { const { PatternType: kind, Shading: shading } = pdf.get(one) ?? {}; return kind === 2 ? /RGB/.test(spaceName(pdf, pdf.get(shading)?.ColorSpace, resources)) : paintsRgb(pdf, one, depth + 1); })) return true;
  return all('XObject').some((one) => { const item = pdf.get(one); return item?.Subtype === '/Image' ? !pdf.get(item.ImageMask) && /RGB/.test(spaceName(pdf, item.ColorSpace, resources)) : paintsRgb(pdf, one, depth + 1); });
}

function readFont(pdf, reference) {
  const dict = pdf.get(reference) ?? {};
  const type = pdf.get(dict.Subtype);
  const inner = type === '/Type0' ? pdf.get(pdf.get(dict.DescendantFonts)?.[0]) ?? {} : dict;
  const about = pdf.get(inner.FontDescriptor) ?? {};
  const file = about.FontFile2 ?? about.FontFile3 ?? about.FontFile;
  const matrix = pdf.get(dict.FontMatrix)?.map(pdf.get) ?? [0.001, 0, 0, 0.001, 0, 0];
  const widths = new Map();
  if (type === '/Type0') {
    const list = pdf.get(inner.W) ?? [];
    for (let i = 0; i < list.length;) {
      const next = pdf.get(list[i + 1]);
      if (Array.isArray(next)) { next.forEach((width, k) => widths.set(list[i] + k, pdf.get(width))); i += 2; } else { for (let code = list[i]; code <= next; code += 1) widths.set(code, pdf.get(list[i + 2])); i += 3; }
    }
  } else (pdf.get(dict.Widths) ?? []).forEach((width, k) => widths.set((pdf.get(dict.FirstChar) ?? 0) + k, pdf.get(width)));
  const other = type === '/Type0' ? pdf.get(inner.DW) ?? 1000 : pdf.get(about.MissingWidth) ?? 0;
  const words = new Map();
  const map = dict.ToUnicode && pdf.data(dict.ToUnicode)?.toString('latin1');
  const utf16 = (hex) => Buffer.from(hex.length % 4 ? hex.padStart(4, '0') : hex, 'hex').swap16().toString('utf16le');
  for (const [, block] of map?.matchAll(/beginbfchar([\s\S]*?)endbfchar/g) ?? []) for (const [, code, value] of block.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]*)>/g)) if (value) words.set(Number.parseInt(code, 16), utf16(value));
  for (const [, block] of map?.matchAll(/beginbfrange([\s\S]*?)endbfrange/g) ?? []) for (const [, from, to, value] of block.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
    const [start, end] = [Number.parseInt(from, 16), Number.parseInt(to, 16)];
    for (let code = start; code <= Math.min(end, start + 65535); code += 1) words.set(code, String.fromCodePoint(Number.parseInt(value.slice(-6), 16) + code - start));
  }
  const name = String(pdf.get(dict.BaseFont) ?? pdf.get(about.FontName) ?? '/unnamed').slice(1);
  return {
    dict, name: name.replace(/^[A-Z]{6}\+/, ''), kind: type === '/Type0' ? pdf.get(inner.Subtype)?.slice(1) : type?.slice(1), embedded: type === '/Type3' || !!file, file, wide: type === '/Type0',
    xHeight: pdf.get(about.XHeight) || null, width: (code) => (widths.get(code) ?? other) * (type === '/Type3' ? matrix[0] : 0.001), text: (code) => words.get(code) ?? (type === '/Type0' ? '' : String.fromCharCode(code)), matrix,
  };
}

/**
 * Goes through everything a page draws, in order. Every position is in points, y upwards, on the page as people see it.
 *   text({ font, glyphs: [{ code, matrix }], size, colour, hidden, words, box })     size in points as printed
 *   paint({ kind: 'fill' | 'line' | 'gradient', colour, width, overprint, box })     width of a line in points
 *   picture({ width, height, space, filter, ppi, box, mask })
 *   effect(name)                                                                     opacity, blending, overprint …
 * A colour is { space, values }; that of a gradient has no values but, when they can be read, the stops: a list of values.
 */
export function walkPage(pdf, page, on) {
  const black = { space: 'DeviceGray', values: [0] };
  const fonts = new Map();
  const run = (content, resources, start, depth) => {
    const reader = new Reader(content);
    const saved = [];
    let state = { ...start, fill: start.fill ?? black, stroke: start.stroke ?? black, line: start.line ?? 1, size: 1, leading: 0, letter: 0, word: 0, stretch: 1, rise: 0, mode: 0 };
    let args = [];
    let points = [];
    let clipping = false;
    let [matrix, lineStart] = [[1, 0, 0, 1, 0, 0], [1, 0, 0, 1, 0, 0]];
    const spans = []; // marked content; one with ActualText says what its letters read as
    const lookUp = (kind, name) => (pdf.get(resources?.[kind]) ?? {})[String(name).slice(1)];
    const place = (x, y) => { points.push(apply(state.ctm, x, y)); };
    const move = (x, y) => { lineStart = multiply([1, 0, 0, 1, x, y], lineStart); matrix = lineStart; };
    const device = (space) => (values) => ({ space, values });
    const shade = (value) => { const shading = pdf.get(value) ?? {}; return { space: `gradient ${spaceName(pdf, shading.ColorSpace, resources)}`, values: [], stops: stopsOf(pdf, shading.Function) }; };
    const colours = { g: device('DeviceGray'), rg: device('DeviceRGB'), k: device('DeviceCMYK') };
    const paint = (kind, colour) => {
      if (!points.length && kind !== 'gradient') return;
      const width = state.line * scaleOf(state.ctm);
      const box = points.length ? boxOf(points) : state.clip;
      const grown = kind === 'line' ? { x: box.x - width / 2, y: box.y - width / 2, width: box.width + width, height: box.height + width } : box;
      on.paint?.({ kind: colour.space.startsWith('gradient') ? 'gradient' : kind, colour, width: kind === 'line' ? width : undefined, overprint: !!state.overprint, box: overlap(grown, state.clip) });
    };
    const show = (bytes) => {
      if (!state.font) return;
      const { font, size } = state;
      const glyphs = [];
      let words = '';
      for (let i = 0; i < bytes.length; i += font.wide ? 2 : 1) {
        const code = font.wide ? (bytes[i] << 8) | bytes[i + 1] : bytes[i];
        glyphs.push({ code, matrix: multiply(multiply([size * state.stretch, 0, 0, size, 0, state.rise], matrix), state.ctm) });
        words += font.text(code);
        matrix = multiply([1, 0, 0, 1, (font.width(code) * size + state.letter + (!font.wide && code === 32 ? state.word : 0)) * state.stretch, 0], matrix);
      }
      if (!glyphs.length) return;
      const span = spans.findLast((item) => item.words !== undefined);
      if (span) { words = span.words; span.words = ''; }
      const end = multiply(multiply([size, 0, 0, size, 0, 0], matrix), state.ctm);
      const box = boxOf([apply(glyphs[0].matrix, 0, -0.2), apply(glyphs[0].matrix, 0, 0.75), apply(end, 0, -0.2), apply(end, 0, 0.75)]);
      on.text?.({ font, glyphs, words, size: Math.abs(size) * scaleOf(multiply(matrix, state.ctm)), colour: state.mode === 1 ? state.stroke : state.fill, hidden: state.mode === 3 || state.mode === 7, box });
    };
    const draw = {
      q: () => saved.push(state), Q: () => { state = saved.pop() ?? state; }, cm: (...m) => { state.ctm = multiply(m, state.ctm); },
      w: (width) => { state.line = width; },
      m: place, l: place, c: (a, b, c, d, e, f) => { place(a, b); place(c, d); place(e, f); }, v: (a, b, c, d) => { place(a, b); place(c, d); }, y: (a, b, c, d) => { place(a, b); place(c, d); },
      re: (x, y, w, h) => { place(x, y); place(x + w, y); place(x + w, y + h); place(x, y + h); },
      W: () => { clipping = true; }, 'W*': () => { clipping = true; },
      cs: (name) => { state.fill = { space: spaceName(pdf, name, resources), values: [] }; }, CS: (name) => { state.stroke = { space: spaceName(pdf, name, resources), values: [] }; },
      BT: () => { matrix = [1, 0, 0, 1, 0, 0]; lineStart = matrix; }, Tf: (name, size) => {
        if (!fonts.has(`${depth}${name}`) || depth) fonts.set(`${depth}${name}`, readFont(pdf, lookUp('Font', name)));
        state.font = fonts.get(`${depth}${name}`);
        state.size = size;
      },
      Tm: (...m) => { matrix = m; lineStart = m; }, Td: move, TD: (x, y) => { state.leading = -y; move(x, y); }, 'T*': () => move(0, -state.leading), TL: (value) => { state.leading = value; },
      Tc: (value) => { state.letter = value; }, Tw: (value) => { state.word = value; }, Tz: (value) => { state.stretch = value / 100; }, Ts: (value) => { state.rise = value; }, Tr: (value) => { state.mode = value; },
      Tj: show, "'": (bytes) => { move(0, -state.leading); show(bytes); }, '"': (word, letter, bytes) => { Object.assign(state, { word, letter }); move(0, -state.leading); show(bytes); },
      TJ: (list) => list.forEach((item) => { if (Buffer.isBuffer(item)) show(item); else matrix = multiply([1, 0, 0, 1, (-item / 1000) * state.size * state.stretch, 0], matrix); }),
      BDC: (_, about) => { const words = pdf.get(typeof about === 'string' ? lookUp('Properties', about) : about)?.ActualText; spans.push({ words: Buffer.isBuffer(words) ? decodeText(words) : undefined }); }, BMC: () => spans.push({}), EMC: () => spans.pop(),
      gs: (name) => {
        const set = pdf.get(lookUp('ExtGState', name)) ?? {};
        if ([set.ca, set.CA].some((value) => value !== undefined && pdf.get(value) < 1)) on.effect?.('opacity');
        if (!['/Normal', '/Compatible', null].includes([pdf.get(set.BM)].flat()[0])) on.effect?.('blending');
        if (isDict(pdf.get(set.SMask))) on.effect?.('soft mask');
        if (set.LW !== undefined) state.line = pdf.get(set.LW);
        for (const key of ['op', 'OP']) if (set[key] !== undefined) state.overprint = pdf.get(set[key]) || pdf.get(set.OP);
      },
      sh: (name) => paint('gradient', shade(lookUp('Shading', name))),
      Do: (name) => {
        const reference = lookUp('XObject', name);
        const item = pdf.get(reference);
        if (item?.Subtype === '/Image') {
          const box = boxOf([[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => apply(state.ctm, x, y)));
          const [width, height] = [pdf.get(item.Width), pdf.get(item.Height)];
          const [across, down] = [Math.hypot(state.ctm[0], state.ctm[1]), Math.hypot(state.ctm[2], state.ctm[3])];
          on.picture?.({ width, height, space: pdf.get(item.ImageMask) ? 'mask' : spaceName(pdf, item.ColorSpace, resources), bits: pdf.get(item.BitsPerComponent), filter: [pdf.get(item.Filter)].flat().map((filter) => String(pdf.get(filter) ?? 'none').replace('/', '')).join(' + '), ppi: Math.min(width / (across / 72), height / (down / 72)), mask: !!item.SMask, box: overlap(box, state.clip) });
        } else if (item?.Subtype === '/Form' && depth < 12) {
          if (pdf.get(pdf.get(item.Group)?.S) === '/Transparency') on.effect?.('transparency group');
          const inside = pdf.data(reference);
          if (inside) run(inside.toString('latin1'), pdf.get(item.Resources) ?? resources, { ...state, ctm: multiply(pdf.get(item.Matrix)?.map(pdf.get) ?? [1, 0, 0, 1, 0, 0], state.ctm) }, depth + 1);
        }
      },
    };
    const setColour = (key, name) => {
      if (args.length === 0) return;
      const last = args.at(-1);
      if (typeof last !== 'string') { state[key] = { space: state[key].space, values: args.filter((value) => typeof value === 'number') }; return; }
      const pattern = pdf.get(lookUp('Pattern', last)) ?? {};
      state[key] = pattern.PatternType === 2 ? shade(pattern.Shading) : { space: paintsRgb(pdf, lookUp('Pattern', last)) ? 'pattern in RGB' : 'pattern', values: [] };
    };
    while (reader.skip()) {
      const value = reader.read();
      if (!(value instanceof Operator)) { args.push(value); continue; }
      const { name } = value;
      if (name === 'q') { saved.push({ ...state }); } else if (colours[name]) state.fill = colours[name](args);
      else if (colours[name.toLowerCase()] && name === name.toUpperCase()) state.stroke = colours[name.toLowerCase()](args);
      else if (/^scn?$/.test(name)) setColour('fill');
      else if (/^SCN?$/.test(name)) setColour('stroke');
      else if (name === 'BI') { const end = /[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/g; end.lastIndex = reader.at; reader.at = end.test(content) ? end.lastIndex : content.length; on.effect?.('inline picture'); } else if (/^([fFbBsSn]\*?)$/.test(name)) {
        if (/^[fFbB]/.test(name)) { paint('fill', state.fill); if (state.overprint) on.effect?.(isWhite(state.fill) ? 'white overprint' : 'overprint'); }
        if (/^[sSbB]/.test(name)) paint('line', state.stroke);
        if (clipping && points.length) state.clip = overlap(boxOf(points), state.clip);
        clipping = false;
        points = [];
      } else {
        try { draw[name]?.(...args); } catch { /* one broken operator does not hide the rest of the page */ }
        if (/^T[jJ]$|^['"]$/.test(name) && state.overprint) on.effect?.(isWhite(state.fill) ? 'white overprint' : 'overprint');
      }
      args = [];
    }
  };
  const content = contentsOf(pdf, page).map((part) => pdf.data(part)?.toString('latin1') ?? '').join('\n');
  run(content, pdf.get(page.Resources), { ctm: pdf.view(page), clip: pdf.box(page, 'MediaBox') }, 0);
}

const decodeText = (bytes) => (bytes[0] === 0xfe && bytes[1] === 0xff ? Buffer.from(bytes.subarray(2)).swap16().toString('utf16le') : bytes.toString('latin1'));
export const isWhite = ({ space, values }) => values.length > 0 && (/CMYK/.test(space) ? values.every((value) => value === 0) : /RGB|Gray|grey/.test(space) && values.every((value) => value === 1));

/** What the file says about itself: version, maker, PDF/X label, output intent. */
export function aboutPdf(pdf) {
  const info = pdf.get(pdf.trailer.Info) ?? {};
  const words = (value) => (Buffer.isBuffer(pdf.get(value)) ? decodeText(pdf.get(value)) : '');
  const root = pdf.get(pdf.trailer.Root) ?? {};
  const packed = root.Metadata && pdf.data(root.Metadata)?.toString('utf8');
  const intent = pdf.get(pdf.get(root.OutputIntents)?.[0]);
  return {
    version: pdf.text.match(/%PDF-(\d\.\d)/)?.[1], producer: words(info.Producer), label: words(info.GTS_PDFXVersion) || packed?.match(/GTS_PDFXVersion(?:>|=")([^<"]+)/)?.[1] || null,
    intent: intent ? words(intent.OutputConditionIdentifier) || words(intent.Info) || 'unnamed' : null, layers: (pdf.get(pdf.get(root.OCProperties)?.OCGs) ?? []).map((layer) => words(pdf.get(layer)?.Name)),
  };
}

// ------------------------------------------------------------------------------------------------ shapes of letters

const outlines = new WeakMap();

/**
 * The shape of one glyph for a size of 1: a list of ['M' | 'L' | 'Q' | 'C' | 'Z', ...numbers], y upwards.
 * Works for TrueType letters and for letters stored as drawings (Type 3), which is all that Chromium writes.
 */
export function glyphShape(pdf, font, code) {
  if (font.kind === 'Type3') {
    const names = [];
    let at = 0;
    for (const item of pdf.get(pdf.get(font.dict.Encoding)?.Differences) ?? []) { if (typeof item === 'number') at = item; else { names[at] = item; at += 1; } }
    const drawing = pdf.data((pdf.get(font.dict.CharProcs) ?? {})[names[code]?.slice(1)]);
    if (!drawing) return [];
    const reader = new Reader(drawing.toString('latin1'));
    const shape = [];
    let args = [];
    const pairs = () => Array.from({ length: args.length / 2 }, (_, i) => apply(font.matrix, args[i * 2], args[i * 2 + 1])).flat();
    while (reader.skip()) {
      const value = reader.read();
      if (!(value instanceof Operator)) { args.push(value); continue; }
      if (value.name === 'm' || value.name === 'l' || value.name === 'c') shape.push([value.name.toUpperCase(), ...pairs()]);
      if (value.name === 'h') shape.push(['Z']);
      if (value.name === 'Do') throw new UserError('This text is drawn with a colour or picture font (an emoji?), which has no single shape. Take it out, or keep the picture as PNG.');
      args = [];
    }
    return shape;
  }
  if (font.kind !== 'CIDFontType2' && font.kind !== 'TrueType') throw new UserError(`Cannot read the letter shapes of ${font.name} (${font.kind}).`);
  let tables = outlines.get(font);
  if (!tables) {
    const file = pdf.data(font.file);
    const at = (name) => { for (let i = 0; i < file.readUInt16BE(4); i += 1) if (file.toString('latin1', 12 + i * 16, 16 + i * 16) === name) return file.readUInt32BE(20 + i * 16); return -1; };
    tables = { file, glyf: at('glyf'), loca: at('loca'), long: file.readInt16BE(at('head') + 50) === 1, em: file.readUInt16BE(at('head') + 18) };
    outlines.set(font, tables);
  }
  return trueTypeShape(tables, code, 0).map(([name, ...numbers]) => [name, ...numbers.map((value) => value / tables.em)]);
}

function trueTypeShape({ file, glyf, loca, long, em }, glyph, depth) {
  const offset = (i) => (long ? file.readUInt32BE(loca + i * 4) : file.readUInt16BE(loca + i * 2) * 2);
  if (offset(glyph) === offset(glyph + 1) || depth > 6) return [];
  let at = glyf + offset(glyph);
  const contours = file.readInt16BE(at);
  at += 10;
  const byte = () => { at += 1; return file[at - 1]; };
  const short = () => { at += 2; return file.readInt16BE(at - 2); };
  if (contours < 0) {
    // A letter with an accent is often two other glyphs, moved and scaled.
    const parts = [];
    let flags;
    do {
      flags = short() & 0xffff;
      const part = short() & 0xffff;
      const [dx, dy] = flags & 1 ? [short(), short()] : [(byte() << 24) >> 24, (byte() << 24) >> 24];
      let [a, b, c, d] = [1, 0, 0, 1];
      if (flags & 8) { a = short() / 16384; d = a; } else if (flags & 64) { a = short() / 16384; d = short() / 16384; } else if (flags & 128) { a = short() / 16384; b = short() / 16384; c = short() / 16384; d = short() / 16384; }
      const shape = trueTypeShape({ file, glyf, loca, long, em }, part, depth + 1);
      const move = [a, b, c, d, flags & 2 ? dx : 0, flags & 2 ? dy : 0];
      parts.push(...shape.map(([name, ...n]) => [name, ...Array.from({ length: n.length / 2 }, (_, i) => apply(move, n[i * 2], n[i * 2 + 1])).flat()]));
    } while (flags & 32);
    return parts;
  }
  const ends = Array.from({ length: contours }, () => short() & 0xffff);
  const count = (ends.at(-1) ?? -1) + 1;
  const hints = short(); // two bytes give the length of the hinting program, which is skipped
  at += hints;
  const flags = [];
  while (flags.length < count) { const flag = byte(); flags.push(flag); if (flag & 8) for (let i = byte(); i > 0; i -= 1) flags.push(flag); }
  const axis = (small, same) => { let value = 0; return flags.map((flag) => { if (flag & small) value += flag & same ? byte() : -byte(); else if (!(flag & same)) value += short(); return value; }); };
  const [xs, ys] = [axis(2, 16), axis(4, 32)];
  const shape = [];
  let from = 0;
  for (const end of ends) {
    const ring = [];
    for (let i = from; i <= end; i += 1) {
      const next = i === end ? from : i + 1;
      ring.push({ x: xs[i], y: ys[i], on: flags[i] & 1 });
      // Two control points in a row have a point of the curve halfway between them.
      if (!(flags[i] & 1) && !(flags[next] & 1)) ring.push({ x: (xs[i] + xs[next]) / 2, y: (ys[i] + ys[next]) / 2, on: 1 });
    }
    from = end + 1;
    const first = ring.findIndex((point) => point.on);
    if (first < 0) continue;
    const turned = [...ring.slice(first), ...ring.slice(0, first), ring[first]];
    shape.push(['M', turned[0].x, turned[0].y]);
    for (let i = 1; i < turned.length; i += 1) {
      if (turned[i].on) shape.push(['L', turned[i].x, turned[i].y]);
      else { shape.push(['Q', turned[i].x, turned[i].y, turned[i + 1].x, turned[i + 1].y]); i += 1; }
    }
    shape.push(['Z']);
  }
  return shape;
}

// ------------------------------------------------------------------------------------------------ writing a PDF

const plain = (value) => (Number.isInteger(value) ? String(value) : value.toFixed(10).replace(/\.?0+$/, ''));
/** A value as PDF writes it. `numbers` tells which number an object has in the new file. */
function write(value, numbers) {
  const inside = (item) => write(item, numbers);
  if (value instanceof Ref) return numbers.has(value.n) ? `${numbers.get(value.n)} 0 R` : 'null';
  if (typeof value === 'string') return `/${value.slice(1).replace(/[^A-Za-z0-9_.+-]/g, (c) => `#${c.charCodeAt(0).toString(16).padStart(2, '0')}`)}`;
  if (typeof value === 'number') return plain(value);
  if (Buffer.isBuffer(value)) return `<${value.toString('hex')}>`;
  if (Array.isArray(value)) return `[${value.map(inside).join(' ')}]`;
  return isDict(value) ? `<<${Object.entries(value).map(([key, item]) => `${inside(`/${key}`)} ${inside(item)}`).join(' ')}>>` : String(value);
}

/** Puts finished objects, numbered from 1, into a file with one table of where each of them begins. The first is the catalogue. */
function pack(bodies, { version = '1.4', about = '' } = {}) {
  const parts = [Buffer.from(`%PDF-${version}\n%\xd3\xeb\xe9\xe1\n`, 'latin1')];
  const starts = [];
  let at = parts[0].length;
  bodies.forEach((body, i) => {
    starts.push(at);
    const object = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), Buffer.from(body, 'latin1'), Buffer.from('\nendobj\n')]);
    parts.push(object);
    at += object.length;
  });
  parts.push(Buffer.from(`xref\n0 ${bodies.length + 1}\n0000000000 65535 f \n${starts.map((start) => `${String(start).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${bodies.length + 1} /Root 1 0 R${about}>>\nstartxref\n${at}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(parts);
}

const stream = (value, data) => Buffer.concat([Buffer.from(`${value}\nstream\n`, 'latin1'), data, Buffer.from('\nendstream')]);

/** The numbers of all objects that something leads to, beginning with `roots`, in the order in which they are met. */
function reached(pdf, roots, latest = (n) => pdf.objects.get(n)) {
  const found = new Set();
  const meet = (value) => {
    if (value instanceof Ref) { if (latest(value.n)) found.add(value.n); } else if (Array.isArray(value)) value.forEach(meet); else if (isDict(value)) Object.values(value).forEach(meet);
  };
  roots.forEach(meet);
  for (const n of found) meet(latest(n).value); // the set grows while it is walked through
  return found;
}

/**
 * Writes a PDF from its catalogue down: every object that something leads to, once and in its last version. To add the
 * changes behind the old bytes would be less work, but then the RGB pages stay in the file, and a print shop that looks
 * inside finds them. `changed`: number → { value, data } for objects that are different or new.
 */
function writeAnew(pdf, changed) {
  const latest = (n) => changed.get(n) ?? pdf.objects.get(n);
  const { Creator, ...info } = pdf.get(pdf.trailer.Info) ?? {}; // there Chrome writes the names of the browser and the system
  const order = [...reached(pdf, [pdf.trailer.Root, info], latest)];
  const numbers = new Map(order.map((n, i) => [n, i + 1]));
  const bodies = order.map((n) => {
    const { value, from, to, data = from === undefined ? null : pdf.bytes.subarray(from, to) } = latest(n);
    return data ? stream(write({ ...value, Length: data.length }, numbers), data) : write(value, numbers);
  });
  bodies.push(write(info, numbers));
  return pack(bodies, { version: aboutPdf(pdf).version, about: ` /Info ${bodies.length} 0 R${pdf.trailer.ID ? ` /ID ${write(pdf.trailer.ID, numbers)}` : ''}` });
}

const contentsOf = (pdf, page) => { const contents = pdf.get(page.Contents); return Array.isArray(contents) ? contents : page.Contents ? [page.Contents] : []; };
const PAINTS_RGB = /(?:^|\s)(?:rg|RG)(?=\s|$)/;

/** What an older save left inside the file and no page shows any more: objects that were written again later, and drawings in RGB. */
export function leftovers(pdf) {
  const used = reached(pdf, [pdf.trailer.Root, pdf.trailer.Info]);
  const lost = [...pdf.replaced, ...[...pdf.objects].filter(([n]) => !used.has(n)).map(([, entry]) => entry)];
  const drawing = ({ from, value }) => from !== undefined && !value.Length1 && [undefined, '/Form'].includes(value.Subtype) && !['/XRef', '/ObjStm', '/Metadata'].includes(value.Type);
  return { replaced: pdf.replaced.length, rgb: lost.filter((entry) => drawing(entry) && PAINTS_RGB.test(pdf.unpack(entry)?.toString('latin1') ?? '')).length };
}

/** The same pages with a grey ground painted first: where the grey shows, nothing was painted. White ink and bare paper look alike without it. */
export function onGrey(pdf) {
  const changed = new Map();
  let next = Math.max(...pdf.objects.keys()) + 1;
  for (const page of pdf.pages()) {
    const [a, b, c, d] = pdf.get(page.MediaBox).map(pdf.get);
    changed.set(next, { value: {}, data: Buffer.from(`q .6 g ${plain(a)} ${plain(b)} ${plain(c - a)} ${plain(d - b)} re f Q\n`) });
    changed.set(page.n, { value: { ...pdf.objects.get(page.n).value, Contents: [new Ref(next), ...contentsOf(pdf, page)] } });
    next += 1;
  }
  return writeAnew(pdf, changed);
}

const spotSpace = (spot, cmyk) => ['/Separation', `/${spot}`, '/DeviceCMYK', { FunctionType: 2, Domain: [0, 1], C0: [0, 0, 0, 0], C1: cmyk, N: 1 }];

/**
 * Gives a PDF made by Chromium what Chromium cannot write, and leaves out what it wrote before.
 * boxes(page) → { MediaBox, TrimBox, BleedBox, … } as arrays in points.
 * inks: Map of '#rrggbb' → { cmyk: [c, m, y, k] from 0 to 1, spot: 'NAME' or undefined, overprint: true or undefined }. A plain
 * gradient between colours that all have a process ink is changed too; one that is see-through, repeats, turns round a point or
 * runs into a spot ink is not.
 * Returns { bytes, used: Map colour → times, left: Map of the RGB colours nobody mapped → times, gradients: RGB ones left }.
 */
export function patchPdf(bytes, { boxes, inks = new Map() }) {
  const pdf = openPdf(bytes);
  const changed = new Map();
  const [used, left] = [new Map(), new Map()];
  const spots = [...inks.values()].filter(({ spot }) => spot).map(({ spot, cmyk }, i) => ({ key: `Spot${i + 1}`, spot, cmyk }));
  const overprints = [...inks.values()].some(({ overprint }) => overprint);
  const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  const hexOf = (rgb) => `#${rgb.map((value) => Math.round(Number(value) * 255).toString(16).padStart(2, '0')).join('')}`;
  // A soft mask is read for its lightness, so what it paints must stay as it is.
  const masks = new Set();
  const hide = (reference) => {
    if (!(reference instanceof Ref) || masks.has(reference.n)) return;
    masks.add(reference.n);
    const resources = pdf.get(pdf.get(reference)?.Resources) ?? {};
    for (const kind of ['XObject', 'Pattern']) Object.values(pdf.get(resources[kind]) ?? {}).forEach(hide);
  };
  for (const { value } of pdf.objects.values()) hide(pdf.get(value?.SMask)?.G);
  // Chromium names a colour for areas and for lines in one go, so one state beside it says for both whether they overprint.
  const over = (on) => (overprints ? `/${on ? 'InkOver' : 'InkKnock'} gs ` : '');
  const recolour = (content) => content.replace(/(?<![\d.\w/])([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+(rg|RG)(?![\w])/g, (all, r, g, b, operator) => {
    const hex = hexOf([r, g, b]);
    const ink = inks.get(hex);
    count(ink ? used : left, hex);
    if (!ink) return over(false) + all;
    const line = operator === 'RG';
    if (ink.spot) return `${over(ink.overprint)}/${spots.find(({ spot }) => spot === ink.spot).key} ${line ? 'CS' : 'cs'} 1 ${line ? 'SCN' : 'scn'}`;
    return `${over(ink.overprint)}${ink.cmyk.map(plain).join(' ')} ${line ? 'K' : 'k'}`;
  }).replace(/\/Pattern CS|\/\w+ Do(?!\w)/g, (all) => (!overprints ? all : all.endsWith('Do') ? `q ${over(false)}${all} Q` : over(false) + all));
  const blend = (value) => {
    const fn = pdf.get(value);
    if (fn?.FunctionType === 3) { const parts = pdf.get(fn.Functions).map(blend); return parts.every(Boolean) ? { ...fn, Functions: parts } : null; }
    const ends = fn?.FunctionType === 2 ? [fn.C0, fn.C1].map((end) => inks.get(hexOf(pdf.get(end) ?? []))) : [];
    return ends.length && ends.every((ink) => ink && !ink.spot) ? { ...fn, C0: ends[0].cmyk, C1: ends[1].cmyk } : null;
  };
  let gradients = 0;
  /** The names that recolour uses, explained in the resources of a page or a form. */
  const withInks = (dict) => {
    if (!spots.length && !overprints) return dict;
    const resources = pdf.get(dict.Resources) ?? {};
    const more = (kind, entries) => (entries.length ? { [kind]: { ...pdf.get(resources[kind]), ...Object.fromEntries(entries) } } : {});
    return { ...dict, Resources: { ...resources, ...more('ColorSpace', spots.map(({ key, spot, cmyk }) => [key, spotSpace(spot, cmyk)])), ...more('ExtGState', overprints ? [['InkOver', { OP: true, op: true, OPM: 1 }], ['InkKnock', { OP: false, op: false, OPM: 0 }]] : []) } };
  };
  if (inks.size) {
    const drawn = new Set(pdf.pages().flatMap((page) => contentsOf(pdf, page).map((part) => part.n)));
    for (const [n, { value }] of pdf.objects) {
      if (masks.has(n)) continue;
      const shading = value?.PatternType === 2 && pdf.get(value.Shading);
      if (shading?.ColorSpace === '/DeviceRGB') {
        const mixed = blend(shading.Function);
        if (mixed) { stopsOf(pdf, shading.Function).forEach((stop) => count(used, hexOf(stop))); changed.set(n, { value: { ...value, Shading: { ...shading, ColorSpace: '/DeviceCMYK', Function: mixed } } }); } else gradients += 1;
        continue;
      }
      const form = value?.Subtype === '/Form' || value?.PatternType === 1;
      if (!form && !drawn.has(n)) continue;
      const content = pdf.data(new Ref(n))?.toString('latin1');
      if (content === undefined) continue;
      const { DecodeParms, ...rest } = form ? withInks(value) : value;
      changed.set(n, { value: { ...rest, Filter: '/FlateDecode' }, data: zlib.deflateSync(Buffer.from(recolour(content), 'latin1'), { level: 9 }) });
    }
  }
  for (const page of pdf.pages()) changed.set(page.n, { value: withInks({ ...pdf.objects.get(page.n).value, ...boxes(page) }) });
  return { bytes: writeAnew(pdf, changed), used, left, gradients };
}

/**
 * A page as large as the sheet with nothing on it but the round cut line, in a spot colour of its own: cutters look for the
 * name. All in points: `across` the finished piece, `edge` the bleed around it, `corner` where the sheet of the artwork begins,
 * so that the line also lies right when a program puts one page on top of the other as it is.
 */
export function roundCut({ across, edge, corner: [left, foot], spot, title }) {
  const box = (inset) => [left + inset, foot + inset, left + across + 2 * edge - inset, foot + across + 2 * edge - inset];
  const r = across / 2;
  const k = r * 0.5522847498; // four curves that differ from a circle by less than 0.03% of its radius
  const point = (x, y) => `${plain(left + edge + r + x)} ${plain(foot + edge + r + y)}`;
  const circle = `${point(r, 0)} m ${point(r, k)} ${point(k, r)} ${point(0, r)} c ${point(-k, r)} ${point(-r, k)} ${point(-r, 0)} c ${point(-r, -k)} ${point(-k, -r)} ${point(0, -r)} c ${point(k, -r)} ${point(r, -k)} ${point(r, 0)} c`;
  const page = { Type: '/Page', Parent: new Ref(2), MediaBox: box(0), BleedBox: box(0), TrimBox: box(edge), Contents: new Ref(4), Resources: { ColorSpace: { Cut: spotSpace(spot, [0, 1, 0, 0]) }, ExtGState: { Over: { OP: true, op: true, OPM: 1 } } } };
  const same = new Map([2, 3, 4].map((n) => [n, n]));
  const content = Buffer.from(`/Over gs /Cut CS 1 SCN 0.25 w ${circle} s\n`);
  return pack([
    '<</Type /Catalog /Pages 2 0 R>>', '<</Type /Pages /Kids [3 0 R] /Count 1>>', write(page, same), stream(`<</Length ${content.length}>>`, content),
    `<</Title <feff${Buffer.from(title, 'utf16le').swap16().toString('hex')}>>>`,
  ], { about: ' /Info 5 0 R' });
}

/** An empty white page, in points. Used to find out where a PDF viewer puts the page. */
export function blankPdf(sizes) {
  const pages = sizes.map(({ width, height }) => `<</Type /Page /Parent 2 0 R /MediaBox [0 0 ${plain(width)} ${plain(height)}]>>`);
  return pack(['<</Type /Catalog /Pages 2 0 R>>', `<</Type /Pages /Kids [${pages.map((_, i) => `${i + 3} 0 R`).join(' ')}] /Count ${pages.length}>>`, ...pages]);
}
