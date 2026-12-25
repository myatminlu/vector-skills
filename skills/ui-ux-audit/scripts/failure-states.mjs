#!/usr/bin/env node
/**
 * What a page shows when its data is late, missing, broken or longer than the designer thought. The answers are changed
 * only inside this browser; the server gets nothing that the page would not send by itself.
 *
 *   node failure-states.mjs https://example.com/orders
 *   node failure-states.mjs http://localhost:3000/orders --api /api/orders --profile .audit-profile
 *   node failure-states.mjs http://localhost:3000/orders --lang my --eval "document.querySelector('#past').click()"
 *
 * Options: --api <text>       only requests whose address contains this (default: everything the page fetches by script)
 *          --states <list>    of slow, error, offline, empty, long (default: all)
 *          --width <px>       window width (default 390) · --out <dir> (default ux-audit/states)
 *          --eval <code>      runs in the page once it is open: a tab, a filter, a dialog with data of its own
 *          --lang <code>      what the browser asks the site for · --cookie <name=value> (may be repeated)
 *          --profile <dir>    a browser profile that is signed in (page-audit.mjs --login makes one) · --browser <path>
 *
 * Writes states.jpg to look at, states.md, and one picture for each state. Data that the server puts into the HTML cannot
 * be changed from here; the report says so when nothing matched. This is about loading. What happens when saving, sending
 * or paying fails is the work of flow-walk.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { cookiesFor, launch, resultPath, runCode, runMain, sleep, UserError } from './lib/browser.mjs';
import { measure, prepare } from './lib/measure.mjs';
import { drawSheets } from './lib/sheet.mjs';

const STATES = {
  normal: 'As it is', slow: 'While waiting, 1.5 s after opening', error: 'The server answers 500', offline: 'No connection',
  empty: 'Every list is empty', long: 'Every text is four times as long',
};
const SETTLE = 4500; // ms to give up in: a page that is still "loading" after this will not tell anyone what is wrong

/** Every list empty, every count 0, the rest as it was. */
const emptied = (value, key = '') => {
  if (Array.isArray(value)) return [];
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, emptied(item, name)]));
  return typeof value === 'number' && /total|count|length|unread|balance|amount/i.test(key) ? 0 : value;
};
/** Words for people get longer; ids, addresses, dates, codes and file names stay as they are. */
const lengthened = (value) => {
  if (Array.isArray(value)) return value.map(lengthened);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, /(^|_)(id|uuid|slug|url|type|status|role|code|locale|currency|token|key)$|(Id|Url|At|Type|Status|Code|Key)$/.test(name) ? item : lengthened(item)]));
  if (typeof value !== 'string' || !/\p{L}{2}/u.test(value) || /^(https?:|\/|data:|#)|^\S*[\d_/@.]\S*$|^\d{4}-\d\d/.test(value)) return value;
  return /\s/.test(value) ? `${value} ${value} ${value} ${value}` : `${value}${value.toLowerCase().repeat(3)}`;
};

async function look(browser, url, state, { api, width, out, lang, cookies, code }) {
  const page = await browser.newPage({ width, height: width < 700 ? 844 : 800, mobile: width < 700, scale: 1, lang, cookies: cookiesFor(cookies, url) });
  const touched = [];
  const wanted = (request) => (!api || request.url.includes(api));
  page.on('Fetch.requestPaused', async ({ requestId, request, responseStatusCode, responseHeaders = [], responseErrorReason }) => {
    const go = () => page.call('Fetch.continueRequest', { requestId });
    try {
      if (!wanted(request)) return await go();
      const name = `${request.method} ${request.url.replace(/^https?:\/\/[^/]+/, '').slice(0, 90)}`;
      if (!touched.includes(name)) touched.push(name);
      if (state === 'slow') { await sleep(6000); return await go(); }
      if (state === 'offline') return await page.call('Fetch.failRequest', { requestId, errorReason: 'InternetDisconnected' });
      const headers = responseHeaders.filter(({ name: header }) => !/^content-(encoding|length)$/i.test(header));
      if (state === 'error') return await page.call('Fetch.fulfillRequest', { requestId, responseCode: 500, responseHeaders: [...headers.filter(({ name: header }) => /^access-control/i.test(header)), { name: 'content-type', value: 'application/json' }], body: Buffer.from('{"statusCode":500,"error":"Internal Server Error"}').toString('base64') });
      if (['empty', 'long'].includes(state) && responseStatusCode && !responseErrorReason) {
        const { body, base64Encoded } = await page.call('Fetch.getResponseBody', { requestId });
        const data = JSON.parse(base64Encoded ? Buffer.from(body, 'base64').toString('utf8') : body);
        return await page.call('Fetch.fulfillRequest', { requestId, responseCode: responseStatusCode, responseHeaders: headers, body: Buffer.from(JSON.stringify((state === 'empty' ? emptied : lengthened)(data))).toString('base64') });
      }
      return await go();
    } catch {
      return go().catch(() => {}); // no JSON, a redirect, or the page has moved on
    }
  });
  const requestStage = ['error', 'empty', 'long'].includes(state) ? 'Response' : 'Request';
  await page.call('Fetch.enable', { patterns: ['XHR', 'Fetch'].map((resourceType) => ({ urlPattern: '*', resourceType, requestStage })) });
  // The code may look for something that an empty or broken page does not have. Only on the page as it is that is a mistake.
  const step = () => code && runCode(page, code);
  const opened = page.goto(url, { limit: 15_000, settle: state === 'slow' ? 0 : 700 }).then(step).catch((error) => { if (state === 'normal') throw error; });
  if (state === 'slow') await Promise.race([opened, sleep(1500)]);
  else { await opened; await sleep(state === 'normal' ? 300 : SETTLE - 700); }
  await prepare(page);
  await page.screenshot({ path: path.join(out, `${state}.png`) });
  const seen = await page.evaluate(() => {
    const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const text = document.body.innerText.replace(/\s+/g, ' ').trim();
    const busy = [...document.querySelectorAll('[role=progressbar],[aria-busy=true],progress,[class*=spinner i],[class*=skeleton i],[class*=loading i],[class*=shimmer i]')].filter(shown);
    const endless = document.getAnimations().filter((item) => item.effect?.getTiming().iterations === Infinity && item.effect.target && shown(item.effect.target));
    return {
      full: text, text: text.slice(0, 220), waiting: busy.length > 0 || endless.length > 0 || /\bloading\b|please wait/i.test(text),
      buttons: [...document.querySelectorAll('button,a[href],[role=button]')].filter(shown).length,
      retry: [...document.querySelectorAll('button,a,[role=button]')].filter(shown).some((el) => /retry|try again|reload|refresh|ထပ်|ပြန်/i.test(el.innerText)),
    };
  });
  const { extra, culprits } = await measure(page, 'overflow');
  const cut = (await measure(page, 'clipped')).filter((item) => !item.intended);
  const problems = [...new Set(page.problems.filter((problem) => problem.kind === 'exception').map((problem) => problem.text))];
  await page.close();
  return { state, touched, ...seen, extra, culprits: culprits.map((item) => item.selector).slice(0, 3), cut: cut.map((item) => item.text.slice(0, 40)).slice(0, 5), problems };
}

/** Words on the screen that were not there while everything worked: a message, or nothing at all. */
const newWords = (result, normal) => {
  const known = new Set(normal.full.toLowerCase().split(/[^\p{L}\p{M}]+/u));
  return result.full.toLowerCase().split(/[^\p{L}\p{M}]+/u).filter((word) => word.length > 1 && !known.has(word)).length;
};

function judge(result, normal) {
  const notes = [];
  if (!result.touched.length && result.state !== 'normal') return ['no request matched, so this is the page as it is'];
  const failed = ['error', 'offline'].includes(result.state);
  const silent = newWords(result, normal) === 0;
  if (result.state === 'slow' && !result.waiting && silent) notes.push('nothing shows that data is still on its way');
  if (failed && result.waiting) notes.push(`still "loading" after ${SETTLE / 1000} s: nobody is told that it failed`);
  if (failed && !result.waiting && silent) notes.push('no message: what did not load is simply not there');
  if (failed && !result.retry) notes.push('no button to try again was recognised');
  if (result.state === 'empty' && result.waiting) notes.push('still "loading" although the answer was an empty list');
  if (result.state === 'empty' && !result.waiting && silent && result.full.length < normal.full.length) notes.push('the list is gone and nothing explains it: say what belongs here and how to start');
  if (result.extra > normal.extra) notes.push(`${result.extra} px wider than the window: ${result.culprits.join(', ')}`);
  if (result.cut.length > normal.cut.length) notes.push(`text cut off: ${result.cut.map((text) => `"${text}"`).join(', ')}`);
  for (const problem of result.problems) if (!normal.problems.includes(problem)) notes.push(`script error: ${problem}`);
  return notes;
}

await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: { api: { type: 'string' }, states: { type: 'string', default: 'slow,error,offline,empty,long' }, width: { type: 'string', default: '390' }, out: { type: 'string', default: 'ux-audit/states' }, eval: { type: 'string' }, lang: { type: 'string' }, cookie: { type: 'string', multiple: true, default: [] }, profile: { type: 'string' }, browser: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) {
    throw new UserError(error.message);
  }
  const { values, positionals: [url] } = parsed;
  if (values.help || !url) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  const states = values.states.split(',').map((name) => name.trim()).filter(Boolean);
  const unknown = states.filter((name) => !STATES[name] || name === 'normal');
  if (unknown.length) throw new UserError(`--states takes slow, error, offline, empty and long (got ${unknown.join(', ')}).`);
  const width = Number(values.width);
  if (!(width >= 240 && width <= 3840)) throw new UserError('--width needs a number from 240 to 3840.');
  const out = resultPath(values.out);
  fs.mkdirSync(out, { recursive: true });
  const browser = await launch({ browser: values.browser, profile: values.profile });
  try {
    const results = await Promise.all(['normal', ...states].map((state) => look(browser, url, state, { api: values.api, width, out, lang: values.lang, cookies: values.cookie, code: values.eval })));
    const [normal] = results;
    await drawSheets(browser, { folder: out, name: 'states', columns: width < 700 ? 6 : 3, cells: results.map(({ state }) => ({ image: path.join(out, `${state}.png`), badge: state, text: STATES[state] })) });

    const lines = ['# When the data does not come', '', `\`${url}\` at ${width} px. Look at [states.jpg](states.jpg) first; the notes are only what a script can see. Only loading was tried: what happens when saving or sending fails, \`flow-walk.mjs\` finds out.`, '',
      normal.touched.length ? `The page fetched: ${normal.touched.map((name) => `\`${name}\``).join(', ')}.` : `**The page fetched nothing by script${values.api ? ` whose address contains "${values.api}"` : ''}.** Its data comes with the HTML, so these states have to be made on the server: ask for a test account with no data, or for a switch.`, ''];
    for (const result of results) {
      const notes = judge(result, normal);
      lines.push(`## ${result.state}: ${STATES[result.state]}`, '', ...(result.state === 'normal' ? [] : notes.length ? notes.map((note) => `- ${note}`) : ['- nothing a script would object to']), `- On the screen: "${result.text}"`, '');
    }
    fs.writeFileSync(path.join(out, 'states.md'), `${lines.join('\n')}\n`);
    for (const result of results.slice(1)) console.log(`${result.state.padEnd(8)} ${judge(result, normal).join('; ') || 'nothing a script would object to'}`);
    console.log(`→ ${path.relative(process.cwd(), path.join(out, 'states.jpg'))} to look at, states.md`);
  } finally {
    await browser.close();
  }
  return 0;
});
