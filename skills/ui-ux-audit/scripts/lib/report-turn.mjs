/** Where the paper of the report turns. Both functions run inside the browser, on the page as it will be printed. */

/** The sheet, and what is left of it between the margins, in CSS pixels. */
export const PAPER = { a4: { size: 'A4', view: [657, 968] }, letter: { size: 'letter', view: [679, 902] } };

/** The findings whose pictures need less paper below the text than beside it. */
export function picturesBelow() {
  return [...document.querySelectorAll('article:has(.side)')].filter((article) => {
    const side = article.querySelector('.side');
    const [before, high] = [article.offsetHeight, side.offsetHeight];
    article.querySelector('.now').after(side);
    side.className = 'figures';
    const after = article.offsetHeight;
    article.firstElementChild.after(side);
    side.className = 'side';
    return high > 640 || after < before - 24;
  }).map((article) => article.id.slice(2));
}

/**
 * Decides where the printed pages end. Every place where one may end has a price, and the cheapest way through the whole
 * report wins: few pages, a finding torn only when much paper would stay empty, and no title, picture or single line left
 * alone. Where a page is only a little too long, its pictures give way by a tenth or a fifth.
 */
export function turnPages(height) {
  const root = document.documentElement;
  const box = (el) => el.getBoundingClientRect();
  const room = height - 3; // the printer rounds, and a line that does not fit would stand alone on the next page
  const stops = [];
  const add = (el, price, { again = 0, of } = {}) => stops.push({ el, price, again, of, top: box(el).top });

  for (const el of document.querySelectorAll('.facts, .answers dl > div + div')) add(el, 120);
  let details = 0;
  for (const [i, section] of document.querySelectorAll('main > section').entries()) {
    // What comes first belongs on the first page when there is room; the findings like to begin on a fresh one.
    if (section.matches('.details')) { add(section, details ? 0 : -40); details += 1; } else add(section, i === 0 ? 60 : 0);
    if (section.matches('.whole') && box(section).height < room) continue;
    for (const el of section.querySelectorAll(':scope > .row + .row, :scope > .figures + .row')) add(el, 60);
    for (const el of section.querySelectorAll(':scope > * + h3')) add(el, 20);
    if (section.matches('.end')) for (const el of section.querySelectorAll('li + li')) add(el, 120);
    for (const table of section.querySelectorAll(':scope > table')) {
      const lines = [...table.querySelectorAll('tbody > tr')];
      const again = table.tHead ? box(table.tHead).height : 0;
      lines.forEach((line, n) => { if (n > 1 && n < lines.length - 1 && !lines[n - 1].matches('.group')) add(line, line.matches('.group') ? 20 : 70, { again }); });
    }
  }
  for (const article of document.querySelectorAll('.details > article')) {
    const { top, bottom, height: whole } = box(article);
    if (article.previousElementSibling?.matches('article')) add(article, 0);
    // The title, what happens now and the pictures belong together, as long as they fit on a page.
    const now = article.querySelector('.now') ?? article.firstElementChild;
    const together = [article.querySelector('.now + .figures'), article.querySelector('.side'), now].filter(Boolean).map((el) => box(el).bottom);
    const from = [Math.max(...together), box(now).bottom, box(article.firstElementChild).bottom].find((end) => end - top < height * 0.9);
    for (const part of [...article.children].slice(1)) {
      const lines = box(part).height > 150 && !part.matches('.now') ? [...part.querySelectorAll('li + li, .by + .by, tbody tr + tr')] : [];
      for (const el of [part, ...lines]) if (box(el).top >= from) add(el, (el === part ? 45 : 110) + 100 * Math.max(0, 1 - whole / height) + (bottom - box(el).top < 100 ? 150 : 0), { of: article.id.slice(2) });
    }
  }

  // Where everything stands while the pictures keep their size, and where when all of them are smaller.
  stops.sort((a, b) => a.top - b.top);
  const LEVELS = [{ fit: 1, price: 0 }, { fit: 0.9, price: 20 }, { fit: 0.8, price: 50 }];
  const shown = [...document.querySelectorAll('figure')].map((el) => ({ el, top: box(el).top, own: Number(el.style.getPropertyValue('--own')), name: el.dataset.name }));
  // A picture that was wider on the screen cannot be read any more when it is narrower than four centimetres.
  const tiny = () => shown.map(({ el, own }) => { const { width } = box(el); return width < 150 && own > width * 1.6 ? width : 0; });
  for (const level of LEVELS) {
    root.style.setProperty('--fit', level.fit);
    level.tiny = tiny();
    // How many pictures, from the first page down to each stop, would become too small only at this size.
    level.lost = [0, ...stops.map(({ top }) => shown.filter((one, n) => one.top < top && level.tiny[n] && !LEVELS[0].tiny[n]).length), shown.filter((_, n) => level.tiny[n] && !LEVELS[0].tiny[n]).length];
    const main = box(document.querySelector('main'));
    level.tops = [main.top, ...stops.map(({ el }) => box(el).top)];
    level.ends = [main.top, ...stops.map(({ el }) => box(el).top - (Number.parseFloat(getComputedStyle(el).marginTop) || 0)), main.bottom];
  }
  root.style.removeProperty('--fit');
  stops.unshift({ again: 0 });
  stops.push({ price: 0 });
  const best = [{ cost: 0 }];
  for (let i = 1; i < stops.length; i += 1) {
    best[i] = { cost: Infinity };
    for (let from = i - 1; from >= 0; from -= 1) {
      const used = LEVELS.map(({ tops, ends }) => (ends[i] - tops[from] + stops[from].again) / room);
      if (Math.min(...used) > 1 && from < i - 1) break;
      const n = used.findIndex((part, level) => part <= 1 && LEVELS[level].lost[i] === LEVELS[level].lost[from]);
      const cost = best[from].cost + stops[i].price + (n < 0 ? 5000 : 100 + LEVELS[n].price + (i < stops.length - 1 ? 300 * (1 - used[n]) ** 2 : 0));
      if (cost < best[i].cost) best[i] = { cost, from, level: Math.max(n, 0), sheets: n < 0 ? Math.ceil(used[0]) : 1, used: used[Math.max(n, 0)] };
    }
  }

  // Back along the way that won, then down it: the page of everything, and how large its pictures are.
  const way = [];
  for (let i = stops.length - 1; i > 0; i = best[i].from) way.unshift(best[i]);
  let pages = 0;
  const pictures = [...document.querySelectorAll('.figures, .side')];
  const isBefore = (one, other) => one === other || !!(one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING);
  for (const { from, level, sheets } of way) {
    const start = stops[from].el;
    if (start) {
      start.classList.add('turn');
      if (stops[from].of) start.querySelector(':scope > .k')?.setAttribute('data-of', stops[from].of);
      for (const el of pictures) if (isBefore(start, el)) el.style.removeProperty('--fit');
    }
    if (level) for (const el of pictures) if (!start || isBefore(start, el)) el.style.setProperty('--fit', LEVELS[level].fit);
    for (const cell of document.querySelectorAll('[data-page-of]')) {
      const target = document.getElementById(cell.dataset.pageOf);
      if (target && (!start || isBefore(start, target))) cell.textContent = pages + 1;
    }
    pages += sheets;
  }
  const small = shown.flatMap(({ name }, n) => (LEVELS[0].tiny[n] ? `${name}: ${Math.round((LEVELS[0].tiny[n] / 96) * 25.4)} mm wide on paper` : []));
  return { pages, small, last: way.at(-1).used };
}
