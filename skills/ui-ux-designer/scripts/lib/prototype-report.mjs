/** What the check of a prototype leaves to look at: the sheets, and check.md. Used by prototype-check.mjs. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { hash } from './prototype-notes.mjs';
import { drawSheets, inSheets } from './sheet.mjs';

/** What is wrong whatever the design wants. Everything else is for the designer to decide. */
const MUST = ['link', 'flow-broken', 'stays', 'covered', 'no-dialog', 'back', 'dead-end', 'form-silent', 'keyboard', 'contrast', 'sideways-scroll', 'text-over-text', 'cut-text', 'cut-away', 'outside', 'torn-word', 'lines-touch', 'no-name', 'no-label', 'target-too-small', 'error'];
const MEANING = {
  link: 'Links to a screen or state that does not exist',
  'flow-broken': 'The flow stops here',
  stays: 'It should go on by itself and does not, so people wait for ever',
  covered: 'Something lies over a control of the flow',
  'no-dialog': 'A state whose dialog does not open',
  back: 'The back button leads into something that is over',
  'dead-end': 'Nothing leads on from here, and nothing leads back',
  'form-silent': 'A form that takes wrong input, or refuses it without a word',
  keyboard: 'The flow cannot be done with the keyboard',
  'form-no-button': 'Forms without a button that sends them',
  'focus-lost': 'Keyboard and screen reader do not arrive on the next screen',
  escape: 'Dialogs that Escape does not close',
  'over-budget': 'Flows that take more than was agreed',
  unreachable: 'No link and no flow leads here',
  'no-action': 'Buttons that do nothing in the prototype',
  error: 'Errors of the page',
  shell: 'An older or a changed shell: what this check knows of it may not be true',
  contrast: 'Text that is hard to read',
  'contrast-uneven': 'Text on an uneven background: look at it',
  'sideways-scroll': 'The page is wider than the window',
  'large-text': 'With text at 200 % the page is wider than the window',
  'text-over-text': 'Texts drawn over each other',
  'cut-text': 'Text that is cut off',
  'cut-away': 'Parts that a frame cuts away although nothing scrolls there',
  outside: 'Text that sticks out of the box drawn round it',
  'torn-word': 'Words broken in the middle for want of room (| marks the place)',
  'lines-touch': 'Lines whose stacked marks run into each other: raise the line height',
  'low-lines': 'Line height too small for this script as soon as the text wraps',
  'split-phrase': 'A line ends inside a phrase (| marks the place)',
  'target-too-small': 'Targets under 24 px that crowd each other',
  'target-small-for-touch': 'Touch targets under 44 px (Android: 48)',
  'no-name': 'Controls without a name for screen readers',
  'no-label': 'Fields without a label',
  native: 'Not the way iPhone or Android does it',
  habit: 'Looks that make a design seem machine-made: keep one only if you can say what it is for (visual-direction.md, section 8)',
  words: 'Placeholder text',
  'no-font': 'This machine has no font for these letters, so the pictures show a stand-in: load one with fonts.mjs',
  translation: 'Words without a translation (the first language is shown)',
  'no-key': 'Words of the interface that stay the same in every language',
};

/** The same thing in five states and two themes is one line. `decided` holds the keys that somebody has already answered. */
export function sortOut(signals, decided = {}) {
  const groups = new Map();
  for (const { kind, place, what, detail = '', where = '' } of signals) {
    const plain = [kind, what.replace(/ and \d+ more like it$/, ''), detail.replace(/^\d+(\.\d+)?(:1| px (?:too wide|into))/, '')].join('|');
    const group = groups.get(plain) ?? { kind, what, detail, places: new Set(), where: new Set(), key: createHash('sha1').update(plain).digest('hex').slice(0, 5), must: MUST.includes(kind) };
    group.places.add(place);
    group.where.add(where);
    groups.set(plain, group);
  }
  const all = [...groups.values()];
  const open = all.filter((item) => item.must || !(item.key in decided));
  return { must: open.filter((item) => item.must), decide: open.filter((item) => !item.must), old: all.filter((item) => !open.includes(item)) };
}

/**
 * Draws the sheets that changed. `sheets` is [{ name, title, columns, rows, cells }] in the order of the report; one without
 * cells was left out this time, and stays as it was. Returns [{ file, title, fresh, old }].
 */
export async function drawAll(browser, { out, notes, sheets, css }) {
  const known = notes.sheets;
  const parts = sheets.flatMap(({ cells, ...sheet }) => {
    if (!cells.length) return Object.keys(known).filter((file) => known[file].sheet === sheet.name && fs.existsSync(path.join(out, file))).map((file) => ({ ...sheet, file, old: true }));
    const pages = inSheets(cells, sheet.columns, sheet.rows);
    return pages.map((page, i) => ({ ...sheet, file: `${sheet.name}${pages.length > 1 ? `-${i + 1}` : ''}.jpg`, cells: page }));
  });
  await Promise.all(parts.filter(({ old }) => !old).map(async (part) => {
    const { name, title, file, columns, cells } = part;
    const stamp = hash(title, columns, css, cells.map((cell) => { const { mtimeMs, size } = fs.statSync(cell.image); return [cell, mtimeMs, size]; }));
    if (known[file]?.stamp === stamp && fs.existsSync(path.join(out, file))) return;
    await drawSheets(browser, { folder: out, name: file.slice(0, -4), title, columns, css, cells });
    known[file] = { sheet: name, stamp };
    part.fresh = true;
  }));
  for (const file of Object.keys(known)) if (!parts.some((part) => part.file === file)) { fs.rmSync(path.join(out, file), { force: true }); delete known[file]; }
  return parts;
}

const line = ({ what, detail, places, where }) => {
  const [first, more] = [[...places].slice(0, 6), places.size - 6];
  return `- ${what}${detail ? `: ${detail}` : ''} — ${first.join('; ')}${more > 0 ? ` and ${more} more` : ''}${where.has('') ? '' : ` (${[...where].join(', ')})`}`;
};
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---|').join('')}`, ...rows.map((row) => `| ${row.join(' | ')} |`), ''];

/** `flows` is [{ name, screens, presses, fields, characters, seconds, budget }], `groups` the views of the screens of each device. */
export function writeReport(file, { info, groups, flows, sheets, found: { must, decide, old }, drawn, left, reused }) {
  const text = ['# Check', '',
    `${many(info.screens.length, 'screen', 'screens')}, ${many(info.screens.flatMap(({ states }) => states).length, 'state', 'states')}, ${many(info.flows.length, 'flow', 'flows')}. Looked at ${groups.map(({ device, main, views }) => `on a ${device} (${main.size.join(' × ')}${main.platform === 'web' ? '' : `, ${main.system}`}), then: ${views.slice(1).map(({ where }) => where).join(', ')}`).join('; ')}.`,
    ...(reused ? [`${reused.all - reused.now} of ${reused.all} looks and walks are from an earlier check, because nothing they depend on has changed (\`--all\` does everything again).`] : []),
    ...(left.length ? [`**Not looked at since the last change: ${left.join(', ')}.** Run \`check\` without \`--fast\` and \`--screens\` before you hand this over.`] : []),
    `Fonts that were drawn: ${[...drawn].map(([lang, families]) => `${lang}: ${[...families].join(', ')}`).join(' · ')}. A font you named and do not see here was not there.`, '',
    'Look at every sheet before you read on. A script finds what can be measured; it does not see whether the screen is clear, whether the words are right or whether it looks like anything.', '',
    ...sheets.map(({ file: name, title, old: earlier }) => `- [${name}](${name}): ${title}${earlier ? ' (from before the last change)' : ''}`), ''];
  if (flows.length) {
    text.push('## The flows, walked', '', 'Every step was pressed and typed, then done again with Tab and Enter, then left with the back button.', '',
      ...table(['Flow', 'Screens', 'Presses', 'Fields', 'Characters', 'Practised, about', 'Agreed'], flows.map(({ name, screens, presses, fields, characters, seconds, budget = {} }) => [name, screens, presses, fields, characters, `${seconds} s`, [budget.presses && many(budget.presses, 'press', 'presses'), budget.seconds && `${budget.seconds} s`].filter(Boolean).join(', ') || '–'])),
      'The seconds are a model for somebody who knows the way: use them to compare two versions of a flow, not as a promise.', '');
  }
  for (const [kind, meaning] of Object.entries(MEANING)) {
    const items = [...must, ...decide].filter((item) => item.kind === kind);
    if (!items.length) continue;
    text.push(`## ${meaning}${items[0].must ? '' : ' (decide)'}`, '', ...items.slice(0, 40).map((item) => `${line(item)}${item.must ? '' : ` [${item.key}]`}`), ...(items.length > 40 ? [`- … ${items.length - 40} more`] : []), '');
  }
  if (decide.length) text.push(`A point that is right as it is goes into the first JSON block of index.html with its reason, \`"decided": { "${decide[0].key}": "because …" }\`, and is not asked again.`, '');
  if (old.length) text.push('## Decided earlier', '', ...old.map((item) => `${line(item)}. ${info.decided[item.key]}`), '');
  text.push('## States', '', ...table(['Screen', 'States'], info.screens.map(({ name, title, states }) => [`${title} (\`${name}\`)`, states.join(', ')])),
    'Does each screen that loads something have loading, empty and error? Does each action have its busy, done and failed?', '');
  fs.writeFileSync(file, text.join('\n'));
}

export const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;

/** How many of each kind: "contrast 3, link 1". */
export const count = (items) => [...new Set(items.map(({ kind }) => kind))].map((kind) => `${kind} ${items.filter((item) => item.kind === kind).length}`).join(', ');

const SAMPLE = { my: 'မြန်မာစာ နမူနာ စာကြောင်း', th: 'ตัวอย่างข้อความภาษาไทย', km: 'អត្ថបទគំរូជាភាសាខ្មែរ', lo: 'ຕົວຢ່າງຂໍ້ຄວາມ', hi: 'हिन्दी में नमूना पाठ', bn: 'বাংলায় নমুনা লেখা', ta: 'தமிழ் மாதிரி உரை', ar: 'نص تجريبي بالعربية', ur: 'اردو میں نمونہ متن', ja: '日本語の見本の文', zh: '中文示例文字', ko: '한국어 예시 문장', vi: 'Chữ mẫu tiếng Việt', ru: 'Пример русского текста' };

/** The design system in one theme as one picture, read out of tokens.css, so that it shows what the prototype really uses. */
export async function drawStyle(browser, { tokens, picture, theme, languages, css }) {
  const page = await browser.newPage({ width: 776, height: 900 });
  const file = `${picture.slice(0, -4)}.html`;
  fs.writeFileSync(file, `<!doctype html><html data-theme="${theme}"><meta charset="utf-8"><title>Style</title><style>${fs.readFileSync(tokens, 'utf8')}</style><style>${css}
    *{box-sizing:border-box;margin:0} body{width:776px;background:var(--color-bg);color:var(--color-text);padding:20px;font-family:var(--font-body);display:grid;gap:24px}
    .colours{display:grid;grid-template-columns:repeat(6,1fr);gap:10px} .colours div{height:48px;border-radius:8px;border:1px solid rgb(128 128 128/.35)} code{font:11px/1.35 ui-monospace,monospace;color:var(--color-text-muted);display:block;overflow-wrap:anywhere}
    .type{display:grid;gap:12px} .row{display:flex;gap:14px;align-items:flex-end;flex-wrap:wrap} .space{background:var(--color-accent);height:14px} .corner{width:64px;height:44px;border:2px solid var(--color-accent-text);border-right:0;border-bottom:0}</style>
    <div class="colours"></div><div class="type"></div><div class="row"></div><div class="row"></div>`);
  try {
    await page.goto(file, { settle: 0 });
    const height = await page.evaluate((codes, words) => {
      const rules = [...document.styleSheets[0].cssRules];
      const names = [...new Set(rules.flatMap((rule) => [...(rule.style ?? [])]).filter((name) => name.startsWith('--')))];
      const classes = [...new Set(rules.map((rule) => rule.selectorText?.match(/^\.(text-[\w-]+)$/)?.[1]).filter(Boolean))];
      const value = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      const [colours, type, spaces, corners] = document.querySelectorAll('body > div');
      const fill = (box, prefix, draw) => names.filter((name) => name.startsWith(prefix)).forEach((name) => box.insertAdjacentHTML('beforeend', `<figure>${draw(name)}<code>${name.slice(prefix.length)}<br>${value(name)}</code></figure>`));
      fill(colours, '--color-', (name) => `<div style="background:var(${name})"></div>`);
      fill(spaces, '--space-', (name) => `<div class="space" style="width:var(${name})"></div>`);
      fill(corners, '--radius-', (name) => `<div class="corner" style="border-top-left-radius:var(${name})"></div>`);
      for (const name of classes) type.insertAdjacentHTML('beforeend', `<figure><code>${name.slice(5)}</code>${codes.map((code) => `<p class="${name}" lang="${code}">${words[code.slice(0, 2)] ?? 'The quick brown fox 0123'}</p>`).join('')}</figure>`);
      return document.fonts.ready.then(() => Math.ceil(document.body.getBoundingClientRect().height));
    }, languages, SAMPLE);
    await page.screenshot({ path: picture, clip: { x: 0, y: 0, width: 776, height }, quality: 90 });
  } finally {
    await page.close();
    fs.rmSync(file, { force: true });
  }
}
