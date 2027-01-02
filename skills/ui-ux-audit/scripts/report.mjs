#!/usr/bin/env node
/**
 * Builds the audit report from findings.json: one self-contained HTML page, a PDF to read, and Markdown to copy from.
 * If the file has a "worklist", it builds two papers from the same findings: the report for those who decide, and
 * worklist.html, .pdf and .md for those who build. Evidence pictures are cropped to the problem, marked, and cleaned of
 * personal data before they go in.
 *
 *   node report.mjs ux-audit/findings.json                 → report.html, report.pdf, report.md and evidence/ beside it
 *   node report.mjs ux-audit/findings.json --check         only checks the file, in a moment
 *   node report.mjs ux-audit/findings.json --pages         also report-pages.jpg: every page of the PDF at a glance
 *   node report.mjs --labels my                            prints the built-in words of a language, to change them
 *
 * Options: --out <dir> · --no-pdf · --browser <path> · --paper letter (the PDF for readers in North America; else A4)
 *          --font <name or file>   the letters of the report, from Fontsource or a file. Without it Source Sans 3, or the
 *                                  Noto font of the script (Burmese, Thai, Khmer, Hindi, Arabic …); "none" embeds nothing.
 *                                  Own files: one for the text, one for the headings, each with its --font
 *
 * assets/findings.example.json shows the fields, assets/findings.two-papers.json those for two papers, and
 * assets/findings.page.json those for a page that is to be changed. A place in a picture is [x, y, width, height], as
 * parts of the picture (0 to 1) or in its pixels, or simply the words that stand there, when page-audit.mjs took the
 * picture: "crop" cuts, "mark" draws a numbered frame, "hide" paints over for good.
 *
 * It also reads notes.md beside the file, the notebook of the audit, and names every box that was never closed.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { launch, resultPath, runMain, UserError } from './lib/browser.mjs';
import { fontFaces } from './lib/fontsource.mjs';
import { fontsUsed, LAST_RESORT } from './lib/measure.mjs';
import { markdown } from './lib/report-markdown.mjs';
import { page as html } from './lib/report-page.mjs';
import { PAPER, picturesBelow, turnPages } from './lib/report-turn.mjs';
import { forDevelopers, LABELS, laterOnes, list, PRIORITIES } from './lib/report-words.mjs';
import { drawSheets } from './lib/sheet.mjs';

const CONFIDENCE = ['seen', 'tried', 'measured', 'read', 'inferred'];
const FONT_OF = { my: 'Myanmar', km: 'Khmer', th: 'Thai', lo: 'Lao', hi: 'Devanagari', mr: 'Devanagari', ne: 'Devanagari', bn: 'Bengali', ta: 'Tamil', te: 'Telugu', si: 'Sinhala', ar: 'Arabic', fa: 'Arabic', ur: 'Arabic', he: 'Hebrew' };

/** Width and height of a PNG or JPEG in pixels, else null. */
function sizeOf(file) {
  const bytes = fs.readFileSync(file);
  if (bytes.readUInt32BE(0) === 0x89504e47) return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  if (bytes.readUInt16BE(0) !== 0xffd8) return null;
  for (let at = 2; at + 9 < bytes.length; at += 2 + bytes.readUInt16BE(at + 2)) if (bytes[at] === 0xff && bytes[at + 1] >= 0xc0 && bytes[at + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(bytes[at + 1])) return [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)];
  return null;
}

/** crop, mark and hide of a picture as parts of it. Words are looked up in the list that page-audit.mjs left beside it. */
function places(e, file, say) {
  const size = sizeOf(file);
  const [w, h] = size ?? [1, 1];
  const known = fs.existsSync(`${file}.boxes.json`) ? JSON.parse(fs.readFileSync(`${file}.boxes.json`, 'utf8')) : null;
  // How wide the picture was on its screen. Without a note beside it: 780 px are a phone of 390 px, 2560 px a dense desktop.
  const phone = [2, 3].map((dense) => w / dense).find((n) => [360, 375, 390, 393, 402, 412, 414, 420, 428, 430, 440].includes(n));
  const own = known?.[0]?.picture ?? (size ? phone ?? (h > 1.3 * w && w > 500 ? 400 : w > 1700 ? w / 2 : w) : 900);
  const find = (words, every) => {
    const wanted = words.trim().toLowerCase();
    const tests = [(box) => box.selector === words, (box) => box.text.toLowerCase() === wanted, (box) => box.text.toLowerCase().startsWith(wanted), (box) => box.text.toLowerCase().includes(wanted)];
    const inOther = (box, other) => other !== box && other.width * other.height < box.width * box.height && other.x >= box.x - 0.004 && other.y >= box.y - 0.004 && other.x + other.width <= box.x + box.width + 0.004 && other.y + other.height <= box.y + box.height + 0.004;
    // To cover a name means the name, not the whole card or line in which it stands.
    const all = (known ?? []).filter((box) => tests.some((test) => test(box)));
    const hits = every ? all.filter((box) => !all.some((other) => inOther(box, other))) : tests.map((test) => known?.find(test)).filter(Boolean).slice(0, 1);
    if (!hits.length) say(known ? `"${words}" does not stand in ${path.basename(file)}. There is ${known.slice(0, 12).map((box) => `"${box.text.slice(0, 30)}"`).join(', ')}` : `${path.basename(file)} has no .boxes.json beside it, so give [x, y, width, height] in place of "${words}"`);
    return hits.map((box) => [box.x - 0.006, box.y - (0.006 * w) / h, box.width + 0.012, box.height + (0.012 * w) / h]);
  };
  const areas = (value, every) => {
    if (value === undefined || value === null) return [];
    if (typeof value === 'string') return find(value, every);
    if (!Array.isArray(value)) { say(`${JSON.stringify(value)} is no place in a picture`); return []; }
    if (value.length && value.every((n) => typeof n === 'number')) {
      const parts = value.some((n) => n > 1) && size ? [value[0] / w, value[1] / h, value[2] / w, value[3] / h] : value;
      if (value.length === 4 && value.every((n) => n >= 0) && parts[0] < 1 && parts[1] < 1 && parts[2] > 0 && parts[3] > 0 && parts[0] + parts[2] < 1.02 && parts[1] + parts[3] < 1.02) return [parts];
      say(`${JSON.stringify(value)} is not [x, y, width, height] inside the picture${size ? ` of ${w} × ${h} px` : ''}`);
      return [];
    }
    return value.flatMap((item) => areas(item, every));
  };
  const inside = ([x, y, width, height]) => { const [left, top] = [Math.max(0, x), Math.max(0, y)]; return [left, top, Math.min(1, x + width) - left, Math.min(1, y + height) - top]; };
  const mark = areas(e.mark).map(inside);
  const hide = areas(e.hide, true).map(inside);
  let crop = areas(e.crop).map(inside);
  const around = (list, side, up) => {
    const left = Math.min(...list.map(([x]) => x)) - side;
    const top = Math.min(...list.map(([, y]) => y)) - up;
    return inside([left, top, Math.max(...list.map(([x, , width]) => x + width)) + side - left, Math.max(...list.map(([, y, , height]) => y + height)) + up - top]);
  };
  const byWords = [e.crop].flat().some((item) => typeof item === 'string');
  if (crop.length > 1 || byWords) crop = crop.length ? [around(crop, 0.05, (0.05 * w) / h)] : [];
  // A long page with a mark on it: show the place and what is around it, not a thin strip.
  else if (!crop.length && mark.length && size && h > 1.3 * w) {
    const [, y, , height] = around(mark, 0, (0.3 * w) / h);
    const least = Math.min(1, (0.75 * w) / h);
    crop = [inside(height >= least ? [0, y, 1, height] : [0, Math.min(Math.max(0, y - (least - height) / 2), 1 - least), 1, least])];
  }
  return { size, own, crop: crop[0] ?? [0, 0, 1, 1], mark, hide };
}

const BLUR = /\b(works?|behaves?|functions?) (correctly|properly|fine|as expected|well)\b|\buser[- ]friendly\b|\b(improve|enhance|optimi[sz]e)d? (the )?(UX|UI|user experience|design|usability)\b/i;
/** A title that only says what kind of paper this is. */
const PLAIN_TITLE = /^(?:[\w&/' -]{0,40} )?(?:audit|review|report|findings|analysis|assessment)(?: report)?(?: (?:of|for) .{1,40})?$/i;
/** The numbers of this skill's own rules. */
const OWN_RULE = /(?<![\w`#-])(?:P(?:[4-9]|[1-7]\d)|W(?:[1-9]|[1-4]\d|5[0-2]))(?![\w`-])/;
const everyText = (value) => (typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(everyText) : []);

/** Everything that makes a finding hard to act on is caught here, before anyone else reads it. */
function check(data, folder) {
  const errors = [];
  const warnings = [];
  const teams = data.teams ?? [];
  const findings = list(data.findings);
  if (!data.title) errors.push('title is missing');
  if (!teams.length) errors.push('teams is empty: name who acts, e.g. ["UI/UX", "Front-end", "Back-end"]');
  if (!findings.length) errors.push('findings is empty');
  if (data.logo && !fs.existsSync(path.resolve(folder, data.logo))) errors.push(`logo not found: ${data.logo}`);
  if (!data.summary) warnings.push('no "summary": three sentences that name every critical finding. Many people read only them.');
  if (PLAIN_TITLE.test(String(data.title ?? '').trim())) warnings.push(`the title "${data.title}" says what kind of paper this is. Say what you found: "Not ready for the stores yet. The end of January can still be reached."`);
  const isDay = (value) => /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(value));
  for (const [i, a] of list(data.answers).entries()) if (!a.question || !a.answer) errors.push(`answer ${i + 1}: needs "question" (what they asked, in their words) and "answer"`);
  for (const [i, source] of list(data.sources).entries()) if (typeof source !== 'string' && !(source.title && /^https?:/.test(source.url ?? ''))) errors.push(`source ${i + 1}: needs "title" and a "url" that begins with http`);
  const strange = everyText({ ...data, findings: null, labels: null }).join(' ').match(OWN_RULE)?.[0];
  if (strange) warnings.push(`the reader does not know "${strange}". Write the rule as a sentence.`);
  // What stands on the screen of the product is quoted as it is, and so are its new texts.
  const digits = everyText({ ...data, texts: null, pages: list(data.pages).map((one) => ({ ...one, texts: null })) }).map((text) => text.replace(/`[^`]*`|“[^”]*”/g, '')).join('\n').match(/[^\s]*(?![0-9])\p{Nd}+[^\s]*/u)?.[0];
  if (digits && FONT_OF[data.language?.split('-')[0]]) warnings.push(`"${digits}": findings, pages and dates are numbered with 0 to 9, so write the numbers of the texts that way too. Two kinds of digits in one paper are hard to compare.`);
  const ids = new Set();
  const lookAt = (e, name, shape) => {
    const file = path.resolve(folder, e.image ?? '');
    if (!e.image || !fs.existsSync(file) || !fs.statSync(file).isFile()) { errors.push(`${name}: picture not found: ${e.image}`); return; }
    if (!e.caption) warnings.push(`${name}: a picture has no caption`);
    const { size, own, crop, mark, hide } = places(e, file, (text) => errors.push(`${name}: ${text}`));
    Object.assign(e, { source: file, own: own * crop[2], areas: { crop, mark, hide } });
    if (!size) return;
    const [w, h] = [size[0] * crop[2], size[1] * crop[3]];
    if (h > 2.4 * w) warnings.push(`${name}: ${path.basename(file)} is shown ${Math.round((h / w) * 10) / 10} times as high as wide, so nobody can read it. Give it a "crop" or a "mark".`);
    shape.push(h / w);
  };
  for (const f of findings) {
    const name = `finding ${f.id ?? '?'}`;
    if (!f.id) errors.push(`${name}: no id`);
    if (ids.has(String(f.id))) errors.push(`${name}: the id is used twice`);
    ids.add(String(f.id));
    for (const key of ['title', 'where', 'now', 'fix', 'accept']) if ((!f[key] || !Object.keys(f[key]).length) && !(key === 'now' && f.places)) errors.push(`${name}: "${key}" is missing`);
    if (f.table && !(Array.isArray(f.table) && f.table.length > 1 && f.table.every((line) => Array.isArray(line) && line.length === f.table[0].length))) errors.push(`${name}: "table" is a list of lines with the same number of cells, the head first`);
    if (f.places && !(Array.isArray(f.places) && f.places.every((item) => item.where && (item.now || item.fix)))) errors.push(`${name}: each of "places" needs "where", and "now" or "fix"`);
    if (!PRIORITIES.includes(f.priority)) errors.push(`${name}: priority must be ${PRIORITIES.join(', ')}`);
    const sure = list(f.confidence);
    if (sure.some((word) => !CONFIDENCE.includes(word))) errors.push(`${name}: confidence must be ${CONFIDENCE.join(', ')}, or a list of them`);
    if (f.source && !['said', 'added'].includes(f.source)) errors.push(`${name}: source must be "said" (in the recording) or "added" (found while checking)`);
    for (const team of Object.keys(f.fix ?? {})) if (!teams.includes(team)) errors.push(`${name}: "${team}" is not in teams`);
    if (!f.why) warnings.push(`${name}: no "why". Who loses what?`);
    if (!list(f.evidence).length && !f.proof && !f.table && !sure.includes('inferred')) warnings.push(`${name}: no evidence. Add a picture, or in "proof" what you did and what came out ("Two taps on a slow line: two orders", "No line of the source deletes an account").`);
    if (sure.length && sure.every((word) => word === 'inferred') && ['critical', 'high'].includes(f.priority)) warnings.push(`${name}: ${f.priority} but only inferred. Reproduce it first.`);
    const vague = [...list(f.accept), ...everyText(f.fix)].map((text) => String(text).match(BLUR)?.[0]).find(Boolean);
    if (vague) warnings.push(`${name}: "${vague}" says nothing that somebody could check. Say what a person does and then sees.`);
    const code = everyText({ ...f, evidence: null }).join(' ').match(OWN_RULE)?.[0];
    if (code) warnings.push(`${name}: the reader does not know "${code}". Write the rule as a sentence.`);
    for (const file of list(f.change)) if (!fs.existsSync(path.resolve(folder, file))) warnings.push(`${name}: its change is not there: ${file}. Hand it over with the report, or leave "change" out.`);
    const shape = [];
    for (const e of list(f.evidence)) lookAt(e, name, shape);
    if (shape.filter((ratio) => ratio > 1.1).length > 2) warnings.push(`${name}: more than two upright pictures. Two say it better.`);
  }
  for (const d of list(data.decisions)) {
    if (!d.id || !d.question || !(list(d.options).length > 1 || (list(d.options).length && d.advice))) errors.push(`decision ${d.id ?? '?'}: needs id, question and at least two options`);
    else if (!d.advice) warnings.push(`decision ${d.id}: no "advice". Say which one you would take, and why.`);
    for (const e of list(d.evidence)) lookAt(e, `decision ${d.id}`, []);
  }
  for (const [i, one] of list(data.pages).entries()) {
    const name = `page ${i + 1}${one.title ? ` ("${one.title}")` : ''}`;
    if (!list(one.evidence).length && !list(one.parts).length && !list(one.texts).length) errors.push(`${name}: needs "evidence", "parts" or "texts"`);
    if (!list(one.parts).every((item) => item.part)) errors.push(`${name}: each of "parts" needs "part", and "today", its place today`);
    if (!list(one.texts).every((item) => item.where && (item.now || item.fix))) errors.push(`${name}: each of "texts" needs "where", and "now" or "fix"`);
    for (const e of list(one.evidence)) lookAt(e, name, []);
    if (!list(one.evidence).some((e) => e.after)) warnings.push(`${name}: no picture of the page after the changes ("after": true). Whoever wants to change a page wants to see it first.`);
    const unasked = list(one.parts).filter((item) => !item.why);
    if (unasked.length) warnings.push(`${name}: no "why" for ${unasked.map((item) => `"${item.part}"`).join(', ')}. Why does it stand there?`);
  }
  if (data.worklist) checkTwoPapers(data, { errors, warnings });
  for (const [i, item] of list(data.worst).entries()) if (!(typeof item === 'string' ? item : item.text)) errors.push(`worst ${i + 1}: needs "text", and "finding"`);
  if (list(data.worst).length > 6) warnings.push('"worst" has more than six lines. Nobody remembers more: join them, or leave the lighter ones to the list.');
  if (data.rehearsal) {
    const { steps, stop } = data.rehearsal;
    if (!list(steps).length || !steps.every((step) => step.do && step.expect)) errors.push('rehearsal: each of "steps" needs "do" and "expect"');
    if (!stop) warnings.push('rehearsal: no "stop". Say which steps must not fail, and what happens if one does: "If 1, 2 or 8 fails, open without payment."');
    const tried = list(steps).flatMap((step) => list(step.findings ?? step.finding).map(String));
    const missing = findings.filter((f) => f.priority === 'critical' && !tried.includes(String(f.id))).map((f) => f.id);
    if (tried.length && missing.length) warnings.push(`rehearsal: no step tries ${missing.join(', ')}, and ${missing.length > 1 ? 'they are' : 'it is'} critical`);
  }
  if (data.plan) {
    const { steps, to } = data.plan;
    if (!Array.isArray(steps) || !steps.length) errors.push('plan: "steps" is empty');
    if (to && !isDay(to)) errors.push(`plan: "to" is the date to meet, written as 2027-01-31, not "${to}"`);
    const known = new Map(list(steps).map((step) => [step.what, step]));
    for (const step of list(steps)) {
      const name = `plan, "${step.what ?? '?'}"`;
      const [from, until] = [step.from ?? step.to, step.to ?? step.from];
      if (!step.what || !isDay(from) || !isDay(until)) { errors.push(`${name}: needs "what", and "from" and "to" written as 2027-01-31`); continue; }
      if (from > until) errors.push(`${name}: ends before it begins`);
      if (to && until > to) warnings.push(`${name}: ends after the date to meet. Then the first sentence of the report has to say so.`);
      for (const other of list(step.after)) {
        if (!known.has(other)) errors.push(`${name}: "after" names "${other}", which is no step of the plan`);
        else if ((known.get(other).to ?? known.get(other).from) >= from) warnings.push(`${name}: begins before "${other}" is finished, and needs it`);
      }
    }
    for (const d of list(data.decisions)) if (!d.by) warnings.push(`decision ${d.id}: there is a plan, so say until when it is needed ("by": "2026-12-29")`);
  }
  const rank = (id) => PRIORITIES.indexOf(findings.find((f) => String(f.id) === String(id))?.priority);
  // Within a theme the heavy ones come first; the themes themselves stand in the order of the harm they do.
  const late = findings.find((f, i) => findings.slice(i + 1).some((next) => (next.theme ?? '') === (f.theme ?? '') && PRIORITIES.indexOf(next.priority) < Math.min(2, PRIORITIES.indexOf(f.priority))));
  if (late) warnings.push(`finding ${late.id} (${late.priority}) stands before heavier ones. Sort them: critical, high, medium, low.`);
  const order = list(data.order);
  const refs = [...order.flatMap((step) => list(step.findings)), ...list(data.decisions).flatMap((d) => list(d.findings)), ...list(data.worst).flatMap((item) => list(item.finding ?? item.findings)), ...list(data.pages).flatMap((one) => list(one.texts).flatMap((item) => list(item.finding))), ...list(data.rehearsal?.steps).flatMap((step) => list(step.finding ?? step.findings)), ...list(data.texts).flatMap((item) => list(item.finding))].map(String);
  for (const id of refs) if (!ids.has(id)) errors.push(`"${id}" is referred to and does not exist`);
  if (order.length) {
    const placed = order.flatMap((step) => list(step.findings).map(String));
    for (const id of ids) if (!placed.includes(id)) warnings.push(`finding ${id} is in no step of "order"`);
    for (const f of findings) if (f.priority === 'critical' && !list(order[0].findings).map(String).includes(String(f.id))) warnings.push(`finding ${f.id} is critical and does not stand in the first step`);
    const first = placed.findIndex((id) => rank(id) === 3);
    if (first >= 0 && placed.slice(first).some((id) => rank(id) >= 0 && rank(id) < 2)) warnings.push(`finding ${placed[first]} is low and stands before a critical or high one in "order"`);
  } else if (findings.length > 3) warnings.push('no "order": the reader does not know where to begin.');
  const minor = findings.filter((f) => f.priority === 'low').length;
  if (findings.length > 15 && minor > 3) warnings.push(`${findings.length} findings, ${minor} of them low: put the low ones as lines into "small", so that the others are read.`);
  return { errors, warnings };
}

/** What was begun in the notebook beside the findings and never finished. A box is closed with → and what came out. */
function openBoxes(folder) {
  const file = path.join(folder, 'notes.md');
  if (!fs.existsSync(file)) return [];
  const boxes = [...fs.readFileSync(file, 'utf8').matchAll(/^\s*[-*] \[([ xX])\] (.*(?:\r?\n(?![-*#]|\s*[-*] \[).*\S.*)*)/gm)].map(([, tick, text]) => ({ open: tick === ' ', said: /→|->/.test(text), name: `"${text.split(/\r?\n/)[0].replace(/^(.{56}).{5,}$/s, '$1…')}"` }));
  const some = (list) => `${list.slice(0, 4).map(({ name }) => name).join(', ')}${list.length > 4 ? ` and ${list.length - 4} more` : ''}`;
  const [open, mute] = [boxes.filter((one) => one.open), boxes.filter((one) => !one.open && !one.said)];
  return [
    open.length && `notes.md: not finished: ${some(open)}. Follow it to its end and write → and what came out, or say under "notChecked" that it was left.`,
    mute.length && `notes.md: ticked without → and what came out: ${some(mute)}.`,
  ].filter(Boolean);
}

/** Two papers: those who decide get plain words and see how it will be; those who build get what the other answer would mean. */
function checkTwoPapers(data, { errors, warnings }) {
  if (!data.worklist.title) errors.push('worklist: needs a "title" of its own, and a "summary" for those who build');
  const late = laterOnes(data);
  const owned = data.findings.filter((f) => !late.has(String(f.id)));
  for (const f of owned) if (!f.after) errors.push(`finding ${f.id}: the report for those who decide needs "after": what people will meet once it is changed`);
  for (const d of list(data.decisions)) if (!d.otherwise) warnings.push(`decision ${d.id}: no "otherwise". Those who build have to know what to change if the answer is another one than your advice.`);
  const texts = {
    title: data.title, summary: data.summary, answers: data.answers, worst: data.worst, pages: list(data.pages).map((one) => [one.title, one.text, list(one.parts).map((item) => [item.part, item.why])]), works: data.works, rehearsal: data.rehearsal, plan: data.plan, about: data.about, notChecked: data.notChecked,
    ...Object.fromEntries(owned.flatMap((f) => [[`finding ${f.id}, "title"`, f.title], [`finding ${f.id}, "${f.today ? 'today' : 'now'}"`, f.today ?? f.now], [`finding ${f.id}, "after"`, f.after], [`finding ${f.id}, a caption`, list(f.evidence).map((e) => e.caption)], [`finding ${f.id}, "table"`, f.table]])),
    ...Object.fromEntries(data.findings.filter((f) => late.has(String(f.id))).flatMap((f) => [[`finding ${f.id}, "title"`, f.title], [`finding ${f.id}, "meanwhile"`, f.meanwhile]])),
    ...Object.fromEntries(list(data.decisions).map((d) => [`decision ${d.id}`, [d.question, d.today, d.options, d.advice]])),
  };
  const strange = Object.entries(texts).map(([name, value]) => [name, everyText(value).map(forDevelopers).find(Boolean)]).filter(([, words]) => words);
  for (const [name, words] of strange.slice(0, 8)) warnings.push(`${name}: those who decide read "${words}" there. Say it in the words of their business${/"now"$/.test(name) ? ', in a "today" of its own' : ''}.`);
  if (strange.length > 8) warnings.push(`… and ${strange.length - 8} more places with words that only developers know`);
}

/** Crop, cover and mark inside the browser, so that what is hidden is really gone from the file. */
async function prepareEvidence(browser, data, out) {
  const target = path.join(out, 'evidence');
  const named = [...data.findings.map((f) => [f.id, f.evidence]), ...list(data.decisions).map((d) => [d.id, d.evidence]), ...list(data.pages).map((one, i) => [`page-${i + 1}`, one.evidence])].flatMap(([id, evidence]) => list(evidence).map((e, i) => Object.assign(e, { file: `evidence/${String(id).replace(/[^\w-]+/g, '-')}-${i + 1}.jpg` })));
  const sources = new Set(named.map((e) => e.source));
  for (const e of named) if (sources.has(path.join(out, e.file))) throw new UserError(`${e.file} would be written over, and it is the source of a picture. Keep your own pictures in another folder.`);
  // Pictures of an earlier report that no longer belong to it.
  const before = ['report.md', 'worklist.md'].map((name) => path.join(out, name)).filter((file) => fs.existsSync(file)).flatMap((file) => [...fs.readFileSync(file, 'utf8').matchAll(/\]\((evidence\/[\w-]+-\d+\.jpg)\)/g)].map(([, name]) => path.join(out, name)));
  for (const file of before) if (!sources.has(file)) fs.rmSync(file, { force: true });
  if (!named.length) return;
  fs.mkdirSync(target, { recursive: true });
  const page = await browser.newPage({ width: 800, height: 600 });
  for (const e of named) {
    const type = { '.jpg': 'jpeg', '.jpeg': 'jpeg', '.webp': 'webp' }[path.extname(e.source).toLowerCase()] ?? 'png';
    const image = await page.evaluate(async (address, { crop, mark, hide }, own, ink) => {
      const picture = new Image();
      picture.src = address;
      await picture.decode();
      const [w, h] = [picture.naturalWidth, picture.naturalHeight];
      const [cx, cy, cw, ch] = crop.map((n, i) => n * (i % 2 ? h : w));
      const shape = ch / cw;
      const shownAt = Math.min(own, shape > 1.1 ? 250 : shape < 0.4 ? 900 : 440); // px in the report; frames and numbers keep their size there
      const scale = Math.min(1, (shownAt * 3) / cw);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(cw * scale);
      canvas.height = Math.round(ch * scale);
      const context = canvas.getContext('2d');
      context.scale(scale, scale);
      context.translate(-cx, -cy);
      context.drawImage(picture, 0, 0);
      context.fillStyle = '#8a8f98';
      for (const [x, y, bw, bh] of hide) context.fillRect(x * w, y * h, bw * w, bh * h);
      const unit = cw / Math.max(200, shownAt);
      mark.forEach(([x, y, bw, bh], i) => {
        const frame = [x * w - 2 * unit, y * h - 2 * unit, bw * w + 4 * unit, bh * h + 4 * unit];
        for (const [color, width] of [['#fff', 5], [ink, 2.5]]) { context.strokeStyle = color; context.lineWidth = width * unit; context.strokeRect(...frame); }
        if (mark.length < 2) return;
        // The number stands on the corner and mostly outside, so that it covers nothing that is meant.
        const r = 9 * unit;
        const px = Math.min(Math.max(frame[0], cx + r), cx + cw - r);
        const py = Math.min(Math.max(frame[1] - r * 0.6, cy + r), cy + ch - r);
        context.beginPath();
        context.arc(px, py, r, 0, 7);
        context.fillStyle = ink;
        context.fill();
        context.fillStyle = '#fff';
        context.font = `700 ${12 * unit}px system-ui, sans-serif`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(i + 1, px, py + 0.5 * unit);
      });
      return { data: canvas.toDataURL('image/jpeg', 0.88), width: canvas.width, height: canvas.height, tall: shape > 1.1, wide: shape < 0.4 && own > 460 };
    }, `data:image/${type};base64,${fs.readFileSync(e.source).toString('base64')}`, e.areas, e.own, e.after ? '#1a1a1a' : '#c1002f');
    fs.writeFileSync(path.join(out, e.file), Buffer.from(image.data.split(',')[1], 'base64'));
    Object.assign(e, image);
  }
  await page.close();
}

const WEIGHTS = [[/thin|hairline/, 100], [/(extra|ultra)[-_ ]?light/, 200], [/light/, 300], [/medium/, 500], [/(extra|ultra)[-_ ]?bold/, 800], [/semi|demi/, 600], [/bold/, 700], [/black|heavy/, 900], [/regular|book|roman|normal/, 400]];
/** The weight of a font file, by its name ("Brand-SemiBold.woff2"). A file that names none is taken for one that holds all. */
const weightOf = (file) => WEIGHTS.find(([words]) => words.test(path.basename(file).toLowerCase()))?.[1] ?? '1 999';

/** { fonts, family } with the font inside, so that the report looks the same on every computer. */
async function lettersFor(data, given = []) {
  const [asked] = given;
  if (asked === 'none') return {};
  if (given.length > 1 || fs.existsSync(asked ?? '')) {
    const faces = given.map((file) => {
      if (!fs.existsSync(file)) throw new UserError(`--font: there is no file ${file}.`);
      const kind = { '.woff2': 'woff2', '.woff': 'woff', '.ttf': 'truetype', '.otf': 'opentype' }[path.extname(file).toLowerCase()];
      if (!kind) throw new UserError('--font takes a .woff2, .woff, .ttf or .otf file, or the name of an open font.');
      const weight = weightOf(file);
      return { weight, css: `@font-face{font-family:"Report";font-weight:${weight};src:url(data:font/${kind};base64,${fs.readFileSync(file).toString('base64')}) format("${kind}")}` };
    });
    if (faces.every(({ weight }) => weight < 600)) console.error('! --font: this file has no bold letters, so the browser thickens the headings itself. Give the bold file as well: --font Brand-Regular.ttf --font Brand-SemiBold.ttf');
    return { family: 'Report', fonts: faces.map(({ css }) => css).join('') };
  }
  const [language] = String(data.language ?? 'en').toLowerCase().split('-');
  // Languages with thousands of signs would make the file heavy; every computer that reads them has letters for them.
  const name = asked ?? (FONT_OF[language] ? `Noto Sans ${FONT_OF[language]}` : /^(zh|ja|ko)$/.test(language) ? null : 'Source Sans 3');
  if (!name) return {};
  try {
    const { family, faces } = await fontFaces(name, { weights: [400, 600], single: true });
    return { family, fonts: faces.map(({ bytes, css }) => css(`data:font/woff2;base64,${bytes.toString('base64')}`)).join('') };
  } catch (error) {
    if (asked || !(error instanceof UserError)) throw error;
    console.error(`! ${name} could not be loaded, so the report uses the letters of this computer. ${error.message}`);
    return {};
  }
}

/** Pictures of the pages of a PDF, by pdftoppm when it is installed, else by the browser's own viewer. */
async function pagePictures(browser, pdf, folder) {
  if (spawnSync('pdftoppm', ['-r', '70', '-png', pdf, path.join(folder, 'page')]).status === 0) return fs.readdirSync(folder).filter((name) => /^page.*\.png$/.test(name)).sort().map((name) => path.join(folder, name));
  const count = fs.readFileSync(pdf, 'latin1').match(/\/Type\s*\/Page\b(?!s)/g)?.length ?? 1;
  const files = Array.from({ length: count }, (_, i) => path.join(folder, `page-${String(i + 1).padStart(3, '0')}.png`));
  let next = 0;
  await Promise.all([0, 1, 2, 3].map(async () => {
    while (next < count) {
      const i = next;
      next += 1;
      // A page of a report is never bare: as long as it is, the viewer is not done with it.
      const shot = await browser.pdfPicture(pdf, { number: i + 1, width: 620, height: 870, ready: (image, ms) => image.length > 8000 || ms > 5000 });
      if (shot) fs.writeFileSync(files[i], shot);
    }
  }));
  return files.filter((file) => fs.existsSync(file));
}

/** Chrome writes its own name and version into the PDF, where the client reads it as the author's program. The length stays, so nothing else moves. */
function withoutTraces(file) {
  const text = fs.readFileSync(file, 'latin1').replace(/\/(Creator|Producer) \(((?:\\.|[^\\)])*)\)/g, (_, key, words) => `/${key} (${' '.repeat(words.length)})`);
  fs.writeFileSync(file, text, 'latin1');
}

/** One paper: the page, its Markdown, the PDF with its pages turned where a reader would turn them. Returns the names of the files. */
async function buildPaper(browser, { data, t, name, kind, look, out, pdf, pages: overview }) {
  const file = (end) => path.join(out, `${name}.${end}`);
  const page = await browser.newPage({ width: 794, height: 1123 });
  const build = async (below) => {
    fs.writeFileSync(file('html'), html(data, t, { ...look, kind, below }));
    await page.goto(file('html'));
    await page.setView({ media: 'print', width: look.paper.view[0] });
  };
  await build([]);
  const below = await page.evaluate(picturesBelow);
  if (below.length) await build(below);
  fs.writeFileSync(file('md'), markdown(data, t, kind));
  const poor = (await fontsUsed(page)).filter(({ family }) => LAST_RESORT.test(family));
  if (poor.length) console.error(`! Some letters are drawn with ${poor.map(({ family }) => family).join(', ')}, a font for emergencies. Give the report a real one: --font "Noto Sans …" (fontsource.org has the names).`);
  const made = [`${name}.html`];
  if (pdf) {
    const { pages, small, last } = await page.evaluate(turnPages, look.paper.view[1]);
    if (small.length) console.error(`! ${name}: too small to read: ${small.join('; ')}. Crop closer, or show two pictures in place of three.`);
    if (pages > 2 && last < 0.2) console.error(`! ${name}: its last page is nearly empty. Shorten a text or crop a picture closer, and that page is gone.`);
    await page.pdf({ path: file('pdf') });
    const printed = fs.readFileSync(file('pdf'), 'latin1').match(/\/Type\s*\/Page\b(?!s)/g)?.length;
    // A page number that is wrong is worse than none.
    if (printed !== pages && await page.evaluate(() => { const cells = document.querySelectorAll('.paper'); for (const cell of cells) cell.remove(); return cells.length > 0; })) await page.pdf({ path: file('pdf') });
    withoutTraces(file('pdf'));
    made.push(`${name}.pdf`);
    if (overview) {
      for (const old of fs.readdirSync(out)) if (new RegExp(`^${name}-pages(-\\d+)?\\.jpg$`).test(old)) fs.rmSync(path.join(out, old));
      const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-pages-'));
      try {
        const pictures = await pagePictures(browser, file('pdf'), folder);
        made.push(...await drawSheets(browser, { folder: out, name: `${name}-pages`, columns: 4, rows: 2, width: 1900, quality: 80, cells: pictures.map((image, i) => ({ image, badge: i + 1 })) }));
      } finally {
        fs.rmSync(folder, { recursive: true, force: true });
      }
    }
  }
  await page.close();
  return [...made, `${name}.md`];
}

await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, allowNegative: true, options: { out: { type: 'string' }, check: { type: 'boolean' }, pdf: { type: 'boolean', default: true }, pages: { type: 'boolean' }, font: { type: 'string', multiple: true }, paper: { type: 'string', default: 'a4' }, labels: { type: 'string' }, browser: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) {
    throw new UserError(error.message);
  }
  const { values, positionals: [file] } = parsed;
  if (values.labels) {
    if (!LABELS[values.labels]) throw new UserError(`Built in are ${Object.keys(LABELS).join(' and ')}. Take --labels en, translate it, and put it into findings.json as "labels".`);
    console.log(JSON.stringify(LABELS[values.labels], null, 2));
    return 0;
  }
  if (values.help || !file) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  const paper = PAPER[values.paper.toLowerCase()];
  if (!paper) throw new UserError(`--paper takes ${Object.keys(PAPER).join(' or ')}.`);
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (error) { throw new UserError(`Cannot read ${file}: ${error.message}`); }
  const folder = path.dirname(path.resolve(file));
  const out = values.check ? folder : resultPath(values.out ?? folder);
  const { errors, warnings } = check(data, folder);
  warnings.push(...openBoxes(folder));
  const strange = Object.keys(data.labels ?? {}).filter((key) => !(key in LABELS.en));
  if (strange.length) warnings.push(`labels that do not exist: ${strange.join(', ')}. --labels en prints all of them.`);
  const [language] = String(data.language ?? 'en').toLowerCase().split('-');
  if (!LABELS[language] && !data.labels) warnings.push(`the words around the findings stay English: translate --labels en into "${data.language}" and add them as "labels".`);
  for (const line of warnings) console.error(`! ${line}`);
  for (const line of errors) console.error(`✖ ${line}`);
  if (errors.length) return 1;
  if (values.check) { console.log(`${data.findings.length} findings, complete.`); return 0; }

  const own = { ...LABELS[language], ...data.labels };
  const t = { ...LABELS.en, ...own };
  fs.mkdirSync(out, { recursive: true });
  const [browser, letters] = await Promise.all([launch({ browser: values.browser }), lettersFor(data, values.font)]);
  const papers = data.worklist ? [['report', 'owners'], ['worklist', 'worklist']] : [['report', 'report']];
  if (!data.worklist && fs.existsSync(path.join(out, 'worklist.html'))) console.error('! The worklist in this folder is from an earlier run: findings.json has none now.');
  const made = [];
  try {
    await prepareEvidence(browser, data, out);
    const type = data.logo && { '.svg': 'svg+xml', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.webp': 'webp' }[path.extname(data.logo).toLowerCase()];
    const logo = data.logo && `data:image/${type ?? 'png'};base64,${fs.readFileSync(path.resolve(folder, data.logo)).toString('base64')}`;
    for (const [name, kind] of papers) made.push(...await buildPaper(browser, { data, t, name, kind, look: { ...letters, logo, paper }, out, pdf: values.pdf, pages: values.pages }));
  } finally {
    await browser.close();
  }
  const written = papers.map(([name]) => fs.readFileSync(path.join(out, `${name}.html`), 'utf8')).join('');
  const english = data.labels ? Object.entries(LABELS.en).filter(([key, words]) => !(key in own) && words.length > 1 && new RegExp(`>${words.replace(/[()]/g, '\\$&')}(?=[<: ])`).test(written)) : [];
  if (english.length) console.error(`! still in English: ${english.map(([key, words]) => `“${words}” (${key})`).join(', ')}. Translate them in "labels".`);
  console.log(`→ ${made.map((name) => path.relative(process.cwd(), path.join(out, name))).join(', ')}`);
  return 0;
});
