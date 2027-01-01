// flow-walk.mjs on a small site that exists twice: once with a fault in every step, once in Burmese with none.
// Each run has to find exactly what was planted. And step.mjs, which goes the same pages one press at a time.
// What needs a browser is skipped on a machine that has none.
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { findBrowser } from '../skills/ui-ux-audit/scripts/lib/browser.mjs';
import { compareWrites, isOwn, looksLikeTest, readFlows } from '../skills/ui-ux-audit/scripts/lib/flow.mjs';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '../skills/ui-ux-audit/scripts');
// Spaces and other scripts in a path are normal on the machines of the people who use this.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flow walk လမ်း '));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));
const noBrowser = (() => { try { return findBrowser() ? false : 'no browser'; } catch { return 'no browser'; } })();

async function run(args, expected = 0, script = 'flow-walk.mjs', env = {}) {
  const { code, stdout, stderr } = await new Promise((resolve) => {
    execFile(process.execPath, [path.join(scripts, script), ...args], { cwd: tmp, encoding: 'utf8', timeout: 400_000, env: { ...process.env, ...env } }, (error, out, err) => resolve({ code: error ? error.code : 0, stdout: out, stderr: err }));
  });
  assert.equal(code, expected, `${script} ${args.join(' ')}\n${stdout}\n${stderr}`);
  assert.ok(!/\n\s+at .+:\d+:\d+/.test(stderr), `an expected problem must not print a stack trace\n${stderr}`);
  return stdout + stderr;
}
const write = (name, data) => { fs.writeFileSync(path.join(tmp, name), typeof data === 'string' ? data : JSON.stringify(data)); return name; };
const read = (name) => fs.readFileSync(path.join(tmp, name), 'utf8');

// ------------------------------------------------------------------------------------------------ the site

const WORDS = {
  bad: {
    lang: 'en', tools: 'Tools', ladders: 'Ladders', ladder: 'Step ladder', saw: 'Hand saw', free: 'Free today', reserve: 'Reserve', name: 'Name', phone: 'Phone', send: 'Send', sending: 'Sending…',
    thanks: 'Thank you', failed: 'This was not sent. Please try again.', pay: 'Mark as paid', paid: 'Paid', unpaid: 'That did not work. It is not paid yet.', rules: 'Rules', agree: 'I agree', agreed: 'Noted', cookies: 'This site counts its visitors.', note: 'Leave a note', words: 'Your note',
  },
  // The gaps between the phrases are zero-width spaces, as on a page that is set well. The flow file has none.
  good: {
    lang: 'my', tools: 'ကိရိယာ\u200bများ', ladders: 'လှေကား\u200bများ', ladder: 'ခေါက်\u200bလှေကား', saw: 'လက်\u200bလွှ', free: 'ဒီနေ့\u200b အားသည်', reserve: 'ကြိုတင်\u200bယူမည်', name: 'အမည်', phone: 'ဖုန်း\u200bနံပါတ်', send: 'ပို့မည်', sending: 'ပို့\u200bနေသည်…',
    thanks: 'ကျေးဇူး\u200bတင်ပါသည်', failed: 'မပို့ရ\u200bသေးပါ။ ထပ်\u200bစမ်းကြည့်ပါ။', pay: 'ငွေပေးပြီးဟု\u200b မှတ်မည်', paid: 'ငွေပေးပြီး', unpaid: 'မမှတ်ရ\u200bသေးပါ။ ထပ်\u200bစမ်းကြည့်ပါ။', rules: 'စည်းကမ်း\u200bများ', agree: 'သဘောတူသည်', agreed: 'မှတ်ပြီးပါပြီ', cookies: 'လာရောက်သူ\u200bအရေအတွက်ကို ရေတွက်\u200bသည်။', note: 'စာ\u200bချန်ထားမည်', words: 'သင့်စာ',
  },
};
const STYLE = '*{box-sizing:border-box}body{margin:0;padding:20px;font:18px/1.9 sans-serif;color:#222}input{display:block;width:100%;padding:10px;font:inherit}button,.button{display:inline-block;margin:12px 0;padding:10px 18px;border:1px solid #333;background:#fff;font:inherit;cursor:pointer}[aria-pressed=true]{background:#222;color:#fff}.bar{position:fixed;left:0;right:0;bottom:0;height:150px;padding:20px;background:#222;color:#fff}.long{height:1100px}';
const page = (t, body, script = '') => `<!doctype html><html lang="${t.lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${t.tools}</title><style>${STYLE}</style><main>${body}</main>${script}</html>`;

/** Runs in the page. The two sites differ only where `good` stands. */
function app(good, t, home) {
  const main = document.querySelector('main');
  const say = document.getElementById('say');
  const ask = async (method, to, body) => { const answer = await fetch(to, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (!answer.ok) throw new Error('refused'); return answer.json(); };
  let kind = '';
  const list = () => {
    if (good) kind = new URLSearchParams(location.search).get('kind') ?? ''; // the bad one has forgotten it when people come back
    const names = kind ? [t.ladder] : [t.ladder, t.saw];
    main.innerHTML = `<h1>${t.tools}</h1><button id="kind" aria-pressed="${!!kind}">${t.ladders}</button><ul>${names.map((name) => `<li><a href="${home}/ladder">${name}</a></li>`).join('')}</ul>`;
    document.getElementById('kind').onclick = () => { kind = kind ? '' : 'ladders'; if (good) history.replaceState(null, '', kind ? '?kind=ladders' : location.pathname); list(); document.getElementById('kind').focus(); };
    for (const link of main.querySelectorAll('a')) link.onclick = (event) => { event.preventDefault(); history.pushState(null, '', link.href); draw(); if (good) main.querySelector('h1').focus(); };
  };
  const tool = () => {
    main.innerHTML = `<h1 tabindex="-1">${t.ladder}</h1>${good ? `<p>${t.free}</p><button id="reserve">${t.reserve}</button>` : `<div class="button" id="reserve">${t.reserve}</div>`}<form hidden><label>${t.name}<input name="name"></label><label>${t.phone}<input name="phone"></label><button>${t.send}</button></form>`;
    const form = main.querySelector('form');
    const key = good ? String(Math.random()) : undefined; // a second press after a lost answer is the same order
    document.getElementById('reserve').onclick = () => { form.hidden = false; };
    form.onsubmit = async (event) => {
      event.preventDefault();
      const button = form.querySelector('button');
      if (good) { button.disabled = true; say.textContent = t.sending; }
      try {
        const { number } = await ask('POST', '/api/reservations', { name: form.name.value, phone: form.phone.value, key });
        main.innerHTML = `<h1>${t.ladder}</h1><p id="state">${number}</p><button id="pay">${t.pay}</button>`;
        say.textContent = t.thanks;
        document.getElementById('pay').onclick = pay;
      } catch { say.textContent = t.failed; if (!good) form.reset(); }
      button.disabled = false;
    };
  };
  const pay = async ({ target }) => {
    const done = () => { document.getElementById('state').textContent = t.paid; };
    if (!good) { done(); target.disabled = true; ask('PUT', '/api/paid', { paid: true }).catch(() => {}); return; }
    target.disabled = true;
    say.textContent = t.sending;
    try { await ask('PUT', '/api/paid', { paid: true }); done(); say.textContent = t.paid; } catch { say.textContent = t.unpaid; target.disabled = false; }
  };
  const draw = () => { say.textContent = ''; if (location.pathname.endsWith('/ladder')) tool(); else { kind = ''; list(); } };
  addEventListener('popstate', draw);
  draw();
}

async function openSite() {
  const db = { reservations: new Map(), notes: new Map(), written: [] };
  const server = http.createServer((request, response) => {
    let raw = '';
    request.on('data', (part) => { raw += part; });
    request.on('end', () => {
      const { pathname } = new URL(request.url, 'http://x');
      const [, side, place, number] = pathname.split('/');
      const t = WORDS[side];
      const good = side === 'good';
      const html = (text) => { response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); response.end(text); };
      const json = (value) => setTimeout(() => { response.writeHead(200, { 'content-type': 'application/json' }); response.end(JSON.stringify(value)); }, 60);
      if (request.method !== 'GET') db.written.push(`${request.method} ${pathname}`);
      if (pathname === '/api/reservations') {
        const { key = `new ${db.reservations.size}` } = JSON.parse(raw);
        if (!db.reservations.has(key)) db.reservations.set(key, 101 + db.reservations.size);
        return json({ number: `R-${db.reservations.get(key)}` });
      }
      if (pathname === '/api/paid') return json({ ok: true });
      if (!t) { response.writeHead(404); return response.end(); }
      if (place === 'rules') return html(page(t, `<h1>${t.rules}</h1><div class="long"></div><button onclick="document.getElementById('say').textContent = '${t.agreed}'">${t.agree}</button><p id="say" role="status"></p>${good ? '<div style="height:170px"></div>' : ''}<div class="bar">${t.cookies}</div>`));
      // A classic form: the good one carries a number that counts only once, so that both presses lead to the same page, and
      // goes to another address, so that Back finds it when the connection breaks.
      if (place === 'note' && request.method === 'POST') {
        const once = good ? new URLSearchParams(raw).get('once') : `new ${db.notes.size}`;
        if (!db.notes.has(once)) db.notes.set(once, db.notes.size + 1);
        response.writeHead(303, { location: `/${side}/note/${db.notes.get(once)}` });
        return response.end();
      }
      if (place === 'note') return html(page(t, number ? `<h1>${t.thanks}</h1>` : `<h1>${t.note}</h1><form method="post"${good ? ` action="/${side}/note/send"` : ''}><input type="hidden" name="once" value="${Math.random()}"><label>${t.words}<input name="words"></label><button>${t.send}</button></form>`));
      return html(page(t, '', `<p id="say" role="status"></p><script>(${app})(${good}, ${JSON.stringify(t)}, '/${side}')</script>`));
    });
  });
  await new Promise((resolve) => { server.listen(0, resolve); });
  return { db, origin: `http://localhost:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } };
}

/** The same three tasks for both sites, in their own words. */
function flowsOf(origin, side) {
  const t = Object.fromEntries(Object.entries(WORDS[side]).map(([key, text]) => [key, text.replaceAll('\u200b', '')]));
  return {
    start: `${origin}/${side}`,
    flows: [
      { name: 'Reserve', steps: [
        { press: t.ladders, sees: t.ladder },
        { press: t.ladder, sees: t.free },
        { press: t.reserve, sees: t.phone },
        { type: { [t.name]: 'Su Su', [t.phone]: '09 123 456' }, press: t.send, sees: [t.thanks, 'R-1'] },
        { press: t.pay, sees: t.paid },
      ] },
      { name: 'Agree', steps: [{ open: `/${side}/rules`, press: t.agree, sees: t.agreed }] },
      { name: 'Note', steps: [{ open: `/${side}/note`, type: { [t.words]: 'Water the fern' }, press: t.send, sees: t.thanks }] },
    ],
  };
}

/**
 * Three pages that a press leads to. In /bad each is another one for people who open its address: the head has gone after
 * "Get started", the server does not know /prices, and who is signed in is known only to the window it happened in.
 */
async function openShop() {
  const HEAD = '<header><button aria-label="Find a tool">⌕</button><a href="#">Basket 0</a><a href="login">Log in</a></header>';
  const written = [];
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://x');
    const [, side, place = ''] = pathname.split('/');
    const good = side === 'good';
    const signedIn = /who=su/.test(request.headers.cookie ?? '');
    const html = (body, status = 200) => { response.writeHead(status, { 'content-type': 'text/html; charset=utf-8' }); response.end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Tools</title>${body}</html>`); };
    if (request.method !== 'GET') {
      written.push(`${request.method} ${pathname}`);
      response.writeHead(200, { 'content-type': 'application/json', ...(good ? { 'set-cookie': 'who=su; Path=/' } : {}) });
      return response.end('{}');
    }
    if (place === '') return html(`${HEAD}<main><h1>Borrow a tool</h1><p><a id="start" href="/${side}/home">Get started</a></p><p><a id="prices" href="/${side}/prices">Prices</a></p></main>
      <script>
        const go = (id, words, bare) => { document.getElementById(id).onclick = (event) => { event.preventDefault(); history.pushState(null, '', event.target.href); if (bare) document.querySelector('header').remove(); document.querySelector('main').innerHTML = words; }; };
        go('start', '<h1>All tools</h1><p>Ladder</p>', ${!good}); go('prices', '<h1>Prices</h1><p>One month 9,000</p>');
        onpopstate = () => location.reload();
      </script>`);
    if (place === 'pay') return html(`${HEAD}<main><h1>Pay</h1><label><input type="radio" name="how" checked> Card</label><label><input type="radio" name="how" id="cash"> Cash</label><label>Town <input value="Yangon"></label><button onclick="document.querySelector('[name=how]').checked = true">Sum</button><label>စကားဝှက် <input type="password"></label><button onclick="fetch('http://pay.shop.example.com/now', { method: 'POST', body: '{}' })">Pay now</button></main>`);
    if (place === 'home') return html(`${HEAD.replace('Basket 0', 'Basket 2')}<main><h1>All tools</h1><p>Ladder</p></main>`);
    if (place === 'prices') return good ? html(`${HEAD}<main><h1>Prices</h1><p>One month 9,000</p></main>`) : html('<h1>Not found</h1>', 404);
    if (place === 'login') return html(`<main><h1>Log in</h1><form><label>Phone <input name="phone"></label><button>Log in now</button></form></main>
      <script>document.querySelector('form').onsubmit = async (event) => { event.preventDefault(); await fetch('/${side}/session', { method: 'POST', body: '{}' }); ${good ? "location.href = 'me';" : "sessionStorage.who = 'su'; location.href = 'me';"} };</script>`);
    return html(`<main><h1>Please log in</h1></main><script>if (${signedIn} || sessionStorage.who) document.querySelector('main').innerHTML = '<h1>Your tools</h1><p>Ladder until Friday</p>';</script>`);
  });
  await new Promise((resolve) => { server.listen(0, resolve); });
  return { written, origin: `http://localhost:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } };
}

// ------------------------------------------------------------------------------------------------ the tests

describe('flow-walk.mjs', { concurrency: 3 }, () => {
  test('the example can be read again, and every mistake in a flow file is named in one sentence', async () => {
    const example = write('example.json', (await run(['--example'])));
    assert.equal(readFlows(path.join(tmp, example)).flows.length, 2);
    const wrong = async (name, data, says, more = []) => assert.match(await run([write(name, data), ...more], 2), says);
    const flow = (...steps) => ({ start: 'http://localhost:1/', flows: [{ name: 'Pay', steps }] });
    await Promise.all([
      run(['nowhere.json'], 2).then((text) => assert.match(text, /No such file: nowhere\.json/)),
      wrong('broken.json', '{ "flows": [', /is not JSON/),
      wrong('empty.json', { flows: [] }, /"flows" is empty/),
      wrong('typo.json', flow({ pres: 'Pay' }), /"Pay", step 1 has an unknown key "pres"\. Is it "press"\?/),
      wrong('alone.json', flow({ in: 'Ladder' }), /"in" says where to find what "press" or "type" names/),
      wrong('start.json', { flows: [{ name: 'Pay', steps: [{ press: 'Pay' }] }] }, /has no place to begin/),
      wrong('view.json', flow({ press: 'Pay' }), /--view takes phone, desktop or a size/, ['--view', 'tablet']),
      wrong('flow.json', flow({ press: 'Pay' }), /No flow is called "Reserve"\. There is "Pay"/, ['--flow', 'Reserve']),
      wrong('shop.json', { ...flow({ press: 'Pay' }), start: 'https://shop.example.com/' }, /does not look like a test system[\s\S]*--yes/),
    ]);
  });

  test('a test system is known by its address, and what belongs to a site by its name', () => {
    for (const address of ['http://localhost:3000/', 'http://192.168.1.20/', 'http://[::1]:80/', 'https://staging.shop.com/', 'https://shop-dev.agency.co.uk/x', 'http://shop.test/', 'file:///x.html']) assert.ok(looksLikeTest(address), address);
    for (const address of ['https://shop.com/', 'https://dev.to/', 'https://www.stage.com/', 'https://8.8.8.8/', 'https://shop.com/?staging']) assert.ok(!looksLikeTest(address), address);
    const setup = { origins: new Set(['https://www.shop.co.uk']) };
    assert.ok(isOwn(setup, 'https://api.shop.co.uk/orders'));
    assert.ok(!isOwn(setup, 'https://api.other.co.uk/orders'));
    assert.ok(isOwn({ ...setup, api: 'other.co.uk' }, 'https://api.other.co.uk/orders'));
  });

  test('two requests are the same when only a key differs that is made up for every press', () => {
    const one = { method: 'POST', path: '/orders', body: '{"tool":"ladder","key":"0f8b1c2d-aaaa-4bbb-8ccc-1234567890ab"}' };
    assert.ok(compareWrites(one, { ...one, body: one.body.replace('0f8b', '77aa') }).same);
    assert.deepEqual(compareWrites({ ...one, body: '{"id":5,"on":true}' }, { ...one, body: '{"id":5,"on":false}' }), { same: false, record: true });
    assert.deepEqual(compareWrites({ ...one, path: '/orders/5' }, { ...one, path: '/orders/6' }), { same: false, record: false });
  });

  test('a page that a press leads to is held against the same page opened by its address', { skip: noBrowser }, async (context) => {
    const site = await openShop();
    context.after(site.close);
    const flowsFor = (side) => ({ start: `${site.origin}/${side}/`, flows: [
      { name: 'Begin', steps: [{ press: 'Get started', sees: 'All tools' }] },
      { name: 'Prices', steps: [{ press: 'Prices', sees: 'One month' }] },
      { name: 'My tools', steps: [{ open: `/${side}/login`, type: { Phone: '09 123 456' }, press: 'Log in now', sees: 'Your tools' }] },
    ] });
    const [bad, good] = await Promise.all(['bad', 'good'].map(async (side) => {
      const said = await run([write(`shop ${side}.json`, flowsFor(side)), '--out', `shop ${side}`, '--no-trouble', '--no-keyboard']);
      return { said, report: read(`shop ${side}/flows.md`), flows: JSON.parse(read(`shop ${side}/flows.json`)).flows };
    }));
    const found = ({ flows }) => flows.map(({ findings }) => findings.map(({ step, kind }) => `${step} ${kind}`).join(' '));
    assert.deepEqual(found(bad), ['1 frame', '1 address', '1 address'], bad.report);
    assert.match(bad.report, /after "Get started" the page has no "Find a tool", "Basket 2", "Log in"\.\*\*/);
    assert.match(bad.report, /\/bad\/prices is another page when it is opened by its address\.\*\* After "Prices" it is "Prices"\. In a window of its own comes "Not found", answered 404\./);
    assert.match(bad.report, /After "Log in now" it is "Your tools"\. In a window of its own comes "Please log in"\./);
    assert.match(bad.report, /\[after the press\]\(1-begin\/01-get-started-came\.png\), \[opened by its address\]\(1-begin\/01-get-started-address\.png\)/);
    assert.ok(fs.existsSync(path.join(tmp, 'shop bad/1-begin/01-get-started-address.png.boxes.json')));
    // A basket that has filled meanwhile is the same button, and nobody is signed out by a second window.
    assert.deepEqual(found(good), ['', '', ''], good.report);
    assert.match(good.report, /Opened once more by its address, in a window of its own: \/good\/home \(step 1\)\. It is the same page/);
    assert.match(good.report, /\/good\/me \(step 1\)\. It is the same page/);
    for (const side of ['bad', 'good']) assert.equal(site.written.filter((one) => one === `POST /${side}/session`).length, Number((side === 'bad' ? bad : good).report.match(/POST \/\w+\/session \((\d+) times?\)/)[1]));
  });

  test('step.mjs asks first what should come, and says what came, what has gone and what was never pressed', { skip: noBrowser }, async (context) => {
    const [shop, site] = await Promise.all([openShop(), openSite()]);
    context.after(shop.close);
    context.after(site.close);
    const step = (out) => async (args, code = 0) => (await run([...args, '--out', out], code, 'step.mjs')).replace(/ {2,}/g, ' ');
    const [customer, counter] = [step('steps customer'), step('steps counter')];
    context.after(() => Promise.all([customer, counter].map((one) => one(['end']).catch(() => {}))));
    assert.match(await customer(['press', 'Get started'], 2), /First say what should come, and what should stay: --expect/);
    assert.match(await customer(['look'], 2), /No browser is open here/);
    assert.match(await customer(['pres', 'Pay', '--expect', 'x'], 2), /There is no step "pres"\. There are open, press, type/);
    assert.match(await customer(['press', 'Get', 'started', '--expect', 'x'], 2), /"press" takes 1 word or sentence, not 2/);

    // Two people at the same time, each with a browser that stays open.
    const ways = await Promise.allSettled([
      (async () => {
        const first = await customer(['open', `${shop.origin}/bad/`]);
        assert.match(first, /in the bars "Find a tool", "Basket 0", "Log in"\n to press "Get started", "Prices"\n/);
        const second = await customer(['press', 'Get started', '--expect', 'the list of tools', '--stays', 'Basket, my place']);
        assert.match(second, /^02 press "Get started"\n expected the list of tools; stays: Basket, my place\n came \/bad\/home, "All tools"\n/);
        assert.match(second, /gone from the bars: "Find a tool", "Basket 0", "Log in"\n/);
        assert.match(second, /stays "Basket" stood there and does not any more · "my place" is no word of this page/);
        assert.match(second, /by address it has "Find a tool", "Basket 2", "Log in", and here they are missing\n/);
        assert.match(await customer(['back', '--expect', 'the first page']), /as you left yes\n[\s\S]*is it what you expected/);
        assert.match(await customer(['press', 'Prices', '--expect', 'the prices']), /by address another page: "Not found", answered 404/);
        assert.match(await customer(['go', '/bad/pay', '--expect', 'how I can pay']), /preset chosen: "Card" · filled in: "Yangon" in "Town"\n[\s\S]*Is the preset what this person came for\?/);
        const cash = await customer(['press', 'Cash', '--expect', 'cash instead of the card']);
        assert.match(cash, /new now chosen: "Cash" · no longer: "Card"\n[\s\S]*is it what you expected/);
        assert.doesNotMatch(cash, /gone/);
        assert.match(await customer(['press', 'Sum', '--expect', 'the sum, still in cash']), /new now chosen: "Card"\n gone no longer chosen: "Cash"\n[\s\S]*Something has gone/);
        assert.match(await customer(['type', 'စကားဝှက်', 'open-sesame']), /type "စကားဝှက်" "…"\n typed "••••••••" in "စကားဝှက်"/);
        assert.match(await customer(['press', 'Pay now', '--expect', 'paid']), /held back POST http:\/\/pay\.shop\.example\.com\/now\. That is no test system/);
        assert.match(await customer(['press', 'Pay later', '--expect', 'a date'], 1), /stuck no control "Pay later" on "Pay", \/bad\/pay\. There is .*"Pay now"[\s\S]*Take the words that stand there/);
        const last = await customer(['end']);
        assert.match(last, /^10 steps, 4 pages\./);
        assert.match(last, /never pressed in the bars: "Find a tool", "Basket 0", "Log in"/);
        assert.doesNotMatch(last, /"(Get started|Prices|Pay now)"/);
        assert.match(await customer(['look'], 2), /No browser is open here/);
      })(),
      (async () => {
        await counter(['open', `${site.origin}/bad/note`, '--keep', '--view', 'desktop']);
        assert.match(await counter(['type', 'Your note', 'Water the fern']), /typed "Water the fern" in "Your note"/);
        assert.match(await counter(['press', 'Send', '--expect', 'thank you']), /came \/bad\/note, "Leave a note"\n held back POST \S+\/bad\/note\. --keep sends nothing/);
        assert.deepEqual(site.db.written, []);
        assert.match(await counter(['press', 'Send', '--expect', 'thank you', '--send']), /came \/bad\/note\/1, "Thank you"\n[\s\S]*sent POST \/bad\/note 303/);
        assert.deepEqual(site.db.written, ['POST /bad/note']);
        await counter(['go', '/bad/rules', '--expect', 'the rules']);
        assert.match(await counter(['press', 'I agree', '--expect', 'noted'], 1), /"I agree" lies under "This site counts its visitors\."[\s\S]*Everybody else is stuck here too/);
        assert.match(await counter(['press', 'Rules', '--expect', 'nothing']), /came nothing: no new word, no other address, nothing asked of the server/);
        await counter(['go', '/bad', '--expect', 'the tools']);
        assert.match(await counter(['press', 'Ladders', '--expect', 'only ladders']), /new now chosen: "Ladders"( · no longer: "[^"]+")?\n gone from the page: "Hand saw"\n/);
        await counter(['press', 'Step ladder', '--expect', 'the ladder', '--stays', 'Ladders']);
        assert.match(await counter(['back', '--expect', 'still only ladders']), /as you left no: "Ladders" is no longer chosen/);
      })(),
    ]);
    for (const { reason } of ways) if (reason) throw reason;
    const log = read('steps customer/steps.txt');
    assert.equal(log.match(/^\d\d {2}\w+/gm).length, 10, log);
    assert.doesNotMatch(log, /open-sesame/);
    for (const name of ['02-before.png', '02.png', '02-address.png', '02.png.boxes.json', '01-page.png']) assert.ok(fs.existsSync(path.join(tmp, 'steps customer', name)), name);
  });

  test('the browser of step.mjs stays when the other side hangs up first, and when it ends by itself the next call says why', { skip: noBrowser }, async (context) => {
    const shop = await openShop();
    context.after(shop.close);
    // It hears late that its words went out, as a busy Windows does it, and it falls as soon as there is a file named "fall".
    write('late.mjs', `import fs from 'node:fs';
      if (process.send) {
        const send = process.send;
        process.send = function (words, done) { return send.call(this, words, (error) => setTimeout(done, 300, error)); };
        setInterval(() => { if (fs.existsSync('fall')) throw new Error('planted'); }, 50);
      }`);
    const step = (args, code) => run([...args, '--out', 'steps late'], code, 'step.mjs', { NODE_OPTIONS: '--import=./late.mjs' });
    context.after(() => step(['end']).catch(() => {}));
    await step(['open', `${shop.origin}/good/`]);
    await sleep(1000);
    assert.match(await step(['look']), /in the bars +"Find a tool"/);
    write('fall', '');
    for (let i = 0; i < 100 && !/"gone":.*\}$/.test(read('steps late/browser.json')); i += 1) await sleep(100);
    assert.match(await step(['look'], 2), /The browser that was open here has ended by itself: Error: planted at .*late\.mjs.*\n`node step\.mjs open <address>` opens a new one/);
    assert.match(await step(['look'], 2), /No browser is open here/);
  });

  for (const [side, expected] of [
    ['bad', { Reserve: ['5 claim', '4 records', '4 records', '4 lost', '2 sees', '3 keyboard', '4 slow', '2 back', '2 focus'], Agree: ['1 stops'], Note: ['1 records', '1 records', '1 back'] }],
    ['good', { Reserve: [], Agree: [], Note: [] }],
  ]) {
    test(side === 'bad' ? 'every planted fault is found, and nothing else' : 'the same site without the faults, in Burmese, stays silent', { skip: noBrowser }, async (context) => {
      const site = await openSite();
      context.after(site.close);
      const said = await run([write(`${side}.json`, flowsOf(site.origin, side)), '--out', `out ${side}`, '--test', `${side}.spec.mjs`]);
      const { flows } = JSON.parse(read(`out ${side}/flows.json`));
      const report = read(`out ${side}/flows.md`);
      assert.deepEqual(Object.fromEntries(flows.map(({ name, findings }) => [name, findings.map(({ step, kind }) => `${step} ${kind}`)])), expected, report);
      for (const { folder, findings } of flows) for (const { pictures } of findings) for (const picture of pictures) assert.ok(picture.startsWith(folder) && fs.existsSync(path.join(tmp, `out ${side}`, picture)), picture);
      assert.ok(fs.readdirSync(path.join(tmp, `out ${side}`)).some((name) => /^flows(-1)?\.jpg$/.test(name)));

      const row = (words) => report.split('\n').find((line) => line.includes(words) && line.includes('<br>')) ?? '';
      const tests = read(`${side}.spec.mjs`);
      assert.equal(spawnSync(process.execPath, ['--check', path.join(tmp, `${side}.spec.mjs`)]).status, 0, tests);
      if (side === 'bad') {
        assert.match(row('POST /api/reservations'), /\*\*2 requests, 2 records\*\* \(R-1\d\d, R-1\d\d\).*nothing shows that it was pressed.*says "This was not sent\. Please try again\."; \*\*"Name", "Phone" are empty\*\*/);
        assert.match(row('POST /api/reservations'), /the page says "This was not sent\. Please try again\."; \*\*pressed again, there are two records\*\* \(R-1\d\d, R-1\d\d\)/);
        assert.match(row('POST /bad/note'), /the browser shows its own error page; \*\*Reload sends it again, there are two records\*\*/);
        assert.match(report, /Back leads past the form after the connection was gone/);
        assert.match(row('PUT /api/paid'), /\*\*looks as if it had worked: "Paid"\*\*, gone after a reload/);
        assert.match(report, /"Free today" should stand there and does not/);
        assert.match(report, /Tab never reaches "Reserve"/);
        assert.match(report, /after Back \/bad is not as it was left\.\*\* "Ladders" is no longer chosen/);
        assert.match(report, /"I agree" lies under "This site counts its visitors\."/);
        assert.doesNotMatch(tests, /test\("(Reserve|Agree)"/, 'a flow that does not work yet is no test');
        assert.match(said, /✖ step 5: "Mark as paid"/);
      } else {
        assert.match(row('POST /api/reservations'), /one request \| shows "ပို့နေသည်…".*says "မပို့ရသေးပါ။ ထပ်စမ်းကြည့်ပါ။"; what was typed stays; pressing again sends it/);
        assert.match(row('POST /api/reservations'), /pressed again, one record \(R-1\d\d\)/);
        assert.match(row('POST /good/note'), /Reload sends it again, one record/);
        assert.match(row('POST /good/note'), /2 requests, one record \(\/good\/note\/\d+\).*after Back what was typed is still there/);
        assert.match(report, /every page came back as it was left/);
        assert.match(tests, /getByRole\("button", \{ name: "ကြိုတင်ယူမည်", exact: true \}\)/);
        assert.match(said, /nothing broke and nothing stood out/);
      }
      // The refusals are made in the browser: no more reaches the server than the script says it has sent.
      const [, really] = report.match(/The last run sent to the server: (.*)\. Remove/);
      for (const [, what, times] of really.matchAll(/((?:POST|PUT) \S+) \((\d+) times?\)/g)) assert.equal(site.db.written.filter((one) => one === what).length, Number(times), what);
    });
  }
});
