#!/usr/bin/env node
/**
 * Curves and springs: how long they really take, how far they jump in one frame, and the code for each platform.
 *
 *   node easing.mjs list                              the usual ones by name
 *   node easing.mjs standard                          one of them
 *   node easing.mjs 0.2,0,0,1 --ms 300                a cubic curve and its length
 *   node easing.mjs spring:0.5,0.15                   length in seconds as felt, and bounce (SwiftUI, Motion, assets/stage)
 *   node easing.mjs physics:380,30                    stiffness and damping, mass 1; a third number is the mass
 *   node easing.mjs ratio:380,0.8                     stiffness and damping ratio (Jetpack Compose, Android)
 *   node easing.mjs snappy enter 0.3,0,0,1 --plot     several next to each other, as a picture
 *
 * Options: --ms <n>        length of curves that have none of their own (default 300)
 *          --distance <px> how far the thing goes: prints the largest step in pixels, too
 *          --for <list>    only this code: css, swiftui, compose, reanimated, motion, gsap, ae (After Effects), stage
 *          --plot          writes motion/easing/<name>.png: the curves, and where the thing is in each frame at 24, 30, 60 and 120 fps
 *          --out <dir>, --browser <path>
 *
 * Needs nothing; --plot needs Chrome, Edge, Brave or Chromium. It computes; it cannot say what a movement should feel like. Try
 * the two or three best on the real thing.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { launch, runMain, UserError } from './lib/browser.mjs';
import { escapeHtml } from './lib/sheet.mjs';

// ------------------------------------------------------------------------------------------------ the usual ones

/** name → [definition, ms, what it is for]. Read in the makers' sources in December 2026. */
const KNOWN = {
  standard: ['0.2,0,0,1', 300, 'Material: goes from here to there on the screen'],
  enter: ['0,0,0,1', 250, 'Material standard-decelerate: comes in'],
  exit: ['0.3,0,1,1', 200, 'Material standard-accelerate: leaves for good'],
  'emphasized-enter': ['0.05,0.7,0.1,1', 400, 'Material: a large thing comes in'],
  'emphasized-exit': ['0.3,0,0.8,0.15', 200, 'Material: a large thing leaves'],
  emphasized: ['emphasized', 500, 'Material: two curves in one; only CSS linear() and native code can say it'],
  ease: ['0.25,0.1,0.25,1', 300, 'CSS ease, what a transition gets that names no curve'],
  'ease-out': ['0,0,0.58,1', 300, 'CSS ease-out'],
  'ease-in-out': ['0.42,0,0.58,1', 300, 'CSS ease-in-out'],
  out: ['0.33,1,0.68,1', 600, 'assets/stage: arrives, calm enough for film'],
  in: ['0.32,0,0.67,0', 400, 'assets/stage: leaves'],
  inOut: ['0.65,0,0.35,1', 800, 'assets/stage: goes from here to there'],
  snap: ['0.16,1,0.3,1', 800, 'assets/stage: arrives fast'],
  smooth: ['spring:0.5,0', null, 'SwiftUI .smooth'],
  snappy: ['spring:0.5,0.15', null, 'SwiftUI .snappy'],
  bouncy: ['spring:0.5,0.3', null, 'SwiftUI .bouncy'],
  'material-fast': ['ratio:1400,0.9', null, 'Material standard, spatial, small things (switch, button)'],
  'material-default': ['ratio:700,0.9', null, 'Material standard, spatial, part of the screen (sheet, drawer)'],
  'material-slow': ['ratio:300,0.9', null, 'Material standard, spatial, the whole screen'],
  'expressive-fast': ['ratio:800,0.6', null, 'Material expressive, spatial, small things'],
  'expressive-default': ['ratio:380,0.8', null, 'Material expressive, spatial, part of the screen'],
  'expressive-slow': ['ratio:200,0.8', null, 'Material expressive, spatial, the whole screen'],
  'material-effects': ['ratio:1600,1', null, 'Material, colour and opacity: never too far'],
  compose: ['ratio:1500,1', null, 'what spring() is in Compose without numbers'],
  motion: ['physics:500,25', null, 'Motion: x, y and rotate without a transition'],
  'reanimated-4': ['physics:900,120,4', null, 'Reanimated 4: withSpring without numbers'],
  'reanimated-3': ['physics:100,10', null, 'Reanimated 3: the same words, a very different movement'],
};
// The path of Material's emphasized curve, as points with at most 0.5 % of the way of error.
const EMPHASIZED = 'linear(0, 0.0082 3.2%, 0.0335 6.3%, 0.0733 9%, 0.1283 11.4%, 0.1957 13.4%, 0.2733 15%, 0.3486 16.1%, 0.479 17.5%, 0.5417 18.3%, 0.6074 19.4%, 0.66 20.6%, 0.7167 22.4%, 0.7655 24.6%, 0.8071 27.2%, 0.8445 30.4%, 0.8829 35%, 0.9154 40.6%, 0.9633 55%, 0.9909 74.4%, 1)';

// ------------------------------------------------------------------------------------------------ the mathematics

function bezier(x1, y1, x2, y2) {
  const at = (a, b, s) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  return (p) => {
    if (p <= 0 || p >= 1) return Math.min(1, Math.max(0, p));
    let [low, high] = [0, 1];
    for (let i = 0; i < 50; i += 1) { const middle = (low + high) / 2; if (at(x1, x2, middle) < p) low = middle; else high = middle; }
    return at(y1, y2, (low + high) / 2);
  };
}

/** Where a spring of mass 1 is after t seconds, 0 to 1 and beyond. w = its own speed, z = damping ratio. */
function springAt(w, z) {
  if (z < 1) { const wd = w * Math.sqrt(1 - z * z); return (t) => 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t)); }
  if (z === 1) return (t) => 1 - Math.exp(-w * t) * (1 + w * t);
  const s = w * Math.sqrt(z * z - 1);
  const [a, b] = [-z * w + s, -z * w - s];
  return (t) => 1 + (b * Math.exp(a * t) - a * Math.exp(b * t)) / (a - b);
}

/** The last moment at which it is still farther than `from` from its goal, in ms. */
function restsAfter(place, from) {
  let last = 0;
  for (let ms = 0; ms <= 20_000; ms += 1) if (Math.abs(1 - place(ms / 1000)) > from) last = ms;
  return last + 1;
}

/** Leaves out every point that the straight line between its neighbours meets well enough (Ramer, Douglas and Peucker). */
function simplify(points, tolerance) {
  const keep = new Set([0, points.length - 1]);
  const parts = [[0, points.length - 1]];
  while (parts.length) {
    const [a, b] = parts.pop();
    let [worst, at] = [tolerance, -1];
    for (let i = a + 1; i < b; i += 1) {
      const line = points[a][1] + ((points[b][1] - points[a][1]) * (points[i][0] - points[a][0])) / (points[b][0] - points[a][0]);
      if (Math.abs(line - points[i][1]) > worst) { worst = Math.abs(line - points[i][1]); at = i; }
    }
    if (at >= 0) { keep.add(at); parts.push([a, at], [at, b]); }
  }
  return [...keep].sort((a, b) => a - b).map((i) => points[i]);
}

const round = (value, digits = 2) => Number(value.toFixed(digits));

/** Text of the command line → { name, note, ms, place: (share of the time) → way, cubic | spring | points }. */
function read(text, ms) {
  const [definition, own, note] = KNOWN[text] ?? [text, null, ''];
  const [, kind, list] = definition.match(/^(?:(spring|physics|ratio):)?(-?[\d.]+(?:,-?[\d.]+)*)$/) ?? [];
  const numbers = list?.split(',').map(Number) ?? [];
  if (definition === 'emphasized') {
    const [first, second] = [bezier(0.3, 0, 0.8, 0.15), bezier(0.05, 0.7, 0.1, 1)]; // the two halves, stretched to their share
    return { name: text, note, ms: ms ?? own, place: (p) => (p <= 0.166666 ? 0.4 * first(p / 0.166666) : 0.4 + 0.6 * second((p - 0.166666) / 0.833334)), points: EMPHASIZED };
  }
  if (!numbers.length || numbers.some(Number.isNaN)) throw new UserError(`"${text}" is not a curve. Write 0.2,0,0,1 or spring:0.5,0.15 or physics:380,30 or ratio:380,0.8, or a name: node easing.mjs list`);
  if (!kind) {
    if (numbers.length !== 4 || numbers[0] < 0 || numbers[0] > 1 || numbers[2] < 0 || numbers[2] > 1) throw new UserError(`${text}: a cubic curve has four numbers, x1,y1,x2,y2, and both x lie between 0 and 1.`);
    return { name: text, note, ms: ms ?? own ?? 300, place: bezier(...numbers), cubic: numbers };
  }
  const [a, b, mass = 1] = numbers;
  if (numbers.length < 2 || !(a > 0) || !(mass > 0) || (kind === 'spring' ? !(b > -1 && b < 1) : !(b > 0))) throw new UserError(`${text}: ${kind === 'spring' ? 'write seconds above 0 and a bounce between -1 and 1 (0 = none), for example spring:0.5,0.15' : 'both numbers must be above 0'}.`);
  // How long it feels and how much it bounces, stiffness and damping, or stiffness and ratio: three ways to say the same.
  const w = kind === 'spring' ? (2 * Math.PI) / a : Math.sqrt(a / mass);
  const z = kind === 'spring' ? (b >= 0 ? 1 - b : 1 / (1 + b)) : kind === 'ratio' ? b : b / (2 * Math.sqrt(a * mass));
  const place = springAt(w, z);
  const rest = restsAfter(place, 0.001);
  return { name: text, note, ms: rest, near: restsAfter(place, 0.01), place: (p) => (p >= 1 ? 1 : place((p * rest) / 1000)), spring: { length: (2 * Math.PI) / w, bounce: z <= 1 ? 1 - z : 1 / z - 1, ratio: z, stiffness: w * w, damping: 2 * z * w } };
}

/** The largest part of the way done in a single frame: what a camera, or the eye, sees as a jump. */
const largestStep = ({ place, ms }, fps) => {
  let most = 0;
  for (let i = 1; i <= Math.ceil((ms * fps) / 1000); i += 1) most = Math.max(most, Math.abs(place(Math.min(1, (i * 1000) / fps / ms)) - place(((i - 1) * 1000) / fps / ms)));
  return most;
};

function overshoot({ place, ms }) {
  let [most, at] = [1, 0];
  for (let i = 0; i <= 1000; i += 1) if (place(i / 1000) > most) { most = place(i / 1000); at = (i * ms) / 1000; }
  return { by: most - 1, at };
}

// ------------------------------------------------------------------------------------------------ the code

function linear(curve) {
  if (curve.points) return curve.points;
  const points = Array.from({ length: 1001 }, (_, i) => [i / 1000, curve.place(i / 1000)]);
  points[1000][1] = 1;
  const kept = simplify(points, 0.0025); // below a quarter of a percent of the way: nobody sees it, and it stays near 300 bytes
  return `linear(${kept.map(([x, y], i) => (i === 0 || i === kept.length - 1 ? String(round(y, 4)) : `${round(y, 4)} ${round(x * 100, 2)}%`)).join(', ')})`;
}

/** After Effects knows a cubic curve as influence and speed at two keyframes. A spring needs an expression. */
function afterEffects(curve, distance) {
  const { cubic, spring, ms } = curve;
  if (cubic) {
    const [x1, y1, x2, y2] = cubic;
    const side = (x, y) => {
      const reach = Math.max(0.001, x); // 0.1 % is the smallest influence there is
      const pace = (y / reach) * (distance ? distance / (ms / 1000) : 1);
      return `influence ${round(reach * 100, 1)} %, speed ${y ? (distance ? `${Math.round(pace)} px/s` : `${round(pace)} x the average`) : 0}`;
    };
    return `Keyframe Velocity, ${ms} ms apart · first key, outgoing: ${side(x1, y1)} · second key, incoming: ${side(1 - x2, 1 - y2)}${y1 < 0 || overshoot(curve).by > 0.0005 ? ' · separate the dimensions first: along a path nothing can go too far' : ''}`;
  }
  const [w, z] = [Math.sqrt(spring.stiffness), spring.ratio];
  const n = (value) => round(value, 3);
  let way;
  if (Math.abs(z - 1) < 1e-4) way = `1 - Math.exp(-${n(w)} * t) * (1 + ${n(w)} * t)`;
  else if (z < 1) { const wd = w * Math.sqrt(1 - z * z); way = `1 - Math.exp(-${n(z * w)} * t) * (Math.cos(${n(wd)} * t) + ${n((z * w) / wd)} * Math.sin(${n(wd)} * t))`; }
  else { const s = w * Math.sqrt(z * z - 1); way = `1 - (${n(z * w + s)} * Math.exp(-${n(z * w - s)} * t) - ${n(z * w - s)} * Math.exp(-${n(z * w + s)} * t)) / ${n(2 * s)}`; }
  return `const a = key(1), b = key(2), t = Math.max(0, time - a.time); const way = ${way}; const go = (p, q) => p + (q - p) * way; typeof a.value === "number" ? go(a.value, b.value) : a.value.map((p, i) => go(p, b.value[i]))`;
}

function code(curve, distance) {
  const { cubic, spring, ms } = curve;
  const seconds = round(ms / 1000, 3);
  if (cubic) {
    const list = cubic.join(', ');
    return {
      css: `transition: translate ${ms}ms cubic-bezier(${list});`,
      swiftui: `.timingCurve(${list}, duration: ${seconds})`,
      compose: `tween(durationMillis = ${ms}, easing = CubicBezierEasing(${cubic.map((n) => `${n}f`).join(', ')}))`,
      reanimated: `withTiming(to, { duration: ${ms}, easing: Easing.bezier(${list}) })`,
      motion: `{ duration: ${seconds}, ease: [${list}] }`,
      gsap: `{ duration: ${seconds}, ease: CustomEase.create('${/^[a-z]/i.test(curve.name) ? curve.name : 'own'}', '${cubic.join(',')}') }`,
      ae: afterEffects(curve, distance),
      stage: `{ for: ${seconds}, ease: [${list}] }`,
    };
  }
  if (spring) {
    const [k, c, z] = [round(spring.stiffness, 1), round(spring.damping, 2), round(spring.ratio, 3)];
    const path = linear(curve).slice(7, -1).split(', ').map((point, i, all) => { const [y, x] = point.split(' '); return `${i ? 'L' : 'M'}${i === 0 ? 0 : i === all.length - 1 ? 1 : round(parseFloat(x) / 100, 4)},${y}`; }).join(' ');
    return {
      css: `transition: translate ${ms}ms ${linear(curve)};`,
      swiftui: `.spring(duration: ${round(spring.length, 3)}, bounce: ${round(spring.bounce, 3)})`,
      compose: `spring(dampingRatio = ${z}f, stiffness = ${k}f)`,
      reanimated: `withSpring(to, { stiffness: ${k}, damping: ${c}, mass: 1 })`,
      motion: `{ type: 'spring', stiffness: ${k}, damping: ${c}, mass: 1 }`,
      gsap: `{ duration: ${seconds}, ease: CustomEase.create('own', '${path}') }`,
      ae: afterEffects(curve),
      ...(spring.bounce >= 0 ? { stage: `{ ease: 'spring(${round(spring.length, 3)}, ${round(spring.bounce, 3)})' }` } : {}),
    };
  }
  return { css: `transition: translate ${ms}ms ${curve.points};` };
}

function describe(curve, distance, wanted) {
  const { by, at } = overshoot(curve);
  const lines = [`${curve.name}${curve.note ? ` · ${curve.note}` : ''}`];
  if (curve.spring) lines.push(`  feels like ${round(curve.spring.length, 2)} s with bounce ${round(curve.spring.bounce, 2)} · stiffness ${round(curve.spring.stiffness, 1)}, damping ${round(curve.spring.damping, 2)} (ratio ${round(curve.spring.ratio, 2)}, mass 1)`, `  nearly there (1 %) after ${curve.near} ms, at rest (0.1 %) after ${curve.ms} ms`);
  else lines.push(`  ${curve.ms} ms · half of the way after ${Math.round([...Array(1001).keys()].find((i) => curve.place(i / 1000) >= 0.5) / 10)} % of the time`);
  if (by > 0.0005) lines.push(`  goes ${round(by * 100, 1)} % too far${distance ? ` (${round(by * distance, 1)} px)` : ''} at ${Math.round(at)} ms`);
  lines.push(`  largest step in one frame: ${[24, 25, 30, 60, 120].map((fps) => { const step = largestStep(curve, fps); return `${Math.round(step * 100)} %${distance ? ` = ${Math.round(step * distance)} px` : ''} at ${fps} fps`; }).join(', ')}`);
  for (const [name, text] of Object.entries(code(curve, distance))) if (!wanted || wanted.includes(name)) {
    lines.push(`  ${name.padEnd(11)}${text}`);
    if (name === 'css' && curve.spring) lines.push(`  ${''.padEnd(11)}(interrupted, this starts again from standing still; for what a finger holds take assets/spring.js)`);
    if (name === 'ae' && curve.spring) lines.push(`  ${''.padEnd(11)}(an expression for a property with two keyframes: where it starts and when, and where it goes)`);
  }
  return lines.join('\n');
}

// ------------------------------------------------------------------------------------------------ the picture

async function plot(browser, curves, file) {
  const COLOURS = ['#1f6fd0', '#c22f1f', '#1b7f4b', '#b86a00', '#6d4fc0', '#0b7f92'];
  const longest = Math.max(...curves.map((curve) => curve.ms));
  const [w, h] = [620, 420];
  const top = Math.max(1.05, ...curves.map((curve) => 1.03 + overshoot(curve).by));
  const x = (ms) => 50 + (ms / longest) * (w - 80);
  const y = (way) => h - 40 - (way / top) * (h - 60);
  const grid = longest > 1500 ? 500 : longest > 600 ? 200 : 100;
  const lines = Array.from({ length: Math.floor(longest / grid) + 1 }, (_, i) => `<path d="M${x(i * grid)} 20V${h - 40}" stroke="#e0e0e0"/><text x="${x(i * grid)}" y="${h - 18}" text-anchor="middle">${i * grid} ms</text>`).join('');
  const drawn = curves.map((curve, i) => `<path fill="none" stroke-width="3" stroke="${COLOURS[i]}" d="${Array.from({ length: 241 }, (_, k) => `${k ? 'L' : 'M'}${x((k / 240) * curve.ms).toFixed(1)} ${y(curve.place(k / 240)).toFixed(1)}`).join('')}"/>`).join('');
  const rows = curves.map((curve, i) => {
    const over = overshoot(curve).by;
    const track = [24, 30, 60, 120].map((fps, r) => {
      const count = Math.ceil((curve.ms * fps) / 1000);
      const dots = Array.from({ length: count + 1 }, (_, k) => `<circle cx="${(20 + (curve.place(Math.min(1, (k * 1000) / fps / curve.ms)) / (1 + over)) * 640).toFixed(1)}" cy="${14 + r * 24}" r="5" fill="${COLOURS[i]}" fill-opacity=".75"/>`).join('');
      return `<path d="M20 ${14 + r * 24}H660" stroke="#e0e0e0"/>${dots}<text x="676" y="${19 + r * 24}">${fps} fps · ${Math.round(largestStep(curve, fps) * 100)} %</text>`;
    }).join('');
    return `<h2><b style="background:${COLOURS[i]}"></b>${escapeHtml(curve.name)}${curve.note ? ` <small>${escapeHtml(curve.note)}</small>` : ''}</h2><svg width="790" height="104">${track}</svg>`;
  }).join('');
  const page = await browser.newPage({ width: 1520, height: 900, scale: 1 });
  await page.goto(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:20px;width:max-content;display:flex;gap:28px;background:#fff;color:#1c1c1c;font:15px system-ui}h1{font-size:19px;font-weight:600;margin:0 0 8px}h2{font-size:15px;font-weight:600;margin:14px 0 4px}h2:first-of-type{margin-top:0}small{font-weight:400;color:#5c5c5c}b{display:inline-block;width:13px;height:13px;margin-right:8px}svg{display:block}text{fill:#5c5c5c;font:13px system-ui}</style>
    <section><h1>Way over time</h1><svg width="${w}" height="${h}">${lines}<path d="M50 ${y(1)}H${w - 30}" stroke="#8c8c8c" stroke-dasharray="4 5"/><text x="44" y="${y(1) + 4}" text-anchor="end">there</text>${drawn}</svg></section>
    <section><h1>Where it is in each frame, and its largest step</h1>${rows}</section>`)}`, { settle: 50 });
  const box = await page.evaluate(() => { const { width, height } = document.body.getBoundingClientRect(); return { x: 0, y: 0, width: Math.ceil(width), height: Math.ceil(height) }; });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file, clip: box });
}

// ------------------------------------------------------------------------------------------------ start

await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: { ms: { type: 'string' }, distance: { type: 'string' }, for: { type: 'string' }, plot: { type: 'boolean' }, out: { type: 'string' }, browser: { type: 'string' }, help: { type: 'boolean' } } });
  } catch (error) {
    throw new UserError(`${error.message.split(/\.?(?: |$|\n)(?=[A-Z]|$)/)[0]}. See --help.`);
  }
  const { values: o, positionals } = parsed;
  if (o.help) { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim()); return 0; }
  if (positionals[0] === 'list') {
    for (const [name, [definition, ms, note]] of Object.entries(KNOWN)) console.log(`${name.padEnd(20)}${(definition === name ? 'two curves' : definition).padEnd(18)}${(ms ? `${ms} ms` : 'spring').padEnd(9)}${note}`);
    return 0;
  }
  if (!positionals.length) throw new UserError('Which curve? For example: node easing.mjs snappy, or node easing.mjs 0.2,0,0,1 --ms 300. See --help.');
  for (const name of ['ms', 'distance']) if (o[name] !== undefined && !((o[name] = Number(o[name])) > 0)) throw new UserError(`--${name} takes a number above 0.`);
  const wanted = o.for?.split(',').map((text) => text.trim().toLowerCase());
  const places = ['css', 'swiftui', 'compose', 'reanimated', 'motion', 'gsap', 'ae', 'stage'];
  const unknown = wanted?.find((name) => !places.includes(name));
  if (unknown) throw new UserError(`No code for "${unknown}". There are ${places.join(', ')}.`);
  const curves = positionals.map((text) => read(text, o.ms));
  console.log(curves.map((curve) => describe(curve, o.distance, wanted)).join('\n\n'));
  if (!o.plot) return 0;
  if (curves.length > 6) throw new UserError('Six curves fit into one picture.');
  const file = path.resolve(o.out ?? path.join('motion', 'easing'), `${curves.map((curve) => curve.name).join('_').replace(/[^\w.-]+/g, '-').slice(0, 80)}.png`);
  const browser = await launch({ browser: o.browser });
  try { await plot(browser, curves, file); } finally { await browser.close(); }
  console.log(`\nLook at ${path.relative(process.cwd(), file)}`);
  return 0;
});
