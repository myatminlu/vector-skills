/**
 * Runs the ffmpeg that is installed, and says what is in a video or sound file. Any build will do: nothing here needs
 * the filters that Homebrew's ordinary ffmpeg leaves out (text, subtitles, stabilising).
 *
 * Shared by several skills in this collection. Edit the canonical copy (skills/ui-ux-audit/scripts/lib/media.mjs)
 * and run `python3 scripts/validate-skills.py --sync`.
 *
 *   const { video, audio, duration } = await probe('take.mov');
 *   await ffmpeg(['-i', 'take.mov', '-t', '5', 'out.mp4']);
 *   await grab('take.mov', 12.5, 'still.png');
 */
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { UserError } from './browser.mjs';

let found;
/** { ffmpeg, ffprobe, version: [7, 1] }. FFMPEG_PATH and FFPROBE_PATH win; ffmpeg-full is Homebrew's build with everything in it. */
export function tools() {
  if (found) return found;
  const folders = ['', '/opt/homebrew/bin/', '/usr/local/bin/', '/opt/homebrew/opt/ffmpeg-full/bin/', '/usr/local/opt/ffmpeg-full/bin/'];
  const find = (name, asked) => (asked ? [asked] : folders.map((folder) => folder + name)).find((file) => spawnSync(file, ['-version']).status === 0);
  const ffmpegFile = find('ffmpeg', process.env.FFMPEG_PATH);
  const ffprobeFile = find('ffprobe', process.env.FFPROBE_PATH);
  if (!ffmpegFile || !ffprobeFile) throw new UserError(`${ffmpegFile ? 'ffprobe' : 'ffmpeg'} is not installed. macOS: brew install ffmpeg · Windows: winget install ffmpeg · Debian or Ubuntu: sudo apt install ffmpeg`);
  // Builds from the development branch call themselves N-12345-g0abc: newer than any release.
  const release = spawnSync(ffmpegFile, ['-version'], { encoding: 'utf8' }).stdout.match(/^ffmpeg version n?(\d+)\.(\d+)/);
  found = { ffmpeg: ffmpegFile, ffprobe: ffprobeFile, version: release ? [Number(release[1]), Number(release[2])] : [99, 0] };
  return found;
}

const lists = {};
const listed = (kind, name) => (lists[kind] ??= spawnSync(tools().ffmpeg, ['-hide_banner', `-${kind}`], { encoding: 'utf8' }).stdout).split('\n').some((line) => line.trim().split(/\s+/)[1] === name);
export const hasFilter = (name) => listed('filters', name);
export const hasEncoder = (name) => listed('encoders', name);

/** A script that is stopped takes its ffmpeg along; left alone, it would go on until its film is finished. */
const running = new Set();
process.on('exit', () => { for (const child of running) child.kill('SIGKILL'); });
for (const [signal, number] of [['SIGHUP', 1], ['SIGINT', 2], ['SIGTERM', 15]]) process.on(signal, () => process.exit(128 + number));

/**
 * Runs ffmpeg (or ffprobe) and resolves with { stdout, stderr }; when it fails, its own last words are the message.
 * input: a Buffer, or an (async) iterable of Buffers for `-i -`. onData: gets stdout piece by piece, nothing is kept then.
 * onProgress: gets the seconds of output that are done, about once a second.
 */
export async function ffmpeg(args, { input, onData, onProgress, tool = 'ffmpeg' } = {}) {
  const { version } = tools();
  // Windows takes 32,000 characters on a command line and Linux 128,000 in one argument; an edit with many cuts needs
  // more. The option that reads the graph from a file changed its name in ffmpeg 7.
  const at = args.indexOf('-filter_complex');
  const long = at >= 0 && args[at + 1].length > 24_000 ? path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'skill-graph-')), 'graph.txt') : null;
  if (long) {
    fs.writeFileSync(long, args[at + 1]);
    args = args.with(at, version[0] >= 7 ? '-/filter_complex' : '-filter_complex_script').with(at + 1, long);
  }
  const child = spawn(tools()[tool], tool === 'ffmpeg' ? ['-hide_banner', '-nostdin', ...(onProgress ? ['-stats', '-stats_period', '1'] : []), ...args] : args, { stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
  running.add(child);
  child.on('close', () => running.delete(child));
  const chunks = [];
  let stderr = '';
  child.stdout.on('data', onData ?? ((chunk) => chunks.push(chunk)));
  child.stderr.on('data', (chunk) => {
    stderr = (stderr + chunk).slice(-200_000);
    const [, done] = (onProgress && String(chunk).match(/ time=(\d+:\d+:[\d.]+)/)) || [];
    if (done) onProgress(seconds(done));
  });
  const ended = new Promise((resolve, reject) => { child.on('error', reject); child.on('close', (code, signal) => resolve(code ?? signal)); });
  if (input) {
    let gone = false;
    child.stdin.on('error', () => { gone = true; }); // ffmpeg stopped reading: its exit code says why
    child.on('close', () => { gone = true; child.stdin.emit('drain'); });
    for await (const chunk of Buffer.isBuffer(input) ? [input] : input) {
      if (gone) break;
      if (!child.stdin.write(chunk)) await once(child.stdin, 'drain').catch(() => {});
    }
    child.stdin.end();
  }
  const code = await ended.finally(() => { if (long) fs.rmSync(path.dirname(long), { recursive: true, force: true }); });
  if (typeof code === 'string') throw new UserError(`${tool} was ended by ${code} before it had finished. SIGSEGV is a fault of this build (${tools()[tool]}): try another one. SIGKILL is mostly too little memory.`);
  if (code !== 0) {
    const words = stderr.split(/[\r\n]+/).map((line) => line.trim()).filter((line) => line && !/^(frame=|size=|Conversion failed|Press \[q\]|\s*Metadata)/.test(line));
    throw new UserError(`${tool} failed: ${words.slice(-3).join(' · ').slice(0, 600) || `exit code ${code}`}`);
  }
  return { stdout: Buffer.concat(chunks), stderr };
}

/** Decodes to raw pictures of `size` bytes and hands them over one by one: onFrame(bytes, number). */
export async function rawFrames(args, size, onFrame) {
  let rest = Buffer.alloc(0);
  let count = 0;
  await ffmpeg(['-v', 'error', ...args, '-f', 'rawvideo', '-'], { onData: (chunk) => {
    let data = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    for (; data.length >= size; data = data.subarray(size)) { onFrame(data.subarray(0, size), count); count += 1; }
    rest = data;
  } });
  return count;
}

/** "30000/1001" → { num, den, value }. */
export function fraction(text) {
  const [num, den = 1] = String(text).split(/[/:]/).map(Number);
  return num > 0 && den > 0 ? { num, den, value: num / den } : null;
}

/** What ffprobe knows, with the size people see: turned and with square pixels. */
export async function probe(file) {
  if (!fs.existsSync(file)) throw new UserError(`No such file: ${file}`);
  const { streams, format } = JSON.parse((await ffmpeg(['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { tool: 'ffprobe' })).stdout);
  const of = (type) => streams.filter((stream) => stream.codec_type === type);
  const stream = of('video').find((item) => !item.disposition?.attached_pic);
  let video = null;
  if (stream) {
    const side = stream.side_data_list ?? [];
    const rotation = ((Math.round(Number(side.find((data) => data.rotation !== undefined)?.rotation ?? -(stream.tags?.rotate ?? 0))) % 360) + 360) % 360;
    const pixel = fraction(stream.sample_aspect_ratio ?? '1:1')?.value ?? 1;
    const shown = [Math.round(stream.width * pixel), stream.height];
    if (rotation % 180) shown.reverse();
    const [nominal, average] = [fraction(stream.r_frame_rate), fraction(stream.avg_frame_rate)];
    const fps = average && nominal && nominal.value > 120 ? average : nominal ?? average;
    video = {
      index: stream.index, codec: stream.codec_name, profile: stream.profile ?? null, pixels: stream.pix_fmt,
      width: shown[0], height: shown[1], coded: [stream.width, stream.height], rotation, pixelShape: pixel,
      fps, average, uneven: !!(nominal && average && Math.abs(nominal.value - average.value) / nominal.value > 0.005),
      frames: Number(stream.nb_frames) || null, duration: Number(stream.duration) || null, start: Number(stream.start_time) || 0,
      transfer: stream.color_transfer ?? null, primaries: stream.color_primaries ?? null, matrix: stream.color_space ?? null, range: stream.color_range ?? null,
      hdr: { smpte2084: 'PQ', 'arib-std-b67': 'HLG' }[stream.color_transfer] ?? null,
      alpha: stream.tags?.alpha_mode === '1' || /^(yuva|rgba|argb|bgra|abgr|gbrap|ya\d)/.test(stream.pix_fmt ?? ''),
      bitrate: Number(stream.bit_rate) || null,
    };
  }
  return {
    file, name: path.basename(file), bytes: Number(format.size), format: format.format_name, duration: Number(format.duration) || 0, video,
    audio: of('audio').map((item) => ({ index: item.index, codec: item.codec_name, rate: Number(item.sample_rate), channels: item.channels, layout: item.channel_layout ?? null, duration: Number(item.duration) || null, start: Number(item.start_time) || 0, bitrate: Number(item.bit_rate) || null, language: item.tags?.language ?? null })),
    subtitles: of('subtitle').map((item) => ({ index: item.index, codec: item.codec_name, language: item.tags?.language ?? null })),
    timecode: streams.map((item) => item.tags?.timecode).find(Boolean) ?? null,
  };
}

/**
 * One picture at a time in seconds. The ending of `target` decides the format; width makes it smaller, never larger.
 * Give it the `video` of probe(), so that the colours are right: a JPEG has colour rules of its own, and a large video
 * that does not name its rules follows those of HD. Measure colours only in a PNG.
 */
export const grab = (file, at, target, { width, video } = {}) => {
  const jpeg = /\.jpe?g$/i.test(target);
  const silent = video && (!video.matrix || video.matrix === 'unknown') && Math.min(video.width, video.height) >= 700;
  const scale = [width && `min(${width}\\,iw):-2`, silent && 'in_color_matrix=bt709', jpeg && 'out_color_matrix=bt601:out_range=pc'].filter(Boolean).join(':');
  return ffmpeg(['-v', 'error', '-y', '-ss', Math.max(0, at - 0.001).toFixed(6), '-i', file, '-frames:v', '1', '-update', '1', ...(scale ? ['-vf', `scale=${scale}${jpeg ? ',format=yuvj444p' : ''}`] : []), ...(jpeg ? ['-q:v', '3'] : []), target]);
};

/** 83.5 → "01:23"; with `exact`, "01:23.500". */
export function clock(time, exact = false) {
  const total = exact ? Math.round(time * 1000) / 1000 : Math.floor(time);
  const [h, m, s] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : String(m).padStart(2, '0')}:${exact ? s.toFixed(3).padStart(6, '0') : String(s).padStart(2, '0')}`;
}

/** "1:28", "01:02:03,500" or "88.5" → seconds. */
export function seconds(text) {
  const parts = String(text).trim().replace(',', '.').split(':').map(Number);
  if (parts.length > 3 || parts.some((part) => !(part >= 0))) throw new UserError(`"${text}" is not a time. Write 1:28, 01:02:03 or 88.5.`);
  return parts.reduce((total, part) => total * 60 + part, 0);
}

/** SRT, WebVTT, or the JSON of Whisper and its relatives → [{ start, end, text, words? }], times in seconds, words [{ start, end, text }]. */
export function readTranscript(file) {
  if (!fs.existsSync(file)) throw new UserError(`No such file: ${file}`);
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r/g, '');
  const tidy = (words) => words.replace(/\s+/g, ' ').trim();
  let cues;
  if (/\.json$/i.test(file)) {
    const data = JSON.parse(text);
    const timed = (item) => ({ start: item.start ?? item.timestamp?.[0] ?? (item.offsets?.from ?? 0) / 1000, end: item.end ?? item.timestamp?.[1] ?? (item.offsets?.to ?? 0) / 1000, text: tidy(item.text ?? item.word ?? '') });
    cues = (Array.isArray(data) ? data : data.segments ?? data.transcription ?? data.chunks ?? []).map((item) => ({ ...timed(item), ...(item.words?.length ? { words: item.words.map(timed).filter((word) => word.text) } : {}) }));
  } else {
    cues = [...text.matchAll(/((?:\d+:)?\d+:\d+[.,]\d+)\s*-->\s*((?:\d+:)?\d+:\d+[.,]\d+)[^\n]*\n([\s\S]*?)(?=\n\s*\n|$(?![\s\S]))/g)]
      .map(([, start, end, words]) => ({ start: seconds(start), end: seconds(end), text: tidy(words.replace(/<[^>]+>|\{\\[^}]*\}/g, '')) }));
  }
  cues = cues.filter((cue) => cue.text);
  if (!cues.length) throw new UserError(`No timed lines in ${file}. Use .srt, .vtt, or Whisper .json.`);
  return cues;
}

/** Runs the jobs (functions) a few at a time and returns their results in order. */
export async function inTurns(jobs, atOnce = 4) {
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(atOnce, jobs.length) }, async () => { while (next < jobs.length) { const i = next; next += 1; results[i] = await jobs[i](); } }));
  return results;
}
