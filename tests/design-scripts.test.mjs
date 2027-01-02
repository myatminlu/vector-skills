// Scripts of the UI/UX skills. What needs a browser or ffmpeg is skipped on a machine that has none.
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

import { findBrowser, launch } from '../skills/ui-ux-audit/scripts/lib/browser.mjs';
import { contrast, parseColor, toHex, toOklch } from '../skills/ui-ux-audit/scripts/lib/color.mjs';
import { prepare, textContrast } from '../skills/ui-ux-audit/scripts/lib/measure.mjs';
import { readTranscript } from '../skills/ui-ux-audit/scripts/lib/media.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const audit = path.join(root, 'skills/ui-ux-audit');
const designer = path.join(root, 'skills/ui-ux-designer');
// Spaces and other scripts in a path are normal on the machines of the people who use this.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ux skills ပုံ '));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));

const has = (command, args) => spawnSync(command, args, { stdio: 'ignore' }).status === 0;
/** The test runner of Playwright, where a machine has one: the tests that `tests` writes are run with it. */
const playwright = (() => { try { return createRequire(import.meta.url).resolve('playwright/test'); } catch { return null; } })();
/** Small packages in the place of the network, for the scripts that fetch fonts by name. */
const registry = pathToFileURL(path.join(root, 'tests/fake-registry.mjs')).href;
const needs = {
  browser: (() => { try { return findBrowser() ? false : 'no browser'; } catch { return 'no browser'; } })(),
  ffmpeg: has('ffmpeg', ['-version']) && has('ffprobe', ['-version']) ? false : 'no ffmpeg',
};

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
/** A new prototype with these screens in the place of the example: its first JSON block, the words of other languages, an own script. */
async function draw(folder, screens, { settings = {}, strings = {}, own = '', options = [] } = {}) {
  await run(path.join(designer, 'scripts/prototype.mjs'), ['new', folder, ...options]);
  const index = `${folder}/index.html`;
  const block = (html, id, value) => html.replace(new RegExp(`(<script type="application/json" id="${id}">)[\\s\\S]*?(</script>)`), (all, open, close) => `${open}\n${JSON.stringify(value, null, 2)}\n${close}`);
  const html = block(block(read(index), 'prototype', { device: 'phone', flows: [], ...settings }), 'strings', strings);
  return write(index, `${html.slice(0, html.indexOf('<section'))}${screens}${html.slice(html.lastIndexOf('</section>') + 10).replace('<script src="shell.js">', () => `<script>${own}</script>\n<script src="shell.js">`)}`);
}

/** Waits until what is seen is what should be there. If that does not come, the test shows what was there instead. */
async function comes(look, wanted, message) {
  const end = Date.now() + 8000;
  let seen = await look();
  while (!isDeepStrictEqual(seen, wanted) && Date.now() < end) { await new Promise((resolve) => setTimeout(resolve, 50)); seen = await look(); }
  assert.deepEqual(seen, wanted, message);
}

/**
 * What a check keeps holds only for the browser that it was made with, and Chrome can replace itself by a newer version
 * in the middle of a run. What went wrong is then asked again with the new one; with the same browser it is a fault.
 */
async function withOneBrowser(ask) {
  const version = async () => { const browser = await launch(); await browser.close(); return browser.version; };
  for (let before = await version(); ;) {
    try {
      return await ask();
    } catch (error) {
      const now = await version();
      if (now === before) throw error;
      console.log(`${before} was replaced by ${now}: asked again`);
      before = now;
    }
  }
}

/** A bundled prototype with the guide beside it: what stands there, and presses with the mouse in the guide and in the phones. */
async function openGuide(browser, file, query = '', view = {}) {
  const page = await browser.newPage({ width: 1280, height: 900, ...view });
  await page.goto(`${pathToFileURL(path.join(tmp, file))}${query}`, { settle: 400 });
  /** Runs in the page, with the root of the guide and the documents of its phones. */
  const look = (fn, ...args) => page.evaluate(`(${fn})(document.body.firstElementChild.shadowRoot, [...document.body.firstElementChild.shadowRoot.querySelectorAll('iframe')].map((frame) => frame.contentDocument)${args.map((arg) => `, ${JSON.stringify(arg)}`).join('')})`);
  const guide = {
    page, look,
    places: () => look((guide, phones) => phones.map((doc) => { const view = doc?.defaultView.prototype?.view; return view?.screen ? [view.screen, view.state, view.theme, view.lang].join(' ') : 'not there yet'; })),
    /** The steps of the open flow: ✓ is done, > is next. */
    steps: () => look((guide) => [...guide.querySelectorAll('ol:not([hidden]) li')].map((li) => `${li.classList.contains('done') ? '✓ ' : li.querySelector('[aria-current=step]') ? '> ' : ''}${li.firstChild.innerText}`)),
    async press(words) {
      const at = await look((guide, phones, text) => { const box = [...guide.querySelectorAll('button,label')].find((el) => el.checkVisibility() && el.innerText.replaceAll('\u2060', '').trim() === text)?.getBoundingClientRect(); return box && [box.left + box.width / 2, box.top + box.height / 2]; }, words);
      assert.ok(at, `the guide has no "${words}"`);
      await page.click(...at);
    },
    /** Where an element of a phone stands in the window: left, top, right, bottom. */
    box: (phone, selector) => look((guide, phones, i, css) => {
      const frame = guide.querySelectorAll('iframe')[i];
      const [box, el] = [frame.getBoundingClientRect(), phones[i].querySelector(css).getBoundingClientRect()];
      return [el.left, el.top, el.right, el.bottom].map((at, side) => (side % 2 ? box.top : box.left) + (at * box.width) / frame.offsetWidth);
    }, phone, selector),
    async tap(phone, selector) { const [left, top, right, bottom] = await this.box(phone, selector); await page.click((left + right) / 2, (top + bottom) / 2); },
  };
  // The phones open by themselves, and on a busy machine later than the guide beside them.
  await comes(async () => (await guide.places()).includes('not there yet'), false, 'a phone has not opened');
  return guide;
}

/**
 * A new prototype whose screens are `html`, open in a browser. `ask` gets look(route, read, …args), which shows a route such as
 * "pay?state=sheet&platform=ios&theme=dark" and reads something from the page there, and the page and the browser themselves.
 */
async function drawn(folder, html, ask, { on = '', head = '', script = '' } = {}) {
  await run(path.join(designer, 'scripts/prototype.mjs'), ['new', `${folder}/prototype`, '--platform', 'ios,android,web']);
  const index = `${folder}/prototype/index.html`;
  write(index, read(index).replace('<html lang="en">', `<html lang="en" ${on}>`).replace(/"flows": \[[\s\S]*?\n  \]/, '"flows": []').replace('</head>', `${head}</head>`)
    .replace(/<section [\s\S]*<\/section>/, () => html).replace('<script src="shell.js">', () => `<script>${script}</script>\n<script src="shell.js">`));
  const browser = await launch();
  try {
    const page = await browser.newPage({ width: 402, height: 874, reducedMotion: true }); // nothing is caught halfway
    let times = 0;
    await ask(async (route, look, ...args) => {
      times += 1; // another address each time, or the browser only moves within the page that is open
      await page.goto(`${pathToFileURL(path.join(tmp, index))}?raw&${times}#/${route}`, { settle: 150 });
      return page.evaluate(look, ...args);
    }, page, browser);
  } finally {
    await browser.close();
  }
}

/** A dark red brand, stronger than the tokens of both themes. */
const redBrand = '<style>:root:root:root { --color-accent: #8b1a2b; --color-on-accent: #fff; --color-accent-text: light-dark(#8b1a2b, #f2a6ad); }</style>';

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
    // The team that gets these files does not have the scripts.
    for (const file of ['tokens.json', 'tokens.css', 'theme.css', 'theme.ts']) assert.doesNotMatch(read(`tok/${file}`), /\.mjs/, file);
    assert.match(read('tok/tokens.css'), /^\/\* Generated from tokens\.json\./);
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

  test('rules.mjs names every rule once, gives the chosen ones in full, and puts each into the notebook as a box', async () => {
    const rules = path.join(audit, 'scripts/rules.mjs');
    const names = await run(rules, []);
    const listed = [...names.matchAll(/^ {2}([PW]\d+) +(\S.*)$/gm)].map(([, id]) => id);
    const written = ['product-patterns.md', 'work-tools.md'].flatMap((book) => [...fs.readFileSync(path.join(audit, 'references', book), 'utf8').matchAll(/^- \*\*([PW]\d+) · /gm)].map(([, id]) => id));
    assert.deepEqual(listed, written, 'every rule of both books, in their order');
    assert.equal(new Set(listed).size, listed.length);
    assert.ok(names.length < 9000, 'the names alone are short enough to read them all');

    const two = await run(rules, ['p2,W30']);
    assert.match(two, /\*\*P2 · [^]*\*Check:\*[^]*\*\*W30 · [^]*- \[ \] P2 A personal page keeps the frame\. Do: signed out, click every menu entry\.\n- \[ \] W30 Money and history are never rewritten\. Do: …/);
    assert.match(await run(rules, ['--find', 'PRICE']), / P71 [^]* W44 /, 'in both books, however it is written');
    await run(rules, ['--find', 'quokka'], 1);
    assert.match(await run(rules, ['P2', 'P999'], 2), /no rule P999\. There are P1 to P\d+ and W1 to W\d+/);
    await run(rules, ['--notes', 'book/new.md'], 2);

    await run(rules, ['P2', '--notes', 'book/new.md']); // there was none
    assert.match(read('book/new.md'), /^# Notes\n\n## Leads\n\n## Rules\n\n- \[ \] P2 /);
    // What stands in a notebook stays, also in one from Windows, and a rule that was done is not asked again.
    write('book/notes.md', ['For: they change the page.', '', '## Leads', '- [ ] the menu is gone', '', '## Rules', '- [x] P2 A personal page keeps the frame → fine', '', '## Findings', '- [ ] 1 sideways', ''].join('\r\n'));
    assert.match(await run(rules, ['P2', 'P14', '--notes', 'book/notes.md']), /\nP14 stands as open box in/);
    assert.match(read('book/notes.md'), /^For: they change the page\.\r\n\r\n## Leads\r\n- \[ \] the menu is gone\r\n\r\n## Rules\r\n- \[x\] P2 A personal page keeps the frame → fine\r\n- \[ \] P14 [^\r\n]+\r\n\r\n## Findings\r\n- \[ \] 1 sideways\r\n$/);
    const before = read('book/notes.md');
    assert.match(await run(rules, ['P2', 'P14', '--notes', 'book/notes.md']), /stand in book[\\/]notes\.md already/);
    assert.equal(read('book/notes.md'), before);
  });

  test('report.mjs --check asks for what a page to be changed needs, and names what the notebook left open', async () => {
    const example = JSON.parse(fs.readFileSync(path.join(audit, 'assets/findings.page.json'), 'utf8'));
    for (const { evidence } of [...example.findings, ...example.pages]) for (const e of evidence ?? []) { delete e.mark; write(`change/${e.image}`, 'picture'); }
    const check = async (name, change, expected, says, notes) => {
      const data = structuredClone(example);
      change(data);
      write(`change/${name}/findings.json`, JSON.stringify(data).replaceAll('"shots/', '"../shots/'));
      if (notes) write(`change/${name}/notes.md`, notes);
      assert.match(await run(path.join(audit, 'scripts/report.mjs'), [`change/${name}/findings.json`, '--check'], expected), says, name);
    };
    await Promise.all([
      check('example', () => {}, 0, /^(! finding 4: no evidence[^\n]*\n)?4 findings, complete\.\s*$/),
      check('empty', (data) => { data.pages = [{ title: 'Home' }]; }, 1, /page 1 \("Home"\): needs "evidence", "parts" or "texts"/),
      check('after', (data) => { for (const e of data.pages[0].evidence) delete e.after; }, 0, /page 1 .*no picture of the page after the changes/),
      check('part', (data) => { delete data.pages[0].parts[1].part; }, 1, /each of "parts" needs "part"/),
      check('why', (data) => { delete data.pages[0].parts[1].why; }, 0, /no "why" for "Prices"/),
      check('where', (data) => { delete data.pages[0].texts[0].where; }, 1, /each of "texts" needs "where"/),
      check('lost', (data) => { data.pages[0].texts[0].finding = '9'; }, 1, /"9" is referred to and does not exist/),
      check('picture', (data) => { data.pages[0].evidence[0].image = 'shots/nowhere.png'; }, 1, /page 1 .*picture not found/),
      check('open', () => {}, 0, /notes\.md: not finished: "the menu is gone", "P14 Back goes one step out"[^\n]*\n! notes\.md: ticked without → and what came out: "P2 done/s,
        '## Leads\n- [ ] the menu is gone\n  after `Get started`\n- [x] the price has no comma\n      → everywhere, finding 3\n## Rules\n- [x] P2 done\n- [ ] P14 Back goes one step out\n- a line without a box\n'),
      check('closed', () => {}, 0, /^(?![^]*notes\.md)/, '## Leads\n- [x] the menu is gone -> finding 2\n\nNo box here: [ ] or there - [ ].\n'),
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

  test('report.mjs shows a page to be changed as a whole: today beside after, its new order, every text', { skip: needs.browser }, async () => {
    write('home/index.html', '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Hill</title><style>body{margin:16px;font:16px/1.5 sans-serif}a{display:inline-block;padding:12px 0}main{min-height:1400px}</style><main><h1>Unlock the power of sharing</h1><p>A community platform for everybody.</p><a href="#join">Get started</a></main>');
    const shoot = (name, ...rest) => run(path.join(audit, 'scripts/page-audit.mjs'), ['home/index.html', '--name', name, '--out', 'home', '--widths', '390,1280', '--no-focus', ...rest]);
    await shoot('home');
    await shoot('after', '--eval', 'document.querySelector("h1").textContent = "Borrow a ladder for 3,000 Ks a day"; document.querySelector("a").textContent = "See the tools"');
    const example = JSON.parse(fs.readFileSync(path.join(audit, 'assets/findings.page.json'), 'utf8'));
    for (const e of example.findings[1].evidence) e.image = 'shots/home-390-first-screen.png';
    write('home/findings.json', JSON.stringify(example));
    assert.doesNotMatch(await run(path.join(audit, 'scripts/report.mjs'), ['home/findings.json', '--out', 'home/out', '--font', 'none']), /page 1 /);
    const md = read('home/out/report.md');
    const browser = await launch();
    try {
      const page = await browser.newPage({ width: 1100, height: 900 });
      await page.goto(path.join(tmp, 'home/out/report.html'));
      const seen = await page.evaluate(() => {
        const cells = (table) => [...table.rows].map((row) => [...row.cells].map((cell) => cell.innerText.trim().replaceAll('\u00a0', ' ')));
        const under = (words) => cells([...document.querySelectorAll('h2, h3')].find((el) => el.innerText.trim() === words).parentElement.querySelectorAll('table')[words === 'Every text that changes' ? 1 : 0]);
        const sides = [...document.querySelectorAll('.two.all > *')].map((side) => ({ name: side.querySelector('h3, h4').innerText.trim(), left: side.getBoundingClientRect().left, figures: [...side.querySelectorAll('figcaption')].map((el) => el.innerText.trim().replace(/\s+/g, ' ')) }));
        return { headings: [...document.querySelectorAll('h2')].map((el) => el.innerText.trim()), worst: under('What goes wrong today'), order: under('New order of the parts'), texts: under('Every text that changes'), sides };
      });
      assert.equal(seen.headings.indexOf('The home page after the changes'), seen.headings.indexOf('What goes wrong today') + 1, 'right behind page 1');
      assert.deepEqual(seen.worst[1], ['1', 'The first screen does not say what this is, where it is, or what it costs.', 'The first line says it: “Borrow a ladder for 3,000 Ks a day”.'], 'the change stands beside what goes wrong');
      assert.deepEqual(seen.order.map((row) => row.slice(0, 3)), [['', 'Part', 'Today'], ['1', 'What it is, for how much, where', '1'], ['2', 'Prices', '4'], ['3', 'How to borrow and bring back', 'new'], ['4', 'What others say', '2'], ['–', 'Partners', '3']]);
      assert.match(seen.order[5][3], /^Taken out: /);
      assert.deepEqual(seen.texts[3], ['2', 'Button', '“Get started”', '“See the tools”']);
      assert.equal(seen.texts[4][2], 'new', 'a text that is not there yet');
      const [today, after] = seen.sides;
      assert.deepEqual([today.name, after.name], ['Today', 'After the change']);
      assert.ok(after.left > today.left + 200, 'side by side');
      assert.deepEqual([today.figures, after.figures].map((list) => list.map((text) => text.match(/^Fig\. (\d+)/)[1])), [['1', '2'], ['3', '4']]);
      // The numbers of the pictures are the same in both forms, and the first finding goes on counting.
      assert.match(md, /## The home page after the changes[^]*Fig\. 1: Nobody can see[^]*Fig\. 4: The same on a computer[^]*\| – \| Partners \| 3 \| Taken out: [^]*\| Button \(2\) \| `Get started` \| `See the tools` \|[^]*Fig\. 5: The first screen on a phone/);
    } finally {
      await browser.close();
    }
    assert.match(await run(path.join(audit, 'scripts/page-audit.mjs'), ['home/out/report.html', '--out', 'home/own', '--widths', '390,1280', '--no-focus']), /report: 0 signals to check/, 'the report passes its own audit');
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
    assert.match(await run(path.join(audit, 'scripts/report.mjs'), ['tongue/my.json', '--out', 'tongue/own', '--no-pdf', ...letters('Brand-Regular.ttf', 'gone.ttf')], 2), /there is no file tongue[\\/]gone\.ttf/);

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

  test('what is held back never reaches the server, also when the page closes and tries again at once', { skip: needs.browser }, async () => {
    const got = [];
    const presses = { plain: "fetch('/plain', { method: 'POST' })", again: "(function go() { fetch('/again', { method: 'POST' }).catch(go); })()", says: "fetch('/says', { method: 'POST' }).catch(() => { alert('Not sent'); fetch('/says', { method: 'POST' }); })", beacon: "fetch('/beacon', { method: 'POST', keepalive: true })" };
    const server = http.createServer((request, response) => {
      if (request.method === 'POST') got.push(request.url);
      response.writeHead(200, { 'content-type': 'text/html' }).end(`<button onclick="${presses[request.url.slice(1)] ?? ''}">Send</button>`);
    });
    await new Promise((resolve) => { server.listen(0, resolve); });
    const browser = await launch();
    try {
      await Promise.all(Object.keys(presses).map(async (kind) => {
        for (let i = 0; i < 5; i += 1) {
          const page = await browser.newPage({ width: 400, height: 300 });
          await page.goto(`http://localhost:${server.address().port}/${kind}`, { settle: 0 });
          const held = page.waitFor('Fetch.requestPaused');
          await page.call('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
          await page.evaluate(() => { document.querySelector('button').click(); });
          await held;
          await page.close();
        }
      }));
      await new Promise((resolve) => { setTimeout(resolve, 500); });
      assert.deepEqual(got, []);
    } finally {
      await browser.close();
      server.closeAllConnections();
      server.close();
    }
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

  test('page-audit.mjs asks a control again when a script has just drawn it anew, and names those that are drawn anew each time', { skip: needs.browser }, async () => {
    write('anew.html', `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Books</title><style>
      body{margin:16px;font:16px/1.5 sans-serif;color:#222;background:#fff}a,button{display:inline-block;min-height:48px;padding:12px;font:inherit;color:#114;background:#fff;border:1px solid #555}:focus-visible{outline:3px solid #1a4fa0}</style>
      <h1>Books</h1><nav></nav><p id="mine"></p><p id="ends"></p><p id="help"></p><button>Pay now</button><script>
      const [menu, mine, ends, help] = ['nav', '#mine', '#ends', '#help'].map((name) => document.querySelector(name));
      const draw = () => { menu.innerHTML = '<a href="#a">All books</a> <a href="#b">Log in</a>'; };
      const own = () => { mine.innerHTML = '<button>My shelf</button>'; };
      const end = () => { ends.innerHTML = '<button>Terms</button> <button>Sign out</button>'; };
      const helps = () => { help.innerHTML = '<button>Call us</button> <button>Write to us</button>'; };
      draw(); own(); end(); helps();
      menu.addEventListener('focusin', ({ target }) => { if (target.textContent === 'Log in' && !window.told) { window.told = true; setTimeout(draw, Number(new URLSearchParams(location.search).get('after'))); } });
      mine.addEventListener('focusin', () => queueMicrotask(own));
      ends.addEventListener('focusin', ({ target }) => { if (target.textContent === 'Sign out') setTimeout(end, 5); });
      help.addEventListener('focusin', ({ target }) => { if (target.textContent === 'Write to us') helps(); });</script></html>`);
    // At once, before anybody can ask; while the pictures are taken; and when the next Tab is due.
    const waits = [0, 40, 150];
    await run(path.join(audit, 'scripts/page-audit.mjs'), ['--out', 'anew', '--widths', '1280', ...waits.map((ms) => `${pathToFileURL(path.join(tmp, 'anew.html'))}?after=${ms}`)]);
    const { pages } = JSON.parse(read('anew/signals.json'));
    assert.equal(pages.length, waits.length);
    for (const { signals, facts } of pages) {
      assert.deepEqual(signals.map(({ check, text }) => `${check} ${text}`), ['focus-trap My shelf', 'focus-trap Sign out', 'focus-trap Write to us'], read('anew/signals.md'));
      assert.deepEqual(facts.focusOrder, ['All books', 'Log in', 'My shelf', 'Terms', 'Sign out', 'Call us', 'Write to us', 'Pay now']);
    }
    assert.match(read('anew/signals.md'), /a script draws it anew each time it gets the focus: nobody can press it by keyboard or get past it/);
  });

  test('page-audit.mjs sees when Tab was thrown back because a script drew the control anew just before', { skip: needs.browser }, async () => {
    // Drawn anew as the key goes down: always between the look at the control and the Tab that leaves it, however slow the machine is.
    write('late.html', `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Books</title><style>
      body{margin:16px;font:16px/1.5 sans-serif;color:#222;background:#fff}button{min-height:48px;padding:12px;font:inherit;color:#114;background:#fff;border:1px solid #555}:focus-visible{outline:3px solid #1a4fa0}</style>
      <h1>Books</h1><p id="once"></p><p id="always"></p><button>Pay now</button><script>
      const draw = (id, names) => { document.querySelector(id).innerHTML = names.map((name) => '<button>' + name + '</button>').join(' '); };
      draw('#once', ['All books', 'Log in']); draw('#always', ['Terms', 'Sign out']);
      addEventListener('keydown', ({ key }) => {
        if (key !== 'Tab') return;
        const at = document.activeElement.textContent;
        if (at === 'Log in' && !window.told) { window.told = true; draw('#once', ['All books', 'Log in']); }
        if (at === 'Sign out') draw('#always', ['Terms', 'Sign out']);
      }, true);</script></html>`);
    await run(path.join(audit, 'scripts/page-audit.mjs'), ['late.html', '--out', 'late', '--widths', '1280']);
    const [{ signals, facts }] = JSON.parse(read('late/signals.json')).pages;
    assert.deepEqual(facts.focusOrder, ['All books', 'Log in', 'Terms', 'Sign out', 'Pay now']);
    assert.deepEqual(signals.map(({ check, text }) => `${check} ${text}`), ['focus-trap Sign out'], read('late/signals.md'));
  });

  test('page-audit.mjs says each fault once, takes no hidden line, text cursor or name in a sentence for one, and tells a refused page from the product', { skip: needs.browser }, async () => {
    const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Parts</title><style>
      body{margin:16px;font:16px/1.5 sans-serif;color:#222;background:#fff}ul{list-style:none;padding:0}li{padding:12px 0}[id^=row]{color:#8c8c8c}.small-print{color:#8c8c8c;font-size:14px}
      .card{width:280px;border:1px solid #555;padding:12px}.about{height:3em;line-height:1.5em;overflow:hidden}.by{margin:0}#find{font:inherit;min-height:48px;outline:0;border:1px solid #555}
      button{font:inherit;padding:0;border:0;background:none;color:#114;text-decoration:underline}</style>
      <h1>Parts</h1><label for="find">Find a part</label> <input id="find" type="search">
      <ul>${['Bolts', 'Nuts', 'Rings', 'Pins'].map((name, i) => `<li>${name} <span id="row-${i + 1}-note">${name} of plain steel</span></li>`).join('')}</ul>
      <div class="card"><div class="about">A bolt for wooden beams, galvanised, with a square neck, a round head, a washer and a nut, sold in boxes of fifty.</div><p class="by">Forge and Sons</p></div>
      <p><span>We send heavy parts on Tuesdays, see</span> <button>delivery days</button>.</p><pre><code>stock.<button>find</button>(4)
stock.<button>take</button>(4)</code></pre><div>Address: <button>Change</button></div><p class="small-print">Prices without tax</p><script>fetch('/api/stock?key=not-for-a-report')</script></html>`;
    const server = http.createServer((request, response) => {
      if (request.url.startsWith('/api')) response.writeHead(500).end();
      else if (request.url === '/closed') response.writeHead(403, { 'content-type': 'text/html' }).end('<!doctype html><html lang="en"><title>One moment</title><h1>Are you a person?</h1></html>');
      else response.setHeader('content-type', 'text/html').end(page);
    });
    await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    try {
      const url = `http://127.0.0.1:${server.address().port}`;
      const said = await run(path.join(audit, 'scripts/page-audit.mjs'), [`${url}/parts`, 'http://127.0.0.1:1/', `${url}/closed`, '--widths', '390,1280', '--out', 'once'], 2);
      assert.match(said, /✖ http:\/\/127\.0\.0\.1:1\/: Could not open[^\n]*\n/);
      assert.match(said, /closed: \d+ signals to check[^\n]*\n✖ The server answered 403: what is measured here is its error page or a check for robots/);
      const [{ signals, facts }, closed] = JSON.parse(read('once/signals.json')).pages;
      const of = (check) => signals.filter((signal) => signal.check === check), about = read('once/signals.md');
      assert.deepEqual([facts.status, closed.facts.status], [200, 403]);
      const [pale, ...more] = of('contrast');
      assert.deepEqual([pale.places, pale.also, more], [5, ['Nuts of plain steel', 'Rings of plain steel', 'Pins of plain steel', 'Prices without tax'], []], about);
      assert.deepEqual(of('text-on-text'), [], about);
      assert.deepEqual(of('clipped-text').map(({ measured }) => measured.replace(/\d+/g, 'n')), ['n of n lines are hidden'], about);
      assert.match(of('large-text').map(({ text, measured }) => `${text}: ${measured}`).join(), /A bolt for wooden[^:]*: \d of \d lines are hidden at 200 %/, about);
      assert.deepEqual([of('focus-invisible'), facts.cursorOnly], [[], ['#find']], about);
      assert.deepEqual(of('target-small-for-touch').concat(of('target-too-small')).map(({ text }) => text), ['Change'], about);
      assert.deepEqual(of('page-error').map(({ measured }) => measured), [`request: 500 ${url}/api/stock`], about);
      assert.doesNotMatch(about + read('once/signals.json'), /not-for-a-report/);
    } finally {
      server.close();
    }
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

  test('the tests ask for each thing once, press nothing that belongs to somebody else, and say what they need', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    const screens = (mark) => `<section data-screen="who" data-title="Who are you"${mark}><header class="top"><h1 class="text-title">Who are you</h1></header>
      <main class="stack"><a class="button" href="#/boats">I come along</a><a class="button second" href="#/bridge">I steer the boat</a></main></section>
    <section data-screen="bridge" data-title="Bridge"><header class="top"><h1 class="text-title">On the bridge</h1></header><main class="stack"><p>Twelve people today</p></main></section>
    <section data-screen="boats" data-title="Boats" data-states="ready, chosen">
      <header class="top"><h1 class="text-title">Boats</h1></header>
      <main class="stack">
        <p${mark}>Sample week</p>
        <ul class="list"><li><button data-press="early"><span class="grow">Small boat</span><span>6:30</span></button></li><li><button data-press="late"><span class="grow">Small boat</span><span>9:15</span></button></li></ul>
        <p data-when="chosen"><span>Deck 2</span>, <strong>places 5 and 6</strong></p>
        <fieldset class="field" data-slot><legend>Who comes</legend></fieldset>
        <button class="button" data-when="chosen" data-go="#/pay">Continue</button>
      </main></section>
    <section data-screen="pay" data-title="Payment" data-states="open, sheet, paying, refused, paid">
      <header class="top"><h1 class="text-title">Payment</h1></header>
      <main class="stack">
        <div class="notice" role="alert" data-when="refused"><strong>The bank says no</strong><p>Nothing was paid.</p></div>
        <div class="notice" role="status" data-when="paid"><strong>Paid. See you on board.</strong><p>A message is on its way.</p></div>
        <button class="button wide" data-only="ios" data-when="open, refused" data-go="#/pay?state=sheet">Pay with your iPhone</button>
        <button class="button wide" data-only="android" data-when="open, refused" data-go="#/pay?state=sheet">Pay with your phone</button>
        <p data-when="paying" data-after="300 #/pay?state=paid">One moment</p>
      </main>
      <dialog data-when="sheet" aria-label="Sheet of the phone"${mark}><button class="button" data-go="#/pay?state=paying">Confirm it there</button></dialog></section>`;
    // Drawn by a script of its own after each step, so nobody finds it by opening the screen.
    const own = `document.addEventListener('click', (event) => { if (event.target.closest('[data-press]')) window.prototype.go('#/boats?state=chosen'); });
      document.addEventListener('screen', ({ detail }) => { const slot = document.querySelector('[data-slot]'); if (detail.screen === 'boats') slot.innerHTML = '<legend>Who comes</legend>' + (detail.state === 'chosen' ? '<div class="segments"><label><input type="radio" name="who" id="solo">Alone</label><label><input type="radio" name="who" id="both">Not alone</label></div>' : ''); });`;
    const pays = [['pay?state=sheet', 'confirms'], ['pay?state=paying', 'the bank says yes', { sees: 'See you on board' }], ['pay?state=paid']];
    const flows = [
      { name: 'Two places', steps: [['who', 'says who they are'], ['boats', 'takes the late boat', { press: '[data-press=late]', sees: 'Deck 2, places 5 and 6' }], ['boats?state=chosen', 'goes on', { type: { solo: true } }], ['pay', 'pays'], ...pays] },
      { name: 'The bank says no', steps: [['pay', 'the bank refuses', { outside: true }], ['pay?state=refused', 'pays again'], ...pays] },
      { name: 'Only looks', steps: [['boats', 'takes the early boat', { press: '6:30' }], ['boats?state=chosen']] },
      { name: 'The other side', steps: [['who', 'says who they are'], ['bridge']] },
    ];
    const writeAll = async (name, mark) => {
      await draw(`${name}/prototype`, screens(mark), { own, settings: { platforms: ['ios', 'android'], start: 'who', flows }, options: ['--platform', 'ios,android'] });
      return run(script, ['tests', `${name}/prototype`, '--app', 'com.example.boats', '--url', 'http://localhost:3000']);
    };
    const out = await writeAll('sheets', ' data-only-model');
    const [buys, refused, looks, steers] = ['01-two-places', '02-the-bank-says-no', '03-only-looks', '04-the-other-side'].map((name) => read(`sheets/tests/${name}.yaml`));
    const web = read('sheets/tests/flows.spec.ts');
    // A row is found by the words only it has; what stands in two elements is two texts.
    assert.match(buys, /- tapOn: "\.\*9:15\.\*"\n- assertVisible: "Deck 2\.\*"\n- assertVisible: "\.\*places 5 and 6\.\*"\n/, buys);
    assert.match(web, /getByRole\("button", \{ name: "9:15" \}\)\.first\(\)\.click\(\);/);
    // The message is new and the flow asks for it too: once is enough.
    assert.match(buys, /# the bank says yes\n- assertVisible: "Paid\\\\\. See you on board\\\\\.\.\*"\n$/, buys);
    // The field that the script drew, by its whole name, because "Not alone" holds it too; its label lies on it.
    assert.match(web, /getByLabel\("Alone", \{ exact: true \}\)[^\n]+check\(\{ force: true \}\)/, web);
    // Each phone has a button of its own.
    assert.match(buys, /platform: iOS\n {4}commands:\n {6}- tapOn: "Pay with your iPhone"\n- runFlow:\n {4}when:\n {6}platform: Android\n {4}commands:\n {6}- tapOn: "Pay with your phone"\n/, buys);
    // Nothing of the sheet of the phone, and no word that only the prototype shows.
    for (const text of [buys, refused, web]) assert.doesNotMatch(text, /Confirm it there|Sample week|One moment/);
    assert.match(buys, /# Not pressed: "Sheet of the phone"\./);
    // What has to be true first stands at the top, and only where something has to.
    assert.match(buys, /^# "Sheet of the phone" belongs to somebody else [^\n]+\nappId: /);
    assert.doesNotMatch(buys, /openLink/);
    assert.match(refused, /^# This flow needs a test build [^\n]+\n# - It starts on "Payment"\.\n# - Nobody presses anything for this[^\n]+: the bank refuses\.\n/);
    assert.match(refused, /# - openLink:/);
    assert.match(refused, /# Nobody presses anything here\.\n- assertVisible: "The bank says no\.\*"\n/, refused);
    assert.match(looks, /^appId: com\.example\.boats\n/);
    assert.match(out, /3 of 4 begin with a comment/);
    // The product does not have the page that asks which side somebody is on. A test begins behind it.
    for (const text of [buys, steers, web]) assert.doesNotMatch(text, /who they are|I come along|I steer/i);
    assert.match(buys, /clearState: true\n- assertVisible: "Boats"\n/, buys);
    assert.match(steers, /^# This flow needs a test build [^\n]+\n# - It starts on "Bridge"\.\nappId: [\s\S]+\n- assertVisible: "On the bridge"\n$/, steers);
    // A sheet that is not marked is a part of the product.
    await writeAll('sheets-own', '');
    for (const pressed of ['I come along', 'Confirm it there']) assert.ok(read('sheets-own/tests/01-two-places.yaml').includes(`- tapOn: "${pressed}"\n`), pressed);
    assert.doesNotMatch(read('sheets-own/tests/01-two-places.yaml'), /^#/);
  });

  test('prototype.mjs finds what breaks a flow', { skip: needs.browser }, async () => {
    await shop('walk-bad', true);
    const out = await run(path.join(designer, 'scripts/prototype.mjs'), ['check', 'walk-bad/prototype', '--fast'], 1);
    for (const kind of ['covered', 'flow-broken', 'form-silent', 'form-no-button', 'escape', 'over-budget']) assert.ok(out.includes(`${kind} `), `${kind} was not found\n${out}${read('walk-bad/review/check.md')}`);
  });

  test('the pictures of the check show the phone whole in every state, and what came from an older version is named', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    const words = '<header class="top"><h1>Seats</h1></header><main class="stack"><p>Two seats are free.</p><p data-when="done" role="status">Both are yours.</p><button class="button wide" data-go="#/seats?state=sheet">Take both</button></main>';
    await draw('whole/prototype', `<section data-screen="seats" data-title="Seats" data-states="ready, sheet, done">${words}
      <dialog data-when="sheet" aria-labelledby="sure"><h2 id="sure">Take both seats?</h2><button class="button wide" data-go="#/seats?state=done">Take them</button></dialog></section>`, { settings: { platforms: ['ios', 'android'] }, options: ['--platform', 'ios,android'] });
    // A folder that only leads elsewhere is read as well, one that leads into itself only once.
    write('pictures of the hall/plan.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
    fs.symlinkSync(path.join(tmp, 'pictures of the hall'), path.join(tmp, 'whole/prototype/hall'), 'junction');
    fs.symlinkSync(path.join(tmp, 'whole/prototype'), path.join(tmp, 'whole/prototype/again'), 'junction');
    await run(script, ['check', 'whole/prototype', '--no-dark']);
    assert.doesNotMatch(read('whole/review/check.md'), /of this version/);
    const browser = await launch();
    try {
      const page = await browser.newPage({ width: 100, height: 100 });
      for (const system of ['phone', 'android']) for (const state of ['ready', 'sheet', 'done']) {
        const file = path.join(tmp, `whole/review/screens/${system}/seats-${state}.jpg`);
        const { clock, lines } = await page.evaluate(async (data) => {
          const image = new Image();
          image.src = `data:image/jpeg;base64,${data}`;
          await image.decode();
          const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d');
          canvas.drawImage(image, 0, 0);
          const dark = (...area) => { const { data: pixels } = canvas.getImageData(...area); return Array.from({ length: pixels.length / 4 }, (_, i) => pixels[i * 4] + pixels[i * 4 + 1] + pixels[i * 4 + 2] < 240); };
          const column = dark(image.width / 2, image.height - 24, 1, 24);
          return { clock: dark(20, 4, 70, 44).filter(Boolean).length > 20, lines: column.filter((is, i) => is && !column[i - 1]).length };
        }, fs.readFileSync(file).toString('base64'));
        assert.deepEqual([clock, lines], [true, 1], `${system}, ${state}: the clock, and one line at the lower edge`);
      }
    } finally {
      await browser.close();
    }
    fs.appendFileSync(path.join(tmp, 'whole/prototype/guide.js'), '\n// changed');
    await run(script, ['check', 'whole/prototype', '--no-dark', '--fast']);
    assert.match(read('whole/review/check.md'), /is not the one of this version: copy [^\n]*guide\.js/);
    fs.rmSync(path.join(tmp, 'whole/prototype/guide.js'));
    fs.appendFileSync(path.join(tmp, 'whole/prototype/shell.js'), '\n// changed');
    await run(script, ['check', 'whole/prototype', '--no-dark', '--fast']);
    assert.match(read('whole/review/check.md'), /are not those of this version: copy [^\n]*shell\.js and guide\.js/);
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

    await withOneBrowser(async () => {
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
    });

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
    // One framework, and still two columns: many of its parts have another name on each system.
    await run(script, ['parts', 'phones/prototype', '--framework', 'expo', '--out', 'phones/expo.md']);
    assert.match(read('phones/expo.md'), /\| iPhone: Expo \| Android: Expo \|/);
    assert.match(read('phones/expo.md'), /\| Button that destroys \| book \| `Button` with `role="destructive"`[^|]+\| `Button` with `error`[^|]+\|/);
    assert.match(read('phones/expo.md'), /\| Top bar with a title \| [^|]+ \| the header of `Stack`[^|]+ \| the same \|/);
    await run(script, ['parts', 'phones/prototype', '--framework', 'flutter', '--out', 'phones/flutter.md']);
    assert.match(read('phones/flutter.md'), /\| Part \| Where \| iPhone and Android: Flutter \|\n/);
    // The framework may stand in the prototype itself, where the styles of the systems can read it too.
    write(index, read(index).replace('<html lang="en"', '<html lang="en" data-framework="expo"'));
    await run(script, ['parts', 'phones/prototype', '--out', 'phones/named.md']);
    assert.equal(read('phones/named.md'), read('phones/expo.md'));
    await run(script, ['parts', 'phones/prototype', '--framework', 'cobol'], 2);
    await run(script, ['new', 'web/prototype']);
    await run(script, ['parts', 'web/prototype'], 2);
  });

  test('Back is wrong only on a page that a tab opens, and a sheet has its button in an own part too', { skip: needs.browser }, async () => {
    const back = '<button class="icon-button" data-go="back" aria-label="Back"><i data-icon="back"></i></button>';
    const bar = (title, before = '') => `<header class="top">${before}<h1 class="text-title">${title}</h1></header>`;
    const tabs = (current = '') => `<nav class="tabs" aria-label="Main" data-use="tabs"${current}></nav>`;
    await draw('back/prototype', `<template data-part="tabs"><a href="#/days"><i data-icon="house"></i>Days</a><a href="#/saved"><i data-icon="bookmark"></i>Saved</a><a href="#/help"><i data-icon="info"></i>Help</a></template>
    <section data-screen="days" data-title="Days">${bar('Days')}<main class="stack"><a class="button" href="#/day">Friday</a></main>${tabs()}</section>
    <section data-screen="day" data-title="One day" data-states="ready, wheel, words, wallet">${bar('Friday', back)}<main class="stack"><p>Two boats</p></main>${tabs(' data-current="days"')}
      <dialog data-when="wheel" aria-label="Time"><div data-own="wheel"><button class="button" data-go="#/day">Done</button></div></dialog>
      <dialog data-when="words" aria-label="Words"><p>The boat leaves at nine.</p></dialog>
      <dialog data-when="wallet" aria-label="Sheet of the phone" data-only-model><p>Drawn for trying out</p></dialog></section>
    <section data-screen="saved" data-title="Saved">${bar('Saved', back)}<main class="stack"><p>Nothing</p></main>${tabs()}</section>
    <section data-screen="help" data-title="Help">${bar('Help')}<main class="stack"><p>Call us</p></main>${tabs()}</section>`, { settings: { platforms: ['ios', 'android'], start: 'days' }, options: ['--platform', 'ios,android'] });
    await run(path.join(designer, 'scripts/prototype.mjs'), ['check', 'back/prototype', '--fast']);
    const found = (sign) => read('back/review/check.md').split('\n').filter((line) => line.includes(sign));
    assert.equal(found('Back on a main page').length, 1, read('back/review/check.md'));
    assert.match(found('Back on a main page')[0], /saved/);
    assert.doesNotMatch(found('Back on a main page')[0], /\bday\b/);
    assert.equal(found('a sheet without a button').length, 1, read('back/review/check.md'));
    assert.match(found('a sheet without a button')[0], /words/);
    assert.doesNotMatch(found('a sheet without a button')[0], /wheel|wallet/);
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
        const seen = await page.evaluate(async () => {
          // The shell measures the tab bar in the first frame, and a busy machine takes its time to draw one.
          await new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); });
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

  test('a message that comes by itself covers no control: not in a bar, not in the tabs, not the last one of a long page', { skip: needs.browser }, async () => {
    const tabs = '<nav class="tabs" aria-label="Main"><a href="#/plain" aria-current="page"><i data-icon="house"></i><span>Home</span></a><a href="#/bar"><i data-icon="film"></i><span>Films</span></a></nav>';
    const bar = '<div class="bar"><p class="grow"><span>Row F, seats 5 and 6</span><strong>£19.00</strong></p><button class="button wide" type="button">Pay</button><button class="button second wide" type="button">Pay later</button></div>';
    const screen = (name, foot) => `<section data-screen="${name}" data-title="${name}" data-states="ready, sheet"><header class="top"><h1>${name}</h1></header>
      <main class="stack"><p style="height: 1200px">A long page</p><button class="button wide last" type="button">The last one</button></main><div class="toast" role="status">Kept for you</div>${foot}</section>`;
    /** Which controls the message lies on, with the page scrolled to its end, and whether the bar stands above the tabs. */
    const covered = async () => {
      const root = document.querySelector('[data-screen]:not([hidden])');
      const steady = () => new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 60))); });
      const box = (el) => el?.getBoundingClientRect();
      const lies = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
      const under = () => [...root.querySelectorAll('.button, .tabs a')].filter((el) => lies(box(root.querySelector('.toast')), box(el))).map((el) => el.textContent.trim());
      await steady();
      const above = () => { const [low, high] = [box(root.querySelector('.tabs')), box(root.querySelector('.bar'))]; return !low || !high || low.width < innerWidth / 2 || low.top < innerHeight / 2 || high.bottom <= low.top + 0.5; };
      const first = [under().filter((words) => words !== 'The last one'), above()];
      scrollTo(0, 1e6);
      await steady();
      return { first, end: [under(), above()], gap: Math.round(Math.min(...[...root.querySelectorAll('.bar, .tabs')].map((el) => box(el).top).filter((top) => top > innerHeight / 2), innerHeight) - box(root.querySelector('.toast')).bottom) };
    };
    await drawn('covered', ['plain', 'bar', 'tabs', 'both'].map((name) => screen(name, { plain: '', bar, tabs, both: bar + tabs }[name])).join('\n'), async (show, page) => {
      for (const [width, height] of [[402, 874], [820, 1180], [1280, 800]]) {
        await page.setView({ width, height });
        for (const platform of ['ios', 'android', 'web']) for (const name of ['plain', 'bar', 'tabs', 'both']) for (const frame of ['', '&still=1']) {
          const { first, end, gap } = await show(`${name}?platform=${platform}${frame}`, covered);
          const where = `${platform}, ${name}, ${width} px${frame}`;
          assert.deepEqual([first, end], [[[], true], [[], true]], where);
          assert.ok(gap >= 8 && gap <= 52, `${where}: ${gap} px above what stands there`);
        }
      }
    });
  });

  test('with large text a value goes under its name, and nothing leaves its row, its bar or its sheet', { skip: needs.browser }, async () => {
    const answers = '<button class="button second">Keep them</button><button class="button">Return 3</button>';
    const long = 'Kontobezeichnungsangabe@example.com'; // may be broken, but must not push its box out of the page
    const html = `<section data-screen="pay" data-title="Pay" data-states="ready, sheet">
      <header class="top"><h1>Payment</h1></header>
      <main class="stack">
        <ul class="list grouped">
          <li><div class="line"><span class="grow">Reservations</span><span class="value">£1,111,119.00</span></div></li>
          <li><a href="#/pay"><i data-icon="mail"></i><span class="grow">Ticket</span><span class="value">anna.example@example.com</span><i data-icon="chevron-right"></i></a></li>
        </ul>
        <div class="row"><span class="grow">Everything together</span><strong>£1,119.00</strong></div>
        <div class="notice careful"><i data-icon="clock"></i><p>Something is wrong with the connection.</p><button class="button quiet">Try again</button></div>
        <div class="field"><label for="to">${long}</label><p class="hint">${long}</p><input id="to"></div>
      </main>
      <div class="bar"><p class="grow"><span>Row F, seats 5 and 6</span><strong>£119.00</strong></p><button class="button">Continue</button></div>
      <dialog data-when="sheet" aria-labelledby="sheet-title"><header class="top"><button class="icon-button" aria-label="Close"><i data-icon="x"></i></button><h2 id="sheet-title">Return tickets</h2></header>
        <ul class="list grouped"><li><div class="line"><span class="grow">Reservations</span><span class="value">£1,111,119.00</span></div></li></ul></dialog>
    </section>
    <section data-screen="two" data-title="Two"><header class="top"><h1>Two</h1></header><main class="stack"><div class="empty"><h2>${long}</h2><p>${long}</p></div><label class="choice"><input type="checkbox"><span>${long}</span></label></main><div class="bar">${answers}</div></section>`;
    /** Words that are torn in two lines or stand outside of what holds them, after the text has been set to `size`. */
    const look = (size) => {
      document.documentElement.style.fontSize = size;
      const box = (selector) => document.querySelector(selector).getBoundingClientRect();
      const screen = document.querySelector('dialog[open]') ?? document.querySelector('[data-screen]:not([hidden])');
      const texts = document.createTreeWalker(screen, NodeFilter.SHOW_TEXT);
      const wrong = [];
      while (texts.nextNode()) {
        const { currentNode: node } = texts;
        if (!node.data.trim() || !node.parentElement.checkVisibility()) continue;
        const room = node.parentElement.closest('.button, li > *, .bar, .top, .row, .notice, .field, .empty, main, dialog').getBoundingClientRect();
        for (const { 0: word, index } of node.data.matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(node, index);
          range.setEnd(node, index + word.length);
          const rects = [...range.getClientRects()];
          if (rects.some((rect) => rect.left < room.left - 1 || rect.right > room.right + 1)) wrong.push(`${word} stands outside`);
          else if (!word.includes('@') && new Set(rects.map((rect) => Math.round(rect.top))).size > 1) wrong.push(`${word} is torn`);
        }
      }
      const under = (name, value) => box(value).top >= box(name).bottom - 1;
      const [first, second] = [...screen.querySelectorAll('.bar .button')].map((button) => button.getBoundingClientRect());
      return {
        wrong,
        under: screen.querySelector('.value') && under(`${screen.localName} .grow`, `${screen.localName} .value`),
        answers: second && { beside: Math.abs(first.top - second.top) < 1 && first.right < second.left, alike: Math.abs(first.width - second.width) < 1.5, mainAbove: second.bottom <= first.top },
      };
    };
    await drawn('room', html, async (show) => {
      for (const platform of ['ios', 'android', 'web']) {
        for (const state of ['ready', 'sheet']) {
          const route = `pay?state=${state}&platform=${platform}`;
          assert.deepEqual(await show(route, look, '100%'), { wrong: [], under: false }, `${platform} ${state}`);
          assert.deepEqual(await show(route, look, '200%'), { wrong: [], under: true }, `${platform} ${state}, text at 200 %`);
        }
        const usual = await show(`two?platform=${platform}`, look, '100%');
        assert.deepEqual([usual.wrong, usual.answers.beside, usual.answers.alike], [[], true, true], `${platform}: two answers share the line`);
        const large = await show(`two?platform=${platform}`, look, '200%');
        assert.deepEqual([large.wrong, large.answers.mainAbove], [[], true], `${platform}: the main answer stands above the other`);
      }
    });
  });

  test('the examples for counting and paying in components-and-states.md do what stands there', { skip: needs.browser }, async () => {
    const reference = fs.readFileSync(path.join(designer, 'references/components-and-states.md'), 'utf8');
    const [counter, paying] = [...reference.matchAll(/```html\n([\s\S]*?)```/g)].map((match) => match[1]);
    const [hearing] = [...reference.matchAll(/```js\n([\s\S]*?)```/g)].map((match) => match[1]);
    const html = `<section data-screen="pay" data-title="Pay" data-states="ready, wallet, card, refused, unknown"><header class="top"><h1>Payment</h1></header>
      <main><form data-go="#/ticket"><ul class="list grouped"><li><div class="line"><span class="grow">Adults</span>${counter}</div></li></ul></form></main>${paying}</section>
      <section data-screen="ticket" data-title="Ticket"><main><h1>Ticket</h1></main></section>`;
    await drawn('pay', html, async (show, page) => {
      const parts = () => {
        const box = (el) => { const { x, y, width, height } = el.getBoundingClientRect(); return { x, y, width, height }; };
        const [less, number, more] = document.querySelector('.stepper').children;
        const [wallet, ...others] = [...document.querySelectorAll('.bar .button')].filter((button) => button.checkVisibility()).map((button) => ({ ...box(button), words: button.textContent, ground: getComputedStyle(button).backgroundColor }));
        return { less: box(less), number: box(number), more: box(more), wallet, others };
      };
      for (const [platform, touch, words, ground] of [['ios', 44, 'Buy with Apple Pay', '#000'], ['android', 48, 'Buy with Google Pay', '#1f1f1f']]) {
        const { less, number, more, wallet, others } = await show(`pay?platform=${platform}`, parts);
        for (const button of [less, more]) assert.ok(button.width >= touch && button.height >= touch, `${platform}: ${button.width} × ${button.height}`);
        assert.ok(platform === 'ios' ? number.x + number.width <= less.x : less.x < number.x && number.x < more.x, `${platform}: where the number stands`);
        assert.deepEqual([wallet.words, others.length, contrast(parseColor(wallet.ground), parseColor(ground)).toFixed(2)], [words, 1, '1.00'], platform);
        assert.ok(wallet.y < others[0].y && wallet.width === others[0].width && wallet.height >= others[0].height && wallet.height >= touch, `${platform}: as large as the other way to pay, and above it`);
      }
      // Pressed past both ends: the number stops, the focus stays, the form is not sent.
      const pressed = await page.evaluate(() => {
        const [less, number, more] = document.querySelector('.stepper').children;
        const press = (button, times) => { button.focus(); for (let i = 0; i < times; i += 1) button.click(); return [number.textContent, less.ariaDisabled, more.ariaDisabled, document.activeElement === button, location.hash.includes('pay')]; };
        return [press(less, 3), press(more, 12), press(less, 1), sums];
      });
      assert.deepEqual(pressed, [['1', 'true', 'false', true, true], ['10', 'false', 'true', true, true], ['9', 'false', 'false', true, true], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 9]]);
      const { nodes } = await page.call('Accessibility.getFullAXTree');
      const heard = nodes.filter((node) => !node.ignored && ['group', 'button', 'status'].includes(node.role?.value)).map((node) => `${node.role.value} ${node.name?.value}${node.properties?.some(({ name, value }) => name === 'live' && value.value === 'polite') ? 'speaks' : ''}`);
      for (const said of ['group Adults', 'button One adult less', 'status speaks', 'button One adult more']) assert.ok(heard.includes(said), `${said}: ${heard}`);
      // What stands for the phone's own sheet does not wear the brand.
      const colours = () => { const sheet = document.querySelector('dialog[open]'); return [sheet, ...sheet.querySelectorAll('li, .button.second')].map((el) => getComputedStyle(el).backgroundColor); };
      for (const ground of await show('pay?state=wallet&platform=android', colours)) assert.ok(toOklch(parseColor(ground)).c < 0.004, ground);
    }, { head: redBrand, script: `const sums = []; const showSum = (number) => sums.push(number);\n${hearing}` });
  });

  test('sheets, quiet red buttons and grey blocks can be seen and read on every ground, light and dark', { skip: needs.browser }, async () => {
    const words = '<p>Your seats are kept until 16:20.</p><p class="muted">After that they are free again.</p>';
    const danger = '<button class="button second danger"><i data-icon="trash-2"></i>Return tickets</button><button class="button danger">Delete</button>';
    const html = `<section data-screen="night" data-title="Night" data-states="ready, sheet, alert"><main class="stack" style="min-height: 100vh; background: repeating-linear-gradient(#0a0a0a 0 60px, #26201c 60px 90px)"><p style="color: #fff">A dark picture</p></main>
      <dialog data-when="sheet" aria-labelledby="s"><h2 class="text-headline" id="s">Hold the seats</h2>${words}<span class="skeleton" style="height: 64px"></span></dialog>
      <dialog class="alert" data-when="alert" aria-labelledby="a"><h2 id="a">Return 3 tickets?</h2><p>You get £19.00 back.</p><div class="answers"><button class="button second">Keep</button><button class="button danger">Return</button></div></dialog></section>
      <section data-screen="plain" data-title="Plain"><main class="stack">${words}<div class="row">${danger}</div><span class="skeleton" style="height: 64px"></span></main></section>
      <section data-screen="grouped" data-title="Grouped"><main class="stack"><ul class="list grouped"><li><div class="line">A row</div></li></ul><div class="row">${danger}</div><span class="skeleton" style="height: 64px"></span></main></section>`;
    await drawn('ground', html, async (show, page, browser) => {
      const lens = await browser.newPage({ width: 100, height: 100 });
      /** The colour in the middle of the grey block, and the one just below it. */
      const block = async () => {
        const { x, y, end } = await page.evaluate(() => { const box = document.querySelector('dialog[open] .skeleton, [data-screen]:not([hidden]) main .skeleton').getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y, end: box.bottom }; });
        const image = (await page.screenshot({})).toString('base64');
        return lens.evaluate(async (data, points) => {
          const picture = new Image();
          picture.src = `data:image/png;base64,${data}`;
          await picture.decode();
          const canvas = new OffscreenCanvas(picture.width, picture.height).getContext('2d');
          canvas.drawImage(picture, 0, 0);
          return points.map(([left, top]) => `rgb(${[...canvas.getImageData(left, top, 1, 1).data].slice(0, 3).join(' ')})`);
        }, image, [[x, y + 32], [x, end + 4]]);
      };
      for (const platform of ['ios', 'android']) {
        for (const theme of ['light', 'dark']) {
          for (const route of ['night?state=sheet', 'night?state=alert', 'plain', 'grouped']) {
            const where = `${route}${route.includes('?') ? '&' : '?'}platform=${platform}&theme=${theme}`;
            await show(where, () => {});
            await prepare(page);
            const read = (await textContrast(page, lens)).filter((run) => run.contrast && run.text !== 'A dark picture');
            assert.ok(read.length >= 3, where);
            for (const { text, need, contrast: { worst } } of read) assert.ok(worst >= need, `${where}: "${text}" has ${worst.toFixed(2)} : 1`);
            if (route.includes('alert')) continue;
            const [grey, ground] = await block();
            assert.ok(contrast(parseColor(grey), parseColor(ground)) > 1.12, `${where}: the grey block is ${grey} on ${ground}`);
          }
        }
      }
    }, { head: redBrand });
  });

  test('beside a red brand the greys of Android stay grey when asked, and the brand stays on its button', { skip: needs.browser }, async () => {
    const html = `<section data-screen="home" data-title="Home" data-states="ready, ask"><header class="top"><h1>Home</h1></header>
      <main class="stack"><button class="button">Book</button><button class="button second">Later</button><div class="field"><label for="n">Name</label><input id="n"></div></main>
      <dialog class="alert" data-when="ask" aria-labelledby="q"><h2 id="q">Return 3 tickets?</h2><div class="answers"><button class="button second">Keep</button><button class="button danger">Return</button></div></dialog></section>`;
    const colours = () => Object.fromEntries(Object.entries({ page: '[data-screen]', main: 'main .button:not(.second)', second: 'main .second', field: 'input' }).map(([name, selector]) => [name, getComputedStyle(document.querySelector(selector)).backgroundColor]));
    const answers = () => [...document.querySelectorAll('.answers .button')].map((button) => getComputedStyle(button).color);
    const chroma = (colour) => toOklch(parseColor(colour)).c;
    await drawn('tinted', html, async (show) => {
      const { page, main, second, field } = await show('home?platform=android', colours);
      for (const colour of [page, second, field]) assert.ok(chroma(colour) > 0.005, `without the attribute the brand tints everything: ${colour}`);
      assert.ok(chroma(main) > 0.1);
    }, { head: redBrand });
    await drawn('neutral', html, async (show) => {
      for (const theme of ['light', 'dark']) {
        const { page, main, second, field } = await show(`home?platform=android&theme=${theme}`, colours);
        for (const colour of [page, second, field]) assert.ok(chroma(colour) < 0.004, `${theme}: ${colour}`);
        assert.ok(chroma(main) > 0.1, `${theme}: the main button keeps the brand, ${main}`);
        const [keep, back] = await show(`home?state=ask&platform=android&theme=${theme}`, answers);
        assert.ok(chroma(keep) < 0.004 && chroma(back) > 0.05, `${theme}: one red answer, ${keep} and ${back}`);
      }
    }, { head: redBrand, on: 'data-neutral="grey"' });
  });

  test('the bars of the phones: title, Close, edge, and a tall bar that becomes low', { skip: needs.browser }, async () => {
    const top = (title) => `<header class="top"><button class="icon-button" aria-label="Close"><i data-icon="x"></i></button><h2 id="t-${title}">${title}</h2></header><p>Some words of it</p>`;
    const html = `<section data-screen="home" data-title="Home" data-states="ready, half, full"><header class="top large"><h1>Home</h1></header>
      <main class="stack"><ul class="list grouped"><li><div class="line">A row</div></li></ul><p style="height: 1500px">Long</p></main><nav class="tabs" aria-label="Main"><a href="#/home" aria-current="page"><i data-icon="house"></i><span>Home</span></a><a href="#/home"><i data-icon="film"></i><span>Films</span></a></nav>
      <dialog data-when="half" aria-labelledby="t-Seats">${top('Seats')}</dialog><dialog class="full" data-when="full" aria-labelledby="t-Card">${top('Card')}</dialog></section>`;
    /** Where the heading, Close and the words of the open sheet stand in it. */
    const sheet = () => {
      const [dialog, close, title, words] = ['dialog[open]', 'dialog[open] .icon-button', 'dialog[open] h2', 'dialog[open] p'].map((selector) => document.querySelector(selector).getBoundingClientRect());
      const range = document.createRange();
      range.selectNodeContents(document.querySelector('dialog[open] h2'));
      const letters = range.getBoundingClientRect();
      return { middle: letters.x + letters.width / 2 - (dialog.x + dialog.width / 2), start: letters.x - words.x, closeAfter: close.x > title.x + title.width / 2 };
    };
    /** How low the ground of the bar reaches, at the top of the page and further down. */
    const bar = async () => {
      const low = () => { const box = document.querySelector('.top.large').getBoundingClientRect(); return Math.round(box.height - Number.parseFloat(getComputedStyle(document.querySelector('.top.large'), '::after').bottom)); };
      const still = low();
      scrollTo(0, 400);
      await new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 100))); });
      const { boxShadow } = getComputedStyle(document.querySelector('.tabs'));
      return { still, low: low(), title: getComputedStyle(document.querySelector('.top.large > h1')).fontSize, edge: boxShadow !== 'none' };
    };
    await drawn('bars', html, async (show) => {
      const [half, full] = [await show('home?state=half&platform=ios', sheet), await show('home?state=full&platform=ios', sheet)];
      for (const { middle, closeAfter } of [half, full]) assert.ok(Math.abs(middle) < 1 && !closeAfter, 'iPhone: the title in the middle, Close at the start');
      const { start, closeAfter } = await show('home?state=half&platform=android', sheet);
      assert.ok(Math.abs(start) < 1 && closeAfter, 'Android: the title begins where the words begin, Close at the end');
      assert.equal((await show('home?state=full&platform=android', sheet)).closeAfter, false, 'Android: over the whole screen Close stands at the start');
      assert.deepEqual(await show('home?platform=android', bar), { still: 112, low: 64, title: '28px', edge: true });
    });
    await drawn('expo', html, async (show) => {
      assert.deepEqual(await show('home?platform=android', bar), { still: 64, low: 64, title: '22px', edge: true }, 'Expo has no large title on Android');
      assert.equal((await show('home?platform=ios', bar)).title, '34px', 'and has one on iPhone');
    }, { on: 'data-framework="expo"' });
  });

  test('every icon stands over the middle of its word when it is a tab', { skip: needs.browser }, async () => {
    const tabs = () => {
      const tab = (name, now) => `<a href="#/home" ${now}><i data-icon="${name}"></i><span>Word</span></a>`;
      for (const name of Object.keys(window.ICONS)) document.querySelector('[data-screen]').insertAdjacentHTML('beforeend', `<nav class="tabs" aria-label="${name}">${tab(name, 'aria-current="page"')}${tab(name, '')}</nav>`);
    };
    /** How far the middle of what is drawn lies from the middle of the word, chosen and not. */
    const middles = () => [...document.querySelectorAll('.tabs a')].map((tab) => {
      const sides = [...tab.querySelectorAll('svg *')].filter((shape) => shape.checkVisibility()).flatMap((shape) => {
        const { x, width } = shape.getBBox();
        const { a, e } = shape.getScreenCTM();
        return [x * a + e, (x + width) * a + e];
      });
      const word = tab.querySelector('span').getBoundingClientRect();
      return { name: tab.parentElement.ariaLabel, off: (Math.min(...sides) + Math.max(...sides)) / 2 - (word.x + word.width / 2) };
    });
    await drawn('icons', '<section data-screen="home" data-title="Home"><main><h1>Home</h1></main></section>', async (show) => {
      const sets = await show('home?platform=web', () => [window.ICONS, window.ICONS_IOS, window.ICONS_ANDROID].map(Object.keys));
      for (const name of ['ticket', 'film', 'seat', 'wheelchair', 'wallet', 'credit-card', 'receipt', 'clock-arrow', 'undo']) assert.ok(sets.every((set) => set.includes(name)), `${name} is missing in one of the three sets`);
      for (const set of sets.slice(1)) assert.deepEqual(set.filter((name) => name !== 'view' && !sets[0].includes(name)), [], 'icons.js knows every name');
      // These lean to one side in Google's own drawing, and Google leaves them so.
      const leaning = { ios: [], android: ['share', 'share-2', 'play', 'shopping-cart', 'wallet'] };
      for (const platform of ['ios', 'android']) {
        const off = (await show(`home?platform=${platform}`, middles)).filter((tab) => Math.abs(tab.off) > 0.75 && !leaning[platform].includes(tab.name));
        assert.deepEqual(off, [], platform);
      }
    }, { script: `(${tabs})()` });
  });

  test('base.css names every class it takes, and a later rule of the product wins over it', { skip: needs.browser }, async () => {
    const sheets = ['base.css', 'ios.css', 'android.css'].map((name) => fs.readFileSync(path.join(designer, 'assets/prototype', name), 'utf8'));
    const named = new Set(sheets[0].slice(0, sheets[0].indexOf('*/')).match(/[a-z][a-z-]+/g));
    const taken = sheets.flatMap((css) => [...css.replace(/\/\*[\s\S]*?\*\/|url\("[^"]*"\)/g, '').matchAll(/\.([a-z][\w-]*)/g)].map((match) => match[1]));
    // .fill stands inside an icon only, and the styles of text are named together.
    assert.deepEqual([...new Set(taken)].filter((name) => !named.has(name) && name !== 'fill' && !name.startsWith('text-')), []);
    const html = `<section data-screen="hall" data-title="Hall" data-states="ready, none"><main class="stack"><h1>Hall</h1>
      <span class="seat empty" style="display: inline-block; width: 24px; height: 24px"></span>
      <div class="empty" data-when="none"><h2>No seats left</h2><p>Look at another day.</p></div>
      <button class="button second time" disabled>18:15</button>
      <ul class="list grouped"><li><div class="line"><span class="grow">Adults</span><span class="value amount">2</span></div></li>
        <li><div class="line past"><span class="grow">Monday<br>Two bottles</span><span class="value">£18.00<br>paid</span></div></li></ul>
      <div class="field"><label for="word">Password</label><input id="word" class="word" type="password" aria-invalid="true"><button type="button" class="icon-button" aria-label="Show password"><i data-icon="eye"></i></button><p class="error">Too short</p></div>
      </main><div class="bar order"><button class="button">Go on</button><button class="button second">Back</button></div></section>`;
    const own = '<style>.time:disabled { color: rgb(1, 2, 3); } .amount { min-width: 60px; } .bar.order { padding-top: 21px; } .past > .grow { flex: 1 1 96px; }</style>';
    await drawn('hall', html, async (show) => {
      for (const platform of ['ios', 'android', 'web']) {
        const seen = await show(`hall?state=none&platform=${platform}`, () => {
          const [box, style] = [(query) => document.querySelector(query).getBoundingClientRect(), (query) => getComputedStyle(document.querySelector(query))];
          const [field, eye, row, paid] = [box('.word'), box('.field .icon-button'), box('.past'), box('.past > .value')];
          return { seat: [box('.seat').width, box('.seat').height, style('div.empty').textAlign], time: style('.time').color, amount: style('.amount').minWidth, bar: style('.bar.order').paddingTop,
            paid: [Math.round(row.right - parseFloat(style('.past').paddingRight) - paid.right), paid.width < 70, style('.past > .value').textAlign], // two lines, at the end of the row
            eye: eye.right <= field.right + 1 && eye.top >= field.top - 1 && eye.bottom <= field.bottom + 1, within: field.right <= innerWidth };
        });
        assert.deepEqual(seen, { seat: [24, 24, 'center'], time: 'rgb(1, 2, 3)', amount: '60px', bar: '21px', paid: [0, true, 'end'], eye: true, within: true }, platform);
      }
    }, { head: own });
  });

  test('every part of native-parts.md has a name in every framework and a selector the browser reads', { skip: needs.browser }, async () => {
    const { nameFor, readTable } = await import(pathToFileURL(path.join(designer, 'scripts/lib/parts.mjs')));
    const rows = readTable();
    assert.ok(rows.length > 30, `${rows.length} rows`);
    for (const { part, names } of rows) {
      for (const [framework, name] of Object.entries(names)) {
        assert.ok(name, `${part}: ${framework} is empty`);
        // "iPhone: …; Android: …" has both halves, or nobody finds the second one.
        for (const system of ['ios', 'android']) assert.doesNotMatch(nameFor(system, name), /iPhone: |Android: /, `${part}: ${framework}`);
      }
    }
    const browser = await launch();
    try {
      const page = await browser.newPage({ width: 400, height: 400 });
      assert.deepEqual(await page.evaluate((list) => list.filter((selector) => { try { document.querySelector(selector); return false; } catch { return true; } }), rows.map(({ selector }) => selector)), []);
    } finally {
      await browser.close();
    }
  });

  test('every icon has its name in the libraries of iPhone and Android', async () => {
    const { ICON_NAMES } = await import(pathToFileURL(path.join(designer, 'scripts/lib/icon-names.mjs')));
    const window = {};
    for (const file of ['icons', 'icons-ios', 'icons-android']) new Function('window', fs.readFileSync(path.join(designer, `assets/prototype/${file}.js`), 'utf8'))(window);
    const icons = [...new Set([window.ICONS, window.ICONS_IOS, window.ICONS_ANDROID].flatMap(Object.keys))].filter((name) => name !== 'view'); // the size of the paper
    assert.ok(icons.length > 90, `${icons.length} icons`);
    assert.deepEqual(icons.filter((name) => !ICON_NAMES[name]?.sf || !ICON_NAMES[name].material), [], 'give them a line in scripts/lib/icon-names.mjs');
  });

  test('parts.md names own parts as a screen reader says them, icons as they are drawn, and the way out of a page over the page', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    const top = (title, more = '') => `<header class="top">${more}<h2 class="text-title">${title}</h2></header>`;
    const cross = '<button class="icon-button" data-go="#/days" aria-label="Close"><i data-icon="close"></i></button>';
    const screens = (way) => `<template data-part="tabs"><a href="#/days"><i data-icon="house"></i>Home</a><a href="#/saved"><i data-icon="bookmark"></i>Saved</a></template>
    <section data-screen="days" data-title="Days" data-states="ready, pick, bank, wallet">
      <header class="top"><h1 class="text-title">Days</h1></header>
      <main class="stack">
        <fieldset data-own="row of days"><legend class="visually-hidden">Day</legend><label><input type="radio" name="day" checked> Friday 15</label><label><input type="radio" name="day"> Saturday 16</label></fieldset>
        <div data-own="ticket" role="group" aria-labelledby="film"><h2 id="film">Rain on Tin</h2><p>Row F</p></div>
        <div data-own="seat plan"><p>Screen</p><div role="group" aria-label="Seats in room 1"><button>F5</button><button>F6</button></div></div>
        <div data-own="meter" style="height: 40px"></div>
        <ul class="list"><li><a href="#/days"><span>The Cat Who Repaired the Moon and Other Short Stories</span><i data-icon="chevron-right"></i></a></li></ul>
        <p><i data-icon="ferry"></i> Leaves at nine</p>
      </main>
      <nav class="tabs" aria-label="Main" data-use="tabs"></nav>
      <dialog class="full" data-when="pick">${top('Pick a seat', way)}<main><button class="button wide" data-go="#/days">Take it</button></main></dialog>
      <dialog class="full" data-when="bank" data-only-model>${top('Your bank')}<button class="button" data-go="#/days">Confirm it there</button></dialog>
      <dialog data-when="wallet" data-only-model aria-label="Payment sheet of the phone"><button class="button" data-go="#/days">Pay</button></dialog>
    </section>
    <section data-screen="saved" data-title="Saved"><header class="top"><h1 class="text-title">Saved</h1></header><main class="stack"><p>Nothing</p></main><nav class="tabs" aria-label="Main" data-use="tabs"></nav></section>`;
    const options = ['--platform', 'ios,android'];
    const settings = { platforms: ['ios', 'android'], start: 'days' };
    const own = 'ICONS.ferry = \'<path d="M2 18h20"/>\';';
    await draw('named/prototype', screens(cross), { options, own, settings: { ...settings, icons: { ferry: ['ferry', 'directions_boat'] } } });
    const out = await run(script, ['parts', 'named/prototype']);
    const parts = read('named/parts.md');
    for (const line of [
      /- \*\*row of days\*\* on days: \d+ × \d+[^\n]*, role `group`, says "Day"; inside it 2 × `radio`, such as "Friday 15"\n/,
      /- \*\*ticket\*\* on days: [^\n]+, role `group`, says "Rain on Tin"\n/,
      /- \*\*seat plan\*\* on days: [^\n]+, role `group`, says "Seats in room 1"; inside it 2 × `button`, such as "F5"\n/,
      /- \*\*meter\*\* on days: [^\n]+, no role, has no name for the screen reader yet\n/,
      /\| state `pick` \| Sheet at full height, a task of its own \| Pick a seat\. Way out: "Close", drawn as a cross \|/,
      /\| state `bank` \| only in the prototype \| Your bank \|/, /\| state `wallet` \| only in the prototype \| Payment sheet of the phone \|/,
      /\| Home \| days, saved \| `house\.fill` \| `home`, filled in the open tab \|/, /\| Saved \| days, saved \| `bookmark\.fill` \| `bookmark`, filled in the open tab \|/,
      /\| Leaves at nine \| days \| `ferry` \| `directions_boat` \|/, /The Cat Who Repaired the Moon and Other … \|/,
    ]) assert.match(parts, line, parts);
    // Nobody builds the page of the bank, and a border of the system is not a part.
    assert.doesNotMatch(parts, /Confirm it there|\| Pay \|/);
    // The places of own parts among the others, from top to bottom.
    assert.match(parts, /\*\*row of days\*\*, an own part[\s\S]+\*\*seat plan\*\*, an own part[\s\S]+\| {2}\| List \|[\s\S]+\| {2}\| Tab bar \|/);
    assert.match(out, /No name for the screen reader: "meter"\./);
    assert.doesNotMatch(out, /No way out|Icons without a name/);
    // The same without a way out, and with an icon that nobody has named.
    await draw('dead/prototype', screens(''), { options, own, settings });
    const says = await run(script, ['parts', 'dead/prototype']);
    assert.match(says, /No way out of the page over the page: days\?state=pick\./);
    assert.match(says, /Icons without a name: "ferry"\./);
    assert.match(read('dead/parts.md'), /own drawing `ferry`/);
    // What the designer still has to do does not stand in the file for the builders.
    assert.doesNotMatch(read('dead/parts.md'), /data-own|class of the shell/);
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

  // Every kind of field, two buttons with the same word, and a list that a script draws while somebody types.
  const place = (name, inner) => `<section data-screen="${name}" data-title="${name}"><main class="stack"><h1>Your ${name}</h1>${inner}</main></section>`;
  const field = (id, label, control) => `<div class="field"><label for="${id}">${label}</label>${control}<p class="error" role="alert">Please fill in</p></div>`;
  const form = (inner, id = '') => `<form ${id && `id="${id}"`} class="stack" data-go="#/done">${inner}<button class="button">Send</button></form>`;
  const done = (first) => `<section data-screen="done" data-title="Thank you"><main class="stack"><h1>Thank you</h1><a class="button" href="#/${first}">Start again</a></main></section>`;
  const people = field('people', 'People', '<select id="people" required><option value="">Choose</option><option value="2">2 people</option><option value="4">4 people</option></select>');

  test('files, lists, boxes, two equal buttons and a live search are walked, and the tests written from them pass', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    const room = (name) => `<article class="card stack"><h2>${name} room</h2><a class="button" href="#/${name.toLowerCase()}">Choose</a></article>`;
    const screens = [
      place('receipt', form(field('photo', 'Photo of the receipt', '<input id="photo" type="file" accept="image/*" required>'))),
      place('table', form(people + field('day', 'Day', '<input id="day" type="date" required>') + field('until', 'Until', '<input id="until" type="date" value="2027-05-16">'))),
      place('news', form('<label class="choice"><input type="checkbox" id="terms" checked><span>I accept the rules</span></label><label class="choice"><input type="checkbox" id="letter" checked><span>Send me news</span></label>')),
      place('rooms', room('Garden') + room('River')), place('garden', '<a class="button" href="#/rooms">All rooms</a>'), place('river', '<a class="button" href="#/rooms">All rooms</a>'),
      place('teas', `${field('q', 'Search', '<input id="q" type="search">')}<p id="count" role="status"></p><ul class="list" id="found"></ul>`), place('tea', '<a class="button" href="#/teas">All teas</a>'),
      place('visit', '<button class="button" type="button" data-go="#/change">Change it</button>'),
      place('change', form(field('who', 'Name', '<input id="who" value="Su Su Hlaing" required>') + field('what', 'Treatment', '<select id="what"><option>Haircut</option><option selected>Wash and cut</option></select>'))), done('receipt'),
    ].join('');
    const own = `const teas = ['Green tea', 'Black tea', 'Lemon juice'];
      const draw = () => { const list = teas.filter((tea) => tea.toLowerCase().includes(q.value.toLowerCase())); count.textContent = list.length + ' of 3'; found.innerHTML = list.map((tea) => '<li><a href="#/tea">' + tea + '</a></li>').join(''); };
      addEventListener('DOMContentLoaded', draw); document.addEventListener('input', ({ target }) => { if (target.id === 'q') draw(); });`;
    const flows = [
      { name: 'Send a receipt', steps: [['receipt', 'adds the photo, sends'], ['done']] },
      { name: 'A table for four', steps: [['table', 'chooses, sends', { type: { People: '4 people', Day: '2027-05-15', Until: '' } }], ['done']] },
      { name: 'Without news', steps: [['news', 'takes the news out, sends', { type: { terms: true, letter: false } }], ['done']] },
      { name: 'The river room', steps: [['rooms', 'chooses the river room', { press: 'main > article:last-child a' }], ['river']] },
      { name: 'Find a tea', steps: [['teas', 'types green', { type: { Search: 'green' }, sees: '1 of 3' }], ['teas', 'opens it'], ['tea']] },
      { name: 'Change the visit', steps: [['visit', 'opens it', { sees: ['Su Su Hlaing', 'wash and'] }], ['change', 'writes another name, saves', { type: { Name: 'Su Su' } }], ['done']] },
      { name: 'Send a receipt', steps: [['receipt', 'adds the photo'], ['done', 'starts again'], ['receipt']] },
    ];
    await draw('kinds/prototype', screens, { settings: { flows }, own });
    const said = await run(script, ['check', 'kinds/prototype', '--fast']);
    for (const words of ['7 flows walked', 'Send a receipt: ', 'Send a receipt (2): ', /Without news: 2 presses/, /Find a tea: 2 presses, 5 characters/]) assert.match(said, words instanceof RegExp ? words : new RegExp(RegExp.escape?.(words) ?? words.replace(/[()]/g, '\\$&')));
    await run(script, ['tests', 'kinds/prototype', '--app', 'com.example.tea', '--url', `${pathToFileURL(path.join(tmp, 'kinds/prototype/index.html'))}?raw`, '--out', 'kinds/tests']);
    const written = read('kinds/tests/flows.spec.ts');
    for (const line of [/setViewportSize\(\{ width: 390, height: 844 \}\)/, /getByLabel\("Photo of the receipt"\).*setInputFiles\(/, /getByLabel\("People"\).*selectOption\("4 people"\)/, /getByLabel\("Send me news"\).*\.uncheck\(\)/, /name: "Choose".*\.nth\(1\)\.click\(\)/, /getByLabel\("Treatment"\).*option:checked.*toHaveText\(\/wash and\/i\)/]) assert.match(written, line);
    const taps = (name) => read(`kinds/tests/${name}.yaml`).match(/tapOn: .*/g);
    assert.deepEqual([taps('03-without-news'), taps('04-the-river-room')], [['tapOn: "Send me news"', 'tapOn: "Send"'], ['tapOn: { text: "Choose", index: 1 }']], 'what is chosen already is not pressed');
    assert.match(read('kinds/tests/06-change-the-visit.yaml'), /- tapOn: "Name"\n- eraseText\n- inputText: "Su Su"\n/);
    if (!playwright) return;
    const starts = flows.map(({ steps }) => steps[0][0]);
    write('kinds/tests/flows.spec.ts', written.replace(/\?raw"/g, () => `?raw#/${starts.shift()}"`)); // the situation each of them asks for
    write('kinds/node_modules/@playwright/test/package.json', '{ "name": "@playwright/test", "main": "index.js" }');
    write('kinds/node_modules/@playwright/test/index.js', `module.exports = require(${JSON.stringify(playwright)});`);
    write('kinds/playwright.config.cjs', `module.exports = { testDir: 'tests', workers: 2, timeout: 20000, expect: { timeout: 3000 }, outputDir: 'left', use: { actionTimeout: 4000, launchOptions: { executablePath: ${JSON.stringify(findBrowser())}, args: ['--no-sandbox'] } } };`);
    assert.match(await run(path.join(path.dirname(playwright), 'cli.js'), ['test', '--config', 'kinds/playwright.config.cjs', '--reporter', 'line']), /7 passed/);
  });

  test('a step that was not done breaks its flow, with the reason', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    const screens = place('table', form(people + field('day', 'Day', '<input id="day" type="date">') + field('hours', 'Hours', '<input id="hours" type="number">') + field('note', 'Allergies', '<input id="note">')))
      + place('visit', '<button class="button" type="button" data-go="#/change">Change it</button>')
      + place('change', form(field('what', 'Treatment', '<select id="what"><option>Haircut</option><option selected>Wash and cut</option></select>'))) + place('guests', form('<div id="guests" class="stack"></div>')) + done('table');
    // Draws its fields anew after every letter, each time under new ids.
    const own = `let n = 0; const names = ['', ''];
      const show = () => { const at = document.activeElement?.dataset?.i; document.getElementById('guests').innerHTML = names.map((name, i) => { n += 1; return '<div class="field"><label for="g' + n + '">Guest ' + (i + 1) + '</label><input id="g' + n + '" data-i="' + i + '" value="' + name + '" required><p class="error" role="alert">Please fill in</p></div>'; }).join(''); if (at) { const again = document.querySelector('[data-i="' + at + '"]'); again.focus(); again.setSelectionRange(99, 99); } };
      addEventListener('DOMContentLoaded', show); document.addEventListener('input', ({ target }) => { if (target.dataset.i) { names[target.dataset.i] = target.value; show(); } });`;
    const sends = (name, type) => ({ name, steps: [['table', 'fills in, sends', { type }], ['done']] });
    const flows = [
      sends('Wrong name', { People: '2', Allergy: 'Peanuts' }), sends('Wrong option', { People: '5 people' }), sends('Wrong day', { People: '2', Day: '15.05.2027' }), sends('No number', { People: '2', Hours: 'two' }),
      { name: 'Not chosen', steps: [['visit', 'opens it', { sees: 'Haircut' }], ['change']] },
      { name: 'New ids', steps: [['guests', 'names both, sends', { type: { 'Guest 1': 'Su', 'Guest 2': 'Aung' } }], ['done']] },
      sends('All right', { People: '2 people', Day: '2027-05-15', Hours: '2', Allergies: 'Peanuts' }),
    ];
    await draw('undone/prototype', screens, { settings: { flows }, own });
    assert.match(await run(script, ['check', 'undone/prototype', '--fast'], 1), /flow-broken 6\b/);
    const report = read('undone/review/check.md');
    for (const words of ['"Allergy" in "type" is no field', '"People" does not take "5 people"', '"Day" does not take "15.05.2027"', '"Hours" does not take "two"', '"Haircut" should stand here and does not', 'comes back under another id each time']) assert.ok(report.includes(words), `${words}\n${report}`);
  });

  test('a form that a script draws anew is filled in once, and each field gets what is meant for it', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    const type = { Name: 'Su Su', Phone: '09 123 456', 'by-card': true };
    const settings = { flows: [{ name: 'A seat', steps: [['seat', 'sends it', { type }], ['done']] }] };
    const screens = '<section data-screen="seat" data-title="Seat"><main><form data-go="#/done"></form></main></section><section data-screen="done" data-title="Done"><main><h1>It is yours</h1></main></section>';
    // It keeps what was typed and draws all fields again after every letter. A good one also puts the focus back.
    const own = (back) => `const kept = {};
      const show = () => {
        document.querySelector('[data-screen=seat] form').innerHTML = [['family', 'Family name'], ['', 'Name'], ['', 'Phone of the shop'], ['', 'Phone']].map(([id, words], i) => '<label>' + words + ' <input ' + (id && 'id="' + id + '"') + ' data-at="' + i + '" value="' + (kept[i] ?? '') + '"></label>').join('')
          + '<label><input type="radio" name="pay" id="by-card"' + (kept.card ? ' checked' : '') + '> By card</label><button class="button">Send</button>';
        window.prototype.dress(document.querySelector('[data-screen=seat]'));
      };
      document.addEventListener('screen', ({ detail: { screen } }) => { if (screen === 'seat') show(); }, { once: true });
      document.addEventListener('input', ({ target }) => {
        if (target.type === 'radio') kept.card = true; else kept[target.dataset.at] = target.value;
        show();
        if (!${back} || target.type === 'radio') return;
        const field = document.querySelector('[data-at="' + target.dataset.at + '"]');
        field.focus();
        field.setSelectionRange(99, 99);
      });`;
    await draw('anew/prototype', screens, { settings, own: own(true) });
    // Name, phone and the circle pressed, 5 + 10 letters, and the button.
    assert.match(await run(script, ['check', 'anew/prototype', '--no-dark', '--fast']), /A seat: 4 presses, 15 characters/);
    await draw('torn/prototype', screens, { settings, own: own(false) });
    await run(script, ['check', 'torn/prototype', '--no-dark', '--fast'], 1);
    assert.match(read('torn/review/check.md'), /"Name" is drawn anew while somebody types in it/);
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

  test('the bundle holds every picture that is named in full, and nothing that is only for the designer', async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    await run(script, ['new', 'gift/prototype', '--platform', 'ios,android']);
    const index = 'gift/prototype/index.html';
    const dot = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    for (const name of ['boat', 'deck', 'crew', 'late', 'sea']) write(`gift/prototype/photos/${name}.png`, dot);
    write('gift/prototype/own.css', '/*! grid.css 2.0 */\n/* hidden, because the check counts it */\n.hero { background: url("photos/sea.png") }\n.quote::before { content: "/* stays */" }');
    write('gift/prototype/own.js', "const crew = { picture: 'photos/crew.png' };\nconst card = (one) => `<img src=\"${one.picture}\" alt=\"\"><img src=\"photos/deck.png\" alt=\"\"><img src=\"photos/nowhere.png\" alt=\"\">`;\nconst late = (name) => 'photos/' + name + '.png';\n");
    const clean = read(index).replace('"flows": [', '"decided": { "3fa1c": "nobody here likes it" },\n  "flows": [').replace('<script src="shell.js">', '<script src="own.js"></script>\n<script src="shell.js">').replace('</head>', '<link rel="stylesheet" href="own.css">\n</head>');
    write(index, clean.replace('</main>', '<!-- ask again: no licence for this picture -->\n<img src="photos/boat.png" alt=""></main>'));
    const out = await run(script, ['bundle', 'gift/prototype', '--out', 'gift/to send/boats.html']);
    const html = read('gift/to send/boats.html');
    assert.equal(html.match(/data:image\/png;base64,/g).length, 4, 'boat in the page, sea in the styles, crew and deck in the script');
    // What a script fills in later is no file name, and a comment in a string is none.
    for (const kept of ['<img src="${one.picture}"', '<img src="photos/nowhere.png"', 'content: "/* stays */"', '/*! grid.css 2.0 */', 'ISC License', 'MIT License', 'Apache License 2.0']) assert.ok(html.includes(kept), kept);
    assert.match(out, /Not in it, because nothing names them in full: [^,]*late\.png\./);
    assert.doesNotMatch(html, /\.mjs|references\/|`check`|the check|decided|nobody here likes it|ask again/);
    // A file that is really missing is named, with the line in which it is used.
    write(index, clean.replace('</main>', '<img src="photos/gone.png" alt=""></main>'));
    const line = read(index).split('\n').findIndex((text) => text.includes('gone.png')) + 1;
    assert.match(await run(script, ['bundle', 'gift/prototype'], 2), new RegExp(`gift[\\\\/]prototype[\\\\/]index\\.html, line ${line}: there is no file photos/gone\\.png`));
    write(index, clean);
    write('gift/prototype/own.css', '\n\n.hero { background: url(photos/gone.png) }');
    assert.match(await run(script, ['bundle', 'gift/prototype'], 2), /gift[\\/]prototype[\\/]own\.css, line 3: there is no file photos\/gone\.png/);
  });

  test('the bundled file shows and does the same as its folder, in whatever way a file is named', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    const index = await draw('same/prototype', `<section data-screen="home" data-title="Home"><main><h1>House by the water</h1>
      <img src="photos/house.svg" srcset="photos/house.svg 1x, photos/house%202x.svg 2x" alt=""><picture><source srcset="photos/wide.svg" media="(min-width: 300px)"><img src="photos/house.svg" alt=""></picture>
      <img src="photos/50%.svg" alt=""><img src='photos/the%20cat&#39;s.svg' alt=""><svg width="40" height="40"><image href="photos/map.svg" width="40" height="40"/></svg>
      <p class="card" style="background: url('photos/sea.svg')">Card</p><p class="hill">Hill</p><p id="own"></p><p id="late">The page was not there yet</p></main></section>`);
    const sizes = { house: 11, 'house 2x': 24, wide: 33, map: 44, '50%': 55, "the cat's": 66, sea: 77, 'my dog': 88, hill: 99, sky: 110 };
    for (const [name, size] of Object.entries(sizes)) write(`same/prototype/photos/${name}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" fill="#060"/></svg>`);
    write('same/prototype/look.css', '@import url("more styles/cards.css") layer(cards) supports(display: grid) screen and (min-width: 1px);\n@import "more styles/print.css" print;\nh1 { letter-spacing: 3px }');
    write('same/prototype/more styles/cards.css', '@import "../look.css"; /* names the one that names it */ h1 { letter-spacing: 9px; word-spacing: 5px } .hill { background: url(../photos/hill.svg) }');
    write('same/prototype/more styles/print.css', 'h1 { color: rgb(9, 9, 9) }');
    write('same/prototype/own.js', `// it's the dog's "photos/my dog.svg"\nconst dog = "it's here", picture = 'photos/my dog.svg'; const sky = '<i style="display:block;background:url(photos/sky.svg)">Sky</i>';
document.getElementById('own').innerHTML = '<img src="' + picture + '" alt="">' + sky; document.getElementById('late').textContent = document.querySelectorAll('[data-screen]').length + ' screen';`);
    write(index, read(index).replace('</head>', '<link rel="icon" href="photos/house.svg"><link rel="stylesheet" href="look.css"><script src="own.js" defer></script></head>'));
    assert.doesNotMatch(await run(script, ['bundle', 'same/prototype']), /Not in it/);
    const browser = await launch();
    try {
      const seen = async (file) => {
        const page = await browser.newPage({ width: 402, height: 874, scale: 2 });
        await page.goto(`${pathToFileURL(path.join(tmp, file))}?raw`, { settle: 300 });
        const look = await page.evaluate(() => {
          const style = (selector, name) => getComputedStyle(document.querySelector(selector))[name];
          return {
            pictures: [...document.images].map((img) => img.naturalWidth), title: ['letterSpacing', 'wordSpacing', 'color'].map((name) => style('h1', name)), late: document.getElementById('late').textContent,
            grounds: ['.card', '.hill', '#own i'].map((selector) => /^url\(/.test(style(selector, 'backgroundImage'))), map: document.querySelector('image').getBoundingClientRect().width,
          };
        });
        assert.deepEqual(page.problems, []);
        await page.close();
        return look;
      };
      const folder = await seen('same/prototype/index.html');
      assert.deepEqual([folder.pictures, folder.title.slice(0, 2), folder.late, folder.grounds], [[12, 33, 55, 66, 88], ['3px', '5px'], '1 screen', [true, true, true]]);
      assert.deepEqual(await seen('same/prototype.html'), folder);
      assert.doesNotMatch(read('same/prototype.html'), /photos\/|more styles\//, 'nothing of it leads out of the file');
    } finally {
      await browser.close();
    }
  });

  test('a file beside the folder counts: when it changes, the check looks again', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    const index = await draw('near/prototype', '<section data-screen="home" data-title="Home"><main class="stack"><h1>Home</h1><p class="price">12 dollars</p><a class="button" href="#/shop">Shop</a></main></section><section data-screen="shop" data-title="Shop"><main class="stack"><h1>Shop</h1><a class="button" href="#/home">Home</a></main></section>');
    write('near/brand.css', '@import "brand/prices.css";');
    write('near/brand/prices.css', '.price { color: #111; background: #fff }');
    write(index, read(index).replace('</head>', '<link rel="stylesheet" href="../brand.css"></head>'));
    assert.match(await run(script, ['check', 'near/prototype', '--fast']), /nothing found/);
    write('near/brand/prices.css', '.price { color: #bbb; background: #fff }');
    assert.match(await run(script, ['check', 'near/prototype', '--fast'], 1), /Must be fixed: contrast 1/);
  });

  test('a guide beside the phones follows the flow, shows where to press, and both phones move together', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    await run(script, ['new', 'guide/prototype', '--platform', 'ios,android']);
    await run(script, ['bundle', 'guide/prototype']);
    const browser = await launch();
    try {
      const guide = await openGuide(browser, 'guide/prototype.html');
      const both = (place) => comes(guide.places, [place, place]);
      const words = await guide.look((root) => root.querySelector('aside').innerText);
      for (const said of ['Saved books', 'Nothing is sent and nothing is paid', 'Try these', 'What if', 'Look']) assert.ok(words.includes(said), said);
      await comes(guide.steps, ['> taps a book', 'taps Remove', 'confirms', 'taps Undo']);
      // The phones stand complete in the window, and nothing moves sideways or down.
      assert.ok(await guide.look((root) => [...root.querySelectorAll('.device')].every((el) => { const box = el.getBoundingClientRect(); return box.top > 0 && box.bottom < innerHeight && box.right < innerWidth && box.left > root.querySelector('aside').offsetWidth; }) && document.documentElement.scrollHeight <= innerHeight));

      // The ring lies close round the control that leads on, in both phones.
      const ringed = async (selector) => {
        const rings = () => guide.look((root) => [...root.querySelectorAll('.glass i')].map((el) => { const box = el.getBoundingClientRect(); return el.hidden || el.getAnimations().some(({ playState }) => playState === 'running') ? null : [box.left, box.top, box.right, box.bottom]; }));
        await comes(async () => (await rings()).filter(Boolean).length, 2);
        for (const [i, ring] of (await rings()).entries()) {
          const [left, top, right, bottom] = await guide.box(i, selector);
          const space = [left - ring[0], top - ring[1], ring[2] - right, ring[3] - bottom];
          assert.ok(space.every((gap) => gap > 0 && gap < 10), `${selector} in phone ${i}: ${space}`);
        }
      };
      await guide.press('Show me where');
      await ringed('[data-screen=books] li:not([hidden]) a');
      await guide.tap(0, '[data-screen=books] li:not([hidden]) a');
      await both('book ready light en');
      await comes(guide.steps, ['✓ taps a book', '> taps Remove', 'confirms', 'taps Undo']);
      // A dialog opens and closes in both, and the keyboard stays with the phone somebody uses.
      const focus = () => guide.look((root, phones) => phones.map((doc) => doc.hasFocus()));
      await guide.tap(1, '[data-screen=book] main .button');
      await both('book remove light en');
      assert.deepEqual(await focus(), [false, true]);
      await guide.press('Show me where');
      await ringed('dialog .danger');
      await guide.tap(0, 'dialog .danger');
      await both('books removed light en');
      assert.deepEqual(await focus(), [true, false]);
      await comes(guide.steps, ['✓ taps a book', '✓ taps Remove', '✓ confirms', '> taps Undo']);
      await guide.page.evaluate(() => history.back());
      await both('book ready light en');
      await comes(guide.steps, ['✓ taps a book', '> taps Remove', 'confirms', 'taps Undo']);
      await guide.press('confirms'); // a step in the guide leads there
      await both('book remove light en');
      await guide.press('Start again');
      await both('books ready light en');

      const states = () => guide.look((root) => [...root.querySelectorAll('input[name=state]')].map((el) => `${el.checked ? '> ' : ''}${el.parentElement.innerText.trim()}`));
      await comes(states, ['> Normal', 'A book was just removed', 'Still loading', 'Nothing there yet', 'Something goes wrong']);
      await guide.press('Nothing there yet');
      await both('books empty light en');
      await guide.press('Dark');
      await guide.press('မြန်မာ');
      await both('books empty dark my');
      await guide.press('Large');
      await comes(() => guide.look((root, phones) => phones.map((doc) => doc.defaultView.getComputedStyle(doc.documentElement).fontSize)), ['32px', '32px']);
      assert.equal(await guide.look((root) => root.querySelector('aside').scrollWidth - root.querySelector('aside').clientWidth), 0);

      const room = () => guide.look((root) => [root.querySelector('main').offsetWidth === innerWidth, !!root.querySelector('aside')?.checkVisibility()]);
      await guide.press('Close');
      await comes(room, [true, false]);
      await guide.press('Guide');
      await comes(room, [false, true]);

      const small = await openGuide(browser, 'guide/prototype.html', '?guide', { width: 390, height: 844, mobile: true });
      assert.deepEqual(await small.look((root, phones) => [root.querySelector('aside').checkVisibility(), phones.length]), [true, 1]);
      const plain = await browser.newPage({ width: 390, height: 844, mobile: true });
      await plain.goto(pathToFileURL(path.join(tmp, 'guide/prototype.html')).href, { settle: 200 });
      assert.deepEqual(await plain.evaluate(() => [window.prototype.view.screen, document.querySelectorAll('iframe').length]), ['books', 0]); // on a phone: the product
      const folder = await openGuide(browser, 'guide/prototype/index.html', '?guide');
      await comes(folder.places, ['books ready light en', 'books ready light en']);
      assert.ok(await folder.look((root) => root.querySelector('aside').checkVisibility()));
      // A website stands in the rest of the window, in its own size.
      await run(script, ['new', 'guide/web']);
      await run(script, ['bundle', 'guide/web']);
      const site = await openGuide(browser, 'guide/web.html');
      await comes(() => site.look((root, phones) => [phones.length, phones[0]?.defaultView.innerWidth === innerWidth - root.querySelector('aside').offsetWidth, phones[0]?.defaultView.innerHeight === innerHeight]), [1, true, true]);
      // Burmese is built in, and its steps are numbered 1, 2, 3 as well.
      await run(script, ['new', 'guide/burmese', '--lang', 'my']);
      await run(script, ['bundle', 'guide/burmese']);
      const burmese = await openGuide(browser, 'guide/burmese.html');
      const spoken = await burmese.look((root) => root.querySelector('aside').innerText.replaceAll('\u2060', ''));
      for (const said of ['စမ်းကြည့်ရန်', 'ဘယ်နေရာလဲ ပြပါ', 'ဒီလိုဖြစ်ခဲ့ရင်', 'တစ်ခုခု မှားနေပါတယ်', 'အပြင်အဆင်', 'ဘာသာစကား']) assert.ok(spoken.includes(said), said);
      assert.equal(await burmese.look((root) => getComputedStyle(root.querySelector('li button'), '::before').content), 'counter(step)');
      for (const { page } of [guide, small, folder, site, burmese]) assert.deepEqual(page.problems, []);
    } finally {
      await browser.close();
    }
  });

  test('the guide names a step nobody presses, one with several presses, and is left out when asked', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    await run(script, ['new', 'steps/prototype', '--platform', 'ios,android']);
    const index = 'steps/prototype/index.html';
    const example = read(index);
    const flows = [
      { name: 'Two of them', steps: [['books?state=empty', 'taps + twice', { press: ['More', 'More'] }], ['books?state=empty', 'the courier arrives', { outside: true }], ['book', 'nothing leads on here'], 'books?state=loading'] },
      { name: 'Another one', steps: [['book', 'goes back'], 'books'] },
      { name: 'A form', steps: [['books', 'writes a name', { type: { Name: 'Ma Ma', gift: true } }], 'book'] },
      { name: 'Over two places', steps: [['books', 'looks into the empty list first', { press: ['Choose', '.empty a'] }], 'book'] },
    ];
    const settings = (more) => example.replace(/"flows": \[[\s\S]*?\n {2}\]/, `"flows": ${JSON.stringify(flows)}${more}`)
      .replace('"en": {', '"en": { "state.empty": "No book was ever saved",')
      .replace('<main class="stack">', '<main class="stack"><button class="button" id="more">More</button><button data-go="#/books?state=empty">Choose</button><output>0</output><p id="swipe">Swipe here</p><svg id="map" width="200" height="40"><rect width="200" height="40" fill="#ccc"/></svg><label>Name <input></label><label><input type="checkbox" id="gift"> Gift</label>')
      .replace('<script src="icons.js">', '<script>document.getElementById("more").onclick = () => { document.querySelector("output").value += "+"; }; document.getElementById("swipe").onpointerup = () => window.prototype.go("#/book"); document.getElementById("map").onclick = ({ clientX, currentTarget }) => { currentTarget.dataset.at = Math.round(clientX - currentTarget.getBoundingClientRect().left); };</script><script src="icons.js">');
    write(index, settings(''));
    await run(script, ['bundle', 'steps/prototype']);
    write(index, settings(', "guide": false'));
    await run(script, ['bundle', 'steps/prototype', '--out', 'steps/alone.html']);
    const browser = await launch();
    try {
      const guide = await openGuide(browser, 'steps/prototype.html');
      await comes(guide.steps, ['> taps + twice', 'the courier arrives', 'nothing leads on here']);
      assert.ok(await guide.look((root) => root.querySelector('input[name=state][value=empty]').parentElement.innerText.includes('No book was ever saved')));
      await guide.tap(0, '#more');
      await comes(() => guide.look((root, phones) => phones.map((doc) => doc.querySelector('output').value)), ['0+', '0+']);
      assert.equal((await guide.steps())[0], '> taps + twice');
      await guide.tap(1, '#more');
      await comes(guide.steps, ['✓ taps + twice', '> the courier arrives', 'nothing leads on here']);
      // A drawing is pressed at the same spot, and not in its middle.
      const [left, top, right] = await guide.box(0, '#map');
      await guide.page.click(left + (right - left) / 4, top + 5);
      await comes(() => guide.look((root, phones) => phones.map((doc) => Math.abs(doc.getElementById('map').dataset.at - 50) <= 1)), [true, true]);
      await guide.press('Let it happen');
      await comes(guide.places, ['book ready light en', 'book ready light en']);
      await guide.press('Show me where');
      await comes(() => guide.look((root) => root.querySelector('.help').innerText.replace(/\s+/g, ' ').trim()), 'Show me where Let it happen There is nothing to press for this step.');
      await guide.press('Another one');
      await comes(guide.steps, ['> goes back']);
      // What cannot be done again in the other phone, it is led to: here a gesture of the prototype's own script.
      await guide.press('Two of them');
      await comes(guide.places, ['books empty light en', 'books empty light en']);
      await guide.tap(1, '#swipe');
      await comes(guide.places, ['book ready light en', 'book ready light en']);
      // What the step says is typed for whoever does not want to, and only there.
      const fill = () => guide.look((root) => [...root.querySelectorAll('.help button')].find((el) => el.textContent === 'Fill it in for me').checkVisibility());
      assert.equal(await fill(), false);
      await guide.press('A form');
      await comes(fill, true);
      await comes(guide.places, ['books ready light en', 'books ready light en']);
      await guide.press('Fill it in for me');
      await comes(() => guide.look((root, phones) => phones.map((doc) => [doc.querySelector('label input').value, doc.getElementById('gift').checked])), [['Ma Ma', true], ['Ma Ma', true]]);
      const rings = () => guide.look((root) => [...root.querySelectorAll('.glass i')].map((ring) => ring.hidden));
      await comes(rings, [false, false]);
      // Whoever has walked away is led back to the step. The ring goes along to its second press, which stands in another state.
      await guide.press('Over two places');
      await comes(guide.places, ['books ready light en', 'books ready light en']);
      await guide.press('No book was ever saved');
      await comes(guide.places, ['books empty light en', 'books empty light en']);
      await guide.press('Show me where');
      await comes(guide.places, ['books ready light en', 'books ready light en']);
      await comes(rings, [false, false]);
      await guide.tap(0, '[data-go="#/books?state=empty"]');
      const onLink = () => guide.look((root, phones) => phones.map((doc, i) => { const [ring, link] = [root.querySelectorAll('.glass i')[i], doc.querySelector('.empty a')]; return !ring.hidden && Math.abs(ring.offsetTop + ring.offsetHeight / 2 - link.getBoundingClientRect().top - link.offsetHeight / 2) < 2; }));
      await comes(onLink, [true, true]);
      await guide.press('Show me where'); // on the way it does not lead back
      await comes(guide.places, ['books empty light en', 'books empty light en']);
      await comes(onLink, [true, true]);
      await guide.tap(1, '.empty a');
      await comes(guide.steps, ['✓ looks into the empty list first']);
      // Somebody is quicker than the phones open.
      await guide.look((root) => { for (const words of ['Another one', 'Dark']) [...root.querySelectorAll('button,label')].find((el) => el.innerText.trim() === words).click(); });
      await comes(guide.places, ['book ready dark en', 'book ready dark en']);
      assert.deepEqual(guide.page.problems, []);

      const alone = await openGuide(browser, 'steps/alone.html');
      assert.equal(await alone.look((root) => root.querySelector('aside')), null);
      await alone.tap(0, '[data-screen=books] .empty a');
      await comes(alone.places, ['book ready light en', 'books empty light en']);
    } finally {
      await browser.close();
    }
  });

  test('the guide waits for a form that refuses, fills in lists and files, and goes on when only something is written', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    const screens = place('teas', `<form id="f" class="stack" data-own>${field('name', 'Name', '<input id="name" required>')}<button class="button">Add</button></form><ul class="list" id="list"></ul>`)
      + place('search', `${field('q', 'Search', '<input id="q" type="search">')}<a class="button" href="#/done">Show all</a>`) + place('table', form(people + field('photo', 'Photo', '<input id="photo" type="file">'))) + done('teas');
    const flows = [
      { name: 'Add a tea', steps: [['teas', 'writes it, adds it', { type: { Name: 'Green tea' }, press: 'Add' }], ['teas', 'sees it in the list', { outside: true }], ['done']] },
      { name: 'Find it', steps: [['search', 'writes green', { type: { Search: 'green' } }], ['search', 'opens the list'], ['done']] },
      { name: 'A table', steps: [['table', 'chooses, sends', { type: { People: '4 people', Photo: 'table.jpg' } }], ['done']] },
    ];
    await draw('waits/prototype', screens, { settings: { platforms: ['ios', 'android'], flows }, options: ['--platform', 'ios,android'], own: "f.addEventListener('submit', () => { if (f.checkValidity()) { const row = document.createElement('li'); row.textContent = f.elements[0].value; list.append(row); } });" });
    await run(script, ['bundle', 'waits/prototype']);
    const browser = await launch();
    try {
      const guide = await openGuide(browser, 'waits/prototype.html');
      const help = () => guide.look((root) => [...root.querySelectorAll('.help button')].filter((el) => el.checkVisibility()).map((el) => el.textContent.replaceAll('\u2060', '')));
      const rows = () => guide.look((root, phones) => phones.map((doc) => doc.querySelectorAll('#list li').length));
      await comes(guide.steps, ['> writes it, adds it', 'sees it in the list']);
      await guide.tap(0, '#f button'); // empty: it is refused
      await comes(rows, [0, 0]);
      assert.deepEqual(await guide.steps(), ['> writes it, adds it', 'sees it in the list']);
      await guide.press('Fill it in for me');
      await comes(() => guide.look((root, phones) => phones.map((doc) => [doc.getElementById('name').value, doc.querySelector('#f .error').checkVisibility()])), [['Green tea', false], ['Green tea', false]]);
      await guide.tap(0, '#f button');
      await comes(guide.steps, ['✓ writes it, adds it', '> sees it in the list']);
      await comes(rows, [1, 1]);
      await comes(help, ['Let it happen']);
      // Nothing is pressed after writing, so the guide goes on by itself once it is written.
      await guide.press('Find it');
      await comes(help, ['Fill it in for me']);
      await guide.press('Fill it in for me');
      await comes(guide.steps, ['✓ writes green', '> opens the list']);
      await comes(() => guide.look((root, phones) => phones.map((doc) => doc.getElementById('q').value)), ['green', 'green']);
      await guide.press('A table');
      await comes(help, ['Show me where', 'Fill it in for me']);
      await guide.press('Fill it in for me'); // at once: the phones of this flow may still be opening, and have no fields yet
      await comes(() => guide.look((root, phones) => phones.map((doc) => [doc?.getElementById('people')?.value, doc?.getElementById('photo')?.files[0]?.name])), [['4', 'table.jpg'], ['4', 'table.jpg']]);
      await guide.tap(1, '[data-screen=table] .button');
      await comes(guide.places, ['done ready light en', 'done ready light en']);
      assert.deepEqual(guide.page.problems, []);
    } finally {
      await browser.close();
    }
  });

  test('what somebody types stands in both phones, and stays after another language, state and Back', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    await run(script, ['new', 'typed/prototype', '--platform', 'ios,android']);
    const index = 'typed/prototype/index.html';
    // The script of the prototype draws its fields again each time, and the last one with a value of its own.
    write(index, read(index).replace('<main class="stack">', '<main class="stack"><div id="fields"></div><a href="#/books?lang=my">Burmese</a>').replace('</ul>', '</ul><div style="height:1500px"></div>').replace('<script src="icons.js">', `<script>
      let drawn = 0;
      document.addEventListener('screen', ({ detail: { screen } }) => {
        if (screen !== 'books') return;
        drawn += 1;
        document.getElementById('fields').innerHTML = '<input name="who" aria-label="Name"><input name="gift" type="checkbox" aria-label="Gift"><input name="count" aria-label="How many" value="' + drawn + '">';
      });
    </script><script src="icons.js">`));
    fs.rmSync(path.join(tmp, 'typed/prototype/guide.js')); // an older folder has none: the bundle takes the one of the skill
    await run(script, ['bundle', 'typed/prototype']);
    const browser = await launch();
    try {
      const guide = await openGuide(browser, 'typed/prototype.html');
      const fields = () => guide.look((root, phones) => phones.map((doc) => [doc.querySelector('[name=who]')?.value, doc.querySelector('[name=gift]')?.checked]));
      const both = (...typed) => comes(fields, [typed, typed]);
      await guide.tap(0, '[name=who]');
      for (const part of ['Su', ' Su']) { await guide.page.type(part); await guide.page.settle(50); }
      await both('Su Su', false);
      await guide.tap(1, '[name=gift]');
      await both('Su Su', true);
      await guide.tap(0, 'a[href*="lang=my"]'); // the product's own switch counts like the one in the guide
      await comes(guide.places, ['books ready light my', 'books ready light my']);
      await comes(() => guide.look((root) => root.querySelector('input[name=lang]:checked').value), 'my');
      await both('Su Su', true);
      const [left, top] = await guide.box(1, '#fields');
      await guide.page.call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: left + 40, y: top + 200, deltaX: 0, deltaY: 400 });
      await comes(() => guide.look((root, phones) => { const [a, b] = phones.map(({ scrollingElement: { scrollTop, scrollHeight, clientHeight } }) => scrollTop / (scrollHeight - clientHeight)); return b > 0.1 && Math.abs(a - b) < 0.02; }), true);
      await guide.press('Something goes wrong');
      await comes(guide.places, ['books error light my', 'books error light my']);
      await both('Su Su', true);
      await guide.press('taps Remove');
      await comes(guide.places, ['book ready light my', 'book ready light my']);
      await guide.tap(1, '[data-screen=book] [data-go=back]');
      await comes(guide.places, ['books error light my', 'books error light my']);
      await both('Su Su', true);
      const counted = await guide.look((root, phones) => phones.map((doc) => Number(doc.querySelector('[name=count]').value)));
      assert.ok(counted.every((count) => count > 1), `a value the script has changed itself is not taken back: ${counted}`);
      await guide.press('Start again'); // the next person finds it empty
      await both('', false);

      // The product alone, as on a phone, with the back button of the browser.
      const page = await browser.newPage({ width: 402, height: 874, mobile: true });
      await page.goto(pathToFileURL(path.join(tmp, 'typed/prototype.html')).href, { settle: 200 });
      await page.evaluate(() => { document.querySelector('[name=who]').value = 'Su Su'; window.prototype.go('#/book'); });
      await comes(() => page.evaluate(() => window.prototype.view.screen), 'book');
      await page.evaluate(() => history.back());
      await comes(() => page.evaluate(() => [window.prototype.view.screen, document.querySelector('[name=who]').value]), ['books', 'Su Su']);
    } finally {
      await browser.close();
    }
  });

  test('the shell reads amounts and telephone numbers in the digits of any script, and never guesses', { skip: needs.browser }, async () => {
    await run(path.join(designer, 'scripts/prototype.mjs'), ['new', 'numbers/prototype', '--lang', 'my']);
    const amounts = {
      1500: ['1500', '၁,၅၀၀', '၁၅ဝဝ', '၁,၅၀၀ ကျပ်', 'Ks. 1,500/-', '1 500 Ks', 'MMK1500', '1.500', "1'500", '1500.'],
      12.5: ['12.5', '12,50 €', 'US$ 12.50', '१२.५'], 1500.5: ['1,500.50', '1.500,50'], 150000: ['1,50,000', '150.000'], 0.5: ['0.5', '.5', '0.500'], 0: ['0', '၀'], '-500': ['-500'],
      null: ['', ' ', 'soon', 'ကျပ်', '5 lakh', '၅ သိန်း', '5k', '12 34', '10-20', '50%', '1,500,00', '09 123 456', '1500 for two', '1e5'],
    };
    const phones = { '09123456789': ['၀၉ ၁၂၃ ၄၅၆ ၇၈၉', '09-123-456-789'], '+959123456': ['+95 (0)9 123 456', '+၉၅ ၉ ၁၂၃ ၄၅၆'], '021234567': ['(02) 123-4567'], null: ['', 'call me', '12', '09 123 456 or 09 789', '1234567890123456'] };
    const browser = await launch();
    try {
      const page = await browser.newPage({ width: 402, height: 874 });
      await page.goto(`${pathToFileURL(path.join(tmp, 'numbers/prototype/index.html'))}?raw`, { settle: 100 });
      for (const [name, list] of [['number', amounts], ['tel', phones]]) {
        for (const [wanted, typed] of Object.entries(list)) {
          const got = await page.evaluate((fn, words) => words.map((text) => window.prototype[fn](text)), name, typed);
          assert.deepEqual(got, typed.map(() => (wanted === 'null' ? null : name === 'number' ? Number(wanted) : wanted)), `${name}: ${typed.join(' | ')}`);
        }
      }
      assert.deepEqual(await page.evaluate(() => [window.prototype.number(), window.prototype.number(null), window.prototype.number(1500), window.prototype.tel()]), [null, null, 1500, null]);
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
    assert.match(read('burmese/TEXTS.csv'), /^\ufeffScreen,Key,Burmese \(my\),English \(en\),"Longest, in letters",Note\r\nသိမ်းထားသော စာအုပ်များ,books\.title,သိမ်းထားသော စာအုပ်များ,Saved books,16,\r\n/);
    const browser = await launch();
    try {
      const page = await browser.newPage({ width: 200, height: 600 });
      await page.goto(`${pathToFileURL(path.join(tmp, 'burmese/prototype/index.html'))}?raw#/books`, { settle: 100 });
      const phrases = await page.evaluate(() => [...document.querySelectorAll('[data-screen=books] h1 whole-phrase')].map((el) => [el.textContent.replaceAll('\u2060', ''), el.getClientRects().length]));
      assert.deepEqual(phrases, [['သိမ်းထားသော', 1], ['စာအုပ်များ', 1]]);
      // The names that the guide, the board and the table of texts show.
      const names = await page.evaluate(() => [document.title, ...[...document.querySelectorAll('[data-title]')].map((el) => el.dataset.title), ...window.prototype.config.flows.flatMap(({ name, goal, steps }) => [name, goal, ...steps.map(([, words]) => words ?? 'စာ')])]);
      assert.deepEqual(names.filter((words) => !/[က-အ]/.test(words) || /[A-Za-z]/.test(words)), []);
      // And what the guide calls the one state that is not among its own words.
      assert.match(await page.evaluate(() => window.prototype.strings.my['state.removed']), /^[\u1000-\u109f ]+$/);
    } finally {
      await browser.close();
    }
  });

  test('prototype.mjs writes a table of every text in the order of the screens, and takes the corrected one back', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    const index = await draw('words/prototype', `<template data-part="tabs"><a href="#/shop" data-t="tab.shop">Shop</a></template>
<section data-screen="shop" data-title="Shop" data-states="ready, offline">
  <main><h1 data-t="shop.title">Bread &amp; more</h1><p data-when="offline" data-t="shop.offline">No connection.
    These are the prices of {asOf}.</p><p id="left"></p>
    <input data-t-placeholder="shop.search" placeholder="Bread, cake" data-t-aria-label="shop.find" aria-label="Search"><a href="#/cart">Rye loaf</a></main>
  <nav data-use="tabs"></nav>
</section>
<section data-screen="cart" data-title="Cart" data-states="ready, bank"><main><h1 data-t="cart.title">Cart</h1><button data-only="ios" data-t="cart.pay">Pay</button><button data-t="cart.more">+ Add</button><p class="visually-hidden" data-t="shop.offline">No connection.
    These are the prices of {asOf}.</p></main>
  <dialog data-when="bank" data-only-model><p data-t="cart.bank">Your bank answers here</p></dialog></section>`, {
      strings: { en: { left: '{n} left', nowhere: 'Nobody says this' }, my: { left: 'ကျန် {n}', nowhere: 'ဘယ်သူမှ', 'tab.shop': 'ဆိုင်', 'shop.title': 'ပေါင်မုန့်', 'shop.search': 'မုန့်', 'shop.find': 'ရှာရန်', 'cart.title': 'ခြင်း', 'cart.more': 'ထပ်ထည့်', 'cart.bank': 'ဘဏ်', 'shop.offline': 'အင်တာနက် မရှိပါ။' } },
      own: `document.addEventListener('screen', () => { for (const el of document.querySelectorAll('[data-t="shop.offline"]')) el.textContent = el.textContent.replace('{asOf}', '14:05'); left.textContent = window.prototype.t('left', { n: 3 }); });`,
    });
    const page = read(index);
    const said = await run(script, ['texts', 'words/prototype']);
    const table = read('words/TEXTS.csv');
    assert.equal(table, `\ufeffScreen,Key,English (en),Burmese (my),"Longest, in letters",Note
Shared parts,tab.shop,Shop,ဆိုင်,4,
Shop,shop.title,Bread & more,ပေါင်မုန့်,12,
Shop,shop.offline,No connection. These are the prices of {asOf}.,အင်တာနက် မရှိပါ။,46,"state: offline; also on Cart; filled in: {asOf} = 14:05"
Shop,shop.search,"Bread, cake",မုန့်,11,hint inside the field
Shop,shop.find,Search,ရှာရန်,6,"read out by the screen reader, not visible"
Shop,left,{n} left,ကျန် {n},8,filled in: {n} = 3
Cart,cart.title,Cart,ခြင်း,4,
Cart,cart.pay,Pay,,3,iPhone only
Cart,cart.more,'+ Add,ထပ်ထည့်,5,
Cart,cart.bank,Your bank answers here,ဘဏ်,22,"only in the prototype, not in the product; state: bank"
General,nowhere,Nobody says this,ဘယ်သူမှ,16,"not seen on any screen: it comes after a press, or nothing uses it"
`.replaceAll('\n', '\r\n'));
    assert.match(said, /1 of them lacks a language: cart\.pay \(Burmese\)/);
    assert.match(said, /Not the same things in braces as in English, so something is not filled in: shop\.offline \(Burmese\)/);
    assert.match(said, /Without a key, so not in the table: "Rye loaf"\./);

    // There and back again nothing has changed, also when a spreadsheet of another country has saved it.
    assert.match(await run(script, ['texts', 'words/prototype', '--in', 'words/TEXTS.csv']), /says the same as the prototype/);
    write('words/german.csv', table.slice(1).split('\r\n').map((line) => [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map(([, cell]) => cell).join(';')).join('\n'));
    assert.match(await run(script, ['texts', 'words/prototype', '--in', 'words/german.csv']), /says the same as the prototype/);
    assert.equal(read(index), page);

    // Corrected words go to every place of the key, and nothing is dropped in silence.
    write('words/corrected.csv', table.replace('No connection. These are', 'You are offline. These are').replace('{n} left', '{count} "left"').replace('cart.pay,Pay,,', 'cart.pay,Pay,ငွေပေးရန်,').replace('Search,ရှာရန်', 'Find "it" & more,')
      .replace('Longest, in letters', 'Remark').replace('General,nowhere', 'General,gone.key').replace("'+ Add,", '=Add,'));
    const taken = await run(script, ['texts', 'words/prototype', '--in', 'words/corrected.csv']);
    for (const words of ['shop.offline, English: "No connection. These are the prices of {asOf}." → "You are offline. These are the prices of {asOf}."', 'New in Burmese: cart.pay', 'left, English: nobody fills in {count}', 'no such key: gone.key', 'Empty in the table, so the words stay as they are: shop.find (Burmese)', 'In the prototype, but not in the table: nowhere', 'Columns that are not read: "Remark"']) assert.ok(taken.includes(words), `${words}\n${taken}`);
    const next = read(index);
    assert.equal(next.match(/>You are offline\. These are the prices of \{asOf\}\.</g).length, 2);
    assert.match(next, /aria-label="Find &quot;it&quot; &amp; more"/);
    assert.match(next, /"left": "\{count\} \\"left\\""/);
    assert.match(next, /"shop\.offline": "အင်တာနက် မရှိပါ။",\n {4}"cart\.pay": "ငွေပေးရန်"\n/);
    const words = JSON.parse(next.match(/id="strings">([\s\S]*?)<\/script>/)[1]);
    assert.deepEqual([words.my['shop.find'], words.en.nowhere], ['ရှာရန်', 'Nobody says this']);

    // A column with a language that is new, and a table that somebody has corrected since is not written over.
    write('words/TEXTS.csv', 'Key,Thai (th)\ncart.title,ตะกร้า\n');
    fs.utimesSync(path.join(tmp, index), new Date(0), new Date(0));
    assert.match(await run(script, ['texts', 'words/prototype'], 2), /is newer than the prototype and has other words \(cart\.title\)/);
    await run(script, ['texts', 'words/prototype', '--in', 'words/TEXTS.csv']);
    assert.equal(JSON.parse(read(index).match(/id="strings">([\s\S]*?)<\/script>/)[1]).th['cart.title'], 'ตะกร้า');

    // Saved without its letters, or not as a table at all: said before anything is changed.
    const before = read(index);
    write('words/ansi.csv', 'Key,Burmese (my)\ncart.title,?????\n');
    assert.match(await run(script, ['texts', 'words/prototype', '--in', 'words/ansi.csv'], 2), /without the letters of Burmese/);
    write('words/book.csv', 'PK\u0003\u0004');
    assert.match(await run(script, ['texts', 'words/prototype', '--in', 'words/book.csv'], 2), /is a workbook/);
    write('words/keys.csv', 'Text,Burmese (my)\nCart,ခြင်း\n');
    assert.match(await run(script, ['texts', 'words/prototype', '--in', 'words/keys.csv'], 2), /no column "Key"/);
    assert.equal(read(index), before);
  });

  test('a link or an icon in a text that is translated stays, and a column for notes is no language', { skip: needs.browser }, async () => {
    const script = path.join(designer, 'scripts/prototype.mjs');
    const screens = '<section data-screen="shop" data-title="Shop"><main class="stack"><h1 data-t="shop.title">Shop</h1><p data-t="shop.terms">By paying you accept the <a href="#/terms">terms</a>.</p><button class="button" data-go="#/terms"><i data-icon="plus"></i> <span data-t="shop.add">Add</span></button></main></section><section data-screen="terms" data-title="Terms"><main class="stack"><h1>Terms</h1><a class="button" href="#/shop">Back to the shop</a></main></section>';
    const index = await draw('inner/prototype', screens, { strings: { my: { 'shop.title': 'ဆိုင်', 'shop.terms': 'စည်းမျဉ်းများကို လက်ခံပါသည်။', 'shop.add': 'ထည့်ရန်' } } });
    const browser = await launch();
    try {
      const page = await browser.newPage({ width: 402, height: 874 });
      await page.goto(`${pathToFileURL(path.join(tmp, index))}?raw&lang=my#/shop?lang=my`, { settle: 200 });
      assert.deepEqual(await page.evaluate(() => [document.querySelector('h1').textContent.replaceAll('\u2060', ''), document.querySelectorAll('p a, button svg').length]), ['ဆိုင်', 2]);
    } finally {
      await browser.close();
    }
    await run(script, ['check', 'inner/prototype', '--fast']);
    assert.match(read('inner/review/check.md'), /- shop\.terms \(<a> stands in it, so put data-t on a <span> around the words alone\)/);
    // "(old)" looks like the code of a language. A new language is one whose code is right.
    await run(script, ['texts', 'inner/prototype']);
    const [head, ...rows] = read('inner/TEXTS.csv').split('\r\n').filter(Boolean);
    write('inner/back.csv', [`${head},Burmese (old),Thai (th)`, ...rows.map((row) => `${row},စကားဟောင်း,${row.includes('shop.title') ? 'ร้าน' : ''}`)].join('\r\n'));
    await run(script, ['texts', 'inner/prototype', '--in', 'inner/back.csv']);
    const strings = JSON.parse(read(index).match(/id="strings">([\s\S]*?)<\/script>/)[1]);
    assert.deepEqual([Object.keys(strings).sort(), strings.th], [['my', 'th'], { 'shop.title': 'ร้าน' }]);
  });

  test('fonts.mjs leaves the Latin letters to a family for them that is named after the font of a script', async () => {
    const fonts = async (folder, ...args) => {
      fs.mkdirSync(path.join(tmp, folder), { recursive: true });
      const out = await run('--import', [registry, path.join(designer, 'scripts/fonts.mjs'), folder, ...args]);
      return { out, faces: [...read(`${folder}/fonts.css`).matchAll(/font-family: "([^"]+)".*?url\("fonts\/[a-z]+-[a-z]+-([a-z-]+?)-400.*?unicode-range: ([^;]+);/g)].map(([, family, part, range]) => `${family} ${part} ${range.split(',')[0]}`) };
    };
    const both = await fonts('face/one', 'Leaf Script', 'Plain Sans');
    assert.deepEqual(both.faces, ['Leaf Script myanmar U+20', 'Plain Sans latin U+0000-00FF'], 'its own letters and the space');
    assert.match(both.out, /Leaf Script stands before Plain Sans/);
    assert.equal(fs.existsSync(path.join(tmp, 'face/one/fonts/leaf-script-latin-400-normal.woff2')), false);
    assert.doesNotMatch(read('face/one/fonts.css'), /\.mjs/);
    // Alone, or when somebody asks for them, it keeps its Latin letters.
    const all = ['Leaf Script myanmar U+1000-109F', 'Leaf Script latin U+0000-00FF'];
    assert.deepEqual((await fonts('face/two', 'Leaf Script')).faces, all);
    assert.deepEqual((await fonts('face/three', 'Leaf Script', '--scripts', 'myanmar,latin')).faces, all);
    // With the family for Latin letters before it, or put there by an earlier call, the script says what that means.
    const hint = /Leaf Script has Latin letters too[^\n]*that one last/;
    for (const { out } of [both, await fonts('face/five', 'Leaf Script'), await fonts('face/six', 'Plain Sans')]) assert.doesNotMatch(out, hint);
    assert.match((await fonts('face/four', 'Plain Sans', 'Leaf Script')).out, hint);
    assert.match((await fonts('face/six', 'Leaf Script')).out, hint);
  });

  test('fonts by name: the newest package in the form that is known, and plain words when there is only another', { skip: needs.browser }, async () => {
    fs.mkdirSync(path.join(tmp, 'form'), { recursive: true });
    await run('--import', [registry, path.join(designer, 'scripts/fonts.mjs'), 'form', 'Leaf Script']);
    assert.match(read('form/fonts.css'), /font-family: "Leaf Script"/, 'neither 5.0.9 nor 6.0.0');
    assert.match(await run('--import', [registry, path.join(designer, 'scripts/fonts.mjs'), 'form', 'New Sans'], 2), /"New Sans" only in a form that this script cannot read yet/);
    // The report comes with its own font without being asked. When that cannot be had, it is written all the same.
    const example = JSON.parse(fs.readFileSync(path.join(audit, 'assets/findings.example.json'), 'utf8'));
    const report = (name, language) => {
      write(`form/${name}.json`, JSON.stringify({ ...example, language, findings: example.findings.map((finding) => ({ ...finding, evidence: [] })) }));
      return run('--import', [registry, path.join(audit, 'scripts/report.mjs'), `form/${name}.json`, '--out', `form/${name}`, '--no-pdf']);
    };
    assert.doesNotMatch(await report('own', 'en'), /could not be loaded/);
    assert.match(read('form/own/report.html'), /@font-face \{ font-family: "Source Sans 3"/);
    assert.match(await report('without', 'th'), /Noto Sans Thai could not be loaded, so the report uses the letters of this computer/);
    assert.match(read('form/without/report.html').replaceAll('\u00a0', ' '), /too pale to read in daylight/);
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

  test('tokens.mjs says when it has measured nothing', async () => {
    write('few/tokens.json', JSON.stringify({ color: { light: { sand: { $type: 'color', $value: '#eeddcc' } }, dark: { sand: { $type: 'color', $value: '#332211' } } } }));
    assert.match(await run(path.join(designer, 'scripts/tokens.mjs'), ['check', 'few/tokens.json']), /light: nothing measured/);
  });

  test('tokens.mjs takes a ground with its words in one call, and asks nothing about a colour that carries nothing', async () => {
    const tokens = path.join(designer, 'scripts/tokens.mjs');
    await run(tokens, ['new', '--accent', '#0f766e', '--out', 'pair/tokens.json']);
    const add = (name, light, dark, ...purpose) => ['add', 'pair/tokens.json', name, '--light', light, '--dark', dark, ...purpose];
    assert.doesNotMatch(await run(tokens, add('ticket', '#8b1a2b', 'rgb(92, 15, 29)', '--words', '#ffffff,#ffe3e6')), /Not measured/);
    assert.doesNotMatch(await run(tokens, add('shade', '#eeeeee', '#222222', '--decorative')), /Not measured/);
    await run(tokens, ['build', 'pair/tokens.json', '--css', 'pair/tokens.css']);
    assert.match(read('pair/tokens.css'), /--color-on-ticket: #ffffff;[\s\S]*--color-on-ticket: #ffe3e6;/);
    // Two colours that cannot be read together are named, and a colour without a purpose is not taken.
    assert.match(await run(tokens, add('pale', '#fde68a', '#4a3a06', '--words', '#ffffff'), 1), /light: onPale on pale is 1\.\d+:1/);
    const before = read('pair/tokens.json');
    for (const purpose of [[], ['--decorative', '--on', 'bg'], ['--words', 'white,nothing']]) await run(tokens, add('odd', '#eeeeee', '#222222', ...purpose), 2);
    assert.equal(read('pair/tokens.json'), before);
  });

  test('theme.ts for iPhone and Android holds the own colours and what the prototype draws, and no greys of the tokens', { skip: needs.browser }, async () => {
    const [script, tokens] = ['prototype.mjs', 'tokens.mjs'].map((name) => path.join(designer, 'scripts', name));
    await run(tokens, ['new', '--accent', '#8b1a2b', '--out', 'app/tokens.json']);
    await run(script, ['new', 'app/prototype', '--platform', 'ios,android']);
    // What the designer changes in the look of one system has to arrive as well.
    write('app/prototype/index.html', read('app/prototype/index.html').replace('</head>', '<style>:root[data-platform="android"] { --secondary-container: light-dark(#e7dddc, #4a4140); --color-seat-free: light-dark(#1f6f43, #7fd1a0); }</style>\n</head>'));
    // Names with a dash or a number in front, and a colour of the product that has another value on Android.
    const all = JSON.parse(read('app/tokens.json'));
    all.radius['2xl'] = { $type: 'dimension', $value: { value: 32, unit: 'px' } };
    all.color.light['seat-free'] = { $type: 'color', $value: '#0f766e' };
    all.color.dark['seat-free'] = { $type: 'color', $value: '#5eead4' };
    write('app/tokens.json', JSON.stringify(all));
    const build = (file, ...options) => run(tokens, ['build', 'app/tokens.json', '--rn', file, ...options]);
    assert.match(await build('app/theme.ts'), /left to the system[^\n]* bg, surface, /);
    const theme = read('app/theme.ts');
    const palette = theme.match(/const palette = \{[\s\S]*?\n\} as const;/)[0];
    assert.match(palette, /accent: '#8b1a2b'/);
    assert.doesNotMatch(palette, /\b(bg|surface|surfaceRaised|text|textMuted|border|controlBorder|scrim):/);
    assert.match(theme, /secondaryContainer: '#e7dddc'[\s\S]*secondaryContainer: '#4a4140'/);
    assert.match(palette, /'seat-free': Platform\.select\(\{ ios: '#0f766e', default: '#1f6f43' \}\),[\s\S]*'seat-free': Platform\.select\(\{ ios: '#5eead4', default: '#7fd1a0' \}\),/);
    assert.match(theme, /export const Radius = \{[^\n]* '2xl': 32 \}/);
    assert.match(theme, /body: Platform\.select\(\{ ios: \{ size: 17, [^}]+\}, default: \{ size: 16, [^}]+\} \}\)/);
    const browser = await launch();
    try {
      const page = await browser.newPage({ width: 412, height: 915 });
      for (const scheme of ['light', 'dark']) {
        await page.goto(`${pathToFileURL(path.join(tmp, 'app/prototype/index.html'))}?raw&theme=${scheme}#/books?platform=android`, { settle: 100 });
        const drawn = await page.evaluate((dark) => { document.documentElement.dataset.theme = dark; const { backgroundColor, color } = getComputedStyle(document.querySelector('[data-screen]:not([hidden])')); return { surface: backgroundColor, onSurface: color }; }, scheme);
        const roles = theme.match(/export const material = \{[\s\S]*?\n\} as const;/)[0].split('  dark: {')[scheme === 'dark' ? 1 : 0];
        for (const [role, value] of Object.entries(drawn)) {
          const [one, two] = [value, roles.match(new RegExp(`\\b${role}: '(#[\\da-f]{6})'`))[1]].map(parseColor);
          assert.ok(['r', 'g', 'b'].every((part) => Math.abs(one[part] - two[part]) < 0.013), `${role} in ${scheme} is ${toHex(two)} and the page draws ${value}`); // 3 of 255: rounding
        }
      }
    } finally {
      await browser.close();
    }

    // An app that has names for the greys already keeps them, with the value of each system. For the web nothing changes.
    await build('app/old.ts', '--platform', 'web');
    assert.match(read('app/old.ts'), /\n {4}bg: '#[\da-f]{6}',\n/);
    assert.doesNotMatch(read('app/old.ts'), /Platform|material/);
    await build('app/old.ts');
    const old = read('app/old.ts');
    for (const kept of [/^import \{ Platform \} from 'react-native';$/m, /bg: Platform\.select\(\{ ios: '#ffffff', default: '#[\da-f]{6}' \}\)/, /sheet: Platform\.select\(\{ ios: 38, default: 28 \}\)/, /export const material = \{/]) assert.match(old, kept);
    await build('app/old.ts');
    assert.equal(read('app/old.ts'), old, 'a second run changes nothing');
    await run(tokens, ['build', 'app/tokens.json', '--rn', 'app/x.ts', '--platform', 'iphone'], 2);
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

  test('contrast is measured where words can be seen: a sheet is scrolled on for it, and put back', { skip: needs.browser }, async () => {
    const rows = (count, words) => Array.from({ length: count }, (_, i) => `<p>${words} ${i + 1}</p>`).join('');
    write('hidden.html', `<!doctype html><html lang="en"><meta charset="utf-8"><title>Hidden</title><style>
      body{margin:0;font:16px/24px sans-serif;background:#222;color:#fff} p{margin:0 0 16px} .long{height:1500px}
      dialog{position:fixed;inset:auto 0 0;margin:0;width:100%;max-width:none;height:300px;padding:16px;border:0;box-sizing:border-box;overflow:auto;background:#fff;color:#222} .pale{color:#bbb}
      .cards{display:flex;gap:16px;width:300px;overflow-x:auto;color:#222} .cards p{flex:none;width:200px;background:#fff} .slides{width:300px;height:24px;overflow:hidden;background:#fff;color:#222} .slides p{width:900px}</style>
      <div class="slides"><p>First slide</p><p>A slide that nobody can scroll to</p></div>
      <div class="cards"><p>Card one</p><p>Card two</p><p>Card three</p><p class="pale">A pale card at the end</p></div><p>Words on the page</p><div class="long"></div>
      <dialog>${rows(20, 'Row of the sheet')}<p class="pale">A pale row at the end</p></dialog><script>document.querySelector('dialog').show(); document.querySelector('dialog').scrollTop = 40;</script>`);
    const browser = await launch();
    try {
      const [page, lens] = [await browser.newPage({ width: 400, height: 600 }), await browser.newPage({ width: 100, height: 100 })];
      await page.goto(path.join(tmp, 'hidden.html'));
      await prepare(page);
      const read = await textContrast(page, lens);
      const ratio = (text) => read.find((run) => run.text === text)?.contrast?.ratio.toFixed(1);
      assert.deepEqual(read.filter((run) => run.contrast?.ratio < run.need).map((run) => run.text), ['A pale card at the end', 'A pale row at the end']);
      assert.deepEqual(['Row of the sheet 1', 'Row of the sheet 20', 'Card one', 'Card three'].map(ratio), ['15.9', '15.9', '15.9', '15.9']);
      assert.equal(ratio('A slide that nobody can scroll to'), undefined, 'what nobody can see is not judged');
      assert.deepEqual(await page.evaluate(() => [scrollY, document.querySelector('dialog').scrollTop, document.querySelector('.cards').scrollLeft, document.querySelector('.slides').scrollTop, getComputedStyle(document.querySelector('p')).color]), [0, 40, 0, 0, 'rgb(34, 34, 34)']);
    } finally {
      await browser.close();
    }
  });

  test('contrast is measured under the bar of a sheet and far down a long list', { skip: needs.browser }, async () => {
    const rows = (count, pale) => Array.from({ length: count }, (_, i) => `<li class="${i === pale ? 'pale' : ''}">Row ${i + 1}</li>`).join('');
    write('long.html', `<!doctype html><html lang="en"><meta charset="utf-8"><title>Long</title><style>
      body{margin:0;font:16px/24px sans-serif;background:#fff;color:#222} ul{margin:0;padding:0;list-style:none} li{height:48px} .pale{color:#bbb} .list{height:400px;overflow:auto}
      dialog{position:fixed;inset:auto 0 0;margin:0;width:100%;max-width:none;height:300px;padding:0;border:0;overflow:auto;background:#fff;color:#222} .bar{position:sticky;bottom:0;height:72px;background:#222;color:#fff}</style>
      <ul class="list">${rows(140, 129)}</ul><dialog><ul>${rows(16, 13).replaceAll('Row', 'Line')}</ul><div class="bar">Pay now</div></dialog>`);
    const browser = await launch();
    try {
      const [page, lens] = [await browser.newPage({ width: 400, height: 600 }), await browser.newPage({ width: 100, height: 100 })];
      const pale = async () => (await textContrast(page, lens)).filter((run) => run.contrast?.ratio < run.need).map((run) => run.text);
      await page.goto(path.join(tmp, 'long.html'));
      await prepare(page);
      assert.deepEqual(await pale(), ['Row 130']);
      await page.evaluate(() => document.querySelector('dialog').show());
      await prepare(page);
      assert.deepEqual((await pale()).filter((text) => !text.startsWith('Row')), ['Line 14'], 'dark letters under the dark bar are not judged against it');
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
