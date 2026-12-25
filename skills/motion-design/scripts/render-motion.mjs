#!/usr/bin/env node
/**
 * Turns a page that moves into a film, frame by frame. The page gets a clock that moves only when it is told to, so every
 * frame shows its exact moment however slow the machine is, and the same page gives the same film every time.
 *
 *   node render-motion.mjs scene.html                                  motion/scene.mp4 and three pictures to judge it by
 *   node render-motion.mjs scene.html --board                          one still for each beat, to agree on before animating
 *   node render-motion.mjs scene.html --shape wide,story --to mp4,gif
 *   node render-motion.mjs badge.html --size 512x512 --transparent --to webm,hevc,webp,mov
 *   node render-motion.mjs http://localhost:5173/intro --seconds 4     any page: CSS, Web Animations, canvas, GSAP, Motion, Lottie …
 *   node render-motion.mjs logo.svg --to frames --every                an SVG that moves by itself fills the picture
 *   node render-motion.mjs title.html --list people.json --transparent --to mov     one film for each entry of a list
 *
 * What     --to <list>       mp4 (default) · webm · mov (ProRes, for editing) · hevc (transparent, for Safari) · gif · webp · apng ·
 *                            frames (numbered PNG) · still (one PNG: at --from, else the scene's own "still" moment, else the end)
 *          --list <json>     [{ "name": "…", "role": "…" }, …]: the page finds each entry in its address, ?name=…&role=…, and in a
 *                            scene of assets/stage data-from="name" on an element is enough. All of them on one sheet, to read
 *          --shape <list>    names the scene has, or wide, square, portrait, story, or sizes such as 1080x1350: one film each
 *          --size <WxH>      the same as --shape with one size (default 1920x1080)
 *          --transparent     the ground stays empty; the page must not paint one (assets/stage takes its own away)
 *          --scale <n>       pixels for each CSS pixel, 2 = twice as sharp; below 1 is only for a quick draft
 *          --small <px>      largest width of gif, webp and apng (default 800) · --gif-fps <n> 50, 25 (default), 20 or 10
 * Time     --seconds <n> · --fps <n> (default 30) · --loop    a scene made with assets/stage says all three itself
 *          --from <s> · --until <s>    only this part
 *          --times <n>       plays the loop n times in mp4, webm and mov, for places that do not repeat a film
 *          --blur <n>        motion blur out of n pictures for each frame, 8 to 16; takes several times as long
 * Sound    --sound <file>    music or voice under the whole film; cues in the scene that have a file are mixed in as well
 *          --clicks          a tick at every cue, to check by ear that sound and picture agree
 * Rest     --every           also a sheet of every single frame · --pages <n> pages side by side (default up to 4)
 *          --out <dir> (default motion) · --name <name> · --browser <path>
 *
 * Writes the films, and look/<name>-overview.jpg (the whole length), -moves.jpg (each movement in steps and as one picture),
 * -timing.png (moves, change in each frame, sound) and, when it is transparent, -grounds.jpg (on white, grey and black, and its
 * softest edges at 200 %). With several shapes each file has its shape in the name, and one that is not the scene's first has it
 * also when it is made alone: scene-story.mp4. When nothing moves any more until the end, one picture is held there. Reads every
 * file back and compares each frame with the page.
 * Exit code 1: something is missing or a file is not what it should be. Needs Chrome, Edge, Brave or Chromium, and ffmpeg with
 * ffprobe, for a transparent mov version 7 or newer. FFMPEG_PATH and FFPROBE_PATH name others than the installed ones.
 *
 * It cannot see whether the movement is good. That is what the pictures are for, and in the end a person who watches it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { launch, runMain, UserError } from './lib/browser.mjs';
import { cannot, encode, FORMATS, mixSound, NAMES, readWith } from './lib/encode.mjs';
import { beatsIn, groundsSheet, lookSheets, measureChange, pngSize, sectionsOf, sheetsInto, soundShape, timingSheet } from './lib/look.mjs';
import { fontsUsed, LAST_RESORT } from './lib/measure.mjs';
import { ffmpeg, tools } from './lib/media.mjs';
import { allFrames, calledAs, errorsOf, frameName, holdRest, jumpIntoRest, openScene, pageAt, serve, shapeOf, takeFrames, workFolder } from './lib/scene.mjs';

const show = (file) => { const near = path.relative(process.cwd(), file); return near.startsWith('..') ? file : near || '.'; };
const weight = (file) => { const { size } = fs.statSync(file); return size > 1e6 ? `${(size / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1e3))} KB`; };
const number = (options, name, low, high) => {
  if (options[name] === undefined) return undefined;
  const value = Number(options[name]);
  if (!(value >= low && value <= high)) throw new UserError(`--${name} takes a number from ${low} to ${high}, not "${options[name]}".`);
  return value;
};

function read() {
  const text = (names) => Object.fromEntries(names.map((name) => [name, { type: 'string' }]));
  const flag = (names) => Object.fromEntries(names.map((name) => [name, { type: 'boolean' }]));
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: { ...text(['to', 'list', 'shape', 'size', 'scale', 'small', 'gif-fps', 'seconds', 'fps', 'from', 'until', 'times', 'blur', 'sound', 'pages', 'out', 'name', 'browser']), ...flag(['transparent', 'loop', 'clicks', 'every', 'board', 'help']) } });
  } catch (error) {
    throw new UserError(`${error.message.split(/\.?(?: |$|\n)(?=[A-Z]|$)/)[0]}. See --help.`);
  }
  const { values: o, positionals } = parsed;
  if (o.help) { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim()); return null; }
  if (positionals.length !== 1) throw new UserError('Name one page: node render-motion.mjs scene.html. See --help.');
  o.formats = (o.to ?? 'mp4').split(',').map((name) => name.trim().toLowerCase()).filter(Boolean);
  const unknown = o.formats.find((name) => !NAMES.includes(name));
  if (unknown) throw new UserError(`No format "${unknown}". There are ${NAMES.join(', ')}.`);
  if (o.shape && o.size) throw new UserError('Use --shape or --size, not both. --shape takes sizes too: --shape story,1080x1350');
  if (o.transparent && o.formats.includes('mp4')) throw new UserError('An mp4 cannot be transparent. Use --to webm (Chrome, Firefox), hevc (Safari), webp or apng (everywhere, larger), mov (editing).');
  if (!o.transparent && o.formats.includes('hevc')) throw new UserError('hevc is here for transparent films in Safari: add --transparent, or use --to mp4.');
  for (const [name, low, high] of [['scale', 0.25, 4], ['small', 16, 4096], ['gif-fps', 1, 50], ['seconds', 0.05, 3600], ['fps', 1, 120], ['from', 0, 3600], ['until', 0.05, 3600], ['times', 1, 100], ['blur', 2, 64], ['pages', 1, 16]]) o[name] = number(o, name, low, high);
  if (o['gif-fps'] && 100 % o['gif-fps']) throw new UserError('GIF counts time in hundredths of a second: --gif-fps 50, 25, 20, 10 or 5 come out even.');
  return { ...o, target: positionals[0] };
}

/** The name of the page, or of its folder when the page is just called index or scene. */
function nameOf(target) {
  const bare = /^https?:/i.test(target) ? decodeURI(new URL(target).pathname) : pageAt(target).file;
  const [last = 'film', folder] = bare.split(/[\\/]/).filter(Boolean).reverse();
  const base = last.replace(/\.(x?html?|svg)$/i, '');
  return (/^(index|scene)$/i.test(base) && folder && !/:/.test(folder) ? folder : base).replace(/[<>:"|?*#%]/g, '-');
}

const fit = (name) => name.replace(/[<>:"/\\|?*#%\p{Cc}]/gu, '-');

/** [{ "name": "…", "role": "…" }, …] → what follows the name of each film, and what goes into the address of the page. */
function readList(file) {
  let list;
  try { list = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (error) { throw new UserError(error.code ? `No such file: ${file}` : `${file} is not JSON: ${error.message}`); }
  const plain = (entry) => entry && typeof entry === 'object' && !Array.isArray(entry) && Object.keys(entry).length && Object.values(entry).every((value) => ['string', 'number', 'boolean'].includes(typeof value));
  if (!Array.isArray(list) || !list.length || !list.every(plain)) throw new UserError(`${file} must look like this: [{ "name": "…", "role": "…" }, { "name": "…", "role": "…" }]`);
  const digits = Math.max(2, String(list.length).length);
  const words = (value) => [...fit(String(value)).replace(/^[\s.-]+|[\s.-]+$/g, '')].slice(0, 50).join('');
  return list.map((values, i) => ({ values, name: [String(i + 1).padStart(digits, '0'), words(Object.values(values)[0])].filter(Boolean).join('-') }));
}

/** One still for each beat, at the moment its moves have arrived. */
async function storyboard(browser, open, scene, { folder, name, shape }) {
  if (!scene.beats.length) throw new UserError('--board needs a scene with beats (assets/stage). For stills of any page: --to still --from 1.5');
  const arrived = scene.beats.map((beat, i) => {
    const next = Math.min(scene.beats[i + 1]?.at ?? scene.seconds, scene.seconds);
    const inside = scene.moves.filter((move) => move.start >= beat.at - 0.001 && move.start < next - 0.001);
    // The words of a beat are still in its picture: it is taken before a move that belongs to a later beat ('out-0.1'), and before
    // what only leaves at the end.
    const early = inside.filter((move) => scene.beats.slice(i + 1).some(({ name: other }) => other === move.at.replace(/\s*[+-]\s*[\d.]+$/, '')));
    const own = inside.filter((move) => !early.includes(move));
    const leaving = own.filter((move) => ['opacity', 'reveal', 'scale', 'draw'].some((prop) => Number(move.props[prop]?.[1] ?? 1) === 0)).map((move) => move.start);
    const busy = Math.max(beat.at + 0.3, ...own.map((move) => move.start).filter((start) => !leaving.includes(start)));
    const last = Math.max(beat.at, Math.min(next, ...early.map((move) => move.start), ...leaving.filter((start) => start > busy)) - 1 / scene.fps);
    // Nobody knows when a drawing has arrived.
    if (scene.draws) return scene.still !== null && scene.still >= beat.at && scene.still < next ? scene.still : last;
    return Math.max(0, Math.min(Math.max(beat.at, ...own.map((move) => move.start + move.spread + move.seconds)), last));
  });
  const scratch = workFolder();
  const page = await open();
  try {
    const cells = [];
    for (const [i, beat] of scene.beats.entries()) {
      await page.to(arrived[i] * 1000);
      const image = path.join(scratch, `${i}.png`);
      fs.writeFileSync(image, await page.shot());
      const cues = scene.cues.filter((cue) => cue.at >= beat.at && cue.at < (scene.beats[i + 1]?.at ?? Infinity)).map((cue) => cue.name);
      cells.push({ image, badge: `${i + 1} ${beat.name}`, text: `${beat.at.toFixed(2)} to ${(scene.beats[i + 1]?.at ?? scene.seconds).toFixed(2)} s`, note: [beat.note, cues.length && `sound: ${cues.slice(0, 3).join(', ')}${cues.length > 3 ? ` and ${cues.length - 3} more` : ''}`].filter(Boolean).join(' · ') });
    }
    const most = shape.width > shape.height ? 3 : shape.width === shape.height ? 4 : 5;
    const free = (columns) => (columns - (cells.length % columns)) % columns;
    const columns = [most, most - 1, most + 1].sort((a, b) => free(a) - free(b))[0];
    return await sheetsInto(browser, { folder, name: `${name}-board`, title: `${name} · storyboard · ${scene.seconds} s · each picture is the end of its beat`, columns, rows: 6, cells });
  } finally {
    await page.close();
  }
}

/** n pictures of each frame become one: the shutter is open for half a frame, as in a film camera. */
async function blend(folder, count, n, fps, transparent) {
  const target = `${folder}-blurred`;
  fs.mkdirSync(target);
  // See-through pixels have no colour of their own and must not darken the edges when they are mixed in.
  const mix = `tmix=frames=${n}:weights=${Array(n).fill(1).join(' ')},select=eq(mod(n\\,${n})\\,${n - 1})`;
  await ffmpeg(['-v', 'error', '-framerate', String(fps * n), '-i', allFrames(folder), '-vf', transparent ? `format=rgba,premultiply=inplace=1,${mix},unpremultiply=inplace=1` : `format=rgb24,${mix}`, '-fps_mode', 'passthrough', '-start_number', '0', path.join(target, '%05d.png')]);
  fs.rmSync(folder, { recursive: true });
  if (fs.readdirSync(target).length !== count) throw new Error('The motion blur lost frames.');
  return target;
}

const told = new Set(); // fonts: of a list of forty names, only the versions with a new one say so

/** Everything for one page: its films in every shape and format, and the pictures to judge them by. */
async function render(browser, { o, url, name, folder, look, sheetsToo }) {
  const temp = workFolder();
  const problems = [];
  const notes = new Set();
  const best = []; // the moment that stands for the whole film, once for each shape
  // ---- what the page says about itself
  const first = o.shape ?? o.size;
  const probeShape = first && /^\d+x\d+$/.test(first.split(',')[0]) ? shapeOf(first.split(',')[0]) : { width: 1920, height: 1080 };
  const lookIn = await openScene(browser, url, { width: probeShape.width, height: probeShape.height, transparent: o.transparent });
  const { scene } = lookIn;
  await lookIn.to(0);
  const [broken] = errorsOf(lookIn);
  if (broken) throw new UserError(broken);
  const fonts = await fontsUsed(lookIn);
  await lookIn.close();
  const drawn = fonts.map(({ family, own }) => `${family}${own ? '' : ' (of this machine)'}`).filter((font) => !told.has(font));
  if (drawn.length) console.log(`Fonts: ${drawn.join(', ')}`);
  for (const font of drawn) told.add(font);
  for (const { sample } of fonts.filter(({ family }) => LAST_RESORT.test(family))) problems.push(`No font here has the letters of “${sample}”: they are drawn as boxes or rough pixels. Load one that has them with @font-face.`);
  const fps = o.fps ?? scene.fps ?? 30;
  const seconds = o.seconds ?? scene.seconds;
  const loop = o.loop ?? scene.loop ?? false;
  if (!seconds) throw new UserError('How long is it? The page does not say (its script drives the movement, or its loops never meet): add --seconds 4');
  if (!scene.stage && !o.seconds) notes.add(`The length, ${seconds} s, is ${loop ? 'the time after which all its loops are back at the start' : 'the end of the last CSS or Web Animation'}. --seconds sets another.`);
  if (o.times > 1 && !loop) notes.add('--times repeats a film that is not a loop: it will jump at every start.');
  const names = (first ?? Object.keys(scene.shapes)[0] ?? 'wide').split(',').map((item) => item.trim()).filter(Boolean);
  const shapes = names.map((item) => shapeOf(item, scene.shapes));

  for (const shape of shapes) {
    // H.264 and the other video formats want even numbers.
    const even = (value) => { const pixels = Math.round(value * (o.scale ?? 1)); return (pixels + (pixels % 2)) / (o.scale ?? 1); };
    const view = { width: even(shape.width), height: even(shape.height), scale: o.scale ?? 1, transparent: o.transparent, shape: shape.name };
    const pixels = { width: Math.round(view.width * view.scale), height: Math.round(view.height * view.scale) };
    const called = shapes.length > 1 ? `${name}-${shape.name}` : calledAs(name, shape, scene);
    const missing = new Set();
    const used = [];
    const failed = () => problems.push(...missing, ...used.splice(0).flatMap(errorsOf));
    const open = async () => {
      const page = await openScene(browser, url, view);
      used.push(page);
      for (const text of page.missing) missing.add(text);
      for (const text of page.warnings) notes.add(text);
      return page;
    };

    if (o.board) {
      const sheets = await storyboard(browser, open, { ...scene, seconds, fps }, { folder, name: called, shape });
      console.log(`Look at ${sheets.map((sheet) => show(path.join(folder, sheet))).join(', ')} and agree on it before anything is animated further.`);
      failed();
      continue;
    }

    const [from, until] = [o.from ?? 0, Math.min(o.until ?? seconds, seconds)];
    if (until <= from) throw new UserError(`Nothing lies between ${from} s and ${until} s. The film is ${seconds} s long.`);
    if (o.formats.includes('still')) {
      const at = o.from ?? Math.min(scene.still ?? Infinity, seconds - 1 / fps);
      const place = path.join(temp, `still-${shape.width}x${shape.height}`);
      await takeFrames(open, { times: [at * 1000], before: Array.from({ length: Math.floor(at * fps) }, (_, i) => (i * 1000) / fps), folder: place, pages: 1 });
      const file = path.join(folder, `${called}-still.png`);
      fs.mkdirSync(folder, { recursive: true });
      fs.copyFileSync(path.join(place, frameName(0)), file);
      best.push({ image: path.join(place, frameName(0)), shape: shape.name, text: called });
      console.log(`${show(file)}  ${pixels.width}x${pixels.height}, the picture at ${at.toFixed(2)} s, ${weight(file)}`);
      failed();
      if (o.formats.length === 1) continue;
    }

    // ---- frames
    const whole = from === 0 && until === seconds;
    const sets = new Map();
    /** All frames at one rate. A loop has round(seconds × rate) frames that share its length evenly, so it always closes. */
    const framesAt = async (rate) => {
      if (sets.has(rate)) return sets.get(rate);
      const count = Math.max(1, Math.round((until - from) * rate));
      const step = loop && whole ? (seconds * 1000) / count : 1000 / rate;
      const base = Array.from({ length: count }, (_, i) => from * 1000 + i * step);
      const times = o.blur ? base.flatMap((time) => Array.from({ length: o.blur }, (_, k) => time + ((step / 2) * k) / o.blur)) : base;
      const before = Array.from({ length: Math.round((from * 1000) / step) }, (_, i) => i * step);
      let place = path.join(temp, `${sets.size}-${shape.width}x${shape.height}`);
      const progress = process.stderr.isTTY ? (done, all) => { if (done % 10 === 0 || done === all) process.stderr.write(`\r${called}: ${done} of ${all} pictures${done === all ? '\n' : ''}`); } : undefined;
      const taken = await takeFrames(open, { times, before, folder: place, pages: o.pages, onProgress: progress });
      if (!taken.repeats) notes.add('Two runs of this page do not look alike (something in it depends on how fast it is drawn), so one page took all frames in one go. Check them more closely.');
      if (o.blur) place = await blend(place, count, o.blur, rate, o.transparent);
      const frames = { folder: place, fps: rate, count, ...pixels };
      // A scene knows when its last move ends, unless it paints by itself. The pictures say the rest.
      const end = scene.draws ? 0 : Math.max(0, ...scene.moves.map((move) => move.start + move.spread + move.seconds)) - from;
      frames.rest = await holdRest(frames, Math.ceil(end * rate - 0.001));
      sets.set(rate, frames);
      return frames;
    };
    const master = await framesAt(fps);
    failed();
    const source = { args: ['-framerate', String(fps), '-i', allFrames(master.folder)], fps, count: master.count };
    const { change, still, empty, area } = await measureChange(source);
    if (master.count > 1 && change.every((value) => value === 0)) problems.push('Nothing moves. The page may wait for a click or for scrolling, or its movement ends before --from.');
    const [start, end] = [empty.findIndex((kind) => !kind), empty.findLastIndex((kind) => !kind)];
    if (start < 0) problems.push('Every frame is empty.');
    else if (empty[0] === 'flat') notes.add(`The film begins with ${start} empty frame${start > 1 ? 's' : ''}. The first frame is what people see before a film plays: choose a cover, or start with something on the stage.`);
    const holes = empty.flatMap((kind, i) => (kind && i > start && i < end ? [i] : []));
    if (start >= 0 && holes.length) notes.add(`Empty frames in the middle of the film: ${holes.length}, the first at ${(holes[0] / fps).toFixed(2)} s.`);
    if (o.transparent && !(await seesThrough(master))) problems.push('Nothing is transparent: something paints the whole ground. Take the background away from html, body and the outermost element when html has data-transparent.');

    const jump = master.rest && await jumpIntoRest(master, master.rest);
    if (jump) notes.add(`The picture jumps by a part of a pixel when it comes to rest at ${(from + master.rest / fps).toFixed(2)} s: ${jump.pixels} pixels change at once by up to ${jump.most} of 255, in the frame before it were ${jump.before}. What takes the place of the moving parts there does not lie exactly on them: give both whole pixels for left, top, width and height.`);

    const moment = Math.max(0, Math.min(Math.round(((scene.still ?? seconds) - from) * fps), master.count - 1)); // when everything is there
    if (o.list && !o.formats.includes('still')) {
      const image = path.join(temp, `best-${shape.width}x${shape.height}.png`);
      fs.copyFileSync(path.join(master.folder, frameName(moment)), image);
      best.push({ image, shape: shape.name, text: called });
    }

    // ---- sound
    const length = master.count / fps;
    const base = /^https?:/i.test(o.target) ? null : path.dirname(pageAt(o.target).file);
    const near = (file) => (file && base ? path.resolve(base, file) : null);
    const bed = o.sound ? path.resolve(o.sound) : near(scene.sound);
    const times = o.times ?? 1;
    const cues = Array.from({ length: times }, (_, turn) => scene.cues.filter((cue) => cue.at >= from && cue.at < until).map((cue) => ({ ...cue, file: near(cue.file), at: cue.at - from + turn * length }))).flat();
    let sound = null;
    if (bed || (o.clicks && cues.length) || cues.some((cue) => cue.file)) {
      const target = path.join(temp, `sound-${shape.name}.wav`);
      sound = { file: target, ...(await mixSound({ bed, cues, clicks: o.clicks, seconds: length * times, target })) };
    }
    const silent = scene.cues.filter((cue) => !cue.file && cue.at >= from && cue.at < until);
    if (silent.length) notes.add(`Cues that still have no sound: ${silent.map((cue) => `${cue.name} at ${cue.at.toFixed(2)} s`).join(', ')}.`);

    // ---- films
    const played = times > 1 ? repeated(master, times) : master;
    for (const format of o.formats.filter((name) => name !== 'still')) {
      const file = path.join(folder, `${called}${format === 'frames' ? '-frames' : FORMATS[format].ending}`);
      if (format === 'frames') {
        const other = fs.existsSync(file) && fs.readdirSync(file).find((item) => !/^\d{5}\.png$/.test(item));
        if (other) throw new UserError(`${show(file)} holds other things (${other}). Choose another --name.`);
        fs.rmSync(file, { recursive: true, force: true });
        fs.cpSync(master.folder, file, { recursive: true });
        console.log(`${show(file)}${path.sep}  ${master.count} PNG files, ${pixels.width}x${pixels.height}, ${fps} fps`);
        continue;
      }
      const frames = format === 'gif' ? await framesAt(o['gif-fps'] ?? (fps >= 25 ? 25 : [20, 10, 5].find((rate) => rate <= fps) ?? 5)) : FORMATS[format].small ? master : played;
      const { problems: wrong } = await encode(format, { frames, file, transparent: o.transparent, repeat: loop, widest: o.small ?? 800, sound: sound?.file });
      problems.push(...wrong.map((text) => `${show(file)}: ${text}`));
      if (o.transparent && FORMATS[format].alpha === 'hard') notes.add('A gif knows no half transparency: soft edges, shadows and glows are cut off hard. webp and apng keep them.');
      if (wrong.unseen) notes.add(`This ffmpeg cannot read the transparency of ${format} back. Open the file in Safari on a coloured page and look.`);
      console.log(`${show(file)}  ${wrong.size.join('x')}, ${+frames.fps.toFixed(3)} fps, ${frames.count} frames, ${(frames.count / frames.fps).toFixed(2)} s, ${weight(file)}${FORMATS[format].small ? (loop ? ', repeats for ever' : ', plays once') : sound ? `, sound at ${sound.loudness.toFixed(1)} LUFS, peak ${sound.peak.toFixed(1)} dB` : ', no sound'}${wrong.change === undefined ? '' : `; the last ${frames.count - frames.rest} frames: largest change ${wrong.change} of 255`}`);
    }

    // ---- pictures to judge it by. Of a list only the first film gets them, the others move in the same way.
    // Of a part, all times are those of the whole scene, so that they mean the same as in its code.
    if (sheetsToo) {
      const beats = beatsIn(scene.beats, from, until);
      const sections = sectionsOf({ change, still, fps, beats, zero: from });
      const sheets = await lookSheets(browser, { source, sections, change, beats, folder: look, name: called, ...pixels, area, clear: o.transparent, every: o.every, zero: from });
      sheets.push(await timingSheet(browser, { folder: look, name: called, seconds: length, fps, loop, beats, moves: scene.moves, cues: scene.cues.filter((cue) => cue.at >= from && cue.at < until), change, sound: sound && await soundShape(sound.file, length), zero: from }));
      if (o.transparent) {
        const made = ['mov', 'webm'].find((format) => o.formats.includes(format)); // these two can be read back with their transparency
        const film = made ? { ...source, args: [...(made === 'webm' ? ['-c:v', 'libvpx-vp9'] : []), '-i', path.join(folder, `${called}${FORMATS[made].ending}`)] } : source;
        const { sheet, lost } = await groundsSheet(browser, { image: path.join(master.folder, frameName(moment)), film, at: change.indexOf(Math.max(...change)), zero: from, folder: look, name: called });
        sheets.push(sheet);
        for (const [ground, share] of lost) if (share > 0.4) notes.add(`On ${ground} ${Math.round(share * 100)} % of the picture can hardly be seen: look at ${show(path.join(look, sheet))}. A logo needs its version for such a ground. A panel behind words may disappear like this.`);
      }
      console.log(`Look at ${sheets.map((sheet) => show(path.join(look, sheet))).join(', ')}`);
    }
    for (const { folder: used } of [...sets.values(), played]) fs.rmSync(used, { recursive: true, force: true });
  }
  return { problems, notes, best };
}

await runMain(async () => {
  const o = read();
  if (!o) return 0;
  tools(); // says at once when ffmpeg is missing
  const left = o.formats.map((format) => ({ format, why: cannot(format, o.transparent) })).filter(({ why }) => why); // and what it cannot write
  o.formats = o.formats.filter((format) => !left.some((item) => item.format === format));
  if (!o.formats.length) throw new UserError(left[0].why);
  const folder = path.resolve(o.out ?? 'motion');
  const look = path.join(folder, 'look');
  const name = o.name ? fit(o.name) : nameOf(o.target);
  const versions = o.list ? readList(o.list).map((item) => ({ ...item, name: `${name}-${item.name}` })) : [{ name, values: {} }];
  const server = await serve(o.target);
  const browser = await launch({ browser: o.browser });
  readWith(browser);
  const said = { notes: new Map(), problems: new Map(left.map(({ format, why }) => [`${format} was left out. ${why}`, new Set(versions.map((version) => version.name))])) }; // text → the versions it is true for
  const best = [];
  try {
    for (const [i, version] of versions.entries()) {
      const url = new URL(server.url);
      for (const [key, value] of Object.entries(version.values)) url.searchParams.set(key, value);
      const done = await render(browser, { o, url: url.href, name: version.name, folder, look, sheetsToo: i === 0 });
      best.push(...done.best);
      for (const kind of ['notes', 'problems']) for (const text of done[kind]) said[kind].set(text, new Set([...(said[kind].get(text) ?? []), version.name]));
    }
    if (o.list && best.length) {
      const sheets = await everyVersion(browser, best, { folder: look, name, clear: o.transparent });
      console.log(`Look at ${sheets.map((sheet) => show(path.join(look, sheet))).join(', ')}: every version. Read every word, and look for the ones that do not fit.`);
    }
    // What is true for some versions only says for which.
    const line = ([text, names]) => (names.size === versions.length || text.includes([...names][0]) ? text : `${[...names].slice(0, 4).join(', ')}${names.size > 4 ? ` and ${names.size - 4} more` : ''}: ${text}`);
    for (const item of said.notes) console.log(`Note: ${line(item)}`);
    for (const item of said.problems) console.log(`Must be fixed: ${line(item)}`);
    if (!said.problems.size && !o.board && o.formats.some((name) => name !== 'still')) console.log('Checked: every file has all its frames, the right length and size, and shows what the page shows.');
    return said.problems.size ? 1 : 0;
  } finally {
    await browser.close();
    server.close();
  }
});

/** One picture of each version, on a sheet for each shape. Of transparent ones only the part where something is, so that names can be read. */
async function everyVersion(browser, best, { folder, name, clear }) {
  const [w, h] = [320, 180];
  const shapes = [...new Set(best.map(({ shape }) => shape))];
  const sheets = [];
  for (const shape of shapes) {
    const list = best.filter((item) => item.shape === shape);
    let crop = null;
    if (clear) {
      const box = [w, h, 0, 0]; // what all versions of this shape need
      for (const { image } of list) {
        const { stdout } = await ffmpeg(['-v', 'error', '-i', image, '-vf', `format=rgba,alphaextract,scale=${w}:${h}:flags=area,format=gray`, '-f', 'rawvideo', '-']);
        stdout.forEach((value, i) => { if (value > 4) { const [x, y] = [i % w, Math.floor(i / w)]; box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x + 1); box[3] = Math.max(box[3], y + 1); } });
      }
      if (box[2] > box[0]) crop = `crop=iw*${(box[2] - box[0]) / w}:ih*${(box[3] - box[1]) / h}:iw*${box[0] / w}:ih*${box[1] / h}`;
    }
    const cells = [];
    for (const { image, text } of list) {
      const cut = image.replace(/\.png$/, '-cut.png');
      if (crop) await ffmpeg(['-v', 'error', '-y', '-i', image, '-vf', crop, '-frames:v', '1', '-update', '1', cut]);
      cells.push({ image: crop ? cut : image, text });
    }
    const { width, height } = pngSize(cells[0].image);
    const columns = width >= height * 1.2 ? 3 : width >= height * 0.9 ? 4 : 6;
    sheets.push(...await sheetsInto(browser, { folder, name: `${name}-all${shapes.length > 1 ? `-${shape}` : ''}`, title: `${name} · all ${list.length} versions`, columns, rows: width > height * 2.5 ? 14 : 5, clear, cells }));
  }
  return sheets;
}

/** True when at least one of a few frames has pixels one can see through. */
async function seesThrough({ folder, count }) {
  for (const i of new Set([0, count >> 1, count - 1])) {
    const { stdout } = await ffmpeg(['-v', 'error', '-i', path.join(folder, frameName(i)), '-vf', 'format=rgba,alphaextract,scale=64:64:flags=area,format=gray', '-f', 'rawvideo', '-']);
    if (stdout.some((value) => value < 250)) return true;
  }
  return false;
}

/** The same frames several times, as links, so that a loop can be played n times in one file. */
function repeated(frames, times) {
  const folder = `${frames.folder}-times`;
  fs.mkdirSync(folder);
  for (let i = 0; i < frames.count * times; i += 1) {
    const [from, to] = [path.join(frames.folder, frameName(i % frames.count)), path.join(folder, frameName(i))];
    try { fs.linkSync(from, to); } catch { fs.copyFileSync(from, to); }
  }
  return { ...frames, folder, count: frames.count * times, rest: null, small: undefined };
}
