// Scripts of the skill video-maker, as far as they can be tested without drawing a film: the folder of a new film, which scenes a change makes old,
// and editing and checking on small films with planted faults. What needs ffmpeg or numpy and Pillow is skipped on a machine without them (CI gets them).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const skill = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'video-maker');
// Spaces and other scripts in a path are normal on the machines of the people who use this.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'video maker ပုံ '));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));

const has = (command, args) => spawnSync(command, args, { stdio: 'ignore' }).status === 0;
const python = has('python3', ['--version']) ? 'python3' : 'python';
const env = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1' };
function py(args, expected = 0, cwd = tmp, input = undefined, program = python) {
  const run = spawnSync(program, args, { cwd, encoding: 'utf8', env, input, timeout: 300_000 });
  assert.equal(run.status, expected, `${args.join(' ')}\n${run.stdout}\n${run.stderr}`);
  assert.ok(!run.stderr.includes('Traceback'), `an expected problem must not print a stack trace\n${run.stderr}`);
  return (run.stdout + run.stderr).replaceAll('\r\n', '\n');
}
const script = (name) => path.join(skill, 'scripts', name);
const film = (name) => path.join(tmp, name);
const json = (...parts) => JSON.parse(fs.readFileSync(path.join(...parts), 'utf8'));
// The scripts look for a Python with numpy and Pillow by themselves; what is asked here directly needs one too: this one, else the one that env.py makes for the scripts
let counts; const withNumbers = () => {
  if (!counts) { const probe = film('need.py'); fs.writeFileSync(probe, `import sys; sys.path.insert(0, ${JSON.stringify(path.join(skill, 'scripts'))}); import env; env.need("numpy", "PIL"); print("python:" + sys.executable)`); counts = py([probe]).match(/^python:(.+)$/m)[1].trim(); }
  return counts;
};
const numbers = (args, expected = 0, cwd = tmp) => py(args, expected, cwd, undefined, withNumbers());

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
    assert.ok(fs.existsSync(path.join(film('bees'), 'example', 'chilli.js'))); assert.ok(!fs.existsSync(path.join(film('bees'), 'film', 'chilli.js'))); assert.ok(fs.existsSync(path.join(film('bees'), 'film', 'model.js')));
    assert.ok(!/\{\{(title|name|size)\}\}/.test(fs.readFileSync(path.join(film('bees'), 'README.md'), 'utf8')));
    for (const tool of ['edit.py', 'sheets.py', 'find.py', 'video_check.py', 'env.py']) assert.ok(fs.existsSync(path.join(film('bees'), 'tools', tool)), tool);
  });

  test('is told after its draft when it has few real pictures or few shots', () => {
    if (!fs.existsSync(film('count'))) py([script('new_film.py'), 'count', '--length', '60', '--lang', 'en', '--title', 'Count']);
    const measure = (files, shots, long) => py(['-c', `import sys, json; sys.path.insert(0, 'tools'); import film; print(film.measure(*json.loads(sys.argv[1])))`, JSON.stringify([files, Array(shots).fill({}), long])], 0, film('count'));
    const photo = (n) => Array.from({ length: n }, (_, i) => [`assets/bg/p${i}.jpg`, `assets/bg/p${i}_b.jpg`, `assets/bg/p${i}_p.jpg`]).flat(), rest = ['assets/tex/soil_diff.jpg', 'assets/models/pot/textures/pot_diff.jpg', 'assets/sky/hall.jpg', 'assets/hdri/hall_2k.hdr', 'film/kit.js', 'build/clips/oven/00001.jpg', 'build/clips/oven/00002.jpg'];
    const good = measure([...photo(9), 'assets/photo/p1.webp', 'assets/photo/p1.json', ...rest], 14, 60);
    assert.match(good, /14 shots, another one every 4\.3 s; 9 real photos \(1 cut out\), 1 clips = 10 for each minute/); assert.doesNotMatch(good, /^look/m);
    const poor = measure([...photo(3), ...rest], 6, 60); assert.match(poor, /look {2}few shots/); assert.match(poor, /look {2}few real pictures/);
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

// Nothing is spoken or drawn before it is known for whom the film is. Tested through film.py itself, for a list that is only printed was passed over before.
describe('the brief', () => {
  const good = {
    order: 'make a video about why shops run out of money', kind: 'knowledge', asked: 'answered', length: { is: '1:00', from: 'answered' }, viewer: { is: 'owners of small shops, 35 to 60, distrust advice', from: 'answered' }, message: { is: 'write down every evening who owes you what', from: 'given' }, tone: { is: 'calm', from: 'recommended' }, place: { is: 'Facebook, upright', from: 'answered' }, voice: { is: 'a man, AI', from: 'recommended' }, music: { is: 'very quiet', from: 'recommended' }, words: { is: 'a few strong words', from: 'recommended' }, film: ['Which shop do we see? a tea shop at the corner'],
    liked: [], disliked: ['cartoons'], must: [], never: [], original: { link: '', used: [], leave: '' }, look: { is: 'real things', style: 'night', why: 'it is about their own money, they trust what they could touch', not: 'figure: makes the subject small', from: 'finding 1' }, bar: [{ is: 'a calm film of a bank', from: 'https://example.org/film' }],
    findings: [{ what: 'most ask what to do with late payers', from: 'https://example.org/talk', shot: 'hook: opens with the unpaid bill on the desk' }, { what: 'late payment closes shops', from: 'https://example.org/study', shot: 'hook: says the number before the name of the film' }, { what: 'all films show piles of coins', from: 'https://example.org/films', shot: 'hook: shows the account book instead of coins' }],
    material: [{ scene: 'hook', what: 'an old account book, scanned', from: 'https://example.org/book', licence: 'CC0' }],
  };
  const dir = () => film('brief'), put = (J, name = 'brief.json') => fs.writeFileSync(path.join(dir(), 'script', name), JSON.stringify(J)), run = (expected, ...args) => py(['tools/film.py', ...args], expected, dir());
  const bad = (change, wanted) => { const J = structuredClone(good); change(J); put(J); assert.match(run(1, 'brief'), wanted); };
  before(() => {
    py([script('new_film.py'), 'brief', '--length', '1:00', '--title', 'Shops']);
    const S = json(dir(), 'script', 'script.json'); S.scenes = [{ id: 'hook', lines: [{ say: 'Who owes you money?', show: 'Who owes you money?' }] }]; put(S, 'script.json');
  });
  const steps = [['voice'], ['draft'], ['draft', 'hook'], ['render'], ['render', 'hook'], ['finish'], ['all']];

  test('a new film has an empty one, and every step that speaks or draws stops at it', () => {
    assert.equal(json(dir(), 'script', 'brief.json').length.is, '1:00');
    for (const step of steps) assert.match(run(1, ...step), /STOPPED: the brief is not complete[\s\S]*viewer: is missing[\s\S]*look: one of real things/, step.join(' '));
    assert.ok(!fs.existsSync(path.join(dir(), 'build')), 'nothing was made');
  });

  test('the kit starts on a system that lacks some signals, as Windows does', () => {
    const told = py(['-c', "import signal, os, sys, runpy\nfor k in ('SIGHUP',):\n  if hasattr(signal, k): delattr(signal, k)\nif hasattr(os, 'getloadavg'): del os.getloadavg\nsys.argv = ['tools/film.py', 'brief']; sys.path.insert(0, 'tools'); runpy.run_path('tools/film.py', run_name='__main__')"], 1, dir()); assert.match(told, /the brief is not complete/);
  });

  test('without the file they stop as well, and a file that cannot be read says so', () => {
    fs.rmSync(path.join(dir(), 'script', 'brief.json')); for (const step of steps) assert.match(run(1, ...step), /STOPPED[\s\S]*there is no script\/brief\.json/, step.join(' '));
    fs.writeFileSync(path.join(dir(), 'script', 'brief.json'), '{'); assert.match(run(1, 'render'), /brief\.json cannot be read/);
  });

  test('a complete one lets them go on, and is written on one page for people', () => {
    const J = structuredClone(good); J.also = { is: 'left out: the hour', from: 'assumed' }; put(J); const said = run(0, 'brief');
    assert.match(said, /the brief is complete[\s\S]*assumed[\s\S]*also: left out: the hour/); assert.doesNotMatch(said, /place: Facebook|tone: calm/);
    const page = fs.readFileSync(path.join(dir(), 'script', 'brief.md'), 'utf8'); assert.match(page, /\*\*Also:\*\* left out: the hour {2}\(assumed\)/); assert.match(page, /\*\*Voice:\*\* a man, AI$/m); assert.match(page, /\*\*Place:\*\* Facebook, upright$/m); assert.match(page, /opens with the unpaid bill/);
    for (const step of [['draft'], ['render'], ['finish']]) assert.doesNotMatch(run(1, ...step), /the brief is not complete/, `${step} stops later, at what comes next`);
  });

  test('what is only filled in is refused', () => {
    for (const nobody of ['everybody', 'Everyone', 'the general public', 'people', 'လူတိုင်း']) bad((J) => { J.viewer.is = nobody; }, /viewer: "everybody" helps with nothing/);
    bad((J) => { J.look.why = 'nice'; }, /why does it suit these viewers/); bad((J) => { J.look.not = 'the others'; }, /name the second best look/); bad((J) => { J.bar = []; }, /bar: one to three films/); bad((J) => { J.bar[0].from = 'a film I know'; }, /bar: one to three films/);
    bad((J) => { J.findings.pop(); }, /findings: 2, at least 3/); bad((J) => { J.findings[0].shot = 'good to know'; }, /finding 1: which shot did it change/); bad((J) => { J.findings[1].shot = J.findings[0].shot; }, /finding 2: changes the same as another one/); bad((J) => { J.findings[0].shot = 'end: closes with the book'; }, /no scene end with a text/); bad((J) => { J.findings[2].from = 'the internet'; }, /finding 3: from where/);
    bad((J) => { J.findings[0].what = '@somebody said it'; }, /without the names of people/); for (const own of ['film.json', 'script/script.json', '../brief/film.json']) bad((J) => { J.findings[0].from = own; }, /finding 1: from where/); bad((J) => { J.length.is = '2:00'; }, /the brief says 2:00, film\.json says 60 seconds/);
  });

  test('a look needs what it is made of, and a drawn face belongs to one look only', () => {
    bad((J) => { J.material = []; }, /material: nothing for hook/); bad((J) => { delete J.material[0].licence; }, /under which licence/); bad((J) => { J.material[0] = { scene: 'hook', what: 'a coin', from: 'made here' }; }, /needs real things, but only 0 of 1 scenes/);
    const scene = path.join(dir(), 'film', 'scenes', 'hook.js'), was = fs.existsSync(scene) ? fs.readFileSync(scene, 'utf8') : null;
    try {
      fs.writeFileSync(scene, `import { face, hop } from '../cast.js';\n`); bad(() => {}, /has nobody with a drawn face, but film\/scenes\/hook\.js draws one/);
      const J = structuredClone(good); Object.assign(J, { disliked: [], viewer: { is: 'families with small children', from: 'given' }, look: { is: 'figure', style: 'figure', why: 'for families who like to smile', not: 'real things: too stiff', from: 'recommended' } }); put(J); run(0, 'brief');
      put(good); fs.writeFileSync(scene, `// import { face } from '../cast.js';\n`); run(0, 'brief'); fs.writeFileSync(scene, `import * as C from '../cast.js';\nC.face({});\n`); assert.match(run(1, 'brief'), /has nobody with a drawn face/); fs.writeFileSync(scene, `import { coin } from '../coin.js';\n`);
      fs.writeFileSync(path.join(dir(), 'film', 'coin.js'), `import { face } from './cast.js';\nexport const coin = 1;\n`); assert.match(run(1, 'brief'), /film\/coin\.js draws one/); fs.rmSync(path.join(dir(), 'film', 'coin.js'));
    } finally { was === null ? fs.rmSync(scene) : fs.writeFileSync(scene, was); }
  });

  test('a look has a style: one of the twelve that is made of it, or one in the words of the user', () => {
    bad((J) => { delete J.look.style; }, /"style": one of night, day/); bad((J) => { J.look.style = 'dark'; }, /"style": one of night/); bad((J) => { J.look.style = 'own: red'; }, /or "own: \.\.\."/); bad((J) => { J.look.style = 'ink'; }, /the style "ink" is made of "drawn", the brief says "real things"/);
    const J = structuredClone(good); J.look.style = 'own: cross-stitch on linen, red and black'; put(J); run(0, 'brief'); assert.match(fs.readFileSync(path.join(dir(), 'script', 'brief.md'), 'utf8'), /real things, own: cross-stitch/);
  });

  test('the look that was refused cannot be assumed again: a figure with a face for grown-ups, or against what they dislike', () => {
    const cute = (J) => { J.look = { is: 'figure', style: 'figure', why: 'it is warm and playful, everybody likes it', not: 'real things: harder to do', from: 'assumed' }; J.disliked = []; J.viewer.is = 'owners of companies'; };
    bad(cute, /never only assumed or recommended for grown-ups \("owners of companies"\)/); bad((J) => { cute(J); delete J.look.from; }, /what tells you that these viewers like it/); bad((J) => { cute(J); J.look.from = 'finding 7'; }, /there is no finding 7/); bad((J) => { cute(J); J.viewer.is = 'owners of family businesses'; }, /never only assumed or recommended for grown-ups/);
    for (const [k, no] of [['disliked', 'like a cartoon'], ['never', 'figures with faces'], ['disliked', 'ကလေးဆန်တာ']]) bad((J) => { cute(J); J.look.from = 'answered'; J[k] = [no]; }, new RegExp(`"figure", but this is not wanted: "${no}"`));
    for (const from of ['answered', 'given', 'finding 1']) { const J = structuredClone(good); cute(J); J.look.from = from; put(J); run(0, 'brief'); }
  });

  test('what only the client knows is never invented, and a look is not promised before its material is there', () => {
    const event = (is, from) => (J) => { J.kind = 'event'; J.also = { is, from }; }; bad(event('Friday, 6 PM', 'assumed'), /this is never assumed/); for (const [is, from] of [['Friday, 6 PM', 'given'], ['left out: the hour', 'assumed']]) { const J = structuredClone(good); event(is, from)(J); put(J); run(0, 'brief'); }
    const f = path.join(dir(), 'script', 'script.json'), was = fs.readFileSync(f, 'utf8'); fs.writeFileSync(f, was.replaceAll('Who owes you money?', '')); try { bad((J) => { J.material = []; }, /material: nothing yet/); bad(() => {}, /there are not two real things for it yet/); } finally { fs.writeFileSync(f, was); }
    bad((J) => { J.findings[0].from = 'own knowledge'; }, /finding 1: from where/); const J = structuredClone(good); J.internet = 'none'; J.findings[0].from = 'own knowledge'; put(J); assert.match(run(0, 'brief'), /nothing could be looked up: say that too/);
  });

  test('a field in another form is told and never ends in a stack trace', () => {
    const odd = ['text', 5, true, ['a'], { is: ['a'] }, null]; for (const k of ['viewer', 'length', 'look', 'original', 'bar', 'findings', 'material', 'liked', 'asked', 'kind']) for (const v of odd) { const J = structuredClone(good); J[k] = v; put(J, 'odd.json'); }
    const told = py(['-c', `import sys, json, copy; sys.path.insert(0, 'tools'); import brief as B
G = json.loads(sys.argv[1]); n = 0
for k in ("viewer", "length", "look", "original", "bar", "findings", "material", "liked", "disliked", "asked", "kind", "also", "order"):
    for v in ("text", 5, True, ["a"], {"is": ["a"]}, [{"is": {}}], None):
        J = B.shape({**copy.deepcopy(G), k: v}); p = B.problems(J, ["hook"], 60, [], None, True); B.page(J, "T"); n += 1
print(n, B.shape([1])["wrong"][0][:34], B.shape({**G, "viewer": "owners"})["wrong"])`, JSON.stringify(good)], 0, dir()); assert.match(told, /^91 script\/brief\.json: has to begin .*viewer: has to look like \{"is"/);
    bad((J) => { J.viewer = 'owners'; }, /viewer: has to look like/); assert.doesNotMatch(py(['tools/film.py', 'status'], 0, dir()), /Traceback/); fs.rmSync(path.join(dir(), 'script', 'odd.json')); put(good);
  });

  test('where nobody can answer it goes on with what is assumed, but never claims an answer or a right', () => {
    for (const asked of ['nobody there', 'told not to ask']) {
      const J = structuredClone(good); J.asked = asked; put(J); assert.match(run(1, 'brief'), new RegExp(`place: says "answered", but nobody was asked \\("asked": "${asked}"\\)[\\s\\S]*music: says "recommended", but nobody was asked`));
      for (const k of ['length', 'place', 'viewer', 'tone', 'voice', 'music', 'words']) J[k].from = 'assumed'; put(J); assert.match(run(0, 'brief'), /say it in your next message.*and go on:\n {2}length: 1:00/);
      J.kind = 'remake'; J.also = { is: 'the old one is too slow', from: 'assumed' }; J.original = { link: 'https://example.org/old', used: ['voice'], leave: 'surely fine' }; put(J); assert.match(run(1, 'brief'), /"leave" must be words out of the order/); J.original.leave = 'video'; put(J); assert.match(run(1, 'brief'), /"video" does not say that they may use it/);
      J.original.used = []; put(J); run(0, 'brief');
    }
    bad((J) => { J.original = { link: 'https://example.org/old', used: ['voice', 'pictures'], leave: '' }; }, /voice, pictures of https:\/\/example\.org\/old may be used only when the user said that they have the right to/);
    { const J = structuredClone(good); J.original = { link: 'https://example.org/old', used: ['voice'], leave: 'yes, it is my own channel' }; put(J); run(0, 'brief'); J.original.leave = 'use the same voice again please'; put(J); assert.match(run(1, 'brief'), /"use the same voice again please" does not say that they may use it/); }
    put(good);
  });

  test('the example needs none, and no other film can call itself the example', () => {
    if (!fs.existsSync(film('example'))) py([script('new_film.py'), 'example', '--example']);
    assert.match(py(['tools/film.py', 'brief'], 0, film('example')), /the example needs no brief/);
    const f = path.join(dir(), 'film.json'), was = fs.readFileSync(f, 'utf8'); fs.rmSync(path.join(dir(), 'script', 'brief.json'));
    fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(was), example: true })); assert.match(run(1, 'render'), /STOPPED/); fs.writeFileSync(f, was); put(good);
  });

  test('somebody who is there is asked: nothing that the form asks is only assumed, and nothing is half finished', () => {
    for (const k of ['length', 'viewer', 'message', 'tone', 'place', 'voice', 'music', 'words']) bad((J) => { J[k].from = 'assumed'; }, new RegExp(`${k}: is only assumed, but the user was there`)); bad((J) => { J.look.from = 'assumed'; }, /the style is only assumed, but the user was there/); bad((J) => { delete J.voice; }, /voice: is missing/);
    bad((J) => { J.message.is = 'know how it works: ...'; }, /message: is not finished/); bad((J) => { J.form = 'three'; }, /form: one, short, full/);
    bad((J) => { J.film = []; }, /film: nothing was asked that only this film has/); const J = structuredClone(good); J.form = 'short'; J.music.from = J.words.from = 'assumed'; put(J); run(0, 'brief'); J.tone.from = 'assumed'; put(J); assert.match(run(1, 'brief'), /tone: is only assumed/); J.form = 'one'; put(J); run(0, 'brief'); put(good);
  });

  test('where the questions stand, and what nobody answers, is written down', () => {
    const read = (f) => fs.readFileSync(path.join(skill, f), 'utf8'), questions = read('references/questions.md'), brief = read('assets/starter/tools/brief.py'), D = json(skill, 'assets', 'questions.json');
    assert.match(questions, /^FORM: full$/m); for (const q of D.questions) assert.ok(questions.includes(`\`${q.id}\``), q.id); for (const k of Object.keys(D.kinds)) assert.ok(brief.includes(`"${k}": `), k);
    for (const asked of ['answered', 'told not to ask', 'nobody there']) assert.ok(brief.includes(`"${asked}"`), asked); for (const asked of ['told not to ask', 'nobody there']) assert.ok(questions.includes(`"asked": "${asked}"`), asked);
    const page = read('references/brief.md'); for (const look of ['real things', 'figure', 'footage', 'numbers', 'one world']) { assert.ok(brief.includes(`"${look}": "`), look); assert.ok(page.includes(`| \`${look}\` |`), look); }
  });
});

describe('what the skill promises about itself', () => {
  test('its scripts can be read by Python 3.10: no quotes of the f-string and no backslash inside its braces', () => {
    // From 3.12 on both are allowed, so that a newer Python does not tell; an older one refuses the whole file.
    fs.writeFileSync(film('old.py'), `import io, pathlib, sys, token, tokenize
for f in sorted(pathlib.Path(sys.argv[1]).rglob("*.py")):
    if "node_modules" in f.parts: continue
    text = f.read_text("utf-8"); inside = []
    try: compile(text, str(f), "exec", dont_inherit=True)
    except SyntaxError as x: print(f"{f.name}:{x.lineno}: {x.msg}"); continue
    for t in tokenize.generate_tokens(io.StringIO(text).readline) if sys.version_info >= (3, 12) else ():
        kind = token.tok_name[t.type]; around = inside[:-1] if kind in ("FSTRING_MIDDLE", "FSTRING_END") else inside
        if any(q in t.string for q in around) or around and "\\\\" in t.string: print(f"{f.name}:{t.start[0]}: {t.string}")
        if kind == "FSTRING_START": inside.append(t.string.lstrip("rRfFbB"))
        if kind == "FSTRING_END": inside.pop()
`);
    fs.mkdirSync(film('older'), { recursive: true }); fs.writeFileSync(film('older/a.py'), 'x = ["a"]\nprint(f"{", ".join(x)}")\n'); fs.writeFileSync(film('older/b.py'), 'import re\nprint(f"{re.sub(r\'\\d\', \'\', \'a1\')}")\n'); fs.writeFileSync(film('older/c.py'), 'x = {"a": 1}\nprint(f"""{x["a"]}\\n""", f"{x[\'a\']}\\n", f"{f\'{x}\'}")\n');
    const told = py([film('old.py'), film('older')]); assert.match(told, /^a\.py:2:/m); assert.match(told, /^b\.py:2:/m); assert.doesNotMatch(told, /^c\.py/m); assert.equal(py([film('old.py'), skill]), '');
  });

  test('every look that a brief may have is explained, and can be kept as the taste of the owner', () => {
    const looks = JSON.parse(py(['-c', 'import json, sys; sys.path.insert(0, sys.argv[1]); import brief; print(json.dumps(list(brief.LOOKS)))', path.join(skill, 'assets', 'starter', 'tools')])), styles = json(skill, 'assets', 'starter', 'styles', 'styles.json');
    assert.deepEqual([...new Set(Object.values(styles).map((s) => s.look))].sort(), [...looks].sort()); const [who, what] = fs.readFileSync(path.join(skill, 'references', 'brief.md'), 'utf8').split('## The look')[1].split('| Look | What it is |'); fs.mkdirSync(film('looks'), { recursive: true }); fs.writeFileSync(film('looks/house-style.md'), '# x\n');
    for (const look of looks) { assert.ok(who.includes(`\`${look}\``), `whom it suits: ${look}`); assert.match(what, new RegExp(`^\\| \`${look}\` \\|`, 'm'), look); py([script('taste.py'), '--set', `look=${look}`], 0, film('looks')); assert.match(fs.readFileSync(film('looks/house-style.md'), 'utf8'), new RegExp(`^look: ${look}$`, 'm')); }
  });
});

describe('the questions before a film', () => {
  const at = (...parts) => path.join(film('ask'), ...parts), ask = (expected, ...args) => py([script('ask.py'), ...args], expected, film('ask'));
  const good = { lang: 'en', order: 'a video about our tea', kind: 'product', form: 'full', understood: ['people who pass the shop'], known: {}, options: { viewer: [['people who pass by', 'have two minutes'], ['regulars', '']], length: [['0:30', 'one cup'], ['1:30', 'the whole way']] }, recommend: { style: ['paper', 'day', 'ink'], tone: 'warm' }, ask: [], extra: [{ ask: 'Hot or iced?', options: [['hot', 'steam, close'], 'iced'], changes: 'the first shot' }, { ask: 'Whose hands pour it?', options: ['nobody is seen', 'the owner'], changes: 'who is filmed' }] };
  const put = (J, name = 'ask.json') => fs.writeFileSync(at(name), JSON.stringify(J)), changed = (change) => { const J = structuredClone(good); change(J); put(J); return J; }, D = json(skill, 'assets', 'questions.json');
  before(() => { fs.mkdirSync(at(), { recursive: true }); put(good); });

  test('every input is asked for, each question has choices or is only for own words, in two languages', () => {
    const ids = D.questions.map((q) => q.id); for (const id of ['viewer', 'goal', 'place', 'length', 'style', 'tone', 'disliked', 'liked', 'colours', 'voice', 'language', 'account', 'music', 'words', 'have', 'rights', 'must', 'never', 'see', 'by', 'cost']) assert.ok(ids.includes(id), id);
    for (const q of [...D.questions, ...D.follow, ...Object.values(D.kinds).flatMap((k) => k.ask ?? [])]) { for (const l of ['en', 'my']) assert.ok(q[l], `${q.id} ${l}`); assert.ok(q.text || q.plan || q.styles || q.options.length >= 2, q.id); for (const o of q.options ?? []) assert.ok(o.en[0] && o.my[0], `${q.id} ${o.id}`); } assert.deepEqual(Object.keys(D.texts.en).sort(), Object.keys(D.texts.my).sort());
  });

  test('a plan that is only filled in is refused, with what is wrong', () => {
    const bad = (change, wanted) => { changed(change); assert.match(ask(1, 'text', 'ask.json'), wanted); };
    bad((J) => { J.understood = ['', '']; }, /how you understand the order/); bad((J) => { J.recommend.style = ['paper']; }, /recommend\.style: two or three of/); bad((J) => { J.recommend.style = ['paper', 'dark']; }, /recommend\.style/); bad((J) => { J.options.viewer = []; }, /options\.viewer: two to four/); bad((J) => { J.options.length[0][0] = '30 s'; }, /minutes:seconds/);
    bad((J) => { J.known = { size: 'wide' }; }, /known: there is no question size/); bad((J) => { J.recommend.tone = 'loud'; }, /recommend\.tone: loud is none of/); bad((J) => { J.kind = 'advert'; }, /kind: one of knowledge/); bad((J) => { J.form = 'three'; }, /form: one of one, short, full/);
    bad((J) => { J.extra.pop(); }, /two to six questions that only this film has[\s\S]*Here: 1, at least 2/); bad((J) => { J.extra[0].changes = ''; }, /extra 1 \(Hot or iced\?\): "changes"/); bad((J) => { J.extra[1].ask = 'Hot or iced?'; }, /asked twice/); bad((J) => { J.extra[0].options = ['hot', 'hot']; }, /two to six different choices/); bad((J) => { J.extra[0].if = { voice: ['robot'] }; }, /voice has none of robot, it has woman, man, own, none/); bad((J) => { J.extra[0].if = { size: ['big'] }; }, /there is no question size/);
    bad((J) => { J.skip = { style: 'as always' }; }, /skip: style is always asked/); bad((J) => { J.skip = { price: 'cheap' }; }, /skip: price is always asked/); bad((J) => { J.skip = { colours: '' }; }, /skip\.colours: what do you take instead/); bad((J) => { J.extra = [1, 2, 3, 4, 5, 6].map((k) => ({ ask: `Which one is number ${k}?`, options: ['a', 'b'], changes: 'the whole scene' })); }, /28 questions are too many, 24 at most/);
    bad((J) => { J.recommend.style = ['figure', 'day']; }, /never the first recommendation for grown-ups/); changed((J) => { J.recommend.style = ['figure', 'day']; J.options.viewer[0][0] = 'children from 4 to 6'; }); ask(0, 'text', 'ask.json'); put(good);
  });

  test('the page, the cards, the text and the answer number the same questions the same way; what is known is not asked', () => {
    const said = ask(0, 'text', 'ask.json'), list = (t) => [...t.matchAll(/^ *([\d.]+)\. (?:\(only with .*?\) )?(.+?)(?: \((?:may stay|only you|please choose).*\))?$/gm)], numbers = list(said).filter((m) => !m[1].includes('.')).map((m) => m[2]); ask(0, 'page', 'ask.json'); const page = fs.readFileSync(at('questions.html'), 'utf8'), legends = [...page.matchAll(/<legend><i>([\d.]+)<\/i>(.*?)<\/legend>/g)].map((m) => `${m[1]} ${m[2].replaceAll('&#x27;', "'")}`); assert.deepEqual(legends, list(said).map((m) => `${m[1]} ${m[2]}`));
    const cards = JSON.parse(ask(0, 'cards', 'ask.json')); assert.ok(cards.cards.every((c) => c.length <= 4 && c.every((q) => q.options.length <= 4))); assert.equal(cards.cards.flat().length + cards['in the message'].length, numbers.length); assert.equal(cards.then.length, legends.length - numbers.length); const style = cards.cards.flat().find((q) => /style/.test(q.question)); assert.equal(style.options.length, 4); assert.ok(fs.existsSync(style.options[0].picture)); assert.equal(style.options[0].answer, `${numbers.findIndex((x) => /style/.test(x)) + 1}a`);
    assert.equal((page.match(/<img alt="" src="data:image\/jpeg/g) ?? []).length, 12); assert.ok(numbers.some((x) => /price/.test(x)) && numbers.some((x) => /Hot or iced/.test(x)) && !numbers.some((x) => /May we use/.test(x)));
    changed((J) => { J.known = { place: 'the screen in our shop' }; J.ask = ['rights']; }); const other = ask(0, 'text', 'ask.json'); assert.match(other, /Where will it be shown\? the screen in our shop/); assert.doesNotMatch(other, /^\d+\. Where will it be shown/m); assert.match(other, /May we use its voice/); changed((J) => { J.form = 'one'; J.kind = 'knowledge'; J.extra = []; }); assert.equal((ask(0, 'text', 'ask.json').match(/^\d+\. /gm) ?? []).length, 1); put(good);
  });

  test('the page can send nothing and shows a text as text', () => {
    changed((J) => { J.understood = ['<img src=x onerror=alert(1)>']; J.extra = [{ ask: '</script><script>alert(2)</script>', options: ['"><i id=x>', 'x'], changes: 'nothing but a test' }, J.extra[1]]; }); ask(0, 'page', 'ask.json', '--out', 'odd.html'); const page = fs.readFileSync(at('odd.html'), 'utf8');
    assert.ok(!page.includes('<img src=x')); assert.equal((page.match(/<script>/g) ?? []).length, 1); assert.ok(!page.includes('<i id=x>')); assert.match(page, /Content-Security-Policy" content="default-src 'none'/); assert.ok(!/https?:\/\//.test(page.replace(/data:image[^"]*/g, ''))); put(good);
  });

  test('an answer is read as it was meant, and what cannot be meant is told', () => {
    const n = (what) => { const hit = ask(0, 'answers', 'ask.json', 'OK').split('\n').find((l) => what.test(l)); return Number(hit.trim().split(' ')[0]); }, style = n(/style/), tone = n(/tone/), long = n(/long/), must = n(/must be in it\?/i);
    assert.match(ask(0, 'answers', 'ask.json', 'OK'), /cut paper.*\(recommended\)|paper.*\(recommended\)/i); const told = ask(0, 'answers', 'ask.json', `OK | ${style}c,a | ${long}: 2:00 | ${must}: our name; 5 apples`); assert.match(told, /2:00$/m); assert.match(told, /our name; 5 apples$/m); assert.doesNotMatch(told.split('\n').find((l) => /style/.test(l)), /recommended/);
    for (const [line, wanted] of [[`${style}a,b,c`, /2 at most/], [`${tone}a,b`, /one only/], ['99a', /there is no question 99/], [`${tone}z`, /has no z/], [`${long}: two minutes`, /minutes:seconds/], ['the dark one please', /is not understood/], [`${must}: ${'AIza' + 'Sy0123456789abcdefghij'}`, /looks like a key/]]) assert.match(ask(1, 'answers', 'ask.json', line), wanted, line); assert.doesNotMatch(ask(1, 'answers', 'ask.json', `${must}: ${'AIza' + 'Sy0123456789abcdefghij'}`), /AIza/);
  });

  test('yes in Burmese is a yes, but nothing that is said after it is swallowed', () => {
    const plain = ask(0, 'answers', 'ask.json', 'OK');
    for (const yes of ['သဘောတူပါတယ်', 'သဘောတူတယ်', 'သဘောတူပါတယ် ခင်ဗျာ။', 'အကုန်သဘောတူပါတယ်', 'အကြံပြုချက်အတိုင်း', 'အကြံပြုချက်အတိုင်းပဲ လုပ်ပေးပါ', 'အကုန်လုံး အကြံပြုချက်အတိုင်းပါ', 'OKပါ', 'အိုကေပါတယ်', 'okay.', 'Yes!']) assert.equal(ask(0, 'answers', 'ask.json', yes), plain, yes);
    for (const more of ['သဘောတူပါတယ်ဒါပေမဲ့အသံကိုပြောင်းပါ', 'သဘောတူပါတယ် ဒါပေမဲ့ အသံကို ပြောင်းပါ', 'သဘောမတူဘူး', 'အကြံပြုချက်အတိုင်းမလုပ်ပါနဲ့', 'အကြံပြုချက်ကိုမကြိုက်ဘူး', 'yesterday']) assert.match(ask(1, 'answers', 'ask.json', more), /is not understood/, more);
  });

  test('the example that the form shows is an answer that can be read, in both languages', () => {
    const lines = ask(0, 'answers', 'ask.json', 'OK').split('\n'), n = (what) => lines.find((l) => what.test(l)).trim().split(' ')[0], [tone, style, must] = [n(/tone/), n(/style/), n(/must be in it\?/i)];
    for (const l of ['en', 'my']) {
      const [, one, two, own] = D.texts[l].text.match(/ (1b) (5c,d) (8: [^.။]+)[.။]/); const line = `${one.replace('1', tone)} ${two.replace('5', style)} ${own.replace('8', must)}`, told = ask(0, 'answers', 'ask.json', line);
      assert.equal(told, ask(0, 'answers', 'ask.json', line.replace(` ${two.replace('5', style)} `, ` | ${two.replace('5', style)} | `)), l); assert.ok(told.includes(own.slice(3)), l); assert.notEqual(told, ask(0, 'answers', 'ask.json', 'OK'));
    }
    assert.match(ask(0, 'answers', 'ask.json', `${must}: 3 cups 2: no more`), /3 cups 2: no more$/m, 'own words may have numbers in them'); assert.match(ask(0, 'answers', 'ask.json', `${style}c. 1:30 in the morning`), /1:30 in the morning/);
  });

  test('the answers fill the brief of the film: what was chosen, what was left as offered, what the order said', () => {
    changed((J) => { J.known = { place: 'the screen in our shop' }; J.ask = ['rights']; }); py([script('new_film.py'), 'ask/tea', '--length', '1:30', '--title', 'Tea']); const list = ask(0, 'answers', 'ask.json', 'OK').split('\n'), n = (what) => list.find((l) => what.test(l)).trim().split(' ')[0];
    const told = ask(0, 'answers', 'ask.json', `OK | ${n(/style/)}b,c: like an old tea box | ${n(/not want to see/)}a | ${n(/May we use/)}a`, '--film', 'tea'), J = json(at('tea'), 'script', 'brief.json'); assert.match(told, /film\.json says 90 seconds, the answer 30/); assert.match(told, /film\.py style day/);
    assert.deepEqual([J.asked, J.form, J.order, J.kind], ['answered', 'full', good.order, 'product']); assert.deepEqual([J.look.is, J.look.style, J.look.with, J.look.wish, J.look.from], ['real things', 'day', 'ink', 'like an old tea box', 'answered']); assert.deepEqual([J.place.from, J.tone.from, J.length.is], ['given', 'recommended', '0:30']); assert.deepEqual(J.disliked, ['like a cartoon']); assert.match(J.original.leave, /my own work/); assert.match(J.also.is, /^left out: /); assert.ok(J.film.includes('Hot or iced? hot') && J.film.some((x) => /^Where shall they go\?.*not answered/.test(x)), J.film.join());
    const left = py(['tools/film.py', 'brief'], 1, at('tea')); for (const k of ['viewer', 'tone', 'place', 'voice', 'music', 'words', 'also', 'film']) assert.doesNotMatch(left, new RegExp(`^ +${k}:`, 'm'), k); assert.match(left, /message: is not finished/); assert.match(left, /look: why does it suit/);
    ask(0, 'answers', 'ask.json', 'OK', '--film', 'tea'); assert.equal(json(at('tea'), 'script', 'brief.json').original.leave, '', '"OK" is no leave to use what belongs to others'); put(good);
  });

  test('the kind of the film changes the questions and the choices', () => {
    const form = (kind, more = () => {}) => { changed((J) => { J.kind = kind; more(J); }); return ask(0, 'text', 'ask.json'); }, all = (t) => [...t.matchAll(/^\d+\. (.+?)$/gm)].map((m) => m[1]);
    const product = form('product'), wedding = form('celebration'), farewell = form('memorial', (J) => { J.recommend.tone = 'quiet'; }), child = form('children', (J) => { J.recommend.tone = 'playful'; }), howto = form('howto'); assert.match(product, /The price/); assert.doesNotMatch(wedding, /The price|buy, write/); assert.match(wedding, /enjoy it together at the party[\s\S]*Names and dates/); assert.match(farewell, /remember together/); assert.doesNotMatch(farewell, /funny|like an advertisement/); assert.match(child, /like a lesson/); assert.match(howto, /Who does it in the picture\?/);
    changed((J) => { J.kind = 'memorial'; }); assert.match(ask(1, 'text', 'ask.json'), /tone[^\n]*warm[^\n]*quiet, bright, solemn/);
    assert.ok(new Set([product, wedding, farewell, child, howto].map((t) => all(t).join())).size === 5); const talk = form('talk'); assert.match(talk, /Decided by me[^\n]*\n- Who speaks\? the voice of the recording/); assert.ok(!all(talk).some((x) => /Who speaks/.test(x)));
    for (const [kind, k] of Object.entries(D.kinds)) for (const [id, O] of Object.entries(k.options ?? {})) { assert.ok(D.questions.some((q) => q.id === id), `${kind} ${id}`); assert.equal(new Set(O.map((o) => o.id)).size, O.length); for (const o of O) assert.ok(o.en[0] && o.my[0], `${kind} ${id} ${o.id}`); } put(good);
  });

  test('a question that hangs on an answer comes with that answer only, in the page, in the text and when the line is read', () => {
    changed((J) => { J.kind = 'story'; J.extra.push({ ask: 'Whose voice of yours?', options: ['the grandmother', 'the owner'], changes: 'who speaks', if: { voice: ['own'] } }); J.options.must = ['the name of the shop', 'the address']; }); const list = ask(0, 'text', 'ask.json'), n = (what) => list.split('\n').find((l) => what.test(l)).trim().match(/^[\d.]+(?=\.)/)[0], voice = n(/Who speaks/), have = n(/What is there already/), place = n(/Where will it be shown/), told = (...a) => ask(0, 'answers', 'ask.json', ['OK', ...a].join(' | '));
    assert.ok(n(/recorded already/).startsWith(`${voice}.`) && n(/Whose voice of yours/).startsWith(`${voice}.`)); assert.match(list, new RegExp(`only with ${place}a/${place}b and ${place}c/${place}d`)); assert.doesNotMatch(told(), /recorded already|agree to be shown|What comes first|Whose voice/); assert.match(told(`${voice}c`), /recorded already\? no, I read it/); assert.match(told(`${voice}c`), /Whose voice of yours\? the grandmother/);
    assert.match(told(`${place}a,c`), /What comes first\?/); assert.doesNotMatch(told(`${place}a,b`), /What comes first\?/); assert.match(told(`${have}c`), /agree to be shown\? -/); assert.match(told(`${have}a,c`), /What is there already\? photographs$/m); assert.match(told(`${n(/What must be in it/)}b`), /What must be in it.* the address$/m);
    ask(0, 'page', 'ask.json'); const page = fs.readFileSync(at('questions.html'), 'utf8'); assert.equal((page.match(/<fieldset id="q[\d.]+" class=sub hidden>/g) ?? []).length, (list.match(/\(only with/g) ?? []).length); assert.equal((page.match(/ data-alone>/g) ?? []).length, 1); const q = JSON.parse(page.match(/const Q=(\[.*?\]),T=/)[1]).find((x) => x.n === n(/What comes first/)); assert.deepEqual(q.if, [[[place, ['a', 'b']]], [[place, ['c', 'd']]]]);
    changed((J) => { J.known = { have: ['photos'] }; }); const known = ask(0, 'text', 'ask.json'); assert.match(known, /^\d+\. Do the people in them agree to be shown\?/m); assert.match(ask(0, 'answers', 'ask.json', 'OK'), /agree to be shown\?/); put(good);
  });

  test('what holds for every film comes from house-style.md into the plan, but never the style', () => {
    fs.writeFileSync(at('house-style.md'), 'questions: short\nplace: YouTube\nlength: 1:30\n'); try { ask(0, 'plan', 'new.json', '--order', 'x', '--kind', 'event'); const J = json(at(), 'new.json'); assert.deepEqual([J.form, J.known, J.house], ['short', { place: 'YouTube', length: '1:30' }, ['place', 'length']]); assert.match(ask(1, 'plan', 'new.json'), /is there already/); ask(0, 'plan', 'es.json', '--lang', 'es', '--kind', 'children'); const E = json(at(), 'es.json').words; assert.ok('like a lesson' in E && 'like slides' in E === false, 'the choices of this kind are there to translate, the others are not'); ask(0, 'plan', 'fr.json', '--lang', 'fr'); const F = json(at(), 'fr.json'); assert.ok('Which tone?' in F.words && 'recommended' in F.words); Object.assign(F, { extra: good.extra, understood: ['x'], options: { viewer: [['a'], ['b']], length: [['0:30'], ['1:00']] }, recommend: { style: ['paper', 'day'] } }); F.words['Which tone?'] = 'Quel ton ?'; put(F, 'fr.json'); assert.match(ask(0, 'text', 'fr.json'), /Quel ton \?[\s\S]*calm and grown-up/); } finally { fs.rmSync(at('house-style.md')); }
  });
});

describe('the voice', () => {
  const inFilm = (code, ...args) => {
    if (!fs.existsSync(film('voices'))) py([script('new_film.py'), 'voices', '--length', '30', '--lang', 'en', '--title', 'Voices']);
    return py(['-c', `import sys, os, json, pathlib; sys.path.insert(0, 'tools')\nfor w in ('GEMINI_API_KEY', 'VERTEX_API_KEY', 'GOOGLE_APPLICATION_CREDENTIALS', 'VERTEX_ENV_FILE'): os.environ.pop(w, None)\n${code}`, ...args], 0, film('voices'));
  };

  test('a new film speaks with Gemini, and the free voice is refused until the user agreed to it', () => {
    inFilm('');
    const voice = json(film('voices'), 'script', 'script.json').voice; assert.equal(voice.engine, 'gemini'); assert.ok(!('agreed' in voice));
    const flat = (settings) => inFilm(`import film; film.load = lambda f: {'voice': json.loads(sys.argv[1])}; print(film.flat())`, JSON.stringify(settings)).trim();
    assert.match(flat({ engine: 'edge' }), /free voice.*Ask the user for an account/); assert.equal(flat({ engine: 'edge', agreed: true }), 'None'); assert.equal(flat({ engine: 'gemini' }), 'None');
  });

  test('without an account it says what to ask the user for, and takes each of the three kinds', () => {
    const none = inFilm(`import vertex\ntry: vertex.Google()\nexcept SystemExit as e: print(e)`);
    for (const kind of ['GEMINI_API_KEY', 'VERTEX_API_KEY', 'GOOGLE_APPLICATION_CREDENTIALS']) assert.match(none, new RegExp(kind));
    assert.match(none, /Ask the user/);
    const at = (kind) => inFilm(`import vertex\nos.environ[sys.argv[1]] = 'not-a-real-key'\ng = vertex.Google(); print(g.address('m')); print(g.clean('bad key not-a-real-key'))`, kind);
    assert.match(at('GEMINI_API_KEY'), /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/m:generateContent$/m);
    assert.match(at('VERTEX_API_KEY'), /^https:\/\/aiplatform\.googleapis\.com\/v1beta1\/publishers\/google\/models\/m:generateContent$/m);
    for (const kind of ['GEMINI_API_KEY', 'VERTEX_API_KEY']) assert.match(at(kind), /^bad key <hidden>$/m);
    fs.writeFileSync(path.join(film('voices'), 'user.json'), '{"type": "authorized_user"}');
    assert.match(inFilm(`import vertex\nos.environ['GOOGLE_APPLICATION_CREDENTIALS'] = 'user.json'\ntry: vertex.Google()\nexcept SystemExit as e: print(e)`), /not the JSON file of a service account/);
  });

  test('an account that lies in the shell for other work is not taken for this film', () => {
    const way = (set) => inFilm(`import vertex\nos.environ.pop('VIDEO_ACCOUNT', None); os.environ.update(json.loads(sys.argv[1]))\ntry: print('way', vertex.way())\nexcept SystemExit as e: print(e)`, JSON.stringify(set));
    assert.match(way({ GEMINI_API_KEY: 'x', GOOGLE_APPLICATION_CREDENTIALS: 'y', VERTEX_ENV_FILE: 'z' }), /^way VERTEX_ENV_FILE$/m);
    assert.match(way({ GEMINI_API_KEY: 'x', GOOGLE_APPLICATION_CREDENTIALS: 'y' }), /more than one Google account.*GEMINI_API_KEY, GOOGLE_APPLICATION_CREDENTIALS.*Ask the user/);
    assert.match(way({ GEMINI_API_KEY: 'x', GOOGLE_APPLICATION_CREDENTIALS: 'y', VIDEO_ACCOUNT: 'GEMINI_API_KEY' }), /^way GEMINI_API_KEY$/m);
    assert.match(way({ GEMINI_API_KEY: 'x', VIDEO_ACCOUNT: 'VERTEX_API_KEY' }), /VIDEO_ACCOUNT=VERTEX_API_KEY: this is not set here/);
    assert.match(inFilm(`import vertex\nos.environ['VERTEX_API_KEY'] = 'secret-value'\nvertex.Google()`), /^account: VERTEX_API_KEY$/m);
  });

  // Two scenes with three takes each, and a listener who can be told to fail. Every call is counted: each one costs money.
  const stage = `
import shutil, base64
shutil.rmtree('build/voice', ignore_errors=True); pathlib.Path('assets/voice/chosen.json').unlink(missing_ok=True)
pathlib.Path('script/script.json').write_text(json.dumps({'voice': {'engine': 'gemini', 'name': 'Leda'}, 'scenes': [{'id': 'hook', 'lines': [{'say': 'one two three', 'show': 'one'}]}, {'id': 'end', 'lines': [{'say': 'four five six', 'show': 'four'}]}]}))
import voice, voice_check as c
S = voice.SCRIPT['scenes']; W = {'hook': 'one two three', 'end': 'four five six'}
def put(f, *x): f.parent.mkdir(parents=True, exist_ok=True); f.write_text(json.dumps(x))
for s in S:
    for k, p in enumerate((40, 70, 90)): put(voice.path_of(s, k), s['id'], k, p, W[s['id']])
class R:
    def __init__(self, x, code=200): self.ok = code == 200; self.status_code = code; self.x = x; self.text = 'quota'
    def json(self): return {'candidates': [{'content': {'parts': [{'text': json.dumps(self.x)}]}}]}
class Vx:
    calls = []; fail = lambda n, ranking: None
    def clean(self, t): return t
    def generate(self, model, body, **k):
        o = [json.loads(base64.b64decode(p['inlineData']['data'])) for p in body['contents'][0]['parts'] if 'inlineData' in p]; Vx.calls.append((len(o), o[0][0]))
        if x := Vx.fail(len(Vx.calls), len(o) > 1): return x() if callable(x) else x
        return R({'text': o[0][3]}) if len(o) == 1 else R({'points': {chr(65 + i): x[2] for i, x in enumerate(o)}, 'why': 'so'})
real = c.ask; c.ask = lambda vx, parts: real(vx, parts, waits=(0, 0))
def go(*w): Vx.calls.clear(); c.listen(c.groups(list(w)), Vx)
`;

  test('the best take is chosen without a hand, and nothing is heard or ranked twice', () => {
    const out = inFilm(`${stage}
assert voice.chosen(S[0]) is None, 'three takes and nobody has chosen'
go('hook'); assert sorted(Vx.calls) == [(1, 'hook')] * 3 + [(3, 'hook')] * 2, Vx.calls
assert (voice.chosen(S[0]), voice.chosen(S[1])) == (2, None)
go(); assert {x[1] for x in Vx.calls} == {'end'}, Vx.calls
go(); assert not Vx.calls and [voice.chosen(s) for s in S] == [2, 2]
S[0]['take'] = 1; go(); assert voice.chosen(S[0]) == 1
S[1]['lines'][0]['say'] = 'four five seven'; assert voice.decided(S[1]) is None, 'a new text has no old winner'
del S[0]['take']; [voice.path_of(S[0], k).unlink() for k in (0, 1)]; S[1]['lines'][0]['say'] = W['end']; assert c.groups([]) == [], 'in a copy of the film only the chosen take is there: nothing to hear again'
print('fine')`);
    assert.match(out, /take 2 is chosen; look {2}script\/script\.json says "take": 1, and that counts/); assert.match(out, /fine/);
  });

  test('a listener who fails costs neither the takes nor what was heard, and recommends nothing', () => {
    const out = inFilm(`${stage}
def lost(): raise ConnectionError('line lost')
Vx.fail = lambda n, ranking: R({}, 429) if ranking else None
go(); assert [voice.chosen(s) for s in S] == [None, None]; assert len(json.loads(c.OUT.read_text())['heard']) == 6
Vx.fail = lambda n, ranking: lost; pathlib.Path(c.OUT).unlink(); go(); print('went on')
Vx.fail = lambda n, ranking: R({'points': {'A': None, 'B': 5}}) if ranking else None; go('hook'); assert voice.chosen(S[0]) is None
Vx.fail = lambda n, ranking: None; go(); assert [voice.chosen(s) for s in S] == [2, 2]`);
    assert.match(out, /hook: NOT ranked \(429 quota\), so nothing is recommended/); assert.match(out, /line lost/); assert.match(out, /went on/); assert.match(out, /only 1 of 3 got points/);
    assert.ok(!/is chosen/.test(out.slice(0, out.indexOf('went on'))));
  });

  test('voices on trial are compared with the text they read, never with an older one', () => {
    const out = inFilm(`${stage}
for n, p in (('Leda', 80), ('Charon', 60)): put(voice.try_of(S[1], n, 0), 'end', 0, p, W['end'])
old = voice.try_of(S[1], 'Puck', 0); put(old, 'end', 0, 99, 'x'); old = old.rename(old.with_name('end_Puck_00000000_0.wav'))
go(*map(str, sorted(voice.ROOT.glob('build/voice/try/*.wav')))); assert not voice.CHOSEN.exists()
put(voice.ROOT / 'build/mine.wav', 'mine', 0, 50, 'one two three'); go('hook', 'build/mine.wav')
try: go('build/mine.wav')
except SystemExit as e: print(e)
a = voice.try_of(S[1], 'Leda', 0); S[1]['style'] = 'slow'; assert voice.try_of(S[1], 'Leda', 0) != a`);
    assert.match(out, /end_Puck_00000000_0\.wav: of an older text or style, left out/); assert.match(out, /^end_Leda_\w{8}_0\.wav \{"same": 1\.0\}$/m); assert.match(out, /^end: end_Leda_\w{8}_0\.wav 80, end_Charon/m);
    assert.match(out, /^mine\.wav \{"same": 1\.0\}$/m); assert.match(out, /which text is this\? Say the scene before the file/);
  });

  test('tags for the voice are not on the screen, not in the subtitles and not compared', () => {
    const out = JSON.parse(inFilm(`import voice; t = sys.argv[1]; print(json.dumps([voice.plain(t), voice.bare(t), voice.plain('1 < 2 and 3 > 2')]))`, 'Really? <short pause> Yes <laugh>'));
    assert.deepEqual(out, ['Really? Yes', 'reallyyes', '1 < 2 and 3 > 2']);
  });

  test('takes are judged without their names, and a wrong word weighs more than a nice voice', () => {
    const out = inFilm(`
import voice, voice_check as c
D = pathlib.Path('build/voice/t'); D.mkdir(parents=True, exist_ok=True); F = []
for n, b in (('a_0.wav', b'good'), ('a_1.wav', b'nice'), ('a_2.wav', b'poor')): f = D / n; f.write_bytes(b); F.append(f)
class R:
    ok = True
    def __init__(self, x): self.x = x
    def json(self): return {'candidates': [{'content': {'parts': [{'text': json.dumps(self.x)}]}}]}
class Vx:
    seen = []
    def generate(self, model, body, **k):
        import base64
        p = body['contents'][0]['parts']; Vx.seen.append(json.dumps([x['text'] for x in p if 'text' in x])); o = [base64.b64decode(x['inlineData']['data']).decode() for x in p if 'inlineData' in x]
        return R({'points': {chr(65 + i): {'good': 80, 'nice': 95, 'poor': 40}[n] for i, n in enumerate(o)}, 'why': 'so'})
P = [c.rank(Vx(), F, s)[0] for s in (1, 2)]; assert P[0] == P[1] == {'a_0.wav': 80, 'a_1.wav': 95, 'a_2.wav': 40}, P
assert not any('a_' in s for s in Vx.seen), 'the listener sees a name'
print([f.name for f in c.best(F, {'a_0.wav': 1, 'a_1.wav': 1, 'a_2.wav': 1}, P)[0]], [f.name for f in c.best(F, {'a_0.wav': 1, 'a_1.wav': .9, 'a_2.wav': 1}, P)[0]])
print(c.compare('one two three', 'One, two three.')[0], c.compare('one two three', 'one three')[0] < .97)
print('one heard wrong', [f.name for f in c.best(F, {'a_0.wav': 1, 'a_1.wav': 1, 'a_2.wav': 1}, P, {'a_1.wav': 2})[0]][0])
class Deaf:                                       # "No audio was provided": the listener is asked once more, and what stays empty is no answer
    said = ['', 'one two']; n = 0
    def generate(self, model, body, **k): Deaf.n += 1; return R({'text': Deaf.said[min(Deaf.n - 1, len(Deaf.said) - 1)], 'odd': 'No audio was provided'})
first = c.hear(Deaf(), F[0])['text']; Deaf.said = ['']; print('heard', first, Deaf.n, 'error' in c.hear(Deaf(), F[0]))`);
    assert.match(out, /\['a_1\.wav', 'a_0\.wav', 'a_2\.wav'\] \['a_0\.wav', 'a_1\.wav', 'a_2\.wav'\]/); assert.match(out, /1\.0 True/); assert.match(out, /one heard wrong a_0\.wav/); assert.match(out, /heard one two 2 True/);
  });

  test('music is asked for with the seconds of the scenes, without a voice, and is found in both kinds of answer', () => {
    const out = inFilm(`
import music, base64
print(music.wish({'bpm': 96, 'score': 'marimba', 'scenes': {'a': 'curious', 'b': 'curious', 'c': 'bright'}}, [{'id': 'a', 't0': 0, 't1': 10}, {'id': 'b', 't0': 10, 't1': 65}, {'id': 'c', 't0': 65, 't1': 80}], 80))
b = b'RIFF' + bytes(9000); d = base64.b64encode(b).decode()
for x in ({'candidates': [{'content': {'parts': [{'text': 'hm'}, {'inlineData': {'data': d}}]}}]}, {'outputs': [{'type': 'audio', 'data': d}]}): assert next(music.sounds(x)) == b
assert next(music.sounds({'steps': [{'type': 'thought'}, {'type': 'model_output', 'content': [{'type': 'text', 'text': 'la'}, {'type': 'audio', 'data': d}]}]})) == b
assert next(music.sounds({'candidates': []}), None) is None
class R:
    ok = True; status_code = 200
    def json(self): return {'status': 'failed', 'steps': [{'type': 'model_output', 'content': []}], 'errors': [{'code': 'prohibited_content', 'message': 'in project secret-name'}]}
class Vx:
    key = None; way = 'VERTEX_ENV_FILE'; n = 0
    def interact(self, m, t): Vx.n += 1; return R()
    def clean(self, t): return t.replace('secret-name', '<hidden>')
try: music.ask(Vx(), 'x')
except SystemExit as e: print(e, Vx.n)`);
    assert.match(inFilm(`import music, vertex\nos.environ['VERTEX_API_KEY'] = 'x'\ntry: music.ask(vertex.Google(), 'x')\nexcept SystemExit as e: print(e)`), /no music with a key of Agent Platform.*GEMINI_API_KEY/);
    assert.match(out, /answered, but without sound.*status failed; type model_output; code prohibited_content; message in project <hidden>/); assert.match(out, /without this 1$/m);
    assert.match(out, /82 seconds\. marimba\. Around 96 BPM/); assert.match(out, /^\[0:00 - 1:05\] curious/m); assert.match(out, /^\[1:05 - 1:20\] bright/m); assert.match(out, /no vocals/);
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

  test('nothing of unknown origin goes out: every file that a scene asked for has a licence, data made for the film needs none', () => {
    timeline({}, scene('a', 0, 12)); const at = (...parts) => path.join(film('talk'), ...parts), page = path.join(film('talk'), 'tools', 'page.py'), own = { title: 'Worm', author: 'A', licence: 'Public domain', source: 'https://example.org' };
    fs.mkdirSync(at('build', 'parts'), { recursive: true }); fs.mkdirSync(at('assets'), { recursive: true });
    const asked = (...files) => fs.writeFileSync(at('build', 'parts', 'a.json'), JSON.stringify({ files: Object.fromEntries(files.map((f) => [f, 'x'])) })), known = (...files) => fs.writeFileSync(at('assets', 'credits.json'), JSON.stringify(Object.fromEntries(files.map((f) => [f, own]))));
    asked('film/film.js', 'film/scenes/paths.json', 'assets/voice/a.wav', 'assets/photo/worm.webp'); known('assets/photo/worm.webp'); py([page]);
    known(); assert.match(py([page], 1), /NO LICENCE KNOWN[^\n]*json:\n {2}assets\/photo\/worm\.webp/);
    asked('assets/map/roads.json'); assert.match(py([page], 1), /move it to film\/scenes\/\):\n {2}assets\/map\/roads\.json/);
    const clip = (n) => { fs.mkdirSync(at('build', 'clips', n), { recursive: true }); fs.writeFileSync(at('build', 'clips', n, 'clip.json'), JSON.stringify({ file: `footage/${n}.mp4` })); }; clip('seen'); clip('left');
    asked('build/clips/seen/00001.jpg'); assert.match(py([page], 1), /json:\n {2}footage\/seen\.mp4\s*$/, 'a clip that no scene shows needs no line'); fs.rmSync(at('build', 'clips'), { recursive: true });
    fs.rmSync(at('build', 'parts'), { recursive: true }); fs.rmSync(at('assets', 'credits.json'));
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

const cv = has(python, ['-c', 'import cv2, numpy, PIL']);
test('a photo made ready for the looks takes its licence to every file that is made of it', { skip: skip || (cv ? false : 'no cv2: film.py setup installs it') }, () => {
  if (!fs.existsSync(film('photo'))) py([script('new_film.py'), 'photo', '--length', '60', '--lang', 'en', '--title', 'Worm']);
  const at = (...parts) => path.join(film('photo'), ...parts), own = { title: 'Worm', author: 'A', licence: 'CC BY 4.0', source: 'https://example.org', name: true };
  fs.mkdirSync(at('assets', 'bg'), { recursive: true }); fs.writeFileSync(at('assets', 'credits.json'), JSON.stringify({ 'assets/bg/found.jpg': own }));
  // the subject is found by the system or a model; here a plain ellipse stands for it
  const run = (name, ...more) => py(['-c', `import sys, argparse; sys.path.insert(0, 'tools'); import photo; from PIL import Image, ImageDraw
def mask(src, only=None):
    im = Image.open(src).convert('RGBA'); a = Image.new('L', im.size, 0); ImageDraw.Draw(a).ellipse([im.width * .3, im.height * .3, im.width * .7, im.height * .8], fill=255); im.putalpha(a); return im
photo.mask_mac = photo.mask_other = mask; Image.effect_noise((1200, 900), 60).convert('RGB').save('assets/bg/found.jpg')
photo.main(argparse.Namespace(name='${name}', file='assets/bg/found.jpg', only=None, crop=None, no_cut=${more[0] || 'False'}))`], 0, film('photo'));
  run('worm'); run('far', 'True'); const K = json(at('assets', 'credits.json')), made = ['bg', 'photo'].flatMap((d) => fs.readdirSync(at('assets', d)).map((f) => `assets/${d}/${f}`)).sort();
  assert.deepEqual(made, ['assets/bg/far.jpg', 'assets/bg/far_b.jpg', 'assets/bg/found.jpg', 'assets/bg/worm.jpg', 'assets/bg/worm_b.jpg', 'assets/bg/worm_p.jpg', 'assets/photo/worm.json', 'assets/photo/worm.webp']);
  for (const f of made) assert.deepEqual(K[f], own, f);
  const { box } = json(at('assets', 'photo', 'worm.json')); [0.3, 0.3, 0.4, 0.5].forEach((v, i) => assert.ok(Math.abs(box[i] - v) < 0.01, `${box}`));
});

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
counts = [len(find.mixkit("dough", 1, False)), sorted(find.SEEN.values())]; find.SEEN.clear()
def shut(u, *a, **k):
    if "/discover/" in u: return (card(7) + card(8)).encode()
    raise find.urllib.error.HTTPError(u, 403, "no", {}, None)
import contextlib, io
find.get = shut
with contextlib.redirect_stdout(io.StringIO()) as told: none = find.mixkit("dough", 5, False)
closed = [len(none), "no more pages" in told.getvalue(), "personal" in told.getvalue()]
net("videoRestricted"); bad = file_of(X[0]); net("videoFree", restricted); hidden = file_of(X[0])
# Wikimedia refuses the original after a few: the largest ready-made size comes, never one larger than the photo; another refusal stays one
asked = []; code = 429; find.time.sleep = lambda s: None
def refuse(u, *a, **k):
    asked.append(u)
    if "/thumb/" not in u: raise find.urllib.error.HTTPError(u, code, "no", {}, None)
    return b"photo"
find.get = refuse
photo = lambda size: {"place": "commons", "size": size, "small": "https://upload.wikimedia.org/w/thumb/a/ab/Pot.jpg/500px-Pot.jpg?x=1"}
got = [find.fetch(photo("4000x3000"), "https://upload.wikimedia.org/w/a/ab/Pot.jpg").decode(), find.smaller(photo("1500x900")), find.smaller(photo("800x600"))]; code = 404
try: find.fetch(photo("4000x3000"), "https://upload.wikimedia.org/w/a/ab/Pot.jpg")
except find.urllib.error.HTTPError as e: got.append(e.code)
# A category of Wikimedia is listed without its search; drawings, films among photos and closed licences stay out
room = []; inside = []
def ask(u, **k):
    if k.get("list"): inside.append(k["cmtitle"]); return {}
    room.append({x: k.get(x) for x in ("generator", "gcmtitle", "gsrsearch")}); info = lambda mime, l="CC0": [{"mime": mime, "height": 900, "width": 1200, "url": "u", "descriptionurl": "d", "thumburl": "t", "extmetadata": {"LicenseShortName": {"value": l}}}]
    return {"query": {"pages": {str(n): {"title": f"File:{t}", "imageinfo": i} for n, (t, i) in enumerate([("Moth.jpg", info("image/jpeg")), ("Moth.svg", info("image/svg+xml")), ("Moth.webm", info("video/webm")), ("Closed.jpg", info("image/jpeg", "CC BY-NC 2.0"))])}}}
find.ask = ask; names = lambda q, photo: [x["title"] for x in find.commons(q, 9, photo)]
lists = [names("category:Bombyx mori", True), names("category:Bombyx mori", False)]; names("moth", True)
print(json.dumps([free, other, said, [x["title"] for x in X], good, bad, hidden, got, asked, lists, room, inside, counts, closed]))
`);
  const [free, other, said, titles, good, bad, hidden, got, asked, lists, room, inside, counts, closed] = JSON.parse(py([probe]).split('\n').find((line) => line.startsWith('[[')));
  assert.deepEqual(free.map((x) => x[1]), [false, false, true, true]); assert.deepEqual(other, [null, null, null, null, null, null]);
  assert.deepEqual(said, ['refused', 'refused', 'refused']);
  assert.deepEqual(titles, ['Hands knead & fold']); assert.equal(good, 'https://assets.mixkit.co/videos/7/7-1080.mp4');
  assert.match(bad, /personal use only/); assert.match(hidden, /personal use only/);
  assert.equal(got[0], 'photo'); assert.match(got[1], /\/1280px-Pot\.jpg$/); assert.equal(got[2], null); assert.equal(got[3], 404);
  assert.match(asked[1], /\/3840px-Pot\.jpg$/); assert.equal(asked.length, 3);
  assert.deepEqual(counts, [1, [false, true]]); assert.deepEqual(closed, [0, true, false], 'a place that shuts is not told as a licence');
  assert.deepEqual(lists, [['Moth'], ['Moth']]); assert.deepEqual(room[0], { generator: 'categorymembers', gcmtitle: 'Category:Bombyx mori', gsrsearch: null });
  assert.deepEqual(inside, ['Category:Bombyx mori', 'Category:Bombyx mori']); assert.equal(room[2].generator, 'search'); assert.match(room[2].gsrsearch, /^filetype:bitmap moth$/);
});

// The rest of a film is drawn only when somebody who did not build the opening has seen it. The studio is a stand-in here; what counts, what stops and what goes on is the real program.
describe('the gate', { skip }, () => {
  const at = (...parts) => path.join(film('gate'), ...parts), write = (f, x) => { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), typeof x === 'string' ? x : JSON.stringify(x)); };
  const kept = () => json(film('gate'), 'script', 'gate.json'), forget = () => { fs.rmSync(at('script', 'gate.json'), { force: true }); fs.rmSync(at('build', 'gate'), { recursive: true, force: true }); };
  const brief = (asked, look = 'numbers') => { const from = asked === 'answered' ? 'answered' : 'assumed', x = (is) => ({ is, from }); return {
    order: 'a film about cash', kind: 'knowledge', asked, length: x('0:20'), viewer: x('owners of small shops'), message: x('look at it every evening'), tone: x('calm'), place: x('Facebook'), voice: x('a man, AI'), music: x('very quiet'), words: x('few'), film: ['Whose book is it? an old one'], look: { is: look, style: { 'real things': 'night', numbers: 'chart', footage: 'film', 'one world': 'world', figure: 'figure' }[look], why: 'one thing and one number in each picture', not: look === 'numbers' ? 'figure: too playful' : 'numbers: too dry', from: 'finding 1' }, disliked: ['too loud'], bar: [{ is: 'a calm film', from: 'https://example.org/a' }],
    findings: [{ what: 'late payers are the first question', from: 'https://example.org/b', shot: 'hook: opens with the unpaid bill' }, { what: 'all others show coins', from: 'https://example.org/c', shot: 'end: closes with the book' }], material: ['hook', 'end'].map((scene) => ({ scene, what: 'a book', from: 'https://example.org/d', licence: 'CC0' })) }; };
  // film.py with a studio that draws one colour, keeps the numbers of the pictures (which only somebody who looks can know) and says which files the opening asked for
  const run = (expected, files, ...args) => { fs.writeFileSync(film('gate_probe.py'), `import sys, json, pathlib; sys.path.insert(0, ${JSON.stringify(at('tools'))}); import film, gate; USED = sys.argv[1]
class Studio:
    def __init__(self, *a, **k): pass
    def __enter__(self): return self
    def __exit__(self, *a): pass
    def told(self, *a): return ""
    def ready(self, *a): return self
    def get(self, what, *a, **k):
        if what == "shot": film.run("ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"color=c=0x204060:s={k['w']}x{k['h']}", "-frames:v", "1", k["out"])
        if what == "video": print("DRAWN", k["from"], k["to"]); raise film.Stop("the stand-in draws no film")
        return {"used": USED.encode(), "events": json.dumps({"shots": [{"id": "hook0", "a": 0, "b": 5}, {"id": "hook1", "a": 5, "b": 12}, {"id": "end0", "a": 12, "b": 20}], "lines": []}).encode()}.get(what, b"")
begin = gate.begin
def told(*a): n, key, codes = begin(*a); pathlib.Path("build/codes.json").write_text(json.dumps(codes)); return n, key, codes
gate.begin = told; film.Studio = Studio; film.PY = pathlib.Path(sys.executable); film.parts = lambda *a, **k: film.subprocess.CompletedProcess(a, 0, "0 30 0 1\\n" if a else "hook end", ""); film.awake = lambda: None; film.time.sleep = lambda n: None
sys.argv = ["film.py", *sys.argv[2:]]; exec(compile(pathlib.Path("tools/film.py").read_text("utf-8").split('if __name__ == "__main__":')[1].join(["if True:", ""]), "film.py", "exec"), film.__dict__)`);
    return py([film('gate_probe.py'), JSON.stringify(Object.fromEntries(files.map((f) => [f, 'x']))), ...args], expected, film('gate')); };
  const answer = (points = {}, all = {}) => { const { key, round } = kept().waiting, codes = json(film('gate'), 'build', 'codes.json'), films = {}; for (const [k, name] of Object.entries(key)) films[k] = { code: codes[k], fits: 8, made: 8, clear: 8, on: 8, cheap: false, looks: '', weakest: 'picture 2: empty', ...(name === 'ours' ? points : {}) }; write(`build/gate/round-${round}/answer.json`, { by: 'another agent', films, ...all }); };
  // twenty statements that stay and three that make it another opening in part, or wholly
  const scene = (name, stay = 20) => [`import { book } from '../things.js';`, ...Array.from({ length: stay }, (_, i) => `const a${i} = ${i};`), ...Array.from({ length: 23 - stay }, (_, i) => `const ${name}${i} = '${name}';`), `book('${name}');`].join('\n');
  const stops = (wanted) => { for (const step of [['draft'], ['draft', 'end'], ['render'], ['render', 'end'], ['finish'], ['all']]) { const said = run(1, [], ...step); assert.match(said, wanted, step.join(' ')); assert.doesNotMatch(said, /DRAWN/, step.join(' ')); } };
  before(() => {
    py([script('new_film.py'), 'gate', '--length', '0:20', '--title', 'Cash']); const S = json(film('gate'), 'script', 'script.json'), words = (t) => [{ t, big: false, text: 'x', row: 0 }];
    S.scenes = [{ id: 'hook', lines: [{ say: 'Who owes you money?', show: 'Who owes you money?' }] }, { id: 'end', lines: [{ say: 'Look at it.', show: 'Look at it.' }] }]; write('script/script.json', S); write('script/brief.json', brief('answered'));
    write('build/timeline.json', { duration: 20, scenes: [{ id: 'hook', t0: 0, t1: 12, lines: [{ t0: 1, t1: 2, words: words(1) }] }, { id: 'end', t0: 12, t1: 20, lines: [{ t0: 13, t1: 14, words: words(13) }] }] }); write('film/scenes/hook.js', scene('one')); fs.writeFileSync(at('build', 'dot'), '');
  });

  test('without a judgement only the opening may be drawn', () => {
    stops(/STOPPED: only the opening \(hook\) may be drawn now\. nobody has looked at the opening yet/);
    assert.match(run(1, [], 'draft', 'hook'), /DRAWN 0 12/); assert.match(run(1, [], 'render', 'hook'), /DRAWN/);
  });

  test('ours lies among the others, and an answer without the numbers in the pictures does not count', () => {
    write('build/bar/bank/1.png', 'x'); assert.match(run(1, [], 'gate'), /at least four pictures/);
    for (let i = 1; i < 5; i++) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x806020:s=320x180', '-frames:v', '1', at('build', 'bar', 'bank', `${i}.png`)]);
    const said = run(0, [], 'gate'), { waiting } = kept(); assert.match(said, /round 1: hook beside 1 good films[\s\S]*Somebody who did not build it/); assert.deepEqual(Object.values(waiting.key).sort(), ['bank', 'ours']);
    const paper = fs.readFileSync(at('build', 'gate', 'round-1', 'READ.md'), 'utf8'); assert.match(paper, /owners of small shops/); assert.match(paper, /Not wanted:\*\* too loud/); assert.doesNotMatch(paper + said, /\bours\b|one thing and one number/); assert.deepEqual(fs.readdirSync(at('build', 'gate', 'round-1')).sort(), ['A.jpg', 'B.jpg', 'READ.md']);
    for (const code of Object.values(json(film('gate'), 'build', 'codes.json'))) assert.ok(!paper.includes(code) && !fs.readFileSync(at('script', 'gate.json'), 'utf8').includes(code), 'the number stands only in the picture');
    stops(/round 1 waits for somebody who did not build it/);
    answer({ code: '1' }); assert.match(run(1, [], 'gate'), /does not count[\s\S]*not the number that stands in the picture/); answer({ fits: 11 }); assert.match(run(1, [], 'gate'), /fits from 1 to 10/); answer({}, { by: 'me' }); assert.match(run(1, [], 'gate'), /by: another agent/); answer({ cheap: 'No, nothing childish' }); assert.match(run(1, [], 'gate'), /cheap is true or false/); answer({ cheap: true }); assert.match(run(1, [], 'gate'), /what looks cheap, and in which picture/); { const { key, round } = kept().waiting; write(`build/gate/round-${round}/answer.json`, { by: 'another agent', films: Object.fromEntries(Object.keys(key).map((k) => [k, 'good'])) }); assert.match(run(1, [], 'gate'), /has to look as in READ\.md/); } assert.equal(kept().rounds.length, 0);
  });

  test('what does not suit the viewers, looks cheap or stays behind is not passed, and the rest stays shut', () => {
    for (const [points, wanted] of [[{ cheap: true, looks: 'picture 1: a coin with eyes, for children' }, /NOT PASSED[\s\S]*looks cheap: picture 1/], [{ fits: 6 }, /does not suit the viewers \(6 of 10\)/], [{ fits: 7, made: 6, clear: 6, on: 6 }, /too far behind/], [{ on: 5 }, /on 5: below 6/]]) {
      if (!kept().waiting) run(0, [], 'gate'); answer(points); assert.match(run(1, [], 'gate'), wanted); stops(/was not passed: /);
    }
    assert.match(run(0, [], 'gate'), /round 5/); answer({ cheap: true, looks: 'too dark' }); assert.match(run(1, [], 'gate'), /Show the user the pictures with what is weak, and ask/);
  });

  test('passed, everything may be drawn, until the opening or the look is another one', () => {
    run(0, [], 'gate'); answer({ on: 7 }); assert.match(run(0, [], 'gate'), /passed in round 6, judged by another agent: 7\.8 points, the good films 8\.0/);
    for (const step of [['draft'], ['render']]) assert.match(run(1, [], ...step), /DRAWN/); assert.doesNotMatch(run(1, [], 'finish'), /STOPPED/);
    write('film/scenes/end.js', '// a later scene'); assert.match(run(1, [], 'draft'), /DRAWN/);
    write('film/scenes/hook.js', scene('one').replace('const a1', '  // only a remark\n  const a1')); assert.match(run(1, [], 'draft'), /DRAWN/, 'a comment is no change');
    write('film/scenes/hook.js', scene('two')); stops(/the opening has changed since it passed/); assert.match(run(1, [], 'gate', '--same', 'x'), /say what was changed/); run(0, [], 'gate', '--same', 'the second line stands lower'); assert.match(run(1, [], 'draft'), /DRAWN/); assert.deepEqual(kept().fits.since, ['the second line stands lower']);
    write('film/scenes/hook.js', scene('other', 2)); assert.match(run(1, [], 'gate', '--same', 'a small fix'), /only \d+% of the opening that was judged is still there/); write('film/scenes/hook.js', scene('two'));
    write('film/things.js', 'export const book = () => 1;\nexport const lamp = () => 2;\n'); stops(/the opening has changed/); run(0, [], 'gate', '--same', 'the book has another cover'); write('film/things.js', 'export const book = () => 1;\nexport const lamp = () => 3;\nexport const door = 4;\n'); assert.match(run(1, [], 'draft'), /DRAWN/, 'things of later scenes do not count'); write('film/things.js', 'export const book = () => 5;\nexport const lamp = () => 3;\n'); stops(/the opening has changed/);
    write('script/brief.json', { ...brief('answered', 'figure') }); stops(/the look or the viewers in the brief are others/); assert.match(run(1, [], 'gate', '--same', 'only another look'), /no small correction/); write('script/brief.json', brief('answered'));
  });

  test('a look of real things without real things is refused before anybody is asked', () => {
    forget(); write('script/brief.json', brief('answered', 'real things')); const plain = ['film/kit.js', 'assets/hdri/hall_2k.hdr', 'assets/tex/wood_diff.jpg', 'assets/models/book/textures/book.jpg'];
    assert.match(run(1, plain, 'gate'), /the opening shows 0 real things/); assert.ok(!fs.existsSync(at('script', 'gate.json'))); run(0, [...plain, 'assets/models/book/book.gltf', 'assets/photo/desk.webp'], 'gate'); write('script/brief.json', brief('answered'));
  });

  test('the word of the user counts, but only for pictures that they could see', () => {
    forget(); assert.match(run(1, [], 'gate', '--go', 'I like it, go on'), /the user has to see it first/); run(0, [], 'gate'); write('film/scenes/hook.js', scene('three')); assert.match(run(1, [], 'gate', '--go', 'I like it, go on'), /is another one than the one in the pictures/);
    run(0, [], 'gate'); run(0, [], 'gate', '--go', 'I like it, go on'); assert.match(run(1, [], 'draft'), /DRAWN/); assert.match(kept().fits.how, /the user saw the opening and said: I like it, go on/); assert.equal(kept().fits.weak, '');
  });

  test('where nobody can be asked it never waits: two different openings, then on with what stays weak, and that is said at the end', () => {
    forget(); write('script/brief.json', brief('nobody there')); run(0, [], 'gate'); answer({ on: 4 }); assert.match(run(1, [], 'gate'), /Throw the weakest shot away/); assert.match(run(1, [], 'gate', '--go', 'the coin is plain'), /two different openings have to be tried first \(1 so far\)/);
    run(0, [], 'gate'); answer({ on: 4 }); run(1, [], 'gate'); assert.match(run(1, [], 'gate', '--go', 'the coin is plain'), /1 so far/);
    write('film/scenes/hook.js', scene('three') + '\n// a space and a remark  '); assert.match(run(1, [], 'gate', '--go', 'the coin is plain'), /1 so far/); write('film/scenes/hook.js', scene('four')); run(0, [], 'gate'); answer({ on: 5 }); assert.match(run(1, [], 'gate'), /Nobody can be asked\. Did both not suit the viewers, then it is the look/); run(0, [], 'gate', '--go', 'the coin is plain'); assert.match(run(1, [], 'draft'), /DRAWN/); assert.equal(kept().fits.weak, 'lost');
    assert.match(py(['-c', "import sys; sys.path.insert(0, 'tools'); import film; print(film.G.how(film.CFG))"], 0, film('gate')), /was not passed \(3 rounds\) and nobody could be asked; still weak: the coin is plain', 'lost'/); assert.match(fs.readFileSync(at('tools', 'film.py'), 'utf8'), /NOT PASSED: the file is fine, but nobody found/);
  });

  test('two openings that do not suit the viewers mean another look, also when nobody is there; and a user who is gone is no dead end', () => {
    for (const [asked, more] of [['nobody there', []], ['answered', ['--alone']]]) {
      forget(); write('script/brief.json', brief(asked)); for (const name of ['five', 'six']) { write('film/scenes/hook.js', scene(name)); run(0, [], 'gate'); answer({ fits: 2 }); run(1, [], 'gate'); }
      assert.match(run(1, [], 'gate', '--go', 'a little childish', ...more), /it is the look \("numbers"\) and not the shot/); stops(/was not passed/);
      write('script/brief.json', brief(asked, 'one world')); write('film/scenes/hook.js', scene('seven')); run(0, [], 'gate'); answer({ fits: 5 }); run(1, [], 'gate'); run(0, [], 'gate', '--go', 'the light is flat', ...more); assert.match(run(1, [], 'draft'), /DRAWN/); assert.equal(kept().fits.weak, 'lost');
    }
    write('script/brief.json', brief('answered'));
  });

  test('judged by its builder, or without a good film beside it, everything has to be better', () => {
    forget(); fs.rmSync(at('build', 'bar'), { recursive: true }); write('script/brief.json', brief('nobody there')); assert.match(run(0, [], 'gate'), /Without one beside it everything has to be 7/); answer({ on: 6 }); assert.match(run(1, [], 'gate'), /on 6: below 7 \(no good film beside it\)/);
    run(0, [], 'gate'); answer({ on: 7 }, { by: 'myself' }); assert.match(run(1, [], 'gate'), /on 7: below 8 \(judged by its builder\)/);
    run(0, [], 'gate'); answer({}, { by: 'myself' }); assert.match(run(0, [], 'gate'), /judged by its builder: 8\.0 points, without a good film beside it/); assert.equal(kept().fits.weak, 'own');
  });

  test('the example needs none', () => {
    if (!fs.existsSync(film('example'))) py([script('new_film.py'), 'example', '--example']);
    assert.match(py(['tools/film.py', 'gate'], 0, film('example')), /the example needs no judge/); assert.doesNotMatch(py(['tools/film.py', 'draft'], 1, film('example')), /STOPPED/);
  });
});

describe('the craft', () => {
  const tool = (name) => path.join(skill, 'assets', 'starter', 'tools', name), film3 = path.join(skill, 'assets', 'starter', 'film');
  const story = (name, lang, ...lines) => { fs.writeFileSync(film(name), JSON.stringify({ lang, scenes: [{ id: 'a', lines: lines.map((say) => ({ say, show: say })) }] })); return py([tool('story.py'), name]); };

  test('a list of facts is told from a story, in English and in Burmese', () => {
    const good = story('good.json', 'en', 'This is honey.', 'How many bees do you think it takes for one jar?', 'A hundred?', 'No. More than twenty thousand.', 'Each of them flies out ten times a day.', 'But they never see the winter they work for.', 'The jar stands on your table again.', 'Next time you take a spoon of honey, remember them.');
    assert.match(good, /8 lines.* [12] questions, [23] turns/); assert.ok(!/look/.test(good), good);
    const dull = story('dull.json', 'en', 'Bees live in a hive.', 'They collect nectar from flowers.', 'The nectar has much water.', 'They fan it with their wings.', 'The water goes away.', 'The honey is closed with wax.', 'A hive makes thirty kilos.', 'People take it out in summer.');
    assert.match(dull, /look {2}nobody is asked/); assert.match(dull, /look {2}0 turns/); assert.match(dull, /look {2}the last three lines do not speak to the viewer/);
    const my = story('my.json', 'my', 'နာနတ်သီး တစ်လုံး။', 'ဒီအရွယ် ရောက်ဖို့ ဘယ်လောက် ကြာမယ် ထင်လဲ။', 'တစ်လလား။', 'မဟုတ်ဘူး။', 'နှစ်နှစ် ကြာတယ်။', 'ဒါပေမဲ့ အပင်က သေမသွားဘူး။', 'ခရီးသစ် ပြန်စပါတယ်။', 'နောက်တစ်ခါ နာနတ်သီး စားတဲ့အခါ သတိရပေးပါ။'); assert.ok(!/look/.test(my), my);
    assert.ok(!/look/.test(story('thai.json', 'th', ...Array(8).fill('น้ำแข็งลอยน้ำ'))), 'nothing is said about languages it cannot read');
  });

  test('hard cuts are asked about in a built film, effects in a film of clips, and seconds that stand still in both', { skip }, () => {
    const probe = film('joins.py'); fs.writeFileSync(probe, `import sys, json; sys.path.insert(0, ${JSON.stringify(path.dirname(tool('x')))}); import numpy as np, rhythm as r
E = lambda via, long=4.0, **k: [{"id": f"s{i}", "a": i * long, "b": (i + 1) * long, "via": via[i % len(via)], **k} for i in range(12)]
mixed = [{**s, "a": a, "b": a + n} for s, a, n in zip(E(["zoom", "whipL", "cut", "iris", "zoom", "pull"]), [0, 3, 8, 10, 15, 17, 23, 25, 31, 34, 40, 41], [3, 5, 2, 5, 2, 6, 2, 6, 3, 6, 1, 5])]
print(json.dumps([r.joins(E(["cut"]))[1], r.joins(mixed)[1], r.joins(E(["zoom", "whipL"]), True)[1], r.joins(E(["cut"]), True)[1], r.joins(E(["cut"], held=True))[0], r.joins(E(["dip"], 9.0))[1], r.joins(E(["dip"], 9.0, views=5))[1], r.still(np.array([3, 3, .1, .1, .1, 3, .1, 3]), 10)]))`);
    const [hard, good, effects, clips, held, long, many, still] = JSON.parse(numbers([probe]).split('\n').find((line) => line.startsWith('[[')));
    assert.match(hard.join(), /11 of 11 changes are hard cuts/); assert.deepEqual(good, []); assert.match(effects.join(), /changes are effects/); assert.ok(!/hard cuts:|are effects/.test(clips.join()), clips.join());
    assert.match(held, /11 same disc/); assert.match(long.join(), /over 7 seconds/); assert.ok(!/over 7 seconds/.test(many.join()), 'a shot that shows five pictures is not a long one'); assert.deepEqual(still, [[12, 15]]);
  });

  test('layout looks at one scene when it is asked to, and says so when there is no such scene', { skip }, () => {
    const dir = film('where'); fs.mkdirSync(path.join(dir, 'build'), { recursive: true }); fs.mkdirSync(path.join(dir, 'tools')); fs.copyFileSync(tool('layout.py'), path.join(dir, 'tools', 'layout.py'));
    fs.writeFileSync(path.join(dir, 'film.json'), '{"size": [1080, 1920]}'); fs.writeFileSync(path.join(dir, 'build', 'timeline.json'), JSON.stringify({ scenes: [{ id: 'hook', t0: 0, t1: 5 }, { id: 'end', t0: 5, t1: 9 }] }));
    const r = spawnSync(python, ['tools/layout.py', '1', 'middle'], { cwd: dir, encoding: 'utf8' }); assert.equal(r.status, 2, r.stderr); assert.match(r.stdout, /middle: not a second and not a scene; the scenes are hook, end/);
  });

  test('a film of one world in 3D is not asked for photos, and shots that are too short are named', () => {
    if (!fs.existsSync(film('count'))) py([script('new_film.py'), 'count', '--length', '60', '--lang', 'en', '--title', 'Count']);
    const measure = (files, kinds, long, look = '') => py(['-c', `import sys, json; sys.path.insert(0, 'tools'); import film; print(film.measure(*json.loads(sys.argv[1])))`, JSON.stringify([files, kinds.map((kind) => ({ kind })), long, look])], 0, film('count')), photos = Array.from({ length: 6 }, (_, i) => `assets/bg/p${i}.jpg`);
    assert.doesNotMatch(measure([], Array(8).fill('3d'), 32), /^look/m, 'eight shots in one 3D world are fine without a photo');
    assert.match(measure(photos, Array(13).fill('board'), 30), /look {2}13 shots of 2\.3 s: too many/);
    assert.doesNotMatch(measure(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((c) => `build/clips/${c}/00001.jpg`), Array(13).fill('full'), 30), /too many/, 'a film of clips may cut faster');
    assert.doesNotMatch(measure(photos, Array(7).fill('board'), 14), /too many/, 'an opening alone may be quicker');
    const clips = (n) => Array.from({ length: n }, (_, i) => `build/clips/c${i}/00001.jpg`), again = /look {2}18 shots over the whole screen come from only 5 files/;
    assert.match(measure(clips(5), Array(18).fill('full'), 45), again); assert.doesNotMatch(measure(clips(5), Array(18).fill('full'), 45), /too many/); assert.doesNotMatch(measure(clips(14), Array(18).fill('full'), 45), /come from only/);
    const place = /look {2}45 seconds of numbers and nowhere a real place or a person/, flat = Array(10).fill('board'), pots = Array.from({ length: 6 }, (_, i) => `assets/photo/p${i}.webp`);
    assert.match(measure(pots, flat, 45, 'numbers'), place); assert.doesNotMatch(measure(pots, ['full', ...flat], 45, 'numbers'), place); assert.doesNotMatch(measure([...pots, 'assets/bg/shop.jpg'], flat, 45, 'numbers'), place); assert.doesNotMatch(measure(pots, flat, 45, 'real things'), place); assert.doesNotMatch(measure(pots, flat, 12, 'numbers'), place);
  });

  test('a sign on the subject that was told to be silent is told all the same', { skip }, () => {
    const dir = film('hush'); fs.mkdirSync(path.join(dir, 'tools'), { recursive: true }); fs.copyFileSync(tool('layout.py'), path.join(dir, 'tools', 'layout.py')); fs.writeFileSync(path.join(dir, 'film.json'), '{"size": [1080, 1920]}');
    const box = (text, ok, y0) => ({ text, ok, own: text, x0: -300, x1: 300, y0, y1: y0 + 80 });
    const said = py(['-c', `import sys, json; sys.argv = ['x']; sys.path.insert(0, 'tools'); import layout; print(json.dumps(layout.hushed(json.load(sys.stdin))))`], 0, dir, JSON.stringify({ keep: [[0, 0, 200, 'the pearl']], boxes: [box('a fact in a pill', true, -40), box('beside it', true, 400), box('not silenced', false, 0)] }));
    assert.deepEqual(JSON.parse(said), ['"a fact in a pill" on the pearl']);
  });

  test('a category of Commons that holds mostly categories says which', { skip }, () => {
    const said = py(['-c', `import sys; sys.path.insert(0, ${JSON.stringify(path.join(skill, 'scripts'))}); import find
find.ask = lambda url, **q: {"query": {"categorymembers": [{"title": "Category:Pinctada maxima"}, {"title": "Category:Pearl farms"}]}} if q.get("list") else {"query": {"pages": {}}}
print(len(find.commons("category:Pinctada", 10, True)))`]); assert.match(said, /more in the categories inside: Pinctada maxima · Pearl farms\n0/);
  });

  test('the disc of a row of held posters is told by the shots alone, whichever picture is drawn first', async () => {
    const { discOf } = await import(pathToFileURL(path.join(film3, 'util.js')).href), row = (...list) => { list.forEach((s, i) => { s.prev = list[i - 1] ?? null; }); return list; };
    const [one, two, three] = row({ disc: { y: 170 } }, { held: true, disc: { y: 65 } }, { held: true, disc: { y: 60 } }); assert.equal(discOf(three), one.disc); assert.equal(discOf(two), one.disc); assert.equal(discOf(one), one.disc);
    const [, , after, last] = row({ disc: { y: 1 } }, {}, { held: true, disc: { y: 3 } }, { held: true, disc: { y: 4 } }); assert.equal(discOf(after).y, 3, 'after a shot without a disc a new row begins'); assert.equal(discOf(last).y, 3);
    assert.ok(!/s\.disc = /.test(fs.readFileSync(path.join(film3, 'looks.js'), 'utf8')), 'no board writes its disc for the next shot');
  });

  test('a draft of one scene leaves the list of the whole film alone, by which check knows the black moments', { skip }, () => {
    if (!fs.existsSync(film('drafts'))) py([script('new_film.py'), 'drafts', '--length', '60', '--lang', 'en', '--title', 'Drafts']);
    const at = (...parts) => path.join(film('drafts'), ...parts), whole = JSON.stringify({ shots: [{ id: 'a0', a: 0, b: 5, via: 'cut' }, { id: 'b0', a: 5, b: 9, via: 'dip' }], lines: [], sounds: 'of the whole film' });
    fs.mkdirSync(at('build', 'look', 'draft'), { recursive: true }); fs.writeFileSync(at('build', 'timeline.json'), JSON.stringify({ duration: 9, scenes: [{ id: 'a', t0: 0, t1: 5, lines: [] }, { id: 'b', t0: 5, t1: 9, lines: [] }] })); fs.writeFileSync(at('build', 'events.json'), whole);
    const probe = film('draft_probe.py'); fs.writeFileSync(probe, `import sys, json, types; sys.path.insert(0, ${JSON.stringify(at('tools'))}); import film
class Studio:
    def __enter__(self): return self
    def __exit__(self, *a): pass
    def told(self, *a): return ""
    def get(self, what, *a, **k): return {"video": b"drawn", "used": b"{}", "events": json.dumps({"shots": [{"id": "a0", "a": 0, "b": 5, "via": "cut"}, {"id": "b0", "a": 5, "b": 9, "via": "dip"}], "lines": []}).encode()}[what]
calls = []; film.briefed = lambda: None; film.Studio = Studio; film.run = lambda *a, **k: None; film.tool = lambda *a, **k: calls.append([str(x) for x in a]); film.timeline = lambda: film.load("build/timeline.json")
film.draft(types.SimpleNamespace(names=["a"], width=None, n=None, every=None)); print(json.dumps(calls[-1]))`);
    const call = JSON.parse(py([probe]).trim().split('\n').at(-1)); assert.equal(call[0], 'rhythm'); const own = call[call.indexOf('--events') + 1];
    assert.equal(fs.readFileSync(at('build', 'events.json'), 'utf8'), whole); assert.notEqual(own, 'build/events.json'); assert.deepEqual(JSON.parse(fs.readFileSync(at(own), 'utf8')).shots.map((s) => s.id), ['a0']);
  });

  test('one kind of change used for nearly all, and an end that has come to rest, are told', { skip }, () => {
    const probe = film('habit.py'); fs.writeFileSync(probe, `import sys, json; sys.path.insert(0, ${JSON.stringify(path.dirname(tool('x')))}); import rhythm as r
E = lambda via: [{"id": f"s{i}", "a": i * 4, "b": i * 4 + 4, "via": v} for i, v in enumerate(via)]
print(json.dumps([r.joins(E(["cut"] + ["zoom"] * 7 + ["pull"]))[1], r.joins(E(["cut", "zoom", "whipL", "cut", "zoom", "pull", "wipeL"]))[1]]))`);
    const [habit, good] = JSON.parse(numbers([probe]).split('\n').find((line) => line.startsWith('[['))); assert.match(habit.join(), /7 of 8 changes are zoom: always the same move/); assert.ok(!/same move/.test(good.join()), good.join());
    const events = film('rest.json'); fs.writeFileSync(events, JSON.stringify({ shots: [{ id: 'a', a: 0, b: 9, via: 'cut' }] })); const judge = (name, filter, ...more) => { const f = film(name); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=160x284:r=30:d=9', '-vf', filter, f]); return numbers([tool('rhythm.py'), f, '--events', events, '--judge', ...more]); };
    assert.match(judge('rests.mp4', 'trim=0:6,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=3', '--end'), /the last (?:2\.9|3\.\d) seconds stand still/); assert.ok(!/the last/.test(judge('rests.mp4', 'trim=0:6,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=3'))); assert.ok(!/the last/.test(judge('lives.mp4', 'null', '--end')));
  });

  test('the time an end stands still is counted from the last real movement, not from the last strong one', { skip }, () => {
    const probe = film('rest.py'); fs.writeFileSync(probe, `import sys, json; sys.path.insert(0, ${JSON.stringify(path.dirname(tool('x')))}); import numpy as np, rhythm as r
def told(*parts):
    d = np.concatenate([[0], *(np.full(int(round(s * 10)), v) for s, v in parts)]); r.pictures = lambda f: None; r.changes = lambda p: d
    return [round(r.rest(d), 1), next((x for x in r.judge("x", [{"id": "a", "a": 0, "b": len(d) / 10, "via": "cut"}], end=True)[1] if "the last " in x), "")]
print(json.dumps([told((8, 2.0), (1, .3)), told((6, 2.0), (2, .3), (.1, 30)), told((8, 5), (.5, .3), (.1, 9), (1, .3)), told((8, 2.0)), told((6, 5), (.9, .3), (.3, 6), (.4, .3))]))`);
    const [steady, blip, blink, moves, broken] = JSON.parse(numbers([probe]).split('\n').find((line) => line.startsWith('[[')));
    assert.equal(steady[0], 1); assert.match(steady[1], /the last 1\.0 seconds stand still/, 'slow movement before it is no rest'); assert.equal(blip[0], 2.1); assert.match(blip[1], /the last 2\.1 seconds/, 'one jump in the last picture');
    assert.match(blink[1], /the last 1\.6 seconds/, 'one single picture that jumps ends no rest'); assert.deepEqual(moves, [0, '']); assert.match(broken[1], /^most of the last 1\.5 seconds/);
  });

  test('what still sounds is silent where the film is cut', { skip }, () => {
    const probe = film('hush.py'); fs.writeFileSync(probe, `import sys, json; sys.path.insert(0, ${JSON.stringify(path.join(path.dirname(tool('x')), '..', 'sound'))}); import types
try: import scipy.signal
except ImportError:                                       # only the instruments need it, not the end of the sound
    none = types.ModuleType('scipy.signal'); [setattr(none, n, None) for n in ('butter', 'sosfilt', 'lfilter', 'fftconvolve', 'sosfiltfilt')]; sys.modules |= {'scipy': types.ModuleType('scipy'), 'scipy.signal': none}
import numpy as np, kit
x = np.ones((2, int(3.5 * kit.SR))); y = kit.hush(x, 3, .6); at = lambda t: float(y[1, int(t * kit.SR)]); print(json.dumps([at(2.39), at(2.7), at(2.999), float(np.abs(y[:, 3 * kit.SR:]).max()), float(x.min()), float(kit.hush(x, 1, 2.2)[0, 0])]))`);
    const [before, middle, last, after, own, short] = JSON.parse(numbers([probe]).split('\n').find((line) => line.startsWith('['))); assert.equal(before, 1); assert.ok(middle > .3 && middle < .5, String(middle)); assert.ok(last < .01, String(last)); assert.equal(after, 0); assert.equal(own, 1); assert.equal(short, 1);
    const make = fs.readFileSync(path.join(path.dirname(tool('x')), '..', 'sound', 'make.py'), 'utf8'); assert.equal(make.match(/\bhush\([^\n]*?, END, /g).length, 3); assert.match(make, /hush\(effects\(\), END, /);
  });

  test('words on footage keep the first line from the first picture on and the light bar, also with a dark line around the letters', async () => {
    const { onFootage } = await import(pathToFileURL(path.join(film3, 'util.js')).href), plain = onFootage({ outline: false, first: true, hi: '#fff' }), line = onFootage({ outline: true, first: true, hi: '#fff' });
    assert.deepEqual(line, { on: 'dark', by: 'row', from: -.5 }); assert.equal(plain.from, -.5); assert.equal(plain.on, 'dark'); assert.equal(plain.small, 74); assert.equal(plain.dark, .74); assert.ok(!('from' in onFootage({ outline: true, first: false })));
  });

  test('labels moving off screen keep a null background in the layout JSON', async () => {
    const { textGround } = await import(pathToFileURL(path.join(film3, 'util.js')).href);
    const pixels = new Uint8Array(32 * 32 * 4);
    const sample = (x, y) => {
      const box = { rgb: [255, 255, 255], x0: x - 6, x1: x + 6, y0: y - 6, y1: y + 6 };
      return JSON.parse(JSON.stringify(textGround(pixels, box, 64, 64)));
    };
    for (const [x, y] of [[0, -3000], [100, 0], [-100, 0], [0, 100], [100, 100]]) {
      assert.deepEqual(sample(x, y), { l: null, ink: 1 });
    }
    assert.equal(sample(0, 0).l, 0);
    assert.equal(sample(32, 0).l, 0);
    pixels.fill(255);
    assert.equal(sample(0, 0).l, null);
  });

  test('a dark line around the letters is a ground of its own, without it pale words on a pale subject are told', { skip }, () => {
    const dir = film('hush'); fs.mkdirSync(path.join(dir, 'tools'), { recursive: true }); fs.copyFileSync(tool('layout.py'), path.join(dir, 'tools', 'layout.py')); fs.writeFileSync(path.join(dir, 'film.json'), '{"size": [1080, 1920]}');
    const box = (line) => ({ text: 'words', ok: false, safe: true, own: 'words0-1', who: 'words0-', x0: -200, x1: 200, y0: -480, y1: -400, rgb: [255, 255, 255], line, ground: { l: .8, ink: 1 } }), ask = (line) => JSON.parse(py(['-c', `import sys, json; sys.argv = ['x']; sys.path.insert(0, 'tools'); import layout; print(json.dumps(layout.judge(json.load(sys.stdin))))`], 0, dir, JSON.stringify({ t: 1, scene: 'hook', keep: [], boxes: [box(line)] })));
    assert.match(JSON.stringify(ask(null)), /hard to read.*outline/); assert.deepEqual(ask([25, 20, 23]), []);
  });

  test('every mood of a face and everything that cast.js gives is explained, and the words stand outside of the moving picture', () => {
    const cast = fs.readFileSync(path.join(film3, 'cast.js'), 'utf8'), kit = fs.readFileSync(path.join(skill, 'references', 'film-kit.md'), 'utf8'), engine = fs.readFileSync(path.join(film3, 'film.js'), 'utf8');
    const block = cast.slice(cast.indexOf('export const MOOD'), cast.indexOf('\n};', cast.indexOf('export const MOOD'))), moods = [...block.matchAll(/([a-z]+): \{ lid/g)].map((m) => m[1]); assert.equal(moods.length, 9); assert.ok(kit.includes(`Moods: \`${moods.filter((m) => m !== 'pain' && m !== 'think' && m !== 'sleep').join(' ')} pain think sleep\``), moods.join());
    for (const [, name] of cast.matchAll(/export (?:const|function) ([a-z]+)/g)) assert.ok(new RegExp(`\\b${name}\\b`).test(kit), name); assert.match(engine, /hud\.scene\.add\(m, l\.w\.group\)/); assert.ok(!/over\.scene\.add\([^)]*l\.w/.test(engine));
  });

  test('no shader says one function twice, which draws only black, and the words are drawn over the signs before both are added to the picture', () => {
    const film = (name) => fs.readFileSync(path.join(skill, 'assets', 'starter', 'film', name), 'utf8'), engine = film('engine.js'); let seen = 0;
    for (const name of fs.readdirSync(path.join(skill, 'assets', 'starter', 'film')).filter((f) => f.endsWith('.js'))) for (const [, glsl] of film(name).matchAll(/`([^`]*void main\(\)[^`]*)`/g)) {
      const names = [...glsl.matchAll(/\b(?:float|vec[234]|mat[234]|void) ([A-Za-z_]\w*)\(([^)]*)\) ?\{/g)].map((m) => `${m[1]}(${m[2].split(',').map((x) => x.trim().split(' ')[0])})`); seen += names.length;
      assert.deepEqual(names.filter((n, i) => n !== 'main()' && names.indexOf(n) !== i), [], name);      // main: two shaders in quotes between two backticks
    }
    assert.ok(seen > 10, `only ${seen} functions found`); const signs = engine.indexOf('r.render(s.over.scene'), words = engine.indexOf('r.render(s.hud.scene'), sum = engine.indexOf('pass(R.addO, R.sumO)');
    assert.ok(signs > 0 && signs < words && words < sum, `${signs} ${words} ${sum}`);
  });

  test('every script says in which letters it reads and writes texts, for not every computer takes UTF-8 by itself', () => {
    const probe = film('letters.py'); fs.writeFileSync(probe, `import ast, pathlib, sys
for f in sorted(pathlib.Path(sys.argv[1]).rglob("*.py")):
    if "node_modules" in f.parts: continue
    for n in ast.walk(ast.parse(f.read_text("utf-8"))):
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and n.func.attr in ("read_text", "write_text") and len(n.args) < (1 if n.func.attr == "read_text" else 2) and not any(k.arg == "encoding" for k in n.keywords): print(f"{f.name}:{n.lineno}")
print("looked")`); assert.equal(py([probe, skill]).trim(), 'looked');
  });

  test('every move that the lamp of the kit knows is explained, and every look that is named exists', () => {
    const engine = fs.readFileSync(path.join(film3, 'film.js'), 'utf8'), kit = fs.readFileSync(path.join(skill, 'references', 'film-kit.md'), 'utf8'), looks = fs.readFileSync(path.join(film3, 'looks.js'), 'utf8');
    const block = engine.slice(engine.indexOf('const VIA = {'), engine.indexOf('\n};', engine.indexOf('const VIA = {'))), moves = [...block.matchAll(/(?:^|[,\s])([a-z]+[LRUD]?): (?:go|cover|whip)\(/g)].map((m) => m[1]);
    assert.ok(moves.length >= 15, moves.join()); for (const m of moves) assert.ok(new RegExp(`\\b${m}\\b`).test(kit), `film-kit.md does not name ${m}`);
    for (const name of kit.match(/then `([a-z ]+)`, and for the end `([a-z ]+)`/).slice(1).join(' ').split(' ')) assert.match(looks, new RegExp(`export (?:async )?(?:const|function) ${name}\\b`), name);
    if (!fs.existsSync(film('parts'))) py([script('new_film.py'), 'parts', '--length', '60', '--lang', 'en', '--title', 'Parts']);
    for (const f of ['opening.js', 'outro.js', 'chilli.js']) assert.ok(fs.existsSync(path.join(film('parts'), 'example', f)) && !fs.existsSync(path.join(film('parts'), 'film', f)), f);
  });
});

test('a change makes exactly the scenes old that show it', { skip }, () => {
  assert.match(py([path.join(skill, 'assets', 'starter', 'tools', 'parts_test.py')]), /parts fine/);
});

describe('the taste of the owner', () => {
  const work = () => film('taste/films/one'), home = () => film('taste/home'), kept = () => path.join(home(), '.config', 'video-maker', 'house-style.md');
  const run = (args, ok = 0, cwd = work(), tool = script('taste.py')) => { const r = spawnSync(python, [tool, ...args], { cwd, encoding: 'utf8', env: { ...env, HOME: home(), USERPROFILE: home() } }); assert.equal(r.status, ok, r.stdout + r.stderr); assert.ok(!r.stderr.includes('Traceback'), r.stderr); return r.stdout + r.stderr; };
  const liked = ['--liked', 'real things in a warm light', '--when', 'films for owners of companies', '--said', 'much better'];
  before(() => { for (const d of [work(), home()]) fs.mkdirSync(d, { recursive: true }); });

  test('is kept in the settings of the owner, can be read, changed and taken out', () => {
    assert.match(run([]), /no house-style\.md yet/); run([...liked, '--set', 'questions=one', 'length=1:30']); run(['--disliked', 'figures with faces', '--when', 'films for owners of companies', '--said', 'childish']); run(['--set', 'questions=short']);
    const text = fs.readFileSync(kept(), 'utf8'); assert.match(text, /^questions: short$/m); assert.ok(!/questions: one/.test(text)); assert.match(text, /^length: 1:30$/m); assert.match(text, /## Liked\n- real things in a warm light \(films for owners of companies; \d{4}-\d\d-\d\d, "much better"\)/); assert.match(text, /## Disliked\n- figures with faces/); assert.ok(text.indexOf('length:') < text.indexOf('## Liked'));
    assert.match(run([]), /1 questions: short[\s\S]*3 liked: - real things[\s\S]*4 disliked: - figures/); assert.match(run(['--forget', '4']), /taken out: - figures/); assert.ok(!/figures/.test(fs.readFileSync(kept(), 'utf8'))); run(['--forget', '9'], 1);
  });

  test('is only taste: nobody\'s name, link, number or key, and not what nobody said', () => {
    const was = fs.readFileSync(kept(), 'utf8'), no = (text, why) => assert.match(run(['--liked', text, '--when', 'always', '--said', 'yes'], 1), why);
    assert.match(run(['--liked', 'fast cuts'], 1), /what nobody said is your taste/); no('like https://example.org/x', /a link or an address/); no('like a@example.org', /a link or an address/); no('call 09 123 456 789', /a long number/); no('sk1234567890abcdefghijk', /looks like a key/); no('x'.repeat(161), /one short sentence/); no('made for Acme Bakery', /"Acme Bakery", which looks like a name/);
    fs.mkdirSync(path.join(work(), 'script'), { recursive: true }); fs.writeFileSync(path.join(work(), 'film.json'), JSON.stringify({ title: 'Golden Leaf' })); fs.writeFileSync(path.join(work(), 'script', 'script.json'), JSON.stringify({ private: { Maythu: 'she' } }));
    no('the blue of golden leaf', /"Golden Leaf", a name out of this film/); no('as Maythu wants it', /a name out of this film/); assert.match(run(['--set', 'questions=none'], 1), /one\|short\|full/); assert.match(run(['--set', 'client=x'], 1), /known are/); assert.equal(fs.readFileSync(kept(), 'utf8'), was);
  });

  test('a file of the owner beside the films counts first, and the skill itself is never written into', () => {
    const near = path.join(film('taste/films'), 'house-style.md'); fs.writeFileSync(near, '# Ours\n\nMy own words stay.\n\nlength: 0:45\n'); run(liked); const text = fs.readFileSync(near, 'utf8'); assert.match(text, /My own words stay\./); assert.match(text, /length: 0:45/); assert.match(text, /## Liked\n- real things/); fs.rmSync(near);
    const copy = film('taste/skill'); fs.mkdirSync(path.join(copy, 'scripts'), { recursive: true }); fs.writeFileSync(path.join(copy, 'SKILL.md'), 'x'); fs.writeFileSync(path.join(copy, 'house-style.md'), '# x\n'); fs.copyFileSync(script('taste.py'), path.join(copy, 'scripts', 'taste.py'));
    assert.match(run(liked, 1, copy, path.join(copy, 'scripts', 'taste.py')), /not into the skill/); assert.equal(fs.readFileSync(path.join(copy, 'house-style.md'), 'utf8'), '# x\n');
  });

  test('in a folder of git the words of the owner stay out, and it is said', () => {
    const d = film('taste/repo'); fs.mkdirSync(path.join(d, '.git'), { recursive: true }); fs.writeFileSync(path.join(d, 'house-style.md'), '# x\n'); assert.match(run(liked, 0, d), /goes along when that is pushed/); const text = fs.readFileSync(path.join(d, 'house-style.md'), 'utf8'); assert.match(text, /real things in a warm light \(films for owners of companies; [\d-]+\)/); assert.doesNotMatch(text, /much better/);
  });

  test('the owner is heard before the next film is planned, and a style that is not there is not believed', () => {
    run([...liked, '--set', 'questions=short']); py([script('new_film.py'), 'taste/films/two', '--length', '30', '--lang', 'en', '--title', 'Two']); const two = film('taste/films/two'), f = path.join(two, 'script', 'brief.json'), J = json(two, 'script', 'brief.json'); J.tone = { is: 'calm', from: 'house-style' }; fs.writeFileSync(f, JSON.stringify(J));
    const brief = () => run([], 1, two, path.join(two, 'tools', 'brief.py')); let told = brief(); assert.match(told, /the owner's own style[\s\S]*questions: short[\s\S]*liked: real things in a warm light/); assert.ok(!/there is no house-style/.test(told));
    fs.rmSync(kept()); told = brief(); assert.match(told, /tone: says "house-style", but there is no house-style\.md/); assert.ok(!/own style/.test(told));
  });
});

describe('real things and a finished recording', { skip }, () => {
  const kit = path.join(skill, 'assets', 'starter', 'film'), at = (...parts) => path.join(film('reel'), ...parts), run = (code) => numbers(['-c', code], 0, film('reel'));
  const subs = '\ufeffWEBVTT\r\n\r\n1\r\n00:00:00.400 --> 00:00:03.900 align:left\r\n<c>This camera took</c>\r\na thousand pictures.\r\n\r\n00:00:03,600 --> 00:00:06,000\r\nNobody knows the names.\r\n\r\n2\r\n00:00:07.000 --> 00:00:09.500\r\nWrite them on the back.\r\n';
  before(() => { py([script('new_film.py'), 'reel', '--length', '10', '--lang', 'en', '--title', 'Names', '--size', '1920x1080']); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', "aevalsrc='.3*sin(1400*t)*gt(mod(t,1),.3)':s=48000:d=10", at('talk.wav'), '-f', 'lavfi', '-i', 'sine=f=220:r=48000:d=10', '-map', '1', at('tone.wav')]); fs.writeFileSync(at('talk.vtt'), subs); });

  test('a recording stays as it is: its seconds are the seconds of the film, its subtitles the text', () => {
    fs.writeFileSync(at('script', 'script.json'), JSON.stringify({ voice: { engine: 'gemini' }, read: { x: 'y' }, private: {}, scenes: [{ id: 'old', lines: [{ say: 'written before', show: '' }] }] }));
    py([at('tools', 'film.py'), 'recording', at('talk.wav'), at('talk.vtt'), 'hook=0', 'end=0:07']); const j = json(film('reel'), 'script', 'script.json');
    assert.deepEqual(j.scenes.map((s) => [s.id, s.lines.length]), [['hook', 2], ['end', 1]]); assert.deepEqual(j.scenes[0].lines[0], { say: 'This camera took a thousand pictures.', show: 'This camera took a thousand pictures.', at: 0.4, to: 3.6 }, 'the longer subtitle ends where the next one begins');
    assert.equal(j.voice.engine, 'recording'); assert.deepEqual(j.read, { x: 'y' }); assert.match(fs.readFileSync(at('script', 'script.before.json'), 'utf8'), /written before/);
    assert.deepEqual(fs.readFileSync(at('assets', 'voice', 'recording.wav')), fs.readFileSync(at('talk.wav')));
    j.scenes[0].lines[0].show = 'This camera took | *a thousand* | pictures.'; fs.writeFileSync(at('script', 'script.json'), JSON.stringify(j));
    numbers([at('tools', 'timeline.py')]); const t = json(film('reel'), 'build', 'timeline.json'), [hook, end] = t.scenes, w = hook.lines[0].words;
    assert.equal(t.duration, 10); assert.equal(hook.t0, 0); assert.equal(hook.t1, end.t0); assert.ok(Math.abs(end.t0 - 6.88) < 0.04, `${end.t0}`); assert.equal(end.t1, 10); assert.deepEqual([hook.lines[0].t0, hook.lines[1].t0, end.lines[0].t0], [0.4, 3.6, 7]);
    assert.equal(w.length, 3); assert.equal(w[0].t, 0.4); assert.ok(w[1].t > 1.5 && w[1].t < 2.2 && w[2].t > w[1].t && w[2].t < 3.6, JSON.stringify(w)); assert.equal(w[1].big, true);
    j.scenes[0].lines[0].hits = { 'a thousand': 2.75 }; fs.writeFileSync(at('script', 'script.json'), JSON.stringify(j)); numbers([at('tools', 'timeline.py')]); assert.deepEqual(json(film('reel'), 'build', 'timeline.json').scenes[0].lines[0].words.map((x) => x.t), [w[0].t, 2.75, w[2].t], 'the second of a word by hand');
  });

  test('what nobody shall read in a photo is blurred, the rest stays, and its licence goes along', (t) => {
    if (numbers(['-c', 'import importlib.util as u; print(bool(u.find_spec("cv2")))']).trim() !== 'True') return t.skip('no cv2 here');
    fs.mkdirSync(at('assets', 'bg'), { recursive: true }); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=800x600,noise=alls=80', '-frames:v', '1', at('assets', 'bg', 'shop.jpg')]); fs.writeFileSync(at('assets', 'credits.json'), JSON.stringify({ 'assets/bg/shop.jpg': { title: 'Shop', licence: 'CC BY 3.0', name: true } }));
    const blur = (...x) => [at('tools', 'treat.py'), '--blur', at('assets', 'bg', 'shop.jpg'), ...x]; assert.match(numbers(blur('0.5,0.1,0.4,0.3'), 1), /four numbers between 0 and 1/); assert.doesNotMatch(numbers(blur('0.5,0.1,0.8,0.4')), /No licence/);
    const [inside, outside] = JSON.parse(run(`import json, numpy as np; from PIL import Image; a, b = (np.asarray(Image.open(f"assets/bg/shop{n}.jpg").convert("L"), float) for n in ("", "-soft")); rough = lambda x, y, z, w: float(np.abs(np.diff(x[y:y + 60, z:z + w])).mean()); print(json.dumps([rough(b, 100, 450, 140) / rough(a, 100, 450, 140), float(np.abs(a - b)[400:, :].mean())]))`)); assert.ok(inside < 0.35, `${inside}`); assert.ok(outside < 3, `${outside}`);
    assert.deepEqual(json(film('reel'), 'assets', 'credits.json')['assets/bg/shop-soft.jpg'].licence, 'CC BY 3.0'); fs.rmSync(at('assets', 'bg'), { recursive: true }); fs.rmSync(at('assets', 'credits.json'));
  });

  test('what cannot be a recording of this film is told', () => {
    const say = (...x) => py([at('tools', 'film.py'), 'recording', ...x], 1);
    assert.match(say(at('talk.wav'), at('talk.vtt')), /recording FILE SUBTITLES hook=0/); assert.match(say(at('no.wav'), at('talk.vtt'), 'hook=0'), /not there: .*no\.wav/); assert.match(say(at('tone.wav'), at('talk.vtt'), 'hook=0'), /tone\.wav is no speech: it is equally loud/);
    assert.match(say(at('talk.wav'), at('talk.vtt'), 'hook=1'), /the first one at 0/); assert.match(say(at('talk.wav'), at('talk.vtt'), 'hook=0', '../end=7'), /a simple name of its own/); assert.match(say(at('talk.wav'), at('talk.vtt'), 'hook=0', 'end=0:09.9'), /no subtitle in end/);
    assert.match(say(at('talk.wav'), at('talk.vtt'), 'hook=0', 'hook=7'), /a simple name of its own/); assert.match(say(at('talk.wav'), at('talk.vtt'), 'hook=0', 'end=abc'), /"abc" is no time/); fs.writeFileSync(at('latin.srt'), Buffer.from('1\n00:00:01,000 --> 00:00:02,000\ncaf\xe9\n', 'latin1')); assert.match(say(at('talk.wav'), at('latin.srt'), 'hook=0'), /not UTF-8/); fs.writeFileSync(at('empty.srt'), ''); assert.match(say(at('talk.wav'), at('empty.srt'), 'hook=0'), /no subtitle in it/);
    const j = json(film('reel'), 'script', 'script.json'), was = JSON.stringify(j); j.scenes[1].lines[0].at = 2; fs.writeFileSync(at('script', 'script.json'), JSON.stringify(j)); assert.match(numbers([at('tools', 'timeline.py')], 1), /after the line before it/);
    fs.writeFileSync(at('script', 'script.json'), was);
  });

  test('subtitles come in many forms, what was written by hand is never lost, and it is asked whose voice it is', () => {
    const odd = '1\n00:00:01,000 --> 00:00:02,000\n<i>Salt &amp; pepper</i>, 3 < 5\n2\n00:00:02,000 --> 00:00:03,000\n1976\n3\n0:00:05.5 --> 0:00:06\nThe end\n'; fs.writeFileSync(at('odd.srt'), Buffer.from('\ufeff' + odd, 'utf16le')); const f = at('script', 'script.json'), was = fs.readFileSync(f, 'utf8'), kept = fs.readFileSync(at('script', 'script.before.json'), 'utf8');
    py([at('tools', 'film.py'), 'recording', at('talk.wav'), at('odd.srt'), 'hook=0']); assert.deepEqual(json(film('reel'), 'script', 'script.json').scenes[0].lines.map((l) => [l.say, l.at, l.to]), [['Salt & pepper, 3 < 5', 1, 2], ['1976', 2, 3], ['The end', 5.5, 6]]);
    assert.equal(fs.readFileSync(at('script', 'script.before.json'), 'utf8'), kept); assert.ok(fs.existsSync(at('script', 'script.before-2.json'))); assert.match(py([at('tools', 'film.py'), 'brief'], 1, film('reel')), /the voice of this film is a recording that exists\. Whose is it\?/); fs.writeFileSync(f, was);
  });

  test('an effect stays under the voice while somebody speaks, and keeps its strength between the sentences', () => {
    const told = run(`import ast, pathlib, numpy as np
s = pathlib.Path('sound/make.py').read_text('utf-8'); f = next(n for n in ast.parse(s).body if getattr(n, 'name', '') == 'below'); exec(ast.get_source_segment(s, f))
SR = 48000; t = np.arange(SR * 6) / SR; v = np.vstack([.2 * np.sin(1400 * t) * (t < 3)] * 2); fx = np.vstack([.5 * np.sin(9000 * t) * ((t % 3 > 1) & (t % 3 < 1.5))] * 2); out = below(fx, v); db = lambda x, a, b: 20 * np.log10(np.sqrt((x[:, int(a * SR):int(b * SR)] ** 2).mean()) + 1e-9)
print(out.shape == fx.shape, round(db(out, 1.1, 1.4) - db(v, 1.1, 1.4)), round(db(out, 4.1, 4.4) - db(fx, 4.1, 4.4), 1))`).trim().split(' ');
    assert.equal(told[0], 'True'); assert.ok(Number(told[1]) <= -8 && Number(told[1]) >= -14, `${told[1]} dB against the voice`); assert.ok(Math.abs(Number(told[2])) < 0.5, `${told[2]} dB lost in the pause`);
  });

  test('a scanned thing is found by whole words, written into the film, and fetched into its own folder only', () => {
    const list = { chess_set: { name: 'Chess Set', tags: ['game'], authors: { A: 'All' }, dimensions: [550, 550, 110], thumbnail_url: 'https://cdn.polyhaven.com/x.png' }, treasure_chest: { name: 'Treasure Chest', tags: ['wood'], authors: { B: 'All' }, dimensions: [960, 520, 620] }, pocket_watch: { name: 'Pocket Watch', tags: ['time'], authors: { C: 'All' }, dimensions: [58, 16, 76] }, '../evil': { name: 'Watch', tags: [], authors: {} } };
    const find = (args, ok = 0) => { const r = spawnSync(python, ['-c', `import sys, json; sys.path.insert(0, 'tools'); import find; find.ask = lambda url, **q: json.loads(${JSON.stringify(JSON.stringify(list))}); find.get = lambda *a, **k: (_ for _ in ()).throw(OSError('no net')); sys.argv = ['find.py', *${JSON.stringify(args)}]; find.main()`], { cwd: film('reel'), encoding: 'utf8', env }); assert.equal(r.status, ok, r.stdout + r.stderr); return r.stdout + r.stderr; };
    const told = find(['chess', '--thing']); assert.match(told, /1 chess_set .*CC0, 55x55x11 cm/); assert.ok(!/treasure/.test(told)); assert.match(find(['watches', '--thing']), /1 pocket_watch/); assert.ok(!/evil/.test(find(['watches', '--thing']))); assert.match(find(['tooth', '--thing'], 1), /no such thing/);
    find(['watches', '--thing', '--take', '1']); assert.deepEqual(json(film('reel'), 'film.json').models, ['pocket_watch']); find(['watches', '--thing', '--take', '9'], 1);
    const fetched = (include) => spawnSync(withNumbers(), ['-c', `import sys, json; sys.path.insert(0, 'tools'); import fetch
fetch.get = lambda u, *a: json.dumps({'gltf': {'2k': {'gltf': {'url': 'https://dl.polyhaven.org/a.gltf', 'include': {${include}: {'url': 'https://dl.polyhaven.org/b'}}}}}, 'name': 'W', 'authors': {'C': 'All'}}).encode()
print(fetch.thing('pocket_watch'))`], { cwd: film('reel'), encoding: 'utf8', env });
    const bad = fetched("'../../../tools/film.py'"); assert.equal(bad.status, 1); assert.match(bad.stderr, /a file outside of its folder/); assert.ok(fs.readFileSync(at('tools', 'film.py'), 'utf8').length > 5000, 'nothing was written over'); assert.ok(!fs.existsSync(at('assets', 'models', 'pocket_watch', 'pocket_watch.gltf')));
    const good = fetched("'textures/a.jpg'"); assert.equal(good.status, 0, good.stderr); assert.match(good.stdout, /assets\/models\/pocket_watch\/\*.*CC0/); for (const f of ['pocket_watch.gltf', 'textures/a.jpg']) assert.ok(fs.existsSync(at('assets', 'models', 'pocket_watch', f)), f);
  });

  test('shots hang on the spoken words and leave no hole', () => {
    const code = fs.readFileSync(path.join(kit, 'real.js'), 'utf8'), play = new Function('lerp', 'full', `${code.slice(code.indexOf('export function play(S)')).replace('export ', '')}; return play;`)((a, b, k) => a + (b - a) * k, (name, o) => ({ name, ...o }));
    const shots = [], S = { id: 'hook', t0: 0, t1: 12, lines: [{ t1: 4, words: [{ text: 'one year', t: 1 }, { text: 'one bill', t: 3 }] }, { t1: 10, words: [{ text: 'and one door', t: 6 }] }], shot: (a, b, o) => shots.push([a, b, o]) }, { $, shot, reel } = play(S);
    assert.equal($('one bill'), 3); assert.equal($('one'), 1); assert.equal($('one', 0, 2), 3); assert.equal($('bill', 0.5), 3 + 3 / 7 + 0.5); assert.throws(() => $('two years'), /hook: "two years" is not in the words of this scene/); assert.throws(() => $('one', 0, 9), /9 times/);
    shot('one bill', null, {}, null); reel('and one', 'market', {}, null); shot(null, null, {}, null); assert.deepEqual(shots.map(([a, b]) => [a, b].map((x) => Math.round(x * 100) / 100)), [[0, 2.84], [2.84, 5.84], [5.84, 12]]); assert.equal(shots[1][2].name, 'market');
    assert.throws(() => shot('one year', null, {}, null), /would last/, 'a shot that ends before it begins');
  });

  test('twelve styles: each has a picture, a scene, texts in two languages, a recipe and a look of the brief, and what styles.js gives is explained', () => {
    const S = json(at('styles', 'styles.json')), guide = fs.readFileSync(path.join(skill, 'references', 'styles.md'), 'utf8'), brief = fs.readFileSync(at('tools', 'brief.py'), 'utf8'), code = fs.readFileSync(path.join(kit, 'styles.js'), 'utf8'); assert.equal(Object.keys(S).length, 12);
    for (const [n, s] of Object.entries(S)) {
      const jpg = fs.readFileSync(at('styles', `${n}.jpg`)); assert.ok(jpg.length > 8000 && jpg.length < 90_000 && jpg[0] === 0xff, `${n}.jpg ${jpg.length}`); const scene = fs.readFileSync(at('styles', `${n}.js`), 'utf8'); assert.match(scene, /export default S =>/, n);
      for (const [, names, file] of scene.matchAll(/import \{([^}]*)\} from '\.\.\/(\w+)\.js'/g)) { const has = fs.readFileSync(path.join(kit, `${file}.js`), 'utf8'); for (const x of names.split(',')) assert.ok(new RegExp(`export [^\\n]*\\b${x.trim()}\\b`).test(has), `${n}.js wants ${x} of ${file}.js`); }
      for (const l of ['en', 'my']) assert.ok(s[l].name && s[l].line, `${n} ${l}`); assert.ok(brief.includes(`"${s.look}": "`), s.look); assert.equal([...guide.matchAll(new RegExp(`^\\| \`${n}\` \\|`, 'gm'))].length, 2, `${n} in styles.md`); if (s.treat) assert.ok(guide.includes(`treat NAME ${s.treat}`), s.treat);
      assert.match(Object.values(s.font.get)[0], /^https:\/\/raw\.githubusercontent\.com\/google\/fonts\/main\/ofl\//, `${n}: a free font`);
    }
    for (const [, n] of code.matchAll(/export (?:function|const) (\w+)/g)) assert.ok(new RegExp(`\\b${n}\\b`).test(guide), `styles.md does not name ${n}`);
  });

  test('a style writes its font and colours into the film, keeps the letters of another script, and films that all look the same are told', () => {
    const make = (n, ...more) => { py([script('new_film.py'), `row/${n}`, '--length', '30', ...more]); return film(`row/${n}`); }, one = make('one', '--title', 'One', '--style', 'paper'), two = make('two', '--title', 'ပျား', '--lang', 'my', '--style', 'paper');
    const a = json(one, 'film.json'), b = json(two, 'film.json'); assert.deepEqual(a.font.files, { '200 800': 'assets/fonts/BricolageGrotesque.ttf' }); assert.match(Object.values(b.font.files)[0], /NotoSansMyanmar/); assert.deepEqual(b.font.latin, a.font.files); assert.equal(Object.keys(b.font.get).length, 2); assert.equal(a.colors.accent, '#e8703a');
    assert.deepEqual([json(one, 'script', 'brief.json').look.is, json(one, 'script', 'brief.json').look.style], ['real things', 'paper']); assert.match(py(['tools/film.py', 'style', 'bold', 'font'], 0, one), /bold: the words fill the screen/); const c = json(one, 'film.json'); assert.equal(c.colors.accent, '#e8703a'); assert.match(Object.values(c.font.files)[0], /ArchivoBlack/);
    assert.match(py(['tools/film.py', 'style'], 0, one), /plan +Blueprint: white lines/); assert.match(py(['tools/film.py', 'style', 'clay'], 1, one), /clay: one of night, day/); assert.match(py([script('new_film.py'), 'row/no', '--length', '30', '--style', 'clay'], 1), /--style: one of night/);
    py(['tools/film.py', 'style', 'paper'], 0, one); assert.equal(py(['-c', `import sys; sys.path.insert(0, 'tools'); import brief as B; print(B.again(B.load()))`], 0, two).trim(), "['one']"); py(['tools/film.py', 'style', 'ink'], 0, one); assert.equal(py(['-c', `import sys; sys.path.insert(0, 'tools'); import brief as B; print(B.again(B.load()))`], 0, two).trim(), '[]');
  });

  test('everything of the kit is explained, and the example uses only what is there', () => {
    const code = fs.readFileSync(path.join(kit, 'real.js'), 'utf8'), names = [...code.matchAll(/export (?:async )?(?:function|const) (\w+)|, ([A-Z]{3,}) = finish/g)].map((m) => m[1] || m[2]), guide = fs.readFileSync(path.join(skill, 'references', 'film-kit.md'), 'utf8'), text = guide.slice(guide.indexOf('## Real things'), guide.indexOf('## Light, rays'));
    assert.ok(names.length >= 22, names.join()); for (const n of names.filter((n) => !['NIGHT', 'SOFT', 'EDGE'].includes(n))) assert.ok(new RegExp(`\\b${n}\\b`).test(text), `film-kit.md, Real things, does not name ${n}`);
    const example = fs.readFileSync(at('example', 'real_things.js'), 'utf8'); for (const n of example.match(/import \{([^}]*)\} from '\.\/real\.js'/)[1].split(',')) assert.ok(names.includes(n.trim()), n); assert.ok(fs.existsSync(at('film', 'real.js')) && !fs.existsSync(at('film', 'real_things.js')));
    const mix = fs.readFileSync(path.join(skill, 'assets', 'starter', 'sound', 'make.py'), 'utf8'), sound = fs.readFileSync(path.join(skill, 'references', 'sound.md'), 'utf8').match(/Real things, quiet: `([^`]*)`/)[1].split(' '); for (const n of [...sound, ...[...example.matchAll(/K\.sfx\([^']*(?:'[^']*'[^']*?)?, '(\w+)'/g)].map((m) => m[1])]) assert.ok(mix.includes(`"${n}"`), `no sound ${n}`);
  });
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
    for (const wanted of [/WRONG.*6\.5/s, /WRONG[^\n]*black[^\n]*8\.0/i, /WRONG[^\n]*loud/i, /WRONG no tone that sounds all the time: 30\d Hz/, /location/]) assert.match(told, wanted);
  });

  test('a tone that hurts is told, a soft chord under a voice is not', () => {
    const heard = numbers(['-c', `import sys, numpy as np; sys.path.insert(0, ${JSON.stringify(path.dirname(script('video_check.py')))}); import video_check as v; t = np.arange(16000 * 20) / 16000; w = np.random.default_rng(1).normal(size=len(t)); box = np.ones(40) / 40; voice = 3 * np.convolve(np.convolve(w, box, 'same'), box, 'same') * (1 + np.sin(2 * np.pi * 3 * t)) + w * .003; print([len(v.tones(voice + hum * np.sin(2 * np.pi * 3000 * t), 16000)) for hum in (0, .003, .009, .06)])`]);
    assert.match(heard, /\[0, 0, 1, 1\]/);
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
