/**
 * Drives the Chrome, Edge, Brave or Chromium that is already installed, over the DevTools pipe.
 * No npm packages: Node 20 or newer and one of those browsers is all it needs.
 *
 * Shared by several skills in this collection. Edit the canonical copy (skills/ui-ux-audit/scripts/lib/browser.mjs)
 * and run `python3 scripts/validate-skills.py --sync`.
 *
 *   const browser = await launch();
 *   const page = await browser.newPage({ width: 390, height: 844, scale: 2, mobile: true });
 *   await page.goto('design/index.html');            // a path, file:// or https:// address
 *   const title = await page.evaluate(() => document.title);
 *   await page.screenshot({ path: 'home.png', fullPage: true });
 *   await browser.close();
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const isWin = process.platform === 'win32';
const isMac = process.platform === 'darwin';

/** An expected problem (no browser, bad file, page did not load): print the message, not a stack trace. */
export class UserError extends Error {}

// ------------------------------------------------------------------------------------------------ finding a browser

function onPath(name) {
  const found = spawnSync(isWin ? 'where' : 'which', [name], { encoding: 'utf8' });
  return found.status === 0 ? found.stdout.split(/\r?\n/)[0].trim() : null;
}

/** Newest browser that Playwright or Puppeteer downloaded: <cache>/<name>-<version>/<platform folder>/<binary>. */
function downloaded() {
  const home = os.homedir();
  const local = process.env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local');
  const caches = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    isMac ? path.join(home, 'Library', 'Caches', 'ms-playwright') : isWin ? path.join(local, 'ms-playwright') : path.join(home, '.cache', 'ms-playwright'),
    process.env.PUPPETEER_CACHE_DIR,
    path.join(home, '.cache', 'puppeteer', 'chrome'),
  ].filter((dir) => dir && dir !== '0' && fs.existsSync(dir));
  const names = isMac
    ? ['Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'Chromium.app/Contents/MacOS/Chromium']
    : isWin ? ['chrome.exe'] : ['chrome'];
  const hits = [];
  for (const cache of caches) {
    for (const build of fs.readdirSync(cache)) {
      if (build.startsWith('.') || /headless|ffmpeg|firefox|webkit|winldd|android/.test(build)) continue;
      const dir = path.join(cache, build);
      if (!fs.statSync(dir).isDirectory()) continue;
      for (const platform of fs.readdirSync(dir)) {
        for (const name of names) {
          const file = path.join(dir, platform, name);
          if (fs.existsSync(file)) hits.push({ file, build });
        }
      }
    }
  }
  hits.sort((a, b) => b.build.localeCompare(a.build, undefined, { numeric: true }));
  return hits[0]?.file ?? null;
}

export function findBrowser(explicit) {
  const asked = explicit ?? process.env.CHROME_PATH ?? process.env.PUPPETEER_EXECUTABLE_PATH;
  if (asked) {
    if (fs.existsSync(asked)) return asked;
    throw new UserError(`No browser at ${asked}. Pass the path of the program itself, not of its folder or .app.`);
  }
  const installed = [];
  if (isMac) {
    for (const base of ['/Applications', path.join(os.homedir(), 'Applications')]) {
      for (const name of ['Google Chrome', 'Google Chrome for Testing', 'Microsoft Edge', 'Chromium', 'Brave Browser']) {
        installed.push(path.join(base, `${name}.app`, 'Contents', 'MacOS', name));
      }
    }
  } else if (isWin) {
    for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)) {
      installed.push(
        path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.join(base, 'Chromium', 'Application', 'chrome.exe'),
        path.join(base, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
      );
    }
  }
  const hit = installed.find((file) => fs.existsSync(file)) ?? downloaded();
  if (hit) return hit;
  if (!isMac && !isWin) {
    for (const name of ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser']) {
      const file = onPath(name);
      if (file) return file;
    }
  }
  throw new UserError(
    'No Chrome, Edge, Brave or Chromium found. Install one, or download a private copy with `npx playwright install chromium`, '
    + 'or set CHROME_PATH to the browser program.',
  );
}

// ------------------------------------------------------------------------------------------------ cleaning up

const TEMP = 'skill-browser-';
const remove = (folder) => { try { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* temp folder */ } };
/** Browsers that still run, each with the folder that has to go with it. */
const running = new Map();
let watching = false;
/** A script that is stopped half-way leaves neither a browser nor its folder behind. */
function cleanUpAtTheEnd() {
  if (watching) return;
  watching = true;
  process.on('exit', () => { for (const [child, folder] of running) { child.kill('SIGKILL'); if (folder) remove(folder); } });
  for (const [signal, number] of [['SIGHUP', 1], ['SIGINT', 2], ['SIGTERM', 15]]) process.on(signal, () => process.exit(128 + number));
  // What a power cut or a kill -9 left, a day later.
  for (const name of fs.readdirSync(os.tmpdir())) {
    const folder = path.join(os.tmpdir(), name);
    if (name.startsWith(TEMP) && (fs.statSync(folder, { throwIfNoEntry: false })?.mtimeMs ?? Infinity) < Date.now() - 86_400_000) remove(folder);
  }
}

// ------------------------------------------------------------------------------------------------ connection

const DENSITY = 2;

export async function launch({ browser: explicit, headed = false, profile, args = [], timeout = 30_000 } = {}) {
  const program = findBrowser(explicit);
  const ownProfile = !profile;
  cleanUpAtTheEnd();
  // Chrome ignores the debugging pipe on the person's everyday profile, so a separate one is always used.
  const userDataDir = profile ? path.resolve(profile) : fs.mkdtempSync(path.join(os.tmpdir(), TEMP));
  if (ownProfile) {
    // Without this, the first focused text field downloads a spelling dictionary.
    fs.mkdirSync(path.join(userDataDir, 'Default'));
    fs.writeFileSync(path.join(userDataDir, 'Default', 'Preferences'), JSON.stringify({ browser: { enable_spellchecking: false }, spellcheck: { dictionaries: [] } }));
  }
  const flags = [
    `--user-data-dir=${userDataDir}`, '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check',
    // Quiet: no updates, sync, reports or downloads of its own. Only the pages it is given go on the network; a window
    // that a person can see (headed) still greets Google when it starts, as every Chrome does.
    '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions', '--disable-default-apps',
    '--disable-domain-reliability', '--disable-client-side-phishing-detection', '--metrics-recording-only', '--password-store=basic', '--use-mock-keychain',
    '--disable-features=Translate,OnDemandSpellcheckInitialization,MediaRouter,DialMediaRouteProvider,OptimizationHints,OptimizationHintsFetching,OptimizationGuideModelDownloading,OptimizationTargetPrediction,CalculateNativeWinOcclusion',
    // Pages that are not in front keep their full speed, so several can work side by side.
    '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--force-color-profile=srgb', '--mute-audio',
    // The dense screen is for pictures at scale 2: with a made-up density alone, blurred glass is see-through at two of its edges.
    ...(headed ? [] : ['--headless=new', '--hide-scrollbars', `--force-device-scale-factor=${DENSITY}`]),
    // Chrome refuses to start its sandbox as root, which is how most containers and CI images run.
    ...(process.getuid?.() === 0 ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
    ...args, 'about:blank',
  ];
  const child = spawn(program, flags, { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  running.set(child, ownProfile ? userDataDir : null);
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-4000); });
  const [, , , toBrowser, fromBrowser] = child.stdio;

  let nextId = 0;
  let closed = false;
  const waiting = new Map();
  const listeners = new Set();
  const fail = (error) => {
    closed = true;
    for (const { reject } of waiting.values()) reject(error);
    waiting.clear();
  };
  child.on('error', (error) => fail(new UserError(`Could not start ${program}: ${error.message}`)));
  child.on('exit', () => fail(new UserError(`The browser stopped (${program}).${stderr ? `\n${stderr.trim().split('\n').slice(-3).join('\n')}` : ''}`)));
  toBrowser.on('error', () => {});
  fromBrowser.on('error', () => {});

  let pending = [];
  fromBrowser.on('data', (chunk) => {
    let start = 0;
    for (let end = chunk.indexOf(0, start); end !== -1; end = chunk.indexOf(0, start)) {
      pending.push(chunk.subarray(start, end));
      const message = JSON.parse(Buffer.concat(pending).toString('utf8'));
      pending = [];
      start = end + 1;
      if (message.id !== undefined) {
        const call = waiting.get(message.id);
        waiting.delete(message.id);
        if (message.error) call?.reject(new Error(`${call.method}: ${message.error.message}`));
        else call?.resolve(message.result);
      } else {
        for (const listener of [...listeners]) listener(message);
      }
    }
    if (start < chunk.length) pending.push(chunk.subarray(start));
  });

  const send = (method, params = {}, sessionId, limit = timeout) => new Promise((resolve, reject) => {
    if (closed) return reject(new UserError('The browser is closed.'));
    const id = (nextId += 1);
    const timer = setTimeout(() => {
      waiting.delete(id);
      reject(new UserError(`${method} did not answer within ${limit / 1000} s.`));
    }, limit);
    const settle = (done) => (value) => { clearTimeout(timer); done(value); };
    waiting.set(id, { method, resolve: settle(resolve), reject: settle(reject) });
    toBrowser.write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
  });

  const { product, userAgent } = await send('Browser.getVersion');
  // A browser forgets session cookies when it closes. A profile is given so that somebody stays signed in: keep them too.
  const sessionFile = profile && path.join(userDataDir, 'session-cookies.json');
  if (profile && fs.existsSync(sessionFile)) await send('Storage.setCookies', { cookies: JSON.parse(fs.readFileSync(sessionFile, 'utf8')) });
  const keepSession = async () => {
    const { cookies } = await send('Storage.getCookies');
    const { targetInfos } = await send('Target.getTargets');
    // Once its last window is closed, the browser has already forgotten them.
    if (!targetInfos.some((target) => target.type === 'page')) return false;
    const kept = cookies.filter((cookie) => cookie.session).map(({ name, value, domain, path: at, secure, httpOnly, sameSite, partitionKey }) => ({ name, value, domain, path: at, secure, httpOnly, sameSite, partitionKey }));
    fs.writeFileSync(sessionFile, JSON.stringify(kept), { mode: 0o600 });
    return true;
  };

  const browser = {
    version: product,
    /** A DevTools command to the browser itself, not to one of its pages. */
    call: (method, params) => send(method, params),
    /** Writes the session cookies into the profile. Returns whether a window is still open. */
    keepSession,
    /** Cookies and storage of its own, like a private window: pass the result to newPage as `context`. */
    newContext: async () => (await send('Target.createBrowserContext')).browserContextId,
    closeContext: (context) => send('Target.disposeBrowserContext', { browserContextId: context }).catch(() => {}),
    /** view: see setView, and `lang` ('my' or 'my,en'), `cookies` ([{ name, value, url }]), `context` (from newContext). */
    async newPage({ context, ...view } = {}) {
      // A window of its own: tabs behind another tab get no frames, and two of them asked for a picture at once wait forever.
      const { targetId } = await send('Target.createTarget', { url: 'about:blank', newWindow: true, ...(context ? { browserContextId: context } : {}) });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const page = createPage({ send, listeners, sessionId, targetId, timeout, userAgent });
      await page.init(view);
      return page;
    },
    /**
     * One page of a PDF in the viewer of the browser, for machines without pdftoppm: a PNG of about width × height pixels
     * with the paper in the middle of a dark ground. It is taken when nothing changes any more and ready(image, ms) agrees:
     * the viewer shows the bare ground first, and then the bare paper, for as long as it likes. Null when that never comes.
     */
    async pdfPicture(file, { number = 1, width, height, ready }) {
      const url = `${pathToFileURL(path.resolve(file)).href}#page=${number}&toolbar=0&navpanes=0&view=Fit`;
      for (let tries = 1; ; tries += 1) {
        // Each in a window of its own: in the same one the last PDF is still seen while the next one loads, and with an
        // empty page in between Chrome in its sandbox never answers. The viewer knows no other density than that of the
        // whole browser, and shows a quarter of the paper in a window that claims another one.
        const page = await browser.newPage({ width: width / DENSITY, height: height / DENSITY, scale: DENSITY });
        try {
          await page.call('Page.navigate', { url }, 10_000);
          const from = Date.now();
          let before = null;
          while (Date.now() - from < 12_000) {
            await sleep(250);
            const now = await page.screenshot({ looks: 1 });
            if (before?.equals(now) && ready(now, Date.now() - from)) return now;
            before = now;
          }
          return null;
        } catch (error) {
          if (tries === 3) throw error;
        } finally {
          await page.close();
        }
      }
    },
    async close() {
      if (!closed) {
        if (profile) await keepSession().catch(() => {});
        const gone = new Promise((resolve) => { child.once('exit', resolve); });
        send('Browser.close').catch(() => {});
        await Promise.race([gone, new Promise((resolve) => { setTimeout(resolve, 5000).unref(); })]);
        if (child.exitCode === null) child.kill('SIGKILL');
      }
      running.delete(child);
      // Windows holds the profile's files for a moment after the browser exits.
      if (ownProfile) remove(userDataDir);
    },
  };
  return browser;
}

// ------------------------------------------------------------------------------------------------ pictures

/** About how many bytes Chrome needs for a picture of one colour all over, by its size in pixels. rough = a PNG made for speed. */
const BLANK = {
  png: (width, height) => 90 + 0.0029 * width * height + 2.1 * height,
  rough: (width, height) => 50 + 0.0142 * width * height + 4.5 * height,
  jpeg: (width, height) => 760 + 0.0059 * width * height,
  webp: (width, height) => 530 + 0.0018 * width * height,
};

/** Has every pixel of a PNG the same colour? Each row says in one of five ways how it differs from what stands left of it and above it. */
function oneColour(png) {
  const [width, size] = [png.readUInt32BE(16), { 0: 1, 2: 3, 4: 2, 6: 4 }[png[25]]]; // bytes for a pixel, of 8 bits each
  if (!size || png[24] !== 8) return true; // not from Chrome: its weight has to do
  const parts = [];
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) {
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  }
  const data = zlib.inflateSync(Buffer.concat(parts));
  const length = 1 + width * size;
  const colour = data.subarray(1, 1 + size);
  const half = colour.map((value) => value - (value >> 1));
  const same = Buffer.alloc(size);
  const row = (way, first, rest) => Buffer.concat([Buffer.of(way), first, Buffer.alloc((width - 1) * size, rest)]);
  const top = [row(0, colour, colour), row(1, colour, same), row(2, colour, colour), row(3, colour, half), row(4, colour, same)];
  const below = [top[0], top[1], row(2, same, same), row(3, half, same), row(4, same, same)];
  for (let at = 0; at < data.length; at += length) if (!(at ? below : top)[data[at]]?.equals(data.subarray(at, at + length))) return false;
  return true;
}

/** Whether nothing is drawn in a picture from Chrome. JPEG and WebP only tell their weight, and a word on an empty page weighs little too. */
export const showsNothing = (image, { width, height, kind = 'png' }) => image.length < 1.5 * BLANK[kind](width, height) && (/jpeg|webp/.test(kind) || oneColour(image));

/**
 * The picture from take(). A machine with too much to do hands out one now and then in which nothing is drawn yet: an empty
 * flyer, or a button whose white word stands on white. It looks like the picture of a page that is empty, so an empty one
 * is only believed after so many `looks`, 2 if nothing else is said. A file that goes out may lack only a part, and nobody
 * sees that in time: with `twice`, which says whether two pictures look the same, one is believed when the next one shows it
 * too. Of the result, `empty` says whether it stayed empty, `sure` whether it is one to believe.
 */
export async function takePicture(take, { looks = 2, twice, ...size }) {
  let image = null;
  let last = null;
  for (let i = 0; i < looks; i += 1) {
    if (i) await sleep(Math.min(100 * i, 300));
    const next = await take();
    if (!image || next.length > image.length) image = next; // the one with a word in it, never the emptier one
    if (showsNothing(next, size)) continue;
    if (!twice || (last && twice(last, next))) return Object.assign(next, { empty: false, sure: true });
    last = next;
  }
  return Object.assign(image, { empty: !last, sure: false });
}

// ------------------------------------------------------------------------------------------------ page

/** A path, a file:// address or an http(s) address, optionally with ?query and #hash, as an address the browser opens. */
export function toUrl(target) {
  if (/^(https?|file|data|about):/i.test(target)) return target;
  const [, file, rest = ''] = target.match(/^([^?#]*)(.*)$/s);
  const full = path.resolve(file);
  if (!fs.existsSync(full)) throw new UserError(`No such file: ${file}`);
  return pathToFileURL(full).href + rest;
}

/** ['lang=my', …] as cookies of this address. */
export function cookiesFor(pairs = [], target) {
  if (pairs.length && !/^https?:/i.test(target)) throw new UserError('A cookie belongs to a website: --cookie needs an address that begins with http.');
  return pairs.map((pair) => {
    const [, name, value] = pair.match(/^([^=\s]+)=(.*)$/s) ?? [];
    if (!name) throw new UserError(`--cookie takes name=value, not "${pair}".`);
    return { name, value, url: target };
  });
}

/** What the browser answers when a page goes away while something is still asked of it. */
export const GONE = /navigated or closed|context was destroyed|Cannot find (default )?(execution )?context|context with specified id/i;

const KEYS = {
  Tab: { code: 'Tab', keyCode: 9 }, Enter: { code: 'Enter', keyCode: 13, text: '\r' }, Escape: { code: 'Escape', keyCode: 27 },
  Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' }, ArrowDown: { code: 'ArrowDown', keyCode: 40 }, ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 }, ArrowRight: { code: 'ArrowRight', keyCode: 39 },
};

function createPage({ send, listeners, sessionId, targetId, timeout, userAgent }) {
  /** What Fetch has stopped and nobody has let go, answered or refused yet. */
  const stopped = new Set();
  const own = new Set();
  const call = (method, params, limit) => {
    if (/^Fetch\.(continue|fail|fulfill)/.test(method)) stopped.delete(params.requestId);
    return send(method, params, sessionId, limit);
  };
  let view = {};
  /** Requests that have no answer yet, and when the last one began or ended. */
  const open = new Set();
  let lastActivity = 0;
  const answer = ({ type, message, defaultPrompt }) => {
    if (type !== 'beforeunload') page.dialogs.push(message);
    call('Page.handleJavaScriptDialog', { accept: true, promptText: defaultPrompt }).catch(() => {});
  };
  const page = {
    call,
    /** Problems the page itself reported, in order: { kind: 'exception' | 'console' | 'request', text }. */
    problems: [],
    /** The words of every alert(), confirm() and prompt(). Each is answered with OK, because the page stands still until then. */
    dialogs: [],
    /** What the server answered for the page itself, as a number: 200, 403, 404. 0 for a file. */
    status: 0,

    async init({ lang, cookies, ...options }) {
      const requests = new Map();
      page.on('Fetch.requestPaused', ({ requestId }) => { stopped.add(requestId); });
      page.on('Page.javascriptDialogOpening', answer);
      page.on('Network.requestWillBeSent', ({ requestId, type, request }) => {
        // Some never end: a stream, and the page of Chrome's own that shows a PDF.
        if (type !== 'EventSource' && type !== 'WebSocket' && !request.url.startsWith('chrome-extension:')) open.add(requestId);
        lastActivity = Date.now();
      });
      for (const event of ['Network.loadingFinished', 'Network.loadingFailed']) page.on(event, ({ requestId }) => { open.delete(requestId); lastActivity = Date.now(); });
      page.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => page.problems.push({ kind: 'exception', text: d.exception?.description?.split('\n')[0] ?? d.text }));
      page.on('Runtime.consoleAPICalled', ({ type, args }) => {
        if (type === 'error') page.problems.push({ kind: 'console', text: args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300) });
      });
      page.on('Network.requestWillBeSent', ({ requestId, request }) => requests.set(requestId, request.url));
      let main = null;
      page.on('Network.responseReceived', ({ type, frameId, response }) => {
        if (type === 'Document' && frameId === main) page.status = response.status;
        if (response.status >= 400) page.problems.push({ kind: 'request', text: `${response.status} ${response.url}` });
      });
      page.on('Network.loadingFailed', ({ requestId, errorText, canceled }) => {
        // ERR_CACHE_MISS comes from the way the tools of the browser load a page. No visitor meets it.
        if (!canceled && !/ERR_CACHE_MISS/.test(errorText)) page.problems.push({ kind: 'request', text: `${errorText} ${requests.get(requestId) ?? ''}` });
      });
      await Promise.all(['Page.enable', 'Runtime.enable', 'Network.enable', 'DOM.enable'].map((method) => call(method)));
      main = (await call('Page.getFrameTree')).frameTree.frame.id;
      await call('Emulation.setFocusEmulationEnabled', { enabled: true });
      if (cookies?.length) await call('Network.setCookies', { cookies });
      if (lang) {
        await call('Emulation.setUserAgentOverride', { userAgent, acceptLanguage: lang });
        await call('Emulation.setLocaleOverride', { locale: lang.split(',')[0] }).catch(() => {}); // set already by another page
      }
      await page.setView(options);
    },

    /** Subscribe to a DevTools event of this page. Returns the function that unsubscribes. */
    on(method, handler) {
      const listener = (message) => { if (message.sessionId === sessionId && message.method === method) handler(message.params); };
      for (const list of [listeners, own]) list.add(listener);
      return () => { for (const list of [listeners, own]) list.delete(listener); };
    },

    waitFor(method, test = () => true, limit = timeout) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { off(); reject(new UserError(`Waited ${limit / 1000} s for ${method}.`)); }, limit);
        const off = page.on(method, (params) => { if (test(params)) { clearTimeout(timer); off(); resolve(params); } });
      });
    },

    /**
     * width and height in CSS px, scale = device pixel ratio, mobile = touch and mobile viewport rules.
     * colorScheme 'light' | 'dark', reducedMotion true | false, vision 'blurredVision' | 'achromatopsia' | 'deuteranopia' | …
     */
    async setView(options = {}) {
      view = { width: 1280, height: 800, scale: 1, mobile: false, colorScheme: 'light', reducedMotion: false, vision: 'none', ...view, ...options };
      await call('Emulation.setDeviceMetricsOverride', { width: Math.round(view.width), height: Math.round(view.height), deviceScaleFactor: view.scale, mobile: view.mobile });
      await call('Emulation.setTouchEmulationEnabled', { enabled: view.mobile });
      await call('Emulation.setEmulatedMedia', {
        media: view.media ?? '',
        features: [
          { name: 'prefers-color-scheme', value: view.colorScheme },
          { name: 'prefers-reduced-motion', value: view.reducedMotion ? 'reduce' : 'no-preference' },
        ],
      });
      await call('Emulation.setEmulatedVisionDeficiency', { type: view.vision });
      return view;
    },

    /** Runs before any script of the page, on every navigation. */
    addInitScript(source) {
      return call('Page.addScriptToEvaluateOnNewDocument', { source: typeof source === 'function' ? `(${source})()` : source });
    },

    /** Waits until the page has asked for nothing for `quiet` ms, or `limit` is over. Returns whether it became quiet. */
    async settle(quiet = 400, limit = 10_000) {
      const deadline = Date.now() + limit;
      while (open.size > 0 || Date.now() - lastActivity < quiet) {
        if (Date.now() > deadline) return false;
        await sleep(Math.min(50, quiet || 50));
      }
      return true;
    },

    /** Loads the address and waits for the load event, web fonts and a quiet moment on the network. */
    async goto(target, { settle = 400, limit = timeout } = {}) {
      const url = toUrl(target);
      open.clear();
      lastActivity = Date.now();
      const loaded = page.waitFor('Page.loadEventFired', undefined, limit).then(() => null, (error) => error);
      const result = await call('Page.navigate', { url }, limit);
      if (result.errorText) throw new UserError(`Could not open ${url}: ${result.errorText}`);
      // A change of #hash alone is a same-document navigation: no loader, no load event.
      const late = result.loaderId ? await loaded : null;
      if (late && !(await page.evaluate(() => document.readyState !== 'loading'))) throw late;
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.settle(settle, Math.min(limit, 10_000));
      return url;
    },

    /**
     * Does something that may open another page (a press, a form that is sent), and waits until what follows stands:
     * the new page or the new words, web fonts, and a quiet moment on the network.
     */
    async act(what, { quiet = 400, limit = 10_000 } = {}) {
      let moving = null;
      const main = (await call('Page.getFrameTree')).frameTree.frame.id;
      const offs = [
        page.on('Page.frameStartedLoading', ({ frameId }) => { if (frameId === main) moving = true; }),
        page.on('Page.frameStoppedLoading', ({ frameId }) => { if (frameId === main) moving = false; }),
      ];
      const deadline = Date.now() + limit;
      try {
        lastActivity = Date.now();
        // The page may go away while its own script still runs. That is what the press was for.
        const result = await what().catch((error) => { if (!GONE.test(error.message)) throw error; });
        do {
          while (moving && Date.now() < deadline) await sleep(25);
          await page.evaluate(() => document.fonts.ready.then(() => true)).catch((error) => { if (!GONE.test(error.message)) throw error; });
          await page.settle(quiet, Math.max(0, deadline - Date.now()));
        } while (moving && Date.now() < deadline);
        return result;
      } finally {
        offs.forEach((off) => off());
      }
    },

    async evaluate(fn, ...args) {
      const expression = typeof fn === 'string' ? fn : `(${fn})(${args.map((arg) => JSON.stringify(arg) ?? 'undefined').join(',')})`;
      const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (exceptionDetails) throw new Error(`In the page: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
      return result.value;
    },

    /** Comes after the page's own style sheets, and also works where a Content Security Policy blocks <style>. */
    addStyle(css) {
      return page.evaluate((text) => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(text);
        document.adoptedStyleSheets.push(sheet);
      }, css);
    },

    /** A key by name, with Shift as 'Shift+Tab'. */
    async press(name) {
      const [, shift, key] = name.match(/^(Shift\+)?(.+)$/);
      const { keyCode, text, ...rest } = { key, ...KEYS[key] };
      const event = { ...rest, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, modifiers: shift ? 8 : 0 };
      await call('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', text, ...event });
      await call('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
    },

    /** Presses with the mouse, or with a finger where the view is a phone. */
    async click(x, y, { touch = false } = {}) {
      if (touch) {
        await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        return;
      }
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type, x, y, ...(type === 'mouseMoved' ? {} : { button: 'left', clickCount: 1 }) });
    },

    /** Puts text where the cursor is, like the keyboard of a phone or a paste. */
    type: (text) => call('Input.insertText', { text }),

    /**
     * Does the window show all of this part of the page? To take a picture of more, Chrome makes the page 1 x 1 px large for a
     * moment and then as large as it has to be, and with too much to do it may hand out that moment: a picture of one colour.
     */
    async shows({ x, y, width, height }) {
      const { cssVisualViewport: at } = await call('Page.getLayoutMetrics').catch(() => ({})); // the page is just being replaced
      return at?.scale === 1 && x >= at.pageX && y >= at.pageY && x + width <= at.pageX + at.clientWidth && y + height <= at.pageY + at.clientHeight;
    },

    /**
     * clip is in CSS px from the top left of the page. transparent keeps the page's own transparency.
     * rough is for measuring only: one pixel per CSS px, quick to make, not for people to look at.
     * looks: after how many of them an empty picture is believed. 1 where it has to be empty, 4 where that would be a fault.
     * twice: for a file that goes out, (one, next) => whether they look the same. See takePicture.
     * Returns the image; also writes it when path is given. Chrome cannot draw more than 16384 device px on a side,
     * so a longer full page is cut there (the result then has .cut = true). .area is what it shows, null for the window.
     */
    async screenshot({ path: file, clip, fullPage = false, transparent = false, rough = false, looks = 2, twice, format, quality } = {}) {
      const type = format ?? (/\.jpe?g$/i.test(file ?? '') ? 'jpeg' : /\.webp$/i.test(file ?? '') ? 'webp' : 'png');
      let area = clip;
      let cut = false;
      if (fullPage && !clip) {
        const { cssContentSize } = await call('Page.getLayoutMetrics');
        const longest = Math.floor(16384 / view.scale);
        cut = cssContentSize.height > longest;
        area = { x: 0, y: 0, width: Math.max(view.width, Math.min(cssContentSize.width, longest)), height: Math.min(Math.ceil(cssContentSize.height), longest) };
      }
      const beyond = area && !await page.shows(area);
      if (transparent) await call('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
      try {
        const take = () => call('Page.captureScreenshot', {
          format: type, ...(type === 'png' ? {} : { quality: quality ?? 92 }), optimizeForSpeed: rough,
          ...(area ? { clip: { ...area, scale: rough ? 1 / view.scale : 1 }, captureBeyondViewport: beyond } : {}),
        }, 60_000);
        // A busy Mac has no picture for a moment, and so has a page that is just being replaced by the next one.
        const patient = async () => {
          for (let tries = 1; ; tries += 1) {
            try { return Buffer.from((await take()).data, 'base64'); } catch (error) {
              if (tries === 5 || !/Unable to capture|Not attached to an active page/.test(error.message)) throw error;
              await sleep(200 * tries);
            }
          }
        };
        const [{ width, height }, each] = [area ?? view, rough && area ? 1 : view.scale];
        const image = await takePicture(patient, { width: width * each, height: height * each, kind: rough && type === 'png' ? 'rough' : type, looks, twice });
        Object.assign(image, { cut, area: area ?? null });
        if (file) {
          fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
          fs.writeFileSync(file, image);
        }
        return image;
      } finally {
        if (transparent) await call('Emulation.setDefaultBackgroundColorOverride', {});
      }
    },

    /** Page size in millimetres. The page's own @page size wins when it has one. scale: 0.1 to 2. */
    async pdf({ path: file, width, height, scale } = {}) {
      const { data } = await call('Page.printToPDF', {
        printBackground: true, preferCSSPageSize: true, ...(width ? { paperWidth: width / 25.4, paperHeight: height / 25.4 } : {}), ...(scale ? { scale } : {}),
        marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
      }, 120_000);
      const pdf = Buffer.from(data, 'base64');
      if (file) {
        fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
        fs.writeFileSync(file, pdf);
      }
      return pdf;
    },

    /** Refuses what Fetch has stopped: a page that goes away with it may send it after all. */
    refuse: () => Promise.all([...stopped].map((requestId) => call('Fetch.failRequest', { requestId, errorReason: 'Aborted' }).catch(() => {}))),

    async close() {
      // Nobody hears of this page any more, but what it still sends is refused and what it still says is answered, until it is gone.
      const quiet = () => { for (const listener of own) listeners.delete(listener); own.clear(); };
      quiet();
      page.on('Page.javascriptDialogOpening', answer);
      const waits = stopped.size > 0;
      page.on('Fetch.requestPaused', ({ requestId }) => { stopped.add(requestId); page.refuse(); });
      if (waits) await call('Network.setBlockedURLs', { urls: ['*'] }).catch(() => {}); // what the page tries next does not even leave it
      await page.refuse();
      const gone = new Promise((resolve) => {
        const listener = ({ method, params }) => { if (method === 'Target.detachedFromTarget' && params.sessionId === sessionId) resolve(); };
        own.add(listener);
        listeners.add(listener);
      });
      await send('Target.closeTarget', { targetId }).catch(() => {});
      if (waits) await Promise.race([gone, sleep(2000)]);
      quiet();
    },
  };
  return page;
}

export const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Where a result goes, as a full path. It belongs to the project: somebody who stands in the folder of the skill would write into the skill itself. */
export function resultPath(file) {
  const full = path.resolve(file), skill = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  if (`${full}${path.sep}`.startsWith(`${skill}${path.sep}`)) throw new UserError(`${file} would be written into the skill's own folder. Go to the folder of the project first, or give a full path.`);
  return full;
}

/** Runs what somebody wrote behind --eval, and waits for what it sets off: a new page, a dialog, data. */
export const runCode = (page, code) => page.act(() => page.evaluate(`(async()=>{${code}\n})()`)).catch((error) => { throw new UserError(`The code of --eval stopped: ${error.message.replace(/^In the page: /, '').split('\n')[0]}`); });

/** Runs a script's main function: expected problems print one line and exit 2, everything else keeps its stack. */
export async function runMain(main) {
  try {
    process.exitCode = (await main()) ?? 0;
  } catch (error) {
    if (!(error instanceof UserError)) throw error;
    console.error(`✖ ${error.message}`);
    process.exitCode = 2;
    // A browser that nobody closed any more would keep the script waiting for ever.
    for (const [child] of running) child.kill('SIGKILL');
  }
}
