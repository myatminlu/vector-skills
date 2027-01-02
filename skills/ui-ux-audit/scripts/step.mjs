#!/usr/bin/env node
/**
 * One step at a time. You say what should come and what should stay, the script presses, and then both stand side by side:
 * what you expected, what came, what is new, what is chosen or filled in there already, what has gone, and whether the page is
 * the same for people who open its address.
 * For walking a website yourself, before anything is measured. The browser stays open from one call to the next.
 *
 *   node step.mjs open http://localhost:3000/
 *   node step.mjs press "Get started" --expect "the list of tools" --stays "Menu, Log in"
 *   node step.mjs type "Phone" "09 123 456"
 *   node step.mjs key Escape --expect "the dialog closes, the list is where it was"
 *   node step.mjs back --expect "the list, as far down as I was"        also: forward, reload, go /tools
 *   node step.mjs look           where am I, what stands here, what can be pressed; with a picture of the whole page
 *   node step.mjs end            closes the browser, and names what was seen and never pressed
 *
 * Without --expect nothing is pressed: afterwards everything looks normal. --stays takes words that stand on the page now and
 * must still stand there. --in "Step ladder" says in which row or card (may be repeated). Words are those people read, or a
 * CSS selector.
 *
 * With open: --view phone | desktop | 768x1024 (default phone) · --lang <code> · --cookie <name=value> (may be repeated)
 *            --profile <dir> a browser profile that is signed in (page-audit.mjs --login makes one) · --browser <path>
 *            --keep   sends nothing on a test system either
 * With every call: --out <dir> (default ux-audit/steps). Two folders are two browsers: a customer and the counter.
 *
 * WHAT IS SENT: on a test system (localhost, a private network, a name such as "staging") everything, as with every visitor.
 * To any other address nothing that saves, orders, pays or signs in: it is held back and named. --send lets it out for one
 * step, and needs a yes from whoever owns the product. A plain link that changes something is not held back.
 *
 * Writes pictures from before and after each step, <picture>.boxes.json for report.mjs, and steps.txt with all of it. The
 * browser closes by itself after 30 minutes without a step. Where nothing may run on in the background it is gone at once: write
 * the way as a flow for flow-walk.mjs then, and say your sentence before you look at each picture.
 */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { launch, resultPath, runMain, toUrl, UserError } from './lib/browser.mjs';
import { carry, difference, isOwn, KEYS, KNOWS, looksLikeTest, newVisitor, pathOf, Stop, viewOf } from './lib/flow.mjs';
import { beside, changedSince, complains, fresh, goneFromBars, lostFields, newsOf, placeOf, plural, quote, rest, same, sameSight, saysLost, SIGN_IN, some, statesOf, two, without } from './lib/looks.mjs';
import { snap } from './lib/measure.mjs';

const [STAY, REST] = ['--stay', 30 * 60_000];
/** How many words each command takes, and whether something should be expected of it. */
const COMMANDS = { open: [1], press: [1, true], type: [2], key: [1, true], back: [0, true], forward: [0, true], reload: [0, true], go: [1, true], look: [0], end: [0] };
const row = (name, text) => (text ? `   ${name.padEnd(14)}${text}` : null);
const list = (text = '') => text.split(',').map((item) => item.trim()).filter(Boolean);

// ------------------------------------------------------------------------------------------------ the browser that stays

/** Which writing most of the page is in: Latin, Myanmar, Thai … */
function writingOf({ lines }) {
  const text = lines.map((line) => line.text).join('');
  const counts = ['Latin', 'Myanmar', 'Thai', 'Khmer', 'Lao', 'Devanagari', 'Bengali', 'Han', 'Hangul', 'Hiragana', 'Arabic', 'Hebrew', 'Cyrillic', 'Greek'].map((name) => [text.match(new RegExp(`\\p{Script=${name}}`, 'gu'))?.length ?? 0, name]);
  const [[most, name]] = counts.sort((a, b) => b[0] - a[0]);
  return most > 40 ? name : null;
}

/** Holds the browser, and answers one call after the other: { what, words, … } gives { text, code }. */
async function host({ address, out, view, lang, cookies, profile, keep, program }) {
  // Everything that is written counts, wherever it goes: a payment lies on an address of its own.
  const setup = { view: viewOf(view), start: address, out, origins: new Set([new URL(address).origin]), api: '://', lang, cookies, profile: null, endless: new Set(), background: new Set(), tried: new Map(), sent: new Map(), others: new Map() };
  const browser = await launch({ browser: program, profile });
  if (profile) await carry(browser, setup, profile);
  const visitor = await newVisitor(browser, setup, { first: true });
  const file = (name) => path.join(out, name);
  const short = (name) => path.relative(process.cwd(), file(name)) || name;
  const log = file('steps.txt');
  const earlier = fs.existsSync(log) ? [...fs.readFileSync(log, 'utf8').matchAll(/^(\d+) {2}/gm)].map(([, n]) => Number(n)) : [];
  const seen = new Map(); // everything that could be pressed, by its words
  const pressed = new Set();
  const left = new Map(); // how each page looked when it was left
  const pages = new Set();
  let [n, steps] = [Math.max(0, ...earlier), 0];

  /** Lets out what may go, and keeps the rest. Returns what was kept back. */
  const sort = async (allowed) => {
    const back = [];
    while (visitor.held.length) {
      const waiting = visitor.held.splice(0);
      const stays = waiting.filter((write) => !allowed(write));
      for (const write of stays) write.kept = true;
      back.push(...stays);
      visitor.held.push(...waiting.filter(allowed));
      await visitor.act(visitor.held.length ? () => visitor.release() : stays.some(({ form }) => form) ? () => visitor.page.refuse() : async () => {});
    }
    return back;
  };

  /** The page as it stands: its words, its bars, a picture. Remembers what can be pressed here. */
  const stand = async (name) => {
    const [look, bars] = [await visitor.look(), await visitor.bars()];
    const controls = await visitor.ask(() => window.__flow?.controls() ?? []);
    for (const item of controls) if (!seen.has(same(item.name))) seen.set(same(item.name), item);
    pages.add(placeOf(look.url));
    if (name) await snap(visitor.page, file(name));
    return { look, bars, controls };
  };

  /** What is decided on a page already: what is chosen in it, and what stands in its fields. */
  const presetOf = (look) => {
    const chosen = [...new Set(statesOf(look))];
    const filled = look.fields.filter((field) => !field.choice && field.shown && field.value).map(({ name, value }) => `${quote(value, 30)} in ${quote(name, 40)}`);
    return [chosen.length && `chosen: ${some(chosen, 8)}`, filled.length && `filled in: ${filled.slice(0, 8).join(', ')}`].filter(Boolean).join(' · ');
  };

  const describe = async () => {
    const { look, bars, controls } = await stand(`${two(n)}.png`);
    await snap(visitor.page, file(`${two(n)}-page.png`), { fullPage: true });
    const headings = [...new Set(look.lines.filter(({ heading }) => heading).map(({ text }) => quote(text)))];
    return [
      row('here', `${pathOf(look.url)}${look.title ? `, ${quote(look.title)}` : ''}${look.lang ? `, language "${look.lang}"` : ''}, ${((look.room + look.height) / look.height).toFixed(1)} windows long`),
      row('headings', headings.slice(0, 20).join(' · ')), row('dialog', look.dialog && quote(look.dialog)),
      row('in the bars', bars.map((item) => quote(item, 40)).join(', ')), row('to press', some(controls.filter(({ bar }) => !bar).map(({ says }) => says.slice(0, 40)), 40)),
      row('to fill in', [...new Set(look.fields.filter(({ shown }) => shown).map(({ name }) => quote(name, 40)))].join(', ')), row('preset', presetOf(look)),
      row('pictures', `${short(`${two(n)}.png`)}, the whole page ${short(`${two(n)}-page.png`)}`),
      '→ Before you read on: name the three to five things that this person wants to know here. Which are answered, which are not?',
    ];
  };

  /** Does one thing and says what is different. */
  const step = async ({ what, words, expect, stays, where = [], send }) => {
    const base = two(n);
    let [before, bars, was] = [];
    /** The last look before it happens. For a press the control has come into the window by then. */
    const ready = async () => {
      ({ look: before, bars } = await stand(what !== 'type' && `${base}-before.png`));
      left.set(pathOf(before.url), before);
      was = await visitor.picture();
    };
    if (what !== 'press') await ready();
    const at = { requests: visitor.requests.length, writes: visitor.writes.length, problems: visitor.page.problems.length, dialogs: visitor.page.dialogs.length, files: visitor.files.length, windows: visitor.windows.length };
    const loads = ['go', 'back', 'forward', 'reload'].includes(what);
    const allowed = ({ url }) => send || (!keep && looksLikeTest(url)) || (loads && KNOWS.test(new URL(url).pathname));
    let [target, typed, stuck, asks] = [];
    await visitor.setMode('hold');
    try {
      if (what === 'press') { target = await visitor.find(words[0], where); pressed.add(same(target.name)); const spot = await visitor.spot(target); await ready(); await visitor.act(() => visitor.press(spot)); }
      if (what === 'type') { typed = await visitor.fill(words[0], words[1], where); await visitor.act(async () => {}, { quiet: 700 }); }
      if (what === 'key') await visitor.act(() => visitor.page.press(words[0]));
      if (what === 'go') await visitor.open(new URL(words[0], before.url).href);
      if (['back', 'forward', 'reload'].includes(what)) asks = !await visitor.turn(what);
    } catch (error) { if (!(error instanceof Stop)) throw error; stuck = error; if (!before) await ready(); }
    const back = await sort(allowed);
    await visitor.setMode(keep || !looksLikeTest(setup.start) ? 'keep' : 'go');
    await rest(visitor, before);
    const { look: after, bars: now } = await stand(`${base}.png`);

    const elsewhere = placeOf(before.url) !== placeOf(after.url);
    const news = newsOf(before, after);
    const goneBars = goneFromBars(bars, now);
    const goneWords = elsewhere ? [] : without(fresh(after, before).map(({ text }) => text), goneBars);
    const [off, chosen] = elsewhere ? [[], []] : [without(statesOf(before), statesOf(after)), what === 'type' ? [] : without(statesOf(after), statesOf(before))];
    // Another day in the place of the day before, a tick taken away: that was the press itself. All the rest has gone by itself.
    const meant = (name) => what === 'press' && !stuck && !!target.name && (same(name).includes(same(target.name)) || same(target.name).includes(same(name)));
    const groupOf = (look, name) => look.fields.find((field) => field.choice && field.name === name)?.key.split('|')[0];
    const wish = chosen.find(meant);
    const instead = wish === undefined ? [] : off.filter((name) => groupOf(before, name) === groupOf(after, wish));
    const byPress = [...(instead.length === 1 ? instead : []), ...off.filter(meant)];
    const goneStates = without(off, byPress);
    const lost = elsewhere || what === 'type' ? [] : lostFields(before, after).filter(({ name }) => !off.includes(name));
    const preset = elsewhere && !left.has(pathOf(after.url)) ? presetOf(after) : '';
    const known = loads && left.get(pathOf(after.url)); // it has been here before
    const again = known ? changedSince(known, after) : [];
    const jumped = !elsewhere && !loads && before.y > before.height && before.y - after.y > before.height / 2;
    const tongue = [before.lang !== after.lang && `it says "${before.lang}" before and "${after.lang}" now`, writingOf(before) && writingOf(after) && writingOf(before) !== writingOf(after) && `most of it was ${writingOf(before)} before and is ${writingOf(after)} now`].filter(Boolean).join(', ');
    const sent = visitor.writes.slice(at.writes).filter((write) => !back.includes(write));
    const wrong = visitor.requests.slice(at.requests).filter((item) => (item.failed || item.status >= 400) && !/favicon|\.map$|\.webmanifest$/.test(item.url));
    const errors = visitor.page.problems.slice(at.problems).filter(({ kind }) => kind === 'exception').map(({ text }) => text);
    const besides = [...visitor.files.slice(at.files).map((name) => `a file: ${quote(name)}`), ...visitor.windows.slice(at.windows).map(() => 'a second window; the walk goes on in it'), ...after.programs.slice(before.born === after.born ? before.programs.length : 0).map((url) => `another program: ${quote(url)}`), ...visitor.page.dialogs.slice(at.dialogs).map((text) => `the browser asked ${quote(text, 90)}, answered with OK`)];
    const quiet = !stuck && what !== 'type' && sameSight(before, after) && !besides.length && !back.length && visitor.requests.length === at.requests;
    const still = quiet && difference(was, await visitor.picture(), setup.view.scale) < 12; // an edge may be a shade lighter the next time

    // The same page for somebody who has its address: a bookmark, a link that was sent, a reload.
    let address = null;
    let differs = false;
    if (['press', 'key'].includes(what) && elsewhere && /^http/.test(after.url) && isOwn({ origins: setup.origins }, after.url) && sent.every((write) => SIGN_IN.test(write.path))) {
      const { again: window, lost: missing, other } = await beside(visitor);
      differs = !!other || missing.length > 0;
      if (differs) await snap(window.page, file(`${base}-address.png`));
      await window.close();
      address = other ? `another page: ${other}. It meets everybody who reloads, keeps a bookmark or gets the link` : missing.length ? `it has ${some(missing, 8)}, and here ${missing.length > 1 ? 'they are' : 'it is'} missing` : 'the same page';
    }
    const kept = list(stays).map((item) => {
      const has = ({ lines, fields }, names) => [...names, ...lines.map(({ text }) => text), ...fields.flatMap(({ name, value }) => [name, value])].some((text) => same(text ?? '').includes(same(item)));
      return has(after, now) ? null : has(before, bars) ? `${quote(item)} stood there and does not any more` : `${quote(item)} is no word of this page: look at the picture`;
    }).filter(Boolean);
    const odd = stuck || goneBars.length || goneWords.length || goneStates.length || lost.length || again.length || jumped || tongue || differs || kept.length || quiet || wrong.length || errors.length || asks || fresh(before, after).some(complains);
    return { code: stuck ? 1 : 0, secret: typed?.secret, lines: [
      row('expected', [expect, stays && `stays: ${stays}`].filter(Boolean).join('; ')),
      row('stuck', stuck?.message),
      row('typed', typed && `${typed.value === true ? 'ticked' : typed.value === false ? 'unticked' : quote(String(typed.value))} in ${quote(typed.field)}${typed.cut ? `, and the field ${typed.cut}` : ''}`),
      row('came', what === 'type' || stuck ? null : quiet ? `nothing: no new word, no other address, nothing asked of the server${still ? ', the same picture' : '. The picture is a little different'}` : `${pathOf(after.url)}${after.heading ? `, ${quote(after.heading)}` : ''}${after.dialog && after.dialog !== before.dialog ? `, over it the dialog ${quote(after.dialog)}` : ''}`),
      row('new', [!known && news.length && some(news, 6), chosen.length && `now chosen: ${some(chosen)}`, byPress.length && `no longer: ${some(byPress)}`].filter(Boolean).join(' · ')), row('preset', preset), row('besides', besides.join(' · ')),
      row('gone', [goneBars.length && `from the bars: ${some(goneBars, 10)}`, goneWords.length && `from the page: ${some(goneWords, 6)}`, goneStates.length && `no longer chosen: ${some(goneStates)}`, lost.length && saysLost(lost), jumped && `the place: you were ${before.y} px down and are at ${after.y || 'the top'}`].filter(Boolean).join(' · ')),
      row('stays', kept.join(' · ')), row('language', tongue),
      row('as you left', known && (again.length ? `no: ${again.join('; ')}` : 'yes')), row('the browser', asks && 'would ask whether the form shall be sent again, so the page stayed'),
      row('by address', address),
      row('sent', sent.map(({ method, path: to, status, failed }) => `${method} ${to} ${failed ?? status ?? 'without an answer'}`).join(', ')),
      row('held back', back.length && `${[...new Set(back.map(({ method, url }) => `${method} ${url.split('?')[0]}`))].join(', ')}. ${keep ? '--keep sends nothing' : 'That is no test system'}, so the page got no answer. --send with this step lets it out`),
      row('answers', [...new Set(wrong.map(({ method, url, status, failed }) => `${method} ${pathOf(url)} ${failed ?? status}`))].slice(0, 5).join(', ')), row('script error', errors[0]?.slice(0, 160)),
      row('pictures', [what !== 'type' && `${base}-before.png`, `${base}.png`, differs && `${base}-address.png`].filter(Boolean).map(short).join(', ')),
      stuck ? `→ Nothing was done. ${stuck.kind === 'missing' ? 'Take the words that stand there, or a CSS selector.' : 'Everybody else is stuck here too: an open box in the notebook.'}`
        : odd ? '→ Something has gone or is different. Did you say so before? If not: an open box in the notebook, and one thing changed at a time until you know when it happens.'
          : what === 'type' ? null : `→ Look at the picture: is it what you expected, all of it?${preset ? ' Is the preset what this person came for?' : ''}`,
    ] };
  };

  const end = async () => {
    const open = [...seen.entries()].filter(([name]) => !pressed.has(name)).map(([, item]) => item);
    const [bars, others] = [true, false].map((side) => open.filter(({ bar }) => bar === side).map(({ says }) => says.slice(0, 40)));
    return [`${plural(steps, 'step')}, ${plural(pages.size, 'page')}. Everything stands in ${short('steps.txt')}.`,
      row('never pressed', open.length && [bars.length && `in the bars: ${some(bars, 25)}`, others.length && `on the pages: ${some(others, 25)}`].filter(Boolean).join(' · ')),
      open.length ? '→ A link that was only read has not been checked. Press those that this person needs, signed out and signed in.' : null];
  };

  const answer = async ({ what, ...call }) => {
    if (what === 'end') return { code: 0, text: (await end()).filter(Boolean).join('\n'), last: true };
    n += 1;
    steps += 1;
    const { code, lines, secret } = ['open', 'look'].includes(what) ? { code: 0, lines: await describe() } : await step({ what, ...call });
    const hidden = secret || (code && /pass|\bpin\b|secret/i.test(call.words?.[0])); // a password stands in no notes, not even when it did not get in
    const said = [what, ...(call.words ?? []).map((text, i) => (what === 'type' && i && hidden ? '"…"' : /^(press|type)$/.test(what) ? quote(text) : text)), ...(call.where?.length ? [`in ${some(call.where)}`] : [])].join(' ');
    const text = [`${two(n)}  ${said}`, ...lines].filter(Boolean).join('\n');
    fs.appendFileSync(log, `${text}\n\n`);
    return { code, text };
  };

  const close = async () => { await visitor.close().catch(() => {}); await browser.close().catch(() => {}); };
  return { answer, close, async begin() {
    await visitor.open(address);
    // From now on nothing counts as the page's own doing any more: what it writes later may be somebody's order.
    setup.background = Object.assign(new Set(setup.background), { add() { return this; } });
    if (keep || !looksLikeTest(address)) await visitor.setMode('keep');
    const { text } = await answer({ what: 'open', words: [address] });
    return `${text}${looksLikeTest(address) && !keep ? '' : `\n   ${keep ? 'Nothing is sent: --keep.' : `${new URL(address).host} does not look like a test system: what would save, order, pay or sign in is held back and named.`}`}`;
  } };
}

/** The process that stays: opens the browser, tells the one that started it, and listens on this machine only. */
async function stay(options) {
  const state = path.join(options.out, 'browser.json');
  const token = randomUUID();
  let site;
  const leave = async () => { fs.rmSync(state, { force: true }); await site?.close(); process.exit(0); };
  // Nobody sees what this process prints. The next call reads here why there is no browser any more.
  process.once('uncaughtException', async (error) => {
    fs.writeFileSync(state, JSON.stringify({ gone: String(error?.stack ?? error).split('\n', 2).map((line) => line.trim()).join(' ') }));
    await site?.close().catch(() => {});
    process.exit(1);
  });
  let idle = setTimeout(leave, REST);
  let queue = Promise.resolve();
  try {
    site = await host(options);
    const text = await site.begin();
    const server = net.createServer((socket) => {
      let raw = '';
      socket.setEncoding('utf8');
      socket.on('error', () => {});
      socket.on('data', (part) => {
        raw += part;
        if (!raw.endsWith('\n')) return;
        let call = null;
        try { call = JSON.parse(raw); } catch { /* somebody else who tries all doors of this machine */ }
        if (call?.token !== token) { socket.destroy(); return; }
        clearTimeout(idle);
        queue = queue.then(async () => {
          const answer = call.what === 'leave' ? { code: 0, text: '', last: true } : await site.answer(call).catch((error) => ({ code: 2, wrong: error instanceof UserError ? error.message : error.stack }));
          socket.end(JSON.stringify(answer), () => { if (answer.last) leave(); });
          idle = setTimeout(leave, REST);
        });
      });
    });
    await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    fs.writeFileSync(state, JSON.stringify({ port: server.address().port, token, pid: process.pid }), { mode: 0o600 });
    process.send({ text }, (error) => {
      if (error) leave(); // whoever asked for the browser is not there any more
      else if (process.connected) process.disconnect(); // on Windows the other side may have hung up before this one hears that its words went out
    });
  } catch (error) {
    process.send({ wrong: error instanceof UserError ? error.message : error.stack }, leave);
  }
}

// ------------------------------------------------------------------------------------------------ one call

const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };
const stateIn = (file) => (fs.existsSync(file) ? parse(fs.readFileSync(file, 'utf8')) ?? {} : {});

/** Asks the browser that is open. Null when there is none. */
async function ask(state, call) {
  const { port, token } = stateIn(state);
  const answer = port && await new Promise((resolve) => {
    let raw = '';
    const socket = net.connect(port, '127.0.0.1', () => { socket.write(`${JSON.stringify({ token, ...call })}\n`); });
    socket.setEncoding('utf8');
    socket.on('data', (part) => { raw += part; });
    socket.on('error', () => {}); // after that it closes too
    socket.on('close', () => { resolve(parse(raw)); });
  });
  if (answer) return answer;
  const { gone } = stateIn(state);
  if (port || gone) fs.rmSync(state, { force: true });
  return gone ? { wrong: `The browser that was open here has ended by itself: ${gone}\n\`node step.mjs open <address>\` opens a new one.` } : null;
}

const start = (options) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), STAY, JSON.stringify(options)], { detached: true, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
  child.once('error', reject);
  child.once('exit', () => { resolve({ wrong: `The browser did not start. ${stateIn(path.join(options.out, 'browser.json')).gone ?? ''}`.trim() }); });
  child.once('message', (answer) => { resolve(answer); child.unref(); if (child.connected) child.disconnect(); });
});

if (process.argv[2] === STAY) await stay(JSON.parse(process.argv[3]));
else await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: {
      expect: { type: 'string' }, stays: { type: 'string' }, in: { type: 'string', multiple: true, default: [] }, send: { type: 'boolean' }, out: { type: 'string', default: 'ux-audit/steps' }, view: { type: 'string', default: 'phone' },
      lang: { type: 'string' }, cookie: { type: 'string', multiple: true, default: [] }, profile: { type: 'string' }, keep: { type: 'boolean' }, browser: { type: 'string' }, help: { type: 'boolean', short: 'h' },
    } });
  } catch (error) { throw new UserError(`${error.message.split('\n')[0]} \`node step.mjs --help\` lists what there is.`); }
  const { values, positionals: [what, ...words] } = parsed;
  if (values.help || !what) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  if (!Object.hasOwn(COMMANDS, what)) throw new UserError(`There is no step "${what}". There are ${Object.keys(COMMANDS).join(', ')}.`);
  const [count, expects] = COMMANDS[what];
  if (words.length !== count) throw new UserError(`"${what}" takes ${count ? plural(count, 'word or sentence', 'words or sentences') : 'nothing more'}, not ${words.length}. More than one word needs "…" around it.`);
  if (what === 'key' && !KEYS.includes(words[0])) throw new UserError(`"key" takes one of ${KEYS.join(', ')}, not "${words[0]}".`);
  if (expects && !values.expect?.trim()) throw new UserError(`First say what should come, and what should stay: --expect "the list of tools" --stays "Menu, Log in".\nAfterwards everything looks normal, because the eye finds a reason for whatever is there.`);
  const out = resultPath(values.out);
  const state = path.join(out, 'browser.json');
  let answer;
  if (what === 'open') {
    await ask(state, { what: 'leave' });
    viewOf(values.view); // says at once when it is none
    if (values.profile && !fs.existsSync(values.profile)) throw new UserError(`No such folder: ${values.profile}. \`node page-audit.mjs <address> --login --profile <folder>\` makes one.`);
    fs.mkdirSync(out, { recursive: true });
    answer = await start({ address: toUrl(words[0]), out, view: values.view, lang: values.lang, cookies: values.cookie, profile: values.profile, keep: values.keep, program: values.browser });
  } else answer = await ask(state, { what, words, expect: values.expect, stays: values.stays, where: values.in, send: values.send });
  if (!answer) throw new UserError(`No browser is open here (${path.relative(process.cwd(), out) || '.'}). \`node step.mjs open <address>\` opens one; after 30 minutes without a step it closes by itself. Gone right after "open"? Then nothing may run on in the background here: use flow-walk.mjs.`);
  if (answer.wrong) throw new UserError(answer.wrong);
  console.log(answer.text);
  return answer.code ?? 0;
});
