/**
 * Reads the source of a page without a browser: which elements stand in it, with their attributes, and where each of them
 * begins and ends in the file. So a word or a file name can be changed in its place, and nothing around it moves.
 * What stands in a comment or in a script is no element.
 */
import path from 'node:path';

/** Elements without an end tag. */
const EMPTY = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;
/** Everything in them is text, also what looks like a tag. */
const TEXT_ONLY = /^(script|style|title|textarea)$/;
/** HTML lets the first of each pair stay open; it ends where the second one begins. */
const ENDS = [
  [/^li$/, /^li$/], [/^d[td]$/, /^d[td]$/], [/^option$/, /^opt(ion|group)$/], [/^t[dh]$/, /^(t[dhr]|tbody|tfoot)$/], [/^tr$/, /^(tr|tbody|tfoot)$/],
  [/^p$/, /^(address|article|aside|blockquote|details|dialog|div|dl|fieldset|figure|footer|form|h[1-6]|header|hr|main|menu|nav|ol|p|pre|section|table|ul)$/],
];
/** The rest of a tag after its name: attributes, in which a > may stand between quotes. */
const REST = '(?:"[^"]*"|\'[^\']*\'|[^"\'>])*';
const SIGNS = new Map(Object.entries({
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', shy: '\u00ad', zwnj: '\u200c', zwj: '\u200d', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  laquo: '«', raquo: '»', times: '×', middot: '·', bull: '•', deg: '°', euro: '€', pound: '£', yen: '¥', copy: '©', larr: '←', rarr: '→',
}));

/** "Terms &amp; prices" as people read it. A sign with a rare name stays as it is written. */
export const decode = (text) => text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, number, name) => (hex || number ? String.fromCodePoint(hex ? Number.parseInt(hex, 16) : Number(number)) : SIGNS.get(name) ?? all));
/** The same words as they have to stand in the source: in a text, or between the double quotes of an attribute. */
export const encode = (text) => text.replace(/&(?!#?\w+;)/g, '&amp;').replaceAll('<', '&lt;').replaceAll('\u00a0', '&nbsp;');
export const encodeValue = (text) => encode(text).replaceAll('"', '&quot;');

/**
 * The elements in the order in which they are written: { name, attributes, parent, at, start, end }. `at` is where the tag
 * begins, `start` and `end` enclose what stands inside. An attribute is { value, from, to }, its quotes included.
 */
export function readElements(html) {
  const elements = [];
  const tags = new RegExp(`<!--[\\s\\S]*?(?:-->|$)|<(/?)([a-z][^\\s/>]*)(${REST})>`, 'gi');
  let open = null; // the innermost element that has not ended yet
  const close = (last, at) => { while (open !== last.parent) { open.end = at; open = open.parent; } };
  for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
    const [, slash, written, rest] = tag;
    if (!written) continue;
    const name = written.toLowerCase();
    if (slash) {
      const begun = [...around(open)].find((element) => element.name === name);
      if (begun) close(begun, tag.index);
      continue;
    }
    while (open && ENDS.some(([one, next]) => one.test(open.name) && next.test(name))) close(open, tag.index);
    const element = { name, attributes: readAttributes(rest, tag.index + 1 + written.length), parent: open, at: tag.index, start: tags.lastIndex, end: tags.lastIndex };
    elements.push(element);
    if (TEXT_ONLY.test(name)) {
      const end = html.slice(element.start).search(new RegExp(`</${name}\\b`, 'i'));
      element.end = end < 0 ? html.length : element.start + end;
      tags.lastIndex = element.end;
    } else if (!EMPTY.test(name) && !(rest.endsWith('/') && [...around(element)].some((el) => el.name === 'svg'))) open = element;
  }
  if (open) close([...around(open)].at(-1), html.length);
  return elements;
}

function readAttributes(rest, at) {
  const attributes = new Map();
  for (const found of rest.matchAll(/([^\s=/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g)) {
    const [all, name, double, single, bare] = found;
    const value = double ?? single ?? bare;
    const to = at + found.index + all.length;
    attributes.set(name.toLowerCase(), { value: decode(value ?? ''), from: value === undefined ? to : to - value.length - (bare === undefined ? 2 : 0), to });
  }
  return attributes;
}

/** The element itself, then everything it stands in, from the inside to the outside. */
export function* around(element) { for (let el = element; el; el = el.parent) yield el; }

/** What an attribute says, or undefined when the element does not have it. */
export const says = (element, name) => element.attributes.get(name)?.value;

/** Every run of letters inside an element, { from, to }, without the space around it. Tags and comments are left out. */
export function runsIn(html, { name, start, end }) {
  const pieces = TEXT_ONLY.test(name) ? /[\s\S]+/g : new RegExp(`<!--[\\s\\S]*?-->|</?[a-z]${REST}>|[^<]+|<`, 'gi');
  return [...html.slice(start, end).matchAll(pieces)].filter(([piece]) => piece.trim() && (TEXT_ONLY.test(name) || !/^<[!/a-z]/i.test(piece)))
    .map(({ 0: piece, index }) => ({ from: start + index + piece.search(/\S/), to: start + index + piece.trimEnd().length }));
}

/** The file behind a name as it stands in a page or in its styles: "a%20boat.png" is "a boat.png", but "50%.png" is called just that. */
export function fileOf(name, from) {
  const written = name.replace(/[?#].*$/, '');
  try { return path.resolve(path.dirname(from), decodeURIComponent(written)); } catch { return path.resolve(path.dirname(from), written); }
}

/** In styles: comments and strings, which are no files, and between them what is imported or named by its address. */
export const PARTS_OF_CSS = /\/\*[\s\S]*?\*\/|@import\s+(?:url\(\s*)?(?<imports>"[^"]+"|'[^']+'|[^'"\s);]+)\s*\)?(?<when>[^;]*);|"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*'|url\(\s*(?<url>"[^"]+"|'[^']+'|[^'")\s]+)\s*\)/g;
export const unquoted = (name) => name?.replace(/^(["'])(.*)\1$/s, '$2');

/** Where the comments of a page stand, { from, to }. What looks like one in a script or a style sheet is none. */
export function commentsIn(html) {
  const closed = readElements(html).filter(({ name }) => TEXT_ONLY.test(name));
  return [...html.matchAll(/<!--[\s\S]*?(?:-->|$)/g)].map(({ 0: comment, index }) => ({ from: index, to: index + comment.length })).filter(({ from }) => !closed.some(({ at, end }) => from > at && from < end));
}

/** Puts new pieces into a text: [{ from, to, text }], all of them counted in the old one. */
export const patch = (text, pieces) => [...pieces].sort((a, b) => b.from - a.from).reduce((result, piece) => result.slice(0, piece.from) + piece.text + result.slice(piece.to), text);

/** The number of the line a place stands in, as an editor counts. */
export const lineOf = (text, at) => text.slice(0, at).split('\n').length;
