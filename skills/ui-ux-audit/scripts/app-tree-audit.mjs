#!/usr/bin/env node
/**
 * Reads the element tree of one app screen and lists what can be measured in it: small touch targets, targets that sit
 * too close together, controls a screen reader cannot name, controls that share one name, and fields without a label.
 *
 *   Android   adb shell wm density                                        → the number for --density (the override, if there is one)
 *             adb exec-out uiautomator dump /dev/tty > home.xml
 *             node app-tree-audit.mjs home.xml --density 420
 *   Android or iOS, with Maestro installed
 *             maestro hierarchy > home.json
 *             node app-tree-audit.mjs home.json [--density 420]           (iOS trees are in points: no density)
 *
 * Options: --outline (also print every text and name in reading order, to review the words) · --json
 *
 * EVERY SIGNAL IS A HYPOTHESIS. The tree does not know about hit slop or touch delegates, colours, or what a tap does.
 * An iOS tree does not even say which elements can be tapped, so there only icon-sized elements are listed.
 */
import fs from 'node:fs';
import { parseArgs } from 'node:util';

const fail = (message) => { console.error(`✖ ${message}`); process.exit(2); };

let parsed;
try {
  parsed = parseArgs({ allowPositionals: true, options: { density: { type: 'string' }, outline: { type: 'boolean' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
} catch (error) {
  fail(error.message);
}
const { values, positionals } = parsed;
if (values.help || !positionals.length) {
  console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
  process.exit(values.help ? 0 : 2);
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (text) => text.replace(/&(#x?[\da-f]+|\w+);/gi, (all, code) => (code[0] === '#' ? String.fromCodePoint(Number(code[1].toLowerCase() === 'x' ? `0${code.slice(1)}` : code.slice(1))) : ENTITIES[code] ?? all));

/** uiautomator XML → the same { attributes, children } shape that `maestro hierarchy` prints. */
function fromXml(xml) {
  const root = { attributes: {}, children: [] };
  const stack = [root];
  for (const [, close, name, attributes, selfClosing] of xml.matchAll(/<(\/?)([\w.$:-]+)((?:\s+[\w:-]+\s*=\s*"[^"]*")*)\s*(\/?)>/g)) {
    if (close) { if (stack.length > 1) stack.pop(); continue; }
    if (name !== 'node') continue;
    const node = { attributes: Object.fromEntries([...attributes.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)].map(([, key, value]) => [key, decode(value)])), children: [] };
    stack.at(-1).children.push(node);
    if (!selfClosing) stack.push(node);
  }
  return root;
}

function read(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (error) { fail(`Cannot read ${file}: ${error.message}`); }
  if (/<hierarchy[\s>]/.test(text)) return { android: true, root: fromXml(text) };
  const start = text.indexOf('{');
  try {
    const root = JSON.parse(text.slice(start, text.lastIndexOf('}') + 1));
    return { android: /"(clickable|class)"\s*:/.test(text), root };
  } catch {
    return fail(`${file} is neither a uiautomator dump nor the output of "maestro hierarchy".`);
  }
}

const isTrue = (value) => value === true || value === 'true';
const own = (a) => (a['content-desc'] || a.accessibilityText || a.text || a.hint || a.hintText || a.title || '').replace(/\s+/g, ' ').trim();

function audit(file) {
  const { android, root } = read(file);
  const density = Number(values.density);
  if (android && !(density >= 80 && density <= 1000)) fail(`${file} is an Android tree in pixels. Pass --density with the number from "adb shell wm density".`);
  const unit = android ? density / 160 : 1;
  const minimum = android ? 48 : 44;
  const word = android ? 'dp' : 'pt';

  const all = [];
  const visit = (node, parents) => {
    const a = node.attributes ?? {};
    const edges = a.bounds?.match(/-?\d+(\.\d+)?/g)?.map((n) => Number(n) / unit);
    const [left, top, right, bottom] = edges?.length === 4 ? edges : [];
    const item = {
      a, parents, children: [], name: own(a), kind: (a.class ?? '').split('.').at(-1), id: (a['resource-id'] ?? '').split('/').at(-1),
      box: edges?.length === 4 && right > left && bottom > top ? { left, top, right, bottom, width: right - left, height: bottom - top } : null,
      enabled: !(a.enabled === 'false' || node.enabled === false), scrolls: isTrue(a.scrollable),
      tappable: isTrue(a.clickable) || isTrue(node.clickable) || isTrue(a.checkable) || isTrue(a['long-clickable']),
    };
    all.push(item);
    parents.at(-1)?.children.push(item);
    for (const child of node.children ?? []) visit(child, [...parents, item]);
  };
  visit(root, []);
  const screen = all.find((item) => item.box)?.box;
  if (!screen) fail(`No element with bounds in ${file}. Was the screen on and unlocked?`);

  /** What a screen reader says: the control's own words, or those of the children that are not controls themselves. */
  const spoken = (item) => item.name || item.children.filter((child) => !child.tappable).map(spoken).filter(Boolean).join(', ');
  /** The tree holds the visible part only, so something half scrolled out of its list looks small and is not. */
  const cutOff = (item) => [screen, item.parents.findLast((parent) => parent.scrolls)?.box].filter(Boolean)
    .some((edge) => item.box.top <= edge.top + 1 || item.box.bottom >= edge.bottom - 1 || item.box.left <= edge.left + 1 || item.box.right >= edge.right - 1);
  const describe = (item) => `${item.kind || 'element'}${item.id ? ` #${item.id}` : ''}${spoken(item) ? ` "${spoken(item).slice(0, 50)}"` : ''} at ${Math.round(item.box.left)}, ${Math.round(item.box.top)}`;
  const size = (item) => `${item.box.width.toFixed(0)} × ${item.box.height.toFixed(0)} ${word}`;

  const signals = [];
  const add = (check, item, measured) => signals.push({ check, element: describe(item), measured });
  const seen = all.filter((item) => item.box && item.a['visible-to-user'] !== 'false');
  const targets = android
    ? seen.filter((item) => item.tappable && item.enabled)
    : seen.filter((item) => item.enabled && !item.children.length && item.name && item.box.width < minimum && item.box.height < minimum);

  for (const item of targets) {
    const small = item.box.width < minimum - 0.5 || item.box.height < minimum - 0.5;
    if (small && !cutOff(item)) add(android ? 'small-target' : 'small-element', item, `${size(item)}, advice ${minimum} × ${minimum} ${word}`);
  }
  if (android) {
    for (const item of targets) {
      const field = /EditText|AutoComplete/.test(item.kind);
      if (field) { if (!item.a['content-desc'] && !item.a.accessibilityText && !item.a.hint && !item.a.hintText) add('no-label', item, item.name ? `only its value "${item.name.slice(0, 30)}" is announced` : 'nothing is announced but "edit box"'); }
      else if (!spoken(item) && !/ScrollView|RecyclerView|ListView|WebView/.test(item.kind)) add('no-name', item, 'a screen reader only says that there is a button');
    }
    // Neighbours closer than 8 dp are listed only when one of the two is small: that is where the wrong one gets tapped.
    targets.forEach((one, index) => targets.slice(index + 1).forEach((two) => {
      if (one.parents.includes(two) || two.parents.includes(one) || Math.min(one.box.width, one.box.height, two.box.width, two.box.height) >= minimum - 0.5) return;
      const gap = Math.hypot(Math.max(two.box.left - one.box.right, one.box.left - two.box.right, 0), Math.max(two.box.top - one.box.bottom, one.box.top - two.box.bottom, 0));
      if (gap < 7.5) add('crowded-targets', one, `${gap.toFixed(0)} dp from ${describe(two)}`);
    }));
    const names = new Map();
    for (const item of targets) if (spoken(item)) names.set(spoken(item).toLowerCase(), [...(names.get(spoken(item).toLowerCase()) ?? []), item]);
    for (const [name, items] of names) if (items.length > 1) add('same-name', items[0], `${items.length} controls are all announced as "${name.slice(0, 40)}"`);
  }
  const outline = seen.filter((item) => item.name && !(item.parents.at(-1)?.name === item.name)).map((item) => `${item.tappable ? '▸' : ' '} ${item.name}`);
  return { file, platform: android ? 'Android' : 'iOS', unit: word, screen: size({ box: screen }), elements: all.length, targets: android ? targets.length : undefined, signals, outline };
}

const MEANING = {
  'small-target': 'Small touch target. Check the code for hit slop or a touch delegate before you report it',
  'small-element': 'Icon-sized element with a name. If it can be tapped, is its touch area really this small?',
  'crowded-targets': 'Small targets next to each other. Is it easy to hit the wrong one, and what does the wrong one do?',
  'no-name': 'Control without a name for screen readers',
  'no-label': 'Field without a label',
  'same-name': 'Several controls with one name. Can someone who only hears them tell them apart?',
};
const results = positionals.map(audit);
if (values.json) console.log(JSON.stringify(results, null, 2));
else for (const result of results) {
  console.log(`# ${result.file}: ${result.platform}, screen ${result.screen}, ${result.elements} elements${result.targets === undefined ? '' : `, ${result.targets} controls`} (all positions and sizes in ${result.unit})`);
  for (const [check, meaning] of Object.entries(MEANING)) {
    const items = result.signals.filter((signal) => signal.check === check);
    if (items.length) console.log(`\n${meaning}:\n${items.map((signal) => `  - ${signal.element} — ${signal.measured}`).join('\n')}`);
  }
  if (!result.signals.length) console.log('\nNo signals. That is not a pass: turn on TalkBack or VoiceOver and do the task.');
  if (values.outline) console.log(`\nIn reading order (▸ = control):\n${result.outline.map((line) => `  ${line}`).join('\n')}`);
  console.log('');
}
