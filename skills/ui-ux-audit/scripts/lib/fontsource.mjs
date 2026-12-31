/**
 * Open fonts by name from Fontsource, which puts the whole Google Fonts library and more on the npm registry, with the
 * licence next to every font. Nothing is installed: the package is downloaded, checked and read in memory. A copy stays
 * in the temporary folder, so that the next time is quick.
 *
 * Shared by several skills in this collection. Edit the canonical copy (skills/ui-ux-audit/scripts/lib/fontsource.mjs)
 * and run `python3 scripts/validate-skills.py --sync`.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

import { UserError } from './browser.mjs';

/** Downloads with Node, or with curl when Node cannot get out (behind a proxy, for example). null: there is no such thing. */
async function download(url) {
  try {
    const answer = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (answer.status === 404) return null;
    if (answer.ok) return Buffer.from(await answer.arrayBuffer());
  } catch { /* try the other way */ }
  const { status, stdout, stderr } = spawnSync('curl', ['-sSL', '--max-time', '90', '-w', '%{stderr}%{http_code}', url], { maxBuffer: 200e6 });
  const code = stderr?.toString().trim().slice(-3);
  if (status === 0 && code === '404') return null;
  if (status !== 0 || code !== '200') throw new UserError(`Could not reach ${new URL(url).host}. Download the font by hand (fonts.google.com, fontsource.org).`);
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

/** A package that comes in another form than the one that is read here. */
const otherForm = (name) => new UserError(`Fontsource has "${name}" only in a form that this script cannot read yet. Take another font, or its file from fontsource.org.`);

/** The newest 5.x of a package. From 6.0.0 on they come without the two files that say which letters and weights are in them. */
function newest(about, name) {
  const { versions } = JSON.parse(about);
  const known = Object.keys(versions).filter((version) => /^5\.\d+\.\d+$/.test(version)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (!known.length) throw otherForm(name);
  return versions[known.at(-1)];
}

/** { id, files, meta, ranges, variable } of a font family, or null when there is none of that name. */
export async function fontPackage(name, { variable = false } = {}) {
  const id = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
  const about = await download(`https://registry.npmjs.org/@fontsource${variable ? '-variable' : ''}%2F${id}`);
  if (!about) return null;
  const { dist } = newest(about, name);
  const sound = (bytes) => bytes && `sha512-${createHash('sha512').update(bytes).digest('base64')}` === dist.integrity;
  const kept = path.join(os.tmpdir(), 'skill-fonts', path.basename(dist.tarball));
  let packed = fs.existsSync(kept) ? fs.readFileSync(kept) : null;
  if (!sound(packed)) {
    packed = await download(dist.tarball);
    if (!sound(packed)) throw new UserError(`The download of "${name}" is damaged. Try again.`);
    try { fs.mkdirSync(path.dirname(kept), { recursive: true }); fs.writeFileSync(kept, packed); } catch { /* then without a copy */ }
  }
  const files = untar(packed);
  if (!files.has('package/metadata.json')) throw otherForm(name);
  return { id, files, variable, meta: JSON.parse(files.get('package/metadata.json')), ranges: JSON.parse(files.get('package/unicode.json') ?? '{}') };
}

const EXTRA = /^(latin-ext|cyrillic|cyrillic-ext|greek|greek-ext|vietnamese|symbols|symbols2|math|music|emoji|menu)$/;

/**
 * The files of a font for some scripts (default: Latin and the script it is made for) and weights, and its CSS rules:
 * { family, license, parts, weights, faces: [{ file, bytes, css(url) }] }. Variable fonts where they exist, unless one
 * file for each weight is asked for with "single": Chrome puts a variable font into a PDF as drawings, not as letters.
 */
export async function fontFaces(name, { scripts, weights, italic = false, single = false } = {}) {
  const font = (single ? null : await fontPackage(name, { variable: true })) ?? await fontPackage(name) ?? await fontPackage(name, { variable: true });
  if (!font) throw new UserError(`Fontsource has no font called "${name}". Look the name up on fontsource.org.`);
  const { id, files, meta, ranges, variable } = font;
  const parts = scripts ?? Object.keys(ranges).filter((part) => part === 'latin' || !EXTRA.test(part));
  const unknown = parts.filter((part) => !ranges[part]);
  if (unknown.length) throw new UserError(`${meta.family} has no part called ${unknown.join(', ')}. It has ${Object.keys(ranges).join(', ')}.`);
  const styles = italic ? ['normal', 'italic'].filter((style) => meta.styles.includes(style)) : [meta.styles.includes('normal') ? 'normal' : meta.styles[0]];
  const heavy = variable ? [null] : (weights ?? [400, 600, 700]).filter((weight) => meta.weights.includes(weight));
  if (!heavy.length) heavy.push(meta.weights[0]);
  const { min, max } = meta.variable?.wght ?? {};
  const faces = [];
  for (const part of parts) for (const style of styles) for (const weight of heavy) {
    const file = `${id}-${part}-${weight ?? 'wght'}-${style}.woff2`;
    const bytes = files.get(`package/files/${file}`);
    if (!bytes) continue;
    // A line gets its height from the first font that has the space character. Without it a Burmese or Thai line would be
    // set to the height of the Latin font behind it, and its marks would touch the next line.
    const range = `${parts.includes('latin') || part !== parts[0] ? '' : 'U+20,U+200B,U+2060,'}${ranges[part]}`;
    faces.push({ file, bytes, css: (url) => `@font-face { font-family: "${meta.family}"; font-style: ${style}; font-weight: ${variable ? `${min} ${max}` : weight}; font-display: swap; src: url("${url}") format("woff2"); unicode-range: ${range}; }` });
  }
  if (!faces.length) throw new UserError(`${meta.family} has no files for ${parts.join(', ')}.`);
  return { id, family: meta.family, license: files.get('package/LICENSE') ?? '', licenseType: meta.license?.type ?? 'in its file', parts, styles, weights: variable ? `every weight from ${min} to ${max}` : `weights ${heavy.join(', ')}`, faces };
}
