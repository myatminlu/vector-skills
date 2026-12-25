/**
 * Contact sheets: many pictures in one, so that they can be looked at in one go. The browser draws them, because it sets
 * every script correctly and needs no fonts in ffmpeg.
 *
 * Shared by several skills in this collection. Edit the canonical copy (skills/ui-ux-audit/scripts/lib/sheet.mjs)
 * and run `python3 scripts/validate-skills.py --sync`.
 *
 *   await drawSheets(browser, { folder: 'out', name: 'states', title: 'Every state', columns: 4, rows: 3,
 *     cells: [{ image: 'out/a.png', badge: '1', text: 'home', note: 'taps a book' }] });
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// White paper and grey words: the only colours on a sheet are those of the pictures. These pages also go to clients.
const CSS = `body{margin:0;padding:16px;background:#fff;color:#1c1c1c;font:15px/1.35 system-ui}h1{font-size:19px;font-weight:600;margin:0 0 12px}
main{display:grid;gap:18px 16px;align-items:start}figure{margin:0;min-width:0}img{max-width:100%;display:block}main:not(.own) img{width:100%;outline:1px solid #d9d9d9}
.clear img{background:repeating-conic-gradient(#8a8f98 0 25%,#b9bdc4 0 50%) 0/24px 24px}
figcaption{padding:5px 0;overflow-wrap:anywhere}b{font-weight:600;font-variant-numeric:tabular-nums;margin-right:8px}i{color:#5c5c5c;font-style:normal}`;

/**
 * One cell = { image, badge, text, note }; image is the path of a picture. ownSize shows pictures at their real size in
 * place of filling the column; clear puts a chequered ground behind transparent ones. Returns the names of the files it
 * wrote: states.jpg, or states-1.jpg, states-2.jpg … when `rows` rows do not hold every cell.
 */
export async function drawSheets(browser, { folder, name, title, cells, columns, rows = 100, width = 1600, quality = 86, ownSize = false, clear = false, css = '' }) {
  if (!cells.length) return [];
  fs.mkdirSync(folder, { recursive: true });
  const page = await browser.newPage({ width, height: 900 });
  const names = [];
  try {
    const size = columns * rows;
    for (let i = 0; i < cells.length; i += size) {
      const base = cells.length > size ? `${name}-${i / size + 1}` : name;
      const html = path.join(folder, `.${base}.html`);
      const figures = cells.slice(i, i + size).map(({ image, badge, text = '', note }) => `<figure><img src="${pathToFileURL(path.resolve(image)).href}"><figcaption>${badge === undefined ? '' : `<b>${escapeHtml(badge)}</b>`}${escapeHtml(text)}${note ? `<br><i>${escapeHtml(note)}</i>` : ''}</figcaption></figure>`);
      fs.writeFileSync(html, `<!doctype html><meta charset="utf-8"><title>${escapeHtml(title ?? base)}</title><style>${CSS}${css}</style>${title ? `<h1>${escapeHtml(title)}</h1>` : ''}<main class="${ownSize ? 'own ' : ''}${clear ? 'clear' : ''}" style="grid-template-columns:repeat(${columns},1fr)">${figures.join('')}</main>`);
      try {
        await page.goto(html, { settle: 0 });
        const height = await page.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height));
        await page.screenshot({ path: path.join(folder, `${base}.jpg`), clip: { x: 0, y: 0, width, height }, quality });
      } finally {
        fs.rmSync(html, { force: true });
      }
      names.push(`${base}.jpg`);
    }
    return names;
  } finally {
    await page.close();
  }
}
