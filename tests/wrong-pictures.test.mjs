// A machine with too much to do hands out a wrong picture now and then, often an empty one. No file and no finding may come from it.
// Lines with ℹ in the result say what the real browser handed out on this machine.
// node --test tests/wrong-pictures.test.mjs
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

import { decodePng, sameLook } from '../skills/graphic-design/scripts/lib/image.mjs';
import { openScene } from '../skills/motion-design/scripts/lib/scene.mjs';
import { findBrowser, launch, showsNothing, takePicture } from '../skills/ui-ux-audit/scripts/lib/browser.mjs';
import { prepare, textContrast } from '../skills/ui-ux-audit/scripts/lib/measure.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wrong pictures '));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));

const real = (() => { try { return findBrowser(); } catch { return null; } })();
const skip = real ? false : 'no browser';
const busy = skip || (process.platform === 'win32' ? 'Windows starts no script as a browser' : false);
// A copy, because a file unpacked from an archive may have lost the right to be started.
const program = path.join(tmp, 'busy-chrome.mjs');
fs.copyFileSync(path.join(root, 'tests/busy-chrome.mjs'), program);
fs.chmodSync(program, 0o755);

const write = (name, text) => { fs.writeFileSync(path.join(tmp, name), text); return path.join(tmp, name); };
const page = (style, body) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Card</title><style>body{margin:0;background:#fff;color:#1a1a1a;font:40px/1.4 Arial,"Liberation Sans","DejaVu Sans"}${style}</style>${body}</html>`;

/** What `look` returns with a good browser and then with a busy one, whose wrong pictures are set by `env`. */
async function both(look, env) {
  const results = [];
  for (const given of [null, env]) {
    Object.assign(process.env, given ? { REAL_CHROME: real, ...given } : {});
    const browser = await launch({ browser: given ? program : real });
    try { results.push(await look(browser)); } finally {
      await browser.close();
      for (const name of ['REAL_CHROME', ...Object.keys(given ?? {})]) delete process.env[name];
    }
  }
  return results;
}

/** How a picture differs from the right one: `clearly` counts the pixels that anybody would see, for an edge may be a shade lighter the next time. */
function apart(right, other) {
  const [a, b] = [right, other].map((bytes) => decodePng(bytes));
  if (a.width !== b.width || a.height !== b.height || a.channels !== b.channels) return { clearly: Infinity, words: `${b.width}x${b.height} with ${b.channels} channels` };
  const off = { pixels: 0, clearly: 0, most: 0, at: [0, 0], left: a.width, top: a.height, right: 0, bottom: 0 };
  for (let y = 0; y < a.height; y += 1) for (let x = 0; x < a.width; x += 1) {
    let most = 0;
    for (let c = 0, i = (y * a.width + x) * a.channels; c < a.channels; c += 1) most = Math.max(most, Math.abs(a.data[i + c] - b.data[i + c]));
    if (!most) continue;
    if (most > off.most) Object.assign(off, { most, at: [x, y] });
    Object.assign(off, { pixels: off.pixels + 1, clearly: off.clearly + (most > 60), left: Math.min(off.left, x), top: Math.min(off.top, y), right: Math.max(off.right, x), bottom: y });
  }
  const colour = ({ width, channels, data }) => { const i = (off.at[1] * width + off.at[0]) * channels; return [...data.subarray(i, i + channels)].join(' '); };
  return { ...off, words: `${off.pixels} pixels differ by up to ${off.most} of 255, ${off.clearly} of them clearly, from ${off.left},${off.top} to ${off.right},${off.bottom}; at ${off.at} it is ${colour(b)} and not ${colour(a)}` };
}

/**
 * The right picture and the other one side by side in letters: the whole, # where there is ink, and then the 32 x 10 pixels around
 * the place where they differ most, each from 0 for black to f for white. A machine far away leaves nothing of them but its log.
 */
function drawn(right, other) {
  const pair = [right, other].map((bytes) => decodePng(bytes));
  const beside = (across, down, letter) => Array.from({ length: down }, (_, r) => pair.map((one) => Array.from({ length: across }, (__, c) => letter(one, c, r)).join('')).join('   '));
  const whole = beside(40, 14, ({ width, height, channels, data }, c, r) => {
    for (let y = Math.floor((r * height) / 14); y < ((r + 1) * height) / 14; y += 3) for (let x = Math.floor((c * width) / 40); x < ((c + 1) * width) / 40; x += 3) if (Math.abs(data[(y * width + x) * channels] - data[0]) > 60) return '#';
    return '.';
  });
  const { at } = apart(right, other);
  if (!at) return whole;
  return [...whole, '', ...beside(32, 10, ({ width, height, channels, data }, c, r) => {
    const [x, y] = [at[0] - 16 + c, at[1] - 5 + r];
    return x < 0 || y < 0 || x >= width || y >= height ? ' ' : (data[(y * width + x) * channels] >> 4).toString(16);
  })];
}

/** A PNG whose rows are all written in the same one of the five ways: as they are, or less what stands to the left, above, or both. */
function png(way, width, height, pixel) {
  const size = pixel(0, 0).length;
  const rows = Array.from({ length: height }, (_, y) => Buffer.from(Array.from({ length: width }, (__, x) => pixel(x, y)).flat()));
  const nearest = (a, b, c) => [a, b, c].toSorted((one, two) => Math.abs(a + b - c - one) - Math.abs(a + b - c - two))[0];
  const guess = [() => 0, (a) => a, (a, b) => b, (a, b) => (a + b) >> 1, nearest][way];
  const data = Buffer.concat(rows.map((row, y) => Buffer.from([way, ...row.map((value, i) => value - guess(row[i - size] ?? 0, rows[y - 1]?.[i] ?? 0, rows[y - 1]?.[i - size] ?? 0))])));
  const part = (name, body) => { const head = Buffer.alloc(8); head.writeUInt32BE(body.length); head.write(name, 4, 'latin1'); return [head, body, Buffer.alloc(4)]; };
  const about = Buffer.alloc(13);
  about.writeUInt32BE(width); about.writeUInt32BE(height, 4); about.set([8, size === 4 ? 6 : 2], 8);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), ...part('IHDR', about), ...part('IDAT', zlib.deflateSync(data)), ...part('IEND', Buffer.alloc(0))]);
}

test('a PNG of one colour is told from one with a single other pixel, however its rows are written', () => {
  const size = { width: 40, height: 30 };
  for (const colour of [[255, 255, 255], [29, 97, 71], [0, 0, 0, 0], [255, 255, 255, 255], [250, 7, 128, 200]]) {
    for (const way of [0, 1, 2, 3, 4]) {
      assert.equal(showsNothing(png(way, 40, 30, () => colour), size), true, `${colour}, way ${way}`);
      for (const [left, top] of [[0, 0], [39, 0], [17, 12], [0, 29], [39, 29]]) {
        const picture = png(way, 40, 30, (x, y) => (x === left && y === top ? colour.with(1, colour[1] ^ 1) : colour));
        assert.equal(showsNothing(picture, size), false, `${colour}, way ${way}, another pixel at ${left},${top}`);
      }
    }
  }
});

test('an empty picture is known in every kind and size, and a dot on an empty page is enough to be something', { skip }, async () => {
  const words = `<p>${'Words to read that go on for a while. '.repeat(12)}</p>`.repeat(40);
  const dot = '<i style="position:absolute;left:150px;top:90px;width:6px;height:6px;background:#1a1a1a"></i>';
  const browser = await launch();
  try {
    for (const [width, height, scale] of [[390, 844, 2], [1280, 800, 1], [320, 320, 1]]) {
      const view = await browser.newPage({ width, height, scale });
      for (const [style, body, empty] of [['', '', true], ['body{background:#1d6147}', '', true], ['body{background:none}', '', true], ['', dot, false], ['', words, false]]) {
        await view.goto(write('view.html', page(style, body)), { settle: 0 });
        for (const as of [{}, { rough: true }, { format: 'jpeg' }, { format: 'webp' }, { transparent: true }, { fullPage: true }, { clip: { x: 0, y: 0, width: 200, height: 120 }, rough: true }]) {
          if (body === dot && as.format) continue; // these only tell their weight
          const picture = await view.screenshot({ ...as, looks: 1 });
          assert.equal(picture.empty, empty, `${width}x${height} ${JSON.stringify(as)}, ${body.slice(0, 40) || style || 'white'}: ${picture.length} bytes`);
        }
      }
      await view.close();
    }
  } finally { await browser.close(); }
});

test('an empty picture is taken again, and believed when it stays empty', async () => {
  const size = { width: 390, height: 844, kind: 'jpeg' };
  const nothing = () => Buffer.alloc(2740);
  const line = () => Buffer.alloc(2900);
  const something = () => Buffer.alloc(40_000);
  assert.ok(showsNothing(nothing(), size) && showsNothing(line(), size) && !showsNothing(something(), size));
  for (const [given, looks, taken, right] of [
    [[something], undefined, 1, something], [[nothing, something], undefined, 2, something], [[nothing, nothing, something], undefined, 2, nothing],
    [[nothing, nothing, nothing, something], 4, 4, something], [[nothing, something], 1, 1, nothing],
    [[line, nothing], undefined, 2, line], [[nothing, line], undefined, 2, line], // never the emptier one
  ]) {
    let count = 0;
    const picture = await takePicture(async () => { count += 1; return given[count - 1](); }, { ...size, looks });
    assert.deepEqual([count, picture.length, picture.empty], [taken, right().length, right !== something]);
  }
});

test('a picture that goes out is believed when the next one shows it too', async () => {
  const size = { width: 390, height: 844, kind: 'jpeg' };
  const [nothing, half, whole, more] = [2740, 30_000, 40_000, 50_000].map((length) => Buffer.alloc(length));
  for (const [given, taken, right, sure, looks = 5] of [
    [[nothing, more, nothing, whole, nothing], 5, more, false], [[nothing, more, nothing, whole, nothing, whole], 6, whole, true, 8], // so it was on a Mac: five looks are too few
    [[whole, whole], 2, whole, true], [[half, whole, whole], 3, whole, true], [[more, whole, whole], 3, whole, true], // what came twice, even when another one weighs more
    [[nothing, whole, nothing, whole], 4, whole, true], [[whole, half, whole, half, whole], 5, whole, false], [[nothing, half, nothing, nothing, whole], 5, whole, false],
    [[nothing, nothing, nothing, nothing, nothing], 5, nothing, false],
  ]) {
    let count = 0;
    const picture = await takePicture(async () => { count += 1; return Buffer.from(given[count - 1]); }, { ...size, looks, twice: (one, next) => one.equals(next) });
    assert.deepEqual([count, picture.length, picture.sure, picture.empty], [taken, right.length, sure, right === nothing]);
  }
});

test('two pictures look the same when nobody can tell them apart', () => {
  const plain = png(1, 60, 40, (x) => (x < 30 ? [26, 26, 26] : [255, 255, 255]));
  const other = (pixel) => png(2, 60, 40, (x, y) => pixel(x, y) ?? (x < 30 ? [26, 26, 26] : [255, 255, 255]));
  assert.ok(sameLook(plain, other(() => null)), 'the same, and written in another way');
  assert.ok(sameLook(plain, other((x) => (x === 30 ? [254, 255, 255] : null))), 'an edge that is a shade darker');
  assert.ok(!sameLook(plain, other((x) => (x === 30 ? [140, 140, 140] : null))), 'an edge that is drawn in another way');
  assert.ok(!sameLook(plain, other((x, y) => (x === 50 && y === 20 ? [26, 26, 26] : null))), 'a dot');
  assert.ok(!sameLook(plain, png(1, 60, 41, () => [255, 255, 255])), 'another size');
  const jpeg = (length) => Buffer.concat([Buffer.from('ffd8ffe000104a464946000101000001', 'hex'), Buffer.alloc(40), Buffer.alloc(length)]);
  assert.ok(sameLook(jpeg(40_000), jpeg(40_100)) && !sameLook(jpeg(40_000), jpeg(30_000)), 'others tell their weight');
});

const card = page('body{width:1080px;height:1350px}h1{margin:0;padding:140px 90px 0;font-size:110px}p{margin:0;padding:60px 90px;font-size:52px}', '<h1>Open on Sunday</h1><p>12 Example Street</p>');

test('several browsers at once: whatever they hand out, the picture that is believed is the right one', { skip }, async (context) => {
  const file = write('many.html', card);
  const clip = { x: 0, y: 0, width: 1080, height: 1350 };
  const came = new Map(); // for each way and scale every picture, how often it came, and as which one of its page
  const note = (way, picture, turn) => {
    const list = came.get(way) ?? came.set(way, new Map()).get(way);
    const name = picture.toString('base64');
    const one = list.get(name) ?? list.set(name, { picture, times: 0, turns: new Set() }).get(name);
    one.times += 1;
    one.turns.add(turn);
    return picture;
  };
  const believed = [];
  const end = Date.now() + 25_000;
  await Promise.all(Array.from({ length: 4 }, async () => {
    const browser = await launch();
    try {
      while (Date.now() < end) {
        const view = await browser.newPage({ width: 1080, height: 1350 });
        await view.goto(file, { settle: 0 });
        let turn = 0;
        for (const scale of [1, 2, 1.5]) {
          await view.setView({ scale });
          const take = async () => note(`scale ${scale}`, await view.screenshot({ clip, looks: 1 }), turn += 1);
          believed.push({ scale, picture: await takePicture(take, { width: 1080 * scale, height: 1350 * scale, looks: 8, twice: sameLook }) });
          // The same as if the window did not show all of it: that is where the empty ones are thought to come from.
          const { data } = await view.call('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 }, captureBeyondViewport: true }, 60_000).catch(() => ({}));
          if (data) note(`scale ${scale}, beyond the window`, Object.assign(Buffer.from(data, 'base64'), { empty: showsNothing(Buffer.from(data, 'base64'), { width: 1080 * scale, height: 1350 * scale }) }), turn += 1);
        }
        await view.close();
      }
    } finally { await browser.close(); }
  }));
  const right = new Map();
  for (const [way, list] of [...came].sort(([a], [b]) => a.localeCompare(b))) {
    const [usual, ...rest] = [...list.values()].sort((a, b) => b.times - a.times);
    right.set(way, usual.picture);
    const others = rest.map((one) => ({ ...one, ...(one.picture.empty ? { clearly: Infinity, words: 'an empty one' } : apart(usual.picture, one.picture)) }));
    const alike = others.filter(({ clearly }) => !clearly);
    const wrong = others.filter(({ clearly }) => clearly);
    const shade = alike.length ? `, ${alike.reduce((sum, { times }) => sum + times, 0)} times one that nobody can tell from it (up to ${Math.max(...alike.map(({ pixels }) => pixels))} pixels, by up to ${Math.max(...alike.map(({ most }) => most))} of 255)` : '';
    context.diagnostic(`${way}: ${usual.times} times the same picture${shade}${wrong.length ? ', and:' : ', and no other'}`);
    for (const { picture, times, turns, words } of wrong.slice(0, 6)) {
      context.diagnostic(`  ${times} times, as number ${[...turns].join(' and ')} of its page: ${words}`);
      if (!picture.empty) for (const row of drawn(usual.picture, picture)) context.diagnostic(`    ${row}`);
    }
  }
  for (const { scale, picture } of believed) {
    const one = right.get(`scale ${scale}`);
    if (!picture.equals(one)) assert.equal(apart(one, picture).clearly, 0, `scale ${scale}: ${apart(one, picture).words}\n${drawn(one, picture).join('\n')}`);
  }
});

test('render.mjs hands over the right picture, whatever comes in between', { skip: busy }, async (context) => {
  write('card.html', card);
  const render = (out, env, ...more) => new Promise((resolve) => {
    execFile(process.execPath, [path.join(root, 'skills/graphic-design/scripts/render.mjs'), 'card.html', '--size', '1080x1350', '--review', '--out', out, ...more], { cwd: tmp, encoding: 'utf8', timeout: 200_000, env: { ...process.env, ...env } },
      (error, stdout, stderr) => resolve({ code: error ? error.code : 0, said: stdout + stderr }));
  });
  // Every second picture is empty, from the second or from the first on, or after three in a row. Every third one shows another
  // part of the page. Every one is empty for which Chrome has to make the page larger than the window.
  const odd = Array.from({ length: 50 }, (_, i) => 2 * i + 1);
  const wrong = { even: { WRONG: 'every:2' }, odd: { WRONG: odd.join() }, late: { WRONG: [2, ...odd].join(), WRONG_OF: 'exact' }, moved: { WRONG: 'every:3', WRONG_BY: '0,200' }, beyond: { WRONG: 'beyond' } };
  for (const [name, ...more] of [['card-1080x1350.png'], ['card-2160x2700.png', '--scale', '2']]) {
    const runs = await Promise.all([render('good', {}, ...more), ...Object.entries(wrong).map(([out, env]) => render(out, { CHROME_PATH: program, REAL_CHROME: real, ...env }, ...more))]);
    for (const { code, said } of runs) { assert.equal(code, 0, said); assert.doesNotMatch(said, /differently every time/); }
    const [good, ...others] = ['good', ...Object.keys(wrong)].map((out) => fs.readFileSync(path.join(tmp, out, name)));
    for (const [i, other] of others.entries()) {
      const { pixels, clearly, words } = apart(good, other);
      if (pixels) context.diagnostic(`${name} of ${Object.keys(wrong)[i]}: ${words}`);
      assert.equal(clearly, 0, `${name} of ${Object.keys(wrong)[i]}: ${words}\n${drawn(good, other).join('\n')}`);
    }
  }
});

test('a contrast that is too low in one picture only is not reported', { skip: busy }, async () => {
  const file = write('button.html', page('button{display:block;margin:40px;padding:20px 40px;border:0;background:#1d6147;color:#fff;font:inherit}section{margin:40px;height:160px;background:#e9eef5}.faint{color:#bbb}', `<button>Book a table</button>${'<section>Nothing to see</section>'.repeat(4)}<p class="faint">Too faint to read</p>`));
  const look = async (browser) => {
    const view = await browser.newPage({ width: 390, height: 844 });
    const lens = await browser.newPage({ width: 100, height: 100 });
    await view.goto(file, { settle: 0 });
    await prepare(view);
    return (await textContrast(view, lens)).map(({ text, need, contrast }) => [text, contrast.ratio < need, contrast.background]);
  };
  // An empty picture is taken again at once. One of another place looks like any other: then only what is low is looked at twice.
  for (const env of [{ WRONG: 'every:2' }, { WRONG: '1' }, { WRONG: '1', WRONG_BY: '0,300' }]) {
    const [good, other] = await both(look, env);
    assert.deepEqual(good.filter(([, low]) => low).map(([text]) => text), ['Too faint to read']);
    const count = env.WRONG_BY ? 2 : 3;
    assert.deepEqual(other.map((run) => run.slice(0, count)), good.map((run) => run.slice(0, count)), JSON.stringify(env));
  }
});

test('the frames of a film are the same', { skip: busy }, async () => {
  const file = write('film.html', page('h1{margin:60px;opacity:0;animation:come 1s linear both}@keyframes come{30%{opacity:0;transform:translateX(0)}to{opacity:1;transform:translateX(200px)}}', '<h1>Open on Sunday, and on every other day</h1>'));
  const look = async (browser) => {
    const scene = await openScene(browser, `file://${encodeURI(file)}`, { width: 640, height: 360 });
    const frames = [];
    for (let i = 0; i <= 10; i += 1) { await scene.to(i * 100, 6); frames.push(await scene.shot()); }
    return frames;
  };
  const [good, other] = await both(look, { WRONG: 'every:3' });
  assert.ok(good[0].empty && !good[10].empty, 'it begins with nothing and ends with words');
  assert.deepEqual(other.map((frame, i) => apart(good[i], frame).clearly), good.map(() => 0));
});
