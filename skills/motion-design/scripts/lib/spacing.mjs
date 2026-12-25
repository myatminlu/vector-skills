/**
 * The spacing picture of an animator: a dot for every frame on the way of each thing that moves, and below it how far it goes in
 * each frame. Close dots are slow, wide gaps are fast. Used by motion-check.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { workFolder } from './scene.mjs';
import { escapeHtml } from './sheet.mjs';

const COLOURS = ['#2f81f7', '#e5007a', '#1a9e5a', '#d97706', '#8b5cf6', '#0ea5b7'];

/**
 * moves come from movementsOf in track.mjs; ground is a picture of the end; first is the number of the first frame when only a part
 * was recorded. Writes <name>-spacing.png with the largest movements.
 */
export async function spacingSheet(browser, { folder, name, moves, fps, width, height, ground, first = 0 }) {
  const chosen = [...moves].sort((a, b) => b.travel - a.travel).slice(0, COLOURS.length).sort((a, b) => a.from - b.from);
  const wide = Math.min(1200, (900 * width) / height);
  const scale = wide / width;
  const tall = height * scale;
  const parts = chosen.map((move, i) => {
    const colour = COLOURS[i];
    const points = move.path.map(([x, y]) => [x * scale, y * scale]);
    // What only grows or shrinks in its place is drawn as its outlines.
    if (Math.max(...points.map(([x, y]) => Math.hypot(x - points[0][0], y - points[0][1]))) < 4) return move.boxes.map((box) => `<rect x="${box[0] * scale}" y="${box[1] * scale}" width="${Math.max(0, box[2] - box[0]) * scale}" height="${Math.max(0, box[3] - box[1]) * scale}" fill="none" stroke="${colour}" stroke-opacity=".55"/>`).join('');
    // A number where there is room for one, beside the way and not on it: the way back has its numbers on the other side.
    let last = null;
    const label = ([x, y], k) => {
      if (last && Math.hypot(x - last[0], y - last[1]) < 28) return '';
      last = [x, y];
      const [p, q] = [points[Math.max(0, k - 1)], points[Math.min(points.length - 1, k + 1)]];
      const across = Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]);
      const side = (across ? q[0] < p[0] : q[1] < p[1]) ? -1 : 1;
      return across ? `<text x="${x.toFixed(1)}" y="${(y + (side > 0 ? -10 : 20)).toFixed(1)}" text-anchor="middle">${first + move.from + k}</text>` : `<text x="${(x + side * 10).toFixed(1)}" y="${(y + 5).toFixed(1)}" text-anchor="${side > 0 ? 'start' : 'end'}">${first + move.from + k}</text>`;
    };
    return `<polyline points="${points.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${colour}" stroke-opacity=".5"/>${points.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="${colour}" stroke="#fff"/>`).join('')}${points.map(label).join('')}`;
  });
  const lanes = chosen.map((move, i) => {
    const top = i * 74;
    const bar = Math.min(26, 900 / move.steps.length);
    return `<g transform="translate(0 ${top})"><rect width="14" height="14" y="4" fill="${COLOURS[i]}"/><text x="22" y="16">${escapeHtml(move.name.slice(0, 60))} · ${Math.round(move.travel)} px in ${((move.to - move.from) / fps).toFixed(2)} s · largest step ${Math.round(move.share * 100)} %</text>${move.steps.map((value, k) => `<rect x="${(k * bar).toFixed(1)}" y="${(62 - (value / move.largest) * 38).toFixed(1)}" width="${Math.max(1, bar - 2).toFixed(1)}" height="${Math.max(1, (value / move.largest) * 38).toFixed(1)}" fill="${COLOURS[i]}"/>`).join('')}</g>`;
  });
  fs.mkdirSync(folder, { recursive: true });
  const page = await browser.newPage({ width: Math.ceil(Math.max(wide, 940)) + 32, height: 900 });
  const html = path.join(workFolder(), 'spacing.html');
  try {
    fs.writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:16px;background:#23262b;color:#fff;font:15px system-ui;width:max-content}h1{font-size:19px;margin:0 0 12px}
      main{position:relative;width:${wide}px;height:${tall}px;background:#fff;overflow:hidden;border-radius:6px}main img{width:100%;height:100%;opacity:.35;display:block}main svg{position:absolute;inset:0}
      main text{font:600 13px system-ui;fill:#111;stroke:#fff;stroke-width:3px;paint-order:stroke}section{margin-top:16px}section text{fill:#fff;font:14px system-ui}</style>
      <h1>${escapeHtml(name)} · spacing · one dot for each frame at ${fps} fps, the numbers are frames</h1><main><img src="${pathToFileURL(path.resolve(ground)).href}"><svg width="${wide}" height="${tall}">${parts.join('')}</svg></main>
      <section><svg width="920" height="${chosen.length * 74}">${lanes.join('')}</svg></section>`);
    await page.goto(pathToFileURL(html).href, { settle: 50 });
    const box = await page.evaluate(() => { const { width: w, height: h } = document.body.getBoundingClientRect(); return { x: 0, y: 0, width: Math.ceil(w), height: Math.ceil(h) }; });
    await page.screenshot({ path: path.join(folder, `${name}-spacing.png`), clip: box });
  } finally {
    await page.close();
  }
  return `${name}-spacing.png`;
}
