/**
 * Nothing is looked at twice: every result of the check stands in review/screens/notes.json beside a stamp of everything
 * it depends on. While the stamp stays the same, the result still holds. Used by prototype-check.mjs.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { fileOf, PARTS_OF_CSS, readElements, says, unquoted } from './markup.mjs';

export const hash = (...parts) => createHash('sha1').update(JSON.stringify(parts)).digest('hex').slice(0, 12);

/** Runs inside the page: index.html cut into its screens, each with the words that only it uses, and what they all share. */
function cutUp(html) {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const take = (id) => { const block = page.getElementById(id); const text = block?.textContent.trim(); block?.remove(); return text ? JSON.parse(text) : {}; };
  const { device, platforms, widths } = take('prototype');
  const strings = take('strings');
  const all = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.localName === 'template' ? all(el.content) : [])]);
  const keys = (elements) => elements.flatMap((el) => [...el.attributes].filter(({ name }) => /^data-t(-|$)/.test(name)).map(({ value }) => value));
  const screens = [...page.querySelectorAll('[data-screen]')].map((el) => ({ name: el.dataset.screen, html: el.outerHTML, keys: new Set(keys([el, ...all(el)])) }));
  for (const el of page.querySelectorAll('[data-screen]')) el.remove();
  const own = new Set(screens.flatMap((screen) => [...screen.keys]));
  for (const key of keys(all(page))) own.delete(key);
  const words = (belongs) => Object.fromEntries(Object.entries(strings).map(([lang, list]) => [lang, Object.entries(list).filter(([key]) => belongs(key))]));
  return {
    shared: [page.documentElement.outerHTML, device, platforms, widths, words((key) => !own.has(key))],
    screens: Object.fromEntries(screens.map((screen) => [screen.name, { html: screen.html, words: words((key) => own.has(key) && screen.keys.has(key)) }])),
  };
}

/** Linked folders count too, one that leads back into itself only once; a link to nothing is left out. */
const filesIn = (folder, except, above = [fs.realpathSync(folder)]) => fs.readdirSync(folder).flatMap((name) => {
  const file = path.join(folder, name);
  if (name.startsWith('.') || name === 'node_modules' || file === except || !fs.existsSync(file)) return [];
  if (!fs.statSync(file).isDirectory()) return [file];
  const real = fs.realpathSync(file);
  return above.includes(real) ? [] : filesIn(file, except, [...above, real]);
});

/** Only what lies here itself: what a link leads to is not removed. */
const ownFiles = (folder) => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
  const file = path.join(folder, entry.name);
  if (entry.isDirectory()) return ownFiles(file);
  return entry.isFile() ? [file] : [];
});

/** Style sheets, pictures and fonts that lie beside this folder: what the page names, and what the sheets it uses name. */
function besides(folder, index, html) {
  const seen = new Set();
  const look = (names, from) => {
    for (const name of names.filter((one) => one && !/^([a-z][\w+.-]*:|\/\/|#)/i.test(one))) {
      const file = fileOf(name, from);
      if (seen.has(file) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) continue;
      seen.add(file);
      if (/\.css$/i.test(file)) look(namesIn(fs.readFileSync(file, 'utf8')), file);
    }
  };
  const namesIn = (css) => [...css.matchAll(PARTS_OF_CSS)].map(({ groups }) => unquoted(groups.imports ?? groups.url));
  const elements = readElements(html);
  look([...elements.flatMap((el) => [says(el, 'href'), says(el, 'src')]), ...elements.filter(({ name }) => name === 'style').flatMap(({ start, end }) => namesIn(html.slice(start, end)))], index);
  return [...seen].filter((file) => path.relative(folder, file).startsWith('..')).sort();
}

/** Gives the stamp of a screen in one language: its own lines and words, all other files, this check and the browser. */
export async function stampsFor({ page, browser, folder, index, except }) {
  const html = fs.readFileSync(index, 'utf8');
  const { shared, screens } = await page.evaluate(cutUp, html);
  const files = [...filesIn(path.dirname(fileURLToPath(import.meta.url))), ...filesIn(folder, except).filter((file) => file !== index), ...besides(folder, index, html)];
  const common = hash(shared, browser.version, files.map((file) => [path.basename(file), createHash('sha1').update(fs.readFileSync(file)).digest('hex')]));
  return Object.assign((screen, lang) => hash(common, screens[screen]?.html, screens[screen]?.words[lang]), { common });
}

/** A job is { key, kind, stamp(result), files(result) }: what it is called, what it depends on, which pictures it leaves. */
export function openNotes(work, { afresh = false } = {}) {
  const file = path.join(work, 'notes.json');
  let notes = {};
  if (!afresh) try { notes = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* the first check */ }
  const { done = {}, sheets = {} } = notes;
  let saved = Date.now();
  const save = () => {
    fs.writeFileSync(`${file}.new`, JSON.stringify({ done, sheets }));
    fs.renameSync(`${file}.new`, file); // whoever breaks off now still has the old one whole
    saved = Date.now();
  };
  return {
    sheets,
    save,
    get(job) {
      const entry = done[job.key];
      return entry && entry.stamp === job.stamp(entry) && job.files(entry).every((name) => fs.existsSync(path.join(work, name))) ? entry : undefined;
    },
    put(job, result) {
      done[job.key] = { ...result, kind: job.kind, stamp: job.stamp(result) };
      if (Date.now() - saved > 3000) save();
    },
    /** How many milliseconds a job of this kind has taken here. */
    usual(kind, guess) {
      const times = Object.values(done).filter((entry) => entry.kind === kind).map((entry) => entry.ms);
      return times.length ? times.reduce((sum, ms) => sum + ms, 0) / times.length : guess;
    },
    /** Forgets what is no longer made, and removes its pictures. This folder belongs to the check alone. */
    tidy(jobs) {
      const keys = new Set(jobs.map((job) => job.key));
      for (const key of Object.keys(done)) if (!keys.has(key)) delete done[key];
      const wanted = new Set(jobs.flatMap((job) => (done[job.key] ? job.files(done[job.key]) : [])).map((name) => path.join(work, name)));
      for (const picture of ownFiles(work)) if (/\.(jpg|html)$/.test(picture) && !wanted.has(picture)) fs.rmSync(picture, { force: true });
      for (const entry of fs.readdirSync(work, { withFileTypes: true })) if (entry.isDirectory() && !fs.readdirSync(path.join(work, entry.name)).length) fs.rmdirSync(path.join(work, entry.name));
    },
  };
}
