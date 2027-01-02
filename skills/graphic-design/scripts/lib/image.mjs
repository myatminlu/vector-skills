/**
 * Reads what a picture file really is from its own bytes, and writes PNG and JPEG with nothing but Node.
 *
 * The browser's own exports have two gaps that matter for artwork: its JPEG always stores colour at half size, which
 * smears red or blue text on a flat ground, and its PNG never carries a print size or an alpha channel that is not used.
 *
 *   const { kind, width, height, alpha, ppi } = readImage('logo.png');
 *   const pixels = decodePng(fs.readFileSync('logo.png'));      // { width, height, channels, data }
 *   fs.writeFileSync('logo.jpg', encodeJpeg(jpegBlocks(pixels), 92));
 */
import fs from 'node:fs';
import zlib from 'node:zlib';

// ------------------------------------------------------------------------------------------------ reading headers

/** The name written inside an ICC colour profile. */
function profileName(icc) {
  try {
    for (let i = 0; i < icc.readUInt32BE(128); i += 1) {
      const at = 132 + 12 * i;
      if (icc.toString('latin1', at, at + 4) !== 'desc') continue;
      const tag = icc.subarray(icc.readUInt32BE(at + 4), icc.readUInt32BE(at + 4) + icc.readUInt32BE(at + 8));
      if (tag.toString('latin1', 0, 4) !== 'mluc') return tag.toString('latin1', 12, 11 + tag.readUInt32BE(8));
      const from = tag.readUInt32BE(24);
      return Buffer.from(tag.subarray(from, from + tag.readUInt32BE(20))).swap16().toString('utf16le');
    }
  } catch { /* a damaged profile is still a profile */ }
  return 'unnamed profile';
}

function* pngChunks(bytes) {
  for (let at = 8; at + 8 <= bytes.length;) {
    const length = bytes.readUInt32BE(at);
    yield { type: bytes.toString('latin1', at + 4, at + 8), data: bytes.subarray(at + 8, at + 8 + length), whole: at + 12 + length <= bytes.length };
    at += 12 + length;
  }
}

function readPng(bytes) {
  const type = bytes[25];
  const info = { kind: 'png', width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), bits: bytes[24], colour: { 0: 'grey', 2: 'RGB', 3: 'palette', 4: 'grey + alpha', 6: 'RGBA' }[type], alpha: type === 4 || type === 6 ? 'channel' : 'none', profile: null, whole: false };
  for (const { type: name, data, whole } of pngChunks(bytes)) {
    if (name === 'IEND') info.whole = whole;
    if (name === 'pHYs' && data[8] === 1) info.ppi = Math.round(data.readUInt32BE(0) * 0.254) / 10;
    if (name === 'sRGB') info.profile = 'sRGB';
    if (name === 'iCCP') try { info.profile = profileName(zlib.inflateSync(data.subarray(data.indexOf(0) + 2))); } catch { info.profile = 'unnamed profile'; }
    if (name === 'tRNS') info.alpha = 'used';
    if (name === 'acTL') info.animated = true;
  }
  // An alpha channel that is fully opaque still counts as alpha for a store that forbids it, so the two are told apart.
  if (info.alpha === 'channel' && info.whole && info.bits === 8 && !bytes[28] && info.width * info.height < 120e6) {
    const { data, channels } = decodePng(bytes);
    info.alpha = 'unused';
    for (let i = channels - 1; i < data.length; i += channels) if (data[i] < 255) { info.alpha = 'used'; break; }
  }
  return info;
}

function readJpeg(bytes) {
  const info = { kind: 'jpg', alpha: 'none', profile: null, whole: false };
  const icc = [];
  for (let at = 2; at < bytes.length - 8;) {
    if (bytes[at] !== 0xff || bytes[at + 1] === 0xff) { at += 1; continue; }
    const marker = bytes[at + 1];
    // Inside the picture data these two bytes can only be the end of the file. An earlier pair belongs to the small preview.
    if (marker === 0xda || marker === 0xd9) { info.whole = bytes.indexOf('\xff\xd9', at, 'latin1') > 0; break; }
    const data = bytes.subarray(at + 4, at + 2 + bytes.readUInt16BE(at + 2));
    if (marker === 0xdb && !(data[0] & 15)) info.quality = qualityOf([...data.subarray(1)], data[0] >> 4);
    if (marker === 0xe0 && data.toString('latin1', 0, 4) === 'JFIF' && data[7]) info.ppi = Math.round(data.readUInt16BE(8) * (data[7] === 2 ? 2.54 : 1) * 10) / 10;
    if (marker === 0xe2 && data.toString('latin1', 0, 11) === 'ICC_PROFILE') icc.push(data.subarray(14));
    if (marker === 0xe1 && data.toString('latin1', 0, 4) === 'Exif') info.orientation = orientation(data.subarray(6));
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      Object.assign(info, { bits: data[0], height: data.readUInt16BE(1), width: data.readUInt16BE(3), colour: { 1: 'grey', 3: 'RGB', 4: 'CMYK' }[data[5]] ?? `${data[5]} channels`, progressive: marker === 0xc2 });
      if (data[5] === 3) {
        const across = (data[7] >> 4) / (data[10] >> 4);
        const down = (data[7] & 15) / (data[10] & 15);
        info.chroma = across === 1 && down === 1 ? '4:4:4' : across === 2 && down === 1 ? '4:2:2' : '4:2:0';
      }
    }
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  if (icc.length) info.profile = profileName(Buffer.concat(icc));
  // A phone photo can be stored lying on its side; people see it turned.
  if (info.orientation >= 5) [info.width, info.height] = [info.height, info.width];
  return info;
}

/** The quality from 1 to 100 a JPEG was saved with, read from how coarse the steps of its brightness are. */
function qualityOf(table, wide) {
  const ratios = LIGHT.map((_, i) => ((wide ? table[i * 2] * 256 + table[i * 2 + 1] : table[i]) * 100) / LIGHT[ZIGZAG[i]]).sort((a, b) => a - b);
  const scale = Math.max(1, ratios[32]);
  return Math.round(scale > 100 ? 5000 / scale : (200 - scale) / 2);
}

function orientation(tiff) {
  try {
    const little = tiff[0] === 0x49;
    const u16 = (at) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
    const start = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
    for (let i = 0; i < u16(start); i += 1) if (u16(start + 2 + 12 * i) === 0x112) return u16(start + 10 + 12 * i);
  } catch { /* no orientation in a damaged header */ }
  return 1;
}

function readWebp(bytes) {
  const info = { kind: 'webp', bits: 8, colour: 'RGB', alpha: 'none', profile: null, whole: bytes.readUInt32LE(4) + 8 <= bytes.length };
  const type = bytes.toString('latin1', 12, 16);
  if (type === 'VP8X') return { ...info, width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3), alpha: bytes[20] & 16 ? 'used' : 'none', animated: !!(bytes[20] & 2), profile: bytes[20] & 32 ? 'embedded profile' : null };
  if (type === 'VP8L') { const value = bytes.readUInt32LE(21); return { ...info, width: 1 + (value & 0x3fff), height: 1 + ((value >> 14) & 0x3fff), alpha: (value >> 28) & 1 ? 'used' : 'none' }; }
  return { ...info, width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
}

/** The text of an SVG. Windows programs often write UTF-16, which looks like broken letters when it is read as UTF-8. */
export function svgText(file) {
  const bytes = Buffer.isBuffer(file) ? file : fs.readFileSync(file);
  if (bytes[0] === 0xff || (bytes[0] === 0x3c && bytes[1] === 0)) return bytes.toString('utf16le').replace(/^\ufeff/, '');
  if (bytes[0] === 0xfe || (bytes[0] === 0 && bytes[1] === 0x3c)) return Buffer.from(bytes.subarray(0, bytes.length & ~1)).swap16().toString('utf16le').replace(/^\ufeff/, '');
  return bytes.toString('utf8').replace(/^\ufeff/, '');
}

/**
 * { kind: 'png' | 'jpg' | 'webp' | 'gif' | 'svg' | 'pdf' | 'ico' | 'font' | 'html' | 'unknown', bytes, width, height, bits,
 *   colour, alpha: 'none' | 'unused' | 'used', ppi, profile, chroma, quality, whole: false when the end of the file is missing }.
 * For svg and pdf only kind and bytes, for ico the sizes in it.
 */
export function readImage(file) {
  const bytes = fs.readFileSync(file);
  const start = bytes.toString('latin1', 0, 12);
  let info = { kind: 'unknown' };
  if (start.startsWith('\x89PNG')) info = readPng(bytes);
  else if (start.startsWith('\xff\xd8')) info = readJpeg(bytes);
  else if (start.startsWith('RIFF') && start.endsWith('WEBP')) info = readWebp(bytes);
  else if (start.startsWith('GIF8')) info = { kind: 'gif', width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8), bits: 8, colour: 'palette', alpha: 'none', profile: null, whole: bytes.subarray(-16).includes(0x3b) };
  else if (start.startsWith('\0\0\x01\0')) info = { kind: 'ico', sizes: Array.from({ length: bytes.readUInt16LE(4) }, (_, i) => [bytes[6 + 16 * i] || 256, bytes[7 + 16 * i] || 256]) };
  else if (bytes.subarray(0, 1024).includes('%PDF-')) info = { kind: 'pdf', whole: bytes.subarray(-2048).includes('%%EOF') };
  else if (/^(\0\x01\0\0|OTTO|true|ttcf|wOFF|wOF2)/.test(start)) info = { kind: 'font' };
  else if (/^\s*<(!doctype html|html|head|body|meta)\b/i.test(svgText(bytes.subarray(0, 300)))) info = { kind: 'html' };
  else if (/<svg[\s>]/.test(svgText(bytes.subarray(0, 100_000)))) info = { kind: 'svg' };
  return { ...info, bytes: bytes.length };
}

// ------------------------------------------------------------------------------------------------ PNG

/** Pixels of an 8-bit PNG that is not interlaced: { width, height, channels: 1 | 2 | 3 | 4, data }. A palette becomes RGB or RGBA. */
export function decodePng(bytes) {
  const [width, height, type] = [bytes.readUInt32BE(16), bytes.readUInt32BE(20), bytes[25]];
  if (bytes[24] !== 8 || bytes[28]) throw new Error('only 8-bit PNG files that are not interlaced can be read here');
  const parts = [];
  let palette;
  let see;
  for (const { type: name, data } of pngChunks(bytes)) {
    if (name === 'IDAT') parts.push(data);
    if (name === 'PLTE') palette = data;
    if (name === 'tRNS') see = data;
  }
  const raw = zlib.inflateSync(Buffer.concat(parts));
  const step = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  const row = width * step;
  const data = Buffer.allocUnsafe(row * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (row + 1)];
    const from = y * (row + 1) + 1;
    const to = y * row;
    for (let i = 0; i < row; i += 1) {
      const left = i >= step ? data[to + i - step] : 0;
      const up = y ? data[to + i - row] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const corner = y && i >= step ? data[to + i - row - step] : 0;
        const [a, b, c] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      data[to + i] = raw[from + i] + guess;
    }
  }
  if (type !== 3) return { width, height, channels: step, data };
  const channels = see ? 4 : 3;
  const full = Buffer.allocUnsafe(width * height * channels);
  for (let i = 0; i < data.length; i += 1) {
    palette.copy(full, i * channels, data[i] * 3, data[i] * 3 + 3);
    if (see) full[i * 4 + 3] = see[data[i]] ?? 255;
  }
  return { width, height, channels, data: full };
}

const crcOf = zlib.crc32 ?? ((bytes) => {
  let crc = ~0;
  for (const byte of bytes) { crc ^= byte; for (let k = 0; k < 8; k += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
  return ~crc >>> 0;
});

function chunk(name, data) {
  const body = Buffer.concat([Buffer.from(name, 'latin1'), data]);
  const [length, crc] = [Buffer.alloc(4), Buffer.alloc(4)];
  length.writeUInt32BE(data.length);
  crc.writeUInt32BE(crcOf(body) >>> 0);
  return Buffer.concat([length, body, crc]);
}

/**
 * Over how many pixels the crispest edges of a picture run: 1 to 1.6 as exported or photographed, about 2 when it was made
 * twice as large afterwards, whatever the program. null when it has too few strong edges to say.
 */
export function crispest({ width, height, channels, data }) {
  const light = new Float32Array(width * height);
  for (let i = 0, at = 0; i < light.length; i += 1, at += channels) light[i] = channels < 3 ? data[at] : 0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2];
  const edges = [];
  // An edge is a run that only gets lighter or only darker. Its height divided by its steepest step is its width.
  const walk = (start, step, count) => {
    for (let [i, rise, steepest] = [1, 0, 0]; i <= count; i += 1) {
      const change = i < count ? light[start + i * step] - light[start + (i - 1) * step] : 0;
      if (rise && change * rise <= 0) {
        if (Math.abs(rise) >= 48) edges.push(Math.abs(rise) / steepest);
        [rise, steepest] = [0, 0];
      }
      rise += change;
      steepest = Math.max(steepest, Math.abs(change));
    }
  };
  for (let y = 0; y < height; y += 2) walk(y * width, 1, width);
  for (let x = 0; x < width; x += 2) walk(x, width, height);
  return edges.length < 200 ? null : edges.sort((a, b) => a - b)[Math.floor(edges.length * 0.02)];
}

/** Changes RGB to RGBA or back. Going back lays the picture on `ground`, white unless said otherwise. */
export function withChannels({ width, height, channels, data }, wanted, ground = [255, 255, 255]) {
  if (channels === wanted) return { width, height, channels, data };
  const out = Buffer.allocUnsafe(width * height * wanted);
  const grey = channels < 3;
  for (let i = 0, from = 0, to = 0; i < width * height; i += 1, from += channels, to += wanted) {
    const see = channels === 4 ? data[from + 3] : channels === 2 ? data[from + 1] : 255;
    for (let c = 0; c < 3; c += 1) {
      const value = data[from + (grey ? 0 : c)];
      out[to + c] = wanted === 4 || see === 255 ? value : Math.round((value * see + ground[c] * (255 - see)) / 255);
    }
    if (wanted === 4) out[to + 3] = see;
  }
  return { width, height, channels: wanted, data: out };
}

/** Share of the pixels that are clearly different in two pictures of the same size. Edges may be off by a shade. */
export function differentShare(a, b) {
  if (a.width !== b.width || a.height !== b.height) return 1;
  const value = ({ data, channels }, i, c) => { const see = channels === 4 ? data[i * 4 + 3] / 255 : 1; return c === 3 ? see * 255 : data[i * channels + c] * see; };
  let count = 0;
  for (let i = 0; i < a.width * a.height; i += 1) if ([0, 1, 2, 3].some((c) => Math.abs(value(a, i, c) - value(b, i, c)) > 60)) count += 1;
  return count / (a.width * a.height);
}

/** Do two pictures of one page look the same? Chrome may draw an edge a shade lighter the next time. What is no PNG, or a very large one, only tells its weight. */
export function sameLook(one, next) {
  if (one.equals(next)) return true;
  const read = [one, next].every((png) => png.readUInt32BE(0) === 0x89504e47 && png.readUInt32BE(16) * png.readUInt32BE(20) <= 24e6);
  return read ? differentShare(decodePng(one), decodePng(next)) < 2e-5 : Math.abs(one.length - next.length) < one.length / 200;
}

/** RGB or RGBA pixels as a PNG that says it is sRGB and, with ppi, how large it prints. */
export function encodePng({ width, height, channels, data }, { ppi } = {}) {
  const row = width * channels;
  const raw = Buffer.allocUnsafe((row + 1) * height);
  const tries = [0, 1, 2, 4].map(() => Buffer.allocUnsafe(row));
  for (let y = 0; y < height; y += 1) {
    let best = 0;
    let least = Infinity;
    [0, 1, 2, 4].forEach((filter, n) => {
      const line = tries[n];
      let sum = 0;
      for (let i = 0; i < row; i += 1) {
        const at = y * row + i;
        const left = i >= channels ? data[at - channels] : 0;
        const up = y ? data[at - row] : 0;
        let guess = 0;
        if (filter === 1) guess = left;
        else if (filter === 2) guess = up;
        else if (filter === 4) {
          const corner = y && i >= channels ? data[at - row - channels] : 0;
          const [a, b, c] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
          guess = a <= b && a <= c ? left : b <= c ? up : corner;
        }
        const value = (data[at] - guess) & 255;
        line[i] = value;
        sum += value < 128 ? value : 256 - value;
      }
      if (sum < least) { least = sum; best = n; }
    });
    raw[y * (row + 1)] = [0, 1, 2, 4][best];
    tries[best].copy(raw, y * (row + 1) + 1);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, channels === 4 ? 6 : 2, 0, 0, 0], 8);
  const size = Buffer.alloc(9);
  if (ppi) { size.writeUInt32BE(Math.round(ppi / 0.0254), 0); size.writeUInt32BE(Math.round(ppi / 0.0254), 4); size[8] = 1; }
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('sRGB', Buffer.from([0])), ...(ppi ? [chunk('pHYs', size)] : []), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/** PNG files of up to 256 px in one .ico, for browsers and bookmarks that still ask for /favicon.ico. */
export function encodeIco(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pngs.length, 4);
  let at = head.length;
  pngs.forEach((png, i) => {
    head.set([png.readUInt32BE(16) & 255, png.readUInt32BE(20) & 255, 0, 0, 1, 0, 32, 0], 6 + 16 * i);
    head.writeUInt32LE(png.length, 14 + 16 * i);
    head.writeUInt32LE(at, 18 + 16 * i);
    at += png.length;
  });
  return Buffer.concat([head, ...pngs]);
}

// ------------------------------------------------------------------------------------------------ JPEG

const ZIGZAG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const LIGHT = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const COLOUR = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99, ...Array(32).fill(99)];

/** Pixels → the frequency blocks of brightness and the two colour channels, all at full size. Slow part, done once. */
export function jpegBlocks(picture) {
  const { width, height, data } = withChannels(picture, 3);
  const [across, down] = [Math.ceil(width / 8), Math.ceil(height / 8)];
  const wave = Array.from({ length: 64 }, (_, i) => Math.cos(((2 * (i & 7) + 1) * (i >> 3) * Math.PI) / 16) * ((i >> 3) ? 0.5 : Math.SQRT1_2 / 2));
  const planes = [0, 1, 2].map(() => new Float32Array(across * down * 64));
  const [block, half] = [new Float32Array(64), new Float32Array(64)];
  for (let by = 0; by < down; by += 1) for (let bx = 0; bx < across; bx += 1) {
    planes.forEach((plane, channel) => {
      for (let i = 0; i < 64; i += 1) {
        const at = (Math.min(height - 1, by * 8 + (i >> 3)) * width + Math.min(width - 1, bx * 8 + (i & 7))) * 3;
        const [r, g, b] = [data[at], data[at + 1], data[at + 2]];
        block[i] = channel === 0 ? 0.299 * r + 0.587 * g + 0.114 * b - 128 : channel === 1 ? -0.168736 * r - 0.331264 * g + 0.5 * b : 0.5 * r - 0.418688 * g - 0.081312 * b;
      }
      for (let y = 0; y < 8; y += 1) for (let u = 0; u < 8; u += 1) { let sum = 0; for (let x = 0; x < 8; x += 1) sum += block[y * 8 + x] * wave[u * 8 + x]; half[y * 8 + u] = sum; }
      const to = (by * across + bx) * 64;
      for (let u = 0; u < 8; u += 1) for (let v = 0; v < 8; v += 1) { let sum = 0; for (let y = 0; y < 8; y += 1) sum += half[y * 8 + u] * wave[v * 8 + y]; plane[to + v * 8 + u] = sum; }
    });
  }
  return { width, height, planes };
}

/** Code lengths (at most 16 bits) that fit how often each symbol occurs, as the JPEG standard describes in annex K. */
function huffman(counts) {
  const freq = [...counts, 1]; // one extra symbol, so that no real code is all ones
  const size = Array(257).fill(0);
  const next = Array(257).fill(-1);
  for (;;) {
    let [a, b] = [-1, -1];
    for (let i = 0; i < 257; i += 1) {
      if (!freq[i]) continue;
      if (a < 0 || freq[i] <= freq[a]) { b = a; a = i; } else if (b < 0 || freq[i] <= freq[b]) b = i;
    }
    if (b < 0) break;
    freq[a] += freq[b];
    freq[b] = 0;
    for (;; a = next[a]) { size[a] += 1; if (next[a] < 0) break; }
    next[a] = b;
    for (; b >= 0; b = next[b]) size[b] += 1;
  }
  const lengths = Array(64).fill(0);
  for (const length of size) if (length) lengths[length] += 1;
  for (let i = 63; i > 16; i -= 1) while (lengths[i] > 0) {
    let j = i - 2;
    while (!lengths[j]) j -= 1;
    lengths[i] -= 2; lengths[i - 1] += 1; lengths[j + 1] += 2; lengths[j] -= 1;
  }
  let last = 16;
  while (!lengths[last]) last -= 1;
  lengths[last] -= 1;
  const symbols = [];
  for (let length = 1; length < 64; length += 1) for (let i = 0; i < 256; i += 1) if (size[i] === length) symbols.push(i);
  const code = new Map();
  let value = 0;
  let at = 0;
  for (let length = 1; length <= 16; length += 1, value <<= 1) for (let i = 0; i < lengths[length]; i += 1) { code.set(symbols[at], [value, length]); value += 1; at += 1; }
  return { table: Buffer.from([...lengths.slice(1, 17), ...symbols]), code };
}

/** The blocks as a JPEG with full colour resolution (4:4:4). quality 1 to 100, on the scale other programs use. */
export function encodeJpeg({ width, height, planes }, quality = 90, { ppi } = {}) {
  const scale = quality < 50 ? 5000 / quality : 200 - quality * 2;
  const steps = [LIGHT, COLOUR].map((table) => table.map((value) => Math.min(255, Math.max(1, Math.floor((value * scale + 50) / 100)))));
  // Each block becomes a list of [symbol, bits, number of bits]; counting first gives codes that fit this picture.
  const counts = [0, 1].map(() => [new Uint32Array(256), new Uint32Array(256)]);
  const blocks = planes[0].length / 64;
  const out = [];
  const previous = [0, 0, 0];
  const put = (kind, table, symbol, value, length) => { counts[table][kind][symbol] += 1; out.push((kind << 30) | (table << 29) | (symbol << 16) | length, value); };
  const width2 = (value) => 32 - Math.clz32(Math.abs(value));
  for (let n = 0; n < blocks; n += 1) for (let c = 0; c < 3; c += 1) {
    const table = c ? 1 : 0;
    let run = 0;
    for (let k = 0; k < 64; k += 1) {
      const at = ZIGZAG[k];
      const level = Math.round(planes[c][n * 64 + at] / steps[table][at]);
      if (k === 0) {
        const jump = level - previous[c];
        previous[c] = level;
        const bits = width2(jump);
        put(0, table, bits, jump < 0 ? jump + (1 << bits) - 1 : jump, bits);
      } else if (level === 0) run += 1;
      else {
        for (; run > 15; run -= 16) put(1, table, 0xf0, 0, 0);
        const bits = width2(level);
        put(1, table, (run << 4) | bits, level < 0 ? level + (1 << bits) - 1 : level, bits);
        run = 0;
      }
    }
    if (run) put(1, table, 0, 0, 0);
  }
  const codes = counts.map((pair) => pair.map(huffman));
  let body = Buffer.allocUnsafe(out.length * 4 + 64);
  let [at, hold, held] = [0, 0, 0];
  const write = (value, length) => {
    hold = (hold << length) | value;
    held += length;
    while (held >= 8) { const byte = (hold >> (held - 8)) & 255; body[at] = byte; at += 1; if (byte === 255) { body[at] = 0; at += 1; } held -= 8; }
    hold &= (1 << held) - 1;
  };
  for (let i = 0; i < out.length; i += 2) {
    const [code, length] = codes[(out[i] >> 29) & 1][(out[i] >> 30) & 1].code.get((out[i] >> 16) & 255);
    write(code, length);
    if (out[i] & 0xffff) write(out[i + 1], out[i] & 0xffff);
  }
  if (held) write((1 << (8 - held)) - 1, 8 - held);
  body = body.subarray(0, at);
  const segment = (marker, data) => { const head = Buffer.from([255, marker, 0, 0]); head.writeUInt16BE(data.length + 2, 2); return Buffer.concat([head, data]); };
  const density = ppi ? [1, ppi >> 8, ppi & 255, ppi >> 8, ppi & 255] : [0, 0, 1, 0, 1];
  return Buffer.concat([
    Buffer.from([255, 0xd8]), segment(0xe0, Buffer.from([0x4a, 0x46, 0x49, 0x46, 0, 1, 1, ...density, 0, 0])),
    ...steps.map((table, i) => segment(0xdb, Buffer.from([i, ...ZIGZAG.map((k) => table[k])]))),
    segment(0xc0, Buffer.from([8, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1])),
    ...codes.flatMap((pair, table) => pair.map(({ table: bytes }, kind) => segment(0xc4, Buffer.concat([Buffer.from([(kind << 4) | table]), bytes])))),
    segment(0xda, Buffer.from([3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0])), body, Buffer.from([255, 0xd9]),
  ]);
}

/** The best quality that stays under the limit, or null when even quality 30 is too heavy. */
export function jpegUnder(blocks, limit, { best = 92, ppi } = {}) {
  let [low, high, result] = [30, best, null];
  while (low <= high) {
    const quality = Math.floor((low + high + 1) / 2);
    const bytes = encodeJpeg(blocks, quality, { ppi });
    if (bytes.length <= limit) { result = { bytes, quality }; low = quality + 1; } else high = quality - 1;
  }
  return result;
}
