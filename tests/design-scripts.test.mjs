// Scripts of the UI/UX skills. What needs a browser or ffmpeg is skipped on a machine that has none.
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { findBrowser, launch } from '../skills/ui-ux-audit/scripts/lib/browser.mjs';
import { contrast, parseColor } from '../skills/ui-ux-audit/scripts/lib/color.mjs';
import { readTranscript } from '../skills/ui-ux-audit/scripts/lib/media.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const audit = path.join(root, 'skills/ui-ux-audit');
const designer = path.join(root, 'skills/ui-ux-designer');
// Spaces and other scripts in a path are normal on the machines of the people who use this.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ux skills ပုံ '));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));

const has = (command, args) => spawnSync(command, args, { stdio: 'ignore' }).status === 0;
const needs = {
  browser: (() => { try { return findBrowser() ? false : 'no browser'; } catch { return 'no browser'; } })(),
  ffmpeg: has('ffmpeg', ['-version']) && has('ffprobe', ['-version']) ? false : 'no ffmpeg',
};

async function run(script, args, expected = 0) {
  const { code, stdout, stderr } = await new Promise((resolve) => {
    execFile(process.execPath, [script, ...args], { cwd: tmp, encoding: 'utf8', timeout: 120_000 }, (error, out, err) => resolve({ code: error ? error.code : 0, stdout: out, stderr: err }));
  });
  assert.equal(code, expected, `${path.basename(script)} ${args.join(' ')}\n${stdout}\n${stderr}`);
  assert.ok(!/\n\s+at .+:\d+:\d+/.test(stderr), `an expected problem must not print a stack trace\n${stderr}`);
  return stdout + stderr;
}
const write = (name, text) => { fs.mkdirSync(path.dirname(path.join(tmp, name)), { recursive: true }); fs.writeFileSync(path.join(tmp, name), text); return name; };
const read = (name) => fs.readFileSync(path.join(tmp, name), 'utf8');

describe('scripts of the UI/UX skills', { concurrency: 4 }, () => {
  test('every script of the UI/UX skills explains itself and refuses an unknown option', async () => {
    for (const script of [audit, designer].flatMap((skill) => fs.readdirSync(path.join(skill, 'scripts')).filter((name) => name.endsWith('.mjs')).map((name) => path.join(skill, 'scripts', name)))) {
      assert.match(await run(script, ['--help']), /node |Usage/, script);
      await run(script, ['--no-such-option'], 2);
    }
  });

  test('contrast.mjs measures and answers with its exit code', async () => {
    assert.equal(contrast(parseColor('#777777'), parseColor('#ffffff')).toFixed(2), '4.48');
    await run(path.join(audit, 'scripts/contrast.mjs'), ['#6b7280', '#ffffff']);
    await run(path.join(audit, 'scripts/contrast.mjs'), ['#777777', '#ffffff'], 1); // 4.48 is not 4.5
    await run(path.join(audit, 'scripts/contrast.mjs'), ['no-colour', '#ffffff'], 2);
  });

  test('tokens.mjs makes readable palettes from difficult brand colours and builds every format', async () => {
    const tokens = path.join(designer, 'scripts/tokens.mjs');
    for (const accent of ['#facc15', '#0f766e', '#000000']) {
      await run(tokens, ['new', '--accent', accent, '--script', 'my', '--out', 'tok/tokens.json', '--force']);
      assert.match(await run(tokens, ['check', 'tok/tokens.json']), /dark: \d+ of \d+ pairs pass/);
    }
    await run(tokens, ['new', '--accent', '#0f766e', '--out', 'tok/tokens.json'], 2); // never overwrites
    await run(tokens, ['build', 'tok/tokens.json', '--css', 'tok/tokens.css', '--tailwind', 'tok/theme.css', '--rn', 'tok/theme.ts', '--figma', 'tok/figma']);
    assert.match(read('tok/tokens.css'), /--color-accent:/);
    assert.match(read('tok/theme.css'), /@theme/);
    assert.doesNotMatch(read('tok/theme.ts'), /oklch|light-dark/); // React Native cannot read them
    await run(tokens, ['set', 'tok/tokens.json', 'color.light.text=#bbbbbb'], 1); // sets it, and says at once that it cannot be read
    await run(tokens, ['check', 'tok/tokens.json'], 1);
  });

  test('report.mjs --check accepts the example and names what a finding lacks', async () => {
    const report = path.join(audit, 'scripts/report.mjs');
    const findings = JSON.parse(fs.readFileSync(path.join(audit, 'assets/findings.example.json'), 'utf8'));
    findings.findings[0].evidence = [];
    write('audit/findings.json', JSON.stringify(findings));
    await run(report, ['audit/findings.json', '--check']);
    delete findings.findings[0].accept;
    write('audit/bad.json', JSON.stringify(findings));
    assert.match(await run(report, ['audit/bad.json', '--check'], 1), /accept/);
  });

  test('app-tree-audit.mjs finds small and nameless controls in an Android tree', async () => {
    const node = (cls, bounds, rest = '') => `<node text="" class="android.widget.${cls}" content-desc="" clickable="true" enabled="true" bounds="${bounds}" ${rest}/>`;
    write('home.xml', `<hierarchy rotation="0"><node text="" class="android.widget.FrameLayout" clickable="false" bounds="[0,0][1080,2400]">${node('ImageButton', '[960,150][1023,213]')}${node('EditText', '[48,300][1032,436]')}</node></hierarchy>`);
    const out = await run(path.join(audit, 'scripts/app-tree-audit.mjs'), ['home.xml', '--density', '420']);
    assert.match(out, /24 ?[x×] ?24/);
    await run(path.join(audit, 'scripts/app-tree-audit.mjs'), ['missing.xml', '--density', '420'], 2);
  });

  test('readTranscript reads srt and vtt with their times', async () => {
    const srt = readTranscript(path.join(tmp, write('a.srt', '1\r\n00:00:01,500 --> 00:00:03,000\r\nဒီခလုတ်\r\nဘာလဲ\r\n\r\n2\r\n00:01:00,000 --> 00:01:02,000\r\nOK\r\n')));
    assert.deepEqual([srt.length, srt[0].start, srt[1].start], [2, 1.5, 60]);
    assert.match(srt[0].text, /ဒီခလုတ်/);
    const vtt = readTranscript(path.join(tmp, write('a.vtt', 'WEBVTT\n\n00:01.000 --> 00:02.000 line:0\n<v Ann>Hello</v>\n')));
    assert.deepEqual([vtt.length, vtt[0].start, vtt[0].text], [1, 1, 'Hello']);
  });

  test('page-audit.mjs reports planted faults and stays silent on a clean page', { skip: needs.browser }, async () => {
    const page = (body, style = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Orders</title><style>body{margin:16px;font:16px/1.5 sans-serif;color:#222;background:#fff}${style}</style></head><body><main><h1>Orders</h1>${body}</main></body></html>`;
    const line = (height) => `<p style="font-size:24px;line-height:${height};overflow:hidden">Shipping by Friday</p>`;
    write('good.html', page(`<p>Two orders are on their way.</p>${line(1.3)}<p><button style="min-height:48px;padding:0 24px">Show both</button></p>`));
    write('bad.html', page(`<p style="color:#aaa">Two orders are on their way.</p>${line(0.6)}<button style="width:18px;height:18px"></button><input placeholder="Name" style="font-size:13px"><div style="width:600px">wide</div>`));
    const script = path.join(audit, 'scripts/page-audit.mjs');
    await run(script, ['good.html', '--out', 'good', '--widths', '390', '--no-focus']);
    await run(script, ['bad.html', '--out', 'bad', '--widths', '390', '--no-focus']);
    const kinds = (folder) => JSON.stringify(JSON.parse(read(`${folder}/signals.json`)));
    for (const kind of ['contrast', 'no-name', 'sideways-scroll', 'clipped-text', 'small-field']) assert.ok(kinds('bad').includes(kind), `${kind} was not found\n${read('bad/signals.md')}`);
    assert.ok(!/"kind":"(contrast|no-name|sideways-scroll|clipped-text|small-field)"/.test(kinds('good')), read('good/signals.md'));
  });

  test('a browser profile keeps somebody signed in, also with a cookie that ends with the browser', { skip: needs.browser }, async () => {
    const server = http.createServer((request, response) => {
      if (request.url === '/login') response.setHeader('set-cookie', 'sid=1; HttpOnly; Path=/');
      response.setHeader('content-type', 'text/html').end(`<title>${request.headers.cookie ?? 'nobody'}</title>`);
    });
    await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    try {
      const title = async (address) => {
        const browser = await launch({ profile: path.join(tmp, 'profile') });
        const page = await browser.newPage();
        await page.goto(`http://127.0.0.1:${server.address().port}${address}`);
        const text = await page.evaluate(() => document.title);
        await browser.close();
        return text;
      };
      assert.equal(await title('/login'), 'nobody');
      assert.equal(await title('/orders'), 'sid=1');
    } finally {
      server.close();
    }
  });

  test('page-audit.mjs measures contrast on a page whose security policy forbids foreign styles', { skip: needs.browser }, async () => {
    write('strict.html', `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-a'"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Strict</title><style nonce="a">body{margin:16px;font:18px/1.5 sans-serif;color:#222;background:#fff}.pale{color:#aaa}</style></head><body><main><h1>Strict</h1><p>Easy to read.</p><p class="pale">Hard to read.</p></main></body></html>`);
    await run(path.join(audit, 'scripts/page-audit.mjs'), ['strict.html', '--out', 'strict', '--widths', '390', '--no-focus']);
    const pale = JSON.stringify(JSON.parse(read('strict/signals.json'))).match(/Hard to read\.|Easy to read\./g);
    assert.ok(pale?.length && !pale.includes('Easy to read.'), read('strict/signals.md'));
    assert.match(read('strict/signals.md'), /2\.32/);
  });

  test('prototype.mjs starts, checks and bundles a prototype, and fails on a link to nowhere', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    await run(script, ['new', 'design/prototype']);
    await run(script, ['check', 'design/prototype', '--no-dark']);
    assert.ok(fs.statSync(path.join(tmp, 'design/review/flow-1.jpg')).size > 5_000);
    await run(script, ['bundle', 'design/prototype']);
    assert.doesNotMatch(read('design/prototype.html'), /<link rel="stylesheet"|<script src=/);
    const index = 'design/prototype/index.html';
    write(index, read(index).replace('href="#/book"', 'href="#/bok"'));
    assert.match(await run(script, ['check', 'design/prototype', '--no-dark'], 1), /link/);
  });

  test('walkthrough.mjs keeps one picture of each screen and puts the words beside it', { skip: needs.browser || needs.ffmpeg }, async () => {
    const parts = ['red', 'white', 'blue'].map((color, i) => ['-f', 'lavfi', '-i', `testsrc2=s=360x640:r=10:d=3,drawbox=c=${color}:t=fill:y=${i * 150}:h=300`]).flat();
    const made = spawnSync('ffmpeg', ['-v', 'error', '-y', ...parts, '-filter_complex', '[0]trim=end_frame=1,loop=29:1,setpts=N/10/TB[a];[1]trim=end_frame=1,loop=29:1,setpts=N/10/TB[b];[2]trim=end_frame=1,loop=29:1,setpts=N/10/TB[c];[a][b][c]concat=n=3,fps=10', '-pix_fmt', 'yuv420p', path.join(tmp, 'rec.mp4')], { encoding: 'utf8' });
    assert.equal(made.status, 0, made.stderr);
    write('rec.srt', '1\n00:00:04,000 --> 00:00:05,000\nWhere is the price?\n');
    await run(path.join(audit, 'scripts/walkthrough.mjs'), ['rec.mp4', '--transcript', 'rec.srt', '--out', 'walk']);
    assert.equal(fs.readdirSync(path.join(tmp, 'walk/screens')).length, 3, read('walk/timeline.md'));
    assert.match(read('walk/timeline.md'), /Where is the price\?/);
  });
});
