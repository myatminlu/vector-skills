/**
 * The cut as a project for an editing program: the same cuts on the original recordings, ready to go on by hand.
 *
 *   node export-edit.mjs edit/edit.json --to fcpxml          Final Cut Pro, DaVinci Resolve
 *   node export-edit.mjs edit/edit.json --to premiere-xml    Adobe Premiere, which does not read .fcpxml
 *   node export-edit.mjs edit/edit.json --to otio            OpenTimelineIO: Resolve from 18.5, Premiere from 26.5
 *   node export-edit.mjs edit/edit.json --to edl             cuts of one picture track, nothing more: when the others fail
 *
 * Options
 *   --to                     several at once: --to premiere-xml,fcpxml
 *   --out folder             default: handover/ beside edit.json
 *   --media "E:/Shoot 12"    where the recordings lie on the other computer; default: where they are on this one
 *
 * Writes the project, notes.txt (what did not travel, with the numbers to set by hand), the .srt of the captions, and media/
 * with everything that is drawn: titles and cards as PNG, moving ones as ProRes 4444 with transparency. From clip-1.json the
 * files are called clip-1.xml, clip-1-notes.txt and so on. The recordings are not copied.
 * CapCut opens none of these; hand over a film without captions and the .srt. Needs ffmpeg, and Chrome, Edge or another
 * Chromium when the film has titles. It cannot open the project itself: ask the person to compare the first import with the
 * preview at the beginning, in the middle and at the end.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { UserError, launch } from './lib/browser.mjs';
import { drawPage, drawStill } from './lib/draw.mjs';
import { boxOf, cutsOf, madeFor, planEdit, readJson, resultOf, run, show, usualRate, workFolder } from './lib/edit.mjs';
import { countTimecode, edl, exact, fcpxml, otio, premiereXml } from './lib/exchange.mjs';
import { clock, ffmpeg, hasEncoder, probe } from './lib/media.mjs';
import { mixSound } from './lib/mix.mjs';
import { snapshot } from './lib/picture.mjs';

const FORMATS = {
  fcpxml: { write: fcpxml, ending: 'fcpxml', open: 'Final Cut Pro: File > Import > XML. DaVinci Resolve: File > Import > Timeline' },
  'premiere-xml': { write: premiereXml, ending: 'xml', open: 'Premiere Pro: File > Import' },
  otio: { write: otio, ending: 'otio', open: 'DaVinci Resolve: File > Import > Timeline. Premiere Pro: File > Import' },
  edl: { write: edl, ending: 'edl', open: 'File > Import, as EDL; then point the program to the folder of the recordings' },
};

await run(async () => {
  let options;
  try {
    options = parseArgs({ allowPositionals: true, options: { to: { type: 'string', multiple: true }, out: { type: 'string' }, media: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) { throw new UserError(`${error.message}. See --help.`); }
  const { values, positionals } = options;
  if (values.help || !positionals.length) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  const wanted = [...new Set((values.to ?? []).flatMap((text) => text.split(/[\s,]+/)).filter(Boolean))];
  const unknown = wanted.find((name) => !FORMATS[name]);
  if (unknown || !wanted.length) throw new UserError(`${unknown ? `--to ${unknown} is unknown` : 'Say for which program with --to'}: ${Object.keys(FORMATS).join(', ')}.${/capcut/i.test(unknown ?? '') ? ' CapCut opens no project of another program: give it a film without captions (render-edit.mjs --no-captions) and the .srt.' : ''}`);
  const film = await planEdit(positionals[0]);
  const { fps } = film;
  const folder = path.resolve(values.out ?? path.join(film.folder, 'handover'));
  fs.mkdirSync(folder, { recursive: true });
  const project = { name: film.title, width: film.width, height: film.height, fps, frames: film.frames, fade: film.fade, assets: [], marks: [], lost: new Set() };
  let browser = null;

  // ---- files
  const known = new Map();
  /** An address like file:///D%3A/Shoot%2012/host.mp4, also for the disk of another computer. */
  const address = (file) => {
    const place = (values.media ? `${values.media}/${path.basename(file)}` : file).replaceAll('\\', '/').replace(/\/{2,}/g, '/');
    return `file://${place.startsWith('/') ? '' : '/'}${place.split('/').map((part) => encodeURIComponent(part)).join('/')}`;
  };
  const enter = (file, rest) => {
    if (!known.has(file)) { known.set(file, { id: `a${known.size + 1}`, name: path.basename(file), url: address(file), rate: fps, first: 0, drop: false, frames: 0, ...rest }); project.assets.push(known.get(file)); }
    return known.get(file);
  };
  const assetOf = (media) => {
    const { video, audio, kind, duration, timecode } = media;
    // Phones and screen recorders write rates like 29.98 or change it all the time; programs take the ordinary one beside it.
    const rate = kind !== 'film' ? fps : video.uneven ? madeFor(video) : Math.abs(usualRate(video.fps.value).value - video.fps.value) < 0.05 ? usualRate(video.fps.value) : video.fps;
    return enter(media.file, { kind, rate, seconds: duration, width: video?.width, height: video?.height, space: video?.hdr ?? video?.matrix, audio: audio[0] ? { rate: audio[0].rate, channels: audio.reduce((sum, track) => sum + track.channels, 0) } : null,
      frames: Math.floor((video?.duration ?? duration) * rate.value + 0.01), first: kind === 'film' && timecode ? countTimecode(timecode, rate) : 0, drop: /[;.]/.test(timecode ?? '') });
  };

  // ---- everything that is drawn becomes a file
  const own = path.join(folder, 'media');
  const drawn = async (item, place, lead, tail) => {
    const name = resultOf(film, place);
    fs.mkdirSync(own, { recursive: true });
    const size = [film.width, film.height];
    const file = path.join(own, `${name}.png`);
    const still = (width, height) => enter(file, { kind: 'still', drawn: true, width, height, audio: null });
    // Titles and cards are drawn where they stand, on a transparent picture as large as the film: nothing to place by hand.
    const [w, h, x, y] = boxOf(item, ...size);
    const pad = item.box ? `pad=${size.join(':')}:${x}:${y}:color=black@0` : 'null';
    if (item.kind === 'card') { await ffmpeg(['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0x${item.card.slice(1)}:s=${w}x${h},format=rgba,${pad}`, '-frames:v', '1', '-update', '1', file]); return still(...size); }
    if (item.kind === 'freeze') { await snapshot(item.media, item.from, file, { width: item.media.video.width, folder: own }); return still(item.media.video.width, item.media.video.height); }
    if (item.kind === 'still') {
      if (/\.(jpe?g|png|tiff?)$/i.test(item.media.file)) return enter(item.media.file, { kind: 'still', width: item.media.video.width, height: item.media.video.height, audio: null });
      const { width, height } = await drawStill(browser ??= await launch(), item.media.file, file);
      return still(width, height);
    }
    const work = workFolder(own, '.draw-');
    try {
      const { count, notes } = await drawPage(browser ??= await launch(), { html: item.html, words: item.words, width: w, height: h, frames: item.frames, rate: fps.value, folder: work, onTop: film.over.includes(item) });
      for (const note of notes) console.log(`  ${name}: ${note}`);
      const input = ['-v', 'error', '-y', '-framerate', `${fps.num}/${fps.den}`, '-i', path.join(work, '%05d.png').replaceAll('%', '%%').replace('%%05d', '%05d')];
      const ground = item.id === undefined ? '[0:v]' : `color=c=0x${film.background.slice(1)}:s=${size.join('x')}:r=${fps.num}/${fps.den},format=rgba[g];[g][0:v]overlay=shortest=1:format=rgb,`;
      const [rise, fall] = item.fade ?? [0, 0];
      if (count === 1 && !rise && !fall) { await ffmpeg([...input, '-filter_complex', `${ground}${pad},format=rgba[out]`, '-map', '[out]', '-frames:v', '1', '-update', '1', file]); return still(...size); }
      if (!hasEncoder('prores_ks')) throw new UserError('This ffmpeg cannot write ProRes, which the moving titles need. Install the ordinary build.');
      const target = path.join(own, `${name}.mov`);
      const frames = item.frames + lead + tail; // the first and the last picture go on standing where a transition needs more
      const soft = [rise ? `,fade=t=in:s=0:n=${rise}:alpha=1` : '', fall ? `,fade=t=out:s=${frames - fall}:n=${fall}:alpha=1` : ''].join('');
      await ffmpeg([...input, '-filter_complex', `${ground}${pad},tpad=start=${lead}:start_mode=clone:stop=${frames - count - lead}:stop_mode=clone${soft},scale=out_color_matrix=bt709:out_range=tv,format=yuva444p10le,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[out]`, '-map', '[out]', '-c:v', 'prores_ks', '-profile:v', '4444', '-vendor', 'apl0', '-alpha_bits', '16', '-r', `${fps.num}/${fps.den}`, '-fps_mode', 'cfr', '-frames:v', String(frames), target]);
      const { video } = await probe(target);
      if (video.frames !== frames) throw new UserError(`${show(target)} came out with ${video.frames} of ${frames} pictures.`);
      return enter(target, { kind: 'film', drawn: true, width: size[0], height: size[1], frames, seconds: film.time(frames), audio: null });
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  };

  // ---- the cut
  /** "piece 16 at 00:39.5", "classroom.mp4 at 01:38.5": what somebody finds in a timeline. */
  const named = (item) => `${item.id === undefined ? item.media?.name ?? (item.html ? path.basename(item.html) : 'the plain card') : `piece ${item.id}`} at ${clock(film.time(item.start), true).slice(0, -2)}`;
  const second = (value) => exact(Math.round(Math.max(0, value) * 48000), 48000);
  const [changed, blurred] = [[], []];
  const faded = (name, lengths) => project.lost.add(`the fades of ${name}: ${lengths.map((length, i) => length && `${Number(length.toFixed(2))} s ${['in', 'out'][i]}`).filter(Boolean).join(', ')}`);
  const clipOf = async (item, name, lead = 0, tail = 0) => {
    const filmed = item.kind === 'film';
    const asset = filmed ? assetOf(item.media) : await drawn(item, name, lead, tail);
    const clip = { asset, label: named(item), at: item.start, frames: item.frames, from: filmed ? second(item.from) : exact(asset.kind === 'film' ? lead * fps.den : 0, fps.num), speed: filmed ? item.speed : 1, opacity: item.opacity ?? 1,
      view: item.media ? { fit: item.fit === 'blur' ? 'whole' : item.fit, focus: item.focus, zoom: item.zoom, box: item.box ?? null } : null };
    if (item.media) {
      const { lut, ...colour } = item.color;
      if (Object.values(colour).some(Boolean) || lut) changed.push(`${named(item)}${lut ? ` (${path.basename(lut)})` : ''}`);
      const moves = [item.zoom[0] !== item.zoom[1] && `zoom ${item.zoom.join(' → ')}`, item.focus[0].join() !== item.focus[1].join() && `focus ${item.focus.map((point) => point.join('/')).join(' → ')}`].filter(Boolean);
      if (moves.length) project.lost.add(`the move inside the picture of ${named(item)} (${moves.join(', ')}): it stands at its first position`);
      if (item.fit === 'blur') blurred.push(named(item));
      if (item.fit === 'extend') project.lost.add(`the wall or table that is continued beyond the edge of ${item.media.name}: black there. Lay an enlarged, blurred copy under it, or a still picture of the wall`);
    }
    if (item.fade?.some(Boolean) && item.kind !== 'html') faded(named(item), item.fade.map(film.time));
    return clip;
  };
  const voice = (heard, from, speed) => {
    const { media, track, side, gain, offset, drift, clean, hum } = heard;
    if (hum) project.lost.add(`the filter against the hum of ${media.name} (${[hum].flat().join(', ')} Hz)`);
    if (clean) project.lost.add(`the noise reduction of ${media.name}`);
    return { asset: assetOf(media), from: second((from - offset) * (1 + drift / 1e6)), speed, side: side === 'both' ? null : side, gain, skip: media.audio.slice(0, track - 1).reduce((sum, item) => sum + item.channels, 0) };
  };

  // Pieces that run on without a cut are one clip again.
  const joined = [];
  for (const piece of film.pieces) {
    const last = joined.at(-1);
    const alike = (key) => JSON.stringify(piece[key]) === JSON.stringify(last[key]);
    if (last && piece.continues && ['fit', 'focus', 'zoom', 'color', 'gain'].every(alike) && !piece.heard === !last.heard) { last.frames += piece.frames; last.parts.push(piece); } else joined.push({ ...piece, parts: [piece] });
  }
  try {
    project.line = [];
    project.speech = [];
    for (const [i, piece] of joined.entries()) {
      const [into, away] = [piece, joined[i + 1]].map((item) => item?.join.crossfade ?? item?.join.black);
      const clip = { ...await clipOf(piece, `piece-${piece.id}`.replace(/[^\p{L}\p{M}\p{N}-]+/gu, '-'), into?.before, away?.after), crossfade: piece.join.crossfade, black: piece.join.black };
      project.line.push(clip);
      for (const part of piece.parts) if (part.says || part.note) project.marks.push({ line: i, at: part.start, name: `piece ${part.id}`, text: `${part.id}: ${part.says || part.note}`.slice(0, 160) });
      if (!piece.heard) continue;
      const next = joined[i + 1];
      const start = piece.start + piece.join.sound;
      const sound = voice(piece.heard, piece.from + film.time(1) * piece.join.sound * piece.speed, piece.speed);
      project.speech.push({ ...sound, label: clip.label, line: i, own: piece.heard.media.file === piece.media.file, at: start, frames: (next ? next.start + next.join.sound : film.frames) - start, gain: sound.gain + piece.gain, crossfade: piece.join.crossfade });
    }

    // Every clip on the lowest track that is free above the ones it covers.
    const layered = (clips) => {
      const rows = [];
      clips.forEach((clip) => { const under = rows.findLastIndex((row) => row.some((item) => item.at < clip.at + clip.frames && item.at + item.frames > clip.at)); (rows[under + 1] ??= []).push(clip); });
      return rows.map((row) => row.toSorted((a, b) => a.at - b.at));
    };
    const over = [];
    for (const layer of film.over) over.push({ ...await clipOf(layer, `over-${layer.index + 1}`), hears: !!layer.heard, ...(layer.heard ? { gain: layer.gain + layer.heard.gain, side: null, skip: 0 } : {}) });
    project.layers = layered(over);

    // Music: the level it has under speech. How far it comes up in the pauses is for the person who mixes.
    const { targets } = JSON.parse(fs.readFileSync(new URL('../assets/targets.json', import.meta.url), 'utf8'));
    const target = targets[film.target ?? 'youtube'];
    const loudness = film.loudness ?? target.loudness;
    let levels = [];
    if (film.sounds.some((item) => item.below !== null)) { const cache = path.join(film.folder, '.cache'); fs.mkdirSync(cache, { recursive: true }); levels = (await mixSound(film, { cache, loudness, peak: film.peak ?? target.peak })).background; }
    project.sounds = layered(film.sounds.flatMap((item) => {
      const [at, all] = [film.count(item.start), Math.min(film.count(item.length), film.frames - film.count(item.start))];
      const turn = item.loop ? film.count(Math.min(item.media.duration, item.to ?? Infinity) - item.from) : all;
      const clip = { ...voice(item.heard, item.from, 1), label: item.place, gain: (levels.find((level) => level.place === item.place)?.gain ?? item.gain) - item.duck };
      if (item.duck) project.lost.add(`the ducking of ${item.media.name}: it has one level, the one under speech; in the pauses it was ${item.duck} dB louder`);
      if (item.fade.some(Boolean)) faded(item.media.name, item.fade);
      return Array.from({ length: Math.ceil(all / turn) }, (_, n) => ({ ...clip, at: at + n * turn, frames: Math.min(turn, all - n * turn) }));
    }));

    // A mixed transition needs pictures beyond the cut. The renderer lets the last one stand; editing programs refuse.
    project.line.forEach((clip, i) => {
      if (clip.asset.kind !== 'film') return;
      const from = clip.from[0] / clip.from[1];
      const next = project.line[i + 1];
      const short = (mix, frames, room) => { const need = film.time(frames ?? 0) * clip.speed; if (mix && need > room + 0.02) project.lost.add(`a part of the transition into ${mix}: ${clip.asset.name} has ${Math.max(0, room).toFixed(2)} s beyond the cut, ${need.toFixed(2)} s are needed`); };
      short(clip.label, (clip.crossfade ?? clip.black)?.before, from);
      short(next?.label, (next?.crossfade ?? next?.black)?.after, clip.asset.frames / clip.asset.rate.value - from - film.time(clip.frames) * clip.speed);
    });

    if (blurred.length) project.lost.add(`the blurred ground behind ${blurred.join(', ')}`);
    if (changed.length) project.lost.add(`colour: ${changed.slice(0, 12).join(', ')}${changed.length > 12 ? ` and ${changed.length - 12} more` : ''}`);
    if (film.captions) {
      // The lines as text beside the project: every program can import them, and they stay editable.
      const layer = fs.existsSync(film.captions) && /\.json$/i.test(film.captions) ? readJson(film.captions) : {};
      const lines = layer.print === film.print ? (layer.lines ?? []).map((name) => path.join(path.dirname(film.captions), name)).filter((name) => fs.existsSync(name)) : [];
      for (const name of lines) fs.copyFileSync(name, path.join(folder, path.basename(name)));
      project.lost.add(lines.length ? `the captions: import ${lines.map((name) => path.basename(name)).join(' and ')} (copied beside the project)` : 'the captions, which belong to an earlier cut: make them again with captions.mjs and import the .srt');
    }
    project.lost.add(`the loudness of the whole film (it was mixed to ${loudness} LUFS)`);
    const strange = project.assets.filter((asset) => asset.kind === 'film' && Math.abs(asset.rate.value - fps.value) > 0.001).map((asset) => `${asset.name} (${Number(asset.rate.value.toFixed(3))})`);

    const total = project.layers.flat().length;
    const facts = [
      `${film.title}: ${project.line.length} clips on the main track${total ? `, ${total} on ${project.layers.length === 1 ? 'one track' : `${project.layers.length} tracks`} above it` : ''}, ${project.speech.length + project.sounds.flat().length} sound clips, ${cutsOf(film)} cuts, ${clock(film.duration, true)} (${film.frames} frames), ${film.width} × ${film.height}, ${Number(fps.value.toFixed(3))} frames a second`,
      ...(strange.length ? [`Another frame rate than the film: ${strange.join(', ')}. Compare the first cut of each with the preview`] : []),
      `Does not travel:\n${[...project.lost].map((text) => `  - ${text}`).join('\n')}`,
    ];
    const projects = wanted.map((name) => {
      const { write, ending, open } = FORMATS[name];
      const [file, lost] = [path.join(folder, `${film.name}.${ending}`), new Set()];
      fs.writeFileSync(file, write({ ...project, lost }));
      return { file, text: `${path.basename(file)}: ${open}${lost.size ? `\n${[...lost].map((item) => `  - not in it: ${item}`).join('\n')}` : ''}` };
    });
    const licences = film.sounds.concat(film.over).filter((item) => item.licence).map((item) => `  - ${item.media?.name ?? item.place}: ${item.licence}`);
    facts.push(...projects.map(({ text }) => text));
    const notes = path.join(folder, resultOf(film, 'notes.txt'));
    const drew = project.assets.some((asset) => asset.drawn);
    facts.push(values.media ? `The recordings${drew ? ' and the files in media/' : ''} are expected in ${values.media}` : 'The recordings are named where they lie on this computer. On another one the program asks for them: point it to their folder, or export again with --media "E:/Shoot 12"');
    fs.writeFileSync(notes, `${[...facts, ...(licences.length ? [`Licences:\n${[...new Set(licences)].join('\n')}`] : [])].join('\n\n')}\n`);
    console.log(`Wrote ${[...projects.map(({ file }) => file), notes].map(show).join(', ')}${drew ? `, drawn pictures in ${show(own)}` : ''}\n${facts.join('\n')}`);
    console.log(`\nSend the preview along and compare the two at the beginning, in the middle and at the end.`);
    return 0;
  } finally {
    await browser?.close();
  }
});
