/**
 * theme.ts for an app in React Native (used by `tokens.mjs build --rn`).
 *
 * iPhone and Android bring greys, text sizes and corners of their own, and a prototype for them is drawn with those: the
 * tokens then hold values that stand in no picture. For such a design the values are read from a page with the styles of
 * the prototype, and a name that each of its systems brings along is left out.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { launch, UserError } from './browser.mjs';
import { parseColor, toHex } from './color.mjs';
import { readElements, says } from './markup.mjs';

const SHELL = fileURLToPath(new URL('../../assets/prototype/', import.meta.url));

/** The role of Material behind each value of android.css. The scrim is missing: the parts lay it by themselves. */
const ROLES = {
  primary: '--color-accent', onPrimary: '--color-on-accent', primaryContainer: '--primary-container', onPrimaryContainer: '--on-primary-container', inversePrimary: '--inverse-primary',
  secondary: '--secondary', secondaryContainer: '--secondary-container', onSecondaryContainer: '--on-secondary-container', error: '--color-danger-text',
  background: '--color-bg', onBackground: '--color-text', surface: '--color-bg', onSurface: '--color-text', onSurfaceVariant: '--color-text-muted', surfaceBright: '--row',
  surfaceContainerLow: '--container-low', surfaceContainer: '--color-surface', surfaceContainerHigh: '--color-surface-raised', surfaceContainerHighest: '--container-highest',
  outline: '--color-control-border', outlineVariant: '--color-border', inverseSurface: '--inverse-surface', inverseOnSurface: '--inverse-text',
};

const kebab = (name) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`).replace('.', '-');
const list = (names, write) => Object.fromEntries(names.map((name) => [name, write(name)]));

// ------------------------------------------------------------------------------------------------ what the design draws

/** The prototype in this folder, or else the one that comes with this skill: its systems, the marks on its <html>, and its styles without the tokens. */
export function prototypeIn(folder) {
  const own = fs.existsSync(path.join(folder, 'index.html'));
  const index = path.join(own ? folder : SHELL, 'index.html');
  const html = fs.readFileSync(index, 'utf8');
  const elements = readElements(html);
  const inside = ({ start, end }) => html.slice(start, end);
  const settings = elements.find((element) => element.name === 'script' && says(element, 'id') === 'prototype');
  const sheets = elements.filter((element) => element.name === 'link' && says(element, 'rel') === 'stylesheet').map((element) => path.join(path.dirname(index), says(element, 'href') ?? ''));
  let platforms = [];
  try { platforms = JSON.parse(settings ? inside(settings) : '{}').platforms ?? []; } catch (error) { throw new UserError(`${index}: the block with the id "prototype" is not valid JSON: ${error.message}`); }
  return {
    own, platforms, sheets: sheets.filter((file) => path.basename(file) !== 'tokens.css' && fs.existsSync(file)), styles: elements.filter(({ name }) => name === 'style').map(inside),
    marks: [...elements.find(({ name }) => name === 'html')?.attributes ?? []].map(([name, { value }]) => [name, value]).filter(([name]) => name.startsWith('data-')),
  };
}

/** What the tokens say, in the form in which `drawnOn` answers. */
function asWritten(tokens, themes) {
  const values = (group, read, start = '') => Object.fromEntries([...tokens.group(group)].map(([name, { value }]) => [`${start}${name}`, read(value)]));
  const { display, ...texts } = values('text', ({ fontSize, lineHeight, fontWeight }) => ({ size: fontSize.value, lineHeight, weight: fontWeight }));
  const both = { corners: values('radius', ({ value }) => value, 'radius.'), texts };
  return { light: { colours: Object.fromEntries(themes.light), ...both }, dark: { colours: Object.fromEntries(themes.dark ?? themes.light), ...both }, brings: new Set() };
}

/** Runs in the page: what its styles make of colours, corners and text styles on one system, or on none. */
function readStyles({ platform, theme, colours, corners, texts }) {
  const root = document.documentElement;
  if (platform) root.dataset.platform = platform; else delete root.dataset.platform;
  root.dataset.theme = theme;
  const probe = document.body.firstElementChild ?? document.body.appendChild(document.createElement('span'));
  const pen = new OffscreenCanvas(1, 1).getContext('2d');
  const each = (names, read) => Object.fromEntries(Object.entries(names).map(([key, name]) => [key, read(name)]));
  const written = (name) => getComputedStyle(root).getPropertyValue(name).trim();
  /** As it is painted. A colour that lets something through stays as it is written, because paint would round it. */
  const painted = (name) => {
    probe.style.color = `var(${name})`;
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = getComputedStyle(probe).color;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
    return a === 255 ? `rgb(${r} ${g} ${b})` : getComputedStyle(probe).color;
  };
  const text = (name) => {
    probe.className = name;
    const { fontSize, lineHeight, fontWeight } = getComputedStyle(probe);
    return { size: parseFloat(fontSize), lineHeight: Number((parseFloat(lineHeight) / parseFloat(fontSize)).toFixed(3)), weight: Number(fontWeight) };
  };
  return { written: each({ ...colours, ...corners }, written), colours: each(colours, painted), corners: each(corners, (name) => parseFloat(written(name))), texts: each(texts, text) };
}

/** What each system draws, for both themes, and in `brings` the names for which it has a value of its own. */
async function drawnOn(platforms, { sheets, styles, marks }, css, { light: { colours, corners, texts } }) {
  const names = {
    colours: { ...list(Object.keys(colours), (name) => `--color-${kebab(name)}`), ...Object.fromEntries(Object.entries(ROLES).map(([role, name]) => [`material.${role}`, name])) },
    corners: list(Object.keys(corners), (name) => `--${kebab(name)}`), texts: list(Object.keys(texts), (name) => `text-${kebab(name)}`),
  };
  const missing = platforms.map((platform) => `${platform}.css`).filter((name) => !sheets.some((file) => path.basename(file) === name)).map((name) => path.join(SHELL, name));
  const browser = await launch();
  try {
    const page = await browser.newPage({ width: 400, height: 800 });
    await page.goto('about:blank', { settle: 0 });
    const use = (files, more = []) => page.evaluate((text, attributes) => {
      for (const [name, value] of attributes) document.documentElement.setAttribute(name, value);
      (document.querySelector('style') ?? document.head.appendChild(document.createElement('style'))).textContent = text;
    }, [css, ...files.map((file) => fs.readFileSync(file, 'utf8')), ...more].join('\n'), marks);
    const read = (platform, theme) => page.evaluate(readStyles, { platform, theme, ...names });
    // What a system brings stands in its own sheet. A value that a sheet of the design sets for it belongs to the product.
    const all = [...sheets, ...missing];
    await use(all.filter((file) => /^(ios|android)\.css$/.test(path.basename(file))));
    const theirs = {};
    for (const platform of platforms) theirs[platform] = (await read(platform, 'light')).written;
    await use(all, styles);
    const { written: plain } = await read(null, 'light');
    const drawn = {};
    for (const platform of platforms) {
      const light = await read(platform, 'light');
      drawn[platform] = { light, dark: await read(platform, 'dark'), brings: new Set(Object.keys(plain).filter((name) => light.written[name] !== plain[name] && light.written[name] === theirs[platform][name])) };
    }
    return drawn;
  } finally {
    await browser.close();
  }
}

// ------------------------------------------------------------------------------------------------ the file

/** The parts of the file that belong to this script, as it finds them again. */
const SHAPES = {
  palette: /const palette = \{[\s\S]*?\n\} as const;/, Spacing: /export const Spacing = \{[\s\S]*?\} as const;/, Radius: /export const Radius = \{[\s\S]*?\} as const;/,
  TypeScale: /export const TypeScale[^=]*= \{[\s\S]*?\n\};/,
};
const MATERIAL = /(?:\/\*\*(?:(?!\*\/)[\s\S])*\*\/\n)?export const material = \{[\s\S]*?\n\} as const;/;
const IMPORT = "import { Platform } from 'react-native';\n";

const weight = (number) => (number >= 700 ? 'bold' : number >= 600 ? 'semibold' : number >= 500 ? 'medium' : 'regular');
/** A name as it stands in front of a colon: "seat-free" and "2xl" need quotes. */
const key = (name) => (/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(name) ? name : `'${name}'`);
const row = (pairs) => `{ ${pairs.map(([name, code]) => `${key(name)}: ${code}`).join(', ')} }`;
function colour(value) {
  const { r, g, b, a } = typeof value === 'string' ? parseColor(value) : value;
  return a < 1 ? `'rgba(${[r, g, b].map((x) => Math.round(x * 255)).join(', ')}, ${Number(a.toFixed(3))})'` : `'${toHex({ r, g, b })}'`;
}
/** Two sets of colours, `rows` gives those of one theme. */
const themed = (rows) => `{\n${['light', 'dark'].map((theme) => `  ${theme}: {\n${rows(theme).map(([name, code]) => `    ${key(name)}: ${code},`).join('\n')}\n  },`).join('\n')}\n} as const;`;

/** One value, or one for each system where they differ. The last system stands for all others. */
function oneFor(values) {
  const rest = values.at(-1)[1];
  const others = values.filter(([, code]) => code !== rest);
  return others.length ? `Platform.select(${row([...others, ['default', rest]])})` : rest;
}

/** The parts of the file, without the names in `left`. */
function partsOf(drawn, tokens, left) {
  const systems = Object.entries(drawn);
  const { colours, corners, texts } = systems[0][1].light;
  const each = (write) => oneFor(systems.map(([system, seen]) => [system, String(write(seen))]));
  const names = (all) => Object.keys(all).filter((name) => !left.includes(name) && !name.startsWith('material.'));
  const text = ({ size, lineHeight, weight: number }) => row([['size', size], ['lineHeight', lineHeight], ['weight', `'${weight(number)}'`]]);
  return {
    palette: `const palette = ${themed((theme) => names(colours).map((name) => [name, each((seen) => colour(seen[theme].colours[name]))]))}`,
    Spacing: `export const Spacing = ${row([...tokens.group('space')].map(([name, { value }]) => [name, value.value]))} as const;`,
    Radius: `export const Radius = ${row(names(corners).map((name) => [name.replace('radius.', ''), each((seen) => seen.light.corners[name])]))} as const;`,
    TypeScale: `export const TypeScale: Record<TypeVariant, TypeSpec> = {\n${names(texts).map((name) => `  ${key(name)}: ${each((seen) => text(seen.light.texts[name]))},`).join('\n')}\n};`,
  };
}

const material = ({ android }) => `/**
 * Android: the roles of Material as the design draws them. With Expo UI:
 * <Host seedColor={Colors[scheme].accent} colorOverrides={material[scheme]}>. The seed makes the roles that are not here.
 */
export const material = ${themed((theme) => Object.keys(ROLES).map((role) => [role, colour(android[theme].colours[`material.${role}`])]))}`;

/** A file that is there already keeps everything but the parts of this script. */
function changed(old, parts, roles) {
  let text = old;
  for (const [name, pattern] of Object.entries(SHAPES)) text = text.replace(pattern, () => parts[name]);
  if (roles) text = MATERIAL.test(text) ? text.replace(MATERIAL, () => roles) : `${text.trimEnd()}\n\n${roles}\n`;
  if (!text.includes('Platform.select(') || /import \{[^}]*\bPlatform\b[^}]*\} from 'react-native'/.test(text)) return text;
  return text.replace(/^(?=import |const palette)/m, () => (/^import /m.test(text) ? IMPORT : `${IMPORT}\n`));
}

/** Where to take what the file leaves out. */
const SOURCES = {
  ios: 'on iPhone its colours, with Expo Router `Color.ios.label`, `Color.ios.systemBackground` and so on',
  android: 'on Android the roles in `material` below',
};

function fresh(head, parts, roles, { systems, left, texts }) {
  const explained = left.length ? `//\n// It holds what belongs to the product. Grounds, words, lines and sheets come from the system, as in the design:\n// ${systems.map((name) => SOURCES[name]).join('; ')}.\n// Please add no second set of greys, it would stand in no picture.\n` : '';
  const sizes = systems.length ? '/** The sizes the system has at its usual setting, for text in parts of your own. Its own parts bring theirs. */\n' : '';
  const code = `${parts.palette}

export type ColorScheme = keyof typeof palette;
export type ThemeColors = { [K in keyof (typeof palette)['light']]: string };
export const Colors: Record<ColorScheme, ThemeColors> = palette;

${roles ? `${roles}\n\n` : ''}${parts.Spacing}

${parts.Radius}

export type FontWeight = 'regular' | 'medium' | 'semibold' | 'bold';
export type TypeVariant = ${texts.map((name) => `'${name}'`).join(' | ')};
export type TypeSpec = { size: number; lineHeight: number; weight: FontWeight };
${sizes}${parts.TypeScale}
`;
  return `// ${head}\n${explained}${code.includes('Platform.select(') ? `${explained ? '\n' : ''}${IMPORT}\n` : ''}${code}`;
}

/**
 * { text, notes }: what the file says now, and what to tell about it. `platforms` are the systems of the design. For the
 * web, or without any, a value is what the tokens say. A file that has a name already keeps it, with the right value.
 */
export async function themeTs({ tokens, themes, css, file, head, platforms, prototype }) {
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const missing = old ? Object.keys(SHAPES).filter((name) => !SHAPES[name].test(old)) : [];
  if (missing.length) throw new UserError(`${file} exists and has no ${missing.join(', ')} in the form this script writes. Give another path and move the values by hand.`);

  const plain = asWritten(tokens, themes);
  const systems = platforms.filter((name) => name !== 'web');
  const drawn = { ...(systems.length ? await drawnOn(systems, prototype, css, plain) : {}), ...(systems.length && systems.length === platforms.length ? {} : { web: plain }) };
  const brought = Object.keys({ ...plain.light.colours, ...plain.light.corners }).filter((name) => Object.values(drawn).every(({ brings }) => brings.has(name)));
  const [palette, corners] = ['palette', 'Radius'].map((part) => old.match(SHAPES[part])?.[0] ?? '');
  const kept = brought.filter((name) => new RegExp(`\\b${name.replace('radius.', '')}'?:`).test(name.startsWith('radius.') ? corners : palette));
  const left = brought.filter((name) => !kept.includes(name));

  const parts = partsOf(drawn, tokens, left);
  const roles = drawn.android && material(drawn);
  return {
    text: old ? changed(old, parts, roles) : fresh(head, parts, roles, { systems, left, texts: Object.keys(plain.light.texts) }),
    notes: [
      ...(left.length ? [`left to the system, which brings them: ${left.join(', ')}`] : []),
      ...(kept.length ? [`the file has names for what the system brings; they stay, with the values it draws: ${kept.join(', ')}`] : []),
    ],
  };
}
