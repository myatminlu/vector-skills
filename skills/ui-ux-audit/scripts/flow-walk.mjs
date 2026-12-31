#!/usr/bin/env node
/**
 * Walks a task through a running website the way a person does: presses the words on the screen, fills in the fields, looks
 * where that leads. Then the same again with everything going wrong: pressed twice, a slow answer, a lost answer, a server
 * that refuses, no connection, the keyboard alone, the Back button. And every page that a press led to is held against the
 * same page opened by its address: is it another one, is its menu missing?
 *
 * IT REALLY DOES WHAT THE STEPS SAY, SEVERAL TIMES. A flow that reserves a ladder reserves up to six of them, and what it
 * sends on the way there, a sign-in or an earlier form, goes out about a dozen times. It belongs on a test system with test data,
 * never on a shop that is open. When the address is not localhost, a private network or a name like "staging", it stops and
 * asks for --yes.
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
 *          --no-trouble · --no-keyboard · --no-back      leave out what goes wrong, the keyboard, Back and the addresses
 *          --api <text>       tries what is sent to addresses with this text too. Another port of the site and a sister of its
 *                             name (api.shop.example beside www.shop.example) belong to it without that
 *          --cookie <name=value> (may be repeated) · --lang <code> · --profile <dir> a browser profile that is signed in
 *                             (page-audit.mjs --login makes one) · --yes · --json · --browser <path>
 *
 * Writes <out>/flows.md, flows.json, flows.jpg to look at (flows-1.jpg, flows-2.jpg … when there are many pictures) and a
 * folder of pictures for every flow; <picture>.boxes.json says where every text and control stands, so that report.mjs can
 * mark a place by its words.
 *
 * EVERY LINE IS A HYPOTHESIS. Open the picture before it becomes a finding. The refusals are made in the browser: the script
 * sees what the page does with them, not what your server says when it really refuses. It cannot see whether the words make
 * sense, what a WebSocket sends, what a plain link changes, or what stands in a frame. What a page saves by itself while
 * people type is not tried when it goes wrong. A quiet run does not prove that people manage it.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { cookiesFor, launch, resultPath, runMain, sleep, UserError } from './lib/browser.mjs';
import { compareWrites, difference, EXAMPLE, isId, isOwn, looksLikeTest, newVisitor, pathOf, readFlows, sameWrite, Stop } from './lib/flow.mjs';
import { keepPlaces } from './lib/measure.mjs';
import { drawSheets } from './lib/sheet.mjs';

const VIEWS = { phone: { width: 390, height: 844, scale: 2, touch: true }, desktop: { width: 1280, height: 800, scale: 1, touch: false } };
/**
 * Seconds of the keystroke-level model (Card, Moran and Newell): 1.35 to decide, 1.1 to point and 0.1 to press, 0.28 for a
 * key. On a phone people type about 36 words a minute, which is 0.33 for a character. A scroll is counted like a press.
 */
const TIME = { decide: 1.35, press: 1.2, key: 0.28, touchKey: 0.33 };
const WAITING = 1500; // ms after which a page must have shown that something was pressed
/** Words of a refusal. They only help to tell a message from other new words. */
const FAILURE = /\b(errors?|fail(ed|ure|s)?|invalid|incorrect|wrong|unable|can ?not|can['’]t|could ?n[o'’]t|did ?n[o'’]t|was ?n[o'’]t|sorry|try again|try later|expired|denied|offline|problem|required|missing|no (internet|network|connection)|already (taken|used|in use|exists|registered|reserved|booked)|too (short|long|many)|not (yet |been )*(found|valid|possible|allowed|available|saved|sent|stored|reserved|booked|paid|changed))\b|မအောင်မြင်|မှားယွင်း|မှားနေ|မမှန်|ကြိုးစား|ထပ်စမ်း|မရပါ|မရသေး|မရနိုင်|မတွေ့|လိုအပ်|ပြဿနာ|ပြတ်တောက်/i;
/** Words that a program says to a program. */
const FOR_MACHINES = [
  /\b(failed to fetch|fetch failed|networkerror|network request failed|load failed|internal server error|axioserror|(type|reference|syntax)error|traceback|stack trace)\b/i,
  /\b(status|error|http)( code)?\W{0,3}[45]\d\d\b|^\W*[45]\d\d\W*($|error|internal|bad |not found|server|service)/i,
  /^\W*(network error|bad request|unauthori[sz]ed|forbidden|unprocessable (entity|content)|conflict|service unavailable|bad gateway|gateway time-?out)\W*$/i,
  /unexpected (token|end of)|in JSON at|not valid JSON|cannot read propert|is not a function|\bis (null|not defined)\b|\bundefined\b|\[object |\bNaN\b/,
  /\bE[A-Z]{4,}(REFUSED|RESET|FOUND|OUT)\b|\b(E|ERR|ERROR)_[A-Z_]{3,}|\b[A-Z]+_[A-Z_]*(ERROR|FAILED|FAILURE|INVALID|EXCEPTION|VIOLATION|REQUIRED|EXISTS|FOUND|DENIED|TIMEOUT|UNAUTHORIZED|FORBIDDEN)\b/,
  /SQLSTATE|SQL syntax|duplicate (key|entry)|(foreign key|unique) constraint|\b\w+(Exception|Error)\b\s*:/,
];
const forMachines = (text) => FOR_MACHINES.some((words) => words.test(text));

const slug = (text, spare) => text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-$/, '') || spare;
const quote = (text, most = 60) => `"${text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text}"`;
const some = (words, most = 3) => `${words.slice(0, most).map((word) => quote(word)).join(', ')}${words.length > most ? ` and ${words.length - most} more` : ''}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const two = (n) => String(n).padStart(2, '0');
const capital = (text) => `${text[0].toUpperCase()}${text.slice(1)}`;

// ------------------------------------------------------------------------------------------------ two looks at a page

/** A line that says that something is wrong: it is dressed as an error, or it is announced and speaks of one. */
const complains = (line) => !line.control && (line.error || (line.alert && (FAILURE.test(line.text) || forMachines(line.text))));
const same = (text) => text.toLowerCase();
const wordsOf = (look) => new Set(look.lines.map(({ text }) => same(text)));
/** How often each line stands there. With `plain` every number counts as the same. */
const countsOf = (look, plain) => { const counts = new Map(); for (const { text } of look.lines) { const line = plain ? same(text).replace(/\d+/g, '0') : same(text); counts.set(line, (counts.get(line) ?? 0) + 1); } return counts; };
/** Boxes that are ticked and buttons that stay pressed say something too. */
const statesOf = (look) => [...look.fields.filter((field) => field.choice && field.on && field.shown).map(({ name }) => name), ...look.chosen];
const without = (list, others) => { const known = new Set(others); return list.filter((item) => !known.has(item)); };
/** Every text once, with all that is known of it: the same words may stand in the page and be announced in another place. */
const once = (lines) => {
  const met = new Map();
  for (const line of lines) {
    const had = met.get(same(line.text));
    if (!had) { met.set(same(line.text), { ...line }); continue; }
    for (const mark of ['alert', 'error', 'seen']) had[mark] ||= line[mark];
    for (const mark of ['control', 'frame']) had[mark] &&= line[mark];
  }
  return [...met.values()];
};
/** Lines that stand in `after` and not in `before`. */
const fresh = (before, after) => { const known = wordsOf(before); return once(after.lines.filter(({ text }) => !known.has(same(text)))); };
/** Lines that stand in `after` more often than in `before`: one more row of a list says "Paid". */
const grown = (before, after) => { const [had, has] = [countsOf(before), countsOf(after)]; return once(after.lines.filter(({ text }) => has.get(same(text)) > (had.get(same(text)) ?? 0))); };
const placeOf = (url) => { try { return new URL(url).pathname; } catch { return url; } };
/** Nothing that a person could read or see chosen is different. */
const sameSight = (a, b) => a.url === b.url && a.dialog === b.dialog && Math.abs(a.y - b.y) < 4 && a.lines.length === b.lines.length && !fresh(a, b).length && !fresh(b, a).length && !without(statesOf(a), statesOf(b)).length && !without(statesOf(b), statesOf(a)).length;

/** The control that was pressed and a little around it: its ring and its shade say nothing about what follows. */
const aroundOf = (look) => look.pressed && [look.pressed.box[0] - 6, look.pressed.box[1] - 6, look.pressed.box[2] + 12, look.pressed.box[3] + 12];

/** What a person had typed or chosen and no longer finds. A password that is asked for again is good manners. */
function lostFields(before, after) {
  const now = new Map(after.fields.map((field) => [field.key, field]));
  return before.fields.filter((field) => field.kind !== 'password' && (field.choice ? field.on : field.value)).filter((field) => { const other = now.get(field.key); return other && (field.choice ? !other.on : !other.value); });
}
/** "Name" and "Phone" are empty, "Ladders" is no longer chosen */
const saysLost = (fields) => {
  const [typed, chosen] = [false, true].map((choice) => [...new Set(fields.filter((field) => !!field.choice === choice).map(({ name }) => name))]);
  return [typed.length ? `${some(typed)} ${typed.length > 1 ? 'are' : 'is'} empty` : '', chosen.length ? `${some(chosen)} ${chosen.length > 1 ? 'are' : 'is'} no longer chosen` : ''].filter(Boolean).join(', ');
};

/** The lines that make two looks different, or null when they are few: a clock, a counter, one more message. */
function otherLines(left, now) {
  const [was, is] = [countsOf(left, true), countsOf(now, true)];
  const [gone, come] = [[...was.keys()].filter((line) => !is.has(line)), [...is.keys()].filter((line) => !was.has(line))];
  if (is.size < 3 && was.size > 5) return 'it is almost empty';
  if (!((gone.length > 1 && gone.length > was.size * 0.15) || (come.length > 1 && come.length > is.size * 0.15))) return null;
  const words = (keys, look) => once(look.lines.filter(({ text }) => keys.includes(same(text).replace(/\d+/g, '0')))).map(({ text }) => text);
  return [gone.length ? `${plural(gone.length, 'line')} gone (${some(words(gone, left), 2)})` : '', come.length ? `${plural(come.length, 'other line')} there (${some(words(come, now), 2)})` : ''].filter(Boolean).join(', ');
}

const ASKS_FIRST = 'the browser asks whether the form shall be sent again, in the place of the page. The page was the answer to a form: let the server answer a form with a redirect (303) to a page of its own';

/**
 * How a page differs from the page that was left: words for each thing that is not as it was, or an empty list. Words
 * that went `on` to the next address are used up: a search field may be empty again.
 */
function changedSince(left, now, on = '') {
  const taken = same(pathOf(on).replaceAll('+', ' '));
  if (/^chrome-error:/.test(now.url)) return [ASKS_FIRST];
  if (placeOf(left.url) !== placeOf(now.url)) return [`it leads to ${now.url === 'about:blank' ? 'an empty window' : pathOf(now.url)}, not to ${pathOf(left.url)}`];
  const out = [];
  const lost = lostFields(left, now).filter((field) => field.choice || !taken.includes(same(field.value)));
  const other = left.fields.filter((field) => !field.choice && field.value && field.kind !== 'password').map((field) => [field, now.fields.find(({ key }) => key === field.key)]).filter(([field, there]) => there?.value && there.value !== field.value);
  const unchosen = without(without(left.chosen, now.chosen), lost.map(({ name }) => name));
  if (lost.length) out.push(saysLost(lost));
  if (other.length) out.push(other.slice(0, 2).map(([field, there]) => `${quote(field.name)} says ${quote(there.value, 30)} and no longer ${quote(field.value, 30)}`).join(', '));
  if (unchosen.length) out.push(`${some(unchosen)} ${unchosen.length > 1 ? 'are' : 'is'} no longer chosen`);
  const lines = otherLines(left, now);
  if (lines) out.push(lines);
  // Less than one window is no way: a step of a form may begin at its top again.
  if (left.y > left.height && Math.abs(left.y - now.y) > left.height / 2) out.push(`people were ${left.y} px down the page and are now at ${now.y ? `${now.y} px` : 'the top'}`);
  return out;
}

// ------------------------------------------------------------------------------------------------ the first walk

/** The moves of all steps in one row. A replay goes along it up to the one that is looked at. */
const movesOf = (flow) => flow.steps.flatMap((step) => step.moves.map((move, i) => ({ ...move, step, first: i === 0, last: i === step.moves.length - 1 })));
const byHand = ({ kind }) => ['press', 'type', 'key'].includes(kind);
/** The same moves for a later walk, each with the control that the first walk found. */
const movesAgain = (flow, record) => movesOf(flow).map((move, i) => ({ ...move, was: record[i]?.target }));

/** The control of a move. A later walk may find it only in a box that is no larger than the first time: a larger one holds other rows too. */
async function findAgain(visitor, move) {
  const target = await visitor.find(move.words, move.in);
  if (move.was?.depth > target.depth) throw new Stop('missing', `${some(move.in)} has no ${quote(move.words)} any more`);
  return target;
}

/** Does one move. `press` may take over the moment of pressing (a control, a box to tick, a key): it gets the control and what presses it. `settle` is the rest after typing. */
async function make(visitor, move, press, settle = 0) {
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
    await act(async () => {}, { quiet: Math.max(visitor.pace, settle) }); // suggestions, a price that is worked out again, a draft that is saved
  }
  if (move.kind === 'press') {
    const target = await findAgain(visitor, move);
    target.spot = await visitor.spot(target);
    met.target = target;
    cost.presses += 1;
    if (target.spot.scrolled) cost.scrolls += 1;
    await (press ?? ((_, go) => act(go)))(target, () => visitor.press(target.spot));
  }
  if (move.kind === 'key') { cost.keys += 1; await (press ?? ((_, go) => act(go)))({ name: `the key ${move.key}`, key: true }, () => page.press(move.key)); }
  if (move.kind === 'back' || move.kind === 'reload') { cost.presses += 1; met.asksFirst = !await visitor.turn(move.kind); }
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
    await visitor.pause(200);
  }
}

/** No word is new. Does the picture tell something, or does something come after a while? The ring of the focus is no answer, but a box that is dressed anew is. */
async function staysQuiet(visitor, own, scale) {
  const skip = [own.after.pressed?.changed ? null : aroundOf(own.after), own.before.focus?.box].filter(Boolean);
  for (let i = 0; i < 6; i += 1) {
    if (difference(own.picture, await visitor.picture(), scale, skip) >= 12) return false;
    await visitor.pause(500);
    const look = await visitor.look();
    if (!sameSight(own.before, look)) { own.after = look; return false; }
  }
  return true;
}

const sentenceFor = (step, typed, moves) => {
  const parts = [];
  const done = [...typed];
  for (const move of moves) {
    if (move.kind === 'open') parts.push(`opens ${pathOf(move.to)}`);
    if (move.kind === 'type') for (const [words, given] of move.fields) { const { field, value, set } = done.shift() ?? { field: words, value: typeof given === 'boolean' ? given : String(given) }; parts.push(value === true ? `ticks ${quote(field)}` : value === false ? `unticks ${quote(field)}` : set ? `chooses ${set === 'file' ? 'the file ' : ''}${quote(value, 40)} for ${quote(field)}` : `types ${quote(value, 40)} into ${quote(field)}`); }
    if (move.kind === 'press') parts.push(`presses ${quote(move.words)}${move.in.length ? ` in ${some(move.in)}` : ''}`);
    if (move.kind === 'key') parts.push(`presses the key ${move.key}`);
    if (move.kind === 'back') parts.push('goes back');
    if (move.kind === 'reload') parts.push('reloads the page');
    if (move.kind === 'wait') parts.push(move.seconds ? `waits ${move.seconds} s` : move.words ? `waits for ${some(move.words)}` : step.note ? '' : 'looks');
  }
  return [parts.filter(Boolean).join(', '), step.note ? `(outside: ${step.note})` : ''].filter(Boolean).join(' ');
};

/** The picture of the window with the places in it. Returns its path from the output folder. */
async function keep(visitor, setup, folder, name) {
  const file = path.join(setup.out, folder, `${name}.png`);
  await visitor.picture(file);
  await keepPlaces(visitor.page, file).catch(() => {}); // a page of the browser itself has none
  return `${folder}/${name}.png`;
}

/** What can be found, and how bad it is. The first group breaks the task or tells people something untrue. */
const KINDS = {
  stops: 100, claim: 95, records: 90, forgotten: 88, lost: 85, silent: 80, stuck: 78, sees: 75, seesNot: 74, refused: 72, keyboard: 71,
  twice: 64, frame: 63, slow: 60, address: 59, back: 58, resend: 57, nothing: 56, unsaid: 55, message: 52, late: 51, answer: 50, script: 48, 'message-outside': 47, machine: 46, outside: 45, cut: 43, half: 40, way: 39, focus: 30,
};
const BROKEN = 70;

/**
 * The flow from its first step to its last, for real. When a press sends something that writes, the request is held back
 * before it leaves, and `onWrite(i, record)` may try the same press elsewhere while the server knows nothing of it yet.
 * `back` looks at the last page once more by its address and presses Back at the very end, when the last step has sent
 * something. The pages before it are looked at in a round of their own.
 */
async function walk(browser, setup, flow, { onWrite, back } = {}) {
  const visitor = await newVisitor(browser, setup, { first: true });
  const moves = movesOf(flow);
  const result = { steps: [], record: [], findings: [], broken: null, gaveUp: false, total: { steps: 0, presses: 0, fields: 0, characters: 0, scrolls: 0, keys: 0, waits: 0 } };
  const { record, findings, total } = result;
  const memory = { typed: new Map(), stored: new Map(), left: new Map(), resent: new Set() };
  const say = (kind, step, title, detail = '', pictures = []) => findings.push({ kind, step: step.n, title, detail, pictures });
  /** What a step makes the browser do beside the page: its own questions, a file, another program, a second window. */
  const besides = ({ from, at }, now) => ({
    asked: visitor.page.dialogs.slice(at.dialogs),
    besides: [...visitor.files.slice(at.files).map((name) => `a file comes: ${quote(name)}`), ...now.programs.slice(from.born === now.born ? from.programs.length : 0).map((url) => `opens ${quote(url)}`), ...visitor.windows.slice(at.windows).map(() => 'in a second window')],
  });
  const met = () => ({ requests: visitor.requests.length, writes: visitor.writes.length, problems: visitor.page.problems.length, dialogs: visitor.page.dialogs.length, files: visitor.files.length, windows: visitor.windows.length });
  try {
    if (moves[0].kind !== 'open') await visitor.open(flow.start);
    let look = await visitor.look();
    let entry = null;
    for (const [i, move] of moves.entries()) {
      const { step } = move;
      if (move.first) {
        entry = { n: step.n, typed: [], pressed: [], asked: [], besides: [], sent: [], failed: [], errors: [], new: [], from: look, at: met() };
        result.steps.push(entry);
        if (move.outside || (move.kind === 'wait')) total.waits += 1; else total.steps += 1;
      }
      const at = met();
      const own = { move, before: look, after: null, writes: [], target: null, typed: [] };
      record.push(own);
      const press = async (target, go) => {
        own.before = await visitor.look();
        own.picture = await visitor.picture();
        own.target = target;
        if (onWrite) await visitor.setMode('hold');
        if (await visitor.act(go) === 'held') {
          own.writes = visitor.writes.slice(at.writes);
          if (!own.writes.some(({ form }) => form)) own.during = await visitor.look();
          await onWrite(i, record);
          await visitor.setMode('go');
          await visitor.act(() => visitor.release());
        }
        await visitor.setMode('go');
      };
      try {
        const done = await make(visitor, move, press, 700);
        own.target = done.target;
        own.typed = done.typed;
        own.asksFirst = done.asksFirst;
        entry.typed.push(...done.typed);
        if (done.target) entry.pressed.push(done.target);
        for (const key of ['presses', 'fields', 'characters', 'scrolls', 'keys']) total[key] += done.cost[key];
      } catch (error) {
        if (!(error instanceof Stop)) throw error;
        own.after = await visitor.look();
        result.broken = { n: step.n, i, kind: error.kind, text: error.message, exits: error.exits };
      }
      if (result.broken) break;
      own.writes = visitor.writes.slice(at.writes);
      if (own.writes.some((write) => write.lost)) result.gaveUp = true;
      own.after = await rest(visitor, own.before);
      own.still = visitor.requests.length === at.requests && own.before.url === own.after.url; // a replay need not wait here
      judgeMove({ visitor, own, at, step, memory, say });
      if (own.quiet) {
        const name = quote(nameIn(own));
        if (own.writes.some((write) => write.status < 400)) { if (await staysQuiet(visitor, own, setup.view.scale)) say('unsaid', step, `${name} was sent, and nothing on the screen says so`, 'No new word, no other address, the picture is the same.'); }
        else if (visitor.requests.length === at.requests && await staysQuiet(visitor, own, setup.view.scale)) say('nothing', step, `nothing happens after ${name}`, `No new word, no other address, no request, the picture is the same.${own.target?.onlyText ? ' The words belong to a text, not to a control.' : ''}`);
      }
      look = own.after;
      if (!move.last) continue;

      // What must stand there now, and what must not. Words may come a little later than the page.
      const missing = step.sees.length ? await visitor.words(step.sees) : { open: [], places: [] };
      // A short message had its time while the answer was held back.
      missing.open = missing.open.filter((words) => !record.some(({ move: { step: at }, during }) => at === step && during?.lines.some(({ text }) => same(text).includes(same(words)))));
      const wrong = step.seesNot.length ? (await visitor.words(step.seesNot, { gone: true, patience: 1500 })).open : [];
      if (step.sees.length || step.seesNot.length) { look = await visitor.look(); own.after = look; }
      entry.did = sentenceFor(step, entry.typed, step.moves);
      entry.sees = missing.places;
      const since = record.findLast((one) => one.move.step === step && one.move.kind !== 'wait') ?? own;
      Object.assign(entry, { address: pathOf(look.url), heading: look.heading, title: look.title, scroll: look.y, new: newsOf(since.before, look), ...besides(entry, look) });
      entry.sent = visitor.writes.slice(entry.at.writes).map(({ method, path: to, status, ms, failed, cancelled }) => ({ method, path: to, status, ms, ...(failed ? { failed } : {}), ...(cancelled ? { cancelled } : {}) }));
      entry.failed = visitor.requests.slice(entry.at.requests).filter((item) => item.failed || item.status >= 400).map((item) => ({ method: item.method, address: pathOf(item.url), status: item.status, ...(item.failed ? { failed: item.failed } : {}) }));
      entry.errors = visitor.page.problems.slice(entry.at.problems).filter(({ kind }) => kind === 'exception').map(({ text }) => text);
      entry.picture = await keep(visitor, setup, flow.folder, `${two(step.n)}-${nameFor(step)}`);
      const pictures = [entry.picture];
      const alarm = look.lines.find(complains);
      if (missing.open.length) say('sees', step, `${some(missing.open)} should stand there and ${missing.open.length > 1 ? 'do' : 'does'} not`, `The page is ${look.heading ? `${quote(look.heading)}, ` : ''}${pathOf(look.url)}${alarm ? `. It says ${quote(alarm.text, 120)}` : ''}.`, pictures);
      if (wrong.length) say('seesNot', step, `${some(wrong)} ${wrong.length > 1 ? 'stand' : 'stands'} there and should not`, '', pictures);
      // On a page that has just opened much lies further down. An answer to a press belongs where people look.
      const below = look.born === entry.from.born && placeOf(look.url) === placeOf(entry.from.url) ? step.sees.filter((_, k) => missing.places?.[k] && !missing.places[k].seen) : [];
      if (below.length) say('outside', step, `${some(below)} ${below.length > 1 ? 'stand' : 'stands'} outside the window`, `The page answers ${missing.places[step.sees.indexOf(below[0])].top < 0 ? 'above' : 'below'} what people see at that moment.`, pictures);
      judgeAnswers({ visitor, look, entry, step, setup, say, pictures, expected: step.sees.length > 0 && !missing.open.length });
      for (const text of new Set(entry.errors)) say('script', step, `script error: ${text.slice(0, 160)}`, 'Does something that people see fail because of it?', pictures);
    }
    if (result.broken) {
      const { step } = moves[result.broken.i];
      entry.did = sentenceFor(step, entry.typed, step.moves);
      look = await visitor.look();
      Object.assign(entry, { broken: true, address: pathOf(look.url), heading: look.heading, title: look.title, scroll: look.y, new: newsOf(entry.from, look) });
      entry.picture = await keep(visitor, setup, flow.folder, `${two(step.n)}-${nameFor(step)}`);
      // The words that were missing one step earlier are the same trouble: said once, where it began.
      const earlier = findings.findLast(({ kind, step: n }) => kind === 'sees' && n >= step.n - 1);
      const says = look.lines.find((line) => complains(line) && line.seen);
      const why = `${result.broken.text}.${says ? ` The page says ${quote(says.text, 120)}.` : ''}`;
      if (earlier) Object.assign(earlier, { kind: 'stops', detail: `${earlier.detail} The flow ends here: ${why}`, pictures: [...new Set([...earlier.pictures, entry.picture])] });
      else say('stops', step, result.broken.kind === 'missing' ? `the flow cannot go on, ${why.replace(/\. There is .*$/s, '')}` : `the flow cannot go on, ${why.replace(/\.$/, '')}`, result.broken.kind === 'missing' ? (why.match(/There is .*$/s)?.[0] ?? '') : result.broken.kind === 'covered' ? (result.broken.exits.length ? `On that ${result.broken.exits.length > 1 ? 'are' : 'is'} ${some(result.broken.exits)}. If people are meant to press there first, give the flow a step for it.` : 'Nothing on that can be pressed.') : '', [entry.picture]);
    }
    const final = record.at(-1);
    if (back && !result.broken && final.writes.length && final.picture && movesOn(final)) {
      const { step } = final.move;
      if (hasAddress(final)) {
        const { findings: found, ...page } = await byAddress({ visitor, setup, flow, own: final, step, name: `${two(step.n)}-${nameFor(step)}` });
        result.opened = page;
        findings.push(...found);
      }
      await visitor.turn('back');
      const now = await visitor.look();
      result.then = {
        step: step.n, address: now.url === 'about:blank' ? null : /^chrome-error:/.test(now.url) ? 'form' : pathOf(now.url), heading: now.heading, name: nameIn(final), kept: filledIn(final.before) && !lostFields(final.before, now).length && now.fields.length > 0,
        again: now.lines.some((line) => line.control && same(line.text) === same(nameIn(final))), picture: await keep(visitor, setup, flow.folder, `${two(step.n)}-${nameFor(step)}-then-back`),
      };
    }
    result.worker = await visitor.ask(async () => (await navigator.serviceWorker?.getRegistrations?.().catch(() => []))?.length > 0).catch(() => false);
    result.seconds = Math.round(total.steps * TIME.decide + (total.presses + total.scrolls) * TIME.press + total.keys * TIME.key + total.characters * (setup.view.touch ? TIME.touchKey : TIME.key));
    return result;
  } finally {
    await visitor.close();
  }
}

/** What was pressed, in words. */
const nameIn = (own) => own.target?.name ?? own.typed[0]?.field ?? own.move.words ?? `the key ${own.move.key}`;
const nameFor = (step) => { const press = step.moves.findLast((move) => move.kind === 'press') ?? step.moves.at(-1); return slug(press.words && typeof press.words === 'string' ? press.words : press.kind === 'open' ? pathOf(press.to) : press.kind === 'type' ? press.fields.at(-1)[0] : press.key ?? press.kind, press.kind); };
/** The new words, those first that tell something: a message, then the text of the page, then its menu and its buttons. */
const newsOf = (before, after) => fresh(before, after).map((line) => ({ ...line, weight: (complains(line) || line.alert ? 0 : 2) + (line.frame ? 2 : 0) + (line.control ? 1 : 0) })).sort((a, b) => a.weight - b.weight).map(({ text }) => text);

/** What one move of the first walk shows: a message, something typed that is gone. Notes in own.quiet when no word tells anything. */
function judgeMove({ visitor, own, at, step, memory: { typed, stored, left, resent }, say }) {
  const { move, before, after, writes, target } = own;
  const news = fresh(before, after);
  const alarm = news.filter(complains);
  const elsewhere = placeOf(before.url) !== placeOf(after.url);
  if (before.url !== after.url) left.set(pathOf(before.url), before);

  if (byHand(move) && !elsewhere) {
    const old = new Map(before.fields.map((field) => [field.key, field]));
    for (const field of after.fields) if (field.kind !== 'password' && (field.choice ? field.on && !old.get(field.key)?.on : move.kind === 'type' && field.value && field.value !== old.get(field.key)?.value)) typed.set(field.key, { ...field, place: placeOf(after.url) });
  }
  for (const item of own.typed) if (item.cut) say('cut', step, `the field ${quote(item.field)} ${item.cut}`, `Typed was ${quote(item.value)}.`);

  // Many a server sends the form back with 200 and a sentence in red.
  const failed = writes.length > 0 && (alarm.length > 0 || writes.some((write) => write.failed || write.status >= 400));
  // What was sent with success belongs to the server from now on. A switch that sends by itself and a PUT are settings: they must still be there later.
  if (writes.some((write) => write.status && write.status < 400) && !failed) for (const [key, item] of typed) if (item.place === placeOf(before.url)) { stored.set(key, { ...item, setting: (item.choice && move.kind !== 'key' && (move.tick || (!!target && same(target.name) === same(item.name)))) || writes.some(({ method }) => /^(PUT|PATCH)$/.test(method)) }); typed.delete(key); }
  // The page after a form is the answer itself, and the form is done: a page that shows its form again is only one more try.
  const answered = writes.findLast((write) => write.form && write.status === 200);
  const formStays = before.fields.some(({ key, value }) => value && after.fields.some((field) => field.key === key));
  if (own.asksFirst || (answered && !failed && !formStays && before.heading !== after.heading)) {
    if (!resent.has(after.url)) say('resend', step, own.asksFirst ? 'on a reload the browser asks whether the form shall be sent again' : 'a reload of this page sends the form again', 'This page is the answer to a form, and the browser asks about it in words that few people understand. Who says yes sends everything a second time. Let the server answer the form with a redirect (303) to a page of its own.');
    resent.add(after.url);
    if (own.asksFirst) return;
  }
  const empty = (list) => {
    const gone = [...list].filter(([key, item]) => item.place === placeOf(after.url) && after.fields.some((field) => field.key === key && (field.choice ? !field.on : !field.value)));
    for (const [key] of gone) list.delete(key);
    return gone.map(([, item]) => item);
  };
  if (failed) {
    const gone = empty(typed);
    if (gone.length) say('lost', step, `${saysLost(gone)} after the refusal`, 'People have to do it all again.');
  } else if (elsewhere && ['press', 'key'].includes(move.kind) && target?.role !== 'link') { // a link to an empty form is what people asked for
    const gone = empty(typed);
    if (gone.length) say('lost', step, `${saysLost(gone)} when people are led back to ${placeOf(after.url)}`, 'They were led away before they could send it, and have to do it all again.');
  }
  if (move.kind === 'reload') {
    const lost = lostFields(before, after);
    const settings = lost.filter(({ key }) => stored.get(key)?.setting);
    const others = lost.filter((field) => !settings.includes(field));
    if (settings.length) say('forgotten', step, `${saysLost(settings)} after the reload, although the server had taken it`, 'The page showed it as saved. Look at what was sent, and at what the page asks for when it opens.');
    const switches = others.filter(({ key, choice }) => choice && typed.has(key));
    if (switches.length) say('back', step, `${saysLost(switches)} after the reload`, 'Choosing it sent nothing to the server. Does the page tell people what saves it?');
    const texts = others.filter((field) => !switches.includes(field));
    if (texts.length) say('back', step, `${saysLost(texts)} after the reload`, texts.some(({ key }) => stored.has(key)) ? 'It had been sent. That is right for a message and wrong for a setting.' : 'The page keeps no draft of what people typed.');
    const lines = otherLines(before, after);
    if (lines) say('back', step, 'after the reload the page is not the same', `${capital(lines)}.`);
  }
  if (move.kind === 'back' && left.has(pathOf(after.url))) {
    const changed = changedSince(left.get(pathOf(after.url)), after);
    if (changed.length) say('back', step, `after Back ${pathOf(after.url)} is not as it was left`, `${capital(changed.join('; '))}.`);
  }
  if (!own.picture) return; // nothing was pressed

  if (target?.spot?.half) say('half', step, `${quote(target.name)} lies partly under ${quote(target.spot.half)}`, 'Only a part of it can be pressed.');
  const raw = alarm.find(({ text }) => forMachines(text));
  if (raw) say('machine', step, `the message is written for machines: ${quote(raw.text, 120)}`, 'Say what happened and what to do now, in the words of the product.');
  else if (alarm.length && !step.sees.some((words) => alarm.some((line) => same(line.text).includes(same(words)) || same(words).includes(same(line.text))))) say('message', step, `the page answers with a message: ${quote(alarm[0].text, 120)}`, 'Is it meant to come up here?');
  if (after.invalid.length > before.invalid.length && !elsewhere) { say('message', step, `the browser itself objects: ${quote(after.invalid.at(-1).name)}: ${after.invalid.at(-1).says}`, 'The form was not sent.'); return; }
  own.quiet = sameSight(before, after) && !(after.focus?.field && after.focus.name !== before.focus?.name) && visitor.page.dialogs.length === at.dialogs && visitor.files.length === at.files && visitor.windows.length === at.windows && after.programs.length === before.programs.length;
}

/** Answers of 400 and more, and requests that failed. */
function judgeAnswers({ visitor, look, entry, step, setup, say, pictures, expected }) {
  const list = visitor.requests.slice(entry.at.requests).filter((item) => (item.failed || item.status >= 400) && isOwn(setup, item.url) && !/favicon|apple-touch-icon|\.map$|\.webmanifest$|robots\.txt/.test(item.url));
  const written = new Set(entry.sent.filter((item) => item.failed || item.status >= 400).map((item) => `${item.method} ${item.path.split(' ')[0]}`));
  const asksName = (look) => look.fields.some(({ kind, shown }) => kind === 'password' && shown);
  for (const key of new Set(list.map((item) => `${item.method} ${placeOf(item.url)}`))) {
    const item = list.find((one) => `${one.method} ${placeOf(one.url)}` === key);
    if (expected && written.has(key) && item.status < 500) continue; // a wrong password is meant to be refused
    if (written.has(key) && [401, 403].includes(item.status) && !asksName(entry.from) && asksName(look)) { say('late', step, `people learn only here that they have to sign in (${key} was answered ${item.status})`, 'Say so before they fill anything in, or bring them back to what they had.', pictures); continue; }
    say(written.has(key) ? 'refused' : 'answer', step, `${key} ${item.failed ? `failed (${item.failed.replace('net::', '')})` : `was answered ${item.status}`}`, written.has(key) ? 'What people did was not taken.' : 'Is something missing on the page because of it?', pictures);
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
      if (visitor.requests.some(({ status }) => status === 429)) throw new Stop('elsewhere', 'the server says "too many requests" (429). A flow that begins signed in (--cookie, --profile) asks for less');
      throw new Stop('elsewhere', `it led to ${look.heading ? `${quote(look.heading)}, ` : ''}${pathOf(look.url)} this time, not to ${own.after.heading ? `${quote(own.after.heading)}, ` : ''}${pathOf(own.after.url)}`);
    }
    await sleep(60);
  }
}

const [QUICK, SLOW] = [150, 400]; // ms of rest after every press, in a first and in a second try

/** Another visitor who does the same up to move `end`. What must come is known by now, so this goes faster than the first walk. */
async function replay({ browser, setup, flow, record, quiet = QUICK }, end) {
  const moves = movesAgain(flow, record);
  const visitor = await newVisitor(browser, setup, { quiet });
  let i = 0;
  try {
    if (moves[0].kind !== 'open') await visitor.open(flow.start);
    for (; i < end; i += 1) {
      visitor.pace = record[i].still ? quiet / 4 : quiet;
      const had = visitor.writes.length;
      await make(visitor, moves[i]);
      if (moves[i].kind === 'type') await until(() => visitor.writes.length - had >= record[i].writes.length, 3000); // a draft that is saved while people type
      if (moves[i].kind !== 'type') await arrived(visitor, record[i]);
    }
    visitor.pace = quiet;
    return visitor;
  } catch (error) {
    await visitor.close();
    throw error instanceof Stop ? Object.assign(new Stop('replay', `step ${moves[i].step.n}: ${error.message.replace(/\. There is .*$/s, '')}`), { at: i }) : error;
  }
}

const until = async (test, limit) => { for (const end = Date.now() + limit; Date.now() < end;) { if (test()) return true; await sleep(20); } return test(); };

/** Two quick presses: the second comes a tenth of a second after the first, by the clock of the page. */
async function twoPresses(visitor, go, spot) {
  const had = visitor.told.length;
  visitor.hands = true;
  await visitor.ask((at) => { window.__flow.watch(100, at); }, spot ?? null);
  await go();
  await until(() => visitor.told.length > had, 600);
  await go();
  return visitor.told[had]?.under ?? null;
}

/** Two quick presses while the answer is still out. Nothing is sent: this only counts how many requests would leave. */
async function pressedTwice(context) {
  const { setup, flow, record, i, picture } = context;
  const visitor = await replay(context, i);
  const at = visitor.writes.length;
  let under;
  try {
    await make(visitor, movesAgain(flow, record)[i], async (target, go) => {
      await visitor.setMode('hold');
      under = await twoPresses(visitor, go, target.spot);
      await until(() => visitor.writes.length > at, 2500);
      // On a slow machine the second one leaves late. A page that sends only one costs this wait.
      await until(() => visitor.writes.length > at + 1, 2500);
      await sleep(300);
    });
    const left = visitor.writes.slice(at);
    const shown = left.length > 1 && !left.some(({ form }) => form) && !doubled(left, record[i]) ? await keep(visitor, setup, flow.folder, `${picture}-twice`) : null;
    return { left, under, picture: shown };
  } finally { await visitor.close(); }
}

/**
 * The same for real, to see how the server answers. Both requests are held until the second is there: a server on the same
 * machine would have answered the first by then, and one across the town would not. The browser drops the answer to the
 * first of two forms, so a second window sends that one again.
 */
async function reallyTwice(context) {
  const { setup, flow, record, i, picture } = context;
  const visitor = await replay(context, i);
  const at = visitor.writes.length;
  const out = {};
  try {
    await make(visitor, movesAgain(flow, record)[i], async (target, go) => {
      out.before = await visitor.look();
      await visitor.setMode('hold');
      visitor.hands = true;
      if (context.form) {
        await go();
        await until(() => visitor.held.length, 2500);
        await visitor.setMode('go');
        const [first] = visitor.held;
        if (!first) return;
        if (first.unread) throw new Stop('file', 'a form with a file in it cannot be sent a second time from here');
        const twin = await visitor.twin();
        try {
          [, out.second] = await Promise.all([visitor.act(() => visitor.release()), sleep(150).then(() => twin.send(first))]);
          if (!out.second) throw new Stop('form', 'this form cannot be sent a second time from here');
          out.picture = await keep(twin, setup, flow.folder, `${picture}-twice`);
        } finally { await twin.close(); }
      } else {
        await twoPresses(visitor, go);
        await until(() => visitor.writes.length > at + 1, 1500);
        await visitor.setMode('go');
        await visitor.act(() => visitor.release(150));
      }
    });
    out.after = await rest(visitor, out.before);
    out.writes = [...visitor.writes.slice(at), ...(out.second ? [{ ...visitor.writes[at], ...out.second }] : [])];
    out.picture ??= await keep(visitor, setup, flow.folder, `${picture}-twice`);
    return out;
  } finally { await visitor.close(); }
}

/**
 * The server does it, and its answer is lost on the way back, as in a lift or a tunnel. The page cannot know now what has
 * happened. Then the line is there again and people press once more. This writes, and a good server sees that the second is the same.
 */
async function answerLost(context) {
  const { setup, flow, record, i, picture, own, quiet = QUICK } = context;
  const visitor = await replay(context, i);
  const move = movesAgain(flow, record)[i];
  const at = visitor.writes.length;
  const main = own.writes.findLast((write) => marksOf(write).size) ?? own.writes.at(-1);
  try {
    const out = {};
    let dialogs;
    await make(visitor, move, async (target, go) => {
      out.before = await visitor.look();
      dialogs = visitor.page.dialogs.length;
      await visitor.setMode('lose', main.key);
      await visitor.act(go, { quiet: Math.max(quiet, 300) });
    });
    const cut = visitor.writes.slice(at).find((write) => write.cut);
    if (!cut) return out;
    out.form = cut.form;
    const more = () => visitor.writes.slice(visitor.writes.indexOf(cut) + 1).some(({ key }) => key === cut.key);
    out.after = await rest(visitor, out.before);
    for (let left = 15; !out.form && left > 0 && !more() && !grown(out.before, out.after).some(tellsThem) && visitor.page.dialogs.length === dialogs; left -= 1) {
      await visitor.pause(200);
      out.after = await visitor.look();
    }
    out.dialogs = visitor.page.dialogs.slice(dialogs);
    out.picture = await keep(visitor, setup, flow.folder, `${picture}-lost`);
    // The error page of the browser offers one thing: Reload, and that sends the form once more.
    if (out.form) { await visitor.act(() => visitor.page.call('Page.reload')); out.again = more() ? 'reload' : 'nothing'; } else out.again = more() ? 'alone' : await pressAgain(visitor, move, quiet, visitor.writes.length);
    if (['sent', 'alone', 'reload'].includes(out.again)) {
      await visitor.act(async () => {}, { quiet: Math.max(quiet, 300) });
      out.end = await rest(visitor, out.after);
      out.picture = await keep(visitor, setup, flow.folder, `${picture}-lost-again`);
    }
    out.writes = visitor.writes.slice(at);
    return out;
  } finally { await visitor.close(); }
}

/** The answer does not come. What does the page show after a second and a half, and does it take another press? */
async function answeredLate(context) {
  const { setup, flow, record, i, picture } = context;
  const visitor = await replay(context, i);
  const at = visitor.writes.length;
  try {
    const out = { again: 0 };
    await make(visitor, movesAgain(flow, record)[i], async (target, go) => {
      out.before = await visitor.look();
      const first = await visitor.picture();
      const field = out.before.focus?.box;
      const file = path.join(setup.out, flow.folder, `${picture}-slow.png`);
      const pictureNow = async () => {
        const now = await visitor.picture(file);
        const box = out.during.pressed && !target.key ? out.during.pressed.box : null;
        out.outside = difference(first, now, setup.view.scale, [box && aroundOf(out.during), field].filter(Boolean));
        out.inside = box ? difference(first, now, setup.view.scale, field ? [field] : []) - out.outside : 0;
      };
      const had = visitor.told.length;
      visitor.hands = true;
      await visitor.setMode('hold');
      await visitor.ask((ms) => { window.__flow.watch(ms); window.__flow.watch(2 * ms); }, WAITING);
      await go();
      await until(() => visitor.told.length > had, WAITING + 4000);
      out.during = visitor.told[had] ?? null;
      out.left = visitor.writes.length - at;
      if (!out.left || !out.during) return;
      out.form = visitor.writes[at].form;
      out.picture = `${flow.folder}/${picture}-slow.png`;
      await pictureNow();
      if (!signOf(out)) { // before that is said, as much time again
        await until(() => visitor.told.length > had + 1, WAITING + 4000);
        out.during = visitor.told[had + 1] ?? out.during;
        await pictureNow();
        out.late = true;
      }
      if (!out.form) await keepPlaces(visitor.page, file).catch(() => {}); // a page that is on its way to the next one answers no questions
      const { pressed } = out.during;
      if (pressed?.gone || movesOf(flow)[i].tick) return;
      const box = target.key ? null : pressed?.box;
      const { spot } = target;
      const inside = !box || (spot.x >= box[0] && spot.x <= box[0] + box[2] && spot.y >= box[1] && spot.y <= box[1] + box[3]);
      const sent = visitor.writes.length;
      if (inside) await go(); else await visitor.press({ x: box[0] + box[2] / 2, y: box[1] + box[3] / 2 });
      await sleep(500);
      out.again = visitor.writes.slice(sent).filter((write) => sameWrite(write, visitor.writes[at])).length;
    });
    return out;
  } finally { await visitor.close(); }
}

/** A line that people take for the answer to what they did. */
const tellsThem = (line) => !line.control && (line.error || line.alert || FAILURE.test(line.text));

const filledIn = (look) => look.fields.some((field) => !field.choice && field.value && field.kind !== 'password');

/** The server refuses with a 500, or there is no connection. Nothing is sent, neither now nor when the same is pressed again. */
async function refused(context) {
  const { setup, flow, record, i, picture, kind, quiet = QUICK } = context;
  // What the page says before any answer has come is no answer to the refusal, "Saved" least of all.
  const waiting = record[i].during ? grown(record[i].before, record[i].during).map(({ text }) => text) : [];
  const visitor = await replay(context, i);
  const move = movesAgain(flow, record)[i];
  const at = visitor.writes.length;
  try {
    const out = { waiting };
    let dialogs;
    await make(visitor, move, async (target, go) => {
      out.before = await visitor.look();
      if (kind === 'error' && filledIn(out.before)) out.pictureBefore = await keep(visitor, setup, flow.folder, `${picture}-before`);
      out.stored = await visitor.stored();
      dialogs = visitor.page.dialogs.length;
      await visitor.setMode(kind);
      await visitor.act(go, { quiet: Math.max(quiet, 300) });
    });
    const tries = () => visitor.writes.length - at;
    dialogs = visitor.writes[at]?.dialogs ?? dialogs; // what the browser asked before anything was sent is no answer
    const met = new Map(); // also what stands there only for a moment
    const watch = (look) => { for (const line of fresh(out.before, look)) met.set(same(line.text), line); return look; };
    out.form = visitor.writes[at]?.form ?? false;
    out.after = watch(await rest(visitor, out.before));
    // A message may take its time, and some pages try again by themselves before they give up.
    if (!out.form) for (let left = 15, had = tries(); left > 0; left -= 1) {
      if (tries() > had) { had = tries(); if (had < 6) left = 17; }
      if (had < 2 && (saysOf(out).lines.some(tellsThem) || visitor.page.dialogs.length > dialogs)) break;
      await visitor.pause(200);
      out.after = watch(await visitor.look());
    }
    out.passed = [...met].filter(([text]) => !wordsOf(out.after).has(text)).map(([, line]) => line);
    out.sent = tries();
    out.dialogs = visitor.page.dialogs.slice(dialogs);
    if (!out.sent && kind !== 'offline') return out; // a page may notice by itself that there is no connection, and send nothing
    if (!out.form) out.picture = await keep(visitor, setup, flow.folder, `${picture}-${kind}`);

    const had = visitor.writes.length; // counted here: a page may send it by itself the moment the connection is back
    await visitor.setMode('keep');
    if (out.form) {
      await visitor.turn('back');
      out.back = await visitor.look();
      out.picture = await keep(visitor, setup, flow.folder, `${picture}-${kind}-back`);
      return out;
    }
    const kept = await visitor.stored();
    out.keeps = kept.base || kept.text !== out.stored.text;
    if (!move.tick) out.again = await pressAgain(visitor, move, quiet, had);
    if (wellRefused(out) && !saysOf(out).news.some((line) => !tellsThem(line)) && !without(statesOf(out.after), statesOf(out.before)).length) return out;
    if (await visitor.turn('reload')) {
      out.reloaded = await visitor.look();
      out.pictureReloaded = await keep(visitor, setup, flow.folder, `${picture}-${kind}-reloaded`);
    }
    return out;
  } finally { await visitor.close(); }
}

/** The server is well again, and `had` writes were made until then: does the same press send it once more? Returns 'sent', 'alone' when the page does it by itself, or what is in the way. */
async function pressAgain(visitor, move, quiet, had) {
  const left = (limit) => until(() => visitor.writes.length > had, limit);
  visitor.hands = true;
  if (await left(400)) return 'alone';
  visitor.patience = quiet >= SLOW ? 4000 : 1200;
  for (let tries = 0; tries < 2; tries += 1) {
    try {
      await make(visitor, move, async (target, go) => { visitor.hands = true; await go(); });
      return (await left(2000)) ? 'sent' : 'nothing';
    } catch (error) {
      if (!(error instanceof Stop)) throw error;
      if (visitor.writes.length > had) return 'alone';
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

/** What went wrong with the test itself is a result too: { impossible: why, at: which move }. */
async function attempt(what) {
  try { return await what(); } catch (error) {
    return error instanceof Stop ? { impossible: error.message, at: error.at } : { impossible: `the test itself failed (${error.message.split('\n')[0].replace(/\.$/, '')})` };
  }
}

/**
 * Runs side by side. They share the machine, and where the way there writes they share the server too. So nothing that
 * speaks against the page counts from such a run: what is `doubtful` is done once more, slowly, after all the others.
 */
async function sideBySide(jobs) {
  const results = [];
  const together = async (list, quiet) => {
    const queue = [...list];
    await Promise.all(Array.from({ length: Math.max(3, Math.min(6, os.availableParallelism() + 2)) }, async () => {
      for (let k = queue.shift(); k !== undefined; k = queue.shift()) {
        results[k] = await attempt(() => jobs[k].run(quiet));
      }
    }));
  };
  await together(jobs.keys(), QUICK);
  await together([...jobs.keys()].filter((k) => results[k].impossible || jobs[k].doubtful(results[k])), SLOW);
  return results;
}

/** The four of them for one press. None lets that press reach the server. */
function troubles(context) {
  return [
    { kind: 'twice', run: (quiet) => pressedTwice({ ...context, quiet }), doubtful: ({ left }) => !left.length },
    { kind: 'slow', run: (quiet) => answeredLate({ ...context, quiet }), doubtful: (late) => !late.left || !late.during },
    ...['error', 'offline'].map((kind) => ({ kind, run: (quiet) => refused({ ...context, kind, quiet }), doubtful: (run) => (!run.sent && kind === 'error') || !wellRefused(run) })),
  ];
}

// ------------------------------------------------------------------------------------------------ what that means

/** The numbers by which two records are told apart: every id in the answer, and the address it leads to. */
function marksOf({ answer, location }) {
  const marks = new Map();
  const collect = (value, key, at) => {
    if (value && typeof value === 'object') for (const [name, item] of Object.entries(value)) collect(item, Array.isArray(value) ? key : name, `${at}.${name}`);
    else if (['string', 'number'].includes(typeof value) && value !== '' && isId(key)) marks.set(at, String(value));
  };
  try { collect(JSON.parse(answer), '', ''); } catch { /* no JSON */ }
  if (location) marks.set('location', location.replace(/^https?:\/\/[^/]+/, ''));
  return marks;
}
/** Two pages that came as answers: the first line in which only a number is different, as [one, the other]. A time of day is no such number. */
function numbersOf(one, other) {
  if (![one, other].every((answer) => /<\/?(html|body|p|h\d|div)\b/i.test(answer))) return null;
  const [a, b] = [one, other].map((html) => html.replace(/<(script|style|head|template)\b[\s\S]*?<\/\1>/gi, '').replace(/\d{1,2}[:.]\d\d([:.]\d\d)?/g, '').split(/<[^>]*>|[\r\n]+/).map((line) => line.replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean));
  const at = a.length === b.length ? a.findIndex((line, i) => line !== b[i] && line.replace(/\d+/g, '0') === b[i].replace(/\d+/g, '0')) : -1;
  return at < 0 ? null : [a[at], b[at]];
}
/** Two good answers to the same request: { two: [id, id], at }, { one: id }, { fine: why } when it does no harm, or { said: [line, line] | null } when nobody can tell from here. */
function oneOrTwo([first, second], own) {
  const [a, b] = [first, second].map(marksOf);
  const before = marksOf(own.writes.find(({ key }) => key === first.key) ?? {});
  const [differ] = [...a].filter(([at, value]) => b.has(at) && b.get(at) !== value).sort(([x], [y]) => /id$/i.test(y) - /id$/i.test(x));
  if (differ) return { two: [differ[1], b.get(differ[0])], at: differ[0] };
  const one = [...a].find(([at, value]) => b.get(at) === value && before.has(at) && before.get(at) !== value);
  if (one) return { one: one[1] };
  const typed = own.before.fields.filter((field) => !field.choice && field.value && field.kind !== 'password');
  const setting = own.after.born !== own.before.born && typed.length > 0 && typed.every(({ key, value }) => own.after.fields.find((field) => field.key === key)?.value === value); // the next page shows it in the same fields
  if (setting || /^(PUT|DELETE)$/.test(first.method) || (first.method === 'PATCH' && first.body === second.body)) return { fine: 'the same change twice' };
  if (first.status !== second.status) return { fine: `and the server tells them apart (${first.status}, then ${second.status})` };
  return { said: numbersOf(first.answer, second.answer) };
}
/** Two sessions of one person do no harm. */
const SIGN_IN = /\/(sign-?in|log-?in|sessions?|auth|authenticate|authorize|token|oauth2?)(\/|$)/i;

/** The write that leaves more often than it does with one press, or undefined. */
const doubled = (left, own) => left.find((write) => left.filter((one) => sameWrite(one, write)).length > Math.max(1, own.writes.filter(({ key }) => key === write.key).length));

/** Pressed twice: { cell, fault }. `held` counted what would leave, `real` is what the server made of it. */
function judgeTwice(held, real, own, record) {
  if (held.impossible) return { cell: `not tried: ${held.impossible}` };
  if (!held.left.length) return { cell: 'not tried: this time the press sent nothing' };
  const first = doubled(held.left, own);
  if (!first) {
    const count = (key) => record.filter((one) => one !== own && one.writes.some((write) => write.key === key)).length; // what the page saves by itself comes at other moments too
    const other = held.left.slice(1).find((write) => !held.left.slice(0, held.left.indexOf(write)).some((one) => sameWrite(one, write)) && !count(write.key) && own.writes.filter(({ key }) => key === write.key).length < held.left.filter(({ key }) => key === write.key).length);
    if (!other) return { cell: 'one request' };
    const itself = !!held.under && (held.under.itself || same(held.under.name) === same(nameIn(own)));
    if (itself && held.left.some((write) => write !== other && compareWrites(write, other).record)) return { cell: own.before.pressed?.on === undefined ? `the second press sends ${other.method} ${other.path} with something else in it` : 'the second press switches it back' };
    const place = held.under ? `${itself ? 'the next ' : ''}${quote(held.under.name)}` : 'something else';
    return { cell: `**the second press lands on ${place}** and sends ${other.method} ${other.path}`, fault: { kind: 'twice', title: `a quick second press lands on ${place} and sends ${other.method} ${other.path}`, detail: 'It has come to the place of what was pressed, and many people press twice. Leave the place empty for a moment, or let the row keep its shape.', picture: held.picture } };
  }
  const [request, n] = [`${first.method} ${first.path}`, held.left.filter((write) => sameWrite(write, first)).length];
  const unclear = (cell, detail) => ({ cell, fault: { kind: 'twice', title: `two quick presses send ${request} ${n === 2 ? 'twice' : `${n} times`}`, detail, picture: real?.picture } });
  if (own.writes.some((write) => write.failed || write.status >= 400)) return { cell: `${n} requests, and the server refuses both` };
  if (SIGN_IN.test(first.path)) return { cell: `${n} requests; signing in twice does no harm` };
  if (!real || real.impossible) return unclear(`**${n} requests**; the answers were not seen`, `How the server answers two of them could not be tried: ${real?.impossible ?? 'the flow did not get that far'}.${real?.at === undefined ? '' : ` ${USED_UP}`} See to it that the server refuses the second or takes both for one.`);
  const sent = real.writes.find(({ key }) => key === first.key);
  const answers = real.writes.filter((write) => sameWrite(write, sent));
  if (answers.length < 2) return { cell: 'one request' }; // alone and slowly the page was quick enough
  const good = answers.filter(({ status }) => status && status < 400);
  const bad = answers.filter(({ status }) => !status || status >= 400);
  if (!good.length) return unclear(`**${n} requests**; the server refused both (${bad[0].status ?? 'no answer'})`, `The server refused both this time (${bad[0].status ?? 'no answer'}), so nobody knows what it does with two that come fresh. ${USED_UP}`);
  if (good.length === 1) {
    const cell = `${n} requests, the server took one and refused the other (${bad[0].status ?? 'no answer'})`;
    const known = new Set(fresh(own.before, own.after).map(({ text }) => same(text)));
    const alarm = fresh(real.before, real.after).find((line) => tellsThem(line) && !known.has(same(line.text)));
    if (first.form && bad[0] === answers[1]) return { cell: `${cell}; **people see the refusal**`, fault: { kind: 'twice', title: 'pressed twice, people see a refusal although it worked', detail: `The browser shows only the answer to the last of two forms. The server took the first and answered the second with ${bad[0].status}. Let it lead both to the same page.`, picture: real.picture } };
    return alarm ? { cell: `${cell}; **the page shows the refusal**`, fault: { kind: 'twice', title: 'pressed twice, the page shows a refusal although it worked', detail: `The server took the first and refused the second, and the page says ${quote(alarm.text, 120)}.`, picture: real.picture } } : { cell };
  }
  const { two: both, at, one, fine, said } = oneOrTwo(good, own);
  if (both) {
    const [left, right] = both.map((mark) => (at === 'location' ? mark : `with ${quote(mark)}`));
    return { cell: `**${n} requests, ${good.length} records** (${both.join(', ')})`, fault: { kind: 'records', title: 'two quick presses make two records', detail: `Both ${request} were answered ${[...new Set(good.map(({ status }) => status))].join(' and ')}, one ${at === 'location' ? 'leads to ' : ''}${left}, the other ${at === 'location' ? 'to ' : ''}${right}. Let the first press switch the button off, and give the form a key that counts only once, so that the server sees that the second is the same.`, picture: real.picture } };
  }
  if (one) return { cell: `${n} requests, one record (${one})` };
  if (fine) return { cell: `${n} requests, ${fine}` };
  if (said) return unclear(`**${n} requests**, answered with different numbers (${quote(said[0], 50)}, ${quote(said[1], 50)})`, `The server took both. One answer says ${quote(said[0], 100)}, the other ${quote(said[1], 100)}: that looks like two records.`);
  const where = marksOf(good[0]).has('location') ? ` to ${marksOf(good[0]).get('location')}` : '';
  return unclear(`**${n} requests**, both answered ${good[0].status}${where}`, `The server took both, with the same answer (${good[0].status}${where}). Whether there are two records now cannot be seen from here: look on the server.`);
}

/** The answer was lost although the server had done it: { cell, fault }. What did the page say, and what did the next press make? */
function judgeLost(run, own) {
  if (run.impossible) return { cell: `not tried: ${run.impossible}` };
  if (!run.writes) return { cell: 'not tried: this time the press sent nothing' };
  const cut = run.writes.find((write) => write.cut);
  if (!cut.status || cut.status >= 400) return { cell: `not tried: the server refused it this time (${cut.status ?? 'no answer'}). ${USED_UP}` };
  const said = run.dialogs[0] ?? grown(run.before, run.after).find(tellsThem)?.text;
  const says = run.form ? 'the browser shows its own error page' : said ? `the page says ${quote(said, 80)}` : 'the page says nothing';
  if (!['sent', 'alone', 'reload'].includes(run.again)) return { cell: `${says}; ${{ nothing: 'a second press sends nothing', off: 'the button is switched off', covered: 'something lies over the button', gone: 'the button is gone' }[run.again]}` };
  const then = { alone: 'the page sends it again by itself', reload: 'Reload sends it again', sent: 'pressed again' }[run.again];
  const people = { alone: then, reload: 'people reload', sent: 'people press again' }[run.again];
  const story = `The server had done it, only its answer did not arrive, as in a lift or a tunnel. ${capital(says)}.`;
  const cure = 'Give the first press a key that stays the same until it has worked, and let the server answer the second with what the first has made.';
  const pairs = run.writes.flatMap((write, k) => { const first = run.writes.slice(0, k).find(({ key, status }) => key === write.key && status && status < 400); return first ? [[first, write]] : []; });
  const seen = pairs.map(([first, second]) => ({ first, second, ...(second.status && second.status < 400 ? oneOrTwo([first, second], own) : { refused: second.status ?? 'no answer' }) }));
  const twin = seen.find((pair) => pair.two);
  if (twin) return { cell: `${says}; **${then}, there are two records** (${twin.two.join(', ')})`, fault: { kind: 'records', title: `the answer is lost, ${people}, and there are two records`, detail: `${story} The first ${twin.first.method} ${twin.first.path} had made ${quote(twin.two[0])}, the second made ${quote(twin.two[1])}. ${cure}`, picture: run.picture } };
  const no = seen.find((pair) => pair.refused);
  if (no) {
    const known = new Set(fresh(own.before, own.after).map(({ text }) => same(text)));
    const alarm = grown(run.before, run.end).find((line) => tellsThem(line) && !known.has(same(line.text)));
    const cell = `${says}; ${then}, the server refuses it (${no.refused})`;
    return alarm ? { cell: `${cell}, **and the page says ${quote(alarm.text, 80)}**`, fault: { kind: 'twice', title: `the answer is lost, ${people}, and it is refused although it had worked`, detail: `${story} The second one was answered ${no.refused}, and the page says ${quote(alarm.text, 120)}. ${cure}`, picture: run.picture } } : { cell };
  }
  const one = seen.find((pair) => pair.one);
  if (one) return { cell: `${says}; ${then}, one record (${one.one})` };
  const [other] = seen;
  if (!other) return { cell: `${says}; ${then}, but something else than before` };
  if (other.fine) return { cell: `${says}; ${then}, ${other.fine}` };
  if (other.said) return { cell: `${says}; **${then}**, answered with another number (${quote(other.said[0], 50)}, ${quote(other.said[1], 50)})`, fault: { kind: 'twice', title: `the answer is lost, ${people}, and the server answers with another number`, detail: `${story} The first answer says ${quote(other.said[0], 100)}, the second ${quote(other.said[1], 100)}: that looks like two records. ${cure}`, picture: run.picture } };
  return { cell: `${says}; **${then}**, both answered ${other.first.status}`, fault: { kind: 'twice', title: `the answer is lost, and ${{ alone: then, reload: then, sent: 'a second press sends it again' }[run.again]}`, detail: `${story} The server took both with the same answer (${other.first.status}). Whether there are two records now cannot be seen from here: look on the server. ${cure}`, picture: run.picture } };
}

/** What shows people that they pressed while no answer comes, or null. */
function signOf({ before, during, inside, outside }) {
  const { pressed } = during;
  const all = fresh(before, during);
  const beyond = (lines, look) => { const known = countsOf(look, true); return lines.filter(({ text }) => !known.has(same(text).replace(/\d+/g, '0'))); }; // a clock ticks in any case
  const [news, gone] = [beyond(all, before), beyond(fresh(during, before), during)];
  const states = without(statesOf(during), statesOf(before));
  if (news.length) return `shows ${quote(news.find((line) => !line.control)?.text ?? news[0].text, 40)}`;
  if (pressed?.off) return 'the button is switched off';
  if (pressed?.busy) return 'the button is marked as busy';
  if (pressed?.gone) return 'the button goes away';
  if (gone.length) return `${quote(gone[0].text, 40)} goes away`;
  if (states.length) return `${quote(states[0], 40)} is chosen at once`;
  if (without(during.busy, before.busy).length) return 'something turns';
  if (all.length) return `shows ${quote(all[0].text, 40)}`;
  if (outside >= 30) return 'the picture changes';
  return inside >= 30 && pressed?.changed ? 'the button changes' : null;
}

/** The late answer: { cell, fault }. `harmless` when the server makes nothing of a second press. */
function judgeLate(run, harmless) {
  if (run.impossible) return { cell: `not tried: ${run.impossible}` };
  if (!run.left || !run.during) return { cell: 'not tried: this time the press sent nothing' };
  const sign = signOf(run);
  const mark = sign || harmless ? '' : '**';
  const again = run.again > 0 ? `; ${mark}a second press sends it again${mark}` : '';
  if (sign) return { cell: `${sign}${run.late ? `, but not within ${WAITING / 1000} s` : ''}${again}` };
  if (run.form) return { cell: `only the browser shows that something loads${again}` };
  return {
    cell: `**nothing shows that it was pressed**${again}`,
    fault: { kind: 'slow', title: `nothing shows for ${WAITING / 1000} s that it was pressed`, detail: `No new word, no switched-off button, nothing that turns, also not after ${2 * WAITING / 1000} s. On a slow connection people press again${run.again > 0 && !harmless ? ', and that sends it again' : ''}.`, picture: run.picture },
  };
}

/** What is new after a refusal, and the lines of it that people read as an answer: messages first. `waits` stood there already while the answer was out. */
function saysOf({ before, after, waiting: early = [] }, waits = []) {
  const plain = (text) => same(text).replace(/\d+/g, '0');
  const [was, is] = [countsOf(before, true), countsOf(after, true)];
  const waiting = new Set([...early, ...waits].map(same));
  const news = grown(before, after);
  const words = news.filter((line) => !line.control && !waiting.has(same(line.text)) && is.get(plain(line.text)) > (was.get(plain(line.text)) ?? 0)); // a clock says nothing
  return { news, lines: [...words.filter(tellsThem), ...words.filter((line) => !tellsThem(line))] };
}
/** After a refused form, Back came to another page than the one with the form. */
const leadsPast = (run) => !/^chrome-error:/.test(run.back.url) && placeOf(run.back.url) !== placeOf(run.before.url);
/** Said in plain sight, nothing lost, and it can be sent again: nothing to look at twice. */
const wellRefused = (run) => (run.form ? !lostFields(run.before, run.back).length && !leadsPast(run)
  : (run.dialogs.length > 0 || saysOf(run).lines.some((line) => tellsThem(line) && line.seen)) && !lostFields(run.before, run.after).length && ['sent', 'alone', undefined].includes(run.again));

/** A refusal or a lost connection: { cell, faults }. What is new here and after the real success too is a claim, not a message. */
function judgeRefusal(run, own, kind, waits) {
  if (run.impossible) return { cell: `not tried: ${run.impossible}`, faults: [] };
  if (!run.sent && kind !== 'offline') return { cell: 'not tried: this time the press sent nothing', faults: [] };
  const { before, after, reloaded = before } = run;
  const had = filledIn(before);
  if (run.form) {
    const lost = lostFields(before, run.back);
    // A form with the address of its own page: the browser puts the error in its place, and Back leads past it.
    if (leadsPast(run)) return {
      cell: `leads to ${kind === 'error' ? 'the error page of your server: look at that by hand' : 'the error page of the browser'}; Back leads past the form`,
      faults: had ? [{ kind: 'back', words: [], detail: 'The form is sent to its own address, so the browser puts the error in its place. Back leads to the page before it, and what was typed is gone; only Reload sends it once more. Sent to another address, the form stays where Back finds it, filled in.', pictures: [run.pictureBefore, run.picture] }] : [],
    };
    return {
      cell: `leads to ${kind === 'error' ? 'the error page of your server: look at that by hand' : 'the error page of the browser'}; after Back ${/^chrome-error:/.test(run.back.url) ? 'the browser asks whether an earlier form shall be sent again' : lost.length ? `**${saysLost(lost)}**` : had ? 'what was typed is still there' : 'the page is there again'}`,
      faults: lost.length ? [{ kind: 'lost', words: lost, detail: 'The form was sent as a page, and it is empty when people go back to it. They have to do it all again.', pictures: [run.pictureBefore, run.picture] }] : [],
    };
  }
  const refusedAnyway = own.writes.some((write) => write.failed || write.status >= 400); // a wrong password: there was no success to compare with
  // A success looks like the end of the first walk, and like the lines with the words that the flow file waits for.
  const { sees } = own.move.step;
  const expected = [own.during, own.after].filter(Boolean).flatMap((look) => fresh(own.before, look)).filter(({ text }) => sees.some((words) => same(text).includes(same(words))));
  const success = new Set(refusedAnyway ? [] : [...expected, ...grown(own.before, own.after)].map(({ text }) => same(text)));
  const chosen = refusedAnyway ? [] : without(statesOf(after), statesOf(before)).filter((name) => without(statesOf(own.after), statesOf(own.before)).includes(name));
  const { news, lines } = saysOf(run, waits);
  const claims = [...run.passed, ...news].filter(({ text }) => success.has(same(text)));
  const message = lines.filter((line) => !claims.includes(line));
  const telling = message.filter(tellsThem);
  const says = [...run.dialogs, ...message.map(({ text }) => text)];
  const moved = placeOf(before.url) !== placeOf(after.url);
  const closed = before.dialog && !after.dialog;
  const [then, later] = [countsOf(before), countsOf(reloaded)];
  const gone = [...claims.filter(({ text }) => (later.get(same(text)) ?? 0) <= (then.get(same(text)) ?? 0)).map(({ text }) => text), ...without(chosen, statesOf(reloaded))];
  const claimed = [...new Set([...claims.map(({ text }) => text), ...chosen])];
  /** The words that are claimed. A box that is ticked is only named when there are none. */
  const named = (list) => { const words = list.filter((word) => !chosen.includes(word)); return words.length ? { words } : { words: [...new Set(list)], as: ' as chosen' }; };
  // A message goes with every reload. Only what is left out of the page itself proves something.
  const passing = new Set([...run.passed, ...news.filter((line) => line.alert)].map(({ text }) => same(text)));
  const lost = moved || closed || claims.length ? [] : lostFields(before, after);
  const seenAnew = run.reloaded && gone.some((word) => !passing.has(same(word))) ? ', gone after a reload' : '';
  const faults = [];
  const parts = [];
  const pictures = [run.picture];
  const both = [run.picture, run.pictureReloaded];
  if (says.length) {
    parts.push(`${moved ? `goes to ${placeOf(after.url)}, ` : ''}says ${quote(says[0], 80)}`);
    if (gone.length) { parts.push(`**${some(gone, 2)} still ${gone.length > 1 ? 'look' : 'looks'} done**`); faults.push({ kind: 'half', ...named(gone), detail: `The message says that it failed.${seenAnew ? ` ${gone.length > 1 ? 'They are' : 'It is'} gone after a reload.` : ''}`, pictures: both }); }
    if (forMachines(says[0])) faults.push({ kind: 'machine', words: [says[0]], detail: `${/internal server error/i.test(says[0]) ? 'The page prints what the answer says, and here that came from this script. ' : ''}Say what happened and what to do now, in the words of the product.`, pictures });
    if (!run.dialogs.length && telling.length && !telling.some(({ seen }) => seen)) faults.push({ kind: 'message-outside', words: [says[0]], detail: `It stands ${telling[0].top < 0 ? 'above' : 'below'} what people see at that moment.`, pictures });
  } else if (gone.length) {
    parts.push(`**looks as if it had worked: ${some(named(gone).words, 2)}${named(gone).as ?? ''}**${seenAnew}`);
    faults.push({ kind: 'claim', ...named(gone), detail: `It looks the same as after a success, and no message comes.${seenAnew ? ' After a reload it is gone.' : ''}`, pictures: both });
  } else if (claimed.length && run.keeps) {
    parts.push(`looks as if it had worked: ${some(named(claimed).words, 2)}${named(claimed).as ?? ''}, still there after a reload`);
    faults.push({ kind: 'unsaid', ...named(claimed), detail: 'It looks the same as after a success, also after a reload, and the page keeps something on the device. Does it send that later? If not, people believe that it is done.', pictures });
  } else if (claims.length && moved) {
    parts.push(`**goes on to ${placeOf(after.url)} as if it had worked**`);
    faults.push({ kind: 'claim', words: claimed, to: placeOf(after.url), detail: `It shows ${some(claimed, 2)} there as after a success, and no message comes. Nothing was stored, neither on the server nor on the device.`, pictures });
  } else {
    const still = news.find(({ text }) => waits.some((word) => same(word) === same(text)));
    const old = after.lines.find(complains);
    const turns = without(after.busy, before.busy).length ? ' Something still turns, as if the answer were on its way.' : '';
    const passed = run.passed.filter((line) => !line.control && !line.frame).map(({ text }) => text);
    if (old && !moved && !closed && !still) parts.push(`nothing new; ${quote(old.text, 60)} stands there as before`);
    else {
      parts.push(moved ? `**goes to ${placeOf(after.url)} without a word**` : closed ? '**closes without a word**' : still ? `**stays at ${quote(still.text, 40)}**` : passed.length ? `**only ${quote(passed[0], 40)} for a moment**` : '**no message**');
      faults.push({ kind: 'silent', words: [], detail: moved ? `The page goes to ${placeOf(after.url)} and does not say that anything went wrong.` : closed ? `${quote(before.dialog)} closes as after a success, and nothing says that it failed.` : still ? `The page still says ${quote(still.text, 40)} three seconds after the ${kind === 'error' ? 'refusal' : 'press'}.${turns}` : `${passed.length ? `Only ${some(passed, 2)} stood there for a moment` : 'No new word stood on the page within three seconds'}.${turns}`, pictures });
    }
  }
  if (lost.length) { parts.push(`**${saysLost(lost)}**`); faults.push({ kind: 'lost', words: lost, detail: 'People have to do it all again.', pictures: [run.pictureBefore, run.picture] }); } else if (had && !moved && !closed && !claimed.length) parts.push('what was typed stays');
  if (!claimed.length && !moved && !closed) {
    if (run.again === 'sent') parts.push('pressing again sends it');
    if (run.again === 'alone') parts.push('the page sends it again by itself');
    if (run.again === 'gone') parts.push('the button is gone');
    if (run.again === 'covered') parts.push('something lies over the button');
    if (['off', 'nothing'].includes(run.again)) { parts.push(`**${run.again === 'off' ? 'the button stays switched off' : 'pressing again does nothing'}**`); faults.push({ kind: 'stuck', words: [], detail: `${run.again === 'off' ? 'The button stays switched off' : 'The button can be pressed, and nothing is sent'}, although the server is well again.`, pictures }); }
  }
  return { cell: parts.join('; '), faults };
}

const WHEN = { error: ['the server refuses (500)', 'the server refused (500)'], offline: ['there is no connection', 'the connection was gone'], both: ['the server refuses (500) or there is no connection', 'the server refused (500) or the connection was gone'] };
/** The same fault of a refusal and of a lost connection is one. */
function sayRefusals(step, name, read, say) {
  const all = Object.entries(read).flatMap(([kind, { faults }]) => faults.map((fault) => ({ ...fault, when: kind })));
  for (const fault of all) {
    const others = all.filter((other) => other.kind === fault.kind);
    if (others[0] !== fault) continue;
    const twin = others[1];
    const [now, past] = WHEN[twin ? 'both' : fault.when];
    const title = {
      claim: () => (fault.to ? `it goes on to ${fault.to} as after a success although ${now}` : `the page shows ${some(fault.words)}${fault.as ?? ''} although ${now}`), unsaid: () => `the page shows ${some(fault.words)}${fault.as ?? ''} although ${now}`, half: () => `${some(fault.words)} still ${fault.words.length > 1 ? 'look' : 'looks'} done although ${now}`,
      silent: () => `no message when ${now}`, lost: () => `${saysLost(fault.words)} after ${past}`, back: () => `Back leads past the form after ${past}`, stuck: () => `it cannot be sent again after ${past}`,
      machine: () => `the message is written for machines when ${now}: ${quote(fault.words[0], 80)}`, 'message-outside': () => `the message stands outside the window when ${now}: ${quote(fault.words[0], 80)}`,
    }[fault.kind]();
    say(fault.kind, step, `${quote(name)}: ${title}`, `${fault.detail}${twin && typeof twin.words[0] === 'string' && twin.words[0] !== fault.words[0] ? ` Without a connection: ${some(twin.words, 1)}.` : ''}`, [...new Set([...fault.pictures, ...(twin?.pictures ?? [])].filter(Boolean))]);
  }
}

// ------------------------------------------------------------------------------------------------ the keyboard, the Back button

/** The same step without a mouse. Reaches the control with Tab, presses Enter or Space, and helps out where that does not work. */
async function pressByKey(visitor, move) {
  const target = await findAgain(visitor, move);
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

/**
 * The first `end` moves with the keyboard alone. The last write is pressed and not sent when nobody has to do anything
 * after it. `follows` keeps what stood there after every press, for judgeFocus.
 */
async function withKeyboard({ browser, setup, flow, record, end, quiet = QUICK }) {
  const out = { tabs: 0, tried: 0, findings: [], follows: [], stopped: null };
  const moves = movesAgain(flow, record);
  const lastWrite = record.slice(0, end).findLastIndex((own) => own.writes.length);
  const enough = lastWrite >= 0 && !moves.slice(lastWrite + 1).some(byHand) ? lastWrite : end - 1;
  const visitor = await newVisitor(browser, setup, { keyboard: true, quiet });
  const say = (kind, step, title, detail) => { if (!out.findings.some((item) => item.title === title)) out.findings.push({ kind, step: step.n, title, detail, pictures: [] }); };
  const unreached = (step, name, { why, certain, entry }) => say(certain ? 'keyboard' : 'way', step, `${entry ? 'the keyboard' : 'Tab'} ${certain ? 'never reaches' : 'did not come to'} ${entry ? `${quote(entry)} in the list ` : ''}${quote(name)}`, certain ? `${capital(why)}. Who has no mouse and no finger cannot go on here.` : `Try it by hand: ${why}.`);
  let i = 0;
  try {
    if (moves[0].kind !== 'open') await visitor.open(flow.start);
    for (; i <= enough; i += 1) {
      const move = moves[i];
      const { step } = move;
      if (i === lastWrite && i === enough) await visitor.setMode('hold');
      const before = await visitor.look();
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
      if (byHand(move)) out.tried += 1;
      if (move.kind === 'type') continue;
      const after = i === lastWrite && i === enough ? null : await arrived(visitor, record[i]);
      if (done?.byKey || move.kind === 'key') out.follows.push({ i, step: step.n, name: done?.name ?? move.key, before, after });
    }
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    out.stopped = { step: moves[i].step.n, at: i, why: error.message.replace(/\. There is .*$/s, '') };
  } finally { await visitor.close(); }
  return out;
}

/** Where is the focus after each press? What follows the last write is known from the first walk. */
function judgeFocus({ follows }, record) {
  const findings = [];
  const nowhere = [];
  for (const { i, step, name, ...looks } of follows) {
    const [before, after] = looks.after ? [looks.before, looks.after] : [record[i].before, record[i].after];
    if (!after || after.born !== before.born) continue; // a new page begins at its top, and that is right
    if (after.dialog && after.dialog !== before.dialog && !after.focus?.inDialog) findings.push({ kind: 'focus', step, title: `${quote(after.dialog)} opens over the page, and the focus stays behind it`, detail: 'Tab goes on in the page underneath, where nobody sees it.', pictures: [] });
    else if (!after.focus && !without(after.aloud, before.aloud).length) nowhere.push([step, name]);
  }
  if (nowhere.length) findings.push({ kind: 'focus', step: nowhere[0][0], title: `the focus is nowhere after ${nowhere.map(([n, name]) => `${quote(name, 30)}${nowhere.length > 1 ? ` (step ${n})` : ''}`).join(', ')}`, detail: 'What was pressed has gone or was switched off, and nothing that is new is announced, so a screen reader stays silent. Set the focus on the heading or on the message, or give the message role="status".', pictures: [] });
  return findings;
}

/**
 * Another page, a new entry in the history of the browser, or a screen that is new from its heading on. A filter that only
 * writes itself into the address is none: Back leads past it, and that is what people expect.
 */
const leadsOn = ({ before, after }) => !!after && (placeOf(before.url) !== placeOf(after.url)
  || (after.born !== before.born && pathOf(before.url).split('#')[0] !== pathOf(after.url).split('#')[0])
  || (after.entries > before.entries && fresh(before, after).length > 0)
  || (before.dialog === after.dialog && before.heading !== after.heading && fresh(before, after).filter((line) => !line.frame).length > after.lines.filter((line) => !line.frame).length / 2));

/** The same, or only another heading: a thank-you in the place of the form. */
const movesOn = (own) => !!own.after && (leadsOn(own) || own.before.heading !== own.after.heading);

/** What the bars of a page have when its address is opened, and have not after the press that led there. A counter that has moved on is no other button. */
const lostBars = (had, has) => { const plain = (name) => same(name).replace(/\p{N}+/gu, '0'); const known = new Set(had.map(plain)); return has.filter((name) => !known.has(plain(name))); };

/** Did a press lead to a page with an address of its own? What answers a form has none: opened by its address the form comes. */
const hasAddress = ({ move, before, after, writes }) => ['press', 'key'].includes(move.kind) && !!after && /^http/.test(after.url) && placeOf(before.url) !== placeOf(after.url) && !writes.some(({ form, status }) => form && status === 200);
const onlySignsIn = ({ writes }) => writes.every((write) => SIGN_IN.test(write.path));

/**
 * The page that a press led to, beside the same address opened in a window of its own: a bookmark, a link that somebody
 * sent. It has to be the same page with the same way to everything else. Looks more than once, for either may be late.
 */
async function byAddress({ visitor, setup, flow, own, step, name }) {
  const again = await visitor.afresh();
  try {
    let here;
    let there;
    let lost;
    const other = () => !there.heading !== !here.heading || placeOf(here.url) !== placeOf(there.url) || (there.status ?? 200) >= 400 || (same(here.heading) !== same(there.heading) && !!otherLines(here, there));
    for (let tries = 0; ; tries += 1) {
      const bars = await visitor.bars();
      [here, there] = [await visitor.look(), await again.look()];
      lost = lostBars(bars, await again.bars());
      if ((!lost.length && !other()) || tries > 5) break;
      await sleep(400);
    }
    const [address, pressed] = [pathOf(here.url), quote(nameIn(own))];
    const pictures = async () => {
      const file = `${flow.folder}/${name}-address.png`;
      await again.page.screenshot({ path: path.join(setup.out, file) });
      await keepPlaces(again.page, path.join(setup.out, file)).catch(() => {});
      return [await keep(visitor, setup, flow.folder, `${name}-came`), file];
    };
    const out = { step: step.n, address, same: true, findings: [] };
    // A page that thanks for an order may show itself only once.
    if (other() && !onlySignsIn(own)) return out;
    if (other()) {
      const comes = /^chrome-error:/.test(there.url) ? 'the error page of the browser' : [placeOf(here.url) !== placeOf(there.url) && pathOf(there.url), there.heading ? quote(there.heading) : 'a page without a heading', there.status >= 400 && `answered ${there.status}`].filter(Boolean).join(', ');
      out.findings.push({ kind: 'address', step: step.n, title: `${address} is another page when it is opened by its address`, detail: `After ${pressed} it is ${here.heading ? quote(here.heading) : 'a page without a heading'}. In a window of its own comes ${comes}. The same meets people who reload, keep a bookmark or get the link sent.`, pictures: await pictures() });
    } else if (lost.length) {
      out.findings.push({ kind: 'frame', step: step.n, title: `after ${pressed} the page has no ${some(lost, 4)}`, detail: `Opened by its address, ${address} has ${lost.length > 1 ? 'them' : 'it'}. How do people go on from here who want something else: find, sign in, go back? Look where else the same press leads.`, pictures: await pictures() });
    }
    out.same = !out.findings.length;
    return out;
  } finally { await again.close(); }
}

/**
 * Goes the way of the first walk. Every page that a press leads to is opened once more by its address, and after every step
 * that leads on it presses Back, looks, and goes forward again.
 */
async function withBack(context) {
  const { browser, setup, flow, record, end, quiet = QUICK } = context;
  const moves = movesAgain(flow, record).slice(0, end);
  // A form that was sent may be empty or gone afterwards, and is not sent again for this.
  const leads = moves.map((move, i) => ['press', 'key'].includes(move.kind) && !record[i].writes.length && moves[i + 1]?.kind !== 'back' && leadsOn(record[i]));
  // What was sent on the way to it is not sent again for this, except a sign-in. The page after the last thing that is sent was looked at in the first walk.
  const pages = moves.map((move, i) => hasAddress(record[i]) && onlySignsIn(record[i]) && !(record[i].writes.length && i === moves.length - 1));
  const last = Math.max(leads.lastIndexOf(true), pages.lastIndexOf(true));
  const out = { tried: [], opened: [], findings: [], stopped: null };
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
      visitor.pace = record[i].still ? quiet / 4 : quiet;
      await make(visitor, moves[i], async (target, go) => { if (leads[i]) { before = await visitor.look(); left = await keep(visitor, setup, flow.folder, `${name}-left`); } await visitor.act(go); });
      visitor.pace = quiet;
      if (moves[i].kind !== 'type') await arrived(visitor, record[i]);
      if (pages[i]) {
        const { findings, ...page } = await byAddress({ visitor, setup, flow, own: record[i], step, name });
        out.opened.push(page);
        out.findings.push(...findings);
      }
      if (!leads[i]) continue;
      await visitor.turn('back');
      let now;
      let changed;
      for (let tries = 0; ; tries += 1) { // a list may load anew
        now = await visitor.look();
        changed = changedSince(before, now, record[i].after.url);
        if (!changed.length || tries > 11) break;
        await visitor.pause(200);
      }
      out.tried.push({ step: step.n, address: pathOf(before.url), changed });
      if (changed.length) {
        const pictures = [left, await keep(visitor, setup, flow.folder, `${name}-back`)];
        if (placeOf(before.url) === placeOf(record[i].after.url) && placeOf(now.url) !== placeOf(before.url)) out.findings.push({ kind: 'back', step: step.n, title: `Back leads out of the task${now.url === 'about:blank' ? '' : `, to ${pathOf(now.url)}`}`, detail: `${quote(record[i].after.heading || 'The new screen')} and ${quote(before.heading || 'the screen before it')} have the same address and one entry in the history, so the browser cannot go from one to the other. On a phone Back is the usual way to correct something.`, pictures });
        else out.findings.push({ kind: 'back', step: step.n, title: `after Back ${pathOf(before.url)} is not as it was left`, detail: `${capital(changed.join('; '))}.`, pictures });
      } else for (const file of [left, `${left}.boxes.json`]) fs.rmSync(path.join(setup.out, file), { force: true });
      if (i === last) break;
      await visitor.turn('forward');
      const there = await arrived(visitor, record[i], 1500).then(() => true, (error) => { if (!(error instanceof Stop)) throw error; return false; });
      if (there) continue;
      if ((restarts += 1) > 4) { out.stopped = { step: step.n, why: 'the browser\'s Forward button does not lead on' }; break; }
      await visitor.close();
      visitor = await replay(context, i + 1);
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
  const [ORDER, out] = [['stops', 'sees', 'refused', 'message', 'back', 'unsaid', 'nothing'], []];
  for (const item of findings) {
    const twin = out.find((other) => other.kind === item.kind && other.title === item.title);
    if (twin) { twin.also = [...new Set([...(twin.also ?? []), item.step])].filter((n) => n !== twin.step); continue; }
    out.push(item);
  }
  return out.filter((item) => {
    const place = ORDER.indexOf(item.kind);
    if (place < 2) return true;
    const top = out.filter((other) => other.step === item.step && ORDER.slice(0, place > 3 ? 2 : place).includes(other.kind)).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))[0];
    if (!top) return true;
    const words = item.title.match(/"[^"]+"/)?.[0];
    if (item.kind === 'unsaid' || !words || !top.detail.includes(words)) top.detail = `${top.detail} ${capital(item.title)}${item.kind === 'back' ? `: ${item.detail}` : '.'}`.trim();
    return false;
  });
}

const USED_UP = 'The walks before it have probably used the data up: {n} in the flow file gives every walk its own.';

/**
 * The first walk stops at every press that writes, before anything has left. That is the moment to try the same press
 * elsewhere: the server knows nothing of it yet. Nobody who comes before may have written more than a sign-in, or the
 * first walk would go on with data that others have changed. Then those runs come after it, and find what it has left.
 */
async function runFlow(browser, setup, flow, { trouble, keyboard, back }, tell) {
  const moves = movesOf(flow);
  const context = { browser, setup, flow };
  const tries = new Map(); // move → what the four runs saw, or { as: the row of an earlier flow }
  const keys = new Map();
  const rounds = {};
  const pictureOf = (i) => `${two(moves[i].step.n)}-${slug(typeof moves[i].words === 'string' ? moves[i].words : moves[i].fields?.[0][0] ?? moves[i].key ?? '', moves[i].kind)}`;
  const onlySignedIn = (record) => record.every((own) => !own.writes.length || own.before.fields.some(({ kind, value }) => kind === 'password' && value));

  const tryAll = async (record, list, end) => {
    const jobs = list.flatMap((i) => troubles({ ...context, record, i, picture: pictureOf(i) }).map((job) => ({ ...job, i })));
    const doRounds = end && !Object.keys(rounds).length;
    if (doRounds && keyboard) jobs.push({ kind: 'keyboard', run: (quiet) => withKeyboard({ ...context, record, end, quiet }), doubtful: (round) => !!round.stopped || round.findings.some(({ kind, title }) => kind === 'way' || /do nothing/.test(title)) });
    if (doRounds && back) jobs.push({ kind: 'back', run: (quiet) => withBack({ ...context, record, end, quiet }), doubtful: (round) => !!round.stopped || round.findings.length > 0 });
    if (!jobs.length) return;
    tell(`${list.length ? `step ${list.map((i) => moves[i].step.n).join(', ')} sends something: pressed twice, answered late, refused, without a connection` : ''}${list.length && doRounds && (keyboard || back) ? '; ' : ''}${doRounds ? [keyboard && 'the keyboard alone', back && 'the Back button'].filter(Boolean).join(', ') : ''}`);
    const results = await sideBySide(jobs);
    jobs.forEach(({ kind, i }, k) => { if (i === undefined) rounds[kind] = results[k]; else tries.set(i, { ...tries.get(i), [kind]: results[k] }); });
  };
  /** The same press on the same page, tried in an earlier flow. */
  const known = (own, i) => {
    const key = [placeOf(own.before.url), nameIn(own), ...own.writes.map((write) => write.key)].join(' ');
    if (setup.tried.has(key)) { tries.set(i, { as: setup.tried.get(key) }); return true; }
    setup.tried.set(key, `flow ${flow.n}, step ${moves[i].step.n}`);
    keys.set(i, key);
    return false;
  };
  const onWrite = async (i, record) => {
    const own = record[i];
    const last = !moves.slice(i + 1).some(byHand);
    if (!onlySignedIn(record.slice(0, i))) return;
    await tryAll(record, trouble && !known(own, i) ? [i] : [], last ? i + 1 : 0);
  };
  const first = await walk(browser, setup, flow, { onWrite, back });
  let walked = first;
  // An answer that is held back for some seconds can break a page that is quite all right, and so can others who signed in
  // with the same account meanwhile. Then the walk is done once more without them.
  const near = [...tries.keys()].filter((i) => first.record[i].writes.some(({ form }) => !form)).map((i) => ({ n: moves[i].step.n, others: first.record.slice(0, i).some(({ writes }) => writes.length) }));
  const doubtful = first.findings.filter(({ kind, step }) => near.some(({ n, others }) => (step === n || step === n + 1) && (['stops', 'sees', 'seesNot'].includes(kind) || (others && ['refused', 'message'].includes(kind)))));
  if (first.gaveUp || doubtful.length) {
    tell('once more without holding anything back');
    const again = await walk(browser, setup, flow, { back });
    const far = ({ broken }) => broken?.i ?? Infinity;
    if (far(again) > far(first) || (far(again) === far(first) && (first.gaveUp || again.findings.length < first.findings.length))) walked = again;
    else for (const item of doubtful) if (!again.findings.some(({ title }) => title === item.title)) item.detail = `${item.detail} A second walk came only to step ${again.broken?.n ?? item.step}, so this was seen once.`.trim();
  }
  const { record } = walked;
  const end = walked.broken ? walked.broken.i : moves.length;
  for (const [i, key] of keys) if (first.record[i].writes.some(({ status }) => !status || status >= 400)) setup.tried.delete(key);
  const findings = together(walked.findings);
  const say = (kind, step, title, detail, pictures = []) => findings.push({ kind, step: step.n, title, detail, pictures });
  const ownOf = (i) => (record[i]?.writes.length ? record[i] : first.record[i]);

  const open = trouble ? record.flatMap((own, i) => (i < end && own.writes.length && own.picture && !tries.has(i) && !known(own, i) ? [i] : [])) : [];
  await tryAll(record, open, end);
  // Two quick presses for real, one pair after the other. This writes.
  const pairs = new Map();
  for (const [i, { twice }] of tries) {
    const own = ownOf(i);
    const double = twice?.left && doubled(twice.left, own);
    if (!double || SIGN_IN.test(double.path) || !own.writes.every(({ status }) => status && status < 400)) continue;
    tell(`step ${moves[i].step.n}: pressed twice for real`);
    const pair = (quiet) => attempt(() => reallyTwice({ ...context, record, i, form: double.form, picture: pictureOf(i), quiet }));
    const quick = await pair(QUICK);
    pairs.set(i, quick.impossible && quick.at !== undefined ? await pair(SLOW) : quick);
  }
  // The answer to a press gets lost, and the same is pressed again. This writes too.
  const lost = new Map();
  for (const [i, { as }] of tries) {
    const own = ownOf(i);
    if (as || own.writes.some((write) => SIGN_IN.test(write.path)) || !own.writes.every(({ status }) => status && status < 400)) continue;
    tell(`step ${moves[i].step.n}: the answer is lost, then pressed again`);
    const once = (quiet) => attempt(() => answerLost({ ...context, record, own, i, picture: pictureOf(i), quiet }));
    const quick = await once(QUICK);
    lost.set(i, quick.impossible && quick.at !== undefined ? await once(SLOW) : quick);
  }

  const rows = [];
  for (const [i, { as, twice, slow, error, offline }] of [...tries].sort(([a], [b]) => a - b)) {
    const own = ownOf(i);
    const { step } = moves[i];
    const name = nameIn(own);
    const row = { step: step.n, name, sends: [...new Set(own.writes.map(({ method, path: to }) => `${method} ${to}`))] };
    rows.push(row);
    if (as) { row.as = as; continue; }
    const pair = judgeTwice(twice, pairs.get(i), own, record);
    const late = judgeLate(slow, !pair.fault && !pair.cell.startsWith('not tried'));
    const cut = lost.has(i) ? judgeLost(lost.get(i), own) : { cell: 'not tried' };
    for (const { fault } of [pair, late, cut]) if (fault) say(fault.kind, step, `${quote(name)}: ${fault.title}`, fault.detail, fault.picture ? [fault.picture] : []);
    const waits = [...(error.waiting ?? []), ...(slow.during ? grown(slow.before, slow.during).map(({ text }) => text) : [])];
    const read = { error: judgeRefusal(error, own, 'error', waits), offline: judgeRefusal(offline, own, 'offline', waits) };
    sayRefusals(step, name, read, say);
    const seen = (cell, picture) => (picture ? `${cell} [picture](${picture})` : cell);
    Object.assign(row, { twice: seen(pair.cell, pairs.get(i)?.picture ?? twice.picture), slow: seen(late.cell, slow.picture), lost: seen(cut.cell, lost.get(i)?.picture), error: seen(read.error.cell, error.picture), offline: seen(read.offline.cell, offline.picture) });
  }
  const untried = trouble ? record.flatMap((own, i) => (own.writes.length && !own.picture ? own.writes.map(({ method, path: to }) => `${method} ${to} (step ${moves[i].step.n})`) : [])) : [];
  for (const [name, round] of Object.entries(rounds)) {
    if (round.impossible) { rounds[name] = { stopped: { why: `${capital(round.impossible)}.` }, findings: [], tabs: 0, tried: name === 'back' ? [] : 0 }; continue; }
    const wrote = record.slice(0, (round.stopped?.at ?? 0) + 1).some((own) => own.writes.some(({ sent }) => sent));
    if (round.stopped) round.stopped.why = `${round.stopped.why}.${wrote && !/\(429\)/.test(round.stopped.why) ? ` ${USED_UP}` : ''}`;
    for (const item of [...round.findings, ...(name === 'keyboard' ? judgeFocus(round, record) : [])]) {
      const twin = findings.find((other) => other.title === item.title);
      if (!twin) findings.push({ ...item, part: name }); else if (twin.step !== item.step) twin.also = [...new Set([...(twin.also ?? []), item.step])];
    }
  }
  for (const item of findings) if (!item.pictures.length) item.pictures = [walked.steps.find(({ n }) => n === item.step)?.picture].filter(Boolean);
  findings.sort((a, b) => KINDS[b.kind] - KINDS[a.kind] || a.step - b.step);
  return { walked, findings: findings.map((item) => ({ broken: KINDS[item.kind] >= BROKEN, ...item })), rows, untried: [...new Set(untried)], rounds };
}

// ------------------------------------------------------------------------------------------------ what is written

/** What the end of a picture's name means. */
const SHOWN = { came: 'after the press', address: 'opened by its address', left: 'before Back', 'then-back': 'Back at the end', back: 'after Back', before: 'before the press', twice: 'pressed twice', slow: `${WAITING / 1000} s without an answer`, lost: 'the answer is lost', 'lost-again': 'the answer lost, then pressed again', error: 'the server refuses', 'error-back': 'refused, then Back', 'error-reloaded': 'that page reloaded', offline: 'no connection', 'offline-back': 'no connection, then Back', 'offline-reloaded': 'that page reloaded' };
const shownIn = (file) => Object.entries(SHOWN).filter(([end]) => file.endsWith(`-${end}.png`)).sort(([a], [b]) => b.length - a.length)[0]?.[1] ?? 'after the step';
const cellOf = (text) => String(text).replaceAll('|', '\\|').replace(/\s+/g, ' ');
const sumOf = ({ steps, presses, fields, characters, scrolls, seconds }) => `${plural(steps, 'step')}, ${plural(presses, 'press', 'presses')}, ${plural(fields, 'field')}, ${plural(characters, 'character')}, ${plural(scrolls, 'scroll')}, about ${seconds} s for somebody who knows the way`;
const sentOf = ({ method, path: to, status, ms, failed }) => `${method} ${to} ${failed ? `failed (${failed})` : status ?? 'no answer'}${ms === null || ms === undefined ? '' : `, ${ms} ms`}`;
/** How it went, in one word or two. */
const resultOf = (flow) => { const bad = flow.findings.some((item) => item.broken); return flow.works ? (bad ? 'can be walked to its end' : 'works') : `stops at step ${flow.stopped.step}`; };
const stepsOf = (item) => `Step ${[item.step, ...(item.also ?? [])].join(', ')}`;

/** What is kept of a flow: everything that flows.md needs, so that an earlier result can stand beside a new one. */
function kept(flow, view, { walked, findings, rows, untried, rounds: { keyboard, back } }) {
  const { total, seconds, broken, steps, record } = walked;
  return {
    name: flow.name, view, folder: flow.folder, walked: new Date().toISOString().slice(0, 16).replace('T', ' '),
    works: !broken, ...(broken ? { stopped: { step: broken.n, why: broken.text } } : {}),
    sum: { ...total, seconds },
    steps: steps.map((step) => ({
      step: step.n, did: step.did, address: step.address, heading: step.heading, title: step.title, scroll: step.scroll, new: step.new.slice(0, 40), sent: step.sent, failed: step.failed, errors: step.errors, dialogs: step.asked, besides: step.besides, picture: step.picture,
      notes: step.pressed.filter(({ same: n }) => n > 1).map((target) => `${target.same} controls are called ${quote(target.name)}, and the first one was pressed: "in" says which one is meant`),
    })),
    outside: steps.flatMap((step) => [...step.pressed.map(({ name, spot }) => ({ name, step: step.n, px: spot.out })), ...step.typed.map(({ field, out }) => ({ name: field, step: step.n, px: out }))]).filter(({ px }) => Math.abs(px) > 40),
    findings: findings.map(({ kind, broken: bad, step, also, part, title, detail, pictures }) => ({ kind, broken: bad, step, ...(also ? { also } : {}), ...(part ? { part } : {}), title, detail, pictures })),
    trouble: rows, untried, keyboard: keyboard ? { tabs: keyboard.tabs, tried: keyboard.tried, stopped: keyboard.stopped } : null,
    back: back ? { tried: back.tried, opened: [...(back.opened ?? []), ...(walked.opened ? [walked.opened] : [])], stopped: back.stopped, left: [...new Set(record.filter((own) => own.writes.length && movesOn(own)).map(({ move }) => move.step.n))].filter((n) => n !== walked.then?.step), last: walked.then ?? null, own: record.flatMap(({ move }) => (move.kind === 'back' ? [move.step.n] : [])) } : null,
    serviceWorker: walked.worker,
  };
}

function writeReport(data) {
  const out = [];
  const pictures = (list) => (list.length ? ` ${list.map((file) => `[${shownIn(file)}](${file})`).join(', ')}` : '');
  const line = (item) => `- **${stepsOf(item)}: ${cellOf(item.title)}.** ${item.detail}${pictures(item.pictures)}`.replace(/ +/g, ' ');
  out.push(`# User flows of ${data.start}`, '',
    'Every line is a hypothesis: open its picture before it becomes a finding. The refusals were made in the browser. They show what the page does when the server refuses, not whether your server refuses.', '',
    '| Flow | View | Steps | Presses | Fields | Characters | Scrolls | Seconds | Result |', '| --- | --- | --: | --: | --: | --: | --: | --: | --- |');
  data.flows.forEach((flow, i) => {
    const bad = flow.findings.filter((item) => item.broken).length;
    const rest = flow.findings.length - bad;
    out.push(`| ${i + 1}. ${cellOf(flow.name)} | ${flow.view} | ${flow.sum.steps} | ${flow.sum.presses} | ${flow.sum.fields} | ${flow.sum.characters} | ${flow.sum.scrolls} | ${flow.sum.seconds} | ${flow.works ? resultOf(flow) : `**${resultOf(flow)}**`}${bad ? `, ${bad} broken` : ''}${rest ? `, ${rest} to look at` : ''} |`);
  });
  out.push('', 'The seconds are a model of somebody who knows the way: use them to compare two versions of a flow, not as a promise.');
  data.flows.forEach((flow, i) => {
    out.push('', `## ${i + 1}. ${flow.name}`, '', `${flow.view}, ${flow.walked} UTC: ${sumOf(flow.sum)}.${flow.works ? '' : ` It stops at step ${flow.stopped.step}.`}`, '',
      '| Step | What people do | Where it leads | New on the screen | Sent |', '| --- | --- | --- | --- | --- |');
    let place = '';
    for (const step of flow.steps) {
      const news = step.new.filter((text) => text !== step.heading).slice(0, 3).map((text) => quote(text, 40)).join(', ');
      const where = step.address === place ? 'the same address' : step.address;
      place = step.address;
      out.push(`| ${step.picture ? `[${step.step}](${step.picture})` : step.step} | ${cellOf(step.did)} | ${cellOf([where, step.heading && quote(step.heading, 50), ...(step.besides ?? []), ...(step.dialogs ?? []).map((text) => `the browser asks ${quote(text, 80)}, answered with OK`)].filter(Boolean).join(', '))} | ${cellOf(news) || 'no new words'} | ${step.sent?.map(sentOf).join('<br>') ?? ''} |`);
    }
    if (flow.outside?.length) out.push('', `People have to scroll for ${flow.outside.map(({ name, step, px }) => `${quote(name, 40)} (step ${step}, ${Math.abs(px)} px ${px > 0 ? 'down' : 'up'})`).join(', ')}.`);
    const notes = flow.steps.flatMap((step) => step.notes.map((text) => `Step ${step.step}: ${text}.`));
    if (notes.length) out.push('', `For your flow file: ${notes.join(' ')}`);
    const own = flow.findings.filter((item) => item.part !== 'keyboard');
    const [bad, rest] = [own.filter((item) => item.broken), own.filter((item) => !item.broken)];
    if (bad.length) out.push('', '### Broken', '', ...bad.map(line));
    if (rest.length) out.push('', '### Look at', '', ...rest.map(line));
    if (!own.length) out.push('', flow.findings.length ? 'Nothing broke and nothing stood out, except with the keyboard: see below.' : 'Nothing broke and nothing stood out.');
    const { untried = [] } = flow;
    if (flow.trouble.length) {
      out.push('', '### When it goes wrong', '', '| Step | Pressed twice | The answer takes long | The answer is lost | The server refuses (500) | No connection |', '| --- | --- | --- | --- | --- | --- |',
        ...flow.trouble.map((row) => `| ${row.step}, ${cellOf(quote(row.name, 40))}${row.sends.map((sends) => `<br>${sends}`).join('')} | ${row.as ? `the same press as in ${row.as}: see there | | | | ` : [row.twice, row.slow, row.lost ?? 'not tried', row.error, row.offline].map(cellOf).join(' | ')} |`));
    }
    if (untried.length) out.push('', `The page sent ${untried.join(', ')} by itself, without a press. What it shows when that is refused was not tried: do it by hand.`);
    if (flow.keyboard) {
      const list = flow.findings.filter((item) => item.part === 'keyboard');
      const { stopped, tabs, tried } = flow.keyboard;
      const end = stopped?.step ?? flow.stopped?.step;
      const reached = !tried ? (stopped ? '' : 'Not tried: the flow stops before anything is pressed.')
        : list.some(({ kind }) => kind === 'keyboard' || kind === 'way') ? '' : `Every control${end ? ` before step ${end}` : ''} was reached and pressed without a mouse, with ${plural(tabs, 'press', 'presses')} of Tab.`;
      out.push('', '### Keyboard', '', ...[reached].filter(Boolean), ...(list.length ? [...(reached ? [''] : []), ...list.map(line)] : []), ...(stopped ? ['', `Tried ${stopped.step ? `only up to step ${stopped.step}` : 'without a result'}: ${stopped.why}`] : []));
    }
    if (flow.back) {
      const { tried, opened = [], stopped, left, last, own: itself } = flow.back;
      const says = (now) => (now.address === 'form' ? 'the browser asks on Back whether an earlier form shall be sent again' : !now.address ? 'Back leads out of the task'
        : `Back leads to ${now.address}${now.heading ? `, ${quote(now.heading, 50)}` : ''}${now.kept ? '. What was typed still stands there' : ''}${now.again ? `${now.kept ? ', and' : '.'} ${quote(now.name, 40)} can be pressed again` : ''}`);
      const other = tried.filter(({ changed }) => changed.length).map(({ step }) => step);
      out.push('', '### Back', '', [tried.length ? `Pressed after step ${tried.map(({ step }) => step).join(', ')}${!other.length ? ': every page came back as it was left.' : other.length < tried.length ? `. Not as it was left: after step ${other.join(', ')}, see above.` : ', and no page came back as it was left: see above.'}` : '',
        itself?.length ? `The flow itself goes back in step ${itself.join(', ')}: see above.` : '',
        last ? `After step ${last.step}, which has sent something, ${says(last)} ([picture](${last.picture})).` : '',
        left?.length ? `Not pressed after step ${left.join(', ')}, because something had been sent there and the flow goes on: try by hand what Back shows.` : '', !tried.length && !left?.length && !itself?.length && !last ? 'No step leads to another page.' : '',
        stopped ? `Tried ${stopped.step ? `only up to step ${stopped.step}` : 'without a result'}: ${stopped.why}` : ''].filter(Boolean).join(' '));
      const others = opened.filter((page) => !page.same).map(({ step }) => step);
      if (opened.length) out.push('', `Opened once more by ${opened.length > 1 ? 'their' : 'its'} address, in a window of ${opened.length > 1 ? 'their' : 'its'} own: ${opened.map(({ step, address }) => `${address} (step ${step})`).join(', ')}. ${!others.length ? `${opened.length > 1 ? 'Each is' : 'It is'} the same page, with everything that its head and its bars offer.` : `Not the same after step ${others.join(', ')}: see above.`}`);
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
    lines.push(`${flow.name}: ${flow.works ? resultOf(flow) : resultOf(flow).toUpperCase()}. ${capital(sumOf(flow.sum).replace(' for somebody who knows the way', ''))}.`);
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
    const by = found.label ? `page.getByLabel(${js(found.label)}, { exact: true })` : found.hint ? `page.getByPlaceholder(${js(found.hint)}, { exact: true })` : found.role && found.accessible ? `page.getByRole(${js(found.role)}, { name: ${js(found.accessible)}, exact: true })` : found.attribute ? `page.locator(${js(`[name="${found.attribute}"]`)})` : `page.locator(${js(words)})`;
    // A box that hides behind its own drawing cannot be pressed by Playwright.
    if (typeof value === 'boolean') return found.unseen ? `if (await ${by}.first().isChecked() !== ${value}) await ${by}.first().dispatchEvent('click');` : `await ${by}.first().${value ? 'check' : 'uncheck'}();`;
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

/** A quiet sheet: white paper, plain numbers, one red for what was found. */
const SHEET = 'i{color:#a61b1b}';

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

  const out = resultPath(values.out);
  const setup = { view, start, out, origins: new Set(addresses.map((address) => new URL(address).origin)), api: values.api, lang: values.lang, cookies: values.cookie, profile: null, endless: new Set(), background: new Set(), tried: new Map(), sent: new Map(), others: new Map() };
  const tell = (text) => console.error(`… ${text}`);
  tell(`the steps of ${plural(flows.length, 'flow')} are really done on ${[...new Set(addresses.map((address) => new URL(address).host || 'this machine'))].join(' and ')}${values.trouble || values.keyboard || values.back ? ', several times each' : ''}`);

  // Without this switch the first text field that is used makes Chrome ask for a spelling dictionary.
  const browser = await launch({ browser: values.browser, profile: values.profile });
  try {
    if (values.profile) await carry(browser, setup, values.profile);
    const results = [];
    let ended = null; // what was walked before a flow ended the run is written all the same
    for (const flow of flows) {
      flow.folder = `${flow.n}-${slug(flow.name, 'flow')}${view.short === 'phone' ? '' : `-${view.short}`}`;
      const folder = path.join(out, flow.folder);
      fs.mkdirSync(folder, { recursive: true });
      for (const name of fs.readdirSync(folder)) if (/^\d\d-[a-z0-9-]+\.png(\.boxes\.json)?$/i.test(name)) fs.rmSync(path.join(folder, name)); // pictures of the last run
      try {
        const result = { flow, ...(await runFlow(browser, setup, flow, values, (text) => tell(`${flow.name}: ${text}`))) };
        results.push({ ...result, kept: kept(flow, view.label, result) });
      } catch (error) {
        if (!(error instanceof UserError)) throw error;
        ended = new UserError(`"${flow.name}": ${error.message}${results.length ? ` The flows before it are written to ${path.relative(process.cwd(), out) || '.'}.` : ''}`);
        break;
      }
    }
    if (!results.length) throw ended;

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
      const more = here.filter((item) => item.broken || item.kind === 'back' || item.kind === 'slow').flatMap((item) => item.pictures.filter((picture) => !met.has(picture) && met.add(picture)).slice(-2).map((picture) => ({ image: path.join(out, picture), badge: `${flow.n}.${step.step}`, text: shownIn(picture), note: item.title })));
      return [{ image: path.join(out, step.picture), badge: `${flow.n}.${step.step}`, text: step.did, note: here.find((item) => item.pictures.includes(step.picture))?.title }, ...more];
    }));
    const sheets = await drawSheets(browser, { folder: out, name: 'flows', title: `${view.label}: ${flows.map(({ n, name }) => `${n} ${name}`).join(' · ')}`, cells, columns: view.width > view.height ? 3 : 6, rows: 3, css: SHEET });

    if (values.test) {
      const { text, left } = writeTests(results, setup);
      if (left.length < results.length) { fs.mkdirSync(path.dirname(path.resolve(values.test)), { recursive: true }); fs.writeFileSync(values.test, text); }
      tell(left.length === results.length ? `${values.test} was not written: no flow works` : `${values.test} is written${left.length ? `, without ${some(left)}, which ${left.length > 1 ? 'do' : 'does'} not work yet` : ''}`);
    }
    if (values.json) console.log(JSON.stringify({ ...whole, flows: now }, null, 2)); else sayResult(now, counts, { files: [...sheets, 'flows.md', 'flows.json'], out });
    if (ended) throw ended;
    return 0;
  } finally {
    await browser.close();
  }
});
