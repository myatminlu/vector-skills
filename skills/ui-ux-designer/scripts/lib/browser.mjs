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
import { pathToFileURL } from 'node:url';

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

// ------------------------------------------------------------------------------------------------ connection

export async function launch({ browser: explicit, headed = false, profile, args = [], timeout = 30_000 } = {}) {
  const program = findBrowser(explicit);
  const ownProfile = !profile;
  // Chrome ignores the debugging pipe on the person's everyday profile, so a separate one is always used.
  const userDataDir = profile ? path.resolve(profile) : fs.mkdtempSync(path.join(os.tmpdir(), 'skill-browser-'));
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
    '--disable-features=Translate,MediaRouter,DialMediaRouteProvider,OptimizationHints,OptimizationHintsFetching,OptimizationGuideModelDownloading,OptimizationTargetPrediction,CalculateNativeWinOcclusion',
    // Pages that are not in front keep their full speed, so several can work side by side.
    '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--force-color-profile=srgb', '--mute-audio',
    ...(headed ? [] : ['--headless=new', '--hide-scrollbars']),
    // Chrome refuses to start its sandbox as root, which is how most containers and CI images run.
    ...(process.getuid?.() === 0 ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
    ...args, 'about:blank',
  ];
  const child = spawn(program, flags, { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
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

  const { product } = await send('Browser.getVersion');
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

  return {
    version: product,
    /** A DevTools command to the browser itself, not to one of its pages. */
    call: (method, params) => send(method, params),
    /** Writes the session cookies into the profile. Returns whether a window is still open. */
    keepSession,
    async newPage(view = {}) {
      // A window of its own: tabs behind another tab get no frames, and two of them asked for a picture at once wait forever.
      const { targetId } = await send('Target.createTarget', { url: 'about:blank', newWindow: true });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const page = createPage({ send, listeners, sessionId, targetId, timeout });
      await page.init(view);
      return page;
    },
    async close() {
      if (!closed) {
        if (profile) await keepSession().catch(() => {});
        const gone = new Promise((resolve) => { child.once('exit', resolve); });
        send('Browser.close').catch(() => {});
        await Promise.race([gone, new Promise((resolve) => { setTimeout(resolve, 5000).unref(); })]);
        if (child.exitCode === null) child.kill('SIGKILL');
      }
      // Windows holds the profile's files for a moment after the browser exits.
      if (ownProfile) try { fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* temp folder */ }
    },
  };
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

const KEYS = {
  Tab: { code: 'Tab', keyCode: 9 }, Enter: { code: 'Enter', keyCode: 13, text: '\r' }, Escape: { code: 'Escape', keyCode: 27 },
  Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' }, ArrowDown: { code: 'ArrowDown', keyCode: 40 }, ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 }, ArrowRight: { code: 'ArrowRight', keyCode: 39 },
};

function createPage({ send, listeners, sessionId, targetId, timeout }) {
  const call = (method, params, limit) => send(method, params, sessionId, limit);
  let view = {};
  const page = {
    call,
    /** Problems the page itself reported, in order: { kind: 'exception' | 'console' | 'request', text }. */
    problems: [],

    async init(options) {
      const requests = new Map();
      page.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => page.problems.push({ kind: 'exception', text: d.exception?.description?.split('\n')[0] ?? d.text }));
      page.on('Runtime.consoleAPICalled', ({ type, args }) => {
        if (type === 'error') page.problems.push({ kind: 'console', text: args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300) });
      });
      page.on('Network.requestWillBeSent', ({ requestId, request }) => requests.set(requestId, request.url));
      page.on('Network.responseReceived', ({ response }) => {
        if (response.status >= 400) page.problems.push({ kind: 'request', text: `${response.status} ${response.url}` });
      });
      page.on('Network.loadingFailed', ({ requestId, errorText, canceled }) => {
        if (!canceled) page.problems.push({ kind: 'request', text: `${errorText} ${requests.get(requestId) ?? ''}` });
      });
      await Promise.all(['Page.enable', 'Runtime.enable', 'Network.enable', 'DOM.enable'].map((method) => call(method)));
      await call('Emulation.setFocusEmulationEnabled', { enabled: true });
      await page.setView(options);
    },

    /** Subscribe to a DevTools event of this page. Returns the function that unsubscribes. */
    on(method, handler) {
      const listener = (message) => { if (message.sessionId === sessionId && message.method === method) handler(message.params); };
      listeners.add(listener);
      return () => listeners.delete(listener);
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

    /** Loads the address and waits for the load event, web fonts and a quiet moment on the network. */
    async goto(target, { settle = 400, limit = timeout } = {}) {
      const url = toUrl(target);
      const open = new Set();
      let lastActivity = Date.now();
      const offs = [
        page.on('Network.requestWillBeSent', ({ requestId, type }) => { if (type !== 'EventSource' && type !== 'WebSocket') open.add(requestId); lastActivity = Date.now(); }),
        ...['Network.loadingFinished', 'Network.loadingFailed'].map((event) => page.on(event, ({ requestId }) => { open.delete(requestId); lastActivity = Date.now(); })),
      ];
      try {
        const loaded = page.waitFor('Page.loadEventFired', undefined, limit).then(() => null, (error) => error);
        const result = await call('Page.navigate', { url }, limit);
        if (result.errorText) throw new UserError(`Could not open ${url}: ${result.errorText}`);
        // A change of #hash alone is a same-document navigation: no loader, no load event.
        const late = result.loaderId ? await loaded : null;
        if (late && !(await page.evaluate(() => document.readyState !== 'loading'))) throw late;
        await page.evaluate(() => document.fonts.ready.then(() => true));
        const deadline = Date.now() + Math.min(limit, 10_000);
        while (Date.now() < deadline && (open.size > 0 || Date.now() - lastActivity < settle)) await sleep(50);
      } finally {
        offs.forEach((off) => off());
      }
      return url;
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

    async click(x, y) {
      for (const type of ['mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    },

    /**
     * clip is in CSS px from the top left of the page. transparent keeps the page's own transparency.
     * rough is for measuring only: one pixel per CSS px, quick to make, not for people to look at.
     * Returns the image; also writes it when path is given. Chrome cannot draw more than 16384 device px on a side,
     * so a longer full page is cut there (the result then has .cut = true).
     */
    async screenshot({ path: file, clip, fullPage = false, transparent = false, rough = false, format, quality } = {}) {
      const type = format ?? (/\.jpe?g$/i.test(file ?? '') ? 'jpeg' : /\.webp$/i.test(file ?? '') ? 'webp' : 'png');
      let area = clip;
      let cut = false;
      if (fullPage && !clip) {
        const { cssContentSize } = await call('Page.getLayoutMetrics');
        const longest = Math.floor(16384 / view.scale);
        cut = cssContentSize.height > longest;
        area = { x: 0, y: 0, width: Math.max(view.width, Math.min(cssContentSize.width, longest)), height: Math.min(Math.ceil(cssContentSize.height), longest) };
      }
      if (transparent) await call('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
      try {
        const { data } = await call('Page.captureScreenshot', {
          format: type, ...(type === 'png' ? {} : { quality: quality ?? 92 }), optimizeForSpeed: rough,
          ...(area ? { clip: { ...area, scale: rough ? 1 / view.scale : 1 }, captureBeyondViewport: true } : {}),
        }, 60_000);
        const image = Buffer.from(data, 'base64');
        image.cut = cut;
        if (file) {
          fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
          fs.writeFileSync(file, image);
        }
        return image;
      } finally {
        if (transparent) await call('Emulation.setDefaultBackgroundColorOverride', {});
      }
    },

    /** Page size in millimetres. The page's own @page size wins when it has one. */
    async pdf({ path: file, width, height } = {}) {
      const { data } = await call('Page.printToPDF', {
        printBackground: true, preferCSSPageSize: true, ...(width ? { paperWidth: width / 25.4, paperHeight: height / 25.4 } : {}),
        marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
      }, 120_000);
      const pdf = Buffer.from(data, 'base64');
      if (file) {
        fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
        fs.writeFileSync(file, pdf);
      }
      return pdf;
    },

    close: () => send('Target.closeTarget', { targetId }).catch(() => {}),
  };
  return page;
}

export const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Runs a script's main function: expected problems print one line and exit 2, everything else keeps its stack. */
export async function runMain(main) {
  try {
    process.exitCode = (await main()) ?? 0;
  } catch (error) {
    if (!(error instanceof UserError)) throw error;
    console.error(`✖ ${error.message}`);
    process.exitCode = 2;
  }
}
