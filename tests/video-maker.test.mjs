// Scripts of the skill video-maker, as far as they can be tested without drawing a film: the folder of a new film, which scenes a change makes old,
// and editing and checking on small films with planted faults. What needs ffmpeg or numpy and Pillow is skipped on a machine without them (CI gets them).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const skill = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'video-maker');
// Spaces and other scripts in a path are normal on the machines of the people who use this.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'video maker ပုံ '));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));

const has = (command, args) => spawnSync(command, args, { stdio: 'ignore' }).status === 0;
const python = has('python3', ['--version']) ? 'python3' : 'python';
const env = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1' };
function py(args, expected = 0, cwd = tmp) {
  const run = spawnSync(python, args, { cwd, encoding: 'utf8', env, timeout: 300_000 });
  assert.equal(run.status, expected, `${args.join(' ')}\n${run.stdout}\n${run.stderr}`);
  assert.ok(!run.stderr.includes('Traceback'), `an expected problem must not print a stack trace\n${run.stderr}`);
  return run.stdout + run.stderr;
}
const script = (name) => path.join(skill, 'scripts', name);
const film = (name) => path.join(tmp, name);
const json = (...parts) => JSON.parse(fs.readFileSync(path.join(...parts), 'utf8'));

describe('a new film', () => {
  test('is not begun before somebody has said how long it shall be', () => {
    assert.match(py([script('new_film.py'), 'no-length'], 1), /how long shall the film be\? Ask the user, with a recommendation/);
    assert.ok(!fs.existsSync(film('no-length')));
    for (const wrong of ['6m', '1:75', '2', '-30', '2:00:00']) assert.match(py([script('new_film.py'), 'wrong', `--length=${wrong}`], 1), /--length: seconds or minutes:seconds/);
  });

  test('keeps the agreed length, and starts clean with the example to read', () => {
    py([script('new_film.py'), 'bees', '--length', '2:30', '--title', 'ပျား', '--lang', 'my', '--size', '1920x1080']);
    const settings = json(film('bees'), 'film.json');
    assert.equal(settings.length, 150); assert.equal(settings.title, 'ပျား'); assert.deepEqual(settings.size, [1920, 1080]); assert.deepEqual(settings.chapters, {});
    assert.equal(json(film('bees'), 'script', 'script.json').scenes[0].lines[0].say, '');
    assert.ok(fs.existsSync(path.join(film('bees'), 'example', 'script.json'))); assert.ok(!fs.existsSync(path.join(film('bees'), 'film', 'scenes', 'why.js')));
    assert.ok(!/\{\{(title|name|size)\}\}/.test(fs.readFileSync(path.join(film('bees'), 'README.md'), 'utf8')));
    for (const tool of ['edit.py', 'sheets.py', 'find.py', 'video_check.py', 'env.py']) assert.ok(fs.existsSync(path.join(film('bees'), 'tools', tool)), tool);
  });

  test('never writes into a folder that has something in it', () => {
    fs.mkdirSync(film('mine')); fs.writeFileSync(path.join(film('mine'), 'notes.txt'), 'mine');
    assert.match(py([script('new_film.py'), 'mine', '--length', '30'], 1), /is not empty/);
    assert.deepEqual(fs.readdirSync(film('mine')), ['notes.txt']);
  });

  test('the example is whole: every scene, every part on the screen is spoken', () => {
    py([script('new_film.py'), 'example', '--example']);
    const { scenes, read = {} } = json(film('example'), 'script', 'script.json');
    for (const scene of scenes) {
      assert.ok(fs.existsSync(path.join(film('example'), 'film', 'scenes', `${scene.id}.js`)), scene.id);
      for (const line of scene.lines) {
        const bare = (text) => text.replace(/[\s*/|"“”‘’.,!?၊။]/g, '');
        for (const part of line.show.split('|')) { const said = Object.entries(read).reduce((t, [a, b]) => t.replaceAll(a, b), part); assert.ok(bare(line.say).includes(bare(said)) || bare(line.say).includes(bare(part)), `${scene.id}: ${part}`); }
      }
    }
  });
});

describe('what goes to the platforms', { skip: process.platform === 'win32' ? 'the skill asks for WSL on Windows' : false }, () => {
  const scene = (id, t0, t1, ...lines) => ({ id, t0, t1, lines: lines.map(([say, a, b]) => ({ say, t0: a, t1: b, src: 0, words: say.split(' ').map((text, i, all) => ({ text, big: false, row: 0, t: a + ((b - a) * i) / all.length })) })) });
  function timeline(chapters, ...scenes) {
    const at = (...parts) => path.join(film('talk'), ...parts); if (!fs.existsSync(film('talk'))) py([script('new_film.py'), 'talk', '--length', '60', '--lang', 'en', '--title', 'Tea']);
    fs.writeFileSync(at('film.json'), JSON.stringify({ ...json(at('film.json')), chapters })); fs.mkdirSync(at('build'), { recursive: true });
    fs.writeFileSync(at('build', 'timeline.json'), JSON.stringify({ duration: scenes.at(-1).t1, scenes })); fs.writeFileSync(at('script', 'page.md'), 'How tea is made.\n\n{{chapters}}\n');
    return (name) => fs.readFileSync(at('out', name), 'utf8');
  }

  test('chapters are written the way YouTube takes them, or not at all', () => {
    // YouTube ignores all chapters without a word when the first is not 00:00, there are fewer than three, or one is shorter than ten seconds
    let read = timeline({ a: 'Leaf', b: 'Water', c: 'Cup', d: 'End' }, scene('a', 0, 12), scene('b', 12, 18), scene('c', 18, 40), scene('d', 40, 61));
    py([path.join(film('talk'), 'tools', 'page.py')]); assert.deepEqual(read('description.txt').match(/^\d\d:\d\d .+$/gm), ['00:00 Leaf', '00:12 Water', '00:40 End']);
    read = timeline({ a: 'Leaf', b: 'Water', c: 'Cup' }, scene('a', 0, 6), scene('b', 6, 17), scene('c', 17, 26));
    assert.match(py([path.join(film('talk'), 'tools', 'page.py')]), /YouTube needs three of 10 seconds/); assert.ok(!/\d\d:\d\d/.test(read('description.txt')));
  });

  test('subtitles can be read in time, and stand there as srt, vtt and transcript', () => {
    const long = 'Pour the water slowly over the leaves, wait for three minutes, take the leaves out, and drink the tea while it is warm, best without sugar.';
    const read = timeline({}, scene('a', 0, 20, ['Tea is a leaf.', 0.5, 2.5], [long, 3, 14], ['This one is spoken much too fast for anybody who wants to read it.', 15, 16.5]));
    const told = py([path.join(film('talk'), 'tools', 'subtitles.py')]); assert.match(told, /too fast to read at 1[56]/); assert.ok(!/too fast to read at [0-9]\./.test(told), told);
    const cues = [...read('talk.en.srt').matchAll(/(\d\d):(\d\d):(\d\d),(\d\d\d) --> (\d\d):(\d\d):(\d\d),(\d\d\d)\n([\s\S]*?)\n(?:\n|$)/g)].map((m) => ({ a: +m[2] * 60 + +m[3] + m[4] / 1000, b: +m[6] * 60 + +m[7] + m[8] / 1000, rows: m[9].split('\n') }));
    assert.ok(cues.length >= 5, `${cues.length} subtitles`);
    cues.forEach((c, i) => { assert.ok(c.b > c.a && c.b - c.a <= 7.4, `${c.rows} ${c.b - c.a} s`); assert.ok(c.rows.length <= 2); assert.ok(!cues[i + 1] || c.b <= cues[i + 1].a); });
    assert.equal(cues.slice(1, -1).flatMap((c) => c.rows).join(' ').startsWith('Pour the water slowly'), true);
    assert.match(read('talk.en.vtt'), /^WEBVTT\n\n1\n00:00:00\.500 --> /); assert.ok(read('transcript.txt').includes(long));
  });
});

const ffmpeg = has('ffmpeg', ['-version']) && has('ffprobe', ['-version']);
const packages = has(python, ['-c', 'import numpy, PIL']) || Boolean(process.env.CI);
const skip = process.platform === 'win32' ? 'the skill asks for WSL on Windows' : !ffmpeg ? 'no ffmpeg' : !packages ? 'no numpy and Pillow' : false;

test('free footage: only licences that everybody may use, only the known places', { skip }, () => {
  // Without the net: the lists of two places as they come, and the page of a clip whose licence is not the free one
  const probe = path.join(tmp, 'probe.py');
  fs.writeFileSync(probe, `import sys, json, pathlib
sys.path.insert(0, ${JSON.stringify(path.join(skill, 'scripts'))})
import find
free = [find.licence(x) for x in ("CC0", "Public domain", "CC BY 4.0", "CC BY 3.0")]; other = [find.licence(x) for x in ("CC BY-SA 4.0", "CC BY-NC 2.0", "CC BY-ND 4.0", "GFDL", "", "All rights reserved")]
said = []
for u in ("http://mixkit.co/x", "https://example.com/x", "file:///etc/hosts"):
    try: find.get(u); said.append("fetched")
    except OSError as e: said.append("refused" if "not fetched" in str(e) else str(e))
# seven is free, eight is free only for programs: people read "personal use only" on its page
card = lambda n: f'<div class="item-grid-card item-grid-card--show"><img src="https://assets.mixkit.co/videos/{n}/{n}-thumb.jpg"><video src="https://assets.mixkit.co/videos/{n}/{n}-360.mp4"></video><a href="/free-stock-video/hands-knead-dough-{n}/" class="item-grid-video-player__overlay-link"> Hands knead &amp; fold </a></div>'
def page(n, kind, seen):
    d = {"@graph": [{"@type": "VideoObject", "@id": f"https://mixkit.co/free-stock-video/hands-knead-dough-{n}/#video", "license": "https://mixkit.co/license/#" + kind, "contentUrl": f"https://assets.mixkit.co/videos/{n}/{n}-720.mp4"}]}
    return f'<script type="application/ld+json">{json.dumps(d)}</script><p data-license="{kind}">{seen}</p><input value="/free-stock-video/download/{n}/?context=item&amp;type=720p"><input value="/free-stock-video/download/{n}/?context=item&amp;type=1080p">'
restricted = "This item is under the Restricted License: for personal use only"
def net(kind="videoFree", seen="Free License"):
    def get(u, *a, **k):
        if "/discover/" in u: return (card(7) + card(8)).encode()
        if "/download/" in u: return f'<a modal-url-value="https://assets.mixkit.co/videos/7/7-{"1080" if "1080" in u else "720"}.mp4">'.encode()
        return (page(8, "videoFree", restricted) if "-8/" in u else page(7, kind, seen)).encode()
    find.get = get
def file_of(x):
    try: return find.file_of(x)
    except OSError as e: return str(e)
net(); X = find.mixkit("dough", 5, False); good = file_of(X[0])
net("videoRestricted"); bad = file_of(X[0]); net("videoFree", restricted); hidden = file_of(X[0])
print(json.dumps([free, other, said, [x["title"] for x in X], good, bad, hidden]))
`);
  const [free, other, said, titles, good, bad, hidden] = JSON.parse(py([probe]).split('\n').find((line) => line.startsWith('[[')));
  assert.deepEqual(free.map((x) => x[1]), [false, false, true, true]); assert.deepEqual(other, [null, null, null, null, null, null]);
  assert.deepEqual(said, ['refused', 'refused', 'refused']);
  assert.deepEqual(titles, ['Hands knead & fold']); assert.equal(good, 'https://assets.mixkit.co/videos/7/7-1080.mp4');
  assert.match(bad, /personal use only/); assert.match(hidden, /personal use only/);
});

test('a change makes exactly the scenes old that show it', { skip }, () => {
  assert.match(py([path.join(skill, 'assets', 'starter', 'tools', 'parts_test.py')]), /parts fine/);
});

describe('footage', { skip }, () => {
  if (!process.env.VIDEO_MAKER_VENV) env.VIDEO_MAKER_VENV = path.join(tmp, 'venv');
  const make = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { cwd: tmp });
  const seconds = (name) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', name], { cwd: tmp, encoding: 'utf8' }));
  const hash = (name) => createHash('sha256').update(fs.readFileSync(film(name))).digest('hex');
  let source;

  before(() => {
    // twelve seconds: a tone that is quiet from 3 to 5, one odd picture at 6.5, black from 8.0 to 8.4, far too quiet as a whole, and the place in the file
    make('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=12', '-f', 'lavfi', '-i', 'sine=f=300:r=48000:d=12',
      '-vf', "drawbox=c=red:t=fill:enable='eq(n,195)',drawbox=c=black:t=fill:enable='between(n,240,251)'", '-af', "volume='if(between(t,3,5),0,0.05)':eval=frame",
      '-metadata', 'location=+16.8000+096.1000/', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', 'talk.mp4');
    source = hash('talk.mp4');
  });

  test('a check names every planted fault with its second', () => {
    const told = py([script('video_check.py'), 'talk.mp4'], 1);
    for (const wanted of [/WRONG.*6\.5/s, /WRONG[^\n]*black[^\n]*8\.0/i, /WRONG[^\n]*loud/i, /location/]) assert.match(told, wanted);
  });

  test('pauses go out, only the wanted part stays, and the source is never touched', () => {
    py([script('edit.py'), 'quiet', 'talk.mp4', 'tight.mp4']); const tight = seconds('tight.mp4'); assert.ok(tight > 9.5 && tight < 10.7, `${tight} s`);
    py([script('edit.py'), 'cut', 'talk.mp4', 'cut.mp4', '--keep', '0-2', '5.5-7']); assert.ok(Math.abs(seconds('cut.mp4') - 3.5) < 0.1);
    assert.equal(hash('talk.mp4'), source);
  });

  test('a mended and louder film has none of the faults left', () => {
    py([script('edit.py'), 'mend', 'talk.mp4', 'mended.mp4', '--bad', '6.5', '8.0-8.4']); py([script('edit.py'), 'loud', 'mended.mp4', 'loud.mp4']);
    const told = spawnSync(python, [script('video_check.py'), 'loud.mp4'], { cwd: tmp, encoding: 'utf8', env }).stdout;
    assert.ok(!/WRONG[^\n]*(black|loud|odd|picture)/i.test(told), told); assert.ok(!/location/.test(told), told);
  });

  test('light that goes on and off is refused, quick movement is only named', () => {
    make('-f', 'lavfi', '-i', "color=c=black:s=320x180:r=30:d=3,drawbox=c=white:w=iw/2:t=fill:enable='lt(mod(n,6),3)'", '-c:v', 'libx264', '-pix_fmt', 'yuv420p', 'strobe.mp4');
    make('-f', 'lavfi', '-i', 'color=c=gray:s=64x36:r=30:d=3,noise=alls=100:allf=t,scale=320:180', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', 'flour.mp4');
    const told = (name) => spawnSync(python, [script('video_check.py'), name], { cwd: tmp, encoding: 'utf8', env }).stdout;
    assert.match(told('strobe.mp4'), /WRONG[^\n]*flash/i); assert.ok(!/WRONG[^\n]*flash/i.test(told('flour.mp4')));
  });

  test('a picture of another shot between two cuts is refused, light that changes is not', () => {
    const shots = (name, middle) => make('-f', 'lavfi', '-i', 'testsrc=s=320x180:r=30:d=1.5', '-f', 'lavfi', '-i', middle, '-f', 'lavfi', '-i', 'gradients=s=320x180:r=30:d=1.5:c0=orange:c1=navy:x0=0:y0=0:x1=319:y1=179:speed=0.001',
      '-filter_complex', '[0]settb=1/30,format=yuv420p,setsar=1[a];[1]settb=1/30,format=yuv420p,setsar=1[b];[2]settb=1/30,format=yuv420p,setsar=1[c];[a][b][c]concat=n=3:v=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', name);
    shots('left-over.mp4', 'smptebars=s=320x180:r=30:d=0.0333'); shots('clean.mp4', 'smptebars=s=320x180:r=30:d=1.5');
    make('-f', 'lavfi', '-i', "smptebars=s=320x180:r=30:d=3,eq=brightness='if(between(n,45,46),0.3,0)':eval=frame", '-c:v', 'libx264', '-pix_fmt', 'yuv420p', 'lamp.mp4');
    const told = (name) => spawnSync(python, [script('video_check.py'), name], { cwd: tmp, encoding: 'utf8', env }).stdout;
    assert.match(told('left-over.mp4'), /WRONG no shot of only one or two pictures: 1\.50/); assert.match(told('clean.mp4'), /ok +no shot of only/); assert.match(told('lamp.mp4'), /ok +no shot of only/);
  });

  test('a loop has no black, no jump and no hole in the sound where it begins again', () => {
    make('-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=6', '-f', 'lavfi', '-i', 'sine=f=300:r=44100:d=6', '-vf', "drawbox=c=black:t=fill:enable='lt(n,12)+gt(n,167)',format=yuv420p", '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', 'museum.mp4');
    assert.match(py([script('edit.py'), 'loop', 'museum.mp4', 'round.mp4', '--times', '3']), /0\.40 s at the beginning, 0\.40 s at the end/); assert.ok(Math.abs(seconds('round.mp4') - 3 * 4.2) < 0.05, `${seconds('round.mp4')} s`);
    const raw = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-i', 'round.mp4', ...args, '-'], { cwd: tmp, maxBuffer: 1 << 28 }), size = 64 * 36 * 3, x = raw('-vf', 'scale=64:36', '-pix_fmt', 'rgb24', '-f', 'rawvideo'), n = x.length / size;
    const apart = (a, b) => { let d = 0; for (let i = 0; i < size; i++) d += Math.abs(x[a * size + i] - x[b * size + i]); return d / size; }, usual = Array.from({ length: 100 }, (_, i) => apart(i, i + 1)).sort((a, b) => a - b)[50];
    for (const [a, b] of [[125, 126], [251, 252], [n - 1, 0]]) assert.ok(apart(a, b) < 1.6 * usual, `pictures ${a} and ${b}: ${apart(a, b)}, usual ${usual}`);
    const s = raw('-ac', '1', '-ar', '48000', '-f', 'f32le'), loud = (from) => { let e = 0; for (let i = from; i < from + 480; i++) e += s.readFloatLE(i * 4) ** 2; return Math.sqrt(e / 480); };
    for (let at = 480; at < s.length / 4 - 2000; at += 480) assert.ok(loud(at) > 0.05, `a hole in the sound at ${at / 48000} s`);
    assert.match(py([script('edit.py'), 'loop', 'museum.mp4', 'no.mp4', '--fade', '4'], 1), /too short/);
  });

  test('a colour that was turned into video with the old rule comes back, and every step labels the file', () => {
    const labels = (name) => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=color_range,color_space,color_transfer,color_primaries', '-of', 'csv=p=0', name], { cwd: tmp, encoding: 'utf8' }).trim();
    const near = (text, wanted) => { const [a, b] = [text.match(/#([0-9a-f]{6})/)[1], wanted].map((h) => h.match(/../g).map((c) => parseInt(c, 16))); assert.ok(a.every((c, i) => Math.abs(c - b[i]) <= 6), `${text} instead of ${wanted}`); };
    make('-f', 'lavfi', '-i', 'color=c=0xF36B1C:s=1280x720:r=30:d=1,format=rgb24', '-vf', 'scale=out_color_matrix=bt601:out_range=tv,format=yuv420p', '-c:v', 'libx264', 'pale.mp4');
    assert.match(py([script('edit.py'), 'color', 'pale.mp4', '--at', '640,300']), /#(?:e[c-f]|f)[0-9a-f]+ with BT\.601; the file says /);
    py([script('edit.py'), 'color', 'pale.mp4', 'orange.mp4', '--was', '601']); assert.equal(labels('orange.mp4'), 'tv,bt709,bt709,bt709'); near(py([script('edit.py'), 'color', 'orange.mp4', '--at', '640,300']), 'f36b1c');
    make('-f', 'lavfi', '-i', 'color=c=0xF36B1C:s=1280x720:r=30:d=2,format=rgb24', '-vf', 'scale=out_color_matrix=bt601:out_range=tv,format=yuv420p,setparams=colorspace=smpte170m:range=tv', '-c:v', 'libx264', 'old.mp4');
    py([script('edit.py'), 'cut', 'old.mp4', 'new.mp4', '--keep', '0-1']); assert.equal(labels('new.mp4'), 'tv,bt709,bt709,bt709'); near(py([script('edit.py'), 'color', 'new.mp4', '--at', '640,300']), 'f36b1c');
  });

  test('probe says whether captions are a track or part of the picture', () => {
    fs.writeFileSync(film('a.srt'), '1\n00:00:00,200 --> 00:00:01,500\nhello\n');
    make('-i', 'talk.mp4', '-i', 'a.srt', '-map', '0', '-map', '1', '-c', 'copy', '-c:s', 'mov_text', 'track.mp4');
    assert.match(py([script('edit.py'), 'probe', 'talk.mp4']), /"subtitle_tracks": 0/); assert.match(py([script('edit.py'), 'probe', 'track.mp4']), /"subtitle_tracks": 1/);
  });
});
