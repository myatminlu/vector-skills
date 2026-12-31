/**
 * The flows of a prototype as tests for the finished product (`tests`): Maestro for an app, Playwright for a website, with
 * the words that were read while walking them. Each text is expected once, in the element in which it stands. What the
 * product will not have (data-only-model: a page of the system, a start page for trying out) is neither pressed nor expected.
 */
import fs from 'node:fs';
import path from 'node:path';

import { UserError } from './browser.mjs';
import { windowFor } from './prototype-check.mjs';
import { canWalk, walkFlow } from './walk.mjs';

const SYSTEMS = { ios: 'iOS', android: 'Android' }; // as Maestro writes them
const quote = (text) => JSON.stringify(text);
const low = (text) => text.toLowerCase();

/**
 * Runs inside the page: how the texts and the controls that stand there now are found in the finished product. A text is
 * { text, more, at }: more is "after" when other words follow in the same row, "around" when there may be some before it
 * too; at says which element it is, so that none is asked for twice.
 */
function readPlace(sees) {
  const clean = (text) => (text ?? '').replace(/[\u2060\u200b]/g, '').replace(/\s+/g, ' ').trim();
  const screen = document.querySelector('[data-screen]:not([hidden])');
  const scope = [...document.querySelectorAll('dialog[open]')].at(-1) ?? screen;
  const shown = (el) => el.checkVisibility({ visibilityProperty: true }) && !el.closest('[aria-hidden=true]');
  const onlyModel = (el) => !!el.closest('[data-only-model]');
  const HEADING = 'h1,h2,h3,h4,[role=heading]';
  const MESSAGE = '[role=status],[role=alert],.notice,.toast';
  const ROW = `a,button,label,summary,[role=button],[role=link],${MESSAGE}`;

  /** The texts in an element, one by one: what is set apart there will be an element of its own in the product. */
  const numbers = new Map();
  const numberOf = (node) => { if (!numbers.has(node)) numbers.set(node, numbers.size); return numbers.get(node); };
  const pieces = (el) => {
    const found = new Map();
    const nodes = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (nodes.nextNode()) {
      const node = nodes.currentNode.parentElement.closest('whole-text') ?? nodes.currentNode; // the shell keeps phrases whole
      const box = node.parentElement;
      if (!shown(box) || box.closest('select,textarea,svg,script,style')) continue;
      const alone = ![...box.children].some((child) => child.localName !== 'whole-text' && clean(child.textContent));
      found.set(alone ? box : node, clean(alone ? box.innerText : node.textContent));
    }
    return [...found].map(([node, text]) => ({ text, at: numberOf(node) })).filter(({ text }) => /[\p{L}\p{N}]/u.test(text));
  };
  /** One of these texts. In a row that is pressed or read as a whole the others may be joined to it. */
  const pick = (all, i) => ({ ...all[i], more: all.length < 2 ? '' : i ? 'around' : 'after' });
  /** What an element says first, seen in its row. */
  const first = (el) => {
    const [own] = pieces(el);
    if (!own) return [];
    const row = el.closest(ROW);
    const all = row && scope.contains(row) ? pieces(row) : [own];
    return [{ ...pick(all, Math.max(all.findIndex(({ at }) => at === own.at), 0)), heading: !!el.closest(HEADING) }];
  };
  const nameOf = (el) => clean(el.getAttribute('aria-label') || [...(el.labels ?? [])].map((label) => label.innerText).join(' ') || el.innerText || el.title || el.placeholder);
  /** Where these words stand: in one element, in a field, or spread over several elements. */
  const find = (wanted) => {
    const has = clean(wanted).toLowerCase();
    const read = (one) => [...one.querySelectorAll('select')].reduce((text, list) => text.replace(list.innerText, ' '), one.innerText ?? ''); // of a list only what is chosen
    const el = [scope, ...scope.querySelectorAll('*')].filter((one) => shown(one) && !one.closest('select') && clean(read(one)).toLowerCase().includes(has)).reverse().sort((a, b) => a.innerText.length - b.innerText.length)[0]; // of equals the innermost
    if (!el) {
      const field = [...scope.querySelectorAll('input,select,textarea')].find((one) => shown(one) && clean(one.selectedOptions?.[0]?.text ?? one.value).toLowerCase().includes(has));
      return [{ text: clean(wanted), more: field ? '' : 'around', ...(field ? { at: numberOf(field), field: nameOf(field), list: field.localName === 'select' } : {}) }];
    }
    if (onlyModel(el)) return [];
    const row = el.closest(ROW);
    const all = pieces(row && scope.contains(row) ? row : el);
    const whole = all.findIndex(({ text }) => text.toLowerCase() === has);
    if (whole >= 0) return [{ ...pick(all, whole), heading: !!el.closest(HEADING) }];
    const part = all.find(({ text }) => text.toLowerCase().includes(has));
    const parts = part ? [{ ...part, text: clean(wanted), more: 'around' }] : all.map((one, i) => pick(all, i)).filter(({ text }) => text.length > 1 && has.includes(text.toLowerCase()));
    return parts.length ? parts : [{ text: clean(wanted), more: 'around' }];
  };

  const roleOf = (own) => {
    const kinds = { checkbox: 'checkbox', radio: 'radio', range: 'slider', number: 'spinbutton', search: 'searchbox', submit: 'button', button: 'button', image: 'button' };
    return own.getAttribute('role') ?? { a: own.hasAttribute('href') ? 'link' : null, button: 'button', select: 'combobox', textarea: 'textbox', input: kinds[own.type] ?? 'textbox' }[own.localName] ?? null;
  };
  // Also what lies behind a dialog: a test may find it there first. A field and its label are one.
  const known = [...screen.querySelectorAll('a,button,summary,input,select,textarea,label,[role],[tabindex],[data-go]')].filter((el) => el.checkVisibility())
    .map((el) => { const own = el.localName === 'label' ? el.control ?? el : el; return { el, own, name: nameOf(el), role: roleOf(own), here: scope.contains(el) }; })
    .filter((one, i, all) => all.findIndex((other) => other.own === one.own) === i);
  /** The words by which a control or a field is found: the first of its texts that no other one has. */
  const named = (found) => {
    const { el, own, name, role } = found;
    const others = known.filter((one) => one !== found && !one.own.contains(own) && !own.contains(one.own));
    const having = (words) => others.filter((one) => one.role === role && one.name.toLowerCase().includes(words.toLowerCase()));
    const all = el.hasAttribute('aria-label') ? [{ text: name }] : pieces(own.labels?.[0] ?? el);
    const best = [all.findIndex(({ text }) => text.length > 1 && !having(text).length), all.findIndex(({ text }) => text.length > 3), 0].find((i) => i >= 0);
    const text = all.length ? pick(all, best) : { text: name, more: '' };
    const same = having(text.text);
    const behind = scope !== screen && same.some(({ here }) => !here);
    const alike = (one) => (one === found || others.includes(one)) && one.role === role && (same.length && !text.more ? one.name === text.text : one.name.toLowerCase().includes(text.text.toLowerCase()));
    const style = getComputedStyle(own);
    return {
      ...text, name, role, model: onlyModel(el), shared: same.length > 0, behind, nth: known.filter((one) => alike(one) && (!behind || one.here)).indexOf(found),
      // Drawn by its label, which lies on it: a chip, one side of a switch between views.
      covered: own.matches('[type=checkbox],[type=radio]') && (style.opacity === '0' || style.pointerEvents === 'none' || own.offsetWidth <= 1),
    };
  };

  const ours = [...scope.querySelectorAll('*')].filter((el) => shown(el) && el.offsetWidth > 1 && !onlyModel(el)); // not what is only read aloud
  const says = (selector, inRow) => ours.filter((el) => el.matches(selector) && (inRow || !el.closest(ROW))).flatMap(first).filter(({ text }) => text.length > 1 && text.length <= 80);
  return {
    model: onlyModel(scope) ? nameOf(scope.querySelector(HEADING) ?? scope) || screen.dataset.title : null, wholeScreen: onlyModel(screen),
    under: scope === screen ? [] : pieces(screen).map(({ text }) => text), underHeadings: scope === screen ? [] : [...screen.querySelectorAll(HEADING)].filter(shown).map((el) => clean(el.innerText)),
    all: pieces(scope).map(({ text }) => text), headings: says(HEADING), messages: says(MESSAGE, true), others: [...says('legend'), ...says('p,li,dt,dd,strong')], sees: sees.flatMap(find),
    controls: known.filter(({ here }) => here).map(named),
  };
}

/** Each element once. Where two texts of the same one are asked for, the longer one says more. */
function once(texts) {
  const better = (one, other) => one.text.length - other.text.length || other.more.length - one.more.length;
  const best = new Map();
  for (const one of texts) { const key = one.at ?? one.text; if (!best.has(key) || better(one, best.get(key)) > 0) best.set(key, one); }
  return texts.filter((one) => best.get(one.at ?? one.text) === one).filter((one, i, all) => all.findIndex((other) => low(other.text) === low(one.text)) === i);
}

/**
 * Walks a flow the way `check` does. Where the walker would take a picture, the words that stand there are written down:
 * they are what a person sees after everything that was pressed before.
 */
async function walk(browser, info, { url, flow, platform }) {
  const seen = new Map();
  const promised = flow.steps.map((step) => [[step].flat()[2]?.sees ?? []].flat());
  const writing = {
    async newPage(options) {
      const page = await browser.newPage(options);
      page.screenshot = async ({ path: file }) => { const name = path.basename(file, '.jpg'); seen.set(name, await page.evaluate(readPlace, name.endsWith('-filled') ? [] : promised[Number(name) - 2] ?? [])); };
      return page;
    },
  };
  const begins = [flow.steps[0]].flat()[0].replace(/^#?\/?/, '').split('?')[0];
  const { size } = windowFor(info)(flow.device ?? info.screens.find(({ name }) => name === begins)?.device, platform);
  const { record, problems } = await walkFlow(writing, { url, flow, screens: info.screens, viewOf: (device) => windowFor(info)(device, platform), lang: info.languages[0], platform, pictures: '.' });
  const at = (i, more = '') => seen.get(`${String(i + 1).padStart(2, '0')}${more}`);
  const broken = problems.filter(({ kind }) => kind === 'flow-broken');
  if (broken.length) return { broken }; // a step that failed left no words behind
  const steps = record.map((entry, i) => stepOf(entry, { place: at(i), last: at(i - 1), filled: at(i - 1, '-filled') ?? at(i - 1), next: record[i + 1] }));
  // "Are you the customer or the salon?" is asked only in the prototype. The product begins on the page behind it.
  const begin = Math.max(record.findIndex((entry, i) => !at(i)?.wholeScreen), 0);
  if (begin) Object.assign(steps[begin], { action: '', outside: false, model: null });
  return { broken, begin, size, steps: steps.slice(begin) };
}

/** What a test does and expects at one step: { action, outside, model, typed, pressed, expected }. */
function stepOf(entry, { place, last, filled, next }) {
  const step = { action: entry.action, outside: entry.outside, model: null, typed: [], pressed: [], expected: [] };
  const named = (name, where, nth = 0) => [where, last, filled].map(({ controls }) => controls.filter((one) => one.name === name)).filter((list) => list.length).map((list) => list[nth] ?? list[0])[0];
  // A script that draws its fields anew gets them filled in again: the last time counts.
  for (const typed of new Map((entry.typed ?? []).map((one) => [one.field, one])).values()) {
    const by = named(typed.field, filled) ?? { text: typed.field, more: '' };
    if (!last.model && !by.model) step.typed.push({ ...typed, by });
  }
  (entry.pressed ?? []).forEach((pressed, i, all) => {
    const by = named(pressed.name, i === all.length - 1 ? filled : last, pressed.nth) ?? { text: pressed.first, more: pressed.first === pressed.name ? '' : 'after', role: pressed.role };
    if (last.model || by.model) step.model = last.model ?? by.text; else step.pressed.push({ ...by, opens: pressed.opens });
  });
  // What goes on by itself may be over before a test looks at it.
  const passing = next && !next.outside && !next.pressed.length && !next.typed.length;
  if (place.model || passing) return step;
  const old = [...(last?.all ?? []), ...(last?.under ?? [])];
  const fresh = (list, known = old) => list.filter(({ text }) => !known.includes(text)).slice(0, 1);
  // A link "Prices" that was there before says nothing about the heading "Prices" of the page it leads to.
  const said = once([...fresh(place.headings, last && [...last.headings.map(({ text }) => text), ...last.underHeadings]), ...fresh(place.messages), ...place.sees]);
  const expected = [said, fresh(place.others), next ? [] : place.headings.slice(0, 1)].find((list) => list.length) ?? [];
  // "Ticket" also stands in "Tickets": then only the whole text counts.
  const around = [...old, ...place.all].map(low);
  step.expected = expected.map((one) => ({ ...one, shared: around.some((text) => text !== low(one.text) && text.includes(low(one.text))) }));
  return step;
}

/**
 * What has to be true so that this flow can run, in plain words: where it starts if the product does not open there, what
 * happens without anybody pressing, and the pages of others in which a test cannot press. Nothing of it: an empty list.
 */
function needsOf(start, versions, info, opens) {
  const at = (route) => { const [name, query] = [route].flat()[0].replace(/^#?\/?/, '').split('?'); const screen = info.screens.find((one) => one.name === name); return { screen, state: new URLSearchParams(query).get('state') ?? screen?.states[0] }; };
  const { screen, state } = at(start);
  const opened = opens.map(at).some((one) => one.screen === screen && one.state === state);
  const situation = [
    ...(opened ? [] : [`It starts on "${screen.title}"${state === screen.states[0] ? '' : `, state "${state}"`}.`]),
    ...versions[0].filter(({ outside }) => outside).map(({ action }) => `Nobody presses anything for this, the test data makes it happen: ${action || 'the next step'}.`),
  ];
  const sheets = sheetsIn(versions.flat());
  return { situation: situation.length > 0, words: (what) => [
    ...(situation.length ? [`This flow needs a ${what} that can be put into a situation:`, ...situation.map((line) => `- ${line}`)] : []),
    ...(sheets ? [`${sheets} belongs to somebody else and cannot be pressed by a test. Its test mode has to give the answer.`] : []),
  ] };
}

/** The names of the pages of others in these steps: "Apple Pay" or "Google Pay". */
const sheetsIn = (steps) => [...new Set(steps.map(({ model }) => model).filter(Boolean))].map((name) => `"${name}"`).join(' or ');

// ------------------------------------------------------------------------------------------------ Maestro

/** A regular expression that must match the whole text, without regard to capitals. That is how Maestro reads words. */
const words = ({ text, more }) => quote(`${more === 'around' ? '.*' : ''}${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${more ? '.*' : ''}`);

const ELSEWHERE = 'This opens another program, so it is not pressed here.';

/** One field: the press on it, and what is entered. A wheel for a date and the pictures of a phone are different on each of them. */
function entering({ by, value, set, done, replaces }) {
  if (done) return [];
  const enter = value === null ? []
    : set === 'list' ? [`- tapOn: ${words({ text: value })}`]
      : set ? [value ? `# choose ${value} here` : '# take out what is chosen here']
        : [...(replaces ? ['- eraseText'] : []), ...(value ? [`- inputText: ${quote(value)}`] : [])];
  return [`- tapOn: ${words(by)}`, ...enter];
}

/** The commands of one step, without its comments. */
function commands({ typed, pressed, expected }) {
  return [
    ...typed.flatMap(entering),
    ...(typed.some(({ value, set }) => value !== null && !set) ? ['- hideKeyboard'] : []),
    ...pressed.flatMap((one) => (one.opens ? [`# ${ELSEWHERE}`, `- assertVisible: ${words(one)}`] : [one.nth > 0 ? `- tapOn: { text: ${words(one)}, index: ${one.nth} }` : `- tapOn: ${words(one)}`])),
    ...expected.map((one) => `- assertVisible: ${words(one)}`),
  ];
}

/** What is the same on both systems once, and what differs for each of them. */
function onEach([ios, android = ios]) {
  const shortest = Math.min(ios.length, android.length);
  let [head, tail] = [0, 0];
  while (head < shortest && ios[head] === android[head]) head += 1;
  while (tail < shortest - head && ios.at(-1 - tail) === android.at(-1 - tail)) tail += 1;
  const only = (system, list) => (list.length ? ['- runFlow:', '    when:', `      platform: ${system}`, '    commands:', ...list.map((line) => `      ${line}`)] : []);
  return [...ios.slice(0, head), ...only(SYSTEMS.ios, ios.slice(head, ios.length - tail)), ...only(SYSTEMS.android, android.slice(head, android.length - tail)), ...ios.slice(ios.length - tail)];
}

/** What is said beside a step: what the person does, and why nothing is pressed. */
const remarks = (steps) => { const [{ action, outside }] = steps; const sheets = sheetsIn(steps); return [...(action ? [action] : []), ...(outside ? ['Nobody presses anything here.'] : []), ...(sheets ? [`Not pressed: ${sheets}.`] : [])]; };

/** One file for one flow. */
function maestro({ name, versions, needs }, app) {
  return `${[
    ...needs.words('test build').map((line) => `# ${line}`),
    `appId: ${app}`, `name: ${quote(name)}`, '---', '- launchApp:', '    clearState: true',
    ...(needs.situation ? ['# - openLink: "…"   the link that opens the test build in this situation'] : []),
    ...versions[0].flatMap((step, i) => [...remarks(versions.map((steps) => steps[i])).map((text) => `# ${text}`), ...onEach(versions.map((steps) => commands(steps[i])))]),
  ].join('\n')}\n`;
}

// ------------------------------------------------------------------------------------------------ Playwright

/** One test for one flow. */
function playwright({ name, versions: [steps], needs, size: [width, height] }, site) {
  // By their role only elements are found that can be seen. A page may hold hidden ones with the same words.
  const seen = '.filter({ visible: true }).first()';
  const exact = ({ shared, more }) => (shared && !more ? ', exact: true' : '');
  const where = ({ behind }) => (behind ? "page.getByRole('dialog')" : 'page'); // the same words stand on the page behind it
  const byText = (one, way = 'getByText') => `${where(one)}.${way}(${quote(one.text)}${exact(one) && ', { exact: true }'})${seen}`;
  const byRole = (role, one) => `${where(one)}.getByRole(${quote(role)}, { name: ${quote(one.text)}${exact(one)} }).${one.nth > 0 ? `nth(${one.nth})` : 'first()'}`;
  const check = ({ covered }, on) => `${on ? 'check' : 'uncheck'}(${covered ? '{ force: true }); // its label lies on it' : ');'}`;
  const control = (one) => (one.role ? byRole(one.role, one) : byText(one));
  const part = (text) => `/${text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}/i`;
  const expected = (one) => (one.list ? `await expect(page.getByLabel(${quote(one.field)})${seen}.locator('option:checked')).toHaveText(${part(one.text)});` : one.field ? `await expect(page.getByLabel(${quote(one.field)})${seen}).toHaveValue(${part(one.text)});` : `await expect(${one.heading ? byRole('heading', one) : byText(one)}).toBeVisible();`);
  const lines = steps.flatMap((step) => [
    ...remarks([step]).map((text) => `// ${text}`),
    ...step.typed.map(({ by, value, set, on }) => `await ${byText(by, 'getByLabel')}.${value === null ? check(by, on) : set === 'file' ? `setInputFiles({ name: ${quote(value)}, mimeType: 'application/octet-stream', buffer: Buffer.from('-') });` : set === 'list' ? `selectOption(${quote(value)});` : `fill(${quote(value)});`}`),
    ...step.pressed.flatMap((one) => (one.opens ? [`// ${ELSEWHERE}`, `await expect(${control(one)}).${one.opens === true ? 'toBeVisible()' : `toHaveAttribute('href', ${quote(one.opens)})`};`] : [`await ${control(one)}.click();`])),
    ...step.expected.map(expected),
  ]);
  return [
    ...needs.words('test server').map((line) => `// ${line}`),
    `test(${quote(name)}, async ({ page }) => {`, ...[`await page.setViewportSize({ width: ${width}, height: ${height} });`, `await page.goto(${quote(site)});${needs.situation ? ' // the address that opens it in this situation' : ''}`, ...lines].map((line) => `  ${line}`), '});',
  ].join('\n');
}

// ------------------------------------------------------------------------------------------------

/** Walks every flow on each system and writes the tests. */
export async function writeTests({ browser, url, info }, values, folder) {
  try {
    const flows = info.flows.filter(canWalk);
    if (!flows.length) throw new UserError('This prototype names no flows.');
    const site = values.url ?? (values.app ? null : 'http://localhost:3000');
    const phones = info.platforms.filter((name) => SYSTEMS[name]);
    const platforms = values.app && phones.length ? phones : [info.platforms[0]].map((name) => (name === 'web' ? undefined : name));
    const walks = flows.map(() => []);
    const queue = flows.flatMap((flow, i) => platforms.map((platform, j) => ({ flow, platform, i, j })));
    const work = async () => { for (let job = queue.shift(); job; job = queue.shift()) walks[job.i][job.j] = await walk(browser, info, { url, ...job }); };
    await Promise.all([work(), work()]);
    const broken = walks.flat().flatMap((one) => one.broken);
    if (broken.length) throw new UserError(`These flows do not work in the prototype yet, so there is nothing to test: ${[...new Set(broken.map(({ what }) => what))].join('; ')}. Run check.`);
    const starts = flows.map(({ steps }, i) => steps[walks[i][0].begin]);
    const opens = [info.begin, starts[0]];
    const tests = flows.map(({ name }, i) => { const versions = walks[i].map(({ steps }) => steps); return { name, versions, size: walks[i][0].size, needs: needsOf(starts[i], versions, info, opens) }; });
    const out = path.resolve(values.out ?? path.join(folder, '..', 'tests'));
    fs.mkdirSync(out, { recursive: true });
    const write = (name, text) => { fs.writeFileSync(path.join(out, name), text); console.log(`→ ${path.relative(process.cwd(), path.join(out, name))}`); };
    if (values.app) for (const [i, test] of tests.entries()) write(`${String(i + 1).padStart(2, '0')}-${test.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'flow'}.yaml`, maestro(test, values.app));
    if (site) write('flows.spec.ts', `import { expect, test } from '@playwright/test';\n\n${tests.map((test) => playwright(test, site)).join('\n\n')}\n`);
    const waiting = tests.filter(({ needs }) => needs.words('').length).length;
    console.log(`They look for the words of the prototype: give the product the same words or change them here, and give it the sample data the flows need.${waiting ? ` ${waiting} of ${tests.length} begin with a comment on what a test build must be able to do for them.` : ''}`);
    return 0;
  } finally {
    await browser.close();
  }
}
