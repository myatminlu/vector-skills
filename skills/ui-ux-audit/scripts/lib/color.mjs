/**
 * Colour maths with no dependencies: parsing, WCAG 2 contrast, OKLCH, and moving a colour until a pair passes.
 *
 * Shared by several skills in this collection. Edit the canonical copy (skills/ui-ux-audit/scripts/lib/color.mjs)
 * and run `python3 scripts/validate-skills.py --sync`.
 *
 * A colour is { r, g, b, a } with every channel from 0 to 1, in sRGB.
 */

const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
const part = (text, full) => (text.endsWith('%') ? Number.parseFloat(text) / 100 : Number.parseFloat(text) / full);

function hue(text) {
  const value = Number.parseFloat(text);
  if (text.endsWith('turn')) return value * 360;
  if (text.endsWith('grad')) return value * 0.9;
  return text.endsWith('rad') ? (value * 180) / Math.PI : value;
}

/** Reads #rgb, #rgba, #rrggbb, #rrggbbaa, rgb(), hsl(), oklch(), oklab() and color(srgb …). Returns null when it cannot. */
export function parseColor(input) {
  const text = String(input).trim().toLowerCase();
  if (text === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (text === 'white') return { r: 1, g: 1, b: 1, a: 1 };
  if (text === 'black') return { r: 0, g: 0, b: 0, a: 1 };
  const hex = text.match(/^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex;
    const [r, g, b, a = 1] = full.match(/../g).map((pair) => Number.parseInt(pair, 16) / 255);
    return { r, g, b, a };
  }
  const call = text.match(/^(rgba?|hsla?|oklch|oklab|color)\((.+)\)$/);
  if (!call) return null;
  const values = call[2].split(/[\s,/]+/).filter(Boolean).map((value) => (value === 'none' ? '0' : value));
  const space = call[1] === 'color' ? values.shift() : call[1].replace(/a$/, '');
  if (values.length < 3 || values.some((value) => Number.isNaN(Number.parseFloat(value)))) return null;
  const a = values[3] === undefined ? 1 : clamp(part(values[3], 1));
  if (space === 'rgb') return { r: clamp(part(values[0], 255)), g: clamp(part(values[1], 255)), b: clamp(part(values[2], 255)), a };
  if (space === 'srgb') return { r: clamp(part(values[0], 1)), g: clamp(part(values[1], 1)), b: clamp(part(values[2], 1)), a };
  if (space === 'hsl') {
    const [h, s, l] = [((hue(values[0]) % 360) + 360) % 360, clamp(part(values[1], 100)), clamp(part(values[2], 100))];
    const channel = (n) => {
      const k = (n + h / 30) % 12;
      return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    };
    return { r: channel(0), g: channel(8), b: channel(4), a };
  }
  if (space === 'oklch') return { ...fromOklch({ l: part(values[0], 1), c: values[1].endsWith('%') ? part(values[1], 1) * 0.4 : Number.parseFloat(values[1]), h: hue(values[2]) }), a };
  if (space === 'oklab') return { ...clip(oklabToRgb(part(values[0], 1), Number.parseFloat(values[1]), Number.parseFloat(values[2]))), a };
  return null;
}

export function toHex({ r, g, b, a = 1 }) {
  const byte = (x) => Math.round(clamp(x) * 255).toString(16).padStart(2, '0');
  return `#${byte(r)}${byte(g)}${byte(b)}${a < 1 ? byte(a) : ''}`;
}

/** What the eye sees when `top` lies on the opaque colour `under`. */
export const over = (top, under) => ({
  r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1,
});

// ------------------------------------------------------------------------------------------------ WCAG 2 contrast

const linear = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const gamma = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);

/** Relative luminance as WCAG 2 defines it: 0 for black, 1 for white. */
export const luminance = ({ r, g, b }) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

/** Contrast ratio, 1 to 21. A translucent text colour is first laid on its background. */
export function contrast(text, background) {
  const [a, b] = [luminance(text.a < 1 ? over(text, background) : text), luminance(background)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** Two decimals, cut and not rounded: 4.499 is a failure and must not print as 4.50. */
export const ratioText = (ratio) => `${(Math.floor(ratio * 100 + 1e-9) / 100).toFixed(2)}:1`;

// ------------------------------------------------------------------------------------------------ OKLCH

function rgbToOklab({ r, g, b }) {
  const [lr, lg, lb] = [linear(r), linear(g), linear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    A: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    B: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

function oklabToRgb(L, A, B) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return {
    r: gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: gamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  };
}

const inside = ({ r, g, b }) => [r, g, b].every((x) => x >= -0.0005 && x <= 1.0005);
const clip = ({ r, g, b }) => ({ r: clamp(r), g: clamp(g), b: clamp(b) });

export function toOklch(color) {
  const { L, A, B } = rgbToOklab(color);
  const c = Math.hypot(A, B);
  if (c < 0.0005) return { l: L, c: 0, h: 0 }; // a grey: the rest is rounding
  return { l: L, c, h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}

/** OKLCH to sRGB. A colour the screen cannot show keeps its lightness and hue and loses chroma until it fits. */
export function fromOklch({ l, c, h }) {
  const [L, angle] = [clamp(l), (h * Math.PI) / 180];
  const at = (chroma) => oklabToRgb(L, chroma * Math.cos(angle), chroma * Math.sin(angle));
  if (inside(at(c))) return { ...clip(at(c)), a: 1 };
  let [low, high] = [0, c];
  for (let step = 0; step < 24; step += 1) {
    const middle = (low + high) / 2;
    if (inside(at(middle))) low = middle; else high = middle;
  }
  return { ...clip(at(low)), a: 1 };
}

/**
 * The nearest colour with the same hue that reaches `target` against `background`, or null when even black or white
 * would not. It moves lightness only, away from the background first, and gives up chroma where the screen has none.
 */
export function fitContrast(color, background, target) {
  const solid = color.a < 1 ? over(color, background) : color;
  // Judge the colour that will be written down (8 bits a channel), not the exact one.
  const written = (l, { c, h }) => parseColor(toHex(fromOklch({ l, c, h })));
  if (contrast(solid, background) >= target) return solid;
  const start = toOklch(solid);
  const search = (end) => {
    if (contrast(written(end, start), background) < target) return null;
    let [bad, good] = [start.l, end];
    for (let step = 0; step < 24; step += 1) {
      const middle = (bad + good) / 2;
      if (contrast(written(middle, start), background) >= target) good = middle; else bad = middle;
    }
    return { color: written(good, start), moved: Math.abs(good - start.l) };
  };
  const [first, second] = luminance(solid) >= luminance(background) ? [1, 0] : [0, 1];
  return (search(first) ?? search(second))?.color ?? null;
}
