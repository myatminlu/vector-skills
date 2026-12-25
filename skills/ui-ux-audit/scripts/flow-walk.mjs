#!/usr/bin/env node
/**
 * Walks a task through a running website the way a person does: presses the words on the screen, fills in the fields, looks
 * where that leads. Then the same again with everything going wrong: pressed twice, a slow answer, a server that refuses,
 * no connection, the keyboard alone, the Back button.
 *
 * IT REALLY DOES WHAT THE STEPS SAY, SEVERAL TIMES. A flow that reserves a ladder reserves four or five of them. It belongs on
 * a test system with test data, never on a shop that is open. When the address is not localhost, a private network or a
 * name like "staging", it stops and asks for --yes.
 *
 *   node flow-walk.mjs --example                            prints a flow file to start from
 *   node flow-walk.mjs flows.json                           walks every flow as on a phone
 *   node flow-walk.mjs flows.json --view desktop --flow "Reserve"
 *   node flow-walk.mjs flows.json --test tests/flows.spec.ts      also writes the flows that work as Playwright tests
 *
 * A step of a flow may say, and does it in this order:
 *   open "/tools" · type { "Phone": "09 123 456", "I agree": true } · press "Send" (or a list) · in "Step ladder" (the row or
 *   card that holds it) · key "Escape" · back true · reload true · wait "Paid" (words, or seconds) · sees and seesNot (what must
 *   or must not stand there afterwards) · note "the SMS arrives". Everything goes by the words people read; a CSS selector works
 *   too. A list takes its visible words, a date 2027-03-15. {n} in a text is a number that differs in every run.
 *
 * Options: --out <dir> (default ux-audit/flows) · --view phone | desktop | 768x1024 · --flow <words in its name> · --test <file.spec.ts>
 *          --no-trouble · --no-keyboard · --no-back      leave out what goes wrong, the keyboard, the Back button
 *          --api <text>       writes to another origin count too when the address contains this
 *          --cookie <name=value> (may be repeated) · --lang <code> · --profile <dir> a browser profile that is signed in
 *                             (page-audit.mjs --login makes one) · --yes · --json · --browser <path>
 *
 * Writes <out>/flows.md, flows.json, flows.jpg to look at, and a folder of pictures for every flow; <picture>.boxes.json says
 * where every text and control stands, so that report.mjs can mark a place by its words.
 *
 * EVERY LINE IS A HYPOTHESIS. Open the picture before it becomes a finding. The refusals are made in the browser: the script
 * sees what the page does with them, not what your server says when it really refuses. It cannot see whether the words make
 * sense, what a WebSocket sends, or what stands in a frame of another site. A quiet run does not prove that people manage it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { cookiesFor, launch, runMain, sleep, UserError } from './lib/browser.mjs';
import { difference, EXAMPLE, looksLikeTest, newVisitor, pathOf, readFlows, Stop } from './lib/flow.mjs';
import { measure } from './lib/measure.mjs';
import { drawSheets } from './lib/sheet.mjs';

const VIEWS = { phone: { width: 390, height: 844, scale: 2, touch: true }, desktop: { width: 1280, height: 800, scale: 1, touch: false } };
/**
 * Seconds of the keystroke-level model (Card, Moran and Newell): 1.35 to decide, 1.1 to point and 0.1 to press, 0.28 for a
 * key. On a phone people type about 36 words a minute, which is 0.33 for a character. A scroll is counted like a press.
 */
const TIME = { decide: 1.35, press: 1.2, key: 0.28, touchKey: 0.33 };
const WAITING = 1500; // ms after which a page must have shown that something was pressed
const FAILURE = /\b(errors?|failed|failure|invalid|incorrect|wrong|unable|cannot|can't|could not|couldn't|sorry|try again|expired|denied|not (found|valid|possible|allowed))\b|မအောင်မြင်|မှား|မမှန်|ပြန်ကြိုးစား|မရပါ/i;
const FOR_MACHINES = /failed to fetch|networkerror|load failed|internal server error|unexpected token|\bundefined\b|\bnull\b|\[object |status code|\b[45]\d\d\b|\b[A-Z]+_[A-Z_]{2,}\b|exception|\bJSON\b|\bSQL|ERR_/;

const slug = (text, spare) => text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-$/, '') || spare;
const quote = (text, most = 60) => `"${text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text}"`;
const some = (words, most = 3) => `${words.slice(0, most).map((word) => quote(word)).join(', ')}${words.length > most ? ` and ${words.length - most} more` : ''}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const two = (n) => String(n).padStart(2, '0');
const capital = (text) => `${text[0].toUpperCase()}${text.slice(1)}`;

// ------------------------------------------------------------------------------------------------ two looks at a page

/** A line that says that something is wrong: it is dressed as an error, or it is announced and speaks of one. */
const complains = (line) => !line.control && (line.error || (line.alert && FAILURE.test(line.text)));
const same = (text) => text.toLowerCase();
const wordsOf = (look) => new Set(look.lines.map(({ text }) => same(text)));
/** Boxes that are ticked and buttons that stay pressed say something too. */
const statesOf = (look) => [...look.fields.filter((field) => field.choice && field.on && field.shown).map(({ name }) => name), ...look.chosen];
const without = (list, others) => { const known = new Set(others); return list.filter((item) => !known.has(item)); };
/** Lines that stand in `after` and not in `before`. */
const fresh = (before, after) => { const known = wordsOf(before); const met = new Set(); return after.lines.filter(({ text }) => !known.has(same(text)) && !met.has(same(text)) && met.add(same(text))); };
const placeOf = (url) => { try { return new URL(url).pathname; } catch { return url; } };
/** Nothing that a person could read or see chosen is different. */
const sameSight = (a, b) => a.url === b.url && a.dialog === b.dialog && Math.abs(a.y - b.y) < 4 && !fresh(a, b).length && !fresh(b, a).length && !without(statesOf(a), statesOf(b)).length && !without(statesOf(b), statesOf(a)).length;

/** The control that was pressed and a little around it: its ring and its shade say nothing about what follows. */
const aroundOf = (look) => look.pressed && [look.pressed.box[0] - 6, look.pressed.box[1] - 6, look.pressed.box[2] + 12, look.pressed.box[3] + 12];

/** What a person had typed or chosen and no longer finds. A password that is asked for again is good manners. */
function lostFields(before, after) {
  const now = new Map(after.fields.map((field) => [field.key, field]));
  return before.fields.filter((field) => field.kind !== 'password' && (field.choice ? field.on : field.value)).filter((field) => { const other = now.get(field.key); return other && (field.choice ? !other.on : !other.value); }).map(({ name }) => name);
}

/**
 * How a page differs from the page that was left: words for each thing that is not as it was, or an empty list. A form that
 * was `sent` may well be empty or gone, and so may a field whose words went `on` to the next address.
 */
function changedSince(left, now, { sent = false, on = '' } = {}) {
  const taken = same(pathOf(on).replaceAll('+', ' '));
  if (sent) return now.foreign || (now.lines.length < 3 && left.lines.length > 5 && now.url !== 'about:blank') ? ['it is almost empty'] : [];
  if (placeOf(left.url) !== placeOf(now.url)) return [`it leads to ${now.url === 'about:blank' ? 'an empty window' : pathOf(now.url)}, not to ${pathOf(left.url)}`];
  const out = [];
  // Words that went on to the next address are used up: a search field may be empty again.
  const used = (name) => left.fields.some((field) => field.name === name && !field.choice && field.value && taken.includes(same(field.value)));
  const lost = [...new Set(lostFields(left, now))].filter((name) => !used(name));
  const other = left.fields.filter((field) => !field.choice && field.value && field.kind !== 'password').map((field) => [field, now.fields.find(({ key }) => key === field.key)]).filter(([field, there]) => there?.value && there.value !== field.value);
  const unchosen = without(left.chosen, now.chosen);
  if (lost.length) out.push(`${some(lost)} ${lost.length > 1 ? 'are' : 'is'} no longer filled in or chosen`);
  if (other.length) out.push(other.slice(0, 2).map(([field, there]) => `${quote(field.name)} says ${quote(there.value, 30)} and no longer ${quote(field.value, 30)}`).join(', '));
  if (unchosen.length) out.push(`${some(unchosen)} ${unchosen.length > 1 ? 'are' : 'is'} no longer chosen`);
  const calm = (look) => new Set(look.lines.map(({ text }) => same(text).replace(/\d+/g, '0')));
  const [was, is] = [calm(left), calm(now)];
  const [gone, come] = [[...was].filter((line) => !is.has(line)), [...is].filter((line) => !was.has(line))];
  if (is.size < 3 && was.size > 5) out.push('it is almost empty');
  else if ((gone.length > 1 && gone.length > was.size * 0.15) || (come.length > 1 && come.length > is.size * 0.15)) {
    const words = (keys, look) => look.lines.filter(({ text }) => keys.includes(same(text).replace(/\d+/g, '0'))).map(({ text }) => text);
    out.push([gone.length ? `${plural(gone.length, 'line')} gone (${some(words(gone, left), 2)})` : '', come.length ? `${plural(come.length, 'other line')} there (${some(words(come, now), 2)})` : ''].filter(Boolean).join(', '));
  }
  if (left.y > 200 && Math.abs(left.y - now.y) > left.height / 2) out.push(`people were ${left.y} px down the page and are now at ${now.y || 'the top'}${now.y ? ' px' : ''}`);
  return out;
}

// ------------------------------------------------------------------------------------------------ the first walk

/** The moves of all steps in one row. A replay goes along it up to the one that is looked at. */
const movesOf = (flow) => flow.steps.flatMap((step) => step.moves.map((move, i) => ({ ...move, step, first: i === 0, last: i === step.moves.length - 1 })));

/** Does one move. `press` may take over the moment of pressing (a control, a box to tick, a key): it gets the control and what presses it. */
async function make(visitor, move, press) {
  const cost = { presses: 0, fields: 0, characters: 0, scrolls: 0, keys: 0 };
  const met = { cost, typed: [], target: null };
  const { act, page } = visitor;
  if (move.kind === 'open') { await visitor.open(move.to); cost.presses += 1; }
  if (move.kind === 'type') {
    for (const [words, value] of move.fields) {
      const done = await visitor.fill(words, value, move.in, move.tick ? press : undefined);
      met.typed.push(done);
      cost.fields += 1;
      for (const key of ['presses', 'characters', 'scrolls']) cost[key] += done[key];
    }
    await act(async () => {}); // suggestions, a price that is worked out again
  }
  if (move.kind === 'press') {
    const target = await visitor.find(move.words, move.in);
    target.spot = await visitor.spot(target);
    met.target = target;
    cost.presses += 1;
    if (target.spot.scrolled) cost.scrolls += 1;
    await (press ?? ((_, go) => act(go)))(target, () => visitor.press(target.spot));
  }
  if (move.kind === 'key') { cost.keys += 1; await (press ?? ((_, go) => act(go)))({ name: `the key ${move.key}`, key: true }, () => page.press(move.key)); }
  if (move.kind === 'back') { cost.presses += 1; await act(() => visitor.ask(() => { history.back(); })); }
  if (move.kind === 'reload') { cost.presses += 1; await act(() => page.call('Page.reload')); }
  if (move.kind === 'wait' && move.seconds) await sleep(move.seconds * 1000);
  if (move.kind === 'wait' && move.words) {
    const { open } = await visitor.words(move.words, { patience: 30_000 });
    if (open.length) throw new Stop('late', `${some(open)} did not appear within 30 s`);
  }
  return met;
}

/** Looks again and again while a wheel turns, for at most six seconds. */
async function rest(visitor, before) {
  for (const end = Date.now() + 6000; ;) {
    const look = await visitor.look();
    if (Date.now() > end || !look.busy.some((one) => !one.startsWith('moving ') && !before.busy.includes(one))) return look;
    await sleep(200);
  }
}

const sentenceFor = (step, typed, moves) => {
  const parts = [];
  const done = [...typed];
  for (const move of moves) {
    if (move.kind === 'open') parts.push(`opens ${pathOf(move.to)}`);
    if (move.kind === 'type') for (const [words, given] of move.fields) { const { field, value, set } = done.shift() ?? { field: words, value: typeof given === 'boolean' ? given : String(given) }; parts.push(value === true ? `ticks ${quote(field)}` : value === false ? `unticks ${quote(field)}` : set ? `chooses ${quote(value, 40)} for ${quote(field)}` : `types ${quote(value, 40)} into ${quote(field)}`); }
    if (move.kind === 'press') parts.push(`presses ${quote(move.words)}${move.in.length ? ` in ${some(move.in)}` : ''}`);
    if (move.kind === 'key') parts.push(`presses the key ${move.key}`);
    if (move.kind === 'back') parts.push('goes back');
    if (move.kind === 'reload') parts.push('reloads the page');
    if (move.kind === 'wait') parts.push(move.seconds ? `waits ${move.seconds} s` : move.words ? `waits for ${some(move.words)}` : step.note ? '' : 'looks');
  }
  return [parts.filter(Boolean).join(', '), step.note ? `(outside: ${step.note})` : ''].filter(Boolean).join(' ');
};

/** Where every text and control stands in the picture of the window, in parts of its width and height. */
async function keepPlaces(visitor, file) {
  const { width, height } = await visitor.ask(() => ({ width: innerWidth, height: innerHeight }));
  const [left, top] = await visitor.ask(() => [scrollX, scrollY]);
  const part = (value) => Math.round(value * 10_000) / 10_000;
  const boxes = (await measure(visitor.page, 'places')).map((box) => {
    const [x0, y0, x1, y1] = [Math.max(0, box.x - left), Math.max(0, box.y - top), Math.min(width, box.x - left + box.width), Math.min(height, box.y - top + box.height)];
    return { text: box.text, selector: box.selector, x: part(x0 / width), y: part(y0 / height), width: part((x1 - x0) / width), height: part((y1 - y0) / height) };
  }).filter((box) => box.width > 0 && box.height > 0);
  fs.writeFileSync(`${file}.boxes.json`, `[\n${boxes.map((box, i) => JSON.stringify(i ? box : { picture: Math.round(width), ...box })).join(',\n')}\n]\n`);
}

/** The picture of the window with the places in it. Returns its path from the output folder. */
async function keep(visitor, setup, folder, name) {
  const file = path.join(setup.out, folder, `${name}.png`);
  await visitor.picture(file);
  await keepPlaces(visitor, file).catch(() => {}); // a page of the browser itself has none
  return `${folder}/${name}.png`;
}

/** What can be found, and how bad it is. The first group breaks the task or tells people something untrue. */
const KINDS = {
  stops: 100, claim: 95, records: 90, forgotten: 88, lost: 85, silent: 80, stuck: 78, sees: 75, seesNot: 74, refused: 72, keyboard: 71,
  twice: 64, slow: 60, back: 58, nothing: 56, unsaid: 55, message: 52, answer: 50, script: 48, 'message-outside': 47, machine: 46, outside: 45, cut: 43, half: 40, way: 39, focus: 30, far: 20,
};
const BROKEN = 70;

/**
 * The flow from its first step to its last, for real. When a press sends something that writes, the request is held back
 * before it leaves, and `onWrite(i, record)` may try the same press elsewhere while the server knows nothing of it yet.
 */
async function walk(browser, setup, flow, { onWrite } = {}) {
  const visitor = await newVisitor(browser, setup, { first: true });
  const moves = movesOf(flow);
  const result = { steps: [], record: [], findings: [], broken: null, gaveUp: false, held: false, total: { steps: 0, presses: 0, fields: 0, characters: 0, scrolls: 0, keys: 0, waits: 0 }, visitor: null };
  const { record, findings, total } = result;
  const typed = new Map(); // what a person has put in and not sent yet: key of the field → { name, place }
  const stored = new Map(); // the same once the server has taken it
  const left = new Map(); // every address as it was when it was left
  const say = (kind, step, title, detail = '', pictures = []) => findings.push({ kind, step: step.n, title, detail, pictures });
  const met = () => ({ requests: visitor.requests.length, writes: visitor.writes.length, problems: visitor.page.problems.length, dialogs: visitor.page.dialogs.length, files: visitor.files.length, windows: visitor.windows.length });
  try {
    if (moves[0].kind !== 'open') await visitor.open(flow.start);
    let look = await visitor.look();
    let entry = null;
    for (const [i, move] of moves.entries()) {
      const { step } = move;
      if (move.first) {
        entry = { n: step.n, typed: [], pressed: [], asked: [], sent: [], failed: [], errors: [], new: [], from: look, at: met() };
        result.steps.push(entry);
        if (move.outside || (move.kind === 'wait')) total.waits += 1; else total.steps += 1;
      }
      const at = met();
      const own = { move, before: look, after: null, writes: [], target: null };
      record.push(own);
      const press = async (target, go) => {
        own.before = await visitor.look();
        own.picture = await visitor.picture();
        if (onWrite) await visitor.setMode('hold');
        if (await visitor.act(go) === 'held') {
          result.held = true;
          own.writes = visitor.writes.slice(at.writes);
          await onWrite(i, record);
          await visitor.setMode('go');
          await visitor.act(() => visitor.release());
        }
        await visitor.setMode('go');
      };
      try {
        const done = await make(visitor, move, press);
        own.target = done.target;
        own.typed = done.typed;
        entry.typed.push(...done.typed);
        if (done.target) entry.pressed.push(done.target);
        for (const key of ['presses', 'fields', 'characters', 'scrolls', 'keys']) total[key] += done.cost[key];
      } catch (error) {
        if (!(error instanceof Stop)) throw error;
        own.after = await visitor.look();
        result.broken = { n: step.n, i, kind: error.kind, text: error.message };
      }
      if (result.broken) break;
      own.writes = visitor.writes.slice(at.writes);
      if (own.writes.some((write) => write.lost)) result.gaveUp = true;
      look = await rest(visitor, own.before);
      own.after = look;
      judgeMove({ visitor, own, at, step, typed, stored, left, say });
      if (own.quiet) { // no word, no address, no box: does the picture tell something?
        own.quiet = difference(own.picture, await visitor.picture(), setup.view.scale, [aroundOf(look), own.before.focus?.box].filter(Boolean)) < 12;
        const name = quote(own.target?.name ?? move.words ?? `the key ${move.key}`);
        if (own.quiet && own.writes.some((write) => write.status < 400)) say('unsaid', step, `${name} was sent, and nothing on the screen says so`, 'No new word, no other address, the picture is the same.');
        else if (own.quiet && visitor.requests.length === at.requests) say('nothing', step, `nothing happens after ${name}`, `No new word, no other address, no request, the picture is the same.${own.target?.onlyText ? ' The words belong to a text, not to a control.' : ''}`);
        else own.quiet = false;
      }
      if (!move.last) continue;

      // What must stand there now, and what must not. Words may come a little later than the page.
      const missing = step.sees.length ? await visitor.words(step.sees) : { open: [], places: [] };
      const wrong = step.seesNot.length ? (await visitor.words(step.seesNot, { gone: true, patience: 1500 })).open : [];
      if (step.sees.length || step.seesNot.length) { look = await visitor.look(); own.after = look; }
      entry.did = sentenceFor(step, entry.typed, step.moves);
      entry.sees = missing.places;
      Object.assign(entry, { address: pathOf(look.url), heading: look.heading, title: look.title, scroll: look.y, new: fresh(entry.from, look).map(({ text }) => text), asked: visitor.page.dialogs.slice(entry.at.dialogs) });
      entry.sent = visitor.writes.slice(entry.at.writes).map(({ method, path: to, status, ms, failed, cancelled }) => ({ method, path: to, status, ms, ...(failed ? { failed } : {}), ...(cancelled ? { cancelled } : {}) }));
      entry.failed = visitor.requests.slice(entry.at.requests).filter((item) => item.failed || item.status >= 400).map((item) => ({ method: item.method, address: pathOf(item.url), status: item.status, ...(item.failed ? { failed: item.failed } : {}) }));
      entry.errors = visitor.page.problems.slice(entry.at.problems).filter(({ kind }) => kind === 'exception').map(({ text }) => text);
      entry.picture = await keep(visitor, setup, flow.folder, `${String(step.n).padStart(2, '0')}-${nameFor(step)}`);
      const pictures = [entry.picture];
      const alarm = look.lines.find(complains);
      if (missing.open.length) say('sees', step, `${some(missing.open)} should stand there and ${missing.open.length > 1 ? 'do' : 'does'} not`, `The page is ${look.heading ? `${quote(look.heading)}, ` : ''}${pathOf(look.url)}${alarm ? `. It says ${quote(alarm.text, 120)}` : ''}.`, pictures);
      if (wrong.length) say('seesNot', step, `${some(wrong)} ${wrong.length > 1 ? 'stand' : 'stands'} there and should not`, '', pictures);
      const below = step.sees.filter((_, k) => missing.places?.[k] && !missing.places[k].seen);
      if (below.length) say('outside', step, `${some(below)} stands outside the window`, 'People do not see it before they scroll.', pictures);
      judgeAnswers({ visitor, entry, step, setup, say, pictures, expected: step.sees.length > 0 && !missing.open.length });
      for (const text of entry.errors) say('script', step, `script error: ${text.slice(0, 160)}`, 'Does something that people see fail because of it?', pictures);
    }
    if (result.broken) {
      const { step } = moves[result.broken.i];
      entry.did = sentenceFor(step, entry.typed, step.moves);
      look = await visitor.look();
      Object.assign(entry, { broken: true, address: pathOf(look.url), heading: look.heading, title: look.title, scroll: look.y, new: fresh(entry.from, look).map(({ text }) => text) });
      entry.picture = await keep(visitor, setup, flow.folder, `${String(step.n).padStart(2, '0')}-${nameFor(step)}`);
      // The words that were missing one step earlier are the same trouble: said once, where it began.
      const earlier = findings.findLast(({ kind, step: n }) => kind === 'sees' && n >= step.n - 1);
      const says = look.lines.find((line) => complains(line) && line.seen);
      const why = `${result.broken.text}.${says ? ` The page says ${quote(says.text, 120)}.` : ''}`;
      if (earlier) Object.assign(earlier, { kind: 'stops', detail: `${earlier.detail} The flow ends here: ${why}`, pictures: [...new Set([...earlier.pictures, entry.picture])] });
      else say('stops', step, result.broken.kind === 'missing' ? `the flow cannot go on, ${why.replace(/\. There is .*$/s, '')}` : `the flow cannot go on, ${why.replace(/\.$/, '')}`, result.broken.kind === 'missing' ? (why.match(/There is .*$/s)?.[0] ?? '') : result.broken.kind === 'covered' ? 'People have to close that first. If they are meant to, give the flow a step for it.' : '', [entry.picture]);
    }
    result.worker = await visitor.ask(async () => (await navigator.serviceWorker?.getRegistrations?.().catch(() => []))?.length > 0).catch(() => false);
    result.seconds = Math.round(total.steps * TIME.decide + (total.presses + total.scrolls) * TIME.press + total.keys * TIME.key + total.characters * (setup.view.touch ? TIME.touchKey : TIME.key));
    return result;
  } finally {
    await visitor.close();
  }
}

const nameFor = (step) => { const press = step.moves.findLast((move) => move.kind === 'press') ?? step.moves.at(-1); return slug(press.words && typeof press.words === 'string' ? press.words : press.kind === 'open' ? pathOf(press.to) : press.kind === 'type' ? press.fields.at(-1)[0] : press.key ?? press.kind, press.kind); };

/** What one move of the first walk shows: nothing at all, a message, something typed that is gone. */
function judgeMove({ visitor, own, at, step, typed, stored, left, say }) {
  const { move, before, after, writes } = own;
  const news = fresh(before, after);
  const elsewhere = placeOf(before.url) !== placeOf(after.url);
  if (before.url !== after.url) left.set(pathOf(before.url), before);

  if (move.kind === 'type') {
    const old = new Map(before.fields.map((field) => [field.key, field]));
    for (const field of after.fields) if (field.kind !== 'password' && (field.choice ? field.on && !old.get(field.key)?.on : field.value && field.value !== old.get(field.key)?.value)) typed.set(field.key, { name: field.name, place: placeOf(after.url), step: step.n });
    for (const item of own.typed) if (item.cut) say('cut', step, `the field ${quote(item.field)} ${item.cut}`, `Typed was ${quote(item.value)}.`);
  }
  // What was sent with success belongs to the server from now on.
  if (writes.some((write) => write.status && write.status < 400) && !news.some(complains)) for (const [key, item] of typed) if (item.place === placeOf(before.url)) { stored.set(key, item); typed.delete(key); }
  // Many a server sends the form back with 200 and a sentence in red.
  const alarm = news.filter(complains);
  const failed = writes.length > 0 && (alarm.length > 0 || writes.some((write) => write.failed || write.status >= 400));
  const empty = (memory) => {
    const gone = [...memory].filter(([key, item]) => item.place === placeOf(after.url) && after.fields.some((field) => field.key === key && (field.choice ? !field.on : !field.value)));
    for (const [key] of gone) memory.delete(key);
    return [...new Set(gone.map(([, { name }]) => name))];
  };
  const are = (names) => `${some(names)} ${names.length > 1 ? 'are' : 'is'}`;
  if (move.kind === 'reload') {
    const shownBefore = new Set(lostFields(before, after));
    const forgotten = empty(stored).filter((name) => shownBefore.has(name));
    if (forgotten.length) say('forgotten', step, `${are(forgotten)} gone after the reload, although the server had taken it`, 'The page showed it as saved. Look at what was sent and at what the page asks for when it opens.');
  }
  if (failed || move.kind === 'reload' || move.kind === 'back' || elsewhere) {
    const names = empty(typed);
    if (names.length && failed) say('lost', step, `${are(names)} empty again after the refusal`, 'People have to type it all again.');
    else if (names.length && move.kind === 'reload') say('back', step, `${are(names)} empty after the reload`, 'The page keeps no draft of what was typed.');
    else if (names.length && move.kind === 'back') say('back', step, `${are(names)} empty again after Back`, 'What people had typed or chosen is gone.');
    else if (names.length) say('lost', step, `${are(names)} empty again when people come back to ${placeOf(after.url)}`, 'They were led away before they could send it, and have to type it all again.');
  }
  if (move.kind === 'back' && left.has(pathOf(after.url))) {
    const changed = changedSince(left.get(pathOf(after.url)), after).filter((text) => !/no longer filled in/.test(text));
    if (changed.length) say('back', step, `after Back ${pathOf(after.url)} is not as it was left`, `${capital(changed.join('; '))}.`);
  }
  if (move.kind === 'reload') {
    const changed = changedSince(before, after).filter((text) => !/no longer filled in|down the page/.test(text));
    if (changed.length) say('back', step, 'after the reload the page is not the same', `${capital(changed.join('; '))}.`);
  }
  if (!own.picture) return; // nothing was pressed

  const { target } = own;
  if (target?.spot?.half) say('half', step, `${quote(target.name)} lies partly under ${quote(target.spot.half)}`, 'Only a part of it can be pressed.');
  if (alarm.length && !step.sees.some((words) => alarm.some((line) => same(line.text).includes(same(words)) || same(words).includes(same(line.text))))) say('message', step, `the page answers with a message: ${quote(alarm[0].text, 120)}`, 'Is it meant to come up here?');
  if (after.invalid.length > before.invalid.length) { say('message', step, `the browser itself objects: ${quote(after.invalid.at(-1).name)}: ${after.invalid.at(-1).says}`, 'The form was not sent.'); return; }
  own.quiet = sameSight(before, after) && !(after.focus?.field && after.focus.name !== before.focus?.name) && visitor.page.dialogs.length === at.dialogs && visitor.files.length === at.files && visitor.windows.length === at.windows;
  if (target?.outside) { own.note = `hands over to another app (${target.outside})`; own.quiet = false; }
}

/** Answers of 400 and more, and presses that changed nothing a person can see. */
function judgeAnswers({ visitor, entry, step, setup, say, pictures, expected }) {
  const list = visitor.requests.slice(entry.at.requests).filter((item) => (item.failed || item.status >= 400) && setup.origins.has(new URL(item.url).origin) && !/favicon|apple-touch-icon|\.map$|\.webmanifest$|robots\.txt/.test(item.url));
  const written = new Set(entry.sent.filter((item) => item.failed || item.status >= 400).map((item) => `${item.method} ${item.path}`));
  for (const key of new Set(list.map((item) => `${item.method} ${placeOf(item.url)}`))) {
    const item = list.find((one) => `${one.method} ${placeOf(one.url)}` === key);
    if (expected && written.has(key) && item.status < 500) continue; // a wrong password is meant to be refused
    say(written.has(key) ? 'refused' : 'answer', step, `${key} ${item.failed ? `failed (${item.failed.replace('net::', '')})` : `was answered ${item.status}`}`, written.has(key) ? 'What the person did was not taken.' : 'Is something missing on the page because of it?', pictures);
  }
}

// ------------------------------------------------------------------------------------------------ when it goes wrong

/** Waits until this page looks like the same page of the first walk, or says where it went instead. */
async function arrived(visitor, own, patience = 4000) {
  const plain = (url) => placeOf(url).replace(/[0-9a-f]{8}-[0-9a-f-]{27}|\d+/gi, '0');
  const signs = fresh(own.before, own.after).map(({ text }) => same(text)).filter((text) => !/\d/.test(text)).slice(0, 4);
  for (const end = Date.now() + patience; ;) {
    const look = await visitor.look();
    const there = plain(look.url) === plain(own.after.url);
    const words = wordsOf(look);
    if (there && (!signs.length || signs.filter((sign) => words.has(sign)).length >= signs.length / 2)) return look;
    if (Date.now() > end) {
      if (there && look.heading === own.after.heading) return look;
      throw new Stop('elsewhere', `it led to ${look.heading ? `${quote(look.heading)}, ` : ''}${pathOf(look.url)} this time, not to ${own.after.heading ? `${quote(own.after.heading)}, ` : ''}${pathOf(own.after.url)}`);
    }
    await sleep(60);
  }
}

/** Another visitor who does the same up to move `end`. Faster than the first walk, which is safe: what must come is known by now. */
async function replay(browser, setup, flow, end, record, quiet = 150) {
  const moves = movesOf(flow);
  const visitor = await newVisitor(browser, setup, { quiet });
  let i = 0;
  try {
    if (moves[0].kind !== 'open') await visitor.open(flow.start);
    for (; i < end; i += 1) {
      await make(visitor, moves[i]);
      if (moves[i].kind !== 'type') await arrived(visitor, record[i]);
    }
    return visitor;
  } catch (error) {
    await visitor.close();
    throw error instanceof Stop ? Object.assign(new Stop('replay', `step ${moves[i].step.n}: ${error.message.replace(/\. There is .*$/s, '')}`), { at: i }) : error;
  }
}

const until = async (test, limit) => { for (const end = Date.now() + limit; Date.now() < end;) { if (test()) return true; await sleep(20); } return test(); };

/** Two quick presses while the answer is still out. Nothing is sent: this only counts how many requests would leave. */
async function pressedTwice({ browser, setup, flow, i, record, quiet }) {
  const visitor = await replay(browser, setup, flow, i, record, quiet);
  try {
    await make(visitor, movesOf(flow)[i], async (target, go) => {
      visitor.hands = true;
      await visitor.setMode('hold');
      await go(); await sleep(60); await go();
      await until(() => visitor.writes.length, 2500);
      await sleep(700);
    });
    return { left: visitor.writes.map(({ method, path: to, key, body, form }) => ({ method, path: to, key, body, form })) };
  } finally { await visitor.close(); }
}

/** The same for real, to see how the server answers. */
async function reallyTwice({ browser, setup, flow, i, record, picture, quiet }) {
  const visitor = await replay(browser, setup, flow, i, record, quiet);
  try {
    let before;
    let at;
    await make(visitor, movesOf(flow)[i], async (target, go) => {
      before = await visitor.look();
      at = visitor.writes.length;
      await visitor.act(async () => { await go(); await sleep(60); await go(); }, { quiet: 500 });
    });
    const after = await rest(visitor, before);
    const writes = visitor.writes.slice(at).map(({ method, path: to, key, body, form, status, answer, location, cancelled }) => ({ method, path: to, key, body, form, status, answer, location, cancelled }));
    return { before, after, writes, picture: await keep(visitor, setup, flow.folder, `${picture}-twice`) };
  } finally { await visitor.close(); }
}

/** The answer does not come. What does the page show after a second and a half, and does it take another press? */
async function answeredLate({ browser, setup, flow, i, record, picture, quiet }) {
  const visitor = await replay(browser, setup, flow, i, record, quiet);
  try {
    const out = { again: 0 };
    await make(visitor, movesOf(flow)[i], async (target, go) => {
      out.before = await visitor.look();
      const first = await visitor.picture();
      visitor.hands = true;
      await visitor.setMode('hold');
      await visitor.ask((ms) => { window.__flow.watch(ms); }, WAITING);
      await go();
      await until(() => visitor.told.length, WAITING + 1500);
      out.during = visitor.told[0] ?? null;
      out.left = visitor.writes.length;
      if (!out.left || !out.during) return;
      const [write] = visitor.writes;
      out.form = write.form;
      const file = path.join(setup.out, flow.folder, `${picture}-slow.png`);
      const now = await visitor.picture(file);
      out.picture = `${flow.folder}/${picture}-slow.png`;
      if (!out.form) await keepPlaces(visitor, file).catch(() => {}); // a page that is on its way to the next one answers no questions
      const { pressed } = out.during;
      const box = pressed && !target.key ? pressed.box : null;
      const around = box && aroundOf(out.during);
      const field = out.before.focus?.box;
      out.outside = difference(first, now, setup.view.scale, [around, field].filter(Boolean));
      out.inside = box ? difference(first, now, setup.view.scale, field ? [field] : []) - out.outside : 0;
      if (pressed?.gone || movesOf(flow)[i].tick) return;
      const { spot } = target;
      const inside = !box || (spot.x >= box[0] && spot.x <= box[0] + box[2] && spot.y >= box[1] && spot.y <= box[1] + box[3]);
      if (inside) await go(); else await visitor.press({ x: box[0] + box[2] / 2, y: box[1] + box[3] / 2 });
      await sleep(500);
      out.again = visitor.writes.filter(({ key }) => key === write.key).length - visitor.writes.slice(0, out.left).filter(({ key }) => key === write.key).length;
    });
    return out;
  } finally { await visitor.close(); }
}

/** The server refuses with a 500, or there is no connection. Nothing is sent, neither now nor when the same is pressed again. */
async function refused({ browser, setup, flow, i, record, picture, kind, quiet }) {
  const visitor = await replay(browser, setup, flow, i, record, quiet);
  const move = movesOf(flow)[i];
  try {
    const out = {};
    let dialogs;
    if (kind === 'error') out.pictureBefore = null;
    await make(visitor, move, async (target, go) => {
      out.before = await visitor.look();
      if (kind === 'error') out.pictureBefore = await keep(visitor, setup, flow.folder, `${picture}-before`);
      dialogs = visitor.page.dialogs.length;
      await visitor.setMode(kind);
      await visitor.act(go, { quiet: 300 });
    });
    out.form = visitor.writes[0]?.form ?? false;
    out.after = await rest(visitor, out.before);
    const tries = () => visitor.writes.length;
    if (!out.form) {
      // A message may take its time, and some pages try again by themselves before they give up.
      for (let end = Date.now() + 3000, had = tries(); Date.now() < end;) {
        if (tries() > had) { had = tries(); end = Math.min(Date.now() + 3500, end + 6000); } else if (had < 2 && (fresh(out.before, out.after).length || visitor.page.dialogs.length > dialogs)) break;
        await sleep(200);
        out.after = await visitor.look();
      }
    }
    out.sent = tries();
    out.dialogs = visitor.page.dialogs.slice(dialogs);
    out.picture = await keep(visitor, setup, flow.folder, `${picture}-${kind}`);
    if (!out.sent) return out;

    await visitor.setMode('hold');
    if (out.form) {
      await visitor.act(() => visitor.ask(() => { history.back(); }));
      out.back = await visitor.look();
      return out;
    }
    if (!move.tick) out.again = await pressAgain(visitor, move);
    visitor.held.length = 0;
    await visitor.act(() => visitor.page.call('Page.reload'));
    out.reloaded = await visitor.look();
    out.pictureReloaded = await keep(visitor, setup, flow.folder, `${picture}-${kind}-reloaded`);
    return out;
  } finally { await visitor.close(); }
}

/** The server is well again: does the same press send it once more? Returns 'sent', 'alone' when the page does it by itself, or what is in the way. */
async function pressAgain(visitor, move) {
  const had = visitor.writes.length;
  const left = (limit) => until(() => visitor.writes.length > had, limit);
  visitor.hands = true;
  if (await left(400)) return 'alone';
  visitor.patience = 1000;
  for (let tries = 0; tries < 2; tries += 1) {
    try {
      await make(visitor, move, async (target, go) => { visitor.hands = true; await go(); });
      return (await left(2000)) ? 'sent' : 'nothing';
    } catch (error) {
      if (!(error instanceof Stop)) throw error;
      const { dialog } = await visitor.look();
      if (!dialog || tries) return error.kind === 'off' ? 'off' : error.kind === 'covered' ? 'covered' : 'gone';
      // The message lies over everything: people press what it offers.
      const offers = await visitor.ask(() => window.__flow.offers());
      const word = offers.find((name) => /again|retry|ok|close|dismiss|got it|ပိတ်|ထပ်/i.test(name)) ?? offers[0];
      await visitor.act(word ? async () => { const target = await visitor.find(word); await visitor.press(await visitor.spot(target)); } : () => visitor.page.press('Escape')).catch(() => {});
      visitor.hands = true;
      if (visitor.writes.length > had) return 'sent';
    }
  }
  return 'gone';
}

/**
 * Several runs at once. They could disturb each other where the way there writes, and a page may need more time than they
 * give it. Either way such a run does not get as far as the first walk did, which it notices. Then it goes once more, alone
 * and slowly. `lost(result)` says where it stopped; at the very press that wrote before, a second try would find the same.
 */
async function sideBySide(jobs, lost) {
  const results = await Promise.all(jobs.map((job) => job()));
  for (const [k, job] of jobs.entries()) if (lost(results[k])) results[k] = await job(400);
  return results;
}

/** What went wrong with the test itself is a result too: { impossible: why, at: which move }. */
async function attempt(what) {
  try { return await what(); } catch (error) {
    if (error instanceof UserError) throw error;
    return error instanceof Stop ? { impossible: error.message, at: error.at } : { impossible: `the test itself failed (${error.message.split('\n')[0]})` };
  }
}

/** All four for one press. None of them lets that press reach the server. */
async function tryEverything(context) {
  const jobs = { twice: pressedTwice, slow: answeredLate, error: refused, offline: refused };
  const results = await sideBySide(Object.entries(jobs).map(([kind, job]) => (quiet) => attempt(() => job({ ...context, kind, quiet }))), ({ impossible }) => !!impossible);
  return Object.fromEntries(Object.keys(jobs).map((kind, k) => [kind, results[k]]));
}

const isId = (key) => /(^|[_-])(id|uuid|guid|number|no|nr|code|ref|reference|slug)$|(Id|ID|Number|Code|Ref|Reference|Slug)$/.test(key) && !/token|session|csrf|nonce|trace|request|country|currency|status|zip|postal/i.test(key);
/** The numbers by which two records are told apart: every id in the answer, and the address it leads to. */
function marksOf(write) {
  const marks = new Map();
  const collect = (value, key, at) => {
    if (value && typeof value === 'object') for (const [name, item] of Object.entries(value)) collect(item, Array.isArray(value) ? key : name, `${at}.${name}`);
    else if (['string', 'number'].includes(typeof value) && value !== '' && isId(key)) marks.set(at, String(value));
  };
  try { collect(JSON.parse(write.answer), '', ''); } catch { /* no JSON */ }
  if (write.location) marks.set('location', write.location);
  return marks;
}

/** Pressed twice: { cell, fault }. `held` counted what would leave, `real` is what the server made of it. */
function judgeTwice(held, real, own) {
  if (held.impossible) return { cell: `not tried: ${held.impossible}` };
  if (!held.left.length) return { cell: 'not tried: this time the press sent nothing' };
  const [first] = held.left;
  const equal = held.left.filter(({ key }) => key === first.key);
  const others = held.left.filter(({ key }) => key !== first.key && !own.writes.some((write) => write.key === key));
  if (equal.length < 2) {
    if (others.length) return { cell: `also sends ${others[0].method} ${others[0].path}`, fault: { kind: 'twice', title: `a quick second press lands on something else and sends ${others[0].method} ${others[0].path}`, detail: 'What appears in the same place is pressed by people who press twice.' } };
    return { cell: 'one request' };
  }
  const [request, n] = [`${first.method} ${first.path}`, equal.length];
  const unclear = (cell, detail) => ({ cell, fault: { kind: 'twice', title: `two quick presses send ${request} ${n === 2 ? 'twice' : `${n} times`}`, detail, picture: real?.picture } });
  if (own.writes.some((write) => write.failed || write.status >= 400)) return { cell: `${n} requests` };
  if (!real || real.impossible) return unclear(`**${n} requests**; the answers were not seen`, `How the server answers could not be tried again (${real?.impossible ?? 'the flow did not get that far'}): the walk before has probably used it up. See to it that the second one is refused.`);
  const answers = real.writes.filter(({ key }) => key === first.key);
  if (answers.some(({ form }) => form)) {
    const last = answers.at(-1);
    return unclear(`**${n} requests**; the browser shows only the last answer (${last?.status ?? 'none'})`, 'A form that is sent anew drops the first answer, but the server has taken both. Look there: are there two records now?');
  }
  const good = answers.filter(({ status }) => status && status < 400);
  const bad = answers.filter(({ status }) => status >= 400);
  if (!good.length) return unclear(`**${n} requests**; the server refused both (${bad[0]?.status ?? 'no answer'})`, 'The walk before has used it up, so the server refused both. What it does with two that come fresh has to be tried with new data.');
  if (good.length === 1) {
    const news = fresh(real.before, real.after);
    const alarm = news.find((line) => (line.error || line.alert || FAILURE.test(line.text)) && !fresh(own.before, own.after).some(({ text }) => same(text) === same(line.text)));
    const cell = `${n} requests, the server took one and refused the other (${bad[0]?.status ?? 'no answer'})`;
    return alarm ? { cell: `${cell}; **the page shows the refusal**`, fault: { kind: 'twice', title: 'pressed twice, the page shows a refusal although it worked', detail: `The server took the first and refused the second, and the page says ${quote(alarm.text, 120)}.`, picture: real.picture } } : { cell };
  }
  const [a, b] = good.map(marksOf);
  const differ = [...a].filter(([at, value]) => b.has(at) && b.get(at) !== value).sort(([x], [y]) => /id$/i.test(x) - /id$/i.test(y));
  if (differ.length) {
    const [at, value] = differ[0];
    return { cell: `**${n} requests, ${good.length} records** (${value}, ${b.get(at)})`, fault: { kind: 'records', title: 'two quick presses make two records', detail: `Both ${request} were answered ${[...new Set(good.map(({ status }) => status))].join(' and ')}, one with ${quote(value)}, the other with ${quote(b.get(at))}. Let the first press switch the button off, and let the server know the second for the same.`, picture: real.picture } };
  }
  if (a.size) return { cell: `${n} requests, one record (${[...a.values()][0]})` };
  if (/^(PUT|PATCH|DELETE)$/.test(first.method) && good[0].body === good[1].body) return { cell: `${n} requests, the same change twice` };
  return unclear(`**${n} requests**, both answered ${good[0].status}`, 'The answers do not tell whether that made two records. Look on the server.');
}

/** The late answer: { cell, fault }. */
function judgeLate(run) {
  if (run.impossible) return { cell: `not tried: ${run.impossible}` };
  if (!run.left || !run.during) return { cell: 'not tried: this time the press sent nothing' };
  const { before, during } = run;
  const { pressed } = during;
  const [news, gone] = [fresh(before, during), fresh(during, before)];
  const states = without(statesOf(during), statesOf(before));
  const sign = news.length ? `shows ${quote(news.find((line) => !line.control)?.text ?? news[0].text, 40)}`
    : pressed?.off ? 'the button is switched off' : pressed?.busy ? 'the button is marked as busy' : pressed?.gone ? 'the button goes away'
      : gone.length ? `${quote(gone[0].text, 40)} goes away` : states.length ? `${quote(states[0], 40)} is chosen at once`
        : without(during.busy, before.busy).length ? 'something turns' : run.outside >= 30 ? 'the picture changes' : run.inside >= 30 && pressed?.changed ? 'the button changes' : null;
  const again = run.again > 0 ? '; **a second press sends it again**' : '';
  if (sign) return { cell: `${sign}${again}`, again: run.again > 0 };
  return {
    cell: `**nothing shows that it was pressed**${run.form ? ' but the bar of the browser' : ''}${again}`, again: run.again > 0,
    fault: { kind: 'slow', title: `nothing shows for ${WAITING / 1000} s that it was pressed`, detail: `No new word, no switched-off button, nothing that turns${run.form ? '; only the browser\'s own bar moves' : ''}. On a slow connection people press again${run.again > 0 ? ', and that sends it again' : ''}.`, picture: run.picture },
  };
}

/** A refusal or a lost connection: { cell, faults }. What is new both here and after the real success is a claim, not a message. */
async function judgeRefusal(run, own, kind, everybody) {
  if (run.impossible) return { cell: `not tried: ${run.impossible}`, faults: [] };
  if (!run.sent) return { cell: 'not tried: this time the press sent nothing', faults: [] };
  const had = run.before.fields.some((field) => !field.choice && field.value && field.kind !== 'password');
  if (run.form) {
    const lost = [...new Set(lostFields(run.before, run.back))];
    const cell = `a page of its own (${kind === 'error' ? 'look at your server\'s error page by hand' : 'the browser\'s'}); after Back ${lost.length ? `**${some(lost)} empty**` : had ? 'what was typed is still there' : 'the page is there again'}`;
    return { cell, faults: lost.length ? [{ kind: 'lost', words: lost, detail: 'The form was sent as a page, and going back brings it empty. People have to type it all again.', pictures: [run.picture] }] : [] };
  }
  const refusedAnyway = own.writes.some((write) => write.failed || write.status >= 400); // a wrong password: there was no success to compare with
  const success = new Set(refusedAnyway ? [] : fresh(own.before, own.after).map(({ text }) => same(text)));
  const steady = new Set(run.before.lines.map(({ text }) => same(text).replace(/\d+/g, '0')));
  const news = fresh(run.before, run.after);
  const states = refusedAnyway ? [] : without(statesOf(run.after), statesOf(run.before)).filter((name) => without(statesOf(own.after), statesOf(own.before)).includes(name));
  const claims = [...news.filter(({ text }) => success.has(same(text))), ...states.map((name) => ({ text: name, state: true }))];
  const message = news.filter(({ text }) => !success.has(same(text)) && !steady.has(same(text).replace(/\d+/g, '0')));
  const says = [...run.dialogs, ...message.filter((line) => line.error || line.alert || FAILURE.test(line.text)).map(({ text }) => text), ...message.filter((line) => !line.error && !line.alert && !FAILURE.test(line.text) && !line.control).map(({ text }) => text)];
  const moved = placeOf(run.before.url) !== placeOf(run.after.url);
  const kept = new Set([...wordsOf(run.reloaded), ...statesOf(run.reloaded).map(same)]);
  const gone = claims.filter(({ text }) => !kept.has(same(text)));
  const stay = claims.filter(({ state }) => !state).map(({ text }) => text);
  const lost = moved || claims.length ? [] : [...new Set(lostFields(run.before, run.after))];
  const faults = [];
  const parts = [];
  const pictures = [run.picture];
  if (claims.length && !says.length) {
    parts.push(`**looks as if it had worked: ${some(claims.map(({ text }) => text), 2)}**${gone.length ? ', gone after a reload' : ''}`);
    const words = claims.map(({ text }) => text);
    if (gone.length) faults.push({ kind: 'claim', words, detail: `It shows ${some(words)} as after a success, and no message. After a reload ${gone.length === claims.length ? 'that' : some(gone.map(({ text }) => text))} is gone.`, pictures: [run.picture, run.pictureReloaded] });
    else if (stay.length && await everybody(run.after.url, stay)) faults.push({ kind: 'claim', words, detail: `It shows ${some(words)} as after a success, and no message. Those words stand at ${placeOf(run.after.url)} for everybody who opens it, whatever happened before.`, pictures });
    else faults.push({ kind: 'unsaid', claim: true, words, detail: `It shows ${some(words)} as after a success, and that is still there after a reload. Either the page keeps it on the device and sends it later, or it only says so: find out which.`, pictures });
  } else if (says.length) {
    parts.push(`${moved ? `goes to ${placeOf(run.after.url)}, ` : ''}says ${quote(says[0], 80)}`);
    if (claims.some(({ state }) => state) && gone.some(({ state }) => state)) { parts.push(`**${some(states)} stays chosen**`); faults.push({ kind: 'half', words: states, claim: true, detail: `The message says that it failed, and ${some(states)} still looks chosen. After a reload it is not.`, pictures: [run.picture, run.pictureReloaded] }); }
    if (FOR_MACHINES.test(says[0])) faults.push({ kind: 'machine', words: [says[0]], detail: 'Say what happened and what to do now, in the words of the product.', pictures });
    if (!run.dialogs.length && message.length && !message.some(({ seen }) => seen)) faults.push({ kind: 'message-outside', words: [says[0]], detail: `It stands ${message[0].top < 0 ? 'above' : 'below'} what people see at that moment.`, pictures });
  } else {
    parts.push(moved ? `**goes to ${placeOf(run.after.url)} without a word**` : '**no message**');
    faults.push({ kind: 'silent', words: [], detail: moved ? `The page goes to ${placeOf(run.after.url)} and does not say that anything went wrong.` : 'No new word stood on the page within three seconds.', pictures });
  }
  if (lost.length) { parts.push(`**${some(lost)} empty**`); faults.push({ kind: 'lost', words: lost, detail: 'What people had typed is gone, and they have to type it all again.', pictures: [run.pictureBefore, run.picture].filter(Boolean) }); } else if (had && !moved && !claims.length) parts.push('what was typed stays');
  if (!claims.length && !moved) {
    if (run.again === 'sent') parts.push('pressing again sends it');
    if (run.again === 'alone') parts.push('sends it by itself as soon as it can');
    if (run.again === 'gone') parts.push('the button is gone');
    if (run.again === 'covered') parts.push('something lies over the button');
    if (run.again === 'off' || run.again === 'nothing') { parts.push(`**${run.again === 'off' ? 'the button stays switched off' : 'pressing again does nothing'}**`); faults.push({ kind: 'stuck', words: [], detail: `${run.again === 'off' ? 'It stays switched off' : 'It can be pressed, and nothing is sent'} although the server is well again. Only a reload helps${had ? ', and that empties the form' : ''}.`, pictures }); }
  }
  return { cell: parts.join('; '), faults };
}

const WHEN = { error: 'the server refuses (500)', offline: 'there is no connection' };
/** The same fault of a refusal and of a lost connection is one. */
function sayRefusals(step, name, read, say) {
  const all = Object.entries(read).flatMap(([kind, { faults }]) => faults.map((fault) => ({ ...fault, when: kind })));
  for (const fault of all) {
    const first = all.find((other) => other.kind === fault.kind && other.claim === fault.claim);
    if (first !== fault) continue;
    const twin = all.find((other) => other !== fault && other.kind === fault.kind && other.claim === fault.claim);
    const when = twin ? 'the server refuses (500) or there is no connection' : WHEN[fault.when];
    const title = {
      claim: `the page says it worked although ${when}`, unsaid: `the page looks as if it had worked although ${when}`, half: `${some(fault.words)} looks chosen although ${when}`,
      silent: `nobody is told when ${when}`, lost: `${some(fault.words)} ${fault.words.length > 1 ? 'are' : 'is'} empty after ${when.replace('the server refuses (500)', 'the server refused (500)').replace('there is no connection', 'the connection was gone')}`, stuck: `it cannot be tried again after ${when.replace('the server refuses (500)', 'the server refused (500)').replace('there is no connection', 'the connection was gone')}`,
      machine: `the message is written for machines when ${when}: ${quote(fault.words[0] ?? '', 80)}`, 'message-outside': `the message stands outside the window when ${when}: ${quote(fault.words[0] ?? '', 80)}`,
    }[fault.kind];
    say(fault.kind, step, `${quote(name)}: ${title}`, `${fault.detail}${twin?.words.length && twin.words[0] !== fault.words[0] ? ` Without a connection: ${some(twin.words, 1)}.` : ''}`, [...new Set([...fault.pictures, ...(twin?.pictures ?? [])])]);
  }
}

// ------------------------------------------------------------------------------------------------ the keyboard, the Back button

/** The same step without a mouse. Reaches the control with Tab, presses Enter or Space, and helps out where that does not work. */
async function pressByKey(visitor, move) {
  const target = await visitor.find(move.words, move.in);
  const { tabs, lost } = await visitor.reach();
  const out = { name: target.name, tabs };
  if (lost) out.keyless = await visitor.ask(() => window.__flow.keyless());
  const on = !lost || await visitor.ask(() => { window.__flow.focusHere(); return window.__flow.focused().on; });
  if (/^(textbox|searchbox|combobox|spinbutton)$/.test(target.role ?? '') && ['input', 'textarea', 'select'].includes(target.tag)) return out; // to be there is all
  const before = await visitor.look();
  const asked = visitor.requests.length;
  // A form that is held back answers no questions, so the requests are looked at first.
  const nothing = async () => { if (visitor.requests.length !== asked) return false; const now = await visitor.look(); return now.born === before.born && sameSight(before, now); };
  // Enter on a box to tick would send its form.
  if (on) for (const key of /^(checkbox|radio|switch)$/.test(target.role ?? '') ? ['Space'] : ['Enter', 'Space']) { await visitor.act(() => visitor.page.press(key)); if (!(await nothing())) return { ...out, byKey: !lost }; }
  const spot = await visitor.spot(target);
  await visitor.act(() => visitor.press(spot));
  if (on && !lost && !(await nothing())) out.deaf = true;
  return out;
}

async function withKeyboard({ browser, setup, flow, record, end, quiet = 200 }) {
  const out = { tabs: 0, findings: [], stopped: null };
  const moves = movesOf(flow).slice(0, end);
  // Nothing has to be written again when nobody presses anything after it.
  const lastWrite = record.findLastIndex((own) => own.writes.length);
  const enough = lastWrite >= 0 && !moves.slice(lastWrite + 1).some(({ kind }) => ['press', 'type', 'key'].includes(kind)) ? lastWrite : Infinity;
  const visitor = await newVisitor(browser, setup, { keyboard: true, quiet });
  const nowhere = [];
  const say = (kind, step, title, detail) => { if (!out.findings.some((item) => item.title === title)) out.findings.push({ kind, step: step.n, title, detail, pictures: [] }); };
  const unreached = (step, name, { why, certain }) => say(certain ? 'keyboard' : 'way', step, `Tab ${certain ? 'never reaches' : 'did not come to'} ${quote(name)}`, certain ? `${capital(why)}. Who has no mouse and no finger cannot go on here.` : `Try it by hand: ${why}.`);
  let i = 0;
  try {
    if (moves[0].kind !== 'open') await visitor.open(flow.start);
    for (; i < moves.length && i <= enough; i += 1) {
      const move = moves[i];
      const { step } = move;
      if (i === enough) await visitor.setMode('hold');
      let before = await visitor.look();
      let done = null;
      if (move.kind === 'press') {
        done = await pressByKey(visitor, move);
        out.tabs += done.tabs;
        if (done.keyless) unreached(step, done.name, done.keyless);
        if (done.deaf) say('keyboard', step, `Enter and Space do nothing on ${quote(done.name)}`, 'It takes the focus, and only a finger or a mouse can press it.');
      } else {
        const { typed } = await make(visitor, move);
        for (const field of typed) { out.tabs += field.tabs; if (field.unreached) unreached(step, field.field, field.unreached); }
      }
      if (move.kind === 'type') continue;
      let now;
      if (i < enough) now = await arrived(visitor, record[i]); else ({ before, after: now } = record[i]); // the first walk saw what follows
      if (now.born !== before.born || !(done?.byKey || move.kind === 'key')) continue; // a new page begins at its top, and that is right
      if (now.dialog && now.dialog !== before.dialog && !now.focus?.inDialog) say('focus', step, `${quote(now.dialog)} opens over the page, and the focus stays behind it`, 'Tab goes on in the page underneath, where nobody sees it.');
      else if (!now.focus && before.focus) nowhere.push([step.n, done?.name ?? move.key]);
    }
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    out.stopped = { step: moves[i].step.n, at: i, why: error.message.replace(/\. There is .*$/s, '') };
  } finally { await visitor.close(); }
  if (nowhere.length) say('focus', { n: nowhere[0][0] }, `the focus is nowhere after ${nowhere.map(([n, name]) => `${quote(name, 30)} (step ${n})`).join(', ')}`, 'What was pressed has gone from the page, and Tab begins at the top again. A screen reader says nothing about the new screen. Set the focus on its heading.');
  return out;
}

/** Another address, or a screen that is new from its heading on although the address is the same. */
const leadsOn = ({ before, after }) => !!after && (pathOf(before.url).split('#')[0] !== pathOf(after.url).split('#')[0]
  || (before.dialog === after.dialog && before.heading !== after.heading && fresh(before, after).length > after.lines.length / 2));

async function withBack({ browser, setup, flow, record, end, quiet = 200 }) {
  const moves = movesOf(flow).slice(0, end);
  // A form that was sent may be empty or gone afterwards, and is not sent again for this.
  const leads = moves.map((move, i) => ['press', 'key'].includes(move.kind) && !record[i].writes.length && moves[i + 1]?.kind !== 'back' && leadsOn(record[i]));
  const last = leads.lastIndexOf(true);
  const out = { tried: [], findings: [], stopped: null };
  if (last < 0) return out;
  let visitor = await newVisitor(browser, setup, { quiet });
  let i = 0;
  let restarts = 0;
  try {
    if (moves[0].kind !== 'open') await visitor.open(flow.start);
    for (; i <= last; i += 1) {
      const { step } = moves[i];
      const name = `${two(step.n)}-${nameFor(step)}`;
      let before;
      let left;
      await make(visitor, moves[i], async (target, go) => { before = await visitor.look(); if (leads[i]) left = await keep(visitor, setup, flow.folder, `${name}-left`); await visitor.act(go); });
      if (moves[i].kind !== 'type') await arrived(visitor, record[i]);
      if (!leads[i]) continue;
      await visitor.act(() => visitor.ask(() => { history.back(); }));
      let now;
      let changed;
      for (const limit = Date.now() + 2500; ;) { // a list may load anew
        now = await visitor.look();
        changed = changedSince(before, now, { on: record[i].after.url });
        if (!changed.length || Date.now() > limit) break;
        await sleep(100);
      }
      out.tried.push({ step: step.n, address: pathOf(before.url), changed });
      if (changed.length) {
        const pictures = [left, await keep(visitor, setup, flow.folder, `${name}-back`)];
        const oneAddress = pathOf(before.url) === pathOf(record[i].after.url);
        if (oneAddress) out.findings.push({ kind: 'back', step: step.n, title: `Back leads out of the task, to ${pathOf(now.url)}`, detail: `${quote(record[i].after.heading || 'The new screen')} and ${quote(before.heading || 'the screen before it')} have the same address, so the browser cannot go from one to the other. On a phone Back is the usual way to correct something.`, pictures });
        else out.findings.push({ kind: 'back', step: step.n, title: `after Back ${pathOf(before.url)} is not as it was left`, detail: `${capital(changed.join('; '))}.`, pictures });
      } else for (const file of [left, `${left}.boxes.json`]) fs.rmSync(path.join(setup.out, file), { force: true });
      if (i === last) break;
      await visitor.act(() => visitor.ask(() => { history.forward(); }));
      const there = await arrived(visitor, record[i], 1500).then(() => true, (error) => { if (!(error instanceof Stop)) throw error; return false; });
      if (there) continue;
      if ((restarts += 1) > 4) { out.stopped = { step: step.n, why: 'the browser\'s Forward button does not lead on' }; break; }
      await visitor.close();
      visitor = await replay(browser, setup, flow, i + 1, record, quiet);
    }
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    out.stopped = { step: moves[i].step.n, at: i, why: error.message.replace(/\. There is .*$/s, '').replace(/^step \d+: /, '') };
  } finally { await visitor.close(); }
  return out;
}

// ------------------------------------------------------------------------------------------------ one flow, all of it

/** One trouble is told once: the words that are missing, what the server answered and what the page says about it belong together. */
function together(findings) {
  const [ORDER, out] = [['stops', 'sees', 'refused', 'message'], []];
  for (const item of findings) {
    const same = out.find((other) => other.kind === item.kind && other.title === item.title);
    if (same) { same.also = [...new Set([...(same.also ?? []), item.step])].filter((n) => n !== same.step); continue; }
    out.push(item);
  }
  return out.filter((item) => {
    const top = ORDER.includes(item.kind) && out.filter((other) => other.step === item.step && ORDER.includes(other.kind)).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))[0];
    if (!top || top === item || !['refused', 'message'].includes(item.kind)) return true;
    const words = item.title.match(/"[^"]+"/)?.[0];
    if (!words || !top.detail.includes(words)) top.detail = `${top.detail} ${capital(item.title)}.`.trim();
    return false;
  });
}

async function runFlow(browser, setup, flow, { trouble, keyboard, back }, tell) {
  const moves = movesOf(flow);
  const tries = new Map();
  const pictureOf = (i) => `${two(moves[i].step.n)}-${slug(typeof moves[i].words === 'string' ? moves[i].words : moves[i].fields?.[0][0] ?? moves[i].key ?? '', moves[i].kind)}`;
  const onWrite = trouble ? async (i, record) => {
    tell(`step ${moves[i].step.n} sends something: pressed twice, answered late, refused, without a connection`);
    tries.set(i, await tryEverything({ browser, setup, flow, i, record, picture: pictureOf(i) }));
  } : undefined;
  const first = await walk(browser, setup, flow, { onWrite });
  let walked = first;
  // An answer that is held back for some seconds can break a page that is quite all right. Then the walk is done once more without.
  const heldAt = [...tries.keys()].map((i) => moves[i].step.n);
  const doubtful = first.gaveUp || first.findings.filter(({ kind, step }) => ['stops', 'sees', 'seesNot', 'refused', 'message'].includes(kind) && heldAt.some((n) => step === n || step === n + 1));
  if (doubtful === true || doubtful.length) {
    tell('once more without holding anything back');
    const again = await walk(browser, setup, flow);
    const far = ({ broken }) => broken?.i ?? Infinity;
    if (far(again) > far(first) || (far(again) === far(first) && again.findings.length < first.findings.length)) walked = again;
    else for (const item of doubtful === true ? [] : doubtful) item.detail = `${item.detail} (The answer was held back for some seconds in this walk; a second walk without that came no further.)`.trim();
  }
  const { record } = walked;
  const end = walked.broken ? walked.broken.i : moves.length;
  const findings = together(walked.findings);
  const say = (kind, step, title, detail, pictures = []) => findings.push({ kind, step: step.n, title, detail, pictures });
  const wrote = record.some((own) => own.writes.some(({ sent }) => sent));
  const usedUp = wrote ? ' The walk before has probably used it up: give the flow data that is new every time ({n}), or take this as not tried.' : '';

  const everybody = async (url, words) => {
    const stranger = await newVisitor(browser, setup, { quiet: 200 });
    try { await stranger.open(url); const there = wordsOf(await stranger.look()); return words.every((word) => there.has(same(word))); } finally { await stranger.close(); }
  };
  // Now the runs that need the whole walk: two quick presses for real, the keyboard alone, the Back button.
  const context = { browser, setup, flow, record, end };
  const pairs = new Map();
  for (const [i, { twice }] of tries) {
    const own = record[i]?.writes.length ? record[i] : first.record[i];
    if (twice.left?.filter(({ key }) => key === twice.left[0].key).length > 1 && own.writes.every(({ status }) => status && status < 400)) pairs.set(i, null);
  }
  const jobs = [
    ...(pairs.size ? [{ name: 'pressed twice for real', run: async (quiet) => { for (const [i, result] of pairs) if (!result || result.impossible) pairs.set(i, await attempt(() => reallyTwice({ ...context, i, picture: pictureOf(i), quiet }))); return { ...[...pairs.values()].find(({ impossible }) => impossible) }; } }] : []),
    ...(keyboard && end ? [{ name: 'the keyboard alone', part: 'keyboard', run: (quiet) => attempt(() => withKeyboard({ ...context, quiet })) }] : []),
    ...(back && end ? [{ name: 'the Back button', part: 'back', run: (quiet) => attempt(() => withBack({ ...context, quiet })) }] : []),
  ];
  if (jobs.length) tell(jobs.map(({ name }) => name).join(', '));
  const results = await sideBySide(jobs.map(({ run }) => run), (result) => { const at = result.stopped?.at ?? result.at; return (result.impossible || result.stopped) && at !== undefined && !record[at]?.writes.length; });
  const extra = Object.fromEntries(jobs.map(({ part }, k) => [part, results[k]]).filter(([part]) => part));

  const rows = [];
  for (const [i, { twice, slow, error, offline }] of tries) {
    const own = record[i]?.writes.length ? record[i] : first.record[i];
    const { step } = moves[i];
    const name = own.target?.name ?? own.typed?.[0]?.field ?? `the key ${moves[i].key}`;
    const pair = judgeTwice(twice, pairs.get(i), own);
    if (pair.fault) say(pair.fault.kind, step, `${quote(name)}: ${pair.fault.title}`, pair.fault.detail, pair.fault.picture ? [pair.fault.picture] : []);
    const late = judgeLate(slow);
    if (late.fault) say(late.fault.kind, step, `${quote(name)}: ${late.fault.title}`, late.fault.detail, late.fault.picture ? [late.fault.picture] : []);
    const read = { error: await judgeRefusal(error, own, 'error', everybody), offline: await judgeRefusal(offline, own, 'offline', everybody) };
    sayRefusals(step, name, read, say);
    rows.push({ step: step.n, name, sends: twice.left?.[0] ? `${twice.left[0].method} ${twice.left[0].path}` : '', twice: pair.cell, slow: late.cell, error: read.error.cell, offline: read.offline.cell });
  }
  for (const [name, result] of Object.entries(extra)) {
    if (result.impossible) { extra[name] = { stopped: { why: result.impossible }, findings: [], tabs: 0, tried: [] }; continue; }
    if (result.stopped) result.stopped.why = `${result.stopped.why}.${usedUp}`;
    for (const item of result.findings) if (!findings.some((other) => other.title === item.title)) findings.push({ ...item, part: name, pictures: item.pictures.length ? item.pictures : [walked.steps.find(({ n }) => n === item.step)?.picture].filter(Boolean) });
  }

  const away = walked.steps.flatMap((step) => [...step.pressed.map((target) => [target.name, target.spot.out, step.n]), ...step.typed.map((field) => [field.field, field.out, step.n])]).filter(([, out]) => Math.abs(out) > 40);
  if (away.length) say('far', { n: away[0][2] }, `people have to scroll for ${away.length === 1 ? quote(away[0][0]) : `${away.length} controls`}`, `${away.slice(0, 5).map(([name, out, n]) => `${quote(name, 30)} (step ${n}) lies ${Math.abs(out)} px ${out > 0 ? 'below' : 'above'} the window`).join(', ')}${away.length > 5 ? ` and ${away.length - 5} more` : ''}.`, []);
  findings.sort((a, b) => KINDS[b.kind] - KINDS[a.kind] || a.step - b.step);
  return { walked, findings: findings.map((item) => ({ broken: KINDS[item.kind] >= BROKEN, ...item })), rows, extra };
}

// ------------------------------------------------------------------------------------------------ what is written

/** What the end of a picture's name means. */
const SHOWN = { left: 'before Back', back: 'after Back', before: 'before the press', twice: 'pressed twice', slow: `${WAITING / 1000} s without an answer`, error: 'the server refuses', 'error-reloaded': 'that page reloaded', offline: 'no connection', 'offline-reloaded': 'that page reloaded' };
const shownIn = (file) => Object.entries(SHOWN).filter(([end]) => file.endsWith(`-${end}.png`)).sort(([a], [b]) => b.length - a.length)[0]?.[1] ?? 'after the step';
const cellOf = (text) => String(text).replaceAll('|', '\\|').replace(/\s+/g, ' ');
const sumOf = ({ steps, presses, fields, characters, scrolls, seconds }) => `${plural(steps, 'step')}, ${plural(presses, 'press', 'presses')}, ${plural(fields, 'field')}, ${plural(characters, 'character')}, ${plural(scrolls, 'scroll')}, about ${seconds} s for somebody who knows the way`;
const sentOf = ({ method, path: to, status, ms, failed }) => `${method} ${to} ${failed ? `failed (${failed})` : status ?? 'no answer'}${ms === null || ms === undefined ? '' : `, ${ms} ms`}`;
const stepsOf = (item) => `Step ${[item.step, ...(item.also ?? [])].join(', ')}`;

/** What is kept of a flow: everything that flows.md needs, so that an earlier result can stand beside a new one. */
function kept(flow, view, { walked, findings, rows, extra }) {
  const { total, seconds, broken } = walked;
  return {
    name: flow.name, view, folder: flow.folder, walked: new Date().toISOString().slice(0, 16).replace('T', ' '),
    works: !broken, ...(broken ? { stopped: { step: broken.n, why: broken.text } } : {}),
    sum: { ...total, seconds },
    steps: walked.steps.map((step) => ({
      step: step.n, did: step.did, address: step.address, heading: step.heading, title: step.title, scroll: step.scroll, new: step.new.slice(0, 40), sent: step.sent, failed: step.failed, errors: step.errors, dialogs: step.asked, picture: step.picture,
      notes: step.pressed.filter(({ same: n }) => n > 1).map((target) => `${target.same} controls are called ${quote(target.name)}, and the first one was pressed: "in" says which one is meant`),
    })),
    findings: findings.map(({ kind, broken: bad, step, also, part, title, detail, pictures }) => ({ kind, broken: bad, step, ...(also ? { also } : {}), ...(part ? { part } : {}), title, detail, pictures })),
    trouble: rows, keyboard: extra.keyboard ? { tabs: extra.keyboard.tabs, stopped: extra.keyboard.stopped } : null, back: extra.back ? { tried: extra.back.tried, stopped: extra.back.stopped } : null,
    serviceWorker: walked.worker,
  };
}

function writeReport(data) {
  const out = [];
  const pictures = (list) => (list.length ? ` ${list.map((file) => `[${shownIn(file)}](${file})`).join(', ')}` : '');
  const line = (item) => `- **${stepsOf(item)}: ${cellOf(item.title)}.** ${item.detail}${pictures(item.pictures)}`.replace(/ +/g, ' ');
  out.push(`# User flows of ${data.start}`, '',
    'Every line is a hypothesis: open its picture before it becomes a finding. The refusals were made in the browser. They show what the page does when the server refuses, not whether your server refuses.', '',
    '| Flow | View | Steps | Presses | Fields | Characters | Scrolls | Practised, about | Result |', '| --- | --- | --: | --: | --: | --: | --: | --: | --- |');
  data.flows.forEach((flow, i) => {
    const bad = flow.findings.filter((item) => item.broken).length;
    const rest = flow.findings.length - bad;
    out.push(`| ${i + 1}. ${cellOf(flow.name)} | ${flow.view} | ${flow.sum.steps} | ${flow.sum.presses} | ${flow.sum.fields} | ${flow.sum.characters} | ${flow.sum.scrolls} | ${flow.sum.seconds} s | ${flow.works ? 'works' : `**stops at step ${flow.stopped.step}**`}${bad ? `, ${bad} broken` : ''}${rest ? `, ${rest} to look at` : ''} |`);
  });
  out.push('', 'The seconds are a model for somebody who knows the way: use them to compare two versions of a flow, not as a promise.');
  data.flows.forEach((flow, i) => {
    out.push('', `## ${i + 1}. ${flow.name}`, '', `${flow.view}, ${flow.walked}: ${sumOf(flow.sum)}.${flow.works ? '' : ` It stops at step ${flow.stopped.step}.`}`, '',
      '| Step | What people do | Where it leads | New on the screen | Sent |', '| --- | --- | --- | --- | --- |');
    let place = '';
    for (const step of flow.steps) {
      const news = step.new.filter((text) => text !== step.heading).slice(0, 3).map((text) => quote(text, 40)).join(', ');
      const where = step.address === place ? 'the same address' : step.address;
      place = step.address;
      out.push(`| ${step.picture ? `[${step.step}](${step.picture})` : step.step} | ${cellOf(step.did)} | ${cellOf(where ?? '')}${step.heading ? `, ${cellOf(quote(step.heading, 50))}` : ''} | ${cellOf(news) || 'nothing'} | ${step.sent?.map(sentOf).join('<br>') ?? ''} |`);
    }
    const notes = flow.steps.flatMap((step) => step.notes.map((text) => `Step ${step.step}: ${text}.`));
    if (notes.length) out.push('', `For your flow file: ${notes.join(' ')}`);
    const own = flow.findings.filter((item) => item.part !== 'keyboard');
    const [bad, rest] = [own.filter((item) => item.broken), own.filter((item) => !item.broken)];
    if (bad.length) out.push('', '### Broken', '', ...bad.map(line));
    if (rest.length) out.push('', '### Look at', '', ...rest.map(line));
    if (!own.length) out.push('', 'Nothing broke and nothing stood out.');
    if (flow.trouble.length) {
      out.push('', '### When it goes wrong', '', '| Step | Pressed twice | The answer takes long | The server refuses (500) | No connection |', '| --- | --- | --- | --- | --- |',
        ...flow.trouble.map((row) => `| ${row.step}, ${cellOf(quote(row.name, 40))}${row.sends ? `<br>${row.sends}` : ''} | ${[row.twice, row.slow, row.error, row.offline].map(cellOf).join(' | ')} |`));
    }
    if (flow.keyboard) {
      const list = flow.findings.filter((item) => item.part === 'keyboard');
      const { stopped, tabs } = flow.keyboard;
      out.push('', '### Keyboard', '', ...(list.length ? list.map(line) : stopped ? [] : [`Every control was reached and pressed without a mouse, with ${plural(tabs, 'press', 'presses')} of Tab.`]), ...(stopped ? [`${list.length ? '\n' : ''}Tried ${stopped.step ? `only up to step ${stopped.step}` : 'without a result'}: ${stopped.why}`] : []));
    }
    if (flow.back) {
      const { tried, stopped } = flow.back;
      const calm = tried.filter(({ changed }) => !changed.length).map(({ step }) => step);
      out.push('', '### Back', '', [tried.length ? `Pressed after step ${tried.map(({ step }) => step).join(', ')}${calm.length === tried.length ? ': every page came back as it was left.' : calm.length ? `. Not as it was left: after step ${tried.filter(({ changed }) => changed.length).map(({ step }) => step).join(', ')}, see above.` : ', and no page came back as it was left: see above.'}` : 'No step leads to another page.',
        ...(stopped ? [`Tried ${stopped.step ? `only up to step ${stopped.step}` : 'without a result'}: ${stopped.why}`] : [])].join(' '));
    }
    if (flow.serviceWorker) out.push('', 'The site has a service worker. It was left out of these walks, so what it does without a connection has to be tried by hand.');
  });
  const list = (counts) => Object.entries(counts).map(([what, n]) => `${what} (${n} ${n === 1 ? 'time' : 'times'})`).join(', ');
  out.push('', '## What was really done', '', Object.keys(data.sent).length ? `The last run sent to the server: ${list(data.sent)}. Remove the test records it left.` : 'The last run wrote nothing to the server.');
  if (Object.keys(data.others).length) out.push('', `It also wrote to other addresses: ${list(data.others)}. What happens when those refuse was not tried: name them with --api.`);
  return `${out.join('\n')}\n`;
}

function sayResult(flows, { sent, others }, { files, out }) {
  const lines = [];
  for (const flow of flows) {
    lines.push(`${flow.name}: ${flow.works ? 'works' : `STOPS AT STEP ${flow.stopped.step}`}. ${sumOf(flow.sum).replace(' for somebody who knows the way', '')}.`);
    // Room for about forty lines in all: the worst with their words and pictures, the rest by name.
    const room = Math.max(3, Math.floor(30 / flows.length));
    let used = 0;
    let told = 0;
    for (const item of flow.findings) {
      const long = item.broken || told < 2;
      const cost = long && (item.detail || item.pictures.length) ? 2 : 1;
      if (used + cost > room) break;
      lines.push(`  ${item.broken ? '✖' : '·'} ${stepsOf(item).toLowerCase()}: ${item.title}`);
      if (cost > 1) lines.push(`    ${quote(item.detail, 190).slice(1, -1)}${item.pictures.length ? ` ${item.pictures.at(-1)}` : ''}`);
      used += cost;
      told += 1;
    }
    if (told < flow.findings.length) lines.push(`  and ${flow.findings.length - told} more in flows.md`);
    if (!flow.findings.length) lines.push('  nothing broke and nothing stood out');
    for (const [name, words] of [['keyboard', 'keyboard'], ['back', 'Back']]) if (flow[name]?.stopped) lines.push(`  (${words}: ${flow[name].stopped.step ? `only up to step ${flow[name].stopped.step}` : 'no result'}. ${quote(flow[name].stopped.why, 170).slice(1, -1)})`);
  }
  const writes = Object.entries(sent);
  lines.push('', `${writes.length ? `Really sent: ${writes.map(([what, n]) => `${what} ×${n}`).join(', ')}.` : 'Nothing was written to the server.'}${Object.keys(others).length ? ` To other addresses, not tried when it goes wrong (--api names them): ${Object.keys(others).join(', ')}.` : ''}`);
  lines.push(`Hypotheses: open the picture before one becomes a finding. → ${files.map((file) => path.relative(process.cwd(), path.join(out, file)) || file).join(', ')}`);
  console.log(lines.join('\n'));
}

// ------------------------------------------------------------------------------------------------ a test that stays

const MARK = '// Written by flow-walk.mjs';
const js = (text) => (String(text).includes('{n}') ? `\`${String(text).replace(/[`\\$]/g, '\\$&').replaceAll('{n}', '${n}')}\`` : JSON.stringify(text));

/** The control that was pressed, by its role and name, the way Playwright looks for it. */
function locate(target, words) {
  const has = (name) => same(name).includes(same(words));
  const inside = target.box ? `page.locator(${js(target.box.tag + (target.box.style ? `.${target.box.style}` : ''))}).filter({ hasText: ${js(target.near)} }).last()` : 'page';
  if (target.css) return `page.locator(${js(words)}).first()`;
  if (!target.role || !target.accessible || target.onlyText) return `${inside}.getByText(${js(words)}).filter({ visible: true }).first()`;
  const name = has(target.accessible) ? words : target.accessible;
  const exact = target.twinNames.some((twin) => twin === name) && target.accessible === name;
  const hits = target.twinNames.map((twin, i) => [exact ? twin === name : same(twin).includes(same(name)), i]).filter(([hit]) => hit).map(([, i]) => i);
  const place = target.box ? 0 : Math.max(0, hits.indexOf(target.twin));
  return `${inside}.getByRole(${js(target.role)}, { name: ${js(name)}${exact ? ', exact: true' : ''} })${place ? `.nth(${place})` : '.first()'}`;
}

function writeTests(results, setup) {
  const ready = results.filter(({ walked }) => !walked.broken && !walked.findings.some(({ kind }) => kind === 'sees' || kind === 'seesNot'));
  const field = ({ field: words, value, found, set, kind, secret }, given) => {
    const by = found.choose || found.label ? `page.getByLabel(${js(found.choose ? found.words : found.label)}, { exact: true })` : found.hint ? `page.getByPlaceholder(${js(found.hint)}, { exact: true })` : found.attribute ? `page.locator(${js(`[name="${found.attribute}"]`)})` : found.accessible ? `page.getByRole(${js(found.role)}, { name: ${js(found.accessible)} })` : `page.locator(${js(words)})`;
    if (typeof value === 'boolean') return found.unseen ? `if (await ${by}.first().isChecked() !== ${value}) await page.locator('label').filter({ hasText: ${js(found.words)} }).first().click();` : `await ${by}.first().${value ? 'check' : 'uncheck'}();`;
    if (kind === 'file') return `await ${by}.first().setInputFiles(${js(given)});`;
    if (set === 'list') return `await ${by}.first().selectOption(${js(value)});`;
    if (set === 'own') return `await ${by}.first().click();\n  await page.getByRole('option', { name: ${js(given)} }).first().click();`;
    return `await ${by}.first().fill(${secret ? js(given) : js(given)});`;
  };
  const body = ready.map(({ flow, walked }) => {
    const lines = [];
    const moves = movesOf(flow);
    if (JSON.stringify(flow.steps).includes('{n}')) lines.push('const n = String(Date.now()).slice(-8); // differs in every run');
    if (moves[0].kind !== 'open') lines.push(`await page.goto(${js(flow.start)});`);
    for (const [i, move] of moves.entries()) {
      const { step } = move;
      const own = walked.record[i];
      if (move.first && step.note) lines.push(`// ${step.note}`);
      if (move.kind === 'open') lines.push(`await page.goto(${js(move.to)});`);
      if (move.kind === 'type') move.fields.forEach(([, given], k) => lines.push(field(own.typed[k], given)));
      if (move.kind === 'press') lines.push(`await ${locate({ ...own.target, near: move.in.at(-1) }, move.words)}.click();`);
      if (move.kind === 'key') lines.push(`await page.keyboard.press(${js(move.key)});`);
      if (move.kind === 'back') lines.push('await page.goBack();');
      if (move.kind === 'reload') lines.push('await page.reload();');
      if (move.kind === 'wait' && move.seconds) lines.push(`await page.waitForTimeout(${move.seconds * 1000});`);
      if (move.kind === 'wait' && move.words) for (const words of move.words) lines.push(`await expect(page.getByText(${js(words)}).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });`);
      if (!move.last) continue;
      const places = walked.steps.find(({ n }) => n === step.n)?.sees ?? [];
      step.sees.forEach((words, k) => lines.push(places[k]?.in === 'heading' ? `await expect(page.getByRole('heading', { name: ${js(words)} }).first()).toBeVisible();`
        : places[k]?.in === 'field' ? `await expect(page.getByRole('textbox', { name: ${js(places[k].name)} }).first()).toHaveValue(new RegExp(${js(words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))}, 'i'));`
          : places[k]?.in === 'page' ? `await expect(page.locator('body')).toContainText(${js(words)}, { ignoreCase: true });` : `await expect(page.getByText(${js(words)}).filter({ visible: true }).first()).toBeVisible();`));
      for (const words of step.seesNot) lines.push(`await expect(page.getByText(${js(words)}).filter({ visible: true })).toHaveCount(0);`);
    }
    return [`test(${js(flow.name)}, async ({ page }) => {`, ...lines.map((line) => `  ${line}`), '});'].join('\n');
  });
  const { width, height, touch } = setup.view;
  return {
    left: results.filter((item) => !ready.includes(item)).map(({ flow }) => flow.name),
    text: `${MARK} from steps that worked. Needs @playwright/test 1.51 or newer. It really does what the steps say: run it against a test system.
import { expect, test } from '@playwright/test';

test.use({ viewport: { width: ${width}, height: ${height} }${touch ? ', hasTouch: true, isMobile: true' : ''}${setup.lang ? `, locale: ${js(setup.lang.split(',')[0])}` : ''} });

${body.join('\n\n')}
`,
  };
}

// ------------------------------------------------------------------------------------------------ start

function viewOf(text) {
  const [, width, height] = text.match(/^(\d{3,4})x(\d{3,4})$/) ?? [];
  if (!VIEWS[text] && !width) throw new UserError(`--view takes phone, desktop or a size such as 768x1024, not "${text}".`);
  const view = VIEWS[text] ?? { width: Number(width), height: Number(height), scale: width < 900 ? 2 : 1, touch: width < 900 };
  return { ...view, label: `${VIEWS[text] ? `${text} ` : ''}${view.width} × ${view.height}`, short: VIEWS[text] ? text : `${width}x${height}` };
}

/** Cookies and storage of a profile that is signed in, for the windows of this run. Stops when the site keeps its session somewhere else. */
async function carry(browser, setup, folder) {
  const { origin } = new URL(setup.start);
  const { cookies } = await browser.call('Storage.getCookies');
  const page = await browser.newPage({ width: setup.view.width, height: setup.view.height, mobile: setup.view.touch, lang: setup.lang });
  const signs = () => ({ path: location.pathname, words: document.body.innerText.replace(/\s+/g, ' ').trim().toLowerCase() });
  let there;
  try {
    await page.goto(setup.start);
    there = await page.evaluate(signs);
    const [storage, short] = await page.evaluate(() => [Object.entries(localStorage), sessionStorage.length]);
    setup.profile = { origin, storage, short, cookies: cookies.map(({ size, session, ...cookie }) => ({ ...cookie, ...(session ? { expires: undefined } : {}) })) };
  } finally { await page.close(); }
  const visitor = await newVisitor(browser, setup);
  try {
    await visitor.open(setup.start);
    const here = await visitor.ask(signs);
    const [a, b] = [there, here].map(({ words }) => new Set(words.split(' ')));
    if (there.path !== here.path || [...a].filter((word) => b.has(word)).length < a.size * 0.7) throw new UserError(`The session of ${folder} does not live in the cookies and the local storage of ${origin}, so the fresh windows of this script are not signed in (they came to ${here.path}, the profile to ${there.path}). Let the flow begin with the steps that sign in.`);
  } finally { await visitor.close(); }
}

await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true, allowNegative: true,
      options: {
        example: { type: 'boolean' }, out: { type: 'string', default: 'ux-audit/flows' }, view: { type: 'string', default: 'phone' }, flow: { type: 'string' }, test: { type: 'string' },
        trouble: { type: 'boolean', default: true }, keyboard: { type: 'boolean', default: true }, back: { type: 'boolean', default: true }, api: { type: 'string' },
        cookie: { type: 'string', multiple: true, default: [] }, lang: { type: 'string' }, profile: { type: 'string' }, yes: { type: 'boolean' }, json: { type: 'boolean' }, browser: { type: 'string' }, help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) { throw new UserError(`${error.message.split('\n')[0].replace(/\. To specify.*$/, '')}. \`node flow-walk.mjs --help\` lists the options.`); }
  const { values, positionals } = parsed;
  if (values.example) {
    const flat = (value) => JSON.stringify(value, null, 1).replace(/\n\s*/g, ' ');
    console.log(`{\n  "start": ${flat(EXAMPLE.start)},\n  "flows": [\n${EXAMPLE.flows.map(({ name, steps }) => `    { "name": ${flat(name)},\n      "steps": [\n${steps.map((step) => `        ${flat(step)}`).join(',\n')}\n      ] }`).join(',\n')}\n  ]\n}`);
    return 0;
  }
  if (values.help || !positionals.length) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  if (positionals.length > 1) throw new UserError(`One flow file at a time, not ${positionals.join(' and ')}.`);

  const file = positionals[0];
  const data = readFlows(file);
  const view = viewOf(values.view);
  const flows = data.flows.filter(({ name }) => !values.flow || same(name).includes(same(values.flow)));
  if (!flows.length) throw new UserError(`No flow is called "${values.flow}". There is ${data.flows.map(({ name }) => `"${name}"`).join(', ')}.`);
  const addresses = [...new Set(flows.flatMap((flow) => [flow.start, ...movesOf(flow).filter(({ kind }) => kind === 'open').map(({ to }) => to)]).filter(Boolean))];
  const open = addresses.filter((address) => !looksLikeTest(address));
  if (open.length && !values.yes) throw new UserError(`${new URL(open[0]).host} does not look like a test system (localhost, a private network, a name such as "staging").\nThe steps are really done there, several times: orders are placed, messages are sent. Where that does no harm, run it again with --yes.`);
  if (values.test && fs.existsSync(values.test) && !fs.readFileSync(values.test, 'utf8').startsWith(MARK)) throw new UserError(`${values.test} was not written by this script. Name another file for --test.`);
  if (values.profile && !fs.existsSync(values.profile)) throw new UserError(`No such folder: ${values.profile}. \`node page-audit.mjs <address> --login --profile <folder>\` makes one.`);
  const start = addresses.find((address) => /^http/.test(address));
  if (!start && (values.cookie.length || values.profile)) throw new UserError('Cookies and a profile belong to a website: the flow file has no address that begins with http.');

  const out = path.resolve(values.out);
  const setup = { view, start, out, origins: new Set(addresses.map((address) => new URL(address).origin)), api: values.api, lang: values.lang, cookies: values.cookie, profile: null, endless: new Set(), background: new Set(), sent: new Map(), others: new Map() };
  const tell = (text) => console.error(`… ${text}`);
  tell(`the steps of ${plural(flows.length, 'flow')} are really done on ${[...new Set(addresses.map((address) => new URL(address).host || 'this machine'))].join(' and ')}, several times each`);

  // Without this switch the first text field that is used makes Chrome ask for a spelling dictionary.
  const browser = await launch({ browser: values.browser, profile: values.profile, args: ['--disable-features=Translate,OnDemandSpellcheckInitialization,MediaRouter,DialMediaRouteProvider,OptimizationHints,OptimizationHintsFetching,OptimizationGuideModelDownloading,OptimizationTargetPrediction,CalculateNativeWinOcclusion'] });
  try {
    if (values.profile) await carry(browser, setup, values.profile);
    const results = [];
    for (const flow of flows) {
      flow.folder = `${flow.n}-${slug(flow.name, 'flow')}${view.short === 'phone' ? '' : `-${view.short}`}`;
      const folder = path.join(out, flow.folder);
      fs.mkdirSync(folder, { recursive: true });
      for (const name of fs.readdirSync(folder)) if (/^\d\d-[a-z0-9-]+\.png(\.boxes\.json)?$/i.test(name)) fs.rmSync(path.join(folder, name)); // pictures of the last run
      const result = { flow, ...(await runFlow(browser, setup, flow, values, (text) => tell(`${flow.name}: ${text}`))) };
      results.push({ ...result, kept: kept(flow, view.label, result) });
    }

    const counts = { sent: Object.fromEntries(setup.sent), others: Object.fromEntries(setup.others) };
    const store = path.join(out, 'flows.json');
    let earlier = [];
    try { const old = JSON.parse(fs.readFileSync(store, 'utf8')); if (old.start === (data.start ?? addresses[0])) earlier = old.flows; } catch { /* the first run */ }
    const names = data.flows.map(({ name }) => name);
    const now = results.map((result) => result.kept);
    const all = [...now, ...earlier.filter((flow) => names.includes(flow.name) && !now.some((one) => one.name === flow.name && one.view === flow.view))].sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name));
    const whole = { start: data.start ?? addresses[0], ...counts, flows: all };
    fs.writeFileSync(store, `${JSON.stringify(whole, null, 2)}\n`);
    fs.writeFileSync(path.join(out, 'flows.md'), writeReport(whole));

    for (const name of fs.readdirSync(out)) if (/^flows(-\d+)?\.jpg$/.test(name)) fs.rmSync(path.join(out, name));
    const cells = results.flatMap(({ flow, kept: flowKept }) => flowKept.steps.filter(({ picture }) => picture).flatMap((step) => {
      const here = flowKept.findings.filter((item) => item.step === step.step);
      const met = new Set([step.picture]);
      const more = here.filter((item) => item.broken || item.kind === 'back' || item.kind === 'slow').flatMap((item) => item.pictures.filter((picture) => !met.has(picture) && met.add(picture)).slice(-2).map((picture) => ({ image: path.join(out, picture), badge: `${flow.n}.${step.step} ${item.broken ? '✖' : '·'}`, text: shownIn(picture), note: item.title })));
      return [{ image: path.join(out, step.picture), badge: `${flow.n}.${step.step}`, text: step.did, note: here.find((item) => item.pictures.includes(step.picture))?.title }, ...more];
    }));
    const sheets = await drawSheets(browser, { folder: out, name: 'flows', title: `${view.label}: ${flows.map(({ n, name }) => `${n} ${name}`).join(' · ')}`, cells, columns: view.width > view.height ? 3 : 6, rows: 3 });

    if (values.test) {
      const { text, left } = writeTests(results, setup);
      if (left.length < results.length) { fs.mkdirSync(path.dirname(path.resolve(values.test)), { recursive: true }); fs.writeFileSync(values.test, text); }
      tell(left.length === results.length ? `${values.test} was not written: no flow works` : `${values.test} is written${left.length ? `, without ${some(left)}, which ${left.length > 1 ? 'do' : 'does'} not work yet` : ''}`);
    }
    if (values.json) console.log(JSON.stringify({ ...whole, flows: now }, null, 2)); else sayResult(now, counts, { files: [...sheets, 'flows.md', 'flows.json'], out });
    return 0;
  } finally {
    await browser.close();
  }
});
