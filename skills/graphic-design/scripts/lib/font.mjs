/**
 * Reads font files (TTF, OTF, WOFF) without other programs, and fetches open fonts by name from Fontsource, which puts the
 * whole Google Fonts library and more on the npm registry with the licence next to every font.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

import { UserError } from './browser.mjs';

/** A WOFF file as the plain font file it was made from. Other fonts come back as they are, WOFF2 as null. */
function unpackFont(bytes) {
  const kind = bytes.toString('latin1', 0, 4);
  if (kind === 'wOF2') return null;
  if (kind !== 'wOFF') return bytes;
  const count = bytes.readUInt16BE(12);
  const tables = Array.from({ length: count }, (_, i) => {
    const at = 44 + i * 20;
    const [start, packed, length] = [bytes.readUInt32BE(at + 4), bytes.readUInt32BE(at + 8), bytes.readUInt32BE(at + 12)];
    const data = bytes.subarray(start, start + packed);
    return { tag: bytes.toString('latin1', at, at + 4), data: packed < length ? zlib.inflateSync(data) : data, sum: bytes.readUInt32BE(at + 16) };
  });
  const power = 2 ** Math.floor(Math.log2(count));
  const head = Buffer.alloc(12 + count * 16);
  bytes.copy(head, 0, 4, 8);
  [count, power * 16, Math.log2(power), count * 16 - power * 16].forEach((value, i) => head.writeUInt16BE(value, 4 + i * 2));
  let at = head.length;
  const parts = [head];
  tables.forEach(({ tag, data, sum }, i) => {
    head.write(tag, 12 + i * 16, 'latin1');
    [sum, at, data.length].forEach((value, k) => head.writeUInt32BE(value, 16 + i * 16 + k * 4));
    const rest = Buffer.alloc((4 - (data.length % 4)) % 4);
    parts.push(data, rest);
    at += data.length + rest.length;
  });
  return Buffer.concat(parts);
}

/** What a font says about itself: names, licence, embedding, weight, heights as shares of the size, axes and its letters. */
export function readFont(file) {
  const bytes = unpackFont(fs.readFileSync(file));
  if (!bytes) return null;
  if (!['\0\x01\0\0', 'OTTO', 'true'].includes(bytes.toString('latin1', 0, 4))) throw new UserError(`${file} is not a TTF, OTF or WOFF font.`);
  const tables = new Map(Array.from({ length: bytes.readUInt16BE(4) }, (_, i) => { const at = 12 + i * 16; const start = bytes.readUInt32BE(at + 8); return [bytes.toString('latin1', at, at + 4), bytes.subarray(start, start + bytes.readUInt32BE(at + 12))]; }));
  const [name, os2, head, cmap, fvar] = ['name', 'OS/2', 'head', 'cmap', 'fvar'].map((tag) => tables.get(tag));
  const names = new Map();
  for (let i = 0; i < (name ? name.readUInt16BE(2) : 0); i += 1) {
    const [platform, , language, id, length, offset] = Array.from({ length: 6 }, (_, k) => name.readUInt16BE(6 + i * 12 + k * 2));
    const raw = name.subarray(name.readUInt16BE(4) + offset, name.readUInt16BE(4) + offset + length);
    const text = platform === 1 ? raw.toString('latin1') : Buffer.from(raw).swap16().toString('utf16le');
    if (!names.has(id) || (platform === 3 && language === 0x409)) names.set(id, text.trim());
  }
  const letters = new Set();
  const maps = Array.from({ length: cmap.readUInt16BE(2) }, (_, i) => cmap.subarray(cmap.readUInt32BE(8 + i * 8)));
  const [wide, narrow] = [12, 4].map((kind) => maps.find((map) => map.readUInt16BE(0) === kind));
  if (wide) for (let i = 0; i < wide.readUInt32BE(12); i += 1) for (let code = wide.readUInt32BE(16 + i * 12); code <= wide.readUInt32BE(20 + i * 12); code += 1) letters.add(code);
  else if (narrow) {
    const count = narrow.readUInt16BE(6);
    for (let i = 0; i < count; i += 2) {
      const [end, start, delta, offset] = [14 + i, 16 + count + i, 16 + count * 2 + i, 16 + count * 3 + i].map((at) => narrow.readUInt16BE(at));
      for (let code = start; code <= end && code < 0xffff; code += 1) {
        const glyph = offset ? narrow.readUInt16BE(16 + count * 3 + i + offset + (code - start) * 2) : code + delta;
        if (glyph & 0xffff) letters.add(code);
      }
    }
  }
  const unit = head.readUInt16BE(18);
  const share = (value) => +(value / unit).toFixed(3);
  const rights = os2?.readUInt16BE(8) ?? 0;
  return {
    family: names.get(16) ?? names.get(1) ?? path.basename(file), style: names.get(17) ?? names.get(2) ?? '', version: names.get(5) ?? '', weight: os2?.readUInt16BE(4) ?? 400,
    licence: names.get(13) ?? '', licenceUrl: names.get(14) ?? '', copyright: names.get(0) ?? '',
    embedding: rights & 2 ? 'forbidden' : rights & 4 ? 'preview and print only' : rights & 8 ? 'editable documents' : 'allowed',
    xHeight: os2?.readUInt16BE(0) >= 2 ? share(os2.readInt16BE(86)) : 0, capitals: os2?.readUInt16BE(0) >= 2 ? share(os2.readInt16BE(88)) : 0,
    axes: fvar ? Array.from({ length: fvar.readUInt16BE(8) }, (_, i) => { const at = fvar.readUInt16BE(4) + i * fvar.readUInt16BE(10); return `${fvar.toString('latin1', at, at + 4)} ${fvar.readInt32BE(at + 4) / 65536}-${fvar.readInt32BE(at + 12) / 65536}`; }) : [],
    letters,
  };
}

/** Downloads with Node, or with curl when Node cannot get out (behind a proxy, for example). */
async function download(url) {
  try {
    const answer = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (answer.status === 404) return null;
    if (answer.ok) return Buffer.from(await answer.arrayBuffer());
  } catch { /* try the other way */ }
  const { status, stdout } = spawnSync('curl', ['-fsSL', '--max-time', '90', url], { maxBuffer: 200e6 });
  if (status === 22) return null;
  if (status !== 0) throw new UserError(`Could not reach ${new URL(url).host}. Download the font by hand and pass the file.`);
  return stdout;
}

/** The files of a .tgz as a map of name to bytes. */
function untar(packed) {
  const bytes = zlib.gunzipSync(packed);
  const files = new Map();
  for (let at = 0; at + 512 <= bytes.length && bytes[at];) {
    const text = (from, length) => bytes.toString('utf8', at + from, at + from + length).replace(/\0.*$/s, '');
    const size = Number.parseInt(text(124, 12).trim(), 8) || 0;
    files.set([text(345, 155), text(0, 100)].filter(Boolean).join('/'), bytes.subarray(at + 512, at + 512 + size));
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

const covers = (ranges, code) => ranges.split(',').some((range) => { const [from, to] = range.trim().replace(/^U\+/i, '').split('-'); const low = Number.parseInt(from.replace(/\?/g, '0'), 16); return code >= low && code <= (to ? Number.parseInt(to, 16) : Number.parseInt(from.replace(/\?/g, 'F'), 16)); });

/** A package that comes in another form than the one that is read here. */
const otherForm = (name) => new UserError(`Fontsource has "${name}" only in a form that this script cannot read yet. Take another font, or pass a font file.`);

/** The newest 5.x of a package. From 6.0.0 on they come without the two files that say which letters and weights are in them. */
function newest(about, name) {
  const { versions } = JSON.parse(about);
  const known = Object.keys(versions).filter((version) => /^5\.\d+\.\d+$/.test(version)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (!known.length) throw otherForm(name);
  return versions[known.at(-1)];
}

/**
 * Puts the files of one font that hold these letters into a folder: static .ttf files, the licence and the lines for the
 * style sheet. Returns { family, weight, files, css, licence, credit }.
 */
export async function fetchFont({ name, weight, italic = false, text }, folder) {
  const id = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
  const about = await download(`https://registry.npmjs.org/@fontsource%2F${id}`);
  if (!about) throw new UserError(`Fontsource has no font called "${name}". Look it up on fontsource.org or fonts.google.com, or pass a font file.`);
  const { dist } = newest(about, name);
  const packed = await download(dist.tarball);
  if (!packed || `sha512-${createHash('sha512').update(packed).digest('base64')}` !== dist.integrity) throw new UserError(`The download of "${name}" is damaged. Try again.`);
  const files = untar(packed);
  if (!files.has('package/metadata.json')) throw otherForm(name);
  const meta = JSON.parse(files.get('package/metadata.json'));
  const ranges = JSON.parse(files.get('package/unicode.json') ?? '{}');
  const heavy = weight ?? (meta.weights.includes(700) ? 700 : meta.weights.at(-1));
  const style = italic ? 'italic' : 'normal';
  if (!meta.weights.includes(heavy) || !meta.styles.includes(style)) throw new UserError(`${meta.family} has the weights ${meta.weights.join(', ')}${meta.styles.includes('italic') ? ', also in italic' : ' and no italic'}, but not ${heavy}${italic ? ' italic' : ''}.`);
  const codes = [...new Set([...text])].map((c) => c.codePointAt(0)).filter((code) => code > 32);
  const wanted = Object.keys(ranges).filter((subset) => files.has(`package/files/${id}-${subset}-${heavy}-${style}.woff`) && (subset === 'latin' || codes.some((code) => code > 126 && covers(ranges[subset], code) && !covers(ranges.latin ?? 'U+0', code))));
  if (!wanted.length) wanted.push(...[...files.keys()].map((file) => file.match(new RegExp(`files/${id}-(.+)-${heavy}-${style}\\.woff$`))?.[1]).filter(Boolean).slice(0, 1));
  fs.mkdirSync(folder, { recursive: true });
  const css = [];
  const made = wanted.map((subset) => {
    const target = path.join(folder, `${id}-${subset}-${heavy}${italic ? '-italic' : ''}.ttf`);
    fs.writeFileSync(target, unpackFont(files.get(`package/files/${id}-${subset}-${heavy}-${style}.woff`)));
    css.push(`@font-face { font-family: "${meta.family}"; font-weight: ${heavy}; font-style: ${style}; src: url("${path.basename(target)}"); ${ranges[subset] ? `unicode-range: ${ranges[subset]};` : ''} }`);
    return target;
  });
  fs.writeFileSync(path.join(folder, `LICENSE-${id}.txt`), files.get('package/LICENSE') ?? '');
  return { family: meta.family, weight: heavy, italic, files: made, css, licence: meta.license?.type ?? 'see the licence file', credit: meta.license?.attribution ?? '' };
}
