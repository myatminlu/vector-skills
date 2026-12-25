/**
 * One screen of a prototype in one state and one view: photographed and measured. And the same screen in all the widths
 * between the phone and the wide window. Used by prototype-check.mjs; what is measured comes from measure.mjs.
 *
 * A signal is { kind, place, what, detail, where }: what is wrong with which part, and in which view, if not the first one.
 */
import { sleep } from './browser.mjs';
import { fontsUsed, HABITS, LAST_RESORT, LOWEST_LINE, measure, prepare, sweep, tallScript, textContrast, unnamed } from './measure.mjs';
import { nativeSigns } from './native.mjs';

/** What a page of a prototype needs besides its own styles: without this mark the clock and the home line of the phone are drawn. */
export const UNFRAMED = 'html[data-unframed]::before,html[data-unframed]::after,html[data-unframed] body::before,html[data-unframed] dialog::after{visibility:hidden!important}';
const PLACEHOLDER = /lorem ipsum|\btodo\b|\btbd\b|placeholder|john doe|jane doe|example\.com|\bfoo\b|\bxxx+\b|untitled|your (text|title|heading) here|item \d+$|^(title|heading|subtitle|label|button|description)$/i;

/** Runs inside the page: words of controls and headings that carry no data-t. Titles and names out of the data are left alone. */
function readWords() {
  const screen = document.querySelector('[data-screen]:not([hidden])');
  const fixed = new Set();
  for (const el of screen.querySelectorAll('button,nav a,a.button,label,legend,th,option,summary,[role=tab],.hint,.error')) {
    if (!el.checkVisibility()) continue;
    for (const node of el.childNodes) if ((node.nodeType === 3 || node.localName === 'whole-text') && /\p{L}{2}/u.test(node.textContent) && !el.closest('[data-t]')) fixed.add(node.textContent.trim().slice(0, 40));
    for (const child of el.querySelectorAll('span,b,strong')) if (!child.childElementCount && /\p{L}{2}/u.test(child.textContent) && !child.closest('[data-t]')) fixed.add(child.textContent.trim().slice(0, 40));
  }
  for (const el of screen.querySelectorAll('[placeholder]:not([data-t-placeholder]),[aria-label]:not([data-t-aria-label])')) if (el.checkVisibility()) fixed.add((el.getAttribute('placeholder') ?? el.getAttribute('aria-label')).slice(0, 40));
  return { untranslated: [...window.prototype.missing], fixed: [...fixed] };
}

/** Runs inside the page: what should go on by itself here, and nothing has started it. An older shell.js cannot say it. */
function stuck() {
  const started = window.prototype.waiting?.().map(({ wait, target }) => `${wait} ${target}`);
  return [...document.querySelectorAll('[data-screen]:not([hidden]) [data-after]')].filter((el) => started && !el.closest('[hidden],dialog:not([open])'))
    .map((el) => el.dataset.after.trim().split(/\s+/)).filter(([wait, target]) => !started.includes(`${Number(wait)} ${target}`)).map((words) => words.join(' '));
}

/** Waits for letters and pictures of what is showing. */
const drawn = (page) => page.evaluate(() => document.fonts.ready.then(() => Promise.all([...document.images].filter((image) => !image.complete && image.offsetParent).map((image) => image.decode().catch(() => {})))).then(() => true));

/** Goes to a place of the prototype without loading it again. */
export const goTo = (page, route) => page.evaluate((next) => new Promise((resolve) => {
  document.addEventListener('screen', resolve, { once: true });
  setTimeout(resolve, 1000);
  window.prototype.go(next, { replace: true });
}).then(() => true), route);

/**
 * `measures` of the view says what is asked here: 'native', 'contrast', 'targets', 'habits', 'names', 'words', 'splits'.
 * Whether everything fits is asked always. `picture` and `longPicture` are files, or undefined where nobody needs a picture.
 */
export async function lookAt(page, lens, { view, screen, state, picture, longPicture, fonts }) {
  const signals = [];
  const add = (kind, what, detail = '') => signals.push({ kind, place: `${screen.name} ${state}`, what, detail, where: view.where });
  const asks = (name) => view.measures.includes(name);
  const result = { signals };
  // The place before this one may have been measured without the clock and the home line. The picture shows them.
  await page.evaluate(() => document.documentElement.removeAttribute('data-unframed'));
  await prepare(page);
  await drawn(page);
  await sleep(30);

  const large = view.name.startsWith('large');
  const { extra, culprits } = await measure(page, 'overflow');
  if (extra) add(large ? 'large-text' : 'sideways-scroll', culprits.map((item) => `\`${item.selector}\``).slice(0, 3).join(', ') || 'page', `${extra} px too wide`);
  for (const item of await measure(page, 'clipped')) if (!item.intended) add('cut-text', `"${item.text.slice(0, 40)}"`, `${item.how}, \`${item.selector}\``);
  for (const item of await measure(page, 'outside')) add('outside', `"${item.text.slice(0, 40)}"`, `${item.how}, \`${item.selector}\``);
  for (const item of await measure(page, 'cutAway')) add('cut-away', `"${item.text.slice(0, 40)}"`, `${item.how}, \`${item.selector}\``);
  if (view.main) for (const words of await page.evaluate(stuck)) add('stays', `data-after="${words}"`, 'your own script has to call window.prototype.dress() on what it adds');
  if (view.platform !== 'web' && asks('native')) for (const { what, detail } of await page.evaluate(nativeSigns)) add('native', what, detail);
  if (picture) await page.screenshot({ path: picture, quality: 84 });
  if (longPicture) {
    const height = await page.evaluate(() => document.scrollingElement.scrollHeight);
    if (height > view.size[1] * 1.15) {
      await page.setView({ height: Math.min(height, 6000) });
      await page.screenshot({ path: longPicture, quality: 84 });
      await page.setView({ height: view.size[1] });
      result.long = true;
    }
  }

  if (asks('targets')) {
    // Sixty seats of one size are one point, not sixty.
    const alike = new Map();
    for (const item of await measure(page, 'targets')) {
      if (item.disabled || item.native || item.inline) continue;
      const crowded = item.under24 && item.crowdedBy;
      if (!crowded && !(view.touch && Math.min(item.width, item.height) < (view.platform === 'android' ? 47.5 : 43.5))) continue;
      const size = `${Math.round(item.width)} × ${Math.round(item.height)} px`;
      const key = [crowded ? 1 : 0, item.role, size, item.selector.replace(/:nth-of-type\(\d+\)|\d+/g, '')].join('|');
      if (alike.has(key)) alike.get(key).count += 1; else alike.set(key, { crowded, words: item.text.slice(0, 40) || item.selector, size, count: 1 });
    }
    for (const { crowded, words, size, count } of alike.values()) add(crowded ? 'target-too-small' : 'target-small-for-touch', `"${words}"${count > 1 ? ` and ${count - 1} more like it` : ''}`, size);
  }

  // The clock and the line at the lower edge belong to the phone: no text has to be read through them.
  if (asks('contrast')) await page.evaluate(() => document.documentElement.setAttribute('data-unframed', ''));
  for (const run of asks('contrast') ? await textContrast(page, lens) : await measure(page, 'texts')) {
    const words = `"${run.text.slice(0, 40)}"`;
    if (run.over) add('text-over-text', words, `over "${run.over.text.slice(0, 40)}"`);
    if (large || view.name.startsWith('narrow')) continue; // here everything only has to fit
    if (run.overlap > 1) add('lines-touch', words, `${Math.round(run.overlap)} px into the next line`);
    else if (run.wraps && run.lineHeight / run.px < LOWEST_LINE[tallScript(run.text)]) add('low-lines', words, `${(run.lineHeight / run.px).toFixed(2)} times the text size`);
    if (view.main && PLACEHOLDER.test(run.text)) add('words', `"${run.text.slice(0, 60)}"`);
    if (run.disabled || run.ariaHidden || run.separator || !run.contrast) continue;
    const { ratio, worst, text, background } = run.contrast;
    const cut = (value) => (Math.floor(value * 100) / 100).toFixed(2);
    if (ratio < run.need) add('contrast', words, `${cut(ratio)}:1, needs ${run.need}:1, ${text} on ${background}`);
    else if (worst < run.need) add('contrast-uneven', words, `${cut(worst)}:1 in the worst places`);
  }
  if (asks('splits')) {
    for (const { text } of await measure(page, 'splits')) add('split-phrase', `"${text}"`);
    for (const { text, selector } of await measure(page, 'torn')) add('torn-word', `"${text}"`, `\`${selector}\``);
  }
  if (asks('habits')) for (const { habit } of await measure(page, 'habits')) add('habit', HABITS[habit]);
  if (asks('names')) {
    for (const item of await unnamed(page)) add('no-name', `\`${item.selector}\``, item.role);
    for (const field of await measure(page, 'fields')) if (!field.label) add('no-label', `\`${field.selector}\``, field.placeholder ? `only the placeholder "${field.placeholder}"` : field.type);
  }
  if (asks('words')) result.words = await page.evaluate(readWords);
  if (fonts) {
    result.fonts = [];
    for (const { family, own, sample } of await fontsUsed(page)) {
      result.fonts.push(own ? `${family} (loaded)` : family);
      if (LAST_RESORT.test(family)) signals.push({ kind: 'no-font', place: view.lang, what: `"${sample}"`, detail: `drawn with ${family}`, where: '' });
    }
  }
  for (const problem of page.problems.splice(0)) add('error', `${problem.kind}: ${problem.text}`);
  return result;
}

const KINDS = { wide: 'sideways-scroll', torn: 'torn-word', outside: 'outside', clipped: 'cut-text', cutAway: 'cut-away' };

/** What has no room in the widths in between: here everything has to fit in each of them. */
export async function lookBetween(page, { screen, state, view, widths }) {
  await prepare(page);
  const found = await sweep(page, widths);
  await page.setView({ width: view.size[0] });
  return {
    signals: found.map(({ kind, text, selector, how, widths: at }) => ({
      kind: KINDS[kind], place: `${screen.name} ${state}`, what: text && kind !== 'wide' ? `"${text.slice(0, 40)}"` : selector ? `\`${selector}\`` : 'page', detail: [how, text && kind !== 'wide' && `\`${selector}\``].filter(Boolean).join(', '),
      where: at.length > 1 ? `windows of ${at[0]} to ${at.at(-1)} px` : `a window of ${at[0]} px`,
    })),
  };
}
