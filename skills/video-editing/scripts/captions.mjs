/**
 * Transcript → captions that people can read: broken where a phrase ends, two lines, long enough on screen, timed to the
 * frame. Writes files for upload, and a transparent layer that render-edit.mjs lays over the film.
 *
 *   node captions.mjs edit/edit.json                          the words of the recordings, cut and moved along with the film
 *   node captions.mjs edit/captions/my.srt --edit edit/edit.json     a translation or a corrected file that has the times of
 *                                                             the film already: its lines stay as they are
 *   node captions.mjs talk.srt                                any transcript: better line breaks and times, files only
 *
 * Options
 *   --out edit/captions        folder; the files are named after the language or the transcript
 *   --transcript host=es.srt   other words for the source "host": its transcript, translated line by line with the same times
 *   --language es              the language, when its letters do not tell: names the files and sets the reading speed
 *   --look box                 box, outline or card (assets/captions.css); --css my.css replaces that file
 *   --font "Padauk"            a font that is installed, or the path of a font file; --type 64 its size in pixels
 *   --mark                     colours the word that is being spoken (needs word times)
 *   --lines 2 --words 5        at most so many lines, and words at a time (for fast vertical films)
 *   --for short                keeps clear of what this platform covers (default: output.for in edit.json)
 *   --bottom 0.2               share of the height that stays free below the captions
 *   --size 1080x1920           when the film is rendered in another shape than edit.json says
 *   --no-layer                 only the files for upload
 *
 * Writes <name>.srt, <name>.vtt, and <name>-<size>/ with the layer and sheet.jpg to look at. Needs Chrome, Edge or another Chromium.
 * It cannot know whether the words are right: names, numbers and every language that the transcription is weak in are read by a person.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { UserError, launch } from './lib/browser.mjs';
import { coveredPath } from './lib/draw.mjs';
import { digest, numbers, openMedia, planEdit, readText, run, show, toRate } from './lib/edit.mjs';
import { levelsOf, speechIn } from './lib/hear.mjs';
import { LAST_RESORT, fontsUsed } from './lib/measure.mjs';
import { clock } from './lib/media.mjs';
import { drawSheets, escapeHtml } from './lib/sheet.mjs';
import { allWords, filmWords, languageOf, lengthOf, readWords, settle, tapeOf, textOf } from './lib/words.mjs';

const TALL = /[\u0900-\u0fff\u1000-\u109f\u1780-\u17ff]/;
/** What it costs to stop after a word, by the strength of the place: 3 sentence, 2 clause, 1 good, 0.5 fair, 0 possible, -1 bad. */
const LINE_COST = { 3: 0, 2: 1, 1: 2, 0.5: 4, 0: 6, '-1': 15 };
const CUE_COST = { 3: 0, 2: 3, 1: 6, 0.5: 10, 0: 15, '-1': 40 };

await run(async () => {
  let options;
  try {
    options = parseArgs({ allowPositionals: true, options: {
      edit: { type: 'string' }, out: { type: 'string' }, transcript: { type: 'string', multiple: true }, look: { type: 'string' }, css: { type: 'string' }, font: { type: 'string' }, type: { type: 'string' }, mark: { type: 'boolean' }, lines: { type: 'string', default: '2' }, words: { type: 'string' },
      for: { type: 'string' }, bottom: { type: 'string' }, size: { type: 'string' }, 'no-layer': { type: 'boolean' }, language: { type: 'string' }, help: { type: 'boolean', short: 'h' },
    } });
  } catch (error) { throw new UserError(`${error.message}. See --help.`); }
  const { values, positionals } = options;
  if (values.help || (!values.edit && !positionals.length)) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  if (positionals.length > 1) throw new UserError('One transcript at a time. For several recordings name them in edit.json and use --edit.');
  if (values.size && !/^\d{2,4}x\d{2,4}$/.test(values.size)) throw new UserError(`--size ${values.size}: write it like 1080x1920.`);
  numbers(values, { type: [8, 400, 64], lines: [1, 3, 2], words: [1, 30, 5], bottom: [0, 0.9, 0.2] });
  const { targets, reading } = JSON.parse(fs.readFileSync(new URL('../assets/targets.json', import.meta.url), 'utf8'));

  // The other scripts take edit.json as their first word, so this one does too.
  if (!values.edit && /\.json$/i.test(positionals[0]) && /"pieces"\s*:/.test(readText(positionals[0]))) values.edit = positionals.shift();
  const [given] = positionals;
  const film = values.edit ? await planEdit(values.edit, values.size ? { size: values.size } : {}) : null;
  const [width, height] = film ? [film.width, film.height] : (values.size ?? '1920x1080').split('x').map(Number);
  const fps = film?.fps ?? toRate(30);
  const purpose = values.for ?? film?.target ?? null;
  if (purpose && !targets[purpose]) throw new UserError(`--for ${purpose}. Known: ${Object.keys(targets).join(', ')}.`);
  const notes = [];

  // ---- the words, in the time of the film
  let words;
  if (given) {
    words = readWords(given, { language: values.language, fixes: film?.edit.fixes, keep: Object.values(film?.edit.fixes ?? {}) });
    if (film && words.at(-1).end > film.duration + 1) throw new UserError(`${given} ends at ${clock(words.at(-1).end)}, the film at ${clock(film.duration)}. This file has the times of a recording: name it with --transcript <source>=${given}.`);
  } else words = await wordsOfFilm(film, values, notes);
  const told = values.language ?? words.language;
  words = words.filter((word) => word.text.trim());
  if (!words.length) throw new UserError('No words for this film: no source in edit.json has a "transcript", and no piece has "says". references/captions.md says how to get them.');
  const letters = languageOf(textOf(words.slice(0, 400)));
  const language = letters === 'en' ? told ?? letters : letters;
  const exact = words.filter((word) => word.exact).length > words.length * 0.8;
  if (values.mark && !exact) throw new UserError('--mark needs a transcript with word times (Whisper .json with word_timestamps, or whisper.cpp -ojf).');

  // ---- the place on the picture
  const tall = height > width * 1.2;
  const wide = width > height * 1.2;
  const covered = (tall ? targets[purpose]?.covered ?? targets.vertical.covered : null) ?? { left: wide ? 0.13 : 0.07, right: wide ? 0.13 : 0.07, bottom: 0.07 };
  // Burmese and Khmer letters are wide: a little smaller, or every line holds one word.
  const size = values.type ?? Math.round((wide ? height * 0.056 : width * 0.064) * (/[\u1000-\u109f\u1780-\u17ff]/.test(textOf(words)) ? 0.88 : 1));
  const lines = Math.round(values.lines ?? 2);
  const spacing = TALL.test(textOf(words)) ? 1.62 : 1.32;
  const high = Math.ceil((lines * spacing + 0.5) * size / 2) * 2;
  const bottom = Math.round((1 - (values.bottom ?? covered.bottom + (tall ? 0.008 : 0))) * height);
  const top = Math.max(0, Math.round((bottom - high) / 2) * 2);
  // Always in the middle of the picture, and as wide as the narrower side allows.
  const beside = covered.buttons && bottom / height > covered.buttons[1] && top / height < covered.buttons[3];
  const left = Math.max(covered.left, covered.right, tall ? 0.1 : 0.05, beside ? 1.01 - covered.buttons[0] : 0);
  const right = 1 - left;
  const room = (right - left) * width - 0.9 * size;

  const browser = await launch();
  try {
    const look = values.look ?? (tall ? 'outline' : 'box');
    const css = values.css ? readText(values.css) : fs.readFileSync(new URL('../assets/captions.css', import.meta.url), 'utf8');
    if (!css.includes(`.${look}`)) throw new UserError(`There is no look "${look}" in ${values.css ?? 'assets/captions.css'}. It has: ${[...new Set([...css.matchAll(/^\.([a-z][\w-]*)/gm)].map((match) => match[1]))].filter((name) => name !== 'cap').join(', ')}`);
    const file = values.font && fs.existsSync(values.font) ? pathToFileURL(path.resolve(values.font)).href : null;
    const style = `${file ? `@font-face{font-family:"Own Font";src:url("${file}");font-weight:100 900}` : ''}${css}
      .cap{--size:${size}px}${values.font ? `.cap{--font:"${file ? 'Own Font' : values.font.replace(/["\\]/g, '')}","Inter","Segoe UI","Helvetica Neue",Arial,sans-serif !important}` : ''}
      body{margin:0;width:${width}px}.state{position:absolute;left:${(left * width).toFixed(1)}px;width:${((right - left) * width).toFixed(1)}px;height:${high}px;box-sizing:border-box;padding-bottom:${(0.2 * size).toFixed(1)}px;overflow:hidden;display:flex;align-items:flex-end;justify-content:center}`;
    const kind = `cap ${look}${TALL.test(textOf(words)) ? ' tall' : ''}`;

    // ---- how wide every word is in this font
    const page = await browser.newPage({ width, height: 600 });
    const html = path.join(fs.mkdtempSync(path.join(path.dirname(film?.file ?? path.resolve(given)), '.captions-')), 'page.html');
    try {
      const open = async (body) => { fs.writeFileSync(html, `<!doctype html><html lang="${language}"><meta charset="utf-8"><style>${style}</style>${body}`); await page.goto(html, { settle: 0 }); await page.evaluate(() => document.fonts.ready.then(() => true)); };
      await open(`<div class="${kind}"><p id="ruler" style="position:absolute;visibility:hidden"></p><p><span>${escapeHtml(textOf(words).slice(0, 1500))}</span></p></div>`);
      const used = await fontsUsed(page);
      const strange = used.find((font) => LAST_RESORT.test(font.family));
      if (strange && !values['no-layer']) throw new UserError(`No font on this computer has the letters of "${strange.sample.slice(0, 24)}". Get a font for this script (for Burmese "Noto Sans Myanmar" or "Padauk", both free) and pass --font <file>, or use --no-layer.`);
      if (strange) notes.push('no font on this computer has these letters: the line breaks are only estimated');
      if (values.font && !used.some((font) => (file ? font.own : font.family.toLowerCase() === values.font.toLowerCase()))) throw new UserError(`The font ${values.font} was not used: ${file ? 'the file is no font, or does not have these letters' : `it is not installed here (used instead: ${used[0].family}). Pass the path of its file`}.`);
      const lengths = (texts) => page.evaluate((list) => { const ruler = document.getElementById('ruler'); return list.map((text) => { ruler.textContent = text; return ruler.getBoundingClientRect().width; }); }, texts);
      const [solo, glued] = [await lengths(words.map((word) => word.text)), await lengths(words.map((word) => `x${word.glue}${word.text}`))];
      const [x] = await lengths(['x']);
      words.forEach((word, i) => Object.assign(word, { wide: solo[i], more: glued[i] - x, count: lengthOf(word.text) }));

      // ---- captions
      const limits = { room, lines, speed: reading['characters a second'][language] ?? 20, most: reading['characters a line'][language] ?? 42, words: values.words ?? Infinity, shortest: values.words ? 0.35 : reading.shortest, longest: reading.longest + (given && !exact ? 0.5 : 0), keep: !!given && !exact };
      // Where another recording, a card or a picture begins. A jump inside one recording is no new scene.
      const scenes = (film?.pieces ?? []).filter((piece, i, all) => i && (piece.kind !== all[i - 1].kind || piece.media?.file !== all[i - 1].media?.file)).map((piece) => piece.start);
      const cues = timing(divide(words, limits), { fps, limits, gap: reading['gap in frames'], last: film?.frames ?? Infinity, scenes });

      // ---- files
      const name = given ? path.basename(given).replace(/\.\w+$/, '') : values.transcript ? path.basename(values.transcript[0].split('=')[1]).replace(/\.\w+$/, '') : language;
      const folder = path.resolve(values.out ?? (film ? path.join(film.folder, 'captions') : 'captions'));
      fs.mkdirSync(folder, { recursive: true });
      const written = [];
      const save = (ending, text) => { const target = path.join(folder, `${name}.${ending}`); if (given && path.resolve(given) === target) { if (text.split('-->').length !== fs.readFileSync(target, 'utf8').split('-->').length) notes.push(`${name}.${ending} was left as it is; some of its lines had to be divided, see the other file`); return; } fs.writeFileSync(target, text); written.push(show(target)); };
      const at = (frame, point) => clock((frame * fps.den) / fps.num, true).replace(/^(\d\d:\d\d\.)/, '00:$1').replace(/^(\d):/, '0$1:').replace('.', point);
      const plain = (cue) => cue.lines.map((line) => textOf(line)).join('\n');
      save('srt', cues.map((cue, i) => `${i + 1}\n${at(cue.from, ',')} --> ${at(cue.to, ',')}\n${plain(cue)}\n`).join('\n'));
      save('vtt', `WEBVTT\n\n${cues.map((cue) => `${at(cue.from, '.')} --> ${at(cue.to, '.')}\n${plain(cue).replaceAll('&', '&amp;').replaceAll('<', '&lt;')}\n`).join('\n')}`);

      let layer = null;
      if (film && !values['no-layer']) {
        const home = path.join(folder, `${name}-${width}x${height}`);
        fs.mkdirSync(home, { recursive: true });
        for (const old of fs.readdirSync(home)) if (/^([\da-f]{16}|blank)\.png$|^layer\.json$/.test(old)) fs.rmSync(path.join(home, old));
        layer = path.join(home, 'layer.json');
        // One picture for every caption, with --mark one for every spoken word.
        const states = cues.flatMap((cue) => {
          if (!values.mark) return [{ cue, from: cue.from, to: cue.to }];
          const all = cue.lines.flat();
          const starts = all.map((word) => Math.max(cue.from, Math.min(cue.to, Math.round((word.start * fps.num) / fps.den))));
          return all.map((word, i) => ({ cue, word, from: i ? starts[i] : cue.from, to: i + 1 < all.length ? starts[i + 1] : cue.to })).filter(({ from, to }) => to > from);
        });
        const inside = ({ cue, word }) => cue.lines.map((line) => `<p dir="auto"><span>${line.map((item, i) => `${i ? item.glue : ''}${item === word ? `<mark>${escapeHtml(item.text)}</mark>` : escapeHtml(item.text)}`).join('')}</span></p>`).join('');
        const many = Math.max(1, Math.floor(8000 / high));
        const images = [];
        for (let i = 0; i < states.length; i += many) {
          const part = states.slice(i, i + many);
          await open(part.map((state, k) => `<div class="state" style="top:${k * high}px"><div class="${kind}">${inside(state)}</div></div>`).join(''));
          await page.setView({ width, height: Math.max(200, part.length * high) });
          for (const [k, state] of part.entries()) {
            // Named after what is on it: where the words stay the same, the film is not rendered again.
            const picture = `${digest(style, kind, width, high, inside(state))}.png`;
            if (!images.some(([, , name]) => name === picture)) await page.screenshot({ path: path.join(home, picture), clip: { x: 0, y: k * high, width, height: high }, transparent: true });
            images.push([state.from, state.to, picture]);
          }
        }
        await open('');
        await page.screenshot({ path: path.join(home, 'blank.png'), clip: { x: 0, y: 0, width, height: high }, transparent: true });
        const command = `node captions.mjs ${process.argv.slice(2).map((part) => (/^[\w./:=-]+$/.test(part) ? part : `"${part}"`)).join(' ')}`;
        fs.writeFileSync(layer, `${JSON.stringify({ print: film.print, command, width, height, high, top, blank: 'blank.png', images })}\n`);
        written.push(show(layer));
        await sheet(browser, { cues, images, home, width, height, top, high, covered: tall ? covered : null, fps, purpose });
        written.push(show(path.join(home, 'sheet.jpg')));
      }

      report({ cues, limits, fps, language, notes, exact: exact || given });
      console.log(`\nWrote ${written.join(', ')}`);
      if (layer) console.log(`Look at ${show(path.join(path.dirname(layer), 'sheet.jpg'))}. To have them in the film, write into ${show(film.file)}:\n  "captions": "${path.relative(film.folder, layer).split(path.sep).join('/')}"`);
      return 0;
    } finally {
      fs.rmSync(path.dirname(html), { recursive: true, force: true });
    }
  } finally {
    await browser.close();
  }
});

/** The words of the recordings, in the time of the cut film. */
async function wordsOfFilm(film, values, notes) {
  const edit = { ...film.edit, sources: { ...film.edit.sources } };
  const translated = new Set();
  for (const text of values.transcript ?? []) {
    const [, source, file] = text.match(/^([^=]+)=(.+)$/) ?? [];
    if (!source || !edit.sources[source]) throw new UserError(`--transcript ${text}: write the name of a source and a file, for example ${Object.keys(edit.sources)[0] ?? 'host'}=es.srt.`);
    if (!fs.existsSync(file)) throw new UserError(`No such file: ${file}`);
    // It takes the place of the transcript that is there, camera or recorder, and counts for every camera that hears the same recording.
    const own = edit.sources[source];
    const wordless = (other) => ({ ...other, transcript: undefined, sound: other.sound && { ...other.sound, transcript: undefined } });
    for (const [name, other] of Object.entries(edit.sources)) if (tapeOf(other, film.edit, film.folder).file === tapeOf(own, film.edit, film.folder).file) { edit.sources[name] = wordless(other); translated.add(name); }
    edit.sources[source] = own.sound?.transcript ? { ...own, sound: { ...own.sound, transcript: path.resolve(file) } } : { ...wordless(own), transcript: path.resolve(file) };
  }
  const said = allWords(edit, film.folder, values.language ? { language: values.language } : {});
  const spoken = async (own) => {
    const media = await openMedia(path.resolve(film.folder, own.file));
    const heard = own.sound?.file ? await openMedia(path.resolve(film.folder, own.sound.file)) : media;
    return heard.audio.length ? speechIn((await levelsOf(heard, own.sound || {}, media.duration, path.join(film.folder, '.cache'))).levels).stretches : [];
  };
  for (const [name, words] of said) if (!words[0]?.exact) settle(words, await spoken(edit.sources[name]));
  // Words that a person wrote into the paper edit, for a recording without a transcript.
  const sounds = new Map();
  for (const { heard, says, media } of film.pieces) if (heard && says && edit.sources[media.name] && !said.has(media.name) && !sounds.has(media.name)) sounds.set(media.name, await spoken(edit.sources[media.name]));
  // The words written into a piece are the corrected ones, but only in the language that is spoken there.
  if (translated.size) for (const [i, piece] of film.pieces.entries()) if (translated.has(piece.media?.name)) film.edit.pieces[i] = { ...film.edit.pieces[i], says: undefined };
  const language = values.language ?? [...said.values()].find((list) => list.language)?.language;
  const words = filmWords(film, said, { language, fixes: film.edit.fixes, keep: Object.values(film.edit.fixes ?? {}), notes, sounds });
  const silent = film.pieces.filter((piece) => piece.heard && !words.some((word) => word.piece === piece.id) && film.time(piece.frames) > 1.5);
  if (silent.length && words.length) notes.push(`no words for piece ${silent.slice(0, 12).map((piece) => `${piece.id} (${clock(film.time(piece.start))})`).join(', ')}: write [music], [laughter] or the missing words into the transcript or into "says", or leave them silent on purpose`);
  return Object.assign(words, { language });
}

/** Best way to break the words into captions and lines: the cheapest of all ways, not the first that fits. */
function divide(words, { room, lines, speed, most, words: many, shortest, longest, keep }) {
  const n = words.length;
  const gapAfter = (i) => (i + 1 < n ? words[i + 1].start - words[i].end : 9);
  // A pause is a good place to stop, also where the transcript has no full stops.
  const place = words.map((word, i) => Math.max(word.after, gapAfter(i) > 0.9 ? 3 : gapAfter(i) > 0.5 ? 2 : gapAfter(i) > 0.25 ? 1 : -1));
  const [wide, count] = [new Float64Array(n + 1), new Float64Array(n + 1)];
  words.forEach((word, i) => { wide[i + 1] = wide[i] + word.more; count[i + 1] = count[i] + word.count + word.glue.length; });
  const widthOf = (i, j) => wide[j] - wide[i] - words[i].more + words[i].wide;
  const countOf = (i, j) => count[j] - count[i] - words[i].glue.length;
  const fits = (i, j) => (widthOf(i, j) <= room && countOf(i, j) <= most) || j === i + 1;
  /** Lines for the words i to j: { cost, breaks }, or null when they do not fit. */
  const wrap = (i, j, left) => {
    if (fits(i, j)) return { cost: widthOf(i, j) > room ? 200 : 0, breaks: [] };
    if (left < 2) return null;
    let best = null;
    for (let k = i + 1; k < j && fits(i, k); k += 1) {
      const rest = wrap(k, j, left - 1);
      if (!rest) continue;
      // Two lines of like length read best; a short upper line is better than a short lower one.
      const [a, b] = [widthOf(i, k), rest.breaks.length ? room : widthOf(k, j)];
      const cost = LINE_COST[words[k - 1].after] + (Math.abs(a - b) / room) * 7 + (a > b * 1.2 ? 1 : 0) + rest.cost + 1;
      if (!best || cost < best.cost) best = { cost, breaks: [k, ...rest.breaks] };
    }
    return best;
  };
  const large = new Set(); // lines of a given file that cannot stay whole
  if (keep) for (let i = 0; i < n;) { let j = i; while (j < n && words[j].cue === words[i].cue) j += 1; if (!wrap(i, j, lines) || words[j - 1].end - words[i].start > longest || j - i > many) large.add(words[i].cue); i = j; }

  const best = Array.from({ length: n + 1 }, () => ({ cost: Infinity }));
  best[0] = { cost: 0 };
  for (let i = 0; i < n; i += 1) {
    if (best[i].cost === Infinity) continue;
    let inner = 0;
    for (let j = i + 1; j <= n && j - i <= many; j += 1) {
      const k = j - 2; // the word before the last one: from now on it lies inside the caption
      if (k >= i) {
        if (words[k].source !== words[j - 1].source || (keep && words[k].cue !== words[j - 1].cue)) break;
        const gap = gapAfter(k);
        inner += (gap > 0.6 ? (gap - 0.6) * 25 : 0) + (words[k].after === 3 ? 10 : 0) + (!words[k].exact && words[k].cue !== words[j - 1].cue && place[k] > 0 ? 5 : 0);
      }
      const spoken = words[j - 1].end - words[i].start;
      if (j > i + 1 && spoken > longest) break;
      const form = wrap(i, j, lines);
      if (!form) { if (widthOf(i, j) > room * (lines + 1)) break; continue; }
      if (keep && !large.has(words[j - 1].cue) && j < n && words[j].cue === words[j - 1].cue) continue;
      const time = Math.min(spoken + 1, (j < n ? words[j].start : Infinity) - words[i].start);
      const cost = best[i].cost + 8 + inner + form.cost + CUE_COST[j === n ? 3 : place[j - 1]] + Math.max(0, countOf(i, j) / speed - time) * 25 + Math.max(0, shortest - time) * 30
        + (!words[j - 1].exact && j < n && words[j].cue === words[j - 1].cue ? 5 : 0)
        // Three words left alone read worse than two halves; a short sentence may stand alone.
        + ((i && place[i - 1] < 3) || (j < n && place[j - 1] < 3) ? Math.max(0, most * 0.5 - countOf(i, j)) * 0.4 : 0);
      if (cost < best[j].cost) best[j] = { cost, from: i, breaks: form.breaks };
    }
  }
  const cues = [];
  for (let j = n; j > 0; j = best[j].from) {
    const { from, breaks } = best[j];
    cues.unshift({ words: words.slice(from, j), lines: [from, ...breaks].map((a, k) => words.slice(a, breaks[k] ?? j)), count: countOf(from, j), after: place[j - 1], wide: widthOf(from, j) > room && !breaks.length });
  }
  return cues;
}

/** From words to frames: in with the first word, out a little after the last, and no flicker between two captions. */
function timing(cues, { fps, limits: { shortest, longest, speed }, gap, last, scenes }) {
  const rate = fps.num / fps.den;
  const spoken = (cue) => Math.ceil(cue.words.at(-1).end * rate - 0.001);
  for (const [i, cue] of cues.entries()) {
    cue.from = Math.max(i ? cues[i - 1].from + 1 : 0, Math.floor(cue.words[0].start * rate + 0.001));
    // Words that begin just after a new scene come together with it.
    const scene = scenes.findLast((frame) => frame < cue.from);
    if (cue.from - scene < 0.4 * rate && (!i || spoken(cues[i - 1]) <= scene)) cue.from = scene;
  }
  for (const [i, cue] of cues.entries()) {
    const next = cues[i + 1]?.from ?? last + gap;
    const wanted = Math.max(cue.words.at(-1).end + 0.25, cue.words[0].start + shortest, cue.words[0].start + cue.count / speed);
    cue.to = Math.min(Math.ceil(wanted * rate), next - gap);
    // A gap of a few frames looks like a mistake: close it, unless the caption would stay too long.
    if (next - cue.to < 0.5 * rate && (next - gap - cue.from) / rate <= longest) cue.to = next - gap;
    // When everything is said and read, a caption goes with its scene and does not hang over into the next one.
    const scene = scenes.find((frame) => frame >= spoken(cue) - 1 && frame < cue.to);
    if ((scene - cue.from) / rate >= Math.max(shortest, cue.count / speed)) cue.to = scene;
    cue.to = Math.max(cue.from + 1, Math.min(cue.to, last));
    cue.seconds = (cue.to - cue.from) / rate;
  }
  return cues;
}

/** What the rules could not reach, with time and words, so that somebody can shorten or correct it. */
function report({ cues, limits, fps, language, notes, exact }) {
  const time = (cue) => clock((cue.from * fps.den) / fps.num, true).slice(0, -2);
  const words = (cue) => `"${textOf(cue.words).slice(0, 46)}${textOf(cue.words).length > 46 ? '…' : ''}"`;
  const speed = (cue) => cue.count / cue.seconds;
  const list = (cues2, title, value) => { if (cues2.length) console.log(`\n${title}\n${cues2.slice(0, 12).map((cue) => `  - ${time(cue)} ${words(cue)}${value ? ` ${value(cue)}` : ''}`).join('\n')}${cues2.length > 12 ? `\n  … and ${cues2.length - 12} more` : ''}`); };
  const fast = cues.filter((cue) => speed(cue) > limits.speed * 1.05);
  console.log(`${cues.length} caption${cues.length === 1 ? '' : 's'}, language ${language}, on average ${(cues.reduce((sum, cue) => sum + cue.count, 0) / cues.reduce((sum, cue) => sum + cue.seconds, 0)).toFixed(1)} characters a second (${limits.speed} is the most that people read well)${exact ? '' : '; the transcript has no word times, so a caption can come a few tenths early or late'}`);
  list(fast, 'Too fast to read. Say it in fewer words, without changing what was meant:', (cue) => `${speed(cue).toFixed(0)} characters a second`);
  list(cues.filter((cue) => cue.seconds < limits.shortest - 0.05 && !fast.includes(cue)), 'Very short on screen:', (cue) => `${cue.seconds.toFixed(2)} s`);
  list(cues.filter((cue) => cue.wide), 'A single word is wider than the line. Make the type smaller (--type) or divide the word:');
  list(cues.filter((cue, i) => cue.after < 0 && i + 1 < cues.length), 'Ends in the middle of a phrase:');
  if (notes.length) console.log(`\n${notes.map((note) => `  - ${note}`).join('\n')}`);
}

/** The captions on a grey picture in the shape of the film, with the zones that the platform covers. */
async function sheet(browser, { cues, images, home, width, height, top, high, covered, fps, purpose }) {
  const step = Math.max(1, Math.ceil(cues.length / 24));
  const cells = cues.filter((_, i) => i % step === 0).map((cue, i) => {
    const [, , picture] = images.find(([from, to]) => from <= cue.from && to > cue.from) ?? images[0];
    const image = path.join(home, `cell-${i}.svg`);
    const zone = covered ? `<path fill="#d6006c" fill-opacity=".3" d="${coveredPath(covered, width, height)}"/>` : '';
    fs.writeFileSync(image, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#8d949e"/><stop offset="1" stop-color="#4c535d"/></linearGradient></defs><rect width="${width}" height="${height}" fill="url(#g)"/>${zone}<image href="data:image/png;base64,${fs.readFileSync(path.join(home, picture)).toString('base64')}" y="${top}" width="${width}" height="${high}"/></svg>`);
    return { image, badge: clock((cue.from * fps.den) / fps.num, true).slice(0, -2), text: `${cue.seconds.toFixed(1)} s`, note: `${(cue.count / cue.seconds).toFixed(0)} characters a second` };
  });
  const tall = height > width;
  await drawSheets(browser, { folder: home, name: 'sheet', title: `Captions at ${width} × ${height}${covered ? `. Pink = covered by the app${purpose ? '' : ' (the strictest of Shorts, Reels and TikTok)'}` : ''}`, cells, columns: tall ? 6 : 3, width: 1900 });
  for (const { image } of cells) fs.rmSync(image, { force: true });
}
