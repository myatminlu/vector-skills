// Walks through the real pages of an app and writes down what the server gets, what the page says and where the app goes.
const { phone } = globalThis, native = require('./native'), fs = require('node:fs'); // phone.js runs before
let rn, screen, start, last;
const say = (phone.say = (line) => write(`${((Date.now() - start) / 1000).toFixed(1).padStart(6)} s  ${line}\n`));
function write(text) { // process.stdout would lose the end when Jest is forced to stop
  for (let left = Buffer.from(text); left.length;) try { left = left.subarray(fs.writeSync(1, left)); } catch (error) { if (error.code !== 'EAGAIN') throw error; }
}
// A promise that the app does not catch: nobody hears of it on a phone. Jest would call the walk failed, here it is a line in the record
require('node:vm').runInThisContext('process').removeAllListeners('unhandledRejection').on('unhandledRejection', (error) => say(`(the app does not catch: ${error?.message ?? error})`));

// ---- THE SERVER. server.routes['POST /things/:id'] = ({ id, body }) => the answer. It refuses with: throw { status: 409, data: {} }
// server.next('POST /things/:id', { wait: 1500 }) is for the next such request. With { answer: 'never' }, { answer: 'cut' } or { answer: 504 } the server
// does its work, but the app hears nothing, loses the connection or gets an error. { work: false, answer: 500 }: the server does nothing.
const server = { routes: {}, plans: {}, next(route, plan) { (this.plans[route] ??= []).push(plan); } };
beforeEach(() => { server.plans = {}; });
async function fetchStandIn(input, init = {}) {
  const { method = 'GET', signal } = input.method ? input : init, sent = input.method ? await input.text() : init.body; // axios sends a Request
  const { pathname, search, searchParams, host } = new URL(input.url ?? input), line = `${method.toUpperCase()} ${pathname}`;
  const match = (route) => line.match(`^${route.replace(' ', ' .*').replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`); // any path that ends like the route
  const route = Object.keys(server.routes).find(match), { wait: ms = 50, answer, work = true } = server.plans[route]?.shift() ?? {};
  let status = route ? 200 : 404, data = {}, body = sent;
  try { body = JSON.parse(sent); } catch {} // a form is not JSON
  say(`-> ${line}${search} ${typeof sent === 'string' ? sent : sent ? '(a form)' : ''}${route ? '' : ` NO ROUTE FOR THIS (${host})`}`);
  if (route && work) try { data = server.routes[route]({ ...match(route).groups, ...Object.fromEntries(searchParams), body }); } catch (no) {
    ({ status = 500, data = {} } = no);
    if (!no.status) say(`   MISTAKE IN YOUR OWN ROUTE: ${no.message}`);
  }
  await new Promise((go, stop) => {
    signal?.addEventListener('abort', () => stop(signal.reason));
    if (answer !== 'never') setTimeout(go, ms);
  }).catch((reason) => { say(`   the app gives up on ${line}`); throw reason; });
  if (answer || data === undefined) [status, data] = [answer ?? 204, {}];
  say(`<- ${status} for ${line}`);
  if (status === 'cut') throw new TypeError('Network request failed');
  return new Response(status === 204 ? null : JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
}

// ---- THE PAGE: all that can be read, and in [ ] all that can be pressed or filled in, by that name.
const isBelow = ({ type, props: p = {} }) => type !== 'Text' && (p['aria-hidden'] === true || p.accessibilityElementsHidden || p.importantForAccessibility === 'no-hide-descendants'); // a page under this one
function parts(node) {
  if (typeof node === 'string') return [{ name: node }];
  const { type, props: p } = node, { disabled, checked, selected } = p.accessibilityState ?? {};
  const inner = native.seen(node).filter((one) => !isBelow(one)).flatMap(parts).map((one) => (one.press && native.shut(node) ? { ...one, off: true } : one));
  const name = inner.filter((one) => !one.field).map((one) => one.name).join(type === 'Text' ? '' : ' '), pressable = inner.filter((one) => one.press);
  const also = [p.accessibilityLabel, p['aria-label'], p.alt, p.label, p.title, p.text, p.contentDescription].find((one) => typeof one === 'string');
  const button = (more) => ({ node, name, also, press: true, off: disabled || p.disabled || p.enabled === false, ...more });
  if (type === 'TextInput') return [button({ name: also ?? p.placeholder, field: true, text: p.value ?? p.defaultValue ?? '', off: p.editable === false })];
  if (p.onClick || p.onPress) return [button({ on: checked ?? selected }), ...pressable];
  if (type === 'Text') return [{ name }, ...pressable];
  const spins = p.refreshing === true || (/ActivityIndicator|Progress|LoadingIndicator/.test(`${type} ${p.part}`) && p.animating !== false);
  return native.read(node, inner, button) ?? [{ name: [also, spins && '(spinner)'].filter(Boolean).join(' ') }, ...inner];
}
const tidy = (list) => list.map((one) => ({ ...one, name: `${one.name ?? ''}`.replace(/\p{Co}/gu, '').replace(/\s+/g, ' ').trim() || one.also || (one.press && '(no name)') })).filter((one) => one.name); // \p{Co}: icons
const covering = () => screen.container.queryAll((one) => (one.type === 'Modal' && one.props.visible !== false) || native.covers(one)).at(-1); // a window over the page
const front = () => phone.alert ?? tidy(parts(covering() ?? screen.container)); // what a person can press now
const without = (list, other) => { const rest = [...other]; return list.filter((one) => !rest.includes(one) || !rest.splice(rest.indexOf(one), 1)); };
function look(all) { // the whole page when it is a new one, else what is new (+) and what is gone (-)
  const { name, params } = phone.navigation?.getCurrentRoute() ?? {};
  const path = screen.getPathnameWithParams?.().replace(/__internal_\w+=[^&]*&?/g, '').replace(/[?&]$/, '') ?? (name ? `${name} ${JSON.stringify(params ?? {})}` : ''); // without a router there is only one place
  const state = (one) => [one.field && `"${one.text}"`, one.off && 'disabled', one.on === true && 'on', one.on === false && 'off'].filter(Boolean).join(', ');
  const old = last, list = [...tidy(parts(screen.container)), ...(phone.alert ?? [])].map((one) => (one.press ? `[${one.name}${state(one) && ` (${state(one)})`}]` : one.name));
  last = { path, list };
  if (all || old?.path !== path) return say(`${`PAGE ${path}`.trim()}\n          ${list.join(' | ')}`);
  for (const [sign, some] of [['+', without(list, old.list)], ['-', without(old.list, list)]]) if (some.length) say(`${sign} ${some.join(' | ')}`);
}

// ---- THE PERSON
const step = (ms) => rn.act(() => jest.advanceTimersByTimeAsync(ms)), user = () => rn.userEvent.setup({ advanceTimers: step });
async function wait(ms) { for (let done = 0; done < ms; done += 100) { await step(100); look(); } } // small steps: the page can change in between
async function doing(text, act) { say(text); await rn.act(() => { act(); }); await wait(200); }
function find(name, nth = 0, kind = 'press') {
  const all = front().filter((one) => one[kind]), want = name.toLowerCase(); // Android shows the title of a Button in capitals
  const by = (test) => all.filter((one) => [one.name, one.also].some((text) => text && test(text.toLowerCase())))[nth];
  const part = by((text) => text === want) ?? by((text) => text.startsWith(want)) ?? by((text) => text.includes(want));
  if (!part) throw new Error(`Nothing to ${kind === 'press' ? kind : 'fill in'} with the name "${name}". There is: ${all.map((one) => one.name).join(' | ')}`);
  return part;
}
async function press(name, times = 1, nth = 0) { // nth: 0 is the first with this name
  const part = find(name, nth);
  for (let i = 1; i <= times; i++) {
    const now = front().find((one) => one.node === part.node && one.id === part.id), no = !now ? ', but it is gone' : now.off ? ', but it is disabled' : '';
    say(`PRESS "${part.name}"${times > 1 ? ` (${i} of ${times})` : ''}${no}`);
    if (!no) await (now.native ? rn.act(() => { now.native(); }) : user().press(now.node)); // "await fireEvent.press" would wait until the app has its answer, and the answer waits for the clock
    look();
  }
  await wait(200);
}
async function type(name, text, options) { // instead of what was there. options: { submitEditing: true } presses return
  const { node, fill } = find(name, 0, 'field');
  if (fill) return doing(`TYPE "${text}" in "${name}"`, () => fill(text));
  say(`TYPE "${text}" in "${name}"`);
  await user().clear(node); await user().type(node, text, options); await wait(100);
}
function tell(events, nativeEvent) { // for native parts that the page shows as <name: events>. events: one name or several, the last part that knows one of them is told
  const keys = [events].flat(), part = screen.container.queryAll((one) => keys.some((key) => one.props[key])).at(-1), event = keys.find((key) => part?.props[key]);
  if (!event) throw new Error(`No part of the page knows ${keys.join(' or ')}`);
  return doing(`TELL ${event} ${JSON.stringify(nativeEvent)}`, () => part.props[event]({ nativeEvent }));
}
const back = () => doing('BACK', () => (phone.alert ? say('   (the alert wants an answer first)') : covering() ? native.close(covering()) : phone.back()));
// Starts the app from zero. target: a path of expo-router, or () => require('../App').default for an app without it. keep: with what the app has
// saved on the phone. first: runs before the app, to save something with the app's own modules. clock: date and time of the phone.
async function open(target, { keep, first, clock } = {}) {
  const router = typeof target === 'string', app = fs.existsSync('src/app') ? './src/app' : './app';
  await rn?.cleanup();
  if (!keep) { phone.saved.clear(); phone.files = {}; }
  jest.resetModules(); jest.resetModules(); // twice: the first one wakes the lazy globals of Expo, and they load parts of the walk before
  jest.useFakeTimers();
  globalThis.uxSetup.forEach((file) => require(file));
  rn = require(router ? 'expo-router/testing-library' : '@testing-library/react-native');
  require('expo');
  if (clock) jest.setSystemTime(new Date(clock)); // only here, the lines above set it back
  Object.defineProperty(globalThis, 'fetch', { configurable: true, writable: true, value: fetchStandIn });
  start = Date.now(); last = phone.navigation = undefined;
  write(`\n==== ${require('react-native').Platform.OS}: ${expect.getState().currentTestName}\n`);
  say(`OPEN ${router ? target : 'the app'} on ${new Date().toString().slice(0, 21)}`);
  await first?.();
  const wrapper = ({ children }) => { if (!last) jest.setSystemTime(start); return children; }; // before SDK 58 renderRouter sets the clock back
  const made = router ? rn.renderRouter(app, { initialUrl: target, wrapper }) : rn.render(require('react').createElement(target()));
  screen = { ...made, ...(await made) }; // with older routers only the promise knows the path
  await wait(1000);
}
module.exports = { server, open, press, type, tell, back, wait, look, say, doing, find, user }; // also: await user().longPress(find('Blue bowl').node)
