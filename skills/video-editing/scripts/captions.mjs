/**
 * Transcript → captions that people can read: broken where a phrase ends, two lines, long enough on screen, timed to the
 * frame. Writes files for upload, and a transparent layer that render-edit.mjs lays over the film.
 *
 *   node captions.mjs edit/edit.json                          the words of the recordings, cut and moved along with the film
 *   node captions.mjs edit/captions/my.srt --edit edit/edit.json     a translation or a corrected file that has the times of
 *                                                             the film already: its entries stay, and its own line
 *                                                             breaks wherever the lines fit
 *   node captions.mjs talk.srt                                any transcript: lines that are too long are broken, files only
 *
 * Options
 *   --out edit/captions        folder; the files are named after the language or the transcript: en.srt, for clip-1.json clip-1-en.srt
 *   --transcript host=es.srt   other words for the source "host": its transcript, translated line by line with the same times
 *   --with edit/captions/my.srt     a second language in the same picture, smaller and below the first, which then has one line
 *   --language es              the language, when its letters do not tell: names the files and sets the reading speed
 *   --look card                card, box or outline (assets/captions.css); --css my.css replaces that file
 *   --font "Padauk"            a font that is installed, or the path of a font file; --type 64 its size in pixels. With two
 *                              languages it goes to the one that is not written in Latin letters, or name two fonts
 *   --mark                     colours the word that is being spoken (needs word times)
 *   --lines 2 --words 5        at most so many lines, and words at a time (for fast vertical films)
 *   --for short                keeps clear of what this platform covers (default: output.for in edit.json)
 *   --place top                top or bottom of what the app leaves free. Without it: below, and in an upright film where they
 *                              hide less of what has to be seen ("keep" in edit.json)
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
import { coveredZone } from './lib/draw.mjs';
import { boxOf, captionPlace, digest, numbers, openMedia, planEdit, readText, resultOf, run, show, toRate, visibleAt, windowOf, workFolder } from './lib/edit.mjs';
import { continued } from './lib/extend.mjs';
import { bandOf, coveredBy, isTall, isWide, lettersOf, linesHigh } from './lib/frame.mjs';
import { levelsOf, speechIn } from './lib/hear.mjs';
import { LAST_RESORT, fontsUsed } from './lib/measure.mjs';
import { clock, ffmpeg, inTurns } from './lib/media.mjs';
import { snapshot, tablesIn } from './lib/picture.mjs';
import { drawSheets, escapeHtml } from './lib/sheet.mjs';
import { allWords, filmWords, languageOf, lengthOf, readWords, settle, tapeOf, textOf } from './lib/words.mjs';

const TALL = /[\u0900-\u0fff\u1000-\u109f\u1780-\u17ff]/;
/** What it costs to stop after a word, by the strength of the place: 3 sentence, 2 clause, 1 good, 0.5 fair, 0 possible, below that poor to bad. */
const LINE_COST = { 3: 0, 2: 1, 1: 2, 0.5: 4, 0: 6, '-0.5': 9, '-0.75': 14, '-1': 26 };
const CUE_COST = { 3: 0, 2: 3, 1: 6, 0.5: 10, 0: 15, '-0.5': 22, '-0.75': 30, '-1': 40 };
const SOON = 0.4; // seconds: words that begin so soon after a change of the picture come together with it
const FEW = 0.2; // seconds that a caption may come late, or go early, to meet a change of the picture

await run(async () => {
  let options;
  try {
    options = parseArgs({ allowPositionals: true, options: {
      edit: { type: 'string' }, out: { type: 'string' }, transcript: { type: 'string', multiple: true }, with: { type: 'string' }, look: { type: 'string' }, css: { type: 'string' }, font: { type: 'string', multiple: true }, type: { type: 'string' }, mark: { type: 'boolean' }, lines: { type: 'string' }, words: { type: 'string' },
      for: { type: 'string' }, place: { type: 'string' }, bottom: { type: 'string' }, size: { type: 'string' }, 'no-layer': { type: 'boolean' }, language: { type: 'string' }, help: { type: 'boolean', short: 'h' },
    } });
  } catch (error) { throw new UserError(`${error.message}. See --help.`); }
  const { values, positionals } = options;
  if (values.help || (!values.edit && !positionals.length)) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  if (positionals.length > 1) throw new UserError('One transcript at a time. For several recordings name them in edit.json and use --edit.');
  if (values.size && !/^\d{2,4}x\d{2,4}$/.test(values.size)) throw new UserError(`--size ${values.size}: write it like 1080x1920.`);
  if (values.place && !['top', 'bottom'].includes(values.place)) throw new UserError(`--place ${values.place}: top or bottom.`);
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
  if (values.with && !film) throw new UserError('--with needs the film: captions.mjs edit/edit.json --with edit/captions/my.srt');
  const second = values.with ? readWords(values.with, { keep: Object.values(film.edit.fixes ?? {}) }).filter((word) => word.text.trim()) : null;
  if (second && !second.length) throw new UserError(`${values.with} has no words.`);
  if (second && second.at(-1).end > film.duration + 1) throw new UserError(`${values.with} ends at ${clock(second.at(-1).end)}, the film at ${clock(film.duration)}. A translation is made from the .srt of the film, with its times.`);
  const exact = words.filter((word) => word.exact).length > words.length * 0.8;
  if (values.mark && !exact) throw new UserError('--mark needs a transcript with word times (Whisper .json with word_timestamps, or whisper.cpp -ojf).');

  // ---- the place on the picture
  const tall = isTall(width, height);
  const wide = isWide(width, height);
  const app = coveredBy(width, height, purpose);
  const covered = app ?? { left: wide ? 0.13 : 0.07, right: wide ? 0.13 : 0.07 };
  // Burmese and Khmer letters are wide: a little smaller, or every line holds one word.
  const largest = values.type ?? lettersOf(width, height);
  const tongue = (list, spoken, shrink, most) => {
    const text = textOf(list);
    const own = { words: list, language: spoken, text, most, size: Math.round(largest * shrink * (values.type === undefined && /[\u1000-\u109f\u1780-\u17ff]/.test(text) ? 0.88 : 1)) };
    return Object.assign(own, { high: (lines) => linesHigh(lines, own.size, TALL.test(text) ? 1.62 : 1.32) });
  };
  const lines = Math.round(values.lines ?? (second ? 1 : 2));
  const tongues = [tongue(words, language, 1, lines), ...(second ? [tongue(second, languageOf(textOf(second.slice(0, 400))) === 'en' ? second.language ?? 'en' : languageOf(textOf(second.slice(0, 400))), 0.8, 2)] : [])];
  const together = () => tongues.reduce((sum, own) => sum + own.high(own.most), 0);
  let high = together();
  const free = app && film && values.bottom === undefined ? captionPlace(film, high, app) : null;
  const place = values.place ?? free?.place ?? 'bottom';
  const upper = () => (values.bottom === undefined ? bandOf(place, high, height, app).top : Math.max(0, Math.round(((1 - values.bottom) * height - high) / 2) * 2));
  let top = upper();
  // Always in the middle of the picture, and as wide as the narrower side allows.
  const beside = covered.buttons && (top + high) / height > covered.buttons[1] && top / height < covered.buttons[3];
  const left = Math.max(covered.left, covered.right, tall ? 0.1 : 0.05, beside ? 1 - covered.buttons[0] : 0);
  // Beside the buttons of the app a line is a fifth shorter: with smaller letters it still holds a phrase.
  if (beside && values.type === undefined) { for (const own of tongues) own.size = Math.round(own.size * 0.9); high = together(); top = upper(); }
  const right = 1 - left;
  if (app && film && !values['no-layer']) {
    const hidden = free?.hides[place] ?? [];
    if (free && !free.known) notes.push(`nobody said what has to be seen in this film, so the captions stand at the ${place} of what the app leaves free. Write it into the sources as "keep" (references/picture.md) and make them again: a face or a tool is not to lie under them`);
    else if (hidden.length) notes.push(`the captions lie over a part of "keep" at ${spans(hidden, film).join(', ')}. Look at these places in sheet.jpg: a smaller "zoom" or a tighter "keep" for that piece, --lines 1${values.place ? '' : `, or --place ${place === 'top' ? 'bottom' : 'top'}`}`);
  }

  const browser = await launch();
  try {
    const look = values.look ?? (tall ? 'card' : 'box');
    const css = values.css ? readText(values.css) : fs.readFileSync(new URL('../assets/captions.css', import.meta.url), 'utf8');
    if (!css.includes(`.${look}`)) throw new UserError(`There is no look "${look}" in ${values.css ?? 'assets/captions.css'}. It has: ${[...new Set([...css.matchAll(/^\.([a-z][\w-]*)/gm)].map((match) => match[1]))].filter((name) => name !== 'cap').join(', ')}`);
    const fonts = tongues.map((own, k) => {
      const given = values.font ?? [];
      if (given.length > tongues.length) throw new UserError('--font is there once for every language.');
      const latin = tongues.map(({ text }) => languageOf(text) === 'en');
      const mixed = given.length === 1 && latin.includes(true) && latin.includes(false);
      const name = given.length > 1 ? given[k] : mixed && latin[k] ? undefined : given[0];
      return name && { name, file: fs.existsSync(name) ? pathToFileURL(path.resolve(name)).href : null };
    });
    const edge = Math.min(left * width, largest); // room for the ground of a card, which may reach beyond its letters
    const style = `${fonts.map((font, k) => (font?.file ? `@font-face{font-family:"Own Font ${k}";src:url("${font.file}");font-weight:100 900}` : '')).join('')}${css}
      ${tongues.map(({ size }, k) => `.cap.t${k}{--size:${size}px${fonts[k] ? `;--font:"${fonts[k].file ? `Own Font ${k}` : fonts[k].name.replace(/["\\]/g, '')}","Inter","Segoe UI","Helvetica Neue",Arial,sans-serif !important` : ''}}`).join('')}
      body{margin:0;width:${width}px}.state{position:absolute;left:${(left * width - edge).toFixed(1)}px;width:${((right - left) * width + 2 * edge).toFixed(1)}px;box-sizing:border-box;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:${place === 'top' && values.bottom === undefined ? 'flex-start' : 'flex-end'}}`;
    const kinds = tongues.map(({ text }, k) => `cap ${look} t${k}${TALL.test(text) ? ' tall' : ''}`);

    const page = await browser.newPage({ width, height: 600 });
    const html = path.join(workFolder(path.dirname(film?.file ?? path.resolve(given)), '.captions-'), 'page.html');
    try {
      const open = async (body) => { fs.writeFileSync(html, `<!doctype html><html lang="${language}"><meta charset="utf-8"><style>${style}</style>${body}`); await page.goto(html, { settle: 0 }); await page.evaluate(() => document.fonts.ready.then(() => true)); };
      const scenes = film?.changes ?? [];
      for (const [k, own] of tongues.entries()) {
        // ---- how wide every word is in this font
        await open(`<div class="${kinds[k]}"><p id="ruler" style="position:absolute;visibility:hidden"></p><p><span>${escapeHtml(own.text.slice(0, 1500))}</span></p></div>`);
        const used = await fontsUsed(page);
        const strange = used.find((font) => LAST_RESORT.test(font.family));
        if (strange && !values['no-layer']) throw new UserError(`No font on this computer has the letters of "${strange.sample.slice(0, 24)}". Get a font for this script (for Burmese "Noto Sans Myanmar" or "Padauk", both free) and pass --font <file>, or use --no-layer.`);
        if (strange) notes.push('no font on this computer has these letters: the line breaks are only estimated');
        const font = fonts[k];
        if (font && !used.some((one) => (font.file ? one.own : one.family.toLowerCase() === font.name.toLowerCase()))) throw new UserError(`The font ${font.name} was not used: ${font.file ? 'the file is no font, or does not have these letters' : `it is not installed here (used instead: ${used[0].family}). Pass the path of its file`}.`);
        const lengths = (texts) => page.evaluate((list) => { const ruler = document.getElementById('ruler'); return list.map((text) => { ruler.textContent = text; return ruler.getBoundingClientRect().width; }); }, texts);
        const [solo, glued] = [await lengths(own.words.map((word) => word.text)), await lengths(own.words.map((word) => `x${word.glue}${word.text}`))];
        const [x, bare] = await lengths(['x', '']);
        own.words.forEach((word, i) => Object.assign(word, { wide: solo[i], more: glued[i] - x, count: lengthOf(word.text) }));

        // ---- captions
        const written = k > 0 || (given && !exact); // entries that a person has divided stay as they are
        const room = (right - left) * width + bare; // the letters stay in the free part, the ground of a card may reach a little beyond it
        own.limits = { room, lines: own.most, speed: reading['characters a second'][own.language] ?? reading['characters a second'].others, most: reading['characters a line'][own.language] ?? reading['characters a line'].others, words: k ? Infinity : values.words ?? Infinity, shortest: values.words && !k ? 0.35 : reading.shortest, longest: reading.longest + (written ? 0.5 : 0), keep: !!written };
        own.cues = timing(divide(own.words, own.limits, scenes.map((frame) => (frame * fps.den) / fps.num)), { fps, limits: own.limits, gap: reading['gap in frames'], last: film?.frames ?? Infinity, scenes });
      }
      const [{ cues, limits }, below] = tongues;
      if (below) {
        // Two languages come and go together: a few frames of difference would flicker.
        const near = (frame, key) => { const best = cues.reduce((a, b) => (Math.abs(b[key] - frame) < Math.abs(a[key] - frame) ? b : a))[key]; return Math.abs(best - frame) <= (0.4 * fps.num) / fps.den ? best : frame; };
        for (const cue of below.cues) { [cue.from, cue.to] = [near(cue.from, 'from'), near(cue.to, 'to')]; cue.seconds = ((cue.to - cue.from) * fps.den) / fps.num; }
        // Room only for the lines that there are.
        for (const own of tongues) own.most = Math.max(...own.cues.map((cue) => cue.lines.length));
        high = together();
        top = upper();
      }

      // ---- files
      const called = given ? path.basename(given).replace(/\.\w+$/, '') : values.transcript ? path.basename(values.transcript[0].split('=')[1]).replace(/\.\w+$/, '') : language;
      const name = film && !called.startsWith(`${film.name}-`) ? resultOf(film, called) : called;
      const both = below ? `${name}-${path.basename(values.with).replace(/\.\w+$/, '').replace(`${film.name}-`, '')}` : name;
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
        const home = path.join(folder, `${both}-${width}x${height}`);
        fs.mkdirSync(home, { recursive: true });
        for (const old of fs.readdirSync(home)) if (/^([\da-f]{16}|blank)\.png$|^layer\.json$/.test(old)) fs.rmSync(path.join(home, old));
        layer = path.join(home, 'layer.json');
        // One picture for every caption, with --mark one for every spoken word.
        const inside = (cue, word) => cue.lines.map((line) => `<p dir="auto"><span>${line.map((item, i) => `${i ? item.glue : ''}${item === word ? `<mark>${escapeHtml(item.text)}</mark>` : escapeHtml(item.text)}`).join('')}</span></p>`).join('');
        // While the lower language stands still, the upper one changes without a gap: it would seem to blink.
        const until = (cue, next) => (next && next.from - cue.to <= reading['gap in frames'] && below?.cues.some(({ from, to }) => from <= cue.to && to >= next.from) ? next.from : cue.to);
        const shown = cues.flatMap((cue, i) => {
          if (!values.mark) return [{ from: cue.from, to: until(cue, cues[i + 1]), text: inside(cue) }];
          const all = cue.lines.flat();
          const starts = all.map((word) => Math.max(cue.from, Math.min(cue.to, Math.round((word.start * fps.num) / fps.den))));
          return all.map((word, i) => ({ from: i ? starts[i] : cue.from, to: i + 1 < all.length ? starts[i + 1] : cue.to, text: inside(cue, word) })).filter(({ from, to }) => to > from);
        });
        const under = (below?.cues ?? []).map((cue) => ({ from: cue.from, to: cue.to, text: inside(cue) }));
        const turns = [...new Set([...shown, ...under].flatMap(({ from, to }) => [from, to]))].sort((a, b) => a - b);
        const states = turns.slice(0, -1).map((from, i) => ({ from, to: turns[i + 1], text: [shown, under].map((list) => list.find((item) => item.from <= from && item.to > from)?.text ?? '') })).filter(({ text }) => text.some(Boolean));
        const block = (text, k) => (k < tongues.length ? `<div style="box-sizing:border-box;padding-bottom:${(0.2 * tongues[k].size).toFixed(1)}px${k ? `;height:${tongues[k].high(tongues[k].most)}px` : ''}"><div class="${kinds[k]}">${text}</div></div>` : '');
        const many = Math.max(1, Math.floor(8000 / high));
        const images = [];
        for (let i = 0; i < states.length; i += many) {
          const part = states.slice(i, i + many);
          await open(part.map((state, k) => `<div class="state" style="top:${k * high}px;height:${high}px">${state.text.map(block).join('')}</div>`).join(''));
          await page.setView({ width, height: Math.max(200, part.length * high) });
          for (const [k, state] of part.entries()) {
            // Named after what is on it: where the words stay the same, the film is not rendered again.
            const picture = `${digest(style, kinds.join(), width, high, state.text.join('|'))}.png`;
            if (!images.some(([, , name]) => name === picture)) await page.screenshot({ path: path.join(home, picture), clip: { x: 0, y: k * high, width, height: high }, transparent: true });
            images.push([state.from, state.to, picture]);
          }
        }
        await open('');
        await page.screenshot({ path: path.join(home, 'blank.png'), clip: { x: 0, y: 0, width, height: high }, transparent: true, looks: 1 });
        const command = `node captions.mjs ${process.argv.slice(2).map((part) => (/^[\w./:=-]+$/.test(part) ? part : `"${part}"`)).join(' ')}`;
        fs.writeFileSync(layer, `${JSON.stringify({ print: film.print, command, width, height, high, top, lines: [`../${name}.srt`, ...(values.with ? [path.relative(home, path.resolve(values.with)).split(path.sep).join('/')] : [])], blank: 'blank.png', images })}\n`);
        written.push(show(layer));
        await sheet(browser, { film, cues, images, home, width, height, top, high, covered: app, fps, purpose });
        written.push(show(path.join(home, 'sheet.jpg')));
      }

      report({ cues, limits, fps, language, notes, exact: exact || given });
      if (below) { console.log(`\nBelow it, ${path.basename(values.with)}:`); report({ cues: below.cues, limits: below.limits, fps, language: below.language, notes: [], exact: true }); }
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

/** Best way to break the words into captions and lines: the cheapest of all ways, not the first that fits. turns = seconds at which the picture changes. */
function divide(words, { room, lines, speed, most, words: many, shortest, longest, keep }, turns) {
  const n = words.length;
  const gapAfter = (i) => (i + 1 < n ? words[i + 1].start - words[i].end : 9);
  // A pause is a good place to stop, also where the transcript has no full stops. After "and" or "the" somebody only takes a breath.
  const place = words.map((word, i) => { const pause = [0.25, 0.5, 0.9].filter((long) => gapAfter(i) > long).length; return Math.max(word.after, pause ? pause - (word.after === -1 ? 2 : 0) : -1); });
  const [wide, count] = [new Float64Array(n + 1), new Float64Array(n + 1)];
  words.forEach((word, i) => { wide[i + 1] = wide[i] + word.more; count[i + 1] = count[i] + word.count + word.glue.length; });
  const widthOf = (i, j) => wide[j] - wide[i] - words[i].more + words[i].wide;
  const countOf = (i, j) => count[j] - count[i] - words[i].glue.length;
  const fits = (i, j) => (widthOf(i, j) <= room && countOf(i, j) <= most) || j === i + 1;
  // Does the picture change between this word and the next one?
  const turn = words.map((word, i) => i + 1 < n && turns.some((time) => time >= word.end - FEW && time <= words[i + 1].start + FEW));
  /** The lines as the file breaks them itself, when all of them fit. */
  const given = (i, j) => {
    if (words[i].line !== 0 || (j < n && words[j].cue === words[i].cue) || words[j - 1].cue !== words[i].cue) return null;
    const breaks = [];
    for (let k = i + 1; k < j; k += 1) if (words[k].line !== words[k - 1].line) breaks.push(k);
    return breaks.length < lines && [i, ...breaks].every((from, k) => widthOf(from, breaks[k] ?? j) <= room) ? { cost: 0, breaks } : null;
  };
  /** Lines for the words i to j: { cost, breaks }, or null when they do not fit. */
  const wrap = (i, j, left) => {
    if (fits(i, j)) return { cost: widthOf(i, j) > room ? 200 : 0, breaks: [] };
    if (left < 2) return null;
    let best = null;
    for (let k = i + 1; k < j && fits(i, k); k += 1) {
      const rest = wrap(k, j, left - 1);
      if (!rest) continue;
      // Two lines of like length read best; a short upper line is better than a short lower one, and a single word is the worst.
      const [a, b] = [widthOf(i, k), rest.breaks.length ? room : widthOf(k, j)];
      const cost = LINE_COST[words[k - 1].after] + (Math.abs(a - b) / room) * 7 + (a > b * 1.2 ? 1 : 0) + (k === j - 1 && words[k].glue ? 12 : k === i + 1 && words[k].glue ? 6 : 0) + rest.cost + 1;
      if (!best || cost < best.cost) best = { cost, breaks: [k, ...rest.breaks] };
    }
    return best;
  };
  const large = new Set(); // lines of a given file that cannot stay whole
  if (keep) for (let i = 0; i < n;) { let j = i; while (j < n && words[j].cue === words[i].cue) j += 1; if (!(given(i, j) ?? wrap(i, j, lines)) || words[j - 1].end - words[i].start > longest || j - i > many) large.add(words[i].cue); i = j; }

  const best = Array.from({ length: n + 1 }, () => ({ cost: Infinity }));
  best[0] = { cost: 0 };
  for (let i = 0; i < n; i += 1) {
    if (best[i].cost === Infinity) continue;
    let [inner, ended] = [0, false];
    for (let j = i + 1; j <= n && j - i <= many; j += 1) {
      const k = j - 2; // the word before the last one: from now on it lies inside the caption
      if (k >= i) {
        if (words[k].source !== words[j - 1].source || (keep && words[k].cue !== words[j - 1].cue)) break;
        const gap = gapAfter(k);
        ended ||= words[k].after === 3;
        // A sentence that ends inside a caption: rather two captions, above all when the picture changes there.
        inner += (gap > 0.6 ? (gap - 0.6) * 25 : 0) + (words[k].after === 3 ? (lines > 1 ? 16 : 24) : 0) + (turn[k] && place[k] > 0 ? place[k] * 12 : 0) + (!words[k].exact && words[k].cue !== words[j - 1].cue && place[k] > 0 ? 5 : 0);
      }
      const spoken = words[j - 1].end - words[i].start;
      if (j > i + 1 && spoken > longest) break;
      const form = (keep && given(i, j)) || wrap(i, j, lines);
      if (!form) { if (widthOf(i, j) > room * (lines + 1)) break; continue; }
      if (keep && !large.has(words[j - 1].cue) && j < n && words[j].cue === words[j - 1].cue) continue;
      const time = Math.min(spoken + 1, (j < n ? words[j].start : Infinity) - words[i].start);
      const cost = best[i].cost + 8 + inner + form.cost + CUE_COST[j === n ? 3 : place[j - 1]] + Math.max(0, countOf(i, j) / speed - time) * 25 + Math.max(0, shortest - time) * 30
        + (!words[j - 1].exact && j < n && words[j].cue === words[j - 1].cue ? 5 : 0)
        // "near the river. Today": a sentence that has only just begun belongs into the next caption.
        + (ended && j < n && place[j - 1] < 2 ? 14 : 0)
        // Three words left alone read worse than two halves; a short sentence may stand alone.
        + ((i && place[i - 1] < 3) || (j < n && place[j - 1] < 3) ? Math.max(0, most * 0.5 - countOf(i, j)) * 0.4 + (j - i === 1 ? 10 : 0) : 0);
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

/**
 * From words to frames: in with the first word, out a little after the last, no flicker between two captions, and none
 * beside a change of the picture: the eye would see two changes, and start to read again.
 */
function timing(cues, { fps, limits: { shortest, longest, speed }, gap, last, scenes }) {
  const rate = fps.num / fps.den;
  const [soon, few] = [SOON, FEW].map((time) => Math.round(time * rate));
  const spoken = (cue) => Math.ceil(cue.words.at(-1).end * rate - 0.001);
  const read = (cue, to) => (to - cue.from) / rate >= Math.max(shortest, cue.count / speed);
  for (const [i, cue] of cues.entries()) {
    const before = cues[i - 1];
    cue.from = Math.max(before ? before.from + 1 : 0, Math.floor(cue.words[0].start * rate + 0.001));
    // Words that begin soon after a change, or a few frames before it, come together with it. The caption before goes two
    // frames earlier, also when its last word hangs over a little, if there was time to read it.
    const near = scenes.filter((frame) => frame >= cue.from - soon && frame <= cue.from + few && (!before || (frame - gap > before.from && (spoken(before) <= frame || (spoken(before) <= frame + few && read(before, frame - gap))))));
    if (near.length) cue.from = near.reduce((best, frame) => (Math.abs(frame - cue.from) < Math.abs(best - cue.from) ? frame : best));
  }
  for (const [i, cue] of cues.entries()) {
    const next = cues[i + 1]?.from ?? last + gap;
    const wanted = Math.max(cue.words.at(-1).end + 0.25, cue.words[0].start + shortest, cue.words[0].start + cue.count / speed);
    cue.to = Math.min(Math.ceil(wanted * rate), next - gap);
    // A gap of a few frames looks like a mistake: close it, unless the caption would stay too long.
    if (next - cue.to < 0.5 * rate && (next - gap - cue.from) / rate <= longest) cue.to = next - gap;
    // When everything is said and read, a caption goes with its picture and does not hang over into the next one.
    const scene = scenes.find((frame) => frame >= spoken(cue) - few && frame < cue.to && read(cue, frame));
    if (scene) cue.to = scene;
    cue.to = Math.max(cue.from + 1, Math.min(cue.to, last));
    cue.seconds = (cue.to - cue.from) / rate;
  }
  return cues;
}

/** Frames as times that people can look up: ["00:04.0 to 00:07.5", "00:31.2"]. */
function spans(frames, film) {
  const parts = [];
  for (const frame of frames) if (parts.length && frame - parts.at(-1)[1] <= film.count(0.6)) parts.at(-1)[1] = frame; else parts.push([frame, frame]);
  return [...parts.slice(0, 6).map((part) => [...new Set(part)].map((frame) => clock(film.time(frame), true).slice(0, -2)).join(' to ')), ...(parts.length > 6 ? [`${parts.length - 6} more`] : [])];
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
  list(cues.filter((cue, i) => cue.after === -1 && i + 1 < cues.length), 'Ends in the middle of a phrase:');
  if (notes.length) console.log(`\n${notes.map((note) => `  - ${note}`).join('\n')}`);
}

/** The captions on the pictures they will lie on, with what the platform covers. */
async function sheet(browser, { film, cues, images, home, width, height, top, high, covered, fps, purpose }) {
  const step = Math.max(1, Math.ceil(cues.length / 24));
  const work = workFolder(home, '.sheet-');
  try {
    const cells = await inTurns(cues.filter((_, i) => i % step === 0).map((cue, i) => async () => {
      const [, , picture] = images.find(([from, to]) => from <= cue.from && to > cue.from) ?? images[0];
      const image = path.join(work, `${i}.svg`);
      const ground = await behind(film, Math.floor((cue.from + cue.to) / 2), { width, height, target: path.join(work, String(i)) });
      fs.writeFileSync(image, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${ground}${covered ? coveredZone(covered, width, height) : ''}<image href="data:image/png;base64,${fs.readFileSync(path.join(home, picture)).toString('base64')}" y="${top}" width="${width}" height="${high}"/></svg>`);
      return { image, badge: clock((cue.from * fps.den) / fps.num, true).slice(0, -2), text: `${cue.seconds.toFixed(1)} s`, note: `${(cue.count / cue.seconds).toFixed(0)} characters a second` };
    }), 4);
    await drawSheets(browser, { folder: home, name: 'sheet', title: `Captions at ${width} × ${height}${covered ? `. Dark = covered by the app${purpose ? '' : ' (the strictest of Shorts, Reels and TikTok)'}` : ''}`, cells, columns: height > width ? 6 : 3, width: 1900 });
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

/** The recordings under a caption, placed and cropped as in the film but without its colours and titles, as an SVG fragment. */
async function behind(film, frame, { width, height, target }) {
  const parts = [];
  for (const [i, item] of visibleAt(film, frame).entries()) {
    const [w, h, left, top] = boxOf(item, width, height);
    const picture = `${target}-${i}.jpg`;
    const placed = (file, x, y, wide, high) => `<image href="data:image/${path.extname(file) === '.png' ? 'png' : 'jpeg'};base64,${fs.readFileSync(file).toString('base64')}" x="${x}" y="${y}" width="${wide}" height="${high}" preserveAspectRatio="none"/>`;
    parts.push(`<svg x="${left}" y="${top}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${item.kind === 'card' ? item.card : '#3a3f46'}"/>`);
    if (item.media?.video) await snapshot(item.media, item.kind === 'still' ? 0 : Math.min(item.from + (item.kind === 'film' ? film.time(frame - item.start) * item.speed : 0), item.media.duration - 0.1), picture, { width: 900, folder: path.dirname(target) });
    if (fs.existsSync(picture)) {
      const view = windowOf(item, w, h, (frame - item.start) / item.frames);
      const [across, down] = [(view.across * w) / view.width, (view.down * h) / view.height];
      parts.push(placed(picture, view.left * w - view.x * across, view.top * h - view.y * down, across, down));
      const wall = `${target}-${i}.png`;
      const plate = item.kind === 'still' ? null : await continued(film, item, { folder: path.join(film.folder, '.cache'), table: tablesIn(path.join(film.folder, '.cache')) });
      if (plate) { await ffmpeg(['-v', 'error', '-y', '-i', plate.file, '-vf', 'scale=360:-2:in_color_matrix=bt709,format=rgba', '-frames:v', '1', '-update', '1', wall]); parts.push(placed(wall, 0, 0, w, h)); }
    }
    parts.push('</svg>');
  }
  return parts.join('');
}
