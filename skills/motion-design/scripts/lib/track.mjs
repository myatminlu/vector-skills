/**
 * Follows everything in a page while the clock goes on: where each thing is, whether it can be seen, which texts can be read,
 * and which animations run. Used by motion-check.mjs. The page must come from openScene in scene.mjs.
 */
import { prepare } from './measure.mjs';

/** Runs inside the page and leaves window.__track behind. */
function install() {
  if (window.__track) return;
  const skip = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'LINK', 'META', 'BR', 'NOSCRIPT', 'script', 'style', 'title', 'desc', 'metadata', 'defs', 'clipPath', 'mask', 'linearGradient', 'radialGradient', 'filter', 'stop', 'symbol', 'animate', 'animateTransform', 'animateMotion', 'set']);
  const items = [];
  const known = new Map(); // element → its item
  const roots = () => { const list = [document.body]; for (const root of list) for (const el of root.querySelectorAll('*')) if (el.shadowRoot) list.push(el.shadowRoot); return list; };
  const cut = (box, by) => [Math.max(box[0], by[0]), Math.max(box[1], by[1]), Math.min(box[2], by[2]), Math.min(box[3], by[3])];
  const area = (box) => Math.max(0, box[2] - box[0]) * Math.max(0, box[3] - box[1]);
  const edges = (r) => [r.left, r.top, r.right, r.bottom];
  /** Where the four corners of a box from getBBox() are drawn. */
  const cornersBy = (m, { x, y, width, height }) => [[x, y], [x + width, y], [x + width, y + height], [x, y + height]].map(([a, b]) => [m.a * a + m.c * b + m.e, m.b * a + m.d * b + m.f]);
  /** What a <clipPath> lets through of an element of an SVG, as a box. null = cannot be said: then the element counts as whole. */
  const windowOf = (el, id) => {
    const clip = el.getRootNode().querySelector(`clipPath[id="${CSS.escape(id)}"]`);
    const own = clip && el instanceof SVGGraphicsElement && el.getScreenCTM();
    if (!own) return null;
    let space = new DOMMatrix([own.a, own.b, own.c, own.d, own.e, own.f]);
    if (clip.clipPathUnits.baseVal === 2) { const { x, y, width, height } = el.getBBox(); space = space.translate(x, y).scale(width, height); } // shares of its own box
    const points = [];
    for (const part of [clip, ...clip.children]) {
      const { translate, rotate, scale, transform } = getComputedStyle(part);
      if ([translate, rotate, scale].some((value) => value !== 'none')) return null;
      const place = transform === 'none' ? space : space.multiply(new DOMMatrix(transform));
      if (part === clip) space = place; else if (part.getBBox) points.push(...cornersBy(place, part.getBBox()));
    }
    const [x, y] = [0, 1].map((i) => points.map((point) => point[i]));
    return points.length ? [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] : null;
  };
  /** The rectangle around what a clip-path leaves; path() counts as whole. */
  const leftBy = (el, value, box) => {
    const [, id] = value.match(/^url\("?#(.+?)"?\)/) ?? [];
    if (id) return windowOf(el, id);
    const [, shape, inside] = value.match(/^(inset|polygon|circle|ellipse)\((.*)\)/) ?? [];
    if (!shape) return null;
    const [w, h] = [box[2] - box[0], box[3] - box[1]];
    const length = (part, full) => [...part.matchAll(/([+-]?)\s*([\d.]+)(%|px)/g)].reduce((sum, [, sign, number, unit]) => sum + (sign === '-' ? -1 : 1) * number * (unit === '%' ? full / 100 : 1), 0);
    const parts = (text) => text.match(/calc\((?:[^()]|\([^()]*\))*\)|\S+/g) ?? [];
    if (shape === 'inset') {
      const [t, r = t, b = t, l = r] = parts(inside.split(' round ')[0]).map((part, i) => length(part, i % 2 ? w : h));
      return [box[0] + l, box[1] + t, box[2] - r, box[3] - b];
    }
    if (shape === 'polygon') {
      const points = inside.replace(/^(nonzero|evenodd),/, '').split(',').map((point) => parts(point).map((part, i) => length(part, i ? h : w)));
      const [x, y] = [0, 1].map((i) => points.map((point) => point[i]));
      return [box[0] + Math.min(...x), box[1] + Math.min(...y), box[0] + Math.max(...x), box[1] + Math.max(...y)];
    }
    const [size, place = '50% 50%'] = inside.split(/\s*\bat\s+/);
    const [x, y] = parts(place).map((part, i) => length(part, i ? h : w));
    const [rx, ry = rx] = parts(size).map((part, i) => length(part, shape === 'circle' ? Math.hypot(w, h) / Math.SQRT2 : i ? h : w));
    return Number.isFinite(rx) && /\d/.test(size) ? [box[0] + x - rx, box[1] + y - ry, box[0] + x + rx, box[1] + y + ry] : null;
  };
  const words = (text, language) => { try { return [...new Intl.Segmenter(language || undefined, { granularity: 'word' }).segment(text)].filter((part) => part.isWordLike).length; } catch { return text.split(/\s+/).length; } };
  const blockOf = (el) => {
    const marked = el.closest('[data-text]');
    if (marked) return marked;
    let node = el;
    while (node.parentElement && node.parentElement !== document.body && /^(inline|contents|ruby)/.test(getComputedStyle(node).display)) node = node.parentElement;
    return node;
  };
  /** The words of a block without those of the blocks inside it. */
  const ownWords = (block) => {
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let text = '';
    while (walker.nextNode()) if (walker.currentNode.nodeName === 'BR') text += ' '; else if (known.get(walker.currentNode.parentElement)?.block === block) text += walker.currentNode.data ?? '';
    return text;
  };
  /** How large the letters are drawn, with everything that makes them larger or smaller. */
  const drawnSize = (el, style, box) => {
    const matrix = el instanceof SVGElement ? el.getScreenCTM?.() : null;
    const grown = matrix ? Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c)) : el.offsetWidth && el.offsetHeight ? Math.sqrt(area(box) / (el.offsetWidth * el.offsetHeight)) : 1;
    return parseFloat(style.fontSize) * grown;
  };
  /** How everything around it and it itself turn and scale a thing. null = in space, where nobody knows its corners. */
  const turnBy = (before, { rotate, scale, transform }) => {
    if (rotate === 'none' && scale === 'none' && transform === 'none') return before;
    if (!before || /matrix3d/.test(transform) || rotate.includes(' ')) return null;
    const [x, y = x] = scale === 'none' ? [1] : scale.split(' ').map(Number);
    return before.multiply(new DOMMatrix().rotate(parseFloat(rotate) || 0).scale(x, y)).multiply(new DOMMatrix(transform));
  };
  /** Its corners, when it stands at an angle. The box around a square that turns hardly moves, its corners do. Else: nothing, its box says it. */
  const cornersOf = (el, box, turn) => {
    const inside = el instanceof SVGGraphicsElement && el.localName !== 'svg';
    const m = inside ? el.getScreenCTM() : turn;
    if (!m || (Math.abs(m.b) + Math.abs(m.c) < 0.001 * (Math.abs(m.a) + Math.abs(m.d)) && m.a > 0 && m.d > 0)) return [];
    const [w, h] = [el.offsetWidth ?? el.clientWidth, el.offsetHeight ?? el.clientHeight]; // an <svg> knows only the second
    const [x, y] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
    return cornersBy(inside ? m : { a: m.a, b: m.b, c: m.c, d: m.d, e: x, f: y }, inside ? el.getBBox() : { x: -w / 2, y: -h / 2, width: w, height: h }).flat();
  };
  const alphaOf = (color) => Number(color.match(/^rgba\(.*,\s*([\d.]+)\)$|\/\s*([\d.]+)\)$/)?.slice(1).find(Boolean) ?? 1);
  const solid = (el) => {
    let opacity = 1;
    for (let node = el; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
    return opacity > 0.9 && (el instanceof SVGElement ? el.localName !== 'svg' : /^(IMG|VIDEO)$/.test(el.tagName) || alphaOf(getComputedStyle(el).backgroundColor) > 0.9);
  };
  /** Is a text out of sight, because something opaque stands in front of it or because its back is turned? Asked at five points of it. */
  const covered = (el, block, box) => [[0.5, 0.5], [0.15, 0.5], [0.85, 0.5], [0.3, 0.25], [0.7, 0.75]].filter(([x, y]) => {
    const pile = el.getRootNode().elementsFromPoint(box[0] + (box[2] - box[0]) * x, box[1] + (box[3] - box[1]) * y);
    const own = pile.findIndex((over) => over === block || el.contains(over));
    if (own < 0) return getComputedStyle(el).pointerEvents !== 'none';
    return pile.slice(0, own).some((over) => !over.contains(el) && solid(over));
  }).length >= 3;
  const svgShape = ['x', 'y', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'd', 'points', 'transform', 'x1', 'x2', 'y1', 'y2'];

  const itemOf = (el) => {
    let item = known.get(el);
    if (!item) {
      item = { id: items.length, el, name: window.__measure.nameOf(el), svg: el instanceof SVGElement, drives: new Set(), last: [] };
      items.push(item);
      known.set(el, item);
    }
    // Asked each time: a script can write the words later.
    if (!item.block && [...el.childNodes].some((node) => node.nodeType === 3 && node.data.trim()) && !el.closest('[data-read="no"]')) item.block = blockOf(el);
    return item;
  };

  const says = new Map(); // block → the texts it has shown, one after the other
  let told = 0;
  const bare = (text) => text.replace(/\s+/g, ' ').replace(/ ?[|_▌█] ?$/u, '').trim(); // without the cursor that blinks behind typed words
  /** Words that are being typed or deleted are one text. Whatever else takes their place is another: the next caption, the next number. */
  const textOf = (block, changed) => {
    const texts = says.get(block) ?? says.set(block, []).get(block);
    const text = changed && bare(block.getAttribute('aria-label') || ownWords(block));
    const last = texts.at(-1);
    if (text && !last?.text.startsWith(text)) {
      if (last && text.startsWith(last.text)) last.text = text; else texts.push({ id: (told += 1), text });
    }
    return texts.at(-1)?.id ?? -1;
  };

  /** What has changed since the last call: places and opacity in boxes, colours, words and states in looks. */
  const sample = () => {
    const boxes = [];
    const looks = [];
    const blocks = new Map();
    const view = [0, 0, innerWidth, innerHeight];
    const visit = (el, up) => {
      if (skip.has(el.tagName) || items.length > 1500) return;
      const item = itemOf(el);
      const style = getComputedStyle(el);
      const shown = style.display !== 'none' && style.visibility === 'visible';
      const box = edges(el.getBoundingClientRect());
      const opacity = shown ? up.opacity * Number(style.opacity) : 0;
      const left = style.clipPath === 'none' ? null : leftBy(el, style.clipPath, box);
      const clip = left ? cut(up.clip, left) : up.clip;
      // What moves by itself, not because the thing around it moves.
      const drive = { translate: style.translate, scale: style.scale, rotate: style.rotate, transform: style.transform, opacity: style.opacity, 'clip-path': style.clipPath, filter: style.filter, 'offset-distance': style.offsetDistance, 'stroke-dashoffset': item.svg ? style.strokeDashoffset : '' };
      const written = el.getAttribute('style') ?? '';
      if (item.svg) drive.shape = svgShape.map((name) => el.getAttribute(name)).join('|');
      if (item.drive) for (const name in drive) if (drive[name] !== item.drive[name]) item.drives.add(name);
      if (item.written !== undefined && item.written !== written) {
        for (const name of ['width', 'height', 'top', 'left', 'right', 'bottom', 'margin', 'padding', 'font-size', 'letter-spacing', 'line-height']) {
          const value = el.style.getPropertyValue(name);
          if (item.styles && item.styles[name] !== undefined && item.styles[name] !== value) item.drives.add(name);
          (item.styles ??= {})[name] = value;
        }
      }
      item.drive = drive;
      item.written = written;
      const visible = opacity > 0.04 && area(cut(box, clip)) > 0;
      const turn = turnBy(up.turn, style);
      const tenth = (v) => Math.round(v * 10) / 10;
      const now = [...box.map(tenth), Math.round(Number(style.opacity) * 100) / 100, visible ? 1 : 0, ...cornersOf(el, box, turn).map(tenth)];
      if (now.length !== item.last.length || now.some((value, i) => value !== item.last[i])) { boxes.push([item.id, ...now]); item.last = now; }
      const look = [style.color, style.backgroundColor, style.borderTopColor, style.boxShadow, el.src, el.value, el.checked, el.paused, [...el.childNodes].map((node) => (node.nodeType === 3 ? node.data : '')).join('')].join('|');
      if (item.look !== undefined && item.look !== look) looks.push(item.id);
      item.look = look;
      if (item.block) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const text = edges(range.getBoundingClientRect());
        const whole = area(text);
        const said = bare([...el.childNodes].map((node) => (node.nodeType === 3 ? node.data : '')).join(''));
        const changes = item.said !== undefined && item.said !== said; // a number that counts, words that are being typed
        const block = blocks.get(item.block) ?? { opacity: 1, seen: 1, x: 0, y: 0, parts: 0, size: 0 };
        block.changed ||= item.said !== said;
        item.said = said;
        block.size = Math.max(block.size, drawnSize(el, style, box));
        block.opacity = Math.min(block.opacity, opacity);
        const part = cut(text, clip);
        block.seen = Math.min(block.seen, area(part) && !changes && opacity > 0.5 && !covered(el, item.block, part) ? area(part) / whole : 0);
        block.x += text[0] + text[2];
        block.y += text[1] + text[3];
        block.parts += 1;
        block.low = Math.min(block.low ?? Infinity, text[1]);
        block.high = Math.max(block.high ?? -Infinity, text[3]);
        blocks.set(item.block, block);
      }
      const inner = style.overflow === 'visible' ? clip : cut(clip, box);
      for (const child of [...el.children, ...el.shadowRoot?.children ?? []]) visit(child, { opacity, clip: inner, turn });
    };
    for (const child of document.body.children) visit(child, { opacity: 1, clip: view, turn: new DOMMatrix() });
    // A text cut into strips is several copies in one place, each with a part of it in sight. Together they are one text: the first.
    const strips = new Map();
    for (const [el, b] of blocks) if (b.seen && b.seen < 0.85) {
      const key = `${ownWords(el)}|${Math.round(b.x / b.parts)}|${Math.round(b.y / b.parts)}`;
      if (strips.has(key)) strips.get(key).seen = Math.min(1, strips.get(key).seen + b.seen); else strips.set(key, b);
    }
    collect();
    return { boxes, looks, texts: [...blocks].map(([el, b]) => [textOf(el, b.changed), Math.round(b.opacity * 100) / 100, Math.round(b.seen * 100) / 100, Math.round(b.x / b.parts / 2), Math.round(b.y / b.parts / 2), Math.round(b.low), Math.round(b.high), Math.round(b.size * 10) / 10]) };
  };

  const animations = new Map();
  /** Every animation that has run so far, also those that are over. */
  const collect = () => {
    for (const animation of document.getAnimations().concat(roots().slice(1).flatMap((root) => root.getAnimations()))) {
      if (animations.has(animation) || !animation.effect) continue;
      const { target, pseudoElement } = animation.effect;
      const timing = animation.effect.getComputedTiming();
      const frames = animation.effect.getKeyframes();
      const props = new Set(frames.flatMap((frame) => Object.keys(frame)));
      for (const name of ['offset', 'computedOffset', 'easing', 'composite']) props.delete(name);
      // "background" in @keyframes names its place and its size too, although only the colour changes.
      for (const name of props) { const values = frames.filter((frame) => name in frame).map((frame) => String(frame[name])); if (values.length > 1 && values.every((value) => value === values[0])) props.delete(name); }
      if (frames.some((frame) => /blur\(/.test(frame.filter))) props.add('blur');
      if (!pseudoElement) for (const name of props) known.get(target)?.drives.add(name);
      animations.set(animation, {
        target: `${target ? window.__measure.nameOf(target) : '?'}${pseudoElement ?? ''}`, name: animation.animationName ?? animation.transitionProperty ?? animation.id, props: [...props],
        duration: timing.duration, delay: timing.delay, endless: timing.endTime === Infinity, end: timing.endTime === Infinity ? null : timing.endTime,
        byScroll: !(animation.timeline instanceof DocumentTimeline), thin: Math.min(target?.offsetWidth ?? 99, target?.offsetHeight ?? 99) <= 12, loader: !!target?.closest('[role=progressbar],[aria-busy=true],[role=status]'),
      });
    }
    return [...animations.values()];
  };

  window.__track = {
    sample,
    animations: collect,
    /** paints: there is something of its own to see, it does not only hold other things together. */
    names: () => items.map(({ name, drives, el }) => {
      const { backgroundColor, backgroundImage } = getComputedStyle(el);
      const ground = !(el instanceof SVGElement) && (alphaOf(backgroundColor) > 0.04 || backgroundImage !== 'none');
      const paints = ground || !el.childElementCount || [...el.childNodes].some((node) => node.nodeType === 3 && node.data.trim());
      return { name, drives: [...drives], up: known.get(el.parentElement)?.id ?? -1, paints };
    }),
    /** All texts there were, as far as someone is meant to read them. first, last = in their place; counts = its number goes on after it. */
    texts: () => [...says].flatMap(([block, texts]) => {
      const lang = block.closest('[lang]')?.lang ?? '';
      const kinds = texts.map(({ text }) => text.replace(/\p{N}+([.,’ ]\p{N}+)*/gu, '0'));
      return texts.map(({ id, text }, i) => ({ id, text, lang: lang.split('-')[0], words: words(text, lang), first: i === 0, last: i === texts.length - 1, counts: kinds.indexOf(kinds[i], i + 1) > 0 && kinds.filter((kind) => kind === kinds[i]).length > 2 }));
    }),
    /** What can be seen in the whole page now: texts and pictures. */
    content: () => {
      const seen = (el) => { let opacity = 1; for (let node = el; node; node = node.parentElement ?? node.getRootNode().host) opacity *= Number(getComputedStyle(node).opacity); const box = el.getBoundingClientRect(); return opacity > 0.1 && box.width > 1 && box.height > 1 && el.checkVisibility({ visibilityProperty: true }); };
      const list = [];
      for (const root of roots()) for (const el of root.querySelectorAll('*')) {
        if (skip.has(el.tagName)) continue;
        const own = [...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data).join(' ').replace(/\s+/g, ' ').trim();
        if (own) list.push({ what: own.slice(0, 60), seen: seen(el), control: !!el.closest('button,[role=button],[role=switch],summary') });
        else if (/^(IMG|VIDEO|svg|CANVAS|PICTURE)$/.test(el.tagName)) list.push({ what: `${el.tagName.toLowerCase()} ${el.getAttribute('alt') || el.getAttribute('aria-label') || (el.getAttribute('src') ?? '').split('/').at(-1).slice(0, 40)}`.trim(), seen: seen(el) });
      }
      return list;
    },
  };
}

/** Puts the follower into the page. */
export async function follow(page) {
  await prepare(page);
  await page.evaluate(install);
}

/** Goes to a time (ms) and says what has changed since the last call. */
export const step = (page, time, ticks = 1) => page.evaluate(async (t, n) => { await window.__clock.to(t, n); return window.__track.sample(); }, time, ticks);

/** Collects the samples of all frames into one track for each element: { name, drives, paints, frames: [[left, top, right, bottom, opacity, seen, and x, y of four corners when it is turned]] }. */
export function gather(samples, names) {
  const tracks = names.map((item) => ({ ...item, frames: [] }));
  const current = [];
  samples.forEach(({ boxes }, f) => {
    for (const [id, ...values] of boxes) current[id] = values;
    current.forEach((values, id) => { if (tracks[id]) tracks[id].frames[f] = values; });
  });
  return tracks;
}

const REST = 0.35; // pixels in one frame that nobody sees
const movesItself = ({ drives }) => drives.some((name) => name !== 'opacity' && name !== 'filter');

/**
 * The movements of the elements that move by themselves: [{ name, from, to (frames), travel, way, largest, at, share, over, steps, path }].
 * travel = how far its fastest edge goes from start to end, or, when it comes back, how far it gets away. way = what that edge
 * really walks between two turns, which is more for a page that turns over or a thing on a curve. share = the largest step in
 * one frame as a part of the way; over = how far it goes beyond its end.
 */
export function movementsOf(tracks) {
  const found = [];
  for (const [id, track] of tracks.entries()) {
    if (!movesItself(track)) continue;
    const { frames } = track;
    const steps = frames.map((now, f) => {
      const before = frames[f - 1];
      if (!before || !now || !before[5] || !now[5]) return 0;
      return Math.hypot(Math.max(Math.abs(now[0] - before[0]), Math.abs(now[2] - before[2])), Math.max(Math.abs(now[1] - before[1]), Math.abs(now[3] - before[3])));
    });
    let run = null;
    const runs = [];
    steps.forEach((value, f) => {
      if (value <= REST) return;
      if (run && f - run.to <= 4) run.to = f; else runs.push(run = { from: f - 1, to: f });
    });
    for (const { from, to } of runs) {
      const [a, b] = [frames[from], frames[to]];
      const away = (p, q) => Math.hypot(Math.max(Math.abs(p[0] - q[0]), Math.abs(p[2] - q[2])), Math.max(Math.abs(p[1] - q[1]), Math.abs(p[3] - q[3])));
      const part = frames.slice(from, to + 1).filter(Boolean);
      const net = away(a, b);
      const reach = Math.max(...part.map((p) => away(a, p)));
      const travel = net > reach * 0.3 ? net : reach;
      const inside = steps.slice(from + 1, to + 1);
      const largest = Math.max(...inside);
      let [turns, before] = [1, null];
      for (let i = 1; i < part.length; i += 1) {
        const now = [0, 1, 2, 3].map((k) => part[i][k] - part[i - 1][k]);
        if (Math.hypot(...now) <= REST) continue;
        if (before && now.reduce((sum, value, k) => sum + value * before[k], 0) < -0.5 * Math.hypot(...now) * Math.hypot(...before)) turns += 1;
        before = now;
      }
      const way = Math.max(travel, inside.reduce((sum, value) => sum + value, 0) / turns);
      const centre = (p) => [(p[0] + p[2]) / 2, (p[1] + p[3]) / 2];
      const [start, end] = [centre(a), centre(b)];
      const line = [end[0] - start[0], end[1] - start[1]];
      const length = Math.hypot(...line);
      const over = length > 4 && net > reach * 0.3 ? Math.max(0, ...part.map((p) => { const c = centre(p); return ((c[0] - start[0]) * line[0] + (c[1] - start[1]) * line[1]) / length ** 2 - 1; })) : 0;
      if (travel < 2) continue;
      found.push({ id, name: track.name, drives: track.drives, from, to, travel, way, largest, at: from + 1 + inside.indexOf(largest), share: largest / way, over, steps: inside, path: part.map(centre), boxes: part.map((p) => p.slice(0, 4)), size: [b[2] - b[0], b[3] - b[1]], returns: net <= reach * 0.3 });
    }
  }
  // What only goes along with the thing around it is not a movement of its own.
  const carried = (move) => {
    for (let up = tracks[move.id].up; up >= 0; up = tracks[up].up) if (found.some((other) => other.id === up && Math.abs(other.from - move.from) < 2 && Math.abs(other.to - move.to) < 2 && ['travel', 'way'].every((name) => Math.abs(other[name] - move[name]) < Math.max(2, other[name] * 0.05)))) return true;
    return false;
  };
  return found.filter((move) => !carried(move)).sort((a, b) => a.from - b.from || b.travel - a.travel);
}

/**
 * How far things go from one frame to the next, at the corner that goes farthest: the middle of a thing that turns hardly moves, its corners
 * do. What one movement carries belongs together. The fastest first: [{ name, step (pixels), at (frame), size (longer and shorter side of all
 * it carries) }]. A single step with a rest before and after it is a cut and does not count.
 */
export function fastest(tracks) {
  const carriers = new Map(); // what moves by itself → the things one can see in it
  tracks.forEach((track, id) => {
    if (!track.paints) return;
    let up = id;
    while (up >= 0 && !movesItself(tracks[up])) up = tracks[up].up;
    const carrier = up < 0 ? id : up;
    if (carriers.has(carrier)) carriers.get(carrier).push(track); else carriers.set(carrier, [track]);
  });
  const corners = (p) => (p.length > 6 ? [0, 1, 2, 3].map((k) => [p[6 + 2 * k], p[7 + 2 * k]]) : [[p[0], p[1]], [p[2], p[1]], [p[2], p[3]], [p[0], p[3]]]);
  const stepInto = (frames, f) => {
    const [before, now] = [frames[f - 1], frames[f]];
    if (now === before || !before?.[5] || !now?.[5]) return 0;
    const last = corners(before);
    return Math.max(...corners(now).map(([x, y], k) => Math.hypot(x - last[k][0], y - last[k][1])));
  };
  return [...carriers].map(([id, things]) => {
    const steps = Array.from({ length: Math.max(...things.map(({ frames }) => frames.length)) }, (_, f) => Math.max(...things.map(({ frames }) => stepInto(frames, f))));
    const step = Math.max(0, ...steps.filter((_, f) => Math.max(steps[f - 1] ?? 0, steps[f + 1] ?? 0) > REST));
    const at = steps.indexOf(step);
    const boxes = things.map(({ frames }) => frames[at]).filter((box) => box?.[5]);
    const side = (k) => Math.max(0, ...boxes.map((box) => box[k + 2])) - Math.min(...boxes.map((box) => box[k]));
    return { name: tracks[id].name, step, at, size: [side(0), side(1)].sort((x, y) => y - x) };
  }).filter(({ step }) => step > REST).sort((x, y) => y.step - x.step);
}

/**
 * For each text the times in which it can be read: still, opaque, inside the picture, not cut, not covered and with its face to
 * us. A short tremble does not end such a time: near is how far a text may go for a moment and still be read, in pixels. size is
 * how large its letters are drawn in the longest of these times. Left out is what only leads to the next: the steps of a number that
 * counts, letters that are still being mixed, single words one after the other in less than 0.4 s.
 */
export function readable(samples, texts, fps, near = 20) {
  return texts.map((text) => {
    const runs = [];
    let before = null;
    let run = null;
    let quiet = null; // where and when it last stood still
    let shown = 0;
    samples.forEach((sample, f) => {
      const now = sample.texts.find(([id]) => id === text.id);
      if (now && now[1] >= 0.85 && now[2] > 0.3) shown += 1 / fps;
      const there = now && now[1] >= 0.85 && now[2] >= 0.85;
      if (there && (!before || Math.hypot(now[3] - before[3], now[4] - before[4]) * fps < 45)) quiet = { f, x: now[3], y: now[4] };
      if (there && quiet && f - quiet.f <= fps * 0.4 && Math.hypot(now[3] - quiet.x, now[4] - quiet.y) <= near) {
        if (!run && quiet.f / fps - (runs.at(-1)?.from ?? -9) - (runs.at(-1)?.seconds ?? 0) < 0.12) run = runs.at(-1); // something flew past
        if (!run) runs.push(run = { from: quiet.f / fps });
        run.seconds = (f + 1) / fps - run.from;
        run.box = [now[5], now[6]]; // its upper and lower edge
        run.size = Math.max(run.size ?? 0, now[7]);
      } else [run, quiet] = [null, null];
      before = now;
    });
    const longest = runs.reduce((best, item) => (item.seconds > (best?.seconds ?? 0) ? item : best), null);
    return { ...text, runs, shown, box: longest?.box ?? null, size: longest?.size ?? 0, seconds: longest?.seconds ?? 0, total: runs.reduce((sum, item) => sum + item.seconds, 0), from: longest?.from ?? null };
  }).filter((text) => text.last || (!text.counts && text.shown >= (text.words > 2 ? 0.15 : 0.4)));
}
