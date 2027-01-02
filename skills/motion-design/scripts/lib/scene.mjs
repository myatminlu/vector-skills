/**
 * Opens a page with the clock of clock.js in it, asks it what it is (size, length, beats), and takes its frames.
 * Used by render-motion.mjs and motion-check.mjs.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { takePicture, UserError } from './browser.mjs';
import { ffmpeg } from './media.mjs';

const CLOCK = fs.readFileSync(new URL('./clock.js', import.meta.url), 'utf8');

/** Shapes with a name. A scene made with assets/stage may name others. */
export const SHAPES = { wide: [1920, 1080], square: [1080, 1080], portrait: [1080, 1350], story: [1080, 1920] };

/** "1280x720" or a name → { name, width, height }. */
export function shapeOf(text, own = {}) {
  const known = { ...SHAPES, ...own };
  const [, w, h] = String(text).match(/^(\d+)x(\d+)$/) ?? [];
  const size = w ? [Number(w), Number(h)] : known[text];
  if (!size) throw new UserError(`No shape "${text}". There are ${Object.keys(known).join(', ')}, or write the size, for example 1080x1350.`);
  return { name: String(text), width: size[0], height: size[1] };
}

/** The main shape of a scene has the plain name. The others say which they are, so that none replaces another. */
export const calledAs = (name, shape, scene) => (shape.name in scene.shapes && shape.name !== Object.keys(scene.shapes)[0] ? `${name}-${shape.name}` : name);

const folders = new Set();
/** A folder for the pictures in between. It is gone when the program ends, also when Ctrl-C or a time limit stops it. */
export function workFolder() {
  if (!folders.size) {
    process.once('exit', () => { for (const folder of folders) try { fs.rmSync(folder, { recursive: true, force: true }); } catch { /* Windows, while another program still reads in it */ } });
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, () => process.exit(130));
  }
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'motion-'));
  folders.add(folder);
  return folder;
}

// ------------------------------------------------------------------------------------------------ a small local server

const TYPES = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', wasm: 'application/wasm',
};

/** "a/b.html?plain" → where the page lies and what follows its name. A file that is really called like that wins: # may be part of a name. */
export function pageAt(target) {
  if (/^file:/i.test(target)) return { file: fileURLToPath(new URL(target)), rest: new URL(target).search };
  if (fs.existsSync(target)) return { file: path.resolve(target), rest: '' };
  const [, name, rest] = target.match(/^([^?#]*)(.*)$/s);
  return { file: path.resolve(name), rest };
}

/** A page that is filled by a drawing. Used as a picture file, an SVG that moves runs by a clock of its own that nobody can steer. */
const pageAround = (file) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>${path.basename(file).replace(/[<&]/g, '')}</title><style>html,body{margin:0;height:100%}svg{display:block;width:100%;height:100%}</style>${fs.readFileSync(file, 'utf8').replace(/^[^]*?(?=<svg)/i, '')}`;

/**
 * Gives a page an http address, because module scripts, fetch() and reading pixels do not work from file://. Only files below the
 * folder you work in are handed out; for a page somewhere else, only the folder above it. The target may also be an SVG.
 */
export async function serve(target) {
  if (/^(https?|data|about):/i.test(target)) return { url: target, close: () => {} };
  const { file, rest } = pageAt(target);
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) throw new UserError(`No such page: ${target}`);
  const inside = (folder) => !path.relative(folder, file).startsWith('..') && !path.isAbsolute(path.relative(folder, file));
  const root = inside(process.cwd()) ? process.cwd() : path.dirname(path.dirname(file));
  const server = http.createServer((request, response) => {
    let wanted;
    try { wanted = path.join(root, decodeURIComponent(new URL(request.url, 'http://x').pathname)); } catch { wanted = ''; }
    const relative = path.relative(root, wanted);
    if (!wanted || relative.startsWith('..') || path.isAbsolute(relative) || !fs.existsSync(wanted) || fs.statSync(wanted).isDirectory()) {
      response.writeHead(404).end();
      return;
    }
    if (wanted === file && /\.svg$/i.test(file)) {
      response.writeHead(200, { 'content-type': TYPES.html, 'cache-control': 'no-store' }).end(pageAround(file));
      return;
    }
    const size = fs.statSync(wanted).size;
    const headers = { 'content-type': TYPES[path.extname(wanted).slice(1).toLowerCase()] ?? 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'no-store' };
    // Films are read in pieces, otherwise the browser cannot jump in them.
    const [, from, to] = request.headers.range?.match(/bytes=(\d*)-(\d*)/) ?? [];
    if (from || to) {
      const start = from ? Number(from) : size - Number(to);
      const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
      response.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
      fs.createReadStream(wanted, { start, end }).pipe(response);
    } else {
      response.writeHead(200, { ...headers, 'content-length': size });
      fs.createReadStream(wanted).pipe(response);
    }
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  server.unref(); // it must not keep the program alive when something else fails
  const address = path.relative(root, file).split(path.sep).map(encodeURIComponent).join('/');
  return { url: `http://127.0.0.1:${server.address().port}/${address}${rest}`, root, close: () => { server.closeAllConnections?.(); server.close(); } };
}

// ------------------------------------------------------------------------------------------------ opening

/**
 * Does a picture file move? Then it runs by the browser's own clock, not by that of the page. null = it is still, otherwise { forever, calm }:
 * it goes on without end, and it asks itself whether the visitor wants less motion, which only an SVG can.
 */
function ownMovement(bytes, type) {
  const turns = (mark, skip, read) => bytes[read](bytes.indexOf(mark) + mark.length + skip); // 0 = without end
  if (type === 'image/svg+xml') {
    const text = bytes.toString('utf8');
    return /@keyframes|<(animate|set)\b/i.test(text) ? { forever: /\binfinite\b|repeat(Count|Dur)\s*=\s*["']indefinite/.test(text), calm: /prefers-reduced-motion/.test(text) } : null;
  }
  if (type === 'image/gif') return bytes.includes('NETSCAPE2.0') ? { forever: turns('NETSCAPE2.0', 2, 'readUInt16LE') === 0 } : bytes.toString('latin1').split('\x21\xf9\x04').length > 2 ? { forever: false } : null;
  if (type === 'image/webp') return bytes.subarray(0, 64).includes('ANIM') ? { forever: turns('ANIM', 8, 'readUInt16LE') === 0 } : null;
  if (type === 'image/avif') return bytes.subarray(4, 32).includes('avis') ? { forever: true } : null;
  return bytes.subarray(0, 200).includes('acTL') ? { forever: turns('acTL', 4, 'readUInt32BE') === 0 } : null;
}

/**
 * Runs in the page: what a scene made with assets/stage says about itself. Any other page says it with its animations: the end
 * of the last one, or, when they go on for ever, the time after which all of them are back at their start.
 */
function describe() {
  const film = window.stage?.film;
  if (film) return { stage: true, ...film.info() };
  const timings = window.__clock.animations().map((animation) => animation.effect?.getComputedTiming()).filter(Boolean);
  const turns = timings.filter((timing) => timing.endTime === Infinity).map((timing) => timing.duration * (/alternate/.test(timing.direction) ? 2 : 1));
  const longest = Math.max(...turns);
  const together = Array.from({ length: 12 }, (_, i) => longest * (i + 1)).find((time) => turns.every((turn) => Math.abs(time / turn - Math.round(time / turn)) < 0.001));
  const seconds = !timings.length ? null : turns.length ? (together ?? 0) / 1000 || null : Math.max(...timings.map((timing) => timing.endTime)) / 1000;
  return { stage: false, seconds, loop: turns.length > 0, beats: [], cues: [], moves: [], shapes: {}, still: null, draws: false, sound: null };
}

/**
 * A page at time 0 with everything loaded. view: { width, height, scale, transparent, reducedMotion, colorScheme, mobile, shape }.
 * The result has scene (what it says about itself), to(ms, ticks, look), shot() → PNG, warnings [], and animated [{ name, forever, calm }],
 * the picture files that move by themselves. These keep real time, from openedAt on.
 */
export async function openScene(browser, url, view = {}) {
  const page = await browser.newPage(view);
  const pictures = [];
  page.on('Network.responseReceived', ({ requestId, response }) => { if (/^image\/(gif|webp|a?png|avif|svg\+xml)$/.test(response.mimeType)) pictures.push({ requestId, type: response.mimeType, url: response.url }); });
  await page.addInitScript(`${CLOCK}\nwindow.__view=${JSON.stringify({ shape: view.shape, width: view.width, height: view.height, transparent: !!view.transparent })};
    new MutationObserver((_, watch) => {
      const { dataset } = document.documentElement ?? {};
      if (!dataset) return;
      if (__view.shape) dataset.shape = __view.shape;
      if (__view.transparent) dataset.transparent = '';
      watch.disconnect();
    }).observe(document, { childList: true });`);
  await page.goto(url, { settle: 150 });
  page.openedAt = Date.now();
  if (view.transparent) await page.call('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  const missing = await page.evaluate(() => window.__clock.ready());
  const tidy = (text) => { try { return decodeURIComponent(text.replace(/http:\/\/127\.0\.0\.1:\d+\//g, '')); } catch { return text; } };
  const known = missing.map(tidy);
  for (const { kind, text } of page.problems) {
    const file = tidy(text.replace(/^\d+ /, ''));
    if (kind === 'request' && !/favicon\.ico$/.test(text) && !known.some((line) => line.includes(file))) known.push(`${file} did not load`);
  }
  if (known.length && url.startsWith('http://127.0.0.1')) known[known.length - 1] += ` (files are looked for below ${process.cwd()}: start the command in the folder that holds everything the page uses)`;
  page.missing = known;
  page.warnings = (await page.evaluate(() => window.__clock.outside())).map((what) => `The renderer cannot steer ${what}: it runs in real time and will look different in every run.`);
  page.animated = [];
  for (const { requestId, type, url: address } of pictures) {
    const answer = await page.call('Network.getResponseBody', { requestId }).catch(() => null);
    const own = answer && ownMovement(Buffer.from(answer.body, answer.base64Encoded ? 'base64' : 'latin1'), type);
    if (!own) continue;
    const name = address.startsWith('data:') ? 'A picture written into the page' : decodeURIComponent(address.split('/').at(-1));
    page.animated.push({ name, ...own });
    page.warnings.push(`${name} moves by itself, by its own clock. ${type === 'image/svg+xml' ? 'Write the drawing into the page, <svg> … </svg>, in its place.' : 'Use a film (<video>) or separate frames in its place.'}`);
  }
  page.scene = await page.evaluate(describe);
  /** Moves time on. look = false leaves out films, for frames nobody takes a picture of. */
  page.to = (times, ticks = 1, look = true) => page.evaluate(async (list, count, last) => { for (const [i, time] of list.entries()) await window.__clock.to(time, count, last && i === list.length - 1); }, [times].flat(), ticks, look);
  const { scale: density, ...stage } = { width: 1280, height: 800, scale: 1, ...view };
  let last = {}; // an empty frame among full ones would be a flash in the film
  page.shot = async (clip) => {
    const take = async () => Buffer.from((await page.call('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }, 60_000)).data, 'base64');
    const { width, height } = clip ?? stage;
    last = await takePicture(take, { width: width * density, height: height * density, kind: 'rough', looks: last.empty ? 2 : 4 });
    return last;
  };
  return page;
}

/** Errors that came up while the page ran, not only while it loaded. */
export const errorsOf = (page) => [...new Set(page.problems.filter(({ kind }) => kind === 'exception').map(({ text }) => `The page has an error: ${text.split('\n')[0]}`))];

// ------------------------------------------------------------------------------------------------ taking frames

export const frameName = (i) => `${String(i).padStart(5, '0')}.png`;
/** All of them, the way ffmpeg wants it. A percent sign in the name of the folder must be doubled. */
export const allFrames = (folder) => path.join(folder.replaceAll('%', '%%'), '%05d.png');

function enoughRoom(folder, bytes) {
  const { bavail, bsize } = fs.statfsSync(folder);
  if (bytes * 1.5 > bavail * bsize) throw new UserError(`The frames need about ${(bytes / 1e9).toFixed(1)} GB in ${os.tmpdir()}, and ${((bavail * bsize) / 1e9).toFixed(1)} GB are free. Make room, or take a shorter part.`);
}

/** The pixels of a PNG as r, g, b, a, each the average of `size` × `size` of its own. Multiplied with the opacity, because the colour of what one can see through says nothing. */
const pixelsOf = async (png, size = 1) => (await ffmpeg(['-v', 'error', '-f', 'image2pipe', '-i', '-', '-vf', `format=rgba,premultiply=inplace=1${size > 1 ? `,scale=ceil(iw/${size}):ceil(ih/${size}):flags=area` : ''},format=rgba`, '-f', 'rawvideo', '-'], { input: png })).stdout;

/** Share of the picture that is clearly different, 0 to 1. The average of 4 × 4 pixels, because after a movement an edge may lie a tenth of a pixel elsewhere. */
export async function difference(a, b) {
  if (a.equals(b)) return 0;
  const [first, second] = await Promise.all([a, b].map((png) => pixelsOf(png, 4)));
  if (first.length !== second.length) return 1;
  let count = 0;
  for (let i = 0; i < first.length; i += 4) if (Math.abs(first[i] - second[i]) + Math.abs(first[i + 1] - second[i + 1]) + Math.abs(first[i + 2] - second[i + 2]) + Math.abs(first[i + 3] - second[i + 3]) > 24) count += 1;
  return count / (first.length / 4);
}

/**
 * Takes one picture for each time (ms, rising) into folder/00000.png and so on; `before` holds times to play through first, without
 * pictures. Several pages share the work: each one plays the film from the start up to its part, which costs almost nothing without
 * pictures. Where two parts meet, both pages take the same picture; if the two are not alike, the page does not come out the same
 * twice, and one page takes everything again in one go. open() must return a fresh page from openScene.
 */
export async function takeFrames(open, { times, before = [], folder, pages = Math.min(4, os.availableParallelism()), onProgress = () => {} }) {
  fs.mkdirSync(folder, { recursive: true });
  // Pages are drawn about 60 times a second on a screen. Code that counts frames, or moves by the time between two, expects that.
  const step = times.length > 1 ? times[1] - times[0] : 1000 / 60;
  const ticks = Math.max(1, Math.round(step / (1000 / 60)));
  let done = 0;
  const part = async (from, to, extra) => {
    const page = await open();
    try {
      const lead = [...before, ...times.slice(0, from)];
      for (let i = 0; i < lead.length; i += 100) await page.to(lead.slice(i, i + 100), ticks, false);
      for (let i = from; i < to; i += 1) {
        await page.to(times[i], ticks);
        const picture = await page.shot();
        if (i === from) enoughRoom(folder, picture.length * times.length);
        fs.writeFileSync(path.join(folder, frameName(i)), picture);
        done += 1;
        onProgress(done, times.length);
      }
      if (!extra) return null;
      await page.to(times[to], ticks);
      return await page.shot();
    } finally {
      await page.close();
    }
  };
  const count = Math.max(1, Math.min(pages, Math.floor(times.length / 10)));
  const borders = Array.from({ length: count + 1 }, (_, i) => Math.round((i * times.length) / count));
  const seams = await Promise.all(borders.slice(0, -1).map((from, i) => part(from, borders[i + 1], i < count - 1)));
  for (const [i, picture] of seams.entries()) {
    if (picture && await difference(picture, fs.readFileSync(path.join(folder, frameName(borders[i + 1])))) > 0.0005) {
      done = 0;
      await part(0, times.length, false);
      return { pages: 1, repeats: false };
    }
  }
  return { pages: count, repeats: true };
}

// ------------------------------------------------------------------------------------------------ standing still

/** How many pixels differ at all, how many by more than 8 of 255, and how much the one that differs most. */
function differing(a, b) {
  const found = { any: 0, plain: 0, most: 0 };
  for (let i = 0; i < a.length; i += 4) {
    const step = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3]));
    if (!step) continue;
    found.any += 1;
    if (step > 8) found.plain += 1;
    if (step > found.most) found.most = step;
  }
  return found;
}

/**
 * Do two pictures, given as pixels, show the same? A browser draws some edges a shade differently from frame to frame, also when everything
 * stands (measured in 1920 x 1080: up to 40 pixels by up to 42 of 255, and a thousand by 1). What fades slowly changes far more of them, and
 * what blinks changes them by more.
 */
function same(a, b) {
  const { any, plain, most } = differing(a, b);
  return most <= 64 && any <= b.length / 2000 && plain <= Math.max(10, b.length / 80_000);
}

/** The same for two PNG files. */
export const standsStill = async (one, other) => one.equals(other) || same(...await Promise.all([one, other].map((png) => pixelsOf(png))));

/**
 * When nothing moves any more until the end, one picture, the last one, stands for all frames from there on. settled: the frame in which
 * the last move ends, when the page says so; before it only a picture that comes again in the rest belongs to it. Returns the number of
 * the first frame of the rest, or null when there is none.
 */
export async function holdRest({ folder, count }, settled = 0) {
  const file = (i) => path.join(folder, frameName(i));
  const last = fs.readFileSync(file(count - 1));
  const target = await pixelsOf(last);
  const judged = new Map(); // the same two or three pictures come again and again
  const stands = async (i) => {
    const picture = fs.readFileSync(file(i));
    if (picture.equals(last)) return true;
    const key = createHash('sha1').update(picture).digest('hex');
    if (!judged.has(key) && i >= settled) judged.set(key, same(await pixelsOf(picture), target));
    return judged.get(key) ?? false;
  };
  let from = count - 1;
  while (from > 1 && await stands(from - 1)) from -= 1;
  if (count - from < 3) return null;
  for (let i = from; i < count - 1; i += 1) {
    fs.rmSync(file(i));
    try { fs.linkSync(file(count - 1), file(i)); } catch { fs.copyFileSync(file(count - 1), file(i)); }
  }
  return from;
}

/**
 * Does the picture jump by a part of a pixel when it comes to rest? That happens when the finished drawing takes the place of the parts
 * that have moved and does not lie exactly on them. In the frame before, almost nothing changes any more; then thousands of pixels at the
 * edges change at once, while each patch of 8 x 8 pixels stays nearly the same. Returns { pixels, most, before } or null.
 */
export async function jumpIntoRest({ folder }, rest) {
  if (rest < 2) return null;
  const pictures = [rest - 2, rest - 1, rest].map((i) => fs.readFileSync(path.join(folder, frameName(i))));
  const [a, b, c] = await Promise.all(pictures.map((png) => pixelsOf(png)));
  const [before, into] = [differing(a, b), differing(b, c)];
  if (into.plain < Math.max(20, a.length / 40_000, before.plain * 4)) return null;
  const [rough, end] = await Promise.all(pictures.slice(1).map((png) => pixelsOf(png, 8)));
  return differing(rough, end).most > 40 ? null : { pixels: into.plain, most: into.most, before: before.plain };
}
