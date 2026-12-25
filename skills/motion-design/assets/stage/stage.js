/**
 * A small timeline for scenes that become films, loops, GIFs or stickers. No library, no build step.
 *
 * Everything on it is a function of time: film.seek(1.25) shows 1.25 s, whatever was shown before. So every frame can be
 * rendered, looked at and repeated, and a change is one line.
 *
 * Write the HTML and CSS of the finished picture first, where everything has arrived. Then say how it got there:
 *
 *   const film = stage({
 *     seconds: 5, fps: 30, loop: false,
 *     shapes: { wide: [1920, 1080], story: [1080, 1920] },          // the first is the main one
 *     beats: { drop: [0.3, 'The dot falls in'], name: [1.1, 'The name opens'], rest: [2, 'Everything is readable'], out: 4.5 },
 *     still: 'rest',                                                // the moment that stands for the whole film
 *   });
 *   film.move('#dot', { at: 'drop', for: 0.5, y: ['-60cqh', 0], ease: 'fall' });
 *   film.move('.word', { at: 'name', for: 0.6, each: 0.05, y: ['140%', 0], ease: 'out' });
 *   film.move('#dot', { at: 'out', for: 0.4, scale: [1, 0], ease: 'in' });
 *   film.cue('hit', { at: 'drop+0.5', file: 'sounds/hit.wav', gain: -6 });
 *   film.draw(({ t, part }) => { … part('drop', 0.5, 'out') … });    // a canvas, or anything else that move() cannot do
 *
 * What moves: a CSS selector, an element, or a list of them.
 * at     seconds, a beat, or a beat with a distance: 'drop', 'drop+0.2', 'out-0.1'; film.time('drop+0.2') gives it in seconds
 * for    seconds; 0 = at once. A spring brings its own length: without "for" it runs as it feels, with it the whole swing is stretched
 *        or squeezed to that length
 * each   seconds between one element and the next; from: 'first' | 'last' | 'middle'
 * ease   linear · out (arrive) · in (leave) · inOut (go from here to there) · snap (arrive fast) · fall · rise · back (a little too far) ·
 *        [x1, y1, x2, y2] · 'spring(0.5, 0.3)' = length as felt, bounce 0 to 1
 * What can move, always as [from, to]; 'now' as the first value = from where the move before has brought it, also when that is not over
 *        yet: x, y (px, %, or cqw/cqh/cqmin = hundredths of the stage), scale, scaleX, scaleY, rotate,
 *        opacity, blur, reveal (0 to 1, with side: 'left' | 'right' | 'top' | 'bottom' | 'middle'), draw and undraw (0 to 1 of an
 *        SVG line), number (with format), color, background, fill, stroke, and any '--variable'.
 * Several moves of the same thing on one element follow each other; between them it stays where the last one left it. Things turn and
 * grow around their middle, also parts of an SVG, unless CSS gives them a transform-origin.
 *
 * Many versions of one scene (names, prices, languages): <b data-from="name">Longest name</b> takes its words from the address,
 * scene.html?name=…. "lang" sets the language of the page.
 *
 * One scene for a film with its ground and for one without, to be laid over something else: film.transparent is true for the second, and
 * CSS finds it with [data-transparent]. In a browser: scene.html?transparent.
 *
 * Opened in a browser, the page plays itself: space = play and stop, ← → = one frame, shift + ← → = from beat to beat.
 */
(() => {
  // ---------------------------------------------------------------------------------------------- curves

  const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
  function bezier(x1, y1, x2, y2) {
    const at = (a, b, s) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
    return (p) => {
      if (p <= 0 || p >= 1) return clamp(p);
      let [low, high] = [0, 1];
      for (let i = 0; i < 40; i += 1) { const middle = (low + high) / 2; if (at(x1, x2, middle) < p) low = middle; else high = middle; }
      return at(y1, y2, (low + high) / 2);
    };
  }
  /** length as felt and bounce, the way SwiftUI counts; the result carries .seconds, the time until it really rests. */
  function spring(length, bounce) {
    const w = (2 * Math.PI) / length;
    const z = clamp(1 - bounce, 0.05, 1);
    const wd = w * Math.sqrt(1 - z * z);
    const x = (t) => (z === 1 ? 1 - Math.exp(-w * t) * (1 + w * t) : 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t)));
    let seconds = 0.05;
    for (let t = 0; t < 12; t += 0.005) if (Math.abs(1 - x(t)) > 0.001) seconds = t + 0.005;
    return Object.assign((p) => (p >= 1 ? 1 : x(Math.max(0, p) * seconds)), { seconds });
  }
  const EASE = {
    linear: (p) => p, out: bezier(0.33, 1, 0.68, 1), in: bezier(0.32, 0, 0.67, 0), inOut: bezier(0.65, 0, 0.35, 1), snap: bezier(0.16, 1, 0.3, 1),
    fall: (p) => p * p, rise: (p) => 1 - (1 - p) ** 2, back: bezier(0.34, 1.4, 0.64, 1),
  };
  const curves = new Map();
  function curve(ease) {
    if (typeof ease === 'function') return ease;
    const key = String(ease);
    if (!curves.has(key)) {
      const [, length, bounce] = key.match(/^spring\(\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/) ?? [];
      const made = Array.isArray(ease) && ease.length === 4 ? bezier(...ease) : length ? spring(Number(length), Number(bounce)) : EASE[key];
      if (!made) throw new Error(`stage: no curve "${key}". There are ${Object.keys(EASE).join(', ')}, [x1, y1, x2, y2] and 'spring(0.5, 0.3)'.`);
      curves.set(key, made);
    }
    return curves.get(key);
  }

  // ---------------------------------------------------------------------------------------------- what can move

  const between = (a, b, p) => a + (b - a) * p;
  const withUnit = (value) => (typeof value === 'number' ? `${value}px` : value);
  const length = (a, b, p) => (typeof a === 'number' && typeof b === 'number' ? `${between(a, b, p)}px` : `calc(${withUnit(a)} * ${1 - p} + ${withUnit(b)} * ${p})`);
  const color = (a, b, p) => `color-mix(in oklab, ${a}, ${b} ${clamp(p) * 100}%)`;
  const KINDS = { x: length, y: length, scale: between, scaleX: between, scaleY: between, rotate: between, opacity: between, blur: between, reveal: between, draw: between, undraw: between, number: between, color, background: color, fill: color, stroke: color };
  const kindOf = (name) => KINDS[name] ?? (name.startsWith('--') ? (a, b, p) => (typeof a === 'number' && typeof b === 'number' ? between(a, b, p) : length(a, b, p)) : null);
  // The side that opens is cut; the others get room, because accents, descenders and stacked marks reach out of the box.
  const REVEAL = {
    left: (cut) => `inset(-30% ${cut}% -30% -5%)`, right: (cut) => `inset(-30% -5% -30% ${cut}%)`, top: (cut) => `inset(-30% -5% ${cut}% -5%)`, bottom: (cut) => `inset(${cut}% -5% -30% -5%)`,
    middle: (cut) => `inset(-30% ${cut / 2}% -30% ${cut / 2}%)`,
  };

  /** What the moves of one property come to at a time. 'now' at the start of a move = what the ones before it have come to by then. */
  function valueAt(moves, t) {
    const i = Math.max(0, moves.findLastIndex((move) => move.begins <= t));
    const { values: [from, to], mix, begins, ends, easing } = moves[i];
    if (from === 'now' && !i) throw new Error("stage: a move from 'now' needs one before it that says where the thing is.");
    return mix(from === 'now' ? valueAt(moves.slice(0, i), begins) : from, to, easing(ends > begins ? clamp((t - begins) / (ends - begins)) : t >= begins ? 1 : 0));
  }

  /**
   * A part of an SVG would turn and grow around the corner of the drawing. Like everything else it gets its own middle. One that has a
   * transform of its own, as drawing programs write it, must also stay where that puts it: this is why it is moved there and back.
   */
  function ownMiddle(el) {
    if (!el.ownerSVGElement || getComputedStyle(el).transformOrigin !== '0px 0px') return;
    const own = el.transform?.baseVal.consolidate()?.matrix;
    if (own) {
      const { x, y, width, height } = el.getBBox();
      const middle = new DOMPoint(x + width / 2, y + height / 2);
      const there = middle.matrixTransform(own);
      el.style.translate = `${there.x - middle.x}px ${there.y - middle.y}px`;
      el.style.transform = `translate(${-there.x}px, ${-there.y}px) matrix(${own.a}, ${own.b}, ${own.c}, ${own.d}, ${own.e}, ${own.f}) translate(${middle.x}px, ${middle.y}px)`;
    }
    Object.assign(el.style, { transformBox: 'fill-box', transformOrigin: 'center' });
  }

  /** Where the CSS has put an element with translate, for example -50% 0. The way it moves is added to that. */
  const homeOf = (el) => { const { translate } = getComputedStyle(el); return translate === 'none' ? null : translate.match(/calc\((?:[^()]|\([^()]*\))*\)|\S+/g); };

  /**
   * What a line has to say about its length, so that 1 is all of it. One that keeps its width when its drawing is stretched
   * (vector-effect: non-scaling-stroke) has its dashes counted in pixels: it would stop somewhere on the way. Slow, so ask once.
   */
  function wholeLine(el) {
    if (getComputedStyle(el).vectorEffect !== 'non-scaling-stroke') return 1;
    const [length, toPixels] = [el.getTotalLength(), el.getCTM()];
    const points = Array.from({ length: 101 }, (_, i) => el.getPointAtLength((length * i) / 100).matrixTransform(toPixels));
    return length / points.slice(1).reduce((sum, { x, y }, i) => sum + Math.hypot(x - points[i].x, y - points[i].y), 0);
  }

  function apply(el, v, extra) {
    const { style } = el;
    if ('x' in v || 'y' in v) style.translate = [v.x ?? 0, v.y ?? 0].map((way, i) => (extra.home ? `calc(${extra.home[i] ?? '0px'} + ${withUnit(way)})` : way)).join(' ');
    if ('scale' in v || 'scaleX' in v || 'scaleY' in v) style.scale = `${(v.scale ?? 1) * (v.scaleX ?? 1)} ${(v.scale ?? 1) * (v.scaleY ?? 1)}`;
    if ('rotate' in v) style.rotate = `${v.rotate}deg`;
    if ('opacity' in v) style.opacity = clamp(v.opacity);
    if ('blur' in v) style.filter = v.blur > 0.02 ? `blur(${v.blur}px)` : 'none';
    // At 0 nothing at all is left. Cut exactly at its edge, a hairline of it would stand there.
    if ('reveal' in v) style.clipPath = v.reveal > 0 ? REVEAL[extra.side ?? 'left']((1 - v.reveal) * 105 - 5) : 'inset(50%)';
    if ('draw' in v || 'undraw' in v) {
      const [start, end] = [clamp(v.undraw ?? 0), clamp(v.draw ?? 1)];
      const [there, whole] = [end - start > 0.0005, start <= 0 && end >= 1];
      // A line of no length still draws its round ends.
      style.visibility = there ? 'visible' : 'hidden';
      if (there && !whole) el.setAttribute('pathLength', extra.length ??= wholeLine(el));
      // Drawn to its end it is a plain line again: as one long dash its edges come out a shade different.
      style.strokeDasharray = whole ? 'none' : `${Math.max(0, end - start)} 2`;
      style.strokeDashoffset = -start;
    }
    if ('number' in v) el.textContent = (extra.format ?? ((n) => Math.round(n).toLocaleString('en')))(v.number);
    for (const name of ['color', 'background', 'fill', 'stroke']) if (name in v) style[name] = v[name];
    for (const name in v) if (name.startsWith('--')) style.setProperty(name, v[name]);
  }

  /** Where a Burmese syllable begins: a letter that no ် and no ္ turns into the end of the one before it, and that does not hang under another. */
  const SYLLABLE = /(?<!\u1039)(?=(?=\p{Script=Myanmar})(?![\u104a\u104b])[\p{Lo}\p{Nd}\p{P}](?!\u1037?[\u103a\u1039]))/u;

  /**
   * All letters of a logo are often one path. Cuts it into letters, from left to right: a hole stays in its letter, a dot over its i.
   * Where a small m begins depends on the shape before it, so the browser is asked for the place.
   */
  function letters(path) {
    const probe = path.cloneNode();
    probe.removeAttribute('id');
    path.after(probe);
    const box = (d) => { probe.setAttribute('d', d); return probe.getBBox(); };
    const NUMBER = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?';
    const start = new RegExp(`^(m)[\\s,]*(${NUMBER})[\\s,]*(${NUMBER})[\\s,]*`, 'i');
    let before = '';
    const shapes = path.getAttribute('d').match(/m[^m]*/gi).map((text) => {
      const [head, m] = text.match(start);
      box(`${before}${head}h.01`);
      const { x, y } = probe.getPointAtLength(probe.getTotalLength());
      before += text;
      const rest = text.slice(head.length);
      const d = `M${x - 0.01} ${y}${/^[a-z]/i.test(rest) ? '' : m === 'm' ? 'l' : 'L'}${rest}`;
      return { d, box: box(d) };
    });
    probe.remove();
    const found = [];
    for (const shape of shapes.sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height)) {
      const { x, y, width, height } = shape.box;
      const home = found.find(({ box: b }) => {
        const shared = Math.min(b.x + b.width, x + width) - Math.max(b.x, x);
        const gap = Math.max(b.y - (y + height), y - (b.y + b.height));
        return shared > 0.6 * Math.min(width, b.width) && gap < 0.3 * b.height;
      });
      if (home) home.d += shape.d; else found.push(shape);
    }
    // A group takes over name and place of the path, so that CSS for #name still reaches the letters.
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    for (const name of ['id', 'transform']) if (path.hasAttribute(name)) { group.setAttribute(name, path.getAttribute(name)); path.removeAttribute(name); }
    group.append(...found.sort((a, b) => a.box.x - b.box.x).map(({ d }) => { const el = path.cloneNode(); el.setAttribute('d', d); return el; }));
    path.replaceWith(group);
    return [...group.children];
  }

  // ---------------------------------------------------------------------------------------------- the stage

  window.stage = function stage({ seconds, fps = 30, loop = false, shapes = { wide: [1920, 1080] }, beats = {}, still, sound }) {
    if (!(seconds > 0)) throw new Error('stage: how long is it? Pass seconds.');
    const rendering = !!window.__clock;
    const root = document.querySelector('#stage');
    const address = new URLSearchParams(location.search);
    const wanted = window.__view?.shape || address.get('shape');
    const shape = shapes[wanted] ? wanted : Object.keys(shapes)[0];
    const [width, height] = window.__view?.shape && !shapes[wanted] ? [window.__view.width, window.__view.height] : shapes[shape];
    root.style.setProperty('--w', width);
    root.style.setProperty('--h', height);
    document.documentElement.dataset.shape = shape;
    // One scene for many names: scene.html?name=…&lang=my puts the words into <b data-from="name">.
    if (address.has('lang')) document.documentElement.lang = address.get('lang');
    if (address.has('transparent')) document.documentElement.dataset.transparent = '';
    for (const el of root.querySelectorAll('[data-from]')) {
      if (address.has(el.dataset.from)) el.textContent = address.get(el.dataset.from);
      if (!el.closest('[dir]')) el.dir = 'auto';
    }

    const list = Object.entries(beats).map(([name, value]) => ({ name, at: [value].flat()[0], note: [value].flat()[1] ?? '' })).sort((a, b) => a.at - b.at);
    /** 'drop+0.2' → seconds. */
    const time = (value) => {
      if (typeof value === 'number') return value;
      const [, name, distance = 0] = String(value).match(/^(.+?)\s*([+-]\s*[\d.]+)?$/);
      const beat = list.find((item) => item.name === name);
      if (!beat) throw new Error(`stage: no beat "${name}". There are ${list.map((item) => item.name).join(', ') || 'none'}.`);
      return beat.at + Number(String(distance).replace(/\s/g, ''));
    };

    const tracks = new Map(); // element → { extra, props: name → [{ values, mix, begins, ends, easing }] }
    const drawings = [];
    const cues = [];
    const rows = [];

    const film = {
      seconds, fps, loop, shape, width, height, time, transparent: 'transparent' in document.documentElement.dataset,

      move(target, options) {
        const { at = 0, each = 0, from = 'first', ease = 'out', side, format, ...props } = options;
        delete props.for;
        const elements = [target].flat().flatMap((one) => (typeof one === 'string' ? [...root.querySelectorAll(one)] : one instanceof Element ? [one] : [...one ?? []]));
        if (!elements.length) throw new Error(`stage: nothing on the stage matches ${target}`);
        const easing = curve(ease);
        const start = time(at);
        const lasts = options.for ?? easing.seconds ?? 0.6;
        const last = elements.length - 1;
        const place = { first: (i) => i, last: (i) => last - i, middle: (i) => Math.abs(i - last / 2) }[from];
        elements.forEach((el, i) => {
          if (!tracks.has(el)) {
            ownMiddle(el);
            tracks.set(el, { extra: { home: homeOf(el) }, props: {} });
          }
          const track = tracks.get(el);
          if (side) track.extra.side = side;
          if (format) track.extra.format = format;
          for (const [name, values] of Object.entries(props)) {
            const mix = kindOf(name);
            if (!mix || !Array.isArray(values) || values.length !== 2) throw new Error(`stage: ${name}: ${JSON.stringify(values)} cannot move. Write it as [from, to]; there are ${Object.keys(KINDS).join(', ')} and '--variables'.`);
            const begins = start + place(i) * each;
            (track.props[name] ??= []).push({ values, mix, begins, ends: begins + lasts, easing });
            track.props[name].sort((a, b) => a.begins - b.begins);
          }
        });
        const spread = Math.max(...elements.map((_, i) => place(i))) * each;
        rows.push({ what: [target].flat().every((one) => typeof one === 'string') ? String(target).replaceAll(',', ', ') : elements[0].id ? `#${elements[0].id}` : elements[0].classList[0] ? `.${elements[0].classList[0]}` : elements[0].localName, count: elements.length, at: String(at), start, seconds: lasts, spread, ease: typeof ease === 'function' ? 'own curve' : String(ease), props });
        return film;
      },

      draw(paint) { drawings.push(paint); return film; },

      /** A sound that belongs to a moment. Without a file it is a marker for whoever makes the sound. */
      cue(name, { at, file, gain = 0 }) { cues.push({ name, at: time(at), file, gain }); return film; },

      /**
       * Cuts the words of an element into parts that can move alone and returns them. 'letters' works for scripts whose letters stand
       * alone (Latin, Greek, Cyrillic, Chinese …). Burmese is cut into syllables instead, Thai, Khmer, Arabic, Hindi and all others into
       * words, because their letters join, stack and change places. An SVG path that holds a whole word gives a path for each letter.
       */
      split(target, by = 'words') {
        const box = (text) => Object.assign(document.createElement('span'), { textContent: text, style: 'display: inline-block' });
        return [...root.querySelectorAll(target)].flatMap((el) => {
          if (el.localName === 'path') return letters(el);
          const text = el.textContent.replace(/\s+/g, ' ').trim();
          const language = el.closest('[lang]')?.lang || undefined;
          const cut = (part, granularity) => [...new Intl.Segmenter(language, { granularity }).segment(part)].map((item) => item.segment);
          const alone = /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Armenian}\p{Script=Georgian}\p{Script=Hebrew}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Common}\p{Script=Inherited}]*$/u;
          const joined = !alone.test(text);
          // Punctuation stays with the word before it. The dictionary also tears Burmese syllables (အကော|င့်) and small beginnings of words (အ|ရင်): together again.
          const belongs = (part, before) => /^[\p{P}\p{S}]+$/u.test(part) || (/^\p{Script=Myanmar}/u.test(part) && (/^[အတမ]$/.test(before) || part.search(SYLLABLE) !== 0));
          const words = cut(text, 'word').reduce((all, part) => { if (all.length && all.at(-1).trim() && belongs(part, all.at(-1))) all[all.length - 1] += part; else all.push(part); return all; }, []);
          el.setAttribute('aria-label', text);
          el.dataset.text = '';
          // Boxes stand in the direction of the paragraph: without dir="rtl" the words of an Arabic line would change places.
          if (!el.closest('[dir]')) {
            const { textAlign } = getComputedStyle(el);
            el.dir = 'auto';
            if (textAlign === 'start' && getComputedStyle(el).direction === 'rtl') el.style.textAlign = 'left'; // where it stood before
          }
          const parts = [];
          el.replaceChildren(...words.map((word) => {
            if (!word.trim()) return document.createTextNode(word);
            const whole = box(word);
            whole.setAttribute('aria-hidden', 'true');
            const pieces = by !== 'letters' ? [word] : !joined ? cut(word, 'grapheme') : word.split(SYLLABLE);
            if (pieces.length < 2) { parts.push(whole); return whole; }
            const letters = pieces.map(box);
            whole.style.whiteSpace = 'nowrap'; // no new line in the middle of a word
            whole.replaceChildren(...letters);
            parts.push(...letters);
            return whole;
          }));
          return parts;
        });
      },

      /** 0 to 1: how far a stretch of time is, for draw(). */
      part: (at, lasts, ease = 'linear') => curve(ease)(clamp((film.t - time(at)) / lasts)),

      seek(t) {
        film.t = t;
        for (const [el, { extra, props }] of tracks) {
          const now = {};
          for (const [name, moves] of Object.entries(props)) now[name] = valueAt(moves, t);
          apply(el, now, extra);
        }
        for (const paint of drawings) paint({ t, part: film.part, film });
      },

      info: () => ({ seconds, fps, loop, shapes, shape, beats: list, cues, sound: sound ?? null, still: still === undefined ? null : time(still), draws: drawings.length > 0, moves: rows.map((row) => ({ ...row, props: Object.fromEntries(Object.entries(row.props).map(([name, values]) => [name, values.map(String)])) })) }),
    };
    window.stage.film = film;
    film.t = 0;

    // The moves are added after this call, so the first picture is drawn when the page's script has run.
    if (rendering) {
      const step = () => { film.seek(performance.now() / 1000); requestAnimationFrame(step); };
      requestAnimationFrame(step);
    } else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => player(film, { root, list, shapes, still, sound, cues }));
    else queueMicrotask(() => player(film, { root, list, shapes, still, sound, cues }));
    return film;
  };

  // ---------------------------------------------------------------------------------------------- the player, for people

  function player(film, { root, list, shapes, still, sound, cues }) {
    const fit = () => {
      const room = innerHeight - (bar ? 64 : 0);
      const size = Math.min(innerWidth / film.width, room / film.height);
      root.style.transform = `translate(${(innerWidth - film.width * size) / 2}px, ${(room - film.height * size) / 2}px) scale(${size})`;
    };
    const plain = new URLSearchParams(location.search).has('plain'); // ?plain: only the picture, for embedding
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let bar = null;
    let playing = false;
    let speed = 1;
    let last = 0;
    let t = calm && still !== undefined ? film.time(still) : 0;
    const music = sound ? new Audio(sound) : null;
    const sounds = new Map(cues.filter((cue) => cue.file).map((cue) => [cue, Object.assign(new Audio(cue.file), { volume: clamp(10 ** (cue.gain / 20)) })]));

    const show = (time) => {
      const before = t;
      t = time;
      film.seek(t);
      if (playing && speed === 1) for (const [cue, audio] of sounds) if (cue.at > before && cue.at <= t) { audio.currentTime = 0; audio.play().catch(() => {}); }
      if (!bar) return;
      bar.querySelector('input').value = t;
      const beat = list.findLast((item) => item.at <= t + 0.0005);
      bar.querySelector('output').textContent = `${t.toFixed(2)} s · ${Math.round(t * film.fps)}${beat ? ` · ${beat.name}` : ''}`;
    };
    const play = (on) => {
      playing = on;
      last = performance.now();
      if (on && t >= film.seconds - 0.001) t = 0;
      if (music) { if (on && speed === 1) { music.currentTime = t; music.play().catch(() => {}); } else music.pause(); }
      if (bar) bar.querySelector('button').textContent = on ? '❚❚' : '▶';
    };
    const jump = (time) => { play(false); show(clamp(Math.round(time * film.fps) / film.fps, 0, film.seconds)); };
    const frame = (now) => {
      if (playing) {
        const next = t + ((now - last) / 1000) * speed;
        if (next < film.seconds) show(next);
        else if (film.loop) { show(next % film.seconds); if (music) music.currentTime = t; } else { show(film.seconds - 0.0001); play(false); }
      }
      last = now;
      requestAnimationFrame(frame);
    };

    if (!plain) {
      const host = document.createElement('div');
      bar = host.attachShadow({ mode: 'open' });
      bar.innerHTML = `<style>:host{position:fixed;inset:auto 0 0;height:64px;z-index:9;color:#fff;background:#15171a;font:14px system-ui}
        div{display:flex;gap:12px;align-items:center;height:100%;padding:0 16px}input{width:100%;margin:0;display:block;accent-color:#6ea8fe}
        section{flex:1;position:relative}i{position:absolute;top:15px;font-style:normal;font-size:10px;line-height:12px;color:#9aa3af;white-space:nowrap;translate:-50% 0}i:nth-of-type(even){top:26px}
        button,select{font:inherit;color:inherit;background:#2a2e35;border:0;border-radius:6px;min-height:32px;min-width:40px;padding:0 8px}output{min-width:15ch;font-variant-numeric:tabular-nums}</style>
        <div><button aria-label="Play or stop">▶</button><section><input type="range" aria-label="Time" min="0" max="${film.seconds}" step="any">${list.map(({ name, at }) => `<i style="left:${(at / film.seconds) * 100}%">${name}</i>`).join('')}</section><output></output>
        <select aria-label="Speed"><option value="1">1×</option><option value="0.5">½×</option><option value="0.25">¼×</option></select>
        ${Object.keys(shapes).length > 1 ? `<select aria-label="Shape">${Object.keys(shapes).map((name) => `<option${name === film.shape ? ' selected' : ''}>${name}</option>`).join('')}</select>` : ''}</div>`;
      document.body.append(host);
      const [button, input, pace, picker] = ['button', 'input', 'select', 'select[aria-label=Shape]'].map((name) => bar.querySelector(name));
      button.onclick = () => play(!playing);
      input.oninput = () => jump(Number(input.value));
      pace.onchange = () => { speed = Number(pace.value); play(playing); };
      if (picker) picker.onchange = () => { const address = new URLSearchParams(location.search); address.set('shape', picker.value); location.search = address; };
    }
    addEventListener('keydown', (event) => {
      if (event.key === ' ') { event.preventDefault(); play(!playing); }
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!step) return;
      event.preventDefault();
      if (!event.shiftKey) jump(t + step / film.fps);
      else jump((step > 0 ? list.find((item) => item.at > t + 0.01) : list.findLast((item) => item.at < t - 0.01))?.at ?? (step > 0 ? film.seconds : 0));
    });
    addEventListener('resize', fit);
    fit();
    show(t);
    if (!calm) play(true);
    requestAnimationFrame(frame);
  }
})();
