#!/usr/bin/env node
/**
 * Design tokens: one file to edit, and the CSS, Tailwind, React Native and Figma files made from it.
 *
 *   node tokens.mjs new --accent "#0f766e" [--neutral "#8a8175"] [--font Inter] [--display Fraunces]
 *                       [--radius 12] [--script my] [--out design/tokens.json] [--force: start over]
 *   node tokens.mjs set design/tokens.json color.light.accent="#115e59" color.dark.accent="#2dd4bf"
 *   node tokens.mjs add design/tokens.json busy --light "#fde7c8" --dark "#4a3410" --carries text,textMuted
 *   node tokens.mjs add design/tokens.json ticket --light "#8b1a2b" --dark "#5c0f1d" --words "#ffffff,#ffe3e6"
 *   node tokens.mjs add design/tokens.json chart1 --light "#7c3aed" --dark "#c4b5fd" --on bg,surface --ratio 3
 *   node tokens.mjs check design/tokens.json
 *   node tokens.mjs build design/tokens.json --css prototype/tokens.css [--tailwind app/theme.css]
 *                       [--rn src/constants/theme.ts [--platform ios,android]] [--figma design/figma]
 *
 * `new` starts a light and a dark palette from one brand colour. The brand colour itself is never changed for the light
 * theme; what has to be readable next to it (its text colour, links, soft backgrounds) is moved until it is.
 * Without --font it uses the system's font. A font you name has to be loaded as well (fonts.mjs).
 * `add` puts in a colour of your own and wants to know what for: --carries names the words of the design that stand on it,
 * --words gives it words of its own (light and dark; the example makes `ticket` and `onTicket`), --on names what it lies on
 * itself, with --ratio 3 for shapes and lines. --decorative: it carries nothing, and nobody misses it who cannot see it.
 * `check` and `build` measure every text and control colour on every background it is meant for, in both themes, and
 * fail when a pair is under WCAG 2.2 AA (4.5:1 for text, 3:1 for the edge of a control and the focus ring).
 *
 * The file follows the Design Tokens format (designtokens.org, version 2025.10): other tools read it too, and
 * `set` keeps the two spellings of a colour in it (components and hex) the same.
 * --rn updates the palette, spacing, radius and type sizes inside an existing theme.ts and leaves the rest alone. A design
 * for iPhone or Android takes greys, text sizes and sheets from the system, so theme.ts gets what the prototype beside the
 * tokens really draws: the product's own colours, the roles of Material for Android, and no greys that stand in no picture.
 * --platform names the systems when there is no prototype; --platform web writes the tokens as they are.
 *
 * Exit code: 0 all pairs pass, 1 a pair fails, 2 it could not run.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { resultPath, runMain, UserError } from './lib/browser.mjs';
import { contrast, fitContrast, fromOklch, parseColor, ratioText, toHex, toOklch } from './lib/color.mjs';
import { prototypeIn, themeTs } from './lib/theme-ts.mjs';

// ------------------------------------------------------------------------------------------------ what goes with what

const BACKGROUNDS = ['bg', 'surface', 'surfaceRaised'];
const STATUS = ['danger', 'warning', 'success', 'info'];
/** [colour, what it lies on, lowest ratio]. Every token that carries words or draws a control is in here. */
const PAIRS = [
  ...['text', 'textMuted', 'textFaint', 'accentText', ...STATUS.map((name) => `${name}Text`)].map((name) => [name, BACKGROUNDS, 4.5]),
  ...['accent', ...STATUS].flatMap((name) => [[`${name}Text`, [`${name}Soft`], 4.5], ['text', [`${name}Soft`], 4.5]]),
  ['onAccent', ['accent', 'accentHover'], 4.5],
  ...STATUS.map((name) => [`on${name[0].toUpperCase()}${name.slice(1)}`, [name], 4.5]),
  ['controlBorder', BACKGROUNDS, 3],
  ['focus', BACKGROUNDS, 3],
];

/**
 * Scripts that are taller than Latin. `leading` multiplies the line height of the Latin design. `floor` is the lowest line
 * height at which lines do not touch and a one-line box does not cut the marks, measured on these fonts with the script's
 * own font first in the list (behind a Latin font Burmese needs 1.85). Another font needs its own number: Noto Serif
 * Myanmar 2.2, Padauk 1.5.
 */
const SCRIPTS = {
  my: { name: 'Burmese', font: 'Noto Sans Myanmar', floor: 1.6, leading: 1.28 },
  km: { name: 'Khmer', font: 'Noto Sans Khmer', floor: 1.95, leading: 1.28 },
  lo: { name: 'Lao', font: 'Noto Sans Lao', floor: 1.6, leading: 1.2 },
  th: { name: 'Thai', font: 'Noto Sans Thai', floor: 1.5, leading: 1.12 },
  hi: { name: 'Hindi', font: 'Noto Sans Devanagari', floor: 1.4, leading: 1.1 },
  bn: { name: 'Bengali', font: 'Noto Sans Bengali', floor: 1.4, leading: 1.1 },
  ar: { name: 'Arabic', font: 'Noto Sans Arabic', floor: 1.6, leading: 1.2 },
  ur: { name: 'Urdu (Nastaliq)', font: 'Noto Nastaliq Urdu', floor: 3, leading: 2 },
  bo: { name: 'Tibetan', font: 'Noto Serif Tibetan', floor: 2.4, leading: 1.6 },
};

// ------------------------------------------------------------------------------------------------ new

const at = (l, c, h) => fromOklch({ l, c, h });

/** White or a near-black for words on a fill. One of the two always reaches 4.5:1. */
function wordsOn(fill, dark) {
  const white = parseColor('#ffffff');
  return [white, dark, parseColor('#000000')].find((color) => contrast(color, fill) >= 4.55) ?? white;
}

/** Moves a colour until it reaches the ratio on every one of the backgrounds. */
function readable(color, backgrounds, target) {
  let result = color;
  for (let round = 0; round < 4; round += 1) {
    const worst = backgrounds.reduce((a, b) => (contrast(result, a) <= contrast(result, b) ? a : b));
    if (contrast(result, worst) >= target) return result;
    result = fitContrast(result, worst, target) ?? result;
  }
  return result;
}

function palette(accent, neutral, dark) {
  const { c: tint, h: hue } = neutral;
  const grey = (l, amount = 1) => at(l, tint * amount, hue);
  const c = dark
    ? { bg: grey(0.165), surface: grey(0.215), surfaceRaised: grey(0.26), text: grey(0.955, 0.5), border: grey(0.33) }
    // On a large light area a tint is seen much sooner than in a line of text, so it is weaker there.
    : { bg: grey(0.992, 0.25), surface: grey(0.962, 0.6), surfaceRaised: parseColor('#ffffff'), text: grey(0.22, 1.5), border: grey(0.9, 0.8) };
  const backgrounds = BACKGROUNDS.map((name) => c[name]);
  c.textMuted = readable(grey(dark ? 0.74 : 0.46), backgrounds, 6.8);
  c.textFaint = readable(grey(dark ? 0.5 : 0.7), backgrounds, 4.6);
  c.controlBorder = readable(grey(dark ? 0.4 : 0.8), backgrounds, 3.1);
  const ink = grey(dark ? 0.17 : 0.2, 1.2);

  const family = (name, fill) => {
    const { l, c: chroma, h } = toOklch(fill);
    const soft = at(dark ? 0.285 : 0.95, Math.min(chroma * (dark ? 0.4 : 0.28), dark ? 0.07 : 0.045), h);
    const title = `${name[0].toUpperCase()}${name.slice(1)}`;
    c[name] = fill;
    c[`on${title}`] = wordsOn(fill, ink);
    c[`${name}Text`] = readable(fill, [...backgrounds, soft], 4.6);
    c[`${name}Soft`] = soft;
    return { l, chroma, h };
  };
  // The brand colour stays as it is wherever it can still be told from the background.
  const fill = dark ? readable(accent, [c.bg, c.surface], 3) : accent;
  const { l, chroma, h } = family('accent', fill);
  // Pressed and hovered go away from the colour of the words, so those only get easier to read.
  c.accentHover = at(l + (contrast(c.onAccent, parseColor('#000000')) > 10 ? -0.05 : 0.05), chroma, h);
  c.focus = readable(fill, backgrounds, 3.1);
  family('danger', at(dark ? 0.68 : 0.55, dark ? 0.17 : 0.2, 27));
  family('warning', at(dark ? 0.82 : 0.83, 0.15, 82));
  family('success', at(dark ? 0.7 : 0.52, 0.13, 152));
  family('info', at(dark ? 0.7 : 0.53, 0.14, 245));
  const order = ['bg', 'surface', 'surfaceRaised', 'text', 'textMuted', 'textFaint', 'border', 'controlBorder',
    ...['accent', ...STATUS].flatMap((name) => [name, ...(name === 'accent' ? ['accentHover'] : []), `on${name[0].toUpperCase()}${name.slice(1)}`, `${name}Text`, `${name}Soft`]), 'focus'];
  return { ...Object.fromEntries(order.map((name) => [name, c[name]])), scrim: { r: 0, g: 0, b: 0, a: dark ? 0.6 : 0.4 } };
}

const colorValue = (color) => ({
  colorSpace: 'srgb', components: [color.r, color.g, color.b].map((x) => Math.round(x * 255) / 255).map((x) => Number(x.toFixed(4))),
  alpha: Number((color.a ?? 1).toFixed(3)), hex: toHex({ ...color, a: 1 }),
});
const px = (value) => ({ $value: { value, unit: 'px' } });

function create({ accent: accentText, neutral: neutralText, font = 'system-ui', display, radius: radiusText = '12', script = [] }) {
  const accent = parseColor(accentText ?? '');
  if (!accent) throw new UserError(`--accent needs a colour, for example --accent "#0f766e"${accentText ? ` (got "${accentText}")` : ''}.`);
  const own = toOklch(accent);
  let neutral = { c: own.c < 0.02 ? 0 : 0.008, h: own.h };
  if (neutralText === 'none') neutral = { c: 0, h: 0 };
  else if (neutralText) {
    const color = parseColor(neutralText);
    if (!color) throw new UserError(`--neutral needs a colour or "none" (got "${neutralText}").`);
    neutral = { c: Math.min(toOklch(color).c, 0.02), h: toOklch(color).h };
  }
  const r = Number(radiusText);
  if (!Number.isFinite(r) || r < 0) throw new UserError('--radius needs a number of pixels, for example --radius 12.');
  const unknown = script.filter((code) => !SCRIPTS[code]);
  if (unknown.length) throw new UserError(`--script knows ${Object.keys(SCRIPTS).join(', ')} (got ${unknown.join(', ')}). Latin, Greek, Cyrillic, Chinese, Japanese and Korean need nothing.`);

  const colors = (dark) => Object.fromEntries(Object.entries(palette(accent, neutral, dark)).map(([name, color]) => [name, { $value: colorValue(color) }]));
  const fonts = (first) => [...new Set([first, ...script.map((code) => SCRIPTS[code].font), 'system-ui', 'sans-serif'])];
  const text = (size, lineHeight, fontWeight, wide, family = 'body') => ({
    $type: 'typography',
    $value: { fontFamily: `{font.${family}}`, fontSize: { value: size, unit: 'px' }, fontWeight, letterSpacing: { value: 0, unit: 'px' }, lineHeight },
    ...(wide ? { $extensions: { 'design.wide': { value: wide, unit: 'px' } } } : {}),
  });
  const tokens = {
    $schema: 'https://www.designtokens.org/schemas/2025.10/format.json',
    $description: 'Colours, type, spacing, corners, shadows and motion of the design. This is the one file to change: the CSS, Tailwind, theme.ts and Figma files are generated from it. A colour stands in it twice, as components and as hex, and both have to say the same.',
    color: { $type: 'color', light: colors(false), dark: colors(true) },
    font: { $type: 'fontFamily', body: { $value: fonts(font) }, display: { $value: display ? fonts(display) : '{font.body}' }, mono: { $value: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'] } },
    // Sizes are for a phone; design.wide is the size on a 1280 px window, and the CSS moves between the two.
    text: {
      display: text(36, 1.12, 700, 60, 'display'), largeTitle: text(30, 1.2, 700, 42, 'display'), title: text(22, 1.3, 600, 28, 'display'),
      headline: text(17, 1.35, 600, 19), body: text(16, 1.5, 400), reading: text(17, 1.6, 400, 18), callout: text(15, 1.4, 500), footnote: text(13, 1.4, 400), caption: text(12, 1.35, 400),
    },
    space: { $type: 'dimension', xxs: px(2), xs: px(4), sm: px(8), md: px(12), lg: px(16), xl: px(20), xxl: px(24), xxxl: px(32), block: px(48), section: px(80) },
    radius: { $type: 'dimension', sm: px(Math.round(r * (2 / 3))), md: px(r), lg: px(Math.round(r * (4 / 3))), sheet: px(r * 2), pill: px(999) },
    layout: { $type: 'dimension', screenX: px(20), controlHeight: px(48), maxWidth: px(1120), readingWidth: px(680), formWidth: px(520) },
    shadow: {
      $type: 'shadow',
      card: { $value: [{ color: '{color.light.scrim}', offsetX: { value: 0, unit: 'px' }, offsetY: { value: 1, unit: 'px' }, blur: { value: 2, unit: 'px' }, spread: { value: 0, unit: 'px' } }] },
      raised: { $value: [{ color: '{color.light.scrim}', offsetX: { value: 0, unit: 'px' }, offsetY: { value: 8, unit: 'px' }, blur: { value: 28, unit: 'px' }, spread: { value: -6, unit: 'px' } }] },
    },
    duration: { $type: 'duration', fast: { $value: { value: 120, unit: 'ms' } }, base: { $value: { value: 200, unit: 'ms' } }, slow: { $value: { value: 320, unit: 'ms' } } },
    ease: { $type: 'cubicBezier', standard: { $value: [0.2, 0, 0, 1] }, enter: { $value: [0, 0, 0, 1] }, exit: { $value: [0.3, 0, 1, 1] } },
  };
  if (script.length) tokens.script = { $type: 'number', ...Object.fromEntries(script.map((code) => [code, { leading: { $value: SCRIPTS[code].leading }, floor: { $value: SCRIPTS[code].floor }, font: { $type: 'fontFamily', $value: [SCRIPTS[code].font] } }])) };
  const notes = [];
  for (const [name, hue] of [['danger', 27], ['success', 152]]) {
    const distance = Math.abs(((own.h - hue + 540) % 360) - 180);
    if (own.c > 0.07 && distance < 22) notes.push(`The brand colour is close to the ${name} colour. ${name === 'danger' ? 'Draw destructive buttons in outline with an icon and a clear verb, or shift one of the two' : 'Success messages will look like brand decoration: give them an icon and words'}.`);
  }
  return { tokens, notes };
}

// ------------------------------------------------------------------------------------------------ read

/** Every token as path → { type, value }, with groups' types handed down and {aliases} followed. */
function read(file) {
  if (!fs.existsSync(file)) throw new UserError(`No file ${file}. Make one with: node tokens.mjs new --accent "#…" --out ${file}`);
  let json;
  try { json = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (error) { throw new UserError(`${file} is not valid JSON: ${error.message}`); }
  const flat = new Map();
  (function walk(node, trail, type) {
    const own = node.$type ?? type;
    if ('$value' in node) {
      const extra = node.$extensions ?? {};
      flat.set(trail.join('.'), { type: own, value: node.$value, raw: node.$value, wide: extra['design.wide'], on: extra['design.on'], carries: extra['design.carries'], ratio: extra['design.ratio'], decorative: extra['design.decorative'] });
      return;
    }
    for (const [key, child] of Object.entries(node)) if (!key.startsWith('$') && child && typeof child === 'object') walk(child, [...trail, key], own);
  }(json, [], undefined));
  const follow = (value, seen = []) => {
    const alias = typeof value === 'string' && value.match(/^\{([^{}]+)\}$/)?.[1];
    if (alias) {
      if (seen.includes(alias)) throw new UserError(`${file}: {${alias}} refers to itself.`);
      if (!flat.has(alias)) throw new UserError(`${file}: {${alias}} does not exist.`);
      return follow(flat.get(alias).value, [...seen, alias]);
    }
    if (Array.isArray(value)) return value.map((item) => follow(item, seen));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, follow(item, seen)]));
    return value;
  };
  for (const [name, token] of flat) flat.set(name, { ...token, value: follow(token.value) });
  return { json, flat, group: (name) => new Map([...flat].filter(([key]) => key.startsWith(`${name}.`)).map(([key, token]) => [key.slice(name.length + 1), token])) };
}

function toColor(value, name) {
  const fromHex = parseColor(typeof value === 'string' ? value : value?.hex ?? '');
  if (typeof value === 'string' && fromHex) return fromHex;
  if (value?.colorSpace === 'srgb' && value.components?.length === 3) {
    const [r, g, b] = value.components.map((x) => (x === 'none' ? 0 : x));
    const color = { r, g, b, a: value.alpha ?? 1 };
    if (fromHex && Math.max(Math.abs(fromHex.r - r), Math.abs(fromHex.g - g), Math.abs(fromHex.b - b)) > 0.004) {
      throw new UserError(`${name}: components say ${toHex({ ...color, a: 1 })} and hex says ${value.hex}. Use \`tokens.mjs set FILE ${name}="#…"\`, which writes both.`);
    }
    return color;
  }
  if (fromHex) return { ...fromHex, a: value.alpha ?? 1 }; // another colour space, with the fallback the format provides for this
  throw new UserError(`${name}: write the colour as "#rrggbb" or with colorSpace "srgb", components and hex.`);
}

function colors(tokens) {
  const themes = {};
  for (const theme of ['light', 'dark']) {
    themes[theme] = new Map([...tokens.group(`color.${theme}`)].map(([name, { value }]) => [name, toColor(value, `color.${theme}.${name}`)]));
  }
  if (!themes.light.size) throw new UserError('No color.light.* tokens in the file.');
  if (!themes.dark.size) delete themes.dark; // a product with one theme is a fair choice
  const missing = Object.entries(themes).flatMap(([theme, map]) => [...themes.light.keys()].filter((name) => !map.has(name)).map((name) => `color.${theme}.${name}`));
  if (missing.length) throw new UserError(`Missing in one theme: ${missing.join(', ')}.`);
  return themes;
}

function check(tokens, themes) {
  let failed = 0;
  const own = [...tokens.group('color.light')].flatMap(([name, { on, carries, ratio = 4.5 }]) => [...(on ? [[name, [on].flat(), ratio]] : []), ...[carries ?? []].flat().map((words) => [words, [name], ratio])]);
  const unknown = [...new Set(own.flatMap(([name, under]) => [name, ...under]))].filter((name) => !themes.light.has(name));
  if (unknown.length) throw new UserError(`There is no colour called ${unknown.join(', ')} (design.on or design.carries names it).`);
  const pairs = [...PAIRS, ...own];
  for (const [theme, map] of Object.entries(themes)) {
    const results = pairs.flatMap(([name, backgrounds, target]) => backgrounds.filter((under) => map.has(name) && map.has(under)).map((under) => ({ name, under, target, ratio: contrast(map.get(name), map.get(under)) })));
    const bad = results.filter((pair) => pair.ratio < pair.target);
    failed += bad.length;
    for (const { name, under, target, ratio } of bad) {
      const better = fitContrast(map.get(name), map.get(under), target);
      console.log(`✖ ${theme}: ${name} on ${under} is ${ratioText(ratio)}, needs ${target}:1${better ? ` (nearest that passes: ${toHex(better)})` : ''}`);
    }
    if (!results.length) { console.log(`! ${theme}: nothing measured, because none of these names is in a pair that this script knows`); continue; }
    const closest = results.reduce((a, b) => (a.ratio / a.target <= b.ratio / b.target ? a : b));
    console.log(`${bad.length ? '✖' : '✔'} ${theme}: ${results.length - bad.length} of ${results.length} pairs pass, closest ${closest.name} on ${closest.under} ${ratioText(closest.ratio)}`);
  }
  const decorative = [...tokens.group('color.light')].filter(([, token]) => token.decorative).map(([name]) => name);
  const measured = new Set([...pairs.flatMap(([name, under]) => [name, ...under]), 'border', 'scrim', ...decorative]);
  const others = [...themes.light.keys()].filter((name) => !measured.has(name));
  if (others.length) console.log(`! Not measured: ${others.join(', ')}. Say what each one is for: tokens.mjs add FILE ${others[0]} --light … --dark … with --carries text (it lies under words), --on bg (it is drawn on something) or --decorative (it carries nothing).`);
  return failed;
}

// ------------------------------------------------------------------------------------------------ build

const kebab = (name) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`).replaceAll('.', '-');
const cssColor = (color) => (color.a < 1 ? `rgb(${[color.r, color.g, color.b].map((x) => Math.round(x * 255)).join(' ')} / ${Number(color.a.toFixed(3))})` : toHex(color));
const cssFont = (value) => [value].flat().map((name) => (/^[a-z-]+$/.test(name) ? name : `"${name}"`)).join(', ');
const rem = (value) => `${Number((value / 16).toFixed(4))}rem`;
/** From the phone size at 390 px to the wide size at 1280 px. The rem part keeps the browser's text size working. */
function size({ value }, wide) {
  if (!wide || wide.value === value) return rem(value);
  const slope = (wide.value - value) / (1280 - 390);
  return `clamp(${rem(Math.min(value, wide.value))}, ${rem(value - slope * 390)} + ${Number((slope * 100).toFixed(3))}vw, ${rem(Math.max(value, wide.value))})`;
}
const shadowCss = (value, color) => [value].flat().map((s) => `${s.offsetX.value}px ${s.offsetY.value}px ${s.blur.value}px ${s.spread.value}px ${color}`).join(', ');
const generated = (from) => `Generated from ${path.basename(from)}. Change the values there: what is changed here gets lost.`;
const header = (from) => `/* ${generated(from)} */\n`;

function variables(tokens, themes) {
  const base = [];
  for (const [name, { value }] of tokens.group('font')) base.push([`--font-${kebab(name)}`, cssFont(value)]);
  for (const [name, { value }] of tokens.group('radius')) base.push([`--radius-${kebab(name)}`, `${value.value}px`]);
  for (const [name, { value }] of tokens.group('ease')) base.push([`--ease-${kebab(name)}`, `cubic-bezier(${value.join(', ')})`]);
  const rest = [];
  for (const [name, { value }] of tokens.group('space')) rest.push([`--space-${kebab(name)}`, `${value.value}px`]);
  for (const [name, { value }] of tokens.group('layout')) rest.push([`--layout-${kebab(name)}`, `${value.value}px`]);
  for (const [name, { value }] of tokens.group('duration')) rest.push([`--duration-${kebab(name)}`, `${value.value}${value.unit}`]);
  const themed = Object.fromEntries(Object.entries(themes).map(([theme, map]) => [theme, [
    ...[...map].map(([name, color]) => [`--color-${kebab(name)}`, cssColor(color)]),
    // A shadow is seen on light backgrounds; on dark ones raised surfaces are told apart by being lighter.
    ...[...tokens.group('shadow')].map(([name, { value }]) => [`--shadow-${kebab(name)}`, shadowCss(value, theme === 'dark' ? 'rgb(0 0 0 / 0.5)' : 'rgb(0 0 0 / 0.14)')]),
  ]]));
  return { base, rest, themed };
}
const lines = (list, indent = '  ') => list.map(([name, value]) => `${indent}${name}: ${value};`).join('\n');
function scripts(tokens) {
  const codes = [...new Set([...tokens.group('script').keys()].map((name) => name.split('.')[0]))];
  return codes.map((code) => {
    const [leading, floor, font] = ['leading', 'floor', 'font'].map((name) => tokens.flat.get(`script.${code}.${name}`)?.value);
    const own = [font ?? []].flat();
    const first = [...tokens.group('font')].filter(([name]) => name !== 'mono').map(([name, { value }]) => ` --font-${kebab(name)}: ${cssFont([...own, ...[value].flat().filter((item) => !own.includes(item))])};`);
    return `/* ${SCRIPTS[code]?.name ?? code}: its own font first, room for the marks above and below, and no letter spacing or slant, which tear the syllables apart. */\n:lang(${code}) {${own.length ? first.join('') : ''} --script-leading: ${leading ?? 1}; --script-floor: ${floor ?? 1}; letter-spacing: 0; font-style: normal; text-transform: none; }`;
  }).join('\n');
}
const darkBlocks = (dark) => (dark ? `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme="light"]) {\n    color-scheme: dark;\n${lines(dark, '    ')}\n  }\n}\n:root[data-theme="dark"] {\n  color-scheme: dark;\n${lines(dark)}\n}` : '');
/** The text styles name a font token, so they follow it instead of repeating the list. */
const family = (token) => (/^\{font\.\w+\}$/.test(token.raw?.fontFamily) ? `var(--font-${kebab(token.raw.fontFamily.slice(6, -1))})` : cssFont(token.value.fontFamily));
const LEADING = (value) => `max(${value} * var(--script-leading, 1), var(--script-floor, 1))`;

function css(tokens, themes, from) {
  const { base, rest, themed } = variables(tokens, themes);
  const type = [...tokens.group('text')].map(([name, token]) => {
    const { value, wide } = token;
    const spacing = value.letterSpacing?.value ? ` letter-spacing: ${rem(value.letterSpacing.value)};` : '';
    return `.text-${kebab(name)} { font: ${value.fontWeight} ${size(value.fontSize, wide)} / ${LEADING(value.lineHeight)} ${family(token)};${spacing} }`;
  });
  // The same as values, for rules of your own. The line height is worked out again wherever the language changes.
  const own = [...tokens.group('text')].flatMap(([name, { value, wide }]) => [[`--text-${kebab(name)}-size`, size(value.fontSize, wide)], [`--text-${kebab(name)}-weight`, value.fontWeight]]);
  const heights = [...tokens.group('text')].map(([name, { value }]) => [`--text-${kebab(name)}-line`, LEADING(value.lineHeight)]);
  return `${header(from)}:root {\n  color-scheme: light;\n${lines(themed.light)}\n${lines(base)}\n${lines(rest)}\n${lines(own)}\n}\n:root, [lang] {\n${lines(heights)}\n}\n${darkBlocks(themed.dark)}\n\n/* Text styles. The line height grows by itself for scripts that need it, see :lang() below. */\n${type.join('\n')}\n${scripts(tokens)}\n`;
}

function tailwind(tokens, themes, from) {
  const { base, themed } = variables(tokens, themes);
  const type = [...tokens.group('text')].flatMap(([name, { value, wide }]) => [
    [`--text-${kebab(name)}`, size(value.fontSize, wide)], [`--text-${kebab(name)}--line-height`, LEADING(value.lineHeight)], [`--text-${kebab(name)}--font-weight`, value.fontWeight],
  ]);
  return `${header(from)}/* Tailwind CSS 4: import this after @import "tailwindcss". It gives bg-surface, text-text-muted, text-body, rounded-md, font-display …
   The spacing scale is not here: Tailwind's own 4 px steps already hold it (${[...tokens.group('space')].map(([name, { value }]) => `${name} = ${value.value / 4}`).join(', ')}). */
@custom-variant dark {
  &:where([data-theme=dark], [data-theme=dark] *) { @slot; }
  @media (prefers-color-scheme: dark) { &:where(:root:not([data-theme=light]), :root:not([data-theme=light]) *) { @slot; } }
}
@theme {\n${lines(themed.light)}\n${lines(base)}\n}\n@theme inline {\n${lines(type)}\n}\n@layer base {\n${darkBlocks(themed.dark).replace(/^(?=.)/gm, '  ')}\n${scripts(tokens).replace(/^(?=.)/gm, '  ')}\n}\n`;
}

function write(file, text) {
  fs.mkdirSync(path.dirname(resultPath(file)), { recursive: true });
  fs.writeFileSync(file, text);
  console.log(`→ ${path.relative(process.cwd(), path.resolve(file)) || file}`);
}

/** Puts a colour of the designer's own into the tokens, and on request the colour of the words on it, with what they are for. */
function addColour(json, name, values) {
  if (!/^[a-z][a-zA-Z0-9]*$/.test(name ?? '')) throw new UserError('Which colour? A name such as busy or chart1: add design/tokens.json busy --light "#fde7c8" --dark "#4a3410" --carries text');
  const names = (text) => text?.split(',').map((word) => word.trim()).filter(Boolean);
  const [on, carries, ratio] = [names(values.on), names(values.carries), values.ratio && Number(values.ratio)];
  const words = values.words?.split(/,(?![^(]*\))/).map((word) => word.trim()); // a comma inside rgb(1, 2, 3) divides nothing
  if (!on && !carries && !words && !values.decorative) throw new UserError('Say what the colour is for: --carries text (it lies under words of the design), --words "#ffffff" (it gets words of its own), --on bg,surface (it is drawn on something, with --ratio 3 for shapes) or --decorative (it carries nothing).');
  if (values.decorative && (on || carries || words)) throw new UserError('--decorative is for a colour that carries nothing: leave it out, or leave out --on, --carries and --words.');
  const strange = [...(on ?? []), ...(carries ?? [])].filter((word) => !json.color?.light?.[word]);
  if (strange.length) throw new UserError(`There is no colour called ${strange.join(', ')}. There are ${Object.keys(json.color?.light ?? {}).join(', ')}.`);
  if (ratio !== undefined && !(ratio >= 1 && ratio <= 21)) throw new UserError('--ratio needs a number such as 4.5 (words) or 3 (shapes and lines).');
  const purpose = { ...(on && { 'design.on': on }), ...(carries && { 'design.carries': carries }), ...(ratio && { 'design.ratio': ratio }), ...(values.decorative && { 'design.decorative': true }) };
  const put = (theme, key, text, option, extra) => {
    const color = parseColor(text ?? '');
    if (!color) throw new UserError(`${option} needs a colour${text ? ` (got "${text}")` : ''}.`);
    json.color[theme][key] = { $value: colorValue(color), ...(theme === 'light' && Object.keys(extra).length ? { $extensions: extra } : {}) };
  };
  for (const [i, theme] of ['light', 'dark'].entries()) {
    if (!json.color[theme]) continue;
    put(theme, name, values[theme], `--${theme}`, purpose);
    if (words) put(theme, `on${name[0].toUpperCase()}${name.slice(1)}`, words[i] ?? words[0], '--words', { 'design.on': [name] });
  }
}

/** theme.ts for the systems of the prototype that stands beside the tokens, or for those of --platform. */
async function writeTheme(tokens, themes, from, { rn, platform }) {
  const folder = path.join(path.dirname(from), 'prototype');
  const prototype = prototypeIn(folder);
  const platforms = platform?.split(',').map((name) => name.trim()).filter(Boolean) ?? (prototype.own ? prototype.platforms : []);
  const odd = platforms.filter((name) => !['ios', 'android', 'web'].includes(name));
  if (odd.length) throw new UserError(`--platform knows ios, android and web (got "${odd.join(', ')}").`);
  const { text, notes } = await themeTs({ tokens, themes, css: css(tokens, themes, from), file: rn, head: generated(from), platforms, prototype });
  write(rn, text);
  if (platforms.some((name) => name !== 'web')) console.log(`  its values are those that ${prototype.own ? path.relative(process.cwd(), folder) || folder : 'the styles of this skill (no prototype stands beside the tokens)'} ${prototype.own ? 'draws' : 'draw'} on ${platforms.join(', ')}${platform ? '' : ' (--platform web: those of the tokens)'}`);
  for (const note of notes) console.log(`  ${note}`);
}

// ------------------------------------------------------------------------------------------------

runMain(async () => {
  const help = () => fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim();
  let parsed;
  try {
    const text = { type: 'string' };
    parsed = parseArgs({ allowPositionals: true, options: { accent: text, neutral: text, font: text, display: text, radius: text, script: { ...text, multiple: true }, out: { ...text, default: 'design/tokens.json' }, css: text, tailwind: text, rn: text, platform: text, figma: text, light: text, dark: text, on: text, carries: text, words: text, ratio: text, decorative: { type: 'boolean' }, force: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) { throw new UserError(`${error.message}\n\n${help()}`); }
  const { values, positionals: [command, file, ...changes] } = parsed;
  if (values.help || !command) { console.log(help()); return values.help ? 0 : 2; }

  if (command === 'new') {
    if (fs.existsSync(values.out) && !values.force) throw new UserError(`${values.out} exists. Change it with \`set\`, give another --out, or start over with --force.`);
    const { tokens, notes } = create({ ...values, script: (values.script ?? []).flatMap((list) => list.split(',')).filter(Boolean) });
    write(values.out, `${JSON.stringify(tokens, null, 2)}\n`);
    for (const note of notes) console.log(`! ${note}`);
    const made = read(values.out);
    return check(made, colors(made)) ? 1 : 0;
  }
  if (!['set', 'add', 'check', 'build'].includes(command) || !file) throw new UserError(`Commands: new, set FILE, add FILE NAME, check FILE, build FILE.\n\n${help()}`);

  if (command === 'add') {
    const { json } = read(file);
    addColour(json, changes[0], values);
    fs.writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`);
  }
  if (command === 'set') {
    const { json } = read(file);
    if (!changes.length) throw new UserError('Nothing to set. Example: set design/tokens.json color.light.accent="#115e59"');
    for (const change of changes) {
      const [name, value] = [change.slice(0, change.indexOf('=')), change.slice(change.indexOf('=') + 1)];
      const node = name.split('.').reduce((group, key) => group?.[key], json);
      if (!change.includes('=') || !node || !('$value' in node)) throw new UserError(`No token "${name}". Write group.name=value, for example color.dark.accent="#2dd4bf" or radius.md=8.`);
      if (name.startsWith('color.')) {
        const color = parseColor(value);
        if (!color && !/^\{.+\}$/.test(value)) throw new UserError(`"${value}" is not a colour.`);
        node.$value = color ? colorValue(color) : value;
      } else if (node.$value?.unit) {
        if (!Number.isFinite(Number.parseFloat(value))) throw new UserError(`${name} needs a number (got "${value}").`);
        node.$value.value = Number.parseFloat(value);
      } else if (typeof node.$value === 'number') node.$value = Number.parseFloat(value);
      else throw new UserError(`${name} has several parts. Change it in the file.`);
    }
    fs.writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`);
  }
  const tokens = read(file);
  const themes = colors(tokens);
  const failed = check(tokens, themes);
  if (command === 'build') {
    if (!values.css && !values.tailwind && !values.rn && !values.figma) throw new UserError('Say what to build: --css, --tailwind, --rn or --figma, each with a path.');
    if (values.css) write(values.css, css(tokens, themes, file));
    if (values.tailwind) write(values.tailwind, tailwind(tokens, themes, file));
    if (values.rn) await writeTheme(tokens, themes, file, values);
    if (values.figma) {
      // Figma keeps one file per mode, so each theme is a file of its own with the same token names in it.
      for (const [theme, map] of Object.entries(themes)) write(path.join(values.figma, `${theme}.tokens.json`), `${JSON.stringify({ color: { $type: 'color', ...Object.fromEntries([...map].map(([name, color]) => [name, { $value: colorValue(color) }])) } }, null, 2)}\n`);
      write(path.join(values.figma, 'base.tokens.json'), `${JSON.stringify(Object.fromEntries(['space', 'radius', 'layout'].map((name) => [name, tokens.json[name]])), null, 2)}\n`);
    }
  }
  return failed ? 1 : 0;
});
