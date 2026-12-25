/**
 * Reads the source files of an app without building it: what is a comment, a string or code, which lines count for which
 * system, what an import, an element or a component of JavaScript, Swift, Kotlin or Dart is. native-parts.mjs and
 * lib/native-duties.mjs ask it; it judges nothing itself.
 */
import fs from 'node:fs';

// ---- what is code and what is not. Every file is kept twice, at the same length: `code` has no comments and empty
// strings, `text` has no comments but its strings. A rule that needs a string looks into `text`, starting in code.

const C_LIKE = {
  swift: { nested: true, triple: true, hole: '\\(' }, kotlin: { nested: true, triple: true, single: true, hole: '${' }, java: { triple: true, single: true }, objc: { single: true },
  csharp: { triple: true, single: true }, dart: { nested: true, triple: true, single: true, hole: '${' }, gradle: { nested: true, triple: true, single: true, hole: '${' },
  css: { single: true, urls: true },
};
const COMMENT = 1, STRING = 2, WORDS = 3;

/** Marks [from, to, kind] of all comments and strings in a language of the C family. */
function marksOfC(s, lang) {
  const o = C_LIKE[lang], n = s.length, marks = [];
  let i = 0;
  const comment = () => {
    if (s[i + 1] === '/' && !(o.urls && s[i - 1] === ':')) {
      const end = s.indexOf('\n', i);
      marks.push([i, i = end < 0 ? n : end, COMMENT]);
      return true;
    }
    if (s[i + 1] !== '*') return false;
    const from = i;
    let depth = 1;
    for (i += 2; depth > 0;) {
      const close = s.indexOf('*/', i);
      if (close < 0) { i = n; break; }
      const inner = o.nested ? s.slice(i, close).indexOf('/*') : -1;
      if (inner >= 0) { depth++; i += inner + 2; } else { depth--; i = close + 2; }
    }
    marks.push([from, i, COMMENT]);
    return true;
  };
  const string = () => {
    const quote = s[i], before = s.slice(Math.max(0, i - 3), i);
    const hashes = lang === 'swift' ? before.match(/#*$/)[0] : '';
    const raw = hashes !== '' || (lang === 'dart' && /(?:^|\W)r$/.test(before)) || (lang === 'csharp' && /@\$?$|\$@$/.test(before));
    const hole = lang === 'csharp' ? (/\$@?$/.test(before) ? '{' : null) : raw ? null : o.hole;
    const triple = o.triple && s.startsWith(quote.repeat(3), i);
    const end = (triple ? quote.repeat(3) : quote) + hashes;
    i += triple ? 3 : 1;
    let from = i;
    while (i < n && !s.startsWith(end, i)) {
      if (s[i] === '\n' && !triple && !(raw && lang === 'csharp')) break;
      if (hole && s.startsWith(hole, i) && !(hole === '{' && s[i + 1] === '{')) {
        marks.push([from, i, STRING]);
        i += hole.length;
        code(hole.endsWith('(') ? ')' : '}');
        from = i;
      } else i += (s[i] === '\\' && !raw && !(triple && lang === 'kotlin')) || (hole === '{' && s[i] === '{') ? 2 : 1;
    }
    marks.push([from, Math.min(i, n), STRING]);
    if (s.startsWith(end, i)) i += end.length;
  };
  /** Reads code up to the end of the file, or up to the bracket that closes a hole in a string. */
  const code = (close) => {
    const open = close === ')' ? '(' : '{';
    let depth = 0;
    while (i < n) {
      const k = s.charCodeAt(i);
      if (k === 47 && comment()) continue;
      if (k === 34 || (k === 39 && o.single)) { string(); continue; }
      if (close) {
        if (s[i] === open) depth++;
        if (s[i] === close && depth-- === 0) { i++; return; }
      }
      i++;
    }
  };
  code();
  return marks;
}

const BEFORE_VALUE = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'void', 'yield', 'await', 'delete', 'new', 'instanceof', 'throw', 'default']);
const TAG = /[A-Za-z_$][\w$.:-]*/y, WORD = /[A-Za-z_$][\w$]*/y;
const startsWord = (k) => (k >= 97 && k <= 122) || (k >= 65 && k <= 90) || k === 95 || k === 36;

/** The same for JavaScript and TypeScript, plus a list of all JSX elements with their attributes. */
function marksOfJs(s, jsx) {
  const n = s.length, marks = [], elements = [], open = [];
  let i = 0, last = -1, word = '';
  const comment = () => {
    const kind = s[i + 1];
    if (kind !== '/' && kind !== '*') return false;
    const end = s.indexOf(kind === '/' ? '\n' : '*/', i + 2);
    marks.push([i, i = end < 0 ? n : kind === '/' ? end : end + 2, COMMENT]);
    return true;
  };
  const string = () => {
    const quote = s[i], from = ++i;
    while (i < n && s[i] !== quote && s[i] !== '\n') i += s[i] === '\\' ? 2 : 1;
    marks.push([from, Math.min(i, n), STRING]);
    if (s[i] === quote) i++;
  };
  const template = () => {
    let from = ++i;
    while (i < n && s[i] !== '`') {
      if (s[i] === '$' && s[i + 1] === '{') { marks.push([from, i, STRING]); i += 2; code(true); from = i; } else i += s[i] === '\\' ? 2 : 1;
    }
    marks.push([from, Math.min(i, n), STRING]);
    i++;
  };
  /** True where a value has to follow: there `/` opens a pattern and `<` may open an element. */
  const valueNext = () => last < 0 || (word ? BEFORE_VALUE.has(word) : '(,=?:{}[&|!;+-*%~^<>'.includes(s[last]));
  const pattern = () => {
    let group = false;
    for (let at = i + 1; at < n && s[at] !== '\n'; at++) {
      if (s[at] === '\\') at++;
      else if (s[at] === '[') group = true;
      else if (s[at] === ']') group = false;
      else if (s[at] === '/' && !group) { marks.push([i + 1, at, STRING]); i = at + 1; last = at; word = ''; return true; }
    }
    return false;
  };
  const space = () => { while (i < n && (s.charCodeAt(i) <= 32 || (s[i] === '/' && comment()))) if (s.charCodeAt(i) <= 32) i++; };
  /** Reads one element. Gives false, with nothing changed, if it was a type or a comparison. */
  const element = () => {
    const from = i, had = [marks.length, elements.length, open.length];
    const el = { name: '', at: i, tagEnd: 0, end: 0, parent: open.at(-1) ?? null, attrs: [] };
    elements.push(el);
    open.push(el);
    if (readElement(el)) { open.pop(); return true; }
    i = from;
    [marks.length, elements.length, open.length] = had;
    return false;
  };
  const readElement = (el) => {
    TAG.lastIndex = ++i;
    el.name = TAG.exec(s)?.[0] ?? '';
    i += el.name.length;
    if (s[i] === '<' && el.name) for (let depth = 0; i < n;) { if (s[i] === '<') depth++; if (s[i] === '>' && s[i - 1] !== '=') depth--; i++; if (!depth) break; }
    for (;;) {
      space();
      if (i >= n) return false;
      if (s[i] === '/' && s[i + 1] === '>') { i += 2; el.tagEnd = el.end = i; return true; }
      if (s[i] === '>') { i++; break; }
      const attr = { name: '...', at: i, from: i, to: i };
      if (s[i] === '{') { i++; code(true); attr.to = i; el.attrs.push(attr); continue; }
      TAG.lastIndex = i;
      attr.name = TAG.exec(s)?.[0];
      if (!attr.name || !el.name) return false;
      i += attr.name.length;
      attr.to = i;
      space();
      if (s[i] === '=') {
        i++;
        space();
        attr.from = i;
        if (s[i] === '"' || s[i] === "'") {
          const end = s.indexOf(s[i], i + 1);
          if (end < 0) return false;
          marks.push([i + 1, end, STRING]);
          i = end + 1;
        } else if (s[i] === '{') { i++; code(true); } else if (s[i] !== '<' || !element()) return false;
        attr.to = i;
      }
      el.attrs.push(attr);
    }
    el.tagEnd = i;
    if (s.indexOf(`</${el.name}`, i) < 0) return false;
    for (;;) {
      const words = i;
      while (i < n && s[i] !== '{' && s[i] !== '<') i++;
      if (i > words) marks.push([words, i, WORDS]);
      if (i >= n || (s[i] === '<' && s[i + 1] === '/')) { i = (i < n && s.indexOf('>', i) + 1) || n; el.end = i; return true; }
      if (s[i] === '{') { i++; code(true); } else if (!element()) i++;
    }
  };
  /** Reads code up to the end of the file, or up to the brace that closes a hole in a template or an element. */
  const code = (inBraces) => {
    let depth = 0;
    last = -1;
    word = '';
    while (i < n) {
      const k = s.charCodeAt(i);
      if (k <= 32) { i++; continue; }
      if (startsWord(k)) { WORD.lastIndex = i; word = WORD.exec(s)[0]; i += word.length; last = i - 1; continue; }
      if (k === 47 && (comment() || (valueNext() && pattern()))) continue;
      if (k === 34 || k === 39 || k === 96) {
        if (k === 96) template(); else string();
        last = i - 1;
        word = '';
        continue;
      }
      if (k === 60 && jsx && valueNext() && s[last] !== '}' && (s[last] !== '>' || s[last - 1] === '=') && (s[i + 1] === '>' || startsWord(s.charCodeAt(i + 1)))) {
        const before = [last, word];
        if (element()) { last = i - 1; word = ''; continue; }
        [last, word] = before;
      }
      if (k === 123) depth++;
      if (k === 125 && depth-- === 0 && inBraces) { i++; return; }
      last = i++;
      word = '';
    }
  };
  if (s.startsWith('#!')) marks.push([0, i = s.indexOf('\n') + 1 || n, COMMENT]);
  code(false);
  return { marks, elements };
}

/** A copy without the marked places: spaces instead, and the same line breaks. */
function blank(s, marks, ...kinds) {
  const out = [];
  let at = 0;
  for (const [from, to, kind] of marks) {
    if (!kinds.includes(kind) || to <= from || from < at) continue;
    out.push(s.slice(at, from), spaces(s.slice(from, to)));
    at = to;
  }
  return out.join('') + s.slice(at);
}
const spaces = (cut) => (cut.includes('\n') ? cut.replace(/[^\n]+/g, (line) => ' '.repeat(line.length)) : ' '.repeat(cut.length));

/** The place of the bracket that closes the one at `open`, in code without strings. */
export function closing(code, open) {
  const left = code[open], right = { '(': ')', '{': '}', '[': ']' }[left];
  for (let i = open, depth = 0; i < code.length; i++) {
    if (code[i] === left) depth++;
    else if (code[i] === right && --depth === 0) return i;
  }
  return code.length;
}

/** Everything that belongs to a call that starts at `at`: its brackets, its closures and, for Swift, the modifiers behind it. */
export function wholeCall(code, at, modifiers = false) {
  let i = at + (/^[\w.]*/.exec(code.slice(at, at + 200))[0].length);
  let end = i;
  for (;;) {
    while (i < code.length && /\s/.test(code[i])) i++;
    if (code[i] === '(' || code[i] === '{') { i = end = closing(code, i) + 1; continue; }
    const more = modifiers ? /^(?:\.\w+|\w+\s*:\s*(?=\{))/.exec(code.slice(i, i + 80)) : null;
    if (!more) return end;
    i += more[0].length;
    end = i;
  }
}

/** One file with its two copies, its lines, and what the rules want to know about it. */
export function readSource(entry) {
  const source = fs.readFileSync(entry.file, 'utf8').replace(/^\uFEFF/, ' ');
  const { lang } = entry;
  // a bundle that nobody writes by hand
  if ((lang === 'js' || lang === 'css') && source.length > 20000 && source.length / (source.match(/\n/g)?.length || 1) > 400) return null;
  const f = { ...entry, source, code: source, text: source, elements: [] };
  let marks = [];
  if (C_LIKE[lang]) marks = marksOfC(source, lang);
  else if (lang === 'js' || lang === 'ts') ({ marks, elements: f.elements } = marksOfJs(source, lang === 'js'));
  else if (lang !== 'plain' && lang !== 'json') f.code = f.text = source.replace(/<!--[\s\S]*?-->/g, spaces);
  if (marks.length) {
    f.code = blank(source, marks, COMMENT, STRING, WORDS);
    f.text = blank(source, marks, COMMENT, WORDS);
  }
  if (lang === 'swift' || lang === 'kotlin') hidePreviews(f);
  if (['swift', 'objc', 'csharp'].includes(lang) && f.code.includes('#if')) readSwitches(f);
  return f;
}

/** What a compiler switch says in a release for iOS or for Android; a switch that is not listed belongs to the team. */
const SWITCHES = {
  ios: { iOS: true, tvOS: false, watchOS: false, macOS: false, visionOS: false, xrOS: false, Linux: false, Windows: false, Android: false, macCatalyst: false, simulator: false, UIKit: true, AppKit: false,
    WatchKit: false, SKIP: false, DEBUG: false, TARGET_OS_IOS: true, TARGET_OS_IPHONE: true, TARGET_OS_TV: false, TARGET_OS_OSX: false, TARGET_OS_VISION: false, TARGET_OS_WATCH: false,
    TARGET_OS_MACCATALYST: false, TARGET_OS_SIMULATOR: false, IOS: true, ANDROID: false, WINDOWS: false, MACCATALYST: false, TIZEN: false },
  android: { IOS: false, ANDROID: true, WINDOWS: false, MACCATALYST: false, TIZEN: false, DEBUG: false },
};
/** `os(iOS) && !SKIP` for one system: true, false, or undefined where the team decides. */
function holds(condition, known) {
  const tokens = condition.match(/\b(?:os|canImport|targetEnvironment|defined)\s*\(\s*\w+\s*\)|\b\w+\s*\([^)]*\)|&&|\|\||[!()]|\w+/g) ?? [];
  let i = 0;
  const one = () => {
    const token = tokens[i++] ?? '';
    if (token === '!') { const value = one(); return value === undefined ? value : !value; }
    if (token === '(') { const value = any(); i++; return value; }
    const name = /\(\s*(\w+)\s*\)$/.exec(token)?.[1] ?? token;
    return name === '0' ? false : name === '1' ? true : Object.hasOwn(known, name) ? known[name] : undefined;
  };
  const both = () => { let value = one(); while (tokens[i] === '&&') { i++; const next = one(); value = value === false || next === false ? false : value && next; } return value; };
  const any = () => { let value = both(); while (tokens[i] === '||') { i++; const next = both(); value = value || next || (value === undefined || next === undefined ? undefined : false); } return value; };
  return any();
}

/** Code behind `#if os(tvOS)` or `#if DEBUG` is no part of the app people get; in C# the switch says for which system a line counts. */
function readSwitches(f) {
  const systems = f.lang === 'csharp' ? ['ios', 'android'] : ['ios'], open = [], cuts = [];
  const close = (one, to) => {
    const mask = systems.reduce((sum, key) => sum | (one.on[key] === false ? 0 : SIDE[key]), 0);
    if (!mask) cuts.push([one.from, to, COMMENT]);
    else if (f.lang === 'csharp' && mask !== BOTH) (f.switched ??= []).push([one.from, to, mask]);
  };
  for (const m of f.code.matchAll(/^[ \t]*#[ \t]*(ifdef|ifndef|if|elseif|elif|else|endif)\b([^\n]*)$/gm)) {
    const [, word, rest] = m, from = m.index + m[0].length, top = open.at(-1);
    if (word.startsWith('if')) {
      const on = Object.fromEntries(systems.map((key) => { const value = holds(rest, SWITCHES[key]); return [key, word === 'ifndef' && value !== undefined ? !value : value]; }));
      open.push({ from, on, before: { ...on } });
    } else if (top) {
      close(top, m.index);
      if (word === 'endif') { open.pop(); continue; }
      for (const key of systems) {
        const had = top.before[key], value = word === 'else' ? true : holds(rest, SWITCHES[key]);
        top.on[key] = had === true || value === false ? false : had === undefined || value === undefined ? undefined : true;
        top.before[key] = had || value || (had === undefined || value === undefined ? undefined : false);
      }
      top.from = from;
    }
  }
  if (!cuts.length) return;
  // an outer block that is cut holds the inner ones
  cuts.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  f.code = blank(f.code, cuts, COMMENT);
  f.text = blank(f.text, cuts, COMMENT);
}

/** End of a Kotlin function whose parameters close at `at`: behind its block, its expression, or nothing at all. */
function endOfFun(code, at) {
  const head = /^\)\s*(?::\s*[^{}=\n]+)?\s*([{=])/.exec(code.slice(at, at + 300));
  if (!head) return at + 1;
  const body = at + head[0].length - 1;
  return head[1] === '{' ? closing(code, body) + 1 : expressionEnd(code, body + 1 + code.slice(body + 1).search(/\S|$/), '\n');
}

/** Previews for the editor are no screens of the app. */
function hidePreviews(f) {
  if (!f.code.includes('Preview')) return;
  const cuts = [];
  if (f.lang === 'swift') {
    for (const m of f.code.matchAll(/#Preview\b[^{]*\{|\bstruct\s+\w+\s*:[^{]*\bPreviewProvider\b[^{]*\{/g)) cuts.push([m.index, closing(f.code, m.index + m[0].length - 1) + 1, COMMENT]);
  } else {
    for (const m of f.code.matchAll(/@(?!PreviewParameter)\w*Preview\w*\b(?:(?!\bclass\b)[\s\S]){0,400}?\bfun\s+\w+\s*\(/g)) {
      cuts.push([m.index, endOfFun(f.code, closing(f.code, m.index + m[0].length - 1)), COMMENT]);
    }
  }
  f.code = blank(f.code, cuts, COMMENT);
  f.text = blank(f.text, cuts, COMMENT);
}

export function lineOf(f, index) {
  if (!f.starts) { f.starts = [0]; for (let i = f.source.indexOf('\n'); i >= 0; i = f.source.indexOf('\n', i + 1)) f.starts.push(i + 1); }
  let low = 0, high = f.starts.length - 1;
  while (low < high) { const mid = (low + high + 1) >> 1; if (f.starts[mid] <= index) low = mid; else high = mid - 1; }
  return low + 1;
}

/** The line of a hit, short enough for a table. Made only for the few that are shown. */
export function snippetOf({ snippet, source, index }) {
  if (snippet) return snippet;
  const start = source.lastIndexOf('\n', index - 1) + 1;
  let stop = source.indexOf('\n', index);
  // `<Tabs` or `HStack {` alone says nothing: take the next line too
  const more = (cut) => cut.length < 24 && (cut.split(/[([{]/).length > cut.split(/[)\]}]/).length || /<[\w.]+[^>]*$/.test(cut));
  for (let i = 0; i < 2 && stop > 0 && more(source.slice(start, stop).trim()); i++) stop = source.indexOf('\n', stop + 1);
  const line = source.slice(start, stop < 0 ? undefined : stop).trimEnd();
  const from = line.length > 100 && index - start > 60 ? index - start - 10 : 0;
  const cut = line.slice(from).replace(/\s+/g, ' ').trim();
  return (from ? '… ' : '') + (cut.length > 88 ? `${cut.slice(0, 86).trimEnd()} …` : cut);
}

// ---- where a line counts: files and branches for one system. 1 = iOS, 2 = Android, 3 = both

export const IOS = 1, ANDROID_ONLY = 2, BOTH = 3;
export const SIDE = { ios: IOS, iOS: IOS, android: ANDROID_ONLY };

export function systemsOfFile(rel, lang) {
  if (/\.ios\.[jt]sx?$|(?:^|\/)Platforms\/iOS\/|\/(?:ios\w*|apple)Main\//.test(rel)) return IOS;
  if (/\.android\.[jt]sx?$|(?:^|\/)Platforms\/Android\/|\/androidMain\//.test(rel)) return ANDROID_ONLY;
  if (['swift', 'objc', 'xib', 'plist'].includes(lang)) return IOS;
  if (['kotlin', 'java', 'xml'].includes(lang)) return rel.includes('/commonMain/') || /\.csproj$/.test(rel) ? BOTH : ANDROID_ONLY;
  return BOTH;
}

const ASKS = {
  js: /(!\s*)?(?:(?:Platform\.OS|process\.env\.EXPO_OS)\s*([=!])==?\s*['"](\w+)['"]|\b(?:is_?|IS_)(ios|IOS|Ios|iOS|android|Android|ANDROID)\b(?:\(\))?(?!\s*[:=(](?!=)))/g,
  dart: /(!\s*)?(?:\bPlatform\.is(IOS|Android)\b|(?:defaultTargetPlatform|\.platform)\s*([=!])=\s*TargetPlatform\.(iOS|android)\b)/g,
};

const NEXT_STATEMENT = /^\s*(?:const|let|var|return|if|for|while|switch|throw|try|export|import|function|class|type|interface)\b/;

/** End of the expression that starts at `at`: the next sign that closes it or parts it from the next one. */
export function expressionEnd(code, at, stops = ',;') {
  for (let i = at, depth = 0; i < code.length; i++) {
    const c = code[i];
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) { if (depth-- === 0) return i; }
    else if (depth === 0 && ((c !== '?' && stops.includes(c)) || (c === '?' && stops.includes('?') && !'.?'.includes(code[i + 1])))) return i;
    else if (depth === 0 && c === '\n' && stops && i > at && NEXT_STATEMENT.test(code.slice(i, i + 60))) return i;
  }
  return code.length;
}

/** `const ios = Platform.OS === 'ios'` or `import { ios } from './platform'`: from then on the name is the question. Shaped like the matches of ASKS.js. */
function asksByName(f) {
  const names = new Map(), { code, text } = f, out = [];
  for (const m of text.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::\s*boolean\s*)?=\s*(?:Platform\.OS|process\.env\.EXPO_OS)\s*([=!])==?\s*['"](\w+)['"]\s*(?=[;,\n])/g)) names.set(m[1], [m[2], m[3]]);
  for (const m of code.matchAll(/^[ \t]*import\b[^;]*?\{([^}]*)\}/gm)) for (const [name] of m[1].matchAll(/\b(?:on)?(?:ios|android|IOS|Android)\b/g)) names.set(name, ['=', name.replace(/^on/, '').toLowerCase()]);
  for (const [name, [sign, system]] of names) {
    if (/^(?:is_?|IS_)(?:ios|android)$/i.test(name)) continue;
    for (const m of code.matchAll(new RegExp(`(!\\s*)?(?<![\\w$.])${name.replace(/\$/g, '\\$')}(?![\\w$])(?!\\s*[:=(](?!=))`, 'g'))) {
      // `const ios` and `{ ios, … }` only name it; `{ios && <Arrow />}` asks
      const before = code.slice(Math.max(0, m.index - 8), m.index), named = /\b(?:const|let|var)\s+$/.test(before) || (/[{,]\s*$/.test(before) && /^\s*[,}]/.test(code.slice(m.index + m[0].length, m.index + m[0].length + 20)));
      if (!named || m[1]) out.push([Object.assign([m[0], m[1], sign, system], { index: m.index }), m]);
    }
  }
  return out;
}

/** [from, to, systems] for everything behind a question like `Platform.OS === 'ios'`. */
function branchesOf(f) {
  const out = [...(f.switched ?? [])], { code, text } = f;
  const add = (from, to, systems) => { if (to > from) out.push([from, to, systems]); };
  if (f.words.has('Platform') && f.words.has('select')) {
    for (const m of code.matchAll(/\bPlatform\.select\s*(?:<[^()]*>)?\(\s*\{/g)) {
      const open = m.index + m[0].length - 1, stop = closing(code, open), found = [];
      for (let i = open + 1; i < stop;) {
        const key = /^[\s,]*['"]?(\w+)['"]?\s*:/.exec(text.slice(i, stop));
        const end = expressionEnd(code, i + (key ? key[0].length : 0), ',');
        if (key) found.push([key[1], i, Math.min(end, stop)]);
        i = end + 1;
      }
      const named = found.reduce((sum, [key]) => sum | (SIDE[key] ?? 0), 0);
      for (const [key, from, to] of found) add(from, to, SIDE[key] ?? (key === 'native' ? BOTH : key === 'default' ? BOTH & ~named : 0));
    }
  }
  const ask = f.lang === 'dart' ? ASKS.dart : ASKS.js, asked = [...text.matchAll(ask)].map((m) => [m, m]);
  if (f.lang !== 'dart') asked.push(...asksByName(f));
  if (!asked.length) return out;
  for (const [m] of asked.sort((a, b) => a[0].index - b[0].index)) {
    if (!/\S/.test(code[m.index])) continue;
    // `open && ios ? a : b`: b is for both; `wide || ios ? a : b`: a is
    const joined = /(&&|\|\|)[\s(]*$/.exec(code.slice(Math.max(0, m.index - 20), m.index))?.[1];
    const [not, name, no] = f.lang === 'dart' ? [m[1], m[2] ?? m[4], m[3] === '!'] : [m[1], m[3] ?? m[4], m[2] === '!'];
    const side = { ios: IOS, android: ANDROID_ONLY }[name.toLowerCase()] ?? 0;
    const yes = Boolean(not) === no ? side : BOTH & ~side, other = BOTH & ~yes;
    let i = m.index + m[0].length;
    const skip = () => { while (/[\s)]/.test(code[i] ?? '')) { if (code[i] === ')') closed.push(i); i++; } };
    const closed = [];
    skip();
    if (code[i] === '?' && !'.?'.includes(code[i + 1])) {
      const colon = expressionEnd(code, i + 1, ':');
      if (joined !== '||') add(i + 1, colon, yes);
      if (code[colon] === ':' && joined !== '&&') add(colon + 1, expressionEnd(code, colon + 1, ',;:'), other);
      continue;
    }
    // the bracket of an if around the question
    const last = closed.at(-1), start = last === undefined ? -1 : openingOf(code, last), isIf = start > 0 && /\bif\s*$/.test(code.slice(Math.max(0, start - 8), start));
    if (code.startsWith('&&', i) || (!isIf && code.startsWith('and ', i))) {
      let end = expressionEnd(code, i + 2, ',;?');
      const or = code.slice(i, end).indexOf('||');
      if (or > 0) end = i + or;
      add(i + 2, end, yes);
      // if (isIOS && more) { … }
      const around = code[end] === ')' ? openingOf(code, end) : -1;
      if (around > 0 && /\bif\s*$/.test(code.slice(Math.max(0, around - 8), around))) { const [from, to] = statement(code, end + 1); add(from, to, yes); }
      continue;
    }
    if (!isIf || code.slice(start, last).includes('||')) continue;
    const whole = !code.slice(start, last).includes('&&');
    const [from, to] = statement(code, last + 1);
    add(from, to, yes);
    const rest = /^\s*else\b/.exec(code.slice(to, to + 40));
    if (rest && whole) { const [a, b] = statement(code, to + rest[0].length); add(a, b, other); }
    // if (Platform.OS === 'android') return …: the rest of the function is for the other one
    if (!rest && whole && /\breturn\b[^;]*;?\s*\}?\s*$/.test(code.slice(from, to))) add(to, expressionEnd(code, to, ''), other);
  }
  return out;
}

function openingOf(code, close) {
  for (let i = close, depth = 0; i >= 0; i--) {
    if (code[i] === ')') depth++;
    else if (code[i] === '(' && --depth === 0) return i;
  }
  return -1;
}

/** The statement or block that starts at `at`. */
function statement(code, at) {
  while (/\s/.test(code[at] ?? '')) at++;
  if (code[at] === '{') return [at, closing(code, at) + 1];
  const end = expressionEnd(code, at, ';\n');
  return [at, Math.min(end + 1, code.length)];
}

export const systemsAt = (f, index) => {
  let systems = f.systems;
  for (const [from, to, only] of (f.branches ??= branchesOf(f))) if (index >= from && index < to) systems &= only;
  return systems;
};

// ---- JavaScript: imports say what a name is, elements say where it is used

const IMPORT = /^[ \t]*import\s+(type\s+)?([^'"]*?)\s*\bfrom\s*(['"])([^'"\n]+)\3|^[ \t]*import\s*(['"])([^'"\n]+)\5/gm;
const REQUIRE = /\b(?:const|let|var)\s+(\{[^}]*\}|[\w$]+)\s*=\s*require\(\s*(['"])([^'"\n]+)\2\s*\)(?:\.(\w+))?/g;
export const packageOf = (from) => from.split('/').slice(0, from.startsWith('@') ? 2 : 1).join('/');

export function importsOf(f) {
  const list = [], cuts = [];
  const names = (clause, from) => {
    const braces = /\{([^}]*)\}/.exec(clause);
    const rest = clause.replace(/\{[^}]*\}/, '').split(',').map((part) => part.trim()).filter(Boolean);
    for (const part of rest) list.push(/^\*\s*as\s+/.test(part) ? { local: part.replace(/^\*\s*as\s+/, ''), name: '*', from } : { local: part, name: 'default', from });
    for (const part of braces?.[1].split(',') ?? []) {
      const m = /^\s*(type\s+)?([\w$]+)(?:\s*(?:\bas\b|:)\s*([\w$]+))?\s*$/.exec(part);
      if (m && !m[1]) list.push({ local: m[3] ?? m[2], name: m[2], from });
    }
  };
  if (f.words.has('import')) {
    for (const m of f.text.matchAll(IMPORT)) {
      if (!/\S/.test(f.code[m.index + m[0].search(/\S/)] ?? ' ')) continue;
      cuts.push([m.index, m.index + m[0].length, STRING]);
      if (!m[1] && m[4]) names(m[2], m[4]);
      else if (m[6]) list.push({ local: '', name: '', from: m[6] });
    }
  }
  if (f.words.has('require')) {
    for (const m of f.text.matchAll(REQUIRE)) {
      if (f.code[m.index] === ' ') continue;
      cuts.push([m.index, m.index + m[0].length, STRING]);
      if (m[1].startsWith('{')) names(m[1], m[3]); else list.push({ local: m[1], name: m[4] ?? '*', from: m[3] });
    }
  }
  // re-exports are no use either
  for (const m of f.code.matchAll(/\bexport\s*(?:type\s*)?\{[^}]*\}(?:\s*from\s*['"]\s*['"])?/g)) cuts.push([m.index, m.index + m[0].length, STRING]);
  f.body = cuts.length ? blank(f.code, cuts.sort((a, b) => a[0] - b[0]), STRING) : f.code;
  return list;
}

/** Places where a name is really used: no key of an object, no type, no property of something else. */
export function usesOf(f, name) {
  const out = [];
  for (const m of f.body.matchAll(new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}(?![\\w$])`, 'g'))) {
    const before = f.body.slice(Math.max(0, m.index - 24), m.index), after = f.body.slice(m.index + name.length, m.index + name.length + 12);
    if (/\b(?:typeof|as|interface|type|function|class|const|let|var|enum)\s+$|<\/$|[\w$]<$/.test(before) || (/^\s*\??:/.test(after) && /[{,]\s*$/.test(before))) continue;
    out.push(m.index);
  }
  return out;
}

const JS_COMPONENT = new RegExp('^(?:export\\s+)?(?:default\\s+)?(?:async\\s+)?(?:function\\s+([A-Z][\\w$]*)|(?:const|let|var)\\s+([A-Z][\\w$]*)\\s*(?::[^=\\n]+)?=(?!=)'
  + '|class\\s+([A-Z][\\w$]*)\\s+extends\\b)', 'gm');
const JS_UNNAMED = /^export\s+default\s+(?:async\s+)?(?:function\s*\*?\s*\(|\(|(?:codegen|requireNative)\w+\s*[<(]|(?:React\.)?(?:memo|forwardRef)\s*(?:<[^()]*>)?\(\s*(?:function\s*)?\()/m;
const SWIFT_VIEW = /\b(?:View|UIView|UIControl|UIButton|UIStackView|UIViewController|UIViewRepresentable|UIViewControllerRepresentable|ViewModifier)\b/;

/** Components of the project: name and range. The name of an unnamed one comes from its file. */
export function componentsOf(f) {
  const out = [], blockEnd = (m) => closing(f.code, m.index + m[0].length - 1) + 1;
  if (f.lang === 'js' || f.lang === 'ts') {
    for (const m of f.body.matchAll(JS_COMPONENT)) {
      const from = m.index, open = m[2] ? -1 : f.body.indexOf('{', m[1] ? closing(f.body, f.body.indexOf('(', from)) : from);
      const to = m[2] ? statementEnd(f.body, m.index + m[0].length) : closing(f.body, open) + 1;
      out.push({ name: m[1] ?? m[2] ?? m[3], from, to });
    }
    const unnamed = JS_UNNAMED.exec(f.body);
    if (unnamed) out.push({ name: nameOfFile(f.rel), from: unnamed.index, to: statementEnd(f.body, unnamed.index + 14) });
  } else if (f.lang === 'swift') {
    for (const m of f.code.matchAll(/\b(?:struct|class)\s+([A-Z]\w*)\s*(?:<[^{>]*>)?\s*:\s*([^{]*)\{/g)) {
      if (SWIFT_VIEW.test(m[2])) out.push({ name: m[1], from: m.index, to: blockEnd(m), page: /\bUIViewController\b/.test(m[2]) });
    }
  } else if (f.lang === 'kotlin' || f.lang === 'java') {
    for (const m of f.code.matchAll(/@Composable\b(?:(?!\bfun\b)[\s\S]){0,300}?\bfun\s+(?:<[^>]*>\s*)?(?:\w+\.)?([A-Z]\w*)\s*\(/g)) {
      out.push({ name: m[1], from: m.index, to: endOfFun(f.code, closing(f.code, m.index + m[0].length - 1)) });
    }
    // class MyBar(context: Context) : FrameLayout(context) { and class MyBar extends FrameLayout {
    const base = '\\w*(?:View|Layout|ViewGroup|Dialog|DialogFragment|Toolbar|Switch|Spinner)';
    for (const m of f.code.matchAll(new RegExp(`\\bclass\\s+([A-Z]\\w*)\\b(?:[^{;]*:\\s*[^{;]*\\b${base}\\s*\\(|\\s+extends\\s+(?:\\w+\\.)*${base}\\b)[^{;]*\\{`, 'g'))) {
      out.push({ name: m[1], from: m.index, to: blockEnd(m) });
    }
  } else if (f.lang === 'dart') {
    for (const m of f.code.matchAll(/\bclass\s+_?([A-Z]\w*?)(?:State)?\s+extends\s+(?:\w*Widget|State<(\w+)>)[^{]*\{/g)) out.push({ name: m[2] ?? m[1], from: m.index, to: blockEnd(m) });
  }
  return out;
}

export const nameOfFile = (rel) => {
  const parts = rel.replace(/(?:\.(?:ios|android|native))?\.\w+$/, '').split('/');
  const base = parts.at(-1) === 'index' ? parts.at(-2) ?? 'Index' : parts.at(-1);
  return base.replace(/(?:^|[^A-Za-z0-9]+)([A-Za-z0-9])/g, (_, letter) => letter.toUpperCase());
};

/** End of a `const X = …` without a semicolon: the next line that starts a new statement. */
function statementEnd(code, at) {
  for (let i = at, depth = 0; i < code.length; i++) {
    const c = code[i];
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (depth <= 0 && (c === ';' || (c === '\n' && /^\n(?:export|const|let|var|function|class|type|interface|import|async)\b/.test(code.slice(i, i + 12))))) return i + 1;
  }
  return code.length;
}

// ---- small questions to a file

/** `if #available(iOS 26, *)` and the like: the condition under which a line runs. */
export function whenAt(f, index) {
  if (!f.conditions) {
    f.conditions = [];
    const { code } = f;
    if (f.lang === 'swift' && f.words.has('available')) {
      for (const m of code.matchAll(/(guard\s+|if\s+(?:[^{}]*,\s*)?)?[#@]available\s*\(\s*iOS\s+(\d+)(?:\.\d+)*[^)]*\)/g)) {
        const label = `iOS ${m[2]}+`, after = m.index + m[0].length;
        if (m[1]?.startsWith('guard')) { f.conditions.push([after, expressionEnd(code, closing(code, code.indexOf('{', after)) + 1, ''), label]); continue; }
        const open = code.indexOf('{', after);
        if (open < 0) continue;
        const stop = closing(code, open);
        f.conditions.push([open, stop, label]);
        const rest = m[1] ? /^\s*else\s*\{/.exec(code.slice(stop + 1, stop + 40)) : null;
        if (rest) { const from = stop + 1 + rest[0].length - 1; f.conditions.push([from, closing(code, from), `before iOS ${m[2]}`]); }
      }
    } else if ((f.lang === 'kotlin' || f.lang === 'java') && f.words.has('SDK_INT')) {
      for (const m of code.matchAll(/\bif\s*\(\s*(?:Build\.)?(?:VERSION\.)?SDK_INT\s*(>=?|<=?)\s*(?:Build\.)?(?:VERSION_CODES\.)?(\w+)\s*\)\s*(\{)?/g)) {
        const from = m.index + m[0].length, to = m[3] ? closing(code, from - 1) : expressionEnd(code, from, ';\n');
        f.conditions.push([from, to, `SDK ${m[1]} ${m[2]}`]);
      }
    }
  }
  return f.conditions.length ? f.conditions.filter(([from, to]) => index >= from && index < to).map((c) => c[2]).join(', ') : '';
}

export const has = (f, ...words) => words.some((word) => f.words.has(word));
/** Runs a pattern over the code, or over the text with its strings, and gives the places that start in code. */
export function* each(f, pattern, where = 'code') {
  for (const m of f[where].matchAll(pattern)) if (where === 'code' || /\S/.test(f.code[m.index])) yield m;
}
export const rangesOf = (f, pattern) => [...each(f, pattern)].map((m) => [m.index, wholeCall(f.code, m.index)]);
export const attribute = (el, name) => el.attrs.find((attr) => attr.name === name);
export const valueOf = (f, attr) => (attr ? f.text.slice(attr.from, attr.to).replace(/^\{\s*|\s*\}$/g, '').trim() : undefined);
export const isOff = (value) => value === 'false';