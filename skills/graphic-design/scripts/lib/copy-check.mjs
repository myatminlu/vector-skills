/**
 * Compares the words of the artwork with the approved ones, word for word, digit for digit and in their order. A price at the
 * wrong dish holds only approved words, so a list of words would not notice it.
 *
 * The artwork is read as people read it: pieces of one word that are set in different styles belong together, a line may be
 * broken anywhere, and a price in a column of its own belongs to the dish on the same row. Capitals, quotation marks, kinds
 * of dashes and the comma at the end of a line are not compared.
 */
import fs from 'node:fs';

import { UserError } from './browser.mjs';

/**
 * The approved lines of a text file, or only those between ```copy and ``` when it has such blocks. Lines that start with #
 * are notes. One brief can hold the words of several pieces: a block that begins with "```copy social" is brief.md#social, and
 * one without a name belongs to every piece. Without #social all blocks count, and what stands in several of them counts once.
 * Returns { lines, file, piece, pieces: the names there are }.
 */
export function approvedWords(wanted) {
  const [, file, piece] = (!fs.existsSync(wanted) && wanted.match(/^(.+)#([^#]+)$/)) || [null, wanted];
  if (!fs.existsSync(file)) throw new UserError(`No such file: ${file}`);
  const text = fs.readFileSync(file, 'utf8');
  const blocks = [...text.matchAll(/```copy(?![\w-])([^\n]*)\n([\s\S]*?)```/g)].map(([, names, words]) => ({ names: names.trim().split(/[\s,]+/).filter(Boolean), words }));
  const pieces = [...new Set(blocks.flatMap(({ names }) => names))];
  if (piece && !pieces.includes(piece)) throw new UserError(`${file} has no words for "${piece}". ${pieces.length ? `Its blocks are for ${pieces.join(', ')}.` : `Begin the block of that piece with \`\`\`copy ${piece}`}`);
  const mine = blocks.filter(({ names }) => !piece || !names.length || names.includes(piece));
  const lines = [];
  for (const words of blocks.length ? mine.map((block) => block.words) : [text]) {
    const known = [...lines];
    lines.push(...words.split(/\r?\n/).map((line) => line.replace(/^\s*[-*]\s+/, '').trim()).filter((line) => line && !line.startsWith('#') && !known.includes(line)));
  }
  if (!lines.length) throw new UserError(`${file} holds no words.`);
  return { lines, file, piece, pieces };
}

/** Runs in the page. Every piece of text people can see that stands on one line, in the order of the document. A drawn name counts with the words in its data-reads. */
export function readRuns() {
  const boards = [...document.querySelectorAll('[data-artboard]')];
  const [runs, blocks] = [[], []];
  const range = document.createRange();
  const clusters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let [space, broken] = [false, false]; // between two pieces there may be white space or a <br>
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (node.nodeType === 1) {
      broken ||= node.localName === 'br';
      if (node.dataset?.reads && node.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
        const { left, right, top, bottom } = node.getBoundingClientRect();
        blocks.push(node);
        runs.push({ text: node.dataset.reads, space: true, block: blocks.length - 1, board: boards.indexOf(node.closest('[data-artboard]')), left, right, top, bottom, cents: false });
        space = true;
      }
      continue;
    }
    if (el.closest('[data-reads]')) continue;
    if (/^(script|style|title|desc|noscript|template)$/i.test(el.localName) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    if (!node.data.trim()) { space = true; continue; }
    let block = el;
    while (block.parentElement && (el instanceof SVGElement ? block.localName !== 'text' : getComputedStyle(block).display.startsWith('inline'))) block = block.parentElement;
    if (!blocks.includes(block)) blocks.push(block);
    let run = null;
    for (const { segment, index } of clusters.segment(node.data)) {
      if (!segment.trim()) { if (run) run.text += ' '; else space = true; continue; }
      range.setStart(node, index);
      range.setEnd(node, index + segment.length);
      const box = [...range.getClientRects()].find(({ width }) => width > 0);
      if (!box) { if (run) run.text += segment; continue; }
      if (!run || Math.abs(box.top - run.top) > box.height * 0.4) {
        const before = runs.at(-1);
        const same = before?.block === blocks.indexOf(block);
        const high = before ? before.bottom - before.top : 0;
        // Two elements of one paragraph on different rows are two words, unless an address was broken at its slash.
        if (same && !run) broken ||= Math.min(box.bottom, before.bottom) - Math.max(box.top, before.top) < 0.3 * Math.min(box.height, high);
        runs.push(run = {
          text: '', space: space || !same || (broken && !run && !/[/@_-]$/.test(before.text)), block: blocks.indexOf(block), board: boards.indexOf(el.closest('[data-artboard]')), left: box.left, right: box.right, top: box.top, bottom: box.bottom,
          cents: same && !space && !broken && box.height < 0.8 * high && /\d$/.test(before.text) && /^\d/.test(segment), // 12⁵⁰ without a point
        });
        [space, broken] = [false, false];
      }
      run.text += segment;
      [run.left, run.right, run.top, run.bottom] = [Math.min(run.left, box.left), Math.max(run.right, box.right), Math.min(run.top, box.top), Math.max(run.bottom, box.bottom)];
    }
    space ||= /\s$/.test(run?.text ?? '');
  }
  return runs;
}

// ------------------------------------------------------------------------------------------------ comparing

const plain = (text) => text.normalize('NFC').replace(/[\u200b\u2060\u00ad\ufe0f\ufeff]/g, '').replace(/[‘’ʼ]/g, "'").replace(/[–—−‑‐]/g, '-').replaceAll('×', 'x').replace(/(\p{N}) ?- ?(?=\p{N})/gu, '$1-').toLowerCase();
const isWord = (sign) => /[\p{L}\p{N}\p{M}]/u.test(sign ?? '');
const hasNumber = (word) => /\p{N}/u.test(word.text);
const same = (a, b) => a?.text === b?.text;
const bare = (word) => word.text.replace(/[.,:'/_-]/g, '');

/**
 * The words of some runs. Signs count only inside a word or a number: 1,500 · 10:30 · 12–14 · don't · example.org/a. Arrows,
 * stars and the like are ornament.
 */
function wordsOf(runs) {
  const signs = runs.flatMap((run) => [...(run.space ? [{ sign: ' ' }] : []), ...[...plain(run.text)].map((sign, n) => ({ sign, id: `${run.id}.${n}`, run }))]);
  const words = [];
  let open = false;
  signs.forEach(({ sign, id, run }, i) => {
    const part = /[.,:'/_-]/.test(sign) ? isWord(signs[i - 1]?.sign) && isWord(signs[i + 1]?.sign) : !/[\s;!?"“”„«»()[\]{}*|·•…။၊،؛؟।॥、。，：；！？（）「」『』《》\u2190-\u21ff\u25a0-\u27bf]/u.test(sign);
    if (part && !open) words.push({ text: '', ids: [], run });
    open = part;
    if (part) { words.at(-1).text += sign; words.at(-1).ids.push(id); }
  });
  return words;
}

/** The runs as rows: what stands side by side is read together, whatever its order in the file. */
function rowsOf(runs) {
  const rows = [];
  for (const run of [...runs].sort((a, b) => a.board - b.board || a.top + a.bottom - b.top - b.bottom)) {
    const row = rows.at(-1);
    const shared = row ? Math.min(row.bottom, run.bottom) - Math.max(row.top, run.top) : 0;
    if (row?.board === run.board && shared > 0.5 * Math.max(row.bottom - row.top, run.bottom - run.top)) row.runs.push(run);
    else rows.push({ board: run.board, top: run.top, bottom: run.bottom, runs: [run] });
  }
  return rows.map(({ runs: list }) => {
    const back = list.filter(({ text }) => /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text)).length > list.length / 2;
    return list.sort((a, b) => (back ? b.right - a.right : a.left - b.left)).map((run, i) => (i && !run.space && list[i - 1].id === run.id - 1 ? run : { ...run, space: true }));
  });
}

/** Where a line stands unbroken among these words, as lists of word numbers. Where words end does not matter: 6am, 6 am. */
function unbroken(line, words, read = ({ text }) => text) {
  const want = line.map(read).join('');
  const starts = [];
  let all = '';
  for (const word of words) { starts.push(all.length); all += read(word); }
  const found = [];
  const latin = /[a-z\d]/;
  for (let at = all.indexOf(want); at >= 0; at = all.indexOf(want, at + 1)) {
    const end = at + want.length;
    // "go" is not in "mango" and "Room 1" is not in "Room 12". Scripts without spaces may go on.
    if ((!starts.includes(at) && latin.test(all[at]) && latin.test(all[at - 1])) || (end < all.length && !starts.includes(end) && latin.test(all[end]) && latin.test(all[end - 1]))) continue;
    found.push(words.map((_, i) => i).filter((i) => starts[i] < end && starts[i] + read(words[i]).length > at));
  }
  return found;
}

/** A line in at most three parts that stand apart in the right order, with no number between them that belongs nowhere. */
function apart(line, words, free) {
  for (let first = words.findIndex((word) => same(word, line[0])); first >= 0; first = words.findIndex((word, i) => i > first && same(word, line[0]))) {
    const at = [first];
    let breaks = 0;
    for (const want of line.slice(1)) {
      const last = at.at(-1);
      const next = words.findIndex((word, i) => i > last && same(word, want));
      if (next < 0 || words.slice(last + 1, next).some((word) => hasNumber(word) && free(word))) break;
      if (next > last + 1) { breaks += 1; if (words[last].run === words[last + 1].run || words[next].run === words[next - 1].run) break; }
      at.push(next);
    }
    if (at.length === line.length && breaks <= 2) return [at];
  }
  return [];
}

/** How a piece of artwork goes along with a line: how many words fit in a row, and whether another number stands where one is due. */
function follow(line, words) {
  let best = { fit: 0, wrong: false };
  words.forEach((word, first) => line.forEach((want, from) => {
    if (!same(want, word) || (from && same(line[from - 1], words[first - 1]))) return;
    let n = 1;
    while (line[from + n] && same(line[from + n], words[first + n])) n += 1;
    const [due, comes] = [line[from + n], words[first + n]];
    const after = !!due && !!comes && (hasNumber(comes) || line.slice(from + n).some((one) => hasNumber(one) && words.slice(first + n).some((other) => same(one, other))));
    const before = !!line[from - 1] && !!words[first - 1] && hasNumber(line[from - 1]) && hasNumber(words[first - 1]);
    if (n > best.fit || (n === best.fit && !best.wrong)) best = { fit: n, wrong: after || before };
  }));
  return best;
}

const readable = (runs) => runs.map(({ text, space }) => (space ? ' ' : '') + text).join('').replace(/\s+/g, ' ').trim();

/**
 * One piece against the approved lines: { lines: [{ line, state: 'there' | 'order' | 'short' | 'wrong' | 'missing', says, also }],
 * extra: [{ text, words }] }. 'wrong' always comes with the words of the artwork, so that both can be compared; `also` means
 * that the right version stands somewhere else.
 */
export function compareWords(approved, runs) {
  const numbered = runs.map((run, id) => ({ ...run, id }));
  const blocks = [];
  for (const run of numbered) if (blocks.at(-1)?.[0].block === run.block) blocks.at(-1).push(run); else blocks.push([run]);
  const rows = rowsOf(numbered);
  const orders = [blocks, rows].map((groups) => groups.flatMap((group) => wordsOf(group)));
  const lines = approved.map((line) => ({ line, words: wordsOf([{ text: line, id: 'line' }]) })).filter(({ words }) => words.length);
  const known = new Set(lines.flatMap(({ words }) => words.map(({ text }) => text)));
  const blob = lines.map(({ words }) => words.map(({ text }) => text).join('')).join(' ');
  // Words in scripts without spaces are cut differently in the two texts, so there a part of a line is enough.
  const approvedWord = ({ text, run }) => known.has(text) || (/[^\u0000-\u024f]/.test(text) && blob.includes(text)) || /\bMISSING\b/.test(run.text);

  const covered = new Set();
  const free = (word) => !word.ids.every((id) => covered.has(id));
  const look = (search) => {
    for (const item of lines.filter(({ state }) => !state)) {
      const places = orders.flatMap((words) => search(item.words, words).map((list) => list.map((i) => words[i])));
      if (places.length) item.state = 'there';
      for (const word of places.flat()) for (const id of word.ids) covered.add(id);
    }
  };
  look(unbroken);
  // The same signs differently set: a telephone number in other groups, cents that are raised instead of cut off by a point.
  look((line, words) => unbroken(line, words, bare).filter((list) => line.map(bare).join('').replace(/\D/g, '').length >= 7 || list.some((i) => words[i].ids.some((id) => numbered[Number(id.split('.')[0])].cents))));
  look((line, words) => apart(line, words, free));
  for (const item of lines) item.state ??= 'missing';

  // What is left over belongs to the approved line that it follows longest.
  const rank = ['there', 'missing', 'short', 'order', 'wrong'];
  const groups = [...rows, ...blocks].map((group) => ({ says: readable(group), words: wordsOf(group) })).filter(({ words }) => words.some(free));
  for (const { says, words } of groups) {
    const [near] = lines.map((item) => {
      const rest = words.map(({ text }) => text);
      const common = item.words.filter(({ text }) => { const at = rest.indexOf(text); if (at >= 0) rest.splice(at, 1); return at >= 0; }).length;
      const signs = item.state !== 'there' && unbroken(item.words, words, bare).length > 0;
      return { item, common, signs, ...follow(item.words, words) };
    }).filter(({ item, fit, common, signs }) => signs || (fit && common >= item.words.length / 2) || (fit > 1 && fit === words.length)).sort((a, b) => b.signs - a.signs || b.fit - a.fit || (a.item.state === 'there') - (b.item.state === 'there') || b.common / b.item.words.length - a.common / a.item.words.length);
    if (!near) continue;
    const { item, common } = near;
    const there = item.state === 'there';
    const state = near.wrong || near.signs || (!there && words.some((word) => free(word) && !approvedWord(word))) ? 'wrong' : there ? 'there' : common === item.words.length ? 'order' : 'short';
    const better = common - (item.common ?? 0) || (item.says?.length ?? 0) - says.length;
    if (rank.indexOf(state) > rank.indexOf(item.state) || (state === item.state && item.says && better > 0)) Object.assign(item, { state, says, common, also: item.also || there });
  }
  const shown = new Set(lines.filter(({ state }) => state === 'wrong').map(({ says }) => says));
  const extra = blocks.filter((group) => !shown.has(readable(group))).map((group) => ({ text: readable(group), words: wordsOf(group).filter((word) => free(word) && !approvedWord(word)).map(({ text }) => text) })).filter(({ words }) => words.length);
  return { lines: lines.map(({ line, state, says, also }) => ({ line, state, says, also })), extra };
}

/** Says what is wrong in all pieces together. `pieces` are [{ key, runs }]; `say(level, text)` prints one finding. */
export function reportWords(approved, pieces, say) {
  const results = pieces.map(({ key, runs }) => ({ key, ...compareWords(approved, runs) }));
  const several = results.length > 1;
  const quote = (text, most = 90) => `"${text.length > most ? `${text.slice(0, most - 2)}…` : text}"`;
  const group = (items) => [...items.reduce((all, { key, says, also }) => all.set(says, { also, keys: [...(all.get(says)?.keys ?? []), key] }), new Map())];
  const where = (keys) => (several ? ` in ${keys.join(', ')}` : '');
  let clean = true;
  const fault = (text) => { clean = false; say('fault', text); };
  const without = new Map(); // pieces that leave out the same lines are named together
  results[0].lines.forEach(({ line }, i) => {
    const states = results.map(({ key, lines }) => ({ key, ...lines[i] }));
    const those = (state) => states.filter((one) => one.state === state);
    for (const [says, { keys, also }] of group(those('wrong'))) fault(`approved ${quote(line)}, but the artwork ${also ? 'also ' : ''}says ${quote(says)}${where(keys)}`);
    for (const [says, { keys }] of group(those('order'))) say('warn', `approved ${quote(line)}, the artwork says ${quote(says)}${where(keys)}: the same words in another order`);
    const nowhere = !those('there').length && !those('order').length && !those('wrong').length;
    for (const [says, { keys }] of group(those('short'))) if (nowhere) fault(`approved ${quote(line)}, but the artwork only says ${quote(says)}${where(keys)}`); else say('warn', `${keys.join(', ')} ${keys.length > 1 ? 'shorten' : 'shortens'} ${quote(line)} to ${quote(says)}`);
    if (nowhere && !those('short').length) fault(`${quote(line)} is missing${several ? ' in every piece' : ''}`);
    else if (those('missing').length) { const keys = those('missing').map(({ key }) => key).join(', '); without.set(keys, [...(without.get(keys) ?? []), line]); }
  });
  for (const [keys, lines] of without) say('warn', `${keys} ${keys.includes(',') ? 'leave' : 'leaves'} out ${lines.length === results[0].lines.length ? 'all words' : lines.map((line) => quote(line, 60)).join(', ')}`);
  const extra = new Map(results.flatMap((result) => result.extra.map(({ text, words }) => [text, words])));
  for (const [text, words] of extra) fault(`${words.join('').length >= text.replace(/\s/g, '').length - 1 ? quote(text) : `${quote(text)}: ${words.slice(0, 5).map((word) => `"${word}"`).join(', ')}`} ${words.length > 1 ? 'are' : 'is'} not in the approved words`);
  return { clean, without: without.size > 0 };
}
