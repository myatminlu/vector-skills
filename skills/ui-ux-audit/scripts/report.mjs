#!/usr/bin/env node
/**
 * Builds the audit report from findings.json: one self-contained HTML page, a PDF, and a Markdown copy for the repo.
 * Evidence pictures are cropped to the problem, marked, and cleaned of personal data before they go in.
 *
 *   node report.mjs ux-audit/findings.json                 → report.html, report.pdf, report.md and evidence/ beside it
 *   node report.mjs ux-audit/findings.json --check         only checks the file
 *
 * Options: --out <dir> · --no-pdf · --browser <path>
 *
 * The shape of findings.json is in assets/findings.example.json. Areas in a picture are [x, y, width, height] as
 * fractions of the whole picture (0 to 1): "crop" cuts, "mark" draws a numbered frame, "hide" paints over for good.
 * Interface words are built in for English ("en") and Burmese ("my"); "labels" replaces any of them for other languages.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { launch, runMain, UserError } from './lib/browser.mjs';

const PRIORITIES = ['critical', 'high', 'medium', 'low'];
const CONFIDENCE = ['seen', 'measured', 'inferred'];
const LABELS = {
  en: {
    findings: 'Findings', urgent: 'Critical or high', forTeam: 'For {team}', rules: 'Rules this review sets', works: 'Works well: protect it while you fix the rest', summary: 'All findings',
    id: '#', time: 'Time', where: 'Where', finding: 'Finding', priority: 'Priority', size: 'Size', now: 'What happens now', why: 'What it costs people', fix: 'What to change', accept: 'Done when', risks: 'Risks and edge cases',
    evidence: 'Evidence', details: 'Details', checklists: 'Checklist per team', decisions: 'Decisions needed', options: 'Options', affects: 'Affects', order: 'Order of work', later: 'Not now', notChecked: 'Not checked',
    critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low', seen: 'seen', measured: 'measured', inferred: 'inferred',
  },
  my: {
    findings: 'တွေ့ရှိချက်', urgent: 'Critical / High ဦးစားပေး', forTeam: '{team} အတွက်', rules: 'ဒီ review က သတ်မှတ်တဲ့ စည်းမျဉ်းများ', works: 'ကောင်းမွန်စွာ အလုပ်လုပ်နေသော အပိုင်းများ (ပြင်ဆင်စဉ် မပျက်စေရ)', summary: 'တွေ့ရှိချက် အနှစ်ချုပ်ဇယား',
    id: 'စဉ်', time: 'အချိန်', where: 'နေရာ', finding: 'တွေ့ရှိချက်', priority: 'ဦးစားပေး', size: 'အရွယ်', now: 'လက်ရှိ ဖြစ်ပေါ်နေသော ပြဿနာ', why: 'အသုံးပြုသူအပေါ် သက်ရောက်မှု', fix: 'ပြင်ဆင်ရန် နည်းလမ်းများ', accept: 'လက်ခံနိုင်မှု စံနှုန်းများ', risks: 'သတိပြုရန် အန္တရာယ်နှင့် အစွန်းရောက် အခြေအနေများ',
    evidence: 'ပုံသက်သေ', details: 'အသေးစိတ် တွေ့ရှိချက်များ', checklists: 'အဖွဲ့အလိုက် လုပ်ဆောင်ရန် စာရင်း', decisions: 'ဆုံးဖြတ်ချက် လိုအပ်သော အချက်များ', options: 'ရွေးချယ်စရာများ', affects: 'သက်ဆိုင်သော တွေ့ရှိချက်', order: 'လုပ်ဆောင်ရန် အစီအစဉ်', later: 'နောက်မှ လုပ်ရန်', notChecked: 'မစစ်ဆေးရသေးသော အပိုင်းများ',
    critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low', seen: 'မျက်မြင်', measured: 'တိုင်းတာထား', inferred: 'ခန့်မှန်း',
  },
};

const list = (value) => (Array.isArray(value) ? value : value ? [value] : []);

/** Everything that makes a finding hard to act on is caught here, before anyone else reads it. */
function check(data, folder) {
  const errors = [];
  const warnings = [];
  const teams = data.teams ?? [];
  if (!data.title) errors.push('title is missing');
  if (!teams.length) errors.push('teams is empty: name who acts, e.g. ["UI/UX", "Front-end", "Back-end"]');
  if (!list(data.findings).length) errors.push('findings is empty');
  const ids = new Set();
  for (const f of list(data.findings)) {
    const name = `finding ${f.id ?? '?'}`;
    if (!f.id) errors.push(`${name}: no id`);
    if (ids.has(f.id)) errors.push(`${name}: the id is used twice`);
    ids.add(f.id);
    for (const key of ['title', 'where', 'now', 'fix', 'accept']) if (!f[key] || !Object.keys(f[key]).length) errors.push(`${name}: "${key}" is missing`);
    if (!PRIORITIES.includes(f.priority)) errors.push(`${name}: priority must be ${PRIORITIES.join(', ')}`);
    if (f.confidence && !CONFIDENCE.includes(f.confidence)) errors.push(`${name}: confidence must be ${CONFIDENCE.join(', ')}`);
    for (const team of Object.keys(f.fix ?? {})) if (!teams.includes(team)) errors.push(`${name}: "${team}" is not in teams`);
    if (!f.why) warnings.push(`${name}: no "why". Who loses what?`);
    if (!list(f.evidence).length && f.confidence !== 'inferred') warnings.push(`${name}: no evidence. Add a picture or mark it "inferred".`);
    if (f.confidence === 'inferred' && ['critical', 'high'].includes(f.priority)) warnings.push(`${name}: ${f.priority} but only inferred. Reproduce it first.`);
    for (const e of list(f.evidence)) {
      if (!e.image || !fs.existsSync(path.resolve(folder, e.image))) errors.push(`${name}: picture not found: ${e.image}`);
      if (!e.caption) warnings.push(`${name}: a picture has no caption`);
      for (const area of [e.crop, ...list(e.mark), ...list(e.hide)].filter(Boolean)) if (!(Array.isArray(area) && area.length === 4 && area.every((n) => n >= 0 && n <= 1) && area[2] > 0 && area[3] > 0)) errors.push(`${name}: ${JSON.stringify(area)} is not [x, y, width, height] in fractions from 0 to 1`);
    }
  }
  const refs = [...list(data.order).flatMap((step) => list(step.findings)), ...list(data.decisions).flatMap((d) => list(d.findings))];
  for (const id of refs) if (!ids.has(id)) errors.push(`"${id}" is referred to and does not exist`);
  if (list(data.order).length) for (const id of ids) if (!list(data.order).some((step) => list(step.findings).includes(id))) warnings.push(`finding ${id} is in no step of "order"`);
  return { errors, warnings };
}

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const inline = (text) => escape(text).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
const block = (value) => (Array.isArray(value) ? `<ol>${value.map((item) => `<li>${inline(item)}</li>`).join('')}</ol>` : `<p>${inline(value)}</p>`);
const bullets = (items) => `<ul>${list(items).map((item) => `<li>${inline(item)}</li>`).join('')}</ul>`;

/** Crop, cover and mark inside the browser, so what is hidden is really gone from the file. */
async function prepareEvidence(page, data, folder, out) {
  const target = path.join(out, 'evidence');
  fs.mkdirSync(target, { recursive: true });
  for (const f of data.findings) {
    for (const [index, e] of list(f.evidence).entries()) {
      const source = path.resolve(folder, e.image);
      const type = { '.jpg': 'jpeg', '.jpeg': 'jpeg', '.webp': 'webp' }[path.extname(source).toLowerCase()] ?? 'png';
      const image = await page.evaluate(async (address, crop, marks, hides) => {
        const picture = new Image();
        picture.src = address;
        await picture.decode();
        const [w, h] = [picture.naturalWidth, picture.naturalHeight];
        const [cx, cy, cw, ch] = (crop ?? [0, 0, 1, 1]).map((n, i) => n * (i % 2 ? h : w));
        const scale = Math.min(1, 1500 / cw);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(cw * scale);
        canvas.height = Math.round(ch * scale);
        const context = canvas.getContext('2d');
        context.scale(scale, scale);
        context.translate(-cx, -cy);
        context.drawImage(picture, 0, 0);
        context.fillStyle = '#8a8f98';
        for (const [x, y, bw, bh] of hides) context.fillRect(x * w, y * h, bw * w, bh * h);
        const unit = Math.max(canvas.width, canvas.height) / 1500 / scale;
        marks.forEach(([x, y, bw, bh], i) => {
          context.strokeStyle = '#fff';
          context.lineWidth = 9 * unit;
          context.strokeRect(x * w, y * h, bw * w, bh * h);
          context.strokeStyle = '#d6006f';
          context.lineWidth = 5 * unit;
          context.strokeRect(x * w, y * h, bw * w, bh * h);
          if (marks.length < 2) return;
          context.fillStyle = '#d6006f';
          context.fillRect(x * w - 2.5 * unit, y * h - 2.5 * unit, 38 * unit, 38 * unit);
          context.fillStyle = '#fff';
          context.font = `700 ${26 * unit}px system-ui, sans-serif`;
          context.textAlign = 'center';
          context.textBaseline = 'middle';
          context.fillText(i + 1, x * w + 16.5 * unit, y * h + 17.5 * unit);
        });
        return { data: canvas.toDataURL('image/jpeg', 0.86), width: canvas.width, height: canvas.height };
      }, `data:image/${type};base64,${fs.readFileSync(source).toString('base64')}`, e.crop ?? null, list(e.mark), list(e.hide));
      const file = `${String(f.id).replace(/[^\w-]+/g, '-')}-${index + 1}.jpg`;
      fs.writeFileSync(path.join(target, file), Buffer.from(image.data.split(',')[1], 'base64'));
      Object.assign(e, { file: `evidence/${file}`, data: image.data, tall: image.height > image.width * 1.1, wide: image.width > image.height * 2.2 });
    }
  }
}

function html(data, t) {
  const teams = data.teams;
  const count = (test) => data.findings.filter(test).length;
  const badge = (f) => `<span class="badge ${f.priority}">${t[f.priority]}</span>`;
  const sizes = data.findings.some((f) => f.size);
  const times = data.findings.some((f) => f.time);
  const section = (title, body) => (body ? `<section><h2>${escape(title)}</h2>${body}</section>` : '');
  const table = (heads, rows) => `<table><thead><tr>${heads.map((head) => `<th>${escape(head)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell) => (Array.isArray(cell) ? `<td class="${cell[0]}">${cell[1]}</td>` : `<td>${cell}</td>`)).join('')}</tr>`).join('')}</tbody></table>`;

  const card = (f) => `<article class="card ${f.priority}" id="f-${escape(f.id)}">
<header><h3><span class="id">${escape(f.id)}</span> ${inline(f.title)}</h3><p class="where">${badge(f)}${teams.filter((team) => f.fix[team]).map((team) => `<span class="team">${escape(team)}</span>`).join('')}${f.size ? `<span class="team">${escape(t.size)} ${escape(f.size)}</span>` : ''}${f.time ? `<span>${escape(f.time)}</span>` : ''}<span>${inline(f.where)}</span>${f.confidence ? `<span class="soft">${t[f.confidence]}</span>` : ''}</p></header>
<div class="now"><h4>${t.now}</h4>${block(f.now)}</div>
${f.why ? `<div class="why"><h4>${t.why}</h4>${block(f.why)}</div>` : ''}
${list(f.evidence).length ? `<div class="evidence">${f.evidence.map((e) => `<figure class="${e.tall ? 'tall' : e.wide ? 'wide' : ''}"><img src="${e.data}" alt="${escape(e.caption ?? '')}"><figcaption>${inline(e.caption ?? '')}</figcaption></figure>`).join('')}</div>` : ''}
<div class="fix"><h4>${t.fix}</h4>${teams.filter((team) => f.fix[team]).map((team) => `<div class="for"><b>${escape(team)}</b>${bullets(f.fix[team])}</div>`).join('')}</div>
${f.risks ? `<div class="risks"><h4>${t.risks}</h4>${bullets(f.risks)}</div>` : ''}
<div class="accept"><h4>${t.accept}</h4><ul class="boxes">${list(f.accept).map((item) => `<li>${inline(item)}</li>`).join('')}</ul></div>
</article>`;

  const link = (id) => `<a href="#f-${escape(id)}">${escape(id)}</a>`;
  return `<!doctype html><html lang="${escape(data.language ?? 'en')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(data.title)}</title><style>
:root{--ink:#17191d;--soft:#5a616b;--line:#d9dde3;--fill:#f4f6f8;--accent:#1f4fbf}
*{box-sizing:border-box}
body{margin:0;color:var(--ink);background:#fff;font:15px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans","Noto Sans Myanmar","Myanmar Text","Myanmar Sangam MN",sans-serif}
html:lang(my) body,html:lang(km) body,html:lang(th) body,html:lang(lo) body{line-height:1.85}
main{max-width:980px;margin:0 auto;padding:32px 20px 64px}
h1{font-size:28px;line-height:1.35;margin:0 0 8px}html:lang(my) h1{line-height:1.6}h2{font-size:20px;margin:40px 0 12px;padding-bottom:6px;border-bottom:2px solid var(--ink)}h3{font-size:17px;margin:0;line-height:1.5}h4{font-size:13px;margin:0 0 4px;color:var(--soft)}
p{margin:0 0 8px}ul,ol{margin:0;padding-left:22px}li{margin:3px 0}code{font:.9em ui-monospace,SFMono-Regular,Consolas,monospace;background:#e9edf3;padding:1px 5px;border-radius:4px;overflow-wrap:anywhere}
.lead{font-size:16px;color:var(--soft)}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px 24px;margin:20px 0;padding:14px 0;border-block:1px solid var(--line)}dt{font-size:13px;color:var(--soft)}dd{margin:0;font-weight:600;overflow-wrap:anywhere}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:10px}.stats div{background:var(--fill);border-radius:10px;padding:12px 16px}.stats b{display:block;font-size:26px;line-height:1.3}
.rules{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}.rules div{background:#eef3fd;border-radius:10px;padding:14px 16px}.rules b{display:block;margin-bottom:4px}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:14px}th{text-align:left;background:var(--ink);color:#fff;font-weight:600}th,td{padding:8px 10px;vertical-align:top;border-bottom:1px solid var(--line)}td:first-child,td.tick{white-space:nowrap}.tick{text-align:center}td.at{min-width:140px}td.what{min-width:200px}
.badge{display:inline-block;border-radius:99px;padding:1px 10px;font-size:13px;font-weight:600;white-space:nowrap}.critical .badge,.badge.critical{background:#b3121d;color:#fff}.badge.high{background:#ffd9b8;color:#7a2e00}.badge.medium{background:#fff0b8;color:#5c4400}.badge.low{background:#e4e8ee;color:#3b434e}
.card{border:1px solid var(--line);border-left:5px solid #8d96a3;border-radius:10px;margin:0 0 20px;padding:16px 18px;-webkit-box-decoration-break:clone;box-decoration-break:clone}.card>*+*{margin-top:14px}.card.critical{border-left-color:#b3121d}.card.high{border-left-color:#d9640d}.card.medium{border-left-color:#d1a100}
.id{display:inline-block;background:var(--ink);color:#fff;border-radius:6px;padding:0 8px;font-size:15px}.where{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin:8px 0 0;font-size:13.5px}.team{border:1px solid #9aa3b0;border-radius:99px;padding:0 9px}.soft{color:var(--soft)}
.now{background:#fdf1f1;border-radius:8px;padding:10px 14px}.fix{background:#eff8f1;border-radius:8px;padding:10px 14px}.risks{background:#fff8e3;border-radius:8px;padding:10px 14px}.for{margin-top:6px}.for+.for{margin-top:10px}
.evidence{display:flex;flex-wrap:wrap;gap:12px}figure{margin:0;flex:1 1 320px;max-width:100%}figure.wide{flex-basis:100%}figure.tall{flex:0 1 220px}img{max-width:100%;max-height:560px;display:block;border:1px solid var(--line);border-radius:6px}figcaption{font-size:13px;color:var(--soft);margin-top:4px}
.boxes{list-style:none;padding:0}.boxes>li{padding-left:26px;position:relative}.boxes>li::before{content:"";position:absolute;left:2px;top:.38em;width:13px;height:13px;border:1.5px solid var(--soft);border-radius:3px}
.checklist{margin-bottom:24px}.checklist h3{margin-bottom:6px}.checklist .boxes>li{break-inside:avoid;margin-bottom:10px}
@page{size:A4;margin:14mm 13mm 16mm;@bottom-right{content:counter(page) " / " counter(pages);font:9pt system-ui;color:#5a616b}}
@media print{body{font-size:9.5pt}h1{font-size:19pt}h2{font-size:14pt}h3{font-size:11.5pt}h4,.where,figcaption{font-size:8.5pt}table{font-size:8.5pt}th,td{padding:5px 6px}td.at{min-width:0}td.what{min-width:150px}.badge{font-size:8.5pt;padding:1px 7px}.now,.fix,.risks{padding:8px 12px}main{max-width:none;padding:0}h2{break-after:avoid;margin-top:24px}.card{break-inside:avoid;padding:12px 14px}.card>*+*{margin-top:10px}.card.long{break-inside:auto}.card header,.checklist h3{break-after:avoid}img{max-height:72mm}.card header,.now,.fix,.risks,.accept,figure,tr,.rules div,.stats div{break-inside:avoid}.scroll{overflow:visible}a{color:inherit;text-decoration:none}thead{display:table-header-group}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}figure.tall{flex-basis:46mm}}
</style></head><body><main>
<h1>${inline(data.title)}</h1>${data.summary ? `<p class="lead">${inline(data.summary)}</p>` : ''}
${list(data.about).length ? `<dl>${data.about.map(([term, value]) => `<div><dt>${escape(term)}</dt><dd>${inline(value)}</dd></div>`).join('')}</dl>` : ''}
<div class="stats"><div><b>${data.findings.length}</b>${t.findings}</div><div><b>${count((f) => ['critical', 'high'].includes(f.priority))}</b>${t.urgent}</div>${teams.map((team) => `<div><b>${count((f) => f.fix[team])}</b>${escape(t.forTeam.replace('{team}', team))}</div>`).join('')}</div>
${section(t.rules, list(data.rules).length && `<div class="rules">${data.rules.map((rule) => `<div><b>${inline(rule.title)}</b>${inline(rule.text)}</div>`).join('')}</div>`)}
${section(t.works, list(data.works).length && bullets(data.works))}
${section(t.summary, `<div class="scroll">${table([t.id, ...(times ? [t.time] : []), t.where, t.finding, t.priority, ...(sizes ? [t.size] : []), ...teams], data.findings.map((f) => [link(f.id), ...(times ? [escape(f.time ?? '')] : []), ['at', inline(f.where)], ['what', inline(f.title)], badge(f), ...(sizes ? [escape(f.size ?? '')] : []), ...teams.map((team) => ['tick', f.fix[team] ? '✓' : ''])]))}</div>`)}
${section(t.order, list(data.order).length && `<ol>${data.order.map((step) => `<li><b>${inline(step.name)}</b> ${step.findings.map(link).join(', ')}${step.goal ? `<br>${inline(step.goal)}` : ''}</li>`).join('')}</ol>`)}
${section(t.decisions, list(data.decisions).length && `<div class="scroll">${table([t.id, t.decisions, t.options, t.affects], data.decisions.map((d) => [escape(d.id), inline(d.question), bullets(d.options), list(d.findings).map(link).join(', ')]))}</div>`)}
${section(t.details, data.findings.map(card).join('\n'))}
${section(t.checklists, teams.filter((team) => data.findings.some((f) => f.fix[team])).map((team) => `<div class="checklist"><h3>${escape(team)}</h3><ul class="boxes">${data.findings.filter((f) => f.fix[team]).sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority)).map((f) => `<li>${link(f.id)} ${badge(f)} <b>${inline(f.title)}</b>${bullets(f.fix[team])}</li>`).join('')}</ul></div>`).join(''))}
${section(t.later, list(data.later).length && bullets(data.later))}
${section(t.notChecked, list(data.notChecked).length && bullets(data.notChecked))}
</main></body></html>\n`;
}

function markdown(data, t) {
  const cell = (text) => String(text ?? '').replaceAll('|', '\\|').replaceAll('\n', '<br>');
  const items = (value, mark = '-') => list(value).map((item, i) => `${mark === '1' ? `${i + 1}.` : mark} ${item}`).join('\n');
  const text = (value) => (Array.isArray(value) ? items(value, '1') : value);
  const out = [`# ${data.title}`, data.summary, items(list(data.about).map(([term, value]) => `${term}: **${value}**`))];
  if (list(data.rules).length) out.push(`## ${t.rules}`, items(data.rules.map((rule) => `**${rule.title}** ${rule.text}`)));
  if (list(data.works).length) out.push(`## ${t.works}`, items(data.works));
  out.push(`## ${t.summary}`, [`| ${[t.id, t.time, t.where, t.finding, t.priority, ...data.teams].join(' | ')} |`, `|${'---|'.repeat(5 + data.teams.length)}`,
    ...data.findings.map((f) => `| ${[f.id, f.time, f.where, f.title, t[f.priority], ...data.teams.map((team) => (f.fix[team] ? '✓' : ''))].map(cell).join(' | ')} |`)].join('\n'));
  if (list(data.order).length) out.push(`## ${t.order}`, items(data.order.map((step) => `**${step.name}** (${step.findings.join(', ')})${step.goal ? `: ${step.goal}` : ''}`), '1'));
  if (list(data.decisions).length) out.push(`## ${t.decisions}`, ...data.decisions.map((d) => `**${d.id}. ${d.question}** (${t.affects}: ${list(d.findings).join(', ') || '–'})\n\n${items(d.options)}`));
  out.push(`## ${t.details}`);
  for (const f of data.findings) {
    out.push(`### ${f.id}. ${f.title}`, [`**${t[f.priority]}**`, f.time, f.where, f.size && `${t.size} ${f.size}`, f.confidence && t[f.confidence]].filter(Boolean).join(' · '),
      `**${t.now}**`, text(f.now), ...(f.why ? [`**${t.why}**`, text(f.why)] : []), ...list(f.evidence).map((e) => `![${(e.caption ?? '').replace(/[[\]]/g, '')}](${e.file})\n\n${e.caption ?? ''}`),
      `**${t.fix}**`, ...data.teams.filter((team) => f.fix[team]).map((team) => `${team}:\n\n${items(f.fix[team])}`), ...(f.risks ? [`**${t.risks}**`, items(f.risks)] : []), `**${t.accept}**`, items(f.accept, '- [ ]'));
  }
  if (list(data.later).length) out.push(`## ${t.later}`, items(data.later));
  if (list(data.notChecked).length) out.push(`## ${t.notChecked}`, items(data.notChecked));
  return `${out.filter(Boolean).join('\n\n')}\n`;
}

await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, allowNegative: true, options: { out: { type: 'string' }, check: { type: 'boolean' }, pdf: { type: 'boolean', default: true }, browser: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) {
    throw new UserError(error.message);
  }
  const { values, positionals: [file] } = parsed;
  if (values.help || !file) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (error) { throw new UserError(`Cannot read ${file}: ${error.message}`); }
  const folder = path.dirname(path.resolve(file));
  const out = path.resolve(values.out ?? folder);
  const { errors, warnings } = check(data, folder);
  for (const line of warnings) console.error(`! ${line}`);
  for (const line of errors) console.error(`✖ ${line}`);
  if (errors.length) return 1;
  if (values.check) { console.log(`${data.findings.length} findings, complete.`); return 0; }

  const t = { ...LABELS.en, ...LABELS[data.language], ...data.labels };
  const browser = await launch({ browser: values.browser });
  try {
    const page = await browser.newPage({ width: 794, height: 1123 });
    await prepareEvidence(page, data, folder, out);
    fs.writeFileSync(path.join(out, 'report.html'), html(data, t));
    fs.writeFileSync(path.join(out, 'report.md'), markdown(data, t));
    if (values.pdf) {
      await page.goto(path.join(out, 'report.html'));
      await page.setView({ media: 'print', width: 695 }); // what is left of A4 between the margins
      // A card taller than a page has to break somewhere; every other card stays in one piece.
      await page.evaluate(() => { for (const card of document.querySelectorAll('.card')) if (card.offsetHeight > 1000) card.classList.add('long'); });
      await page.pdf({ path: path.join(out, 'report.pdf') });
    }
  } finally {
    await browser.close();
  }
  console.log(`→ ${['report.html', values.pdf && 'report.pdf', 'report.md'].filter(Boolean).map((name) => path.relative(process.cwd(), path.join(out, name))).join(', ')}`);
  return 0;
});
