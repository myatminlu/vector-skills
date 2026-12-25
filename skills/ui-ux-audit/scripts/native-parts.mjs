#!/usr/bin/env node
/**
 * Which parts of this app come from the system, and which does it draw itself? Reads the source code of an iOS or
 * Android app: SwiftUI, UIKit, Jetpack Compose, Android Views, Expo and React Native, Flutter, Compose Multiplatform,
 * .NET MAUI, Ionic, Capacitor and other web view shells. No build, no device, nothing leaves the machine.
 *
 *   node native-parts.mjs ./my-app
 *   node native-parts.mjs ./my-app --only ios --out ux-audit/native-parts.md
 *   node native-parts.mjs ./my-app --json > parts.json
 *
 *   --out <file>        the full table as Markdown (default ux-audit/native-parts.md)
 *   --only ios|android  one system only
 *   --json              the whole result for machines on the screen; writes a Markdown file only together with --out
 *
 * The answer decides the audit. A system part takes over a new system look, the accessibility settings and the
 * gestures by itself. Whoever draws a part has to rebuild all of that, so it is checked on the device, point by point.
 *
 * On Android "system" means a part of the platform or of Google's Material library.
 *
 * What you must NOT conclude from it:
 * - "system" is not "good" and "drawn" is not "bad". An own design is allowed; it only owes more checks.
 * - The code does not say how a part looks, whether a screen is ever reached, or what a tap does.
 * - "not found" means: none of the names this script knows. Parts from packages it does not know are called unclear.
 * - A signal is a place to look at on the device, not a mistake.
 *
 * Left out: node_modules, Pods, build folders, git-ignored folders (the ios/ and android/ folders that Expo makes),
 * tests, stories, previews, minified and generated files, files over 1 MB, links, code for the web only, and what
 * stands behind #if for debug builds or for other systems such as tvOS and macOS.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { runMain, UserError } from './lib/browser.mjs';

// ---- the parts, and what follows from "system" and "drawn"

const SYSTEMS = { ios: 'iOS', android: 'Android' };
const PARTS = {
  tabs: 'Tab bar, rail, drawer', header: 'Header, top app bar', largeTitle: 'Large title', back: 'Back', toolbar: 'Toolbar', sheet: 'Sheet', cover: 'Full screen page', alert: 'Alert, dialog',
  choice: 'Action sheet', menu: 'Menu', list: 'List and rows', switch: 'Switch', segmented: 'Segmented control, top tabs', picker: 'Picker, date, time', field: 'Text field', search: 'Search',
  share: 'Share', haptics: 'Haptics', icons: 'Icons', type: 'Type', colours: 'Colours', glass: 'Glass, blur', splash: 'Splash',
};

// one sentence each: system part on iOS, on Android, drawn part on iOS, on Android
const FOLLOWS = {
  tabs: ['The real tab bar: glass on iOS 26+, a large label when a tab is held, and it moves to the side on iPhone Duo by itself.',
    'Material\'s own bar, rail or drawer: role, selected state and insets come with it.',
    'Stays a flat strip on iOS 26+. Glass, the large label when a tab is held, Reduce Transparency and the place on iPhone Duo are yours to build.',
    'Role, selected state, touch feedback, insets and the user\'s own colours are yours to build.'],
  header: ['A real navigation bar: glass buttons and an edge effect on iOS 26+, and it moves to the side on iPhone Duo.',
    'A bar of the platform: insets and the arrow at the start side come with it.',
    'No glass buttons, no edge effect, no move on iPhone Duo. Title at large text, Back and reading order are yours to build.',
    'Insets, the arrow at the start side and the title at large text are yours to build.'],
  largeTitle: ['Shrinks into the bar while people scroll, if a scroll view fills the screen.', 'Material\'s tall app bar: collapses with its scroll behaviour.',
    'An own big text does not move into the bar while people scroll.', 'An own big text does not collapse while people scroll.'],
  back: ['Swipe back works by itself, from iOS 26 on over the whole width: own sideways gestures compete with it.', 'Back button and back gesture of the system work by themselves.',
    'An own way back: test the swipe back on every screen that has it.', 'Own handling of Back: it has to close keyboard, sheet, dialog and screen in this order.'],
  toolbar: ['Real bar buttons: glass groups, an overflow menu and the place on iPhone Duo come with them.', 'Material\'s toolbar: insets and touch feedback come with it.',
    'Grouping, overflow, names for VoiceOver and safe areas are yours to build.', 'Insets, touch feedback and names for TalkBack are yours to build.'],
  sheet: ['The system\'s sheet: glass and inset at half height on iOS 26+, swipe down closes it.', 'Material\'s bottom sheet: swipe and Back close it.',
    'No glass and not inset on iOS 26+. Swipe down, grabber, heights and VoiceOver focus are yours to build.', 'Back does not close it by itself. Swipe, insets and TalkBack focus are yours to build.'],
  cover: ['A modal page of the system. Look for a visible way out.', 'A screen or window above the app: Back closes it.',
    'An own layer over the screen: swipe down and VoiceOver focus are yours to build.', 'An own layer over the screen: Back and TalkBack focus are yours to build.'],
  alert: ['The real alert: look, focus and VoiceOver come with it.', 'A dialog of the platform: Back, focus and TalkBack come with it.',
    'An own box: focus, VoiceOver and the alert look since iOS 26 (bolder, text at the leading edge) are yours to build.', 'An own box: Back, tap outside, focus and TalkBack are yours to build.'],
  choice: ['The real action sheet: since iOS 26 it opens out of the button that was tapped, if the code names that button.', 'A sheet or menu of the platform: Back closes it.',
    'An own list at the lower edge is the look of iOS 18: the system opens its list out of the tapped button since iOS 26.', 'An own list: Back, insets and TalkBack focus are yours to build.'],
  menu: ['The real menu: place, look, focus and VoiceOver come with it.', 'A menu of the platform: place, Back and TalkBack come with it.',
    'An own popup: place at the screen edges, tap outside, focus and VoiceOver are yours to build.', 'An own popup: place at the screen edges, Back, focus and TalkBack are yours to build.'],
  list: ['System rows: swipe actions, separators and large text come with them.', 'Rows of the platform: heights, touch feedback and text styles come with them.',
    'The scrolling is the system\'s, the rows are your own: large text, press state and one VoiceOver stop per row are yours to build.',
    'The scrolling is the system\'s, the rows are your own: 48 dp, touch feedback and one TalkBack stop per row are yours to build.'],
  switch: ['The real switch: role, state, haptics and the new size come with it.', 'A switch of the platform: role and state come with it.',
    'Role, on and off, haptics and the look are yours to build.', 'Role, on and off, and 48 dp are yours to build.'],
  segmented: ['The real segmented control: role, selected state and look come with it.', 'A Material part: role and selected state come with it.',
    'Role, selected state, look and large text are yours to build.', 'Role, selected state, touch feedback and large text are yours to build.'],
  picker: ['The real picker: language, date format and haptics come with it.', 'A picker of the platform: language and the 12 or 24 hour setting come with it.',
    'Language, date format, haptics and VoiceOver (swipe up and down changes the value) are yours to build.', 'Language, date format, 12 or 24 hours and TalkBack are yours to build.'],
  field: ['The system\'s text field: selection and dictation work, autofill once the content type is set.', 'The platform\'s text field: autofill works once the content type is set.',
    'A drawn field: test selection, magnifier, autofill and dictation.', 'A field without Material\'s dress: label, error for TalkBack and autofill are yours to build.'],
  search: ['The system\'s search: place, Cancel and keyboard come with it.', 'Material\'s search: opens and closes with Back by itself.',
    'An own field: clear button, Cancel, search key and focus are yours to build.', 'An own field: Back has to close it first; clear button and search key are yours to build.'],
  share: ['The system\'s share sheet.', 'The system\'s share sheet.', 'An own share dialog cannot reach every target of the system.', 'An own share dialog cannot reach every target of the system.'],
  haptics: ['Feedback patterns of the system. Silent in Low Power Mode and when switched off, so never the only answer to a tap.', 'Feedback constants of the platform.',
    'An own pattern. Never the only answer to a tap: it is silent in Low Power Mode.', 'A plain vibration. Google: rather no haptics than buzzy ones.'],
  icons: ['SF Symbols. A button with only an icon still needs a name for VoiceOver.', 'Material\'s icons. A button with only an icon still needs a name for TalkBack.',
    'Own icons: size and weight do not follow the text. A button with only an icon needs a name for VoiceOver.',
      'Own icons: size and weight do not follow the text. A button with only an icon needs a name for TalkBack.'],
  type: ['Text styles of the system: grow with the text size setting.', 'Type roles of the theme: grow with the text size setting.',
    'Own sizes: look at the largest text size first.', 'Own sizes. In sp they still grow with the setting: look at 200 % text size first.'],
  colours: ['System colours: dark mode and Increase Contrast come with them.', 'Colour roles of the theme: dark theme comes with them, the contrast setting only with dynamic colour or own versions.',
    'Own values: each needs four versions (light, dark, and both again for Increase Contrast).', 'Own values: do not follow the user\'s colours or the contrast setting.'],
  glass: ['A material of the system: follows Reduce Transparency and Increase Contrast by itself.', 'A material of the platform.',
    'An own blur or copy: no bending, no edge light, and it has to turn solid with Reduce Transparency by itself.', 'An own blur: check the contrast of the text on it.'],
  splash: ['The system\'s launch screen.', 'The system\'s splash screen (Android 12+).',
    'An own splash after the launch screen: measure how long it holds people up.', 'An own splash after the system\'s: two in a row on Android 12+.'],
};

// ---- reading the folder

const SKIP = new Set(['node_modules', 'Pods', 'build', 'DerivedData', 'dist', 'out', 'coverage', 'Carthage', 'SourcePackages', 'bin', 'obj', 'target', 'vendor', 'vendored', 'third_party',
  'thirdparty', 'ephemeral']);
const TESTS = new RegExp('^(?:tests?|__tests__|__mocks__|__snapshots__|mocks|e2e|specs?|fixtures|stories|storybook|test_driver|integration_test|\\w+Tests'
  + '|(?:android|common|ios|jvm|desktop|native|js|wasmJs|androidUnit|androidInstrumented)Test)$');
const TEST_FILE = /\.(?:test|spec|stories|story|e2e|mock)\.\w+$|_test\.dart$|Tests\.(?:swift|kt|java|cs|m)$/;
const MADE = /\.min\.\w+$|\.d\.ts$|\.(?:g|freezed|gr|mocks|pb\w*)\.dart$|\.(?:generated|[dD]esigner|g|g\.i|pb)\.\w+$|\.bundle\.js$/;
const WEB_FILE = /\.web\.[jt]sx?$|\+html\.[jt]sx?$/;
const OTHER_SYSTEM = new RegExp('\\.(?:macos|windows|tvos)\\.[jt]sx?$|(?:^|/)(?:[^/]*(?: Watch App|WatchKit|watchOS|tvOS|macOS|visionOS)[^/]*|macos|windows|linux'
  + '|Platforms/(?:Windows|MacCatalyst|Tizen)|(?:desktop|jvm|js|wasmJs|web|macos\\w*)Main)/');
const LANGS = { swift: 'swift', m: 'objc', mm: 'objc', h: 'objc', kt: 'kotlin', java: 'java', dart: 'dart', cs: 'csharp', gradle: 'gradle', kts: 'gradle',
  ts: 'ts', mts: 'ts', tsx: 'js', js: 'js', jsx: 'js', mjs: 'js', cjs: 'js', vue: 'web', svelte: 'web', html: 'web', htm: 'web', css: 'css', scss: 'css', storyboard: 'xib', xib: 'xib', xaml: 'xaml',
    plist: 'plist', xml: 'xml', csproj: 'xml',
  pbxproj: 'plain', xcconfig: 'plain', toml: 'plain', properties: 'plain' };
const BY_NAME = { 'package.json': 'json', 'app.json': 'json', 'app.config.json': 'json', 'capacitor.config.json': 'json', 'Contents.json': 'json', 'Podfile.properties.json': 'json',
  'pubspec.yaml': 'plain',
  Podfile: 'plain' };

/** The lines of one .gitignore as tests on paths below its folder. The last test that fits decides, as in git. */
function gitRules(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).map((line) => line.trimEnd()).filter((line) => line && !line.startsWith('#')).map((line) => {
    const back = line.startsWith('!');
    let glob = back ? line.slice(1) : line;
    const folder = glob.endsWith('/');
    if (folder) glob = glob.slice(0, -1);
    const fixed = glob.includes('/');
    const pattern = glob.replace(/^\//, '').replace(/[.+^${}()|\\]/g, '\\$&').replace(/\[!/g, '[^')
      .replace(/\*\*\/|\/\*\*$|\*\*|\*|\?/g, (sign) => ({ '**/': '(?:.*/)?', '/**': '/.*', '**': '.*', '*': '[^/]*', '?': '[^/]' })[sign]);
    try { return { back, folder, test: new RegExp(`^${fixed ? '' : '(?:.*/)?'}${pattern}$`) }; } catch { return null; }
  }).filter(Boolean);
}

/** `sets` go from the outermost .gitignore to the innermost; each has its folder relative to the scanned one. */
function gitIgnores(sets, rel, isFolder) {
  let hit = false;
  for (const { base, rules } of sets) {
    const inside = base === '' ? rel : base.startsWith('../') ? `${base.slice(3)}/${rel}` : rel.slice(base.length + 1);
    for (const rule of rules) if ((isFolder || !rule.folder) && rule.test.test(inside)) hit = !rule.back;
  }
  return hit;
}

/** .gitignore files above the scanned folder, up to the folder that holds .git: a big repository often has only one. */
function rulesAbove(root) {
  const sets = [];
  for (let at = root, below = ''; !fs.existsSync(path.join(at, '.git'));) {
    const up = path.dirname(at);
    if (up === at) return [];
    below = path.posix.join(path.basename(at), below);
    at = up;
    // base "../x/y": the scanned folder is x/y below this .gitignore
    sets.unshift({ base: `../${below}`, rules: gitRules(path.join(at, '.gitignore')) });
  }
  // the scanned folder itself is ignored: the person chose it by hand, so rules from above do not count
  return sets.some(({ base, rules }) => rules.some((rule) => !rule.back && base.slice(3).split('/').some((_, i, parts) => rule.test.test(parts.slice(0, i + 1).join('/'))))) ? [] : sets;
}

/** Header.tsx next to Header.ios.tsx is the one for Android; next to Header.native.tsx it is the one for the website. */
function withTwins(files, left) {
  const partsOf = ({ rel }) => /^(.*?)(?:\.(ios|android|native))?\.[cm]?[jt]sx?$/.exec(rel) ?? [], NATIVE = 4, twins = new Map();
  for (const one of files) {
    const [, stem, kind] = partsOf(one);
    if (kind) twins.set(stem, (twins.get(stem) ?? 0) | { ios: IOS, android: ANDROID_ONLY, native: NATIVE }[kind]);
  }
  return files.filter((one) => {
    const [, stem, kind] = partsOf(one), others = twins.get(stem);
    if (!others || kind === 'ios' || kind === 'android') return true;
    one.systems = others & NATIVE && !kind ? 0 : BOTH & ~others;
    if (!one.systems) left.web++;
    return one.systems > 0;
  });
}

function walk(root) {
  const files = [], left = { folders: {}, git: [], tests: 0, made: 0, web: 0, other: 0, big: [], closed: [], links: 0, fonts: [] };
  const visit = (rel, sets) => {
    const own = gitRules(path.join(root, rel, '.gitignore'));
    if (own.length) sets = [...sets, { base: rel, rules: own }];
    let entries;
    try { entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { left.closed.push(`${rel}/`); return; }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const { name } = entry, inside = rel ? `${rel}/${name}` : name;
      if (entry.isSymbolicLink()) { left.links++; continue; }
      if (entry.isDirectory()) {
        if (name.startsWith('.') || /\.(?:framework|xcframework|app|bundle|lproj~)$/.test(name)) continue;
        // com/example/target is a package, not a build folder
        if (SKIP.has(name) && !/(?:^|\/)src\/\w+\/(?:java|kotlin)\//.test(inside)) { left.folders[name] = (left.folders[name] ?? 0) + 1; continue; }
        if (gitIgnores(sets, inside, true)) { left.git.push(`${inside}/`); continue; }
        if (TESTS.test(name)) { left.tests++; continue; }
        // copies of the web build inside the two native projects of Capacitor
        if (name === 'public' && /(?:ios\/App\/App|android\/app\/src\/main\/assets)$/.test(rel)) { left.made++; continue; }
        visit(inside, sets);
        continue;
      }
      if (/^SF-?Pro[\w-]*\.(?:otf|ttf)$/i.test(name)) left.fonts.push(inside);
      const lang = BY_NAME[name] ?? LANGS[name.slice(name.lastIndexOf('.') + 1)];
      if (!lang || !entry.isFile() || name === 'package-lock.json') continue;
      if (gitIgnores(sets, inside, false)) continue;
      if (TEST_FILE.test(name)) { left.tests++; continue; }
      if (MADE.test(name)) { left.made++; continue; }
      if (WEB_FILE.test(name)) { left.web++; continue; }
      if (OTHER_SYSTEM.test(inside)) { left.other++; continue; }
      if (lang === 'json' && name === 'Contents.json' && !rel.endsWith('.colorset')) continue;
      if (lang === 'xml' && !/AndroidManifest\.xml$|config\.xml$|\.csproj$|\/(?:layout|values|menu|navigation|mipmap)[\w-]*\/[^/]+$/.test(inside)) continue;
      const file = path.join(root, inside);
      const { size } = fs.statSync(file);
      if (size > 1024 * 1024 && lang !== 'plain') { left.big.push(inside); continue; }
      files.push({ rel: inside, file, lang, name });
    }
  };
  visit('', rulesAbove(root));
  return { files: withTwins(files, left), left };
}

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
function closing(code, open) {
  const left = code[open], right = { '(': ')', '{': '}', '[': ']' }[left];
  for (let i = open, depth = 0; i < code.length; i++) {
    if (code[i] === left) depth++;
    else if (code[i] === right && --depth === 0) return i;
  }
  return code.length;
}

/** Everything that belongs to a call that starts at `at`: its brackets, its closures and, for Swift, the modifiers behind it. */
function wholeCall(code, at, modifiers = false) {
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
function readSource(entry) {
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

function lineOf(f, index) {
  if (!f.starts) { f.starts = [0]; for (let i = f.source.indexOf('\n'); i >= 0; i = f.source.indexOf('\n', i + 1)) f.starts.push(i + 1); }
  let low = 0, high = f.starts.length - 1;
  while (low < high) { const mid = (low + high + 1) >> 1; if (f.starts[mid] <= index) low = mid; else high = mid - 1; }
  return low + 1;
}

/** The line of a hit, short enough for a table. Made only for the few that are shown. */
function snippetOf({ snippet, source, index }) {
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

// ---- what the names mean. Read in the code of the packages themselves (React Native 0.88, Expo SDK 58, React
// Navigation 7 and 8, Material 3 1.5, MDC 1.14); a package that is not listed here is reported as unclear, never guessed.

/** One line: package, two letters, names with their part. Letters for iOS and Android: s system, d drawn, - not there. `*` = whatever is used of it. */
const PACKAGES = `
react-native  ss  Alert:alert Switch:switch TextInput:field Share:share PlatformColor:colours DynamicColorIOS:colours
react-native  s-  ActionSheetIOS:choice
react-native  dd  FlatList:list SectionList:list VirtualizedList:list Vibration:haptics
react-native-gesture-handler  ss  Switch:switch TextInput:field LegacySwitch:switch LegacyTextInput:field
react-native-gesture-handler  dd  FlatList:list LegacyFlatList:list DrawerLayout:tabs
react-native-gesture-handler/ReanimatedDrawerLayout react-native-gesture-handler/DrawerLayout react-native-drawer-layout  dd  *:tabs
expo-router/js-top-tabs  dd  *:segmented
expo-router/ui  dd  TabList:tabs TabTrigger:tabs
@react-navigation/elements  dd  Header:header HeaderBackButton:back
@expo/ui  ss  BottomSheet:sheet List:list ListItem:list FieldGroup:list Picker:picker Switch:switch TextInput:field Icon:icons
@expo/ui/swift-ui  s-  Alert:alert BottomSheet:sheet ConfirmationDialog:choice ContextMenu:menu DatePicker:picker Form:list GlassEffectContainer:glass List:list Menu:menu NavigationStack:header
@expo/ui/swift-ui  s-  NavigationSplitView:header
@expo/ui/swift-ui  s-  Picker:picker SecureField:field ShareLink:share TabView:tabs TextField:field Toggle:switch Toolbar:toolbar
@expo/ui/swift-ui/modifiers  s-  glassEffect:glass
@expo/ui/jetpack-compose  -s  AlertDialog:alert BasicAlertDialog:alert DatePicker:picker DatePickerDialog:picker TimePicker:picker DockedSearchBar:search SearchBar:search DropdownMenu:menu
@expo/ui/jetpack-compose  -s  ExposedDropdownMenuBox:menu
@expo/ui/jetpack-compose  -s  HorizontalFloatingToolbar:toolbar ListItem:list ModalBottomSheet:sheet NavigationBar:tabs Switch:switch TextField:field TopAppBar:header
@expo/ui/jetpack-compose  -s  MultiChoiceSegmentedButtonRow:segmented SingleChoiceSegmentedButtonRow:segmented
@expo/ui/community/bottom-sheet  ss  *:sheet
@expo/ui/community/datetime-picker @expo/ui/community/picker  ss  *:picker
@expo/ui/community/segmented-control  ss  *:segmented
@expo/ui/community/menu  ss  *:menu
react-native-bottom-tabs  ss  *:tabs
@capacitor/native-tabs  ss  *:tabs
@lodev09/react-native-true-sheet  ss  *:sheet
@react-native-menu/menu react-native-context-menu-view zeego zeego/dropdown-menu zeego/context-menu  ss  *:menu
react-native-ios-context-menu  s-  *:menu
@react-native-picker/picker @react-native-community/datetimepicker react-native-date-picker  ss  *:picker
react-native-modal-datetime-picker react-native-picker-select  ss  *:picker
@react-native-segmented-control/segmented-control  sd  *:segmented
@expo/react-native-action-sheet  sd  *:choice
react-native-search-bar  ss  *:search
react-native-screens  ss  SearchBar:search
expo-haptics react-native-haptic-feedback @capacitor/haptics  ss  *:haptics
expo-sharing react-native-share @capacitor/share  ss  *:share
@capacitor/dialog  ss  *:alert
@capacitor/action-sheet  ss  *:choice
expo-splash-screen react-native-bootsplash @capacitor/splash-screen  ss  *:splash
react-native-splash-screen  sd  *:splash
expo-symbols  ss  *:icons
react-native-sfsymbols  s-  *:icons
expo-glass-effect @callstack/liquid-glass  s-  GlassView:glass GlassContainer:glass LiquidGlassView:glass LiquidGlassContainerView:glass
expo-blur @react-native-community/blur  dd  BlurView:glass
react-native-modal @rn-primitives/dialog @rn-primitives/alert-dialog  dd  *:alert
@gorhom/bottom-sheet react-native-actions-sheet react-native-raw-bottom-sheet react-native-modalize @tamagui/sheet  dd  *:sheet
react-native-popup-menu react-native-element-dropdown react-native-dropdown-picker @rn-primitives/dropdown-menu @rn-primitives/context-menu @rn-primitives/popover @rn-primitives/select  dd  *:menu
react-native-calendars react-native-ui-datepicker react-native-paper-dates @quidone/react-native-wheel-picker  dd  *:picker
react-native-switch react-native-toggle-element @rn-primitives/switch @tamagui/switch  dd  *:switch
react-native-tab-view @react-navigation/material-top-tabs  dd  *:segmented
@shopify/flash-list @legendapp/list  dd  *:list
@expo/vector-icons react-native-vector-icons lucide-react-native @tabler/icons-react-native phosphor-react-native react-native-heroicons  dd  *:icons
react-native-paper  ss  Switch:switch TextInput:field
react-native-paper  dd  Appbar:header BottomNavigation:tabs Dialog:alert Drawer:tabs List:list Menu:menu Searchbar:search SegmentedButtons:segmented Icon:icons
@rneui/themed @rneui/base react-native-elements  ss  Switch:switch Input:field
@rneui/themed @rneui/base react-native-elements  dd  BottomSheet:sheet ButtonGroup:segmented Dialog:alert Header:header Icon:icons ListItem:list SearchBar:search
native-base @gluestack-ui/themed  ss  Switch:switch Input:field
native-base @gluestack-ui/themed  dd  Actionsheet:choice AlertDialog:alert Menu:menu Modal:alert
tamagui  ss  Input:field TextArea:field
tamagui  dd  Sheet:sheet AlertDialog:alert Dialog:alert Select:picker Switch:switch Tabs:segmented ListItem:list
tamagui  uu  Menu:menu ContextMenu:menu
heroui-native  dd  BottomSheet:sheet Dialog:alert Menu:menu Switch:switch SearchField:search GlassView:glass
react-native-ui-lib  dd  ActionSheet:choice Dialog:alert Picker:picker SegmentedControl:segmented Switch:switch SearchInput:search ListItem:list
@ionic/react @ionic/vue @ionic/angular @ionic/angular/standalone  dd  IonTabBar:tabs IonHeader:header IonBackButton:back IonModal:sheet IonAlert:alert IonActionSheet:choice IonPopover:menu
@ionic/react @ionic/vue @ionic/angular @ionic/angular/standalone  dd  IonList:list IonToggle:switch
@ionic/react @ionic/vue @ionic/angular @ionic/angular/standalone  dd  IonSegment:segmented IonDatetime:picker IonPicker:picker IonSelect:picker IonInput:field IonTextarea:field IonSearchbar:search
@ionic/react @ionic/vue @ionic/angular @ionic/angular/standalone  dd  IonIcon:icons
`;

/** Where the usual sentence would be wrong for one of these parts. */
const SAYS = {
  'react-native:Switch': { android: 'The older switch of AppCompat, not the one of Material 3 (that comes with @expo/ui). Role and state come with it.' },
  'react-native:Alert': { android: 'The system\'s dialog, with three buttons at most and without a text field.' },
  'react-native:Vibration': { ios: 'One long buzz, no feedback pattern of the system (expo-haptics has those).' },
  'react-native:ActionSheetIOS': { ios: 'The real action sheet, but on iPhone at the lower edge as before iOS 26: React Native uses the anchor on iPad only.' },
  '@expo/react-native-action-sheet:*': { ios: 'The real action sheet, but on iPhone at the lower edge as before iOS 26: React Native uses the anchor on iPad only.',
    android: 'An own list in JavaScript at the lower edge: Back, insets and TalkBack focus are yours to check.' },
  'react-native-picker-select:*': { ios: 'The system\'s wheel in an own layer: test how it closes, and VoiceOver focus.' },
  'react-native-modal-datetime-picker:*': { ios: 'The system\'s wheel in an own layer: test how it closes, and VoiceOver focus.' },
  '@react-native-community/datetimepicker:*': { android: 'The older date dialog of the platform; the one of Material 3 only with design="material" and a Material 3 theme.' },
  '@react-native-segmented-control/segmented-control:*': { android: 'A copy of the iPhone control, drawn in JavaScript: no Material part.' },
  'expo-blur:BlurView': { ios: 'The older blur of the system, not Liquid Glass: no bending, no edge light. Look at it with Reduce Transparency.',
    android: 'Only a half-transparent layer unless a blur target and a blur method are set.' },
  '@react-native-community/blur:BlurView': { ios: 'The older blur of the system, not Liquid Glass: no bending, no edge light. Look at it with Reduce Transparency.' },
  'react-native-paper:TextInput': { ios: 'A system field in the dress of Material: it looks foreign on an iPhone.',
    android: 'The platform\'s field with a drawn frame: test the label and the error with TalkBack.' },
};
const NATIVE_MENU = 'The menu of the system only if a native menu adapter is registered in the project, else drawn.';
Object.assign(SAYS, { 'tamagui:Menu': { ios: NATIVE_MENU, android: NATIVE_MENU }, 'tamagui:ContextMenu': { ios: NATIVE_MENU, android: NATIVE_MENU } });
const KITS_SWITCH = ['react-native-gesture-handler', 'react-native-paper', '@rneui/themed', '@rneui/base', 'react-native-elements', 'native-base', '@gluestack-ui/themed'];
for (const kit of KITS_SWITCH) SAYS[`${kit}:Switch`] = SAYS['react-native:Switch'];
/** For whole frameworks that draw: they bring roles and states of their own, so "yours to build" would be wrong. */
const DRAWN_BY = {
  flutter: { ios: 'Drawn by Flutter, not by iOS: a new system look never reaches it. Test it with VoiceOver and the largest text size.',
    android: 'Drawn by Flutter after Material: test it with TalkBack and 200 % text size.' },
  compose: { ios: 'Drawn by Compose on a canvas: a new version of iOS changes nothing in it. Test it with VoiceOver and the largest text size.' },
  ionic: { ios: 'Drawn in HTML by Ionic, with the look from before iOS 26: a new system look never reaches it.',
    android: 'Drawn in HTML by Ionic after Material: test it with TalkBack and 200 % text size.' },
};

const LIBRARY = new Map();
for (const line of PACKAGES.trim().split('\n')) {
  const [names, letters, parts] = line.split(/\s{2,}/);
  for (const name of names.split(' ')) {
    const known = LIBRARY.get(name) ?? LIBRARY.set(name, []).get(name);
    for (const pair of parts.split(' ')) { const [use, part] = pair.split(':'); known.push({ use, part, letters }); }
  }
}
const KIND = { s: 'system', d: 'drawn', u: 'unclear' };

/** The same for Android, by package of the import. All of them are parts of the platform or of Material; `!` = the team draws the inside itself. */
const ANDROID = {
  'androidx.compose.material3': 'NavigationBar:tabs ShortNavigationBar:tabs NavigationRail:tabs WideNavigationRail:tabs ModalWideNavigationRail:tabs ModalNavigationDrawer:tabs '
    + 'DismissibleNavigationDrawer:tabs PermanentNavigationDrawer:tabs TopAppBar:header CenterAlignedTopAppBar:header MediumTopAppBar:header,largeTitle LargeTopAppBar:header,largeTitle '
    + 'MediumFlexibleTopAppBar:header,largeTitle LargeFlexibleTopAppBar:header,largeTitle TwoRowsTopAppBar:header,largeTitle BottomAppBar:toolbar FlexibleBottomAppBar:toolbar '
    + 'HorizontalFloatingToolbar:toolbar VerticalFloatingToolbar:toolbar ModalBottomSheet:sheet BottomSheetScaffold:sheet AlertDialog:alert BasicAlertDialog:alert DropdownMenu:menu '
    + 'ExposedDropdownMenuBox:menu ListItem:list Switch:switch SingleChoiceSegmentedButtonRow:segmented MultiChoiceSegmentedButtonRow:segmented TabRow:segmented PrimaryTabRow:segmented '
    + 'SecondaryTabRow:segmented ScrollableTabRow:segmented PrimaryScrollableTabRow:segmented SecondaryScrollableTabRow:segmented DatePicker:picker DatePickerDialog:picker DateRangePicker:picker '
    + 'TimePicker:picker TimePickerDialog:picker TimeInput:picker TextField:field OutlinedTextField:field SecureTextField:field OutlinedSecureTextField:field SearchBar:search '
    + 'DockedSearchBar:search AppBarWithSearch:search ExpandedFullScreenSearchBar:search',
  'androidx.compose.material3.adaptive.navigationsuite': 'NavigationSuiteScaffold:tabs',
  'androidx.compose.material': 'BottomNavigation:tabs NavigationRail:tabs ModalDrawer:tabs TopAppBar:header BottomAppBar:toolbar ModalBottomSheetLayout:sheet BottomSheetScaffold:sheet '
    + 'AlertDialog:alert DropdownMenu:menu ExposedDropdownMenuBox:menu ListItem:list Switch:switch TabRow:segmented ScrollableTabRow:segmented TextField:field OutlinedTextField:field',
  'androidx.compose.material.icons': 'Icons:icons',
  'androidx.compose.ui.window': 'Dialog:alert! Popup:menu!',
  'androidx.compose.foundation.text': 'BasicTextField:field! BasicSecureTextField:field!',
  'androidx.compose.foundation.lazy': 'LazyColumn:list!',
  'androidx.compose.ui.draw': 'blur:glass!',
  'dev.chrisbanes.haze': 'haze:glass! hazeEffect:glass! hazeChild:glass!',
  'androidx.activity.compose': 'BackHandler:back! PredictiveBackHandler:back',
  'androidx.navigation.compose': 'NavHost:back',
  'androidx.navigation3.ui': 'NavDisplay:back',
  'androidx.core.splashscreen': 'SplashScreen:splash',
  'androidx.core.splashscreen.SplashScreen.Companion': 'installSplashScreen:splash',
  'androidx.compose.ui.platform': 'LocalHapticFeedback:haptics',
  'android.view': 'HapticFeedbackConstants:haptics',
  'androidx.core.view': 'HapticFeedbackConstantsCompat:haptics',
  'android.os': 'Vibrator:haptics! VibratorManager:haptics! VibrationEffect:haptics!',
  'androidx.core.app': 'ShareCompat:share',
  'com.google.android.material.bottomnavigation': 'BottomNavigationView:tabs',
  'com.google.android.material.navigationrail': 'NavigationRailView:tabs',
  'com.google.android.material.navigation': 'NavigationView:tabs NavigationBarView:tabs',
  'androidx.drawerlayout.widget': 'DrawerLayout:tabs',
  'com.google.android.material.appbar': 'MaterialToolbar:header AppBarLayout:header CollapsingToolbarLayout:largeTitle',
  'androidx.appcompat.widget': 'Toolbar:header SwitchCompat:switch SearchView:search PopupMenu:menu AppCompatEditText:field AppCompatSpinner:picker',
  'com.google.android.material.bottomappbar': 'BottomAppBar:toolbar',
  'com.google.android.material.floatingtoolbar': 'FloatingToolbarLayout:toolbar',
  'com.google.android.material.bottomsheet': 'BottomSheetDialogFragment:sheet BottomSheetDialog:sheet BottomSheetBehavior:sheet',
  'com.google.android.material.dialog': 'MaterialAlertDialogBuilder:alert',
  'androidx.appcompat.app': 'AlertDialog:alert',
  'android.app': 'AlertDialog:alert Dialog:alert! DialogFragment:alert! DatePickerDialog:picker TimePickerDialog:picker',
  'androidx.fragment.app': 'DialogFragment:alert!',
  'com.google.android.material.materialswitch': 'MaterialSwitch:switch',
  'com.google.android.material.switchmaterial': 'SwitchMaterial:switch',
  'com.google.android.material.button': 'MaterialButtonToggleGroup:segmented',
  'com.google.android.material.tabs': 'TabLayout:segmented',
  'com.google.android.material.datepicker': 'MaterialDatePicker:picker',
  'com.google.android.material.timepicker': 'MaterialTimePicker:picker',
  'com.google.android.material.textfield': 'TextInputLayout:field TextInputEditText:field MaterialAutoCompleteTextView:menu',
  'com.google.android.material.search': 'SearchBar:search SearchView:search',
  'androidx.recyclerview.widget': 'RecyclerView:list!',
  'android.widget': 'Switch:switch EditText:field SearchView:search ListView:list! Spinner:picker DatePicker:picker TimePicker:picker NumberPicker:picker PopupMenu:menu ListPopupWindow:menu '
    + 'PopupWindow:menu! Toolbar:header',
};
const OWN_BOX = 'The window is the system\'s, the box in it is drawn: Back closes it; title, focus and TalkBack are yours to check.';
const OLD_SWITCH = 'The switch from before Material 3; Material\'s own page names MaterialSwitch for the new look.';
const ANDROID_SAYS = {
  'androidx.appcompat.widget.SwitchCompat': OLD_SWITCH, 'com.google.android.material.switchmaterial.SwitchMaterial': OLD_SWITCH, 'android.widget.Switch': OLD_SWITCH,
  'androidx.compose.ui.window.Dialog': OWN_BOX, 'android.app.Dialog': OWN_BOX, 'android.app.DialogFragment': OWN_BOX, 'androidx.fragment.app.DialogFragment': OWN_BOX,
  'androidx.activity.compose.BackHandler': 'Own handling of Back: it has to close keyboard, sheet, dialog and screen in this order.',
};
const ANDROID_PARTS = new Map(Object.entries(ANDROID).map(([from, names]) => [from, new Map(names.split(' ').map((pair) => {
  const [name, parts] = pair.replace('!', '').split(':');
  return [name, { parts: parts.split(','), kind: pair.endsWith('!') ? 'drawn' : 'system' }];
}))]));

/** Flutter draws all of these itself, whatever they are called. */
const FLUTTER = 'BottomNavigationBar:tabs NavigationBar:tabs NavigationRail:tabs NavigationDrawer:tabs Drawer:tabs CupertinoTabBar:tabs CupertinoTabScaffold:tabs TabBar:segmented AppBar:header '
  + 'SliverAppBar:header CupertinoNavigationBar:header CupertinoSliverNavigationBar:header,largeTitle BottomAppBar:toolbar showModalBottomSheet:sheet showCupertinoSheet:sheet '
  + 'showBottomSheet:sheet BottomSheet:sheet DraggableScrollableSheet:sheet AlertDialog:alert CupertinoAlertDialog:alert SimpleDialog:alert Dialog:alert showDialog:alert '
  + 'CupertinoActionSheet:choice PopupMenuButton:menu MenuAnchor:menu DropdownButton:menu DropdownMenu:menu CupertinoContextMenu:menu ListTile:list CupertinoListTile:list ListView:list '
  + 'Switch:switch SwitchListTile:switch CupertinoSwitch:switch SegmentedButton:segmented CupertinoSegmentedControl:segmented CupertinoSlidingSegmentedControl:segmented showDatePicker:picker '
  + 'showTimePicker:picker CupertinoDatePicker:picker CupertinoPicker:picker TextField:field TextFormField:field CupertinoTextField:field SearchAnchor:search SearchBar:search '
  + 'CupertinoSearchTextField:search showSearch:search Icons:icons CupertinoIcons:icons BackdropFilter:glass PopScope:back WillPopScope:back';
const FLUTTER_SAYS = {
  field: { ios: 'Flutter draws the field, the keyboard is the system\'s: test selection, magnifier, autofill and dictation.',
    android: 'Flutter draws the field, the keyboard is the system\'s: test selection and autofill.' },
  back: { ios: 'Swipe back comes from Flutter\'s own page change: test it on every screen that handles Back itself.' },
  type: { ios: 'Text roles of Flutter\'s theme: they grow with the setting. Are they the sizes of the iPhone or of Material?',
    android: 'Text roles of Flutter\'s theme: they grow with the text size setting.' },
};
/** Packages for Flutter with real views of the system: the name of the widget says which part it is. */
const FLUTTER_NATIVE = [['tabs', /TabBar|BottomNavigation/], ['switch', /Switch/], ['segmented', /Segmented/], ['menu', /Menu/], ['header', /AppBar|NavigationBar/]];

/** Names in SwiftUI code: `call` is followed by ( or {, `mod` is a modifier. */
const SWIFT_CALLS = 'NavigationStack:header NavigationView:header NavigationSplitView:header NavigationLink:back ToolbarItem:toolbar ToolbarItemGroup:toolbar Alert:alert Menu:menu List:list '
  + 'Form:list Toggle:switch DatePicker:picker MultiDatePicker:picker TextField:field SecureField:field TextEditor:field ShareLink:share GlassEffectContainer:glass';
const SWIFT_MODS = 'navigationTitle:header navigationBarTitle:header navigationDestination:back sheet:sheet fullScreenCover:cover alert:alert confirmationDialog:choice actionSheet:choice '
  + 'contextMenu:menu searchable:search sensoryFeedback:haptics glassEffect:glass';
/** Classes of UIKit, in Swift and Objective-C. */
const UIKIT = 'UITabBarController:tabs UITabBar:tabs UINavigationController:header,back UINavigationBar:header UIToolbar:toolbar UIBarButtonItem:toolbar UISheetPresentationController:sheet '
  + 'UIMenu:menu UIContextMenuInteraction:menu UIContextMenuConfiguration:menu UITableView:list UITableViewController:list UICollectionLayoutListConfiguration:list UICollectionViewListCell:list '
  + 'UISwitch:switch UISegmentedControl:segmented UIDatePicker:picker UIPickerView:picker UITextField:field UITextView:field UISearchController:search UISearchBar:search '
  + 'UIActivityViewController:share UIAlertView:alert UIActionSheet:choice UIImpactFeedbackGenerator:haptics UINotificationFeedbackGenerator:haptics UISelectionFeedbackGenerator:haptics '
  + 'UIGlassEffect:glass UIGlassContainerEffect:glass';
/** Elements of storyboards and xib files. */
const STORYBOARD = 'tabBarController:tabs tabBar:tabs navigationController:header,back navigationBar:header toolbar:toolbar barButtonItem:toolbar tableView:list switch:switch '
  + 'segmentedControl:segmented datePicker:picker pickerView:picker textField:field textView:field searchBar:search';
/** Elements of .NET MAUI: system controls on both systems. */
const MAUI = 'Shell:header,back TabBar:tabs TabbedPage:tabs FlyoutPage:tabs NavigationPage:header,back ToolbarItem:toolbar MenuFlyout:menu CollectionView:list! ListView:list TableView:list '
  + 'Switch:switch Picker:picker DatePicker:picker TimePicker:picker Entry:field Editor:field SearchBar:search';
/** Elements of Ionic: both looks drawn in HTML. */
const IONIC = 'tab-bar:tabs header:header back-button:back modal:sheet alert:alert action-sheet:choice popover:menu list:list toggle:switch segment:segmented datetime:picker picker:picker '
  + 'select:picker input:field textarea:field searchbar:search icon:icons';
const pairs = (table) => table.split(' ').map((pair) => { const [name, parts] = pair.replace('!', '').split(':'); return [name,
  { parts: parts.split(','), kind: pair.endsWith('!') ? 'drawn' : 'system' }]; });

/** What an own component is meant to be, by its name. Only asked when nothing known is found inside it. */
const FRONT = '(?:App|Main|Custom|My|Screen|Page|Top|Nav|Navigation|Common|Base|UI|Home|Default|Shared|Global|Brand|Back|Simple|Stack|Details?|Animated|Styled|Settings?|Ios|IOS|Android|Native)*';
const ROLES = [
  ['choice', /(?:Action|Options?|Choice)Sheet(?:Modal|View)?$/],
  ['share', /Share(?:Sheet|Modal|Dialog|Menu)(?:View)?$/],
  ['splash', new RegExp(`^${FRONT}Splash(?:Screen|View|Page|Activity)?$`)],
  ['sheet', /(?<!Style|Spread|Work|Data|Time|Cheat|Score|Fact|Balance)Sheet(?:Modal|View|Panel|Container|Wrapper)?$/],
  ['picker', /^(?!.*(?:Image|Photo|Media|File|Document|Emoji|Color|Colour|Asset|Contact|Gif))\w*Picker(?:Modal|View|Field|Input|Wheel)?$/],
  ['search', /Search(?:Bar|Field|Input|Box|Header)(?:View)?$/],
  ['segmented', /Segment(?:ed)?(?:Control|Picker|Buttons?|Tabs|Bar)(?:View)?$|TopTab(?:s|Bar)(?:View)?$/],
  ['tabs', new RegExp(`(?:Tab|Bottom)Bar(?:View|Component)?$|Bottom(?:Nav|Navigation|Tabs)(?:Bar|View)?$|^${FRONT}(?:Drawer|SideMenu|NavDrawer|NavigationDrawer|DrawerContent|DrawerMenu)$`)],
  ['menu', new RegExp(`(?:Popup|Popover|Context|Dropdown|Overflow|Options|More)Menu(?:View)?$|^${FRONT}(?:Dropdown|Popover)$`)],
  ['alert', new RegExp(`(?:Dialog|Popup)(?:Box|View)?$|^${FRONT}Alert(?:Modal|Box|View)?$|Confirm(?:ation)?Modal$`)],
  ['cover', /Modal(?:View)?$/],
  ['back', new RegExp(`^${FRONT}(?:Header)?Back(?:Button|Arrow)$`)],
  ['switch', new RegExp(`^${FRONT}(?:Toggle)?Switch(?:View|Button|Control)?$|^${FRONT}Toggle(?:View)?$`)],
  ['field', new RegExp(`^${FRONT}(?:Text|Password|Email|Form|Floating|Labeled|Otp|OTP|Pin|PIN|Code)*(?:Input|Field|TextInput|TextField|PinPad|Keypad|NumPad)$`)],
  ['toolbar', new RegExp(`^${FRONT}(?:Bottom)?Toolbar$`)],
  ['header', new RegExp(`^${FRONT}(?:Header|HeaderBar|AppBar|TopBar|NavBar|NavigationBar|TopAppBar|TitleBar)(?:View|Component|Container)?$`)],
  ['glass', /^\w*(?:Glass|Frosted|Glassmorphic)(?:Card|View|Panel|Surface|Container|Box|Bar|Button|Background)$|^(?:App|Liquid|Frosted|Native|Custom|My|UI)*Glass$|^Blur(?:Card|Panel|Surface|Background)$/],
];
const roles = new Map();
/** The part a name stands for, or null. On Android a navigation bar is the bar at the bottom. */
function roleOf(name, lang) {
  if (lang === 'kotlin' && /Nav(?:igation)?Bar(?:View)?$/.test(name)) return 'tabs';
  if (!roles.has(name)) {
    const plain = name.replace(/Native(?:Component|View)$/, '');
    roles.set(name, /^[A-Z]/.test(name) ? ROLES.find(([, test]) => test.test(plain))?.[0] ?? null : null);
  }
  return roles.get(name);
}
const LAYERS = new Set(['sheet', 'cover', 'alert', 'choice', 'menu']);

// ---- where a line counts: files and branches for one system. 1 = iOS, 2 = Android, 3 = both

const IOS = 1, ANDROID_ONLY = 2, BOTH = 3;
const SIDE = { ios: IOS, iOS: IOS, android: ANDROID_ONLY };

function systemsOfFile(rel, lang) {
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
function expressionEnd(code, at, stops = ',;') {
  for (let i = at, depth = 0; i < code.length; i++) {
    const c = code[i];
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) { if (depth-- === 0) return i; }
    else if (depth === 0 && ((c !== '?' && stops.includes(c)) || (c === '?' && stops.includes('?') && !'.?'.includes(code[i + 1])))) return i;
    else if (depth === 0 && c === '\n' && stops && i > at && NEXT_STATEMENT.test(code.slice(i, i + 60))) return i;
  }
  return code.length;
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
  const ask = f.lang === 'dart' ? ASKS.dart : ASKS.js;
  if (!['Platform', 'EXPO_OS', 'defaultTargetPlatform', 'TargetPlatform'].some((word) => f.words.has(word)) && !/\bis_?(?:ios|android)\b/i.test(code)) return out;
  for (const m of text.matchAll(ask)) {
    if (!/\S/.test(code[m.index])) continue;
    const [not, name, no] = f.lang === 'dart' ? [m[1], m[2] ?? m[4], m[3] === '!'] : [m[1], m[3] ?? m[4], m[2] === '!'];
    const side = { ios: IOS, android: ANDROID_ONLY }[name.toLowerCase()] ?? 0;
    const yes = Boolean(not) === no ? side : BOTH & ~side, other = BOTH & ~yes;
    let i = m.index + m[0].length;
    const skip = () => { while (/[\s)]/.test(code[i] ?? '')) { if (code[i] === ')') closed.push(i); i++; } };
    const closed = [];
    skip();
    if (code[i] === '?' && !'.?'.includes(code[i + 1])) {
      const colon = expressionEnd(code, i + 1, ':');
      add(i + 1, colon, yes);
      if (code[colon] === ':') add(colon + 1, expressionEnd(code, colon + 1, ',;:'), other);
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

const systemsAt = (f, index) => {
  let systems = f.systems;
  for (const [from, to, only] of (f.branches ??= branchesOf(f))) if (index >= from && index < to) systems &= only;
  return systems;
};

// ---- JavaScript: imports say what a name is, elements say where it is used

const IMPORT = /^[ \t]*import\s+(type\s+)?([^'"]*?)\s*\bfrom\s*(['"])([^'"\n]+)\3|^[ \t]*import\s*(['"])([^'"\n]+)\5/gm;
const REQUIRE = /\b(?:const|let|var)\s+(\{[^}]*\}|[\w$]+)\s*=\s*require\(\s*(['"])([^'"\n]+)\2\s*\)(?:\.(\w+))?/g;
const packageOf = (from) => from.split('/').slice(0, from.startsWith('@') ? 2 : 1).join('/');

function importsOf(f) {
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
function usesOf(f, name) {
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
function componentsOf(f) {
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

const nameOfFile = (rel) => {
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

// ---- signals: [weight 3 to 1, systems, what was found, why it matters, how to see it on the device, who says so]

const SIGNALS = {
  // the system look is switched off, or a part of a flow stops working
  'bar-background': [3, 'ios', 'A bar of the system has a background of its own', 'It covers the glass and the edge effect that bars have since iOS 26.',
    'iOS 26+, scroll a long page: no strip, line or tint of its own may stand under the bar.', 'Apple'],
  'old-look-key': [3, 'ios', 'UIDesignRequiresCompatibility keeps the look from before iOS 26', 'The key has no effect once the app is built with the iOS 27 SDK, which uploads need from April 2027.',
    'iOS 26: are all bars flat strips over the full width? Then build with the iOS 27 SDK and go through every screen again.', 'Apple'],
  'swipe-back-off': [3, 'ios', 'Swipe back is switched off', 'People swipe back without looking. Without it they need the button in the far corner, or they are stuck.',
    'Swipe from the left edge and, since iOS 26, from the middle of the page. Unsaved input is a reason to ask first, not to switch it off.', 'own reading of Apple\'s guidelines'],
  'text-scaling-off': [3, 'both', 'The text does not grow with the text size setting', 'Text has to grow to at least 200 % without loss.',
    'Set the largest text size and read this screen: does every text grow?', 'WCAG 1.4.4, Apple\'s criteria for Larger Text'],
  'old-target': [3, 'android', 'targetSdk is below 36',
    'Google Play takes new apps and updates only with target 36 since 31 August 2026. With 36, edge to edge and the back preview come for every screen.',
    'Raise it, then look at every screen with three-button navigation and with a slow back swipe.', 'Google'],
  'back-old-code': [3, 'android', 'Back is handled by code that is no longer called', 'From target 36 on Android 16, onBackPressed() is not called and KEYCODE_BACK is not sent.',
    'Type something, swipe back: is the text gone without a question? Does Back close keyboard, sheet, dialog, screen in this order?', 'Google'],
  'edge-to-edge-off': [3, 'android', 'The app opts out of drawing edge to edge', 'The opt-out does nothing from target 36 on Android 16.',
    'Android 16, three-button navigation: is a title under the clock, or the last row under the buttons?', 'Google'],
  'scaffold-padding': [3, 'android', 'The padding that Scaffold hands over is not used', 'Scaffold does not apply the insets itself: the first and the last row can lie under the bars.',
    'Scroll to the top and to the end: is every row free of the bars?', 'Google'],
  'expressive-purple': [3, 'android', 'MaterialExpressiveTheme without a colour scheme', 'It falls back to a light purple scheme, in dark mode too.',
    'Switch the phone to dark mode: does the app stay light and purple?', 'source code of material3 1.5.0'],
  'material2-compose': [3, 'android', 'Parts of Material 2 (androidx.compose.material)', 'The library is deprecated, looks like the time before Material 3, and its bars do not handle insets.',
    'Compare height, corners and touch feedback with the system\'s settings app.', 'Google'],
  'material2-theme': [3, 'android', 'A theme from before Material 3 (Theme.AppCompat, Theme.MaterialComponents)',
    'Buttons, dialogs and fields take the old look from it, with capital letters on buttons.',
    'Open a dialog and a form: capital letters on the buttons are the old style.', 'source code of Material Components'],
  'small-targets': [3, 'android', 'The minimum touch size of Material is switched off', 'Material reserves 48 x 48 dp for every control; here nothing does.',
    'Turn on "Show layout bounds" or Accessibility Scanner: is any control under 48 dp?', 'source code of material3'],
  'text-in-dp': [3, 'android', 'Text size in dp', 'Text in dp does not follow the text size setting; only sp does.', 'Set the text size to 200 %: does this text grow?', 'Google'],
  'choice-ios-only': [3, 'android', 'ActionSheetIOS without another way for Android', 'The call exists on iOS only.',
    'Android: tap the button that opens the choice. Does anything happen?', 'React Native'],
  'symbol-ios-only': [3, 'android', 'An SF Symbol by name only', 'A plain string is shown on iOS only; Android needs its own name or a fallback.',
    'Android: look for empty places where an icon should be.', 'Expo'],
  'sf-on-android': [3, 'android', 'Apple\'s font or symbols in an Android build', 'Apple licenses San Francisco and SF Symbols for its own systems only.',
    'Replace them before the release; look at the share icon first.', 'Google'],
  'link-menu-unreachable': [3, 'ios', 'Link with a menu or preview in an expo-router below 58.0.33', 'These links were missing in the accessibility tree: VoiceOver cannot reach them.',
    'VoiceOver: swipe through the list. Is every row read?', 'Expo, changelog of expo-router'],
  'glass-on-content': [3, 'ios', 'Glass on rows or cards', 'Glass belongs to bars and controls, not to the content; in repeated rows it also costs frames.',
    'iOS 26+: do cards bend what lies behind them? Scroll fast and watch for stutter.', 'Apple'],
  'web-private-glass': [3, 'ios', 'A private switch of WebKit for system glass', 'It is declared in a private header; App Review 2.5.1 allows public interfaces only.',
    'Ask whether the app has passed a review with it, and what is shown without it.', 'WebKit source code; the risk is our own reading'],
  'empty-shell': [3, 'ios', 'MAUI Shell in a version from before the repair for iOS 26', 'Shell did not appear at all on iOS 26 before MAUI 9 Service Release 11 and MAUI 10 RC 1.',
    'iOS 26: does the app show its first screen?', 'Microsoft'],
  'pop-scope': [3, 'android', 'WillPopScope', 'It is deprecated and does not work with the back preview; PopScope replaces it.',
    'Swipe back slowly on this screen: preview, question about unsaved input, or silence?', 'Flutter'],
  'rtl-off': [3, 'both', 'Right-to-left layout is switched off', 'In Arabic, Hebrew or Urdu the whole order of the page stays the wrong way round.',
    'Set the phone to Arabic: do bars, arrows and rows turn round?', 'Google, Apple'],

  // a duty that is easily forgotten
  'glass-no-container': [2, 'ios', 'Several glass parts without a common container', 'Glass cannot take light from other glass: neighbours look different and do not flow together.',
    'iOS 26+: two glass buttons side by side over a photo. Same brightness?', 'Apple'],
  'glass-clear': [2, 'ios', 'Clear glass', 'Meant for controls over photos and video only; parts with text need the regular kind.',
    'Put it over a white and over a busy page: is every word readable?', 'Apple'],
  'glass-in-toolbar': [2, 'ios', 'Glass on a button inside a toolbar', 'The toolbar gives it glass already: a pane inside a pane.', 'iOS 26+: a pill inside the pill in the bar?', 'Apple'],
  'glass-around-button': [2, 'ios', 'glassEffect() around a button instead of the glass button style', 'Only the style has the right press state, size and shape.',
    'Press and hold: does it react like the buttons in the system\'s apps?', 'Apple'],
  'glass-old-systems': [2, 'both', 'Glass without another surface for older systems', 'Below iOS 26 and on Android it is a plain, clear View.',
    'Open it on iOS 18 or Android: is the text still readable?', 'Expo'],
  'glass-fade': [2, 'ios', 'Opacity on glass', 'iOS skips the glass when the view is nearly invisible; Apple advises against any value below 1.',
    'Let it fade in: is the glass there at the end?', 'Apple, Expo'],
  'see-through': [2, 'ios', 'An own see-through surface, and nothing asks for Reduce Transparency', 'Only the system\'s own glass turns solid by itself.',
    'Turn on Reduce Transparency: does it become solid?', 'Apple'],
  'blur-in-bar': [2, 'ios', 'An own blur in a bar', 'It is the look from before iOS 26: no bending, no edge light. On Android expo-blur is only a half-transparent layer.',
    'Compare the bar with the one in Settings on iOS 26+.', 'Expo'],
  'fixed-text': [2, 'ios', 'Text sizes as fixed numbers', 'A fixed size does not follow the text size setting; text styles do.', 'Set the largest text size: which texts stay small?', 'Apple'],
  'sheet-locked': [2, 'ios', 'Swiping the sheet away is switched off', 'People expect to swipe a sheet down. With unsaved input, ask when they do.',
    'Swipe the sheet down, once empty and once with input.', 'Apple'],
  'back-hidden': [2, 'ios', 'The system\'s back button is hidden', 'An own button has to bring back: swipe back, its name for VoiceOver, and the place on iPhone Duo.',
    'Swipe back on this screen, then find the way back with VoiceOver.', 'own reading'],
  'choice-source': [2, 'ios', 'An action sheet that does not open out of its button',
    'Since iOS 26 it opens out of the button that was tapped and needs that button as its source. ActionSheetIOS of React Native uses it on iPad only.',
    'iOS 26+: does the list open at the button, or at the lower edge like on iOS 18? iPad: at the button, or in the middle of nowhere?', 'Apple, source code of React Native'],
  'sheet-background': [2, 'ios', 'A sheet with a background of its own', 'It replaces the glass that sheets have since iOS 26.',
    'iOS 26+, sheet at half height: does the page shine through a little at the edge?', 'Apple'],
  'toolbar-empty': [2, 'ios', 'A condition inside a toolbar item', 'If it hides the view and not the item, an empty glass bubble stays.',
    'iOS 26+: bring the screen into the other state. Empty circle in the bar?', 'Apple'],
  'fixed-screen': [2, 'both', 'The layout asks for the screen or the kind of device',
    'iPhone apps can be resized since the iOS 27 SDK; on Android split screen and folding change the window. Its width counts, not the device.',
    'Resize the window: iPhone Mirroring, iPad, split screen on Android.', 'Apple, Google'],
  'key-offer': [2, 'both', 'A password field without a content type', 'Without it, the phone may not offer a saved password or key above the keyboard.',
    'Tap the field: is a saved login offered? Can it be pasted?', 'Google, Apple'],
  'own-bar-object': [2, 'ios', 'A bar object placed by hand', 'Only bars of a TabView, a NavigationStack or a navigation controller move to the side on iPhone Duo.',
    'iPhone Duo closed: does the bar stand at the side with the others?', 'Apple'],
  'one-look': [2, 'both', 'The app has only one look, light or dark',
    'It ignores what the person has set. And glass changes between light and dark by itself, so on iOS every colour needs both values anyway.',
    'Switch the phone to dark mode, then scroll a dark picture under the bar.', 'Apple, Expo'],
  'look-needs-package': [2, 'android', 'Dark mode is set, but expo-system-ui is missing', 'On Android userInterfaceStyle works only with this package.',
    'Android: switch the phone to dark mode. Does the app follow?', 'Expo'],
  'portrait-lock': [2, 'both', 'The orientation is locked', 'iPhone apps can be resized since the iOS 27 SDK; Android 17 ignores the lock on displays from 600 dp for apps with target 37.',
    'Open it on iPad, on an open foldable and on a tablet in landscape: stretched, cut, or a real layout?', 'Apple, Google'],
  'colour-versions': [2, 'ios', 'Colour sets without all four versions', 'Every own colour needs light and dark, and both again for Increase Contrast.',
    'Turn on Increase Contrast, light and dark: do text and buttons get stronger?', 'Apple'],
  'header-own-view': [1, 'ios', 'Own views in the header of the system', 'iOS 26 puts them into a glass capsule of at least 36 pt; on iPhone Duo they stay in a bar at the top.',
    'iOS 26+: is an avatar an oval? iPhone Duo closed: a nearly empty second bar?', 'react-native-screens, Apple'],
  'tab-comes-and-goes': [2, 'both', 'A tab is shown or hidden while the app runs', 'The change restarts all tabs: scroll positions and half-filled forms are lost.',
    'Fill in half a form, sign in or change the role in another tab, come back.', 'Expo'],
  'native-tabs-colours': [2, 'both', 'Colours on native tabs', 'iOS 26+ ignores backgroundColor, blurEffect and shadowColor; on Android backgroundColor and tintColor replace the user\'s own colours.',
    'iOS 26+: is the bar as designed? Android: change the wallpaper colours. Does the bar follow?', 'Expo'],
  'native-tabs-hex': [2, 'ios', 'A fixed colour value on native tabs', 'Glass changes with what lies behind it; a fixed value can become unreadable. PlatformColor or DynamicColorIOS can follow.',
    'Scroll white, black and a photo under the bar: are the labels readable?', 'Expo'],
  'too-many-tabs': [2, 'both', 'More than five tabs', 'Expo names five as the most on Android; in the code of SDK 58 a seventh stops the app.',
    'Android: is every tab there, with its whole label? Six places are a question of order, not of a smaller font.', 'Expo'],
  'webview-no-swipe-back': [2, 'ios', 'A web view without swipe back', 'WKWebView has no swipe back unless allowsBackForwardNavigationGestures is switched on.',
    'Go two pages deep and swipe from the left edge.', 'Apple'],
  'web-url-blur': [2, 'ios', 'backdrop-filter with url()', 'In Safari and Firefox one url() switches the whole list off, the blur too.',
    'Open it on an iPhone: is the bar fully clear?', 'source code of WebKit and Firefox'],
  'web-safe-area': [2, 'android', 'CSS reads --safe-area-inset-*', 'Capacitor 9 no longer sets these variables on Android by default; env(safe-area-inset-*) works.',
    'Android 15+: is the header under the clock?', 'Capacitor'],
  'web-fixed-text': [2, 'ios', 'The CSS has no text style of the system', 'In a web view text follows the iPhone\'s text size only with a style such as font: -apple-system-body; px and rem do not.',
    'Set the largest text size: does the page grow?', 'source code of WebKit'],
  'site-in-a-shell': [2, 'ios', 'The app is one web view', 'App Review 4.2 refuses an app that is only a repackaged website.',
    'Are there features, content and navigation of an app, or the site with its cookie banner?', 'Apple'],
  'bars-hidden': [2, 'android', 'The system bars are hidden', 'Right for video, games, pictures and reading only; one swipe has to bring them back.',
    'Is this a form or a list? Is the clock gone?', 'Google'],
  'bar-colours': [2, 'android', 'Colours for status bar or navigation bar',
    'With target 35 or higher they do nothing on Android 15+ (navigation bar: with gesture navigation): the app draws behind the bars.',
    'Android 15+: is the clock readable on every page?', 'Google'],
  'status-bar-number': [2, 'android', 'The height of the status bar as a number', '24 dp is only the minimum; many phones have more. Insets give the real one.',
    'Phone with a tall cut-out: is the title under the clock?', 'Android source code'],
  'clock-fixed': [2, 'android', '12 or 24 hours is fixed', 'The time picker follows the setting of the phone, unless the code fixes it.',
    'Set the phone to 24 hours: does AM/PM disappear?', 'Android source code'],
  'tall-scripts': [2, 'android', 'The space above and below the letters is cut', 'Tall scripts such as Burmese, Thai or Arabic can lose their signs.',
    'Read a button, a tab and a one-line field in Burmese or Thai.', 'Google; for includeFontPadding our own reading'],
  'no-ripple': [2, 'android', 'Touch feedback is switched off', 'Material gives every control a ripple; without it a tap has no answer.',
    'Press and hold: does anything spread from the finger?', 'source code of material3'],
  'tabs-without-words': [2, 'android', 'Tabs without words', 'The bar always shows a label.', 'Cover the icons with a finger: does a stranger know where each tab goes?', 'Google'],
  'baseline-purple': [2, 'android', 'A colour scheme without colours', 'Without values it is Material\'s purple (#6750A4), also as fallback on Android 11 and older.',
    'Android 11, or dynamic colour off: is the app purple?', 'Google'],
  'contrast-versions': [2, 'android', 'An own colour scheme without medium and high contrast', 'The contrast setting (Android 14+) works by itself only with dynamic colour.',
    'Set contrast to high in the display settings: do the colours change?', 'Google'],
  'back-caught': [2, 'android', 'Own handling of Back', 'If it is always on, the preview of the back swipe is gone, on the first screen the way home too.',
    'Swipe back slowly on each of these screens. Does Back close keyboard, sheet, dialog, screen in this order?', 'Google'],
  'back-preview-off': [2, 'android', 'The preview of the back gesture is off', 'Expo leaves it off unless android.predictiveBackGestureEnabled is true; native apps with target 36 have it.',
    'Android 16, swipe back slowly: does the page before show through?', 'Expo, Google'],
  'second-splash': [2, 'android', 'An own splash after the system\'s', 'Android 12+ shows its own first: two in a row.', 'Film a cold start: one or two?', 'Google'],
  'ios-marks': [2, 'android', 'Signs of an iPhone design on Android', 'Android has another arrow and another share sign.', 'Put the header next to the one in Settings.', 'Google'],
  'old-announce': [2, 'android', 'announceForAccessibility', 'Deprecated since Android 16; live regions, pane titles and error semantics replace it.',
    'TalkBack: make a mistake in the form. Is it read?', 'Google'],
  'sms-codes': [2, 'android', 'The app reads sign-in codes from SMS itself', 'With target 37 on Android 17 it gets them only after three hours.',
    'Is there a field to type the code? SMS Retriever or User Consent brings it at once.', 'Google'],
  'two-back-presses': [2, 'android', 'ModalBottomSheet in material3 1.5.0', 'A short sheet needs two presses of Back there. Way out: allow only expanded and hidden.',
    'Open a low sheet and press Back once: is it gone?', 'Google, release notes'],
  'flutter-old-bars': [2, 'ios', 'Cupertino bars of Flutter', 'They have the look from before iOS 26 (50 pt, blur, hairline), whatever SDK the app is built with.',
    'Put the app next to Settings on iOS 26+.', 'source code of cupertino_ui'],
  'maui-material2': [2, 'android', 'MAUI without UseMaterial3', 'On Android it stays with Material 2 until the project file says <UseMaterial3>true</UseMaterial3>.',
    'Compare a button and a switch with the system\'s settings app.', 'Microsoft'],
  'drawn-shell': [2, 'ios', 'Compose draws the whole iPhone app, bars too', 'The iOS code has one ComposeUIViewController and no bar of the system.',
    'iOS 26+: no glass on the bars, and on iPhone Duo they stay where they are.', 'JetBrains'],

  // may be fine, look once
  'glass-square': [1, 'ios', 'GlassView without borderRadius', 'Its corners are square then; glass of the system never is.', 'iOS 26+: sharp corners?', 'source code of expo-glass-effect'],
  'glass-container-spacing': [1, 'ios', 'GlassContainer without spacing', 'It does nothing without the number: neighbours do not flow together.',
    'iOS 26+: move two glass parts close to each other.', 'source code of expo-glass-effect'],
  'glass-prominent': [1, 'ios', 'Several prominent buttons in one file', 'One or two per screen are enough; more take the weight from the main action.',
    'Look at the screen with half closed eyes: how many buttons stand out?', 'Apple'],
  'sheet-grabber': [1, 'ios', 'A sheet with several heights and no grabber', 'The grabber shows that the height can change; VoiceOver changes it there.',
    'VoiceOver: can the height be changed?', 'Apple'],
  'sheet-radius': [1, 'ios', 'A sheet with a fixed corner radius', 'It stops following the system\'s own radius.', 'iOS 26+, half height: do the corners fit the display?', 'Apple, Expo'],
  'toolbar-circle': [1, 'ios', 'Symbols with a circle in a toolbar', 'The glass is the circle already.', 'iOS 26+: a ring inside the glass?', 'Apple'],
  'own-bottom-bar': [1, 'ios', 'An own bar in the safe area', 'It gets the edge effect only through safeAreaBar(edge:).', 'iOS 26+, scroll: does text run sharp behind the buttons?', 'Apple'],
  'soft-edge': [1, 'ios', 'A soft edge effect set by hand', 'It no longer matches the even strip that iOS 27 shows by itself.', 'iOS 27, scroll: compare the top bar with other apps.', 'Apple'],
  'old-blue': [1, 'both', '#007AFF', 'The system\'s blue from before iOS 26, typed in by hand; now it is 0,136,255, and it changes with dark mode and contrast.',
    'Compare a link with one in Settings, light and dark.', 'Apple'],
  'capital-headings': [1, 'ios', 'Headings in capitals', 'Since iOS 26 section headings are shown as they are written.', 'Compare with Settings on iOS 26+.', 'Apple'],
  'switch-frame': [1, 'ios', 'A fixed frame around a switch', 'The switch has a new size since iOS 26.', 'iOS 26+: is it cut, or does it touch its text?', 'Apple'],
  'thumb-colour': [1, 'ios', 'A colour on the thumb of the switch', 'It takes away the shadow of the thumb on iOS.', 'Put it next to a switch in Settings.', 'React Native'],
  'form-sheet-header': [1, 'android', 'A sheet that Android shows without its header', 'A form sheet has no header there: a title or a Done button in it is missing.',
    'Android: is there a title, and a way to finish?', 'Expo'],
  'ios-slide': [1, 'android', 'The slide of the iPhone, forced on Android', 'A sign that the Android version is a copy of the iPhone one.',
    'Put the change of pages next to another Android app.', 'own reading'],
  'centred-title': [1, 'android', 'Every page has a centred title', 'On Android the title stands at the start side.', 'Is it meant, or taken over from the iPhone?', 'Google'],
  'old-segmented': [1, 'android', 'The segmented button of Material', 'Material\'s own page calls it deprecated: a connected button group replaces it.',
    'An outlined capsule cut by lines, with a tick, is the older look.', 'Google'],
  'fade-only': [1, 'android', 'Buttons that only fade when pressed', 'Android shows a ripple that spreads from the finger.', 'Android: press and hold.', 'Google'],
  'buzz': [1, 'android', 'A plain vibration', 'Short ticks through HapticFeedbackConstants feel better; if the phone can only buzz, better none.',
    'Hold the phone in the hand and tap five times.', 'Google'],
  'icon-one-colour': [1, 'android', 'An app icon without a one-colour version', 'Since Android 16 QPR 2 the system tints it by itself then.', 'Turn on themed icons: logo or grey blob?', 'Google'],
  'live-colours': [1, 'android', 'Colours on a progress notification', 'Android 17 gives them a meaning: green safety, orange caution, red danger, blue information.',
    'Does the brand colour say something it does not mean?', 'Google'],
  'material-switch-on-ios': [1, 'ios', 'Flutter\'s Switch without .adaptive', 'It shows the switch of Android on the iPhone.', 'Put it next to a switch in Settings.', 'Flutter'],
};

// ---- reading one file: every find becomes a hit { part, kind } or a signal, with its place

/** Collects what is found. Every find asks first for which system its line counts. */
class Findings {
  constructor(root) {
    Object.assign(this, { root, packages: [], kits: new Map(), settings: [], hits: [], signals: new Map(), pending: new Map(), stacks: [], hidden: [] });
    // for the end of the search: own components, how often each name is used, own types, words seen anywhere
    Object.assign(this, { components: [], uses: new Map(), contents: new Map(), aliases: [], declared: new Set(), strangers: [], own: new Set(), words: new Set() });
  }

  place(f, index) {
    const on = systemsAt(f, index), when = whenAt(f, index);
    const only = on !== BOTH && !ONE_SYSTEM.has(f.lang) && (f.lang !== 'kotlin' || /Main\//.test(f.rel)) ? `${SYSTEMS[on === IOS ? 'ios' : 'android']} only` : '';
    return { file: f.rel, line: lineOf(f, index), source: f.source, index, when: when && only ? `${when}, ${only}` : when || only };
  }

  /** `scope`: the name counts only if the project has no type of its own with this name. `weak`: only the name of the type, not the place where the part is made. */
  hit(f, index, part, kind, { systems = BOTH, name = '', says = null, scope = null, weak = false } = {}) {
    const on = systemsAt(f, index) & systems;
    if (on) for (const one of part.split(',')) this.hits.push({ part: one, kind, systems: on, name, says, scope, weak, ...this.place(f, index) });
  }

  signal(f, index, id, snippet, list = this.signals) {
    const on = systemsAt(f, index) & (SIDE[SIGNALS[id][1]] ?? BOTH);
    if (!on) return;
    if (!list.has(id)) list.set(id, []);
    const places = list.get(id), place = { ...this.place(f, index), systems: on };
    if (snippet) place.snippet = snippet;
    if (places.length < 200 && !places.some((had) => had.file === place.file && had.line === place.line)) places.push(place);
  }

  /** A signal that counts only if the whole project says so: settled at the end. */
  maybe(f, index, id, snippet) { this.signal(f, index, id, snippet, this.pending); }

  /** What the app is built with: the first place, and how many files there are of it. */
  kit(id, f, index = 0, more = {}) {
    const had = this.kits.get(id);
    if (!had) this.kits.set(id, { ...this.place(f, index), files: 1, last: f.rel, ...more });
    else if (had.last !== f.rel) Object.assign(had, { files: had.files + 1, last: f.rel });
  }

  /** A name that sounds like a part. Whether the project defines it is known at the end; if not, it comes from a package. */
  strange(f, index, name, part) {
    const from = f.lang === 'dart' ? FROM_PUB : FROM_PACKAGE;
    this.strangers.push({ part, kind: 'unclear', systems: systemsAt(f, index), name, says: { ios: from, android: from }, ...this.place(f, index) });
  }

  use(name, asContent = false) {
    this.uses.set(name, (this.uses.get(name) ?? 0) + 1);
    if (asContent) this.contents.set(name, (this.contents.get(name) ?? 0) + 1);
  }
}
const FROM_PACKAGE = 'Not defined in this project, so it comes from a package: open it and look whether it wraps a part of the system.';
const FROM_PUB = 'Not defined in this project, so it comes from a package. Packages for Flutter draw, with few exceptions: open it and look.';
const ONE_SYSTEM = new Set(['swift', 'objc', 'xib', 'plist', 'java', 'xml']);

/** `if #available(iOS 26, *)` and the like: the condition under which a line runs. */
function whenAt(f, index) {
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

const has = (f, ...words) => words.some((word) => f.words.has(word));
/** Runs a pattern over the code, or over the text with its strings, and gives the places that start in code. */
function* each(f, pattern, where = 'code') {
  for (const m of f[where].matchAll(pattern)) if (where === 'code' || /\S/.test(f.code[m.index])) yield m;
}
const DECLARES = /\b(?:func|fun|struct|class|enum|extension|protocol|interface|object|typealias|import|case|is|as\??|val|var|let)\s+$/;
/** Calls of the names in a table: the name, then ( or {, and no declaration in front. */
function calls(f, table, then) {
  const names = [...table.keys()].filter((name) => f.words.has(name));
  if (!names.length) return;
  for (const m of f.code.matchAll(new RegExp(`(?:(?<![\\w.@$])|(?<=\\bSwiftUI\\.))(${names.join('|')})(?=\\s*(?:<[^<>()]*>)?\\s*[({])`, 'g'))) {
    if (!DECLARES.test(f.code.slice(Math.max(0, m.index - 24), m.index))) then(m[1], m.index, table.get(m[1]));
  }
}
/** How deep a place lies in braces: 0 = top of the file. */
function depthAt(code, index) {
  let depth = 0;
  for (let i = code.indexOf('{'); i >= 0 && i < index; i++) { if (code[i] === '{') depth++; else if (code[i] === '}') depth--; }
  return depth;
}
/** Types of the project that hide a name of the system: `struct Menu: Codable`. Only those at the top of a file. */
function ownTypes(f, app, pattern, known, scope) {
  for (const m of f.code.matchAll(pattern)) if (known.has(m[1]) && depthAt(f.code, m.index) === 0) app.own.add(`${scope}:${m[1]}`);
}
/** True if the name at `at` stands only as a type: `UISwitch *box;`, `val bar: Toolbar`. */
const onlyType = (code, at, name) => !/^\s*(?:<[^<>()]*>)?\s*[({]|^\s+alloc\b|^\s*\.\s*\w+\s*\(|^>\s*\(/.test(code.slice(at + name.length, at + name.length + 60));
/** The names in a table as words, anywhere but in a declaration, an import or a check of a type. */
function mentions(f, table, then) {
  const names = [...table.keys()].filter((name) => f.words.has(name));
  if (!names.length) return;
  for (const m of f.code.matchAll(new RegExp(`(?<![\\w.])(${names.join('|')})\\b(?!\\s*\\.\\s*(?:appearance|self)\\b)`, 'g'))) {
    if (!/\b(?:extension|protocol|import|is|as[?!]?)\s+$|@class\s[\w\s,]*$|#import.*$/.test(f.code.slice(Math.max(0, m.index - 60), m.index))) then(m[1], m.index, table.get(m[1]));
  }
}

// ---- Swift, Objective-C, storyboards

const CALLS_OF_SWIFT = new Map(pairs(SWIFT_CALLS)), MODS_OF_SWIFT = new Map(pairs(SWIFT_MODS)), CLASSES_OF_UIKIT = new Map(pairs(UIKIT));
const MATERIAL = { ios: 'An older material of the system, not Liquid Glass: look at it with Reduce Transparency.' };
const TEXT_STYLE = 'largeTitle|extraLargeTitle2?|title[23]?|headline|subheadline|body|callout|footnote|caption2?';
const SWIFT_NAMES = new Set([...CALLS_OF_SWIFT.keys(), 'TabView', 'Picker', 'LazyVStack']);

function readSwift(f, app) {
  const { code } = f, swiftUi = code.search(/\bimport\s+SwiftUI\b/);
  if (swiftUi >= 0) app.kit('swiftui', f, swiftUi);
  if (/source\.skip\.(?:tools|dev)\//.test(f.text)) app.kit('skip', f, f.text.search(/source\.skip\.(?:tools|dev)\//));
  ownTypes(f, app, /\b(?:struct|class|enum|actor|protocol|typealias)\s+([A-Z]\w*)/g, SWIFT_NAMES, 'swift');
  readUikit(f, app);
  const call = (at) => code.slice(at, wholeCall(code, at, true));
  const own = (name, at) => (code[at - 1] === '.' ? { name } : { name, scope: `swift:${name}` });
  calls(f, CALLS_OF_SWIFT, (name, at, { parts, kind }) => app.hit(f, at, parts.join(), kind, own(name, at)));
  if (has(f, 'TabView')) {
    calls(f, new Map([['TabView', 1]]), (name, at) => {
      // a pager with dots is no tab bar
      if (!/\.tabViewStyle\s*\(\s*(?:\.page|PageTabViewStyle|\.carousel|\.verticalPage)/.test(call(at))) app.hit(f, at, 'tabs', 'system', own(name, at));
    });
  }
  if (has(f, 'Picker')) {
    calls(f, new Map([['Picker', 1]]), (name, at) => {
      const segmented = /\.pickerStyle\s*\(\s*(?:\.segmented|\.tabs|\.palette|SegmentedPickerStyle)/.test(call(at));
      app.hit(f, at, segmented ? 'segmented' : 'picker', 'system', own(name, at));
    });
  }
  if (has(f, 'LazyVStack', 'ScrollView')) {
    calls(f, new Map([['LazyVStack', 1]]), (name, at) => { if (/\bForEach\b/.test(code.slice(at, wholeCall(code, at)))) app.hit(f, at, 'list', 'drawn', own(name, at)); });
  }
  const mods = [...MODS_OF_SWIFT.keys()].filter((name) => f.words.has(name));
  if (mods.length) for (const m of each(f, new RegExp(`\\.(${mods.join('|')})\\s*[({]`, 'g'))) app.hit(f, m.index, MODS_OF_SWIFT.get(m[1]).parts.join(), 'system', { name: m[1] });
  for (const m of each(f, /\.toolbar\s*(?:\(\s*id\s*:[^)]*\)\s*)?\{/g)) app.hit(f, m.index, 'toolbar', 'system');
  for (const m of each(f, /\.(?:navigationBar|toolbar)TitleDisplayMode\s*\(\s*\.(?:large|inlineLarge)\b|\bprefersLargeTitles\s*=\s*true\b|\blargeTitleDisplayMode\s*=\s*\.always\b/g)) {
    app.hit(f, m.index, 'largeTitle', 'system');
  }
  for (const m of each(f, /:\s*(?:\w+\s*,\s*)*ToggleStyle\b[^{\n]*\{/g)) {
    app.hit(f, m.index, 'switch', 'drawn', { says: { ios: 'An own look on the system\'s switch: role and state stay, the look, the press state and the new size are yours to build.' } });
  }
  if (has(f, 'systemName', 'systemImage')) for (const m of each(f, /\b(?:Image|UIImage)\s*\(\s*systemName\s*:|\bsystemImage\s*:(?!\s*(?:String|Text)\b)/g)) app.hit(f, m.index, 'icons', 'system');
  for (const m of each(f, /\b(?:Image|UIImage)\s*\(\s*(?:named\s*:\s*)?"(?:ic|icon)[-_A-Z]\w*"/g, 'text')) app.hit(f, m.index, 'icons', 'drawn');
  for (const m of each(f, new RegExp(`(?:\\.font\\s*\\(\\s*|\\.system\\s*\\(\\s*|forTextStyle\\s*:\\s*)\\.(?:${TEXT_STYLE})\\b`, 'g'))) app.hit(f, m.index, 'type', 'system');
  for (const m of each(f, /\.system\s*\(\s*size\s*:|\bFont\.custom\s*\(|\.font\s*\(\s*\.custom\s*\(|\bsystemFont\s*\(\s*ofSize\s*:|\bUIFont\s*\(\s*name\s*:/g)) {
    app.hit(f, m.index, 'type', 'drawn');
    const whole = code.slice(m.index, wholeCall(code, m.index + (m[0].startsWith('.') ? 1 : 0)));
    const grows = /custom/.test(m[0]) ? !/\bfixedSize\s*:/.test(whole) : /^UIFont/.test(m[0]) && /\bscaledFont\s*\(\s*(?:for\s*:\s*)?$/.test(code.slice(Math.max(0, m.index - 24), m.index));
    if (!grows && !has(f, 'UIFontMetrics')) app.signal(f, m.index, 'fixed-text');
  }
  for (const m of each(f, /\b(?:Color\s*\(\s*(?:uiColor\s*:\s*)?|UIColor)\.(?:system\w+|label|\w+Label|separator|tintColor)\b|\bColor\.(?:primary|secondary|accentColor)\b/g)) {
    app.hit(f, m.index, 'colours', 'system');
  }
  for (const m of each(f, /\.(?:foregroundStyle|foregroundColor|background|tint)\s*\(\s*\.(?:primary|secondary|tertiary|tint|accentColor|background)\b/g)) app.hit(f, m.index, 'colours', 'system');
  for (const m of each(f, /\b(?:UI)?Color\s*\(\s*(?:\.\w+\s*,\s*)?(?:red|hex|hexString|rgb|displayP3Red|white|hue)\s*:|#colorLiteral\b|\bColor\s*\(\s*0x|\bColor\s*\(\s*"/g)) {
    app.hit(f, m.index, 'colours', 'drawn');
  }
  for (const m of each(f, /\.buttonStyle\s*\(\s*\.glass/g)) app.hit(f, m.index, 'glass', 'system');
  for (const m of each(f, /\.(?:ultraThin|thin|regular|thick|ultraThick)Material\b/g)) app.hit(f, m.index, 'glass', 'system', { says: MATERIAL });
  for (const m of each(f, /\.blur\s*\(\s*radius\s*:/g)) app.hit(f, m.index, 'glass', 'drawn');
  for (const m of each(f, /\bCHHapticEngine\s*\(|\bkSystemSoundID_Vibrate\b/g)) app.hit(f, m.index, 'haptics', 'drawn');
  for (const m of each(f, /\.navigationBarBackButtonHidden\s*\(\s*(?:true\s*)?\)|\bhidesBackButton\s*=\s*true\b|\bsetHidesBackButton\s*\(\s*true/g)) {
    app.hit(f, m.index, 'back', 'drawn');
    app.signal(f, m.index, 'back-hidden');
  }
  for (const m of each(f, /\.(?:toolbar|toolbarVisibility)\s*\(\s*\.hidden\s*,\s*for\s*:\s*\.(navigationBar|tabBar)\b|\.(navigationBarHidden)\s*\(\s*true/g)) {
    app.hidden.push({ part: m[1] === 'tabBar' ? 'tabs' : 'header', systems: IOS, ...app.place(f, m.index) });
  }
  drawnInSwift(f, app);
  signalsOfSwift(f, app, call);
  for (const m of each(f, /\bWKWebView\s*\(/g)) { app.kit('webview', f, m.index); app.maybe(f, m.index, 'webview-no-swipe-back'); }
}

/** Parts drawn inline, without a name that says so. Each sign is a pair of things that only a drawn part needs. */
function drawnInSwift(f, app) {
  const { code, text } = f, struct = (at) => { const one = componentsOf(f).find(({ from, to }) => at >= from && at < to); return one ? [one.from, one.to] : [0, code.length]; };
  // inside a component that has a role by its name, the name speaks: a dark layer in a SideMenu is no alert
  const drawn = (at, part, name, says) => {
    const role = roleAround(f, at);
    if (role !== part && !(role && LAYERS.has(part))) app.hit(f, at, part, 'drawn', { name, ...(says && { says: { ios: says } }) });
  };
  const rows = rowsOfTabs(f, /\bHStack\s*[({]/g, /\bForEach\b/, /\b(?:Image|Label)\s*\(|\bsystemImage\b/);
  for (const { from, part } of rows) drawn(from, part, ROW_OF_TABS);
  // an arrow to the left in a button that closes the page
  if (/"(?:chevron|arrow)\.(?:left|backward)\b/.test(text) && /\bdismiss\b|\bremoveLast\b|\bpop\w*\s*\(/.test(code)) {
    for (const { index: from } of each(f, /(?<![\w.])Button\s*[({]/g)) {
      const to = wholeCall(code, from, true);
      if (/"(?:chevron|arrow)\.(?:left|backward)(?:\.circle)?(?:\.fill)?"/.test(text.slice(from, to)) && /\bdismiss\s*\(\s*\)|\.removeLast\s*\(|\bpop\w*\s*\(/.test(code.slice(from, to))) {
        drawn(from, 'back', 'own back button');
      }
    }
  }
  for (const m of each(f, /\bUIBarButtonItem\s*\(\s*image\s*:\s*UIImage\s*\(\s*(?:systemName\s*:|named\s*:)?\s*"[^"]*(?:chevron|arrow|back)[^"]*"/gi, 'text')) {
    if (!/right|down|up/i.test(m[0])) drawn(m.index, 'back', 'own back button');
  }
  // a circle that moves inside a capsule when something is switched
  for (const m of each(f, /\.offset\s*\(\s*x\s*:\s*!?\s*(?:self\.)?(\w+)\s*\?/g)) {
    const inside = code.slice(...struct(m.index));
    if (/\bCircle\s*\(\s*\)/.test(inside) && /\b(?:Capsule|RoundedRectangle)\b/.test(inside) && new RegExp(`\\b${m[1]}\\s*(?:\\.toggle\\s*\\(|=\\s*!)`).test(inside)) {
      drawn(m.index, 'switch', 'a circle that moves in a capsule');
    }
  }
  // the highlight that slides from one choice to the next has one fixed name; pictures that fly to another page have the name of the picture
  for (const [from, to] of has(f, 'matchedGeometryEffect') ? rangesOf(f, /\bForEach\s*\(/g) : []) {
    const m = /\.matchedGeometryEffect\s*\(\s*id\s*:\s*"[^"\\]*"/.exec(text.slice(from, to));
    if (m && !rows.some((row) => from > row.from && from < row.to) && !/\bScrollView\s*\(\s*\.horizontal[^{]*\{\s*(?:HStack[^{]*\{\s*)?$/.test(code.slice(Math.max(0, from - 160), from))) {
      drawn(from + m.index, 'segmented', 'a highlight that slides',
        'A row of choices with a sliding highlight, drawn: a segmented control or a bar of tabs. Role, selected state and large text are yours to build.');
    }
  }
  if (/calendar|weekday|month/i.test(code)) for (const m of each(f, /\brepeating\s*:\s*(?:GridItem\b|\.init\b)[^\n]{0,80}?\bcount\s*:\s*7\b/g)) drawn(m.index, 'picker', 'a calendar in seven columns');
  // a dark layer over the whole page that closes something when it is tapped; with a drag up and down it belongs to a sheet
  const dark = [...each(f, /\bColor\.black\s*\.opacity\s*\(/g)].filter((m) => {
    const chain = code.slice(m.index, wholeCall(code, m.index, true));
    return /\.(?:ignoresSafeArea|edgesIgnoringSafeArea)\b/.test(chain) && /\.onTapGesture\b/.test(chain);
  }).map((m) => m.index);
  const sheets = [...each(f, /\bDragGesture\s*\(/g)].filter((m) => {
    const inside = code.slice(...struct(m.index));
    return /\.offset\s*\(\s*y\s*:/.test(inside) && /\.move\s*\(\s*edge\s*:\s*\.bottom|\bColor\.black\s*\.opacity|\btopLeadingRadius\b|\.topLeft\b|\balignment\s*:\s*\.bottom\b/.test(inside);
  }).map((m) => m.index);
  for (const at of sheets.slice(0, 3)) drawn(at, 'sheet', 'a layer that is dragged up and down');
  for (const at of dark) {
    const [from, to] = struct(at);
    if (!sheets.some((one) => one >= from && one < to)) drawn(at, /\.move\s*\(\s*edge\s*:\s*\.bottom/.test(code.slice(from, to)) ? 'sheet' : 'alert', 'a dark layer that closes on a tap');
  }
}

function signalsOfSwift(f, app, call) {
  const { code } = f;
  const all = (id, pattern, test = () => true) => { for (const m of each(f, pattern)) if (test(m)) app.signal(f, m.index, id); };
  all('bar-background', /\.toolbarBackground(?:Visibility)?\s*\((?!\s*\.(?:hidden|automatic)\b)/g);
  all('soft-edge', /\.scrollEdgeEffectStyle\s*\(\s*\.soft\b/g);
  if (has(f, 'glassEffect')) {
    const glass = [...each(f, /\.glassEffect\s*\(/g)];
    if (glass.length > 1 && !has(f, 'GlassEffectContainer')) app.signal(f, glass[1].index, 'glass-no-container');
    const rows = rangesOf(f, /\b(?:List|ForEach|LazyVStack|LazyHStack|LazyVGrid|LazyHGrid|Section)\s*[({]/g), items = rangesOf(f, /\bToolbarItem(?:Group)?\s*[({]/g);
    for (const m of glass) {
      const inside = (ranges) => ranges.some(([from, to]) => m.index > from && m.index < to);
      if (/^\.glassEffect\s*\(\s*\.clear\b/.test(code.slice(m.index, m.index + 60))) app.signal(f, m.index, 'glass-clear');
      if (inside(items)) app.signal(f, m.index, 'glass-in-toolbar');
      else if (inside(rows)) app.signal(f, m.index, 'glass-on-content');
      else if (buttonBefore(code, m.index)) app.signal(f, m.index, 'glass-around-button');
    }
  }
  if (has(f, 'buttonStyle') && has(f, 'ToolbarItem', 'ToolbarItemGroup')) {
    const items = rangesOf(f, /\bToolbarItem(?:Group)?\s*[({]/g);
    all('glass-in-toolbar', /\.buttonStyle\s*\(\s*\.glass/g, (m) => items.some(([from, to]) => m.index > from && m.index < to));
  }
  const prominent = [...each(f, /\.buttonStyle\s*\(\s*\.(?:glassProminent|borderedProminent)\b/g)];
  if (prominent.length > 2) app.signal(f, prominent[2].index, 'glass-prominent', `${prominent.length} × .glassProminent or .borderedProminent in this file`);
  if (has(f, 'ToolbarItem', 'ToolbarItemGroup')) {
    for (const [from, to] of rangesOf(f, /\bToolbarItem(?:Group)?\s*[({]/g)) {
      const body = f.text.slice(from, to), circle = /systemName\s*:\s*"[\w.]+\.circle(?:\.fill)?"|systemImage\s*:\s*"[\w.]+\.circle(?:\.fill)?"/.exec(body);
      if (circle) app.signal(f, from + circle.index, 'toolbar-circle');
      const closure = code.indexOf('{', from), first = /^\{\s*(?:if\b(?!\s*#available)|\w+[^{}]*\.opacity\s*\()/.exec(code.slice(closure, to));
      if (closure > 0 && closure < to && first && !/\belse\b/.test(code.slice(closure, to))) app.signal(f, closure + first[0].search(/if\b|\.opacity/), 'toolbar-empty');
    }
  }
  all('sheet-locked', /\.interactiveDismissDisabled\s*\(\s*(?:true\s*)?\)|\bisModalInPresentation\s*=\s*true\b/g);
  all('sheet-background', /\.presentationBackground\s*\(/g);
  all('sheet-radius', /\.presentationCornerRadius\s*\(|\bpreferredCornerRadius\s*=/g);
  all('sheet-grabber', /\.presentationDetents\s*\(\s*\[[^\]]*,[^\]]*\]/g, () => !has(f, 'presentationDragIndicator'));
  all('sheet-grabber', /\bdetents\s*=\s*\[[^\]]*,[^\]]*\]/g, () => !has(f, 'prefersGrabberVisible'));
  all('own-bottom-bar', /\.safeAreaInset\s*\(\s*edge\s*:\s*\.(?:bottom|top)\b/g);
  all('swipe-back-off', /\binteractivePopGestureRecognizer\s*\??\s*\.\s*isEnabled\s*=\s*false\b/g);
  all('one-look', /\.preferredColorScheme\s*\(\s*\.(?:light|dark)\s*\)|\boverrideUserInterfaceStyle\s*=\s*\.(?:light|dark)\b/g);
  all('text-scaling-off', /\.dynamicTypeSize\s*\(\s*(?:\.(?:xSmall|small|medium|large|xLarge)\s*\)|\.\.\.\s*(?:DynamicTypeSize)?\.(?:xSmall|small|medium|large|xLarge|xxLarge|xxxLarge)\b)/g);
  all('capital-headings', /\.textCase\s*\(\s*\.uppercase\b/g);
  if (has(f, 'Toggle')) calls(f, new Map([['Toggle', 1]]), (name, at) => { if (/\.frame\s*\(\s*(?:width|height)\s*:\s*\d/.test(call(at))) app.signal(f, at, 'switch-frame'); });
  if (has(f, 'SecureField') && !has(f, 'textContentType')) calls(f, new Map([['SecureField', 1]]), (name, at) => app.signal(f, at, 'key-offer'));
  if (/007AFF/i.test(f.source)) for (const m of each(f, /"#?007AFF"|\b0x007AFF\b/gi, 'text')) app.signal(f, m.index, 'old-blue');
}

const ROW_OF_TABS = 'a row of buttons that switches tabs';
/** The part that a component of the project has by its name, seen from a place inside it: there the name speaks. */
const roleAround = (f, at) => roleOf(componentsOf(f).find(({ from, to }) => at >= from && at < to)?.name ?? '', f.lang);
/** Rows whose buttons set and compare the same "…tab…": a tab bar of its own if they have pictures, else a row of choices. */
function rowsOfTabs(f, row, loop, picture) {
  const { code } = f, out = [];
  if (![...f.words].some((word) => /[tT]ab/.test(word))) return out;
  for (const [from, to] of rangesOf(f, row)) {
    if (from < (out.at(-1)?.to ?? 0)) continue;
    const inside = code.slice(from, to), times = new Map();
    for (const m of inside.matchAll(/(?<!\b(?:let|var|val)\s+)\b(\w*[tT]ab(?:Index)?)\s*=(?!=)/g)) if (bracketAround(inside, m.index) === '{') times.set(m[1], (times.get(m[1]) ?? 0) + 1);
    const set = [...times].find(([name, n]) => (n > 1 || loop.test(inside)) && new RegExp(`\\b${name}\\s*==|==\\s*(?:\\w+\\.)*${name}\\b`).test(inside));
    if (set) out.push({ from, to, part: picture.test(inside) && (set[1] > 2 || loop.test(inside)) ? 'tabs' : 'segmented' });
  }
  return out;
}
/** The bracket that is open at a place: a named argument stands in ( and an assignment in {. */
function bracketAround(code, at) {
  for (let i = at - 1, depth = 0; i >= 0; i--) {
    if (')}]'.includes(code[i])) depth++;
    else if ('({['.includes(code[i]) && depth-- === 0) return code[i];
  }
  return '';
}

const rangesOf = (f, pattern) => [...each(f, pattern)].map((m) => [m.index, wholeCall(f.code, m.index)]);

/** True if the modifier at `at` belongs to a Button: walks back over closures, brackets and other modifiers. */
function buttonBefore(code, at) {
  for (let i = at - 1; i >= 0;) {
    while (i >= 0 && /\s/.test(code[i])) i--;
    if (code[i] === ')' || code[i] === '}') {
      const right = code[i], left = right === ')' ? '(' : '{';
      for (let depth = 0; i >= 0; i--) { if (code[i] === right) depth++; else if (code[i] === left && --depth === 0) { i--; break; } }
      continue;
    }
    const word = /(\.?)([\w.]+)(\s*:)?$/.exec(code.slice(Math.max(0, i - 40), i + 1));
    if (!word) return false;
    if (word[0].startsWith('.') || word[3] || word[0].includes('.')) { i -= word[0].length; continue; }
    return word[2] === 'Button';
  }
  return false;
}

/** Classes of UIKit, the same in Swift and Objective-C. */
function readUikit(f, app) {
  const { code } = f, uikit = code.search(/\bimport\s+UIKit\b|<UIKit\/UIKit\.h>/);
  if (uikit >= 0) app.kit('uikit', f, uikit);
  mentions(f, CLASSES_OF_UIKIT, (name, at, { parts, kind }) => app.hit(f, at, parts.join(), kind, { name, weak: onlyType(code, at, name) }));
  for (const m of each(f, /\bUIAlertController\b(?!\s*[*:,)>])/g)) {
    const whole = code.slice(m.index, m.index + 260), sheet = /preferredStyle\s*:\s*(?:UIAlertControllerStyle|\.)?[aA]ctionSheet/.test(whole.split(/\n\s*\n/)[0]);
    app.hit(f, m.index, sheet ? 'choice' : 'alert', 'system', { name: 'UIAlertController' });
    if (sheet && !has(f, 'sourceItem', 'sourceView', 'barButtonItem', 'popoverPresentationController')) app.signal(f, m.index, 'choice-source');
  }
  for (const m of each(f, /\bpushViewController\b/g)) app.hit(f, m.index, 'back', 'system');
  for (const m of each(f, /\bUIBlurEffect\b(?!\s*[*:,)>])/g)) app.hit(f, m.index, 'glass', 'system', { name: 'UIBlurEffect', says: MATERIAL });
  // the view may get its effect later or from an own class
  if (!has(f, 'UIBlurEffect', 'UIGlassEffect')) {
    for (const m of each(f, /\bUIVisualEffectView\b(?=\s*\(|\s+alloc\b)/g)) app.hit(f, m.index, 'glass', 'system', { name: 'UIVisualEffectView', says: MATERIAL });
  }
  for (const m of each(f, /\b(?:sheetPresentationController\b|modalPresentationStyle\s*=\s*(?:\.|UIModalPresentation)(?:pageSheet|formSheet|PageSheet|FormSheet)\b)/g)) {
    app.hit(f, m.index, 'sheet', 'system');
  }
  for (const m of each(f, /\bmodalPresentationStyle\s*=\s*(?:\.|UIModalPresentation)(?:fullScreen|overFullScreen|FullScreen|OverFullScreen)\b/g)) app.hit(f, m.index, 'cover', 'system');
  if (f.lang === 'objc') {
    for (const m of each(f, /\bpreferredFontForTextStyle\b/g)) app.hit(f, m.index, 'type', 'system');
    for (const m of each(f, /\b(?:systemFontOfSize|boldSystemFontOfSize|fontWithName)\s*:/g)) { app.hit(f, m.index, 'type', 'drawn'); if (!has(f, 'UIFontMetrics')) app.signal(f, m.index, 'fixed-text'); }
    for (const m of each(f, /\bUIColor\s+(?:system\w+|label|\w+Label)Color\b/g)) app.hit(f, m.index, 'colours', 'system');
    for (const m of each(f, /\bcolorWithRed\s*:/g)) app.hit(f, m.index, 'colours', 'drawn');
    for (const m of each(f, /\bsystemImageNamed\s*:/g)) app.hit(f, m.index, 'icons', 'system');
    for (const m of each(f, /\bprefersLargeTitles\s*=\s*YES\b/g)) app.hit(f, m.index, 'largeTitle', 'system');
    for (const m of each(f, /\bWKWebView\s+alloc\b/g)) { app.kit('webview', f, m.index); app.maybe(f, m.index, 'webview-no-swipe-back'); }
    for (const m of each(f, /\binteractivePopGestureRecognizer\s*\.\s*enabled\s*=\s*NO\b/g)) app.signal(f, m.index, 'swipe-back-off');
    for (const m of each(f, /\bisModalInPresentation\s*=\s*YES\b|\bmodalInPresentation\s*=\s*YES\b/g)) app.signal(f, m.index, 'sheet-locked');
  }
  for (const m of each(f, /\b(?:UINavigationBarAppearance|UITabBarAppearance|UIToolbarAppearance)\b(?!\s*[*:?])|\bbarTintColor\s*=|\bsetBarTintColor\s*:/g)) {
    // a transparent appearance takes nothing away
    if (!has(f, 'configureWithTransparentBackground') || has(f, 'configureWithOpaqueBackground', 'backgroundColor')) app.signal(f, m.index, 'bar-background');
  }
  for (const m of each(f, /\bUIScreen\.main\.bounds\b|\bUIScreen\s+mainScreen\s*\]\s*\.?\s*bounds\b|\bstatusBarFrame\b|\buserInterfaceIdiom\s*\]?\s*[!=]=/g)) {
    // UIWindow(frame: UIScreen.main.bounds) is the usual first line of an app, no layout
    if (!/\bUIWindow(?:\s*\(\s*frame\s*:\s*|\s+alloc\s*\]\s*initWithFrame\s*:[\s[]*)$/.test(code.slice(Math.max(0, m.index - 60), m.index))) app.signal(f, m.index, 'fixed-screen');
  }
  for (const m of each(f, /\b(?:UINavigationBar|UITabBar|UIToolbar)\s*\(|\[\[?\s*(?:UINavigationBar|UITabBar|UIToolbar)\s+alloc\b/g)) app.signal(f, m.index, 'own-bar-object');
  const glass = [...each(f, /\bUIGlassEffect\s*\(/g)];
  if (glass.length > 1 && !has(f, 'UIGlassContainerEffect')) app.signal(f, glass[1].index, 'glass-no-container');
}

const TAGS_OF_STORYBOARD = pairs(STORYBOARD);
function readStoryboard(f, app) {
  if (/LaunchScreen|launchScreen="YES"/.test(f.name + f.code.slice(0, 1200))) { app.hit(f, 0, 'splash', 'system', { name: f.name }); return; }
  app.kit('storyboard', f);
  for (const [tag, { parts, kind }] of TAGS_OF_STORYBOARD) for (const m of f.code.matchAll(new RegExp(`<${tag}(?=[\\s>/])`, 'g'))) app.hit(f, m.index, parts.join(), kind, { name: tag });
  for (const m of f.code.matchAll(/<navigationItem\b[^>]*\blargeTitleDisplayMode="always"|\blargeTitles="YES"/g)) app.hit(f, m.index, 'largeTitle', 'system');
  for (const m of f.code.matchAll(/<fontDescription\b[^>]*\bstyle="UICTFontTextStyle/g)) app.hit(f, m.index, 'type', 'system');
  for (const m of f.code.matchAll(/<fontDescription\b[^>]*\bpointSize="\d/g)) { app.hit(f, m.index, 'type', 'drawn'); app.signal(f, m.index, 'fixed-text'); }
  for (const m of f.code.matchAll(/\bcatalog="system"/g)) app.hit(f, m.index, 'icons', 'system');
  for (const m of f.code.matchAll(/<color\b[^>]*\bsystemColor="/g)) app.hit(f, m.index, 'colours', 'system');
  for (const m of f.code.matchAll(/<color\b[^>]*\bred="[^>]*\bcustomColorSpace=/g)) app.hit(f, m.index, 'colours', 'drawn');
  for (const m of f.code.matchAll(/<(?:navigationBar|tabBar|toolbar)\b[^>]*[^/>]>(?:(?!<\/(?:navigationBar|tabBar|toolbar)>)[\s\S])*?<color\s+key="(?:barTintColor|backgroundColor)"/g)) {
    app.signal(f, m.index, 'bar-background');
  }
}

// ---- Kotlin and Java: the import says whose part a name is

const M3 = 'androidx.compose.material3', M2 = 'androidx.compose.material';
const VIEWS = /\bimport\s+(?:android\.(?:widget\.|view\.(?:View(?:Group)?|LayoutInflater)\b)|com\.google\.android\.material\.|androidx\.(?:appcompat\.widget|fragment|recyclerview|constraintlayout)\.)/;
const NAMES_BY_STAR = new Set([...ANDROID_PARTS.values()].flatMap((names) => [...names.keys()]));

function importsOfKotlin(f) {
  const names = new Map(), stars = [];
  for (const m of f.code.matchAll(/^[ \t]*import\s+(?:static\s+)?([\w.]+?)(\.\*)?(?:\s+as\s+(\w+))?\s*;?[ \t]*$/gm)) {
    if (m[2]) { stars.push(m[1]); continue; }
    const cut = m[1].lastIndexOf('.');
    names.set(m[3] ?? m[1].slice(cut + 1), { from: m[1].slice(0, cut), name: m[1].slice(cut + 1), at: m.index });
  }
  return { names, stars };
}

function readKotlin(f, app) {
  const { code } = f;
  // watches and televisions are other systems
  if (/^[ \t]*import\s+androidx\.(?:wear|tv)\./m.test(code)) return;
  if (/contrast/i.test(code)) app.words.add('contrast');
  const { names, stars } = importsOfKotlin(f), pack = /^[ \t]*package\s+([\w.]+)/m.exec(code)?.[1] ?? '';
  const compose = code.search(/\bimport\s+androidx\.compose\./), views = code.search(VIEWS);
  if (compose >= 0) app.kit(/\/(?:common|ios\w*|apple)Main\//.test(f.rel) ? 'multiplatform' : 'compose', f, compose);
  if (views >= 0) app.kit('views', f, views);
  // names from packages of others; Google's own are in the tables or no part
  f.imported = new Set([...names].filter(([, { from }]) => !/^(?:androidx?|com\.google\.android|javax?|kotlinx?|org\.jetbrains)\./.test(`${from}.`)).map(([local]) => local));
  ownTypes(f, app, /\b(?:fun|class|object|interface|typealias)\s+(?:<[^>]*>\s*)?([A-Z]\w*)/g, NAMES_BY_STAR, `kotlin:${pack}`);
  f.body = code.replace(/^[ \t]*(?:import|package)\s.*$/gm, (line) => ' '.repeat(line.length));
  // Compose draws on iOS what it takes from Material on Android
  const shared = f.systems === BOTH || f.systems === IOS;
  const part = (at, parts, kind, options) => {
    if (f.systems & ANDROID_ONLY) app.hit(f, at, parts, kind, { ...options, systems: ANDROID_ONLY });
    if (shared) app.hit(f, at, parts, 'drawn', { ...options, says: parts === 'field' ? COMPOSE_FIELD : DRAWN_BY.compose, systems: IOS });
  };
  const wanted = [];
  for (const [local, { from, name }] of names) { const known = ANDROID_PARTS.get(from)?.get(name); if (known) wanted.push([local, from, name, known]); }
  for (const star of stars) for (const [name, known] of ANDROID_PARTS.get(star) ?? []) if (f.words.has(name) && !names.has(name)) wanted.push([name, star, name, known, true]);
  for (const [local, from, name, { parts, kind }, guessed] of wanted) {
    const isCall = from.startsWith('androidx.compose') || from.startsWith('androidx.activity') || from.startsWith('androidx.navigation') || local === 'installSplashScreen';
    for (const m of f.body.matchAll(new RegExp(`(?<![\\w@])(${local})\\b${isCall && !['Icons', 'LocalHapticFeedback'].includes(name) ? '(?=\\s*[({])' : ''}`, 'g'))) {
      const before = f.body.slice(Math.max(0, m.index - 24), m.index);
      if (/\b(?:fun|class|interface|object|is|as\??|instanceof|typealias)\s+$|::\s*$/.test(before) || (before.endsWith('.') && !['blur', 'haze', 'hazeEffect', 'hazeChild'].includes(name))) continue;
      if (from === 'android.app' && name === 'Dialog' && /splash|loading|progress/i.test(f.name)) continue;
      if (name === 'LazyColumn' && /\bListItem\s*\(/.test(code.slice(m.index, wholeCall(code, m.index)))) continue;
      const says = ANDROID_SAYS[`${from}.${name}`], weak = !isCall && onlyType(f.body, m.index, local);
      part(m.index, parts.join(), kind, { name, weak, scope: guessed ? `kotlin:${pack}:${name}` : null, says: says ? { android: says } : from === M2 ? MATERIAL_2 : null });
    }
  }
  // icons, ripple and pull to refresh live in packages of the old name and are no Material 2
  const ofMaterial2 = (from) => from === M2 || (from.startsWith(`${M2}.`) && !/^androidx\.compose\.material\.(?:icons|ripple|pullrefresh|navigation)\b/.test(from));
  const material2 = [...names].find(([, { from, name }]) => ofMaterial2(from) && name !== 'icons');
  if (material2) app.signal(f, material2[1].at, 'material2-compose');
  else if (stars.includes(M2)) app.signal(f, code.search(/import\s+androidx\.compose\.material\.\*/), 'material2-compose');
  for (const m of each(f, /\bMaterialTheme\.typography\b/g)) part(m.index, 'type', 'system');
  for (const m of each(f, /\bfontSize\s*=\s*(?:[\d.]+\.?(?:sp|em)\b|[^\n]*?\.toSp\s*\()/g)) part(m.index, 'type', 'drawn');
  for (const m of each(f, /\bMaterialTheme\.colorScheme\b|\bdynamic(?:Light|Dark)ColorScheme\s*\(/g)) part(m.index, 'colours', 'system');
  for (const m of each(f, /\bColor\s*\(\s*0x[\dA-Fa-f]{6,8}\b/g)) part(m.index, 'colours', 'drawn');
  for (const m of each(f, /\bIntent\.createChooser\s*\(|\bcreateChooser\s*\(/g)) app.hit(f, m.index, 'share', 'system', { systems: ANDROID_ONLY });
  for (const m of each(f, /\bperformHapticFeedback\s*\(/g)) app.hit(f, m.index, 'haptics', 'system');
  // Kotlin for the iPhone can call UIKit
  if (f.systems === IOS) {
    mentions(f, CLASSES_OF_UIKIT, (name, at, { parts, kind }) => app.hit(f, at, parts.join(), kind, { name }));
    for (const m of each(f, /\bComposeUIViewController\s*[({]/g)) (app.doors ??= []).push(app.place(f, m.index));
  }
  for (const row of rowsOfTabs(f, /(?<!\w)Row\s*[({]/g, /\bforEach(?:Indexed)?\b/, /\b(?:Icon|Image|AsyncImage)\s*\(/)) {
    if (roleAround(f, row.from) !== row.part && !app.hits.some((hit) => hit.file === f.rel && hit.index > row.from && hit.index < row.to && ['tabs', 'segmented'].includes(hit.part))) {
      part(row.from, row.part, 'drawn', { name: ROW_OF_TABS });
    }
  }
  // an own control that calls itself a switch
  if (has(f, 'Role') && !['Switch', 'SwitchCompat', 'MaterialSwitch'].some((name) => names.has(name)) && !stars.includes(M3)) {
    for (const m of each(f, /\brole\s*=\s*Role\.Switch\b/g)) part(m.index, 'switch', 'drawn', { name: 'own part with the role Switch' });
  }
  // a dark layer over the whole page that closes something when it is tapped
  for (const m of each(f, /\bColor\.Black\s*\.copy\s*\(\s*(?:alpha\s*=\s*)?0?\.\d+f?\s*\)/g)) {
    const chain = chainAround(code, m.index);
    if (!roleAround(f, m.index) && /\b(?:fillMaxSize|matchParentSize)\s*\(/.test(chain) && /\b(?:\w*[cC]lickable|pointerInput)\s*[({]/.test(chain)) {
      part(m.index, 'alert', 'drawn', { name: 'a dark layer that closes on a tap' });
    }
  }
  signalsOfKotlin(f, app, names, stars);
  if (names.get('WebView')?.from === 'android.webkit' && /\bloadUrl\s*\(/.test(code)) app.kit('webview', f, code.search(/\bloadUrl\s*\(/));
}
/** The whole chain of modifiers in which a place stands: `Modifier.fillMaxSize().background(…).clickable { … }`. */
function chainAround(code, at) {
  const from = code.lastIndexOf('odifier', at);
  if (from < 0 || at - from > 400) return '';
  return code.slice(from, wholeCall(code, from, true));
}
const MATERIAL_2 = { android: 'A part of Material 2: the look from before Material 3, in a deprecated library.' };
const COMPOSE_FIELD = { ios: 'Drawn by Compose, the keyboard is the system\'s: test selection, magnifier, autofill and dictation.' };

function signalsOfKotlin(f, app, names, stars) {
  const { code } = f;
  const all = (id, pattern, test = () => true) => { for (const m of each(f, pattern)) if (test(m)) app.signal(f, m.index, id); };
  const args = (at) => code.slice(at, wholeCall(code, at));
  all('back-old-code', /\boverride\s+fun\s+onBackPressed\s*\(|\bvoid\s+onBackPressed\s*\(|\bKEYCODE_BACK\b/g);
  all('expressive-purple', /\bMaterialExpressiveTheme\s*[({]/g, (m) => !/\bcolorScheme\s*=/.test(args(m.index)));
  all('baseline-purple', /\b(?:light|dark)ColorScheme\s*\(\s*\)/g);
  for (const m of each(f, /\blightColorScheme\s*\(\s*(?=\w)/g)) app.maybe(f, m.index, 'contrast-versions');
  all('no-ripple', /\bindication\s*=\s*null\b|\bLocalIndication\s+provides\s+(?:null|No\w+)|\bobject\s+NoRipple\w*/g);
  all('small-targets', /\bLocalMinimumInteractiveComponent(?:Size|Enforcement)\s+provides\s+(?:Dp\.Unspecified|0(?:\.0)?\.dp|false)/g);
  all('text-in-dp', /\bfontSize\s*=\s*(?:with\s*\([^)]*\)\s*\{[^}]*\.dp\.toSp\(\)|[^\n,)]*\.dp\.toSp\(\))|\bsetTextSize\s*\(\s*(?:\w+\.)*COMPLEX_UNIT_(?:DIP|PX)\b/g);
  all('tabs-without-words', /\balwaysShowLabel\s*=\s*false\b|\bLABEL_VISIBILITY_UNLABELED\b/g);
  all('clock-fixed', /\bis24Hour\s*=\s*(?:true|false)\b|\bsetTimeFormat\s*\(\s*TimeFormat\.CLOCK_(?:12|24)H/g);
  all('scaffold-padding', /\bScaffold\s*[({]/g, (m) => /\{\s*_\s*(?::\s*\w+\s*)?->/.test(args(m.index)) && !DECLARES.test(code.slice(Math.max(0, m.index - 12), m.index)));
  all('bars-hidden', /\bhide\s*\(\s*(?:WindowInsetsCompat|WindowInsets)\.Type\.(?:systemBars|statusBars|navigationBars)\s*\(\)|\bSYSTEM_UI_FLAG_(?:IMMERSIVE(?:_STICKY)?|FULLSCREEN|HIDE_NAVIGATION)\b/g);
  all('bar-colours', /\bwindow\s*\??\s*\.\s*(?:statusBarColor|navigationBarColor)\s*=(?!\s*(?:\w+\.)*TRANSPARENT\b)|\bset(?:StatusBar|NavigationBar)Color\s*\((?!\s*(?:\w+\.)*TRANSPARENT\b)/g);
  all('status-bar-number', /\bstatusBarHeight\s*(?::\s*\w+\s*)?=\s*\d+(?:\.\d+)?f?(?:\.dp)?\b/gi);
  for (const m of each(f, /"status_bar_height"/g, 'text')) app.signal(f, m.index, 'status-bar-number');
  all('ios-marks', /\bIcons\.(?:\w+\.)*(?:ArrowBackIos(?:New)?|IosShare)\b|\bR\.drawable\.\w*(?:arrow_back_ios|ios_share)\w*/g);
  all('old-announce', /\bannounceForAccessibility\s*\(|\bTYPE_ANNOUNCEMENT\b/g);
  all('buzz', /\bvibrate\s*\(|\bcreateOneShot\s*\(/g, () => ['Vibrator', 'VibratorManager', 'VibrationEffect'].some((name) => f.words.has(name)));
  all('fixed-screen', /\bisTablet\b\s*(?:=|\()|\bsmallestScreenWidthDp\b|\bconfiguration\.screenWidthDp\b/gi);
  all('portrait-lock', /\b(?:setRequestedOrientation|requestedOrientation)\s*(?:\(|=)\s*(?:ActivityInfo\.)?SCREEN_ORIENTATION_(?!UNSPECIFIED|FULL_USER|USER\b|SENSOR\b)\w+/g);
  all('one-look', /\bsetDefaultNightMode\s*\(\s*(?:AppCompatDelegate\.)?MODE_NIGHT_(?:NO|YES)\b/g);
  all('live-colours', /\bProgressStyle\b[\s\S]{0,400}?\bsetColor\s*\(/g);
  if (f.words.has('BackHandler') && names.get('BackHandler')?.from === 'androidx.activity.compose') all('back-caught', /(?<!\.)\bBackHandler\s*(?:\{|\(\s*(?:enabled\s*=\s*)?true\s*\)|\(\s*\))/g);
  if (names.get('CenterAlignedTopAppBar')?.from === M3 || stars.includes(M3)) for (const m of each(f, /(?<![\w.])CenterAlignedTopAppBar\s*\(/g)) app.maybe(f, m.index, 'centred-title');
  if (names.get('ModalBottomSheet')?.from === M3 || (stars.includes(M3) && !names.has('ModalBottomSheet'))) {
    if (!has(f, 'skipPartiallyExpanded', 'enabledValues')) for (const m of each(f, /(?<![\w.])ModalBottomSheet\s*\(/g)) app.maybe(f, m.index, 'two-back-presses');
  }
  if (['Single', 'Multi'].some((kind) => names.get(`${kind}ChoiceSegmentedButtonRow`)?.from === M3) || stars.includes(M3)) {
    all('old-segmented', /(?<![\w.])(?:Single|Multi)ChoiceSegmentedButtonRow\s*[({]/g);
  }
  if (has(f, 'SecureTextField', 'OutlinedSecureTextField', 'PasswordVisualTransformation') && !has(f, 'contentType', 'ContentType', 'autofillHints', 'setAutofillHints')) {
    all('key-offer', /\b(?:Outlined)?SecureTextField\s*\(|\bPasswordVisualTransformation\s*\(/g);
  }
  all('second-splash', /\bclass\s+\w*Splash\w*Activity\b/g);
  for (const m of each(f, /(?<!\bfun\s+)\benableEdgeToEdge\s*\(/g)) app.setting('edge', 'Edge to edge', 'asked for in the code', f, m.index);
  all('old-blue', /\b0xFF007AFF\b/gi);
}

// ---- Android XML: layouts, themes, manifest, icons

const ANDROID_TAGS = new Map();
for (const [from, names] of ANDROID_PARTS) {
  if (!from.startsWith('androidx.compose')) for (const [name, known] of names) ANDROID_TAGS.set(from === 'android.widget' ? name : `${from}.${name}`, { ...known, from: `${from}.${name}` });
}

function readXml(f, app) {
  const { code } = f;
  const all = (id, pattern) => { for (const m of code.matchAll(pattern)) app.signal(f, m.index, id); };
  if (/AndroidManifest\.xml$/.test(f.rel)) { readManifest(f, app); return; }
  if (/<widget\b/.test(code) && f.name === 'config.xml') { app.kit('cordova', f, code.indexOf('<widget')); return; }
  if (/\/mipmap[\w-]*\//.test(f.rel)) { if (/<adaptive-icon\b/.test(code) && !/<monochrome\b/.test(code)) app.signal(f, code.indexOf('<adaptive-icon'), 'icon-one-colour'); return; }
  if (/\/layout[\w-]*\//.test(f.rel)) {
    app.kit('views', f);
    for (const m of code.matchAll(/<([A-Za-z][\w.]*)/g)) {
      const known = ANDROID_TAGS.get(m[1]);
      if (known) app.hit(f, m.index, known.parts.join(), known.kind, { name: known.from, says: ANDROID_SAYS[known.from] ? { android: ANDROID_SAYS[known.from] } : null });
      else if (m[1].includes('.')) {
        const name = m[1].slice(m[1].lastIndexOf('.') + 1), part = roleOf(name, 'kotlin');
        app.use(name);
        if (part && !/^(?:androidx?|com\.google\.android)\./.test(m[1])) app.strange(f, m.index, name, part);
      }
    }
    for (const m of code.matchAll(/<(?:EditText|\w[\w.]*TextInputEditText)\b[^>]*\binputType="[^"]*[pP]assword[^"]*"[^>]*>/g)) if (!/autofillHints/.test(m[0])) app.signal(f, m.index, 'key-offer');
  }
  if (/contrast/i.test(code)) app.words.add('contrast');
  // in an app of another framework these files hold only the splash and the icon
  if (!app.shell) {
    for (const m of code.matchAll(/\bandroid:textSize="[\d.]+sp"|<item name="android:textSize">[\d.]+sp/g)) app.hit(f, m.index, 'type', 'drawn');
    for (const m of code.matchAll(/\bandroid:textAppearance="(?:\?attr\/textAppearance|@style\/TextAppearance\.Material)/g)) app.hit(f, m.index, 'type', 'system');
    for (const m of code.matchAll(/="\?(?:attr\/)?color[A-Z]\w+"/g)) app.hit(f, m.index + 2, 'colours', 'system');
    for (const m of code.matchAll(/"#[\dA-Fa-f]{6,8}"|>\s*#[\dA-Fa-f]{6,8}\s*</g)) app.hit(f, m.index + 1, 'colours', 'drawn');
  }
  all('text-in-dp', /\bandroid:textSize="[\d.]+dp"|<item name="android:textSize">[\d.]+dp/g);
  all('tall-scripts', /elegantTextHeight="false"|<item name="(?:android:)?elegantTextHeight">false|\bandroid:includeFontPadding="false"/g);
  all('tabs-without-words', /labelVisibilityMode="unlabeled"/g);
  for (const m of code.matchAll(/windowOptOutEdgeToEdgeEnforcement">\s*true/g)) { app.setting('edge', 'Edge to edge', 'opted out', f, m.index); app.signal(f, m.index, 'edge-to-edge-off'); }
  all('bar-colours', /<item name="android:(?:statusBarColor|navigationBarColor)">(?!\s*@android:color\/transparent)/g);
  all('status-bar-number', /<dimen name="status_?bar_?height">/gi);
  all('ios-marks', /@drawable\/\w*(?:arrow_back_ios|ios_share)\w*/g);
  all('old-blue', /#(?:FF)?007AFF\b/gi);
  for (const m of code.matchAll(/<style\b[^>]*\bparent="(?:@style\/)?(Theme\.SplashScreen[\w.]*)"/g)) app.hit(f, m.index, 'splash', 'system');
  for (const m of code.matchAll(/<style\b[^>]*\bparent="(?:@style\/)?(Theme\.(?:AppCompat|MaterialComponents)[\w.]*)"/g)) {
    app.setting('theme', 'Android theme', m[1], f, m.index);
    app.maybe(f, m.index, 'material2-theme');
  }
  for (const m of code.matchAll(/<style\b[^>]*\bparent="(?:@style\/)?(Theme\.Material3[\w.]*)"/g)) app.setting('theme', 'Android theme', m[1], f, m.index);
}

function readManifest(f, app) {
  const { code } = f;
  const all = (id, pattern) => { for (const m of code.matchAll(pattern)) app.signal(f, m.index, id); };
  const back = /android:enableOnBackInvokedCallback="(true|false)"/.exec(code);
  if (back) { app.setting('back', 'Back preview', back[1] === 'true' ? 'on' : 'off', f, back.index); if (back[1] === 'false') app.signal(f, back.index, 'back-preview-off'); }
  for (const m of code.matchAll(/android:screenOrientation="(?!unspecified|fullUser|user"|sensor"|fullSensor|behind)(\w+)"/g)) {
    app.setting('orientation', 'Orientation (Android)', m[1], f, m.index);
    app.signal(f, m.index, 'portrait-lock');
  }
  all('portrait-lock', /android:resizeableActivity="false"|PROPERTY_COMPAT_ALLOW_RESTRICTED_RESIZABILITY/g);
  all('sms-codes', /android\.permission\.(?:READ_SMS|RECEIVE_SMS)/g);
  all('rtl-off', /android:supportsRtl="false"/g);
  const start = code.indexOf('"android.intent.category.LAUNCHER"');
  if (start >= 0) app.hit(f, start, 'splash', 'system', { name: 'the launcher\'s activity' });
  const splash = /<activity\b[^>]*android:name="[^"]*Splash[^"]*"/.exec(code);
  if (splash) app.signal(f, splash.index, 'second-splash');
}

// ---- Flutter: every part is drawn by Flutter itself, so only the name decides

const CALLS_OF_FLUTTER = new Map(pairs(FLUTTER));
function readDart(f, app) {
  const { code, text } = f;
  const material = /import\s+'package:(?:flutter\/(?:material|cupertino|widgets)|material_ui\/|cupertino_ui\/)/.test(text);
  ownTypes(f, app, /\bclass\s+([A-Z]\w*)/g, CALLS_OF_FLUTTER, 'dart');
  if (material) {
    const names = new Map(CALLS_OF_FLUTTER);
    for (const name of ['Icons', 'CupertinoIcons']) {
      names.delete(name);
      if (f.words.has(name)) for (const m of each(f, new RegExp(`(?<![\\w.])${name}\\.\\w`, 'g'))) app.hit(f, m.index, 'icons', 'drawn', { name });
    }
    const pattern = [...names.keys()].filter((name) => f.words.has(name));
    if (pattern.length) {
      for (const m of f.code.matchAll(new RegExp(`(?<![\\w.@$])(${pattern.join('|')})(?:\\.\\w+)?\\s*(?:<[^<>()]*>\\s*)?\\(`, 'g'))) {
        if (DECLARES.test(code.slice(Math.max(0, m.index - 24), m.index))) continue;
        const { parts } = names.get(m[1]);
        app.hit(f, m.index, parts.join(), 'drawn', { name: m[1], says: FLUTTER_SAYS[parts[0]] ?? DRAWN_BY.flutter, scope: `dart:${m[1]}` });
      }
    }
    for (const m of each(f, /\btextTheme\s*\.\s*\w+/g)) app.hit(f, m.index, 'type', 'drawn', { name: 'textTheme', says: FLUTTER_SAYS.type });
    for (const m of each(f, /\bfontSize\s*:\s*[\d.]+/g)) app.hit(f, m.index, 'type', 'drawn');
    for (const m of each(f, /\bcolorScheme\s*\.\s*\w+|\bCupertinoColors\.(?:system|label|secondaryLabel)\w*/g)) {
      app.hit(f, m.index, 'colours', 'system', { says: { ios: 'Colour roles of Flutter\'s theme: dark mode comes with them, Increase Contrast only with own values.', android: null } });
    }
    for (const m of each(f, /\bColor\s*\(\s*0x[\dA-Fa-f]{8}\b/g)) app.hit(f, m.index, 'colours', 'drawn');
  }
  for (const m of each(f, /\bHapticFeedback\.\w+\s*\(/g)) app.hit(f, m.index, 'haptics', 'system');
  if (/import\s+'package:(?:share_plus|share)\//.test(text)) for (const m of each(f, /\b(?:SharePlus\.instance|Share)\.share\w*\s*\(/g)) app.hit(f, m.index, 'share', 'system');
  const native = /import\s+'package:(cupertino_native_better|cupertino_native|adaptive_platform_ui)\//.exec(text);
  if (native) {
    for (const m of each(f, /(?<![\w.])((?:CN|Adaptive)(\w+))\s*\(/g)) {
      const part = FLUTTER_NATIVE.find(([, test]) => test.test(m[2]))?.[0], systems = native[1] === 'adaptive_platform_ui' ? BOTH : IOS;
      const says = { ios: `A real view of the system, put in by the third-party package ${native[1]}: test it under open sheets and dialogs.` };
      if (part) app.hit(f, m.index, part, 'system', { name: m[1], says, systems });
    }
  }
  const glass = /import\s+'package:(liquid_glass_renderer|liquid_glass_widgets|oc_liquid_glass)\//.exec(text);
  if (glass) {
    const ios = `Glass copied with shaders by ${glass[1]}: it follows neither Reduce Transparency nor the next version of iOS.`;
    app.hit(f, glass.index, 'glass', 'drawn', { name: glass[1], says: { ios, android: 'Glass copied with shaders: check the frame rate on a cheap phone.' } });
  }
  const all = (id, pattern) => { for (const m of each(f, pattern)) app.signal(f, m.index, id); };
  all('pop-scope', /\bWillPopScope\s*\(/g);
  all('flutter-old-bars', /(?<![\w.])(?:CupertinoTabBar|CupertinoTabScaffold|CupertinoNavigationBar|CupertinoSliverNavigationBar)\s*\(/g);
  if (material) all('material-switch-on-ios', /(?<![\w.])Switch\s*\((?=[^)]*\bonChanged\b)/g);
  all('text-scaling-off', /\bTextScaler\.noScaling\b|\btextScaleFactor\s*:\s*1(?:\.0)?\b|\bTextScaler\.linear\s*\(\s*1(?:\.0)?\s*\)/g);
  all('portrait-lock', /\bsetPreferredOrientations\s*\(\s*(?:const\s*)?(?:<DeviceOrientation>\s*)?\[\s*DeviceOrientation\.portrait(?:Up|Down)(?:\s*,\s*DeviceOrientation\.portrait(?:Up|Down))?\s*,?\s*\]/g);
  all('bars-hidden', /\bSystemUiMode\.(?:immersive|immersiveSticky|leanBack)\b/g);
  all('one-look', /\bthemeMode\s*:\s*ThemeMode\.(?:light|dark)\b/g);
  all('ios-marks', /\bIcons\.(?:arrow_back_ios(?:_new)?|ios_share)\w*/g);
  all('no-ripple', /\bNoSplash\.splashFactory\b/g);
  all('old-blue', /\b0xFF007AFF\b/gi);
  if (has(f, 'obscureText') && !has(f, 'autofillHints')) all('key-offer', /\bobscureText\s*:(?!\s*false\b)/g);
  for (const m of each(f, /\bBackdropFilter\s*(?:\.grouped\s*)?\(/g)) app.maybe(f, m.index, 'see-through');
}

// ---- .NET MAUI: system controls on both systems

const TAGS_OF_MAUI = pairs(MAUI);
function readXaml(f, app) {
  if (!/schemas\.microsoft\.com\/dotnet\/2021\/maui/.test(f.source)) return;
  for (const [tag, { parts, kind }] of TAGS_OF_MAUI) for (const m of f.code.matchAll(new RegExp(`<${tag}(?=[\\s>/])`, 'g'))) app.hit(f, m.index, parts.join(), kind, { name: tag });
  for (const m of f.code.matchAll(/<Shell(?=[\s>])/g)) app.maybe(f, m.index, 'empty-shell');
  for (const m of f.code.matchAll(/\bFontSize="\d+/g)) app.hit(f, m.index, 'type', 'drawn');
  for (const m of f.code.matchAll(/\b(?:Text|Background|Bar\w+)Color="#[\dA-Fa-f]{6,8}"/g)) app.hit(f, m.index, 'colours', 'drawn');
  for (const m of f.code.matchAll(/\bShell\.(?:BackgroundColor|TabBarBackgroundColor)="|\bBarBackgroundColor="/g)) app.signal(f, m.index, 'bar-background');
  for (const m of f.code.matchAll(/\bFontAutoScalingEnabled="[fF]alse"/g)) app.signal(f, m.index, 'text-scaling-off');
  for (const m of f.code.matchAll(/"#(?:FF)?007AFF"/gi)) app.signal(f, m.index, 'old-blue');
}

function readCsharp(f, app) {
  for (const m of each(f, /\bDisplay(?:Alert|Prompt)(?:Async)?\s*\(/g)) app.hit(f, m.index, 'alert', 'system');
  for (const m of each(f, /\bDisplayActionSheet(?:Async)?\s*\(/g)) app.hit(f, m.index, 'choice', 'system');
  for (const m of each(f, /\bPushModalAsync\s*\(/g)) app.hit(f, m.index, 'cover', 'system');
  for (const m of each(f, /\bShare\.(?:Default\.)?RequestAsync\s*\(/g)) app.hit(f, m.index, 'share', 'system');
  for (const m of each(f, /\bHapticFeedback\.(?:Default\.)?Perform\s*\(/g)) app.hit(f, m.index, 'haptics', 'system');
}

function readCsproj(f, app) {
  const { code } = f;
  const maui = /<UseMaui>\s*true/i.exec(code);
  if (!maui) return;
  const net = /<TargetFrameworks?[^>]*>[^<]*?net(\d+(?:\.\d+)?)-/.exec(code)?.[1] ?? null;
  const pack = /Include="Microsoft\.Maui\.Controls"\s+Version="([^"$]+)"/.exec(code)?.[1] ?? null;
  app.kit('maui', f, maui.index, { version: pack ?? (net && `.NET ${net}`), major: parseInt(pack ?? net, 10) || null });
  if (/<MauiSplashScreen\b/.test(code)) app.hit(f, code.indexOf('<MauiSplashScreen'), 'splash', 'system');
  // from .NET 11 on several controls are Material 3 without the line
  if (!/<UseMaterial3>\s*true/i.test(code) && !(parseInt(pack ?? net, 10) > 10)) app.signal(f, maui.index, 'maui-material2');
}

// ---- pages in a web view: Ionic and own HTML

const TAGS_OF_IONIC = pairs(IONIC);
function readWeb(f, app) {
  const { code } = f;
  if (code.includes('<ion-')) {
    for (const [tag, { parts }] of TAGS_OF_IONIC) {
      for (const m of code.matchAll(new RegExp(`<ion-${tag}(?=[\\s>/])`, 'g'))) app.hit(f, m.index, parts.join(), 'drawn', { name: `ion-${tag}`, says: DRAWN_BY.ionic });
    }
  }
  for (const m of code.matchAll(/<ion-title\b[^>]*\bsize="large"/g)) app.hit(f, m.index, 'largeTitle', 'drawn');
  for (const m of code.matchAll(/<capacitor-native-tabs[\s>]/g)) app.hit(f, m.index, 'tabs', 'system', { name: 'capacitor-native-tabs' });
  readCss(f, app);
}
function readCss(f, app) {
  const { text } = f;
  for (const m of text.matchAll(/(?<![\w-])(?:-webkit-)?backdrop-filter\s*:[^;}]*\burl\(/g)) app.signal(f, m.index, 'web-url-blur');
  for (const m of text.matchAll(/(?<![\w-])-apple-visual-effect\s*:/g)) app.signal(f, m.index, 'web-private-glass');
  if ((app.dependencies(f.rel).major('@capacitor/core') ?? 0) >= 9) for (const m of text.matchAll(/var\(\s*--safe-area-inset-/g)) app.maybe(f, m.index, 'web-safe-area');
  for (const m of text.matchAll(/(?<![\w-])backdrop-filter\s*:(?!\s*(?:none|unset|initial)\b)/g)) {
    app.hit(f, m.index, 'glass', 'drawn', { name: 'backdrop-filter' });
    app.maybe(f, m.index, 'see-through');
  }
  if (/-apple-system-(?:body|headline|subheadline|title\d|largeTitle|footnote|caption\d|callout)\b/i.test(text)) app.words.add('-apple-system-body');
  if (/reduced-transparency/.test(text)) app.words.add('reduced-transparency');
}

// ---- React Native and Expo

const NATIVE_TABS = new Set(['expo-router/unstable-native-tabs', 'expo-router/native-tabs']);
/** Which kind of navigator a name is: stack or tabs, of the system or drawn; `bare` ones bring no header. */
function navigatorOf({ name, from }, major) {
  if (from === 'expo-router' || from.startsWith('expo-router/')) {
    if (from === 'expo-router/js-stack') return ['Stack', 'JSStack', 'default'].includes(name) ? { type: 'stack', native: false } : null;
    if (['Stack', 'ExperimentalStack'].includes(name) || (from === 'expo-router/stack' && name === 'default')) return { type: 'stack', native: true };
    if (NATIVE_TABS.has(from)) return name === 'NativeTabs' ? { type: 'tabs', native: true } : null;
    if (name === 'Tabs' && from !== 'expo-router/ui') return { type: 'tabs', native: false };
    if (name === 'Drawer' || (from === 'expo-router/drawer' && name === 'default')) return { type: 'tabs', native: false };
    return null;
  }
  return {
    '@react-navigation/native-stack:createNativeStackNavigator': { type: 'stack', native: true, make: true },
    'react-native-screens/native-stack:createNativeStackNavigator': { type: 'stack', native: true, make: true },
    '@react-navigation/stack:createStackNavigator': { type: 'stack', native: false, make: true },
    '@react-navigation/bottom-tabs:createBottomTabNavigator': { type: 'tabs', native: major === null ? null : major >= 8, make: true },
    '@react-navigation/bottom-tabs/unstable:createNativeBottomTabNavigator': { type: 'tabs', native: true, make: true },
    '@bottom-tabs/react-navigation:createNativeBottomTabNavigator': { type: 'tabs', native: true, make: true },
    '@react-navigation/drawer:createDrawerNavigator': { type: 'tabs', native: false, make: true },
    '@react-navigation/material-bottom-tabs:createMaterialBottomTabNavigator': { type: 'tabs', native: false, bare: true, make: true },
    'react-native-paper/react-navigation:createMaterialBottomTabNavigator': { type: 'tabs', native: false, bare: true, make: true },
  }[`${from}:${name}`] ?? null;
}

const STACK_SAYS = { android: 'The older toolbar of AppCompat, not the app bar of Material 3: no medium or large title.' };
const JS_HEADER_SAYS = { ios: 'The header of the drawn navigator: no glass buttons, no edge effect, no move on iPhone Duo.',
  android: 'The header of the drawn navigator: insets and the title at large text are yours to check.' };
const LAYER_BY_NAME = [['choice', /action|option|choice/i], ['menu', /menu|dropdown|popover/i], ['picker', /picker|select/i], ['sheet', /sheet|drawer|bottom/i], ['alert', /alert|dialog|confirm|popup/i]];

function readJs(f, app) {
  const imports = importsOf(f), origin = new Map(), navigators = new Map(), deps = app.dependencies(f.rel), web = f.kind === 'web';
  for (const one of imports) {
    const { local, name, from } = one;
    if (!local) continue;
    origin.set(local, one);
    const pack = packageOf(from), nav = navigatorOf(one, deps.major('@react-navigation/bottom-tabs'));
    if (nav) navigators.set(local, nav);
    const known = LIBRARY.get(from) ?? LIBRARY.get(pack);
    if (known) readLibrary(f, app, one, known, pack);
    else if (!nav && !from.startsWith('.')) {
      // a part from a package this script does not know: say so, do not guess
      const called = name === 'default' || name === '*' ? local : name, role = roleOf(called);
      if (!deps.has(pack) || deps.isOwn(pack)) one.own = true;
      else if (role && !/^(?:react-router|wouter|next$)/.test(pack)) {
        // on a web page everything is drawn, unless a plug-in of the shell brings a native part
        const kind = web && !/capacitor|cordova|ionic-native/.test(pack) ? 'drawn' : 'unclear';
        for (const at of usesOf(f, local).slice(0, 3)) app.hit(f, at, role, kind, { name: `${pack}: ${called}`, says: kind === 'unclear' ? unclearSays(pack) : null });
      }
    } else if (!nav) one.own = true;
  }
  f.foreign = new Set(imports.filter((one) => !one.own).map((one) => one.local));
  // `import Sheet from './MyBottomSheet'` uses MyBottomSheet
  f.renamed = new Map();
  for (const { local, name, from, own } of imports) {
    const target = name === 'default' ? nameOfFile(`${from}.js`) : name;
    if (!own || target === local) continue;
    f.renamed.set(local, target);
    if (name !== '*' && usesOf(f, local).length) app.use(target);
  }
  readRowsOfTabs(f, app);
  if (web) { signalsOfWeb(f, app); return; }
  readNavigators(f, app, navigators, origin);
  for (const el of f.elements) readElement(f, app, el, origin);
  readOptions(f, app, origin, navigators);
  signalsOfJs(f, app, origin);
}

/** Buttons side by side that set and compare the same "…tab…" state: a tab bar of its own if they have pictures, else a row of choices. */
function readRowsOfTabs(f, app) {
  const rows = new Map();
  for (const el of f.elements) {
    const press = attribute(el, 'onPress') ?? attribute(el, 'onClick'), set = press && /\bset(\w*Tab(?:Index)?)\s*\(/.exec(f.code.slice(press.from, press.to))?.[1];
    if (!set || !el.parent) continue;
    const key = `${el.parent.at} ${set}`, row = rows.get(key) ?? { set, box: el.parent, first: el, times: 0 };
    row.times++;
    rows.set(key, row);
  }
  for (const { set, box, first, times } of rows.values()) {
    const inside = f.code.slice(box.at, box.end), state = set[0].toLowerCase() + set.slice(1), loop = /\.map\s*\(/.test(f.code.slice(box.tagEnd, first.at));
    if ((times < 2 && !loop) || !new RegExp(`\\b${state}\\s*[!=]==?|===?\\s*${state}\\b`).test(inside)) continue;
    const part = /icon|<(?:Image|Svg\w*|Feather|AntDesign|Entypo|FontAwesome\w*|SymbolView|svg|img)\b/i.test(inside) && (times > 2 || loop) ? 'tabs' : 'segmented';
    if (!['tabs', 'segmented'].includes(roleAround(f, box.at))) app.hit(f, box.at, part, 'drawn', { name: ROW_OF_TABS });
  }
}

/** A page in a shell: its styles can stand in the code too. */
function signalsOfWeb(f, app) {
  const { text } = f;
  for (const el of f.elements) if (el.name === 'IonTitle' && /large/.test(valueOf(f, attribute(el, 'size')) ?? '')) app.hit(f, el.at, 'largeTitle', 'drawn', { name: 'IonTitle size="large"' });
  if (/backdropFilter|backdrop-filter/.test(text)) {
    for (const m of text.matchAll(/\bbackdrop(?:Filter|-filter)\s*:(?!\s*['"`]?(?:none|unset|initial)\b)\s*['"`]?[^;}'"`]*/g)) {
      app.hit(f, m.index, 'glass', 'drawn', { name: 'backdrop-filter' });
      if (m[0].includes('url(')) app.signal(f, m.index, 'web-url-blur');
      app.maybe(f, m.index, 'see-through');
    }
  }
  if (/-apple-system-(?:body|headline|title\d)/.test(text)) app.words.add('-apple-system-body');
  if (/reduced-transparency/.test(text)) app.words.add('reduced-transparency');
  if (/useSystemAppearance/i.test(text)) for (const m of text.matchAll(/useSystemAppearance/gi)) app.signal(f, m.index, 'web-private-glass');
}

const unclearSays = (pack) => {
  const text = `Comes from ${pack}, which this script does not know: open the package and look what it draws.`;
  return { ios: text, android: text };
};

/** Parts that come straight from a package. */
function readLibrary(f, app, { local, name, from }, known, pack) {
  // hooks, providers and constants of a package are no part; useActionSheet is how that sheet is opened
  const noPart = /^use[A-Z](?!ctionSheet$)|Provider$|^[A-Z\d_]+$/.test(name);
  for (const { use, part, letters } of known) {
    let places = [];
    if (use === '*' && noPart) continue;
    if (use === '*' || use === name || (name === 'default' && use === local && !known.some((one) => one.use === '*'))) places = usesOf(f, local);
    else if (name === '*') places = [...f.body.matchAll(new RegExp(`(?<![\\w$.])${local.replace(/\$/g, '\\$')}\\.${use}\\b`, 'g'))].map((m) => m.index);
    if (!places.length) continue;
    const says = SAYS[`${from}:${use}`] ?? SAYS[`${pack}:${use}`] ?? null;
    const shown = use === '*' ? from : `${from}: ${use}`;
    for (const at of places.slice(0, 20)) {
      // Tamagui draws, unless the tag asks for the system's part; its native sheet exists for iOS only
      const tag = /^(?:tamagui$|@tamagui\/)/.test(pack) ? f.elements.find((one) => one.at === at - 1) : null, asks = tag && attribute(tag, 'native');
      const native = asks && !isOff(valueOf(f, asks)) ? (part === 'sheet' ? IOS : BOTH) : 0;
      for (const [mask, letter] of [[IOS, letters[0]], [ANDROID_ONLY, letters[1]]]) if (letter !== '-') app.hit(f, at, part, native & mask ? 'system' : KIND[letter], { name: shown, says, systems: mask });
    }
  }
}

const attribute = (el, name) => el.attrs.find((attr) => attr.name === name);
const valueOf = (f, attr) => (attr ? f.text.slice(attr.from, attr.to).replace(/^\{\s*|\s*\}$/g, '').trim() : undefined);
const isOff = (value) => value === 'false';

/** Navigators, their screens, and whether a header is ever seen. */
function readNavigators(f, app, navigators, origin) {
  const { code } = f;
  const shown = (from, to) => { const m = /\bheaderShown\s*:\s*(\w+)/.exec(code.slice(from, to)); return m ? m[1] !== 'false' : undefined; };
  const names = new Map();
  for (const [local, nav] of navigators) {
    if (!nav.make) { names.set(local, { ...nav, local }); continue; }
    for (const m of f.body.matchAll(new RegExp(`(?:\\b(?:const|let|var)\\s+(\\w+)\\s*(?::[^=\\n]+)?=\\s*)?(?<![\\w.])${local}\\s*(?:<[^()]*>)?\\(`, 'g'))) {
      const at = m.index + m[0].lastIndexOf(local), open = m.index + m[0].length - 1, stop = closing(code, open);
      const drawnByChoice = /implementation\s*:\s*['"]custom['"]/.test(f.text.slice(open, stop));
      const own = { ...nav, local, at, native: nav.native && !drawnByChoice };
      if (m[1]) names.set(m[1], own);
      // everything in one object: createNativeStackNavigator({ screenOptions, screens })
      if (code.slice(open + 1, stop).trim()) {
        const options = /\bscreenOptions\s*:\s*/.exec(code.slice(open, stop));
        const from = options ? open + options.index + options[0].length : -1, to = from > 0 ? expressionEnd(code, from, ',') : -1;
        const rest = [...code.slice(open, stop).matchAll(/\bheaderShown\s*:\s*(\w+)/g)].filter((x) => open + x.index < from || open + x.index > to);
        const count = [...code.slice(open, stop).matchAll(/\bscreen\s*:/g)].length;
        const screens = [...rest.map((x) => ({ shown: x[1] !== 'false', at: open + x.index })), ...Array(Math.max(0, count - rest.length)).fill({ at })];
        app.stacks.push({ f, ...own, stop, hidden: from > 0 && shown(from, to) === false, screens });
      }
    }
  }
  f.navigators = names;
  if (!names.size) return;
  const seen = new Map();
  for (const el of f.elements) {
    const [first, ...tail] = el.name.split('.'), nav = names.get(first), last = tail.join('.');
    if (!nav) continue;
    const options = attribute(el, 'options') ?? attribute(el, 'screenOptions');
    const isNavigator = nav.make ? last === 'Navigator' : last === '';
    if (isNavigator) {
      const by = valueOf(f, attribute(el, 'implementation')), all = attribute(el, 'screenOptions');
      const one = { f, ...nav, at: el.at, native: nav.native && !/^['"]custom['"]$/.test(by ?? ''), hidden: all ? shown(all.from, all.to) === false : false, screens: [], names: new Set() };
      seen.set(el, one);
      app.stacks.push(one);
    } else if (last === 'Screen' || last === 'Trigger') {
      let up = el.parent;
      while (up && !seen.has(up)) up = up.parent;
      let state = options ? shown(options.from, options.to) : undefined;
      if (f.elements.some((child) => child.parent === el && child.name === `${first}.Header` && attribute(child, 'hidden') && !isOff(valueOf(f, attribute(child, 'hidden'))))) state = false;
      const screen = { shown: state, at: el.at };
      if (up) {
        seen.get(up).screens.push(screen);
        seen.get(up).names.add((valueOf(f, attribute(el, 'name')) ?? '').replace(/^['"]|['"]$/g, ''));
      }
      else if (nav.type === 'stack') app.stacks.push({ f, ...nav, at: el.at, lone: true, hidden: false, screens: [screen] });
    }
  }
}

/** Rules for single elements. */
function readElement(f, app, el, origin) {
  const first = el.name.split('.')[0], tail = el.name.slice(first.length + 1), from = origin.get(first)?.from ?? '', imported = origin.get(first)?.name;
  const router = from === 'expo-router' || from.startsWith('expo-router/');
  if (from === 'react-native' || from === 'react-native-gesture-handler' || el.name === 'Animated.View' || el.name === 'Animated.FlatList' || el.name === 'Animated.ScrollView') {
    const name = tail || imported;
    if (name === 'Modal') readModal(f, app, el);
    if (/^(?:View|Pressable|Touchable\w+)$/.test(name) && ['accessibilityRole', 'role'].some((attr) => /^['"]switch['"]$/.test(valueOf(f, attribute(el, attr)) ?? ''))) {
      app.hit(f, el.at, 'switch', 'drawn', { name: `${el.name} with the role switch` });
    }
    if (/List$|ScrollView$/.test(name) && attribute(el, 'snapToInterval') && !attribute(el, 'horizontal')) app.hit(f, el.at, 'picker', 'drawn', { name: `${el.name} with snapToInterval` });
    if (name === 'TextInput') {
      const place = valueOf(f, attribute(el, 'placeholder')) ?? '';
      if (/^['"]search['"]$/.test(valueOf(f, attribute(el, 'returnKeyType')) ?? '') || /^['"]search['"]$/.test(valueOf(f, attribute(el, 'inputMode')) ?? '') || /^['"`]Search\b/.test(place)) {
        app.hit(f, el.at, 'search', 'drawn', { name: 'TextInput for a search' });
      }
      const secret = attribute(el, 'secureTextEntry');
      if (secret && !isOff(valueOf(f, secret)) && !attribute(el, 'textContentType') && !attribute(el, 'autoComplete') && !attribute(el, '...')) app.signal(f, el.at, 'key-offer');
    }
    if (name === 'Switch' && attribute(el, 'thumbColor')) app.signal(f, attribute(el, 'thumbColor').at, 'thumb-colour');
    if (/^Touchable(?:Opacity|Highlight)$|^Pressable$/.test(name)) readBackButton(f, app, el);
  }
  for (const off of ['allowFontScaling', 'maxFontSizeMultiplier']) {
    const attr = attribute(el, off), value = valueOf(f, attr);
    if (attr && (off === 'allowFontScaling' ? isOff(value) : value === '1' || value === '1.0')) app.signal(f, attr.at, 'text-scaling-off');
  }
  if (el.name === 'WebView' && from === 'react-native-webview') { app.kit('webview', f, el.at); app.maybe(f, el.at, 'webview-no-swipe-back'); }
  if (router && imported === 'Stack') {
    if (tail === 'Toolbar') app.hit(f, el.at, 'toolbar', 'system', { name: 'Stack.Toolbar' });
    if (tail === 'SearchBar') app.hit(f, el.at, 'search', 'system', { name: 'Stack.SearchBar' });
    if (/Title$/.test(tail) && attribute(el, 'large') && !isOff(valueOf(f, attribute(el, 'large')))) app.hit(f, el.at, 'largeTitle', 'system', { name: el.name, systems: IOS });
    if (tail === 'Header' && attribute(el, 'asChild')) app.hit(f, el.at, 'header', 'drawn', { name: 'Stack.Header asChild' });
    if (tail === 'Header' && /\bbackgroundColor\s*:/.test(f.code.slice(el.at, el.tagEnd))) app.signal(f, el.at, 'bar-background');
    if (/BackButton$/.test(tail) && attribute(el, 'hidden')) app.signal(f, el.at, 'back-hidden');
  }
  if (router && imported === 'Link' && (tail === 'Menu' || tail === 'Preview')) {
    if (tail === 'Menu') app.hit(f, el.at, 'menu', 'system', { name: 'Link.Menu', systems: IOS });
    const v = app.dependencies(f.rel).version('expo-router');
    // a range such as ~58.1.2 starts at a repaired version; ~58.0.2 may have been installed before or after it
    if (v && (v[0] < 58 || (v[0] === 58 && v[1] === 0 && v[2] < 33)) && v[0] >= 54) app.signal(f, el.at, 'link-menu-unreachable');
  }
  if (NATIVE_TABS.has(from) && imported === 'NativeTabs') {
    if (!tail) {
      app.hit(f, el.at, 'tabs', 'system', { name: 'NativeTabs' });
      const colours = el.attrs.filter((attr) => ['backgroundColor', 'blurEffect', 'shadowColor', 'indicatorColor', 'labelStyle', 'tintColor', 'iconColor'].includes(attr.name));
      if (colours.length) app.signal(f, colours[0].at, 'native-tabs-colours', `<NativeTabs ${colours.map((attr) => attr.name).join(', ')}`);
      const fixed = colours.find((attr) => ['tintColor', 'iconColor', 'labelStyle'].includes(attr.name) && /['"](?:#[\da-f]{3,8}|rgba?\()/i.test(valueOf(f, attr)));
      if (fixed) app.signal(f, fixed.at, 'native-tabs-hex');
      const triggers = f.elements.filter((one) => one.parent === el && one.name === `${el.name}.Trigger`);
      if (triggers.length > 5) app.signal(f, triggers[5].at, 'too-many-tabs');
    } else if (tail === 'Trigger') {
      const hidden = valueOf(f, attribute(el, 'hidden'));
      if (hidden && !/^(?:true|false)$/.test(hidden)) app.signal(f, attribute(el, 'hidden').at, 'tab-comes-and-goes');
    }
  }
  // icons of native tabs and bar buttons: a name of the system, or an own picture
  if (router && /(?:^|\.)Icon$/.test(tail || imported)) {
    if (attribute(el, 'sf')) app.hit(f, el.at, 'icons', 'system', { name: 'sf', systems: IOS });
    if (attribute(el, 'md')) app.hit(f, el.at, 'icons', 'system', { name: 'md', systems: ANDROID_ONLY });
    if (attribute(el, 'src') || attribute(el, 'xcasset') || attribute(el, 'drawable')) app.hit(f, el.at, 'icons', 'drawn', { name: 'own picture' });
  }
  if (from === 'expo-symbols' && imported === 'SymbolView') {
    const name = valueOf(f, attribute(el, 'name')) ?? '';
    if (/^['"][\w.]+['"]$/.test(name) && !attribute(el, 'fallback')) app.signal(f, el.at, 'symbol-ios-only');
  }
  if (/^(?:GlassView|LiquidGlassView)$/.test(imported ?? '') && LIBRARY.has(from)) readGlass(f, app, el);
  if (imported === 'GlassContainer' && from === 'expo-glass-effect' && !attribute(el, 'spacing') && !attribute(el, '...')) app.signal(f, el.at, 'glass-container-spacing');
  if (imported === 'BlurView' && LIBRARY.has(from)) {
    const before = f.code.slice(Math.max(0, el.at - 400), el.at), around = componentsOf(f).find((one) => el.at >= one.from && el.at < one.to);
    const bar = /\b(?:tabBarBackground|headerBackground|tabBar|header)\s*[:=]\s*\{?\s*(?:\([^)]*\)|\w+)\s*=>[^;]{0,300}$/.test(before) || ['tabs', 'header', 'toolbar'].includes(roleOf(around?.name ?? ''));
    if (bar) app.signal(f, el.at, 'blur-in-bar');
    else app.maybe(f, el.at, 'see-through');
  }
}

/** React Native's Modal: see-through it is only the base for an own layer, else a page of the system. */
function readModal(f, app, el) {
  const clear = attribute(el, 'transparent');
  if (!clear || isOff(valueOf(f, clear))) {
    const says = { ios: 'A modal page of React Native: swipe down does not close it unless allowSwipeDismissal is set.', android: 'A full window of React Native: Back works only through onRequestClose.' };
    app.hit(f, el.at, 'cover', 'system', { name: 'Modal', says });
    return;
  }
  const inside = f.code.slice(el.at, el.end), around = componentsOf(f).find(({ from, to }) => el.at >= from && el.at < to)?.name ?? '';
  const named = LAYER_BY_NAME.find(([, test]) => test.test(around)) ?? LAYER_BY_NAME.find(([, test]) => test.test(f.name.replace(/\.\w+$/, '')));
  const low = /^['"]slide['"]$/.test(valueOf(f, attribute(el, 'animationType')) ?? '') || /justifyContent\s*:\s*['"]\s*['"]|\bbottom\s*:\s*0\b/.test(inside)
    && /['"]flex-end['"]/.test(f.text.slice(el.at, el.end));
  app.hit(f, el.at, named?.[0] ?? (low ? 'sheet' : 'alert'), 'drawn', { name: 'Modal transparent' });
}

const BACK_ICON = /['"](?:chevron|arrow|angle|caret)[-_.]?(?:small[-_.])?(?:back|left|backward)(?:[-_.]\w+)*['"]|\b(?:ArrowLeft|ChevronLeft|ArrowBack|CaretLeft|BackIcon|IconArrowLeft|IconChevronLeft)\b/i;
function readBackButton(f, app, el) {
  const press = attribute(el, 'onPress');
  if (press && /\b(?:goBack|router\.back|navigation\.pop|router\.dismiss)\b/.test(f.code.slice(press.from, press.to)) && BACK_ICON.test(f.text.slice(el.at, el.end))) {
    app.hit(f, el.at, 'back', 'drawn', { name: 'own back button' });
  }
}

function readGlass(f, app, el) {
  const { code } = f;
  let up = el.parent, row = false;
  while (up) {
    const render = up.attrs.find((attr) => attr.name === 'renderItem' && el.at > attr.from && el.at < attr.to);
    if (render) row = true;
    up = up.parent;
  }
  if (row || /\.map\s*\(\s*(?:\([^)]*\)|\w+)\s*=>\s*[({]?\s*(?:return\s*\(?\s*)?$/.test(code.slice(Math.max(0, el.at - 160), el.at))) app.signal(f, el.at, 'glass-on-content');
  // glass only for iOS 26, or with a question before it, needs no other surface
  if (!has(f, 'isLiquidGlassAvailable', 'isGlassEffectAPIAvailable', 'isLiquidGlassSupported')) app.maybe(f, el.at, 'glass-old-systems');
  app.maybe(f, el.at, 'glass-no-container');
  if (!has(f, 'borderRadius', 'borderCurve', 'rounded') && !/\brounded(?:-|\b)/.test(f.text.slice(el.at, el.tagEnd)) && !attribute(el, '...')) app.signal(f, el.at, 'glass-square');
  const style = attribute(el, 'style');
  if (style && /\bopacity\s*:/.test(code.slice(style.from, style.to))) app.signal(f, style.at, 'glass-fade');
}

/** The object or the tag in which an option stands: other options of the same screen are looked for only there. */
function optionsAround(f, at) {
  const tag = f.elements.find((el) => el.attrs.some((attr) => attr.at === at));
  if (tag) return [tag.at, tag.tagEnd];
  for (let i = at - 1, depth = 0; i >= 0; i--) {
    if (f.code[i] === '}') depth++;
    else if (f.code[i] === '{' && depth-- === 0) return [i, closing(f.code, i)];
  }
  return [0, f.code.length];
}

const PRESENTED = {
  modal: { ios: 'The system\'s card over the page: swipe down closes it.', android: 'A full page on Android, no sheet: Back closes it.' },
  pageSheet: { android: 'Android has no page sheet: it shows a full page.' },
};
/** Options of screens, wherever they are written. */
function readOptions(f, app, origin, navigators) {
  const { code, text } = f;
  const drawnOnly = [...navigators.values()].some((nav) => nav.type === 'stack') && ![...navigators.values()].some((nav) => nav.type === 'stack' && nav.native);
  // the header of a drawn navigator is no bar of the system, whatever colour it has
  const inDrawn = (at) => {
    const nav = f.elements.filter((el) => at > el.at && at < el.end).map((el) => f.navigators.get(el.name.split('.')[0])).filter(Boolean).at(-1);
    return nav ? !nav.native : app.stacks.some((one) => one.f === f && one.stop && !one.native && at > one.at && at < one.stop);
  };
  if (has(f, 'presentation')) {
    for (const m of each(f, /\bpresentation\s*[:=]\s*\{?\s*['"](modal|formSheet|pageSheet|fullScreenModal|containedModal|transparentModal|containedTransparentModal)['"]/g, 'text')) {
      const part = /[sS]heet$/.test(m[1]) ? 'sheet' : /ransparent/.test(m[1]) ? 'alert' : 'cover', drawn = drawnOnly || /ransparent/.test(m[1]);
      app.hit(f, m.index, part, drawn ? 'drawn' : 'system', { name: `presentation ${m[1]}`, says: drawn ? null : PRESENTED[m[1]] });
      const near = code.slice(...optionsAround(f, m.index));
      if (m[1] === 'formSheet' && !drawn && !/\bheaderShown\s*:\s*false/.test(near)) app.signal(f, m.index, 'form-sheet-header');
      if (m[1] === 'formSheet' && !drawn && /\bcontentStyle\s*:\s*\{[^}]*\bbackgroundColor\s*:/.test(near)) app.signal(f, m.index, 'sheet-background');
    }
  }
  if (has(f, 'headerLargeTitle', 'headerLargeTitleEnabled')) {
    for (const m of each(f, /\bheaderLargeTitle(?:Enabled)?\s*:\s*(?!false)\w/g)) app.hit(f, m.index, 'largeTitle', 'system', { name: 'headerLargeTitle', systems: IOS });
  }
  if (has(f, 'headerSearchBarOptions')) for (const m of each(f, /\bheaderSearchBarOptions\s*:/g)) app.hit(f, m.index, 'search', 'system', { name: 'headerSearchBarOptions' });
  if (navigators.size || has(f, 'setOptions', 'options', 'screenOptions')) {
    for (const m of each(f, /\bheader\s*:\s*(?:(?:\([^()]*\)|\w+)\s*=>|[A-Z]\w*)/g)) {
      const none = /=>\s*(?:null|undefined|<>\s*<\/>)/.test(code.slice(m.index, m.index + m[0].length + 20));
      if (none) app.hidden.push({ part: 'header', systems: systemsAt(f, m.index), native: !drawnOnly && !inDrawn(m.index), ...app.place(f, m.index) });
      else app.hit(f, m.index, 'header', 'drawn', { name: 'header: () =>' });
    }
  }
  if (drawnOnly) return;
  const styles = (name) => new RegExp(`\\b${name}\\s*:\\s*\\{[^{}]*\\bbackgroundColor\\s*:`).test(code);
  for (const m of each(f, /\bheaderStyle\s*:\s*(\{[^{}]*\bbackgroundColor\s*:|\w+\.(\w+))/g)) if (!inDrawn(m.index) && (!m[2] || styles(m[2]))) app.maybe(f, m.index, 'bar-background');
  for (const m of each(f, /\bheaderBackground\s*:|\bheaderTransparent\s*:\s*false\b|\benableLegacyHeaderAppearance\s*\(/g)) if (!inDrawn(m.index)) app.maybe(f, m.index, 'bar-background');
  for (const m of each(f, /\bheader(?:Right|Left)\s*:\s*(?:\([^()]*\)|\w+)\s*=>(?!\s*(?:null|undefined)\b)/g)) {
    if (!inDrawn(m.index)) app.maybe(f, m.index, 'header-own-view');
    app.hit(f, m.index, 'toolbar', 'drawn', { name: 'headerRight or headerLeft with own views' });
  }
}

function signalsOfJs(f, app, origin) {
  const { code } = f;
  const all = (id, pattern, where = 'code', test = () => true) => { for (const m of each(f, pattern, where)) if (test(m)) app.signal(f, m.index, id); };
  if (has(f, 'gestureEnabled')) {
    for (const m of each(f, /\bgestureEnabled\s*(?::\s*|=\s*\{\s*)false\b/g)) {
      const near = f.text.slice(...optionsAround(f, m.index));
      app.signal(f, m.index, /presentation\s*[:=]\s*\{?\s*['"](?:modal|formSheet|pageSheet)['"]/.test(near) ? 'sheet-locked' : 'swipe-back-off');
    }
  }
  if (has(f, 'headerBackVisible')) all('back-hidden', /\bheaderBackVisible\s*:\s*false\b/g);
  if (has(f, 'defaultProps')) all('text-scaling-off', /\.defaultProps\s*\.\s*allowFontScaling\s*=\s*false\b|\bdefaultProps\s*=\s*\{[^}]*\ballowFontScaling\s*:\s*false\b/g);
  if (has(f, 'includeFontPadding')) all('tall-scripts', /\bincludeFontPadding\s*:\s*false\b/g);
  if (has(f, 'sheetCornerRadius')) all('sheet-radius', /\bsheetCornerRadius\s*[:=]\s*\{?\s*\d/g);
  if (has(f, 'sheetAllowedDetents') && !has(f, 'sheetGrabberVisible')) all('sheet-grabber', /\bsheetAllowedDetents\s*[:=]\s*\{?\s*\[[^\],]*,[^\]]*\d/g);
  if (has(f, 'ios_from_right')) all('ios-slide', /ios_from_right/g);
  all('ios-slide', /\banimation\s*[:=]\s*\{?\s*['"]ios_from_(?:right|left)['"]/g, 'text');
  if (origin.get('BackHandler')?.from === 'react-native') all('back-caught', /\bBackHandler\s*\.\s*addEventListener\s*\(/g);
  if (has(f, 'Vibration') && origin.get('Vibration')?.from === 'react-native') all('buzz', /\bVibration\s*\.\s*vibrate\s*\(/g);
  if (origin.get('ActionSheetIOS')?.from === 'react-native') {
    // a branch for iOS around the call means that Android has its own way, or that somebody thought of it
    all('choice-ios-only', /\bActionSheetIOS\s*\.\s*show\w+\s*\(/g);
    all('choice-source', /\bActionSheetIOS\s*\.\s*showActionSheetWithOptions\s*\(/g);
  }
  if (has(f, 'announceForAccessibility')) all('old-announce', /\bannounceForAccessibility(?:WithOptions)?\s*\(/g);
  if (has(f, 'is24Hour')) all('clock-fixed', /\bis24Hour\s*(?::\s*|=\s*\{\s*)(?:true|false)\b|(?<=\s)is24Hour(?=\s|\/?>)/g);
  if (has(f, 'lockAsync')) all('portrait-lock', /\blockAsync\s*\(\s*(?:\w+\.)*OrientationLock\.(?!DEFAULT|ALL\b)\w+/g);
  if (has(f, 'isPad', 'isTablet')) all('fixed-screen', /\bPlatform\.isPad\b|\bisTablet\s*\(|\bisTablet\s*\?/g);
  if (has(f, 'allowRTL', 'forceRTL')) {
    // switched on for the languages that need it: the other branch is no defect
    if (/\bI18nManager\s*\.\s*(?:allowRTL|forceRTL)\s*\(\s*(?!false\b|\s)/.test(code)) app.words.add('rtl-on');
    for (const m of each(f, /\bI18nManager\s*\.\s*(?:allowRTL|forceRTL)\s*\(\s*false/g)) app.maybe(f, m.index, 'rtl-off');
  }
  for (const el of f.elements) {
    const colour = /^(?:Status|Navigation)Bar$/.test(el.name) && /^(?:react-native$|expo-(?:status|navigation)-bar$)/.test(origin.get(el.name)?.from ?? '') ? attribute(el, 'backgroundColor') : null;
    if (colour && !/^['"]transparent['"]$/.test(valueOf(f, colour))) app.signal(f, colour.at, 'bar-colours');
  }
  all('bar-colours', /\b(?:StatusBar\s*\.\s*setBackgroundColor|NavigationBar\s*\.\s*setBackgroundColorAsync)\s*\(/g);
  all('bar-colours', /\b(?:statusBarBackgroundColor|statusBarColor|navigationBarColor)\s*:(?!\s*(?:undefined\b|['"]transparent\b|string\b))\s*[\w'"`]/g, 'text');
  if (has(f, 'setVisibilityAsync')) all('bars-hidden', /\bsetVisibilityAsync\s*\(\s*['"]hidden['"]/g, 'text');
  if (/007AFF/i.test(f.source)) all('old-blue', /['"`]#007AFF\b/gi, 'text');
  if (/back[-_]ios|ios[-_]share/.test(f.source)) all('ios-marks', /['"](?:(?:keyboard[-_])?arrow[-_]back[-_]ios(?:[-_]new)?|ios[-_]share)['"]/g, 'text');
  if (/SF ?Pro/.test(f.source)) all('sf-on-android', /['"]SF ?Pro\w*(?:[- ]\w+)*['"]/g, 'text');
  if (/^react-native(?:-gesture-handler)?$/.test(origin.get('TouchableOpacity')?.from)) for (const el of f.elements) if (el.name === 'TouchableOpacity') app.maybe(f, el.at, 'fade-only');
  // sizes and colours in styles, or as classes of Tailwind
  for (const m of each(f, /\bfontSize\s*:\s*(?!(?:undefined|number|string|any)\b)[\w$({]/g)) app.hit(f, m.index, 'type', 'drawn', { name: 'fontSize', says: RN_TYPE });
  for (const el of f.elements) {
    const classes = attribute(el, 'className') ? valueOf(f, attribute(el, 'className')) : '';
    if (/\btext-(?:xs|sm|base|lg|[2-9]?xl|\[\d)/.test(classes)) app.hit(f, el.at, 'type', 'drawn', { name: 'text size as a class', says: RN_TYPE });
    if (/\b(?:bg|text|border)-(?:white|black|[a-z]+-\d{2,3}|\[#)/.test(classes)) app.hit(f, el.at, 'colours', 'drawn', { name: 'colour as a class' });
  }
  for (const m of each(f, /\bdynamicTypeRamp\s*[:=]/g)) app.hit(f, m.index, 'type', 'system', { name: 'dynamicTypeRamp', systems: IOS });
  if (has(f, 'Color') && origin.get('Color')?.from === 'expo-router') {
    for (const m of each(f, /(?<![\w.])Color\.(ios|android)\.\w+/g)) app.hit(f, m.index, 'colours', 'system', { name: `Color.${m[1]}`, systems: SIDE[m[1]] });
  }
  for (const m of each(f, /['"](?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|rgba?\([\d.,\s%]+\))['"]/gi, 'text')) app.hit(f, m.index, 'colours', 'drawn', { name: 'colour value' });
  for (const m of each(f, /['"][^'"\n]*icons?[^'"\n]*\.(?:png|svg|webp)['"]/gi, 'text')) app.hit(f, m.index, 'icons', 'drawn', { name: 'own picture' });
}
const RN_TYPE = {
  ios: 'Own sizes. They all grow by one factor with the text size setting, about 3.6 times at the most: big titles break first, so look at the largest size.',
  android: 'Own sizes. They grow with the text size setting: look at 200 % first.',
};

// ---- project files: versions and settings that decide the look

/** What package.json files say about a package, seen from one file: the nearest one up the tree that names it. */
Findings.prototype.nearest = function nearest(rel) {
  return this.packages.filter(({ dir }) => dir === '' || rel.startsWith(`${dir}/`)).sort((a, b) => b.dir.length - a.dir.length);
};
Findings.prototype.dependencies = function dependencies(rel) {
  const near = this.nearest(rel);
  const spec = (pack) => { for (const one of near) if (one.deps[pack]) return [one, one.deps[pack]]; return null; };
  const version = (pack) => {
    const found = spec(pack);
    if (!found) return null;
    const [one, text] = found, m = /^(?:npm:[^@]*@)?[~^>=<v ]*(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(text);
    const installed = installedVersion(this.root, one.dir, pack), numbers = installed ?? (m ? m.slice(1) : null);
    return numbers ? numbers.map((n) => Number(n ?? 0)) : null;
  };
  return { has: (pack) => Boolean(spec(pack)), version, major: (pack) => version(pack)?.[0] ?? null, spec: (pack) => spec(pack)?.[1] ?? null,
    isOwn: (pack) => /^(?:workspace|file|link|portal):/.test(spec(pack)?.[1] ?? '') || this.packages.some((one) => one.name === pack) };
};

/** The version that is really installed, if node_modules is there and stays inside the project. */
function installedVersion(root, dir, pack) {
  for (let at = path.join(root, dir); at.startsWith(root); at = path.dirname(at)) {
    try {
      const real = fs.realpathSync(path.join(at, 'node_modules', pack, 'package.json'));
      if (real.startsWith(root + path.sep)) return /^(\d+)\.(\d+)\.(\d+)/.exec(JSON.parse(fs.readFileSync(real, 'utf8')).version)?.slice(1) ?? null;
    } catch { /* not installed here */ }
    if (at === root) break;
  }
  return null;
}

Findings.prototype.setting = function setting(id, label, value, f, index) {
  if (!this.settings.some((one) => one.id === id && one.value === value)) this.settings.push({ id, label, value, file: f.rel, line: lineOf(f, index) });
};

const LOOK_PACKAGES = { expo: 'Expo SDK', 'react-native': 'React Native', 'expo-router': 'expo-router', '@expo/ui': '@expo/ui', '@react-navigation/native': 'React Navigation',
  '@react-navigation/bottom-tabs': 'bottom-tabs (React Navigation)',
  'react-native-screens': 'react-native-screens', '@capacitor/core': 'Capacitor', '@ionic/react': 'Ionic', '@ionic/angular': 'Ionic', '@ionic/vue': 'Ionic', '@ionic/core': 'Ionic',
  '@nativescript/core': 'NativeScript' };

function readPackageJson(f, app) {
  let json;
  try { json = JSON.parse(f.source); } catch { return; }
  const deps = { ...json.peerDependencies, ...json.devDependencies, ...json.dependencies }, dir = path.posix.dirname(f.rel) === '.' ? '' : path.posix.dirname(f.rel);
  app.packages.push({ dir, deps, name: json.name, f });
  for (const [pack, label] of Object.entries(LOOK_PACKAGES)) {
    const version = json.dependencies?.[pack] ?? json.devDependencies?.[pack] ?? json.peerDependencies?.[pack];
    if (!version) continue;
    const at = Math.max(0, f.source.indexOf(`"${pack}"`)), kit = KIT_OF_PACKAGE[pack] ?? (pack.startsWith('@ionic/') ? 'ionic' : null);
    if (kit) app.kit(kit, f, at, { version: version === '*' ? null : String(version) });
    else app.setting(`version:${pack}`, label, String(version), f, at);
  }
  if (deps['cordova-ios'] || deps['cordova-android']) app.kit('cordova', f, f.source.search(/"cordova-(?:ios|android)"/));
}
const KIT_OF_PACKAGE = { expo: 'expo', 'react-native': 'reactNative', '@capacitor/core': 'capacitor', '@nativescript/core': 'nativescript' };
const WEB_SHELL = (deps) => Object.keys(deps).some((name) => name === '@capacitor/core' || name.startsWith('@ionic/') || /^cordova-(?:ios|android)$/.test(name));
const WEB_ONLY = ['next', 'react-dom', 'vue', 'svelte', '@angular/core', 'astro', 'gatsby', '@remix-run/react', 'solid-js', 'preact'];

/** What a script file belongs to: 'native' (React Native), 'web' (a page in a shell), or null: a website next to the app. */
function kindOf(app, f) {
  const dir = path.posix.dirname(f.rel);
  app.kinds ??= new Map();
  if (!app.kinds.has(dir)) {
    let kind, page = false;
    for (const { deps } of app.nearest(f.rel)) {
      if (deps['react-native'] || deps.expo) kind = page ? null : 'native';
      else if (WEB_SHELL(deps)) kind = 'web';
      else { page ||= WEB_ONLY.some((name) => deps[name]); continue; }
      break;
    }
    app.kinds.set(dir, kind === undefined && !page ? 'ask' : kind ?? null);
  }
  const kind = app.kinds.get(dir);
  return kind === 'ask' ? (/['"](?:react-native|expo-router|expo)['"]/.test(f.text) ? 'native' : null) : kind;
}

/** app.json, app.config.json, app.config.js and app.config.ts of Expo. */
function readExpoConfig(f, app) {
  const text = f.text;
  const grab = (key) => { const m = new RegExp(`["']?\\b${key}["']?\\s*:\\s*(?:["']([^"'\\n]*)["']|(true|false|\\d+))`).exec(text); return m ? { value: m[1] ?? m[2], index: m.index } : null; };
  const config = (app.expoConfig ??= { files: [], keys: new Set() });
  config.files.push(f);
  for (const key of ['userInterfaceStyle', 'orientation', 'predictiveBackGestureEnabled', 'monochromeImage', 'adaptiveIcon']) if (new RegExp(`\\b${key}\\b`).test(text)) config.keys.add(key);
  const orientation = grab('orientation');
  if (orientation) {
    app.setting('orientation', 'Orientation', orientation.value, f, orientation.index);
    if (/portrait|landscape/.test(orientation.value)) app.signal(f, orientation.index, 'portrait-lock');
  }
  const style = grab('userInterfaceStyle');
  if (style) {
    app.setting('look', 'Look', style.value === 'automatic' ? 'light and dark' : `${style.value} only`, f, style.index);
    if (style.value !== 'automatic') app.signal(f, style.index, 'one-look');
  }
  const back = grab('predictiveBackGestureEnabled');
  if (back) { app.setting('back', 'Back preview (Android)', back.value === 'true' ? 'on' : 'off', f, back.index); if (back.value === 'false') app.signal(f, back.index, 'back-preview-off'); }
  const old = grab('UIDesignRequiresCompatibility');
  if (old) { app.setting('old-look', 'UIDesignRequiresCompatibility', old.value, f, old.index); if (old.value === 'true') app.signal(f, old.index, 'old-look-key'); }
  for (const [key, label] of [['targetSdkVersion', 'targetSdk'], ['minSdkVersion', 'minSdk'], ['deploymentTarget', 'iOS deployment target']]) {
    const found = grab(key);
    if (!found) continue;
    app.setting(label, label, found.value, f, found.index);
    if (label === 'targetSdk' && Number(found.value) < 36) app.signal(f, found.index, 'old-target');
  }
  const splash = /["']expo-splash-screen["']|["']?\bsplash["']?\s*:\s*\{/.exec(text);
  if (splash) app.hit(f, splash.index, 'splash', 'system', { name: 'expo-splash-screen' });
  const only = /["']?\bplatforms["']?\s*:\s*\[([^\]]*)\]/.exec(text)?.[1];
  if (only) config.platforms = (/ios/.test(only) ? IOS : 0) | (/android/.test(only) ? ANDROID_ONLY : 0);
}

/** capacitor.config.json or .ts: a shell that only loads a website. */
function readCapacitorConfig(f, app) {
  const m = /["']?\burl["']?\s*:\s*["']https:\/\/(?!localhost|\d+\.)/.exec(f.text);
  if (m) app.signal(f, m.index, 'site-in-a-shell');
  if (/insetsHandling["']?\s*:\s*["']css["']/.test(f.text)) app.words.add('insetsHandling');
}

const look = (config) => config.files.some((f) => /\buserInterfaceStyle["']?\s*:\s*["'](?:automatic|dark)["']/.test(f.text));
/** What is missing in the Expo settings counts only if Expo makes the native folders from them. */
function finishExpo(app, files) {
  const config = app.expoConfig;
  if (!config || !app.kits.has('expo')) return;
  // app.config.ts often only wraps app.json: what is missing is shown in the file that holds the settings
  const holds = (key) => config.files.find(({ text }) => key.test(text)), f = config.files.find(({ name }) => name.endsWith('.json')) ?? config.files[0];
  const dir = f.rel.includes('/') ? `${path.posix.dirname(f.rel)}/` : '';
  const place = (one, key) => [one, Math.max(0, one.text.search(key))], top = place(f, /["']?expo["']?\s*:|\bname["']?\s*:/)[1];
  const native = (name) => files.some((one) => one.rel.startsWith(`${dir}${name}/`));
  if (!native('ios') && !config.keys.has('userInterfaceStyle')) {
    app.setting('look', 'Look', 'light only (nothing set)', f, top);
    app.signal(f, top, 'one-look', 'userInterfaceStyle is missing: Expo makes the app light only');
  }
  if (look(config) && !app.dependencies(f.rel).has('expo-system-ui') && !native('android')) app.signal(...place(holds(/\buserInterfaceStyle\b/), /\buserInterfaceStyle\b/), 'look-needs-package');
  if (!native('android')) {
    if (!config.keys.has('predictiveBackGestureEnabled')) {
      const android = /\bandroid["']?\s*:/, [one, at] = holds(android) ? place(holds(android), android) : [f, top];
      app.setting('back', 'Back preview (Android)', 'off (nothing set)', one, at);
      app.signal(one, at, 'back-preview-off', 'android.predictiveBackGestureEnabled is missing: off');
    }
    if (config.keys.has('adaptiveIcon') && !config.keys.has('monochromeImage')) app.signal(...place(holds(/\badaptiveIcon\b/), /\badaptiveIcon\b/), 'icon-one-colour');
  }
}

const ANDROID_LIBRARIES = [['material3', /androidx\.compose\.material3:material3(?::([\w.-]+))?/, /androidx\.compose\.material3["']?\s*,\s*name\s*=\s*["']material3["']/],
  ['Compose BOM', /androidx\.compose:compose-bom(?:-\w+)?(?::([\w.-]+))?/, /androidx\.compose["']?\s*,\s*name\s*=\s*["']compose-bom/],
  ['Material Components', /com\.google\.android\.material:material(?::([\w.-]+))?/, /com\.google\.android\.material["']?\s*,\s*name\s*=\s*["']material["']/]];

/** Gradle files, version catalogues, gradle.properties, Podfile, pubspec.yaml, project.pbxproj. */
function readPlain(f, app) {
  const { source, name } = f;
  if (/\.gradle(?:\.kts)?$/.test(name)) return readGradle(f, app);
  if (name.endsWith('.toml')) {
    const value = (key) => new RegExp(`^\\s*${key}\\s*=\\s*["']([^"']+)["']`, 'm').exec(source)?.[1];
    for (const [label, short, long] of ANDROID_LIBRARIES) {
      for (const m of source.matchAll(/^[ \t]*[\w.-]+\s*=\s*(?:\{.*\}|["'][^"']*["']).*$/gm)) {
        const hit = short.exec(m[0]);
        if (!hit && !long.test(m[0])) continue;
        const version = hit?.[1] ?? /\bversion\s*=\s*["']([^"']+)["']/.exec(m[0])?.[1] ?? value(/\bversion\.ref\s*=\s*["']([^"']+)["']/.exec(m[0])?.[1] ?? '\\b\\B');
        app.setting(label, label, version ?? 'version from the BOM', f, m.index);
      }
    }
    for (const m of source.matchAll(/^\s*(\w*(?:[tT]arget|[mM]in)-?(?:[sS]dk)\w*)\s*=\s*["']?(\d+)["']?/gm)) {
      const label = /target/i.test(m[1]) ? 'targetSdk' : 'minSdk';
      app.setting(label, label, m[2], f, m.index + m[0].search(/\S/));
      if (label === 'targetSdk' && Number(m[2]) < 36) app.signal(f, m.index + m[0].search(/\S/), 'old-target');
    }
    const multi = source.search(/org\.jetbrains\.compose\b(?!\.)/);
    if (multi >= 0) app.kit('multiplatform', f, multi);
    return undefined;
  }
  if (name === 'gradle.properties') {
    const m = /^\s*edgeToEdgeEnabled\s*=\s*(\w+)/m.exec(source);
    if (m) app.setting('edge', 'Edge to edge', m[1] === 'true' ? 'on' : 'off', f, m.index + m[0].search(/\S/));
  } else if (name === 'Podfile') {
    const m = /^\s*platform\s+:ios\s*,\s*(?:podfile_properties\[[^\]]*\]\s*\|\|\s*)?['"]([\d.]+)['"]/m.exec(source);
    if (m) app.setting('iOS deployment target', 'iOS deployment target', m[1], f, m.index + m[0].search(/\S/));
  } else if (name === 'pubspec.yaml') readPubspec(f, app);
  else if (name === 'project.pbxproj' || name.endsWith('.xcconfig')) readXcode(f, app);
  return undefined;
}

function readGradle(f, app) {
  const { text } = f;
  for (const [label, short] of ANDROID_LIBRARIES) { const m = short.exec(text); if (m) app.setting(label, label, m[1] ?? 'version from the BOM', f, m.index); }
  for (const m of text.matchAll(/\b(targetSdk|minSdk)(?:Version)?\s*(?:=\s*|\(\s*|\s)(\d+)\b/g)) {
    app.setting(m[1], m[1], m[2], f, m.index);
    if (m[1] === 'targetSdk' && Number(m[2]) < 36) app.signal(f, m.index, 'old-target');
  }
  const multi = text.search(/org\.jetbrains\.compose\b(?!\.)|\bcompose\.(?:material3|foundation|ui)\b(?=\s*\))/);
  if (multi >= 0) app.kit('multiplatform', f, multi);
  else if (/\bcom\.android\.application\b/.test(text)) app.kit('gradle', f, text.search(/\bcom\.android\.application\b/));
}

function readPubspec(f, app) {
  const { source } = f, at = source.search(/^\s*sdk:\s*flutter\b/m);
  if (at < 0) return;
  const wanted = /^environment:[\s\S]*?\bflutter:\s*['"]?([^'"\n]+)['"]?/m.exec(source)?.[1];
  app.kit('flutter', f, at + source.slice(at).search(/\S/), { version: wanted ?? null });
  for (const pack of ['cupertino_ui', 'material_ui', 'cupertino_native_better', 'cupertino_native', 'adaptive_platform_ui', 'liquid_glass_renderer', 'liquid_glass_widgets', 'oc_liquid_glass']) {
    const m = new RegExp(`^\\s+${pack}:\\s*(\\S+)?`, 'm').exec(source);
    if (m) app.setting(`version:${pack}`, pack, m[1] ?? 'any', f, m.index + m[0].search(/\S/));
  }
  const splash = source.search(/^\s*flutter_native_splash:/m);
  if (splash >= 0) app.hit(f, splash + source.slice(splash).search(/\S/), 'splash', 'system', { name: 'flutter_native_splash' });
}

const PORTRAIT_ONLY = (list) => /Portrait/.test(list) && !/Landscape/.test(list);
function readXcode(f, app) {
  const { source } = f;
  const once = (pattern, then) => { const m = pattern.exec(source); if (m) then(m); };
  const targets = [...source.matchAll(/\bIPHONEOS_DEPLOYMENT_TARGET\s*=\s*([\d.]+)/g)].map((m) => [m[1], m.index]);
  if (/\.pbxproj$/.test(f.name)) app.kit('xcode', f);
  if (targets.length) { const [value, index] = targets.sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]))[0]; app.setting('iOS deployment target', 'iOS deployment target', value, f, index); }
  once(/\bINFOPLIST_KEY_UIDesignRequiresCompatibility\s*=\s*YES/, (m) => { app.setting('old-look', 'UIDesignRequiresCompatibility', 'true', f, m.index); app.signal(f, m.index, 'old-look-key'); });
  once(/\bINFOPLIST_KEY_UISupportedInterfaceOrientations(?:_iPhone)?\s*=\s*("[^"]*"|\w+)/, (m) => {
    app.setting('orientation-ios', 'Orientation (iPhone)', PORTRAIT_ONLY(m[1]) ? 'portrait only' : 'free', f, m.index);
    if (PORTRAIT_ONLY(m[1])) app.signal(f, m.index, 'portrait-lock');
  });
  once(/\bINFOPLIST_KEY_UIUserInterfaceStyle\s*=\s*(Light|Dark)/, (m) => { app.setting('look', 'Look', `${m[1].toLowerCase()} only`, f, m.index); app.signal(f, m.index, 'one-look'); });
  once(/\bINFOPLIST_KEY_UILaunchScreen_Generation\s*=\s*YES/, (m) => app.hit(f, m.index, 'splash', 'system', { name: 'UILaunchScreen', systems: IOS }));
}

function readPlist(f, app) {
  if (!/Info(?:[-.]\w+)*\.plist$/.test(f.name)) return;
  const { code } = f;
  const once = (pattern, then) => { const m = pattern.exec(code); if (m) then(m); };
  once(/<key>UIDesignRequiresCompatibility<\/key>\s*<(true|false)\s*\/>/, (m) => {
    app.setting('old-look', 'UIDesignRequiresCompatibility', m[1], f, m.index);
    if (m[1] === 'true') app.signal(f, m.index, 'old-look-key');
  });
  once(/<key>UISupportedInterfaceOrientations<\/key>\s*<array>([\s\S]*?)<\/array>/, (m) => {
    app.setting('orientation-ios', 'Orientation (iPhone)', PORTRAIT_ONLY(m[1]) ? 'portrait only' : 'free', f, m.index);
    if (PORTRAIT_ONLY(m[1])) app.signal(f, m.index, 'portrait-lock');
  });
  once(/<key>UIUserInterfaceStyle<\/key>\s*<string>(Light|Dark)<\/string>/, (m) => { app.setting('look', 'Look', `${m[1].toLowerCase()} only`, f, m.index); app.signal(f, m.index, 'one-look'); });
  once(/<key>UILaunch(?:Screen|Screens|StoryboardName)<\/key>/, (m) => app.hit(f, m.index, 'splash', 'system', { name: 'launch screen' }));
}

/** Colour sets of an asset catalogue: light, dark, and both again for Increase Contrast. */
function readColourSet(f, app) {
  let colours;
  try { ({ colors: colours = [] } = JSON.parse(f.source)); } catch { return; }
  const filled = colours.filter((one) => one.color && [undefined, 'universal', 'iphone'].includes(one.idiom));
  if (!filled.length) return;
  const value = (one, kind) => one.appearances?.find((a) => a.appearance === kind)?.value;
  const sets = (app.colourSets ??= { all: 0, dark: 0, contrast: 0, first: null });
  sets.all++;
  const noDark = !filled.some((one) => value(one, 'luminosity') === 'dark'), noContrast = !filled.some((one) => value(one, 'contrast') === 'high');
  // a colour of the system, taken over by name, has its versions already
  if (filled.every((one) => one.color.platform)) return;
  if (noDark) sets.dark++;
  if (noContrast) sets.contrast++;
  if (noDark || noContrast) sets.first ??= f;
}

// ---- the whole project: read every file, then settle what only the whole can say

const READERS = { swift: readSwift, objc: readUikit, xib: readStoryboard, kotlin: readKotlin, java: readKotlin, xml: readXml, dart: readDart, csharp: readCsharp, xaml: readXaml, web: readWeb, css: readCss,
  plist: readPlist, plain: readPlain, gradle: readPlain, js: readJs, ts: readJs };
const SETTINGS_FILE = /^(?:package\.json|app\.json|app\.config\.\w+|capacitor\.config\.\w+|pubspec\.yaml|gradle\.properties|Podfile)$|\.(?:gradle|gradle\.kts|toml|csproj|pbxproj|xcconfig)$/;
/** Words that take a signal back, wherever in the project they stand. */
const WATCH = ['accessibilityReduceTransparency', 'isReduceTransparencyEnabled', 'allowsBackForwardNavigationGestures', 'android_ripple', 'TouchableNativeFeedback', 'PlatformPressable',
  'TabView', 'UITabBarController', 'UITabBar', 'NavigationStack', 'UINavigationController'];

function readProject(root) {
  const { files, left } = walk(root), app = new Findings(root);
  const settings = files.filter(({ name }) => SETTINGS_FILE.test(name)), rest = files.filter(({ name }) => !SETTINGS_FILE.test(name));
  // package.json first: the rules ask it for versions
  settings.sort((a, b) => Number(b.name === 'package.json') - Number(a.name === 'package.json'));
  let read = 0;
  const readAll = (entries) => {
    for (const entry of entries) {
      let f;
      try { f = readSource(entry); } catch { left.closed.push(entry.rel); continue; }
      if (!f) { left.made++; continue; }
      f.words = entry.lang === 'plain' || entry.lang === 'json' ? new Set() : new Set(f.code.match(/[A-Za-z_$][\w$]*/g));
      f.systems = entry.systems ?? systemsOfFile(f.rel, f.lang);
      if (readOne(f, app)) read++;
    }
  };
  readAll(settings);
  app.shell = ['expo', 'reactNative', 'flutter', 'capacitor', 'cordova', 'ionic', 'nativescript'].some((kit) => app.kits.has(kit));
  readAll(rest);
  settle(app, files, left);
  return { app, files, left, read };
}

function readOne(f, app) {
  const { name, lang, rel } = f;
  if (name === 'package.json') readPackageJson(f, app);
  else if (/^app(?:\.config)?\.(?:json|[cm]?[jt]s)$/.test(name)) {
    if (/\bexpo\b/i.test(f.text) || app.dependencies(rel).has('expo')) readExpoConfig(f, app);
    else if (name.startsWith('app.json')) return false;
  } else if (name.startsWith('capacitor.config.')) readCapacitorConfig(f, app);
  else if (name === 'Podfile.properties.json') {
    const m = /"ios\.deploymentTarget"\s*:\s*"([\d.]+)"/.exec(f.source);
    if (m) app.setting('iOS deployment target', 'iOS deployment target', m[1], f, m.index);
  } else if (name === 'Contents.json') readColourSet(f, app);
  else if (name.endsWith('.csproj')) readCsproj(f, app);
  else if (READERS[lang]) {
    if (['js', 'ts', 'web', 'css'].includes(lang)) {
      f.kind = kindOf(app, f);
      if (!f.kind || (f.kind === 'native' && (lang === 'web' || lang === 'css'))) return false;
    }
    for (const word of WATCH) if (f.words.has(word) && !(word.startsWith('allows') && /\ballowsBackForwardNavigationGestures\s*[=:]\s*\{?\s*(?:false|NO)\b/.test(f.code))) app.words.add(word);
    const start = app.hits.length;
    READERS[lang](f, app);
    if (DRAWS[lang]) readOwn(f, app, start);
    readFields(f, app);
  } else return false;
  return true;
}

/** What text fields say about themselves: which keyboard, what they hold (for autofill), and whether the input is hidden. `name:` counts in an object or a call, not in a type. */
const FIELD_WORDS = {
  keyboard: [/\.keyboardType\s*\(|\b(?:keyboardType|inputMode)\s*=|\bandroid:inputType="|\bKeyboard="/g,
    /\bkeyboardType\s*:(?!\s*(?:string\b|KeyboardTypeOptions|\w*Props\b))(?<=[{,(]\s*keyboardType\s*:)/g],
  autofill: [/\.textContentType\s*\(|\b(?:textContentType|autoComplete|autofillHints)\s*=(?!\s*["']off["'])/g,
    /\bautofillHints\s*:(?<=[{,(]\s*autofillHints\s*:)|\bcontentType\s*=\s*ContentType\./g],
  secure: [/\bSecureField\s*\(|\bisSecureTextEntry\s*=\s*true|\bsecureTextEntry\b(?!\s*[?:]|=\{false\})|\bobscureText\s*:\s*true/g,
    /SecureTextField\s*\(|\bPasswordVisualTransformation\s*\(|\binputType="[^"]*[pP]assword|\bIsPassword="[tT]rue"/g],
};
function readFields(f, app) {
  // own field components pass these words on, so they count in every file
  if (!/[kK]eyboard|autofill|autoComplete|[cC]ontentType|[sS]ecure|[pP]assword|obscureText|input(?:Mode|Type)/.test(f.text)) return;
  for (const [id, patterns] of Object.entries(FIELD_WORDS)) {
    for (const m of patterns.flatMap((pattern) => [...each(f, pattern, 'text')])) {
      for (const key of Object.keys(SYSTEMS)) if (systemsAt(f, m.index) & SIDE[key]) ((app.fields ??= {})[key] ??= { keyboard: 0, autofill: 0, secure: 0 })[id]++;
    }
  }
}

// ---- own components: what a <Header>, a <BottomSheet> or an AppSwitch of the project is made of

const words = (list) => new RegExp(`\\b(?:${list.replace(/ /g, '|')})\\b`);
const DRAWN_JS = new RegExp('<(?:[\\w.]*\\.)?(?:View|Pressable|Touchable\\w*|Text|ScrollView|FlatList|SafeAreaView|LinearGradient|MotiView|Box|HStack|VStack|XStack|YStack|Image|Path|Svg|Canvas)\\b'
  + '|\\bstyled[.(]|\\bcreateElement\\s*\\(');
const DRAWN_HTML = /<(?:div|span|button|nav|header|footer|ul|li|section|aside|dialog|input|svg|a|p|h[1-6]|img|label)\b|\bstyled[.(]/;
const DRAWS = {
  js: DRAWN_JS, ts: DRAWN_JS,
  swift: words('HStack VStack ZStack LazyHStack LazyVStack LazyVGrid Grid ForEach Text Image Label Button Rectangle RoundedRectangle Capsule Circle GeometryReader Canvas '
    + 'UIView UILabel UIStackView UIButton UIImageView CALayer draw'),
  kotlin: words('Row Column Box BoxWithConstraints Surface Card Canvas Text Icon IconButton Button Layout LazyRow AnimatedVisibility LinearLayout FrameLayout onDraw inflate'),
  java: words('LinearLayout FrameLayout RelativeLayout ConstraintLayout TextView ImageView onDraw inflate addView'),
  dart: words('Row Column Stack Container DecoratedBox Padding SizedBox Positioned GestureDetector InkWell Material CustomPaint Text Icon ClipRRect SafeArea AnimatedContainer'),
};
/** Parts that settle a role when they are found inside the component. A question asked inside a sheet does not make the sheet the system's. */
const SETTLES = Object.fromEntries(Object.entries({ picker: 'picker menu choice segmented', menu: 'menu choice sheet cover alert picker', sheet: 'sheet cover choice', cover: 'cover sheet alert',
  alert: 'alert ask cover sheet choice',
  choice: 'choice sheet cover menu alert ask' }).map(([role, parts]) => [role, new Set(parts.split(' '))]));
const settles = (role) => (SETTLES[role] ??= new Set([role]));
const ASKS_ONLY = /^(?:react-native: Alert|alert|Alert|UIAlertController)$/;
const CONSTANT = /^[A-Z][A-Z\d_]+$/;
const NATIVE_VIEW = /\b(?:requireNative\w+|codegenNativeComponent|requireOptionalNative\w+)\s*(?:<[^()]*>)?\(/;

/** True if a part with this name is made here, and the name is none of Apple's and Google's own. */
function isMade(f, body, at, name) {
  const after = body.slice(at + name.length, at + name.length + 60), before = body.slice(Math.max(0, at - 12), at);
  if (f.lang === 'dart') return /^(?:\.\w+)?\s*\(/.test(after);
  if (f.lang === 'swift') {
    return !/^(?:UI|NS|WK|CN|MF|SF|SK|QL|PK|EK|MK|AV|PH)[A-Z]/.test(name) && /^\s*(?:<[^<>]*>)?\s*[({]/.test(after)
      && !(/\b(?:as[?!]?|is|some|any)\s+$|->\s*$/.test(before) || (/:\s*$/.test(before) && !/^[^{]*\(/.test(after)));
  }
  return Boolean(f.imported?.has(name)) && /^\s*[({]/.test(after);
}

function readOwn(f, app, start) {
  const role = (name) => roleOf(name, f.lang), body = f.body ?? f.code;
  for (const m of body.matchAll(/\bexport\s*\{([^}]*)\}/g)) for (const [, from, to] of m[1].matchAll(/(\w+)\s+as\s+(\w+)/g)) if (from !== 'default' && role(to)) app.aliases.push([to, from]);
  const names = [...f.words].filter((word) => role(word)), hits = app.hits.slice(start), ranges = new Map();
  const isJs = f.lang === 'js' || f.lang === 'ts', renamed = f.renamed ?? new Map();
  // `import AppBar from './Header'`, and Header.tsx exports a MyHeader
  const byFile = isJs && /\bexport\s+default\s+(?:async\s+)?(?:function\s*\*?\s*|class\s+)?(?:[\w$.]+\s*(?:<[^()]*>)?\(\s*)*([A-Z][\w$]*)/.exec(body)?.[1];
  if (byFile && byFile !== nameOfFile(f.rel)) app.aliases.push([nameOfFile(f.rel), byFile]);
  for (const { name, from, to, page } of componentsOf(f)) {
    if (CONSTANT.test(name)) continue;
    ranges.set(name, [...(ranges.get(name) ?? []), [from, to]]);
    const inside = body.slice(from, to), found = new Set(), own = role(name);
    for (const hit of hits) if (hit.index >= from && hit.index < to) { found.add(hit.part === 'alert' && ASKS_ONLY.test(hit.name) ? 'ask' : hit.part); if (own) hit.inside = name; }
    app.components.push({
      name, role: own, found, lang: f.lang, systems: f.systems, web: f.kind === 'web', native: isJs && NATIVE_VIEW.test(inside),
      // present(FilterSheet()) shows a card of the system, unless the controller brings its own way
      draws: (f.kind === 'web' ? DRAWN_HTML : DRAWS[f.lang]).test(inside)
        && !(page && LAYERS.has(own) && !has(f, 'transitioningDelegate', 'UIPresentationController', 'overFullScreen', 'overCurrentContext', 'custom')),
      // `>` stands before the name of a component that comes from another file under a new name
      inner: [...new Set(inside.match(/(?<![\w$.])[A-Z][\w$]*/g))].filter((other) => other !== name && !CONSTANT.test(other)).map((other) => (renamed.has(other) ? `>${renamed.get(other)}` : other)),
      route: app.settings.some((one) => one.id === 'version:expo-router') && /(?:^|\/)app\//.test(f.rel),
      ...(own ? app.place(f, from + Math.max(0, inside.search(new RegExp(`\\b${name.replace(/\$/g, '\\$')}\\b`)))) : { file: f.rel }),
    });
  }
  if (!names.length) return;
  const known = names.join('|').replace(/\$/g, '\\$'), makes = 'struct|class|enum|actor|protocol|interface|object|typealias|typedef|mixin|fun';
  for (const m of body.matchAll(new RegExp(`\\b(?:${makes})\\s+(?:<[^>]*>\\s*)?(?:\\w+\\.)?(${known})\\b`, 'g'))) app.declared.add(m[1]);
  // the inside of every sheet, dialog and menu that is known by its name
  const layers = hits.filter((hit) => LAYERS.has(hit.part) && hit.index !== undefined).map(({ index }) => {
    const tag = f.elements.filter((el) => index >= el.at && index < el.tagEnd).at(-1);
    return tag ? [tag.tagEnd, tag.end] : [index, wholeCall(f.code, index + Number(f.code[index] === '.'))];
  });
  for (const m of body.matchAll(/(?<![\w$.@])[A-Z][\w$]*/g)) {
    if (!role(m[0]) || f.foreign?.has(m[0]) || ranges.get(m[0])?.some(([from, to]) => m.index >= from && m.index < to)) continue;
    if (/\b(?:typeof|interface|type|function|class|struct|extension|fun|func|import|const|let|var|val|enum|default)\s+$|<\/$/.test(body.slice(Math.max(0, m.index - 24), m.index))) continue;
    // component={FilterModal} is a screen: the navigator shows it
    const screen = /\bcomponent\s*=\s*\{\s*$|\b(?:component|screen)\s*:\s*$/.test(body.slice(Math.max(0, m.index - 24), m.index));
    app.use(m[0], screen || layers.some(([from, to]) => m.index > from && m.index < to));
    if (isMade(f, body, m.index, m[0]) && !hits.some((hit) => hit.index === m.index)) app.strange(f, m.index, m[0], role(m[0]));
  }
  // DesignSystem.Header(), <UI.Header>
  for (const [, space, name] of body.matchAll(/(?<![\w$.@])([A-Za-z]\w*)\.([A-Z][\w$]*)/g)) if (role(name) && (/^[A-Z]/.test(space) || renamed.get(space) === '*')) app.use(name);
}

function settleOwn(app) {
  for (const [shown, real] of app.aliases) if (app.uses.has(shown)) app.use(real);
  const byName = new Map(), add = (name, one) => { if (!byName.has(name)) byName.set(name, []); byName.get(name).push(one); };
  for (const one of app.components) add(one.name, one);
  for (const [shown, real] of app.aliases) for (const one of byName.get(real) ?? []) if (!byName.get(shown)?.includes(one)) add(shown, one);
  /** What a component is made of, looked for in the own components it uses, too: a known part, a view of a native module, or drawn. */
  const made = (one, settled, depth = 0, seen = new Set([one])) => {
    if ([...one.found].some((part) => settled.has(part))) return 'known';
    let answer = one.draws ? 'drawn' : one.native ? 'native' : null;
    if (depth > 4 || seen.size > 200) return answer;
    for (const name of one.inner) {
      const all = byName.get(name.replace('>', '')) ?? [], near = name.startsWith('>') ? all.filter((c) => c.file !== one.file) : all.filter((c) => c.file === one.file);
      for (const c of near.length ? near : all) {
        // a component that draws itself is only a wrapper if a part of the same kind stands in it
        if (seen.has(c) || !(settled.has(c.role) || (!c.role && !one.draws))) continue;
        seen.add(c);
        const inner = made(c, settled, depth + 1, seen);
        // the inner one is reported at its own place
        if (inner === 'known' || (inner && c.role)) return 'known';
        answer ??= inner;
      }
    }
    return answer;
  };
  for (const one of app.strangers) if (!app.declared.has(one.name)) app.hits.push(one);
  const unused = new Set(app.components.filter((one) => !one.route && !app.uses.has(one.name)).map((one) => one.name));
  for (const hit of app.hits) if (hit.inside && unused.has(hit.inside)) hit.unused = true;
  for (const one of app.components) {
    if (!one.role || (LAYERS.has(one.role) && app.uses.get(one.name) && app.contents.get(one.name) === app.uses.get(one.name))) continue;
    const answer = made(one, settles(one.role)), { file, line, source, index, when } = one;
    if (!answer || answer === 'known') continue;
    app.hits.push({ part: one.role, kind: answer === 'drawn' ? 'drawn' : 'unclear', systems: one.systems, name: `own ${one.name}`, says: answer === 'drawn' ? null : FROM_NATIVE, file, line, source, index,
      when, ...(unused.has(one.name) && { unused: true, inside: one.name }) });
  }
}
const FROM_NATIVE = {
  ios: 'A view of a native module: its Swift or Objective-C file decides what it is.', android: 'A view of a native module: its Kotlin or Java file decides what it is.',
};

// ---- navigators of React Native: is a header ever seen, and who draws it?

/** The routes below a layout file of Expo Router, by the names its Stack.Screen elements use. */
function routesOf(files, layout) {
  const dir = path.posix.dirname(layout), names = new Set(), layouts = new Set(files.filter(({ rel }) => /(?:^|\/)_layout(?:\.\w+)?\.[jt]sx?$/.test(rel)).map(({ rel }) => path.posix.dirname(rel)));
  for (const { rel } of files) {
    if (!rel.startsWith(`${dir}/`) || !/\.[jt]sx?$/.test(rel) || /(?:^|\/)_layout\b|\+(?:api|html|native-intent|middleware)\b/.test(rel)) continue;
    const parts = rel.slice(dir.length + 1).replace(/(?:\.(?:ios|android|native))?\.[jt]sx?$/, '').split('/');
    const stop = parts.findIndex((_, i) => i < parts.length - 1 && layouts.has([dir, ...parts.slice(0, i + 1)].join('/')));
    names.add((stop < 0 ? parts : parts.slice(0, stop + 1)).join('/'));
  }
  return names;
}

function settleHeaders(app, files) {
  const before = app.hits;
  app.hits = [];
  for (const nav of app.stacks) {
    const { f, at, type, native, bare, hidden, screens, lone, make } = nav;
    const say = (part, kind, options = {}) => app.hit(f, at, part, kind, { name: nav.local, ...options });
    if (type === 'tabs' && !lone) {
      const says = native === null ? unclearVersion : null;
      if (make || !native) say('tabs', native === null ? 'unclear' : native ? 'system' : 'drawn', { says });
    }
    if (native === null) continue;
    if (type === 'stack' && !lone) say('back', native ? 'system' : 'drawn');
    // system tabs have no header of their own
    if (type === 'tabs' && (native || bare)) continue;
    // a page that only sets its title says nothing about its header: the layout above decides
    const open = screens.filter((screen) => (lone ? screen.shown === true : screen.shown ?? !hidden));
    let visible = open.length > 0;
    if (!lone && !hidden && !visible) {
      // Expo Router: pages that are not listed take the default of the stack
      const listed = screens.length, routes = make ? null : routesOf(files, f.rel);
      visible = !listed || (routes ? [...routes].some((route) => !nav.names?.has(route)) : false);
    }
    if (visible) app.hit(f, open[0]?.at ?? at, 'header', native ? 'system' : 'drawn', { name: nav.local, says: native ? STACK_SAYS : JS_HEADER_SAYS });
    else if (!lone || screens.some((screen) => screen.shown === false)) app.hidden.push({ part: 'header', systems: systemsAt(f, at), native, ...app.place(f, at) });
  }
  // the navigator is the best place to look at, so it comes first
  app.hits = app.hits.concat(before);
}
const unclearVersion = {
  ios: 'React Navigation 7 draws this bar itself, version 8 uses the system\'s: the version is not in package.json.',
  android: 'React Navigation 7 draws this bar itself, version 8 uses the one of Material: the version is not in package.json.',
};

// ---- signals that only the whole project can settle

function settle(app, files, left) {
  settleHeaders(app, files);
  settleOwn(app);
  app.hits = app.hits.filter((hit) => !hit.scope || !app.own.has(hit.scope));
  finishExpo(app, files);
  const { words, kits } = app, cross = ['expo', 'reactNative', 'flutter', 'capacitor', 'cordova', 'ionic', 'maui'].some((kit) => kits.has(kit));
  const value = (id) => app.settings.find((one) => one.id === id)?.value ?? '', drawnTabs = app.hits.some((hit) => hit.part === 'tabs' && hit.kind === 'drawn' && !hit.unused);
  const count = (...parts) => app.hits.filter((hit) => parts.includes(hit.part) && !hit.unused).length;
  const keep = (id, yes) => { if (yes && app.pending.has(id)) app.signals.set(id, [...(app.signals.get(id) ?? []), ...app.pending.get(id)]); };
  const asksForSolid = words.has('accessibilityReduceTransparency') || words.has('isReduceTransparencyEnabled') || words.has('reduced-transparency');
  const nativeStack = app.stacks.some((one) => one.type === 'stack' && one.native);
  keep('bar-background', nativeStack);
  keep('header-own-view', nativeStack);
  keep('see-through', !asksForSolid);
  keep('rtl-off', !words.has('rtl-on'));
  keep('glass-old-systems', true);
  keep('glass-no-container', (app.pending.get('glass-no-container')?.length ?? 0) > 1 && !app.hits.some((hit) => /GlassContainer/.test(hit.name)));
  keep('webview-no-swipe-back', !words.has('allowsBackForwardNavigationGestures'));
  keep('contrast-versions', !words.has('contrast'));
  keep('two-back-presses', /^1\.5\.0$/.test(value('material3')));
  keep('centred-title', !app.hits.some((hit) => hit.part === 'header' && hit.kind === 'system' && hit.name !== 'CenterAlignedTopAppBar' && hit.systems & ANDROID_ONLY));
  keep('fade-only', !['android_ripple', 'TouchableNativeFeedback', 'PlatformPressable'].some((word) => words.has(word)));
  // the base theme of React Native, Expo, Flutter and Capacitor is not the team's choice, and Compose does not read it
  keep('material2-theme', !cross && kits.has('views') && !(kits.has('compose') && kits.get('compose').files > kits.get('views').files));
  keep('empty-shell', kits.get('maui')?.major < 9);
  keep('web-safe-area', !words.has('insetsHandling'));
  // Apple's licence allows its font on its own systems only
  for (const rel of left.fonts) {
    if (!/(?:^|\/)(?:ios|apple)\//.test(rel)) {
      app.signals.set('sf-on-android', [...(app.signals.get('sf-on-android') ?? []), { file: rel, line: 1, snippet: path.posix.basename(rel), when: '', systems: ANDROID_ONLY }]);
    }
  }
  settleShells(app, files, count);
  // an own bar with the system's switched off: the TabView only changes the pages
  const noBar = app.hidden.find((one) => one.part === 'tabs');
  if (noBar && drawnTabs) app.hits = app.hits.filter((hit) => !(hit.part === 'tabs' && hit.name === 'TabView'));
  settleColourSets(app);
}

function settleShells(app, files, count) {
  const { kits, words } = app, shell = kits.get('capacitor') ?? kits.get('cordova') ?? kits.get('ionic');
  const add = (id, place, snippet) => app.signals.set(id, [...(app.signals.get(id) ?? []), { ...place, ...(snippet && { snippet }), systems: SIDE[SIGNALS[id][1]] ?? BOTH }]);
  if (shell && !words.has('-apple-system-body') && files.some(({ lang }) => lang === 'css' || lang === 'web' || lang === 'js')) {
    add('web-fixed-text', shell, 'font: -apple-system-… stands nowhere in the styles');
  }
  // nothing but a web view: no bar, no list, no field of the app itself
  const view = kits.get('webview');
  if (!shell && view && !kits.has('flutter') && count('tabs', 'header', 'list', 'field', 'sheet', 'menu', 'toolbar', 'switch', 'picker') === 0) add('site-in-a-shell', view);
  if (kits.has('multiplatform')) {
    const door = app.doors?.length === 1 ? app.doors[0] : null;
    if (door && !['TabView', 'UITabBarController', 'UITabBar', 'NavigationStack', 'UINavigationController'].some((word) => words.has(word))) add('drawn-shell', door);
  }
}

function settleColourSets(app) {
  const { colourSets: sets } = app;
  if (!sets?.first) return;
  const text = `${sets.all} colour sets: ${sets.dark} without a dark value, ${sets.contrast} without values for Increase Contrast`;
  app.signal(sets.first, 0, 'colour-versions', text);
}

// ---- the answer

const KITS = {
  swiftui: ['SwiftUI'], uikit: ['UIKit'], storyboard: ['Storyboards and xib files'], compose: ['Jetpack Compose'], views: ['Android Views'],
  expo: ['Expo SDK'], reactNative: ['React Native', 'a part is the system\'s only where the code asks for it'],
  flutter: ['Flutter', 'draws every control itself, on both systems'], multiplatform: ['Compose Multiplatform', 'draws its controls itself on iOS too'],
  maui: ['.NET MAUI', 'uses the controls of the system'], ionic: ['Ionic', 'draws both looks in HTML; its bar for iOS is the one from before iOS 26'],
  capacitor: ['Capacitor', 'a web page in a shell: everything on the page is drawn by the page'], cordova: ['Cordova', 'a web page in a shell: everything on the page is drawn by the page'],
  webview: ['Web view', 'what stands inside is a web page and drawn by it'], nativescript: ['NativeScript', 'uses the controls of the system'],
  xcode: ['Xcode project', 'no code in a language this script reads was found for it'], gradle: ['Android project', 'no code in a language this script reads was found for it'],
  skip: ['Skip', 'SwiftUI on iOS, the same code as Jetpack Compose on Android; only the iOS side is judged here'],
};

/** For which systems this app is made. */
function targetsOf(app, files) {
  const { kits } = app, has = (...names) => names.some((name) => kits.has(name)), some = (test) => files.some(({ rel }) => test.test(rel));
  if (app.expoConfig?.platforms) return app.expoConfig.platforms;
  if (has('expo', 'reactNative', 'flutter', 'capacitor', 'cordova', 'ionic', 'maui', 'nativescript')) {
    // only one of the two native projects lies in the folder: the app is made for that system only
    const ios = some(/(?:^|\/)(?:(?:ios|apple)\/|project\.pbxproj$|Podfile$)/), android = some(/(?:^|\/)(?:android\/|settings\.gradle(?:\.kts)?$)/);
    return has('expo', 'maui', 'nativescript') || ios === android ? BOTH : ios ? IOS : ANDROID_ONLY;
  }
  if (has('multiplatform')) return ANDROID_ONLY | (files.some(({ rel }) => /\/(?:ios\w*|apple)Main\/|(?:^|\/)iosApp\//.test(rel)) ? IOS : 0);
  return (has('swiftui', 'uikit', 'storyboard', 'xcode') ? IOS : 0) | (has('compose', 'views', 'gradle') ? ANDROID_ONLY : 0) | (has('skip') ? IOS : 0);
}

/** Up to three places, from different files and with different names first. */
function pick(hits, most = 3) {
  const chosen = [], names = new Set(), seen = new Set();
  if (hits.some((hit) => hit.weak)) hits = [...hits.filter((hit) => !hit.weak), ...hits.filter((hit) => hit.weak)];
  for (const round of [1, 2, 3]) {
    for (const hit of hits) {
      if (chosen.length === most) return chosen;
      if (chosen.includes(hit) || (round < 3 && names.has(hit.name)) || (round < 2 && seen.has(hit.file)) || chosen.some((had) => had.file === hit.file && had.line === hit.line)) continue;
      chosen.push(hit);
      names.add(hit.name);
      seen.add(hit.file);
    }
  }
  return chosen;
}

const times = (n) => (n === 0 ? 'nowhere' : n === 1 ? 'once' : `${n} times`);
const COLUMN = { ios: [0, 2], android: [1, 3] };
/** On how many different lines these finds stand. */
function linesOf(hits) {
  const files = new Map();
  for (const { file, line } of hits) if (files.has(file)) files.get(file).add(line); else files.set(file, new Set([line]));
  return [...files.values()].reduce((sum, lines) => sum + lines.size, 0);
}
/** One part on one system: verdict, places, and what follows from it. */
function judge(app, id, key, all) {
  const hits = all.filter((hit) => hit.systems & SIDE[key]), used = hits.filter((hit) => !hit.unused);
  const kinds = ['drawn', 'system', 'unclear'].filter((kind) => used.some((hit) => hit.kind === kind));
  const verdict = kinds.includes('drawn') && kinds.includes('system') ? 'both' : kinds[0] ?? 'not found';
  const evidence = [], follows = [];
  for (const kind of kinds) {
    const own = used.filter((hit) => hit.kind === kind);
    for (const one of pick(own)) evidence.push({ kind, file: one.file, line: one.line, name: one.name, snippet: snippetOf(one), ...(one.when && { when: one.when }) });
    if (kind === 'unclear' && kinds.length > 1) continue;
    const said = [...new Set(own.map((hit) => hit.says?.[key] ?? (kind === 'unclear' ? null : FOLLOWS[id][COLUMN[key][kind === 'system' ? 0 : 1]])).filter(Boolean))];
    follows.push(...said.slice(0, 2).map((text) => ({ kind, text })));
  }
  const counts = Object.fromEntries(kinds.map((kind) => [kind, linesOf(used.filter((hit) => hit.kind === kind))]));
  const off = app.hidden.filter((one) => one.part === id && one.systems & SIDE[key]);
  const notes = [];
  if (off.length) {
    const what = id === 'tabs' ? 'The system\'s tab bar' : off.some((one) => one.native !== false) ? 'The system\'s header' : 'The header of the drawn navigator';
    notes.push(`${what} is switched off at ${off.slice(0, 2).map((one) => `${one.file}:${one.line}`).join(', ')}${off.length > 2 ? ` and ${off.length - 2} more` : ''}`
      + (verdict === 'system' ? ': on that page only, or is another one drawn instead?' : '.'));
  }
  if (used.length && used.every((hit) => hit.weak)) notes.push('Only its type is named; the place where the part is made was not found.');
  if (id === 'field' && used.length) {
    const { keyboard = 0, autofill = 0, secure = 0 } = app.fields?.[key] ?? {};
    notes.push(`In the whole code a keyboard is chosen ${times(keyboard)}, the content for autofill is named ${times(autofill)}, the input is hidden ${times(secure)}.`);
  }
  const idle = pick(hits.filter((hit) => hit.unused), 2);
  if (idle.length) notes.push(`Defined but used nowhere, not counted: ${idle.map((one) => `${one.file}:${one.line} (${one.inside})`).join(', ')}.`);
  return { verdict, counts, evidence, follows, notes };
}

/** The ten steps of the test, each with the parts it is made for. The order is our own; that these things get lost when a part is drawn is not. */
const TEST = [
  ['type tabs header largeTitle toolbar sheet alert choice menu list segmented picker field search', 'Largest text size: do heads, rows and buttons grow, and does every word stay whole?'],
  ['colours glass tabs header toolbar sheet switch segmented field', 'Increase Contrast on, then Reduce Transparency on: do bars, fields and controls change?',
    'Contrast on high (Android 14+): do bars, fields and controls change?',
    'Increase Contrast on, then Reduce Transparency on (Android 14+: contrast on high): do bars, fields and controls change?'],
  ['tabs header back toolbar sheet cover alert choice menu list switch segmented picker field search icons share', 'VoiceOver: does every control say its name, role, state and value?',
    'TalkBack: does every control say its name, role, state and value?', 'VoiceOver, TalkBack: does every control say its name, role, state and value?'],
  ['tabs back toolbar menu list switch segmented picker field search icons', 'Voice Control, "Show numbers": does every control get a number?', 'Voice Access with numbers on: does every control get one?',
    'Voice Control, "Show numbers" (Android: Voice Access): does every control get a number?'],
  ['back header sheet cover alert choice menu picker search', 'Swipe back, and swipe down on sheets: does every screen, sheet and dialog close?',
    'Back button and back gesture on every screen, sheet and dialog: does Back close what lies on top?',
    'Swipe back and the Back button on every screen, sheet and dialog: does it close what lies on top?'],
  ['colours icons glass tabs header largeTitle back toolbar sheet splash', 'Dark mode, Reduce Motion, then Arabic or Hebrew: is everything readable, still and turned round?',
    'Dark theme, animations off, then Arabic or Hebrew: is everything readable, still and turned round?',
    'Dark mode, Reduce Motion, then Arabic or Hebrew: is everything readable, still and turned round?'],
  ['tabs header toolbar sheet cover alert menu list segmented', 'Resize the window (iPhone Mirroring, iPad): does the layout follow, and is nothing lost?',
    'Resize the window (split screen, open foldable): does the layout follow, and is nothing lost?',
    'Resize the window (iPhone Mirroring, iPad, open foldable): does the layout follow, and is nothing lost?'],
  ['field', 'Login: is a saved login offered above the keyboard, and can it be pasted?'],
  ['share', 'Share, pay, permission: is it the system\'s own sheet?'],
  ['field sheet cover picker', 'Leave half-way, come back from the app switcher: same place, same text?'],
];

/** Only the steps for parts that were found drawn, both or unclear. */
function deviceTest(parts, systems) {
  const open = new Set(parts.filter((part) => systems.some((key) => ['drawn', 'both', 'unclear'].includes(part[key].verdict))).map((part) => part.id));
  return TEST.map(([ids, ios, android = ios, both = ios]) => ({
    step: systems.length > 1 ? both : systems[0] === 'ios' ? ios : android, parts: ids.split(' ').filter((id) => open.has(id)).map((id) => PARTS[id]),
  })).filter((one) => one.parts.length);
}

const CANNOT_SAY = ['How a part looks: a system part can lie under an own colour, a drawn one can be excellent.', 'Whether a screen is ever reached, by whom, and what a tap does there.',
  'Parts whose names this script does not know: "not found" is no proof that there is none.'];

function resultOf(root, { app, files, left, read }, only, start) {
  const targets = targetsOf(app, files), systems = Object.keys(SYSTEMS).filter((key) => targets & SIDE[key] && (!only || only === key));
  if (!targets) {
    throw new UserError(`No app for iOS or Android found in ${root}: ${files.length} files looked at, none of them SwiftUI, UIKit, Compose, Android Views, Expo, React Native, Flutter,`
      + ' MAUI or a web view shell. Give the folder that holds package.json, pubspec.yaml, build.gradle or the Xcode project.');
  }
  if (!systems.length) throw new UserError(`This app has no part for ${SYSTEMS[only]}. Run it again without --only.`);
  const hits = new Map(Object.keys(PARTS).map((id) => [id, []]));
  for (const hit of app.hits) hits.get(hit.part).push(hit);
  const parts = Object.keys(PARTS).map((id) => ({ id, name: PARTS[id], ...Object.fromEntries(systems.map((key) => [key, judge(app, id, key, hits.get(id))])) }));
  const mask = systems.reduce((sum, key) => sum | SIDE[key], 0), order = Object.keys(SIGNALS);
  const signals = [...app.signals].map(([id, places]) => {
    const [weight, side, title, why, check, by] = SIGNALS[id];
    const own = places.filter((one) => one.systems & mask).map((one) => ({ file: one.file, line: one.line, snippet: snippetOf(one), ...(one.when && { when: one.when }) }));
    const on = places.reduce((sum, place) => sum | place.systems, 0) & (SIDE[side] ?? BOTH) & mask;
    return { id, weight, systems: Object.keys(SYSTEMS).filter((key) => on & SIDE[key]), title, count: own.length, places: own, why, check, by };
  }).filter((one) => one.count).sort((a, b) => b.weight - a.weight || order.indexOf(a.id) - order.indexOf(b.id));
  const kits = Object.keys(KITS).filter((id) => app.kits.has(id)), empty = kits.every((id) => id === 'xcode' || id === 'gradle');
  const builtWith = kits.filter((id) => empty || (id !== 'xcode' && id !== 'gradle')).map((id) => {
    const { version = null, file, line, files: count } = app.kits.get(id);
    return { id, name: KITS[id][0], version, file, line, files: count, note: KITS[id][1] ?? null };
  });
  const settings = app.settings.filter((one) => !(systems.length === 1
    && ({ ios: /Android|targetSdk|minSdk|material3|BOM|Material Components|Edge/, android: /iOS|iPhone|UIDesign/ })[systems[0]].test(one.label)));
  const unknown = [...new Set(app.hits.filter((hit) => hit.kind === 'unclear' && hit.systems & mask).map((hit) => hit.name))];
  const roots = app.packages.filter(({ f, deps }) => /"(?:expo|react-native)"\s*:/.test(/"dependencies"\s*:\s*\{[^}]*\}/.exec(f.source)?.[0] ?? '')
    && (deps.expo || deps['react-native'])).map(({ dir }) => dir || '.');
  const blind = empty || app.kits.has('nativescript') ? `This script does not read the pages of this app (${builtWith.map((kit) => kit.name).join(', ')}): "not found" says nothing here.` : null;
  return { root, files: read, ms: Math.round(performance.now() - start), systems, leftOut: left, builtWith, settings, parts, blind, signals, unknown,
    severalApps: roots.length > 1 ? roots : [], cannotSay: CANNOT_SAY, deviceTest: deviceTest(parts, systems) };
}

const at = ({ file, line }) => `${file}:${line}`;
const short = (text) => (text.length > 48 ? `${text.slice(0, 46).trimEnd()} …` : text);
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const RANK = { drawn: 0, both: 1, unclear: 2, system: 3, 'not found': 4 };
const notesOf = (part, systems) => [...new Set(systems.flatMap((key) => part[key].notes))];
const rankOf = (part, systems) => Math.min(...systems.map((key) => RANK[part[key].verdict]));

function leftText({ folders, git, tests, made, web, other, big, closed, links }) {
  const names = Object.keys(folders);
  return [names.length && `folders ${names.join(', ')}`, git.length && `git-ignored ${git.slice(0, 4).join(', ')}${git.length > 4 ? ` and ${git.length - 4} more` : ''}`,
    tests && 'tests and stories', made && 'generated or minified files',
    web && many(web, 'file for the web only', 'files for the web only'), other && many(other, 'file for other systems', 'files for other systems'), big.length && `over 1 MB: ${big.slice(0, 3).join(', ')}`,
    links && many(links, 'link'), closed.length && `not readable: ${closed.slice(0, 3).join(', ')}`].filter(Boolean).join('; ');
}

const kitText = ({ name, version, file, line, files, note }, native) => `${name}${version ? ` ${version}` : ''}${native ? `, ${many(files, 'file')}` : ''} (${file}:${line})${note ? `: ${note}` : ''}`;
const NATIVE_KITS = new Set(['swiftui', 'uikit', 'storyboard', 'compose', 'views']);

/** The short answer for the screen: about 60 lines at most. */
function screenText(result, out) {
  const { systems, parts, signals, settings, builtWith, leftOut } = result, lines = [];
  const found = parts.filter((part) => rankOf(part, systems) < 4).sort((a, b) => rankOf(a, systems) - rankOf(b, systems));
  const missing = parts.filter((part) => rankOf(part, systems) === 4);
  lines.push(`${path.basename(result.root)}: ${many(result.files, 'file')} read in ${(result.ms / 1000).toFixed(1)} s${leftText(leftOut) ? `. Left out: ${leftText(leftOut)}` : ''}`);
  if (result.severalApps.length) lines.push(`Several apps in one folder (${result.severalApps.slice(0, 5).join(', ')}): give the folder of one app for a clean answer.`);
  lines.push('', 'Built with', ...builtWith.map((kit) => `  ${kitText(kit, NATIVE_KITS.has(kit.id))}`));
  // three settings to a line
  for (let i = 0; i < Math.min(settings.length, 12); i += 3) lines.push(`  ${settings.slice(i, i + 3).map((one) => `${one.label} ${one.value} (${one.file}:${one.line})`).join(' · ')}`);
  const width = Math.max(...found.map((part) => part.name.length), 8) + 2;
  lines.push('', `${'  Part'.padEnd(width + 2)}${systems.map((key) => SYSTEMS[key].padEnd(10)).join('')}seen in`);
  for (const part of found) {
    const seen = new Map();
    for (const key of systems) for (const one of part[key].evidence) if (!seen.has(one.kind)) seen.set(one.kind, `${at(one)} ${one.name || short(one.snippet)}`);
    const text = seen.size > 1 ? [...seen].map(([kind, place]) => `${kind}: ${place}`).join(' · ') : [...seen.values()][0];
    lines.push(`  ${part.name.padEnd(width)}${systems.map((key) => part[key].verdict.padEnd(10)).join('')}${text}`);
  }
  if (missing.length) lines.push(`  Not found: ${missing.map((part) => part.name).join('; ')}`);
  if (result.blind) lines.push(`  ${result.blind}`);
  lines.push(...[...new Set(missing.flatMap((part) => notesOf(part, systems)))].slice(0, 2).map((note) => `  ${note}`));
  const room = Math.max(3, Math.min(8, Math.floor((55 - lines.length) / 3))), shown = signals.slice(0, room);
  if (shown.length) {
    lines.push('', `Worth a look, strongest first${signals.length > shown.length ? ` (${shown.length} of ${signals.length})` : ''}`);
    shown.forEach((one, i) => lines.push(`  ${i + 1}. [${one.systems.map((key) => SYSTEMS[key]).join(', ')}] ${one.title}: ${at(one.places[0])}${one.count > 1 ? ` and ${one.count - 1} more` : ''}`,
      `     Why (${one.by}): ${one.why}`, `     Check: ${one.check}`));
  } else lines.push('', 'No signals: nothing that switches the look or the settings of the system off was found.');
  lines.push('', 'The code cannot say how a part looks, whether a screen is ever reached, or what a tap does. A signal is a place to look at, not a mistake.');
  const open = parts.filter((part) => rankOf(part, systems) < 3).length;
  if (out) lines.push(`✔ ${out} (all evidence, what follows from it${open ? `, a two-minute test on the device for ${many(open, 'part')}` : ''})`);
  return lines.join('\n');
}

const code = (text) => `\`${text.replace(/`/g, '\'')}\``;

function markdownText(result) {
  const { systems, parts, signals, settings, builtWith, leftOut, deviceTest: test } = result, lines = [];
  const found = parts.filter((part) => rankOf(part, systems) < 4).sort((a, b) => rankOf(a, systems) - rankOf(b, systems));
  lines.push(`# System parts and drawn parts: ${path.basename(result.root)}`, '');
  lines.push(`Read from the source code, ${many(result.files, 'file')}. ${leftText(leftOut) ? `Left out: ${leftText(leftOut)}.` : ''}`.trim(), '');
  lines.push('**system** = a part of iOS or Android, or on Android of Google\'s Material library: new looks, accessibility settings and gestures come with it. '
    + '**drawn** = the app or its framework draws it: whatever the system part does by itself has to be built and checked. **both** = both kinds are in use. '
    + '**unclear** = from a package or a native module this script does not know. No word is a judgement.', '');
  if (result.severalApps.length) lines.push(`Several apps lie in this folder (${result.severalApps.join(', ')}). Their parts are mixed here: scan one app at a time.`, '');
  lines.push('## Built with', '', ...builtWith.map((kit) => `- ${kitText(kit, NATIVE_KITS.has(kit.id))}`), ...settings.map((one) => `- ${one.label}: ${one.value} (${one.file}:${one.line})`), '');
  lines.push('## Part by part', '', `| Part | ${systems.map((key) => SYSTEMS[key]).join(' | ')} |`, `|---|${systems.map(() => '---').join('|')}|`);
  const missing = parts.filter((one) => !found.includes(one));
  for (const part of [...found, ...missing]) lines.push(`| ${part.name} | ${systems.map((key) => part[key].verdict).join(' | ')} |`);
  if (result.blind) lines.push('', result.blind);
  const idle = missing.flatMap((part) => notesOf(part, systems).map((note) => `- ${part.name}: ${note}`));
  if (idle.length) lines.push('', ...idle);
  for (const part of found) {
    lines.push('', `### ${part.name}: ${systems.map((key) => `${SYSTEMS[key]} ${part[key].verdict}`).join(', ')}`, '');
    const places = new Map();
    for (const key of systems) {
      for (const one of part[key].evidence) {
        const id = `${one.kind} ${at(one)}`;
        places.set(id, { ...one, on: [...(places.get(id)?.on ?? []), key] });
      }
    }
    for (const one of places.values()) lines.push(`- ${one.kind}${one.on.length < systems.length ? ` on ${SYSTEMS[one.on[0]]}` : ''}: ${at(one)} ${code(one.snippet)}${one.when ? ` (${one.when})` : ''}`);
    const counted = systems.map((key) => (Object.keys(part[key].counts).length > 1 || Object.values(part[key].counts)[0] > 3
      ? Object.entries(part[key].counts).map(([kind, n]) => `${n} ${kind}`).join(', ') : ''));
    if (counted.every((text) => text === counted[0])) { if (counted[0]) lines.push(`- Places in the code: ${counted[0]}`); } else {
      systems.forEach((key, i) => { if (counted[i]) lines.push(`- Places in the code for ${SYSTEMS[key]}: ${counted[i]}`); });
    }
    for (const key of systems) {
      const { follows } = part[key];
      for (const { kind, text } of follows) lines.push(`- ${SYSTEMS[key]}${follows.length > 1 && follows.some((one) => one.kind !== kind) ? ` (${kind})` : ''}: ${text}`);
    }
    lines.push(...notesOf(part, systems).map((note) => `- ${note}`));
  }
  lines.push('', '## Worth a look', '');
  if (!signals.length) lines.push('Nothing found that switches the look or the settings of the system off.');
  else lines.push('Strongest first. A signal is a place to look at on the device, not a mistake: there can be a good reason for it.', '');
  signals.forEach((one, i) => {
    lines.push(`${i + 1}. **${one.title}** (${one.systems.map((key) => SYSTEMS[key]).join(', ')}; ${['', 'may be fine', 'a duty', 'strong'][one.weight]})`);
    lines.push(...one.places.slice(0, 8).map((place) => `   - ${at(place)} ${code(place.snippet)}${place.when ? ` (${place.when})` : ''}`), ...(one.count > 8 ? [`   - and ${one.count - 8} more`] : []));
    lines.push(`   - Why (${one.by}): ${one.why}`, `   - Check: ${one.check}`);
  });
  lines.push('', '## What the code cannot say', '', ...result.cannotSay.map((text) => `- ${text}`));
  if (result.unknown.length) lines.push(`- What these packages draw: ${result.unknown.join(', ')}. Open the package and look for a native view.`);
  lines.push('', '## Two-minute test on the device', '');
  if (!test.length) lines.push('No part was found drawn or unclear, so no part has to prove itself here.');
  else {
    lines.push('Only for the parts that were found drawn, both or unclear. Every "no" is a duty that came with drawing the part and is still open.', '');
    test.forEach((one, i) => lines.push(`${i + 1}. ${one.step} Look at: ${one.parts.join('; ')}.`));
    lines.push('', 'The order of the steps is our own, no rule of Apple or Google.');
  }
  return `${lines.join('\n')}\n`;
}

await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, only: { type: 'string' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) { throw new UserError(error.message); }
  const { values, positionals: [folder, ...more] } = parsed;
  if (values.help || !folder) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  if (more.length) throw new UserError(`One folder at a time, please: ${folder} or ${more[0]}?`);
  if (values.only && !SYSTEMS[values.only]) throw new UserError(`--only takes ios or android, not "${values.only}".`);
  const root = path.resolve(folder);
  if (!fs.existsSync(root)) throw new UserError(`No such folder: ${folder}. Give the folder that holds the source code of the app.`);
  if (!fs.statSync(root).isDirectory()) throw new UserError(`${folder} is a file. Give the folder that holds the source code of the app.`);
  const out = values.out ?? (values.json ? null : 'ux-audit/native-parts.md');
  if (out && fs.existsSync(out) && fs.statSync(out).isDirectory()) throw new UserError(`--out needs the name of a file, and ${out} is a folder.`);
  const start = performance.now(), result = resultOf(root, readProject(fs.realpathSync(root)), values.only, start);
  if (out) {
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    fs.writeFileSync(out, markdownText(result));
  }
  console.log(values.json ? JSON.stringify(result, null, 2) : screenText(result, out));
  return 0;
});
