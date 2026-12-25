/**
 * Reads a Lottie file (.json or .lottie) and says what the players will not show. Used by motion-check.mjs.
 *
 * What each player can do was read in December 2026 from supported-features.md in the airbnb/lottie repository, and the standard
 * from lottie-spec 1.0.1. The table leaves blur, drop shadow and luma mattes on the web open; they were tried with lottie-web
 * 5.13.0. Players change: the current table there decides.
 */
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync, inflateRawSync } from 'node:zlib';

import { UserError } from './browser.mjs';

/** The files in a ZIP: name → bytes. A .lottie file is nothing else. */
function unzip(bytes) {
  const end = bytes.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (end < 0) throw new UserError('This .lottie file is not a ZIP. Export it again.');
  const files = new Map();
  let at = bytes.readUInt32LE(end + 16);
  for (let i = 0; i < bytes.readUInt16LE(end + 10); i += 1) {
    const [method, packed, nameLength, extra, comment, start] = [bytes.readUInt16LE(at + 10), bytes.readUInt32LE(at + 20), bytes.readUInt16LE(at + 28), bytes.readUInt16LE(at + 30), bytes.readUInt16LE(at + 32), bytes.readUInt32LE(at + 42)];
    const name = bytes.toString('utf8', at + 46, at + 46 + nameLength);
    const from = start + 30 + bytes.readUInt16LE(start + 26) + bytes.readUInt16LE(start + 28);
    const data = bytes.subarray(from, from + packed);
    if (!name.endsWith('/')) files.set(name, method === 8 ? inflateRawSync(data) : data);
    at += 46 + nameLength + extra + comment;
  }
  return files;
}

/** → { bytes, animations: [{ name, data, bytes }], pictures: Map(name → bytes) } */
export function readLottie(file) {
  const bytes = fs.readFileSync(file);
  const parse = (name, content) => {
    try {
      return { name, data: JSON.parse(content.toString('utf8').replace(/^\uFEFF/, '')), bytes: content };
    } catch (error) {
      throw new UserError(`${name} is not JSON: ${error.message.split('\n')[0]}`);
    }
  };
  if (!/\.lottie$/i.test(file) && bytes.subarray(0, 2).toString('latin1') !== 'PK') {
    const animation = parse(path.basename(file), bytes);
    if (!Array.isArray(animation.data.layers)) throw new UserError(`${path.basename(file)} is JSON, but not a Lottie animation: it has no layers.`);
    return { bytes, animations: [animation], pictures: new Map() };
  }
  const files = unzip(bytes);
  // Version 1 of the format keeps them in animations/ and images/, version 2 in a/ and i/.
  const animations = [...files].filter(([name]) => /^(a|animations)\/.+\.json$/i.test(name)).map(([name, content]) => parse(name, content));
  if (!animations.length) throw new UserError('There is no animation in this .lottie file.');
  return { bytes, animations, pictures: new Map([...files].filter(([name]) => /^(i|images)\//i.test(name)).map(([name, content]) => [path.posix.basename(name), content])) };
}

const EVERYWHERE = ['web', 'ios', 'android', 'windows'];
const only = (...places) => EVERYWHERE.filter((place) => !places.includes(place));
const EFFECTS = { 20: ['tint', only('web')], 21: ['fill', only('web')], 22: ['stroke', only('web')], 23: ['tritone', only('web')], 25: ['drop shadow', only('web', 'android', 'ios')], 29: ['blur', only('web', 'android')] };
const LAYERS = { 0: 'precomposition', 1: 'solid', 2: 'picture', 3: 'null', 4: 'shape', 5: 'text', 6: 'sound', 13: 'camera' };
const SHAPES = new Set(['el', 'fl', 'gf', 'gs', 'gr', 'sh', 'sr', 'rc', 'rd', 'st', 'tr', 'tm', 'pb', 'mm', 'rp', 'no']);

/**
 * → { facts, missing: [{ where, what, places, instead }], pictures: [...], notes: [...], web: [...] }. places = the players that do
 * not show it, web = notes that matter on the web only.
 */
export function inspect({ data, bytes }, pictures) {
  const missing = [];
  const [notes, web] = [[], []];
  const add = (where, what, places, instead) => { if (!missing.some((item) => item.what === what && item.where === where)) missing.push({ where, what, places, instead }); };

  const expressions = (value, where) => {
    if (!value || typeof value !== 'object') return;
    if (!Array.isArray(value) && typeof value.x === 'string' && ('k' in value || 'a' in value)) add(where, 'an expression', only('web'), 'turn it into keyframes before the export; on the web the light player ignores it too');
    for (const inner of Object.values(value)) expressions(inner, where);
  };
  const shapes = (list, where) => {
    for (const shape of list ?? []) {
      if (shape.ty === 'gr') shapes(shape.it, where);
      else if (shape.ty === 'mm') add(where, 'merge paths', only('android', 'windows'), 'draw the finished outline as one path');
      else if (shape.ty === 'rp') notes.push(`${where}: a repeater is not part of the Lottie standard. Look at it in every player, or draw the copies.`);
      else if (!SHAPES.has(shape.ty)) notes.push(`${where}: the shape type "${shape.ty}" is not part of the Lottie standard.`);
    }
  };
  const layers = (list, place) => {
    for (const layer of list ?? []) {
      const where = `${place}${layer.nm || `layer ${layer.ind}`}`;
      const type = LAYERS[layer.ty];
      if (layer.ty === 5) {
        if (layer.t?.p && Object.keys(layer.t.p).length) add(where, 'text along a path', only('web'), 'turn the text into shapes');
        if (layer.t?.a?.length) add(where, 'letters animated one by one (range selector)', only('web'), 'turn the text into shapes and animate those');
        const font = layer.t?.d?.k?.[0]?.s?.f;
        notes.push(`${where}: live text in ${font ?? 'a font'}${data.chars?.length ? '; the letters are in the file, which iOS and Windows ignore' : '. The app must bring this font, or another one is shown'}. Turn it into shapes unless it must stay editable.`);
      } else if (!type || layer.ty === 6 || layer.ty === 13) notes.push(`${where}: ${type ?? `a layer of type ${layer.ty}`} is not part of the Lottie standard.`);
      for (const effect of layer.ef ?? []) {
        const [name, places] = EFFECTS[effect.ty] ?? [`the effect "${effect.nm ?? effect.ty}"`, null];
        if (places) {
          add(where, `the effect ${name}`, places, 'build it from shapes, or leave it out');
          web.push('It uses effects. Only the full and the SVG build of lottie-web show them; the light and the canvas build leave them out without a word.');
          if (effect.ty === 25) web.push("Drop shadow: on the web it is cut off at the edge of its layer, unless the page sets rendererSettings: { filterSize: { x: '-50%', y: '-50%', width: '200%', height: '200%' } }.");
        }
        else if (effect.ty !== 5) add(where, name, EVERYWHERE, 'build it from shapes, or leave it out'); // 5 = controls for expressions
      }
      if (layer.sy?.length) add(where, 'layer styles', EVERYWHERE, 'build them from shapes');
      if (layer.tt === 3 || layer.tt === 4) add(where, 'a luma matte', only('web'), 'use an alpha matte');
      for (const mask of layer.masksProperties ?? []) {
        if (mask.mode === 'i') add(where, 'a mask in intersect mode', only('android', 'ios'), 'draw the shape that is left as one mask');
        else if (!['n', 'a', 's'].includes(mask.mode)) add(where, 'a mask in lighten, darken or difference mode', EVERYWHERE, 'use add or subtract');
        if (mask.f && (mask.f.a || [mask.f.k].flat().some(Boolean))) add(where, 'a soft mask edge (feather)', EVERYWHERE, 'use a gradient with transparency');
      }
      if (layer.ao) add(where, 'auto-orient along a path', only('web'), 'set rotation keyframes');
      if (layer.ddd) notes.push(`${where}: a 3D layer. Most players show it flat.`);
      shapes(layer.shapes, where);
      expressions({ ks: layer.ks, shapes: layer.shapes, t: layer.t, ef: layer.ef, tm: layer.tm }, where);
    }
  };
  layers(data.layers, '');
  const pictureList = [];
  for (const asset of data.assets ?? []) {
    if (asset.layers) layers(asset.layers, `${asset.nm || asset.id} › `);
    else if (typeof asset.p === 'string') {
      const inside = asset.p.startsWith('data:') ? Math.round((asset.p.length - asset.p.indexOf(',')) * 0.75) : pictures.get(path.posix.basename(asset.p))?.length;
      pictureList.push({ id: asset.id, width: asset.w, height: asset.h, bytes: inside ?? null, file: asset.p.startsWith('data:') ? null : `${asset.u ?? ''}${asset.p}` });
    }
  }
  const frames = data.op - data.ip;
  return {
    facts: { width: data.w, height: data.h, fps: data.fr, frames, seconds: frames / data.fr, layers: data.layers.length, raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length, version: data.v, quiet: (data.markers ?? []).some(({ cm }) => /^(reduced[ _]?motion)$/i.test(cm?.trim?.() ?? '')) },
    missing, notes: [...new Set(notes)], web: [...new Set(web)], pictures: pictureList,
  };
}

/** The web player of the project someone works in, or nothing. */
export function findPlayer(asked) {
  if (asked) { if (!fs.existsSync(asked)) throw new UserError(`No such player: ${asked}`); return path.resolve(asked); }
  for (let folder = process.cwd(); ; folder = path.dirname(folder)) {
    const file = path.join(folder, 'node_modules', 'lottie-web', 'build', 'player', 'lottie.min.js');
    if (fs.existsSync(file)) return file;
    if (folder === path.dirname(folder)) return null;
  }
}

/** Writes a page that plays the animation once, and returns its path. */
export function playerPage(folder, { data }, pictures, player) {
  fs.mkdirSync(folder, { recursive: true });
  const whole = structuredClone(data);
  for (const asset of whole.assets ?? []) {
    const picture = typeof asset.p === 'string' && pictures.get(path.posix.basename(asset.p));
    if (picture) Object.assign(asset, { u: '', e: 1, p: `data:image/${path.extname(asset.p).slice(1) || 'png'};base64,${picture.toString('base64')}` });
  }
  fs.copyFileSync(player, path.join(folder, 'player.js'));
  fs.writeFileSync(path.join(folder, 'data.js'), `window.animation = ${JSON.stringify(whole).replaceAll('<', '\\u003c')};`);
  fs.writeFileSync(path.join(folder, 'lottie.html'), `<!doctype html><meta charset="utf-8"><style>html,body,div{margin:0;width:100%;height:100%}body{background:#fff;overflow:hidden}</style><div></div>
<script src="player.js"></script><script src="data.js"></script><script>lottie.loadAnimation({ container: document.querySelector('div'), renderer: 'svg', loop: false, autoplay: true, animationData: animation });</script>`);
  return path.join(folder, 'lottie.html');
}
