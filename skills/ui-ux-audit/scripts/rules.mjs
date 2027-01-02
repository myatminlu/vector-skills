#!/usr/bin/env node
/**
 * The rules P1 to P75 (product-patterns.md) and W1 to W52 (work-tools.md) as a book to look things up in: first only
 * their names, then the few that fit this product in full. Every chosen rule becomes a box in the notebook, because a rule
 * that was only read has not found anything yet.
 *
 *   node rules.mjs                                       the names of all rules, group by group
 *   node rules.mjs --find price                          the names of those that speak of it
 *   node rules.mjs P2 P14 W7                             these in full, each with a box for the notebook
 *   node rules.mjs P2 P14 W7 --notes ux-audit/notes.md   the same, and writes the boxes under "Rules" of the notebook
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { runMain, UserError } from './lib/browser.mjs';

const BOOKS = { 'product-patterns.md': 'For every product', 'work-tools.md': 'For tools that people work in all day: admin, booking, payment, counter, editors' };

/** Every rule of a book: { id, title, text, check, group, book }. The file is read as it stands, so a new rule needs nothing here. */
function rulesOf(book) {
  const rules = [];
  let group = '';
  let rule = null;
  for (const line of fs.readFileSync(new URL(`../references/${book}`, import.meta.url), 'utf8').split(/\r?\n/)) {
    const [, heading] = line.match(/^## (?:\d+\. )?(.+)/) ?? [];
    const [, id] = line.match(/^- \*\*([PW]\d+) · /) ?? [];
    if (heading) [group, rule] = [heading, null];
    else if (id) rules.push(rule = { id, group, lines: [line.slice(2)] });
    else if (rule && /^ {2}\S/.test(line)) rule.lines.push(line.slice(2));
    else rule = null;
  }
  return rules.map(({ id, group: name, lines }) => {
    const text = lines.join('\n');
    const plain = lines.join(' ');
    return { id, book, group: name, text, title: plain.match(/^\*\*[PW]\d+ · (.+?)\*\*/)[1].replace(/[.,:]$/, ''), check: plain.match(/\*Check:\*\s*(.+)$/)?.[1] };
  });
}

const box = ({ id, title, check }) => `- [ ] ${id} ${title}. Do: ${check ?? '…'}`;

/** Puts the boxes at the end of the part "Rules" and leaves everything else as it stands. Returns those that were not there yet. */
function intoNotes(file, chosen) {
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '# Notes\n\n## Leads\n';
  const end = text.includes('\r\n') ? '\r\n' : '\n';
  const fresh = chosen.filter(({ id }) => !new RegExp(`^\\s*- \\[.\\] ${id}\\b`, 'm').test(text));
  if (!fresh.length) return fresh;
  const lines = text.replace(/\s+$/, '').split(/\r?\n/);
  const start = lines.findIndex((line) => /^## Rules\b/.test(line));
  const next = lines.findIndex((line, i) => i > start && /^## /.test(line));
  let at = start < 0 || next < 0 ? lines.length : next;
  while (at > 0 && !lines[at - 1].trim()) at -= 1;
  const boxes = fresh.map(box);
  const before = start < 0 ? ['', '## Rules', ''] : at === start + 1 ? [''] : [];
  lines.splice(at, 0, ...before, ...boxes);
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, `${lines.join(end)}${end}`);
  return fresh;
}

const names = (rules) => {
  const out = [];
  let [book, group] = [];
  for (const rule of rules) {
    if (rule.book !== book) out.push(...(out.length ? ['', ''] : []), `${(book = rule.book, BOOKS[book])} (${book})`);
    if (rule.group !== group) out.push('', group = rule.group);
    out.push(`  ${rule.id.padEnd(4)}${rule.title}`);
  }
  return out.join('\n');
};

await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: { find: { type: 'string' }, notes: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) { throw new UserError(error.message); }
  const { values, positionals } = parsed;
  if (values.help) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return 0;
  }
  const all = Object.keys(BOOKS).flatMap(rulesOf);
  if (values.find) {
    const wanted = values.find.trim().toLowerCase();
    const found = all.filter(({ text }) => text.toLowerCase().replace(/\s+/g, ' ').includes(wanted));
    console.log(found.length ? names(found) : `No rule speaks of "${values.find}". Without --find come the names of all.`);
    return found.length ? 0 : 1;
  }
  const asked = [...new Set(positionals.flatMap((text) => text.toUpperCase().split(/[\s,]+/)).filter(Boolean))];
  if (!asked.length) {
    if (values.notes) throw new UserError('--notes needs the numbers of the rules: node rules.mjs P2 P14 W7 --notes ux-audit/notes.md');
    console.log(`${names(all)}\n\nTake about ten that fit what you have just seen: node rules.mjs P2 P14 W7 --notes ux-audit/notes.md`);
    return 0;
  }
  const unknown = asked.filter((id) => !all.some((rule) => rule.id === id));
  if (unknown.length) throw new UserError(`There is no rule ${unknown.join(', ')}. There are ${['P', 'W'].map((letter) => `${letter}1 to ${letter}${Math.max(...all.filter(({ id }) => id.startsWith(letter)).map(({ id }) => Number(id.slice(1))))}`).join(' and ')}.`);
  const chosen = asked.map((id) => all.find((rule) => rule.id === id));
  console.log(chosen.map(({ text }) => text).join('\n\n'));
  const fresh = values.notes ? intoNotes(values.notes, chosen) : chosen;
  const open = 'Write behind "Do:" what you will do with this product, do it, and close the box with → and what came out.';
  if (values.notes) console.log(`\n${fresh.length ? `${fresh.map(({ id }) => id).join(', ')} ${fresh.length > 1 ? 'stand' : 'stands'} as open box${fresh.length > 1 ? 'es' : ''} in ${values.notes}. ${open}` : `They stand in ${values.notes} already.`}`);
  else console.log(`\n${chosen.map(box).join('\n')}\n\nThese boxes belong into the notebook (--notes writes them there). ${open}`);
  return 0;
});
