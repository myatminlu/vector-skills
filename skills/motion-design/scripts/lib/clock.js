/**
 * A clock that moves only when it is told to. It goes into a page before the page's own scripts (scene.mjs does that), and
 * from then on CSS animations and transitions, Web Animations, timers, requestAnimationFrame, Date, SVG animation and
 * films in the page all show the state of one exact moment.
 *
 *   await __clock.ready()          fonts, pictures, films and the page's own window.motionReady are there; time is still 0
 *   await __clock.to(1250, 2)      everything due up to 1.25 s has happened in the right order; two animation frames on the way
 *   __clock.outside()              what it cannot steer in this page: workers, sound, frames from another place
 *
 * Math.random gives the same numbers in every run, so two renders of a page are the same picture for picture.
 */
(() => {
  if (window.__clock) return;
  const native = {
    Date, raf: window.requestAnimationFrame.bind(window), setTimeout: window.setTimeout.bind(window),
    animate: Element.prototype.animate, attachShadow: Element.prototype.attachShadow, listen: EventTarget.prototype.addEventListener,
  };
  let now = 0;

  // ---------------------------------------------------------------------------------------------- waiting in real time

  const channel = new MessageChannel();
  const waiting = [];
  channel.port1.onmessage = () => waiting.shift()();
  /** Lets promises and messages that are already on their way arrive. */
  const flush = () => new Promise((resolve) => { waiting.push(resolve); channel.port2.postMessage(0); });
  /** One real frame of the browser: it sends events such as animationend only then. */
  const realFrame = () => new Promise((resolve) => { native.raf(() => resolve()); });
  const within = (promise, ms) => Promise.race([promise, new Promise((resolve) => { native.setTimeout(resolve, ms, 'late'); })]);

  // ---------------------------------------------------------------------------------------------- Date, performance, random

  const EPOCH = 1767225600000; // 1 January 2026, 00:00 UTC, in every run
  const today = () => EPOCH + now;
  window.Date = new Proxy(native.Date, {
    construct: (target, args, self) => Reflect.construct(target, args.length ? args : [today()], self),
    apply: () => new native.Date(today()).toString(),
    get: (target, key) => (key === 'now' ? today : target[key]),
  });
  native.Date.prototype.constructor = window.Date;
  Object.defineProperty(Performance.prototype, 'now', { value: () => now, configurable: true, writable: true });
  let seed = 0x6d2b79f5;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };

  // ---------------------------------------------------------------------------------------------- timers and frames

  const timers = new Map();
  let frames = new Map();
  let ids = 0;
  let depth = 0; // how deep timers have started timers: browsers slow such chains down to 4 ms, and without that a chain of zeros never ends
  const run = (callback, args) => { try { if (typeof callback === 'function') callback(...args); else (0, eval)(callback); } catch (error) { reportError(error); } };
  const timer = (repeat) => (callback, delay = 0, ...args) => {
    const wait = Math.max(depth >= 5 ? 4 : repeat ? 1 : 0, Number(delay) || 0);
    timers.set((ids += 1), { id: ids, at: now + wait, every: repeat ? wait : null, callback, args, depth: depth + 1 });
    return ids;
  };
  window.setTimeout = timer(false);
  window.setInterval = timer(true);
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(Number(id)); };
  window.requestAnimationFrame = (callback) => { frames.set((ids += 1), callback); return ids; };
  const cancelled = new Set(); // a callback may cancel another one of the same frame
  window.cancelAnimationFrame = (id) => { if (!frames.delete(id)) cancelled.add(id); };
  window.requestIdleCallback = (callback) => window.setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 10 }), 1);
  window.cancelIdleCallback = window.clearTimeout;

  const runFrames = () => {
    const due = frames;
    frames = new Map();
    for (const [id, callback] of due) if (!cancelled.has(id)) run(callback, [now]);
    cancelled.clear();
  };
  const fire = (item) => {
    if (item.every) item.at += item.every; else timers.delete(item.id);
    depth = item.depth;
    run(item.callback, item.args);
    depth = 0;
  };

  // ---------------------------------------------------------------------------------------------- CSS and Web Animations

  // Every animation is held still with playbackRate 0 and put on its place by hand. It is not paused, because
  // the page must still see it as running, and animation-play-state must still work.
  const proto = Animation.prototype;
  const access = (name, owner = proto) => Object.getOwnPropertyDescriptor(owner, name);
  const real = { time: access('currentTime'), rate: access('playbackRate'), start: access('startTime'), state: access('playState'), timeline: access('currentTime', AnimationTimeline.prototype) };
  const call = Object.fromEntries(['play', 'pause', 'finish', 'cancel', 'reverse', 'updatePlaybackRate'].map((name) => [name, proto[name]]));
  const held = new Map(); // animation → { at: when it was last placed, from: its own time then, rate: the speed the page asked for, still }
  const roots = new Set();
  const ownTime = (s) => s.from + (s.still ? 0 : (now - s.at) * s.rate);
  const hold = (animation, from = 0) => {
    const state = { at: now, from, rate: real.rate.get.call(animation), still: real.state.get.call(animation) === 'paused' };
    held.set(animation, state);
    real.rate.set.call(animation, 0);
    return state;
  };
  const byTime = (animation) => animation.timeline instanceof DocumentTimeline; // not driven by scrolling
  const stateOf = (animation) => held.get(animation) ?? (byTime(animation) ? hold(animation, real.time.get.call(animation) ?? 0) : null);
  /** Finds animations that style changes have started since the last look. They begin now. */
  const adopt = () => {
    for (const root of [document, ...roots]) for (const animation of root.getAnimations()) if (!held.has(animation) && byTime(animation) && real.state.get.call(animation) !== 'finished') hold(animation);
  };
  // A hair after the moment: exactly on the border of a turn, rounding makes Chrome show the end of the last one (1.2 s of a 0.4 s loop).
  const HAIR = 0.0001;
  const place = () => {
    for (const [animation, state] of held) {
      const shows = real.state.get.call(animation);
      if (shows === 'idle') { held.delete(animation); continue; }
      const changed = (shows === 'paused') !== state.still;
      if (changed) Object.assign(state, { from: ownTime(state), at: now, still: shows === 'paused' });
      // When animation-play-state changes, Chrome shows the first frame until it is given a time it did not have before.
      real.time.set.call(animation, ownTime(state) + (changed ? 2 * HAIR : HAIR));
    }
  };
  const endOf = (animation, state) => {
    if (state.still || !state.rate || !animation.effect) return Infinity;
    const target = state.rate > 0 ? animation.effect.getComputedTiming().endTime : 0;
    return state.at + (target - state.from) / state.rate;
  };
  const finish = (animation, state) => {
    // What starts next takes off from the end of this one, and Chrome knows that place only after it has worked out the styles.
    if (animation.effect?.target) void getComputedStyle(animation.effect.target).opacity;
    held.delete(animation);
    real.rate.set.call(animation, state.rate);
    // It gets a start so long ago that it is over by now. After finish() alone Chrome starts it once more from 0.
    const over = state.rate > 0 ? animation.effect.getComputedTiming().endTime + 1 : -1;
    real.start.set.call(animation, real.timeline.get.call(animation.timeline) - over / state.rate);
    call.finish.call(animation);
  };

  Element.prototype.animate = function animate(...args) { const animation = native.animate.apply(this, args); stateOf(animation); return animation; };
  Element.prototype.attachShadow = function attachShadow(options) { const root = native.attachShadow.call(this, options); roots.add(root); return root; };
  const wrap = (name, change) => {
    proto[name] = function wrapped(...args) {
      const state = stateOf(this);
      return state ? change(this, state, ...args) : call[name].apply(this, args);
    };
  };
  const atEnd = (animation, state) => (state.rate >= 0 ? ownTime(state) >= animation.effect.getComputedTiming().endTime : ownTime(state) <= 0);
  const start = (animation, state) => {
    const from = atEnd(animation, state) ? (state.rate >= 0 ? 0 : animation.effect.getComputedTiming().endTime) : ownTime(state);
    real.rate.set.call(animation, 0);
    call.play.call(animation);
    real.time.set.call(animation, from);
    held.set(animation, { ...state, at: now, from, still: false });
  };
  wrap('play', start);
  wrap('pause', (animation, state) => { const from = ownTime(state); call.pause.call(animation); real.time.set.call(animation, from); Object.assign(state, { at: now, from, still: true }); });
  wrap('reverse', (animation, state) => { Object.assign(state, { from: ownTime(state), at: now, rate: -state.rate }); start(animation, state); });
  wrap('finish', finish);
  wrap('cancel', (animation, state) => { held.delete(animation); real.rate.set.call(animation, state.rate); call.cancel.call(animation); });
  wrap('updatePlaybackRate', (animation, state, rate) => { Object.assign(state, { from: ownTime(state), at: now, rate }); });
  const property = (name, was, get, set) => Object.defineProperty(proto, name, {
    ...was,
    get() { const state = held.get(this); return state ? get(state) : was.get.call(this); },
    set(value) { const state = value === null ? null : stateOf(this); if (state) set(this, state, value); else was.set.call(this, value); },
  });
  property('playbackRate', real.rate, (state) => state.rate, (animation, state, rate) => Object.assign(state, { from: ownTime(state), at: now, rate }));
  property('currentTime', real.time, ownTime, (animation, state, time) => { real.time.set.call(animation, time); Object.assign(state, { from: Number(time), at: now }); });
  property('startTime', real.start, (state) => (state.still ? null : state.at - state.from / state.rate), (animation, state, time) => {
    call.play.call(animation);
    Object.assign(state, { from: (now - time) * state.rate, at: now, still: false });
  });
  Object.defineProperty(AnimationTimeline.prototype, 'currentTime', { ...real.timeline, get() { return this instanceof DocumentTimeline ? now : real.timeline.get.call(this); } });

  let watched = false; // somebody listens for the start or the turn of an animation, so real frames are needed to send those events
  EventTarget.prototype.addEventListener = function addEventListener(type, ...rest) {
    if (/^(animation(start|iteration)|transition(run|start))$/.test(type)) watched = true;
    return native.listen.call(this, type, ...rest);
  };

  // ---------------------------------------------------------------------------------------------- films and SVG animation

  const media = HTMLMediaElement.prototype;
  const film = { time: access('currentTime', media), paused: access('paused', media), play: media.play, pause: media.pause };
  const films = new WeakMap(); // element → { at, from, playing }
  const filmOf = (el) => { if (!films.has(el)) films.set(el, { at: now, from: 0, playing: el.autoplay }); return films.get(el); };
  const filmTime = (el, s) => {
    const time = s.from + (s.playing ? ((now - s.at) / 1000) * el.playbackRate : 0);
    return el.loop && el.duration ? time % el.duration : Math.min(time, el.duration || time);
  };
  // The browser would tell the page about every stop this clock makes, and never about the playing. So the page hears it from here.
  const tell = (el, ...names) => { for (const name of names) el.dispatchEvent(new Event(name)); };
  for (const name of ['play', 'playing', 'pause']) native.listen.call(window, name, (event) => { if (event.isTrusted) event.stopImmediatePropagation(); }, true);
  media.play = function play() {
    const s = filmOf(this);
    if (!s.playing) Promise.resolve().then(() => tell(this, 'play', 'playing'));
    Object.assign(s, { from: this.ended ? 0 : filmTime(this, s), at: now, playing: true });
    return Promise.resolve();
  };
  media.pause = function pause() {
    const s = filmOf(this);
    if (s.playing) Promise.resolve().then(() => tell(this, 'pause'));
    Object.assign(s, { from: filmTime(this, s), at: now, playing: false });
  };
  Object.defineProperty(media, 'currentTime', { ...film.time, get() { return filmTime(this, filmOf(this)); }, set(value) { Object.assign(filmOf(this), { from: Number(value), at: now }); } });
  Object.defineProperty(media, 'paused', { ...film.paused, get() { return !filmOf(this).playing; } });

  const all = (selector) => [document, ...roots].flatMap((root) => [...root.querySelectorAll(selector)]);
  const showFilms = () => Promise.all(all('video').map(async (el) => {
    const s = filmOf(el);
    const wanted = filmTime(el, s);
    film.pause.call(el);
    // A thousandth of a second into the picture: exactly on the border the browser may show the one before.
    const target = Math.min(wanted + 0.001, Math.max(0, (el.duration || 0) - 0.0005));
    if (!el.duration || Math.abs(film.time.get.call(el) - target) < 0.0004) return;
    const seeked = new Promise((resolve) => { native.listen.call(el, 'seeked', resolve, { once: true }); });
    film.time.set.call(el, target);
    await within(seeked, 5000);
    if (s.playing && !el.loop && wanted >= el.duration) { s.playing = false; s.from = el.duration; tell(el, 'pause', 'ended'); }
  }));
  const born = new WeakMap(); // svg → when it was first seen
  const showSvg = () => {
    const parts = all('animate,animateTransform,animateMotion,set');
    for (let svg of parts) {
      while (svg.ownerSVGElement) svg = svg.ownerSVGElement;
      if (!svg.setCurrentTime) continue;
      if (!born.has(svg)) born.set(svg, now);
      svg.pauseAnimations();
      svg.setCurrentTime((now - born.get(svg)) / 1000);
    }
  };

  // ---------------------------------------------------------------------------------------------- moving on

  const outside = { workers: 0, sound: 0 };
  if (window.Worker) window.Worker = new Proxy(window.Worker, { construct: (target, args) => { outside.workers += 1; return Reflect.construct(target, args); } });
  if (window.AudioContext) window.AudioContext = new Proxy(window.AudioContext, { construct: (target, args) => { outside.sound += 1; return Reflect.construct(target, args); } });

  const settle = async () => { await flush(); adopt(); };
  /** The next timer or end of an animation up to `limit`, or nothing. */
  const nextDue = (limit) => {
    let next = null;
    for (const item of timers.values()) if (item.at <= limit && (!next || item.at < next.at)) next = { at: item.at, go: () => fire(item) };
    for (const [animation, state] of held) {
      const at = endOf(animation, state);
      if (at <= limit && (!next || at < next.at)) next = { at, ends: true, go: () => finish(animation, state) };
    }
    return next;
  };
  const advance = async (time) => {
    adopt();
    for (let next = nextDue(time), steps = 0; next; next = nextDue(time), steps += 1) {
      if (steps > 20_000) throw new Error('The page keeps starting new timers without letting time go on.');
      now = Math.max(now, next.at);
      place();
      next.go();
      if (next.ends) await realFrame();
      await settle();
    }
    now = time;
    place();
    runFrames();
    await settle();
    place();
    if (watched) await realFrame();
  };

  const inner = () => Array.from({ length: window.length }, (_, i) => window[i]).flatMap((frame) => { try { return frame.__clock ? [frame.__clock] : []; } catch { return []; } });

  let started = false;
  window.__clock = {
    get now() { return now; },
    /** All that run or are still to come. Held still, one that waits for its delay is not in document.getAnimations(). */
    animations: () => [...new Set([...document.getAnimations(), ...held.keys()])],
    /** look = false leaves films and SVG animation where they are, for a moment nobody takes a picture of. */
    async to(time, ticks = 1, look = true) {
      started = true;
      const from = now;
      const count = time > from ? ticks : 1;
      for (let tick = 1; tick <= count; tick += 1) await advance(tick === count ? time : from + ((time - from) * tick) / count);
      if (look) { showSvg(); await showFilms(); }
      await Promise.all(inner().map((clock) => clock.to(time, ticks, look)));
    },
    /** Resolves with a list of what did not arrive. */
    async ready(limit = 15_000) {
      const missing = [];
      // While the page waits for something of its own, what is due at once may happen: players say "loaded" in a timer of 0 ms.
      let open = true;
      const own = Promise.resolve(window.motionReady).then(() => { open = false; }, () => { open = false; return 'failed'; });
      const idle = async () => {
        for (;;) {
          await realFrame();
          if (!open) return;
          for (const item of [...timers.values()]) if (item.at <= now && timers.has(item.id)) { fire(item); await settle(); }
          runFrames();
          await settle();
        }
      };
      if (window.motionReady) idle();
      const came = await within(own, limit);
      open = false;
      if (came === 'late') missing.push('window.motionReady did not resolve. Time stands still until the first frame, so it must not wait for a timer.');
      if (came === 'failed') missing.push('window.motionReady was rejected: something the page needs did not load.');
      await within(document.fonts.ready, limit);
      for (const face of document.fonts) if (face.status === 'error') missing.push(`font ${face.family} (${face.weight}) did not load`);
      await Promise.all(all('img').map(async (img) => {
        if (img.loading === 'lazy') img.loading = 'eager';
        if (await within(img.decode().then(() => null, () => 'broken'), limit)) missing.push(`picture ${img.currentSrc || img.src || '(no address)'} did not load`);
      }));
      await Promise.all(all('video').map(async (el) => {
        el.preload = 'auto';
        film.pause.call(el);
        const loaded = new Promise((resolve) => { if (el.readyState >= 2) resolve(); else { native.listen.call(el, 'loadeddata', resolve, { once: true }); native.listen.call(el, 'error', () => resolve('broken'), { once: true, capture: true }); } });
        if (await within(loaded, limit)) missing.push(`film ${el.currentSrc || el.src || '(no address)'} did not load`);
        else if (el.autoplay && filmOf(el).playing) tell(el, 'play', 'playing');
      }));
      return missing;
    },
    outside() {
      const lost = [...document.querySelectorAll('iframe')].filter((frame) => { try { return !frame.contentWindow.__clock; } catch { return true; } }).length;
      return [outside.workers && `${outside.workers} worker${outside.workers > 1 ? 's' : ''}`, outside.sound && 'sound made or analysed in the page', lost && `${lost} iframe${lost > 1 ? 's' : ''} from another place`].filter(Boolean);
    },
  };

  // While the page loads, time stands at 0. Animations that already started are caught at the next real frame.
  const watch = () => { if (started) return; adopt(); place(); native.raf(watch); };
  native.raf(watch);
  native.listen.call(document, 'DOMContentLoaded', () => { for (const el of document.querySelectorAll('*')) if (el.shadowRoot) roots.add(el.shadowRoot); adopt(); place(); });
})();
