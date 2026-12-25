/**
 * Every text of a prototype as one table for the people who translate, own and build it, and the way back: corrected
 * words go from the table into index.html (`prototype.mjs texts`).
 *
 * The words are read in the source of the page. In the open page the prototype's own script has already written "14:05"
 * where the text says {asOf}, and nobody could translate that. The open page only tells where a text is seen and what is
 * filled in, for the notes.
 */
import fs from 'node:fs';
import path from 'node:path';

import { UserError } from './browser.mjs';
import { around, decode, encode, encodeValue, patch, readElements, runsIn, says } from './markup.mjs';
import { openPrototype } from './prototype-check.mjs';

const show = (file) => path.relative(process.cwd(), file) || '.';
const languageName = (code) => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code); } catch { return code; } }; // "en-12" is none
const listed = (words) => (words ?? '').split(/[\s,]+/).filter(Boolean);
const few = (items, most = 5) => `${items.slice(0, most).join(', ')}${items.length > most ? ` and ${items.length - most} more` : ''}`;
const short = (text, most = 60) => (text.length <= most ? text : `${text.slice(0, most).replace(/\s+\S*$/, '')} …`);
/** In a page every gap between words is one space, however the lines are broken in the file. */
const tidy = (text = '') => text.replace(/[ \t\r\n\f]+/g, ' ').replace(/^ | $/g, '');

const HOLE = /\{[^{}]+\}/g;
/** What the app fills in: "{asOf}", "{n}". */
const holesOf = (text = '') => [...new Set(text.match(HOLE) ?? [])];
/** The holes of the first text that the second does not have. */
const lost = (one, other) => holesOf(one).filter((hole) => !holesOf(other).includes(hole));

// ------------------------------------------------------------------------------------------------ the source

/**
 * What stands in index.html: `first` and `languages` (codes), `screens`, `block` with the words of the other languages and
 * `strings`, what it says, and `texts`: a map of key → { key, words: { en, my … }, places }.
 */
function readTexts(html) {
  const elements = readElements(html);
  const root = elements.find(({ name }) => name === 'html');
  const first = (root && says(root, 'lang')) || 'en';
  const block = elements.find((el) => el.name === 'script' && says(el, 'id') === 'strings');
  let strings;
  try {
    strings = JSON.parse((block && html.slice(block.start, block.end).trim()) || '{}');
  } catch (error) {
    throw new UserError(`The block "strings" in index.html is not valid JSON: ${error.message}`);
  }
  const languages = [first, ...Object.keys(strings).filter((code) => code !== first)];
  const screens = elements.filter((el) => says(el, 'data-screen'))
    .map((el) => ({ name: says(el, 'data-screen'), title: says(el, 'data-title') ?? says(el, 'data-screen'), states: listed(says(el, 'data-states') ?? 'ready') }));
  const texts = new Map();
  for (const element of elements) {
    for (const [name, { value: key }] of element.attributes) {
      if (!/^data-t(-|$)/.test(name)) continue;
      const place = readPlace(html, element, name, screens);
      const text = textOf(texts, key);
      text.places.push(place);
      text.words[first] ??= place.words;
    }
  }
  for (const lang of languages) for (const [key, words] of Object.entries(strings[lang] ?? {})) textOf(texts, key).words[lang] ??= String(words);
  return { first, languages, screens, strings, block, texts };
}

/** The entry of a key, a new one if nobody has met it yet. */
function textOf(texts, key) {
  if (!texts.has(key)) texts.set(key, { key, words: {}, places: [], usedOn: new Set(), examples: {} });
  return texts.get(key);
}

/** One place of a text: its words, the screen and the states in which it is seen, and for whom. */
function readPlace(html, element, name, screens) {
  const chain = [...around(element)];
  const all = (attribute) => chain.map((el) => says(el, attribute)).filter(Boolean);
  const attribute = name === 'data-t' ? null : name.slice('data-t-'.length);
  const screen = screens.find((item) => item.name === all('data-screen')[0]);
  return {
    element, name, attribute, screen,
    words: attribute ? says(element, attribute) ?? '' : tidy(decode(runsIn(html, element).map(({ from, to }) => html.slice(from, to)).join(' '))),
    shared: chain.some((el) => el.name === 'template'),
    states: screen?.states.filter((state) => all('data-when').every((when) => listed(when).includes(state))) ?? [],
    systems: listed(all('data-only')[0]),
    standIn: chain.some((el) => el.attributes.has('data-only-model')),
    spoken: ['aria-label', 'alt'].includes(attribute) || all('class').some((names) => listed(names).includes('visually-hidden')),
  };
}

// ------------------------------------------------------------------------------------------------ the open page

/** Runs inside the page, once: from now on every word that the own script asks for with window.prototype.t is noted. */
function listen() {
  const { t } = window.prototype;
  window.__asked = [];
  window.prototype.t = (key, values = {}) => {
    const words = t(key, values);
    window.__asked.push({ key, values: Object.fromEntries(Object.entries(values).map(([name, value]) => [`{${name}}`, String(value)])), words });
    return words;
  };
}

/** Runs inside the page, for each screen in each state: what is asked for, what the texts say now, and what has no key. */
async function lookAt(route) {
  const clean = (text) => (text ?? '').replaceAll('\u2060', '').replace(/\s+/g, ' ').trim();
  window.__asked.length = 0;
  await new Promise((resolve) => {
    document.addEventListener('screen', () => setTimeout(resolve, 20), { once: true });
    setTimeout(resolve, 1000);
    window.prototype.go(route, { replace: true });
  });
  const seen = [...document.querySelectorAll('[data-screen]:not([hidden]) *')].filter((el) => el.checkVisibility());
  const shown = [document.querySelector('[data-screen]:not([hidden])')?.innerText, ...seen.flatMap((el) => ['aria-label', 'placeholder', 'alt', 'title'].map((name) => el.getAttribute(name)))].filter(Boolean).map(clean);
  const keyed = seen.flatMap((el) => [...el.attributes].filter(({ name }) => /^data-t(-|$)/.test(name))
    .map(({ name, value }) => ({ key: value, words: clean(name === 'data-t' ? el.textContent : el.getAttribute(name.slice('data-t-'.length))) })));
  const loose = seen.filter((el) => !el.closest('[data-t],svg,[data-only-model]'))
    .flatMap((el) => [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => clean(node.data)));
  // A script may ask for the words of every screen each time. Only what can be seen here belongs to this one.
  const asked = window.__asked.map((item) => ({ ...item, words: clean(item.words) })).map((item) => ({ ...item, here: shown.some((text) => item.words && text.includes(item.words)) }));
  return { asked, keyed, loose: loose.filter((words) => /\p{L}{2}/u.test(words)) };
}

/** "Tonight 19:30" is what "{day} {time}" can look like, with "{day}" = "Tonight". Returns what was filled in, or null. */
function filledIn(words, shown) {
  const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = shown.match(new RegExp(`^${words.split(HOLE).map(literal).join('(.+?)')}$`, 's'));
  return found && Object.fromEntries((words.match(HOLE) ?? []).map((hole, i) => [hole, found[i + 1]]));
}

/** Goes to every screen in every state and notes at each text where it is used and what is filled in. Returns what has no key. */
async function lookAround(page, info, { texts, first, screens }) {
  await page.evaluate(listen);
  const loose = new Set();
  for (const { name, states } of info.screens) {
    for (const state of states) {
      const seen = await page.evaluate(lookAt, `#/${name}?state=${state}&lang=${first}&still=1`);
      for (const { key, words } of seen.keyed) {
        const text = textOf(texts, key);
        text.examples = { ...filledIn(text.words[first] ?? '', words), ...text.examples };
      }
      for (const { key, values, here } of seen.asked) {
        const text = textOf(texts, key);
        if (here) text.usedOn.add(screens.find((screen) => screen.name === name));
        text.examples = { ...values, ...text.examples };
      }
      for (const words of seen.loose) if (!seen.asked.some((item) => item.words && (item.words.includes(words) || words.includes(item.words)))) loose.add(words);
    }
  }
  const known = [...texts.values()].map(({ words }) => words[first] ?? '').filter((words) => /\p{L}/u.test(words.replace(HOLE, '')));
  return [...loose].filter((shown) => !known.some((words) => filledIn(words, shown)));
}

// ------------------------------------------------------------------------------------------------ the table

const SYSTEMS = { ios: 'iPhone', android: 'Android', web: 'web' };

/** The screens on which a text is seen, in their order. A key without a place often begins with the name of its screen. */
function screensOf({ key, places, usedOn }, screens) {
  const found = new Set([...places.map(({ screen }) => screen), ...usedOn].filter(Boolean));
  if (found.size) return screens.filter((screen) => found.has(screen));
  return places.some(({ shared }) => shared) ? [] : screens.filter(({ name }) => name === key.split('.')[0]);
}

/** Words of the guide beside the prototype, which speaks the first language only. */
const inGuide = ({ key, places }) => !places.length && /^(guide|state)\./.test(key);

/** What somebody has to know who sees only the words. */
function noteOn({ key, words, places, usedOn, examples }, first, on, titleOf) {
  const always = (test) => places.length > 0 && places.every(test);
  const beside = inGuide({ key, places });
  const states = on[0]?.states.filter((state) => places.some((place) => place.screen === on[0] && place.states.includes(state))) ?? [];
  const others = on.slice(1);
  const filled = holesOf(words[first]).filter((hole) => examples[hole]).map((hole) => `${hole} = ${short(examples[hole])}`);
  return [
    always(({ standIn }) => standIn) && 'only in the prototype, not in the product',
    beside && 'only in the prototype, in the guide beside it',
    always(({ spoken }) => spoken) && 'read out by the screen reader, not visible',
    always(({ attribute }) => attribute === 'placeholder') && 'hint inside the field',
    always(({ systems }) => systems.length === 1) && `${SYSTEMS[places[0].systems[0]] ?? places[0].systems[0]} only`,
    states.length > 0 && !states.includes(on[0].states[0]) && `state: ${states.join(', ')}`,
    others.length > 0 && `also on ${others.length > 3 ? `${others.length} other screens` : others.map(titleOf).join(', ')}`,
    /^\{[^{}]+\}$/.test(words[first]) && 'nothing to translate',
    filled.length > 0 && `filled in: ${filled.join(', ')}`,
    !places.length && !usedOn.size && !beside && 'not seen on any screen: it comes after a press, or nothing uses it',
  ].filter(Boolean).join('; ');
}

/** The rows in the order of the screens, and inside a screen in the order of the page. */
function rowsOf({ first, languages, screens, texts }) {
  const segments = new Intl.Segmenter();
  const lettersIn = (words = '') => [...segments.segment(words)].length;
  const titleOf = ({ name, title }) => (screens.filter((screen) => screen.title === title).length > 1 ? `${title} (${name})` : title);
  const rows = [...texts.values()].map((text) => {
    const on = screensOf(text, screens);
    const shared = text.places.some((place) => place.shared);
    return {
      rank: on.length ? screens.indexOf(on[0]) : shared ? -1 : screens.length,
      cells: [
        on.length ? titleOf(on[0]) : shared ? 'Shared parts' : 'General', text.key, ...languages.map((lang) => text.words[lang] ?? ''),
        Math.max(...languages.map((lang) => lettersIn(text.words[lang]))), noteOn(text, first, on, titleOf),
      ],
    };
  });
  return rows.sort((a, b) => a.rank - b.rank).map(({ cells }) => cells);
}

/**
 * One field of the file. A spreadsheet takes "+ Add" or "- none" for a sum and destroys it, so an apostrophe stands before
 * such words: it says that this is text. When the table comes back, it is taken off again.
 */
function field(value) {
  const text = String(value).replace(/^(?='*[=+\-@])/, "'");
  return /[",;\t\r\n]|^\s|\s$/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
const unfield = (text) => text.replace(/^'(?='*[=+\-@])/, '').replaceAll('\r\n', '\n');

/** `texts`: writes the table and says what is missing in it. */
export async function writeTexts(folder, values) {
  const { browser, page, index, info } = await openPrototype(folder, values);
  try {
    const source = readTexts(fs.readFileSync(index, 'utf8'));
    const { first, languages } = source;
    const out = path.resolve(values.out ?? path.join(folder, '..', 'TEXTS.csv'));
    const before = fs.existsSync(out) ? compare(source, readTable(out)).changes.map(({ key }) => key) : [];
    if (before.length && fs.statSync(out).mtimeMs > fs.statSync(index).mtimeMs) throw new UserError(`${show(out)} is newer than the prototype and has other words (${few(before)}). Take them over first (texts ${show(folder)} --in ${show(out)}), or write to another file with --out.`);

    const loose = await lookAround(page, info, source);
    const texts = [...source.texts.values()];
    if (!texts.length) throw new UserError('No text of this prototype has a key, so there is no table to write. Words in the page get data-t="…"; those that your own script writes stand in the block "strings", in every language (see the head of shell.js).');
    const table = [['Screen', 'Key', ...languages.map((lang) => `${languageName(lang)} (${lang})`), 'Longest, in letters', 'Note'], ...rowsOf(source)];
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, `\ufeff${table.map((row) => `${row.map(field).join(',')}\r\n`).join('')}`); // the mark at the start tells a spreadsheet that this is Unicode
    console.log(`→ ${show(out)}: ${texts.length} texts in ${languages.map(languageName).join(' and ')}, in the order of the screens`);
    if (before.length) console.log(`Other words than in the table that stood there: ${few(before)}`);

    const lacking = texts.filter((text) => !inGuide(text)).map(({ key, words }) => ({ key, open: languages.filter((lang) => !words[lang]) })).filter(({ open }) => open.length);
    if (lacking.length) console.log(`${lacking.length} of them lack${lacking.length > 1 ? '' : 's'} a language: ${few(lacking.map(({ key, open }) => `${key} (${open.map(languageName).join(', ')})`))}`);
    const holes = texts.flatMap(({ key, words }) => languages.slice(1).filter((lang) => words[first] && words[lang] && [...lost(words[first], words[lang]), ...lost(words[lang], words[first])].length).map((lang) => `${key} (${languageName(lang)})`));
    if (holes.length) console.log(`Not the same things in braces as in ${languageName(first)}, so something is not filled in: ${few(holes)}`);
    const two = texts.map(({ key, places }) => ({ key, said: [...new Set(places.map(({ words }) => `"${words}"`))] })).filter(({ said }) => said.length > 1);
    if (two.length) console.log(`One key with two texts; the table has the first: ${few(two.map(({ key, said }) => `${key} (${said.join(', ')})`))}`);
    if (loose.length) console.log(`Without a key, so not in the table: ${few(loose.map((words) => `"${short(words, 40)}"`), 4)}. Sample data is fine there. Words of the product need data-t, those that your own script writes a place in the block "strings".`);
    return 0;
  } finally {
    await browser.close();
  }
}

// ------------------------------------------------------------------------------------------------ and back

/** The rows of a table as a spreadsheet saves it: with commas, semicolons or tabs, whatever is usual in its country. */
function readTable(file) {
  const bytes = fs.readFileSync(file);
  const again = 'In Excel choose "Save as", then "CSV UTF-8".';
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) throw new UserError(`${show(file)} is a workbook, not a table in plain text. ${again}`);
  let text;
  try {
    text = new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new UserError(`${show(file)} was not saved as Unicode, so its letters are broken. ${again}`);
  }
  const head = text.split(/\r?\n/, 1)[0];
  const [sign] = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length);
  const next = new RegExp(`(?:"((?:[^"]|"")*)"|([^${sign}\\r\\n]*))(${sign}|\\r?\\n|$)`, 'y');
  const rows = [[]];
  for (let at = 0; at < text.length; at = next.lastIndex) {
    next.lastIndex = at;
    const found = next.exec(text);
    if (!found) throw new UserError(`Row ${rows.length} of ${show(file)} cannot be read: a quotation mark stands in the wrong place.`);
    const [, quoted, plain, end] = found;
    rows.at(-1).push(unfield(quoted?.replaceAll('""', '"') ?? plain));
    if (end !== sign) rows.push([]);
  }
  return rows.filter((row) => row.some(Boolean));
}

/** The language of a column: "Burmese (my)", or only the code or the name of a language that the prototype has. */
function languageOf(head, languages) {
  const [, said, inBrackets] = head.match(/^\s*(.*?)\s*\(([a-z]{2,3}(?:-[a-z\d]{2,8})*)\)\s*$/i) ?? [];
  const code = inBrackets ?? head.trim();
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const has = languages.find((lang) => same(lang, code) || same(languageName(lang), code));
  // A new one: "Myanmar (my)". Three letters may be a word, as in "Burmese (old)", so there the name has to fit too.
  const isNew = inBrackets && (/^..(-|$)/.test(code) ? !same(languageName(code), code) : same(languageName(code), said));
  return has ?? (isNew ? code : undefined);
}

/** Whether a program has put a question mark in the place of every letter it does not know. */
const isBroken = (words, before) => words.includes('??') && !/[^\u0000-\u00ff]/.test(words) && (before ? /[^\u0000-\u024f]/.test(before) : !/\p{L}/u.test(words));

/** What a table says differently from the prototype (`changes`), and everything in it that is not taken over. */
function compare({ languages, texts }, [head = [], ...rows]) {
  const keyAt = head.findIndex((name) => /^key$/i.test(name.trim()));
  if (keyAt < 0) throw new UserError('The table has no column "Key", so nobody can say which text a row means.');
  const columns = head.map((name, at) => ({ at, name: name.trim(), lang: languageOf(name, languages) }));
  const byKey = new Map();
  const result = { changes: [], unknown: [], twice: [], empty: [], missing: [], unread: columns.filter(({ name, lang }) => !lang && !/^(screen|key|longest.*|note|)$/i.test(name)).map(({ name }) => name) };
  for (const row of rows) {
    const key = row[keyAt]?.trim();
    if (!key || !texts.has(key)) { result.unknown.push(key || `a row without a key ("${short(row.find(Boolean), 40)}")`); continue; }
    if (byKey.has(key)) result.twice.push(key);
    byKey.set(key, row);
  }
  for (const [key, row] of byKey) {
    for (const { at, lang } of columns.filter((column) => column.lang)) {
      const words = row[at] ?? '';
      const before = texts.get(key).words[lang] ?? '';
      if (tidy(words) === tidy(before)) continue;
      if (isBroken(words, before)) throw new UserError(`"${key}" says "${words}": the table was saved without the letters of ${languageName(lang)}. In Excel choose "Save as", then "CSV UTF-8".`);
      if (tidy(words)) result.changes.push({ key, lang, before, words }); else result.empty.push(`${key} (${languageName(lang)})`);
    }
  }
  result.missing = [...texts.keys()].filter((key) => !byKey.has(key));
  return result;
}

const STRING = '"(?:[^"\\\\]|\\\\.)*"';
const PAIR = new RegExp(`(\\s*)(${STRING})(\\s*:\\s*)${STRING}`, 'g');
const LANGUAGE = new RegExp(`(${STRING})(\\s*:\\s*\\{)((?:${PAIR.source},?)*)(\\s*\\})`, 'g');

/** Puts one text into the block with the languages. How the block is written, its lines and gaps, stays as it is. */
function withString(json, lang, key, words) {
  const value = JSON.stringify(words).replaceAll('<', '\\u003c'); // "</script" would end the block
  const isNamed = (written, name) => JSON.parse(written) === name;
  let there = false;
  const next = json.replace(LANGUAGE, (all, name, open, pairs) => {
    if (!isNamed(name, lang)) return all;
    there = true;
    const close = all.slice(name.length + open.length + pairs.length);
    const known = [...pairs.matchAll(PAIR)];
    if (known.some(([, , written]) => isNamed(written, key))) return `${name}${open}${pairs.replace(PAIR, (pair, gap, written, colon) => (isNamed(written, key) ? `${gap}${written}${colon}${value}` : pair))}${close}`;
    return `${name}${open}${pairs}${known.length ? ',' : ''}${known.at(-1)?.[1] || ' '}${JSON.stringify(key)}: ${value}${/^\s/.test(close) ? close : ` ${close}`}`;
  });
  if (there) return next;
  const others = json.slice(0, json.lastIndexOf('}')).trimEnd();
  return `${others}${others.endsWith('}') ? ',' : ''}\n  ${JSON.stringify(lang)}: {\n    ${JSON.stringify(key)}: ${value}\n  }\n${json.slice(json.lastIndexOf('}'))}`;
}

/** What has to be written at one place of the page so that it says these words. */
function pieceFor(html, { element, name, attribute }, words) {
  if (attribute) {
    const known = element.attributes.get(attribute);
    const { to } = element.attributes.get(name);
    return known && known.to > known.from ? { ...known, text: `"${encodeValue(words)}"` } : { from: to, to, text: ` ${attribute}="${encodeValue(words)}"` };
  }
  const runs = runsIn(html, element);
  return { ...(runs.length === 1 ? runs[0] : { from: element.start, to: element.end }), text: encode(words) };
}

/** The page with other words in it. Nothing else moves. It is read again to prove that. */
function withWords(html, source, changes) {
  const { first, languages, strings, block, texts } = source;
  const inPage = ({ key, lang }) => lang === first && texts.get(key).places.length > 0;
  const inBlock = changes.filter((change) => !inPage(change) || strings[first]?.[change.key] !== undefined);
  const pieces = changes.filter(inPage).flatMap(({ key, words }) => texts.get(key).places.map((place) => pieceFor(html, place, tidy(words))));
  if (inBlock.length) {
    if (!block) throw new UserError('index.html has no block for the words of other languages: <script type="application/json" id="strings">{}</script>');
    pieces.push({ from: block.start, to: block.end, text: inBlock.reduce((json, { key, lang, words }) => withString(json, lang, key, words), html.slice(block.start, block.end).trim() ? html.slice(block.start, block.end) : '\n{}\n') });
  }
  const next = patch(html, pieces);
  const after = readTexts(next).texts;
  for (const lang of new Set([...languages, ...changes.map((change) => change.lang)])) {
    for (const { key, words } of texts.values()) {
      const wanted = changes.find((change) => change.key === key && change.lang === lang)?.words ?? words[lang];
      if (tidy(after.get(key)?.words[lang]) !== tidy(wanted)) throw new UserError(`"${key}" (${languageName(lang)}) cannot be put into index.html by this script. Nothing was changed: correct it there by hand and run this again.`);
    }
  }
  return next;
}

/** `texts --in`: takes corrected words over into index.html, says what has changed, and names everything it did not take. */
export function takeTexts(folder, file) {
  const index = path.join(folder, 'index.html');
  for (const name of [index, file]) if (!fs.existsSync(name)) throw new UserError(`There is no ${show(name)}.`);
  const html = fs.readFileSync(index, 'utf8');
  const source = readTexts(html);
  const { changes, unknown, twice, empty, missing, unread } = compare(source, readTable(file));
  if (changes.length) {
    fs.writeFileSync(index, withWords(html, source, changes));
    for (const { key, lang, before, words } of changes.filter((change) => change.before)) console.log(`${key}, ${languageName(lang)}: "${before}" → "${words}"`);
    for (const lang of new Set(changes.map((change) => change.lang))) {
      const filled = changes.filter((change) => change.lang === lang && !change.before);
      if (filled.length) console.log(`New in ${languageName(lang)}: ${few(filled.map(({ key }) => key), 12)}`);
    }
    for (const { key, lang, words } of changes) {
      const text = source.texts.get(key).words[source.first];
      if (lost(text, words).length) console.log(`! ${key}, ${languageName(lang)}: ${lost(text, words).join(' and ')} is gone, which the app fills in`);
      if (lost(words, text).length) console.log(`! ${key}, ${languageName(lang)}: nobody fills in ${lost(words, text).join(' and ')}`);
    }
    console.log(`→ ${show(index)}: ${changes.length} text${changes.length > 1 ? 's' : ''} taken over. Run check: other words need other room.`);
  } else console.log(`${show(file)} says the same as the prototype: nothing to change.`);
  if (unknown.length) console.log(`Not taken over, because the prototype has no such key: ${unknown.join(', ')}`);
  if (twice.length) console.log(`More than once in the table, so the last row counts: ${twice.join(', ')}`);
  if (empty.length) console.log(`Empty in the table, so the words stay as they are: ${few(empty, 12)}`);
  if (missing.length) console.log(`In the prototype, but not in the table: ${few(missing, 12)}`);
  if (unread.length) console.log(`Columns that are not read: ${unread.map((name) => `"${name}"`).join(', ')}. A language is written with its code: Thai (th).`);
  return 0;
}
