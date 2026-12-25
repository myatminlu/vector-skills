/**
 * Speech → a first edit.json without the pauses, and the paper edit: everything that was said as numbered lines, to read and
 * to decide on. Nobody has to watch an hour of footage to find out which sentence goes.
 *
 *   node rough-cut.mjs footage/talk.mov                      pauses out (a transcript talk.json, .srt or .vtt beside it is found)
 *   node rough-cut.mjs edit/edit.json                        the same for the sources named in an edit.json without pieces
 *   node rough-cut.mjs talk.mp4 --whole                      nothing is cut out: the film is only divided into lines, behind which
 *                                                            somebody writes the words (captions for a finished film)
 *   node rough-cut.mjs --apply edit/paper.md                 takes the decisions made in paper.md into edit.json; without a
 *                                                            transcript also the words that a person wrote behind the lines
 *   node rough-cut.mjs edit/edit.json --drop 3,7-9           or decide by number; also --order 12,1-6,10
 *   node rough-cut.mjs edit/edit.json --order 8,12-15 --size 1080x1920 --for vertical --max 45 --out edit/clip-1.json
 *                                                            a second film out of the same cut, in another shape; with
 *                                                            --before 0.1 --after 0.2 less air between the sentences
 *   node rough-cut.mjs edit/edit.json --camera camB=5,9-11   shows these lines from another camera that runs along
 *   node rough-cut.mjs edit/edit.json --paper                writes paper.md again from the cut as it is now
 *
 * Options
 *   --out edit/edit.json      where the cut goes; with --order a new file, for example edit/clip-1.json
 *   --size 1080x1920 --for short     shape and destination of the film. In another shape it starts without the crops, sizes
 *                             and boxes of the old one; what has to be seen ("keep") stays
 *   --max 45                  the longest that the film may last, in seconds or as 1:30: says how much still has to go
 *   --transcript talk.json    transcript of the recording (repeat it in the order of the recordings)
 *   --before 0.15 --after 0.4     so much stays before the first and after the last sound of a sentence, together the pause
 *                             between two of them; an upright film gets 0.1 and 0.2. With an edit.json that has pieces they cut
 *                             its sentences anew; everything else in the pieces stays
 *   --pause 0.7               a pause longer than this is cut out. Default: when that saves at least 0.15 s
 *   --fillers "um,uh,er"      takes these words out where the transcript has word times and the word stands free; also out of
 *                             a cut that has pieces
 *   --language my             language of the speech, when its letters do not tell
 *   --force                   replaces an existing edit.json; the old one stays as edit.old.json
 *
 * The threshold between speech and pause comes from the recording itself. Cuts are made at the quietest moment between two
 * words. When two people have a microphone each, left and right in one recording, every line goes to the one who speaks. It does
 * not understand what is said: which take is better, and whether a cut changes the meaning, is decided by reading.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { UserError } from './lib/browser.mjs';
import { checkFields, cutsOf, madeFor, numbers, openMedia, planEdit, readEdit, readJson, readText, run, show, toSeconds, writeJson } from './lib/edit.mjs';
import { isTall } from './lib/frame.mjs';
import { STEP, joined, levelsOf, speechIn } from './lib/hear.mjs';
import { clock, seconds } from './lib/media.mjs';
import { survey } from './lib/survey.mjs';
import { allWords, bare, bridged, languageOf, matched, settle, tapeOf, textOf, toneOf, wordsBeside } from './lib/words.mjs';

const round = (value) => Number(Math.max(0, value).toFixed(3));
const stamp = (time) => clock(Math.round(time * 100) / 100, true).slice(0, -1);
/** "5b" → 5: a line of the paper keeps its number when pauses or words were cut out of it. */
const lineOf = (id) => String(id).match(/^(\d+)[a-z]?$/)?.[1] ?? null;
const paperBeside = (file) => path.join(path.dirname(file), path.basename(file) === 'edit.json' ? 'paper.md' : `${path.basename(file, '.json')}-paper.md`);
/** A line of the paper: - [x] **12** name 00:01.20–00:04.80 words */
const LINE = /^\s*[-*]\s*\[([ xX]?)\]\s*\*{0,2}([\w.-]+)\*{0,2}\s+(.+?)\s+(\d+:[\d:.]+)\s*[–-]\s*(\d+:[\d:.]+)\s*(.*)$/;

await run(async () => {
  let options;
  try {
    options = parseArgs({ allowPositionals: true, options: {
      apply: { type: 'string' }, paper: { type: 'boolean' }, drop: { type: 'string' }, order: { type: 'string' }, camera: { type: 'string', multiple: true }, out: { type: 'string' }, size: { type: 'string' }, for: { type: 'string' }, max: { type: 'string' },
      transcript: { type: 'string', multiple: true }, pause: { type: 'string' }, before: { type: 'string' }, after: { type: 'string' }, fillers: { type: 'string' }, language: { type: 'string' }, whole: { type: 'boolean' }, force: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    } });
  } catch (error) { throw new UserError(`${error.message}. See --help.`); }
  const { values, positionals } = options;
  if (values.help || (!positionals.length && !values.apply)) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  numbers(values, { pause: [0, 10, 0.4], before: [0, 10, 0.1], after: [0, 10, 0.2] });
  if (values.size && !/^\d{2,4}x\d{2,4}$/.test(values.size)) throw new UserError(`--size ${values.size}: write it like 1080x1920.`);
  if (values.max && !(toSeconds(values.max) > 0)) throw new UserError(`--max ${values.max}: the longest that the film may last, in seconds (45) or as 1:30.`);
  const { pause, before, after, language, size } = values;
  const settings = { pause, before, after, language, size };
  const closer = ['pause', 'before', 'after'].some((key) => values[key] !== undefined);
  const again = closer || values.fillers !== undefined;
  if (values.whole && ['fillers', 'apply', 'drop', 'order', 'camera', 'paper'].some((key) => values[key] !== undefined)) throw new UserError('--whole makes a first cut from which nothing is missing. Take words or lines out of it afterwards.');

  if (values.apply) return applyPaper(path.resolve(values.apply), settings, values);
  const [first] = positionals;
  if (/\.json$/i.test(first) && !values.transcript && fs.existsSync(first) && readJson(first).pieces?.length) {
    const other = values.size || values.for || values.max;
    if (values.drop || values.order || values.camera || (other && (values.out || !values.force)) || (again && !values.force)) return change(path.resolve(first), values, again && { ...settings, closer });
    if (values.paper) { const edit = readEdit(first); const target = paperBeside(path.resolve(first)); fs.writeFileSync(target, paper(edit, await speech(edit, path.dirname(path.resolve(first)), settings), target)); console.log(`Wrote ${show(target)}: the film as it is now, line by line.`); return 0; }
    if (!values.force) throw new UserError(`${first} has pieces already. --drop, --order, --camera, --pause, --fillers, --size, --max and --paper work on them; --force makes the first cut anew.`);
  }
  return create(positionals, settings, values);
});

// ------------------------------------------------------------------------------------------------ the first cut

async function create(inputs, settings, values) {
  const given = /\.json$/i.test(inputs[0]);
  const out = path.resolve(values.out ?? (given ? inputs[0] : path.join('edit', 'edit.json')));
  const folder = path.dirname(out);
  const place = (name) => path.relative(folder, path.resolve(name)).split(path.sep).join('/');
  let edit;
  if (given) {
    if (!fs.existsSync(inputs[0])) throw new UserError(`No such file: ${inputs[0]}`);
    const told = readJson(inputs[0]);
    checkFields(inputs[0], told);
    edit = { ...told, pieces: undefined };
    if (values.transcript) throw new UserError(`With an edit.json the transcript stands in the file: "sources": { "name": { "transcript": "…" } }.`);
    if (!Object.keys(edit.sources ?? {}).length) throw new UserError(`${inputs[0]} names no sources. media-report.mjs writes a block that you can paste in.`);
    if (folder !== path.dirname(path.resolve(inputs[0]))) throw new UserError(`--out has to be in ${show(path.dirname(path.resolve(inputs[0])))}: the paths in the file count from there.`);
    // A transcript that lies beside its recording is used, as when the recording is named alone.
    for (const own of Object.values(edit.sources)) if (own.file && own.sound !== false && !own.transcript && !own.sound?.transcript) {
      const [heard, seen] = [own.sound?.file, own.file].map((name) => name && wordsBeside(path.resolve(folder, name))[0]);
      if (heard) own.sound.transcript = place(heard); else if (seen) own.transcript = place(seen);
    }
  } else {
    const lost = [...inputs, ...(values.transcript ?? [])].find((file) => !fs.existsSync(file));
    if (lost) throw new UserError(`No such file: ${lost}`);
    if (fs.existsSync(out) && !values.force) throw new UserError(`${show(out)} exists. Choose another --out, or --force to start again (the old one is kept as ${path.basename(out, '.json')}.old.json).`);
    edit = { title: path.basename(inputs[0]).replace(/\.\w+$/, ''), sources: {} };
    for (const [i, file] of inputs.entries()) {
      const { media, sound, zoom, damage } = await survey(path.resolve(file));
      if (damage) console.log(`${path.basename(file)}: ${damage}.`);
      if (media.kind === 'sound' && inputs.length > 1) throw new UserError(`${file} has no picture. If it ran beside a camera: node sync.mjs ${inputs.find((name) => name !== file)} ${file} --edit ${show(out)}, and then node rough-cut.mjs ${show(out)}.`);
      const words = values.transcript?.[i] ?? wordsBeside(path.resolve(file))[0];
      let name = path.basename(file).replace(/\.\w+$/, '').replace(/\s+/g, '-');
      while (edit.sources[name]) name += '-2';
      edit.sources[name] = { file: place(file), ...(words ? { transcript: place(words) } : {}), ...(sound ? { sound } : {}), ...(zoom ? { zoom } : {}) };
      if (zoom) console.log(`${path.basename(file)} has a line at its edge, so it is shown a little larger: "zoom": ${zoom}`);
    }
  }
  const sources = await speech(edit, folder, settings);
  const [picture] = sources.values();
  const video = picture.media.video;
  const scale = Math.min(1, 1920 / Math.max(video.width, video.height), 1080 / Math.min(video.width, video.height));
  edit.output = { size: `${Math.round((video.width * scale) / 2) * 2}x${Math.round((video.height * scale) / 2) * 2}`, fps: Number(madeFor(video).value.toFixed(3)), ...edit.output, ...wantedOutput(values) };

  const fillers = fillersOf(values);
  const pieces = [];
  const take = (source, line, keep, says) => { const tape = sources.get(line.speaker)?.tape; pieces.push(...partsOf(source, line, keep, says).map((piece) => (tape && line.speaker !== line.source ? seenBy(piece, source.tape, tape, line.speaker) : piece))); };
  for (const source of sources.values()) for (const line of source.lines) {
    if (line.noise) continue;
    if (!source.words) { take(source, line, []); continue; }
    const keep = fillers.out(source, line.words, line.at).map((out) => !out);
    // Commas and capitals that belonged to a filler go with it.
    const texts = line.words.map((word, i) => (keep[i] && keep[i + 1] === false ? bridged(word.text, source.words.language ?? languageOf(word.text)) : word.text));
    const first = keep.indexOf(true);
    if (first > 0 && /^\p{Lu}/u.test(texts[0])) texts[first] = texts[first][0].toUpperCase() + texts[first].slice(1);
    if (first >= 0) take(source, line, keep, (from, to) => textOf(line.words.slice(from, to + 1).map((word, i) => ({ ...word, text: texts[from + i] }))));
  }
  if (values.whole && pieces.length) {
    if (sources.size > 1) throw new UserError(`--whole is for one film, and somebody speaks in ${[...sources.keys()].join(', ')}. Name one of them.`);
    // Every line runs on until the next one begins, so the film stays as long as it was and no cut is seen or heard.
    pieces.forEach((piece, i) => Object.assign(piece, { from: i ? piece.from : 0, to: pieces[i + 1]?.from ?? Math.floor(picture.media.duration * 1000) / 1000 }));
  }
  if (!pieces.length) throw new UserError('No speech found. Is there a voice in this recording, and is it louder than the room? Look at the sheet of media-report.mjs.');
  const next = { title: edit.title, note: edit.note, captions: edit.captions, fixes: edit.fixes, output: edit.output, sources: edit.sources, pieces, over: edit.over, sounds: edit.sounds };
  save(out, next);

  const film = await planEdit(out);
  const recorded = [...sources.values()].reduce((sum, { media, borrowed }) => sum + (borrowed ? 0 : media.duration), 0);
  console.log(`${clock(recorded)} → ${clock(film.duration)} (${Math.round((1 - film.duration / recorded) * 100)} % shorter), ${pieces.length} pieces, ${cutsOf(film)} cuts`);
  for (const [name, { clear, lines, words, spoken, borrowed, mixed }] of sources) {
    if (borrowed) continue;
    const { transcript, sound } = edit.sources[name];
    console.log(`${name}: ${words ? `${lines.filter((line) => !line.noise).length} sentences${sound?.transcript || transcript ? ` from ${path.basename(sound?.transcript ?? transcript)}` : ''}` : `${lines.length} stretches of speech, no transcript`}, voice ${clear.toFixed(0)} dB above the room, speech ${clock(spoken)}`);
    if (clear < 15) console.log(`  The voice hardly stands out from the room, so pauses are uncertain. Check every cut in the preview.`);
    const speaking = lines.reduce((count, { speaker }) => (speaker ? count.set(speaker, (count.get(speaker) ?? 0) + 1) : count), new Map());
    if (speaking.size) console.log(`  Two microphones: ${[...speaking].map(([who, many]) => `${many} line${many === 1 ? '' : 's'} to ${who}`).join(', ')}, by the side that is louder. Read whether that fits; --camera ${[...speaking.keys()].at(-1)}=3,7 corrects it`);
    if (mixed) console.log(`  Left and right hear both people equally loud, so only the words tell who speaks: give the lines to the other source with --camera`);
  }
  const mute = [];
  for (const [name, own] of Object.entries(edit.sources)) if (own.sound !== false && !sources.has(name)) { const { kind, audio } = await openMedia(path.resolve(folder, own.file)); if (kind === 'film' && audio.length) mute.push(name); }
  if (mute.length) console.log(`Without a transcript, so taken as pictures to lay on top: ${mute.slice(0, 12).join(', ')}${mute.length > 12 ? ` and ${mute.length - 12} more` : ''}. When somebody speaks in one of them, get its words first`);
  const missing = [...sources.values()].flatMap(({ lines }) => lines.filter((line) => line.noise && line.to - line.from > 1.8));
  if (missing.length) console.log(`The transcript says nothing for ${clock(missing.reduce((sum, line) => sum + line.to - line.from, 0))} in which something sounds like speech (from ${stamp(missing[0].from)}, lines ${missing.slice(0, 12).map((line) => line.n).join(', ')}${missing.length > 12 ? ' …' : ''}): is it complete? These places are not in the cut`);
  for (const [name, { lines, tone }] of sources) {
    const unheard = lines.filter((line) => line.unheard).map((line) => line.n);
    if (unheard.length) console.log(`${path.basename(tone.file)} was not running during line ${unheard.join(', ')}: they are silent in the film. Untick them, or let them be heard through the camera: add "${name}-own": { "file": ${JSON.stringify(edit.sources[name].file)} } to sources, then node rough-cut.mjs ${show(out)} --camera ${name}-own=${unheard.join(',')}`);
  }
  const invented = [...sources.values()].flatMap(({ lines }) => lines.filter((line) => line.invented));
  if (invented.length) console.log(`Words where nothing like speech is heard, probably invented by the transcription: ${invented.slice(0, 6).map((line) => `line ${line.n} "${textOf(line.words).slice(0, 40)}"`).join(', ')}${invented.length > 6 ? ` and ${invented.length - 6} more` : ''}. Untick them in the paper`);
  for (const note of fillers.notes()) console.log(note);
  report(film, sources, out);
  const target = paperBeside(out);
  fs.writeFileSync(target, paper(readEdit(out), sources, target));
  console.log(`\nWrote ${show(out)} and ${show(target)}. ${[...sources.values()].some(({ words }) => words) ? `Read ${show(target)} from beginning to end, decide in it, then: node rough-cut.mjs --apply ${show(target)}`
    : `There is no transcript, so nobody can decide by reading yet. Either make one (references/captions.md), put it beside the recording under the same name and run this again with --force, or let somebody who speaks the language write the words behind the lines of ${show(target)}, with a preview beside it; then: node rough-cut.mjs --apply ${show(target)}`}`);
  return 0;
}

/** --size, --for and --max as fields of "output". */
function wantedOutput({ size, for: purpose, max }) {
  return { ...(size ? { size } : {}), ...(purpose ? { for: purpose } : {}), ...(max ? { max: toSeconds(max) } : {}) };
}

/** The words of --fillers. They go only where they stand free: a word cut off in the middle is worse than an "um". */
function fillersOf({ fillers }) {
  const list = new Set((fillers ?? '').split(',').map(bare).filter(Boolean));
  const [gone, stuck] = [[], []];
  return {
    /** true for every word that goes. `at` = number of the first of them among the words of the source. */
    out: (source, words, at) => words.map((word, i) => {
      if (!list.has(bare(word.text))) return false;
      const free = word.exact && source.free(at + i - 1) && source.free(at + i);
      (free ? gone : stuck).push(`${bare(word.text)} ${stamp(word.start)}`);
      return free;
    }),
    notes: () => [...(gone.length ? [`Taken out: ${gone.length} × ${[...list].join(', ')}`] : []),
      ...(stuck.length ? [`Left in, because they run into the next word or have no exact time: ${stuck.slice(0, 12).join(', ')}${stuck.length > 12 ? ` and ${stuck.length - 12} more` : ''}`] : []),
      ...(list.size && !gone.length && !stuck.length ? [`None of these words is in the cut: ${[...list].join(', ')}`] : [])],
  };
}

/** Keeps the cut that was there before: a person may have worked on it. */
function save(file, edit) {
  if (fs.existsSync(file)) fs.copyFileSync(file, file.replace(/\.json$/i, '.old.json'));
  writeJson(file, edit);
}

/** What the first cut cannot decide: sentences that were said twice, and jumps inside a sentence. */
function report(film, sources) {
  const twice = [...sources.values()].flatMap(({ lines }) => lines.filter((line) => line.again).map((line) => `${line.n} and ${line.again}`));
  if (twice.length) console.log(`Said twice, choose one: ${twice.slice(0, 20).join(', ')}`);
  // Not those that are dealt with already: another picture lies on them, the size changes, or there is a transition.
  const hidden = (piece, before) => piece.join.crossfade || piece.join.black || Math.abs(Math.log(piece.zoom[0] / before.zoom[1])) > 0.09
    || film.over.some((top) => top.kind !== 'html' && !top.box && top.opacity === 1 && top.start < piece.start && top.start + top.frames > piece.start);
  const inside = film.pieces.filter((piece, i) => i && !piece.continues && lineOf(piece.id) && lineOf(piece.id) === lineOf(film.pieces[i - 1].id) && !hidden(piece, film.pieces[i - 1]));
  if (inside.length) console.log(`${inside.length === 1 ? 'A cut' : `${inside.length} cuts`} inside a sentence, where the picture jumps: ${inside.slice(0, 24).map((piece) => piece.id).join(', ')}${inside.length > 24 ? ' …' : ''}. Lay another picture over it (over), or change the size of the picture there (zoom)`);
}

// ------------------------------------------------------------------------------------------------ what was said, and where it may be cut

/** For every source of speech: words, sentences, and the moments between words. */
async function speech(edit, folder, settings) {
  const [sources, recordings] = [new Map(), new Map()];
  for (const [name, own] of Object.entries(edit.sources ?? {})) {
    const file = path.resolve(folder, own.file ?? '');
    if (!own.file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) throw new UserError(`sources.${name}.file: no such file ${show(file)}`);
    recordings.set(name, await openMedia(file));
  }
  // An upright film gets less air: nobody has sat down to watch it.
  const size = (settings.size ?? edit.output?.size)?.split('x').map(Number) ?? (({ width, height } = {}) => [width, height])([...recordings.values()].find(({ video }) => video)?.video);
  const { language, before = isTall(...size) ? 0.1 : 0.15, after = isTall(...size) ? 0.2 : 0.4 } = settings;
  const pause = settings.pause ?? before + after + 0.15;
  const said = allWords(edit, folder, language ? { language } : {});
  let n = 0;
  for (const [name, own] of Object.entries(edit.sources ?? {})) {
    const media = recordings.get(name);
    if (media.kind !== 'film') continue; // a recorder is heard through its camera, a narrator goes into sounds
    const words = said.get(name)?.filter((word) => word.start < media.duration - 0.05) ?? null;
    const heard = own.sound?.file ? await openMedia(path.resolve(folder, own.sound.file)) : media;
    // A picture without a transcript next to sources that have one is material to lay on top, not a speaker.
    if (own.sound === false || !heard.audio.length || (!words && said.size)) continue;
    const { levels, left, right } = await levelsOf(heard, own.sound ?? {}, media.duration, path.join(folder, '.cache'));
    const { floor, speech: loud, threshold, stretches } = speechIn(levels);
    if (words) settle(words, stretches);
    // A quiet word that the threshold missed still counts as speech, or it would be cut off. But the times of a recogniser run
    // into the pauses: where the sound of a word begins clearly later, or ends clearly earlier, the sound counts.
    const known = (words ?? []).filter((word) => word.exact).map((word) => {
      const [from, to] = [word.start + 0.03, Math.min(word.end - 0.03, word.start + 0.35 + 0.08 * word.text.length)];
      const heard = stretches.filter(([a, b]) => b > from && a < to);
      return [heard.length && heard[0][0] - from > 0.15 ? heard[0][0] - 0.1 : from, heard.length && to - heard.at(-1)[1] > 0.15 ? heard.at(-1)[1] + 0.1 : to];
    }).filter(([a, b]) => b > a);
    // A cut that saves less than 0.15 s is a jump for nothing.
    const groups = joined([...stretches, ...known].sort((a, b) => a[0] - b[0]), Math.max(pause, before + after + 0.15));
    const groupAt = (time) => { let best = 0; for (let i = 0; i < groups.length; i += 1) { if (time >= groups[i][0] && time <= groups[i][1]) return i; if (Math.abs(time - groups[i][0]) < Math.abs(time - groups[best][0])) best = i; } return best; };
    const place = (words ?? []).map((word) => groupAt((word.start + word.end) / 2));
    for (let i = 1; i < place.length; i += 1) place[i] = Math.max(place[i], place[i - 1]);

    // Around a group stays some room, but never more than the pause has: two pieces must not show the same moment twice.
    const start = (g) => Math.max(0, groups[g][0] - Math.min(before, (g ? groups[g][0] - groups[g - 1][1] : Infinity) * (before / (before + after || 1))));
    const end = (g) => Math.min(media.duration, groups[g][1] + Math.min(after, (g + 1 < groups.length ? groups[g + 1][0] - groups[g][1] : Infinity) * (after / (before + after || 1))));
    /** The quietest 30 ms between two moments. */
    const quietest = (from, to) => {
      const [a, b] = [Math.max(1, Math.round(from / STEP)), Math.min(levels.length - 2, Math.round(to / STEP))];
      let [best, at] = [Infinity, Math.round((a + b) / 2)];
      for (let i = a; i <= b; i += 1) { const sum = levels[i - 1] + levels[i] + levels[i + 1]; if (sum < best) { best = sum; at = i; } }
      return { time: (at + 0.5) * STEP, level: best / 3 };
    };
    /** Where the film may be cut between word i and the next: { out, in, level }; null when their exact place is not known. */
    const between = (i) => {
      if (i < 0) return { out: 0, in: start(place[0] ?? 0), level: -120 };
      if (i >= words.length - 1) return { out: end(place[words.length - 1]), in: media.duration, level: -120 };
      const [a, b] = [words[i], words[i + 1]];
      if (place[i] !== place[i + 1]) return { out: end(place[i]), in: start(place[i + 1]), level: -120 };
      if (a.exact && b.exact) { const { time, level } = quietest(Math.max((a.start + a.end) / 2, Math.min(a.end, b.start) - 0.06), Math.min((b.start + b.end) / 2, Math.max(a.end, b.start) + 0.06)); return { out: time, in: time, level }; }
      // Without word times only a real stop near the expected place will do.
      const stops = stretches.slice(1).map(([next], k) => [stretches[k][1], next]).filter(([from, to]) => to - from >= 0.08 && Math.abs((from + to) / 2 - a.end) < 0.7).sort((p, q) => Math.abs(p[0] - a.end) - Math.abs(q[0] - a.end));
      if (!stops.length) return null;
      const { time, level } = quietest(...stops[0]);
      return { out: time, in: time, level };
    };
    // The same words must not come twice: they belong to the camera with the transcript, else to the first that hears this recording.
    const [tape, tone] = [tapeOf(own, edit, folder), toneOf(own, folder)];
    const twin = [...sources.values()].find((other) => !other.borrowed && other.tape.file === tape.file);
    const [mine, its] = [own, edit.sources[twin?.name]].map((source) => source?.sound?.transcript && path.resolve(folder, source.sound.transcript));
    if (mine && its && mine !== its) throw new UserError(`${twin.name} and ${name} hear the same recording and name two transcripts of it. One is needed, of the whole conversation: make it from ${path.basename(tone.file)} and name it in both.`);
    const borrowed = !!twin || recordings.get(said.get(name)?.from)?.kind === 'film';
    const source = { name, media, words, tape, tone, borrowed, side: own.sound?.side, clear: loud - floor, spoken: groups.reduce((sum, [a, b]) => sum + b - a, 0), between, start, end, place, threshold, free: (i) => { const cut = between(i); return !!cut && cut.level < threshold; } };

    const lines = [];
    if (source.borrowed) { sources.set(name, { ...source, lines }); continue; } // the same words belong to another camera already
    if (!words) groups.forEach((_, g) => lines.push({ words: [], group: g }));
    else {
      let from = 0;
      for (let i = 0; i < words.length; i += 1) {
        const last = i === words.length - 1;
        const gap = last ? 0 : place[i] === place[i + 1] ? 0 : groups[place[i + 1]][0] - groups[place[i]][1];
        const long = words[i].end - words[from].start;
        // A sentence is a line. Transcripts without full stops are divided at pauses instead.
        if (last || ((words[i].after === 3 || gap > 1 || (gap && long > 7) || (long > 14 && words[i].after > 0)) && between(i))) { lines.push({ words: words.slice(from, i + 1), at: from }); from = i + 1; }
      }
      const busy = new Set(place);
      groups.forEach(([a, b], g) => { if (!busy.has(g) && b - a > 0.3) lines.push({ words: [], group: g, noise: true }); });
      const begin = (line) => (line.words.length ? line.words[0].start : groups[line.group][0]);
      lines.sort((a, b) => begin(a) - begin(b));
    }
    for (const line of lines) {
      line.n = n += 1;
      line.source = name;
      const [first, last] = [line.words[0]?.start, line.words.at(-1)?.end];
      // The camera ran before the recorder was switched on, or after it was switched off.
      line.unheard = first < tone.offset - 0.2 || last > tone.offset + heard.duration / tone.ratio + 0.2;
      // Whisper writes whole sentences for silence and music.
      line.invented = line.words.length > 0 && !line.unheard && stretches.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, last) - Math.max(a, first)), 0) < 0.2 * (last - first);
      [line.from, line.to] = line.words.length ? [between(line.at - 1).in, between(line.at + line.words.length - 1).out] : [start(line.group), end(line.group)];
    }
    // Nearly the same words again within the next lines: probably another take of the same sentence.
    const opening = (line) => line.words.map((word) => bare(word.text)).filter(Boolean).slice(0, 12);
    lines.forEach((line, i) => {
      const one = opening(line);
      const other = lines.slice(i + 1, i + 5).find((next) => { const two = opening(next); const same = matched(one, two).length; return same >= 4 && same >= 0.6 * Math.min(one.length, two.length); });
      if (other) line.again = other.n;
    });
    sources.set(name, { ...source, lines, left, right });
  }
  for (const source of sources.values()) if (!source.borrowed && source.right) speakers(source, [...sources.values()].filter((other) => other.tone.file === source.tone.file));
  const alone = [...recordings].filter(([name, { kind }]) => kind === 'sound' && ![...sources.values()].some(({ tone }) => tone.file === recordings.get(name).file)).map(([name]) => name);
  if (!sources.size) throw new UserError(alone.length ? `${alone.join(', ')}: sound without a picture. Did a camera run beside it? sync.mjs finds where it belongs. If not: put cards and stills into pieces and this file into sounds.` : 'None of the sources has sound to work with.');
  const lost = alone.filter((name) => said.has(name));
  if (lost.length) console.log(`${lost.join(', ')}: somebody speaks, but there is no picture, so it is not in the cut. If a camera ran beside it, run sync.mjs first; a narrator goes into "sounds"`);
  return sources;
}

/**
 * Two people, each with a microphone on one side of the same recording: a line belongs to the source whose side is louder in
 * it. The microphones need not be equally loud, because the lines are compared with each other: they fall into two groups.
 */
function speakers(source, all) {
  const [one, two] = ['left', 'right'].map((side) => all.find((other) => other.side === side));
  const lines = source.lines.filter((line) => !line.noise);
  if (!one || !two || !lines.length) return;
  const power = (row, { from, to }) => 10 * Math.log10(row.slice(Math.round(from / STEP), Math.round(to / STEP)).reduce((sum, level) => sum + 10 ** (level / 10), 1e-12));
  const lead = lines.map((line) => power(source.left, line) - power(source.right, line));
  let groups = [Math.max(...lead), Math.min(...lead)];
  for (let turn = 0; turn < 8; turn += 1) groups = groups.map((own, k) => { const near = lead.filter((value) => Math.abs(value - own) <= Math.abs(value - groups[1 - k])); return near.reduce((sum, value) => sum + value, 0) / near.length; });
  source.mixed = groups[0] - groups[1] < 6; // both microphones hear both people: only the words tell who speaks
  if (!source.mixed) lines.forEach((line, i) => { line.speaker = Math.abs(lead[i] - groups[0]) <= Math.abs(lead[i] - groups[1]) ? one.name : two.name; });
}

/** The same moment shown and heard by another source that hears the same recording: { ...piece, source, from, to }. */
function seenBy(piece, own, other, name) {
  const move = (time) => round((((typeof time === 'string' ? seconds(time) : time) - own.offset) * own.ratio) / other.ratio + other.offset);
  const { focus, zoom, fit, keep, ...rest } = piece;
  return { ...rest, source: name, from: move(piece.from ?? 0), ...(piece.to === undefined ? {} : { to: move(piece.to) }) };
}

/** A line of the paper as pieces: one, or more when a pause or words inside it go. keep = one true or false for every word. */
function partsOf(source, line, keep, says = (from, to) => textOf(line.words.slice(from, to + 1))) {
  const name = (k) => (k ? `${line.n}${String.fromCharCode(97 + k)}` : line.n);
  const piece = (k, from, to, text) => ({ id: name(k), source: line.source, from: round(from), to: round(to), ...(text ? { says: text } : {}) });
  if (!line.words.length) return [piece(0, line.from, line.to)];
  const runs = [];
  line.words.forEach((_, k) => {
    if (!keep[k]) return;
    const i = line.at + k;
    const last = runs.at(-1);
    if (last && last.to === i - 1 && source.place[i] === source.place[i - 1]) last.to = i; else runs.push({ from: i, to: i });
  });
  return runs.map(({ from, to }, k) => {
    const [cutIn, cutOut] = [source.between(from - 1), source.between(to)];
    return piece(k, cutIn?.in ?? line.from, cutOut?.out ?? line.to, says(from - line.at, to - line.at));
  });
}

// ------------------------------------------------------------------------------------------------ the paper

function paper(edit, sources, target) {
  const film = edit.pieces.filter((piece) => piece.source && sources.has(piece.source));
  const lines = [];
  for (const piece of film) {
    const last = lines.at(-1);
    const [from, to] = [piece.from ?? 0, piece.to].map((time) => (typeof time === 'string' ? seconds(time) : time ?? 0));
    if (last && lineOf(piece.id) && lineOf(piece.id) === lineOf(last.id)) { last.to = to; last.says = [last.says, piece.says].filter(Boolean).join(/[\s.,?!]$/.test(last.says) || /^[\u0000-\u0eff]/.test(piece.says ?? '') ? ' ' : ''); } else lines.push({ id: piece.id, source: piece.source, from, to, says: piece.says ?? '', in: true });
  }
  const used = new Set(lines.map((line) => lineOf(line.id)));
  // What is not in the film stands where it was said, so that it can be taken back. The same moment may be shown by another camera.
  const moment = (name, time) => { const { file, offset, ratio } = sources.get(name).tape; return [file, (Number(time) - offset) * ratio]; };
  for (const source of sources.values()) for (const line of source.lines) {
    const [tape, from] = moment(line.source, line.from);
    const to = moment(line.source, line.to)[1];
    if (film.some((piece) => { const [other, start] = moment(piece.source, piece.from ?? 0); return other === tape && start < to - 0.1 && moment(piece.source, piece.to ?? Infinity)[1] > from + 0.1; })) continue;
    let id = line.n;
    while (used.has(String(id))) id += 1000;
    used.add(String(id));
    const same = lines.map((other) => { const [file, start] = moment(other.source, other.from); return file === tape ? start : null; });
    const after = same.findLastIndex((start) => start !== null && start < from);
    const name = line.speaker ?? line.source;
    lines.splice(after < 0 ? Math.max(0, same.findIndex((start) => start !== null)) : after + 1, 0, { ...seenBy({ id, from: line.from, to: line.to }, source.tape, sources.get(name).tape, name), says: textOf(line.words), in: false, noise: line.noise });
  }
  const all = [...sources.values()].flatMap((source) => source.lines);
  const again = new Map(all.filter((line) => line.again).map((line) => [String(line.n), line.again]));
  const [invented, unheard] = ['invented', 'unheard'].map((key) => new Set(all.filter((line) => line[key]).map((line) => String(line.n))));
  const text = lines.map((line) => `- [${line.in ? 'x' : ' '}] **${line.id}** ${line.source} ${stamp(line.from)}–${stamp(line.to)} ${line.says || '(no words)'}${again.has(lineOf(line.id)) ? ` *(said again in ${again.get(lineOf(line.id))})*` : ''}${invented.has(lineOf(line.id)) ? ' *(nothing like speech is heard here: invented by the program?)*' : ''}${unheard.has(lineOf(line.id)) && edit.sources[line.source]?.sound?.file ? ' *(the recorder was not running: silent)*' : ''}${line.noise ? (line.to - line.from > 1.8 ? ' *(missing in the transcript?)*' : ' *(a sound without words: cough, laugh, door?)*') : ''}`);
  return `# Paper edit: ${edit.title ?? 'film'}

- \`[x]\` is in the film, \`[ ]\` is not. The order of the lines is the order of the film: move them freely.
${[...sources.values()].some(({ words }) => words) ? '- Delete words inside a line to cut them out. Correct a word that was heard wrongly by writing the right one in its place. Words that nobody said cannot be added.'
    : '- Nobody has written down yet what is said. Write the words of every line in place of (no words), exactly as they are spoken: they become the captions. The strip under the preview shows the number of the line.'}
- Leave number, name and times as they are. Then run: \`node rough-cut.mjs --apply ${show(target)}\`

${text.join('\n')}
`;
}

/** What was written from one letter to another, with its capitals, spaces and signs. */
function part(written, from, to) {
  let [count, out] = [0, ''];
  for (const sign of written) {
    const many = bare(sign).length;
    if (count >= from && (count < to || (!many && count === to)) && (many || out || !from)) out += sign;
    count += many;
  }
  return out.trim();
}

/**
 * Which of the spoken words are still in the line that a person edited: { keep: [true, false …], says(from, to), never, corrected }.
 * Works on letters, so it does not matter whether the language puts spaces between its words.
 */
function compare(words, written) {
  const [units, letters] = [words.map((word) => bare(word.text)), bare(written)];
  // best[i][p] = most letters that the words from i on can explain of the text from p on
  const best = Array.from({ length: units.length + 1 }, () => new Int32Array(letters.length + 1));
  const fits = (i, p) => units[i] && letters.startsWith(units[i], p);
  const worth = (i, p) => 10 * units[i].length - 1 + best[i + 1][p + units[i].length];
  for (let i = units.length - 1; i >= 0; i -= 1) for (let p = letters.length; p >= 0; p -= 1) best[i][p] = Math.max(best[i + 1][p], p < letters.length ? best[i][p + 1] : 0, fits(i, p) ? worth(i, p) : 0);
  const keep = words.map(() => false);
  const at = []; // for every word that stays: its first letter in the text
  const [never, corrected] = [[], []];
  let [i, p, gone, extra] = [0, 0, [], 0]; // since the last word that is right: words that went, letters that came
  const judge = () => {
    const text = part(written, p - extra, p);
    if (extra && gone.length && extra <= 3 * gone.reduce((sum, k) => sum + units[k].length, 0) + 3) {
      for (const k of gone) [keep[k], at[k]] = [true, p - extra];
      corrected.push(`${textOf(gone.map((k) => words[k]))} → ${text}`);
    } else if (extra) never.push(text);
    [gone, extra] = [[], 0];
  };
  while (i < units.length || p < letters.length) {
    if (i < units.length && fits(i, p) && best[i][p] === worth(i, p)) { judge(); [keep[i], at[i]] = [true, p]; p += units[i].length; i += 1; } else if (i < units.length && best[i][p] === best[i + 1][p]) { gone.push(i); i += 1; } else { extra += 1; p += 1; }
  }
  judge();
  const says = (from, to) => part(written, at[from], at.slice(to + 1).find((place) => place > at[from]) ?? letters.length);
  return { keep, says, never, corrected };
}

async function applyPaper(file, settings, values) {
  const written = readText(file);
  if (!/\.md$/i.test(file)) throw new UserError(`--apply ${show(file)}: name the paper, a file that ends in .md.`);
  const home = path.resolve(path.dirname(file), path.basename(file) === 'paper.md' ? 'edit.json' : `${path.basename(file).replace(/-paper\.md$|\.md$/, '')}.json`);
  const edit = readEdit(home);
  const sources = await speech(edit, path.dirname(home), settings);
  const rows = written.split(/\r?\n/).map((row, i) => ({ row, place: `line ${i + 1}` })).filter(({ row }) => /^\s*[-*]\s*\[.?\]/.test(row));
  if (!rows.length) throw new UserError(`${show(file)} has no lines like "- [x] **1** talk 00:01.20–00:04.80 words".`);
  const [pieces, problems, notes, mentioned] = [[], [], [], new Set()];
  for (const { row, place } of rows) {
    const [, tick, id, name, from, to, rest] = row.match(LINE) ?? [];
    if (!id) { problems.push(`${place}: number, name or times are damaged: ${row.trim().slice(0, 70)}`); continue; }
    const source = sources.get(name);
    if (!source) { problems.push(`${place}: there is no source "${name}" (there is ${[...sources.keys()].join(', ')})`); continue; }
    if (mentioned.has(id)) { problems.push(`${place}: number ${id} stands there twice`); continue; }
    mentioned.add(id);
    if (!tick.trim()) continue;
    const says = rest.replace(/\s*\*\([^)]*\)\*/g, '').replace(/~~.*?~~/g, ' ').replace(/^\(no words\)$/, '').trim();
    const range = [seconds(from), seconds(to)];
    const old = edit.pieces.filter((piece) => lineOf(piece.id) === lineOf(id) && piece.source === name);
    // The same words: the line keeps the pieces it has, with everything that was adjusted since. Only commas and capitals are taken over.
    if (old.length && bare(says) === bare(old.map((piece) => piece.says ?? '').join(' '))) {
      let letter = 0;
      pieces.push(...old.map((piece) => { const [first, many] = [letter, bare(piece.says ?? '').length]; letter += many; return many ? { ...piece, says: part(says, first, letter) } : piece; }));
      continue;
    }
    const at = source.words?.findIndex((word) => (word.start + word.end) / 2 > range[0]) ?? -1;
    const words = at < 0 ? [] : source.words.slice(at).filter((word) => (word.start + word.end) / 2 < range[1]);
    const line = { n: Number.isNaN(Number(id)) ? id : Number(id), source: name, words, at, from: range[0], to: range[1] };
    // Nobody knows the words of this stretch but the person who wrote them here.
    if (!words.length) { const [piece] = partsOf(source, line, []); pieces.push({ ...piece, ...old[0], says: says || undefined }); continue; }
    const { keep, says: text, never, corrected } = compare(words, says);
    if (never.length) problems.push(`${place}: "${never.join('", "')}" was not said there. Only words of the recording can stay in the film; for a corrected spelling write the new word in the place of the old one`);
    if (!keep.some(Boolean)) { notes.push(`${id} has no words left and is out of the film`); continue; }
    const cuts = keep.flatMap((kept, k) => (k && kept !== keep[k - 1] ? [line.at + k - 1] : []));
    if (cuts.some((i) => !source.between(i))) { problems.push(`${place}: the transcript has no word times, and there is no stop in the speech where words were deleted. Leave the line whole, or set from and to in edit.json by hand`); continue; }
    if (corrected.length) notes.push(`${id}: ${corrected.join(', ')} is taken as a corrected spelling. It changes the captions, not the sound; for the whole film write it into "fixes"`);
    const hard = cuts.filter((i) => source.between(i).level > source.threshold);
    if (hard.length) notes.push(`${id}: cut without a stop between the words (${hard.map((i) => `after "${source.words[i].text}"`).join(', ')}): somebody should listen to it`);
    const parts = partsOf(source, line, keep, text);
    const [first] = old;
    pieces.push(...parts.map((part, k) => (k || !first ? part : { ...first, ...part })));
  }
  if (problems.length) throw new UserError(`${show(file)}: nothing was changed.\n  - ${problems.join('\n  - ')}`);
  if (!pieces.length) throw new UserError(`${show(file)}: no line is ticked.`);
  return finish(home, edit, pieces, mentioned, notes, values, sources);
}

/** Pieces that the paper does not know (titles, photos) stay behind the piece they followed. */
async function finish(home, edit, pieces, mentioned, notes, values, sources, divided = new Map()) {
  edit.pieces.forEach((piece, i) => {
    if (mentioned.has(lineOf(piece.id)) || mentioned.has(String(piece.id)) || pieces.includes(piece)) return;
    let at = -1;
    for (let k = i - 1; k >= 0 && at < 0; k -= 1) at = pieces.findLastIndex((other) => String(other.id) === String(edit.pieces[k].id) || (lineOf(other.id) && lineOf(other.id) === lineOf(edit.pieces[k].id)));
    pieces.splice(at + 1, 0, piece);
  });
  if (pieces[0].join) { const { join, ...rest } = pieces[0]; pieces[0] = rest; notes.push(`${rest.id} is now the first piece, so its ${Object.keys(join).join(' and ')} is gone`); }
  const alive = new Set(pieces.map((piece) => String(piece.id)));
  const attached = (key) => edit[key]?.filter((item, i) => {
    if (item.piece === undefined || alive.has(String(item.piece))) return true;
    notes.push(`${key}[${i}] hung on piece ${item.piece}, which is gone, and went with it: ${JSON.stringify(item)}`);
    return false;
  });
  const out = path.resolve(values.out ?? home);
  const moved = path.relative(path.dirname(out), path.dirname(home));
  if (moved) throw new UserError(`--out has to be in ${show(path.dirname(home))}: the paths in the file count from there.`);
  if (out !== home && fs.existsSync(out) && !values.force) throw new UserError(`${show(out)} exists. Choose another --out or --force.`);
  const output = { ...edit.output, ...wantedOutput(values) };
  const had = await planEdit(home);
  let next = { ...edit, ...(out === home ? {} : { captions: undefined }), output: Object.keys(output).length ? output : undefined, pieces, over: attached('over'), sounds: attached('sounds') };
  const [wide, high] = (output.size ?? `${had.width}x${had.height}`).split('x').map(Number);
  if (Math.abs(Math.log((wide / high) / (had.width / had.height))) > 0.02) next = reshaped(next, notes);
  if (out !== home && edit.title) notes.push(`the title is still "${edit.title}": players show it, so give this film its own`);
  save(out, next);
  let film = await planEdit(out);
  // Which layer of the old film each layer of the new one was.
  const from = (edit.over ?? []).flatMap((item, i) => (next.over && (item.piece === undefined || alive.has(String(item.piece))) ? [i] : []));
  if (onCuts(had, film, next.over, from, divided)) { writeJson(out, next); film = await planEdit(out); }
  console.log(`${clock(had.duration, true).slice(0, -2)} → ${clock(film.duration, true).slice(0, -2)}, ${film.pieces.length} pieces, ${cutsOf(film)} cuts`);
  if (notes.length) console.log(notes.map((note) => `  - ${note}`).join('\n'));
  if (sources) report(film, new Map());
  if (film.warnings.length) console.log(film.warnings.map((note) => `  - ${note}`).join('\n'));
  const over = film.max ? film.duration - film.max : 0;
  if (over > 0.02 && over < film.duration / 3) console.log(`What every piece takes:\n${film.pieces.slice(0, 60).map((piece) => `  ${piece.id.padStart(4)} ${film.time(piece.frames).toFixed(1).padStart(5)} s  ${piece.says.slice(0, 80)}`).join('\n')}`);
  console.log(`\nWrote ${show(out)}. Next: node render-edit.mjs ${show(out)} --preview`);
  return 0;
}

/** The same film in another shape: crops, sizes and boxes were made for the old one. What has to be seen ("keep") stays true. */
function reshaped(edit, notes) {
  const changed = [];
  const free = (item, name) => {
    const { fit, focus, zoom, box, ...rest } = item;
    if ([fit, focus, zoom, box].some((value) => value !== undefined)) changed.push(name);
    return rest;
  };
  // A source that is shown a little larger hides a line at its edge. That is true in every shape.
  const source = (item, name) => (item.zoom <= 1.05 ? { ...free({ ...item, zoom: undefined }, name), zoom: item.zoom } : free(item, name));
  const next = { ...edit, sources: edit.sources && Object.fromEntries(Object.entries(edit.sources).map(([name, item]) => [name, source(item, name)])), pieces: edit.pieces.map((item) => free(item, `piece ${item.id}`)), over: edit.over?.map((item, i) => free(item, `over[${i}]`)) };
  if (changed.length) notes.push(`another shape, so "fit", "focus", "zoom" and "box" are gone from ${changed.slice(0, 16).join(', ')}${changed.length > 16 ? ` and ${changed.length - 16} more` : ''}. Say what has to be seen with "keep", then look at render-edit.mjs … --frames`);
  return next;
}

/**
 * A picture on top that ended on a cut ends on the same cut of the new film, also when its sentence got shorter: the speaker
 * would flash up behind it for three frames. from[i] = number that layer i had in the old film. true when one was changed.
 */
function onCuts(had, film, over, from, divided) {
  let moved = false;
  for (const layer of film.over) {
    const item = over[layer.index];
    const old = had.over.find((other) => other.index === from[layer.index]);
    if (!old || (item.for === undefined && item.to === undefined)) continue;
    const under = had.pieces.find((piece) => Math.abs(piece.start + piece.frames - old.start - old.frames) <= 5 && piece.start < old.start + old.frames);
    const last = under && (divided.get(under.id)?.all.at(-1).id ?? under.id);
    const piece = film.pieces.find(({ id }) => id === String(last));
    const wanted = piece ? piece.start + piece.frames - layer.start : 0;
    const enough = layer.kind !== 'film' || film.time(wanted) * layer.speed <= layer.media.duration - layer.from;
    // On the end of another piece only when that piece still follows as it did.
    const far = under?.id !== String(item.piece) && Math.abs(wanted - layer.frames) > film.count(1);
    if (wanted === layer.frames || wanted < film.count(0.3) || !enough || far) continue;
    if (item.to === undefined) item.for = round(film.time(wanted)); else item.to = round(layer.from + film.time(wanted) * layer.speed);
    moved = true;
  }
  return moved;
}

/** The same sentences with less air, or without their fillers. What was set in a piece stays in all of its parts; `divided` learns which they are. */
function tighten(edit, pieces, sources, notes, { closer, fillers, divided }) {
  const time = (value) => (typeof value === 'string' ? seconds(value) : value);
  const taken = new Set(edit.pieces.map((piece) => String(piece.id)));
  const next = (id) => { const name = Array.from({ length: 25 }, (_, k) => `${lineOf(id) ?? id}${String.fromCharCode(98 + k)}`).find((other) => !taken.has(other)); taken.add(name); return name; };
  const silent = [];
  const cut = pieces.flatMap((piece) => {
    const source = sources.get(piece.source);
    if (!source || piece.freeze || piece.html || piece.card) return [piece];
    const [from, to] = [time(piece.from ?? 0), time(piece.to ?? source.media.duration)];
    const at = source.words?.findIndex((word) => (word.start + word.end) / 2 > from) ?? -1;
    const words = at < 0 ? [] : source.words.slice(at).filter((word) => (word.start + word.end) / 2 < to);
    if (!words.length) { silent.push(piece.id); return [piece]; }
    const { keep, says } = compare(words, piece.says ?? textOf(words));
    const out = fillers.out(source, words, at).map((free, i) => free && keep[i]);
    if (!closer && !out.some(Boolean)) return [piece];
    const text = (first, last) => {
      const line = out[last + 1] ? says(first, last).replace(/\S+$/, (word) => bridged(word, source.words.language ?? languageOf(word))) : says(first, last);
      return first && out.slice(0, first).every(Boolean) && /^\p{Lu}/u.test(words[0].text) ? line[0].toUpperCase() + line.slice(1) : line;
    };
    const stays = keep.map((kept, i) => kept && !out[i]);
    if (!stays.some(Boolean)) return [];
    const parts = partsOf(source, { n: piece.id, source: piece.source, words, at, from, to }, stays, piece.says ? text : undefined);
    // Only the fillers go: the ends that somebody has set stay where they are.
    if (!closer) { if (stays[0]) parts[0].from = round(from); if (stays.at(-1)) parts.at(-1).to = round(to); }
    const all = parts.map((part, k) => { const { join, ...rest } = piece; return { ...rest, ...(k || !join ? {} : { join }), ...part, id: k ? next(piece.id) : piece.id }; });
    divided.set(String(piece.id), { from, speed: piece.speed ?? 1, all });
    return all;
  });
  // What hangs on a piece stays on the word it was laid on.
  for (const key of ['over', 'sounds']) edit[key] = edit[key]?.map((item) => {
    const own = divided.get(String(item.piece));
    if (!own || !(time(item.at) > 0)) return item;
    const moment = own.from + time(item.at) * own.speed;
    const home = own.all.find((part) => part.to > moment) ?? own.all.at(-1);
    return { ...item, piece: home.id, at: round((moment - home.from) / own.speed) };
  });
  if (silent.length && closer) notes.push(`${silent.join(', ')}: no words are known there, so the pauses stayed`);
  notes.push(...fillers.notes());
  return cut;
}

/** Decisions by number: --drop, --order, --camera; less air between the words: --pause, --before, --after, --fillers; another shape: --size, --for, --max. */
async function change(home, values, settings) {
  const edit = readEdit(home);
  const names = edit.pieces.map((piece) => String(piece.id));
  const pick = (text) => text.split(',').map((part) => part.trim()).filter(Boolean).flatMap((part) => {
    const [, from, to] = part.match(/^(\d+)-(\d+)$/) ?? [];
    const found = edit.pieces.filter((piece) => (from ? Number(lineOf(piece.id)) >= Number(from) && Number(lineOf(piece.id)) <= Number(to) : String(piece.id) === part || (/^\d+$/.test(part) && lineOf(piece.id) === part)));
    if (!found.length) throw new UserError(`There is no piece ${part}. There are ${names.slice(0, 30).join(', ')}${names.length > 30 ? ' …' : ''}`);
    return found;
  });
  let { pieces } = edit;
  const notes = [];
  if (values.camera) for (const text of values.camera) {
    const [camera, list] = text.split('=');
    const target = edit.sources?.[camera];
    if (!target || !list) throw new UserError(`--camera ${text}: write a name from sources and numbers, for example camB=5,9-11.`);
    const tape = tapeOf(target, edit, path.dirname(home));
    const chosen = new Set(pick(list));
    pieces = pieces.map((piece) => {
      if (!chosen.has(piece)) return piece;
      const own = tapeOf(edit.sources[piece.source] ?? { file: piece.source }, edit, path.dirname(home));
      // Both cameras must hear the same recording: only then is the same moment known in both.
      if (own.file !== tape.file) throw new UserError(`${piece.source} and ${camera} do not share one sound file, so nobody knows how they lie side by side. Run sync.mjs for both of them with the same recording.`);
      return seenBy(piece, own, tape, camera);
    });
  }
  const renamed = new Map(edit.pieces.map((piece, i) => [piece, pieces[i]]));
  if (values.drop) { const gone = new Set(pick(values.drop)); pieces = pieces.filter((_, i) => !gone.has(edit.pieces[i])); }
  if (values.order) {
    const list = pick(values.order).map((piece) => renamed.get(piece));
    const doubled = list.find((piece, i) => list.indexOf(piece) !== i);
    if (doubled) throw new UserError(`--order names piece ${doubled.id} twice.`);
    pieces = list.filter((piece) => pieces.includes(piece));
  }
  if (!pieces.length) throw new UserError('Nothing would be left of the film.');
  const sources = settings ? await speech(edit, path.dirname(home), settings) : null;
  const divided = new Map(); // for every piece that was cut anew: the pieces it became
  if (sources) pieces = tighten(edit, pieces, sources, notes, { closer: settings.closer, fillers: fillersOf(values), divided });
  return finish(home, edit, pieces, new Set(edit.pieces.flatMap((piece) => [String(piece.id), lineOf(piece.id)]).filter(Boolean)), notes, values, sources, divided);
}
