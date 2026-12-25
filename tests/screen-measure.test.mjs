// Tests for screen-measure.mjs. Each screen is drawn here with known sizes and photographed; the script has to find them again.
// All of this needs a browser and is skipped on a machine that has none.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { findBrowser, launch } from '../skills/ui-ux-audit/scripts/lib/browser.mjs';
import { contrast, parseColor } from '../skills/ui-ux-audit/scripts/lib/color.mjs';

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../skills/ui-ux-audit/scripts/screen-measure.mjs');
// Spaces and other scripts in a path are normal on the machines of the people who use this.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'screen measure ပုံ '));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));
const skip = (() => { try { return findBrowser() ? false : 'no browser'; } catch { return 'no browser'; } })();

/** What the script prints: the results, or with an expected problem the message. */
async function run(args, expected = 0) {
  const { code, stdout, stderr } = await new Promise((resolve) => {
    execFile(process.execPath, [script, ...args], { cwd: tmp, encoding: 'utf8', timeout: 120_000 }, (error, out, err) => resolve({ code: error ? error.code : 0, stdout: out, stderr: err }));
  });
  assert.equal(code, expected, `${args.join(' ')}\n${stdout}\n${stderr}`);
  assert.ok(!/\n\s+at .+:\d+:\d+/.test(stderr), `an expected problem must not print a stack trace\n${stderr}`);
  return expected ? stderr : stdout;
}
const json = async (...args) => JSON.parse(await run([...args, '--json']));
const read = (name) => fs.readFileSync(path.join(tmp, name), 'utf8');

// ---------------------------------------------------------------------------------------------- the screens

/** A part at left, top, width, height. Its place is the truth when it has a name. */
const at = ([x, y, w, h], css, name = '') => `<div${name && ` data-part="${name}"`} style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css}"></div>`;
const words = (x, y, size, text, css = '') => `<span style="left:${x}px;top:${y}px;font-size:${size}px;${css}">${text}</span>`;
const fill = (color, radius = 999) => `background:${color};border-radius:${radius}px;`;
const toggle = ([x, y, w, h], [knob, thick], on) => at([x, y, w, h], fill(on ? '#34C759' : '#C4C4C6'), 'switch') + at([on ? x + w - knob - 2 : x + 2, y + (h - thick) / 2, knob, thick], fill('#FFF'));
const tabs = ([x, y, w], color = '#111') =>
  ['Trips', 'Stops', 'Me'].map((name, n) => at([x + (w * (n + 0.5)) / 3 - 11, y, 22, 22], fill(color, 6)) + words(x + (w * (n + 0.5)) / 3 - 30, y + 25, 10, name, `width:60px;text-align:center;color:${color}`)).join('');

/** An iPhone of today with a floating bar, two round buttons and a group of rows. `own` moves its sizes away from the system. */
function iphone(own = {}) {
  const o = { bar: 62, side: 21, button: 44, corner: 26, toggle: [63, 28], knob: [37, 24], ...own };
  const [top, wide] = [874 - o.side - o.bar, 402 - 2 * o.side - 8 - o.bar];
  const glass = `${fill('#FFF')}box-shadow:0 4px 16px #0001;`;
  return [
    words(56, 22, 17, '9:41', 'font-weight:600'), words(170, 72, 17, 'Settings', 'font-weight:600'),
    at([16, 62, o.button, o.button], glass, 'back'), at([386 - o.button, 62, o.button, o.button], glass, 'share'),
    at([16, 130, 370, 208], fill('#FFF', o.corner), 'group'),
    ...['Remind me', 'Tell me about delays', 'Offers', 'Language'].flatMap((name, n) => [words(32, 145 + n * 52, 17, name), n ? at([32, 130 + n * 52, 338, 1 / 3], 'background:#C6C6C8') : '']),
    ...[0, 1].map((n) => toggle([370 - o.toggle[0], 130 + n * 52 + (52 - o.toggle[1]) / 2, ...o.toggle], o.knob, n === 0)),
    at([o.side, top, wide, o.bar], glass, 'bar'), at([o.side + 4, top + 4, wide / 3 - 4, o.bar - 8], fill('#E3E3E8'), 'selected'),
    tabs([o.side, top + 10, wide]), at([402 - o.side - o.bar, top, o.bar, o.bar], glass, 'search'),
  ].join('');
}

/** The same settings as they looked before iOS 26. */
const older = [
  at([0, 0, 390, 91], 'background:#F9F9F9'), at([0, 91, 390, 1 / 3], 'background:#B4B4B8'), words(160, 58, 17, 'Settings', 'font-weight:600'),
  at([16, 126, 358, 132], fill('#FFF', 10), 'group'),
  ...['Remind me', 'Offers', 'Language'].flatMap((name, n) => [words(36, 137 + n * 44, 17, name), n ? at([36, 126 + n * 44, 338, 1 / 3], 'background:#C6C6C8') : '', toggle([307, 132.5 + n * 44, 51, 31], [27, 27], n < 2)]),
  words(36, 290, 17, 'Restore the default settings', 'color:#007AFF;font-weight:600'),
  at([0, 761, 390, 83], 'background:#F9F9F9;border-top:.34px solid #B4B4B8', 'bar'), tabs([0, 769, 390], '#8A8A8E'),
].join('');

/** An Android phone that is 360 dp wide. At the lower edge stand the handle of the system, its three buttons on black, or nothing. */
const android = (below, bar = below === 'keys' ? 688 : 712) => [
  words(16, 44, 22, 'Stops'), words(16, 116, 16, 'Remind me'), words(16, 188, 16, 'Offers'),
  at([292, 112, 52, 32], fill('#6750A4'), 'switch'), at([316, 116, 24, 24], fill('#FFF')), at([292, 184, 52, 32], fill('#625B71'), 'switch'), at([300, 192, 16, 16], fill('#FFF')),
  at([288, bar - 72, 56, 56], `${fill('#EADDFF', 16)}box-shadow:0 2px 6px #0003`, 'button'), at([304, bar - 56, 24, 24], fill('#21005D', 4)),
  at([0, bar, 360, 800 - bar], 'background:#F3EDF7', 'bar'), at([32, bar + 6, 56, 32], fill('#E8DEF8'), 'pill'), tabs([0, bar + 11, 360]),
  below === 'handle' ? at([126, 786, 108, 4], fill('#1D1B20')) : '',
  below === 'keys' ? at([0, 752, 360, 48], 'background:#000') + [0, 1, 2].map((n) => at([68 + n * 104, 768, 16, 16], fill('#FFF', n * 4))).join('') : '',
].join('');

/** Two parts from before iOS 26 that are still copied by hand: the alert, and the choices with Cancel in a block of its own. */
const hair = 'background:#C6C6C8';
const alert = (width, top) => {
  const left = (width - 270) / 2;
  return [
    at([left, top, 270, 146], fill('#FFF', 14)), at([left, top + 102, 270, 1 / 3], hair), at([width / 2, top + 102, 1 / 3, 44], hair),
    words(left + 60, top + 20, 17, 'Give back this hour?', 'font-weight:600'), words(left + 52, top + 50, 13, 'The visit goes back on your card.'),
    words(left + 45, top + 113, 17, 'Keep it'), words(left + 172, top + 113, 17, 'Give back'),
  ].join('');
};
const choices = (width, end) => [
  at([8, end - 236, width - 16, 171], fill('#FFF', 14)), ...[1, 2].map((n) => at([8, end - 236 + n * 57, width - 16, 1 / 3], hair)),
  ...['Change the time', 'Invite a friend', 'Give back'].map((name, n) => words(width / 2 - 60, end - 218 + n * 57, 20, name)),
  at([8, end - 57, width - 16, 57], fill('#FFF', 14)), words(width / 2 - 30, end - 40, 20, 'Cancel', 'font-weight:600'),
].join('');

/** A page with one wide button at the lower edge, `free` from it, and the line of the system. */
const order = (width, height, free, line) => [
  words(16, 80, 34, 'Your order'), at([16, height - free - 50, width - 32, 50], fill('#7B3F61')), words(width / 2 - 50, height - free - 36, 17, 'Pay 24.00', 'color:#FFF;font-weight:600'),
  at([(width - line) / 2, height - 13, line, 5], fill(free < 34 ? '#FFF' : '#111')),
].join('');

const web = [
  at([0, 0, 1200, 64], 'background:#FFF;border-bottom:1px solid #DDD'), words(40, 20, 20, 'Tickets'),
  ...['One way', 'Return', 'Group'].flatMap((name, n) => [at([40 + n * 380, 120, 360, 220], 'background:#FFF;border:1px solid #D0D0D7;border-radius:12px'), words(64 + n * 380, 148, 18, name)]),
  at([40, 380, 150, 48], fill('#0B57D0', 8), 'button'), words(78, 392, 16, 'Buy now', 'color:#FFF'),
  at([40, 460, 1120, 194], 'background:#FFF;border:1px solid #D0D0D7;border-radius:8px', 'table'),
  ...[0, 1, 2, 3].flatMap((n) => [words(56, 474 + n * 48, 14, `Order ${n + 1}`), n ? at([41, 460 + n * 48, 1118, 1], 'background:#D0D0D7') : '']),
].join('');

const pairs = [['#6E6E73', '#FFFFFF'], ['#FFFFFF', '#0088FF'], ['#FFFFFF', '#CC2827'], ['#9A6700', '#FFF8C5']];
const colors = pairs.map(([ink, ground], n) => at([16, 60 + n * 64, 370, 56], `background:${ground}`) + words(32, 76 + n * 64, 15, 'Buy a ticket now', `color:${ink}`)).join('');
const mosaic = Array.from({ length: 9 }, (_, n) => at([(n % 3) * 134.667, 140 + Math.floor(n / 3) * 134.667, 132.667, 132.667], `background:hsl(${n * 40} 30% ${40 + (n % 4) * 9}%)`)).join('');
const photo = at([0, 0, 402, 874], 'background:conic-gradient(at 30% 80%,#2b4,#a62,#28c,#d9a,#352,#2b4)') + tabs([21, 801, 360]);
const screens = {
  now: [402, 874, 3, '#F2F2F7', iphone()],
  copy: [402, 874, 3, '#F2F2F7', iphone({ bar: 58, side: 16, button: 40, corner: 20, toggle: [58, 30], knob: [26, 26] })],
  framed: [500, 940, 3, '#DDD', `<main style="left:50px;top:30px;width:402px;height:874px;overflow:hidden;border-radius:55px;background:#F2F2F7">${iphone()}</main>`],
  before: [390, 844, 3, '#F2F2F7', older],
  'android 360': [360, 800, 3, '#FEF7FF', android('handle')],
  keys: [360, 800, 3, '#FEF7FF', android('keys')],
  'no handle': [360, 800, 3, '#FEF7FF', android()],
  guess: [360, 800, 3, '#FEF7FF', words(16, 44, 22, 'Stops')],
  alert: [402, 874, 3, '#999', words(16, 120, 34, 'Bookings') + alert(402, 364)],
  choices: [402, 874, 3, '#999', words(16, 120, 34, 'Bookings') + choices(402, 840)],
  floating: [402, 874, 3, '#F2F2F7', iphone() + at([330, 719, 56, 56], fill('#EADDFF', 16)) + at([346, 735, 24, 24], fill('#21005D', 4))],
  'android copy': [360, 800, 3, '#999', words(16, 44, 22, 'Stops') + alert(360, 260) + choices(360, 776) + at([126, 786, 108, 4], fill('#1D1B20'))],
  low: [402, 874, 3, '#F2F2F7', order(402, 874, 8, 144)],
  free: [402, 874, 3, '#F2F2F7', order(402, 874, 42, 144)],
  'android low': [360, 800, 3, '#FEF7FF', order(360, 800, 8, 108)],
  'android free': [360, 800, 3, '#FEF7FF', order(360, 800, 40, 108)],
  web: [1200, 700, 1, '#F6F6F8', web],
  'it\'s ပုံ': [402, 874, 3, '#FFF', colors],
  photo: [402, 874, 3, '#FFF', photo],
  plain: [402, 874, 3, '#FFF', words(20, 80, 34, 'Trips') + mosaic + tabs([21, 801, 360])],
  cut: [250, 180, 2, '#FFF', words(20, 20, 17, 'Trips')],
};
const truth = {};

describe('screen-measure.mjs', { concurrency: 4, skip }, () => {
  before(async () => {
    const browser = await launch();
    try {
      for (const [name, [width, height, scale, ground, body]] of Object.entries(screens)) {
        const page = await browser.newPage({ width, height, scale });
        fs.writeFileSync(path.join(tmp, 'screen.html'), `<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;background:${ground};font-family:sans-serif;color:#111}div,span,main{position:absolute;white-space:nowrap}</style>${body}`);
        await page.goto(path.join(tmp, 'screen.html'));
        await page.screenshot({ path: path.join(tmp, `${name}.png`) });
        if (body === colors) await page.screenshot({ path: path.join(tmp, 'chat.jpg'), quality: 60 });
        truth[name] = await page.evaluate(() => [...document.querySelectorAll('[data-part]')].map((el) => { const r = el.getBoundingClientRect(); return { part: el.dataset.part, x: r.x, y: r.y, width: r.width, height: r.height }; }));
        await page.close();
      }
    } finally {
      await browser.close();
    }
    fs.writeFileSync(path.join(tmp, 'broken.png'), 'no picture');
  });

  /** Every drawn part is among the measured ones, each of its edges within half a point. */
  const same = (name, result) => {
    const edges = (o) => [o.x, o.y, o.x + o.width, o.y + o.height];
    const off = (a, b) => Math.max(...edges(a).map((v, n) => Math.abs(v - edges(b)[n])));
    assert.ok(truth[name].length, name);
    for (const part of truth[name]) {
      const best = result.parts.reduce((m, o) => (off(o, part) < off(m, part) ? o : m));
      assert.ok(off(best, part) <= 0.5, `${name}: ${JSON.stringify(part)}\nnearest: ${JSON.stringify(best)}`);
    }
  };
  const signs = (result) => Object.fromEntries(result.compared.map((o) => [o.part, o.sign]));

  test('an iPhone screen of today: every part within half a point, all signs for the system', async () => {
    const [result] = await json('now.png');
    same('now', result);
    assert.deepEqual([result.screen.width, result.screen.s, result.signs], [402, 3, { now: 8, before: 0, own: 0 }]);
    assert.deepEqual([result.rows[0].n, result.rows[0].heights, Math.round(result.rows[0].corner)], [4, [52], 26]);
  });

  test('a copy that is a few points off is measured as it is and called own', async () => {
    const [result] = await json('copy.png');
    same('copy', result);
    const own = { 'bar at the bottom': 'own', 'selected tab': 'own', 'buttons at the top': 'own', 'corner of a group of rows': 'own', switch: 'own' };
    assert.deepEqual(signs(result), { ...own, 'list row': 'now', 'lines between rows': 'now' });
  });

  test('the look before iOS 26 is named as such', async () => {
    const [result] = await json('before.png');
    same('before', result);
    assert.deepEqual(result.signs, { now: 0, before: 7, own: 0 }, JSON.stringify(result.compared, null, 1));
  });

  test('parts from before iOS 26 and from the other system are named, on both systems', async () => {
    const [asked, chosen, button, android] = await json('alert.png', 'choices.png', 'floating.png', 'android copy.png');
    assert.deepEqual([asked.signs, signs(asked)], [{ now: 0, before: 1, own: 0 }, { 'box in the middle': 'before' }]);
    assert.deepEqual([chosen.signs, signs(chosen)], [{ now: 0, before: 1, own: 0 }, { 'choices at the lower edge': 'before' }]);
    assert.deepEqual([button.signs, signs(button)['floating button']], [{ now: 8, before: 0, own: 1 }, 'own']);
    assert.deepEqual([android.screen.width, signs(android)], [360, { 'box in the middle': 'own', 'choices at the lower edge': 'own' }]);
  });

  test('a button under the line of the system is named, one with room for it and the bars of the system are not', async () => {
    const [low, free, now, ...rest] = await Promise.all([['low'], ['free'], ['now'], ['android low', '--density', '480'], ['android free', '--density', '480'], ['android 360']].map(([name, ...more]) => run([`${name}.png`, ...more, '--out', `lines ${name}`])));
    assert.match(low, /reaches 26 into the area of the home line \(34 high\)/);
    assert.match(rest[0], /reaches 16 into the area of the gesture line \(24 high\)/);
    for (const text of [free, now, rest[1], rest[2]]) assert.doesNotMatch(text, /into the area of/);
  });

  test('Android: handle, buttons or a part of the system give the scale, and without them the script says what it assumes', async () => {
    const results = await json('android 360.png', 'keys.png', 'no handle.png', 'guess.png');
    const guess = results.pop();
    for (const [n, [source, now]] of [[/handle/, 4], [/three buttons/, 4], [/selected tab/, 3]].entries()) {
      const result = results[n];
      same(['android 360', 'keys', 'no handle'][n], result);
      assert.match(result.screen.source, source);
      assert.deepEqual([result.screen.width, result.screen.assumed, result.signs], [360, false, { now, before: 0, own: 0 }], JSON.stringify(result.compared, null, 1));
    }
    assert.match(results[2].screen.notes[0], /rests on the selected tab/);
    assert.equal(guess.screen.assumed, true);
    assert.match(guess.screen.notes[0], /ASSUMED.+--density/);
  });

  test('a web page is measured in CSS px, thin borders included', async () => {
    const [result] = await json('web.png', '--platform', 'web', '--width', '1200');
    same('web', result);
    const [{ columns, width, height, gapX }, table] = result.rows;
    assert.deepEqual([columns, width, height, gapX], [3, 360, 220, 20]);
    assert.deepEqual([table.n, table.heights.map(Math.round), Math.round(table.corner)], [4, [48], 8]);
    assert.deepEqual([result.top.end, result.top.line.thick, result.compared], [63, 1, []]);
  });

  test('--crop takes the phone out of a mockup', async () => {
    const [result] = await json('framed.png', '--crop', '150,90,1206,2622');
    same('now', result);
    assert.equal(result.signs.own, 0);
  });

  test('what cannot be measured is said and not guessed', async () => {
    const [[uneven], [plain]] = await Promise.all([json('photo.png'), json('plain.png')]);
    for (const [result, kind] of [[uneven, 'unclear'], [plain, 'symbols']]) {
      assert.equal(result.bottom.kind, kind);
      assert.equal(result.bottom.height, undefined);
      assert.deepEqual(result.signs, { now: 0, before: 0, own: 0 });
    }
    // The first row of a grid is no lower edge of a bar, and a gap of 2 between pictures is no border.
    assert.deepEqual([plain.top.kind, plain.margins.left, plain.margins.right], ['none', 0, 0]);
    assert.deepEqual([plain.rows[0].what, plain.rows[0].columns, plain.rows[0].n, Math.round(plain.rows[0].width * 3)], ['grid', 3, 3, 398]);
    assert.match(await run(['cut.png'], 2), /--width/); // 500 × 360 px can be anything
    assert.match(await run(['cut.png', '--zoom', '0,0,1,1']), /scale is not known, so sizes are in px/);
  });

  test('--area gives the contrast of known colours, and for a lossy picture a range that holds it', async () => {
    const places = pairs.flatMap((_, n) => ['--area', `20,${64 + n * 64},360,48pt`]);
    const [[clean], [lossy]] = await Promise.all([json('it\'s ပုံ.png', ...places), json('chat.jpg', ...places)]);
    pairs.forEach(([ink, ground], n) => {
      const real = contrast(parseColor(ink), parseColor(ground));
      const [[a], [b]] = [clean, lossy].map((o) => o.places[n].text);
      assert.ok(Math.abs(a.ratio - real) < 0.05 && a.sure, `${ink} on ${ground} is ${real}: ${JSON.stringify(a)}`);
      const [from, to] = b.sure ? [b.ratio / 1.1, b.ratio * 1.1] : b.between;
      assert.ok(from <= real + 0.05 && to >= real - 0.05, `${ink} on ${ground} is ${real}: ${JSON.stringify(b)}`);
    });
  });

  test('--area on a switch measures the track and the knob, and reads no letters into them', async () => {
    const text = await run(['now.png', '--area', '300,136,76,40pt', '--out', 'switch']);
    assert.match(text, /A switch: 63 × 28 pt/);
    assert.match(text, /Track {3}#34C759: 2\.\d\d:1 against #FFFFFF around it\n {2}Knob {4}37 × 24 pt, #FFFFFF: 2\.\d\d:1 against the track/);
    assert.doesNotMatch(text, /Letters|Colours/);
  });

  test('several pictures: a broken one is named, the others get a table and two sheets each', async () => {
    fs.mkdirSync(path.join(tmp, 'two'));
    fs.copyFileSync(path.join(tmp, 'web.png'), path.join(tmp, 'two/plain.png'));
    const text = await run(['plain.png', 'broken.png', 'two/plain.png', '--platform', 'ios', '--width', '402', '--out', 'out ပုံ']);
    assert.match(text, /✖ broken\.png is not a PNG, JPG or WebP picture/);
    assert.match(text, /plain\.png: 1206 × 2622 px = 402 × 874 pt/);
    assert.ok(text.split('\n').length <= 60, text);
    assert.deepEqual(fs.readdirSync(path.join(tmp, 'out ပုံ')).sort(), ['plain-2-overview.jpg', 'plain-2-parts.jpg', 'plain-2.md', 'plain-overview.jpg', 'plain-parts.jpg', 'plain.md']);
    for (const name of ['plain-overview.jpg', 'plain-parts.jpg']) assert.equal(fs.readFileSync(path.join(tmp, 'out ပုံ', name)).readUInt16BE(0), 0xffd8, name);
    assert.match(read('out ပုံ/plain.md'), /!\[plain-overview\.jpg\]\(plain-overview\.jpg\)[\s\S]+\| Part \| Measured \| iOS 26 and later \| Before \| Says \|/);
  });

  test('wrong use gets one plain sentence', async () => {
    const wrong = [
      [['nowhere.png'], /There is no file/], [['broken.png'], /not a PNG, JPG or WebP/], [['.'], /is a folder/],
      [['now.png', '--platform', 'windows'], /ios, android or web/], [['now.png', '--width', '402', '--density', '420'], /not both/], [['now.png', '--width', 'wide'], /needs a number/],
      [['now.png', '--area', '1,2,3'], /four numbers/], [['now.png', '--zoom', '5000,0,10,10'], /outside/], [['now.png', '--out', 'now.png'], /no folder/],
      [['now.png', '--out', path.join(path.dirname(script), 'measure')], /skill's own folder/],
    ];
    for (const [args, says] of wrong) assert.match(await run(args, 2), says);
  });
});
