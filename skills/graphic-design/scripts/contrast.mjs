#!/usr/bin/env node
/**
 * WCAG 2 contrast of colour pairs, and the nearest colour that passes.
 *
 *   node contrast.mjs '#8b919b' '#ffffff'                 one pair: text colour, then background
 *   node contrast.mjs '#8b919b' '#ffffff' --need 3        3 for large text, icons and control borders (default 4.5)
 *   node contrast.mjs 'text on card: #555 / #f4f5f7' 'link: #2563eb / #fff'      several named pairs
 *   node contrast.mjs … --json
 *
 * Colours: #hex, rgb(), hsl(), oklch(). A translucent text colour is laid on its background first; the background must
 * be opaque. Exit code 1 when a pair fails, 2 when a colour cannot be read.
 *
 * Shared by several skills in this collection: edit the copy in skills/ui-ux-audit/ and run
 * `python3 scripts/validate-skills.py --sync`.
 */
import fs from 'node:fs';
import { parseArgs } from 'node:util';

import { contrast, fitContrast, parseColor, ratioText, toHex } from './lib/color.mjs';

const usage = "Usage: contrast.mjs '<text colour>' '<background>' [--need 4.5|3|7] [--json]   or   contrast.mjs 'name: <text> / <background>' …";

let options;
try {
  options = parseArgs({ allowPositionals: true, options: { need: { type: 'string', default: '4.5' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
} catch (error) {
  console.error(`${error.message}\n${usage}`);
  process.exit(2);
}
const { values, positionals } = options;
if (values.help) {
  console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*\n([\s\S]*?)\n \*\n \* Shared by/)[1].replace(/^ \* ?/gm, ''));
  process.exit(0);
}
if (positionals.length === 0) {
  console.error(usage);
  process.exit(2);
}
const need = Number(values.need);
if (!(need >= 1 && need <= 21)) {
  console.error(`--need must be a ratio from 1 to 21, not ${values.need}`);
  process.exit(2);
}

const named = positionals.map((text) => text.match(/^(?:(.+?):\s*)?(\S.*?)\s+\/\s+(\S.*)$/));
const pairs = named.every(Boolean)
  ? named.map(([, name, text, background]) => ({ name: name ?? `${text} on ${background}`, text, background }))
  : positionals.length === 2 ? [{ name: `${positionals[0]} on ${positionals[1]}`, text: positionals[0], background: positionals[1] }] : null;
if (!pairs) {
  console.error(usage);
  process.exit(2);
}

const results = pairs.map(({ name, ...pair }) => {
  const [text, background] = [parseColor(pair.text), parseColor(pair.background)];
  if (!text || !background || background.a < 1) {
    console.error(`Cannot use ${!text ? pair.text : pair.background}: ${background && background.a < 1 ? 'the background must be opaque' : 'not a colour this script reads'}.`);
    process.exit(2);
  }
  const ratio = contrast(text, background);
  const pass = ratio >= need;
  const fixed = pass ? null : fitContrast(text, background, need);
  return { name, text: pair.text, background: pair.background, ratio: Number(ratioText(ratio).slice(0, -2)), need, pass, nearest: fixed ? toHex(fixed) : null };
});

if (values.json) {
  console.log(JSON.stringify(results, null, 2));
} else {
  for (const r of results) {
    const level = r.ratio >= 7 ? 'passes AAA for all text' : r.ratio >= 4.5 ? 'passes AA for all text' : r.ratio >= 3 ? 'only large text (24 px, or 18.66 px bold), icons and control borders' : 'fails everything';
    const fix = r.pass ? '' : r.nearest ? ` → nearest passing text colour ${r.nearest}` : ' → no text colour of this hue passes; change the background';
    console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.ratio.toFixed(2)}:1 (needs ${r.need})  ${r.name} — ${level}${fix}`);
  }
}
process.exit(results.every((r) => r.pass) ? 0 : 1);
