/**
 * Opens a page with the clock of clock.js in it, asks it what it is (size, length, beats), and takes its frames.
 * Used by render-motion.mjs and motion-check.mjs.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { UserError } from './browser.mjs';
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

/**
 * Gives a page an http address, because module scripts, fetch() and reading pixels do not work from file://. Only files below the
 * folder you work in are handed out; for a page somewhere else, only the folder above it.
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

/** True when a picture file holds several frames, which play by the browser's own clock. */
function moves(bytes, type) {
  if (type === 'image/gif') return bytes.indexOf('NETSCAPE2.0') > 0 || bytes.toString('latin1').split('\x21\xf9\x04').length > 2;
  if (type === 'image/webp') return bytes.subarray(0, 64).includes('ANIM');
  if (type === 'image/png' || type === 'image/apng') return bytes.subarray(0, 200).includes('acTL');
  return type === 'image/avif' && bytes.subarray(4, 32).includes('avis');
}

/**
 * Runs in the page: what a scene made with assets/stage says about itself. Any other page says it with its animations: the end
 * of the last one, or, when they go on for ever, the time after which all of them are back at their start.
 */
function describe() {
  const film = window.stage?.film;
  if (film) return { stage: true, ...film.info() };
  const timings = document.getAnimations().map((animation) => animation.effect?.getComputedTiming()).filter(Boolean);
  const turns = timings.filter((timing) => timing.endTime === Infinity).map((timing) => timing.duration * (/alternate/.test(timing.direction) ? 2 : 1));
  const longest = Math.max(...turns);
  const together = Array.from({ length: 12 }, (_, i) => longest * (i + 1)).find((time) => turns.every((turn) => Math.abs(time / turn - Math.round(time / turn)) < 0.001));
  const seconds = !timings.length ? null : turns.length ? (together ?? 0) / 1000 || null : Math.max(...timings.map((timing) => timing.endTime)) / 1000;
  return { stage: false, seconds, loop: turns.length > 0, beats: [], cues: [], moves: [], shapes: {}, still: null, draws: false, sound: null };
}

/**
 * A page at time 0 with everything loaded. view: { width, height, scale, transparent, reducedMotion, colorScheme, mobile, shape }.
 * The result has scene (what it says about itself), to(ms, ticks, look), shot() → PNG, and warnings [].
 */
export async function openScene(browser, url, view = {}) {
  const page = await browser.newPage(view);
  const pictures = [];
  page.on('Network.responseReceived', ({ requestId, response }) => { if (/^image\/(gif|webp|a?png|avif)$/.test(response.mimeType)) pictures.push({ requestId, type: response.mimeType, url: response.url }); });
  await page.addInitScript(`${CLOCK}\nwindow.__view=${JSON.stringify({ shape: view.shape, width: view.width, height: view.height, transparent: !!view.transparent })};
    new MutationObserver((_, watch) => {
      const { dataset } = document.documentElement ?? {};
      if (!dataset) return;
      if (__view.shape) dataset.shape = __view.shape;
      if (__view.transparent) dataset.transparent = '';
      watch.disconnect();
    }).observe(document, { childList: true });`);
  await page.goto(url, { settle: 150 });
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
  for (const { requestId, type, url: address } of pictures) {
    const answer = await page.call('Network.getResponseBody', { requestId }).catch(() => null);
    if (answer && moves(Buffer.from(answer.body, answer.base64Encoded ? 'base64' : 'latin1'), type)) page.warnings.push(`${decodeURIComponent(address.split('/').at(-1))} is an animated picture and runs by its own clock. Use a film (<video>) or separate frames in its place.`);
  }
  page.scene = await page.evaluate(describe);
  /** Moves time on. look = false leaves out films, for frames nobody takes a picture of. */
  page.to = (times, ticks = 1, look = true) => page.evaluate(async (list, count, last) => { for (const [i, time] of list.entries()) await window.__clock.to(time, count, last && i === list.length - 1); }, [times].flat(), ticks, look);
  page.shot = async (clip) => Buffer.from((await page.call('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }, 60_000)).data, 'base64');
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

/** Share of the picture that is clearly different, 0 to 1. The average of 4 × 4 pixels, because after a movement an edge may lie a tenth of a pixel elsewhere. */
async function difference(a, b) {
  if (a.equals(b)) return 0;
  const [first, second] = await Promise.all([a, b].map(async (png) => (await ffmpeg(['-v', 'error', '-f', 'image2pipe', '-i', '-', '-vf', 'format=rgba,scale=ceil(iw/4):ceil(ih/4):flags=area', '-f', 'rawvideo', '-'], { input: png })).stdout));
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
