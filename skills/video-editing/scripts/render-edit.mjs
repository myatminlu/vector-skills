/**
 * edit.json → a preview to look at, or the finished film. Every frame comes straight from the original files.
 *
 *   node render-edit.mjs edit/edit.json --preview     small and fast; a strip below shows film time and piece number
 *   node render-edit.mjs edit/edit.json --frames      no film: one picture per piece with a grid and its crop, to find focus points
 *   node render-edit.mjs edit/edit.json               the finished film (H.264, AAC, ready for upload)
 *
 * Options
 *   --out film.mp4            default: preview.mp4 or final.mp4 beside edit.json; for clip-1.json clip-1-final.mp4
 *   --size 1080x1920          the same edit in another shape, cropped around the focus points
 *   --for podcast             the loudness of another destination than the one in edit.json
 *   --from 1:20 --to 1:40     only this part of the film (part.mp4)
 *   --sound                   only the sound: final.wav, or .m4a and .mp3 with --out. With --out fixed.mp4 the picture of the
 *                             recording is copied untouched under it, when the film is one whole recording: to repair a sound
 *   --master                  ProRes 422 HQ with uncompressed sound (.mov), for an archive or another program
 *   --captions layer.json     the layer that captions.mjs made, in place of the one in edit.json; --no-captions leaves it out
 *   --quality 18              x264 crf of the finished film: lower is better and larger
 *   --jobs 3                  stretches rendered side by side
 *
 * Writes the film, <name>-cuts.jpg (both sides of every cut), <name>-film.jpg (pictures at equal distances) and
 * <name>-sound.jpg (voices, music, cuts, silence). Finished stretches stay in .cache beside edit.json: after a change only
 * the changed ones are made again, and a render that was stopped goes on where it was. The folder may be deleted at any time.
 * Needs ffmpeg 6 or newer with libx264, and Chrome, Edge or another Chromium for titles, photos and the sheets.
 * It proves frames, length, size and loudness. It cannot see whether a cut feels right or hear whether a voice sounds good:
 * look at the sheets, and name the places a person should listen to.
 */
import fs from 'node:fs';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { UserError, launch } from './lib/browser.mjs';
import { RATE, boxOf, captionPlace, cutsOf, damageIn, digest, numbers, pieceAt, planEdit, readJson, resultOf, run, runsOn, show, windowOf, workFolder, writeHalf } from './lib/edit.mjs';
import { collisions, drawPage, drawSound, drawStill, freeArea, gridded, labelStrip } from './lib/draw.mjs';
import { measure } from './lib/hear.mjs';
import { continued } from './lib/extend.mjs';
import { bandOf, coveredBy, lettersOf, linesHigh } from './lib/frame.mjs';
import { clock, ffmpeg, hasEncoder, inTurns, probe, seconds } from './lib/media.mjs';
import { mixSound, soundNotes } from './lib/mix.mjs';
import { snapshot, stretchGraph, stretches, tablesIn } from './lib/picture.mjs';
import { drawSheets } from './lib/sheet.mjs';

const read = () => {
  try {
    return parseArgs({ allowPositionals: true, options: {
      preview: { type: 'boolean' }, frames: { type: 'boolean' }, out: { type: 'string' }, size: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' },
      sound: { type: 'boolean' }, for: { type: 'string' }, master: { type: 'boolean' }, captions: { type: 'string' }, 'no-captions': { type: 'boolean' }, quality: { type: 'string' }, jobs: { type: 'string' }, help: { type: 'boolean', short: 'h' },
    } });
  } catch (error) { throw new UserError(`${error.message}. See --help.`); }
};
const even = (value) => Math.max(2, Math.round(value / 2) * 2);
/** Name of a file that is still being written: a render that was stopped leaves nothing behind that looks finished. */
const half = (file) => `${file}.${process.pid}.part`;

await run(async () => {
  const { values, positionals } = read();
  if (values.help || !positionals.length) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  if (values.size && !/^\d{2,4}x\d{2,4}$/.test(values.size)) throw new UserError(`--size ${values.size}: write it like 1080x1920.`);
  numbers(values, { quality: [0, 51, 18], jobs: [1, 64, 3] });
  const film = await planEdit(positionals[0], { ...(values.size ? { size: values.size } : {}), ...(values.for ? { for: values.for, loudness: undefined, peak: undefined } : {}) });
  const { targets } = JSON.parse(fs.readFileSync(new URL('../assets/targets.json', import.meta.url), 'utf8'));
  if (film.target && !targets[film.target]) throw new UserError(`${values.for ? '--for' : 'output.for is'} "${film.target}". Known: ${Object.keys(targets).join(', ')}.`);
  const target = targets[film.target ?? 'youtube'];
  const { preview = false, master = false } = values;
  const part = values.from !== undefined || values.to !== undefined;
  const [from, to] = [film.count(seconds(values.from ?? '0')), Math.min(film.frames, values.to ? film.count(seconds(values.to)) : film.frames)];
  if (to <= from) throw new UserError(`--from ${values.from} to ${values.to ?? 'the end'}: the film is ${clock(film.duration, true)} long.`);
  if (values.sound && (part || preview || master || values.frames)) throw new UserError('--sound makes the sound of the whole film. It goes with --for and --out only.');
  const out = path.resolve(values.out ?? path.join(film.folder, resultOf(film, `${part ? 'part' : preview ? 'preview' : 'final'}.${values.sound ? 'wav' : master ? 'mov' : 'mp4'}`)));
  const sources = new Map([...film.pieces, ...film.over, ...film.sounds].flatMap((item) => [item.media, item.heard?.media]).filter(Boolean).map((media) => [media.file, media]));
  if (sources.has(out)) throw new UserError(`${show(out)} is one of the recordings. Choose another --out.`);
  if (fs.existsSync(out) && fs.statSync(out).isDirectory()) throw new UserError(`--out ${values.out} is a folder. Name the film too, for example ${path.join(values.out, `film.${master ? 'mov' : 'mp4'}`)}.`);
  if (!values.sound && !values.frames && path.extname(out).toLowerCase() !== (master ? '.mov' : '.mp4')) throw new UserError(`--out ${values.out}: ${master ? 'the master is written as .mov' : 'the film is written as .mp4, and with --master as .mov'}.`);
  if (!values.frames && !values.sound && !hasEncoder(master ? 'prores_ks' : 'libx264')) throw new UserError(`This ffmpeg has no ${master ? 'prores_ks' : 'libx264'} encoder. Install the ordinary build (macOS: brew install ffmpeg · Windows: winget install ffmpeg · Debian or Ubuntu: sudo apt install ffmpeg).`);
  const cache = path.join(film.folder, '.cache');
  fs.mkdirSync(cache, { recursive: true });
  const drawn = !values.sound && [...film.pieces, ...film.over].some((item) => item.kind === 'still' || item.kind === 'html');
  // Without a browser a film of recordings alone can still be made; only the sheets are missing then.
  const browser = await launch().catch((error) => { if (drawn || preview || values.frames) throw error; console.log(`No sheets: ${error.message}`); return null; });
  const notes = [...film.warnings];
  const app = coveredBy(film.width, film.height, film.target);
  try {
    if (values.frames) return void (await focusSheets(film, browser, path.dirname(out), app));
    console.log(`${film.title}: ${cutsOf(film)} cuts, ${clock(film.duration, true)}, ${film.width} × ${film.height}, ${film.fps.value.toFixed(3).replace(/\.?0+$/, '')} frames a second`);

    // Transport streams cannot be entered at an exact picture; the same data in another box can.
    const boxed = new Map();
    for (const media of sources.values()) if (!media.seekable) {
      const copy = path.join(cache, `box-${digest(media.file, media.stamp)}.mkv`);
      if (!fs.existsSync(copy)) { await writeHalf(['-v', 'error', '-y', '-fflags', '+genpts', '-i', media.file, '-map', '0:V?', '-map', '0:a?', '-c', 'copy', '-f', 'matroska'], half(copy)); fs.renameSync(half(copy), copy); }
      boxed.set(media.file, copy);
    }
    const workable = (media) => boxed.get(media.file) ?? media.file;
    const wanted = { cache, workable, loudness: film.loudness ?? target.loudness, peak: film.peak ?? target.peak };
    if (values.sound) return await soundAlone(film, browser, out, wanted);

    // Drawn once at the size of the film, so that preview and film show the same title.
    await inTurns([...film.pieces, ...film.over].filter((item) => ['still', 'html'].includes(item.kind)).map((item) => async () => {
      const [w, h] = boxOf(item, film.width, film.height);
      const key = item.kind === 'still' ? digest('still 1', item.media.file, item.media.stamp) : digest('page 2', item.html, neighbours(item.html), item.words, w, h, item.frames, film.fps.num, film.fps.den, film.over.includes(item), item.box ? null : app);
      const target2 = path.join(cache, `${item.kind}-${key}`);
      const note = `${target2}.json`;
      if (!fs.existsSync(note)) {
        const done = item.kind === 'still' ? await drawStill(browser, item.media.file, `${target2}.png`) : await drawPage(browser, { html: item.html, words: item.words, width: w, height: h, frames: item.frames, rate: film.fps.value, folder: target2, onTop: film.over.includes(item), covered: item.box ? null : app });
        fs.writeFileSync(note, JSON.stringify(done));
      }
      item.art = { ...JSON.parse(fs.readFileSync(note, 'utf8')), key, file: `${target2}.png`, folder: target2 };
      for (const text of item.art.notes ?? []) notes.push(`${item.id ? `piece ${item.id}` : item.place}: ${text}`);
    }), 2);

    const table = tablesIn(cache);
    await inTurns([...film.pieces, ...film.over].map((item) => async () => {
      item.plate = await continued(film, item, { folder: cache, workable, table });
      for (const text of item.plate?.notes ?? []) notes.push(`${item.id ? `piece ${item.id}` : item.place}: ${text}`);
    }), 2);

    const captions = values['no-captions'] ? null : readCaptions(film, values.captions ? path.resolve(values.captions) : film.captions, preview, notes);
    const apart = app ? 'above one head there is room for only one of them. Show the title where nobody speaks (on the closing card), or make the captions with --place bottom' : 'move the title up, or the captions (captions.mjs --bottom, or --place top)';
    if (captions) for (const { place, time } of await collisions(film, captions)) notes.push(`${place} and the captions lie on top of each other at ${clock(time, true).slice(0, -2)}: ${apart}`);
    const small = preview ? Math.min(1, 640 / Math.max(film.width, film.height)) : 1;
    const [width, height] = [even(film.width * small), even(film.height * small)];
    const strip = preview ? 26 : 0;
    const label = strip ? await labelStrip(browser, film, width, strip, path.join(cache, 'strip')) : null;
    const codec = master ? ['-c:v', 'prores_ks', '-profile:v', '3', '-vendor', 'apl0', '-pix_fmt', 'yuv422p10le']
      : ['-c:v', 'libx264', '-preset', preview ? 'veryfast' : 'medium', '-crf', preview ? '26' : String(values.quality ?? 18), '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-bf', '2', '-g', String(Math.max(1, Math.round(film.fps.value / 2))), '-flags', '+cgop', '-x264-params', 'stitchable=1'];
    const ending = master ? 'mov' : 'mp4';
    const cores = availableParallelism();
    const jobs = values.jobs ?? (preview ? cores : Math.max(1, Math.ceil(cores / 2)));

    const list = stretches(film, from, to);
    let [done, made, last] = [0, 0, Date.now()];
    const started = Date.now();
    const picture = inTurns(list.map((stretch) => async () => {
      const { args, count, stamp } = stretchGraph(film, stretch, { width, height, draw: master ? 'yuv422p10le' : 'yuv420p', workable, table, captions, strip });
      const words = strip ? film.pieces.filter((piece) => piece.start < stretch.to && piece.start + piece.frames > stretch.from).map((piece) => [piece.id, piece.says, piece.note, piece.from, piece.start, piece.media?.name]) : 0;
      const file = path.join(cache, `cut-${digest('picture 1', args, codec, stamp, words)}.${ending}`);
      if (fs.existsSync(file)) fs.utimesSync(file, new Date(), new Date());
      else {
        async function* strips() { for (let frame = stretch.from; frame < stretch.to; frame += 1) yield label(frame); }
        const { stdout, stderr } = await writeHalf(['-v', 'error', '-y', ...args, ...codec, '-an', '-video_track_timescale', String(film.fps.num), '-progress', '-', '-nostats', '-f', ending], half(file), strip ? { input: strips() } : {});
        const frames = Number(String(stdout).match(/frame=\s*(\d+)(?![\s\S]*frame=)/)?.[1]);
        if (frames !== count) throw new UserError(`The stretch ${clock(film.time(stretch.from), true)}–${clock(film.time(stretch.to), true)} (piece ${pieceAt(film, stretch.from).id}) came out with ${frames || 0} of ${count} frames. The recording may be damaged there: play it at that place, or cut around it.`);
        // The decoder hides damaged places behind neighbouring pictures and goes on: remembered, so that every render says it.
        const damage = damageIn(stderr);
        if (damage) fs.writeFileSync(`${file}.damaged`, damage);
        fs.renameSync(half(file), file);
        made += 1;
      }
      if (fs.existsSync(`${file}.damaged`)) {
        const place = `between ${clock(film.time(stretch.from), true).slice(0, -2)} and ${clock(film.time(stretch.to), true).slice(0, -2)} (piece ${pieceAt(film, stretch.from).id})`;
        notes.push(fs.readFileSync(`${file}.damaged`, 'utf8') === 'ends' ? `${place} a recording breaks off: it was cut off while it was copied, and its last picture stands still from there on. Get the file again` : `${place} a recording has damaged data: look at that part picture by picture, and get the file again if it shows`);
      }
      done += 1;
      if (Date.now() - last > 15_000) { last = Date.now(); console.log(`  ${done} of ${list.length} stretches, ${Math.round((last - started) / 1000)} s`); }
      return file;
    }), jobs);
    const [files, mix] = await Promise.all([picture, mixSound(film, wanted)]);

    // Join: the pictures are copied, not encoded again. No edit list, because some platforms ignore it; the encoder's own
    // delay of 1024 samples is taken off the beginning of the sound for that reason.
    const names = table(`ffconcat version 1.0\n${files.map((file) => `file '${path.basename(file)}'`).join('\n')}\n`, 'txt');
    const sample = (frame) => Math.round((frame * film.fps.den * RATE) / film.fps.num);
    const sound = `atrim=start_sample=${sample(from) + (master ? 0 : 1024)}:end_sample=${sample(to)},asetpts=N/SR/TB`;
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const unfinished = path.join(path.dirname(out), `.${path.basename(out, `.${ending}`)}-unfinished.${ending}`);
    await writeHalf(['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', names, '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', mix.file, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', sound,
      ...(master ? ['-c:a', 'pcm_s24le'] : ['-c:a', 'aac', '-b:a', preview ? '160k' : '320k', '-ar', String(RATE), '-movflags', '+faststart+negative_cts_offsets', '-use_editlist', '0']),
      '-video_track_timescale', String(film.fps.num), '-metadata', `title=${film.title}`], unfinished);

    // Never trust the exit code: count.
    const result = await probe(unfinished);
    const packets = await countPictures(unfinished);
    const wrong = [
      packets !== to - from && `${packets} frames in place of ${to - from}`,
      (result.video.width !== width || result.video.height !== height + strip) && `${result.video.width} × ${result.video.height} in place of ${width} × ${height + strip}`,
      Math.abs(result.audio[0].duration - film.time(to - from)) > 0.06 && `sound ${result.audio[0].duration.toFixed(2)} s, picture ${film.time(to - from).toFixed(2)} s`,
    ].filter(Boolean);
    if (wrong.length) throw new UserError(`The result does not match the plan: ${wrong.join('; ')}. It stays as ${show(unfinished)}. Delete ${show(cache)} and render again.`);
    const loud = mix.silent || part ? null : await measure(['-i', unfinished]);
    fs.renameSync(unfinished, out);

    console.log(`\nWrote ${show(out)}: ${clock(film.time(to - from), true)}, ${packets} frames, ${width} × ${height}${strip ? ' and the strip' : ''}, ${(result.bytes / 1e6).toFixed(1)} MB (${made} of ${list.length} stretches new)`);
    if (browser) {
      const written = await sheets(film, browser, out, { from, to, strip, captions });
      if (!part) { const target2 = `${out.replace(/\.\w+$/, '')}-sound.jpg`; await drawSound(browser, film, mix, target2); written.push(target2); }
      console.log(`Look at ${written.map(show).join(', ')}`);
    }
    notes.push(...soundNotes(mix));
    for (const { place, name, seconds, loudness: level } of mix.background) if (mix.voice > -60 && seconds > 5 && level > mix.voice - 10) notes.push(`${place} (${name}) is only ${(mix.voice - level).toFixed(0)} LU below the voices over the whole film: ask somebody to listen whether every word is clear, or set below to 18 or more`);
    if (notes.length) console.log(`\nTo decide or correct:\n${[...new Set(notes)].map((note) => `  - ${note}`).join('\n')}`);
    tidy(cache);
    console.log(`\nChecked: ${packets} of ${to - from} frames, sound and picture equally long${loud ? `, ${loud.loudness.toFixed(1)} LUFS (wanted ${mix.target}), true peak ${loud.peak.toFixed(1)} dB` : mix.silent ? ', no sound in the film' : ''}.${preview || part ? '' : ` Next: node deliver-check.mjs ${show(out)} --edit ${show(film.file)}${linesOf(captions)}`}`);
    return loud && missed(loud, mix, preview) ? 1 : 0;
  } finally {
    await browser?.close();
  }
});

/** Pictures in a file, counted and not believed. */
async function countPictures(file) {
  const { stdout } = await ffmpeg(['-v', 'error', '-count_packets', '-select_streams', 'V:0', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', file], { tool: 'ffprobe' });
  return Number(String(stdout).match(/\d+/)?.[0] ?? 0); // a transport stream answers twice
}

/** Says what is wrong with the measured sound, if something is, and what helps. The peaks of a preview do not matter. */
function missed(loud, mix, preview = false) {
  const text = Math.abs(loud.loudness - mix.target) > 1 ? 'The loudness missed its target: see the sound picture for single very loud or very quiet places.'
    : !preview && loud.peak > mix.ceiling + 0.3 ? `Encoding raised the peaks above the limit of ${mix.ceiling} dB. Set "peak": ${(2 * mix.ceiling - loud.peak).toFixed(1)} in output of edit.json and render again; only the sound is made again.` : '';
  if (text) console.log(text);
  return !!text;
}

/** The sound as a file of its own, or under the untouched picture of the recording that it came from. */
async function soundAlone(film, browser, out, wanted) {
  const ending = path.extname(out).toLowerCase();
  const pictured = ['.mp4', '.mov', '.m4v', '.mkv'].includes(ending);
  const coder = pictured ? ['-c:a', 'aac', '-b:a', '320k'] : { '.wav': ['-c:a', 'pcm_s24le'], '.m4a': ['-c:a', 'aac', '-b:a', '256k'], '.mp3': ['-c:a', 'libmp3lame', '-b:a', '192k'] }[ending];
  if (!coder) throw new UserError(`--sound writes .wav, .m4a and .mp3, or .mp4, .mov and .mkv with the picture of the recording. ${path.basename(out)} is none of them.`);
  if (ending === '.mp3' && !hasEncoder('libmp3lame')) throw new UserError('This ffmpeg cannot write MP3. Use --out with .m4a.');
  const [piece] = film.pieces;
  const { media } = piece;
  if (pictured && !(film.pieces.length === 1 && piece.kind === 'film' && piece.speed === 1 && piece.from < 0.05 && film.duration > media.duration - 0.1 && !film.over.length)) {
    throw new UserError('The picture can only be copied when the film is one whole recording with nothing on top. Leave --sound out to render the film, or write a .wav.');
  }
  const mix = await mixSound(film, wanted);
  if (mix.silent) throw new UserError('There is no sound in this film.');
  const unfinished = path.join(path.dirname(out), `.${path.basename(out, ending)}-unfinished${ending}`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await writeHalf(['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', mix.file, ...(pictured ? ['-i', wanted.workable(media), '-map', '1:V:0', '-c:v', 'copy', ...(ending === '.mkv' ? [] : ['-movflags', '+faststart'])] : []),
    // Matroska does not say that AAC begins 1024 samples late, so they are taken off the beginning.
    '-map', '0:a', ...coder, ...(ending === '.mkv' ? ['-af', 'atrim=start_sample=1024,asetpts=N/SR/TB'] : []), '-metadata', `title=${film.title}`], unfinished);
  const result = await probe(unfinished);
  const loud = await measure(['-i', unfinished]);
  const [had, has] = pictured ? [await countPictures(media.file), await countPictures(unfinished)] : [0, 0];
  const length = result.audio[0]?.duration || result.duration; // Matroska knows only one length for the whole file
  if (had !== has || !result.audio.length || Math.abs(length - film.duration) > 0.1) throw new UserError(`The result does not match the recording: ${has} of ${had} pictures, ${clock(length, true)} of ${clock(film.duration, true)} sound. It stays as ${show(unfinished)}.`);
  fs.renameSync(unfinished, out);
  console.log(`\nWrote ${show(out)}: ${clock(film.duration, true)}, ${(result.bytes / 1e6).toFixed(1)} MB${pictured ? `, all ${has} pictures copied as they were` : ''}`);
  if (browser) { const sheet = `${out.replace(/\.\w+$/, '')}-sound.jpg`; await drawSound(browser, film, mix, sheet); console.log(`Look at ${show(sheet)}`); }
  const notes = [...film.warnings.filter((text) => text.startsWith('sounds[')), ...soundNotes(mix)];
  if (notes.length) console.log(`\nTo decide or correct:\n${notes.map((note) => `  - ${note}`).join('\n')}`);
  console.log(`\nChecked: ${loud.loudness.toFixed(1)} LUFS (wanted ${mix.target}), true peak ${loud.peak.toFixed(1)} dB. Next: node deliver-check.mjs ${show(out)}`);
  return missed(loud, mix) ? 1 : 0;
}

/** Size and time of the files next to a page: a changed style sheet or font must draw the title again. */
function neighbours(html) {
  const folder = path.dirname(html);
  return fs.readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isFile() && /\.(html|css|js|svg|png|jpe?g|webp|woff2?|ttf|otf)$/i.test(entry.name)).map((entry) => { const { size, mtimeMs } = fs.statSync(path.join(folder, entry.name)); return [entry.name, size, Math.round(mtimeMs)]; });
}

/** Captions belong to one cut and one shape. On another cut every line would come at the wrong moment. */
function readCaptions(film, file, preview, notes) {
  if (!file) return null;
  if (!fs.existsSync(file)) throw new UserError(`No captions at ${show(file)}. Make them with captions.mjs, or render with --no-captions.`);
  if (!/\.json$/i.test(file)) throw new UserError(`${show(file)}: "captions" names the layer.json that captions.mjs writes, not the lines themselves. Make it: node captions.mjs ${/\.(srt|vtt)$/i.test(file) ? `${show(file)} --edit ` : ''}${show(film.file)}`);
  const layer = readJson(file);
  if (!layer.images) throw new UserError(`${show(file)} is no caption layer. captions.mjs writes one and prints the line for edit.json.`);
  const old = layer.print !== film.print ? 'belong to an earlier cut, or to words that were corrected since' : layer.width !== film.width || layer.height !== film.height ? `are drawn for ${layer.width} × ${layer.height}, the film is ${film.width} × ${film.height}` : null;
  if (old && !preview) throw new UserError(`The captions ${old}. Make them again:\n  ${layer.command}\nor render with --no-captions.`);
  if (old) { notes.push(`the captions ${old} and are left out of this preview; make them again when the cut is final: ${layer.command}`); return null; }
  return { ...layer, folder: path.dirname(file) };
}

/** The .srt that belongs to the layer, as an option for the check. */
function linesOf(captions) {
  const file = captions?.lines && path.join(captions.folder, captions.lines[0]);
  return file && fs.existsSync(file) ? ` --captions ${show(file)}` : '';
}

/** What somebody would look at first: both sides of every cut, and the film at a glance. */
async function sheets(film, browser, file, { from, to, strip, captions }) {
  const base = file.replace(/\.\w+$/, '');
  const folder = workFolder(path.join(film.folder, '.cache'), 'sheet-');
  const tall = film.height > film.width;
  // A little early: ffmpeg gives the first picture that does not lie before the moment. Any later, and it is the next one.
  const at = (frame) => Math.max(0, film.time(frame - from) - 0.001).toFixed(6);
  const crop = `crop=iw:ih-${strip}:0:0,`;
  const cuts = film.pieces.filter((piece) => piece.start > from && piece.start < to && !runsOn(film.pieces[piece.index - 1], piece));
  const written = [];
  try {
    const pairs = await inTurns(cuts.slice(0, 240).map((piece, i) => async () => {
      const { crossfade, black } = piece.join;
      const [a, b] = [piece.start - 1 - (crossfade ?? black)?.before || piece.start - 1, piece.start + ((crossfade ?? black)?.after ?? 0)];
      const image = path.join(folder, `c${i}.jpg`);
      const small = `${crop}scale=${tall ? 180 : 320}:-2`;
      await ffmpeg(['-v', 'error', '-y', '-ss', at(Math.max(from, a)), '-i', file, '-ss', at(Math.min(to - 1, b)), '-i', file, '-filter_complex', `[0:v]${small},setpts=0,pad=iw+6:ih:0:0:color=white[a];[1:v]${small},setpts=0[b];[a][b]hstack`, '-frames:v', '1', '-update', '1', '-q:v', '3', image]);
      const before = film.pieces[piece.index - 1];
      const jump = before.media && before.media.file === piece.media?.file && before.kind === 'film' ? piece.from - (before.from + film.time(before.frames) * before.speed) : null;
      return { image, badge: clock(film.time(piece.start), true).slice(0, -2), text: `${before.id} → ${piece.id}`, note: piece.continues ? 'runs on, only the crop changes' : jump === null ? `${before.media?.name ?? before.kind} → ${piece.media?.name ?? piece.kind}` : `${Math.abs(jump) < 0.05 ? 'the same moment' : jump > 0 ? `${jump.toFixed(1)} s taken out` : `goes back ${(-jump).toFixed(1)} s`}${crossfade ? ', crossfade' : ''}` };
    }), 4);
    const name = path.basename(base);
    if (pairs.length) written.push(...(await drawSheets(browser, { folder: path.dirname(file), name: `${name}-cuts`, title: `${name}: last picture before and first picture after every cut${cuts.length > 240 ? ` (the first 240 of ${cuts.length})` : ''}`, cells: pairs, columns: tall ? 5 : 3, rows: tall ? 5 : 8, width: 1960 })).map((sheet) => path.join(path.dirname(file), sheet)));
    // A part is rendered to look closely at a cut or a movement, so its pictures may lie closer together.
    const every = Math.max(from > 0 || to < film.frames ? 0.1 : 1, film.time(to - from) / 40);
    const shots = Array.from({ length: Math.max(1, Math.floor(film.time(to - from) / every)) }, (_, i) => Math.min(to - 1, from + film.count((i + 0.5) * every)));
    const cells = await inTurns(shots.map((frame, i) => async () => {
      const image = path.join(folder, `f${i}.jpg`);
      await ffmpeg(['-v', 'error', '-y', '-ss', at(frame), '-i', file, '-frames:v', '1', '-update', '1', '-vf', `${crop}scale=${tall ? 260 : 400}:-2`, '-q:v', '3', image]);
      return { image, badge: clock(film.time(frame), true).slice(0, -2), text: `piece ${pieceAt(film, frame).id}` };
    }), 4);
    written.push(...(await drawSheets(browser, { folder: path.dirname(file), name: `${name}-film`, title: `${name}: a picture every ${every.toFixed(1)} s${captions ? '' : ', without captions'}`, cells, columns: tall ? 8 : 5, rows: 8, width: 1960 })).map((sheet) => path.join(path.dirname(file), sheet)));
    return written;
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

/** Every cropped piece as it was recorded, at its beginning and its end: what goes is dark, a grid of tenths tells the places. */
async function focusSheets(film, browser, target, covered) {
  const seen = (item, share) => { const [w, h] = boxOf(item, film.width, film.height); return windowOf(item, w, h, share); };
  const cropped = film.pieces.concat(film.over).filter((item) => item.media?.video && [0, 1].some((share) => { const { width, height, across, down } = seen(item, share); return Math.min(width, height, ...(item.fit === 'extend' ? [across, down] : [])) < 0.98; }));
  if (!cropped.length) { console.log('No piece is cropped: every picture is shown whole.'); return; }
  const folder = workFolder(path.join(film.folder, '.cache'), 'focus-');
  const [high, wide] = [film.height, film.width];
  const whole = covered && cropped.some((item) => !item.box); // a layer in a box has no lines of the app in it
  // Where the captions stand: those of this film, else the two lines that captions.mjs will set.
  const layer = film.captions && fs.existsSync(film.captions) ? readJson(film.captions) : null;
  const lines = linesHigh(2, lettersOf(wide, high));
  const band = layer?.height === high ? { top: layer.top, bottom: layer.top + layer.high } : covered && bandOf(captionPlace(film, lines).place, lines, high, covered);
  const inside = covered ? `<g fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="${wide / 160}"><path d="${freeArea(covered, wide, high)}"/><path stroke-dasharray="18 14" d="M${covered.left * wide} ${band.top}H${(1 - covered.right) * wide}V${band.bottom}H${covered.left * wide}Z"/></g>` : '';
  try {
    const cells = (await inTurns(cropped.slice(0, 80).map((item, n) => async () => {
      const moves = (item.focus[0].join() !== item.focus[1].join() || item.zoom[0] !== item.zoom[1]) && item.fit !== 'extend' && Math.min(seen(item, 1).across, seen(item, 1).down) > 0.99;
      const shares = item.kind === 'film' && (moves || film.time(item.frames) > 2.5) ? [0.04, 0.96] : [0.5];
      return Promise.all(shares.map(async (share, k) => {
        const picture = path.join(folder, `${n}-${k}.jpg`);
        const at = item.from + film.time(item.frames) * share * (item.kind === 'film' ? item.speed : 0);
        await snapshot(item.media, item.kind === 'still' ? 0 : Math.min(at, item.media.duration - 0.1), picture, { width: 900, folder });
        const { width, height } = item.media.video;
        const [w, h] = [900, Math.round((900 * height) / width)];
        const view = seen(item, moves ? share : 0);
        // The frame of the film on the recording. Where it reaches beyond it, the edge is continued.
        const [across, down] = [(view.width / view.across) * w, (view.height / view.down) * h];
        const [x, y] = [view.x * w - view.left * across, view.y * h - view.top * down];
        const room = [Math.max(0, -y), Math.max(0, y + down - h)];
        const kept = item.keep ? `<rect x="${item.keep[0] * w}" y="${item.keep[1] * h}" width="${(item.keep[2] - item.keep[0]) * w}" height="${(item.keep[3] - item.keep[1]) * h}" fill="none" stroke="#ff9500" stroke-width="5"/>` : '';
        const image = path.join(folder, `${n}-${k}.svg`);
        fs.writeFileSync(image, gridded(picture, w, h, `<path fill="#000" fill-opacity=".5" fill-rule="evenodd" d="M0 ${-room[0]}H${w}V${h + room[1]}H0ZM${x} ${y}h${across}v${down}h${-across}Z"/><rect x="${x}" y="${y}" width="${across}" height="${down}" fill="none" stroke="#fff" stroke-width="4"/>${item.box ? '' : `<svg x="${x}" y="${y}" width="${across}" height="${down}" viewBox="0 0 ${wide} ${high}" preserveAspectRatio="none">${inside}</svg>`}${kept}`, room));
        const place = item.keep && !item.byHand ? `keep ${JSON.stringify(item.keep)}, enlarged ${view.size.toFixed(2)} times${item.fit === 'extend' ? `, ${Math.round((1 - view.across * view.down) * 100)} % continued` : ''}` : `focus ${JSON.stringify(moves ? item.focus : item.focus[0])}${moves || item.zoom[0] !== 1 ? ` zoom ${JSON.stringify(moves ? item.zoom : item.zoom[0])}` : ''}${item.aimed ? '' : ' (not set)'}`;
        return { image, badge: item.id ? `piece ${item.id}` : item.place, text: `${item.media.name} ${item.kind === 'still' ? '' : clock(at, true).slice(0, -2)}`, note: place };
      }));
    }), 4)).flat();
    const names = await drawSheets(browser, { folder: target, name: resultOf(film, 'focus'), title: `What stays of every picture at ${film.width} × ${film.height}. Places are [across, down], 0 to 1. Orange: "keep". Grey: the edge is continued${whole ? '. White lines: what the app leaves free; dashed: the captions' : ''}`, cells, columns: 4, rows: 6, width: 1960 });
    console.log(`Look at ${names.map((name) => show(path.join(target, name))).join(', ')}\nThe bright part stays, at the beginning and at the end of a piece. Read off what has to be seen whole (a head with its hair, a tool and what it works on) and write it as "keep": [left, top, right, bottom] into the source, for all of its pieces, or into one piece. Size and place follow from it.`);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

/** Takes away what a stopped render left behind a day ago, and keeps the cache below 8 GB: what was not used for longest goes. */
function tidy(cache) {
  const entries = fs.readdirSync(cache, { withFileTypes: true }).map((entry) => { const file = path.join(cache, entry.name); const { size, mtimeMs } = fs.statSync(file); return { file, name: entry.name, whole: entry.isFile(), size, mtimeMs }; });
  for (const { file, name, mtimeMs } of entries) if (/\.part$|^(parts|sheet|focus)-/.test(name) && Date.now() - mtimeMs > 864e5) fs.rmSync(file, { recursive: true, force: true });
  let total = 0;
  for (const { file, size } of entries.filter((entry) => entry.whole).sort((a, b) => b.mtimeMs - a.mtimeMs)) { total += size; if (total > 8e9) fs.rmSync(file, { force: true }); }
}
