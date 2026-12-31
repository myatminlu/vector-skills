// Stands in for the npm registry where the tests fetch fonts by name: node --import tests/fake-registry.mjs <script> …
// The packages are as small as they can be and come in the two forms that Fontsource has used: up to 5.x with
// metadata.json and unicode.json, from 6.0.0 on without them.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

// What the scripts keep of a package must not stay in the temporary folder of the person who runs the tests.
const kept = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-fonts-'));
process.env.TMPDIR = process.env.TEMP = process.env.TMP = kept;
process.on('exit', () => { try { fs.rmSync(kept, { recursive: true, force: true }); } catch { /* a browser may still hold a file */ } });

const file = (name, content) => {
  const bytes = Buffer.from(content);
  const head = Buffer.alloc(512);
  head.write(`package/${name}`);
  head.write(bytes.length.toString(8).padStart(11, '0'), 124);
  return Buffer.concat([head, bytes, Buffer.alloc((512 - (bytes.length % 512)) % 512)]);
};
/** A WOFF with one packed table that holds a text over and over. */
const woff = (text) => {
  const table = Buffer.from(text.repeat(20));
  const packed = zlib.deflateSync(table);
  const head = Buffer.alloc(64);
  head.write('wOFF', 0, 'latin1');
  head.writeUInt32BE(0x00010000, 4);
  head.writeUInt16BE(1, 12);
  head.write('name', 44, 'latin1');
  [64, packed.length, table.length].forEach((value, i) => head.writeUInt32BE(value, 48 + i * 4));
  return Buffer.concat([head, packed]);
};
const pack = (id, family, ranges, asBefore) => zlib.gzipSync(Buffer.concat([
  ...(asBefore ? [file('metadata.json', JSON.stringify({ family, weights: [400], styles: ['normal'], license: { type: 'OFL-1.1' } })), file('unicode.json', JSON.stringify(ranges))] : [file('scss/metadata.scss', `$metadata: ('id': '${id}');`)]),
  file('LICENSE', 'free'),
  ...Object.keys(ranges).flatMap((part) => [file(`files/${id}-${part}-400-normal.woff2`, part), ...(asBefore ? [file(`files/${id}-${part}-400-normal.woff`, woff(part))] : [])]),
  Buffer.alloc(1024),
]));

const LATIN = { latin: 'U+0000-00FF' };
const LEAF = { myanmar: 'U+1000-109F', ...LATIN, 'latin-ext': 'U+0100-02BA' };
const packages = Object.fromEntries([
  ['leaf-script', '5.0.9', 'Leaf Script of last year', LEAF], ['leaf-script', '5.0.10', 'Leaf Script', LEAF], ['leaf-script', '6.0.0', 'Leaf Script', LEAF],
  ['plain-sans', '5.1.0', 'Plain Sans', { ...LATIN, cyrillic: 'U+0400-045F' }], ['plain-sans', '6.0.1', 'Plain Sans', LATIN],
  ['source-sans-3', '5.2.1', 'Source Sans 3', LATIN], ['source-sans-3', '6.0.0', 'Source Sans 3', LATIN],
  ['new-sans', '6.0.0', 'New Sans', LATIN], ['noto-sans-thai', '6.0.0', 'Noto Sans Thai', LATIN],
].map(([id, version, ...rest]) => [`${id}-${version}`, { id, version, bytes: pack(id, ...rest, version.startsWith('5.')) }]));

globalThis.fetch = async (url) => {
  const [, tarball] = url.match(/\/([^/]+)\.tgz$/) ?? [];
  if (tarball) return packages[tarball] ? new Response(packages[tarball].bytes) : new Response('', { status: 404 });
  const versions = Object.values(packages).filter(({ id }) => url.replace(/\/latest$/, '').endsWith(`/@fontsource%2F${id}`));
  if (!versions.length) return new Response('', { status: 404 });
  const all = Object.fromEntries(versions.map(({ id, version, bytes }) => [version, { version, dist: { tarball: `https://registry.npmjs.org/@fontsource/${id}/-/${id}-${version}.tgz`, integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}` } }]));
  const latest = versions.at(-1).version;
  return Response.json(url.endsWith('/latest') ? all[latest] : { 'dist-tags': { latest }, versions: all });
};
