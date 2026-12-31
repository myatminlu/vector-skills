// Scripts of the graphic, motion and video skills, on good work and on planted faults. What needs a browser or ffmpeg is
// skipped on a machine that has none.
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

import { decodePng } from '../skills/graphic-design/scripts/lib/image.mjs';
import { farthest, inkDistance } from '../skills/graphic-design/scripts/lib/ink.mjs';
import { findBrowser, launch } from '../skills/ui-ux-audit/scripts/lib/browser.mjs';
import { readTranscript, tools } from '../skills/ui-ux-audit/scripts/lib/media.mjs';
import { oldHeads } from '../skills/motion-design/scripts/lib/encode.mjs';
import { unitsOf } from '../skills/video-editing/scripts/lib/words.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skill = (name) => path.join(root, 'skills', name);
const graphic = (name) => path.join(skill('graphic-design'), 'scripts', name);
const motion = (name) => path.join(skill('motion-design'), 'scripts', name);
const video = (name) => path.join(skill('video-editing'), 'scripts', name);
// Spaces and other scripts in a path are normal on the machines of the people who use this.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'media skills ပုံ '));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));

const has = (command, args) => spawnSync(command, args, { stdio: 'ignore' }).status === 0;
const browser = (() => { try { return findBrowser() ? false : 'no browser'; } catch { return 'no browser'; } })();
const ffmpeg = has('ffmpeg', ['-version']) && has('ffprobe', ['-version']) ? false : 'no ffmpeg';
const both = browser || ffmpeg;

async function run(script, args, expected = 0) {
  const { code, stdout, stderr } = await new Promise((resolve) => {
    execFile(process.execPath, [script, ...args], { cwd: tmp, encoding: 'utf8', timeout: 400_000 }, (error, out, err) => resolve({ code: error ? error.code : 0, stdout: out, stderr: err }));
  });
  assert.equal(code, expected, `${path.basename(script)} ${args.join(' ')}\n${stdout}\n${stderr}`);
  assert.ok(!/\n\s+at .+:\d+:\d+/.test(stderr), `an expected problem must not print a stack trace\n${stderr}`);
  return stdout + stderr;
}
const write = (name, text) => { fs.mkdirSync(path.dirname(path.join(tmp, name)), { recursive: true }); fs.writeFileSync(path.join(tmp, name), text); return name; };
const read = (name) => fs.readFileSync(path.join(tmp, name), 'utf8');
const exists = (name) => fs.existsSync(path.join(tmp, name));
const make = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { cwd: tmp });
const frames = (name) => Number(execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', name], { cwd: tmp, encoding: 'utf8' }).replace(/\D/g, ''));
/** How much of a picture has a plain colour: share('red') = 0.25. */
function coloured(name) {
  const data = execFileSync('ffmpeg', ['-v', 'error', '-i', name, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { cwd: tmp, maxBuffer: 2 ** 28 });
  const wanted = { red: [1, 0, 0], lime: [0, 1, 0], blue: [0, 0, 1] };
  return (colour) => { let found = 0; for (let i = 0; i < data.length; i += 3) if (wanted[colour].every((on, k) => (on ? data[i + k] > 180 : data[i + k] < 70))) found += 1; return found / (data.length / 3); };
}
const pngSize = (name) => { const bytes = fs.readFileSync(path.join(tmp, name)); return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]; };

const card = (street, style = '') => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Card</title>
<style>body { margin: 0; width: var(--w); height: var(--h); background: #fff; color: #1a1a1a; font-family: Arial, "Liberation Sans", "DejaVu Sans"; }
h1 { margin: 0; padding: 140px 90px 0; font-size: 110px; line-height: 1.1; } p { margin: 0; padding: 60px 90px; font-size: 52px; ${style} }</style>
<h1>Open on Sunday</h1><p>${street}</p></html>`;
/** A page for paper that holds one drawing, bleed included: 1 unit is 1 mm. `words` are placed in millimetres from the corner of the sheet. */
const sheet = (drawing, [w, h], words = '') => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Sheet</title>
<style>body { margin: 0; } main { position: relative; overflow: hidden; width: calc(var(--w) + 2 * var(--bleed)); height: calc(var(--h) + 2 * var(--bleed)); }
svg { position: absolute; width: 100%; height: 100%; } p { position: absolute; margin: 0; font: 700 4mm/1.2 Arial, "Liberation Sans", "DejaVu Sans"; color: #fff; white-space: nowrap; }</style>
<main><svg viewBox="0 0 ${w} ${h}">${drawing}</svg>${words}</main></html>`;
const bytesOf = (name) => fs.readFileSync(path.join(tmp, name));
/** Every stream that lies anywhere in a PDF, unpacked, whether a page still uses it or not. */
const streamsOf = (name) => [...bytesOf(name).toString('latin1').matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map(([, data]) => { try { return zlib.inflateSync(Buffer.from(data, 'latin1')).toString('latin1'); } catch { return data; } });

describe('scripts of the graphic, motion and video skills', { concurrency: 3 }, () => {
  test('every script explains itself and refuses an unknown option', async () => {
    for (const name of ['graphic-design', 'motion-design', 'video-editing']) {
      const folder = path.join(skill(name), 'scripts');
      for (const script of fs.readdirSync(folder).filter((file) => file.endsWith('.mjs'))) {
        assert.match(await run(path.join(folder, script), ['--help']), /node |Usage/, `${name}/${script}`);
        await run(path.join(folder, script), ['--no-such-option'], 2);
      }
    }
  });

  // ---- graphic-design

  test('render.mjs makes the exact size, and compares the words with the approved ones', { skip: browser }, async () => {
    write('card/copy.txt', 'Open on Sunday\n12 Example Street\n');
    write('card/good.html', card('12 Example Street'));
    write('card/bad.html', card('21 Example Street', 'color: #cfcfcf;'));
    assert.match(await run(graphic('render.mjs'), ['card/good.html', '--for', 'ig-portrait', '--copy', 'card/copy.txt', '--review', '--out', 'card/out']), /word for word, and nothing was added/);
    assert.deepEqual(pngSize('card/out/good-ig-portrait.png'), [1080, 1350]);
    assert.ok(exists('card/out/good-ig-portrait-review.jpg'));
    const bad = await run(graphic('render.mjs'), ['card/bad.html', '--for', 'ig-portrait', '--copy', 'card/copy.txt', '--out', 'card/out'], 1);
    assert.match(bad, /approved "12 Example Street", but the artwork says "21 Example Street"/);
    assert.match(bad, /1\.55:1/);
    // Three sketches in a row shrink to fit the window, and the message says why.
    write('card/row.html', `<!doctype html><html lang="en"><meta charset="utf-8"><title>Row</title><body style="display: flex">${['a', 'b', 'c'].map((name) => `<section data-artboard="${name}" style="width: var(--w); height: var(--h)">${name}</section>`).join('')}</body></html>`);
    assert.match(await run(graphic('render.mjs'), ['card/row.html', '--size', '420x594', '--out', 'card/out'], 2), /Artboard "a" is \d+x594 px, but 420x594 needs 420x594\..+flex: none/);
  });

  test('render.mjs sees a covered digit, a veil over the words, and texts that run into each other', { skip: browser }, async () => {
    write('faults/page.html', `<!doctype html><html lang="en"><meta charset="utf-8"><title>Faults</title>
<style>body { margin: 0; width: var(--w); height: var(--h); background: #fff; color: #1a1a1a; font: 700 60px/1.5 Arial, "Liberation Sans", "DejaVu Sans"; }
p { position: absolute; left: 120px; margin: 0; } i { position: absolute; inset: 0; background: #d62b34; } .price { display: flex; }</style>
<p style="top: 120px">Free bread for <i style="inset: auto; width: 1.15em; height: 1.4em"></i>50 guests</p>
<p style="top: 360px">Every Friday<i style="background: rgb(255 255 255 / .75)"></i></p>
<p class="price" style="top: 600px"><span>Coffee</span><span>1200</span></p>
<p class="price" style="top: 840px; transform: rotate(-2deg)"><span>Tea</span><span>800</span></p></html>`);
    const found = await run(graphic('render.mjs'), ['faults/page.html', '--for', 'ig-portrait', '--out', 'faults'], 1);
    assert.match(found, /"50" in ".*50 guests" cannot be made out/);
    assert.match(found, /"Every Friday" has .+ A see-through layer lies above the words/);
    assert.match(found, /"Coffee" and "1200" stand \d+ px apart/);
    assert.match(found, /"Tea" and "800" stand \d+ px apart/);
  });

  test('mark-sheet.mjs accepts the example mark and sees a drawing that is cut off', { skip: browser }, async () => {
    await run(graphic('mark-sheet.mjs'), [path.join(skill('graphic-design'), 'assets/logo/mark.svg'), '--out', 'mark']);
    write('mark/wide.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><path d="M10 20H190V80H10Z" fill="#0a5c4a"/><path d="M180 30H260V70H180Z" fill="#0a5c4a"/></svg>');
    assert.match(await run(graphic('mark-sheet.mjs'), ['mark/wide.svg', '--out', 'mark'], 1), /beyond its viewBox and is cut at the right/);
    assert.ok(exists('mark/wide-mark-sheet.png'));
  });

  // preflight.mjs and report.mjs take pdftoppm where it is installed, so this way needs a test of its own on such a machine.
  test('the browser shows a page of a PDF whole, each time the one that is asked for', { skip: browser }, async () => {
    const corners = (colours) => `<div>${colours.map((colour) => `<i style="background:${colour}"></i>`).join('')}</div>`;
    const chrome = await launch();
    try {
      const page = await chrome.newPage();
      await page.goto(`data:text/html,${encodeURIComponent(`<style>@page { size: 90mm 60mm; margin: 0 } body { margin: 0 } div { width: 90mm; height: 60mm; display: grid; grid-template: 1fr 1fr / 1fr 1fr; break-after: page }</style>${corners(['#c00', '#0a0', '#00c', '#cc0'])}${corners(['#0cc', '#c0c', '#666', '#f80'])}`)}`, { settle: 0 });
      await page.pdf({ path: path.join(tmp, 'corners #1.pdf') });
      const cornersOf = (image) => {
        const { width, height, channels, data } = decodePng(image);
        return [[0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]].map(([x, y]) => [0, 1, 2].map((i) => Math.round(data[(Math.round(height * y) * width + Math.round(width * x)) * channels + i] / 17).toString(16)).join(''));
      };
      const seen = async (number) => cornersOf(await chrome.pdfPicture(path.join(tmp, 'corners #1.pdf'), { number, width: 980, height: 680, ready: (image) => new Set(cornersOf(image)).size > 1 }));
      assert.deepEqual(await Promise.all([seen(1), seen(2), seen(1)]), [['c00', '0a0', '00c', 'cc0'], ['0cc', 'c0c', '666', 'f80'], ['c00', '0a0', '00c', 'cc0']]);
    } finally {
      await chrome.close();
    }
  });

  test('preflight.mjs reads a print file and a picture the way a printer and a network do', { skip: browser }, async () => {
    write('print/flyer.html', card('12 Example Street'));
    await run(graphic('render.mjs'), ['print/flyer.html', '--for', 'a5', '--out', 'print']);
    assert.match(await run(graphic('preflight.mjs'), ['print/flyer-a5.pdf', '--print', '--for', 'a5', '--out', 'print/rgb'], 1), /Black text is RGB/);
    await run(graphic('render.mjs'), ['print/flyer.html', '--for', 'a5', '--ink', '#1a1a1a=K100', '--out', 'print/ink']);
    assert.match(await run(graphic('preflight.mjs'), ['print/ink/flyer-a5.pdf', '--print', '--for', 'a5', '--out', 'print/k']), /148\.00 x 210\.00 mm/);
    await run(graphic('render.mjs'), ['print/flyer.html', '--size', '1080x1350', '--out', 'print']);
    assert.match(await run(graphic('preflight.mjs'), ['print/flyer-1080x1350.png', '--for', 'story', '--out', 'print/story'], 1), /story needs 1080 x 1920/);
    // A post in the folder of the poster is still held against its network when the folder is checked for print.
    fs.mkdirSync(path.join(tmp, 'print/both'));
    fs.copyFileSync(path.join(tmp, 'print/flyer-1080x1350.png'), path.join(tmp, 'print/both/flyer-story.png'));
    assert.match(await run(graphic('preflight.mjs'), ['print/both', '--print', '--out', 'print/both/sheet'], 1), /story needs 1080 x 1920/);
  });

  test('render.mjs writes a print file anew, and preflight.mjs finds RGB that an older save left inside', { skip: browser }, async () => {
    write('anew/flyer.html', card('12 Example Street'));
    await run(graphic('render.mjs'), ['anew/flyer.html', '--for', 'a5', '--out', 'anew']);
    await run(graphic('render.mjs'), ['anew/flyer.html', '--for', 'a5', '--ink', '#1a1a1a=K100', '--out', 'anew/ink']);
    const [rgb, ink] = ['anew/flyer-a5.pdf', 'anew/ink/flyer-a5.pdf'].map((name) => bytesOf(name).toString('latin1'));
    assert.equal(ink.match(/%%EOF/g).length, 1);
    assert.doesNotMatch(ink, /\/Prev|\/Creator|Mozilla/);
    assert.ok(streamsOf('anew/flyer-a5.pdf').some((data) => /\srg\s/.test(data)));
    assert.ok(streamsOf('anew/ink/flyer-a5.pdf').some((data) => /0 0 0 1 k\s/.test(data)));
    assert.ok(!streamsOf('anew/ink/flyer-a5.pdf').some((data) => /\s(rg|RG)\s/.test(data)));

    // The way many programs save: the page is written once more behind the old bytes, and the old drawing stays.
    const drawing = [...rgb.matchAll(/(\d+) 0 obj\s*<<[^>]*>>\s*stream\r?\n/g)].find((hit) => { try { return /\srg\s/.test(zlib.inflateSync(Buffer.from(rgb.slice(hit.index + hit[0].length), 'latin1'), { finishFlush: zlib.constants.Z_SYNC_FLUSH }).toString('latin1')); } catch { return false; } });
    const content = streamsOf('anew/ink/flyer-a5.pdf').find((data) => /0 0 0 1 k\s/.test(data));
    const start = rgb.length + 1;
    const added = `\n${drawing[1]} 0 obj\n<</Length ${content.length}>>\nstream\n${content}\nendstream\nendobj\n`;
    fs.writeFileSync(path.join(tmp, 'anew/saved-a5.pdf'), Buffer.from(`${rgb}${added}xref\n${drawing[1]} 1\n${String(start).padStart(10, '0')} 00000 n \ntrailer\n<</Size ${rgb.match(/\/Size (\d+)/)[1]} /Root ${rgb.match(/\/Root (\d+)/)[1]} 0 R /Prev ${rgb.match(/startxref\s+(\d+)/)[1]}>>\nstartxref\n${rgb.length + added.length}\n%%EOF\n`, 'latin1'));
    assert.match(await run(graphic('preflight.mjs'), ['anew/saved-a5.pdf', '--print', '--out', 'anew/sheet']), /An earlier version of the drawing is still inside the file, in RGB/);
    assert.doesNotMatch(await run(graphic('preflight.mjs'), ['anew/ink/flyer-a5.pdf', '--print', '--out', 'anew/sheet']), /earlier version/);
  });

  test('a round piece is measured against its circle and comes with a cut line of its own', { skip: browser }, async () => {
    const ground = '<path d="M0 0H56V56H0Z" fill="#1d6147"/>';
    // Both lines keep 3 mm to a square; the first one of the bad piece stands in a corner that the round cut takes away.
    write('round/good.html', sheet(ground, [56, 56], '<p style="left:16mm;top:26mm">Plants</p>'));
    write('round/bad.html', sheet(ground, [56, 56], '<p style="left:8mm;top:9mm">Plants</p><p style="left:16mm;top:26mm">Pots</p>'));
    const ink = ['--ink', '#1d6147=C86 M35 Y75 K30'];
    await run(graphic('render.mjs'), ['round/bad.html', '--mm', '50x50', ...ink, '--out', 'round/square']);
    assert.match(await run(graphic('render.mjs'), ['round/bad.html', '--mm', '50x50', '--round', ...ink, '--out', 'round/out'], 1), /"Plants" (crosses the round cut line|is \d\.\d mm from the round cut)/);
    assert.match(await run(graphic('render.mjs'), ['round/good.html', '--mm', '50x50', '--round', '--cut', 'KissCut', ...ink, '--review', '--out', 'round/out']), /good-50x50mm-round-cut\.pdf .*spot colour KissCut/);
    assert.match(bytesOf('round/out/good-50x50mm-round-cut.pdf').toString('latin1'), /\/Separation \/KissCut/);
    // Laid over the artwork as it is, the line meets the cut: both sheets begin at the same corner.
    const boxes = (name) => ['MediaBox', 'TrimBox'].flatMap((box) => bytesOf(name).toString('latin1').match(new RegExp(`/${box} \\[([^\\]]+)\\]`))[1].split(' ').map(Number));
    boxes('round/out/good-50x50mm-round.pdf').forEach((value, i) => assert.ok(Math.abs(value - boxes('round/out/good-50x50mm-round-cut.pdf')[i]) < 0.001, `number ${i} of the boxes`));
    const found = await run(graphic('preflight.mjs'), ['round/out', '--out', 'round/sheet'], 1);
    assert.match(found, /"Plants" is (cut|\d\.\d mm from the round cut)/);
    assert.match(found, /nothing on it but lines in a spot colour \(KissCut\): a cut line/);
    assert.match(found, /✖ 1 to fix in 4 files/); // the bad one, and neither the good one nor the two cut lines
    // To show it, the finished piece without its corners.
    await run(graphic('render.mjs'), ['round/good.html', '--mm', '50x50', '--round', '--bleed', '0', '--type', 'png', '--ppi', '100', '--out', 'round/show']);
    assert.match(await run(graphic('preflight.mjs'), ['round/show/good-50x50mm-round.png', '--out', 'round/sheet']), /RGBA, see-through/);
    await run(graphic('render.mjs'), ['round/good.html', '--mm', '50x60', '--round'], 2);
    await run(graphic('render.mjs'), ['round/good.html', '--mm', '50x50', '--cut', 'KissCut'], 2);
  });

  test('preflight.mjs takes painted white for ink and still finds a missing bleed and an empty page', { skip: browser }, async () => {
    const [size, ground] = [[96, 60], '<path d="M0 0H96V60H0Z" fill="#1d6147"/>'];
    write('white/links.html', sheet(`${ground}<path d="M0 9L6 15L0 21Z M96 29L90 35L96 41Z" fill="#fff"/>`, size));
    write('white/logo.html', sheet('<path d="M20 20H76V40H20Z" fill="#fff"/>', size));
    write('white/short.html', sheet('<path d="M0 0H96V60H0Z" fill="#fff"/><path d="M3 3H93V57H3Z" fill="#1d6147"/>', size));
    write('white/empty.html', sheet('<path d="M0 0H96V60H0Z" fill="#fff"/>', size));
    write('white/spokes.html', sheet(`${ground}<path d="M10 10L40 30" stroke="#fff" stroke-width=".25"/><path d="M10 20L40 40" stroke="#fff" stroke-width=".5"/>`, size));
    for (const name of ['links', 'logo', 'short', 'empty', 'spokes']) await run(graphic('render.mjs'), [`white/${name}.html`, '--mm', '90x54', '--ink', '#1d6147=C86 M35 Y75 K30', '--out', 'white/out'], name === 'logo' || name === 'empty' ? 1 : 0);
    const judge = (name, expected) => run(graphic('preflight.mjs'), [`white/out/${name}-90x54mm.pdf`, '--print', '--out', 'white/sheet'], expected);
    assert.doesNotMatch(await judge('links', 0), /stops at the cut/);
    assert.match(await judge('logo', 0), /Everything on the page is white/);
    assert.match(await judge('short', 1), /colour stops at the cut on the left \(100% of the side\)/);
    assert.match(await judge('empty', 1), /The page is empty/);
    assert.match(await judge('spokes', 0), /most ink 226%[\s\S]+1 white line thinner than 1 pt on a ground of three or more inks, down to 0\.71 pt/);
  });

  test('preflight.mjs names a large black area that overprints the edge of another colour', { skip: browser }, async () => {
    const side = (name, drawing) => `<svg data-artboard="${name}" viewBox="0 0 96 60" style="display: block; width: 96mm; height: 60mm"><path d="M0 0H96V60H0Z" fill="#f2c14e"/>${drawing}</svg>`;
    // In front the green ends below the black. At the back the black area lies on one colour, and only a thin bar crosses the green.
    write('black/sides.html', `<!doctype html><html lang="en"><meta charset="utf-8"><title>Sides</title><body style="margin: 0">
${side('front', '<path d="M20 10H50V50H20Z" fill="#1d6147"/><path d="M40 20H80V40H40Z" fill="#1a1a1a"/>')}
${side('back', '<path d="M20 5H50V20H20Z" fill="#1d6147"/><path d="M10 12H80V14H10Z" fill="#1a1a1a"/><path d="M40 25H80V45H40Z" fill="#1a1a1a"/>')}</body></html>`);
    const print = async (black) => {
      await run(graphic('render.mjs'), ['black/sides.html', '--mm', '90x54', '--ink', '#f2c14e=C5 M25 Y80', '--ink', '#1d6147=C86 M35 Y75 K30', '--ink', `#1a1a1a=${black}`, '--out', 'black']);
      return run(graphic('preflight.mjs'), ['black/sides-90x54mm.pdf', '--print', '--out', 'black/sheet']);
    };
    const over = await print('K100 overprint');
    assert.match(over, /1 large area overprints, up to 40 x 20 mm \(page 1\), and the edge of another colour lies below/);
    assert.doesNotMatch(over, /K100 alone/); // the yellow below makes it deeper
    const alone = await print('K100');
    assert.match(alone, /A large black area is K100 alone/);
    assert.doesNotMatch(alone, /large area overprints/);
  });

  test('one brief holds the words and the inks of several pieces', { skip: browser }, async () => {
    const fence = '```';
    write('job/brief.md', `# The job\n\n${fence}copy post\nOpen on Sunday\n${fence}\n\n${fence}copy flyer sticker\n09 000 111\n${fence}\n\n${fence}copy\n# on every piece\n12 Example Street\n${fence}\n\n${fence}ink\n#1a1a1a=K100 overprint\n#ffd23f=C0 M16 Y82\n${fence}\n`);
    write('job/post.html', card('12 Example Street'));
    const all = await run(graphic('render.mjs'), ['job/post.html', '--for', 'ig-portrait', '--copy', 'job/brief.md', '--out', 'job'], 1);
    assert.match(all, /"09 000 111" is missing/);
    assert.match(all, /brief\.md.*#post takes those of one/);
    assert.match(await run(graphic('render.mjs'), ['job/post.html', '--for', 'ig-portrait', '--copy', 'job/brief.md#post', '--out', 'job']), /word for word, and nothing was added/);
    assert.match(await run(graphic('render.mjs'), ['job/post.html', '--for', 'ig-portrait', '--copy', 'job/brief.md#poster', '--out', 'job'], 2), /Its blocks are for post, flyer, sticker/);
    // The list holds an ink that this piece does not use. That is worth no word as long as every colour has its ink.
    const paper = await run(graphic('render.mjs'), ['job/post.html', '--for', 'a5', '--ink', 'job/brief.md', '--out', 'job']);
    assert.doesNotMatch(paper, /#ffd23f/);
    assert.match(paper, /#1a1a1a → K100 overprint/);
    assert.match(bytesOf('job/post-a5.pdf').toString('latin1'), /\/OP true/);
    assert.match(await run(graphic('preflight.mjs'), ['job/post-a5.pdf', '--out', 'job/sheet']), /most ink 100% and what overprints on top of it/);
    write('job/two.html', card('12 Example Street', 'color: #334455;'));
    assert.match(await run(graphic('render.mjs'), ['job/two.html', '--for', 'a5', '--ink', 'job/brief.md', '--out', 'job']), /#ffd23f does not occur in the artwork\. Its colours without an ink are #334455/);
  });

  test('a drawn name counts as words, and its PDF carries the title of the drawing', { skip: browser }, async () => {
    const name = '<path d="M10 10H190V50H10Z" fill="#1d6147"/>';
    write('name/words.txt', 'Fern & Pot\nOpen on Sunday\n12 Example Street\n');
    write('name/post.html', card('12 Example Street').replace('<h1>', `<svg viewBox="0 0 200 60" width="600" data-reads="Fern &amp; Pot">${name}</svg><h1>`));
    assert.match(await run(graphic('render.mjs'), ['name/post.html', '--for', 'ig-portrait', '--copy', 'name/words.txt', '--out', 'name/out']), /word for word, and nothing was added/);
    write('name/fern.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 60"><title>Fern &amp; Pot</title>${name}<text x="20" y="45" font-size="30" fill="#fff" font-family="Arial, Liberation Sans, DejaVu Sans">Pot</text></svg>`);
    await run(graphic('render.mjs'), ['name/fern.svg', '--type', 'pdf', '--out', 'name/out']);
    const info = bytesOf('name/out/fern.pdf').toString('latin1').match(/\/Title <([0-9a-f]+)>/)[1];
    assert.equal(Buffer.from(info, 'hex').toString('latin1').replace(/^\xfe\xff|\0/g, ''), 'Fern & Pot');
  });

  test('preflight.mjs goes into the folders of a hand-over and leaves its own sheets out', { skip: browser }, async () => {
    write('parts/print/flyer.html', card('12 Example Street'));
    await run(graphic('render.mjs'), ['parts/print/flyer.html', '--size', '1080x1350', '--review', '--out', 'parts/social/post']);
    fs.mkdirSync(path.join(tmp, 'parts/.old'));
    fs.copyFileSync(path.join(tmp, 'parts/social/post/flyer-1080x1350.png'), path.join(tmp, 'parts/.old/flyer-story.png'));
    for (let i = 0; i < 2; i += 1) { // the second time its own pictures lie there as well
      const found = await run(graphic('preflight.mjs'), ['parts', '--out', 'parts/preflight']);
      assert.match(found, /✓ 1 file: nothing that must be fixed/);
      assert.match(found, /do not send along: social.post.flyer-1080x1350-review\.jpg/);
    }
  });

  test('render.mjs names words that almost touch the edge of the colour field they stand on', { skip: browser }, async () => {
    write('tight/page.html', `<!doctype html><html lang="en"><meta charset="utf-8"><title>Tight</title>
<style>body { margin: 0; width: var(--w); height: var(--h); background: #fff; } p { position: absolute; left: 200px; margin: 0; background: #1d6147; color: #fff; font: 700 80px/1.5 Arial, "Liberation Sans", "DejaVu Sans"; }</style>
<p style="top: 100px; padding: 0 40px 0 5px">Almost out</p>
<p style="top: 400px; padding: 0 40px">Room enough</p>
<p style="top: 700px; line-height: 1; background: none; color: #1a1a1a; border-bottom: 4px solid">Only a rule</p></html>`);
    const found = await run(graphic('render.mjs'), ['tight/page.html', '--for', 'ig-portrait', '--out', 'tight']);
    assert.match(found, /! \d+ {2}"Almost out" stands \d+ px from the left edge of the colour field, 0\.\d\d of the type size/);
    assert.equal(found.match(/edge of the colour field/g).length, 1);
  });

  test('render.mjs shows a place close up, and refuses one it cannot read', { skip: browser }, async () => {
    write('close/card.html', card('12 Example Street'));
    await run(graphic('render.mjs'), ['close/card.html', '--for', 'ig-portrait', '--close', '10,40', '--close', '100,100', '--out', 'close']);
    assert.ok(exists('close/card-ig-portrait-close.jpg'));
    await run(graphic('render.mjs'), ['close/card.html', '--for', 'ig-portrait', '--close', '10', '--out', 'close'], 2);
    assert.match(await run(graphic('render.mjs'), ['close/card.html', '--for', 'ig-portrait', '--close', 'back:10,40', '--out', 'close']), /back:10,40: there is no piece of that name/);
  });

  test('the ink of two lines is measured where it comes closest', () => {
    /** A bitmap as the browser hands it over, from rows of # and dots. */
    const mask = (x, y, ...rows) => { const bits = new Uint8Array(Math.ceil((rows.length * rows[0].length) / 8)); [...rows.join('')].forEach((c, i) => { if (c === '#') bits[i >> 3] |= 1 << (i & 7); }); return { x, y, w: rows[0].length, h: rows.length, bits }; };
    const upper = mask(0, 0, '#####', '....#');
    assert.equal(inkDistance(upper, mask(0, 5, '#....', '#####'), 9), 4); // its foot is at the right and the head of the lower line at the left
    assert.equal(inkDistance(upper, mask(0, 5, '....#', '#####'), 9), 3);
    assert.equal(inkDistance(upper, mask(0, 2, '....#', '#####'), 9), 0); // they touch
    assert.equal(inkDistance(upper, mask(40, 2, '#####', '#####'), 9), 9); // nothing of it is near
    assert.equal(farthest(mask(0, 0, '#...', '....', '...#'), 0, 0), Math.hypot(3.5, 2.5));
  });

  test('render.mjs asks for air between the lines of a script with signs above and below', { skip: browser }, async () => {
    // The page puts the second line of each pair so that a known share of the type size stays free between the letters.
    const pair = (top, gap) => `<p style="top:${top}px" data-gap="${gap}">ااا</p><p style="top:${top}px">ااا</p>`;
    write('air/page.html', `<!doctype html><html lang="ar"><meta charset="utf-8"><title>Air</title>
<style>body { margin: 0; width: var(--w); height: var(--h); background: #fff; color: #1a1a1a; font: 100px/1.5 "DejaVu Sans", Arial, sans-serif; } p { position: absolute; left: 300px; margin: 0; }</style>
${pair(100, 0.03)}${pair(500, 0.08)}${pair(900, 0.15)}
<script>const pen = document.createElement('canvas').getContext('2d'); for (const el of document.querySelectorAll('[data-gap]')) { pen.font = getComputedStyle(el).font; const m = pen.measureText(el.textContent); el.nextElementSibling.style.top = parseFloat(el.style.top) + m.actualBoundingBoxAscent + m.actualBoundingBoxDescent + el.dataset.gap * 100 + 'px'; }</script></html>`);
    const found = await run(graphic('render.mjs'), ['air/page.html', '--for', 'ig-portrait', '--out', 'air'], 1);
    assert.match(found, /✖ \d+ {2}"ااا" and "ااا" below it stand \d px apart at the closest place, 0\.0[234] of the type size; Arabic script needs 0\.1/);
    assert.match(found, /! \d+ {2}"ااا" and "ااا" below it stand \d+ px apart at the closest place, 0\.0[789] of the type size/);
    assert.equal(found.match(/at the closest place/g).length, 2);
  });

  // ---- motion-design

  test('a font fetched by name comes from the newest package that holds files which can be unpacked', async () => {
    write('fetch.mjs', `import { fetchFont } from ${JSON.stringify(pathToFileURL(graphic('lib/font.mjs')).href)};
      try { console.log(JSON.stringify(await fetchFont({ name: process.argv[2], text: 'မြန်မာ Ab' }, 'type'))); } catch ({ message }) { console.log(message); }`);
    const fetched = (name) => run('--import', [pathToFileURL(path.join(root, 'tests/fake-registry.mjs')).href, 'fetch.mjs', name]);
    const { family, files, licence } = JSON.parse(await fetched('Leaf Script'));
    assert.deepEqual([family, files.map((file) => path.basename(file)), licence], ['Leaf Script', ['leaf-script-myanmar-400.ttf', 'leaf-script-latin-400.ttf'], 'OFL-1.1']);
    const font = fs.readFileSync(path.join(tmp, 'type/leaf-script-myanmar-400.ttf'));
    assert.deepEqual([font.readUInt32BE(0), font.toString('latin1', 12, 16), font.toString('latin1', 28, 35)], [0x00010000, 'name', 'myanmar']);
    assert.match(await fetched('New Sans'), /^Fontsource has "New Sans" only in a form that this script cannot read yet/);
  });

  test('easing.mjs says what a curve does and writes it for each platform', async () => {
    assert.match(await run(motion('easing.mjs'), ['standard', '--for', 'css']), /cubic-bezier\(0\.2, 0, 0, 1\)/);
    const spring = await run(motion('easing.mjs'), ['physics:380,30', '--for', 'css,swiftui,compose,reanimated']);
    assert.match(spring, /ratio 0\.77/); // 30 / (2 * sqrt(380))
    assert.match(spring, /linear\(/);
    assert.match(spring, /dampingRatio = 0\.7/);
  });

  test('render-motion.mjs gives every frame of the starter, and motion-check.mjs finds nothing to fix in it', { skip: both }, async () => {
    fs.cpSync(path.join(skill('motion-design'), 'assets/stage'), path.join(tmp, 'opener'), { recursive: true });
    const said = await run(motion('render-motion.mjs'), ['opener/scene.html', '--scale', '0.25', '--until', '2', '--to', 'mp4,gif', '--out', 'opener/out']);
    assert.match(said, /every file has all its frames/);
    const film = fs.readdirSync(path.join(tmp, 'opener/out')).find((name) => name.endsWith('.mp4'));
    assert.equal(frames(`opener/out/${film}`), 60);
    assert.match(await run(motion('motion-check.mjs'), ['opener/scene.html', '--until', '2.5', '--out', 'opener/check']), /Nothing that must be fixed/);
  });

  test('a price that is gone after a moment is named, and Burmese is taken apart into syllables, never into letters', { skip: both }, async () => {
    fs.cpSync(path.join(skill('motion-design'), 'assets/stage'), path.join(tmp, 'price'), { recursive: true });
    const scene = 'price/scene.html';
    // The price can be read for 2 s: long enough for two words, too short to keep them.
    write(scene, read(scene).replace('Then give people time to read it.', 'Only € 24.90').replace("film.move('p', { at: 'stop', for: 0.35, opacity: [0, 1] });", "film.move('p', { at: 'stop', for: 0.35, opacity: [0, 1] });\n  film.move('p', { at: 'stop+2.2', for: 0.2, opacity: [1, 0] });"));
    assert.match(await run(motion('motion-check.mjs'), [scene, '--out', 'price/check']), /24\.90” \(\d words\) can be read for 2\.\d+ s\. People want to keep a price/);

    write(scene, read(scene).replace('<h1><span>Say one thing</span><i id="dot"></i></h1>', '<h1 lang="my"><span>အကောင့်ဖွင့်ပါ တက္ကသိုလ်</span><i id="dot"></i></h1>').replace('</script>\n</html>', "  window.cut = film.split('h1 span', 'letters').length;\n</script>\n</html>"));
    const page = await launch();
    try {
      const tab = await page.newPage({ width: 1280, height: 720 });
      await tab.goto(pathToFileURL(path.join(tmp, scene)).href, { settle: 200 });
      const pieces = await tab.evaluate(() => [...document.querySelectorAll('h1 span span')].filter((el) => !el.childElementCount && el.textContent.trim()).map((el) => el.textContent));
      assert.equal(pieces.join(''), 'အကောင့်ဖွင့်ပါတက္ကသိုလ်');
      assert.deepEqual(pieces.filter((piece) => /^[\u1000-\u1021]\u1037?[\u103a\u1039]|^[\u102b-\u103e]/.test(piece)), [], 'a piece that cannot stand alone');
      assert.ok(pieces.length > 4, pieces.join(' | '));
    } finally {
      await page.close();
    }
  });

  test('motion-check.mjs finds flashes, movement that never stops, and what phones do not show of a Lottie file', { skip: both }, async () => {
    make('-f', 'lavfi', '-i', "color=black:s=320x180:r=30:d=2,geq=lum='if(lt(mod(N,6),3),16,235)':cb=128:cr=128", '-pix_fmt', 'yuv420p', 'flash.mp4');
    assert.match(await run(motion('motion-check.mjs'), ['flash.mp4', '--out', 'flash'], 1), /Must be fixed: Flashes: more than three in one second/);
    write('page.html', `<!doctype html><html lang="en"><meta charset="utf-8"><title>Page</title>
<style>#box { width: 80px; height: 80px; background: #0a5c4a; animation: go 1s infinite alternate; } @keyframes go { to { transform: translateX(200px); } } #panel { opacity: 0; transition: opacity .3s; } #panel.open { opacity: 1; }</style>
<div id="box"></div><button id="menu" onclick="panel.classList.toggle('open')">Menu</button><p id="panel">Three things</p></html>`);
    const page = await run(motion('motion-check.mjs'), ['page.html', '--do', 'click #menu', '--interrupt', '120', '--out', 'page'], 1);
    assert.match(page, /#box does not stop/);
    assert.match(page, /“reduce motion” switched on, #box still moves/);
    const tick = path.join(skill('motion-design'), 'assets/examples/tick.json');
    await run(motion('motion-check.mjs'), [tick, '--out', 'tick']);
    const lottie = JSON.parse(fs.readFileSync(tick, 'utf8'));
    lottie.layers[0].ks.r = { a: 0, k: 0, x: 'var $bm_rt; $bm_rt = time * 90;' };
    write('spin.json', JSON.stringify(lottie));
    assert.match(await run(motion('motion-check.mjs'), ['spin.json', '--out', 'tick'], 1), /uses an expression\. Not shown by the player for iOS, Android/);
  });

  /** A small film made with the stage: what stands on it, and its moves. */
  const scene = (name, { size = [640, 360], seconds = 2, css = '', body, moves }) => {
    fs.cpSync(path.join(skill('motion-design'), 'assets/stage'), path.join(tmp, name), { recursive: true });
    return write(`${name}/scene.html`, `<!doctype html><html lang="en"><meta charset="utf-8"><title>${name}</title><link rel="stylesheet" href="stage.css">
<style>#stage { background: #fff; color: #222; } svg { position: absolute; left: 0; top: 0; width: 100%; height: 100%; } ${css}</style>
<div id="stage">${body}</div><script src="stage.js"></script>
<script>const film = stage({ seconds: ${seconds}, fps: 25, shapes: { wide: [${size}] } }); ${moves}</script></html>`);
  };
  /** The pixels of a film or picture: [r, g, b, a] of each frame one after the other. */
  const pixels = (name, reader = []) => execFileSync('ffmpeg', ['-v', 'error', ...reader, '-i', name, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { cwd: tmp, maxBuffer: 2 ** 30 });

  test('on the stage a move goes on from where a thing is, and every part keeps the place its drawing gives it', { skip: browser }, async () => {
    const page = scene('places', {
      css: '#middle { position: absolute; left: 50%; top: 20px; width: 100px; height: 20px; translate: -50% 0; }',
      body: '<b id="middle"></b><svg viewBox="0 0 640 360"><rect id="plain" x="20" y="200" width="60" height="40"/><path id="mirrored" transform="matrix(-1 0 0 1 400 0)" d="M100 100h80v40h-80z"/><path id="line" d="M20 300h200" stroke="#222"/></svg><svg viewBox="0 0 100 20" preserveAspectRatio="none" style="width: 400px; height: 20px"><path id="stretched" d="M0 10h100" stroke="#222" vector-effect="non-scaling-stroke"/></svg>',
      moves: `film.move('#plain', { at: 0, for: 1, x: [0, 100], ease: 'linear' });
        film.move('#plain', { at: 0.5, for: 0.5, x: ['now', 0], ease: 'linear' });
        film.move('#middle', { at: 0, for: 1, y: [40, 0] });
        film.move('#mirrored', { at: 0, for: 1, rotate: [90, 0], scale: [0.5, 1] });
        film.move('#line, #stretched', { at: 0, for: 1, draw: [0, 1], ease: 'linear' });
        film.move('#middle', { at: 0.5, for: 0.25, reveal: [0, 1] });`,
    });
    const chrome = await launch();
    try {
      const tab = await chrome.newPage({ width: 640, height: 360 });
      const see = async (question) => {
        await tab.goto(`${pathToFileURL(path.join(tmp, page)).href}?plain${question}`, { settle: 100 });
        return tab.evaluate(() => {
          document.querySelector('#stage').style.transform = 'none';
          const { film } = window.stage;
          const middle = (id) => { const { x, y, width, height } = document.querySelector(id).getBoundingClientRect(); return [x + width / 2, y + height / 2].map(Math.round).join(); };
          const drawnTo = (id, y) => { const line = document.querySelector(id); return [10, 30, 45, 55, 75, 95].filter((x) => line.isPointInStroke(new DOMPoint(line.getBBox().x + (x / 100) * line.getBBox().width, y))).at(-1); };
          return { transparent: film.transparent, ground: getComputedStyle(document.querySelector('#stage')).backgroundColor, at: Object.fromEntries([0, 0.5, 0.75, 1.5].map((t) => { film.seek(t); return [t, { plain: middle('#plain'), middle: middle('#middle'), mirrored: middle('#mirrored'), dash: document.querySelector('#line').style.strokeDasharray, drawn: [drawnTo('#line', 300), drawnTo('#stretched', 10)], cut: document.querySelector('#middle').style.clipPath }]; })) };
        });
      };
      const { transparent, ground, at } = await see('');
      assert.deepEqual([0, 0.5, 0.75, 1.5].map((t) => at[t].plain), ['50,220', '100,220', '75,220', '50,220']);
      assert.deepEqual([at[0].middle, at[1.5].middle], ['320,70', '320,30'], 'translate: -50% in the CSS keeps its place');
      assert.deepEqual([at[0].mirrored, at[0.5].mirrored, at[1.5].mirrored], ['260,120', '260,120', '260,120'], 'a part with a transform of its own turns around its middle');
      assert.match(at[0.5].dash, /^0\.5/);
      assert.equal(at[1.5].dash, 'none', 'a line that is drawn is a plain line again');
      assert.deepEqual([at[0.5].drawn, at[1.5].drawn], [[45, 45], [95, 95]], 'half of a line is half of it, also when its drawing is stretched');
      assert.equal(at[0].cut, 'inset(50%)', 'before it opens, not even a hairline of it is there');
      assert.deepEqual([transparent, ground], [false, 'rgb(255, 255, 255)']);
      const clear = await see('&transparent');
      assert.deepEqual([clear.transparent, clear.ground], [true, 'rgba(0, 0, 0, 0)']);
    } finally {
      await chrome.close();
    }
  });

  test('the rest of a film is one picture, a jump into it is named, and so is an end that does not stand still', { skip: both }, async () => {
    const drawing = '<circle cx="80" cy="100" r="70" fill="#24407a"/><rect x="180" y="40" width="200" height="120" rx="12" fill="#c4553d"/>';
    const film = (name, width) => scene(name, {
      css: `svg { left: 100px; top: 60px; width: 400px; height: 200px; } #file { width: ${width}px; } p { position: absolute; left: 60px; top: 280px; margin: 0; font: 700 30px Arial, "Liberation Sans", "DejaVu Sans"; }`,
      body: `<svg id="parts" viewBox="0 0 400 200">${drawing}</svg><svg id="file" viewBox="0 0 400 200" preserveAspectRatio="none">${drawing}</svg><p>Slow Boat, bread and river water</p>`,
      moves: `film.move('#parts *', { at: 0, for: 0.7, y: [60, 0] }); film.move('p', { at: 0, for: 0.7, x: [-200, 0] });
        film.move('#parts', { at: 0.8, for: 0, opacity: [1, 0] }); film.move('#file', { at: 0.8, for: 0, opacity: [0, 1] });`,
    });
    const good = await run(motion('render-motion.mjs'), [film('rest', 400), '--to', 'mp4', '--out', 'rest/out']);
    assert.match(good, /the last 3\d frames: largest change 0 of 255/);
    assert.doesNotMatch(good, /jumps by a part of a pixel/);
    const hashes = execFileSync('ffmpeg', ['-v', 'error', '-i', 'rest/out/rest.mp4', '-f', 'framemd5', '-'], { cwd: tmp, encoding: 'utf8' }).split('\n').filter((line) => /^\d/.test(line)).map((line) => line.split(',').at(-1).trim());
    assert.equal(hashes.length, 50);
    assert.equal(new Set(hashes.slice(-28)).size, 1, 'the encoder goes on changing a picture that stands');
    assert.match(await run(motion('render-motion.mjs'), [film('jump', 400.6), '--to', 'mp4', '--out', 'jump/out']), /The picture jumps by a part of a pixel when it comes to rest at 0\.80 s/);

    // A box moves for a second. Then everything stands, but for 40 pixels that change their grey in every frame.
    const box = (spot, name) => make('-f', 'lavfi', '-i', 'color=white:s=1280x720:r=25:d=2.4', '-f', 'lavfi', '-i', 'color=navy:s=160x160:r=25:d=2.4', '-f', 'lavfi', '-i', 'color=0xb4b4b4:s=20x2:r=25:d=2.4',
      '-filter_complex', `[0][1]overlay=x='100+400*min(t,1)':y=200[a];[a][2]overlay=x=200:y=600:enable='${spot}'`, '-pix_fmt', 'yuv420p', name);
    box('gt(t,1)*lt(mod(n,2),1)', 'rest/uneasy.mp4');
    box('0', 'rest/calm.mp4');
    assert.match(await run(motion('motion-check.mjs'), ['rest/uneasy.mp4', '--out', 'rest/check']), /The end does not stand still/);
    assert.match(await run(motion('motion-check.mjs'), ['rest/calm.mp4', '--out', 'rest/check']), /Still end: it really stands/);
  });

  test('a transparent film for an editor says version 1 in every head, and its colour goes on under the soft edge', { skip: both }, async () => {
    fs.mkdirSync(path.join(tmp, 'clear'));
    write('clear/disc.html', `<!doctype html><html lang="en"><meta charset="utf-8"><title>Disc</title><style>body { margin: 0; } i { position: absolute; left: 60px; top: 60px; width: 100px; height: 100px; border-radius: 50%; background: #d4401c; animation: go .8s linear; } @keyframes go { from { transform: translateX(40px); } }</style><i></i></html>`);
    const args = ['clear/disc.html', '--size', '240x220', '--transparent', '--fps', '25', '--seconds', '0.6', '--out', 'clear'];
    const { version } = tools();
    if (version[0] < 7) {
      assert.match(await run(motion('render-motion.mjs'), [...args, '--to', 'mov'], 2), /transparent ProRes with two faults.+Take ffmpeg 7 or newer/);
      assert.match(await run(motion('render-motion.mjs'), [...args, '--to', 'mov,webm,apng', '--small', '120'], 1), /Must be fixed: mov was left out/);
    } else {
      assert.match(await run(motion('render-motion.mjs'), [...args, '--to', 'mov,webm,apng', '--small', '120']), /every file has all its frames/);
      assert.equal(await oldHeads(path.join(tmp, 'clear/disc.mov')), 0);
    }
    // Black, which a browser leaves under everything it has not painted, must not get into the edges.
    for (const [file, reader] of [['clear/disc.webm', ['-c:v', 'libvpx-vp9']], ['clear/disc.png', []]]) {
      const data = pixels(file, reader);
      let [count, off] = [0, 0];
      for (let i = 0; i < data.length; i += 4) if (data[i + 3] >= 16 && data[i + 3] <= 160) { count += 1; off += Math.max(Math.abs(data[i] - 0xd4), Math.abs(data[i + 1] - 0x40), Math.abs(data[i + 2] - 0x1c)); }
      assert.ok(count > 500 && off / count < 8, `${file}: the colour of ${count} pixels at the edge is ${(off / count).toFixed(1)} of 255 off`);
    }
    // The number behind "icpf" and the length of the head: whatever this ffmpeg writes, it is read frame by frame.
    make('-f', 'lavfi', '-i', 'color=red:s=64x64:r=25:d=0.2,format=yuva444p10le', '-c:v', 'prores_ks', '-profile:v', '4444', 'clear/heads.mov');
    const film = fs.readFileSync(path.join(tmp, 'clear/heads.mov'));
    const heads = [];
    for (let at = film.indexOf('icpf'); at >= 0; at = film.indexOf('icpf', at + 4)) heads.push(at + 6);
    assert.equal(heads.length, 5);
    for (const [old, all] of [[0, heads], [2, heads.slice(1, 3)]]) {
      for (const at of all) film.writeUInt16BE(old ? 0 : 1, at);
      fs.writeFileSync(path.join(tmp, 'clear/heads.mov'), film);
      assert.equal(await oldHeads(path.join(tmp, 'clear/heads.mov')), old);
    }
  });

  test('motion-check.mjs names what is large and fast or stops dead, and says nothing about what is still hidden', { skip: both }, async () => {
    const check = (name, settles) => run(motion('motion-check.mjs'), [scene(name, {
      size: [1280, 720], seconds: 1.8,
      css: '#leaf { position: absolute; left: 700px; top: 120px; width: 400px; height: 400px; background: #c4553d; } #stone { position: absolute; left: 60px; top: 440px; width: 60px; height: 60px; background: #24407a; }',
      body: '<svg viewBox="0 0 1280 720"><clipPath id="edge"><path d="M60 60h500v100h-500z"/></clipPath><g clip-path="url(#edge)"><path id="letter" d="M80 80h60v80h-60z"/></g></svg><i id="leaf"></i><i id="stone"></i>',
      moves: `film.move('#leaf', { at: 0.1, for: 0.8, rotate: [${settles ? 20 : 90}, 0], ease: 'inOut' });
        film.move('#stone', { at: 0.1, for: 0.5, y: [-360, ${settles ? 6 : 0}], ease: 'fall' }); ${settles ? "film.move('#stone', { at: 0.6, for: 0.2, y: ['now', 0], ease: 'inOut' });" : ''}
        film.move('#letter', { at: 0.2, for: 0.6, y: [900, 0], ease: 'out' });`,
    }), '--out', `${name}/check`]);
    const hard = await check('hard', false);
    assert.match(hard, /Fastest: a corner of #leaf, (?:5\d|6\d|7\d) px in one frame/);
    assert.match(hard, /Large and fast, so at 25 fps one sees single pictures: #leaf/);
    assert.match(hard, /Stops dead, from full speed to nothing: #stone/);
    const soft = await check('soft', true);
    assert.doesNotMatch(soft, /Large and fast|Stops dead/);
    // Most of its 900 px it goes behind the edge, where nobody sees it.
    assert.doesNotMatch(hard + soft, /Fastest: a corner of #letter|(?:Large and fast|Jumps farther)[^\n]*#letter/);
  });

  test('a logo that moves by itself: at rest it is the still file, and it stands still for people who asked for less motion', { skip: both }, async () => {
    const wing = (id, own) => `<path id="${id}" ${own} d="M104 20 C120 4 160 0 180 10 C176 50 130 60 104 56 Z" fill="#8a3b2a"/>`;
    const mirror = 'transform="matrix(-1 0 0 1 200 0)"';
    const file = (name, inside, style = '') => write(`mark/${name}.svg`, `<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 70" width="200" height="70"><title>Moth</title>${style && `<style>${style}</style>`}${inside}</svg>`);
    const folds = (query) => `${query} { #left, #right { transform-origin: 100px 35px; animation: fold 1s 0.2s ease-in-out; } @keyframes fold { 40% { transform: scaleX(0.4); } } }`;
    const asks = folds('@media (prefers-reduced-motion: no-preference)');
    file('mark', wing('right', '') + wing('left', mirror));
    file('shifted', wing('right', '') + wing('left', mirror), asks);
    file('moving', `${wing('right', '')}<g id="left">${wing('l', mirror)}</g>`, asks);
    file('careless', `${wing('right', '')}<g id="left">${wing('l', mirror)}</g>`, folds('@media all'));
    const still = '<source media="(prefers-reduced-motion: reduce)" srcset="mark.svg">';
    const page = (name, ...pictures) => write(`mark/${name}.html`, `<!doctype html><html lang="en"><meta charset="utf-8"><title>${name}</title><body>${pictures.map(([src, beside]) => `<picture>${beside ? still : ''}<img src="${src}.svg" width="200" height="70" alt=""></picture>`).join('')}</body></html>`);

    const good = await run(motion('motion-check.mjs'), [page('good', ['moving', true]), '--out', 'mark/check']);
    assert.match(good, /Reduced motion: nothing moves, and all content is there/);
    assert.doesNotMatch(good, /At rest/);
    const bad = await run(motion('motion-check.mjs'), [page('bad', ['shifted', true], ['careless', false]), '--out', 'mark/check'], 1);
    assert.match(bad, /At rest shifted\.svg is not what mark\.svg shows/);
    assert.match(bad, /With “reduce motion” switched on, careless\.svg still moves\. A picture that moves needs a still one beside it/);
    assert.doesNotMatch(bad, /does not stop/);

    // As a file of its own it is a film as long as its animation, and the name in <title> is not a text that somebody has to read.
    const alone = await run(motion('motion-check.mjs'), ['mark/moving.svg', '--out', 'mark/check']);
    assert.match(alone, /moving\.svg · 1920x1080 · 1\.20 s/);
    assert.match(alone, /#right +\d+ px there and back/);
    assert.doesNotMatch(alone, /Moth/);
  });

  // ---- video-editing

  test('a talk is cut at its pauses, rendered to the frame, captioned and handed over', { skip: both }, async () => {
    const voice = '0.25*sin(2*PI*180*t)*(0.6+0.4*sin(2*PI*4*t))*(between(t,1,3)+between(t,4.5,6.5)+between(t,8,10.5))+0.0008*random(0)';
    fs.mkdirSync(path.join(tmp, 'talk'), { recursive: true });
    make('-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=12', '-f', 'lavfi', '-i', `aevalsrc='${voice}':s=48000:d=12`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', 'talk/talk.mp4');
    write('talk/talk.srt', '1\n00:00:01,000 --> 00:00:03,000\nWe open the door at six.\n\n2\n00:00:04,500 --> 00:00:06,500\nBread comes out of the oven at seven.\n\n3\n00:00:08,000 --> 00:00:10,500\nAt noon most of it is gone, so come early.\n');
    await run(video('media-report.mjs'), ['talk/talk.mp4', '--out', 'talk/report']);
    assert.ok(exists('talk/report/report.md') && exists('talk/report/overview.jpg'));
    assert.doesNotMatch(read('talk/report/report.md'), /hum/);

    await run(video('rough-cut.mjs'), ['talk/talk.mp4', '--out', 'talk/edit/edit.json']);
    const { pieces } = JSON.parse(read('talk/edit/edit.json'));
    assert.equal(pieces.length, 3);
    for (const [i, [from, to]] of [[1, 3], [4.5, 6.5], [8, 10.5]].entries()) {
      assert.ok(pieces[i].from <= from && pieces[i].from > from - 0.4 && pieces[i].to >= to && pieces[i].to < to + 0.5, `piece ${i + 1}: ${pieces[i].from} to ${pieces[i].to}`);
    }
    await run(video('rough-cut.mjs'), ['talk/edit/edit.json', '--drop', '2']);
    const kept = JSON.parse(read('talk/edit/edit.json')).pieces;
    assert.deepEqual(kept.map((piece) => piece.id), [1, 3]);

    await run(video('render-edit.mjs'), ['talk/edit/edit.json', '--preview']);
    const length = kept.reduce((sum, piece) => sum + Math.round((piece.to - piece.from) * 25), 0);
    assert.ok(Math.abs(frames('talk/edit/preview.mp4') - length) <= 1, `${frames('talk/edit/preview.mp4')} frames instead of ${length}`);
    assert.ok(exists('talk/edit/preview-cuts.jpg') && exists('talk/edit/preview-sound.jpg'));

    await run(video('captions.mjs'), ['talk/edit/edit.json', '--no-layer']);
    const lines = readTranscript(path.join(tmp, 'talk/edit/captions/en.srt'));
    assert.equal(lines.length, 2);
    assert.match(read('talk/edit/captions/en.srt'), /open the door at six[\s\S]+come early/);

    await run(video('export-edit.mjs'), ['talk/edit/edit.json', '--to', 'fcpxml']);
    const project = fs.readdirSync(path.join(tmp, 'talk/edit/handover')).find((name) => name.endsWith('.fcpxml'));
    assert.equal(read(`talk/edit/handover/${project}`).match(/<(?:asset-)?clip\b/g).length, 2);

    assert.match(await run(video('deliver-check.mjs'), ['talk/edit/preview.mp4', '--for', 'reel', '--out', 'talk/check'], 1), /wrong shape for Instagram Reels/);
  });

  test('the sheet of the cuts shows the last picture before and the first picture after a cut', { skip: both }, async () => {
    // Red until the cut; the second film is green for the one picture on which it comes in, and blue from then on.
    fs.mkdirSync(path.join(tmp, 'pair'), { recursive: true });
    const film = (name, look) => make('-f', 'lavfi', '-i', `${look},format=yuv420p`, '-c:v', 'libx264', '-preset', 'ultrafast', `pair/${name}.mp4`);
    film('one', 'color=red:s=320x180:r=30000/1001:d=2');
    film('two', "color=blue:s=320x180:r=30000/1001:d=2,drawbox=c=lime:t=fill:enable='eq(n,30)'");
    write('pair/edit.json', JSON.stringify({ sources: { one: { file: 'one.mp4' }, two: { file: 'two.mp4' } }, pieces: [{ source: 'one', from: 0, to: 0.5005 }, { source: 'two', from: 1.001, to: 1.5015 }] }));
    await run(video('render-edit.mjs'), ['pair/edit.json', '--preview']);
    const share = coloured('pair/preview-cuts.jpg');
    assert.ok(share('red') > 0.02 && share('lime') > 0.02, `red ${share('red')}, green ${share('lime')}`);
    assert.equal(share('blue'), 0, 'the second picture after the cut is on the sheet');
  });

  test('the hum of the mains is found, named and taken out, and loud pauses of the film are named', { skip: ffmpeg }, async () => {
    const said = '0.25*sin(2*PI*180*t)*(0.6+0.4*sin(2*PI*4*t))*(between(t,1,3)+between(t,4.5,6.5)+between(t,8,10.5))+0.0006*(random(0)-0.5)';
    fs.mkdirSync(path.join(tmp, 'hum'), { recursive: true });
    make('-f', 'lavfi', '-i', 'color=gray:s=320x180:r=25:d=12', '-f', 'lavfi', '-i', `aevalsrc='${said}+0.01*sin(2*PI*50*t)+0.004*sin(2*PI*150*t)':s=48000:d=12`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', '-shortest', 'hum/hum.mov');
    make('-f', 'lavfi', '-i', `aevalsrc='${said}+0.004*sin(2*PI*55*t)':s=48000:d=12`, 'hum/bass.wav'); // a steady tone, not of the mains
    await run(video('media-report.mjs'), ['hum/hum.mov', 'hum/bass.wav', '--out', 'hum/report']);
    const report = read('hum/report/report.md');
    assert.match(report, /a steady hum from the mains \(50, 150 Hz, -4\d dB\)/);
    assert.match(report, /"hum": \{ "file": "hum\.mov", "sound": \{ "hum": \[50, 150\] \} \}/);
    assert.equal(report.match(/hum from the mains/g).length, 1, 'a tone of 55 Hz is not the mains');

    const film = (name, sound) => { write(`hum/${name}.json`, JSON.stringify({ output: { size: '320x180', fps: 25 }, sources: { talk: { file: 'hum.mov', sound } }, pieces: [{ source: 'talk' }] })); return run(video('render-edit.mjs'), [`hum/${name}.json`, '--sound', '--out', `hum/${name}.wav`]); };
    const quiet = (name) => Number(spawnSync('ffmpeg', ['-hide_banner', '-ss', '3.4', '-t', '0.8', '-i', `hum/${name}.wav`, '-af', 'volumedetect', '-f', 'null', '-'], { cwd: tmp, encoding: 'utf8' }).stderr.match(/mean_volume: (-?[\d.]+)/)[1]);
    assert.match(await film('as-it-is', undefined), /the room is heard between the sentences, -\d\d dB at [\s\S]*"hum"/);
    assert.doesNotMatch(await film('without', { hum: [50, 150] }), /the room is heard/);
    assert.ok(quiet('as-it-is') > -48 && quiet('without') < -70, `pauses at ${quiet('as-it-is')} dB, without the hum ${quiet('without')} dB`);
  });

  test('the example for another shape works as it stands: the hair stays, and the wall goes on without a seam', { skip: both }, async () => {
    const page = fs.readFileSync(path.join(skill('video-editing'), 'references', 'picture.md'), 'utf8');
    const example = page.match(/```json\n(\{[\s\S]*?"keep"[\s\S]*?)```/)[1];
    fs.mkdirSync(path.join(tmp, 'tall/footage'), { recursive: true });
    const film = (name, look, seconds) => make('-f', 'lavfi', '-i', `color=gray:s=1920x1080:r=10:d=${seconds}`, '-vf', `format=yuv420p,${look},noise=alls=6:allf=t`, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '14', `tall/footage/${name}.mp4`);
    // A lit wall, a table, somebody in a blue shirt; the head is red, and as high as "keep" says.
    film('talk', "geq=lum='190+25*X/W-20*Y/H':cb=124:cr=130,drawbox=x=0:y=880:w=1920:h=200:c=0x8a6a4c:t=fill,drawbox=x=780:y=600:w=360:h=480:c=0x3f5f7f:t=fill,drawbox=x=800:y=150:w=320:h=440:c=red:t=fill", 10);
    film('hands', "geq=lum='120+20*Y/H':cb=112:cr=142,drawbox=x=700:y=300:w=240:h=400:c=0x3c8c3c:t=fill,drawbox=x=1000:y=420:w=230:h=140:c=red:t=fill", 6);
    write('tall/edit/edit.json', example);
    const said = await run(video('render-edit.mjs'), ['tall/edit/edit.json', '--preview']);
    assert.doesNotMatch(said, /"keep" is cut off|nobody said what/);
    make('-ss', '0.5', '-i', 'tall/edit/preview.mp4', '-frames:v', '1', '-vf', 'crop=iw:iw*16/9:0:0,scale=108:192', 'tall/first.png');
    const pixels = execFileSync('ffmpeg', ['-v', 'error', '-i', 'tall/first.png', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { cwd: tmp });
    const at = (x, y) => [0, 1, 2].map((k) => pixels[(y * 108 + x) * 3 + k]);
    const red = Array.from({ length: 192 }, (_, y) => y).filter((y) => { const [r, g] = at(54, y); return r > 150 && g < 90; });
    // The captions stand between 28 and 53 of 192; the whole head lies below them and is not cut off.
    assert.ok(red[0] > 53 && red.at(-1) < 150 && red.length > 60, `the head goes from ${red[0]} to ${red.at(-1)}`);
    const steps = Array.from({ length: red[0] - 3 }, (_, y) => Math.abs(at(20, y + 1)[1] - at(20, y)[1]));
    assert.ok(Math.max(...steps) <= 4, `the wall above the head has a step of ${Math.max(...steps)}`);
    assert.ok(at(20, 2)[1] > 150, 'the place above the recording is not black');
  });

  test('captions change with the picture, end lines where the sense ends, and leave the lines of a person alone', { skip: both }, async () => {
    fs.mkdirSync(path.join(tmp, 'beside'), { recursive: true });
    make('-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=16', '-f', 'lavfi', '-i', 'anoisesrc=a=0.02:d=16:r=48000', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', 'beside/talk.mp4');
    const words = (text, from, each) => text.split(' ').map((word, i) => ({ word: ` ${word}`, start: from + i * each, end: from + (i + 0.8) * each }));
    const said = [words('We bake the bread at night.', 0.3, 0.4), words('It needs eight hours of rest.', 3.2, 0.4), words('Then it goes into the oven.', 6.3, 0.4)];
    write('beside/talk.json', JSON.stringify({ segments: said.map((list) => ({ text: list.map((item) => item.word).join(''), start: list[0].start, end: list.at(-1).end, words: list })) }));
    // The size changes at 3.0 s inside one take, and a picture lies on top from 6.12 s.
    write('beside/edit.json', JSON.stringify({ output: { size: '640x360', fps: 25 }, sources: { talk: { file: 'talk.mp4', transcript: 'talk.json' } },
      pieces: [{ id: 1, source: 'talk', from: 0, to: 3 }, { id: 2, source: 'talk', from: 3, to: 9, zoom: 1.2 }], over: [{ card: '#224466', piece: 2, at: 3.12, for: 2 }] }));
    await run(video('captions.mjs'), ['beside/edit.json', '--no-layer']);
    const cues = readTranscript(path.join(tmp, 'beside/captions/en.srt'));
    const near = (time, value) => Math.abs(time - value) < 0.011;
    for (const change of [3, 6.12]) {
      const next = cues.findIndex((cue) => near(cue.start, change));
      assert.ok(next > 0, `no caption begins on the change at ${change} s: ${JSON.stringify(cues)}`);
      assert.ok(near(cues[next - 1].end, change - 0.08), `the one before ends at ${cues[next - 1].end}, two frames before ${change} are ${change - 0.08}`);
    }
    // In narrow lines a number stays with its noun, and no word stands alone at the end.
    await run(video('captions.mjs'), ['beside/edit.json', '--no-layer', '--size', '360x640']);
    const lines = readTranscript(path.join(tmp, 'beside/captions/en.srt')).flatMap((cue) => cue.text.split('\n'));
    assert.ok(!lines.some((line) => /\beight$/.test(line)), JSON.stringify(lines));
    assert.ok(lines.every((line) => line.includes(' ')), JSON.stringify(lines));
    // Somebody set the lines by hand: they come out as they went in.
    write('beside/captions/by-hand.srt', '1\n00:00:00,300 --> 00:00:02,900\nWe bake\nthe bread at night.\n');
    await run(video('captions.mjs'), ['beside/captions/by-hand.srt', '--edit', 'beside/edit.json', '--out', 'beside/hand']);
    const drawn = fs.readdirSync(path.join(tmp, 'beside/hand')).filter((name) => name.endsWith('.srt'))[0] ?? null;
    assert.match(read(drawn ? `beside/hand/${drawn}` : 'beside/captions/by-hand.srt'), /We bake\r?\nthe bread at night\./);
  });

  test('at "speed" 1.1988 a clip with 25 pictures a second shows each of them once, and layers in a row leave no gap', { skip: ffmpeg }, async () => {
    // Every picture of the clip is four levels lighter than the one before it, the ground is black.
    fs.mkdirSync(path.join(tmp, 'once'), { recursive: true });
    make('-f', 'lavfi', '-i', 'color=gray:s=320x180:r=25:d=2.2', '-vf', "format=yuv420p,geq=lum='20+4*N':cb=128:cr=128", '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '8', 'once/steps.mp4');
    make('-f', 'lavfi', '-i', 'color=black:s=320x180:r=30000/1001:d=3', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', 'once/ground.mp4');
    const over = [[0, 0.1, 0.85], [0.85, 0, 1.15], [2, 1, 0.9]].map(([at, from, long]) => ({ source: 'steps.mp4', piece: 1, at, from, for: long, speed: 1.1988 }));
    write('once/edit.json', JSON.stringify({ output: { size: '320x180', fps: 29.97 }, pieces: [{ id: 1, source: 'ground.mp4', from: 0, to: 2.9 }], over }));
    await run(video('render-edit.mjs'), ['once/edit.json', '--out', 'once/film.mp4']);
    const planes = execFileSync('ffmpeg', ['-v', 'error', '-i', 'once/film.mp4', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-'], { cwd: tmp, maxBuffer: 2 ** 26 });
    const numbers = Array.from({ length: planes.length / 86_400 }, (_, i) => Math.round((planes[i * 86_400 + 28_960] - 20) / 4)); // one point in the middle
    assert.ok(numbers.length === 87 && numbers.every((number) => number >= 0), `the ground is seen between two layers: ${numbers}`);
    const places = [0, 25, 60]; // where the three layers begin
    numbers.forEach((number, i) => { if (!places.includes(i)) assert.equal(number - numbers[i - 1], 1, `picture ${i}: ${numbers}`); });
  });

  test('a second film in another shape starts without the old crops and says how long it is over the limit', { skip: ffmpeg }, async () => {
    fs.mkdirSync(path.join(tmp, 'second'), { recursive: true });
    make('-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=12', '-f', 'lavfi', '-i', 'anoisesrc=a=0.02:d=12:r=48000', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', 'second/talk.mp4');
    write('second/edit.json', JSON.stringify({ title: 'For the website', output: { size: '640x360', fps: 25 }, sources: { talk: { file: 'talk.mp4', zoom: 1.02 } },
      pieces: [{ id: 1, source: 'talk', from: 0, to: 5, zoom: 1.3, focus: [0.3, 0.4], says: 'One.' }, { id: 2, source: 'talk', from: 6, to: 11, says: 'Two.' }],
      over: [{ source: 'talk', piece: 1, at: 1, from: 6, for: 2, box: { x: 0.5, y: 0.1, width: 0.4 } }] }));
    const said = await run(video('rough-cut.mjs'), ['second/edit.json', '--size', '360x640', '--for', 'vertical', '--max', '8', '--out', 'second/short.json']);
    assert.match(said, /lasts 10\.0 s and may last 8 s .*2\.0 s still have to go/);
    const short = JSON.parse(read('second/short.json'));
    assert.deepEqual([short.output.size, short.output.max], ['360x640', 8]);
    assert.ok(![...short.pieces, ...short.over].some((item) => item.zoom || item.focus || item.box), JSON.stringify(short));
    assert.equal(short.sources.talk.zoom, 1.02, 'what hides a line at the edge stays');
    assert.ok(JSON.parse(read('second/edit.json')).pieces[0].focus, 'the first film is left alone');
  });

  test('the report names a line at the edge, still pictures and the bars of music; the check names still close-ups', { skip: both }, async () => {
    fs.mkdirSync(path.join(tmp, 'marks'), { recursive: true });
    // A light box goes across a dark ground, in the one with a light line at the right edge, in the other only after 1.4 s.
    const film = (name, look, seconds, more = []) => make('-f', 'lavfi', '-i', `color=gray:s=640x360:r=25:d=${seconds}`, ...more, '-vf', `format=yuv420p,geq=lum='${look}':cb=128:cr=128`, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '14', '-shortest', `marks/${name}.mp4`);
    const box = (from) => `if(gt(X,633)*${from},190,if(between(X,100+80*max(0,T-1.4*${1 - from}),190+80*max(0,T-1.4*${1 - from}))*between(Y,120,210),150,60))`;
    film('edge', box(1), 4, ['-f', 'lavfi', '-i', 'anoisesrc=a=0.05:d=4:r=48000', '-c:a', 'aac']);
    film('close', box(0), 4);
    // Four chords of 1.5 s, then the same again: a round takes 6 s.
    const chord = (tone, k) => [1, 1.26, 1.5].map((step) => `sin(2*PI*${(tone * step).toFixed(2)}*t)`).join('+').replace(/^(.*)$/, `($1)*exp(-1.2*mod(t,1.5))*eq(floor(mod(t,6)/1.5),${k})`);
    make('-f', 'lavfi', '-i', `aevalsrc='0.1*(${[220, 174.61, 261.63, 196].map(chord).join('+')})':s=44100:d=27`, 'marks/music.wav');
    await run(video('media-report.mjs'), ['marks/edge.mp4', 'marks/close.mp4', 'marks/music.wav', '--out', 'marks/edit/report']);
    const report = read('marks/edit/report/report.md');
    assert.match(report, /"edge": \{[^\n]*"zoom": 1\.0[1-4] \}/);
    assert.doesNotMatch(report, /"close": \{[^\n]*"zoom"/);
    assert.match(report, /### 2 close\.mp4[\s\S]*?stands still from 0\.0 to 1\.[34] s/);
    const [, from, to] = report.match(/comes round every (?:5\.99|6\.0[01]) s\..*"from": ([\d.]+), "to": ([\d.]+), "loop": true/) ?? assert.fail(report);
    const rounds = (to - from) / 6;
    assert.ok(rounds > 2.5 && Math.abs(rounds - Math.round(rounds)) < 0.002, `${rounds} rounds`);

    write('marks/edit/edit.json', JSON.stringify({ output: { size: '640x360', fps: 25, max: 3 }, sources: { talk: { file: '../edge.mp4', zoom: 1.03 }, close: { file: '../close.mp4' } },
      pieces: [{ id: 1, source: 'talk', from: 0, to: 4 }], over: [{ source: 'close', piece: 1, at: 1, from: 0, for: 2.4 }] }));
    await run(video('render-edit.mjs'), ['marks/edit/edit.json', '--sound', '--out', 'marks/edit/sound.wav']);
    await run(video('render-edit.mjs'), ['marks/edit/edit.json', '--out', 'marks/edit/final.mp4']);
    write('marks/edit/en.srt', '1\n00:00:00,100 --> 00:00:03,900\nGood morning.\n');
    write('marks/edit/en.vtt', 'WEBVTT\n\n00:00:00.100 --> 00:00:03.900\nGood morning.\n');
    const said = await run(video('deliver-check.mjs'), ['marks/edit/final.mp4', '--edit', 'marks/edit/edit.json', '--for', 'web', '--captions', 'marks/edit/en.srt'], 1);
    assert.match(said, /4\.0 s long, and it may last 3 s: 1\.0 s have to go/);
    assert.match(said, /a close-up stands still at 00:01\.\d\d for 1\.\d s \(close/);
    assert.doesNotMatch(said, /needs? .*\.vtt|do not read \.srt/, 'the .vtt lies beside the .srt');
  });

  test('a finished Burmese film gets captions without a single cut: a person writes the words behind the lines', { skip: both }, async () => {
    const voice = '0.25*sin(2*PI*180*t)*(0.6+0.4*sin(2*PI*4*t))*(between(t,1,3)+between(t,4.5,6.5))+0.0008*random(0)';
    fs.mkdirSync(path.join(tmp, 'whole'), { recursive: true });
    make('-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=25:duration=8', '-f', 'lavfi', '-i', `aevalsrc='${voice}':s=48000:d=8`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', 'whole/talk.mp4');
    await run(video('rough-cut.mjs'), ['whole/talk.mp4', '--whole', '--fillers', 'um', '--out', 'whole/no.json'], 2);
    await run(video('rough-cut.mjs'), ['whole/talk.mp4', '--whole', '--out', 'whole/edit.json']);
    const { pieces } = JSON.parse(read('whole/edit.json'));
    assert.equal(pieces.length, 2);
    assert.equal(pieces[0].from, 0);
    assert.equal(pieces[0].to, pieces[1].from);
    assert.ok(Math.abs(pieces[1].to - 8) < 0.05, `the last line ends at ${pieces[1].to}`);
    const lines = ['မုန့်ဆိုင်ကို ခြောက်နာရီမှာ ဖွင့်ပါတယ်။', 'အကောင့်ဖွင့်ပြီးမှ မှာပါ။'];
    let line = 0;
    write('whole/paper.md', read('whole/paper.md').replace(/^(- \[x\].*)\(no words\)$/gm, (_, start) => start + lines[line++]));
    assert.equal(line, 2);
    await run(video('rough-cut.mjs'), ['--apply', 'whole/paper.md']);
    await run(video('captions.mjs'), ['whole/edit.json', '--no-layer']);
    const cues = readTranscript(path.join(tmp, 'whole/captions/my.srt'));
    assert.equal(cues.map((cue) => cue.text.replace(/\s+/g, ' ')).join(' '), lines.join(' '));
    assert.ok(cues[0].start > 0.7 && cues[0].start < 1.3 && cues.at(-1).start > 4.2, JSON.stringify(cues));
  });

  test('Burmese lines end between words that belong apart, never inside a syllable', () => {
    for (const text of ['အကောင့်ကို တကယ့်လူ အရင်ဖွင့်ပါ', 'အမြဲတမ်း အကောင်းဆုံး တက္ကသိုလ်ကို သွားတယ်။', 'တနင်္လာနေ့ မနက်မှာ ဥက္ကဋ္ဌ မလာဘူး', 'ဒေါင်းလုဒ်လုပ်ပြီး ပရိုဖိုင်ကို ပြင်ပါ']) {
      const units = unitsOf(text);
      assert.equal(units.map((unit, i) => (i ? unit.glue : '') + unit.text).join(''), text);
      for (const { text: unit } of units) assert.ok(!/^[\u1000-\u1021]\u1037?[\u103a\u1039]|^[\u102b-\u103e]|^[အတမ]$/.test(unit), `"${unit}" in ${units.map((one) => one.text).join(' | ')}`);
    }
  });

  test('sync.mjs finds where a recorder belongs', { skip: ffmpeg }, async () => {
    // noise that swells and falls like speech, and never repeats
    const sound = '0.5*(random(0)-0.5)*max(0,sin(2*PI*0.7*t)+sin(2*PI*1.13*t+1)+sin(2*PI*0.31*t+2))';
    fs.mkdirSync(path.join(tmp, 'sync'), { recursive: true });
    make('-f', 'lavfi', '-i', 'color=gray:s=320x180:r=25:d=30', '-f', 'lavfi', '-i', `aevalsrc='${sound}':s=48000:d=30`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', '-shortest', 'sync/camera.mov');
    make('-ss', '1.25', '-i', 'sync/camera.mov', '-vn', '-ac', '1', 'sync/recorder.wav');
    const said = await run(video('sync.mjs'), ['sync/camera.mov', 'sync/recorder.wav']);
    const offset = Number(said.match(/"?offset"?:? *(-?\d+\.\d+)/)?.[1]);
    assert.ok(Math.abs(offset - 1.25) < 0.002, said);
  });
});
