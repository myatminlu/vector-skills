// Scripts of the graphic, motion and video skills, on good work and on planted faults. What needs a browser or ffmpeg is
// skipped on a machine that has none.
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { findBrowser, launch } from '../skills/ui-ux-audit/scripts/lib/browser.mjs';
import { readTranscript } from '../skills/ui-ux-audit/scripts/lib/media.mjs';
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
    execFile(process.execPath, [script, ...args], { cwd: tmp, encoding: 'utf8', timeout: 180_000 }, (error, out, err) => resolve({ code: error ? error.code : 0, stdout: out, stderr: err }));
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
const pngSize = (name) => { const bytes = fs.readFileSync(path.join(tmp, name)); return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]; };

const card = (street, style = '') => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Card</title>
<style>body { margin: 0; width: var(--w); height: var(--h); background: #fff; color: #1a1a1a; font-family: Arial, "Liberation Sans", "DejaVu Sans"; }
h1 { margin: 0; padding: 140px 90px 0; font-size: 110px; line-height: 1.1; } p { margin: 0; padding: 60px 90px; font-size: 52px; ${style} }</style>
<h1>Open on Sunday</h1><p>${street}</p></html>`;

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

  // ---- motion-design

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

  // ---- video-editing

  test('a talk is cut at its pauses, rendered to the frame, captioned and handed over', { skip: both }, async () => {
    const voice = '0.25*sin(2*PI*180*t)*(0.6+0.4*sin(2*PI*4*t))*(between(t,1,3)+between(t,4.5,6.5)+between(t,8,10.5))+0.0008*random(0)';
    fs.mkdirSync(path.join(tmp, 'talk'), { recursive: true });
    make('-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=12', '-f', 'lavfi', '-i', `aevalsrc='${voice}':s=48000:d=12`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', 'talk/talk.mp4');
    write('talk/talk.srt', '1\n00:00:01,000 --> 00:00:03,000\nWe open the door at six.\n\n2\n00:00:04,500 --> 00:00:06,500\nBread comes out of the oven at seven.\n\n3\n00:00:08,000 --> 00:00:10,500\nAt noon most of it is gone, so come early.\n');
    await run(video('media-report.mjs'), ['talk/talk.mp4', '--out', 'talk/report']);
    assert.ok(exists('talk/report/report.md') && exists('talk/report/overview.jpg'));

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
