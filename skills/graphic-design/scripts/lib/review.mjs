/**
 * Draws the sheets an agent or a person looks at before anyone else sees the work: one piece in all the ways people meet
 * it, and all formats of a job side by side.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { tallScript } from './measure.mjs';
import { escapeHtml } from './sheet.mjs';

// What a person without green or red receptors sees (Machado, Oliveira and Fernandes 2009), the numbers Chrome uses too.
const SIGHT = {
  green: '0.367322 0.860646 -0.227968 0 0  0.280085 0.672501 0.047413 0 0  -0.011820 0.042940 0.968881 0 0  0 0 0 1 0',
  red: '0.152286 1.052583 -0.204868 0 0  0.114503 0.786281 0.099216 0 0  -0.003882 -0.048116 1.051998 0 0  0 0 0 1 0',
};
const FILTERS = `<svg width="0" height="0" style="position:absolute">${Object.entries(SIGHT).map(([name, values]) => `<filter id="${name}"><feColorMatrix values="${values}"/></filter>`).join('')}</svg>`;

const CSS = `*{box-sizing:border-box}body{margin:0;padding:22px;width:1500px;background:#d4d4d0;color:#1c1c1a;font:15px/1.35 system-ui,sans-serif}
h1{font-size:19px;margin:0 0 14px;font-weight:650}main{display:flex;flex-wrap:wrap;gap:22px;align-items:flex-start}figure{margin:0;position:relative}
figcaption{padding-top:6px}b{font-weight:650}img{display:block;width:100%}.clear img{background:repeating-conic-gradient(#8c8c8c 0 25%,#a6a6a6 0 50%) 0/20px 20px}
.over{position:absolute;left:0;top:0;width:100%;overflow:visible}.crop{overflow:hidden;position:relative;background:#fff}.crop img{position:absolute;max-width:none}
.crops{display:grid;gap:12px;max-width:480px}.crops figcaption{padding-top:3px}
.ranks{width:480px}.ranks ol{margin:8px 0 0;padding:0;list-style:none}.ranks li{margin:0 0 5px;padding-left:52px;text-indent:-52px}.ranks li b{display:inline-block;width:52px;text-indent:0}
.feed{display:flex;flex-wrap:wrap;gap:4px;background:#fff;padding:4px}.feed img{object-fit:cover}`;

export const CLOSE = [470, 350]; // pixels of one close view

/** Draws one HTML sheet and writes it as a JPEG. */
export async function drawHtml(browser, file, body, { width = 1500, quality = 88 } = {}) {
  const page = await browser.newPage({ width, height: 900 });
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'review-'));
  try {
    const html = path.join(folder, 'sheet.html');
    fs.writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>${CSS}body{width:${width}px}</style>${FILTERS}${body}`);
    await page.goto(html, { settle: 0 });
    const height = await page.evaluate(async () => { await Promise.all([...document.images].map((image) => image.decode().catch(() => {}))); return Math.ceil(document.body.getBoundingClientRect().height); });
    await page.screenshot({ path: file, clip: { x: 0, y: 0, width, height }, quality });
    return file;
  } finally {
    await page.close();
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

const frameOf = (thin) => (box, colour, extra = '') => `<rect x="${box.x}" y="${box.y}" width="${Math.max(0, box.width)}" height="${Math.max(0, box.height)}" fill="none" stroke="${colour}" stroke-width="${thin * 1.4}" ${extra}/>`;

/** What the printer cuts away or the platform covers, as shapes over the artwork. `thin` is the width of a hair in its pixels. */
function zones({ board: { width, height }, trim, inside }, form, thin) {
  const frame = frameOf(thin);
  const around = (box) => `M0 0H${width}V${height}H0ZM${box.x} ${box.y}V${box.y + box.height}H${box.x + box.width}V${box.y}Z`;
  const ring = ({ x, y, width: across }, colour, extra = '') => `<circle cx="${x + across / 2}" cy="${y + across / 2}" r="${across / 2}" fill="none" stroke="${colour}" stroke-width="${thin * 1.4}" ${extra}/>`;
  const parts = [];
  if (form.round) parts.push(`<path fill-rule="evenodd" d="M0 0H${width}V${height}H0ZM${trim.x} ${trim.y + trim.height / 2}a${trim.width / 2} ${trim.width / 2} 0 1 0 ${trim.width} 0a${trim.width / 2} ${trim.width / 2} 0 1 0 ${-trim.width} 0Z" fill="#e5007a" fill-opacity=".16"/>`, ring(trim, '#e5007a'), ring(inside, '#0077ff', `stroke-dasharray="${thin * 5}"`));
  else if (form.mm) parts.push(`<path d="${around(trim)}" fill="#e5007a" fill-opacity=".16"/>`, frame(trim, '#e5007a'), frame(inside, '#0077ff', `stroke-dasharray="${thin * 5}"`));
  else if (form.safe.some(Boolean)) parts.push(`<path d="${around(inside)}" fill="#0077ff" fill-opacity=".18"/>`, frame(inside, '#0077ff', `stroke-dasharray="${thin * 5}"`));
  if (form.circle && !form.round) parts.push(ring({ x: (width - form.circle * width) / 2, y: (height - form.circle * width) / 2, width: form.circle * width }, '#0077ff', `stroke-dasharray="${thin * 5}"`));
  for (const [zone, colour] of [[form.crop, '#8a5a00'], [form.covered, '#0077ff']]) if (zone) { const [x, y, w, h] = zone.box; parts.push(frame({ x: x * width, y: y * height, width: w * width, height: h * height }, colour, `stroke-dasharray="${thin * 2}"`)); }
  return parts;
}

/** The zones, and a numbered frame around every fault, drawn over the artwork. */
function overlay(result, form) {
  const { board: { width, height }, faults, lines } = result;
  const thin = width / 400;
  const frame = frameOf(thin);
  const parts = zones(result, form, thin);
  const size = Math.max(width, height) / 42;
  const meet = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const [labels, words] = [[], lines.map((line) => line.ink ?? line.drawn ?? line.box)];
  faults.forEach(({ box, level }, i) => {
    if (!box) return;
    const colour = level === 'fault' ? '#d0021b' : '#b85c00';
    // What sticks out is framed up to the edge, or the frame lies over the next picture of the sheet.
    const [left, top] = [Math.min(width - 4 * thin, Math.max(thin, box.x - thin)), Math.min(height - 4 * thin, Math.max(thin, box.y - thin))];
    const [right, bottom] = [Math.max(left + 3 * thin, Math.min(width - thin, box.x + box.width + thin)), Math.max(top + 3 * thin, Math.min(height - thin, box.y + box.height + thin))];
    // The number stands beside the frame, where it hides neither words nor another number.
    const room = size * (i > 8 ? 1.5 : 1);
    const places = [0, 1, 2, 3].flatMap((k) => [[left - room, top + k * size], [left + k * room, top - size], [right, top + k * size], [left + k * room, bottom]]).map(([x, y]) => ({ x, y, width: room, height: size }));
    const cost = (place) => (place.x < 0 || place.y < 0 || place.x + room > width || place.y + size > height ? 100 : 0) + labels.filter((one) => meet(one, place)).length * 50 + words.filter((one) => meet(one, place)).length;
    const label = places.reduce((best, place) => (cost(place) < cost(best) ? place : best));
    labels.push(label);
    parts.push(frame({ x: left, y: top, width: right - left, height: bottom - top }, colour), `<rect x="${label.x}" y="${label.y}" width="${room}" height="${size}" fill="${colour}"/><text x="${label.x + size * 0.22}" y="${label.y + size * 0.8}" font-family="Arial, sans-serif" font-weight="700" font-size="${size * 0.85}" fill="#fff">${i + 1}</text>`);
  });
  return `<svg class="over" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">${parts.join('')}</svg>`;
}

/** One piece: marked, as large as people see it, tiny, without its words, squinted at, grey, for colour-blind eyes, its weakest text, and one language at a time. */
export async function reviewSheet(browser, file, { picture, wordless, readers = [], result, form, title, beside = [], clear = false }) {
  const { board, lines, trim } = result;
  const link = (name) => pathToFileURL(path.resolve(name)).href;
  const src = link(picture);
  const ratio = trim.width / trim.height;
  /** The piece as people get it: on paper without the strip that is cut away, and round if it is cut to a circle. */
  const image = (width, style = '', from = src) => {
    const zoom = width / trim.width;
    return `<div style="position:relative;overflow:hidden;${form.circle === 1 ? 'border-radius:50%;' : ''}width:${width}px;height:${Math.round(width / ratio)}px"><img src="${from}" style="position:absolute;max-width:none;width:${board.width * zoom}px;left:${-trim.x * zoom}px;top:${-trim.y * zoom}px;${style}"></div>`;
  };
  const figure = (width, inner, words) => `<figure style="width:${Math.max(150, Math.round(width))}px" class="${clear ? 'clear' : ''}">${inner}<figcaption>${words}</figcaption></figure>`;
  const wide = Math.round(Math.min(ratio > 2.6 ? 1456 : ratio > 1.15 ? 900 : 620, 800 * ratio));
  const life = Math.round(trim.width * form.seen);
  const seen = Math.round(Math.min(life, ratio > 2.6 ? 1456 : ratio > 1.15 ? 534 : 620, 800 * ratio));
  const small = Math.round(Math.min(280, 420 * ratio));
  const tiny = Math.round(Math.min(200, 420 * ratio));
  const zones = [form.mm && 'pink = cut away, blue = keep words inside', !form.mm && form.safe.some(Boolean) && 'blue = covered by the app', form.crop && `brown = ${form.crop.label}`, form.covered && `blue frame = ${form.covered.label}`, form.circle && !form.round && 'blue circle = never cut off'].filter(Boolean).join(', ').replace(/^./, (first) => first.toUpperCase());
  const cells = [
    figure(wide, `<img src="${src}" style="width:${wide}px">${overlay(result, form)}`, `<b>Marked.</b> ${[result.faults.some(({ box }) => box) && 'Numbers are explained in the terminal', zones].filter(Boolean).join('. ') || 'Nothing to mark'}.`),
    figure(seen, image(seen), life > seen ? `<b>Smaller than life</b> (${Math.round((seen / life) * 100)}%).` : `<b>${form.mm ? `As from ${form.distance} m.` : `${life} px, as people see it.`}</b> ${lines.length ? 'Can you read all of it without trying?' : 'Can you tell what it is?'}`),
  ];
  if (tiny < seen) cells.push(figure(tiny, image(tiny), '<b>Tiny.</b> Still clear what it is about?'));
  if (wordless && !clear) cells.push(figure(tiny, image(tiny, '', link(wordless)), '<b>Without words.</b> Which noun comes to mind? Is it the subject?'));
  if (form.small) cells.push(figure(form.small, image(form.small), `<b>${form.small} px,</b> its smallest place.`));
  cells.push(
    figure(small, image(small, `filter:blur(${(small / 45).toFixed(1)}px)`), '<b>Squint.</b> What is seen first? Is it the right thing?'),
    figure(small, image(small, 'filter:grayscale(1)'), '<b>Grey.</b> Does the order of importance hold without colour?'),
    figure(small, image(small, 'filter:url(#green)'), '<b>Green-blind.</b> Is anything told by colour alone?'),
    figure(small, image(small, 'filter:url(#red)'), '<b>Red-blind.</b>'),
  );
  // What is read first is what is largest. The list shows at once when a fact people act on comes last.
  const ranks = [];
  for (const line of [...lines].sort((a, b) => b.size - a.size)) {
    const rank = ranks.find(({ size }) => line.size > size * 0.95);
    if (rank) rank.words.push(line.text.trim()); else ranks.push({ size: line.size, words: [line.text.trim()] });
  }
  const brief = (words) => { const text = [...new Set(words)].join(' · '); return text.length > 70 ? `${text.slice(0, 68)}…` : text; };
  if (ranks.length > 1) cells.push(`<div class="ranks"><b>By size.</b> Is this the order of importance in the brief?<ol>${ranks.slice(0, 8).map(({ size, words }) => `<li><b>${Math.round((100 * size) / ranks[0].size)}%</b>${escapeHtml(brief(words))}</li>`).join('')}</ol></div>`);
  const weakest = lines.map((line) => ({ ...line, ink: line.ink ?? line.drawn })).filter(({ ink, contrast: ratioOf }) => ink && ratioOf).sort((a, b) => Math.min(a.contrast / 4.5, a.shown / 12) - Math.min(b.contrast / 4.5, b.shown / 12)).slice(0, 3);
  const crops = weakest.map((line) => {
    const { ink, spot } = line;
    const usual = form.mm ? 2 : 1;
    const zoom = Math.min(usual, 130 / (line.upright ? ink.height : Math.min(ink.width, ink.height)));
    const [w, h] = [Math.min(ink.width * zoom + 40, 480), Math.min(ink.height * zoom + 40, 170)];
    // Around the weakest letter, but never beyond the line.
    const start = (from, long, middle, room) => Math.max(from - 20 / zoom, Math.min(from + long + (20 - room) / zoom, (middle ?? from) - room / 2 / zoom)) * zoom;
    return figure(w, `<div class="crop" style="width:${w}px;height:${h}px"><img src="${src}" style="width:${board.width * zoom}px;left:${-start(ink.x, ink.width, spot?.x, w)}px;top:${-start(ink.y, ink.height, spot?.y, h)}px"></div>`, `${clear ? '' : `${line.contrast.toFixed(1)}:1, `}${form.mm ? `${Math.round(line.size * 7.5) / 10} pt` : `${Math.round(line.shown)} px as seen`}${zoom < usual ? `, here at ${Math.round(zoom * 100)}%` : ''}`);
  });
  if (crops.length) cells.push(`<div class="crops"><b>Weakest text, ${form.mm ? 'twice life size' : 'pixel by pixel'}.</b> Are the letters clean?${crops.join('')}</div>`);
  // A fact that stands in one language only is invisible to whoever reads both.
  for (const { reader, picture: alone, words } of clear ? [] : readers) {
    const name = reader === 'Latin' ? 'Latin letters' : words.map(tallScript).find(Boolean) ?? 'the other script';
    cells.push(figure(tiny, image(tiny, '', link(alone)), `<b>Only ${name}.</b> What, when, where, how much: is all of it here?<div style="margin-top:5px">${escapeHtml([...new Set(words)].join(' · '))}</div>`));
  }
  if (beside.length) {
    const own = image(200);
    const others = beside.map((other) => `<img src="${link(other)}" style="width:200px;height:${Math.round(200 / Math.min(1.6, Math.max(0.7, ratio)))}px">`);
    cells.push(figure(620, `<div class="feed">${[...others.slice(0, 1), own, ...others.slice(1)].join('')}</div>`, '<b>In company.</b> Which one is looked at first, and is this one still itself?'));
  }
  return drawHtml(browser, file, `<h1>${escapeHtml(title)}</h1><main>${cells.join('')}</main>`);
}

/** Small places of a piece, four times as large as people see them, with the lines of the printer or the platform. */
export function closeSheet(browser, file, { title, shots, result, form }) {
  return drawHtml(browser, file, `<h1>${escapeHtml(title)}</h1><main>${shots.map(({ picture, box, words }) => `<figure style="width:${CLOSE[0]}px"><img src="${pathToFileURL(path.resolve(picture)).href}"><svg class="over" viewBox="${box.x} ${box.y} ${box.width} ${box.height}" style="overflow:hidden">${zones(result, form, box.width / CLOSE[0]).join('')}</svg><figcaption><b>${escapeHtml(words)}</b></figcaption></figure>`).join('')}</main><p>Do things that belong together really meet? Does a shape end just before the cut or just inside a zone?</p>`);
}

/** Every format of a job in one picture, to see whether they are one family and none is only a crop. Nothing is enlarged. */
export function overviewSheet(browser, file, { title, cells }) {
  const wide = cells.filter(({ ratio }) => ratio > 1.4).length; // several wide pieces stand two or three in a row
  const row = (1450 - 22 * (cells.length - 1)) / cells.reduce((sum, { ratio }) => sum + ratio, 0); // so high that all stand in one row
  const [most, tall] = [wide > 6 ? 470 : wide > 1 ? 717 : 1456, cells.length > 4 ? 340 : row > 400 ? Math.min(520, row) : 520];
  return drawHtml(browser, file, `<h1>${escapeHtml(title)}</h1><main style="align-items:${cells.some(({ wordless }) => wordless) ? 'flex-start' : 'flex-end'}">${cells.map(({ picture, wordless, words, ratio, high }) => {
    const height = Math.min(tall, high, (ratio > 1.4 ? most : 1456) / ratio);
    const image = (name, share) => `<img src="${pathToFileURL(path.resolve(name)).href}" style="width:${Math.round(height * ratio * share)}px">`;
    return `<figure style="width:${Math.max(Math.round(height * ratio), 130)}px">${image(picture, 1)}<figcaption>${escapeHtml(words)}</figcaption>${wordless ? `<div style="margin-top:12px">${image(wordless, 0.35)}</div><figcaption>Without words: which noun?</figcaption>` : ''}</figure>`;
  }).join('')}</main>`);
}
