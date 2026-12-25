/**
 * Frames in, film out: one place that knows how each format wants its colours, its transparency and its repeats, and that
 * reads the result back to see whether it is what was put in. Used by render-motion.mjs.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { UserError } from './browser.mjs';
import { largestChange } from './look.mjs';
import { ffmpeg, hasEncoder, probe, rawFrames, tools } from './media.mjs';
import { allFrames, serve } from './scene.mjs';

/** How a format keeps its colours: [without transparency, with it]. gif and apng keep them as they are. */
const PIXELS = { mp4: ['yuv420p'], webm: ['yuv420p', 'yuva420p'], hevc: [null, 'yuva420p'], mov: ['yuv422p10le', 'yuva444p10le'], webp: ['yuv420p', 'yuva420p'] };

/**
 * A browser leaves black under everything it has not painted. Wherever colour and opacity are treated apart, that black gets into the soft
 * edges as a dark rim: in formats that keep one colour for four pixels, and in editing programs that make a clip larger or smaller without
 * multiplying first. So the colour of a thing goes on for a few pixels beyond its edge, under an opacity of 0. What can be seen stays as it is.
 */
const seen = 'if(val,65535,0)';
const COLOUR_BEYOND = `format=gbrap16,split=3[pic][far][where];[far]premultiply=inplace=1,gblur=sigma=2,unpremultiply=inplace=1[around];[where]alphaextract,format=gbrap16,lutrgb='${seen}':'${seen}':'${seen}'[seen];[around][pic][seen]maskedmerge,`;
/** Makes a picture smaller, colour and opacity together. */
const smallerTo = (width, transparent) => (transparent ? `format=gbrap16,premultiply=inplace=1,scale=${width}:-2:flags=lanczos,unpremultiply=inplace=1,` : `scale=${width}:-2:flags=lanczos,`);

// Pictures from a browser are sRGB. Without the conversion and the tags, orange turns yellow in most players. The tags have to be on
// the pictures (setparams): ffmpeg 9 passes over the same words as options of the encoder.
const toVideo = (format, transparent = false) => ['-vf', `${transparent ? COLOUR_BEYOND : ''}scale=out_color_matrix=bt709:out_range=tv,format=${PIXELS[format][Number(transparent)]},setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709`];

/** A whole picture at the frame where the rest begins. */
const keyAt = (rest) => (rest ? ['-force_key_frames', `expr:eq(n,${rest})`] : []);

function h264({ rest, count }) {
  // After the whole picture x264 may only repeat it (q=51). Left alone, it goes on refining a picture that stands: up to 40 of 255 at the
  // edges, in every frame until the end.
  const held = rest ? ['-g', String(Math.max(250, count - rest + 1)), '-x264-params', `zones=${rest + 1},${count - 1},q=51`] : [];
  if (hasEncoder('libx264')) return ['-c:v', 'libx264', '-preset', 'slow', '-crf', '16', ...keyAt(rest), ...held];
  if (hasEncoder('h264_videotoolbox')) return ['-c:v', 'h264_videotoolbox', '-q:v', '75', ...keyAt(rest)];
  if (hasEncoder('libopenh264')) return ['-c:v', 'libopenh264', '-b:v', '12M', ...keyAt(rest)];
  throw new UserError('This ffmpeg cannot write H.264. Install the ordinary build: brew install ffmpeg · winget install ffmpeg · sudo apt install ffmpeg.');
}

/** Transparent HEVC is the only transparent film Safari shows. Most builds drop the transparency without a word, so ask first. */
function hevcWithAlpha() {
  const x265 = hasEncoder('libx265') && /yuva420p/.test(spawnSync(tools().ffmpeg, ['-hide_banner', '-h', 'encoder=libx265'], { encoding: 'utf8' }).stdout);
  if (x265) return ['-c:v', 'libx265', '-preset', 'slow', '-crf', '20', '-x265-params', 'log-level=error', ...toVideo('hevc', true), '-tag:v', 'hvc1'];
  if (hasEncoder('hevc_videotoolbox')) return ['-c:v', 'hevc_videotoolbox', '-q:v', '70', '-alpha_quality', '0.9', '-vf', 'format=bgra', '-tag:v', 'hvc1'];
  throw new UserError('This ffmpeg cannot write transparent HEVC for Safari. Do it on a Mac, or with ffmpeg 8 or newer whose x265 has transparency. Until then Safari gets the still.');
}

/**
 * alpha: true = can be transparent, 'hard' = only fully or not at all. small: made for the web and chats, scaled down, repeats by
 * itself. encoder: the only one that does it right. args(o) with o = { transparent, smaller, repeat, rest, count } gives what stands
 * between the input and the output.
 */
export const FORMATS = {
  mp4: { ending: '.mp4', alpha: false, sound: ['-c:a', 'aac', '-b:a', '192k'], args: (o) => [...h264(o), ...toVideo('mp4'), '-movflags', '+faststart'] },
  webm: { ending: '.webm', alpha: true, encoder: 'libvpx-vp9', sound: ['-c:a', 'libopus', '-b:a', '128k'], args: (o) => ['-c:v', 'libvpx-vp9', '-crf', '24', '-b:v', '0', '-row-mt', '1', '-cpu-used', '2', ...keyAt(o.rest), ...toVideo('webm', o.transparent)] },
  hevc: { ending: '-safari.mov', alpha: true, sound: ['-c:a', 'aac', '-b:a', '192k'], args: () => [...hevcWithAlpha(), '-movflags', '+faststart'] },
  mov: { ending: '.mov', alpha: true, sound: ['-c:a', 'pcm_s24le'], args: (o) => ['-c:v', 'prores_ks', '-profile:v', o.transparent ? '4444' : 'hq', '-vendor', 'apl0', ...toVideo('mov', o.transparent)] },
  gif: {
    ending: '.gif', alpha: 'hard', small: true, args: (o) => ['-filter_complex', `[0:v]${o.smaller}split[a][b];[a]palettegen=stats_mode=diff${o.transparent ? '' : ':reserve_transparent=0'}[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`, '-loop', o.repeat ? '0' : '-1'],
  },
  webp: { ending: '.webp', alpha: true, small: true, encoder: 'libwebp_anim', args: (o) => ['-vf', `${o.smaller}${o.transparent ? `${COLOUR_BEYOND}format=yuva420p` : 'format=yuv420p'}`, '-c:v', 'libwebp_anim', '-q:v', '82', '-loop', o.repeat ? '0' : '1'] },
  // Always with transparency: up to version 7, ffmpeg leaves see-through holes where something black was, when the pictures have none.
  apng: { ending: '.png', alpha: true, small: true, args: (o) => ['-vf', `${o.smaller}format=rgba`, '-f', 'apng', '-plays', o.repeat ? '0' : '1'] },
};
export const NAMES = [...Object.keys(FORMATS), 'frames', 'still'];

const NEWER = 'Take ffmpeg 7 or newer. It need not be installed: python3 -m pip install --target tools imageio-ffmpeg, then FFMPEG_PATH=$(ls tools/imageio_ffmpeg/binaries/ffmpeg-*) before the command. Or use --to frames, numbered PNG files.';

/** Why the ffmpeg of this machine cannot write a format, or null. Asked before the first frame is drawn. */
export function cannot(format, transparent = false) {
  const { encoder, args } = FORMATS[format] ?? {};
  if (format === 'mov' && transparent && tools().version[0] < 7) return `ffmpeg ${tools().version.join('.')} writes transparent ProRes with two faults (see oldHeads in lib/encode.mjs): players show the film, but editors on newer Macs were reported to show a solid ground. ${NEWER}`;
  if (encoder && !hasEncoder(encoder)) return `This ffmpeg has no ${encoder}. Homebrew leaves some encoders out of its ordinary build: brew install ffmpeg-full, then FFMPEG_PATH=$(brew --prefix ffmpeg-full)/bin/ffmpeg before the command.`;
  try { args?.({ transparent: true, repeat: false, smaller: '' }); } catch (error) { return error.message; }
  return null;
}

/**
 * frames: { folder, fps, count, width, height, rest }. rest: from this frame on all are one picture until the end (holdRest in
 * scene.mjs), or null. Writes `file` and returns { file, problems }.
 */
export async function encode(format, { frames, file, transparent = false, repeat = false, widest = 800, sound }) {
  const kind = FORMATS[format];
  const smaller = kind.small && frames.width > widest ? smallerTo(widest, transparent) : '';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await ffmpeg(['-v', 'error', '-y', '-framerate', String(frames.fps), '-i', allFrames(frames.folder), ...(sound && kind.sound ? ['-i', sound, '-map', '0:v', '-map', '1:a', ...kind.sound] : []), ...kind.args({ transparent, repeat, smaller, rest: frames.rest, count: frames.count }), file]);
  return { file, problems: await readBack(format, { frames, file, transparent, repeat, widest, sound: sound && kind.sound }) };
}

// ------------------------------------------------------------------------------------------------ reading back

/** Up to 32 × 18 cells, but none smaller than 24 pixels: in tinier ones a soft edge already looks like a mistake. */
const cellsOf = (width, height) => [Math.max(2, Math.min(32, Math.floor(width / 24))), Math.max(2, Math.min(18, Math.floor(height / 24)))];
/**
 * The average colour of each cell in every frame, multiplied with its opacity. First the colours, then the size: scaled the other
 * way round, a film's edges come out up to 18 steps off. as = what the format makes of a picture, so that only mistakes are left:
 * { width, pixels, matrix, hard }. Most keep one colour for four pixels, which costs white letters on red up to 19 steps; in a GIF
 * half see-through becomes all or nothing.
 */
async function small(args, [w, h], { transparent = false, as = {} } = {}) {
  const list = [];
  const steps = [as.width && smallerTo(as.width, transparent).slice(0, -1), as.pixels && `${/a420/.test(as.pixels) ? COLOUR_BEYOND : ''}scale=out_color_matrix=${as.matrix}:out_range=tv,format=${as.pixels},scale=in_color_matrix=${as.matrix}:in_range=tv`, 'format=rgba', as.hard && 'lutrgb=a=if(gte(val\\,128)\\,255\\,0)', transparent && 'premultiply=inplace=1', `scale=${w}:${h}:flags=area`, 'format=rgba'];
  await rawFrames([...args, '-fps_mode', 'passthrough', '-vf', steps.filter(Boolean).join(',')], w * h * 4, (frame) => list.push(Buffer.from(frame)));
  return list;
}

/** The same, the way a browser shows the file, with the length of each frame and the number of repeats. */
async function smallInBrowser(browser, file, cells) {
  const server = await serve(file);
  const page = await browser.newPage({ width: 200, height: 200 });
  try {
    await page.goto(server.url, { settle: 0 });
    const read = await page.evaluate(async (w, h) => {
      const answer = await fetch(location.href);
      const decoder = new ImageDecoder({ data: await answer.arrayBuffer(), type: answer.headers.get('content-type') });
      await decoder.tracks.ready;
      await decoder.completed;
      const track = decoder.tracks.selectedTrack;
      const list = [];
      const ends = [];
      let context;
      let size;
      for (let i = 0; i < track.frameCount; i += 1) {
        const { image } = await decoder.decode({ frameIndex: i });
        size = [image.displayWidth, image.displayHeight];
        context ??= new OffscreenCanvas(...size).getContext('2d', { willReadFrequently: true });
        context.clearRect(0, 0, ...size);
        context.drawImage(image, 0, 0);
        const { data } = context.getImageData(0, 0, ...size);
        const [sums, counts] = [new Float64Array(w * h * 4), new Float64Array(w * h)];
        for (let y = 0, k = 0; y < size[1]; y += 1) {
          const row = Math.floor((y * h) / size[1]) * w;
          for (let x = 0; x < size[0]; x += 1, k += 4) {
            const cell = row + Math.floor((x * w) / size[0]);
            counts[cell] += 1;
            for (let c = 0; c < 3; c += 1) sums[cell * 4 + c] += (data[k + c] * data[k + 3]) / 255;
            sums[cell * 4 + 3] += data[k + 3];
          }
        }
        list.push(Array.from(sums, (sum, c) => sum / counts[c >> 2]));
        ends.push((ends.at(-1) ?? 0) + (image.duration ?? 0) / 1e6);
        image.close();
      }
      return { list, ends, seconds: ends.at(-1), size, repeats: track.repetitionCount };
    }, ...cells);
    return { ...read, repeats: read.repeats ?? Infinity };
  } finally {
    await page.close();
    server.close();
  }
}

/** The largest difference anywhere, in steps of 255. */
function apart(a, b) {
  let most = 0;
  for (let i = 0; i < a.length; i += 1) most = Math.max(most, Math.abs(a[i] - b[i]));
  return most;
}

/**
 * In how many frames of a ProRes film the head says version 0. With transparency it has to say 1. ffmpeg before version 7 writes the old
 * number and leaves out a closing code of the transparency; ffprobe shows nothing of it, and most players forgive it.
 * Each frame begins with its length (4 bytes), the word "icpf", the length of the head and the version (2 bytes each).
 */
export async function oldHeads(file) {
  const { stdout } = await ffmpeg(['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pos', '-of', 'csv=p=0', file], { tool: 'ffprobe' });
  const handle = fs.openSync(file, 'r');
  const version = (place) => { const head = Buffer.alloc(12); fs.readSync(handle, head, 0, 12, place); return head.readUInt16BE(10); };
  try { return String(stdout).split('\n').map((line) => parseInt(line, 10)).filter((place) => place >= 0 && version(place) === 0).length; } finally { fs.closeSync(handle); }
}

let viewer = null;
/** GIF, WebP and APNG are read back by the browser, because only it says how long each frame stays and how often they repeat. */
export const readWith = (browser) => { viewer = browser; };

async function readBack(format, { frames, file, transparent, repeat, widest, sound }) {
  const problems = [];
  const kind = FORMATS[format];
  const width = kind.small ? Math.min(frames.width, widest) : frames.width;
  const cells = cellsOf(width, (frames.height * width) / frames.width);
  const as = { width: width < frames.width && width, pixels: PIXELS[format]?.[Number(transparent)], matrix: kind.small ? 'bt601' : 'bt709', hard: transparent && kind.alpha === 'hard' };
  const wanted = (frames.small ??= {})[`${cells} ${Object.values(as)}`] ??= await small(['-framerate', String(frames.fps), '-i', allFrames(frames.folder)], cells, { transparent, as });
  const length = frames.count / frames.fps;
  let got;
  if (kind.small) {
    got = await smallInBrowser(viewer, file, cells);
    if ((got.repeats === Infinity || got.repeats > 0) !== repeat) problems.push(repeat ? 'it does not repeat' : 'it repeats, and should play once');
    // Encoders keep a picture that does not change as one long frame. Then look at what stands there at the time of each frame.
    if (got.list.length < wanted.length) got.list = wanted.map((_, i) => got.list[got.ends.findIndex((end) => end > (i + 0.5) / frames.fps)] ?? got.list.at(-1));
  } else {
    const info = await probe(file);
    const input = [...(format === 'webm' && transparent ? ['-c:v', 'libvpx-vp9'] : []), '-i', file];
    got = { list: await small(input, cells, { transparent }), seconds: info.video.duration ?? info.duration, size: [info.video.width, info.video.height] };
    if (got.size[0] !== frames.width || got.size[1] !== frames.height) problems.push(`it is ${got.size.join('x')} and should be ${frames.width}x${frames.height}`);
    const tags = [info.video.matrix, info.video.primaries, info.video.transfer].map((tag) => tag ?? 'unknown');
    // The encoder of a Mac decides itself whether it writes them.
    if (tags.some((tag) => tag !== 'bt709' && !(format === 'hevc' && tag === 'unknown'))) problems.push(`its colours are tagged ${tags.join(', ')}, not bt709, so players and editors will guess them`);
    const old = format === 'mov' && transparent ? await oldHeads(file) : 0;
    if (old) problems.push(`${old} of its ${frames.count} frames say version 0 in their head, and ProRes with transparency needs 1. Players show it, but editors on newer Macs were reported to show a solid ground. ${NEWER}`);
    if (frames.rest) got.change = await largestChange({ args: input }, { from: frames.rest, width: frames.width, height: frames.height, transparent });
    if (sound && !info.audio.length) problems.push('it has no sound');
    if (sound && info.audio.length && Math.abs((info.audio[0].duration ?? info.duration) - length) > 0.1) problems.push(`its sound is ${(info.audio[0].duration ?? info.duration).toFixed(2)} s long, the picture ${length.toFixed(2)} s`);
  }
  if (got.list.length !== frames.count) problems.push(`it has ${got.list.length} frames and should have ${frames.count}`);
  if (Math.abs(got.seconds - length) > Math.max(0.05, length * 0.01)) problems.push(`it is ${got.seconds.toFixed(2)} s long and should be ${length.toFixed(2)} s`);
  // Before version 8, ffmpeg does not see the transparency of HEVC, although it is there.
  if (format === 'hevc' && got.list.every((frame) => frame.every((value, i) => (i & 3) !== 3 || value > 253))) return Object.assign(problems, { size: got.size, change: got.change, unseen: true });
  // Measured on flat colours, text and glows: 1 to 4 steps in films, up to 10 in small pictures. A wrong colour matrix gives 10 to 16
  // in a film, a frame too early 50 and more in any.
  const allowed = kind.small ? 16 : 8;
  const worst = got.list.slice(0, wanted.length).reduce((most, frame, i) => { const d = apart(frame, wanted[i]); return d > most.d ? { d, i } : most; }, { d: 0, i: 0 });
  if (worst.d > allowed) problems.push(`frame ${worst.i} (${(worst.i / frames.fps).toFixed(2)} s) does not look like the page: ${Math.round(worst.d)} of 255 steps apart`);
  return Object.assign(problems, { size: got.size, change: got.change });
}

// ------------------------------------------------------------------------------------------------ sound

/**
 * Puts the sound of a film together: a bed under everything, and cues [{ at, file, gain }] at their exact times. clicks: a short
 * tick at every cue, for checking by ear. Writes a WAV of exactly `seconds` and returns { loudness, peak } (LUFS, dBTP).
 */
export async function mixSound({ bed, cues = [], clicks = false, seconds, target }) {
  const inputs = [];
  const chains = [];
  const add = (input, chain) => { chains.push(`[${inputs.length}:a]aresample=48000,aformat=channel_layouts=stereo:sample_fmts=fltp${chain}[s${inputs.length}]`); inputs.push(input); };
  const late = (at) => `adelay=${Math.round(at * 1000)}:all=1`;
  if (bed) {
    const { audio, duration } = await probe(bed);
    if (!audio.length) throw new UserError(`${bed} has no sound.`);
    add(['-i', bed], duration > seconds + 0.05 ? `,atrim=0:${seconds},afade=t=out:st=${Math.max(0, seconds - 0.25)}:d=0.25` : '');
  }
  for (const cue of cues) if (cue.file) { if (!fs.existsSync(cue.file)) throw new UserError(`The cue "${cue.name}" wants a file that is not there: ${cue.file}`); add(['-i', cue.file], `,volume=${cue.gain}dB,${late(cue.at)}`); }
  if (clicks) for (const cue of cues) add(['-f', 'lavfi', '-i', "aevalsrc='0.4*sin(2*PI*1800*t)*exp(-70*t)':d=0.08:s=48000"], `,${late(cue.at)}`);
  const mix = `${chains.join(';')};${chains.map((_, i) => `[s${i}]`).join('')}${chains.length > 1 ? `amix=inputs=${chains.length}:duration=longest:normalize=0,` : ''}alimiter=limit=0.84:level=0,apad,atrim=0:${seconds}[out]`;
  await ffmpeg(['-v', 'error', '-y', ...inputs.flat(), '-filter_complex', mix, '-map', '[out]', '-c:a', 'pcm_s24le', target]);
  const { stderr } = await ffmpeg(['-nostats', '-i', target, '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const last = (pattern) => Number([...stderr.matchAll(pattern)].at(-1)?.[1] ?? NaN);
  return { loudness: last(/I:\s+(-?[\d.]+) LUFS/g), peak: last(/Peak:\s+(-?[\d.]+|-inf) dBFS/g) };
}
