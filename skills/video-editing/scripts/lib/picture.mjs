/**
 * The picture of the film, stretch by stretch: one ffmpeg run for every piece and every crossfade, always from the
 * original files, each with exactly the planned number of frames. They are encoded so that they can be joined without
 * encoding again. A change in one piece renders one stretch, and 200 cuts cost no more memory than one.
 */
import fs from 'node:fs';
import path from 'node:path';

import { boxOf, digest, windowOf } from './edit.mjs';
import { lookTable } from './look.mjs';
import { ffmpeg } from './media.mjs';

const LONGEST = 20; // seconds in one stretch: long takes are divided so that all processor cores have work
const MARGIN = 1; // seconds decoded before a cut; without them some files start on the wrong picture
const even = (value) => Math.max(2, Math.round(value / 2) * 2);
const centred = (space) => Math.floor(space / 4) * 2;

/** A path inside a filter: the graph and the filter each read their own special characters out of it. */
export const inFilter = (file) => file.replaceAll('\\', '/').replace(/([\\':])/g, '\\$1').replace(/([\\'[\],;])/g, '\\$1');

/** How the numbers of a recording are meant, for the scale filter. Files without a tag: high definition means BT.709, the old television sizes BT.601. */
export function readAs(video) {
  if (video.matrix === 'gbr') return '';
  const known = { bt709: 'bt709', smpte170m: 'bt601', bt470bg: 'bt601', bt2020nc: 'bt2020', bt2020c: 'bt2020', smpte240m: 'smpte240m' }[video.matrix];
  return `:in_color_matrix=${known ?? (video.height >= 720 || video.width >= 1280 ? 'bt709' : 'bt601')}:in_range=${video.range === 'pc' || /^yuvj/.test(video.pixels) ? 'pc' : 'tv'}`;
}

/** One picture of a recording for a contact sheet, HDR already turned into an ordinary picture. `folder` keeps the colour table. */
export async function snapshot(media, at, target, { width, folder }) {
  const { video } = media;
  const text = media.kind === 'film' ? lookTable({ transfer: video.transfer, primaries: video.primaries }) : null;
  const cube = text && path.join(folder, `${digest(text)}.cube`);
  if (cube && !fs.existsSync(cube)) fs.writeFileSync(cube, text);
  const wide = Math.min(width, video.width);
  const shape = [`scale=${even(wide)}:${even((wide * video.height) / video.width)}`, 'setsar=1', ...(cube ? ['format=gbrp10le', `lut3d=file=${inFilter(cube)}`] : [])];
  // A little early: picture 479 at 29.97 a second stands at 15.98263, and "-ss 15.983" would give number 480.
  const from = (time) => ffmpeg(['-v', 'error', '-y', ...(media.kind === 'film' ? ['-ss', Math.max(0, time - 0.001).toFixed(6)] : []), '-i', media.file, '-map', '0:V:0', '-frames:v', '1', '-update', '1', '-vf', shape.join(','), '-q:v', '3', target]);
  await from(at);
  // Close to the end some files have no picture left although the length says so. Further back would hide a damaged file.
  for (let back = 0.5; !fs.existsSync(target) && back <= 2; back *= 2) await from(at - back);
}

/** Keeps colour tables and lists of files in a folder, each under the print of what is in it: (text, ending) → path. */
export const tablesIn = (folder) => (text, ending) => { const file = path.join(folder, `${digest(text)}.${ending}`); if (!fs.existsSync(file)) fs.writeFileSync(file, text); return file; };

/** The film between two frames as [{ from, to }]: divided at the pieces, at crossfades, and where a take is very long. */
export function stretches(film, from = 0, to = film.frames) {
  const marks = new Set([from, to]);
  for (const { start, join: { crossfade } } of film.pieces) for (const frame of [start, ...(crossfade ? [start - crossfade.before, start + crossfade.after] : [])]) if (frame > from && frame < to) marks.add(frame);
  const sorted = [...marks].sort((a, b) => a - b);
  return sorted.slice(1).flatMap((end, i) => {
    const length = end - sorted[i];
    const parts = Math.max(1, Math.round(length / film.fps.value / LONGEST));
    return Array.from({ length: parts }, (_, k) => ({ from: sorted[i] + Math.round((length * k) / parts), to: sorted[i] + Math.round((length * (k + 1)) / parts) }));
  });
}

/**
 * ffmpeg arguments (without the encoder) for one stretch: { args, count, stamp }.
 * width, height = size of the result without the strip; draw = pixel format, 'yuv420p' or 'yuv422p10le'; workable(media) =
 * the file to read; table(text, ending) = writes a small file and returns its path; captions = the layer of captions.mjs.
 */
export function stretchGraph(film, { from, to }, { width, height, draw, workable, table, captions, strip }) {
  const { num, den } = film.fps;
  const count = to - from;
  const [inputs, lines, stamps] = [[], [], []];
  const [clear, blend] = draw === 'yuv420p' ? ['yuva420p', 'yuv420'] : ['yuva422p10le', 'yuv422p10'];
  let names = 0;
  const input = (stream, ...args) => { inputs.push(args); return `[${inputs.length - 1}:${stream}]`; };
  const step = (sources, filters) => { const name = `[s${names += 1}]`; lines.push(`${sources}${filters}${name}`); return name; };
  const fork = (source) => { const pair = [`[s${names += 1}]`, `[s${names += 1}]`]; lines.push(`${source}split${pair.join('')}`); return pair; };
  const clocked = (shift = 0) => `settb=${den}/${num},setpts=N+${shift}`;
  const rate = (round) => `fps=fps=${num}/${den}:start_time=0:round=${round}`;
  const SCALE = 'flags=bicubic+accurate_rnd+full_chroma_int';

  /**
   * An item as it comes from its file, at the rate of the film: { stream, have } with `have` pictures. The rest up to
   * `need` is the last picture again; it is repeated after scaling, which is cheaper.
   */
  const material = (item, offset, need) => {
    if (item.kind === 'card') return { stream: step('', `color=c=0x${item.card.slice(1)}:s=${width}x${height}:r=${num}/${den},format=rgb24,trim=end_frame=1`), have: 1 };
    if (item.kind === 'still') { stamps.push(item.art.key); return { stream: input('v', '-f', 'png_pipe', '-framerate', `${num}/${den}`, '-i', item.art.file), have: 1 }; }
    if (item.kind === 'html') {
      stamps.push(item.art.key);
      const lead = Math.max(0, -offset);
      const first = Math.min(Math.max(0, offset), item.art.count - 1);
      const have = Math.min(need, lead + item.art.count - first);
      return { stream: step(input('v', '-f', 'image2', '-framerate', `${num}/${den}`, '-start_number', String(first), '-i', path.join(item.art.folder.replaceAll('%', '%%'), '%05d.png')), `tpad=start=${lead}:start_mode=clone,trim=end_frame=${have}`), have };
    }
    const { media, speed } = item;
    const have = item.kind === 'freeze' ? 1 : need;
    const at = item.from + (item.kind === 'freeze' ? 0 : film.time(offset) * speed);
    // A crossfade may ask for pictures before the beginning or after the end of a recording: the outermost one stands still.
    const lead = at < 0 ? Math.min(have - 1, Math.ceil(-at / (film.time(1) * speed) - 1e-6)) : 0;
    const first = Math.max(0, at + film.time(lead) * speed);
    const margin = Math.min(first, MARGIN);
    const end = media.pictureStart + (media.video.duration ?? media.duration);
    const beyond = Math.max(0, Math.ceil((first + film.time(have - lead) * speed - end) / (film.time(1) * speed))) + 2;
    stamps.push([media.file, media.stamp]);
    // Of an even recording take the picture nearest to the moment, of an uneven one the picture that was on screen then.
    const nearest = media.video.uneven || !media.video.fps ? 0.001 : 0.49 / media.video.fps.value;
    const file = workable(media);
    const source = input(file === media.file ? media.video.index : 'v:0', ...(media.video.alpha && media.video.codec === 'vp9' ? ['-c:v', 'libvpx-vp9'] : []), '-noaccurate_seek', '-ss', (first - margin).toFixed(6), '-i', file);
    return { have, stream: step(source, [
      ...(media.interlaced ? ['bwdif=mode=send_frame'] : []), 'settb=AVTB', `setpts=(PTS-${(margin + nearest).toFixed(6)}/TB)/${speed}`, rate('up'),
      `tpad=start=${lead}:start_mode=clone:stop=${beyond}:stop_mode=clone`, `trim=end_frame=${have}`,
      ...(Math.abs(media.video.pixelShape - 1) > 0.001 ? ['scale=trunc(iw*sar/2)*2:ih,setsar=1'] : []),
    ].join(',')) };
  };

  /** Scaling to a x b, together with everything about colour: from what was recorded to ordinary Rec. 709. */
  const scaled = (item, a, b, format) => {
    const video = item.media?.video;
    const recorded = item.kind === 'film' || item.kind === 'freeze';
    const read = recorded ? readAs(video) : '';
    const { lut, ...change } = item.color ?? {};
    const profile = recorded ? { transfer: video.transfer, primaries: video.primaries } : {};
    // The table of a camera maker expects the picture as it was recorded; corrections come after it.
    const tables = lut ? [recorded && video.hdr ? table(lookTable(profile), 'cube') : null, lut, lookTable({}, change)] : [lookTable(profile, change)];
    const files = tables.filter(Boolean).map((entry) => (entry.startsWith('LUT_3D_SIZE') ? table(entry, 'cube') : entry));
    const out = 'out_color_matrix=bt709:out_range=tv';
    if (!files.length) return `scale=${a}:${b}:${SCALE}${read}:${out},format=${format},setsar=1`;
    return `scale=${a}:${b}:${SCALE}${read},format=${format === clear ? 'gbrap10le' : 'gbrp10le'},${files.map((file) => `lut3d=file=${inFilter(file)}`).join(',')},scale=${SCALE}:${out},format=${format},setsar=1`;
  };

  /** `need` finished pictures of an item, w x h, beginning `offset` frames after its start. */
  const shot = (item, offset, need, w, h, format) => {
    const { stream, have } = material(item, offset, need);
    const hold = have < need ? `,tpad=stop=${need - have}:stop_mode=clone` : '';
    if (item.kind === 'card' || item.kind === 'html') return step(stream, `${scaled(item, w, h, format)}${hold}`);
    const { video } = item.media;
    const [first, last] = [windowOf(item, w, h, 0), windowOf(item, w, h, 1)];
    const [a, b] = [Math.min(w, even(w * first.across)), Math.min(h, even(h * first.down))];
    const [cw, ch, cx, cy] = [['iw', first.width], ['ih', first.height], ['iw', first.x], ['ih', first.y]].map(([size, share]) => `2*round(${size}*${(share / 2).toFixed(6)})`);
    const crop = first.width > 0.999 && first.height > 0.999 ? '' : `crop=${cw}:${ch}:${cx}:${cy},`;
    if (item.fit === 'extend' && (first.across < 0.999 || first.down < 0.999)) {
      // The recording at its place, and over it one still picture that continues its edges (extend.mjs).
      const [left, top, wide, high] = first.pixels;
      const placed = step(stream, `${crop}${scaled(item, wide, high, format)}${hold},pad=${w}:${h}:${left}:${top},${clocked()}`);
      if (!item.plate) return placed;
      stamps.push(item.plate.key);
      // The noise of the camera goes on moving, as coarse as the enlargement made it, or that part would look dead in the dark.
      const coarse = 0.42 * Math.max(1, first.size);
      const moving = item.plate.grain ? `loop=loop=${Math.max(0, need - 1)}:size=1:start=0,format=yuva444p,noise=c0s=${Math.min(60, Math.round((item.plate.grain / 0.577) * Math.max(1, 2 * Math.sqrt(Math.PI) * coarse)))}:c0f=t,gblur=sigma=${coarse.toFixed(2)}:planes=1,` : '';
      const plate = step(input('v', '-i', item.plate.file), `scale=${w}:${h}:${SCALE},${moving}format=${clear},setsar=1,${clocked()}`);
      return step(`${placed}${plate}`, `overlay=x=0:y=0:eof_action=repeat:format=${blend}`);
    }
    if (a < w - 2 || b < h - 2) {
      const place = `overlay=x=${centred(w - a)}:y=${centred(h - b)}:format=${blend}`;
      if (item.fit === 'whole') return step(`${step(shot(GROUND, 0, need, w, h, format), clocked())}${step(stream, `${crop}${scaled(item, a, b, format)}${hold},${clocked()}`)}`, place);
      // Blurred at an eighth of the size, which costs next to nothing, and darker, so that the eye stays on the picture.
      const cover = Math.max(w / video.width, h / video.height);
      const [back, front] = fork(step(stream, `${scaled(item, even(video.width * cover), even(video.height * cover), format)}${hold},${clocked()}`));
      const small = [even(w / 8), even(h / 8)];
      const blurred = step(back, `scale=${small[0]}:${small[1]}:force_original_aspect_ratio=increase:flags=area,crop=${small[0]}:${small[1]},gblur=sigma=${(Math.max(...small) / 22).toFixed(2)}:steps=3,lutyuv=y=(val-minval)*0.62+minval,scale=${w}:${h}:flags=bicubic,setsar=1`);
      return step(`${blurred}${step(front, `${crop}scale=${a}:${b}:${SCALE}`)}`, place);
    }
    const still = Object.keys(first).every((key) => Math.abs(first[key] - last[key]) < 1e-6) || Math.min(last.across, last.down) < 0.99;
    if (still) return step(stream, `${crop}${scaled(item, w, h, format)}${hold}`);
    // A moving window: crop would jump from pixel to pixel, perspective reads between them, so a slow move stays smooth.
    const smaller = Math.max(first.size, last.size);
    const along = ([p, q]) => (p === q ? String(p) : `(${p}+${(q - p).toFixed(6)}*min(1,max(0,(in-1+${offset})/${Math.max(1, item.frames - 1)})))`);
    const parts = [first.width, first.height].map((share) => `(${(share * item.zoom[0]).toFixed(6)}/${along(item.zoom)})`);
    const [x, y] = parts.map((part, axis) => `min(1-${part},max(0,${along([item.focus[0][axis], item.focus[1][axis]])}-${part}/2))`);
    const [left, top, right, bottom] = [`W*${x}`, `H*${y}`, `W*(${x}+${parts[0]})`, `H*(${y}+${parts[1]})`];
    return step(stream, `${smaller < 1 ? `scale=${even(video.width * smaller)}:${even(video.height * smaller)}:flags=bicubic` : 'null'}${hold},perspective=x0='${left}':y0='${top}':x1='${right}':y1='${top}':x2='${left}':y2='${bottom}':x3='${right}':y3='${bottom}':interpolation=cubic:sense=source:eval=frame,${scaled(item, w, h, format)}`);
  };

  /** Lays an item over the picture. A fade that began before this stretch is made from its beginning and cut off. */
  const lay = (base, item, { start, frames, fade = [0, 0], opacity = 1, box = null }, make = shot) => {
    const [a, b] = [Math.max(start, from), Math.min(start + frames, to)];
    if (b <= a) return base;
    const inside = a - start;
    const first = inside < fade[0] ? 0 : Math.min(inside, Math.max(0, frames - fade[1]));
    const [w, h, x, y] = boxOf({ box, media: item.media }, width, height);
    const top = step(make(item, first, b - start - first, w, h, clear), [
      fade[0] && first === 0 ? `fade=t=in:start_frame=0:nb_frames=${fade[0]}:alpha=1` : '',
      fade[1] && b > start + frames - fade[1] ? `fade=t=out:start_frame=${frames - fade[1] - first}:nb_frames=${fade[1]}:alpha=1` : '',
      opacity < 1 ? `colorchannelmixer=aa=${opacity}` : '', inside > first ? `trim=start_frame=${inside - first}` : '', clocked(a - from),
    ].filter(Boolean).join(','));
    // By time, not by number: before ffmpeg 7 `n` also counts the pictures of the upper input and switches it off again.
    return step(`${base}${top}`, `overlay=x=${x}:y=${y}:eof_action=repeat:format=${blend}:enable='between(t,${((a - from - 0.5) / film.fps.value).toFixed(6)},${((b - from - 0.5) / film.fps.value).toFixed(6)})'`);
  };

  const GROUND = { kind: 'card', card: film.background, color: {} };
  const VEIL = { kind: 'card', card: '#000000', color: {} };
  /** A piece of the main line; an HTML card may be transparent and therefore stands on the background colour. */
  const main = (piece, offset, need, w, h, format) => (piece.kind !== 'html' ? shot(piece, offset, need, w, h, format)
    : step(`${step(shot(GROUND, 0, need, w, h, format), clocked())}${step(shot(piece, offset, need, w, h, clear), clocked())}`, `overlay=eof_action=repeat:format=${blend}`));

  const index = film.pieces.findLastIndex(({ start, join }) => start - (join.crossfade?.before ?? 0) <= from);
  const piece = film.pieces[index];
  const fade = piece.join.crossfade;
  const dissolving = fade && from < piece.start + fade.after;
  const under = dissolving ? film.pieces[index - 1] : piece;
  let picture = step(main(under, from - under.start, count, width, height, draw), clocked());
  if (dissolving) {
    const length = fade.before + fade.after;
    picture = lay(picture, piece, { start: piece.start - fade.before, frames: length, fade: [length, 0] }, (item, offset, ...rest) => main(item, offset - fade.before, ...rest));
  }
  for (const { start, join: { black } } of film.pieces) if (black) {
    picture = lay(picture, VEIL, { start: start - black.before, frames: black.before, fade: [black.before, 0] });
    picture = lay(picture, VEIL, { start, frames: black.after, fade: [0, black.after] });
  }
  for (const layer of film.over) picture = lay(picture, layer, layer);

  const shown = captions?.images.filter(([a, b]) => b > from && a < to) ?? [];
  if (shown.length) {
    const place = (name) => `file '${path.join(captions.folder, name).replaceAll('\\', '/').replaceAll("'", "'\\''")}'`;
    const list = [];
    let at = from;
    const until = (frame, name) => { if (frame > at) { list.push(`${place(name)}\nduration ${film.time(frame - at).toFixed(6)}`); at = frame; } };
    for (const [a, b, name] of shown) { until(a, captions.blank); until(Math.min(b, to), name); }
    until(to, captions.blank);
    const size = width / captions.width;
    const layer = step(input('v', '-f', 'concat', '-safe', '0', '-i', table(`ffconcat version 1.0\n${list.join('\n')}\n${place(captions.blank)}\n`, 'txt')), `${rate('near')},trim=end_frame=${count},format=rgba,scale=${width}:${even(captions.high * size)}:${SCALE}:out_color_matrix=bt709:out_range=tv,format=${clear},${clocked()}`);
    picture = step(`${picture}${layer}`, `overlay=x=0:y=${Math.round((captions.top * size) / 2) * 2}:eof_action=repeat:format=${blend}`);
  }
  if (film.fade[0]) picture = lay(picture, VEIL, { start: 0, frames: film.fade[0], fade: [0, film.fade[0]] });
  if (film.fade[1]) picture = lay(picture, VEIL, { start: film.frames - film.fade[1], frames: film.fade[1], fade: [film.fade[1], 0] });
  if (strip) {
    const label = step(input('v', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width}x${strip}`, '-framerate', `${num}/${den}`, '-i', '-'), `scale=${SCALE}:out_color_matrix=bt709:out_range=tv,format=${draw},${clocked()}`);
    picture = step(`${picture}${label}`, 'vstack=inputs=2');
  }
  lines.push(`${picture}setsar=1,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[out]`);
  // The rate belongs to the output: without it ffmpeg 7.0 writes 25 frames a second whatever came in, and a closing fps
  // filter loses the last picture after overlay on 6.1 and 7.0.
  return { args: [...inputs.flat(), '-filter_complex', lines.join(';'), '-map', '[out]', '-r', `${num}/${den}`, '-fps_mode', 'cfr', '-frames:v', String(count)], count, stamp: digest(stamps) };
}
