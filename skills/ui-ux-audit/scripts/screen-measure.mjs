#!/usr/bin/env node
/**
 * Measures a screenshot: how big its bars, rows, buttons and margins are, in points (iPhone, iPad), dp (Android) or CSS px
 * (web page), which colours it has, and how that compares with the parts of the current system and of the one before.
 *
 *   node screen-measure.mjs home.png list.png                       everything: scale, bars, margins, rows, boxes, comparison
 *   node screen-measure.mjs chat.jpg --width 402                    a picture that was made smaller or cut: how wide the screen is
 *   node screen-measure.mjs pixel.png --density 420                 Android: the number that `adb shell wm density` prints
 *   node screen-measure.mjs page.png --platform web --width 1440    a web page, in CSS px
 *   node screen-measure.mjs home.png --area 48,540,1110,156         one place: text colour, background, contrast, letter height
 *   node screen-measure.mjs home.png --zoom 0,2400,1206,222         one place enlarged, with a fine ruler
 *
 * The scale comes from the size of the picture (iPhone, iPad) or from a part that Android draws in one size: the gesture handle, the
 * bar with the three buttons, a selected tab, a switch. Where nothing gives it, the script asks for --width or --density, or says
 * ASSUMED: then every size is only as good as the assumption.
 *
 * --area and --zoom can be given several times. Four numbers: left, top, width, height in px of the picture; with pt or dp at
 * the end in points (16,180,370,52pt); parts of the picture when all are 1 or less (0.05,0.7,0.9,0.06).
 * Options: --platform ios|android|web · --crop <left,top,width,height> only this part, for a phone in a frame · --json ·
 * --out <dir> (default ux-audit/measure) · --browser <path>
 *
 * Writes for each picture <name>.md with all numbers, <name>-overview.jpg with rulers and <name>-parts.jpg with the bars enlarged.
 * Reads PNG, JPG and WebP. Nothing leaves the machine.
 *
 * Known limits: a card with a picture up to its edge can come out as two boxes, the picture and the rest. Of a box behind a dialog
 * or a bar only the part that can be seen is measured.
 *
 * Equal numbers do not prove a system part: a drawn copy can have them too. The code or the accessibility tree decides.
 * "Not measurable" is an answer (a photo behind glass, a bar in the colour of the page): do not put a guess in its place.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { launch, resultPath, runMain, UserError } from './lib/browser.mjs';
import { contrast, ratioText } from './lib/color.mjs';
import { escapeHtml } from './lib/sheet.mjs';

// ------------------------------------------------------------------------------------------------ facts

/**
 * Points wide and high, px per point, models, safe area at the top and bottom, corner radius of the display.
 * The sizes come from Apple's screenshot page. Safe areas (iOS and iPadOS 26 and later) and radii were read by others on devices
 * and simulators. null: no reading, or devices of one size differ.
 */
const DEVICES = [
  [440, 956, 3, 'iPhone 18 Pro Max, 17 Pro Max, 16 Pro Max', 62, 34, 62],
  [430, 932, 3, 'iPhone 16 Plus, 15 Plus, 15 Pro Max, 14 Pro Max', 59, 34, 55],
  [428, 926, 3, 'iPhone 14 Plus, 13 Pro Max, 12 Pro Max', 47, 34, 53.3],
  [420, 912, 3, 'iPhone Air', 68, 34, 62],
  [414, 896, 3, 'iPhone 11 Pro Max, XS Max', 44, 34, 39],
  [414, 896, 2, 'iPhone 11, XR', null, 34, 41.5],
  [402, 874, 3, 'iPhone 18 Pro, 17 Pro, 17, 16 Pro', 62, 34, 62],
  [393, 852, 3, 'iPhone 16, 15, 15 Pro, 14 Pro', 59, 34, 55],
  [390, 844, 3, 'iPhone 17e, 16e, 14, 13, 13 Pro, 12, 12 Pro', 47, 34, 47.3],
  [375, 812, 3, 'iPhone 13 mini, 12 mini, 11 Pro, XS, X', null, 34, null],
  [414, 736, 3, 'iPhone 8 Plus, 7 Plus, 6s Plus', 20, 0, 0],
  [375, 667, 2, 'iPhone SE (2nd and 3rd), 8, 7, 6s', 20, 0, 0],
  [320, 568, 2, 'iPhone SE (1st), 5s', 20, 0, 0],
  [466, 678, 3, 'iPhone Duo, outer display', 0, 34, null],
  [669, 951, 3, 'iPhone Duo, inner display', 82, 34, 55],
  [1032, 1376, 2, 'iPad Pro 13-inch (M4, M5)', 32, 20, 30],
  [1024, 1366, 2, 'iPad Air 13-inch, iPad Pro 12.9-inch', 32, 20, 18],
  [834, 1210, 2, 'iPad Pro 11-inch (M4, M5)', 32, 20, 30],
  [834, 1194, 2, 'iPad Pro 11-inch (1st to 4th)', 32, 20, 18],
  [834, 1112, 2, 'iPad Pro 10.5-inch, iPad Air (3rd)', null, null, 0],
  [820, 1180, 2, 'iPad Air 11-inch, iPad Air (4th, 5th), iPad (A16, 10th)', 32, 20, null],
  [810, 1080, 2, 'iPad (7th to 9th)', null, null, 0],
  [768, 1024, 2, 'iPad 9.7-inch, iPad mini up to the 5th', null, null, 0],
  [756, 1158, 2, 'iPad mini (A20 Pro)', 32, 20, null],
  [744, 1133, 2, 'iPad mini (A17 Pro, 6th)', 32, 20, 21.5],
].map(([width, height, scale, models, top, bottom, corner]) => ({ width, height, scale, models, top, bottom, corner, pad: models.startsWith('iPad') }));

const ANDROID_WIDTH = 1080 / 2.625; // 411.4 dp, the width of a phone at 1080 px and density 420

/** Colours that say something about the age of a design: [colour, now, before, what it means, sign]. */
const KNOWN = {
  ios: [
    ['#0088FF', 'blue #0088FF', 'blue #007AFF', 'the system blue since iOS 26', 'now'],
    ['#0091FF', 'blue #0091FF in dark mode', 'blue #007AFF in light mode', 'the system blue since iOS 26, dark mode', 'now'],
    ['#007AFF', 'blue #0088FF', 'blue #007AFF', 'the system blue before iOS 26', 'before'],
    ['#FF383C', 'red #FF383C', 'red #FF3B30', 'the system red since iOS 26', 'now'],
    ['#FF4245', 'red #FF4245 in dark mode', 'red #FF3B30 in light mode', 'the system red since iOS 26, dark mode', 'now'],
    ['#FF3B30', 'red #FF383C', 'red #FF3B30', 'the system red before iOS 26', 'before'],
  ],
  android: [
    ['#6750A4', 'colours of the app', 'purple #6200EE', 'the purple that Material 3 shows when an app sets no colours', null],
    ['#D0BCFF', 'colours of the app', 'purple #6200EE', 'the purple that Material 3 shows in dark mode when an app sets no colours', null],
    ['#6200EE', 'colours of the app', 'purple #6200EE', 'the purple of Material 2', 'before'],
    ['#03DAC6', 'colours of the app', 'teal #03DAC6', 'the teal of Material 2', 'before'],
  ],
};

// ------------------------------------------------------------------------------------------------ small helpers

const unique = (list) => [...new Set(list)];
const median = (list) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted.length ? sorted[sorted.length >> 1] : NaN;
};
const quantile = (list, q) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
};
const tenth = (value) => Math.round(value * 10) / 10;
const near = (a, b, by = 0.8) => Math.abs(a - b) <= by;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Largest difference of one colour channel between the pixels at the byte offsets i and j. */
const jump = (d, i, j) => Math.max(Math.abs(d[i] - d[j]), Math.abs(d[i + 1] - d[j + 1]), Math.abs(d[i + 2] - d[j + 2]));
const light = (d, i) => (d[i] * 2 + d[i + 1] * 5 + d[i + 2]) / 8;
const hex = (r, g, b) =>
  `#${[r, g, b]
    .map((v) => Math.round(v).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
const channels = (code) => [1, 3, 5].map((i) => Number.parseInt(code.slice(i, i + 2), 16));
const colorAt = ({ d, w }, x, y) => {
  const i = (y * w + x) * 4;
  return hex(d[i], d[i + 1], d[i + 2]);
};

// ------------------------------------------------------------------------------------------------ reading pictures

/** The bytes of a picture and its kind. Everything that can go wrong with a file is said here, before a browser starts. */
function load(file) {
  const name = path.basename(file);
  const kind = (type, soft) => ({ file, name, bytes, type, soft });
  if (!fs.existsSync(file)) throw new UserError(`There is no file ${file}.`);
  if (fs.statSync(file).isDirectory()) throw new UserError(`${file} is a folder. Name the pictures in it.`);
  const bytes = fs.readFileSync(file);
  const text = bytes.subarray(0, 16).toString('latin1');
  if (text.startsWith('\x89PNG')) return kind('image/png', false);
  if (text.startsWith('\xff\xd8\xff')) return kind('image/jpeg', true);
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') return kind('image/webp', text.slice(12, 16) !== 'VP8L');
  if (/^ftyp(hei|hev|mif1|msf1)/.test(text.slice(4)))
    throw new UserError(
      `${name} is a HEIC picture, which the browser cannot read. Convert it first: ` +
        'sips -s format png photo.heic --out photo.png (Mac) or heif-convert photo.heic photo.png (Linux).',
    );
  throw new UserError(bytes.length ? `${name} is not a PNG, JPG or WebP picture. Save it as PNG and try again.` : `${name} is empty.`);
}

/** The pixels of a picture (RGBA). The browser decodes it, on this machine and without a request. */
async function decode(page, { file, name, bytes, type, soft }) {
  const got = await page.evaluate(
    async (url) => {
      const map = await fetch(url)
        .then((r) => r.blob())
        .then((blob) => createImageBitmap(blob))
        .catch(() => null);
      if (!map || Math.max(map.width, map.height) > 16384) return { width: map?.width, height: map?.height };
      window.shot = map; // the sheets are drawn from it
      const pen = new OffscreenCanvas(map.width, map.height).getContext('2d', { willReadFrequently: true });
      pen.drawImage(map, 0, 0);
      const pixels = new Blob([pen.getImageData(0, 0, map.width, map.height).data]);
      const text = await new Promise((done) => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result);
        reader.readAsDataURL(pixels);
      });
      return { width: map.width, height: map.height, data: text.slice(text.indexOf(',') + 1) };
    },
    `data:${type};base64,${bytes.toString('base64')}`,
  );
  if (!got.width) throw new UserError(`${name} is damaged: the browser cannot read it.`);
  if (!got.data) throw new UserError(`${name} is ${got.width} × ${got.height} px. The longest side may have 16384 px: cut it into pieces.`);
  return { file, name, soft, d: Buffer.from(got.data, 'base64'), w: got.width, h: got.height, x: 0, y: 0, fullWidth: got.width, fullHeight: got.height };
}

/** A part of the picture as a picture of its own. It remembers where it came from. */
function cut(pic, [x, y, w, h]) {
  const d = Buffer.alloc(w * h * 4);
  for (let row = 0; row < h; row++) pic.d.copy(d, row * w * 4, ((y + row) * pic.w + x) * 4, ((y + row) * pic.w + x + w) * 4);
  return { ...pic, d, w, h, x: pic.x + x, y: pic.y + y };
}

/** Reads "left,top,width,height" in px, in points or as parts of the picture, and cuts it to the picture. */
function readBox(text, option, pic, scale) {
  const match = text.trim().match(/^(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(px|pt|dp)?$/);
  const numbers = match?.slice(1, 5).map(Number);
  if (!numbers || numbers.some(Number.isNaN))
    throw new UserError(`${option} needs four numbers, left,top,width,height, for example ${option} 24,640,354,52. "${text}" is something else.`);
  const inPoints = match[5] === 'pt' || match[5] === 'dp';
  if (inPoints && !scale) throw new UserError(`${option} ${text}: the scale of ${pic.name} is not known, so give the numbers in px of the picture.`);
  const parts = !match[5] && numbers.every((n) => n <= 1);
  const [x, y, w, h] = numbers.map((n, i) => (inPoints ? n * scale : parts ? n * (i % 2 ? pic.h : pic.w) : n));
  const [x0, y0] = [Math.max(0, Math.round(x)), Math.max(0, Math.round(y))];
  const [x1, y1] = [Math.min(pic.w, Math.round(x + w)), Math.min(pic.h, Math.round(y + h))];
  if (x1 - x0 < 4 || y1 - y0 < 4) throw new UserError(`${option} ${text} lies outside of ${pic.name} (${pic.w} × ${pic.h} px) or is too small.`);
  return [x0, y0, x1 - x0, y1 - y0];
}

// ------------------------------------------------------------------------------------------------ scale

/** A phone on an even or transparent ground: the picture shows more than the screen. Returns the box of the phone and of its screen. */
function frameOf({ d, w, h }) {
  const at = (x, y) => (y * w + x) * 4;
  const clear = (i) => d[i + 3] < 128;
  const corners = [at(1, 1), at(w - 2, 1), at(1, h - 2), at(w - 2, h - 2)];
  if (corners.some((i) => clear(i) !== clear(corners[0]) || (!clear(i) && jump(d, i, corners[0]) > 24))) return null;
  // The ground may be a soft gradient: compare with the corner next to the pixel.
  const ground = (x, y) => {
    const i = at(x, y);
    const c = corners[(y > h / 2 ? 2 : 0) + (x > w / 2 ? 1 : 0)];
    return clear(i) ? clear(c) : !clear(c) && jump(d, i, c) <= 28;
  };
  const first = (from, to, step, test) => {
    for (let k = from; step > 0 ? k < to : k > to; k += step) if (test(k)) return k;
    return -1;
  };
  const lines = [0.3, 0.4, 0.5, 0.6, 0.7];
  const sides = [
    lines.map((q) => first(0, w, 1, (x) => !ground(x, Math.floor(h * q)))),
    lines.map((q) => first(0, h, 1, (y) => !ground(Math.floor(w * q), y))),
    lines.map((q) => first(w - 1, -1, -1, (x) => !ground(x, Math.floor(h * q)))),
    lines.map((q) => first(h - 1, -1, -1, (y) => !ground(Math.floor(w * q), y))),
  ];
  if (sides.some((side) => side.some((v) => v < 0) || Math.max(...side) - Math.min(...side) > Math.max(6, w * 0.012))) return null;
  const [x0, y0, x1, y1] = [median(sides[0]), median(sides[1]), median(sides[2]) + 1, median(sides[3]) + 1];
  const ratio = (y1 - y0) / (x1 - x0);
  if (x0 < w * 0.015 || w - x1 < w * 0.015 || y0 < h * 0.008 || h - y1 < h * 0.008 || !((ratio > 1.7 && ratio < 2.3) || (ratio > 0.43 && ratio < 0.59))) return null;
  // The rim of the phone is one dark colour all round. Where it ends, the screen begins.
  const dark = (x, y) => light(d, at(x, y)) < 70;
  const rim = (x, y, dx, dy) => {
    let k = 0;
    while (k < w * 0.12 && !dark(x + dx * k, y + dy * k)) k++;
    const start = k;
    while (k < w * 0.12 && dark(x + dx * k, y + dy * k)) k++;
    return k > start && k < w * 0.12 ? k : 0;
  };
  const [cx, cy] = [Math.round((x0 + x1) / 2), Math.round(y0 + (y1 - y0) * 0.62)];
  const rims = [rim(x0, cy, 1, 0), rim(x1 - 1, cy, -1, 0), rim(Math.round(x0 + (x1 - x0) * 0.22), y0, 0, 1), rim(cx, y1 - 1, 0, -1)];
  const even = Math.min(...rims) > 0 && Math.max(...rims) - Math.min(...rims) <= Math.max(4, w * 0.012);
  return { box: [x0, y0, x1 - x0, y1 - y0], screen: even ? [x0 + rims[0], y0 + rims[2], x1 - x0 - rims[0] - rims[1], y1 - y0 - rims[2] - rims[3]] : null };
}

/** Width of the empty Dynamic Island in px, when a black pill stands where it belongs: a second witness for the scale. */
function islandOf({ d, w, h }) {
  const black = (x, y) => light(d, (y * w + x) * 4) < 12;
  const cx = w >> 1;
  let best = 0;
  for (let y = Math.round(w * 0.05); y < Math.min(h, w * 0.13); y += 2) {
    if (!black(cx, y)) continue;
    let [l, r] = [cx, cx];
    while (l > 0 && black(l - 1, y)) l--;
    while (r < w - 1 && black(r + 1, y)) r++;
    if (Math.abs(l + r + 1 - w) <= w * 0.012 && r - l < w * 0.4 && r - l > w * 0.24) best = Math.max(best, r - l + 1);
  }
  return best;
}

/** The safe areas of a device as it is held. Nobody has read them for iPhone Duo and for phones with a Home button in landscape. */
function insets({ top, bottom, pad, models }, landscape) {
  if (!landscape || pad) return { top, bottom, left: 0, right: models.includes('outer') ? 84 : 0 };
  return bottom && !models.includes('Duo') ? { top: 0, bottom: 20, left: top, right: top } : { top: null, bottom: null, left: null, right: null };
}

/** Px per dp from the handle of the gesture navigation, which Android draws 108 wide, 4 thick and 10 above the edge. Null when there is none of that build. */
function handleScale(pic, s) {
  const pill = pillIn({ ...pic, s }, (pic.h - 2) / s, pic.h / s - 32, 70, 170);
  if (!pill) return null;
  const density = Math.round((pill.width * s * 16) / 108) * 10;
  const k = (s * 160) / density;
  return near(pill.width * k, 108, 1.2) && near(pill.height * k, 4, 0.5) && near(pill.bottom * k, 10, 0.6) ? density / 160 : null;
}

/** The same from the bar with the three buttons, which Android draws 48 high, when it has a ground of its own. */
function keysScale(pic, s) {
  const at = { ...pic, s };
  const edge = edgesAcross(at, pic.h - 76 * s, pic.h - 30 * s, 'below').at(-1);
  const keys = edge && contents(at, 0, edge.end + 1, pic.w / s, pic.h / s - edge.end - 2);
  if (evenly(keys) !== 3 || keys.some((k) => k.end - k.x > 30)) return null;
  const high = pic.h - edge.y * s;
  const density = [320, 360, 400, 420, 440, 450, 480, 540, 560, 640].find((v) => near((high * 160) / v, 48, 0.4) && (pic.w * 160) / v >= 320);
  return density ? density / 160 : null;
}

/** How many px one point has. Returns { ask } when nobody can tell: with a wrong scale every number would be wrong. */
function scaleOf(pic, { platform, width, density, cropped }) {
  const { w, h, name } = pic;
  const size = `${w} × ${h} px`;
  const landscape = w > h;
  const known = (device, s, more = {}) => ({
    platform: 'ios',
    unit: 'pt',
    s,
    width: tenth(w / s),
    height: tenth(h / s),
    landscape,
    whole: true,
    scaled: !near(s, device.scale, 0.001),
    assumed: false,
    pad: device.pad,
    safe: insets(device, landscape),
    corner: device.corner,
    models: device.models,
    notes: [],
    ...more,
  });
  const open = (more) => ({ landscape, whole: false, scaled: false, assumed: false, pad: false, safe: {}, corner: null, models: null, notes: [], ...more });
  const frame = cropped ? null : frameOf(pic);
  const framed = frame && `${name} shows a phone on a ground (the phone stands at ${frame.box.join(',')} px).`;
  const inside =
    frame &&
    (frame.screen
      ? `--crop ${frame.screen.join(',')} --width <points> (the crop is the screen inside the frame: check it)`
      : '--crop <left,top,width,height of the screen> --width <points>');

  if (density || (width && platform !== 'web')) {
    const s = density ? density / 160 : w / width;
    const W = tenth(w / s);
    const H = tenth(h / s);
    if (!(s >= 0.4 && s <= 8) || W < 200)
      throw new UserError(`${name} is ${w} px wide: ${density ? `--density ${density}` : `--width ${width}`} would mean ${s.toFixed(2)} px per point. Check the number.`);
    const notes = frame ? [`${framed} The width was taken for the whole picture. If that is wrong: ${inside}`] : [];
    const fits = DEVICES.find((o) => (near(W, o.width, 0.3) && near(H, o.height, 1.6)) || (near(W, o.height, 0.6) && near(H, o.width, 1.6)));
    const wide = DEVICES.filter((o) => near(W, o.width, 0.3) || near(W, o.height, 0.3));
    if (!density && platform !== 'android' && fits)
      return known({ ...fits, models: unique(DEVICES.filter((o) => o.width === fits.width && o.height === fits.height).map((o) => o.models)).join(', ') }, s, { notes });
    if (!density && platform !== 'android' && (wide.length || platform === 'ios'))
      return open({
        platform: 'ios',
        unit: 'pt',
        s,
        width: W,
        height: H,
        landscape: w > h && W > 480 && !wide.some((o) => near(W, o.width, 0.3)), // a low part of an upright screen is wider than high
        scaled: !wide.some((o) => near(s, o.scale, 0.001)),
        pad: wide.length ? wide.every((o) => o.pad) : W > 500,
        models: unique(wide.map((o) => o.models)).join(', ') || null,
        notes: [...notes, `The height fits no whole screen: a part or a long picture. Distances to the top and bottom edge only count where the picture ends with the screen.`],
      });
    if (!density && !platform && Math.min(W, H) > 480)
      return open({
        platform: 'web',
        unit: 'px',
        s,
        width: W,
        height: H,
        notes: [...notes, `No phone or iPad is ${W} points wide: taken as a web page. For another device say --platform ios or --platform android.`],
      });
    if (!density && !platform) notes.push(`No iPhone is ${W} points wide: taken as Android.`);
    return open({
      platform: 'android',
      unit: 'dp',
      s,
      width: W,
      height: H,
      whole: Math.max(W, H) / Math.min(W, H) > 1.6,
      landscape: w > h && W > 480,
      scaled: !!width && ![720, 1080, 1440].includes(Math.min(w, h)),
      safe: { bottom: 24 },
      notes,
    });
  }
  if (platform === 'web') {
    if (!width)
      return {
        ask: `${name} is ${size}. Say how wide the browser window was, in CSS px: --platform web ${w > 1700 ? `--width ${Math.round(w / 2)} (at 2 px per CSS px) or --width ${w} (at 1)` : `--width ${w}`}.`,
      };
    return open({ platform: 'web', unit: 'px', s: w / width, width, height: tenth((h * width) / w), whole: true, safe: { top: 0, bottom: 0, left: 0, right: 0 } });
  }
  if (Math.max(w, h) < 200) return { ask: `${name} is only ${size}: too small to tell its scale. Ask for the original screenshot.` };
  if (platform !== 'android') {
    const exact = DEVICES.filter((o) => (o.width * o.scale === w && o.height * o.scale === h) || (o.width * o.scale === h && o.height * o.scale === w));
    if (exact.length) return known(exact[0], exact[0].scale);
  }
  const [short, long] = [Math.min(w, h), Math.max(w, h)];
  const ratio = long / short;
  const android = [720, 1080, 1440].includes(short) && ratio > 1.7 && ratio < 2.4;
  if (platform === 'android' || (!platform && android && (near(long, (short * 13) / 6, 0.6) || !DEVICES.some((o) => near(long, (short * o.height) / o.width, 1))))) {
    if (ratio < 1.6) return { ask: `${name} is ${size}, no whole phone screen. For Android give the density (adb shell wm density): --platform android --density 420.` };
    const usual = short / ANDROID_WIDTH;
    const [handle, keys] = landscape ? [] : [handleScale(pic, usual), keysScale(pic, usual)];
    const read = handle ?? keys;
    const s = read ?? usual;
    const twin = short === 1080 && long === 2340 ? ' An iPhone 13 mini or 12 mini can send this size too (then: --width 375).' : '';
    return open({
      platform: 'android',
      unit: 'dp',
      s,
      width: tenth(w / s),
      height: tenth(h / s),
      whole: true,
      assumed: !read,
      source:
        read &&
        `density ${s * 160}, read from the ${handle ? `handle at the lower edge (${Math.round(108 * s)} px are 108 dp)` : `three buttons at the lower edge (their bar of ${Math.round(48 * s)} px is 48 dp)`}`,
      safe: { bottom: 24 },
      notes: read
        ? []
        : [
            `ASSUMED: a screen ${tenth(ANDROID_WIDTH)} dp wide, the phone of Google's guides. If this one is set differently, for example to 360 dp, every number below is wrong by the same share. ` +
              `Make sure with --density <number of "adb shell wm density"> or --width <dp>.${twin}`,
          ],
    });
  }
  if (frame) return { ask: `${framed} Measure only its screen: ${inside}. Points wide: 402 for iPhone 18 Pro, 17 Pro, 17 and 16 Pro, about 412 for Android.` };
  const off = (o) => Math.abs(long - (short * o.height) / o.width);
  const shaped = DEVICES.filter((o) => off(o) <= 1);
  const same = DEVICES.filter((o) => off(o) <= Math.max(1, long * 0.004));
  const phones = same.filter((o) => !o.pad);
  if (same.length && (phones.length || ratio < 1.6)) {
    const usable = phones.length ? phones : same;
    const wide = (o) => (landscape ? o.height : o.width);
    const list = unique([...usable.filter((o) => shaped.includes(o)), ...usable].map(wide)); // the exact shapes first
    const island = phones.length && !landscape ? islandOf(pic) : 0;
    const best = island ? list.map((v) => ({ v, off: Math.abs((island / w) * v - 125.3) })).sort((a, b) => a.off - b.off)[0] : null;
    const say = (v) => `--width ${v} (${unique(usable.filter((o) => wide(o) === v).map((o) => o.models.replace(/^(iPhone|iPad) /, ''))).join(', ')})`;
    const tab = list.find((v) => w === v || w === 2 * v); // the picture of a browser that was set to a phone size
    return {
      ask: [
        `${name} is ${size}: the shape of a whole ${phones.length ? 'iPhone' : 'iPad'} screen, but made smaller, for example by a chat app.`,
        `Which device was it? The scale follows from it: ${list.slice(0, 7).map(say).join(' or ')}.`,
        best && best.off < 2.5 && `The black island at the top fits --width ${best.v} best.`,
        phones.length && 'An Android phone can have this shape too: --platform android --width 412.',
        tab && `A web page in a browser of this size: --platform web --width ${tab}.`,
      ]
        .filter(Boolean)
        .join(' '),
    };
  }
  const part = DEVICES.filter((o) => o.width * o.scale === w); // a whole width with another height
  if (part.length)
    return {
      ask: `${name} is ${size}: as wide as ${unique(part.map((o) => o.models)).join(', ')}, but not as high. A part or a long picture? If it shows the full width: --width ${part[0].width}.`,
    };
  return {
    ask:
      `${name} is ${size}, no size of a known screen: cut, made smaller, or a photo of a screen (which cannot be measured). Ask for the original screenshot, ` +
      `or say how wide the shown screen is: --width 402 (iPhone 17 and 16 Pro), --platform android --width 412, or for a web page --platform web --width ${w}.`,
  };
}

// ------------------------------------------------------------------------------------------------ measuring: areas and boxes

const COUNT = new Uint32Array(1 << 24); // one counter for each colour; big, so it is made once

/** The colours that cover the most pixels, and for each pixel the nearest of them (0 = none). The noise of a JPG stays inside the tolerance. */
function palette({ d, w, h }, tolerance = 4) {
  COUNT.fill(0);
  for (let i = 0; i < w * h * 4; i += 4) COUNT[(d[i] << 16) | (d[i + 1] << 8) | d[i + 2]]++;
  const common = [];
  const least = w * h * 0.0002;
  for (let c = 0; c < COUNT.length; c++) if (COUNT[c] >= least) common.push(c);
  common.sort((a, b) => COUNT[b] - COUNT[a]);
  const far = (a, b) => Math.max(Math.abs((a >> 16) - (b >> 16)), Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)), Math.abs((a & 255) - (b & 255)));
  const kept = [];
  for (const c of common) if (kept.length < 200 && !kept.some((k) => far(k, c) <= tolerance)) kept.push(c);
  const nearest = new Uint8Array(1 << 24);
  kept.forEach((c, n) => {
    const [r, g, b] = [c >> 16, (c >> 8) & 255, c & 255];
    const span = (v) => [Math.max(0, v - tolerance), Math.min(255, v + tolerance)];
    for (let x = span(r)[0]; x <= span(r)[1]; x++)
      for (let y = span(g)[0]; y <= span(g)[1]; y++)
        for (let z = span(b)[0]; z <= span(b)[1]; z++) {
          const at = (x << 16) | (y << 8) | z;
          if (!nearest[at] || far(at, c) < far(at, kept[nearest[at] - 1])) nearest[at] = n + 1;
        }
  });
  const of = new Uint8Array(w * h);
  const pixels = new Uint32Array(kept.length + 1);
  for (let p = 0, i = 0; p < of.length; p++, i += 4) {
    of[p] = nearest[(d[i] << 16) | (d[i + 1] << 8) | d[i + 2]];
    pixels[of[p]]++;
  }
  const colors = kept.map((c, n) => ({ hex: hex(c >> 16, (c >> 8) & 255, c & 255), share: pixels[n + 1] / of.length })).sort((a, b) => b.share - a.share);
  return { of, colors };
}

/** Joins neighbouring pixels that belong together and returns the areas with their bounds. */
function areasOf({ w, h }, joined) {
  const label = new Int32Array(w * h);
  const parent = new Int32Array(w * h + 1);
  let next = 1;
  const root = (a) => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]];
      a = parent[a];
    }
    return a;
  };
  for (let y = 0, p = 0; y < h; y++)
    for (let x = 0; x < w; x++, p++) {
      const left = x > 0 && joined(p, p - 1) ? label[p - 1] : 0;
      const up = y > 0 && joined(p, p - w) ? label[p - w] : 0;
      if (left && up) {
        const a = root(left);
        const b = root(up);
        label[p] = Math.min(a, b);
        parent[a] = label[p];
        parent[b] = label[p];
      } else if (left || up) label[p] = left || up;
      else {
        parent[next] = next;
        label[p] = next++;
      }
    }
  const found = new Map();
  for (let y = 0, p = 0; y < h; y++)
    for (let x = 0; x < w; x++, p++) {
      const id = root(label[p]);
      label[p] = id;
      const a = found.get(id);
      if (!a) {
        found.set(id, { id, n: 1, x0: x, x1: x + 1, y0: y, y1: y + 1 });
        continue;
      }
      a.n++;
      if (x < a.x0) a.x0 = x;
      if (x >= a.x1) a.x1 = x + 1;
      if (y >= a.y1) a.y1 = y + 1;
    }
  return { label, list: [...found.values()] };
}

/** Walks outwards from the last pixel of an area, over nine lines side by side: how far away the colour jumps, in parts of a pixel. */
function jumpFrom({ d, s, soft }, i, out, room, along) {
  const value = (k) => {
    const at = i + out * k;
    const sum = [0, 0, 0];
    if (!along) return [d[at], d[at + 1], d[at + 2]];
    for (let n = -4; n <= 4; n++) for (let c = 0; c < 3; c++) sum[c] += d[at + along * n + c] / 9;
    return sum;
  };
  // Neighbouring steps in the same direction, lighter or darker, are one edge.
  const runs = [];
  let before = value(0);
  for (let k = 0; k < Math.min(room, Math.round(2.6 * s) + 3); k++) {
    const now = value(k + 1);
    const change = jump([...before, ...now], 0, 3);
    const up = light(now, 0) - light(before, 0);
    const way = Math.sign(up);
    before = now;
    const size = soft ? Math.max(Math.abs(up), change * 0.35) : change; // the colours of a JPG ripple more than its light
    const last = runs.at(-1);
    if (size < (soft ? 1 : 2)) continue;
    if (last && last.way === way && last.steps.at(-1).k === k - 1) last.steps.push({ k, size });
    else runs.push({ way, steps: [{ k, size }] });
  }
  for (const run of runs) run.size = run.steps.reduce((sum, o) => sum + o.size, 0);
  const edge = runs.find((run) => run.size >= Math.max(2, ...(soft ? runs.map((o) => o.size * 0.2) : []))); // ripples are weaker than the edge
  if (!edge) return null;
  const top = Math.max(...edge.steps.map((o) => o.size));
  const steps = edge.steps.filter((o) => o.size >= top * 0.2);
  return { at: steps.reduce((sum, o) => sum + o.k * o.size, 0) / steps.reduce((sum, o) => sum + o.size, 0), size: edge.size, sharp: top / edge.size };
}

/**
 * Where the mean colour along an outline jumps for the last time, when the outline moves outwards px by px. A line of about one
 * px counts by its middle, a shadow is too soft to count. Glass has a bright ring and a thin dark line around it: `ring` is the
 * place between both, where glass ends, and `bright` says whether the ring was seen.
 * points: [x, y, direction outwards x, y], the last pixel inside. Returns the distance in px and the colour outside, or null.
 */
function lastEdge({ d, w, h, s, soft }, points, from = 0) {
  const means = [];
  const until = Math.ceil(2.3 * s) + 3;
  const share = soft ? 0.4 : 0.25; // a JPG has ripples beside every edge
  for (let k = from; k <= until; k++) {
    const sum = [0, 0, 0];
    for (const [x, y, nx, ny] of points) {
      const X = Math.min(w - 1, Math.max(0, Math.floor(x + nx * k)));
      const Y = Math.min(h - 1, Math.max(0, Math.floor(y + ny * k)));
      const i = (Y * w + X) * 4;
      for (let c = 0; c < 3; c++) sum[c] += d[i + c] / points.length;
    }
    means.push(sum);
  }
  const steps = means.slice(1).map((v, k) => v.map((c, n) => c - means[k][n]).reduce((m, c) => (Math.abs(c) > Math.abs(m) ? c : m), 0));
  const most = Math.max(...steps.map(Math.abs));
  const groups = [];
  steps.forEach((step, k) => {
    if (Math.abs(step) < Math.max(1, most * 0.1)) return;
    const last = groups.at(-1);
    if (last && last.at(-1).k === k - 1 && Math.sign(last[0].step) === Math.sign(step)) last.push({ k, step });
    else groups.push([{ k, step }]);
  });
  const edges = groups
    .map((g) => {
      const top = Math.max(...g.map((o) => Math.abs(o.step)));
      const sharp = g.filter((o) => Math.abs(o.step) >= top * 0.35);
      const size = sharp.reduce((sum, o) => sum + Math.abs(o.step), 0);
      const up = Math.sign(g[0].step);
      let tail = 0;
      for (let k = sharp.at(-1).k + 1; k < steps.length && steps[k] * up > 0; k++) tail += Math.abs(steps[k]);
      return {
        at: from + sharp.reduce((sum, o) => sum + o.k * Math.abs(o.step), 0) / size,
        size,
        up,
        soft: sharp.length > Math.max(3, 2 * s) || (tail >= (size + tail) * 0.25 && top < (size + tail) * 0.5),
      };
    })
    .filter((e) => !e.soft);
  const strong = edges.filter((e) => e.size >= Math.max(soft ? 5 : 2, ...edges.map((o) => o.size * share)) && e.at <= 2.3 * s + 0.5);
  const last = strong.at(-1);
  const before = strong.at(-2);
  if (!last) return null;
  const line = before && before.up !== last.up;
  const ring = line && last.up > 0 && last.at - before.at <= Math.max(1.7, 0.85 * s) ? before.at : null;
  return {
    at: line && last.at - before.at <= 1.35 && s > 1.2 ? (last.at + before.at) / 2 : last.at,
    ring,
    bright: ring !== null && edges.some((e) => e.up > 0 && e.at < ring),
    first: means[0],
    size: Math.max(last.size, before?.size ?? 0),
    outside: means[Math.min(means.length - 1, Math.round(last.at) - from + 2)],
  };
}

/** The box around an area, when its outline is a rectangle with even corners: sides in parts of a pixel, a radius for each corner. */
function boxOf(pic, label, a) {
  const { d, w, h, s } = pic;
  const W = a.x1 - a.x0;
  const H = a.y1 - a.y0;
  const left = new Int32Array(H).fill(-1);
  const right = new Int32Array(H).fill(-1);
  const top = new Int32Array(W).fill(-1);
  const bottom = new Int32Array(W).fill(-1);
  for (let y = 0; y < H; y++)
    for (let x = 0, p = (y + a.y0) * w + a.x0; x < W; x++, p++) {
      if (label[p] !== a.id) continue;
      if (left[y] < 0) left[y] = x;
      right[y] = x;
      if (top[x] < 0) top[x] = y;
      bottom[x] = y;
    }
  // The outermost line that two in a hundred rows reach: a few stray pixels do not move a side.
  const reach = (list, far) => {
    const sorted = [...list].filter((v) => v >= 0).sort((m, n) => (far ? n - m : m - n));
    return sorted[Math.min(sorted.length - 1, Math.max(1, Math.floor(sorted.length * 0.02)))];
  };
  const [l, t, r, b] = [reach(left), reach(top), reach(right, true), reach(bottom, true)];
  if (!(r - l > 4 && b - t > 4)) return null;
  const at = (x, y) => ((y + a.y0) * w + x + a.x0) * 4;
  const sides = [
    { list: left, end: l, out: -4, along: 4 * w, room: a.x0 + l, from: t, to: b, at: (k) => at(l, k) },
    { list: top, end: t, out: -4 * w, along: 4, room: a.y0 + t, from: l, to: r, at: (k) => at(k, t) },
    { list: right, end: r, out: 4, along: 4 * w, room: w - 1 - a.x0 - r, from: t, to: b, at: (k) => at(r, k) },
    { list: bottom, end: b, out: 4 * w, along: 4, room: h - 1 - a.y0 - b, from: l, to: r, at: (k) => at(k, b) },
  ];
  for (const side of sides) {
    side.free = side.room > 0.7 * s;
    side.offset = 0;
    side.rim = 0;
    side.clear = 1;
    if (!side.free) continue; // stands on the edge of the picture
    const straight = (k) => side.list[k] >= 0 && Math.abs(side.list[k] - side.end) <= 1;
    const lines = [];
    for (let k = side.from; k <= side.to; k++) if (straight(k)) lines.push(k);
    const inner = lines.filter((k) => straight(k - 4) && straight(k + 4));
    const use = inner.length >= 3 ? inner : lines;
    const along = inner.length >= 3 ? side.along : 0;
    const seen = [];
    for (let n = 0; n < use.length; n += Math.max(1, Math.floor(use.length / 60))) seen.push(jumpFrom(pic, side.at(use[n]), side.out, side.room, along));
    if (!seen.length) {
      side.clear = 0;
      continue;
    }
    side.offset = median(seen.filter(Boolean).map((j) => j.at)) || 0;
    side.clear = seen.filter((j) => j && j.size >= 3).length / seen.length;
    side.sharp = median(seen.filter(Boolean).map((j) => j.sharp)) || 0;
    side.far = lastEdge(
      pic,
      use.map((k) => {
        const p = side.at(k) / 4;
        return [p % w, Math.floor(p / w), Math.sign(side.out) * (Math.abs(side.out) === 4 ? 1 : 0), Math.sign(side.out) * (Math.abs(side.out) === 4 ? 0 : 1)];
      }),
    );
    side.outside = side.far?.outside;
  }
  // The middle of its colours: one pixel of a JPG alone can be off.
  const spots = [];
  for (let y = a.y0; y < a.y1; y += 1 + (H >> 6)) for (let x = a.x0; x < a.x1; x += 1 + (W >> 6)) if (label[y * w + x] === a.id) spots.push((y * w + x) * 4);
  if (!spots.length) return null;
  const tone = [0, 1, 2].map((c) => median(spots.map((i) => d[i + c])));
  const color = hex(...tone);
  const glass = sides.some(({ far }) => far?.bright || (far?.ring != null && light(far.first, 0) - light(tone, 0) >= 2));
  for (const side of sides.filter((o) => o.far)) {
    const at = (glass ? side.far.ring : null) ?? side.far.at;
    side.rim = at - side.offset > 0.6 ? Math.min(at, side.room) - side.offset : 0;
    side.faint = side.clear < 0.7 && side.far.size >= 6; // light glass on a light ground: its ring is hardly lighter, the line around it is clear
  }
  if (sides.some((side) => side.clear < 0.7 && !side.faint)) return null; // fades into its surroundings: a gradient, not a box
  const box = { x0: a.x0 + l - sides[0].offset, y0: a.y0 + t - sides[1].offset, x1: a.x0 + r + 1 + sides[2].offset, y1: a.y0 + b + 1 + sides[3].offset };
  // Every point of a round corner names its radius: with u and v from the two sides, r = u + v + √(2uv).
  const half = Math.min(box.x1 - box.x0, box.y1 - box.y0) / 2;
  const cut = [];
  const corners = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ].map(([farX, farY], n) => {
    const radii = [];
    const point = (u, v) => {
      const less = Math.min(u, v);
      const more = Math.max(u, v);
      if (more <= half + 1 && less >= 0.6 && less >= more * 0.3) radii.push(u + v + Math.sqrt(2 * u * v));
    };
    for (let k = 0; k <= half; k++) {
      const y = farY ? b - k : t + k;
      const x = farX ? r - k : l + k;
      const row = (farX ? right : left)[y];
      const col = (farY ? bottom : top)[x];
      if (row >= 0) {
        const more = Math.min(1.5, jumpFrom(pic, at(row, y), farX ? 4 : -4, farX ? w - 1 - a.x0 - row : a.x0 + row)?.at ?? 0);
        const u = farX ? box.x1 - (a.x0 + row + 1 + more) : a.x0 + row - more - box.x0;
        if (k + 0.5 >= u) point(u, k + 0.5);
      }
      if (col >= 0) {
        const more = Math.min(1.5, jumpFrom(pic, at(x, col), farY ? 4 * w : -4 * w, farY ? h - 1 - a.y0 - col : a.y0 + col)?.at ?? 0);
        const v = farY ? box.y1 - (a.y0 + col + 1 + more) : a.y0 + col - more - box.y0;
        if (k + 0.5 > v) point(k + 0.5, v);
      }
    }
    // A round corner leaves both sides at the same distance. When something cuts through it, one side is no side of the box.
    const leaves = (list, end, from, step) => {
      let k = 0;
      while (k < half && !(list[from + step * k] >= 0 && Math.abs(list[from + step * k] - end) <= Math.max(1, 0.5 * s))) k++;
      return k;
    };
    const [flat, steep] = [leaves(farY ? bottom : top, farY ? b : t, farX ? r : l, farX ? -1 : 1), leaves(farX ? right : left, farX ? r : l, farY ? b : t, farY ? -1 : 1)];
    cut[n] = Math.max(flat, steep) < 7 * s ? null : flat < 0.6 * steep ? 'flat' : steep < 0.6 * flat ? 'steep' : null;
    if (radii.length < 2) return 0;
    return quantile(radii, 0.8) - quantile(radii, 0.2) <= Math.max(2.5, median(radii) * 0.25) ? Math.min(median(radii), half) : NaN;
  });
  // A false side cuts both of its corners, and they seem smaller than the two others.
  const both = (n) => corners[n % 4] + corners[(n + 1) % 4];
  if (cut.some((v, n) => v === (n % 2 ? 'steep' : 'flat') && cut[(n + 1) % 4] === v && both(n) < 0.8 * both(n + 2))) return null;
  // How much of the outline lies where a box with these corners has it.
  const radius = corners.map((c) => c || 0);
  const slack = Math.max(1.3, 0.4 * s) + 0.05 * Math.max(...radius);
  let good = 0;
  let all = 0;
  const inset = (c, k) => (k >= c ? 0 : c - Math.sqrt(Math.max(0, c * c - (c - k) ** 2)));
  const count = (off) => {
    all++;
    if (Math.abs(off) <= slack) good++;
  };
  for (let y = t; y <= b; y++) {
    const up = y - t < (b - t) / 2;
    const k = (up ? y - t : b - y) + 0.5;
    count(left[y] < 0 ? Infinity : a.x0 + left[y] - box.x0 - inset(radius[up ? 0 : 3], k));
    count(right[y] < 0 ? Infinity : box.x1 - a.x0 - right[y] - 1 - inset(radius[up ? 1 : 2], k));
  }
  for (let x = l; x <= r; x++) {
    const near0 = x - l < (r - l) / 2;
    const k = (near0 ? x - l : r - x) + 0.5;
    count(top[x] < 0 ? Infinity : a.y0 + top[x] - box.y0 - inset(radius[near0 ? 0 : 1], k));
    count(bottom[x] < 0 ? Infinity : box.y1 - a.y0 - bottom[x] - 1 - inset(radius[near0 ? 3 : 2], k));
  }
  if (good / all < 0.85) return null;
  const alike = (one, two, by) => jump([...one, ...two], 0, 3) <= by;
  // A rim (a border, the bright ring of glass) belongs to the box when it runs all round, when the same colour lies behind it on
  // all sides (a thumb in its track has the track on one side), or when it makes a round button round. A gap to an equal box is no rim.
  const free = sides.filter((side) => side.free);
  const twins = free.filter((side) => side.outside && alike(side.outside, channels(color), 3));
  if (twins.length < free.length) for (const side of twins) side.rim = 0;
  const [wide, high] = [box.x1 - box.x0, box.y1 - box.y0];
  const [moreX, moreY] = [sides[0].rim + sides[2].rim, sides[1].rim + sides[3].rim];
  const bare = { ...box };
  let rim = 0;
  const button = Math.min(...radius) >= Math.min(wide, high) * 0.4 && Math.abs(wide - high) < 6 * s;
  const round = button ? Math.abs(wide - high) - Math.abs(wide + moreX - high - moreY) : 0; // by how many px the rims make it rounder
  const rims = free.filter((side) => side.rim).length;
  // The same ground on all sides, with some room: a shadow is darker below than above.
  const ground = free.every((side) => side.outside && free.every((o) => o.outside && alike(side.outside, o.outside, 12)));
  if (free.length >= 3 && rims && (round > 0.5 || rims === free.length || (ground && round > -Math.max(1.2, 0.4 * s)))) {
    rim = free.reduce((sum, side) => sum + side.rim, 0) / free.length;
    box.x0 -= sides[0].rim;
    box.y0 -= sides[1].rim;
    box.x1 += sides[2].rim;
    box.y1 += sides[3].rim;
  } else if (sides.some((side) => side.faint)) return null;
  return { ...box, corners: corners.map((c) => (c ? c + rim : c)), rim, bare, fit: good / all, sharp: Math.min(1, ...free.map((side) => side.sharp)), color };
}

/**
 * Everything flat that has the outline of a box, the largest first, in points. Looks by small steps from pixel to pixel, by the
 * common colours, and in a JPG once more by rough colours.
 */
function findBoxes(pic, colors) {
  const { d, w, h, s } = pic;
  const all = [];
  const ways = [
    areasOf(pic, (p, q) => {
      const i = p * 4;
      const j = q * 4;
      const r = d[i] - d[j];
      const g = d[i + 1] - d[j + 1];
      const b = d[i + 2] - d[j + 2];
      return r < 2 && r > -2 && g < 2 && g > -2 && b < 2 && b > -2;
    }),
    areasOf(pic, (p, q) => colors.of[p] !== 0 && colors.of[p] === colors.of[q]),
  ];
  if (pic.soft) {
    // a JPG ripples beside a strong edge
    const rough = palette(pic, 20);
    ways.push(areasOf(pic, (p, q) => rough.of[p] !== 0 && rough.of[p] === rough.of[q]));
  }
  for (const [way, { label, list }] of ways.entries())
    for (const a of list) {
      const W = (a.x1 - a.x0) / s;
      const H = (a.y1 - a.y0) / s;
      const knob = W > 14 && W < 18 && near(W, H, 1); // of a switch on Android that is off
      if (Math.min(W, H) < 10 || (Math.max(W, H) < 20 && !knob) || a.n < 0.08 * W * H * s * s) continue;
      const box = boxOf(pic, label, a);
      if (!box) continue;
      box.rough = way === 2;
      // A letter such as o, C or e has the outline of a box too, but a hole in it.
      const whole = W * H - box.corners.reduce((sum, c) => sum + 0.215 * ((c || 0) / s) ** 2, 0);
      if (Math.max(W, H) >= 48 || a.n / s ** 2 >= whole * 0.72) all.push(box);
    }
  // Both ways find the same box, and the inside of a border is not a box of its own.
  const same = (a, b) => {
    const gaps = [a.x0 - b.x0, a.y0 - b.y0, b.x1 - a.x1, b.y1 - a.y1].map((g) => g / s).sort((m, n) => m - n);
    const area = (o) => (o.x1 - o.x0) * (o.y1 - o.y0);
    const both = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
    if (gaps[0] > -2.5 && gaps[3] < 3 && both > 0.85 * (area(a) + area(b) - both)) return true;
    if (gaps[0] < -0.9) return false;
    if (gaps[3] < 3 && gaps[3] - gaps[0] < 2) return true;
    return gaps[2] < 0.9 && jump([...channels(a.color), ...channels(b.color)], 0, 3) <= 5; // cut short by a line on one side
  };
  all.sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0) || b.fit - a.fit);
  const kept = [];
  const sound = (o) => o.fit - (o.corners.some(Number.isNaN) ? 0.1 : 0);
  for (const box of all) {
    const twin = kept.findIndex((k) => same(box, k));
    const old = kept[twin];
    if (!old) kept.push(box);
    else if (Math.abs(box.y1 - box.y0 - old.y1 + old.y0) < 4 * s && Math.abs(box.x1 - box.x0 - old.x1 + old.x0) < 4 * s && sound(box) > sound(old) - 0.05)
      if ((old.rough && !box.rough) || (box.sharp >= 0.5 && old.sharp < 0.4)) kept[twin] = box; // the larger one ends in a ripple or in the shadow
  }
  const halo = (a) => a.rough && all.some((b) => !b.rough && b.color === a.color && b.x0 > a.x0 && b.y0 > a.y0 && b.x1 < a.x1 && b.y1 < a.y1 && b.x1 - b.x0 > (a.x1 - a.x0) * 0.75); // the shadow around a box
  for (let n = kept.length - 1; n >= 0; n--) if (halo(kept[n])) kept.splice(n, 1);
  // Two neighbours cannot both own the line between them: it is a gap between tiles or a line between rows, and no rim.
  const over = (a, b, [from, to]) => Math.min(a[to], b[to]) - Math.max(a[from], b[from]);
  const [X, Y] = [
    ['x0', 'x1'],
    ['y0', 'y1'],
  ];
  const share = (a, b, thin, long) =>
    over(a, b, thin) > 0.4 * a.rim && over(a, b, thin) < 1.6 * a.rim && over(a, b, long) > 0.5 * Math.min(a[long[1]] - a[long[0]], b[long[1]] - b[long[0]]);
  const tiles = kept.filter((a) => a.rim && kept.some((b) => b !== a && b.rim && (share(a, b, X, Y) || share(a, b, Y, X))));
  for (const a of tiles)
    Object.assign(a, { rimmed: { x0: a.x0, y0: a.y0, x1: a.x1, y1: a.y1 } }, a.bare, { corners: a.corners.map((c) => (c ? Math.max(0, c - a.rim) : c)), rim: 0 });
  const beside = (a) =>
    kept.some((b) => b !== a && Math.abs(b.y0 - a.y0) < 0.8 * s && Math.abs(b.y1 - a.y1) < 0.8 * s && Math.min(Math.abs(b.x0 - a.x1), Math.abs(a.x0 - b.x1)) < 1.4 * s);
  // A line from side to side, or a picture in the upper half of a card, cuts a box in two: put the parts together again.
  const flat = (box, a, b) => (box.corners[a] || 0) < 2 * s && (box.corners[b] || 0) < 2 * s;
  for (let n = 0; n < kept.length; n++) {
    const a = kept[n];
    const m = kept.findIndex(
      (b) =>
        b !== a &&
        Math.abs(b.x0 - a.x0) < 0.8 * s &&
        Math.abs(b.x1 - a.x1) < 0.8 * s &&
        b.y0 - a.y1 > -0.8 * s &&
        b.y0 - a.y1 < 1.4 * s &&
        flat(a, 2, 3) &&
        flat(b, 0, 1) &&
        (a.x0 > s || a.x1 < w - s) &&
        !(beside(a) && beside(b)), // tiles of a mosaic
    );
    if (m < 0) continue;
    const b = kept[m];
    const bare = { x0: a.x0, x1: a.x1, y0: a.y0, y1: b.y1 };
    const { x0, x1 } = a.rimmed ?? b.rimmed ?? bare;
    const rimmed = (a.rimmed || b.rimmed) && { x0, x1, y0: (a.rimmed ?? a).y0, y1: (b.rimmed ?? b).y1 };
    kept[n] = { ...(a.y1 - a.y0 > b.y1 - b.y0 ? a : b), ...bare, corners: [a.corners[0], a.corners[1], b.corners[2], b.corners[3]], rimmed, joined: true };
    kept.splice(m, 1);
    n = -1;
  }
  // What ends less than a point before the edge of the picture ends with it: the last row is a line or a ring of light.
  const snap = (v, end) => (v < s ? 0 : end - v < s ? end : v);
  return kept.map((one) => {
    const { bare, rim, color, ...o } = one.joined && one.rimmed ? { ...one, ...one.rimmed, bare: one, rim: one.x0 - one.rimmed.x0 } : one; // a table with a line around it
    const corners = one.corners.map((c) => (c ? c + rim - one.rim : c));
    const [x0, y0, x1, y1] = [snap(o.x0, w), snap(o.y0, h), snap(o.x1, w), snap(o.y1, h)];
    const round = corners.map((c) => c / s);
    const clear = round.filter((c) => !Number.isNaN(c));
    const width = (x1 - x0) / s;
    const height = (y1 - y0) / s;
    const even = clear.length === 4 && Math.max(...clear) - Math.min(...clear) <= Math.max(1.5, Math.max(...clear) * 0.12);
    const corner = even ? median(clear) : null;
    const full = corner !== null && corner >= Math.min(width, height) * 0.46;
    return {
      x: x0 / s,
      y: y0 / s,
      width,
      height,
      right: (w - x1) / s,
      bottom: (h - y1) / s,
      corner: corner !== null && corner < 1 ? 0 : corner,
      corners: round.map((c) => (Number.isNaN(c) ? null : c < 1 ? 0 : c)),
      shape: full ? (near(width, height, Math.max(1.5, 3.6 / s)) ? 'circle' : 'capsule') : 'box',
      color,
      bare: rim
        ? {
            x: bare.x0 / s,
            y: bare.y0 / s,
            right: (w - bare.x1) / s,
            bottom: (h - bare.y1) / s,
            width: (bare.x1 - bare.x0) / s,
            height: (bare.y1 - bare.y0) / s,
            corner: corner && corner - rim / s,
          }
        : null,
    };
  });
}

// ------------------------------------------------------------------------------------------------ measuring: edges, lines, contents

/**
 * Straight changes of colour over the whole width between two heights (px). `side` says where the bar would be. A photo jumps
 * everywhere, a bar only where its symbols stand: that side has to be calm.
 */
function edgesAcross(pic, from, to, side) {
  const { d, w, h, s } = pic;
  const xs = [];
  for (let x = 0; x < w; x += Math.max(1, Math.round(w / 700))) xs.push(x);
  const outer = xs.map((x) => x < 6 * s || x >= w - 6 * s);
  const outerCount = outer.filter(Boolean).length;
  const rows = new Map();
  const row = (y) => {
    // which columns change between the rows y - 1 and y
    if (y < 1 || y >= h) return null;
    if (!rows.has(y)) {
      const hit = new Uint8Array(xs.length);
      let sum = 0;
      let signed = 0;
      let n = 0;
      for (let k = 0; k < xs.length; k++) {
        const i = (y * w + xs[k]) * 4;
        const size = jump(d, i, i - 4 * w);
        if (size >= 3) {
          hit[k] = 1;
          n++;
        }
        sum += Math.min(size, 60);
        signed += Math.max(-60, Math.min(60, light(d, i) - light(d, i - 4 * w)));
      }
      rows.set(y, { y, hit, share: n / xs.length, mean: sum / xs.length, up: Math.sign(signed) });
    }
    return rows.get(y);
  };
  const found = [];
  for (let y = Math.max(1, Math.floor(from)); y <= Math.min(h - 1, Math.ceil(to)); y++) {
    if (row(y).share < 0.5) continue;
    const three = [row(y - 1), row(y), row(y + 1)].filter(Boolean);
    const miss = [];
    let outside = 0; // a soft edge spreads over neighbouring rows
    xs.forEach((_, k) => {
      if (three.some((o) => o.hit[k])) outside += outer[k] ? 1 : 0;
      else miss.push(k);
    });
    const gap = miss.length ? miss.at(-1) - miss[0] + 1 : 0;
    const whole = miss.length <= xs.length * 0.06;
    // A round button that stands on the bar's edge interrupts it once.
    if (outside >= outerCount * 0.9 && (whole || (miss.length <= xs.length * 0.25 && miss.length >= gap * 0.85)))
      found.push({ ...row(y), gap: whole ? 0 : (gap * (xs[1] - xs[0])) / s });
  }
  const groups = []; // edges up to 4.5 points apart are the two sides of one line
  for (const e of found) {
    const last = groups.at(-1);
    if (last && e.y - last.at(-1).y <= Math.max(3, Math.round(4.5 * s))) last.push(e);
    else groups.push([e]);
  }
  const step = (y) => row(y)?.share ?? 1;
  return groups
    .map((g) => {
      // A line is two edges: the colour goes one way and back. The runs of equal direction are its two sides.
      const all = [];
      for (const e of g) {
        const last = all.at(-1);
        if (last && last[0].up === e.up && e.y - last.at(-1).y <= 1) last.push(e);
        else all.push([e]);
      }
      const weight = (run) => run.reduce((sum, e) => sum + e.mean, 0);
      const runs = all.filter((run) => weight(run) >= Math.max(...all.map(weight)) * 0.25);
      const middle = (run) => {
        // the strongest step of the run: a shadow goes on for some rows and must not move the edge
        const most = Math.max(...run.map((e) => e.mean));
        const strong = run.filter((e) => e.mean >= most * 0.4);
        return strong.reduce((sum, e) => sum + e.y * e.mean, 0) / weight(strong);
      };
      const [y0, y1] = [g[0].y, g.at(-1).y];
      const q = Math.max(1, Math.round(0.5 * s));
      let differ = 0;
      for (const x of xs) if (jump(d, (Math.max(0, y0 - 1 - q) * w + x) * 4, (Math.min(h - 1, y1 + q) * w + x) * 4) >= 3) differ++;
      const calm = median(Array.from({ length: Math.max(3, Math.round(2 * s)) }, (_, k) => step(side === 'below' ? y1 + 3 + k : y0 - 3 - k)));
      // A shadow gets darker towards the edge over some points, on the side of the page.
      const away = side === 'below' ? -1 : 1;
      const base = side === 'below' ? y0 - 1 : y1;
      let falling = 0;
      for (const x of xs) {
        const [a, b, c] = [1, 3.5, 9].map((k) => {
          const y = Math.round(base + away * k * s * 0.7);
          return y < 0 || y >= h ? NaN : light(d, (y * w + x) * 4);
        });
        if (b - a >= 1 && c - b >= 0 && c - a >= (pic.soft ? 7 : 4)) falling++;
      }
      const ends = [middle(runs[0]), middle(runs.at(-1))];
      const thin = ends[1] - ends[0] <= 6 * s;
      const [first, last] = thin ? ends : side === 'below' ? [ends[1], ends[1]] : [ends[0], ends[0]]; // the grain of a photo beside the edge is no line
      const tone = (y) => [0, 1, 2].map((c) => median(xs.map((x) => d[(Math.min(h - 1, Math.max(0, y)) * w + x) * 4 + c])));
      return {
        y: first / s,
        end: last / s,
        line: runs.length > 1 && thin ? { thick: (last - first) / s, color: colorAt(pic, xs[3], Math.floor((first + last) / 2)) } : null,
        above: tone(y0 - 1 - q),
        below: tone(y1 + q),
        colorChange: differ >= xs.length * 0.5,
        shadow: falling >= xs.length * 0.6,
        gap: Math.max(...g.map((e) => e.gap)),
        calm,
      };
    })
    .filter((e) => e.calm <= 0.35);
}

/** Thin straight lines, darker or lighter than what lies above and below them. */
function thinLines(pic) {
  const { d, w, h, s } = pic;
  const most = Math.max(2, Math.round(1.2 * s));
  const least = 24 * s;
  const found = [];
  const L = new Uint8Array(w * h);
  for (let p = 0, i = 0; p < L.length; p++, i += 4) L[p] = Math.round(light(d, i));
  for (let y = 1; y < h - most; y++)
    for (let n = 1; n <= most; n++) {
      let start = -1;
      let gap = 0;
      let sign = 0;
      const end = (x) => {
        if (start >= 0 && x - gap - start >= least) found.push({ x0: start, x1: x - gap, y, n, sign });
        start = -1;
        gap = 0;
      };
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        const above = L[p - w] - L[p];
        const below = L[p + n * w] - L[p + (n - 1) * w];
        const now = above >= 4 && below >= 4 ? 1 : above <= -4 && below <= -4 ? -1 : 0;
        if (now && (start < 0 || now === sign)) {
          if (start < 0) {
            start = x;
            sign = now;
          }
          gap = 0;
        } else if (start >= 0 && ++gap > 2) end(x + 1);
      }
      end(w);
    }
  // A soft line is seen several times: keep the longest of those that lie on each other.
  found.sort((a, b) => b.x1 - b.x0 - (a.x1 - a.x0) || a.n - b.n);
  const kept = [];
  for (const line of found) if (!kept.some((k) => Math.abs(k.y + k.n / 2 - line.y - line.n / 2) <= most + 0.5 && line.x0 < k.x1 && line.x1 > k.x0)) kept.push(line);
  return kept
    .map((k) => ({
      x: k.x0 / s,
      end: k.x1 / s,
      width: (k.x1 - k.x0) / s,
      y: (k.y + k.n / 2) / s,
      thick: k.n / s,
      strength: Math.abs(L[(k.y - 1) * w + ((k.x0 + k.x1) >> 1)] - L[(k.y + ((k.n - 1) >> 1)) * w + ((k.x0 + k.x1) >> 1)]),
      color: colorAt(pic, (k.x0 + k.x1) >> 1, k.y + ((k.n - 1) >> 1)),
    }))
    .sort((a, b) => a.y - b.y);
}

/**
 * Groups of symbols or words side by side in a strip (points) with round ends, and the colour of the ground as .ground.
 * Null when the ground of the strip is not even.
 */
function contents(pic, x, y, width, height, corner = 0) {
  const { d, w, h, s } = pic;
  const [x0, y0] = [x, y].map((v) => Math.max(0, Math.round(v * s)));
  const [x1, y1] = [Math.min(w, Math.round((x + width) * s)), Math.min(h, Math.round((y + height) * s))];
  const count = new Map();
  let all = 0;
  for (let b = y0; b < y1; b += 2)
    for (let a = x0; a < x1; a += 2) {
      const i = (b * w + a) * 4;
      const c = ((d[i] >> 2) << 12) | ((d[i + 1] >> 2) << 6) | (d[i + 2] >> 2);
      count.set(c, (count.get(c) ?? 0) + 1);
      all++;
    }
  const [c, n] = [...count].reduce((best, e) => (e[1] > best[1] ? e : best), [0, 0]);
  if (!all || n < all * 0.3) return null;
  const ground = [(c >> 12) * 4 + 2, ((c >> 6) & 63) * 4 + 2, (c & 63) * 4 + 2];
  const groups = [];
  const round = (a) => {
    const k = Math.min(a - x0, x1 - 1 - a) / s;
    return Math.round(k >= corner ? 0 : (corner - Math.sqrt(corner ** 2 - (corner - k) ** 2)) * s);
  };
  for (let a = x0; a < x1; a++) {
    const less = round(a);
    let ink = 0;
    for (let b = y0 + less; b < y1 - less; b++) {
      const i = (b * w + a) * 4;
      if (Math.max(Math.abs(d[i] - ground[0]), Math.abs(d[i + 1] - ground[1]), Math.abs(d[i + 2] - ground[2])) > 40) ink++;
    }
    if (ink < Math.max(1, 0.5 * s)) continue;
    const last = groups.at(-1);
    if (last && a - last.x1 < 7 * s) last.x1 = a + 1;
    else groups.push({ x0: a, x1: a + 1 });
  }
  return Object.assign(
    groups.filter((g) => g.x1 - g.x0 >= 3 * s).map((g) => ({ x: g.x0 / s, end: g.x1 / s, middle: (g.x0 + g.x1) / 2 / s })),
    { ground },
  );
}

/** How many groups stand at equal distances from middle to middle: the items of a bar. 0 when they do not, or are fewer than three. */
function evenly(groups) {
  if (!groups) return 0;
  const list = [...groups];
  const slim = (g) => g && g.end - g.x < 11;
  if (slim(list[0])) list.shift();
  if (slim(list.at(-1))) list.pop(); // the line at a round end of glass is no symbol
  if (list.length < 3 || list.length > 7) return 0;
  const gaps = list.slice(1).map((g, i) => g.middle - list[i].middle);
  const wide = list.map((g) => g.end - g.x);
  return Math.min(...gaps) >= 36 && Math.max(...gaps) <= Math.min(...gaps) * 1.3 && Math.max(...wide) <= Math.min(...wide) * 4 ? list.length : 0;
}

/**
 * Tools to find glass over a picture, where no colour is flat, by its outline: along the right outline the colour jumps
 * everywhere, a little inside and outside of it much less. A point is [x, y, direction outwards x, y], all in px.
 */
function outlineTools({ d, w, h, s }) {
  const at = (x, y) => (Math.min(h - 1, Math.max(0, Math.floor(y))) * w + Math.min(w - 1, Math.max(0, Math.floor(x)))) * 4;
  const rate = (points, shift) => {
    let sum = 0;
    let hit = 0;
    for (const [x, y, nx, ny] of points) {
      const size = Math.min(40, jump(d, at(x + nx * (shift + 1.1), y + ny * (shift + 1.1)), at(x + nx * (shift - 1.1), y + ny * (shift - 1.1))));
      sum += size;
      if (size >= 4) hit++;
    }
    return { mean: sum / points.length, hit: hit / points.length };
  };
  const around = [-4, -3, -2, 2, 3, 4].map((k) => k * Math.max(1, 0.6 * s));
  return {
    /** The longest piece of the outline without a jump, in points: two shapes side by side have a gap between them. */
    gap(points) {
      let most = 0;
      let now = 0;
      for (const p of points) {
        now = rate([p], 0).hit ? 0 : now + 1;
        most = Math.max(most, now);
      }
      return (most * Math.max(1, s)) / s;
    },
    seen: (points) => rate(points, 0).hit,
    judge(points, least, shift = 0) {
      const on = rate(points, shift);
      return on.hit < least || on.mean < 3 ? 0 : (on.mean / Math.max(1.5, median(around.map((k) => rate(points, shift + k).mean)))) * on.hit;
    },
    flat(y, a, b, up) {
      const points = [];
      for (let x = a; x < b; x += Math.max(1, s)) points.push([x, y, 0, up]);
      return points;
    },
    round(x, y0, y1, side) {
      // a half circle that ends at x
      const r = (y1 - y0) / 2;
      const points = [];
      for (let k = -9.5; k < 10; k++) {
        const turn = (k / 10) * (Math.PI / 2);
        points.push([x - side * r + side * r * Math.cos(turn), y0 + r + r * Math.sin(turn), side * Math.cos(turn), Math.sin(turn)]);
      }
      return points;
    },
  };
}

/** The box of a glass shape. Its four sides are moved to the last edge that their part of the outline has. */
function glassBox(pic, x0, x1, y0, y1, sides) {
  const { w, h, s } = pic;
  const back = -Math.round(1.5 * s) - 1;
  const more = sides.map((points) => {
    const far = lastEdge(
      pic,
      points.map(([x, y, nx, ny]) => [x - nx / 2, y - ny / 2, nx, ny]),
      back,
    );
    return (far?.bright ? far.ring : far?.at) ?? 0;
  });
  const box = { x: (x0 - more[0]) / s, y: (y0 - more[1]) / s, right: (w - x1 - more[2]) / s, bottom: (h - y1 - more[3]) / s };
  const width = w / s - box.x - box.right;
  const height = h / s - box.y - box.bottom;
  return { ...box, width, height, corner: height / 2, corners: Array(4).fill(height / 2), shape: near(width, height, 2) ? 'circle' : 'capsule', color: null, groups: null };
}

/** A floating capsule below the height `from` (px): two flat edges and two round ends that fit together. */
function glassBar(pic, from) {
  const { w, h, s } = pic;
  const { judge, seen, flat, round, gap } = outlineTools(pic);
  const rows = [];
  for (let y = Math.max(3, Math.round(from)); y < h - 3; y += 0.5) rows.push({ y, score: judge(flat(y, w * 0.28, w * 0.62, 1), 0.55) });
  const peaks = rows
    .filter((r, i) => r.score >= 1.5 && rows.slice(Math.max(0, i - 3), i + 4).every((o) => o.score <= r.score))
    .sort((a, b) => b.score - a.score)
    .slice(0, 14);
  let best = null;
  // Both quarters of a round end must be there: the last row of a group has only the lower ones.
  const whole = (points) => Math.min(seen(points.slice(1, 7)), seen(points.slice(-7, -1))) >= 0.5;
  for (const { y: y0 } of peaks)
    for (const { y: y1 } of peaks) {
      const r = (y1 - y0) / 2;
      if (r < 20 * s || r > 48 * s) continue;
      if (h - y1 > 44 * s) continue; // a bar stands near the edge
      const ends = [
        [-1, 3 * s, w * 0.36],
        [1, w * 0.5, w - 3 * s],
      ].map(([side, a, b]) => {
        const all = [];
        for (let x = a; x < b; x += Math.max(0.5, s / 4)) {
          const end = round(x, y0, y1, side);
          const score = judge(end, 0.7);
          if (score >= 2.5 && whole(end)) all.push({ x, score });
        }
        return all.filter((o) => !all.some((p) => p.score > o.score && Math.abs(p.x - o.x) < 6 * s));
      });
      for (const l of ends[0])
        for (const e of ends[1]) {
          const top = flat(y0, l.x + r, e.x - r, -1);
          const bottom = flat(y1, l.x + r, e.x - r, 1);
          const score = Math.min(l.score, e.score, judge(top, 0.72), judge(bottom, 0.72));
          if (score >= 2.5 && (!best || score > best.score) && Math.max(gap(top), gap(bottom)) <= 24) best = { x0: l.x, x1: e.x, y0, y1, r, score };
        }
    }
  if (!best) return null;
  const { x0, x1, y0, y1, r } = best;
  return glassBox(pic, x0, x1, y0, y1, [round(x0, y0, y1, -1), flat(y0, x0 + r, x1 - r, -1), round(x1, y0, y1, 1), flat(y1, x0 + r, x1 - r, 1)]);
}

/** Round buttons of glass beside a floating bar, as high as the bar: the search button of iOS 26, or buttons of the app. */
function glassCircles(pic, bar) {
  const { w, s } = pic;
  const { judge, round } = outlineTools(pic);
  return [-1, 1].flatMap((side) => {
    let best = null;
    for (let size = bar.height - 2.5; size <= bar.height + 1.5; size += 0.5)
      for (let gap = 3; gap < 24; gap += 0.25) {
        const x = side > 0 ? bar.x + bar.width + gap : bar.x - gap - size;
        const [x0, x1] = [x * s, (x + size) * s];
        const y0 = (bar.y + (bar.height - size) / 2) * s;
        const y1 = y0 + size * s;
        if (x0 < 2 * s || x1 > w - 2 * s) break;
        const score = Math.min(judge(round(x0, y0, y1, -1), 0.75), judge(round(x1, y0, y1, 1), 0.75));
        if (score >= 3 && (!best || score > best.score)) best = { x0, x1, y0, y1, score };
      }
    if (!best) return [];
    const { x0, x1, y0, y1 } = best;
    const ring = [...round(x0, y0, y1, -1), ...round(x1, y0, y1, 1)];
    return [glassBox(pic, x0, x1, y0, y1, [ring, ring, ring, ring])];
  });
}

/** A small pill in the middle between two heights (points): the bar of the system at the lower edge, or the grabber of a sheet. */
function pillIn(pic, from, to, least, most) {
  const { d, w, h, s } = pic;
  const cx = w >> 1;
  const runs = [];
  const step = from < to ? 1 : -1;
  for (let y = Math.round(from * s); (to * s - y) * step > 0 && y >= 0 && y < h; y += step) {
    const i = (y * w + cx) * 4;
    let [l, r] = [cx, cx];
    while (l > 0 && jump(d, (y * w + l - 1) * 4, i) <= 10) l--;
    while (r < w - 1 && jump(d, (y * w + r + 1) * 4, i) <= 10) r++;
    const long = (r - l + 1) / s;
    if (long > least && long < most && Math.abs(l + r + 1 - w) <= 3 * s) runs.push({ y, long, ink: jump(d, (y * w + Math.max(0, l - Math.round(3 * s))) * 4, i) });
    else if (runs.length) break;
  }
  if (!runs.length) return null;
  // The first and the last row are covered in part only: every row counts as much as it differs from the ground.
  const full = Math.max(...runs.map((r) => r.ink)) || 1;
  const rows = runs.map((r) => ({ ...r, share: r.ink / full })).sort((a, b) => a.y - b.y);
  const sum = (list) => list.reduce((all, r) => all + r.share, 0);
  const from0 = rows.findIndex((r) => r.share > 0.9);
  const tall = sum(rows) / s;
  return tall >= 2.4 && tall <= 7 ? { width: Math.max(...rows.map((r) => r.long)), height: tall, bottom: (h - rows[from0].y - sum(rows.slice(from0))) / s } : null;
}

/** The most common left and right end of what is written or drawn between two heights (points), when lines share one. */
function textEdges(pic, y0, y1, page) {
  const { d, w, s } = pic;
  const [r, g, b] = channels(page);
  const blocks = [];
  let now = null;
  for (let y = Math.round(y0 * s); y < Math.min(pic.h, Math.round(y1 * s)); y++) {
    let l = -1;
    let e = -1;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (Math.max(Math.abs(d[i] - r), Math.abs(d[i + 1] - g), Math.abs(d[i + 2] - b)) > 60) {
        if (l < 0) l = x;
        e = x;
      }
    }
    if (l < 0) {
      if (now && y - now.y > 1.5 * s) {
        blocks.push(now);
        now = null;
      }
      continue;
    }
    now ??= { l: w, e: 0, from: y };
    now.l = Math.min(now.l, l);
    now.e = Math.max(now.e, e);
    now.y = y;
  }
  if (now) blocks.push(now);
  const usable = blocks.filter((o) => o.y - o.from >= 3 * s);
  const common = (list) => {
    const best = list.map((v) => list.filter((o) => Math.abs(o - v) <= 1.6)).sort((m, n) => n.length - m.length)[0];
    return best && best.length >= Math.max(3, list.length * 0.45) ? median(best) : null;
  };
  return { left: common(usable.map((o) => o.l / s)), right: common(usable.map((o) => (w - 1 - o.e) / s)), blocks: usable.length };
}

// ------------------------------------------------------------------------------------------------ measuring: what stands where

const inside = (a, b, by = 1) => a.x >= b.x - by && a.y >= b.y - by && a.x + a.width <= b.x + b.width + by && a.y + a.height <= b.y + b.height + by && a !== b;

/** One of several boxes that stand side by side with hardly a gap: a tile of a mosaic. */
const isTile = (boxes) => (b) => boxes.some((o) => o !== b && near(o.y, b.y, 1.3) && near(Math.max(o.x - b.x - b.width, b.x - o.x - o.width), 2, 2.4));
/** Where several tiles side by side begin, or end on the page, stands the edge of a grid and not that of a bar. One row alone can be a bar with a box for each tab. */
const atTiles = (boxes, W, page) => {
  const wide = (row) => row.length > 1 && row.reduce((sum, b) => sum + b.width, 0) > W * 0.6;
  const onPage = (e) => !e.line && !e.shadow && jump([...e.below, ...channels(page)], 0, 3) <= 3;
  return (e) => {
    const above = wide(boxes.filter((b) => near(b.y + b.height, e.y, 1.3)));
    return (above && onPage(e)) || (wide(boxes.filter((b) => near(b.y, e.end, 1.3))) && (above || !evenly(e.groups)));
  };
};

/** The band at the lower edge: attached, floating, only symbols, nothing, or not measurable. */
function bottomOf(pic, screen, boxes, lines, page, handle) {
  const { h, s } = pic;
  const W = pic.w / s;
  const H = h / s;
  const zone = Math.min(170, H * 0.45);
  const safe = screen.safe.bottom ?? 0;
  const pill = (bar) => {
    const b = boxes.find((o) => inside(o, bar) && o.height >= 22 && o.height < bar.height - 2 && o.width >= 34 && o.width < bar.width * 0.5 && o.shape !== 'box');
    return b?.bare && b.y - bar.y < 3 ? { ...b, ...b.bare } : b; // the ring of the bar lies so near that it was taken for a rim of the pill
  };
  const keyboard = keyboardOf(boxes, W, H);
  if (keyboard) return keyboard;

  // Edges over the full width with another colour, a shadow or a row of symbols below them. A line alone can belong to a list.
  const [isTiles, tile] = [atTiles(boxes, W, page), isTile(boxes)];
  const edges = edgesAcross(pic, h - zone * s, h - 3 * s, 'below')
    .map((e) => ({ ...e, height: H - e.y }))
    .filter((e) => e.height >= 28)
    .map((e, i, all) => {
      const next = all[i + 1]?.y ?? H - safe;
      return { ...e, groups: contents(pic, 0, e.end + 1, W, Math.min((next > e.end + 24 ? next : H) - e.end - 2, 62)) };
    })
    .filter((e) => !isTiles(e));
  // Android with three buttons: the lowest 48 belong to the system, and the app ends above them.
  const keys = screen.platform === 'android' && !handle && near(edges.at(-1)?.height ?? 0, 48, 1) && evenly(edges.at(-1).groups) === 3 ? edges.pop() : null;
  const under = keys?.height ?? 0;
  const system = keys && { system: under };

  // Floating boxes: free on three sides, and not the last of several equal ones (a list). Several on one line belong together.
  const free = boxes.filter(
    (b) =>
      b.x >= 4 &&
      b.right >= 4 &&
      b.bottom >= under + 1.5 &&
      b.bottom <= under + 62 &&
      b.height >= 40 &&
      b.height <= 110 &&
      b.y > H - under - (screen.whole ? zone : Math.min(170, H * 0.8)) &&
      !tile(b) &&
      !boxes.some((o) => o.y < b.y - b.height && near(o.x, b.x, 1.5) && near(o.width, b.width, 1.5) && near(o.height, b.height, 1.5)),
  );
  const outer = free
    .filter((b) => !free.some((o) => inside(b, o)))
    .map((b) => ({ ...b, groups: contents(pic, b.x + 3, b.y + 3, b.width - 6, b.height - 6, Math.max(0, (b.corner ?? 0) - 3)) }));
  const main = outer.filter((b) => b.y > H - under - zone || evenly(b.groups)).sort((m, n) => evenly(n.groups) - evenly(m.groups) || n.width - m.width)[0];
  const sure = main && evenly(main.groups) > 0;

  // A strip with the page again below it is a heading or a gap between two parts. Its lower edge can still be the edge of a band.
  const strip = (e, next) => e?.colorChange && next?.colorChange && next.height > 60 && jump([...e.above, ...next.below], 0, 3) <= 3;
  const bands = edges.filter((e, i) => (e.colorChange || e.shadow) && !strip(e, edges[i + 1]) && !(strip(edges[i - 1], e) && e.height > 110));
  const bar = edges.find((e) => evenly(e.groups)) ?? bands.find((e) => !main || main.y > e.y - 2);
  if (bar && !sure) {
    const own = { x: 0, y: bar.y, width: W, height: bar.height, right: 0, bottom: 0 };
    const color = colorAt(pic, Math.round(3 * s), Math.min(h - 1, Math.round((bar.end + 4) * s)));
    return {
      kind: 'attached',
      ...own,
      line: bar.line ?? lineNear(lines, bar.y, W),
      shadow: bar.shadow,
      colorChange: bar.colorChange,
      gap: bar.gap,
      corner: 0,
      color,
      items: evenly(bar.groups),
      groups: bar.groups?.length ?? null,
      selected: pill(own),
      system: keys?.height ?? edges.find((e) => e.y > bar.y + 20 && e.colorChange)?.height ?? null,
    };
  }
  const plate = boxes.find(
    (b) => near(b.x, 0, 0.7) && near(b.right, 0, 0.7) && near(b.bottom, 0, 0.7) && b.height > 40 && b.height < 150 && Math.min(b.corners[0], b.corners[1]) > 3,
  );
  if (plate && !sure) {
    const groups = contents(pic, 0, plate.y + 4, W, Math.min(60, plate.height - 8));
    return { kind: 'attached', ...plate, corner: plate.corners[0], colorChange: true, items: evenly(groups), groups: groups?.length ?? null, selected: pill(plate), ...system };
  }

  // Glass over a picture shows only its outline, and a flat box in it is the selected item. A bar in the colour of the page shows only its symbols.
  const glass = sure ? null : glassBar(pic, h - Math.min(zone, 150) * s);
  const float = glass && (!main || (inside(main, glass, 2) && main.width < glass.width * 0.8)) ? glass : main;
  const beside = !float ? [] : outer.filter((b) => b !== float && !inside(b, float, 2) && near(b.y + b.height / 2, float.y + float.height / 2, 3));
  if (float && !beside.length) beside.push(...glassCircles(pic, float));
  const button = (g) => boxes.some((b) => b.height > 40 && b.x <= g.x + 2 && b.x + b.width >= g.end - 2 && b.width < W * 0.5 && b.y + b.height > H - under - 90);
  const plain = (groups) => groups && jump([...groups.ground, ...channels(page)], 0, 3) <= 12 && groups.every((g) => g.end - g.x <= 84) && !groups.every(button);
  const symbols =
    sure || float === glass ? null : [50, 64, 82].map((height) => contents(pic, 0, H - (under || safe) - height, W, height - 2)).find((groups) => plain(groups) && evenly(groups));
  if (symbols)
    return {
      kind: 'symbols',
      ...system,
      items: evenly(symbols),
      selected: boxes.find((b) => b.y > H - (under || safe) - 90 && b.height >= 26 && b.height <= 60 && b.width >= 46 && b.width <= 110 && b.shape === 'capsule'),
    };
  const group = beside.length > 0 && float.shape !== 'box'; // a row of covers near the edge is no bar
  if (float && (sure || float === glass || group || float.width >= W * 0.55)) {
    const above = outer.find((b) => b !== float && b.y + b.height <= float.y + 1 && b.width >= float.width * 0.6 && float.y - b.y - b.height < 16);
    const next = beside.sort((m, n) => m.x - n.x).map((b) => ({ ...b, gap: b.x > float.x ? b.x - float.x - float.width : float.x - b.x - b.width }));
    return {
      kind: sure || float === glass || group ? 'floating' : 'box',
      ...system,
      ...float,
      items: evenly(float.groups),
      groups: float.groups?.length ?? null,
      selected: pill(float),
      beside: next,
      above,
      byOutline: float === glass,
    };
  }
  const sheet = boxes.find(sheetIn(W));
  if (sheet) return { kind: 'sheet', sheet, ...system };
  return { kind: contents(pic, 0, H - under - Math.min(zone, 110), W, Math.min(zone, 110)) ? 'none' : 'unclear', ...system };
}

/** A keyboard: many keys of the size of a letter, or three columns of keys over the whole width (numbers). */
function keyboardOf(boxes, W, H) {
  const keys = boxes.filter((b) => b.bottom < 330 && b.height > 34 && b.height < 58 && b.corner !== null);
  const letters = keys.filter((b) => b.width > 24 && b.width < 50 && b.height < 56);
  const wide = keys.filter((b) => b.width > W * 0.28 && b.width < W * 0.335);
  const rows = distinct(
    wide.map((b) => b.y),
    1.5,
  ).filter((y) => {
    const row = wide.filter((b) => near(b.y, y, 1.5)).sort((m, n) => m.x - n.x);
    return row.length === 3 && row[0].x < 9 && row[2].right < 9 && row[1].x - row[0].x - row[0].width < 9;
  });
  const set = letters.length >= 18 ? letters : rows.length >= 2 ? wide : null;
  if (!set) return null;
  const first = Math.min(...set.map((b) => b.y));
  const plate = boxes.find((b) => b.x < 1.5 && b.right < 1.5 && b.bottom < 2 && b.y < first && b.height < 430);
  const y = plate?.y ?? first;
  const key = { width: median(set.map((k) => k.width)), height: median(set.map((k) => k.height)) };
  return {
    kind: 'keyboard',
    key,
    plate: Boolean(plate),
    x: 0,
    y,
    width: W,
    height: H - y,
    right: 0,
    bottom: 0,
    corner: null,
    corners: plate?.corners ?? null,
    color: plate?.color ?? null,
  };
}

/** A sheet: a high box with round upper corners that stands at the lower edge or a little above it. */
const sheetIn = (W) => (b) => b.height > 170 && b.bottom <= 12 && b.width >= W * 0.9 && b.y > 60 && Math.min(b.corners[0] ?? 0, b.corners[1] ?? 0) > 6;
const lineNear = (lines, y, W) => {
  const line = lines.find((l) => near(l.y, y, 1.3) && l.width >= W * 0.9);
  return line ? { thick: line.thick, color: line.color } : null;
};

/** The upper edge: a band with an end, the buttons that stand there, or nothing of its own. */
function topOf(pic, screen, boxes, lines, page) {
  const { h, s } = pic;
  const W = pic.w / s;
  const H = h / s;
  const start = screen.safe.top ?? 0;
  const zone = Math.min(screen.platform === 'web' ? 160 : start + 130, H * 0.4);
  const buttons = boxes.filter(
    (b) =>
      b.y >= Math.max(0, start - 6) &&
      b.y < start + 24 + (start ? 0 : 60) &&
      b.height >= 26 &&
      b.height <= 60 &&
      b.width >= 26 &&
      b.width < W * 0.62 &&
      (b.x < W * 0.4 || b.right < W * 0.4) &&
      b.shape !== 'box',
  );
  const isTiles = atTiles(boxes, W, page);
  const all = edgesAcross(pic, 3 * s, zone * s, 'above').filter((e) => (e.end > start + 20 || !start) && !isTiles(e));
  // Where a bar can end. A line alone counts only there, and only once: it can be a separator of the list.
  const [least, most] = screen.platform === 'android' ? [70, 120] : screen.platform === 'web' ? [30, 130] : screen.landscape ? [30, 60] : [start + 40, start + 70];
  const single = (e) => e.end >= least && e.end <= most && !lines.some((l) => l.width >= W * 0.9 && l.y > e.end + 20 && near(l.y - e.end, 52, 14));
  const edges = all.filter((e) => e.colorChange || e.shadow || single(e));
  // The first one: a list or another part of the page can begin below it.
  const edge = edges.find((e) => e.end >= least) ?? edges.at(-1);
  const others = edges.filter((e) => e !== edge).map((e) => e.y);
  const status = screen.platform === 'android' ? others.find((v) => v >= 20 && v <= 60 && edge.y - v >= 40) : screen.safe.top;
  return {
    kind: edge ? 'edge' : buttons.length ? 'buttons' : contents(pic, 0, start, W, 50) ? 'none' : 'unclear',
    end: edge?.y ?? null,
    line: edge ? (edge.line ?? lineNear(lines, edge.end, W)) : null,
    shadow: edge?.shadow ?? false,
    colorChange: edge?.colorChange ?? false,
    status: status || null,
    others: others.filter((v) => v !== status),
    color: edge ? colorAt(pic, Math.round(3 * s), Math.max(0, Math.round((edge.y - 4) * s))) : null,
    buttons,
  };
}

/** Rows and grids: equal distances between lines, inside of boxes and between equal boxes. */
function rowsOf(pic, boxes, lines) {
  const W = pic.w / pic.s;
  const found = [];
  const owned = new Set();
  const used = new Set();
  const equal = (list, by = 0.9) => list.length > 0 && Math.max(...list) - Math.min(...list) <= by;
  const gapsOf = (list) => list.slice(1).map((v, i) => v - list[i]);
  for (const box of boxes.filter((b) => b.width >= Math.min(W * 0.5, 240) && b.height >= 60).reverse()) {
    // the smallest box around a line owns it
    const all = lines.filter(
      (l) => !owned.has(l) && l.x >= box.x - 2 && l.end <= box.x + box.width + 2 && l.y > box.y + 14 && l.y < box.y + box.height - 14 && l.width >= box.width * 0.4,
    );
    const cuts = all.filter((l) => l.strength >= Math.max(...all.map((o) => o.strength)) * 0.45); // the ripples of a JPG are weaker
    if (!cuts.length) continue;
    const at = [box.y, ...cuts.map((l) => l.y), box.y + box.height];
    const heights = gapsOf(at);
    cuts.forEach((l) => owned.add(l));
    // One line somewhere in a box makes no rows.
    if (Math.max(...heights) > 120 || (heights.length === 2 && Math.max(...heights) > Math.min(...heights) * 1.25)) continue;
    cuts.forEach((l) => used.add(l));
    // The first and the last row can hold the border of the box too: then the lines between them know the distance.
    const mean = box.height / heights.length;
    const inner = cuts.length > 1 ? (cuts.at(-1).y - cuts[0].y) / (cuts.length - 1) : mean;
    const pitch = near(mean, inner, 0.4) ? mean : inner;
    const even = heights.every((v, i) => near(v, pitch, Math.max(0.9, (i % (heights.length - 1) ? 1.6 : 2.1) / pic.s)));
    const start = median(cuts.map((l) => l.x - box.x));
    const end = median(cuts.map((l) => box.x + box.width - l.end));
    const full = box.x < 1 && box.right < 1;
    found.push({
      what: full ? 'list' : 'group',
      n: heights.length,
      heights: even ? [pitch] : heights,
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      corner: full ? null : box.corner,
      lines: { start, end, thick: median(cuts.map((l) => l.thick)), color: cuts[0].color },
    });
  }
  const loose = lines.filter((l) => !used.has(l) && l.width >= W * 0.5);
  let run = [];
  const close = () => {
    if (run.length >= 3) {
      const gaps = gapsOf(run.map((l) => l.y));
      found.push({
        what: 'lines',
        n: gaps.length,
        heights: [median(gaps)],
        x: run[0].x,
        y: run[0].y,
        width: run[0].width,
        height: run.at(-1).y - run[0].y,
        corner: null,
        lines: { start: run[0].x, end: W - run[0].end, thick: run[0].thick, color: run[0].color },
      });
    }
    run = [];
  };
  for (const l of loose) {
    const last = run.at(-1);
    if (last && near(l.x, last.x, 2) && near(l.end, last.end, 2) && l.y - last.y >= 28 && (run.length < 2 || near(l.y - last.y, run[1].y - run[0].y, 0.9))) run.push(l);
    else {
      close();
      run = [l];
    }
  }
  close();

  const sets = []; // boxes of equal size; a set ends where the next one stands far below
  for (const b of [...boxes].sort((m, n) => m.y - n.y)) {
    if (b.width > W - 2 || b.height > 400) continue;
    const set = sets.find((o) => near(o[0].width, b.width) && near(o[0].height, b.height) && o[0].shape === b.shape && b.y - o.at(-1).y - b.height <= Math.max(100, b.height));
    if (set) set.push(b);
    else sets.push([b]);
  }
  // Boxes under each other are split where the distance grows: two groups of rows are two sets.
  const runs = (set) => {
    const [one, two, ...more] = set;
    if (!two || set.some((o) => !near(o.x, one.x, 1.5))) return [set];
    const gaps = gapsOf([one, two, ...more].map((o) => o.y));
    const list = [[one]];
    set.slice(1).forEach((o, n) => {
      if (gaps[n] > Math.min(gaps[n - 1] ?? Infinity, gaps[n + 1] ?? Infinity) + 0.9) list.push([o]);
      else list.at(-1).push(o);
    });
    return list;
  };
  for (const set of sets.flatMap(runs)) {
    const [b] = set;
    const columns = distinct(
      set.map((o) => o.x).sort((m, n) => m - n),
      1.5,
    );
    const first = set.filter((o) => near(o.x, columns[0], 1.5)).map((o) => o.y);
    const down = gapsOf(first);
    const across = gapsOf(columns);
    const pitch = down.length ? median(down) : 0;
    const gap = pitch - b.height;
    const base = { width: median(set.map((o) => o.width)), height: median(set.map((o) => o.height)), corner: b.corner, shape: b.shape, x: columns[0], y: first[0] };
    if (columns.length > 1 && set.length >= columns.length * first.length * 0.8 && equal(across, 1.6) && median(across) >= b.width && set.length >= 3) {
      found.push({
        what: 'grid',
        ...base,
        end: Math.max(...set.map((o) => o.x + o.width)),
        columns: columns.length,
        n: first.length,
        gapX: median(across) - base.width,
        gapY: equal(down) ? pitch - base.height : null,
      });
      continue;
    }
    if (columns.length > 1 || first.length < 2 || !equal(down) || gap < 1.2) continue;
    if (b.width >= W * 0.5 && gap <= 60)
      found.push({ what: gap <= 3.2 && b.height >= 40 ? 'blocks' : 'cards', ...base, n: first.length, heights: [b.height], gap, outer: b.corners[0], inner: b.corners[2] });
    else if (b.width < W * 0.5 && first.length >= 3 && b.height <= 72) found.push({ what: 'marks', ...base, n: first.length, heights: [pitch] });
  }
  // Lines or round marks at the same distance as the rows around them say nothing new.
  const step = (r) => r.heights?.length === 1 && r.heights[0] + (r.gap ?? 0);
  const end = (r) =>
    r.y + (r.what === 'marks' ? (r.n - 1) * step(r) + r.height : r.what === 'blocks' ? r.n * step(r) : r.what === 'grid' ? r.n * r.height + (r.n - 1) * (r.gapY ?? 0) : r.height);
  const told = (r) =>
    (r.what === 'marks' || r.what === 'lines') &&
    found.some((o) => ['group', 'list', 'blocks'].includes(o.what) && (step(o) ? near(step(o), step(r), 1.2) : r.what === 'marks') && r.y >= o.y - 2 && end(r) <= end(o) + 2);
  const between = (r) => r.what === 'lines' && found.some((o) => o.what === 'grid' && r.y >= o.y - 2 && end(r) <= end(o) + 2);
  return found.filter((r) => !told(r) && !between(r)).sort((a, b) => a.y - b.y);
}

const blockCorners = ({ outer, inner }) => (outer == null || inner == null ? '' : `corners ${Math.round(outer)} outside and ${Math.round(inner)} between the rows, `);

/** Boxes with a second box inside that have the build of a switch or of a segmented control. `dots` are too small to be named alone. */
function controlsOf(boxes, dots) {
  const found = [];
  const isRound = (o) => o.shape === 'capsule' || o.corners.filter((c) => c >= o.height * 0.44).length >= 3; // the shadow of the knob can hide one corner
  for (const b of boxes.filter((o) => isRound(o) || (o.corner !== null && o.corner > 4))) {
    const parts = boxes.filter((o) => inside(o, b, 0.4) && o.height >= b.height * 0.55);
    if (!parts.length) parts.push(...dots.filter((o) => inside(o, b, 0.4) && near(o.y + o.height / 2, b.y + b.height / 2, 1)));
    if (b.width >= 32 && b.width <= 74 && b.height >= 13 && b.height <= 38 && isRound(b) && parts.length === 1) {
      const [k] = parts;
      const atEnd = Math.min(k.x - b.x, b.x + b.width - k.x - k.width);
      if (atEnd < 9 && k.width < b.width * 0.75 && k.height < b.height - 2) found.push({ what: 'switch', ...b, shape: 'capsule', corner: b.corner ?? b.height / 2, knob: k });
    }
    if (b.width >= 120 && b.height >= 26 && b.height <= 46) {
      const thumb = parts.find((k) => near(b.height - k.height, 4, 1.8) && k.width >= 40 && k.width < b.width * 0.7 && k.y - b.y > 0.8);
      if (thumb) found.push({ what: 'segmented control', ...b, knob: thumb });
    }
  }
  return found;
}

/** Parts that Android draws in one size tell the density when nothing else does. Their build has to fit too: the knob, the corner. */
function densityFrom(screen, { bottom, controls, boxes }) {
  const parts = [
    ['selected tab', bottom.selected, 56, 32, () => true],
    ...controls.filter((c) => c.what === 'switch').map((c) => ['switch', c, 52, 32, (k) => [24, 16].some((v) => near(c.knob.height * k, v, 0.8))]),
    ...boxes.filter((b) => b.y > screen.height * 0.6).map((b) => ['floating button', b, 56, 56, (k) => near(b.corner * k, 16, 1) && near(b.right * k, 16, 0.6)]),
  ];
  for (const [name, b, width, height, fits] of parts) {
    if (!b) continue;
    const density = Math.round((b.width * screen.s * 16) / width) * 10;
    const k = (screen.s * 160) / density;
    if (near(b.width * k, width, 0.6) && near(b.height * k, height, 0.6) && fits(k) && screen.width * k >= 320 && screen.width * k <= 480)
      return { name, density, size: `${width} × ${height}` };
  }
  return null;
}

/** How far the content stands from the sides: wide boxes know it best, then grids, lines, marks, and last the lines of text that begin at the same place. */
function marginsOf(pic, { content, rows, page, from, to }) {
  const W = pic.w / pic.s;
  const isSide = (v) => v > 1.5 && (W > 500 || v <= 36);
  const text = textEdges(pic, from, to, page);
  const told = (left, right, by) => ({ left, right, by, text: text.left });
  const wide = content.filter((b) => b.width >= W * 0.55 && b.right > 1.5 && isSide(b.x));
  const pairs = wide.map((b) => wide.filter((o) => near(o.x, b.x) && near(o.right, b.right))).sort((a, b) => b.length - a.length)[0];
  if (pairs) {
    const [left, right] = ['x', 'right'].map((key) => median(pairs.map((b) => b[key])));
    const by = plural(pairs.length, 'wide box', 'wide boxes');
    if (pairs.length > 1 || W > 500) return told(left, right, by);
    // One wide box alone can hang on one side, as in a chat, or stand further out, as a player above the tabs: the side counts that most boxes share.
    const outer = content.filter((b) => b.width >= 40 && b.height >= 26 && !content.some((o) => inside(b, o)));
    const [l, r] = [
      ['x', left],
      ['right', right],
    ].map(([key, own]) => {
      const list = outer.map((b) => b[key]).filter(isSide);
      const votes = (v) => list.filter((o) => near(o, v, 1.5)).length;
      return list.sort((a, b) => a - b).reduce((best, v) => (votes(v) > votes(best) ? v : best), own);
    });
    return told(l, r, l === left && r === right ? by : 'the sides that most boxes share');
  }
  const grid = rows.find((r) => (r.what === 'grid' || (r.what === 'cards' && r.x > 1.5)) && (W > 500 || r.x <= 48));
  if (grid) return told(grid.x, W - (grid.end ?? grid.x + grid.width), 'grid');
  const textRight = text.right !== null && text.right <= 48 ? text.right : null;
  const ruled = rows.find((r) => ['lines', 'list'].includes(r.what) && isSide(r.lines.start));
  if (ruled) return told(ruled.lines.start, isSide(ruled.lines.end) ? ruled.lines.end : textRight, 'lines between the rows');
  const marks = rows.find((r) => r.what === 'marks' && isSide(r.x) && r.x < (text.left ?? 0) - 4);
  if (marks) return told(marks.x, textRight, 'marks of the rows');
  return told(text.left, textRight, text.left === null ? null : 'text');
}

function measure(pic, screen) {
  const W = pic.w / pic.s;
  const H = pic.h / pic.s;
  const colors = palette(pic);
  const page = colors.colors[0]?.hex ?? '#FFFFFF';
  const statusEnd = screen.whole ? (screen.safe.top ?? (screen.platform === 'android' ? 24 : 0)) : 0;
  const covers = (b) => b.y > 20 && Math.min(b.corners[0] ?? 0, b.corners[1] ?? 0) > 5; // a sheet lies over the page and often has its colour
  const isCutout = (b) => screen.platform === 'ios' && b.y < 16 && near(b.x, b.right, 1) && near(b.width, 126, 2) && near(b.height, 37, 1.5); // the Dynamic Island
  const found = findBoxes(pic, colors).filter(
    (b) => !isCutout(b) && b.y + b.height > statusEnd - 1 && (b.width < W - 1.5 || covers(b) || (b.height < H * 0.9 && jump([...channels(b.color), ...channels(page)], 0, 3) > 3)),
  );
  const isDot = (b) => Math.max(b.width, b.height) < 20;
  const isHole = (b) => Math.max(b.width, b.height) < 30 && jump([...channels(b.color), ...channels(page)], 0, 3) <= 3 && !found.some((o) => inside(b, o)); // of a big letter
  const boxes = found.filter((b) => !isDot(b) && !isHole(b));
  const lines = thinLines(pic);
  const handle = pillIn(pic, (pic.h - 2) / pic.s, H - 28, 80, 170);
  const bottom = bottomOf(pic, screen, boxes, lines, page, handle);
  const top = topOf(pic, screen, boxes, lines, page);
  const sheet = bottom.kind === 'keyboard' ? null : (boxes.find(sheetIn(W)) ?? null);
  const grabber = sheet && pillIn(pic, sheet.y + 2.5, sheet.y + (screen.platform === 'android' ? 30 : 20), 28, 70);
  // Android: the zone of the gesture handle, of the three buttons, or not known.
  if (screen.platform === 'android') screen.safe = { bottom: handle ? 24 : bottom.system && bottom.system < 60 ? bottom.system : null };
  const from = top.end ?? Math.max(statusEnd, ...top.buttons.map((b) => b.y + b.height));
  const to = bottom.y ?? H - (screen.safe.bottom ?? 0);
  const isTab = (b) => bottom.y === undefined && Math.max(b.width, b.height) < 30 && b.y > H - 110; // a symbol of a bar whose edge is not seen
  const content = boxes.filter((b) => b.y >= from - 2 && b.y + b.height <= H && b.y < to - 8 && !isTab(b));
  const rows = rowsOf(
    pic,
    content,
    lines.filter((l) => l.y > from + 2 && l.y < to - 2),
  );
  const margins = marginsOf(pic, { content: content.filter((b) => !(sheet && b.x === sheet.x && b.y === sheet.y)), rows, page, from: from + 2, to: to - 2 }); // a sheet stands over the page
  const known = (KNOWN[screen.platform] ?? []).flatMap(([code, now, before, verdict, sign]) => {
    const c = colors.colors.find((o) => jump([...channels(o.hex), ...channels(code)], 0, 3) <= (pic.soft ? 4 : 2));
    return c ? [{ hex: c.hex, share: c.share, now, before, verdict, sign }] : [];
  });
  const shown = colors.colors.filter((c) => c.share >= 0.001).slice(0, 10);
  return { page, bottom, top, margins, rows, controls: controlsOf(boxes, found.filter(isDot)), boxes, lines, colors: shown, known, handle, sheet: sheet && { ...sheet, grabber } };
}

// ------------------------------------------------------------------------------------------------ comparison

/**
 * Measured next to the parts of the system. The numbers for iOS were measured by others on devices with iOS 26.5 and in
 * Apple's pictures (Apple prints none); those for Android stand in Google's component code. Returns rows and counted signs.
 */
function compare(screen, found) {
  /** Whose switch this is. The old one of iOS (51 × 31) and that of Android (52 × 32) differ by 1, so the knob decides: 27 against 24 or 16. */
  const switchOf = ({ width, height, knob }, by) => {
    if (near(width, 63.5, by + 0.5) && near(height, 28, by)) return 'ios';
    if (!near(width, 51.5, by + 0.5) || !near(height, 31.5, by + 0.5)) return null;
    return knob.height / height > 0.82 ? 'old' : 'android';
  };
  const rows = [];
  const signs = { now: 0, before: 0, own: 0 };
  const { bottom, top, controls } = found;
  const by = screen.scaled ? 2 : 1;
  const t = number(screen);
  const is = (value, target, tolerance = by) => value !== null && Math.abs(value - target) <= tolerance;
  const alike = (a, b) =>
    a.what === b.what && is(a.corner ?? 0, b.corner ?? 0, 2) && [a, a.knob].every((o, n) => is(o.width, [b, b.knob][n].width) && is(o.height, [b, b.knob][n].height));
  const kinds = controls.filter((c, n) => !controls.slice(0, n).some((o) => alike(c, o)));
  const say = (part, measured, now, before, verdict, sign) => {
    if (rows.some((r) => r.part === part && r.measured === measured)) return;
    if (part === screen.by) [verdict, sign] = ['the scale was read from it', null];
    if (screen.assumed && sign === 'own') [verdict, sign] = [`${verdict}, or the assumed scale is wrong`, null];
    if (sign && !rows.some((r) => r.part === part && r.sign === sign)) signs[sign]++; // two switches are one sign
    rows.push({ part, measured, now, before, verdict, sign: sign ?? null });
  };
  /** A box parted by its own lines comes out as several. This puts the ones below back to the upper one. */
  const joined = (b) => {
    const below = found.boxes.filter((o) => near(o.y, b.y + b.height, 1.5) && o.x >= b.x - 1 && o.x + o.width <= b.x + b.width + 1);
    return below.length ? joined({ ...b, height: Math.max(...below.map((o) => o.y + o.height)) - b.y, parted: true }) : b;
  };
  const middle = (b) => near(b.x, b.right, 1.5) && b.x > 20;
  // Two parts that iOS drew before 26 and that are still copied by hand, on both systems.
  const oldAlert = found.boxes
    .filter((b) => middle(b) && is(b.width, 270) && [0, 1].every((n) => is(b.corners[n], 14, 2)))
    .map(joined)
    .find((b) => b.parted || is(b.corner, 14, 2));
  const stacks = [...found.rows.filter((r) => r.what === 'group'), ...found.boxes];
  const cancel = found.boxes.find((b) => is(b.x, 8, 1.5) && is(b.right, 8, 1.5) && is(b.height, 57, 5) && is(b.corner, 14, 2) && b.bottom < 60);
  const oldChoices = cancel && stacks.find((r) => near(r.x, cancel.x, 1) && near(r.width, cancel.width, 1.5) && is(cancel.y - r.y - r.height, 8, 2));
  const choices = oldChoices && `${oldChoices.n ? `${oldChoices.n} rows` : 'a block'} ${t(cancel.x)} from the sides, and one more block ${t(cancel.y - oldChoices.y - oldChoices.height)} below`;

  const pageRows = found.rows.filter((r) => r !== oldChoices);
  const groups = pageRows.filter((r) => r.what === 'group' || r.what === 'list');
  const even = distinct(
    pageRows.filter((r) => ['group', 'list', 'lines', 'marks'].includes(r.what)).flatMap((r) => r.heights.filter((v, i, all) => all.length === 1 || v > 43).map(t)), // a low one among others is cut
    by,
  );
  const blocks = pageRows.filter((r) => r.what === 'blocks');
  const FAB = [
    [56, 16],
    [80, 20],
    [96, 28],
  ];
  const isFab = (b) => FAB.some(([w, c]) => is(b.width, w) && is(b.height, w) && is(b.corner, c, by + 1));
  const known = () => {
    for (const c of found.known) say('colour', `${c.hex}, ${share(c.share)} of the picture`, c.now, c.before, c.verdict, c.sign);
  };

  /** Since iOS 26 a sheet that is not at full height floats 8 from three edges. At full height it touches the sides, as before. */
  const compareSheet = () => {
    const { sheet } = found;
    const now = 'lower than the screen: 8 from the sides and the bottom; at full height: upper corners about 38';
    const before = 'touches the edges at every height';
    const [least, most] = [Math.min(sheet.x, sheet.right, sheet.bottom), Math.max(sheet.x, sheet.right, sheet.bottom)];
    const upper = sheet.corners.slice(0, 2);
    const round = `upper corners ${unique(upper.map((c) => (c === null ? '?' : Math.round(c)))).join(' / ')}`;
    const part = (text, verdict, sign) => say('sheet', text, now, before, verdict, sign);
    if (is(least, 8, 1.5) && is(most, 8, 1.5)) part(`${t(sheet.x)} from the sides and ${t(sheet.bottom)} from the bottom, ${round}`, 'matches', 'now');
    if (most >= 1 || !screen.whole || !screen.safe.bottom) return;
    const text = `touches the edges, ${t(sheet.y)} from the top, ${round}`;
    if (sheet.y <= (screen.safe.top ?? 50) + 28) {
      if (upper.every((c) => is(c, 38, 2.5))) part(text, 'matches a sheet at full height', 'now');
    } else if (sheet.grabber) part(text, 'like before iOS 26', 'before');
    else part(text, 'a sheet like before iOS 26, or a panel of the page: no grabber was found', null);
  };

  if (screen.platform === 'ios') {
    const OLD = 'like before iOS 26';
    const phone = !screen.pad && !screen.landscape && screen.width < 460; // the bars of iPad and iPhone Duo have no known sizes
    const barNow = 'floating capsule 62 high, 21 from the sides and the bottom, no line';
    const barOld = 'on the edge over the full width, 49 + 34 high, line on top';
    if (phone && bottom.kind === 'attached') {
      const safe = screen.safe.bottom ?? 34;
      const own = bottom.height - safe;
      const text = `on the edge, ${t(own)} + ${safe} high, ${bottom.line ? 'line on top' : 'no line'}`;
      const flutter = !screen.scaled && is(own, 50, 0.6);
      const drawn = bottom.line?.thick > 1.5 ? ', but with a thick line of its own' : '';
      const verdict = is(own, 49)
        ? `${OLD}${flutter ? ' (50 is the bar that Flutter draws)' : ''}${drawn}`
        : `on the edge ${OLD}, ${screen.whole ? 'own height' : 'height not judged: the picture may be cut below'}`;
      if (bottom.items || bottom.groups === null) say('bar at the bottom', text, barNow, barOld, verdict, is(own, 49) ? 'before' : screen.whole ? 'own' : null);
      else
        say(
          'band at the bottom',
          text,
          'no band: glass buttons stand on the page',
          'a band over the full width, 49 + 34 high under tabs',
          'look at what stands in it: no row of tabs was found',
        );
    }
    if (phone && bottom.kind === 'floating') {
      const left = Math.min(bottom.x, ...bottom.beside.map((b) => b.x));
      const right = Math.min(bottom.right, ...bottom.beside.map((b) => b.right));
      const away = [left, right, ...(screen.whole ? [bottom.bottom] : [])]; // below, a picture can be cut
      const text = `floating, ${t(bottom.height)} high, ${t(left)} / ${t(right)} from the sides, ${t(bottom.bottom)} from the bottom`;
      const tall = is(bottom.height, 62);
      const small = is(bottom.height, 48.5, by + 0.5);
      const placed = away.every((v) => is(v, 21));
      const drawn = away.every((v) => v >= 23 && v <= 30);
      const tool = small && (bottom.width <= screen.width * 0.66 || bottom.beside.length > 0);
      const field = !tall && !tool && bottom.items === 0;
      const verdict =
        tall && placed
          ? 'matches'
          : tall && drawn
            ? "height matches; 27 from the edges as in Apple's drawings, a device has 21"
            : tall
              ? 'height matches, own distances'
              : tool
                ? 'like a toolbar (48 to 49 high) or a minimised tab bar'
                : field
                  ? 'no row of tabs in it: a field or a button of the page'
                  : `own height${placed ? '' : ' and distances'}`;
      say('bar at the bottom', text, barNow, barOld, verdict, (tall && (placed || drawn)) || tool ? 'now' : field ? null : 'own');
      const pill = bottom.selected;
      const circle = bottom.beside.find((b) => b.shape === 'circle' && b.x > bottom.x);
      if (pill) {
        const good = is(pill.height, 54) && is(pill.y - bottom.y, 4);
        say(
          'selected tab',
          `${pill.shape} ${t(pill.height)} high, ${t(pill.y - bottom.y)} inside the bar`,
          'capsule 54 high, 4 inside the bar',
          'no shape behind it, only the tint',
          good ? 'matches' : 'own measures',
          good ? 'now' : 'own',
        );
      }
      if (circle && tall) {
        const good = is(circle.height, 62) && is(circle.gap, 8);
        say('round button beside the bar', `${t(circle.height)}, gap ${t(circle.gap)}`, 'search button 62, gap 8', 'none', good ? 'matches' : 'own measures', good ? 'now' : 'own');
      }
    }
    if (bottom.kind === 'symbols') {
      say('bar at the bottom', `${bottom.items} symbols, no clear edge around them`, barNow, barOld, 'height not measurable: the bar has the colour of the page, or there is none');
      if (phone && bottom.selected && is(bottom.selected.height, 54))
        say(
          'selected tab',
          `${bottom.selected.shape} ${t(bottom.selected.height)} high`,
          'capsule 54 high, 4 inside the bar',
          'no shape behind it, only the tint',
          'matches',
          'now',
        );
    }
    if (bottom.kind === 'unclear') say('bar at the bottom', 'not measurable', barNow, barOld, 'uneven ground: look at the enlarged part');
    if (screen.landscape && !screen.pad && ['attached', 'floating'].includes(bottom.kind) && bottom.items) {
      const edge = bottom.kind === 'attached';
      const fits = !edge && is(bottom.height, 46, by + 0.5) && is(bottom.bottom, 20, by + 1);
      say(
        'bar at the bottom',
        edge ? `on the edge, ${t(bottom.height)} high in all` : `floating, ${t(bottom.height)} high, ${t(bottom.bottom)} from the bottom`,
        'floating capsule about 46 high, as wide as its tabs, about 20 from the bottom',
        'on the edge over the full width',
        fits ? 'matches' : edge ? `on the edge ${OLD}; what height it had there is not known here` : 'own height',
        fits ? 'now' : edge ? null : 'own',
      );
    }
    if (top.kind === 'edge' && screen.safe.top) {
      const own = top.end - screen.safe.top;
      const text = `ends ${t(own)} below the status bar, ${top.line ? 'line below' : 'no line'}`;
      const glass = top.buttons.length && is(own, 54, by + 1);
      const high = own > 60; // a large title, a search field: many heights are right
      const verdict = is(own, 44)
        ? OLD
        : glass
          ? 'a band behind the buttons: own ground, or the hard scroll edge effect of the system'
          : high
            ? 'higher than a plain bar: a head with title or search, or the first part of the page'
            : 'own height';
      say(
        'band at the top',
        text,
        'no band; buttons 44 high of glass on the page',
        '44 high, line below when the page is scrolled',
        verdict,
        is(own, 44) ? 'before' : glass || high ? null : 'own',
      );
    }
    if (phone && top.buttons.length && screen.safe.top) {
      const side = screen.width >= 414 ? 20 : 16;
      const off = top.buttons.map((b) => Math.min(b.x, b.right)).filter((v) => v < 40);
      const high = top.buttons.every((b) => is(b.height, 44));
      const placed = off.every((v) => is(v, side));
      const text = `${distinct(
        top.buttons.map((b) => t(b.height)),
        0.6,
      ).join(' and ')} high, ${off.length ? `${distinct(off.map(t), 0.6).join(' and ')} from the side` : 'not at a side'}`;
      say(
        'buttons at the top',
        text,
        `44 high, ${side} from the side, glass`,
        'symbols or words without a shape',
        high && placed ? 'matches' : high ? 'height matches, own distance' : 'own height',
        high && placed ? 'now' : 'own',
      );
    }
    for (const h of even.slice(0, 3)) {
      const now = is(h, 52);
      const old = is(h, 44);
      const verdict = now
        ? 'matches'
        : old
          ? OLD
          : h > 52
            ? 'higher: rows grow with their content'
            : h < 44
              ? 'lower than both, and less than the 44 a finger needs'
              : 'between both: says nothing alone';
      say('list row', `${h} high`, '52 high, or as high as its content', '44 high, or as high as its content', verdict, now ? 'now' : old ? 'before' : h < 44 ? 'own' : null);
    }
    if (blocks.length)
      say(
        'list rows as blocks',
        `${t(blocks[0].height)} high, ${t(blocks[0].gap)} apart`,
        'one box with lines between the rows',
        'one box with lines between the rows',
        'own form: blocks with gaps belong to Android',
        'own',
      );
    const cards = groups.filter((g) => g.what === 'group' && g.corner !== null);
    for (const c of distinct(
      cards.map((g) => Math.round(g.corner)),
      by + 1,
    ).slice(0, 2)) {
      const now = is(c, 26, by + 1);
      const old = is(c, 10, by + 1);
      say('corner of a group of rows', `${c}`, '26', '10', now ? 'matches' : old ? OLD : 'own corner', now ? 'now' : old ? 'before' : 'own');
    }
    if (cards.length) {
      const end = median(cards.map((g) => g.lines.end));
      const start = median(cards.map((g) => g.lines.start));
      if (start < 1 && end < 1) say('lines between rows', 'from side to side', 'end 16 before both sides', 'begin at the text, run to the right side', 'own', 'own');
      else if (is(end, 16, 2) || is(end, 0, 1.6))
        say(
          'lines between rows',
          end > 8 ? `end ${t(end)} before the right side` : 'run to the right side',
          'end 16 before both sides',
          'run to the right side',
          end > 8 ? 'matches' : OLD,
          end > 8 ? 'now' : 'before',
        );
    }
    for (const c of kinds.slice(0, 5)) {
      if (c.what === 'switch') {
        const kind = switchOf(c, by);
        say(
          'switch',
          `${t(c.width)} × ${t(c.height)}, knob ${t(c.knob.width)} × ${t(c.knob.height)}`,
          '63 to 64 × 28, long knob',
          '51 × 31, round knob',
          { ios: 'matches', old: OLD, android: 'like the switch of Android (52 × 32)' }[kind] ?? 'own measures',
          { ios: 'now', old: 'before' }[kind] ?? 'own',
        );
      } else {
        const round = c.shape === 'capsule';
        say(
          'segmented control',
          `${t(c.height)} high, ${round ? 'capsule' : `corner ${c.corner === null ? '?' : Math.round(c.corner)}`}`,
          '32 high (50 in the large size), capsule',
          'small corners, no capsule',
          round && is(c.height, 50) ? 'as high as the large size' : !is(c.height, 32) ? 'own height' : round ? 'matches' : OLD,
          round && is(c.height, 50) ? null : !is(c.height, 32) ? 'own' : round ? 'now' : 'before',
        );
      }
    }
    if (phone) {
      const [alertNow, alertOld] = ['alert 320 wide, corner about 34', 'alert 270 wide, corner 14, lines between the answers'];
      const alert = found.boxes.find((b) => middle(b) && is(b.width, 320) && is(b.corner, 34, 2.5)); // only an exact fit: a card in the middle of a page looks the same
      if (alert) say('box in the middle', size(alert, t), alertNow, alertOld, 'like an alert', 'now');
      if (oldAlert) say('box in the middle', size(oldAlert, t), alertNow, alertOld, `alert ${OLD}`, 'before');
      if (choices)
        say('choices at the lower edge', choices, 'they open out of the button that was pressed, without Cancel', 'rows of 57, corner 14, and Cancel in a block 8 below', OLD, 'before');
      const low = bottom.y ?? screen.height - (screen.safe.bottom ?? 0);
      const free = found.boxes.filter((b) => isFab(b) && b.right >= 12 && b.right <= 28 && b.y + b.height <= low + 1 && b.y + b.height >= low - 40);
      if (free.length === 1)
        say(
          'floating button',
          `${size(free[0], t)}, ${corner(free[0])}, ${t(free[0].right)} from the right`,
          'none of this form: a round button of glass in the bar at the top or at the bottom',
          'none: a symbol in the bar at the top',
          'like the floating button of Android',
          'own',
        );
    }
    if (phone && found.sheet) compareSheet();
    if ((screen.pad || (!screen.landscape && !phone)) && (bottom.items || top.kind === 'edge' || top.buttons.length))
      say('bars', 'see above', '–', '–', 'not compared: no measured sizes of the bars are known for this device');
    known();
  }

  if (screen.platform === 'android') {
    if (found.sheet && Math.max(found.sheet.x, found.sheet.right) < 1 && screen.whole) {
      const { corners, grabber, y } = found.sheet;
      const fits = corners.slice(0, 2).every((c) => is(c, 28, by + 1));
      const round = unique(corners.slice(0, 2).map((c) => (c === null ? '?' : Math.round(c)))).join(' / ');
      const held = grabber ? `handle ${t(grabber.width)} × ${t(grabber.height)}` : 'no handle found';
      say(
        'sheet',
        `${t(y)} from the top, upper corners ${round}, ${held}`,
        'upper corners 28, handle 32 × 4',
        '–',
        !grabber ? 'a sheet or a panel of the page' : fits ? 'matches' : 'own corners',
        !grabber ? null : fits ? 'now' : 'own',
      );
    }
    const NOW = 'current Material 3';
    const M2 = 'like Material 2';
    const wide = screen.width >= 600;
    const barNow = `navigation bar 64 high + system bar, pill ${wide ? '40 high' : '56 × 32'}, no line and no shadow`;
    const barOld = '80 with pill 64 × 32 (Material 3 before the update, still allowed); 56 with shadow and no pill (Material 2)';
    if (bottom.kind === 'attached') {
      // Below the bar: the gesture handle, the three buttons, or nothing when the page ends above them.
      const system = found.handle ? [24] : bottom.system && bottom.system < 60 ? [bottom.system] : [24, 48, 0];
      const list = system
        .flatMap((v) => [64, 80, 56].map((bar) => ({ bar, system: v, off: Math.abs(bottom.height - bar - v) })))
        .filter((o) => o.off <= by)
        .sort((a, b) => a.off - b.off);
      const pill = bottom.selected;
      const flat = !bottom.shadow && !bottom.line;
      const best = list.find((o) => (o.bar === 56) === !pill && (o.bar !== 56 || !flat)) ?? list[0];
      const sum = best ? ` (${t(bottom.height - best.system)} + ${t(best.system)})` : '';
      const text = `on the edge, ${t(bottom.height)} high${sum}, ${bottom.shadow ? 'shadow' : bottom.line ? 'line' : 'no shadow, no line'}`;
      const verdict = !best ? 'own height' : best.bar === 64 ? 'matches' : best.bar === 80 ? 'like Material 3 before the update' : `${M2} (bottom navigation)`;
      if (bottom.items || bottom.groups === null || pill)
        say(
          'bar at the bottom',
          text,
          barNow,
          barOld,
          `${verdict}${best && best.bar !== 56 && !flat ? `, but with a ${bottom.shadow ? 'shadow' : 'line'}, which Material 3 has not` : ''}`,
          !best ? 'own' : best.bar === 64 ? 'now' : 'before',
        );
      else
        say(
          'band at the bottom',
          text,
          'docked toolbar 64 high + system bar',
          '80 with a button (Material 3 before the update)',
          'look at what stands in it: no row of tabs was found',
        );
    }
    if (bottom.selected && bottom.kind !== 'floating') {
      const p = bottom.selected;
      const beside = wide && is(p.height, 40); // the word stands beside the symbol
      const now = beside || (is(p.width, 56) && is(p.height, 32));
      const old = is(p.width, 64) && is(p.height, 32);
      say(
        'selected tab',
        `pill ${size(p, t)}`,
        wide ? '40 high with the word beside the symbol, or 56 × 32 with the word below' : '56 × 32',
        '64 × 32 (Material 3 before the update), none (Material 2)',
        now ? 'matches' : old ? 'like Material 3 before the update' : 'own measures',
        now ? 'now' : old ? 'before' : 'own',
      );
    }
    if (bottom.kind === 'floating') {
      const tool = is(bottom.height, 64) && !(bottom.items && bottom.width > screen.width * 0.7);
      const field = !tool && bottom.items === 0;
      say(
        'bar at the bottom',
        `floating, ${size(bottom, t)}, ${t(bottom.bottom)} from the bottom`,
        'floating toolbar 64 high for actions; the navigation bar stands on the edge',
        'none',
        tool ? 'like a floating toolbar' : field ? 'no row of tabs in it: a field or a button of the page' : 'own form: floating tab bars belong to the iPhone since iOS 26',
        tool ? 'now' : field ? null : 'own',
      );
    }
    if (bottom.kind === 'symbols')
      say('bar at the bottom', `${bottom.items} symbols, no clear edge around them`, barNow, barOld, 'height not measurable: the bar has the colour of the page');
    if (bottom.kind === 'unclear') say('bar at the bottom', 'not measurable', barNow, barOld, 'uneven ground: look at the enlarged part');
    if (top.kind === 'edge') {
      const mark = top.shadow ? 'shadow below' : top.line ? 'line below' : 'no shadow, no line';
      const own = top.status ? top.end - top.status : null;
      const old = top.shadow || is(own, 56);
      const bar = top.line?.thick > 1.5;
      const ends = own === null ? `ends ${t(top.end)} from the top` : `${t(own)} high below the status bar`;
      const height = own === null ? 'height not certain: the status bar is 24 or more, by device' : is(own, 64) ? 'matches' : 'own height, or a head with a large title';
      say(
        'band at the top',
        `${ends}, ${mark}`,
        '64 + status bar, no shadow; another colour when the page is scrolled',
        '56 + status bar, brand colour and shadow (Material 2)',
        old ? M2 : bar ? 'a thick line: a progress bar, or an own border' : top.line ? 'own: Material 3 has no line there' : height,
        old ? 'before' : bar ? null : top.line ? 'own' : is(own, 64) ? 'now' : null,
      );
    }
    const fab = found.boxes.find(
      (b) =>
        b.corner !== null &&
        b.right >= 12 &&
        b.right <= 28 &&
        near(b.width, b.height, 2) &&
        b.width >= 38 &&
        b.width <= 100 &&
        b.y > screen.height * 0.6 &&
        !inside(b, bottom.kind === 'attached' ? bottom : { x: 0, y: 0, width: 0, height: 0 }) &&
        !(bottom.items === 0 && !is(bottom.height, 64) && bottom.beside?.some((o) => near(o.x, b.x, 1) && near(o.y, b.y, 1))), // the button that sends a message
    );
    if (fab) {
      const now = isFab(fab);
      const old = is(fab.width, 56) && fab.shape === 'circle';
      say(
        'floating button',
        `${size(fab, t)}, ${corner(fab)}, ${t(fab.right)} from the right`,
        '56 corner 16 · 80 corner 20 · 96 corner 28, 16 from the right',
        'round, 56 (Material 2)',
        now ? 'matches' : old ? M2 : 'own measures',
        now ? 'now' : old ? 'before' : 'own',
      );
    }
    if (blocks.length) {
      const b = blocks[0];
      const high = [56, 72, 88].some((v) => is(b.height, v)) || b.height > 88;
      const round = b.outer == null || b.inner == null || (is(b.outer, 16, by + 1) && is(b.inner, 4, by + 1));
      const fits = high && round;
      say(
        'list rows as blocks',
        `${distinct(
          blocks.map((r) => t(r.height)),
          by,
        ).join(' and ')} high, ${t(b.gap)} apart, ${blockCorners(b)}`.replace(/, $/, ''),
        'segmented list: rows of 56, 72 or 88, 2 apart, outer corners 16, inner 4',
        'rows without blocks, or one card with lines',
        fits ? 'matches' : high ? 'height matches, own corners' : 'own height',
        fits ? 'now' : 'own',
      );
    }
    const lined = groups.find((g) => g.what === 'group' && g.corner !== null);
    if (lined && !blocks.length)
      say(
        'rows in one box with lines',
        `${lined.n} rows, corner ${Math.round(lined.corner)}`,
        'segmented list: rows of 56, 72 or 88, 2 apart, outer corners 16, inner 4',
        'rows without blocks, or one card with lines',
        'like the grouped list of an iPhone, or a card of older Material: look for arrows at the end of the rows',
      );
    for (const h of even.filter((v) => v >= 40).slice(0, 3)) {
      const fits = [56, 72, 88].some((v) => is(h, v));
      say(
        'list row',
        `${h} high`,
        '56, 72 or 88 (one, two, three lines)',
        'the same',
        fits ? 'matches (says nothing about the age)' : h > 88 ? 'higher: rows grow with their content' : 'own height',
        fits || h > 88 ? null : 'own',
      );
    }
    const cards = found.rows.filter((r) => r.what === 'cards' && r.height >= 72 && r.corner !== null);
    for (const c of distinct(
      cards.map((r) => Math.round(r.corner)),
      1,
    ).slice(0, 2))
      say(
        'corner of cards',
        `${c}`,
        '12',
        '4 (Material 2)',
        is(c, 12, by + 0.5) ? 'matches' : is(c, 4, 1.2) ? M2 : 'own corner',
        is(c, 12, by + 0.5) ? 'now' : is(c, 4, 1.2) ? 'before' : 'own',
      );
    for (const c of kinds.filter((o) => o.what === 'switch').slice(0, 2)) {
      const kind = switchOf(c, by);
      say(
        'switch',
        `${size(c, t)}, knob ${size(c.knob, t)}`,
        '52 × 32, knob 24, or 16 when off',
        '34 × 14 with a knob of 20 (Material 2)',
        kind === 'android' ? 'matches' : kind ? 'like the switch of an iPhone' : 'own measures',
        kind === 'android' ? 'now' : 'own',
      );
    }
    const [dialogNow, dialogOld] = ['dialog 280 to 560 wide, corner 28', 'dialog with corner 4 (Material 2)'];
    const dialog = found.boxes.find((b) => middle(b) && b.width >= 279 && b.bottom > 60 && is(b.corner, 28, 1.5));
    if (dialog) say('box in the middle', `${size(dialog, t)}, corner ${Math.round(dialog.corner)}`, dialogNow, dialogOld, `like a dialog (${NOW})`, 'now');
    if (oldAlert) say('box in the middle', `${size(oldAlert, t)}, corner 14`, dialogNow, dialogOld, 'like the alert of an iPhone before iOS 26', 'own');
    if (choices)
      say(
        'choices at the lower edge',
        choices,
        'a menu at the button, or a sheet from edge to edge with corners of 28',
        'the same sheet without a handle',
        'like the choices of an iPhone before iOS 26',
        'own',
      );
    known();
  }
  return { rows, signs };
}

// ------------------------------------------------------------------------------------------------ words

/** Numbers for the reader, no finer than the picture allows: halves when it was made smaller, else whole when nearly whole. */
const number = (screen) => (value) => (screen.scaled ? Math.round(value * 2) / 2 : near(value, Math.round(value), 0.26) ? Math.round(value) : tenth(value)) || 0;
const distinct = (list, by) => list.reduce((kept, v) => (kept.some((k) => near(k, v, by)) ? kept : [...kept, v]), []);
const share = (part) => (part >= 0.1 ? `${Math.round(part * 100)} %` : part >= 0.001 ? `${(part * 100).toFixed(1)} %` : 'under 0.1 %');
const size = (b, t) => `${t(b.width)} × ${t(b.height)}`;
const corner = (b) =>
  b.shape === 'circle'
    ? 'round'
    : b.shape === 'capsule'
      ? `capsule, corner ${Math.round(b.corner)}`
      : b.corner === 0
        ? 'square corners'
        : b.corner
          ? `corner ${Math.round(b.corner)}`
          : `corners ${b.corners.map((c) => (c === null ? '?' : Math.round(c))).join(' / ')}`;
const accuracy = (screen) => Math.max(0.5, (screen.scaled ? 1.3 : 0.9) / screen.s).toFixed(1);

/** What was found, in words: lines for the screen, and numbered parts for the picture and the table. */
function describe(screen, found) {
  const t = number(screen);
  const { width: W, height: H } = screen;
  const { bottom, top } = found;
  const parts = [];
  const add = (name, b, text) => {
    parts.push({
      name,
      text,
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
      right: W - b.x - b.width,
      bottom: H - b.y - b.height,
      corner: b.corner ?? null,
      corners: b.corners ?? null,
      shape: b.shape ?? null,
      color: b.color ?? null,
    });
    return text;
  };
  const from = (b) =>
    Math.max(b.x, b.right) < 1
      ? 'over the full width'
      : near(b.x, b.right, 1.5)
        ? `${t(b.x)} from both sides`
        : b.x < b.right
          ? `${t(b.x)} from the left`
          : `${t(b.right)} from the right`;
  const edge = (e, where) =>
    [e.line ? `line ${t(e.line.thick)} thick ${where}, ${e.line.color}` : `no line ${where}`, e.shadow && `shadow ${where}`, e.colorChange === false && 'same colour as the page']
      .filter(Boolean)
      .join(', ');
  const tabs = (b) => (b.items ? `${b.items} items at equal distances` : b.groups === null ? 'its symbols are not measurable (uneven ground)' : null);
  const lines = { bottom: [], top: [], rows: [], more: [] };

  if (bottom.kind === 'attached') {
    const [below, name] = screen.platform === 'ios' ? [screen.safe.bottom, 'safe area'] : [bottom.system, 'bar of the system'];
    const safe = below ? ` (${t(bottom.height - below)} + ${t(below)} ${name})` : '';
    lines.bottom.push(
      add(
        bottom.items ? 'tab bar' : 'band at the bottom',
        bottom,
        [
          `a ${bottom.items ? 'bar' : 'band'} on the edge over the full width, ${t(bottom.height)} high${safe}`,
          bottom.corners && Math.min(...bottom.corners.slice(0, 2)) > 3 && `upper corners ${Math.round(bottom.corners[0])}`,
          edge(bottom, 'on top'),
          tabs(bottom) ?? 'no row of tabs in it: a bar for something else, or the last part of the page',
          bottom.color,
        ]
          .filter(Boolean)
          .join(', '),
      ),
    );
  } else if (bottom.kind === 'floating' || bottom.kind === 'box') {
    const what = bottom.kind === 'box' ? 'no bar found; a box' : 'a floating bar';
    lines.bottom.push(
      add(
        bottom.kind === 'box' ? 'box at the bottom' : 'floating bar',
        bottom,
        [
          `${what} ${size(bottom, t)}, ${corner(bottom)}`,
          `${t(bottom.x)} from the left, ${t(bottom.right)} from the right, ${t(bottom.bottom)} from the bottom`,
          bottom.kind === 'floating' && tabs(bottom),
          bottom.byOutline ? 'found by its outline: check it in the enlarged part' : bottom.color,
        ]
          .filter(Boolean)
          .join(', '),
      ),
    );
    for (const b of bottom.beside ?? []) lines.bottom.push(add('beside the bar', b, `beside it ${size(b, t)}, ${corner(b)}, gap ${t(b.gap)}, ${from(b)}`));
    if (bottom.above)
      lines.bottom.push(
        add('above the bar', bottom.above, `above it ${size(bottom.above, t)}, ${corner(bottom.above)}, gap ${t(bottom.y - bottom.above.y - bottom.above.height)}`),
      );
  } else
    lines.bottom.push(
      {
        keyboard: () => add('keyboard', bottom, `a keyboard, ${bottom.plate ? `${t(bottom.height)} high, ` : ''}keys ${size(bottom.key, t)}`),
        none: () => (bottom.system ? `no bar of the app found, only that of the system with three buttons, ${t(bottom.system)} high` : 'no bar found'),
        sheet: () => add('sheet or panel', bottom.sheet, `a sheet or a panel of the page stands at the lower edge, ${size(bottom.sheet, t)}; no bar is seen in it`),
        symbols: () =>
          `${bottom.items} symbols at equal distances near the lower edge, without a clear edge around them: ` +
          `a bar in the colour of the page, ${screen.platform === 'android' && bottom.items === 3 && !found.handle ? 'the three buttons of the system, ' : ''}or the last row of the page. Its height is not measurable`,
        unclear: () => 'not measurable: uneven ground (a picture or a gradient) and no edge that stands out. Look at the enlarged part',
      }[bottom.kind](),
    );
  // glass bars of iOS 26 stand 21 from the edge, nothing of Android stands in the area of the gesture line
  const area = screen.whole ? (screen.safe.bottom ?? 0) : 0;
  const low = [(bottom.kind === 'floating' || bottom.kind === 'box') && !bottom.items && bottom, ...found.boxes.filter((b) => b.width <= 100 && b.width >= 38 && b.y > H * 0.6)]
    .find((b) => b && b.height <= 100 && H - b.y - b.height < (screen.platform === 'ios' ? Math.min(area, 19) : area - 1) && H - b.y - b.height > 0.5);
  if (area && low)
    lines.bottom.push(
      `the ${low === bottom ? 'shape' : `button ${size(low, t)}`} reaches ${t(area - (H - low.y - low.height))} into the area of the ${screen.platform === 'ios' ? 'home line' : 'gesture line'} ` +
        `(${t(area)} high): the line lies over it, and a swipe up can start on it`,
    );
  if (bottom.kind === 'floating' && !bottom.selected && (bottom.items || bottom.byOutline))
    lines.bottom.push('no shape with a clear edge behind the selected item: a faint one is not measurable, look at the enlarged part');
  if (bottom.selected)
    lines.bottom.push(
      add(
        'selected tab',
        bottom.selected,
        [
          `selected tab ${size(bottom.selected, t)}`,
          corner(bottom.selected),
          ...(bottom.y === undefined ? [] : [`${t(bottom.selected.y - bottom.y)} inside the bar`]),
          bottom.selected.color,
        ].join(', '),
      ),
    );

  if (top.kind === 'edge') {
    const start = top.status ? ` (${t(top.status)} status bar + ${t(top.end - top.status)})` : '';
    const others = top.others.length ? `; other edges over the full width: ${top.others.map(t).join(' and ')} from the top` : '';
    lines.top.push(
      add(
        'band at the top',
        { x: 0, y: 0, width: W, height: top.end, color: top.color },
        `a band that ends ${t(top.end)} from the top${start}, ${edge(top, 'below')}, ${top.color}${others}`,
      ),
    );
  } else
    lines.top.push(
      top.kind === 'unclear' ? 'not measurable: uneven ground (a picture or a gradient) and no edge that stands out' : 'no band found that ends with a straight edge or a line',
    );
  for (const b of [...top.buttons].sort((m, n) => m.x - n.x).slice(0, 4))
    lines.top.push(add('button at the top', b, `button ${size(b, t)}, ${corner(b)}, ${from(b)}, ${t(b.y)} from the top, ${b.color}`));

  for (const r of found.rows) {
    const heights = r.heights?.length === 1 ? `${t(r.heights[0])}` : r.heights?.map(t).join(' / ');
    const [a, e] = r.lines ? [t(Math.max(0, r.lines.start)), t(Math.max(0, r.lines.end))] : [];
    const at =
      r.lines &&
      (near(a, e, 0.6)
        ? a > 1.2
          ? `lines end ${a} before both sides`
          : 'lines from side to side'
        : e < 1
          ? `lines begin ${a} from the left and run to the right side`
          : `lines from ${a} to ${e} before the right side`);
    const shape = r.shape === 'circle' ? 'round marks' : 'marks';
    const turn = r.corner === null ? 'corners not clear' : `corner ${Math.round(r.corner)}`;
    const sides = from({ ...r, right: W - r.x - r.width });
    const tall =
      r.what === 'marks' ? (r.n - 1) * r.heights[0] + r.height : ['cards', 'blocks', 'grid'].includes(r.what) ? r.n * r.height + (r.n - 1) * (r.gap ?? r.gapY ?? 0) : r.height;
    const text = {
      group: () => `${plural(r.n, 'row')} of ${heights}, together ${size(r, t)}, ${turn}, ${sides}, ${at}`,
      list: () => `${plural(r.n, 'row')} of ${heights} over the full width, ${at}`,
      lines: () => `one line every ${heights}, ${plural(r.n, 'row')} between them, ${at}`,
      grid: () => {
        const what = r.n > 1 ? `grid of ${r.columns} columns and ${r.n} rows` : `${r.columns} boxes side by side`;
        return `${what}, each ${size(r, t)}, ${turn}, ${r.n > 1 && r.gapY !== null ? `gaps ${t(r.gapX)} across and ${t(r.gapY)} down` : `gap ${t(r.gapX)}`}`;
      },
      blocks: () => `${r.n} rows of ${heights}, each a block of its own, ${t(r.gap)} apart, ${blockCorners(r)}${sides}`,
      cards: () => `${r.n} boxes ${size(r, t)}, ${turn}, gap ${t(r.gap)}`,
      marks: () => `${r.n} ${shape} ${size(r, t)}, one every ${heights}: rows ${heights} high`,
    }[r.what]();
    lines.rows.push(
      add(
        { group: 'group of rows', list: 'list', lines: 'list', grid: 'grid', cards: 'cards', blocks: 'rows as blocks', marks: 'marks of rows' }[r.what],
        { ...r, height: tall, width: r.what === 'grid' ? r.columns * r.width + (r.columns - 1) * r.gapX : r.width },
        text,
      ),
    );
  }
  for (const c of found.controls) lines.more.push(add(c.what, c, `${c.what} ${size(c, t)}, ${corner(c)}, ${c.what === 'switch' ? 'knob' : 'selected part'} ${size(c.knob, t)}`));
  // The rest: boxes that no line above has named, the largest first.
  const same = (a, b) => near(a.x, b.x, 1) && near(a.y, b.y, 1) && near(a.width, b.width, 2) && near(a.height, b.height, 2);
  const inRow = (b) =>
    found.rows.some((r) => ['grid', 'cards', 'blocks', 'marks'].includes(r.what) && near(b.width, r.width, 1.2) && near(b.height, r.height, 1.2)) ||
    found.controls.some((c) => same(b, c.knob));
  const isKey = (b) => bottom.kind === 'keyboard' && b.y > bottom.y - 1;
  const bars = [...(bottom.x === undefined ? [] : [bottom, ...(bottom.beside ?? [])]), ...top.buttons];
  const isSymbol = (b) => Math.max(b.width, b.height) < 30 && bars.some((bar) => inside(b, bar)); // the sheet of a calendar, a lens
  const isBand = (b) => Math.max(b.x, b.right) < 1 && bottom.kind === 'attached' && (b.y > bottom.y - 1.5 || (b.y < 1 && near(b.y + b.height, bottom.y, 1.5))); // a bar once more, or the page above it
  const rest = found.boxes.filter((b) => !parts.some((p) => same(b, p)) && !inRow(b) && !isKey(b) && !isSymbol(b) && !isBand(b));
  const named = parts.length;
  for (const b of rest) {
    const name = found.sheet && same(b, found.sheet) ? 'sheet or panel' : 'box';
    add(name, b, `${name} ${size(b, t)}, ${corner(b)}, ${from(b)}, ${b.color}`);
  }
  const { left, right, by, text } = found.margins;
  const own = by === 'text' ? 'text; letters begin about 1 after their margin' : by;
  const apart = text !== null && by !== 'text' && !near(text, left, 1.5) ? `; text begins at ${t(text)}` : '';
  const margins = left === null ? 'not measurable: nothing begins at a common line' : `left ${t(left)}${right === null ? '' : `, right ${t(right)}`} (${own})${apart}`;
  return { lines, parts, named, margins };
}

const unitOf = (screen) => (!screen ? 'px of the picture' : screen.unit === 'px' ? 'CSS px' : screen.unit);
const headline = (pic, screen) =>
  `${pic.w} × ${pic.h} px = ${screen.width} × ${screen.height} ${unitOf(screen)}, ${Number(screen.s.toFixed(3))} px per ${unitOf(screen)}` +
  `${screen.models || screen.source ? `: ${screen.models ?? screen.source}` : ''}${screen.scaled ? ', picture made smaller' : ''}`;

// ------------------------------------------------------------------------------------------------ one area: text on its ground

const verdictOf = (ratio) =>
  ratio >= 4.5 ? 'passes AA for all text' : ratio >= 3 ? 'only large text (24 px, or 18.66 px bold), icons and control borders' : 'too weak for text and for icons';
const ratioOf = (one, two) => contrast(...[one, two].map(([r, g, b]) => ({ r: r / 255, g: g / 255, b: b / 255, a: 1 })));

/**
 * Thin strokes in a JPG or in a smaller picture have no pixel in their own colour: a JPG keeps colour at half the resolution, a
 * smaller picture mixes ink and ground. But the mean of all pixels around the writing lies on the line from the ground to the
 * ink, and the brightness says how far the ink is away. Returns the likely colour and the contrasts between which the truth
 * lies: with known colours it did in 19 of 20 trials.
 */
function thinInk(colors, ground, strongest) {
  const way = [0, 1, 2].map((c) => colors.reduce((sum, o) => sum + o[c] - ground[c], 0));
  const all = Math.abs(light(way, 0));
  const steps = colors
    .map((o) => (light(o, 0) - light(ground, 0)) * Math.sign(light(way, 0)))
    .filter((v) => v > 12)
    .sort((a, b) => b - a);
  // Ink and ground are about equally bright: only their colour differs, and that is blurred.
  if (all < 0.3 * Math.hypot(...way) || steps.length < 6) return { color: strongest, sure: false, between: [1 / 1.5, 1.5].map((v) => ratioOf(strongest, ground) * v) };
  const top = (some) => {
    const list = steps.slice(0, Math.max(3, Math.ceil(steps.length * some)));
    return list.reduce((sum, v) => sum + v, 0) / list.length;
  };
  const at = (step) => ground.map((v, c) => Math.min(255, Math.max(0, v + (way[c] / all) * step)));
  const end = at(top(0.05) * 1.08);
  const full = light(end, 0) > 230 ? [255, 255, 255] : light(end, 0) < 25 ? [0, 0, 0] : end;
  return { color: at(top(0.2)), sure: false, between: [at(top(0.3) / 1.08), full].map((c) => ratioOf(c, ground)).sort((a, b) => a - b) };
}

/**
 * The writing in one area (px) with round corners, without the shapes in `skip`. The most common colour is the ground. Thin
 * strokes have blended edges, so the text colour comes from pixels whose neighbours are equal; without them it is the
 * strongest one, a lower limit.
 */
function inkOf(pic, [x, y, w, h], round = 0, skip = []) {
  const { d, w: W, soft, s } = pic;
  const at = (k) => ((y + Math.floor(k / w)) * W + x + (k % w)) * 4;
  const list = []; // the pixels inside the round corners
  for (let b = 0; b < h; b++)
    for (let a = 0; a < w; a++) {
      const p = round - Math.min(a, w - 1 - a);
      const q = round - Math.min(b, h - 1 - b);
      if (p > 0 && q > 0 && p * p + q * q > round * round) continue;
      if (!skip.some((o) => x + a >= o[0] - 2 && x + a <= o[0] + o[2] + 2 && y + b >= o[1] - 2 && y + b <= o[1] + o[3] + 2)) list.push(b * w + a);
    }
  const far = (i, c) => Math.max(Math.abs(d[i] - c[0]), Math.abs(d[i + 1] - c[1]), Math.abs(d[i + 2] - c[2]));
  const mean = (some) => [0, 1, 2].map((c) => some.reduce((sum, i) => sum + d[i + c], 0) / some.length);
  const count = new Map();
  for (const k of list) {
    const i = at(k);
    const c = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
    count.set(c, (count.get(c) ?? 0) + 1);
  }
  const [most] = [...count].reduce((best, e) => (e[1] > best[1] ? e : best));
  const seed = [most >> 16, (most >> 8) & 255, most & 255];
  const even = list.map(at).filter((i) => far(i, seed) <= (soft ? 6 : 3));
  const ground = soft ? mean(even) : seed;
  const part = even.length / list.length;
  if (part < 0.35) return { ground, share: part, even: false, inks: [], lines: [], shapes: [] };

  const off = new Uint8Array(w * h);
  const least = soft ? 28 : 12;
  for (const k of list) off[k] = far(at(k), ground);
  let ink = list.filter((k) => off[k] >= least);
  const beside = surroundings(off, w, h, least);
  const rest = ink.filter((k) => !beside[k]);
  const reaches = rest.length < ink.length;
  if (rest.length >= 6) ink = rest;
  // Rows with ink are lines of writing. A small gap belongs to a dot or to a mark above the letters.
  const per = new Uint32Array(h);
  const spans = [];
  for (const k of ink) per[Math.floor(k / w)]++;
  per.forEach((n, row) => {
    const last = spans.at(-1);
    if (n < 2) return;
    if (last && row - last[1] <= Math.max(1, 0.12 * (last[1] - last[0]))) last[1] = row + 1;
    else spans.push([row, row + 1]);
  });
  for (let n = spans.length - 2; n >= 0; n--) {
    const [dots, letters] = [spans[n], spans[n + 1]];
    const high = letters[1] - letters[0];
    if (dots[1] - dots[0] <= 0.35 * high && letters[0] - dots[1] <= 0.25 * high) spans.splice(n, 2, [dots[0], letters[1]]);
  }
  const inks = [];
  const lines = [];
  const shapes = [];
  let cuts = false;
  const scrap = ([from, to]) => spans.length > 1 && (from === 0 || to === h) && to - from <= Math.max(2, 1.3 * s); // of a line next to the area
  for (const [from, to] of spans.filter((o) => !scrap(o))) {
    const own = ink.filter((k) => k >= from * w && k < to * w);
    if (own.length < 6) continue;
    const strongest = own.reduce((m, k) => Math.max(m, off[k]), 0);
    const strong = own.filter((k) => off[k] >= strongest * 0.4);
    const [x0, x1, y0, y1] = strong.reduce(
      ([l, r, t, b], k) => [Math.min(l, k % w), Math.max(r, (k % w) + 1), Math.min(t, Math.floor(k / w)), Math.max(b, Math.floor(k / w) + 1)],
      [w, 0, h, 0],
    );
    const line = { x: x + x0, y: y + y0, width: x1 - x0, height: y1 - y0 };
    cuts ||= x0 === 0 || y0 === 0 || x1 === w || y1 === h;
    // Clean pixels: three of the four neighbours have the same colour. Where strokes are blended or 1 px thin, all four.
    const [equal, needed] = [soft ? Math.min(8, strongest * 0.08) : 3, pic.blurred || s < 1.5 ? 4 : 3];
    const kinds = [];
    const sides = (k) => [k % w > 0 ? k - 1 : -1, k % w < w - 1 ? k + 1 : -1, k - w, k + w];
    for (const k of own) {
      const i = at(k);
      if (sides(k).filter((n) => n >= 0 && n < w * h && jump(d, i, at(n)) <= equal).length < needed) continue;
      let kind = kinds.find((o) => far(i, o.first) <= 14);
      if (!kind && kinds.length < 60) kinds.push((kind = { first: [d[i], d[i + 1], d[i + 2]], all: [] }));
      kind?.all.push(i);
    }
    const clean = kinds
      .filter((o) => o.all.length >= Math.max(5, own.length * 0.015) && (!soft || Math.abs(light(o.first, 0) - light(ground, 0)) > 0.35 * far(o.all[0], ground)))
      .sort((p, q) => q.all.length - p.all.length)
      .slice(0, 3);
    const found = clean.map((o) => ({ color: mean(o.all), sure: true }));
    if (!clean.length) {
      const m = Math.ceil(2 * s);
      const around = (k) => k % w >= x0 - m && k % w < x1 + m && k >= (y0 - m) * w && k < (y1 + m) * w;
      const best = [...own].sort((p, q) => off[q] - off[p]).slice(0, Math.max(3, Math.ceil(own.length * (pic.blurred ? 0.05 : 0.01))));
      const color = mean(best.map(at));
      const colors = () => list.filter(around).map((k) => [d[at(k)], d[at(k) + 1], d[at(k) + 2]]);
      found.push(pic.blurred ? thinInk(colors(), ground, color) : { color, sure: false });
    }
    for (const o of found) o.ratio = ratioOf(o.color, ground);
    // A filled shape or a separator is no writing.
    const filled = strong.length > 0.7 * line.width * line.height && (Math.min(line.width, line.height) >= 10 * s || (line.height <= 1.4 * s + 1 && line.width >= 20 * s));
    if (filled) {
      const known = shapes.find((o) => near(o.width, line.width, s) && near(o.height, line.height, s) && jump([...o.color, ...found[0].color], 0, 3) <= 14);
      if (known) known.n++;
      else shapes.push({ ...line, ...found[0], n: 1 });
      continue;
    }
    lines.push(line);
    for (const o of found) if (!inks.some((k) => k.sure === o.sure && jump([...k.color, ...o.color], 0, 3) <= (o.sure ? 14 : 30))) inks.push(o);
  }
  // The same colour can be there twice, once in strokes that are too thin.
  const clear = inks.filter((o) => o.sure || !inks.some((k) => k.sure && jump([...k.color, ...o.color], 0, 3) <= 30));
  const all = lines.length ? lines : shapes;
  const left = Math.min(...all.map((l) => l.x));
  const right = Math.max(...all.map((l) => l.x + l.width));
  const written = all.length ? [left, all[0].y, right - left, all.at(-1).y + all.at(-1).height - all[0].y] : null;
  return { ground, share: part, even: true, inks: clear.slice(0, 5), more: clear.length > 5, reaches, cuts, lines, shapes, written };
}

/** What runs in from the border of an area is no writing: the page beside a round button, or the next card. Marks these pixels. */
function surroundings(off, w, h, least) {
  const mark = new Uint8Array(w * h);
  const pieces = [];
  const border = [];
  for (let a = 0; a < w; a++) border.push(a, (h - 1) * w + a);
  for (let b = 0; b < h; b++) border.push(b * w, b * w + w - 1);
  for (const start of border) {
    if (off[start] < least || mark[start]) continue;
    const all = [start];
    const touch = [0, 0, 0, 0];
    mark[start] = 1;
    for (let n = 0; n < all.length; n++) {
      const k = all[n];
      const a = k % w;
      const b = Math.floor(k / w);
      touch[0] += a === 0;
      touch[1] += b === 0;
      touch[2] += a === w - 1;
      touch[3] += b === h - 1;
      for (const m of [a > 0 ? k - 1 : -1, a < w - 1 ? k + 1 : -1, k - w, k + w])
        if (m >= 0 && m < w * h && !mark[m] && off[m] >= least) {
          mark[m] = 1;
          all.push(m);
        }
    }
    const corners = [0, w - 1, (h - 1) * w, w * h - 1].filter((k) => all.includes(k)).length;
    pieces.push({ all, corners, wide: Math.max(touch[0] / h, touch[1] / w, touch[2] / h, touch[3] / w) >= 0.4 });
  }
  const framed = pieces.reduce((sum, o) => sum + o.corners, 0) >= 3; // a letter can stand in one corner, not in three
  mark.fill(0);
  for (const { all, wide, corners } of pieces) if (wide || (framed && corners)) for (const k of all) mark[k] = 1;
  return mark;
}

/** One --area: the writing on its ground, the box around it or inside the area, and inner shapes with a ground of their own. */
function measureArea(pic, box, scale) {
  const s = scale ?? Math.max(1, Math.min(pic.w, pic.h) / 400);
  const [x, y, w, h] = box;
  const high = Math.round(70 * s);
  const wide = Math.round(420 * s);
  pic.s = s;
  const [x0, y0] = [Math.max(0, x - wide), Math.max(0, y - high)];
  const around = cut(pic, [x0, y0, Math.min(pic.w, x + w + wide) - x0, Math.min(pic.h, y + h + high) - y0]);
  const holds = ([a, b, c, e], [p, q, r, t], by) => p >= a - by && q >= b - by && p + r <= a + c + by && q + t <= b + e + by;
  const area = (b) => b.px[2] * b.px[3];
  const boxes = findBoxes(around, palette(around))
    .filter((b) => b.width >= 16 && b.height >= 12 && Math.min(b.x, b.y, b.right, b.bottom) > 0.7)
    .map((b) => ({ ...b, px: [x0 + b.x * s, y0 + b.y * s, b.width * s, b.height * s] }))
    .sort((m, n) => area(n) - area(m));
  // A filled box in the area (a button with some page around it): its writing stands on its own colour.
  const fill = boxes.find((b) => holds(box, b.px, Math.max(1.5, 1.2 * s)) && area(b) >= w * h * 0.35);
  const control = fill && controlsOf(boxes, []).find((c) => c.what === 'switch' && c.x === fill.x && c.y === fill.y);
  const by = Math.max(2, Math.round(1.5 * s));
  const places = [[box, 0]];
  if (fill)
    places.unshift([
      [fill.px[0] + by, fill.px[1] + by, fill.px[2] - 2 * by, fill.px[3] - 2 * by].map(Math.round),
      Math.max(0, Math.round(Math.max(...fill.corners.map((c) => c ?? 0)) * s) - by),
    ]);
  let ink = null;
  let inner = [];
  let within = false;
  for (const [place, round] of places) {
    ink = inkOf(pic, place, round);
    within = place !== box;
    inner = ink.even
      ? boxes.filter((b) => b !== fill && holds(place, b.px, 1.5) && area(b) < 0.8 * place[2] * place[3] && jump([...channels(b.color), ...ink.ground], 0, 3) > 3)
      : [];
    inner = inner.filter((b) => !inner.some((o) => o !== b && holds(o.px, b.px, 1.5) && area(o) > area(b)));
    if (inner.length)
      ink = inkOf(
        pic,
        place,
        round,
        inner.map((b) => b.px),
      );
    if (ink.written || inner.length) break;
  }
  let stands = within || control ? fill : null;
  if (!stands && ink.written) stands = boxes.findLast((b) => holds(b.px, ink.written, 1.5) && !holds(ink.written, b.px, 2)) ?? null;
  if (stands) {
    // the colour around the box, when it is the same on nearly all sides
    const [a, b, c, e] = stands.px;
    const out = Math.max(4, 3 * s);
    const spots = [0.2, 0.35, 0.5, 0.65, 0.8]
      .flatMap((q) => [
        [a - out, b + e * q],
        [a + c + out, b + e * q],
        [a + c * q, b - out],
        [a + c * q, b + e + out],
      ])
      .map((p) => p.map(Math.round))
      .filter(([p, q]) => p >= 0 && q >= 0 && p < pic.w && q < pic.h)
      .map(([p, q]) => (q * pic.w + p) * 4);
    const same = spots.map((i) => spots.filter((j) => jump(pic.d, i, j) <= 6)).sort((m, n) => n.length - m.length)[0];
    stands.around = same && same.length >= spots.length * 0.7 ? [0, 1, 2].map((k) => pic.d[same[0] + k]) : null;
  }
  return { box, ...ink, stands, within, inner, s, control: control ? { what: control.what, knob: control.knob } : null };
}

// ------------------------------------------------------------------------------------------------ pictures

const CSS = `*{box-sizing:border-box}body{margin:0;background:#fff;color:#111;font:15px/1.4 system-ui,sans-serif}main{padding:14px;width:max-content}
h1{font-size:17px;margin:0 0 10px}h2{font-size:15px;margin:16px 0 6px}canvas,svg{display:block}.row{display:flex;gap:18px;align-items:flex-start}
.look{display:grid;grid-template-columns:auto auto auto;width:max-content}.shot{position:relative}.shot svg{position:absolute;inset:0;overflow:visible}
ol{margin:12px 0 0;padding:0;list-style:none;width:460px}li{margin:0 0 8px;padding-left:32px;position:relative}
li b{position:absolute;left:0;width:20px;text-align:right;color:#e5007a;font-weight:600;font-variant-numeric:tabular-nums}
i{display:inline-block;width:1.1em;height:1.1em;border:1px solid #888;vertical-align:-3px;margin-right:6px}p{margin:4px 0;max-width:1100px}`;
const MARK = '#E5007A';
const SAFE = '#008FB3';

/** Draws HTML in the page that holds the decoded picture, fills every <canvas data-cut="x,y,width,height"> from it, and saves it. */
async function paint(page, file, html, quality) {
  const box = await page.evaluate(
    (css, html) => {
      document.documentElement.innerHTML = `<head><meta charset="utf-8"><style>${css}</style></head><body><main>${html}</main></body>`;
      for (const canvas of document.querySelectorAll('canvas')) {
        const [x, y, w, h] = canvas.dataset.cut.split(',').map(Number);
        const pen = canvas.getContext('2d');
        pen.imageSmoothingEnabled = canvas.width < w;
        pen.imageSmoothingQuality = 'high';
        pen.drawImage(window.shot, x, y, w, h, 0, 0, canvas.width, canvas.height);
      }
      const { width, height } = document.querySelector('main').getBoundingClientRect();
      return { width: Math.ceil(width), height: Math.ceil(height) };
    },
    CSS,
    html,
  );
  await page.screenshot({ path: file, clip: { x: 0, y: 0, ...box }, ...(quality ? { quality } : {}) });
}

/**
 * A ruler from `from` to `to` with k px on the sheet for one unit. steps = [short ticks, longer ticks, ticks with a number].
 * end: the numbers count from this place backwards (from the lower edge of the screen). marks: [place, text] of measured edges.
 */
function ruler(side, from, to, k, [small, middle, label], { end = null, marks = [] } = {}) {
  const deep = side === 'top' ? 26 : 44;
  const long = Math.round((to - from) * k);
  const out = [];
  const on = (v, step) => Math.abs(v / step - Math.round(v / step)) < 1e-6;
  const line = (at, size, color, wide = 1) =>
    (side === 'top' ? `<path d="M${at} ${deep}v${-size}"` : side === 'left' ? `<path d="M${deep} ${at}h${-size}"` : `<path d="M0 ${at}h${size}"`) +
    ` stroke="${color}" stroke-width="${wide}"/>`;
  const [first, last] = end === null ? [from, to] : [end - to, end - from];
  for (let n = Math.ceil(first / small - 1e-6); n * small <= last + 1e-6; n++) {
    const v = n * small;
    const at = ((end === null ? v : end - v) - from) * k;
    out.push(line(at.toFixed(1), on(v, label) ? 13 : on(v, middle) ? 8 : 4, '#444'));
    if (on(v, label))
      out.push(
        side === 'top'
          ? `<text x="${at.toFixed(1)}" y="10" text-anchor="middle">${Number(v.toFixed(2))}</text>`
          : `<text ${side === 'left' ? 'x="28" text-anchor="end"' : 'x="16"'} y="${(at + 4).toFixed(1)}">${Number(v.toFixed(2))}</text>`,
      );
  }
  let lowest = -99; // two edges close together: the lower label moves down, its tick stays
  for (const [place, text] of [...marks].sort((m, n) => m[0] - n[0])) {
    const at = (place - from) * k;
    if (at < 0 || at > long) continue;
    lowest = Math.max(at, lowest + 13);
    out.push(line(at.toFixed(1), 14, MARK, 2), `<text x="44" y="${(lowest + 4).toFixed(1)}" fill="${MARK}" font-weight="600">◂ ${escapeHtml(text)}</text>`);
  }
  const [w, h] = side === 'top' ? [long, deep] : [marks.length ? 174 : deep, long];
  return `<svg width="${w}" height="${h}" style="overflow:visible;font:11px system-ui,sans-serif">${out.join('')}</svg>`;
}

/** A part of the picture [x, y, width, height] in px, k px on the sheet for one unit, with rulers. */
function look(pic, [x, y, w, h], s, k, steps, { over = '', end = null, marks = [] } = {}) {
  const [W, H] = [Math.round((w / s) * k), Math.round((h / s) * k)];
  const empty = '<span></span>';
  return [
    `<div class="look">${empty}${ruler('top', x / s, (x + w) / s, k, steps)}${empty}${ruler('left', y / s, (y + h) / s, k, steps)}`,
    `<div class="shot"><canvas width="${W}" height="${H}" data-cut="${pic.x + x},${pic.y + y},${w},${h}"></canvas>${over && `<svg width="${W}" height="${H}">${over}</svg>`}</div>`,
    `${end === null && !marks.length ? empty : ruler('right', y / s, (y + h) / s, k, steps, { end, marks })}</div>`,
  ].join('');
}

const stepsFor = (k) => (k >= 9 ? [0.5, 1, 5] : k >= 2.4 ? [1, 5, 10] : k >= 1.6 ? [2, 10, 20] : gridFor(k));
const gridFor = (k) => (k >= 1.2 ? [8, 8, 40] : k >= 0.6 ? [8, 40, 80] : [40, 200, 200]); // ticks every 8 points, as designs are laid out

/** The whole picture with rulers, safe areas and the numbered parts beside it. */
async function drawOverview(page, file, pic, screen, words) {
  const { s, width: W } = screen;
  const H = Math.min(screen.height, W * 2.6);
  const k = Math.min(1360 / H, 1000 / W);
  const at = (v) => (v * k).toFixed(1);
  const over = [];
  const safe = (x1, y1, x2, y2) => over.push(`<path d="M${at(x1)} ${at(y1)}L${at(x2)} ${at(y2)}" stroke="${SAFE}" stroke-width="1.5" stroke-dasharray="7 5"/>`);
  const { top, bottom, left, right } = screen.safe;
  if (screen.whole) {
    if (top) safe(0, top, W, top);
    if (bottom) safe(0, screen.height - bottom, W, screen.height - bottom);
    if (left) safe(left, 0, left, H);
    if (right) safe(W - right, 0, W - right, H);
  }
  const list = words.parts
    .slice(0, Math.max(words.named, 14))
    .slice(0, 22)
    .filter((p) => p.y < H);
  const taken = [];
  list.forEach((p, n) => {
    let [x, y] = [Math.max(0, p.x * k) + 4, Math.max(0, p.y * k) + 13];
    while (taken.some(([a, b]) => Math.abs(a - x) < 20 && Math.abs(b - y) < 14)) x += 21;
    taken.push([x, y]);
    const [l, u, r, o] = [p.x, p.y, p.x + p.width, p.y + p.height].map((v) => v * k);
    const turn = [0, 1, 2, 3].map((i) => Math.min(p.corner ?? p.corners?.[i] ?? 0, p.height / 2) * k);
    // Each corner: its point, and the two directions in which its arc begins and ends.
    const outline = [
      [l, u, 0, 1, 1, 0],
      [r, u, -1, 0, 0, 1],
      [r, o, 0, -1, -1, 0],
      [l, o, 1, 0, 0, -1],
    ].map(([X, Y, ax, ay, bx, by], i) => {
      const [c, x0, y0, x1, y1] = [turn[i], X + ax * turn[i], Y + ay * turn[i], X + bx * turn[i], Y + by * turn[i]].map((v) => v.toFixed(1));
      return `${i ? 'L' : 'M'}${x0} ${y0}A${c} ${c} 0 0 1 ${x1} ${y1}`;
    });
    over.push(
      `<path d="${outline.join('')}Z" fill="none" stroke="${MARK}"/>`,
      `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="${MARK}" stroke="#fff" stroke-width="4" stroke-linejoin="round" paint-order="stroke" font-size="13" font-weight="600">${n + 1}</text>`,
    );
  });
  const names = list.map((p, n) => `<li><b>${n + 1}</b>${escapeHtml(p.text)}</li>`).join('');
  const notes = [
    `Rulers in ${unitOf(screen)} from the upper left corner, one tick every ${gridFor(k)[0]}.`,
    screen.whole && (top || bottom) && `Blue lines: ${screen.platform === 'android' ? 'where the bar of the system begins' : 'safe areas'}.`,
    screen.assumed && 'The scale is ASSUMED.',
    H < screen.height && `Only the first ${Math.round(H)} are shown.`,
  ]
    .filter(Boolean)
    .join(' ');
  const picture = look(pic, [0, 0, pic.w, Math.round(H * s)], s, k, gridFor(k), { over: over.join('') });
  const beside = `<div><p style="max-width:460px">${escapeHtml(notes)}</p><ol>${names}</ol></div>`;
  await paint(page, file, `<h1>${escapeHtml(pic.name)} · ${escapeHtml(headline(pic, screen))}</h1><div class="row">${picture}${beside}</div>`, 85);
}

/** The zones at the top and at the bottom enlarged, and both ends of the bar larger still, all with fine rulers. */
async function drawParts(page, file, pic, screen, found) {
  const { s, width: W, height: H } = screen;
  const { bottom, top } = found;
  const t = number(screen);
  const px = (v) => Math.round(v * s);
  const name = unitOf(screen);
  const zone = (title, y0, y1, marks, end = null) => {
    // a wide zone is cut into strips, so that it can be shown at the size of the picture or larger
    const fit = 1330 / pic.w;
    const times = fit >= 2 ? Math.floor(fit) : s >= 2.5 ? 1 : Math.max(1, fit);
    const strips = Math.max(1, Math.ceil((pic.w * times) / 1450));
    const k = s * times;
    const parts = [];
    for (let n = 0; n < Math.min(strips, 3); n++) {
      const x0 = Math.round((pic.w * n) / strips);
      const x1 = Math.round((pic.w * (n + 1)) / strips);
      parts.push(look(pic, [x0, px(y0), x1 - x0, Math.min(pic.h, px(y1)) - px(y0)], s, k, stepsFor(k), { marks: n ? [] : marks, end }));
    }
    return `<h2>${escapeHtml(title)} · ${Number(k.toFixed(2))} px per ${name}</h2>${parts.join('')}`;
  };
  const from = bottom.y !== undefined ? Math.max(0, Math.min(bottom.y, bottom.above?.y ?? Infinity) - 14) : Math.max(0, H - 120);
  const to = Math.min(H * 0.6, Math.max(top.end ?? 0, ...top.buttons.map((b) => b.y + b.height), (screen.safe.top ?? 24) + 48) + 14);
  const what = ['box', 'keyboard'].includes(bottom.kind) ? bottom.kind : 'bar';
  const below = [
    bottom.y !== undefined && [bottom.y, `${what} begins, ${t(bottom.height)} high`],
    bottom.y !== undefined && bottom.bottom > 1 && [H - bottom.bottom, `${what} ends`],
    bottom.selected && [bottom.selected.y, 'selected tab begins'],
    bottom.selected && [bottom.selected.y + bottom.selected.height, 'selected tab ends'],
    screen.whole && screen.safe.bottom && [H - screen.safe.bottom, screen.platform === 'android' ? 'system bar' : 'safe area'],
  ].filter(Boolean);
  const above = [
    top.end !== null && [top.end, 'band ends'],
    ...unique(top.buttons.flatMap((b) => [b.y, b.y + b.height]).map(t)).map((v) => [v, 'button']),
    screen.whole && screen.safe.top && [screen.safe.top, 'status bar ends'],
  ].filter(Boolean);
  const html = [`<h1>${escapeHtml(pic.name)} · enlarged. Rulers in ${name}, from the upper left corner of the picture. Pink: edges that were measured.</h1>`];
  html.push(zone('Top', 0, to, above));
  if (screen.unit !== 'px' || bottom.kind !== 'none') html.push(zone('Bottom, the right ruler counts from the lower edge', from, H, below, H));
  if (bottom.y !== undefined && bottom.height < 140 && W > 90) {
    const wide = 76;
    const times = Math.max(1, Math.floor(620 / (wide * s)));
    const k = s * times;
    const y0 = Math.max(0, bottom.y - 8);
    const y1 = Math.min(H, bottom.y + bottom.height + 8);
    const ends = [Math.max(0, bottom.x - 8), Math.max(0, Math.min(W - wide, bottom.x + bottom.width + 8 - wide))];
    const parts = ends.map((x) => look(pic, [px(x), px(y0), Math.min(pic.w - px(x), px(wide)), Math.min(pic.h, px(y1)) - px(y0)], s, k, stepsFor(k)));
    html.push(`<h2>Both ends of the ${what} · ${Number(k.toFixed(2))} px per ${name}</h2><div class="row">${parts.join('')}</div>`);
  }
  await paint(page, file, html.join(''), 85);
}

/** One --zoom, as large as a sheet allows. Without a known scale the rulers count px of the picture. */
async function drawZoom(page, file, pic, screen, box) {
  const s = screen?.s ?? 1;
  const unit = unitOf(screen);
  const times = Math.min(1440 / box[2], 1300 / box[3], (16 * (screen ? 1 : 3)) / s);
  const k = s * (times >= 1 ? Math.floor(times) : times);
  const steps =
    !screen || k < 2.4
      ? ([
          [1, 5, 10],
          [2, 10, 20],
          [5, 10, 50],
          [10, 50, 100],
          [50, 100, 500],
        ].find(([small, , label]) => small * k >= 3 && label * k >= 28) ?? [100, 500, 1000])
      : stepsFor(k);
  const title = `${pic.name} · ${box.join(',')} px · ${Number(k.toFixed(2))} px per ${unit}. Rulers in ${unit}: left and top from the upper left corner of the picture, right from its lower edge.`;
  await paint(page, file, `<h1>${escapeHtml(title)}</h1>${look(pic, box, s, k, steps, { end: pic.h / s })}`, 88);
}

/** One --area as an exact PNG with its colours. Dashed: what was measured as writing. Blue: shapes with a ground of their own. */
async function drawArea(page, file, pic, screen, area, text) {
  const [x, y, w, h] = area.box;
  const s = screen?.s ?? 1;
  const times = Math.min(1200 / w, 700 / h, 12);
  const k = s * (times >= 1 ? Math.floor(times) : times);
  const outline = ([p, q, r, t], style) => `<rect x="${((p - x) / s) * k}" y="${((q - y) / s) * k}" width="${(r / s) * k}" height="${(t / s) * k}" fill="none" ${style}/>`;
  const over = [
    area.written ? outline(area.written, `stroke="${MARK}" stroke-dasharray="4 3"`) : '',
    ...area.inner.map((b) => outline(b.px, `stroke="${SAFE}" stroke-width="2"`)),
  ].join('');
  const colors = [['ground', area.ground], ...area.inks.map((o) => ['text', o.color])]
    .map(([name, c]) => `<span style="margin-right:22px"><i style="background:${hex(...c)}"></i>${name} ${hex(...c)}</span>`)
    .join('');
  const picture = look(pic, area.box, s, k, !screen || k < 2.4 ? [5, 10, 50] : stepsFor(k), { over });
  const words = text.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
  await paint(page, file, `<h1>${escapeHtml(pic.name)} · area ${area.box.join(',')} px</h1>${picture}<p>${colors}</p>${words}`);
}

// ------------------------------------------------------------------------------------------------ output

function areaText(pic, screen, area) {
  const per = screen?.s ?? 1;
  const t = (px) => (screen ? number(screen) : Math.round)(px / per);
  const unit = unitOf(screen);
  const paper = hex(...area.ground);
  const lines = [];
  if (area.control) {
    // a control has no writing: its track against the page, and its knob against the track
    const { what, knob } = area.control, track = area.stands;
    const against = (a, b) => `${pic.soft ? 'about ' : ''}${ratioText(ratioOf(channels(a), b))}`;
    return [
      `A ${what}: ${t(track.px[2])} × ${t(track.px[3])} ${unit}, at ${track.px.map(Math.round).join(',')} px`,
      `Track   ${track.color}${track.around ? `: ${against(track.color, track.around)} against ${hex(...track.around)} around it` : ''}`,
      `Knob    ${t(knob.px[2])} × ${t(knob.px[3])} ${unit}, ${knob.color}: ${against(knob.color, channels(track.color))} against the track`,
      '3:1 is needed for whatever shows that it is a control, and whether it is on. A switch that the system draws is not the app\'s to change.',
    ];
  }
  if (!area.even)
    return [
      `Not measurable: the ground is not one colour (the most common one, ${paper}, covers only ${share(area.share)}): a picture or a gradient. ` +
        'Look at the enlarged area, and measure the lightest and the darkest place behind the text one by one.',
    ];
  const ratio = (r) => (pic.soft ? `about ${r.toFixed(1)}:1` : ratioText(r));
  const says = ({ sure, ratio: r, between }) => {
    if (sure && pic.soft && verdictOf(r / 1.1) !== verdictOf(r * 1.1)) return `${ratio(r)}, too near to a limit for a lossy picture: ask for the PNG`;
    if (sure) return `${ratio(r)}, ${verdictOf(r)} (${pic.soft ? 'the strokes have clean pixels: right to about a tenth' : 'sure: the strokes have clean pixels'})`;
    if (between) {
      const [from, to] = between.map((v) => v.toFixed(1));
      const span = from === to ? '' : `somewhere from ${from} to ${to}, `;
      const verdict = verdictOf(between[0]) === verdictOf(between[1]) ? verdictOf(r) : 'no verdict';
      return `about ${r.toFixed(1)}:1, ${span}${verdict} (not sure: a JPG or a smaller picture changes thin strokes)`;
    }
    return `at least ${ratio(r)}, ${r >= 4.5 ? verdictOf(r) : 'no verdict'} (not sure: the strokes are too thin for a clean pixel, the real colour can be stronger)`;
  };
  if (area.within) lines.push(`The area holds a filled box: what is in it was measured against ${paper}, the colour of the box.`);
  if (!area.written) lines.push(`Nothing is written on the ground ${paper}.`);
  const faint = (ink) => ink.ratio < 1.3 && area.inks.some((o) => o.ratio > 2);
  area.inks.forEach((ink, n) => {
    const text = faint(ink) ? `${ratio(ink.ratio)}, a shadow or a pale mark, or writing that nobody can read` : says(ink);
    lines.push(`${n ? 'Also   ' : 'Colours'} ${hex(...ink.color)} on ${paper}: ${text}`);
  });
  if (area.more) lines.push('There are more colours: choose a smaller area.');
  if (area.lines.length) {
    const high = Math.max(...area.lines.map((l) => l.height)) / per;
    const heights = distinct(
      area.lines.map((l) => t(l.height)),
      0.6,
    );
    const written = `${plural(area.lines.length, 'line')}, written on ${t(area.written[2])} × ${t(area.written[3])}`;
    lines.push(`Letters ${heights.slice(0, 4).join(', ')} ${unit} high from the highest to the lowest ink, ${written}`);
    // The height says something about the type size when equal lines are there and none of them is cut or a single symbol.
    if (screen && !area.cuts && area.lines.every((l) => l.width > 1.5 * l.height && l.height / per > high / 1.36)) {
      const [tails, none] = [high / 0.95, high / 0.745].map(Math.round); // from words in four typefaces, right to about 1
      const which = heights.length > 1 ? 'as high as the highest' : 'of this height';
      lines.push(`        Latin text ${which} is set in about ${tails} ${unit} if it has letters with tails (g, p, y), in about ${none} if not`);
    }
  }
  const needs = '3:1 is needed when only the shape shows that it is a control';
  for (const o of area.shapes.filter((v) => v.height > 2 * area.s || v.ratio >= 1.15).slice(0, 3)) {
    const [name, why] = o.height <= 2 * area.s ? ['Line    ', 'a separator needs no contrast'] : ['Shape   ', `filled, no writing; ${needs}`];
    lines.push(`${name}${t(o.width)} × ${t(o.height)} ${unit}${o.n > 1 ? `, ${o.n} times` : ''}, ${hex(...o.color)}: ${ratio(o.ratio)} against ${paper} (${why})`);
  }
  if (area.stands) {
    const b = area.stands;
    const radius = b.corner === 0 ? 'square corners' : b.corner === null ? 'corners not clear' : `corner ${Math.round((b.corner * area.s) / per)}`;
    const around = b.around ? `, ${ratio(ratioOf(channels(b.color), b.around))} against ${hex(...b.around)} around it (${needs})` : '';
    lines.push(`Box     ${t(b.px[2])} × ${t(b.px[3])} ${unit}, ${radius}, ${b.color}, at ${b.px.map(Math.round).join(',')} px${around}`);
  }
  if (area.inner.length) {
    const list = area.inner.slice(0, 4).map((b) => `${t(b.px[2])} × ${t(b.px[3])} ${b.color} (--area ${b.px.map(Math.round).join(',')})`);
    const more = area.inner.length > 4 ? ` and ${area.inner.length - 4} more` : '';
    lines.push(`Inside stand shapes with a ground of their own, not measured here: ${list.join(', ')}${more}`);
  }
  if (area.cuts) lines.push('What is written touches the edge of the area and may be cut: choose a larger one.');
  else if (area.reaches) lines.push('The area reaches over the edge of its ground. If the numbers look wrong, choose a smaller one.');
  return lines;
}

/** --area and --zoom: only these places are measured and drawn. */
async function onePlace(page, pic, screen, places, base, save) {
  const text = [
    screen ? `${pic.name}: ${headline(pic, screen)}` : `${pic.name}: ${pic.w} × ${pic.h} px. The scale is not known, so sizes are in px of the picture (give --width).`,
  ];
  if (screen?.assumed) text.push(`  ! ${screen.notes[0]}`);
  if (pic.soft && places.some(([option]) => option === '--area')) text.push('  A JPG or a lossy WebP: every colour can be off by some steps. Near a limit ask for the PNG.');
  pic.blurred = pic.soft || Boolean(screen?.scaled);
  const done = [];
  const count = { '--area': 0, '--zoom': 0 };
  const per = screen?.s ?? 1;
  for (const [option, given] of places) {
    const box = readBox(given, option, pic, screen?.s);
    const n = ++count[option];
    const shown = (file) => path.relative(process.cwd(), file);
    if (option === '--zoom') {
      const file = save(`${base}-zoom-${n}.jpg`);
      await drawZoom(page, file, pic, screen, box);
      text.push(`Zoom ${n}: ${box.join(',')} px → ${shown(file)}`);
      done.push({ zoom: box, file: path.basename(file) });
      continue;
    }
    const area = measureArea(pic, box, screen?.s);
    const lines = areaText(pic, screen, area);
    const file = save(`${base}-area-${n}.png`);
    await drawArea(page, file, pic, screen, area, lines);
    text.push(`Area ${n}: ${box.join(',')} px → ${shown(file)}`, ...lines.map((line) => `  ${line}`));
    // Cut and not rounded: 4.496 must not read 4.5.
    const ink = ({ color, ratio, sure, between }) => ({ color: hex(...color), ratio: Math.floor(ratio * 100) / 100, sure, between });
    const px = (b) => b.px.map(Math.round);
    done.push({
      area: box,
      even: area.even,
      ground: hex(...area.ground),
      text: area.inks.map(ink),
      letters: area.lines.map((l) => l.height / per),
      written: area.written ?? null,
      shapes: area.shapes.map((o) => ({ width: o.width / per, height: o.height / per, ...ink(o) })),
      box: area.stands ? { px: px(area.stands), corner: area.stands.corner === null ? null : (area.stands.corner * area.s) / per, color: area.stands.color } : null,
      inside: area.inner.map((b) => ({ px: px(b), color: b.color })),
      cut: Boolean(area.cuts),
      file: path.basename(file),
    });
  }
  return { pic, screen, places: done, text };
}

const SIGNS = { ios: ['of iOS 26 or later', 'of the look before iOS 26'], android: ['of the current Material 3', 'of older Material'] };
const signText = (screen, { signs, rows }) =>
  !rows.length ? null : `Signs: ${signs.now} ${SIGNS[screen.platform][0]}, ${signs.before} ${SIGNS[screen.platform][1]}, ${signs.own} own.`;
const HINT = 'A hint, no verdict: one sign says little, three of one kind say much. Equal numbers do not prove a system part; the code or the accessibility tree does.';
const SOURCE = {
  ios: "Apple prints none of these sizes: they were measured by others on a device with iOS 26.5 and in Apple's own pictures.",
  android: "The sizes of Material 3 and Material 2 come from Google's component code.",
};

/** The lines for the screen. brief: 0 = everything, 1 = bars, rows and signs, 2 = one line. */
function report(pic, screen, words, compared, brief) {
  const out = [`${pic.name}: ${headline(pic, screen)}`];
  const { bottom, top, rows, more } = words.lines;
  const row = (name, list) => list.forEach((text, n) => out.push(`  ${(n ? '' : name).padEnd(9)} ${text}`));
  if (brief < 2) for (const note of screen.notes) out.push(`  ! ${note}`);
  else if (screen.assumed) out[0] += ' (scale ASSUMED)';
  if (!brief) out.push(`  Edges are right to about ${accuracy(screen)} ${unitOf(screen)}, corners to about 2.`);
  if (brief < 2) {
    row('Bottom', brief ? bottom.slice(0, 1) : bottom);
    row('Top', brief ? top.slice(0, 2) : top);
    row('Rows', rows.slice(0, brief ? 1 : 6));
  }
  if (!brief) {
    row('Controls', more.slice(0, 4));
    out.push(`  Margins   ${words.margins}`);
    const rest = words.parts.length - words.named;
    if (rest) out.push(`  Boxes     ${rest} more: numbered in the picture, sizes in the table`);
  }
  if (!brief && compared.rows.length) {
    out.push('', '  Compared with the system');
    const wide = Math.max(...compared.rows.map((r) => r.part.length));
    for (const r of compared.rows.slice(0, 14)) {
      const good = r.sign === 'now' || r.part === 'colour' || r.verdict.startsWith('matches');
      out.push(`    ${r.part.padEnd(wide)}  ${r.measured}  →  ${r.verdict}${good ? '' : ` (now: ${r.now})`}`);
    }
  }
  const signs = signText(screen, compared);
  if (signs) out.push(`  ${signs}${brief ? '' : ` ${HINT}`}`);
  return out;
}

function markdown(pic, screen, found, words, compared, names) {
  const t = number(screen);
  const cell = (v) => String(v).replace(/\|/g, '\\|');
  const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`), ''];
  const { lines } = words;
  const out = [
    `# Measured: ${pic.name}`,
    '',
    `${headline(pic, screen)}. Edges are right to about ${accuracy(screen)}, corners to about 2.`,
    '',
    ...screen.notes.map((n) => `- ${n}`),
    ...(screen.notes.length ? [''] : []),
    ...names.map((n) => `![${n}](${encodeURI(n)})`),
    '',
  ];
  if (compared.rows.length)
    out.push(
      '## Compared with the system',
      '',
      ...table(
        ['Part', 'Measured', screen.platform === 'ios' ? 'iOS 26 and later' : 'Material 3 now', 'Before', 'Says'],
        compared.rows.map((r) => [r.part, r.measured, r.now, r.before, r.verdict]),
      ),
      signText(screen, compared),
      HINT,
      SOURCE[screen.platform],
      '',
    );
  const { top, bottom, left, right } = screen.safe;
  if (screen.platform === 'ios' && screen.whole && (top || bottom)) {
    const sides = left && left === right ? `, ${left} at both sides` : right ? `, ${right} at the right` : '';
    const older = screen.pad
      ? ' (iPadOS 26 and later, in a window that fills the screen; 24 at the top before)'
      : screen.landscape
        ? ' (iOS 26 and later; 21 at the bottom before)'
        : '';
    const round = screen.corner ? `; the display has corners of ${screen.corner}` : '';
    out.push(`Safe areas of this device: ${top ?? 'not known'} at the top, ${bottom ?? 'not known'} at the bottom${sides}${older}${round}.`, '');
  }
  out.push(
    '## What stands where',
    '',
    ...['bottom', 'top', 'rows', 'more'].flatMap((key) => lines[key].map((text) => `- ${{ bottom: 'Bottom', top: 'Top', rows: 'Rows', more: 'Control' }[key]}: ${text}`)),
    `- Margins: ${words.margins}`,
    ...(found.handle ? [`- Bar of the system at the lower edge: ${size(found.handle, t)}, ${t(found.handle.bottom)} above the edge`] : []),
    '',
  );
  if (words.parts.length)
    out.push(
      '## Parts',
      '',
      `Numbers as in the overview. All values in ${unitOf(screen)}.`,
      '',
      ...table(
        ['No.', 'Part', 'Left', 'Top', 'Width', 'Height', 'To the right', 'To the bottom', 'Corner', 'Colour'],
        words.parts
          .slice(0, 60)
          .map((p, n) => [
            n + 1,
            p.name,
            t(p.x),
            t(p.y),
            t(p.width),
            t(p.height),
            t(p.right),
            t(p.bottom),
            p.shape === 'circle'
              ? 'round'
              : p.corner === null
                ? p.corners
                  ? p.corners.map((c) => (c === null ? '?' : Math.round(c))).join(' / ')
                  : 'not clear'
                : Math.round(p.corner),
            p.color ?? '',
          ]),
      ),
    );
  const wide = found.lines.filter((l) => l.width >= 40).slice(0, 40);
  if (wide.length)
    out.push(
      '## Thin lines',
      '',
      ...table(
        ['From the top', 'From', 'To', 'Thick', 'Colour'],
        wide.map((l) => [t(l.y), t(l.x), t(l.end), t(l.thick), l.color]),
      ),
    );
  out.push(
    '## Colours',
    '',
    ...table(
      ['Colour', 'Share of the picture'],
      found.colors.map((c) => [c.hex, share(c.share)]),
    ),
  );
  return `${out.join('\n').trim()}\n`;
}

const MOST = 16e6; // pixels that are measured at once: a page of five phone screens
const tidy = (value) => JSON.parse(JSON.stringify(value, (key, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)));

function numberOf(text, option, least, most) {
  if (text === undefined) return undefined;
  const value = Number(text);
  if (!(value >= least && value <= most)) throw new UserError(`${option} needs a number from ${least} to ${most}, not "${text}".`);
  return value;
}

await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        platform: { type: 'string' },
        width: { type: 'string' },
        density: { type: 'string' },
        crop: { type: 'string' },
        area: { type: 'string', multiple: true },
        zoom: { type: 'string', multiple: true },
        out: { type: 'string', default: 'ux-audit/measure' },
        json: { type: 'boolean' },
        browser: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    throw new UserError(error.message);
  }
  const { values, positionals } = parsed;
  const { platform, out } = values;
  if (values.help || !positionals.length) {
    console.log(
      fs
        .readFileSync(new URL(import.meta.url), 'utf8')
        .match(/\/\*\*([\s\S]*?)\*\//)[1]
        .replace(/^ \* ?/gm, '')
        .trim(),
    );
    return values.help ? 0 : 2;
  }
  const asked = { platform, width: numberOf(values.width, '--width', 100, 8000), density: numberOf(values.density, '--density', 80, 900), cropped: Boolean(values.crop) };
  if (platform && !['ios', 'android', 'web'].includes(platform)) throw new UserError(`--platform is ios, android or web, not "${platform}".`);
  if (asked.width && asked.density) throw new UserError('Give --width or --density, not both: each of them names the scale.');
  if (asked.density && platform && platform !== 'android') throw new UserError('--density is for Android. For an iPhone, an iPad or a web page give --width.');
  const places = ['area', 'zoom'].flatMap((name) => (values[name] ?? []).map((text) => [`--${name}`, text]));
  if (places.length && positionals.length > 1) throw new UserError('--area and --zoom belong to one picture: name only that one.');
  if (!values.json) resultPath(out);

  // One bad picture among several is named in its place, and the others are measured.
  const guard = async (file, work) => {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof UserError) || positionals.length === 1) throw error;
      return { file, problem: error.message };
    }
  };
  const files = [];
  for (const file of positionals) files.push(await guard(file, () => load(file)));
  if (files.every((o) => o.problem)) throw new UserError(files.map((o) => o.problem).join('\n✖ '));

  const taken = new Set();
  const results = [];
  const browser = await launch({ browser: values.browser });
  try {
    const page = await browser.newPage({ width: 1600, height: 900 });
    try {
      fs.mkdirSync(out, { recursive: true });
      fs.accessSync(out, fs.constants.W_OK);
    } catch (error) {
      throw new UserError(`--out ${out} is no folder that can be written to (${error.code}).`);
    }
    for (const file of files)
      results.push(
        file.problem
          ? file
          : await guard(file.file, async () => {
              if (!values.json) console.error(`… ${file.name}`);
              let pic = await decode(page, file);
              if (values.crop) pic = cut(pic, readBox(values.crop, '--crop', pic, null));
              const { name: stem } = path.parse(file.name);
              let base = stem;
              for (let n = 2; taken.has(base); n++) base = `${stem}-${n}`;
              taken.add(base);
              const screen = scaleOf(pic, asked);
              const save = (name) => path.join(out, name);
              if (places.length) return onePlace(page, pic, screen.ask ? null : screen, places, base, save);
              if (screen.ask) throw new UserError(screen.ask);
              const rows = Math.floor(MOST / pic.w);
              const rest = pic.h - rows;
              if (rest > 0) {
                const platform = screen.platform === 'ios' ? '' : ` --platform ${screen.platform}`;
                const next = `--crop ${pic.x},${pic.y + rows},${pic.w},${Math.min(rows, rest)} --width ${screen.width}${platform}`;
                pic = cut(pic, [0, 0, pic.w, rows]);
                Object.assign(screen, {
                  height: tenth(rows / screen.s),
                  whole: false,
                  notes: [...screen.notes, `A long picture: only its first ${rows} px were measured. For the next part: ${next}`],
                });
              }
              pic.s = screen.s;
              let found = measure(pic, screen);
              const read = screen.assumed && densityFrom(screen, found);
              if (read) {
                Object.assign(screen, scaleOf(pic, { platform: 'android', density: read.density }), {
                  by: read.name,
                  source: `density ${read.density}, read from the ${read.name}`,
                  notes: [
                    `The scale rests on the ${read.name} being Android's own, ${read.size} dp. If the app draws another one, every number below is wrong by the same share. ` +
                      'Make sure with --density <number of "adb shell wm density"> or --width <dp>.',
                  ],
                });
                pic.s = screen.s;
                found = measure(pic, screen);
              }
              const words = describe(screen, found);
              const compared = compare(screen, found);
              const names = [`${base}.md`, `${base}-overview.jpg`, `${base}-parts.jpg`];
              await drawOverview(page, save(names[1]), pic, screen, words);
              await drawParts(page, save(names[2]), pic, screen, found);
              fs.writeFileSync(save(names[0]), markdown(pic, screen, found, words, compared, names.slice(1)));
              return { pic, screen, found, words, compared, files: names };
            }),
      );
  } finally {
    await browser.close();
  }

  const good = results.filter((r) => !r.problem).length;
  const where = path.relative(process.cwd(), path.resolve(out)) || '.';
  if (values.json) {
    console.log(
      JSON.stringify(
        tidy(
          results.map((r) => {
            if (r.problem) return { file: path.basename(r.file), problem: r.problem };
            if (r.places) return { file: r.pic.name, screen: r.screen, places: r.places };
            const { bottom, top, rows, margins, controls, colors } = r.found;
            return {
              file: r.pic.name,
              px: [r.pic.w, r.pic.h],
              screen: r.screen,
              bottom,
              top,
              rows,
              margins,
              controls,
              parts: r.words.parts,
              colors,
              compared: r.compared.rows,
              signs: r.compared.signs,
              files: r.files,
            };
          }),
        ),
        null,
        2,
      ),
    );
    return good ? 0 : 2;
  }
  const brief = good > 8 ? 2 : good > 2 ? 1 : 0;
  const text = [];
  for (const r of results) {
    if (r.problem) text.push(`✖ ${r.problem}`);
    else if (r.places) text.push(...r.text);
    else text.push(...report(r.pic, r.screen, r.words, r.compared, brief), ...(brief ? [] : [`→ ${path.join(where, r.files[0])}, ${r.files[1]}, ${r.files[2]}`, '']));
  }
  if (brief) text.push('', HINT, `→ ${where}: for each picture <name>.md with all numbers, <name>-overview.jpg and <name>-parts.jpg`);
  console.log(text.join('\n').trim());
  return good ? 0 : 2;
});
