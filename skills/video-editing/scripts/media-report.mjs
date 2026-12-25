/**
 * What is in the footage, and what will cause trouble. Run it before anything is cut.
 *
 *   node media-report.mjs footage/                     a folder with everything in it
 *   node media-report.mjs camA.mov rode.wav logo.png   or single files
 *   node media-report.mjs walk.mov --from 1:20 --to 1:28     a closer look: one sheet of this stretch, and where it stands
 *                                                            still; no report
 *
 * Options
 *   --out edit/report         where the report goes
 *   --pictures 15             pictures on the sheet of every recording, up to 60 (a closer look: 40)
 *
 * Writes report.md (read this), report.json, overview.jpg (all recordings, a row for each) and <recording>.jpg (pictures at equal
 * distances and the picture of its sound, speech on a blue ground). Nothing in the footage is changed.
 * Needs ffmpeg and Chrome, Edge or another Chromium.
 * It measures; it does not know what is important in a picture, who speaks or what is said. Look at the sheets, and get a
 * transcript for everything with speech. Exit 1 when a file cannot be read.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { UserError, launch } from './lib/browser.mjs';
import { ROWS, paint, soundRows } from './lib/draw.mjs';
import { crashed, madeFor, numbers, oneLine, openMedia, run, show, writeJson, workFolder } from './lib/edit.mjs';
import { STEP } from './lib/hear.mjs';
import { clock, inTurns, seconds } from './lib/media.mjs';
import { snapshot } from './lib/picture.mjs';
import { stillsOf } from './lib/see.mjs';
import { drawSheets, escapeHtml } from './lib/sheet.mjs';
import { facts, loudnessOf, mainRate, stillText, survey } from './lib/survey.mjs';
import { wordsBeside } from './lib/words.mjs';

const MEDIA = /\.(mp4|mov|m4v|mkv|webm|avi|mts|m2ts|ts|mxf|mpg|mpeg|3gp|wmv|flv|wav|mp3|m4a|aac|flac|ogg|opus|aif|aiff|wma|png|jpe?g|webp|heic|avif|tiff?|bmp|gif)$/i;

/** Every media file below a folder; what the scripts wrote themselves and hidden files stay out. */
function collect(entry) {
  if (!fs.existsSync(entry)) throw new UserError(`No such file or folder: ${entry}`);
  if (!fs.statSync(entry).isDirectory()) return [entry];
  if (fs.existsSync(path.join(entry, 'edit.json')) || fs.existsSync(path.join(entry, 'report.json'))) return [];
  return fs.readdirSync(entry, { withFileTypes: true }).filter((item) => !/^\.|^node_modules$/.test(item.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    .flatMap((item) => (item.isDirectory() ? collect(path.join(entry, item.name)) : MEDIA.test(item.name) ? [path.join(entry, item.name)] : []));
}

/** Programs that can write down speech on this computer, without sending it anywhere. */
export function transcribers() {
  const has = (name, ...args) => { const run = spawnSync(name, args, { encoding: 'utf8', timeout: 20_000 }); return !run.error && run.status === 0; };
  return [has('whisper-cli', '--help') && 'whisper-cli (whisper.cpp)', has('whisper', '--help') && 'whisper (Python)', has(process.platform === 'win32' ? 'python' : 'python3', '-c', 'import faster_whisper') && 'faster-whisper (Python)', has(process.platform === 'win32' ? 'python' : 'python3', '-c', 'import mlx_whisper') && 'mlx-whisper (Python)'].filter(Boolean);
}

await run(async () => {
  let options;
  try { options = parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, pictures: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' }, help: { type: 'boolean', short: 'h' } } }); } catch (error) { throw new UserError(`${error.message}. See --help.`); }
  const { values, positionals } = options;
  if (values.help || !positionals.length) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  const files = [...new Set(positionals.flatMap(collect).map((file) => path.resolve(file)))];
  if (!files.length) throw new UserError(`No video, sound or picture files in ${positionals.join(', ')}.`);
  const out = path.resolve(values.out ?? path.join('edit', 'report'));
  numbers(values, { pictures: [3, 60, 15] });
  const many = Math.round(values.pictures ?? (values.from || values.to ? 40 : 15));
  fs.mkdirSync(out, { recursive: true });
  if (values.from || values.to) return closer(files, many, out, values);
  const work = workFolder(out, '.work-');
  const browser = await launch();
  const broken = [];
  try {
    const clips = (await inTurns(files.map((file, i) => async () => {
      try {
        const found = await survey(file);
        const { media, used } = found;
        const pictures = media.kind === 'sound' ? [] : await inTurns(Array.from({ length: media.kind === 'still' ? 1 : Math.min(many, Math.max(3, Math.ceil(media.duration))) }, (_, k, count = media.kind === 'still' ? 1 : Math.min(many, Math.max(3, Math.ceil(media.duration)))) => async () => {
          const [at, image] = [media.duration * ((k + 0.5) / count), path.join(work, `${i}-${k}.jpg`)];
          await snapshot(media, at, image, { width: 480, folder: work });
          return fs.existsSync(image) ? { at, image } : null;
        }), 3);
        const lost = pictures.indexOf(null);
        if (lost >= 0 && !found.damage) found.troubles.push({ ask: true, text: `no picture can be read at about ${clock((media.duration * (lost + 0.5)) / pictures.length)}: the file is damaged or was cut off while it was copied. Get it again` });
        const loud = used ? await loudnessOf(file, used.track) : null;
        return { file, name: path.basename(file), ...found, pictures: pictures.filter(Boolean), loud, words: wordsBeside(file) };
      } catch (error) {
        if (!(error instanceof UserError)) throw error;
        const reason = error.message.replace(/^ff\w+ failed: /, '').replace(/\[[^\]]*@ 0x[0-9a-f]+\]\s*/g, '').replaceAll(`${file}: `, '');
        broken.push(crashed(error) ? `${show(file)}: ${crashed(error)}` : reason.startsWith(show(file)) ? reason : `${show(file)}: ${reason.slice(0, 160)}. Copy it from the card or the phone again`);
        return null;
      }
    }), 2)).filter(Boolean);
    const films = clips.filter(({ media }) => media.kind === 'film');
    const project = suggestions(clips, films, path.dirname(out));

    // A sheet for every recording, and one with a row for each.
    const names = new Map();
    const sheetName = (clip) => { let name = clip.name.replace(/\.\w+$/, '').replace(/[<>:"/\\|?*%#\s]+/g, '-'); while ([...names.values()].includes(name)) name += '-2'; names.set(clip, name); return `${name}.jpg`; };
    const CSS = `body{background:#fff;color:#1c1c1c}h1{font-size:19px;font-weight:600;margin:0 0 2px}p{margin:2px 0}.ask{color:#a61b1b}.does{color:#5c5c5c}main{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin:10px 0}figure{margin:0}img{width:100%;display:block;outline:1px solid #d9d9d9}figcaption{padding:3px 0;font-size:13px;color:#5c5c5c;font-variant-numeric:tabular-nums}${ROWS}.row time{color:#5c5c5c}text{fill:#5c5c5c}`;
    const wave = ({ media, used }, width, high, row) => {
      const every = Math.max(1, Math.ceil(used.levels.length / 30_000 / STEP / 20)) * 0.05;
      const n = Math.round(every / STEP);
      const lift = -12 - used.speech; // drawn as if the voice had been recorded at an ordinary level
      const list = Array.from({ length: Math.ceil(used.levels.length / n) }, (_, i) => Math.max(...used.levels.slice(i * n, i * n + n)) + lift);
      return soundRows(media.duration, { every, layers: [{ list, colour: '#2463c4' }], grounds: used.talk.map(([from, to]) => [from, to, '#d9e6fb']), width, high, row });
    };
    await inTurns(clips.filter(({ media }) => media.kind !== 'still').map((clip) => () => paint(browser, `<h1>${escapeHtml(clip.name)}</h1><p>${escapeHtml(facts(clip.media))}</p>
      ${clip.troubles.map(({ ask, text }) => `<p class="${ask ? 'ask' : 'does'}">${ask ? 'Decide: ' : ''}${escapeHtml(text)}</p>`).join('')}
      <main>${clip.pictures.map(({ at, image }) => `<figure><img src="${pathToFileURL(image).href}"><figcaption>${clock(at, true).slice(0, -2)}</figcaption></figure>`).join('')}</main>${clip.used ? wave(clip, 1560, 70) : ''}`, CSS, path.join(out, sheetName(clip)), 1640)), 2);
    const rows = clips.map((clip, i) => {
      const { pictures, media } = clip;
      const three = pictures.length > 3 ? [0.1, 0.5, 0.9].map((share) => pictures[Math.floor(share * pictures.length)]) : pictures;
      return `<section><div><h1><b>${i + 1}</b> ${escapeHtml(clip.name)}</h1><p>${escapeHtml(facts(clip.media))}</p>${clip.troubles.slice(0, 4).map(({ ask, text }) => `<p class="${ask ? 'ask' : 'does'}">${escapeHtml(text.length > 110 ? `${text.slice(0, 108)}…` : text)}</p>`).join('')}</div>${three.map(({ image }) => `<img src="${pathToFileURL(image).href}">`).join('')}${media.kind === 'sound' && clip.used ? wave(clip, 1040, 60, media.duration) : ''}</section>`;
    });
    const overview = [];
    for (let i = 0; i < rows.length; i += 12) {
      const target = path.join(out, rows.length > 12 ? `overview-${i / 12 + 1}.jpg` : 'overview.jpg');
      await paint(browser, rows.slice(i, i + 12).join(''), `${CSS}section{display:grid;grid-template-columns:1.25fr 1fr 1fr 1fr;gap:10px;border-top:1px solid #d9d9d9;padding:10px 0;align-items:start}section .row{grid-column:2/-1}section img{max-height:230px;object-fit:contain;object-position:left top}h1 b{display:inline-block;min-width:1.4em;color:#5c5c5c;font-weight:600}`, target, 1640);
      overview.push(target);
    }

    const tools = transcribers();
    fs.writeFileSync(path.join(out, 'report.md'), report({ clips, project, broken, names, tools, home: show(path.dirname(out)) }));
    writeJson(path.join(out, 'report.json'), { made: new Date().toISOString(), project: { size: project.size, fps: project.fps }, sources: project.sources, broken,
      clips: clips.map(({ file, media, used, troubles, sound, loud, words }) => ({ file: show(file), kind: media.kind, seconds: Number(media.duration.toFixed(3)), video: media.video, audio: media.audio, taken: media.taken, timecode: media.timecode, loudness: loud, voice: used && { track: used.track, speech: used.speech, noise: used.floor, clipped: used.clipped, alike: used.alike, stretches: used.talk.map((pair) => pair.map((time) => Number(time.toFixed(2)))) }, sound, transcripts: words.map(show), troubles })) });

    const howMany = (kind, name) => { const count = clips.filter(({ media }) => media.kind === kind).length; return `${count} ${name}${count === 1 ? '' : 's'}`; };
    console.log(`${howMany('film', 'film')}, ${howMany('sound', 'sound')}, ${howMany('still', 'picture')}; ${clock(films.reduce((sum, { media }) => sum + media.duration, 0))} of film`);
    const asks = [...project.notes.filter(({ ask }) => ask).map(({ text }) => text), ...clips.flatMap(({ name, troubles }) => troubles.filter(({ ask }) => ask).map(({ text }) => `${name}: ${text}`))];
    if (asks.length) console.log(`\nTo decide:\n${asks.map((text) => `  - ${text}`).join('\n')}`);
    if (broken.length) console.log(`\nNot readable:\n${broken.map((text) => `  - ${text}`).join('\n')}`);
    console.log(`\nWrote ${show(path.join(out, 'report.md'))}.${overview.length ? ` Look at ${overview.map(show).join(', ')} first, then at the sheet of every recording you may use.` : ''}`);
    return broken.length ? 1 : 0;
  } finally {
    await browser.close();
    fs.rmSync(work, { recursive: true, force: true });
  }
});

/** One stretch of one recording: where does the movement begin, which second is the good one? */
async function closer(files, many, out, values) {
  const media = files.length === 1 ? await openMedia(files[0]) : null;
  if (media?.kind !== 'film') throw new UserError('--from and --to look at one film: name a single recording.');
  const [from, to] = [seconds(values.from ?? '0'), Math.min(media.duration, values.to ? seconds(values.to) : Infinity)];
  if (!(from < to)) throw new UserError(`--from ${values.from ?? 0} --to ${values.to ?? 'the end'}: ${media.name} is ${clock(media.duration, true)} long.`);
  const count = Math.max(1, Math.min(many, Math.round((to - from) * (media.video.fps?.value ?? 25))));
  const work = workFolder(out, '.work-');
  const browser = await launch();
  try {
    const cells = (await inTurns(Array.from({ length: count }, (_, k) => async () => {
      const [at, image] = [from + ((to - from) * (k + 0.5)) / count, path.join(work, `${k}.jpg`)];
      await snapshot(media, at, image, { width: 400, folder: work });
      return fs.existsSync(image) ? { image, badge: clock(at, true).slice(0, -1) } : null;
    }), 4)).filter(Boolean);
    const tall = media.video.height > media.video.width;
    const [sheet] = await drawSheets(browser, { folder: out, name: `${media.name.replace(/\.\w+$/, '').replace(/[<>:"/\\|?*%#\s]+/g, '-')}-${Number(from.toFixed(2))}-${Number(to.toFixed(2))}`, title: `${media.name}: a picture every ${((to - from) / count).toFixed(2)} s`, cells, columns: tall ? 10 : 6, rows: 10, width: 1960 });
    console.log(`Look at ${show(path.join(out, sheet))}. The times are those of the recording, as edit.json wants them.`);
    const still = await stillsOf(media.file, { video: media.video, from, to });
    if (still.length) console.log(`From ${from.toFixed(1)} to ${to.toFixed(1)} s ${stillText(still, to)}.`);
    return 0;
  } finally {
    await browser.close();
    fs.rmSync(work, { recursive: true, force: true });
  }
}

/** What concerns the recordings together: one rate, one shape, one loudness, and a block for edit.json. */
function suggestions(clips, films, home) {
  const place = (file) => path.relative(home, path.resolve(file)).split(path.sep).join('/');
  const notes = [];
  // Speech without a picture is a recorder that ran along with a camera, or a narrator. sync.mjs can tell.
  const word = (file) => (/[^\w./-]/.test(show(file)) ? `"${show(file)}"` : show(file));
  const cameras = films.filter(({ used }) => used).map(({ file }) => word(file));
  const recorders = clips.filter(({ media, used }) => media.kind === 'sound' && used?.clear >= 12);
  if (cameras.length) for (const { name, file } of recorders) notes.push({ ask: false, text: `${name} has speech and no picture. Did it run along with a camera? Then the two belong together before anything is cut, and one transcript is enough: sync.mjs ${cameras.slice(0, 4).join(' ')} ${word(file)} --edit ${show(path.join(home, 'edit.json'))}. It says so when they have nothing in common` });
  const rates = mainRate(films.map(({ media }) => media));
  const fps = rates[0]?.rate ?? null;
  if (rates.length > 1) {
    notes.push({ ask: false, text: `mixed frame rates: ${rates.map(({ rate, seconds }) => `${Number(rate.value.toFixed(2))} (${clock(seconds)})`).join(', ')}. The film gets ${Number(fps.value.toFixed(2))}, because most of the footage has it. The renderer takes the nearest picture and never blends two` });
    // 25 pictures a second in a film with 30: played a fifth faster every picture is shown once. Speech cannot be played faster.
    const rough = films.map(({ name, media }) => ({ name, long: media.duration, rate: madeFor(media.video).value })).filter(({ rate }) => { const ratio = rate / fps.value; return ratio > 0.55 && ratio < 1.8 && Math.abs(ratio - 1) > 0.02; });
    if (rough.length) notes.push({ ask: false, text: `single pictures are left out or doubled in clips of another rate, which shows as a small stutter in pans and fast movement. Where nobody speaks "speed" shows every picture once: ${rough.slice(0, 12).map(({ name, long, rate }) => `${name} "speed": ${Number((fps.value / rate).toFixed(4))}, ${long.toFixed(1)} s become ${((long * rate) / fps.value).toFixed(1)}`).join('; ')}${rough.length > 12 ? ` and ${rough.length - 12} more` : ''}. Compare that length with the sentence before you lay a clip over it` });
  }
  const seconds = (test) => films.filter(({ media: { video } }) => test(video)).reduce((sum, { media }) => sum + media.duration, 0);
  const [lying, standing] = [seconds((video) => video.width >= video.height), seconds((video) => video.width < video.height)];
  if (lying && standing) notes.push({ ask: true, text: `horizontal (${clock(lying)}) and vertical (${clock(standing)}) recordings together: where will the film be shown? "fit": "blur" puts one into the other without cropping` });
  const main = films.filter(({ media: { video } }) => (video.width >= video.height) === lying >= standing).sort((a, b) => b.media.duration - a.media.duration)[0]?.media.video;
  const size = main ? [main.width, main.height].map((value) => value * Math.min(1, 1920 / Math.max(main.width, main.height), 1080 / Math.min(main.width, main.height))).map((value) => Math.round(value / 2) * 2).join('x') : null;
  if (main && Math.min(main.width, main.height) > 1100) notes.push({ ask: false, text: `recorded in ${main.width} × ${main.height}: in a full HD film there is room to zoom in up to ${(Math.min(main.width, main.height) / 1080).toFixed(1)} times without loss, enough to make one camera look like two` });
  // Voices recorded at different levels are the difference a listener notices first.
  const voices = clips.filter(({ used, loud, media }) => used && used.clear > 15 && media.kind !== 'still' && Number.isFinite(loud.loudness));
  const loudest = Math.max(...voices.map(({ loud }) => loud.loudness));
  const sources = {};
  for (const { file, sound, zoom, loud, media, words } of clips) {
    const gain = voices.some((clip) => clip.file === file) && voices.length > 1 && loudest - loud.loudness > 2 ? Math.round(loudest - loud.loudness) : 0;
    let name = path.basename(file).replace(/\.\w+$/, '').replace(/\s+/g, '-');
    while (sources[name]) name += '-2';
    sources[name] = { file: place(file), ...(words.length ? { transcript: place(words[0]) } : {}), ...(sound || gain ? { sound: { ...sound, ...(gain ? { gain } : {}) } } : {}), ...(zoom ? { zoom } : {}) };
  }
  if (voices.length > 1 && voices.some(({ loud }) => loudest - loud.loudness > 2)) notes.push({ ask: false, text: `voices at different levels: ${voices.map(({ name, loud }) => `${name} ${loud.loudness.toFixed(1)}`).join(', ')} LUFS; "gain" in the block below brings them together` });
  return { fps: fps && Number(fps.value.toFixed(3)), size, notes, sources };
}

function report({ clips, project, broken, names, tools, home }) {
  const spoken = clips.filter(({ used, media }) => used && used.clear >= 12 && media.kind !== 'still');
  const silent = spoken.filter(({ words }) => !words.length);
  const table = clips.map((clip, i) => `| ${i + 1} | ${names.has(clip) ? `[${clip.name}](${encodeURI(names.get(clip))}.jpg)` : clip.name} | ${facts(clip.media)} | ${clip.used ? `${clip.loud.loudness.toFixed(1)} LUFS, peak ${clip.loud.peak.toFixed(1)}${clip.used.clear < 12 ? '' : `, voice ${clip.used.clear.toFixed(0)} dB over the room`}` : ''} | ${clip.media.taken?.slice(0, 16).replace('T', ' ') ?? ''} |`);
  const list = (items) => items.map((item) => `- ${item}`).join('\n');
  return `# Footage

| | File | What it is | Sound | Recorded |
|---|---|---|---|---|
${table.join('\n')}

## Before the first cut

${list([...broken.map((text) => `**Not readable:** ${text}`), ...project.notes.map(({ ask, text }) => (ask ? `**Decide:** ${text}` : text)), ...(silent.length ? [`No transcript for ${silent.map(({ name }) => name).join(', ')}. ${tools.length ? `Installed here: ${tools.join(', ')}` : 'No local program for transcripts was found; references/captions.md says how to get one'}. A person must check names, numbers and every language that the program is weak in`] : []), ...(project.size ? [`Suggested: ${project.size} at ${project.fps} frames a second`] : [])])}

## Recording by recording

${clips.map((clip, i) => `### ${i + 1} ${clip.name}\n\n${clip.troubles.length ? list(clip.troubles.map(({ ask, text }) => (ask ? `**Decide:** ${text}` : text))) : 'Nothing to report.'}${clip.used && clip.used.talk.length ? `\n- Somebody speaks (or something sounds) for ${clock(clip.used.talk.reduce((sum, [from, to]) => sum + to - from, 0))} of ${clock(clip.media.duration)}, from ${clock(clip.used.talk[0][0], true).slice(0, -2)} to ${clock(clip.used.talk.at(-1)[1], true).slice(0, -2)}` : ''}`).join('\n\n')}

## For edit.json

Paths count from the folder ${home}, where edit.json goes.

\`\`\`json
"sources": {
${Object.entries(project.sources).map(([name, source]) => `  ${JSON.stringify(name)}: ${oneLine(source)}`).join(',\n')}
}
\`\`\`
`;
}
