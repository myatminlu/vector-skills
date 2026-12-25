/**
 * One cut in the four languages that editing programs read. export-edit.mjs collects the cut as `project`; every function
 * here returns the text of a file and adds to project.lost what its format cannot say.
 *
 * project = { name, width, height, fps, frames, fade: [in, out], assets, line, speech, layers, sounds, marks, lost }
 *   line = clips one after the other; speech = the sound of the line; layers, sounds = tracks, each a list of clips
 * clip = { asset, at, frames (both in frames of the film), from (seconds in the file as an exact fraction), speed, view, … }
 * The details that no manual tells (-1 beside a transition, pairs of tracks for stereo, connected clips in the time of the
 * clip they hang on) follow files that Premiere and Final Cut Pro have written themselves.
 */
import { windowOf } from './edit.mjs';
import { escapeHtml } from './sheet.mjs';

// Times are exact fractions [a, b] of a second. 29.97 is 30000/1001; rounded, a cut is off by a frame after some minutes.
const divisor = (a, b) => (b ? divisor(b, a % b) : a);
export const exact = (a, b = 1) => { const by = divisor(Math.abs(a), b) || 1; return [a / by, b / by]; };
const plus = ([a, b], [c, d]) => exact(a * d + c * b, b * d);
/** A stretch of a recording as long as it lasts at another speed. */
const paced = ([a, b], speed) => { const [c, d] = exact(Math.round(speed * 1000), 1000); return exact(a * d, b * c); };
const value = ([a, b]) => a / b;
const same = (a, b) => a.num * b.den === b.num * a.den;
const base = (rate) => Math.round(rate.value);

/** "01:00:00:00" → number of the picture. Written with ";" some numbers are left out every minute; no picture ever is. */
export function countTimecode(text, rate) {
  const [h, m, s, f] = text.split(/[:;.]/).map(Number);
  const minutes = h * 60 + m;
  return (minutes * 60 + s) * base(rate) + f - (/[;.]/.test(text) ? (base(rate) / 15) * (minutes - Math.floor(minutes / 10)) : 0);
}
export function writeTimecode(count, rate, drop = false) {
  const [fps, two] = [base(rate), (value2) => String(value2).padStart(2, '0')];
  let n = count;
  if (drop) {
    const skip = fps / 15;
    const [ten, rest] = [Math.floor(n / (fps * 600 - skip * 9)), n % (fps * 600 - skip * 9)];
    n += skip * (9 * ten + (rest >= fps * 60 ? 1 + Math.floor((rest - fps * 60) / (fps * 60 - skip)) : 0));
  }
  const seconds = Math.floor(n / fps);
  return `${two(Math.floor(seconds / 3600))}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}${drop ? ';' : ':'}${two(n % fps)}`;
}

const tag = (name, attributes, ...inside) => {
  const head = Object.entries(attributes).filter(([, item]) => item !== undefined && item !== null).map(([key, item]) => ` ${key}="${escapeHtml(item)}"`).join('');
  const body = inside.flat(9).filter(Boolean).join('');
  return `<${name}${head}${body ? `>${body}</${name}>` : '/>'}`;
};
/** { rate: { timebase: 25 } } as nested elements. */
const nested = (data) => Object.entries(data).filter(([, item]) => item !== undefined && item !== null).map(([key, item]) => (typeof item === 'object' ? `<${key}>${nested(item)}</${key}>` : `<${key}>${escapeHtml(item)}</${key}>`)).join('');
const laid = (xml) => {
  let depth = 0;
  return xml.replace(/>\s*</g, '>\n<').split('\n').map((line) => {
    if (/^<\//.test(line)) depth -= 1;
    const row = '  '.repeat(depth) + line;
    if (/^<[^/?!]/.test(line) && !/\/>$/.test(line) && !/<\/[^>]+>$/.test(line)) depth += 1;
    return row;
  }).join('\n');
};

/** Where a picture stands and how large it is, in pixels of the film: { width, height, x, y }, x and y from the middle. */
function placed(clip, { width, height }) {
  const { asset, view } = clip;
  if (!view) return { width, height, x: 0, y: 0 };
  const box = view.box ?? { x: 0, y: 0, width: 1, height: 1 };
  const w = box.width * width;
  const h = box.height ? box.height * height : (w * asset.height) / asset.width;
  const [left, top] = [(box.x ?? 0.5 - box.width / 2) * width, box.y === undefined ? (height - h) / 2 : box.y * height];
  const middle = { x: left + w / 2 - width / 2, y: top + h / 2 - height / 2 };
  const seen = windowOf({ media: { video: asset }, ...view }, w, h);
  const size = [asset.width * seen.size, asset.height * seen.size];
  return { width: size[0], height: size[1], x: middle.x + (0.5 - seen.x - seen.width / 2) * size[0], y: middle.y + (0.5 - seen.y - seen.height / 2) * size[1], cut: !!view.box && Math.min(seen.width, seen.height) < 0.98 };
}

/** Number of the picture in its own file where a clip begins. */
const picture = (clip) => Math.round((value(clip.from) * clip.asset.rate.num) / clip.asset.rate.den);

// ------------------------------------------------------------------------------------------------ Final Cut Pro, Resolve

const SPACES = { HLG: '9-18-9 (Rec. 2020 HLG)', PQ: '9-16-9 (Rec. 2020 PQ)', smpte170m: '6-1-6 (Rec. 601 NTSC)', bt470bg: '5-1-6 (Rec. 601 PAL)' };

export function fcpxml(project) {
  const { width, height, fps, line, layers, sounds, speech, marks } = project;
  const t = ([a, b]) => (b === 1 ? `${a}s` : `${a}/${b}s`);
  const film = (frames) => exact(frames * fps.den, fps.num);
  const formats = new Map();
  const format = (rate, w, h, space = '1-1-1 (Rec. 709)') => {
    const key = [rate?.num, rate?.den, w, h, space].join();
    if (!formats.has(key)) formats.set(key, { id: `f${formats.size + 1}`, xml: tag('format', { id: `f${formats.size + 1}`, name: rate ? undefined : 'FFVideoFormatRateUndefined', frameDuration: rate ? `${rate.den}/${rate.num}s` : undefined, width: w, height: h, colorSpace: space }) });
    return formats.get(key).id;
  };
  const main = format(fps, width, height);
  // Files with a timecode start at that time, not at zero; the program looks for the pictures there.
  const zero = (asset) => (asset.kind === 'film' ? exact(asset.first * asset.rate.den, asset.rate.num) : [0, 1]);
  const lasts = (asset) => (asset.kind === 'film' ? exact(asset.frames * asset.rate.den, asset.rate.num) : exact(Math.floor(asset.seconds * 1000), 1000));
  const start = (clip) => (clip.asset.kind === 'still' ? [3600, 1] : plus(zero(clip.asset), paced(clip.asset.kind === 'film' ? exact(picture(clip) * clip.asset.rate.den, clip.asset.rate.num) : clip.from, clip.speed)));
  const sound = ({ audio }) => (audio ? { hasAudio: 1, audioSources: 1, audioChannels: audio.channels, audioRate: audio.rate } : {});
  const assets = project.assets.map((asset) => tag('asset', { id: asset.id, name: asset.name, start: t(zero(asset)), duration: asset.kind === 'still' ? '0s' : t(lasts(asset)), ...(asset.kind === 'sound' ? {} : { hasVideo: 1, videoSources: 1, format: format(asset.kind === 'film' ? asset.rate : null, asset.width, asset.height, SPACES[asset.space]) }), ...sound(asset) },
    tag('media-rep', { kind: 'original-media', src: asset.url })));

  const looks = (clip) => {
    const blend = clip.opacity < 1 ? tag('adjust-blend', { amount: clip.opacity }) : '';
    if (!clip.view) return blend;
    const place = placed(clip, project);
    const cover = clip.view.fit === 'fill' && !clip.view.box;
    const full = (cover ? Math.max : Math.min)(width / clip.asset.width, height / clip.asset.height) * clip.asset.width;
    const [scale, x, y] = [place.width / full, (place.x / height) * 100, (-place.y / height) * 100].map((item) => Number(item.toFixed(4)));
    if (place.cut) project.lost.add(`the picture in the box at ${clip.label} is not cropped to its box`);
    const shapes = [width / height, clip.asset.width / clip.asset.height];
    return [cover && Math.max(...shapes) / Math.min(...shapes) > 1.002 ? tag('adjust-conform', { type: 'fill' }) : '', scale !== 1 || x || y ? tag('adjust-transform', { position: `${x} ${y}`, scale: `${scale} ${scale}` }) : '', blend];
  };
  const pace = (clip) => {
    const { asset, speed } = clip;
    const [from, all] = [zero(asset), lasts(asset)];
    return [asset.kind === 'film' && !same(asset.rate, fps) ? tag('conform-rate', { scaleEnabled: 0 }) : '',
      speed === 1 ? '' : tag('timeMap', {}, tag('timept', { time: t(from), value: t(from), interp: 'linear' }), tag('timept', { time: t(plus(from, paced(all, speed))), value: t(plus(from, all)), interp: 'linear' }))];
  };
  const loud = (gain) => (gain ? tag('adjust-volume', { amount: `${gain.toFixed(1)}dB` }) : '');
  /** One side of a recorder that wrote the voice on the left only: that channel alone, in the middle. */
  const channels = ({ asset, side }) => (['left', 'right'].includes(side) && asset.audio?.channels === 2 ? [1, 2].map((n) => tag('audio-channel-source', { srcCh: n, role: `dialogue.dialogue-${n}`, enabled: (n === 1) === (side === 'left') ? undefined : 0 })) : '');
  const heard = (clip, lane, offset, role) => tag('asset-clip', { ref: clip.asset.id, lane, offset: t(offset), name: clip.asset.name, start: t(start(clip)), duration: t(film(clip.frames)), srcEnable: clip.asset.kind === 'film' ? 'audio' : undefined, audioRole: role }, pace(clip), loud(clip.gain), channels(clip));

  const holder = (at) => Math.max(0, line.findLastIndex((clip) => clip.at <= at));
  const hanging = line.map(() => []);
  const hang = (clip, write) => { const i = holder(clip.at); hanging[i].push(write(plus(start(line[i]), film(clip.at - line[i].at)))); };
  layers.forEach((track, n) => track.forEach((clip) => hang(clip, (offset) => tag(clip.asset.kind === 'still' ? 'video' : 'asset-clip', { ref: clip.asset.id, lane: n + 1, offset: t(offset), name: clip.asset.name, start: t(start(clip)), duration: t(film(clip.frames)), ...(clip.asset.kind === 'still' ? {} : { srcEnable: clip.asset.audio && !clip.hears ? 'video' : undefined, videoRole: clip.asset.drawn ? 'titles' : undefined }) }, pace(clip), looks(clip), clip.hears ? loud(clip.gain) : ''))));
  for (const clip of speech) if (!clip.own) hang(clip, (offset) => heard(clip, -1, offset, 'dialogue'));
  sounds.forEach((track, n) => track.forEach((clip) => hang(clip, (offset) => heard(clip, -2 - n, offset, 'music'))));

  const dissolve = (at, frames) => tag('transition', { name: 'Cross Dissolve', offset: t(film(at)), duration: t(film(frames)) }, tag('filter-video', { ref: 'x1', name: 'Cross Dissolve' }), tag('filter-audio', { ref: 'x2', name: 'Audio Crossfade' }));
  const spine = line.flatMap((clip, i) => {
    const own = speech.find((item) => item.own && item.line === i);
    const still = clip.asset.kind === 'still';
    const from = start(clip);
    // A J or L cut: the sound of the clip begins and ends at other times than its picture.
    const split = own && (own.at !== clip.at || own.frames !== clip.frames) ? { audioStart: t(plus(from, film(own.at - clip.at))), audioDuration: t(film(own.frames)) } : {};
    const notes = marks.filter((mark) => mark.line === i).map((mark) => tag('marker', { start: t(plus(from, film(mark.at - clip.at))), duration: t(film(1)), value: mark.text }));
    return [
      i === 0 ? (project.fade[0] ? dissolve(0, project.fade[0]) : '') : clip.crossfade ? dissolve(clip.at - clip.crossfade.before, clip.crossfade.before + clip.crossfade.after) : '',
      tag(still ? 'video' : 'asset-clip', { ref: clip.asset.id, offset: t(film(clip.at)), name: clip.asset.name, start: t(from), duration: t(film(clip.frames)), ...(still ? {} : { ...split, srcEnable: clip.asset.audio && !own ? 'video' : undefined, audioRole: own ? 'dialogue' : undefined }) },
        still ? '' : pace(clip), looks(clip), own ? loud(own.gain) : '', hanging[i], notes, own ? channels(own) : ''),
    ];
  });
  if (project.fade[1]) spine.push(dissolve(project.frames - project.fade[1], project.fade[1]));
  const effects = spine.some((item) => item.startsWith('<transition')) ? [tag('effect', { id: 'x1', name: 'Cross Dissolve', uid: 'FxPlug:4731E73A-8DAC-4113-9A30-AE85B1761265' }), tag('effect', { id: 'x2', name: 'Audio Crossfade', uid: 'FFAudioTransition' })] : [];
  if (line.some((clip) => clip.black)) project.lost.add('the dips to black between pieces');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n${laid(tag('fcpxml', { version: '1.10' }, tag('resources', {}, [...formats.values()].map(({ xml }) => xml), assets, effects),
    tag('library', {}, tag('event', { name: project.name }, tag('project', { name: project.name }, tag('sequence', { format: main, duration: t(film(project.frames)), tcStart: '0s', tcFormat: 'NDF', audioLayout: 'stereo', audioRate: '48k' }, tag('spine', {}, spine)))))))}\n`;
}

// ------------------------------------------------------------------------------------------------ Premiere

const TICKS = 254_016_000_000; // Premiere's own clock: ticks in a second

export function premiereXml(project) {
  const { width, height, fps, line, layers, speech, sounds, fade, frames } = project;
  const rate = (r) => ({ rate: { timebase: base(r), ntsc: r.den === 1001 ? 'TRUE' : 'FALSE' } });
  const written = new Set();
  const file = (asset) => {
    if (written.has(asset.id)) return tag('file', { id: `file-${asset.id}` });
    written.add(asset.id);
    return tag('file', { id: `file-${asset.id}` }, nested({
      name: asset.name, pathurl: asset.url.replace('file://', 'file://localhost'), ...rate(asset.rate), duration: asset.kind === 'still' ? undefined : asset.frames,
      timecode: asset.kind === 'film' ? { ...rate(asset.rate), string: writeTimecode(asset.first, asset.rate, asset.drop), frame: asset.first, displayformat: asset.drop ? 'DF' : 'NDF' } : undefined,
      media: {
        video: asset.kind === 'sound' ? undefined : { samplecharacteristics: { ...rate(asset.rate), width: asset.width, height: asset.height, anamorphic: 'FALSE', pixelaspectratio: 'square', fielddominance: 'none' } },
        audio: asset.audio ? { samplecharacteristics: { depth: 16, samplerate: asset.audio.rate }, channelcount: asset.audio.channels } : undefined,
      } }));
  };
  const parameter = (id, name, content, low, high) => tag('parameter', { authoringApp: 'PremierePro' }, nested({ parameterid: id, name, valuemin: low, valuemax: high }), typeof content === 'object' ? tag('value', {}, nested(content)) : nested({ value: content }));
  const effect = (name, id, kind, medium, ...parameters) => tag('filter', {}, tag('effect', {}, nested({ name, effectid: id, effectcategory: kind, effecttype: kind, mediatype: medium }), parameters));
  let count = 0;
  const places = [];
  const together = new Map(); // picture clip → the sound clips that belong to it

  /** A row of clips on one track. `write` makes the inside of an item; a clip next to a transition says -1 and brings the pictures that are mixed. */
  const track = (clips, medium, { attributes, edges, write }) => {
    const transition = (at, length, alignment, dip) => {
      const name = medium === 'audio' ? 'Cross Fade (+3dB)' : dip ? 'Dip to Color Dissolve' : 'Cross Dissolve';
      return tag('transitionitem', {}, nested({ start: at, end: at + length, alignment, ...rate(fps) }), tag('effect', {}, nested({ name, effectid: name, effecttype: 'transition', mediatype: medium, startratio: 0, endratio: 1, reverse: 'FALSE' }),
        dip ? parameter('dipcolor', 'Color', { alpha: 255, red: 0, green: 0, blue: 0 }) : ''));
    };
    /** The transition between two clips of this track that touch each other. */
    const between = (clip, next) => (clip && next && clip.at + clip.frames === next.at && (next.crossfade ?? (medium === 'video' ? next.black : null))) || null;
    return tag('track', attributes ?? {}, clips.map((clip, i) => {
      const [into, away] = [between(clips[i - 1], clip), between(clip, clips[i + 1])];
      const [lead, tail] = [into?.before ?? 0, away?.after ?? 0];
      const rises = edges && fade[0] && clip.at === 0;
      const falls = edges && fade[1] && clip.at + clip.frames === frames;
      const own = clip.asset.kind === 'still' ? fps : clip.asset.rate;
      const inFilm = (number) => Math.round((number * own.num * fps.den) / (own.den * fps.num));
      const from = clip.asset.kind === 'still' ? 0 : Math.max(0, Math.round((value(clip.from) / clip.speed) * own.value) - inFilm(lead));
      const to = from + inFilm(clip.frames + lead + tail);
      const id = `clipitem-${count += 1}`;
      // Whole pictures are too coarse where the speed or the rate differs; Premiere's own clock says it exactly.
      const ticks = (frame) => Math.round((value(clip.from) + (frame / fps.value) * clip.speed) * TICKS);
      const item = tag('clipitem', { id, ...(clip.sideways ?? {}) }, nested({ masterclipid: `masterclip-${clip.asset.id}`, name: clip.asset.name, enabled: 'TRUE', duration: clip.asset.kind === 'still' ? clip.frames : Math.round(clip.asset.frames / clip.speed), ...rate(own), start: into || rises ? -1 : clip.at, end: away || falls ? -1 : clip.at + clip.frames, in: from, out: to, pproTicksIn: Math.max(0, ticks(-lead)), pproTicksOut: ticks(clip.frames + tail), stillframe: clip.asset.kind === 'still' ? 'TRUE' : undefined }), file(clip.asset), write(clip, id, i));
      return [rises ? transition(0, fade[0], 'start-black') : '', into ? transition(clip.at - lead, lead + into.after, 'center', into === clip.black) : '', item, falls ? transition(frames - fade[1], fade[1], 'end-black') : ''];
    }), nested({ enabled: 'TRUE', locked: 'FALSE' }));
  };
  const speed = (clip) => (clip.speed === 1 ? '' : effect('Time Remap', 'timeremap', 'motion', 'video', parameter('variablespeed', 'variablespeed', 0, 0, 1), parameter('speed', 'speed', clip.speed * 100, -100000, 100000), parameter('reverse', 'reverse', 'FALSE'), parameter('frameblending', 'frameblending', 'FALSE')));
  const looks = (clip) => {
    const blend = clip.opacity < 1 ? effect('Opacity', 'opacity', 'motion', 'video', parameter('opacity', 'opacity', clip.opacity * 100, 0, 100)) : '';
    if (!clip.view) return blend;
    const place = placed(clip, project);
    const [x, y] = [Math.round(width / 2 + place.x), Math.round(height / 2 + place.y)];
    if (Math.abs(place.x) > width * 0.01 || Math.abs(place.y) > height * 0.01) places.push(`${clip.label} = ${x} / ${y}`);
    if (place.cut) project.lost.add(`the picture in the box at ${clip.label} is not cropped to its box`);
    return [effect('Basic Motion', 'basic', 'motion', 'video', parameter('scale', 'Scale', Number(((place.width / clip.asset.width) * 100).toFixed(2)), 0, 1000), parameter('center', 'Center', { horiz: 0, vert: 0 })), blend];
  };

  // Sound first, because the picture clips name the sound clips they are linked to. Every track of this format holds one
  // channel: stereo is a pair of tracks, a voice on one side a single one.
  const alone = ({ asset, side }) => asset.audio.channels === 1 || side === 'left' || side === 'right';
  const voices = [speech.filter((clip) => !alone(clip)), speech.filter(alone)];
  const rows = [...voices, ...[...layers.map((row) => row.filter((clip) => clip.hears)), ...sounds].flatMap((row) => [row.filter((clip) => !alone(clip)), row.filter(alone)])].filter((row) => row.length);
  let number = 0;
  const audio = rows.flatMap((row) => {
    const mono = alone(row[0]);
    return (mono ? [0] : [0, 1]).map((channel) => {
      number += 1;
      return track(row.map((clip) => ({ ...clip, sideways: { premiereChannelType: mono ? 'mono' : 'stereo' } })), 'audio', { edges: false,
        attributes: { currentExplodedTrackIndex: channel, totalExplodedTrackCount: mono ? 1 : 2, premiereTrackType: mono ? 'Mono' : 'Stereo' },
        write: (clip, id, i) => {
          if (clip.line !== undefined) together.set(clip.line, [...(together.get(clip.line) ?? []), { linkclipref: id, mediatype: 'audio', trackindex: number, clipindex: i + 1 }]);
          if (clip.gain > 12) project.lost.add(`gain above 12 dB: ${clip.label} needs ${clip.gain.toFixed(0)} dB`);
          return [nested({ sourcetrack: { mediatype: 'audio', trackindex: clip.skip + (mono ? (clip.side === 'right' && clip.asset.audio.channels > 1 ? 2 : 1) : channel + 1) } }), speed(clip), clip.gain ? effect('Audio Levels', 'audiolevels', 'audiolevels', 'audio', parameter('level', 'Level', Number(Math.min(3.98107, 10 ** (clip.gain / 20)).toFixed(5)), 0, 3.98109)) : ''];
        } });
    });
  });
  const video = [track(line, 'video', { edges: true, write: (clip, id, i) => [speed(clip), looks(clip), together.has(i) ? [{ linkclipref: id, mediatype: 'video', trackindex: 1, clipindex: i + 1 }, ...together.get(i)].map((link) => nested({ link })) : ''] }),
    ...layers.map((row) => track(row, 'video', { edges: false, write: (clip) => [speed(clip), looks(clip)] }))];
  if (places.length) project.lost.add(`positions. Set them in Effect Controls > Motion > Position: ${places.join(', ')}`);
  const markers = project.marks.map((mark) => nested({ marker: { comment: mark.text, name: mark.name, in: mark.at, out: -1 } }));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n${laid(tag('xmeml', { version: '5' }, tag('sequence', { id: 'sequence-1', explodedTracks: 'true' }, nested({ duration: frames, ...rate(fps), name: project.name }),
    tag('media', {}, tag('video', {}, nested({ format: { samplecharacteristics: { ...rate(fps), width, height, anamorphic: 'FALSE', pixelaspectratio: 'square', fielddominance: 'none' } } }), video),
      tag('audio', {}, nested({ numOutputChannels: 2, format: { samplecharacteristics: { depth: 16, samplerate: 48000 } } }), audio)),
    nested({ timecode: { ...rate(fps), string: '01:00:00:00', frame: base(fps) * 3600, displayformat: 'NDF' } }), markers)))}\n`;
}

// ------------------------------------------------------------------------------------------------ OpenTimelineIO

export function otio(project) {
  const { fps, line, layers, speech } = project;
  const sounds = [...layers.map((row) => row.filter((clip) => clip.hears)), ...project.sounds];
  const point = (count, rate) => ({ OTIO_SCHEMA: 'RationalTime.1', value: count, rate: rate.value });
  const span = (from, length) => ({ OTIO_SCHEMA: 'TimeRange.1', start_time: from, duration: length });
  const film = (frames) => point(frames, fps);
  const where = (clip) => (clip.asset.kind === 'film' ? point(clip.asset.first + picture(clip), clip.asset.rate) : film(Math.round(value(clip.from) * fps.value)));
  const one = (clip, notes = []) => ({
    OTIO_SCHEMA: 'Clip.2', name: clip.asset.name, metadata: {}, source_range: span(where(clip), film(clip.frames)), enabled: true,
    effects: clip.speed === 1 ? [] : [{ OTIO_SCHEMA: 'LinearTimeWarp.1', name: '', metadata: {}, effect_name: 'LinearTimeWarp', time_scalar: clip.speed }],
    markers: notes.map((mark) => ({ OTIO_SCHEMA: 'Marker.2', name: mark.text, metadata: {}, color: 'GREEN', marked_range: span({ ...where(clip), value: where(clip).value + ((mark.at - clip.at) * where(clip).rate) / fps.value }, film(1)) })),
    media_references: { DEFAULT_MEDIA: { OTIO_SCHEMA: 'ExternalReference.1', name: clip.asset.name, metadata: {}, target_url: clip.asset.url, available_image_bounds: null,
      available_range: clip.asset.kind === 'film' ? span(point(clip.asset.first, clip.asset.rate), point(clip.asset.frames, clip.asset.rate)) : clip.asset.kind === 'sound' ? span(film(0), film(Math.floor(clip.asset.seconds * fps.value))) : null } },
    active_media_reference_key: 'DEFAULT_MEDIA',
  });
  const track = (name, kind, clips, notes) => {
    const children = [];
    let at = 0;
    clips.forEach((clip, i) => {
      if (clip.at > at) children.push({ OTIO_SCHEMA: 'Gap.1', name: '', metadata: {}, source_range: span(film(0), film(clip.at - at)), effects: [], markers: [], enabled: true });
      if (clip.crossfade && clip.at === at && i) children.push({ OTIO_SCHEMA: 'Transition.1', name: 'Cross Dissolve', metadata: {}, transition_type: 'SMPTE_Dissolve', in_offset: film(clip.crossfade.before), out_offset: film(clip.crossfade.after) });
      children.push(one(clip, notes?.filter((mark) => mark.line === i)));
      at = clip.at + clip.frames;
    });
    return { OTIO_SCHEMA: 'Track.1', name, kind, metadata: {}, source_range: null, effects: [], markers: [], enabled: true, children };
  };
  const { lost } = project;
  if (project.fade.some(Boolean)) lost.add('the fades at the beginning and end of the film');
  if (line.some((clip) => clip.black)) lost.add('the dips to black between pieces');
  if ([...speech, ...sounds.flat()].some((clip) => clip.gain)) lost.add(`levels: ${[...new Map([...speech, ...sounds.flat()].filter((clip) => clip.gain).map((clip) => [clip.asset.name, `${clip.asset.name} ${clip.gain > 0 ? '+' : ''}${clip.gain.toFixed(1)} dB`])).values()].slice(0, 8).join(', ')}`);
  const aimed = [...line, ...layers.flat()].filter((clip) => { if (!clip.view) return false; const seen = windowOf({ media: { video: clip.asset }, ...clip.view }, project.width, project.height); return clip.view.box || Math.min(seen.width, seen.height, seen.across, seen.down) < 0.98 || Math.abs(seen.size - 1) > 0.02; });
  const pale = layers.flat().filter((clip) => clip.opacity < 1);
  if (pale.length) lost.add(`opacity: ${pale.map((clip) => `${clip.label} ${Math.round(clip.opacity * 100)} %`).join(', ')}`);
  if (aimed.length) lost.add(`size and position of the picture in ${aimed.length} clips: set "scale to fill" in the program, then the positions by eye next to the preview`);
  if ([...speech, ...sounds.flat()].some((clip) => clip.side === 'left' || clip.side === 'right')) lost.add('the choice of one side of a stereo recording');
  return `${JSON.stringify({ OTIO_SCHEMA: 'Timeline.1', name: project.name, metadata: {}, global_start_time: film(base(fps) * 3600), tracks: { OTIO_SCHEMA: 'Stack.1', name: 'tracks', metadata: {}, source_range: null, effects: [], markers: [], enabled: true,
    children: [track('Cut', 'Video', line, project.marks), ...layers.map((row, i) => track(`On top ${i + 1}`, 'Video', row)), track('Voices', 'Audio', speech), ...sounds.map((row, i) => track(`Sound ${i + 1}`, 'Audio', row))].filter((row) => row.children.length) } }, null, 1)}\n`;
}

// ------------------------------------------------------------------------------------------------ EDL (CMX 3600)

export function edl(project) {
  const { fps, line, speech, lost } = project;
  const rows = [`TITLE: ${project.name.replace(/[^\x20-\x7e]/g, '').trim().slice(0, 60) || 'EDIT'}`, 'FCM: NON-DROP FRAME', ''];
  const reels = new Map();
  const reel = ({ id, name }) => { if (!reels.has(id)) { const short = name.replace(/\.\w+$/, '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); reels.set(id, short && ![...reels.values()].includes(short) ? short : `R${String(reels.size + 1).padStart(3, '0')}`); } return reels.get(id); };
  const hour = base(fps) * 3600;
  let number = 0;
  /** In a dissolve the clip before ends where the mixing begins; the next one begins there. */
  const event = (clip, channel, before, after) => {
    number += 1;
    const lead = before && clip.crossfade ? clip.crossfade.before : 0;
    const frames = clip.frames - (after?.crossfade?.before ?? 0);
    // In the counting of the recording itself, so that its pictures are found by the numbers the camera wrote.
    const source = ({ asset }, seconds, more = 0) => {
      const own = asset.kind === 'film' ? asset.rate : fps;
      return writeTimecode(asset.first + Math.max(0, Math.round(seconds * own.value)) + Math.round((more * own.value) / fps.value), own, asset.drop);
    };
    const from = value(clip.from) - (lead * clip.speed) / fps.value;
    const row = (asset, kind, a, b, c, d) => `${String(number).padStart(3, '0')}  ${reel(asset).padEnd(8)} ${channel.padEnd(5)} ${kind.padEnd(8)} ${a} ${b} ${writeTimecode(hour + c, fps)} ${writeTimecode(hour + d, fps)}`;
    const start = clip.at - lead;
    if (lead) { const end = source(before, value(before.from) + ((start - before.at) / fps.value) * before.speed); rows.push(row(before.asset, 'C', end, end, start, start)); }
    rows.push(row(clip.asset, lead ? `D    ${String(clip.crossfade.before + clip.crossfade.after).padStart(3, '0')}` : 'C', source(clip, from), source(clip, from, (frames + lead) * clip.speed), start, clip.at + frames));
    if (clip.speed !== 1) rows.push(`M2   ${reel(clip.asset).padEnd(8)} ${(fps.value * clip.speed).toFixed(1).padStart(5, '0')}                ${source(clip, from)}`);
    rows.push(...(lead ? [`* FROM CLIP NAME: ${before.asset.name}`, `* TO CLIP NAME: ${clip.asset.name}`] : [`* FROM CLIP NAME: ${clip.asset.name}`]), ...(clip.note ? [`* COMMENT: ${clip.note}`] : []), '');
  };
  line.forEach((clip, i) => {
    const own = speech.find((item) => item.line === i);
    const one = own?.own && own.at === clip.at && own.frames === clip.frames;
    const before = line[i - 1];
    event({ ...clip, note: project.marks.find((mark) => mark.line === i)?.text }, one ? 'AA/V' : 'V', before, line[i + 1]);
    if (own && !one) event(own, 'AA');
  });
  if (number > 999) lost.add(`${number} events: an EDL holds 999, and some programs stop there. Take another format`);
  const other = [...new Set(line.filter((clip) => clip.asset.kind === 'film' && !same(clip.asset.rate, fps)).map((clip) => `${clip.asset.name} (${Number(clip.asset.rate.value.toFixed(2))})`))];
  if (other.length) lost.add(`other frame rates: an EDL knows only one, ${Number(fps.value.toFixed(2))}, and may misread the times of ${other.join(', ')}. Take another format`);
  if (project.layers.length) lost.add(`everything that lies on top (${project.layers.flat().length} clips)`);
  if (project.sounds.length) lost.add('music and other sounds');
  if (project.fade.some(Boolean) || line.some((clip) => clip.black)) lost.add('fades and dips to black');
  lost.add('levels, sizes and positions');
  return `${rows.join('\r\n')}\r\n`;
}
