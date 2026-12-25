// Scripts of the UI/UX skills. What needs a browser or ffmpeg is skipped on a machine that has none.
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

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

  test('report.mjs --check accepts the example and names what makes a finding hard to act on', async () => {
    const example = JSON.parse(fs.readFileSync(path.join(audit, 'assets/findings.example.json'), 'utf8'));
    for (const finding of example.findings) finding.evidence = [];
    const check = async (name, change, expected, says) => {
      const data = structuredClone(example);
      change(data);
      write(`check/${name}.json`, JSON.stringify(data));
      assert.match(await run(path.join(audit, 'scripts/report.mjs'), [`check/${name}.json`, '--check'], expected), says);
    };
    await Promise.all([
      check('example', () => {}, 0, /finding 2: no evidence/),
      check('proof', () => {}, 0, /^(?![\s\S]*finding 1: no evidence)/),
      check('title', (data) => { data.title = 'Course shop UX audit report'; }, 0, /says what kind of paper this is/),
      check('answer', (data) => { delete data.answers[0].answer; }, 1, /answer 1: needs "question"/),
      check('sure', (data) => { data.findings[0].confidence = ['tried', 'certain']; }, 1, /confidence must be seen, tried/),
      check('kind', (data) => { data.findings[2].places[1] = { now: 'too pale' }; }, 1, /each of "places" needs "where"/),
      check('source', (data) => { data.sources[0].url = 'w3.org'; }, 1, /source 1: needs "title" and a "url"/),
      check('day', (data) => { data.plan.steps[0].from = 'Monday'; }, 1, /written as 2027-01-31/),
      check('early', (data) => { data.plan.steps[1].from = '2027-02-04'; }, 0, /begins before "Order number for each payment \(1\)" is finished/),
      check('overdue', (data) => { data.plan.to = '2027-02-15'; }, 0, /ends after the date to meet/),
      check('until', (data) => { delete data.decisions[0].by; }, 0, /decision D1: there is a plan/),
      check('lacks', (data) => { delete data.findings[0].accept; }, 1, /"accept" is missing/),
      check('late', (data) => { data.order.reverse(); }, 0, /1 is critical and does not stand in the first step/),
      check('vague', (data) => { data.findings[1].accept = ['Signing in works correctly.']; }, 0, /"works correctly" says nothing/),
      check('code', (data) => { data.findings[1].why = 'Breaks P12.'; }, 0, /does not know "P12"/),
      check('logo', (data) => { data.logo = 'nowhere.svg'; }, 1, /logo not found/),
      check('picture', (data) => { data.findings[0].evidence = [{ image: 'nowhere.png', caption: 'The button' }]; }, 1, /picture not found/),
    ]);
  });

  test('report.mjs --check knows who reads which of the two papers', async () => {
    const example = JSON.parse(fs.readFileSync(path.join(audit, 'assets/findings.two-papers.json'), 'utf8'));
    for (const finding of example.findings) { finding.evidence = []; finding.proof = 'Tried twice.'; if (finding.change) write(`two/${finding.change}`, 'diff'); }
    const check = async (name, change, expected, says) => {
      const data = structuredClone(example);
      change(data);
      write(`two/${name}.json`, JSON.stringify(data));
      assert.match(await run(path.join(audit, 'scripts/report.mjs'), [`two/${name}.json`, '--check'], expected), says, name);
    };
    await Promise.all([
      check('example', () => {}, 0, /^3 findings, complete\.\s*$/),
      check('after', (data) => { delete data.findings[0].after; }, 1, /finding 1: the report for those who decide needs "after"/),
      check('later', (data) => { delete data.findings[2].after; }, 0, /^3 findings/), // it can wait, so it has no page there
      check('change', (data) => { data.findings[0].change = 'changes/09.patch'; }, 0, /finding 1: its change is not there: changes\/09\.patch/),
      check('code', (data) => { data.findings[1].today = 'A guest is sent to `/login`.'; }, 0, /finding 2, "today": those who decide read "\/login" there/),
      check('now', (data) => { delete data.findings[1].today; }, 0, /finding 2, "now": those who decide read "requireUser\(\)" there.*in a "today" of its own/),
      check('file', (data) => { data.summary = 'The fault is in pay.ts.'; }, 0, /summary: those who decide read "pay\.ts" there/),
      check('otherwise', (data) => { delete data.decisions[0].otherwise; }, 0, /decision D1: no "otherwise"/),
      check('stop', (data) => { delete data.rehearsal.stop; }, 0, /rehearsal: no "stop"/),
      check('step', (data) => { data.rehearsal.steps.pop(); }, 0, /rehearsal: no step tries 1, and it is critical/),
      check('worst', (data) => { data.worst[0].finding = '9'; }, 1, /"9" is referred to and does not exist/),
    ]);
  });

  test('report.mjs builds a printed page, marks a place by its words and really covers another', { skip: needs.browser }, async () => {
    write('shop/pay.html', '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Pay</title><style>body{margin:16px;font:16px/1.5 sans-serif}button{min-height:48px;padding:0 24px}</style><h1>Check and pay</h1><p>Su Su Hlaing</p><p>12,000 Ks for two evenings</p><button>Pay now</button>');
    await run(path.join(audit, 'scripts/page-audit.mjs'), ['shop/pay.html', '--name', 'pay', '--out', 'shop', '--widths', '390', '--no-focus']);
    write('shop/logo.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"><rect width="40" height="20" fill="#175c3c"/></svg>');
    const example = JSON.parse(fs.readFileSync(path.join(audit, 'assets/findings.example.json'), 'utf8'));
    const image = 'shots/pay-390-first-screen.png';
    example.findings.forEach((finding, i) => { finding.evidence = [{ image, caption: 'The page before paying', crop: [0, 0, 1, 1], ...(i ? {} : { mark: 'Pay now', hide: 'Su Su Hlaing' }) }]; });
    // A long address among the sources must not push the page sideways on a small screen.
    example.sources.push('Help pages, read through the search only: support.example.com/an-android-developer/with/a-long/address');
    write('shop/findings.json', JSON.stringify({ ...example, logo: 'logo.svg', checklists: true }));
    await run(path.join(audit, 'scripts/report.mjs'), ['shop/findings.json', '--out', 'shop/out', '--font', 'none']);
    const html = read('shop/out/report.html').replaceAll('\u00a0', ' ');
    for (const words of ['data:image/svg', 'data:image/jpeg', 'Fig. 1', 'Done when', 'What first, and who does it', 'Said, but not a finding', '“Pay”', 'You asked', 'by 5 Feb', '8 – 17 Feb', 'class="wait"', 'Tried: Three walks', '#a3a3a3 at 14 px', 'www.w3.org/TR/WCAG22/#contrast-minimum">w3.org/TR']) assert.ok(html.includes(words), `${words} is not in the report`);
    assert.match(read('shop/out/report.md'), /\| The bank tries the new payment \| 8 – 17 Feb \|/);
    assert.match(read('shop/out/report.md'), /\*\*Can we send people from the campaign to it on 1 March\?\*\* Yes/);
    assert.match(read('shop/out/report.md'), /- \[ \] On a slow line tap `Pay` three times/);
    assert.match(read('shop/out/report.md'), /Fig\. 1: /);
    assert.equal(fs.readFileSync(path.join(tmp, 'shop/out/report.pdf')).subarray(0, 5).toString(), '%PDF-');
    assert.match(await run(path.join(audit, 'scripts/page-audit.mjs'), ['shop/out/report.html', '--out', 'shop/own', '--widths', '390,1280', '--no-focus']), /report: 0 signals to check/, 'the report passes its own audit');

    const { measure, prepare } = await import(pathToFileURL(path.join(audit, 'scripts/lib/measure.mjs')));
    const place = JSON.parse(read(`shop/${image}.boxes.json`)).find((box) => box.text === 'Su Su Hlaing');
    const browser = await launch();
    try {
      const page = await browser.newPage({ width: 1100, height: 900 });
      await page.goto(path.join(tmp, 'shop/out/report.html'));
      await prepare(page);
      assert.deepEqual(await measure(page, 'habits'), [], 'the report has none of the looks it warns of');
      assert.equal((await measure(page, 'overflow')).extra, 0);
      const pixels = await page.evaluate(async (spots) => {
        const picture = document.querySelector('article img');
        const canvas = Object.assign(document.createElement('canvas'), { width: picture.naturalWidth, height: picture.naturalHeight });
        const pen = canvas.getContext('2d');
        pen.drawImage(picture, 0, 0);
        return spots.map(([x, y]) => [...pen.getImageData(Math.round(x * canvas.width), Math.round(y * canvas.height), 1, 1).data].slice(0, 3));
      }, [0.1, 0.3, 0.5, 0.7, 0.9].map((part) => [place.x + place.width * part, place.y + place.height / 2]));
      for (const [r, g, b] of pixels) assert.ok(Math.abs(r - 0x8a) < 9 && Math.abs(g - 0x8f) < 9 && Math.abs(b - 0x98) < 9, `the name shines through: ${JSON.stringify(pixels)}`);
    } finally {
      await browser.close();
    }
  });

  test('report.mjs builds one paper for those who decide and one for those who build', { skip: needs.browser }, async () => {
    write('both/pay.html', '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Pay</title><style>body{margin:16px;font:16px/1.5 sans-serif}button{min-height:48px;padding:0 24px}</style><h1>Check and pay</h1><p>One course, $12.</p><button>Pay</button> <button>Paying…</button>');
    await run(path.join(audit, 'scripts/page-audit.mjs'), ['both/pay.html', '--name', 'pay', '--out', 'both', '--widths', '390', '--no-focus']);
    const example = JSON.parse(fs.readFileSync(path.join(audit, 'assets/findings.two-papers.json'), 'utf8'));
    for (const finding of example.findings) for (const e of finding.evidence) Object.assign(e, { image: 'shots/pay-390-first-screen.png', mark: e.mark === '$12' ? '$12' : e.mark });
    write('both/findings.json', JSON.stringify(example));
    await run(path.join(audit, 'scripts/report.mjs'), ['both/findings.json', '--out', 'both/out', '--font', 'none']);
    const [owner, builder] = ['report', 'worklist'].map((name) => read(`both/out/${name}.html`).replaceAll('\u00a0', ' '));
    for (const words of ['Report for the owner', 'What goes wrong today', 'To decide', 'My advice', 'Your decision', 'What has to be changed', 'After the change', 'You decide', 'What can wait', 'Until it is changed', 'Rehearsal with real people', 'the campaign waits']) assert.ok(owner.includes(words), `${words} is not in the report for the owner`);
    for (const words of ['src/checkout/pay.ts', '.patch', 'Fig.', 'WCAG', 'Done when']) assert.ok(!owner.includes(words), `${words} is of no use to the owner`);
    for (const words of ['How to use this list', 'What first<', 'If the decision is another one', 'keepOnDevice', 'src/checkout/pay.ts', '01-one-tap-one-order.patch', 'Tried with the change', 'Done when', 'What can wait', 'Last check']) assert.ok(builder.includes(words), `${words} is not in the worklist`);
    assert.match(owner, /class="two now">[^]*class="today">Today[^]*class="figures"[^]*After the change[^]*class="figures"/, 'today and after stand side by side, each with its picture');
    assert.match(owner, /data-page-of="f-1"/);
    assert.match(read('both/out/worklist.md'), /# Worklist for the developer[^]*- \[ \] On a slow line/);
    assert.match(read('both/out/report.md'), /\*\*Today\*\*[^]*\*\*After the change\*\*/);
    for (const name of ['report', 'worklist']) {
      assert.equal(fs.readFileSync(path.join(tmp, `both/out/${name}.pdf`)).subarray(0, 5).toString(), '%PDF-');
      assert.match(await run(path.join(audit, 'scripts/page-audit.mjs'), [`both/out/${name}.html`, '--out', `both/own-${name}`, '--widths', '390,1280', '--no-focus']), new RegExp(`${name}: 0 signals to check`), `the ${name} passes its own audit`);
    }
  });

  test('report.mjs writes dates, digits, commas and margins the way of the language', { skip: needs.browser }, async () => {
    const example = JSON.parse(fs.readFileSync(path.join(audit, 'assets/findings.two-papers.json'), 'utf8'));
    for (const finding of example.findings) { delete finding.evidence; finding.proof = 'Tried twice.'; }
    const plan = { to: '2027-03-01', steps: [{ what: 'Repairs', from: '2027-02-08', to: '2027-02-12' }, { what: 'The bank tries it', from: '2027-02-24', to: '2027-03-01', wait: true }] };
    write('tongue/my.json', JSON.stringify({ ...example, language: 'my', summary: 'အမှား ၃ ခု ရှိသည်။', plan }));
    const burmese = await run(path.join(audit, 'scripts/report.mjs'), ['tongue/my.json', '--out', 'tongue/my', '--font', 'none', '--no-pdf']);
    assert.match(burmese, /"၃": findings, pages and dates are numbered with 0 to 9/);
    const page = read('tongue/my/report.html').replaceAll('\u00a0', ' ');
    assert.match(page, /ဖေဖော်ဝါရီ 8 – 12</, 'the month once');
    assert.match(page, /ဖေဖော်ဝါရီ 24 – မတ် 1</);
    assert.match(page, /အလတ်၊ ဆုံးဖြတ်ပေးရန်|အသေး၊ ဆုံးဖြတ်ပေးရန်/, 'the comma of the language');
    assert.match(page, /--title:1\.65;--text:1\.85/);
    assert.match(page, /@top-left/);

    // The brand's own letters: a file by its weight, and a missing one ends the script instead of leaving it waiting.
    fs.writeFileSync(path.join(tmp, 'tongue/Brand-Regular.ttf'), '');
    fs.writeFileSync(path.join(tmp, 'tongue/Brand-SemiBold.ttf'), '');
    const letters = (...files) => files.flatMap((file) => ['--font', `tongue/${file}`]);
    assert.match(await run(path.join(audit, 'scripts/report.mjs'), ['tongue/my.json', '--out', 'tongue/own', '--no-pdf', ...letters('Brand-Regular.ttf')]), /no bold letters/);
    assert.doesNotMatch(await run(path.join(audit, 'scripts/report.mjs'), ['tongue/my.json', '--out', 'tongue/own', '--no-pdf', ...letters('Brand-Regular.ttf', 'Brand-SemiBold.ttf')]), /no bold letters/);
    assert.match(read('tongue/own/report.html'), /font-weight:400;src[\s\S]*font-weight:600;src/);
    assert.match(await run(path.join(audit, 'scripts/report.mjs'), ['tongue/my.json', '--out', 'tongue/own', '--no-pdf', ...letters('Brand-Regular.ttf', 'gone.ttf')], 2), /there is no file tongue\/gone\.ttf/);

    write('tongue/ar.json', JSON.stringify({ ...example, language: 'ar', labels: { decisions: 'قرارات مطلوبة' }, plan }));
    const arabic = await run(path.join(audit, 'scripts/report.mjs'), ['tongue/ar.json', '--out', 'tongue/ar', '--font', 'none', '--no-pdf']);
    assert.match(arabic, /still in English: .*“Rehearsal with real people” \(rehearsal\)/);
    assert.doesNotMatch(arabic, /\(decisions\)|\(ideas\)/, 'neither what is translated nor what does not come up');
    assert.match(read('tongue/ar/report.html'), /<html lang="ar" dir="rtl">[\s\S]*@top-right[\s\S]*@bottom-left/);
  });

  test('report.mjs turns the pages where a reader would, on both kinds of paper', { skip: needs.browser }, async () => {
    const { PAPER, turnPages } = await import(pathToFileURL(path.join(audit, 'scripts/lib/report-turn.mjs')));
    write('pages/phone.html', '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Pay</title><style>body{margin:16px;font:16px/1.5 sans-serif}</style><h1>Check and pay</h1><p>One course, $12.</p><button style="min-height:48px">Pay</button>');
    await run(path.join(audit, 'scripts/page-audit.mjs'), ['pages/phone.html', '--name', 'phone', '--out', 'pages', '--widths', '390', '--no-focus']);
    const example = JSON.parse(fs.readFileSync(path.join(audit, 'assets/findings.example.json'), 'utf8'));
    const image = 'shots/phone-390-first-screen.png';
    const [heavy, , light] = example.findings;
    // Twelve findings of different length, two thirds of them with one or two pictures of a phone.
    const findings = Array.from({ length: 12 }, (_, i) => ({ ...(i % 2 ? light : heavy), id: String(i + 1), priority: i < 3 ? 'critical' : 'medium', places: undefined, now: Array(1 + (i % 4)).fill('A guest taps the button on a slow line, sees nothing happen, and taps it once more because the page gives no answer.'), evidence: Array.from({ length: i % 3 }, () => ({ image, caption: 'The page before paying', crop: [0, 0, 1, i % 2 ? 1 : 0.5] })) }));
    write('pages/findings.json', JSON.stringify({ ...example, order: [{ name: 'First', findings: findings.map((f) => f.id) }], findings }));
    const browser = await launch();
    try {
      for (const [name, box] of [['a4', [595, 842]], ['letter', [612, 792]]]) {
        await run(path.join(audit, 'scripts/report.mjs'), ['pages/findings.json', '--out', `pages/${name}`, '--font', 'none', '--paper', name]);
        const pdf = fs.readFileSync(path.join(tmp, `pages/${name}/report.pdf`), 'latin1');
        assert.deepEqual(pdf.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/)?.slice(1).map((points) => Math.round(points)), box, name);
        assert.doesNotMatch(pdf, /Skia|Chrom/, 'the PDF does not name the program that printed it');
        const page = await browser.newPage({ width: 794, height: 1123 });
        await page.goto(path.join(tmp, `pages/${name}/report.html`));
        await page.setView({ media: 'print', width: PAPER[name].view[0] });
        const { pages } = await page.evaluate(turnPages, PAPER[name].view[1]);
        assert.equal(pdf.match(/\/Type\s*\/Page\b(?!s)/g).length, pages, `${name}: the browser turned other pages than planned`);
        const torn = await page.evaluate(() => [...document.querySelectorAll('.turn')].filter((el) => {
          const article = el.closest('article');
          return article && article !== el && article.offsetHeight < 330;
        }).map((el) => el.textContent.slice(0, 40)));
        assert.deepEqual(torn, [], 'a short finding stays on one page');
        await page.close();
      }
    } finally {
      await browser.close();
    }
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

  test('page-audit.mjs finds what has no room only in the widths in between, and leaves alone what hides on purpose', { skip: needs.browser }, async () => {
    const page = (style) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Seats</title><style>
      body{margin:16px;font:16px/1.5 sans-serif;color:#222;background:#fff;overflow-x:hidden}button{min-height:48px;flex:none;width:90px}
      .row{display:flex;flex-wrap:wrap;gap:8px}.slides{overflow:hidden}.slides>div{display:flex;gap:16px;transform:translateX(0)}.slides section{flex:0 0 90%}
      .folded{height:0;overflow:hidden}.drawer{position:absolute;top:0;left:100%;width:260px}.fee{padding:4px 8px;background:#eee}${style}</style>
      <h1>Choose a seat</h1><div class="plan"><div class="row">${[...'ABCDEFGHIJKL'].map((seat) => `<button>Seat ${seat}</button>`).join('')}</div></div>
      <p><span class="fee">Booking fee</span></p><p class="note">Refundable until the evening before</p>
      <div class="slides"><div>${['Morning', 'Noon', 'Evening'].map((time) => `<section><h2>${time}</h2><button>Take ${time}</button></section>`).join('')}</div></div>
      <div class="folded"><button>Terms</button></div><nav class="drawer"><a href="#a">Home</a></nav></html>`;
    write('between.html', page('@media(min-width:700px) and (max-width:899.98px){.plan{overflow:hidden}.row{flex-wrap:nowrap}.fee{display:block;width:60px;white-space:nowrap}.note{width:64px;overflow-wrap:anywhere}}'));
    write('roomy.html', page(''));
    const script = path.join(audit, 'scripts/page-audit.mjs');
    await run(script, ['between.html', 'roomy.html', '--out', 'between', '--widths', '390,1280', '--no-focus']);
    const [between, roomy] = JSON.parse(read('between/signals.json')).pages;
    const found = Object.fromEntries(between.signals.filter(({ check }) => /cut-away|outside-box|torn-word/.test(check)).map(({ check, at, text }) => [check, `${at} ${text}`]));
    assert.deepEqual(Object.keys(found).sort(), ['cut-away', 'outside-box', 'torn-word'], read('between/signals.md'));
    assert.match(found['cut-away'], /^700 to 899 Seat [H-K]/);
    assert.match(found['outside-box'], /^700 to 899 Booking fee/);
    assert.match(found['torn-word'], /^700 to 899 Refundab?l?\|/);
    assert.deepEqual(roomy.signals.filter(({ check }) => /cut|outside|torn|sideways/.test(check)), [], 'slides, a folded part and a closed drawer hide on purpose');
    assert.ok(between.shots.some((name) => /^between-(700|768|820|899)\.png$/.test(name)), `a picture of a width in between: ${between.shots}`);
  });

  test('page-audit.mjs does not take a skip link, marked text, a heading for readers or a ring on the label for faults', { skip: needs.browser }, async () => {
    write('calm.html', `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pay</title><style>
      body{margin:16px;font:16px/1.5 sans-serif;color:#222;background:#fff}.skip{position:absolute;top:-4rem;color:#fff;background:#fff;padding:12px}.skip:focus{top:0;color:#000}
      .away{position:absolute;left:-9999px}input{font:inherit;min-height:48px;outline:0}label{display:block;padding:24px 60px;border:1px solid #555;margin:12px 0}label:has(:focus-visible){box-shadow:0 0 0 3px #1a4fa0}
      .silent{min-height:48px;outline:0;border:1px solid #555;background:#fff}::selection{background:#224}</style>
      <a class="skip" href="#main">Go to the content</a><h1 class="away">Pay for your trip</h1><main id="main"><h2>How do you want to pay?</h2>
      <label>Name on the card <input id="name" autocomplete="cc-name" value="Khin Su Hlaing"></label><label><input type="radio" name="way" checked> Card</label><button class="silent">Nothing shows</button></main>
      <script>addEventListener('load',()=>{name_=document.querySelector('#name');name_.focus();name_.select()})</script></html>`);
    await run(path.join(audit, 'scripts/page-audit.mjs'), ['calm.html', '--out', 'calm', '--widths', '390,1280']);
    const [{ signals }] = JSON.parse(read('calm/signals.json')).pages;
    assert.deepEqual(signals.map(({ check, text }) => `${check} ${text}`), ['focus-invisible Nothing shows'], read('calm/signals.md'));
  });

  test('page-audit.mjs and failure-states.mjs open a page in another language, with other words, behind a press', { skip: needs.browser }, async () => {
    const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Orders</title><style>body{margin:16px;font:16px/1.6 sans-serif}button{min-height:48px}</style>
      <h1>Orders</h1><p>Su Su</p><button id="past">Past</button><ul></ul><script>
      const load = async (kind) => { const list = document.querySelector('ul'); try { const answer = await fetch('/api/orders?kind=' + kind); if (!answer.ok) throw 0; const { title } = await answer.json(); document.querySelector('h1').textContent = title; list.innerHTML = '<li>Bread</li>'; } catch { list.innerHTML = kind === 'open' ? '<li>Could not load. <button>Try again</button></li>' : ''; } };
      document.querySelector('#past').onclick = () => load('past'); load('open');</script></html>`;
    const server = http.createServer((request, response) => {
      const burmese = /lang=my/.test(request.headers.cookie ?? '') && (request.headers['accept-language'] ?? '').startsWith('my');
      if (request.url.startsWith('/api')) response.setHeader('content-type', 'application/json').end(JSON.stringify({ title: burmese ? 'မှာထားသည်များ' : request.url.includes('past') ? 'Past orders' : 'Orders' }));
      else response.setHeader('content-type', 'text/html').end(page);
    });
    await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    try {
      const url = `http://127.0.0.1:${server.address().port}/`;
      const [pageAudit, states] = ['page-audit.mjs', 'failure-states.mjs'].map((name) => path.join(audit, 'scripts', name));
      const quick = ['--widths', '390', '--no-focus', '--out', 'ways'];
      await Promise.all([
        run(pageAudit, [url, '--name', 'burmese', '--lang', 'my', '--cookie', 'lang=my', ...quick]),
        run(pageAudit, [url, '--name', 'long', '--swap', 'Su Su=Maximiliana Konstantinopolsky-Featherstone', '--widths', '390', '--no-focus', '--out', 'ways-long']),
        run(states, [url, '--states', 'error', '--out', 'states-open']),
        run(states, [url, '--states', 'error', '--out', 'states-past', '--eval', "document.querySelector('#past').click()"]),
      ]);
      assert.match(read('ways/shots/burmese-390-first-screen.png.boxes.json'), /မှာထားသည်များ/);
      assert.match(read('ways-long/shots/long-390-first-screen.png.boxes.json'), /Maximiliana Konstantinopolsky/);
      assert.match(read('states-open/states.md'), /nothing a script would object to/);
      assert.match(read('states-past/states.md'), /On the screen: "Past orders[^\n]*\n\n## error[^\n]*\n\n- no message/);
      assert.match(await run(states, [url, '--states', 'slow', '--out', 'states-none', '--eval', 'nothing.click()'], 2), /The code of --eval stopped/);
    } finally {
      server.close();
    }
  });

  test('the looks of a template are counted, those of a plain page are not', { skip: needs.browser }, async () => {
    const page = (body) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Look</title><style>body{margin:24px;font:16px/1.5 sans-serif}.b{padding:12px;margin:12px 0}</style>${body}`;
    write('looks/template.html', page(`<p style="font-size:12px;letter-spacing:.12em">OUR SERVICE</p><h2 style="background:linear-gradient(90deg,#7c3aed,#2563eb);-webkit-background-clip:text;color:transparent">Everything you need</h2>
      <div class="b" style="border-left:5px solid #c0392b">Bring your card with you.</div><div class="b" style="background:#e6f4ea">Open today until six.</div><div class="b" style="background:#fdecea">One book is late.</div><div class="b" style="background:#fff4d6">Two are due on Friday.</div>
      <p style="font-size:12px;letter-spacing:.12em">HOW IT WORKS</p><h2>🚀 Three steps</h2><h3>⏰ Fast</h3>`));
    write('looks/plain.html', page(`<nav><a href="#a" aria-current="page" style="display:block;padding:12px;width:200px;border-left:4px solid #2563eb">Books</a></nav><h1>Your books</h1><p>Two are due on Friday 🎉</p>
      <blockquote style="border-left:3px solid #999;margin:0;padding:8px 16px">A book is a garden carried in the pocket.</blockquote><table><tr><th>Book</th><th>Due</th></tr><tr><td>Smile as They Bow</td><td>Friday</td></tr></table>`));
    const { HABITS, measure, prepare } = await import(pathToFileURL(path.join(audit, 'scripts/lib/measure.mjs')));
    const browser = await launch();
    try {
      const tab = await browser.newPage({ width: 1000, height: 800 });
      const found = async (name) => { await tab.goto(path.join(tmp, name)); await prepare(tab); return (await measure(tab, 'habits')).map(({ habit }) => habit).sort(); };
      assert.deepEqual(await found('looks/template.html'), ['emoji', 'eyebrow', 'gradientText', 'stripe', 'tint']);
      assert.deepEqual(await found('looks/plain.html'), []);
      for (const name of ['emoji', 'eyebrow', 'gradientText', 'stripe', 'tint']) assert.ok(HABITS[name]);
    } finally {
      await browser.close();
    }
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

  test('a Burmese syllable is not torn at the end of a line: the audit finds it, the prototype prevents it', { skip: needs.browser }, async () => {
    // A space of no width stands in for the browser's own wrong break, which differs from version to version. In a box
    // of 4 px every possible break is taken.
    const words = 'စာအုပ်ကို ဒေါင်းလု\u200bဒ်လုပ်ပြီး အကော\u200bင့်ကို ဖွင့်ပါ။';
    const whole = words.replaceAll('\u200b', '').replace(/(?<=[\u1000-\u109f])(?=[\u1000-\u1021]\u1037?[\u103a\u1039])/g, '\u2060');
    write('torn.html', `<!doctype html><html lang="my"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Torn</title></head><body style="margin:16px;font:18px/2 sans-serif"><main><h1>စာအုပ်</h1><p id="spoiled" style="width:4px">${words}</p><p id="joined" style="width:4px">${whole}</p></main></body></html>`);
    await run(path.join(audit, 'scripts/page-audit.mjs'), ['torn.html', '--out', 'torn', '--widths', '390', '--no-focus']);
    assert.match(read('torn/signals.md'), /Burmese syllables torn apart at the end of a line[\s\S]+#spoiled/);
    assert.doesNotMatch(read('torn/signals.md'), /#joined/);

    const paragraph = 'ဒေါင်းလုဒ်လုပ်ထားတဲ့စာအုပ်တွေကို အင်တာနက်မရှိတဲ့နေရာမှာလည်း ဖတ်လို့ရပြီး အကောင့်ပရိုဖိုင်စာမျက်နှာကနေ ပြန်အပ်ရမယ့်ရက်ကို ကြည့်နိုင်ပါတယ်။ '.repeat(3);
    await run(path.join(designer, 'scripts/prototype.mjs'), ['new', 'joined/prototype']);
    const index = 'joined/prototype/index.html';
    write(index, read(index).replace('<main class="stack reading">', `<main class="stack reading"><p id="long" lang="my">${paragraph}</p>`));
    const browser = await launch();
    try {
      const page = await browser.newPage({ width: 390, height: 844 });
      await page.goto(`${pathToFileURL(path.join(tmp, index))}?raw#/book`, { settle: 150 });
      const seen = await page.evaluate(() => {
        const text = document.querySelector('#long');
        getSelection().selectAllChildren(text);
        const clipboardData = new DataTransfer();
        document.dispatchEvent(new ClipboardEvent('copy', { clipboardData, bubbles: true, cancelable: true }));
        return { shown: text.textContent, copied: clipboardData.getData('text/plain') };
      });
      assert.match(seen.shown, /ဒေါ\u2060င်းလု\u2060ဒ်လု\u2060ပ်/);
      assert.equal(seen.copied.trim(), paragraph.trim(), 'the joiners are not copied along');
    } finally {
      await browser.close();
    }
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

  /** A small prototype: choose a time, write name and phone, pay, note. `faults` spoils one thing in each place. */
  const shop = async (folder, faults) => {
    const bad = (good, spoiled) => (faults ? spoiled : good);
    await run(path.join(designer, 'scripts/prototype.mjs'), ['new', `${folder}/prototype`]);
    const index = `${folder}/prototype/index.html`;
    const flows = [
      { name: 'Pay for a table', budget: { presses: bad(8, 1) }, steps: [['table', 'chooses a time'], ['guest', 'writes, goes on'], ['pay', 'pays'], ['pay?state=busy', 'waits'], ['done']] },
      { name: 'Leave a note', steps: [['done', 'opens the note'], ['done?state=note', 'saves', { type: { Note: 'By the window' } }], ['done?state=saved']] },
      { name: 'By an own script', steps: [['table', 'opens the map', { press: 'Show the map' }], ['table?state=map', 'somebody calls', { outside: true }], ['guest']] },
      { name: 'Call the house', steps: [['done', 'calls', { press: 'Call us' }], ['done']] },
      { name: 'Only pictures', walk: false, steps: [['table'], ['pay']] },
    ];
    const screens = `
      <section data-screen="table" data-title="Choose a table" data-states="ready map"><main class="stack"><h1>Choose a table</h1><p data-when="map">Here is the map.</p><a class="button" href="#/guest">18:00, by the window</a><button type="button" id="map" class="button">Show the map</button></main></section>
      <section data-screen="guest" data-title="Who comes"><main class="stack"><h1>Who comes</h1><form data-go="#/pay">
        <div class="field"><label for="n">Name</label><input id="n" required autocomplete="name"><p class="error">Write a name</p></div>
        <div class="field"><label for="t">Phone</label><input id="t" type="tel" required pattern="09[0-9 ]{7,12}"><p class="error">Starts with 09</p></div>
        ${bad('<button class="button">Go on</button>', '<div class="button" data-go="#/pay">Go on</div>')}</form></main></section>
      <section data-screen="pay" data-title="Pay" data-states="ready busy"><main class="stack"><h1>Pay</h1><div style="height:900px">The rules of the house</div><button type="button" class="button" data-when="ready" data-go="#/pay?state=busy">Pay now</button><p data-when="busy" data-after="300 #/done">Paying …</p>
        ${bad('', '<div style="position:fixed;inset:auto 0 0;height:140px;background:#fff">We use cookies</div>')}</main></section>
      <section data-screen="done" data-title="Booked" data-states="ready note saved"><main class="stack"><h1>Your table is booked</h1><a class="button" href="#/table">Another table</a><a class="button quiet" href="tel:+959000111222">Call us</a><button type="button" class="button second" data-go="#/done?state=note">Write a note</button><p data-when="saved" role="status">The note is saved.</p></main>
        <dialog data-when="note" aria-labelledby="dn" ${bad('', 'oncancel="event.preventDefault()"')}><h2 id="dn">Note for the house</h2><form data-go="#/done?state=saved"><div class="field"><label for="note">Note</label><input id="note"></div><button class="button">Save</button></form></dialog></section>`;
    const block = (html, id, value) => html.replace(new RegExp(`(<script type="application/json" id="${id}">)[\\s\\S]*?(</script>)`), (all, open, close) => `${open}${JSON.stringify(value)}${close}`);
    let html = block(block(read(index), 'prototype', { device: 'phone', flows }), 'strings', {});
    html = html.slice(0, html.indexOf('<section')) + screens + html.slice(html.lastIndexOf('</section>') + 10);
    const own = `<script>document.addEventListener('click', (event) => { if (event.target.closest('#map')) window.prototype.go('#/table?state=${bad('map', 'ready')}'); });</script>`;
    write(index, html.replace('<script src="shell.js">', () => `${own}\n<script src="shell.js">`));
  };

  test('prototype.mjs walks every flow, and writes it as a test for the finished product', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    await shop('walk-good', false);
    const out = await run(script, ['check', 'walk-good/prototype', '--fast']);
    assert.match(out, /4 flows walked\. Must be fixed: nothing found/, `${out}${read('walk-good/review/check.md')}`);
    assert.match(read('walk-good/review/check.md'), /\| Pay for a table \| 4 \| 5 \| 2 \| \d+ \| \d+ s \| 8 presses \|/);
    await run(script, ['tests', 'walk-good/prototype', '--app', 'com.example.table', '--url', 'http://localhost:3000']);
    assert.match(read('walk-good/tests/01-pay-for-a-table.yaml'), /- tapOn: "Phone"\n- inputText: "09/);
    assert.match(read('walk-good/tests/flows.spec.ts'), /getByRole\("button", \{ name: "Pay now" \}\)/);
    // A press that opens the telephone would end the test there, so only the number is compared.
    assert.match(read('walk-good/tests/flows.spec.ts'), /name: "Call us"[^\n]+toHaveAttribute\('href', "tel:\+959000111222"\)/);
    assert.doesNotMatch(read('walk-good/tests/flows.spec.ts'), /name: "Call us"[^\n]+\.click\(/);
  });

  test('prototype.mjs finds what breaks a flow', { skip: needs.browser }, async () => {
    await shop('walk-bad', true);
    const out = await run(path.join(designer, 'scripts/prototype.mjs'), ['check', 'walk-bad/prototype', '--fast'], 1);
    for (const kind of ['covered', 'flow-broken', 'form-silent', 'form-no-button', 'escape', 'over-budget']) assert.ok(out.includes(`${kind} `), `${kind} was not found\n${out}${read('walk-bad/review/check.md')}`);
  });

  test('prototype.mjs follows an order from the phone to the office, and looks only at what has changed', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    await run(script, ['new', 'sides/prototype']);
    const index = 'sides/prototype/index.html';
    const flows = [{ name: 'An order on both sides', steps: [['order', 'orders'], ['order?state=sending', 'it is sent'], ['order?state=sent', 'the office opens its list', { outside: true }], ['office', 'plans it', { press: 'Plan it' }], ['office?state=planned', '', { sees: 'Planned for Friday' }]] }];
    const page = ({ after = 'data-after="200 #/order?state=sent"', dress = false, note = '', word = 'Order' }) => {
      const block = (html, id, value) => html.replace(new RegExp(`(<script type="application/json" id="${id}">)[\\s\\S]*?(</script>)`), (all, open, close) => `${open}${JSON.stringify(value)}${close}`);
      let html = block(block(read('sides/clean.html'), 'prototype', { device: 'phone', flows }), 'strings', {});
      html = html.slice(0, html.indexOf('<section')) + `
        <section data-screen="order" data-title="Order" data-states="ready sending sent"><main class="stack"><h1>Three bottles</h1><div data-slot></div>${note}</main>
          <dialog data-when="gone" aria-label="Over"><p data-after="300 #/order">Too late</p></dialog></section>
        <section data-screen="office" data-title="Office" data-device="desktop" data-states="ready planned"><main class="stack"><h1>Orders of today</h1><p data-when="planned" role="status">Planned for Friday</p><form data-slot></form></main></section>` + html.slice(html.lastIndexOf('</section>') + 10);
      const own = `<script>
        document.addEventListener('screen', ({ detail: { screen, state } }) => {
          const slot = document.querySelector('[data-screen=' + screen + '] [data-slot]');
          slot.innerHTML = screen === 'office' ? '<label for="q">Name</label><input id="q" required><button type="button" class="button" data-go="#/office?state=planned">Plan it</button>'
            : { ready: '<button type="button" class="button" data-go="#/order?state=sending">${word}</button>', sending: '', sent: '<p>It is on its way.</p>' }[state];
          if (state !== 'sending') return;
          const wait = () => { slot.innerHTML = '<p ${after}>Sending …</p>'; ${dress ? 'window.prototype.dress(slot);' : ''} };
          ${dress === null ? 'setTimeout(wait, 20)' : 'wait()'};
        });
      </script>`;
      write(index, html.replace('<script src="shell.js">', () => `${own}\n<script src="shell.js">`));
    };
    write('sides/clean.html', read(index));
    const report = () => read('sides/review/check.md');

    // Drawn while the shell tells of the new screen: it goes on by itself.
    page({});
    const out = await run(script, ['check', 'sides/prototype', '--no-dark']);
    assert.match(out, /1 flows? walked\. Must be fixed: nothing found/, `${out}${report()}`);
    for (const name of ['flow-1', 'states', 'states-desktop', 'phone-desktop', 'wide']) assert.ok(fs.existsSync(path.join(tmp, `sides/review/${name}.jpg`)), name);
    // Nothing has changed, so nothing is done again.
    assert.match(await run(script, ['check', 'sides/prototype', '--no-dark']), /All \d+ sheets show what they showed before/);
    // One word on one screen: the other one still holds.
    write(index, read(index).replace('Orders of today', 'All orders'));
    assert.match(await run(script, ['check', 'sides/prototype', '--no-dark']), /then look at (?!.*states\.jpg).*states-desktop\.jpg/);
    const [, kept, all] = report().match(/(\d+) of (\d+) looks and walks are from an earlier check/) ?? [];
    assert.ok(kept > all / 4 && kept < all, report().slice(0, 900));
    // What was left out is said, and what it showed before is not taken for true.
    write(index, read(index).replace('All orders', 'Orders'));
    assert.match(await run(script, ['check', 'sides/prototype', '--no-dark', '--fast']), /Not looked at since the last change: (?!.*order)/);

    // Added too late and never handed to the shell: people wait for ever.
    page({ dress: null });
    assert.match(await run(script, ['check', 'sides/prototype', '--fast'], 1), /flow-broken/);
    assert.match(report(), /nothing starts it, so people wait/);
    // A word that breaks for want of room, and one that runs out of its button.
    page({ note: '<p style="width:60px;overflow-wrap:anywhere">Confirmation</p><p><a class="button" href="#/office" style="display:inline-block;width:70px;white-space:nowrap;padding:12px 0">Everything for Friday</a></p>' });
    const faults = await run(script, ['check', 'sides/prototype', '--fast', '--screens', 'order'], 1);
    for (const kind of ['torn-word', 'outside']) assert.ok(faults.includes(`${kind} 1`), `${kind}\n${faults}${report()}`);

    // The browser must not answer in its own language, also in a form that an own script has drawn.
    page({});
    const browser = await launch();
    try {
      const view = await browser.newPage({ width: 1280, height: 800 });
      await view.goto(`${pathToFileURL(path.join(tmp, index))}?raw#/office`, { settle: 100 });
      assert.deepEqual(await view.evaluate(() => [document.querySelector('[data-screen=office] form').noValidate, window.prototype.view.platform, window.prototype.screens.map(({ device }) => device)]), [true, 'web', ['phone', 'desktop']]);
    } finally {
      await browser.close();
    }
  });

  test('prototype.mjs draws one design for iPhone and Android and names the parts of both', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    await run(script, ['new', 'phones/prototype', '--platform', 'ios,android']);
    const out = await run(script, ['check', 'phones/prototype', '--no-dark']);
    assert.match(out, /Must be fixed: nothing found\.\n/, `${out}${read('phones/review/check.md')}`);
    assert.ok(fs.existsSync(path.join(tmp, 'phones/review/android.jpg')));
    const index = 'phones/prototype/index.html';
    const clean = read(index);

    // The same page is drawn with other sizes, icons and places on each system.
    const browser = await launch();
    try {
      const page = await browser.newPage({ width: 402, height: 874 });
      const look = async (platform) => {
        await page.goto(`${pathToFileURL(path.join(tmp, index))}?raw#/book?platform=${platform}`, { settle: 150 });
        return page.evaluate(() => { const back = document.querySelector('[data-screen=book] .top button'); const box = back.getBoundingClientRect(); return { size: [box.width, box.height], glass: getComputedStyle(back, '::after').backdropFilter.includes('blur'), icon: back.querySelector('path').getAttribute('d').slice(0, 40), row: getComputedStyle(document.querySelector('[data-screen=books] .list a')).minHeight }; });
      };
      const [ios, android] = [await look('ios'), await look('android')];
      assert.deepEqual([ios.size, ios.glass, ios.row], [[44, 44], true, '52px']);
      assert.deepEqual([android.size, android.glass, android.row], [[48, 48], false, '72px'], 'a row with a second line');
      assert.notEqual(ios.icon, android.icon);
      // A grey accent must not turn the page pink.
      assert.match(await page.evaluate(() => getComputedStyle(document.querySelector('[data-screen=book]')).backgroundColor), /^oklch\(0\.984 0 /);
    } finally {
      await browser.close();
    }

    // Habits of the wrong system, and a part of our own.
    write(index, clean
      .replace('<main class="stack reading">', '<main class="stack reading"><div style="border-left: 6px solid #c0392b; padding: 12px">Bring your card</div><div class="card" style="backdrop-filter: blur(12px)">Glass where the content is</div><div data-own="shelf" role="slider" tabindex="0" aria-label="Shelf" style="height:120px"></div><span tabindex="0">Loose</span>')
      .replace('<header class="top large">', '<header class="top large" style="background: #0b6bcb">')
      .replace('data-t="book.remove">Remove from saved</span></button>', 'data-t="book.remove">REMOVE THIS BOOK</span></button>'));
    await run(script, ['check', 'phones/prototype', '--fast']);
    const report = read('phones/review/check.md');
    for (const sign of [/glass in the content/, /top bar with a colour of its own/, /in capitals/, /a coloured stripe at one side of a box/]) assert.match(report, sign);
    assert.doesNotMatch(report, /"Shelf"[^\n]*glass/);
    // Before a permission question iPhone wants one button, Android a way to say no.
    const asks = (buttons) => clean.replace('</main>\n</section>', `</main>\n</section>\n<section data-screen="permission" data-title="Reminders"><header class="top"><h1 class="text-title">Reminders</h1></header><main class="stack"><p>We remind you of the day a book is due.</p>${buttons}</main></section>`);
    const next = '<a class="button" href="#/books">Continue</a>', no = '<a class="button quiet" href="#/books">No thanks</a>';
    for (const [buttons, wrong] of [[next + no, /iPhone wants exactly one/], [next, /no way to say no/], [next.replace('Continue', 'Allow'), /"Allow" on its button/]]) {
      write(index, asks(buttons));
      await run(script, ['check', 'phones/prototype', '--no-dark', '--screens', 'permission']);
      assert.match(read('phones/review/check.md'), wrong);
    }
    write(index, asks(`${next}<a class="button quiet" data-only="android" href="#/books">No thanks</a>`));
    await run(script, ['check', 'phones/prototype', '--no-dark', '--screens', 'permission']);
    assert.doesNotMatch(read('phones/review/check.md'), /before a permission question/);
    write(index, clean.replace('<main class="stack reading">', '<main class="stack reading"><div data-own="shelf" role="slider" tabindex="0" aria-label="Shelf" style="height:120px"></div><span tabindex="0">Loose</span>'));

    assert.match(await run(script, ['parts', 'phones/prototype']), /1 own, 1 without a name/);
    const parts = read('phones/parts.md');
    assert.match(parts, /iPhone: SwiftUI \| Android: Compose/);
    assert.match(parts, /\| Sheet at half height \| book \| `\.sheet` with [^|]+\| `ModalBottomSheet` \|/);
    assert.match(parts, /- \*\*shelf\*\* on book: \d+ × 120, role `slider`, says "Shelf"/);
    assert.match(parts, /- "Loose" on book/);
    await run(script, ['parts', 'phones/prototype', '--framework', 'expo', '--out', 'phones/expo.md']);
    assert.match(read('phones/expo.md'), /iPhone and Android: Expo/);
    await run(script, ['parts', 'phones/prototype', '--framework', 'cobol'], 2);
    await run(script, ['new', 'web/prototype']);
    await run(script, ['parts', 'web/prototype'], 2);
  });

  test('tab bar, strip, message and slider keep their places on every system', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    await run(script, ['new', 'strip/prototype', '--platform', 'ios,android,web']);
    const index = 'strip/prototype/index.html';
    write(index, read(index).replace('</main>', `<input type="range" aria-label="Volume" min="10" max="30" value="15"></main>
      <button class="fab" aria-label="Add">+</button><div class="toast" role="status">Added</div>
      <div class="strip" role="group" aria-label="Now playing"><a href="#/book"><strong>Rain on Tin</strong><span>Nu Nu Yi</span></a></div>
      <nav class="tabs" aria-label="Main"><a href="#/books" aria-current="page">Books</a><a href="#/book">Book</a><a href="#/book">More</a></nav>`));
    const browser = await launch();
    try {
      const page = await browser.newPage({ width: 402, height: 874 });
      for (const platform of ['ios', 'android', 'web']) {
        await page.goto(`${pathToFileURL(path.join(tmp, index))}?raw&${platform}#/books?platform=${platform}`, { settle: 150 });
        const seen = await page.evaluate(() => {
          const box = (selector) => document.querySelector(`[data-screen=books] ${selector}`).getBoundingClientRect();
          const slider = document.querySelector('input[type=range]');
          const at = () => Number(slider.style.getPropertyValue('--at'));
          const before = at();
          slider.value = 30;
          slider.dispatchEvent(new Event('input', { bubbles: true }));
          const [tabs, strip, fab, toast] = ['.tabs', '.strip', '.fab', '.toast'].map(box);
          return { slider: [before, at()], order: strip.bottom <= tabs.top + 0.5 && fab.bottom <= strip.top && toast.bottom <= strip.top, levels: ['.tabs', '.tabs [aria-current]'].map((selector, i) => getComputedStyle(document.querySelector(selector), i ? '::before' : '::after').zIndex) };
        });
        assert.deepEqual(seen.slider, [0.25, 1], platform);
        assert.ok(seen.order, `${platform}: something lies on the strip or the tab bar`);
        // The capsule of the chosen tab lies on the glass, not under it.
        if (platform === 'ios') assert.deepEqual(seen.levels, ['-2', '-1']);
      }
    } finally {
      await browser.close();
    }
  });

  test('every part of native-parts.md has a name in every framework and a selector the browser reads', { skip: needs.browser }, async () => {
    const { readTable } = await import(pathToFileURL(path.join(designer, 'scripts/lib/native.mjs')));
    const rows = readTable();
    assert.ok(rows.length > 30, `${rows.length} rows`);
    for (const { part, names } of rows) for (const [framework, name] of Object.entries(names)) assert.ok(name, `${part}: ${framework} is empty`);
    const browser = await launch();
    try {
      const page = await browser.newPage({ width: 400, height: 400 });
      assert.deepEqual(await page.evaluate((list) => list.filter((selector) => { try { document.querySelector(selector); return false; } catch { return true; } }), rows.map(({ selector }) => selector)), []);
    } finally {
      await browser.close();
    }
  });

  test('a flow says what must stand on the next screen, and a form cannot be passed by', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    await run(script, ['new', 'sees/prototype']);
    const index = 'sees/prototype/index.html';
    const clean = read(index);
    const confirms = '["book?state=remove", "confirms"]';
    assert.ok(clean.includes(confirms));
    write(index, clean.replace(confirms, '["book?state=remove", "confirms", {"sees": "Removed"}]'));
    await run(script, ['check', 'sees/prototype', '--fast']);
    write(index, clean.replace(confirms, '["book?state=remove", "confirms", {"sees": "Moved to the bin"}]'));
    assert.match(await run(script, ['check', 'sees/prototype', '--fast'], 1), /flow-broken/);
    // A button in the bar that leads on without the form asking for its required field; "Skip" beside the real one is fine.
    const form = (bar) => clean.replace('<main class="stack reading">', `<main class="stack reading"><form id="f" data-go="#/books"><div class="field"><label for="n">Name</label><input id="n" required><p class="error">Write a name</p></div><button class="button">Save</button><a class="button quiet" href="#/books">Skip</a></form>`).replace('data-t-aria-label="back"><i data-icon="back"></i></button></header>', `data-t-aria-label="back"><i data-icon="back"></i></button>${bar}</header>`);
    write(index, form('<button class="icon-button main" aria-label="Save" data-go="#/books"><i data-icon="check"></i></button>'));
    assert.match(await run(script, ['check', 'sees/prototype', '--fast'], 1), /form-silent/);
    write(index, form('<button class="icon-button main" aria-label="Save" type="submit" form="f"><i data-icon="check"></i></button>'));
    await run(script, ['check', 'sees/prototype', '--fast']);
  });

  test('the bundled file opens as the product, and as the board when asked', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    await run(script, ['new', 'send/prototype', '--platform', 'ios,android']);
    const index = 'send/prototype/index.html';
    write(index, read(index).replace('</body>', '<!-- the end --></body>'));
    await run(script, ['bundle', 'send/prototype']);
    await run(script, ['bundle', 'send/prototype', '--board', '--out', 'send/team.html']);
    await run(script, ['bundle', 'send/prototype', '--start', 'nowhere'], 2);
    const browser = await launch();
    try {
      const frames = async (file, width, query = '') => {
        const page = await browser.newPage({ width, height: 900 });
        await page.goto(`${pathToFileURL(path.join(tmp, file))}${query}`, { settle: 400 });
        const seen = await page.evaluate(() => ({ frames: [document, ...[...document.body.children].map((el) => el.shadowRoot)].flatMap((root) => (root ? [...root.querySelectorAll('iframe')] : [])).length, screen: document.querySelector('[data-screen]:not([hidden])')?.dataset.screen ?? null, wide: document.documentElement.scrollWidth > innerWidth + 1 }));
        await page.close();
        return seen;
      };
      assert.deepEqual(await frames('send/prototype.html', 402), { frames: 0, screen: 'books', wide: false }); // on a phone: just the product
      assert.equal((await frames('send/prototype.html', 1280)).frames, 2); // on a computer: one phone for each system
      const board = await frames('send/prototype.html', 1280, '?board');
      assert.ok(board.frames > 4, JSON.stringify(board));
      assert.ok((await frames('send/team.html', 1280)).frames > 4);
    } finally {
      await browser.close();
    }
  });

  test('prototype.mjs starts in Burmese, keeps phrases whole and writes all texts', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    await run(script, ['new', 'burmese/prototype', '--lang', 'my']);
    assert.match(read('burmese/prototype/index.html'), /<html lang="my">[\s\S]*<h1[^>]*>သိမ်းထားသော စာအုပ်များ</);
    assert.match(read('burmese/tokens.json'), /Noto Sans Myanmar/);
    await run(script, ['texts', 'burmese/prototype']);
    assert.match(read('burmese/TEXTS.csv'), /^\ufeffkey,screens,my,en\r\n/);
    assert.match(read('burmese/TEXTS.csv'), /books\.title,books,သိမ်းထားသော စာအုပ်များ,Saved books/);
    const browser = await launch();
    try {
      const page = await browser.newPage({ width: 200, height: 600 });
      await page.goto(`${pathToFileURL(path.join(tmp, 'burmese/prototype/index.html'))}?raw#/books`, { settle: 100 });
      const phrases = await page.evaluate(() => [...document.querySelectorAll('[data-screen=books] h1 whole-phrase')].map((el) => [el.textContent.replaceAll('\u2060', ''), el.getClientRects().length]));
      assert.deepEqual(phrases, [['သိမ်းထားသော', 1], ['စာအုပ်များ', 1]]);
    } finally {
      await browser.close();
    }
  });

  test('tokens.mjs adds a colour of its own only if it can be read', async () => {
    const tokens = path.join(designer, 'scripts/tokens.mjs');
    await run(tokens, ['new', '--accent', '#0f766e', '--out', 'own/tokens.json']);
    await run(tokens, ['add', 'own/tokens.json', 'late', '--light', '#fde68a', '--dark', '#4a3a06', '--carries', 'text']);
    assert.match(await run(tokens, ['build', 'own/tokens.json', '--css', 'own/tokens.css']), /tokens\.css/);
    assert.match(read('own/tokens.css'), /--color-late:/);
    const before = read('own/tokens.json');
    await run(tokens, ['add', 'own/tokens.json', 'odd', '--light', '#ffffff', '--dark', '#000000', '--carries', 'nothing-like-it'], 2);
    assert.equal(read('own/tokens.json'), before);
  });

  test('measuring finds texts that lie on each other, and leaves tall scripts alone', { skip: needs.browser }, async () => {
    write('pile.html', `<!doctype html><html lang="en"><meta charset="utf-8"><title>Pile</title><style>body{margin:20px;font:16px/1.5 sans-serif;width:360px}</style>
      <p>Total sum</p><p style="margin-top:-34px">Price per night</p><p style="line-height:1.5">First line of a text</p><p style="line-height:1.5;margin:0">Second line right under it</p>
      <a href="#x" style="position:absolute;top:200px;left:20px;width:300px;height:60px;z-index:2" aria-label="Open the card"></a><div style="position:absolute;top:210px;left:30px">A card with a link over it</div>
      <input style="position:absolute;top:300px;left:20px;width:120px" aria-label="Search" placeholder="Search for a city, a hotel or a street">`);
    const { measure, prepare } = await import(pathToFileURL(path.join(audit, 'scripts/lib/measure.mjs')));
    const browser = await launch();
    try {
      const page = await browser.newPage({ width: 400, height: 600 });
      await page.goto(path.join(tmp, 'pile.html'));
      await prepare(page);
      const over = (await measure(page, 'texts')).filter((run) => run.over).map((run) => [run.text, run.over.text].sort());
      assert.deepEqual(over, [['Price per night', 'Total sum']]);
      assert.ok((await measure(page, 'clipped')).some((item) => item.text.startsWith('Search for a city')), 'a hint that is longer than its field');
    } finally {
      await browser.close();
    }
  });

  test('walkthrough.mjs keeps one picture of each screen and puts the words beside it', { skip: needs.browser || needs.ffmpeg }, async () => {
    const parts = ['red', 'white', 'blue'].map((color, i) => ['-f', 'lavfi', '-i', `testsrc2=s=360x640:r=10:d=3,drawbox=c=${color}:t=fill:y=${i * 150}:h=300`]).flat();
    const made = spawnSync('ffmpeg', ['-v', 'error', '-y', ...parts, '-filter_complex', '[0]trim=end_frame=1,loop=29:1,setpts=N/10/TB[a];[1]trim=end_frame=1,loop=29:1,setpts=N/10/TB[b];[2]trim=end_frame=1,loop=29:1,setpts=N/10/TB[c];[a][b][c]concat=n=3,fps=10', '-pix_fmt', 'yuv420p', path.join(tmp, 'rec.mp4')], { encoding: 'utf8' });
    assert.equal(made.status, 0, made.stderr);
    write('rec.srt', '1\n00:00:04,000 --> 00:00:05,000\nWhere is the price?\n');
    await run(path.join(audit, 'scripts/walkthrough.mjs'), ['rec.mp4', '--transcript', 'rec.srt', '--out', 'walk']);
    assert.equal(fs.readdirSync(path.join(tmp, 'walk/screens')).length, 3, read('walk/timeline.md'));
    assert.match(read('walk/timeline.md'), /Where is the price\?/);
    assert.ok(fs.readdirSync(path.join(tmp, 'walk')).some((name) => /^said(-\d+)?\.jpg$/.test(name)), 'a sheet of what stood there at each remark');
    await run(path.join(audit, 'scripts/walkthrough.mjs'), ['rec.mp4', '--strip', '0:02-0:04', '--out', 'strip']);
    assert.ok(fs.readdirSync(path.join(tmp, 'strip')).some((name) => /^strip-.*\.jpg$/.test(name)));
  });
});
