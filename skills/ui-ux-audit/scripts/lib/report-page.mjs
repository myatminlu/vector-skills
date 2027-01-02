/**
 * How the audit report looks. From one findings.json come either one paper for everybody, or two: one for those who decide
 * (what happens today beside what will happen, and what they have to answer) and one for those who build (where, how to
 * see it, what to change, how to check it). report.mjs builds them, report-turn.mjs turns their pages.
 */

import { byTheme, dateWords, dayWords, isCode, laterOnes, list, newOrder, PARTS, PRIORITIES, quoted, spanWords, todayFirst, waitsFor } from './report-words.mjs';
import { PAPER } from './report-turn.mjs';

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * Burmese has spaces between phrases, not between words, and a browser may end a line inside a word. So every phrase
 * stays whole, except one that is longer than the line. A number stays with its unit, a Latin word with its particle.
 */
function phrases(text) {
  const parts = text.split(/( +)/);
  for (let i = 2; i < parts.length;) {
    const [before, after] = [parts[i - 2], parts[i]];
    if ((/[\d\u1040-\u1049]$/.test(before) && /^[\d\u1000-\u102a\u1040-\u1049]/.test(after)) || (/[A-Za-z]$/.test(before) && /^(ကို|က|မှာ|နဲ့|ရဲ့|ထဲ|သို့)/.test(after))) parts.splice(i - 2, 3, parts.slice(i - 2, i + 1).join(''));
    else i += 2;
  }
  return parts.map((part) => (/[\u1000-\u109f]/.test(part) ? `<w-p>${part}</w-p>` : part)).join('');
}

/** A line never ends between a number and its unit or inside a ratio: "16 px", "2.5 : 1", "08:30 – 17:15". */
const together = (text) => text.replace(/(\d) (?=(?:px|pt|dp|sp|ms|s|h|min|mm|cm|m|km|kB|KB|MB|GB|Ks|fps|%|°C)(?![\p{L}\d-]))/gu, '$1\u00a0').replace(/(\d) ([:×–]) (?=\d)/g, '$1\u00a0$2\u00a0');

const inline = (text) => together(escape(text))
  .replace(/``([^`]+)``|`([^`]+)`/g, (_, code, words) => (code || isCode(words) ? `<code>${code ?? words}</code>` : `<q-l>“${words}”</q-l>`))
  .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>')
  .replace(/(<[^>]*>)|([^<]+)/g, (_, tag, words) => tag ?? (/[\u1000-\u109f]/.test(words) ? phrases(words) : words));
const block = (value) => (Array.isArray(value) && value.length > 1 ? `<ol>${value.map((item) => `<li>${inline(item)}</li>`).join('')}</ol>` : `<p>${inline(list(value)[0] ?? '')}</p>`);
const bullets = (items) => `<ul>${list(items).map((item) => `<li>${inline(item)}</li>`).join('')}</ul>`;

/**
 * The look is that of a printed report: one grid with the labels hanging on the left, thin rules, white space, type in
 * two weights, and one colour that means "here is the trouble". No tinted boxes, stripes, pills or shadows: they shout
 * at every finding equally, and a page made of them looks as if nobody had designed it.
 */
const CSS = `
:root{--ink:#1a1a1a;--soft:#5c5c5c;--line:#d2d2d2;--trouble:#c1002f;--label:10.5rem;--gap:2rem;--body:"Source Sans 3","Helvetica Neue",Arial,"Noto Sans","Noto Sans Myanmar","Myanmar Text","Myanmar Sangam MN",sans-serif}
*{box-sizing:border-box}
html{font-size:calc(17px*var(--size,1));-webkit-text-size-adjust:100%}
body{margin:0;color:var(--ink);background:#fff;font:1rem/1.5 var(--body);line-height:max(1.5,var(--text,0));overflow-wrap:break-word}
main{max-width:62rem;margin:0 auto;padding:4rem 2rem 6rem}
h1,h2,h3,h4,b,th{font-weight:600}h1,h2,h3,h4,p{margin:0}
.title{display:flex;justify-content:space-between;align-items:start;gap:2rem;margin-bottom:2rem}.title img{max-width:11rem;max-height:3.6rem;flex:none}h1{font-size:calc(2.3rem*var(--size,1)*var(--size,1));line-height:max(1.15,var(--title,0));letter-spacing:var(--track,-.015em);text-wrap:balance}h2{font-size:1.4rem;line-height:max(1.3,var(--title,0));margin-bottom:1.1rem}h3{font-size:1.18rem;line-height:max(1.35,var(--title,0));text-wrap:pretty}h4,.k{font-size:1rem;font-weight:600;line-height:inherit}article .k{font-weight:400;color:var(--soft)}
section{margin-top:3.5rem;padding-top:.8rem;border-top:2px solid}.end+.end{margin-top:1.3rem;border-top:1px solid var(--line)}.end h2{font-size:1rem;line-height:inherit;margin:0}
ul,ol,dl,dd{margin:0;padding:0;list-style:none}li{position:relative;padding-inline-start:1.15rem}li+li{margin-top:.3rem}ul>li::before{content:"–";position:absolute;inset-inline-start:0}ol{counter-reset:n}ol>li{counter-increment:n;padding-inline-start:1.4rem}ol>li::before{content:counter(n) ".";position:absolute;inset-inline-start:0}
.done>li{padding-inline-start:1.6rem}.done>li::before{content:"";inset-inline-start:0;top:calc((max(1.6,var(--text,0)) - .78)*.5em);width:.78em;height:.78em;border:1px solid}
a{color:inherit;text-underline-offset:.2em;text-decoration-thickness:1px}td a,.refs a{display:inline-block;min-width:1.6rem;padding:.15rem 0}td:has(a+a){min-width:5.6rem}.no+td a{margin:-.15rem 0}.done a{padding:.25rem 0}td a,.refs a,.done a{text-decoration-color:var(--line)}
w-p{display:inline-block;max-width:100%;text-decoration:inherit}
code{font:.88em ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow-wrap:anywhere;direction:ltr;unicode-bidi:isolate}
small,.soft,figcaption,th{color:var(--soft)}small,.meta,figcaption,table,.note{font-size:.9rem}th{font-size:.85rem}
.row{display:grid;grid-template-columns:var(--label) minmax(0,1fr);column-gap:var(--gap)}.row>:last-child{max-width:44rem}.row+.row{margin-top:.9rem}.k .soft{display:block;font-weight:400;font-size:.9rem}
.row.answers{margin-top:1.8rem}.row.answers>:last-child{max-width:none}.answers dt,.answers dd{max-width:44rem}.answers dl>div{padding:.55rem 0;border-top:1px solid var(--line)}.answers dl>div:first-child{border-top:0;padding-top:0}.answers dt{font-weight:600}
.subtitle{color:var(--soft);margin-top:.5rem}.lead{font-size:1.18rem}.lead p+p{margin-top:.6rem}
.facts{margin-top:2.2rem}.facts .row{padding:.35rem 0;border-top:1px solid var(--line);margin:0}.facts .row:last-child{border-bottom:1px solid var(--line)}
.critical{color:var(--trouble)}.critical,.high{font-weight:600}.low{color:var(--soft)}
table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}th,td{text-align:start;vertical-align:top;padding:.45rem 1.2rem .45rem 0;border-bottom:1px solid var(--line)}th:last-child,td:last-child{padding-inline-end:0}thead th{border-bottom-color:currentColor;color:var(--ink);white-space:nowrap}
.no{width:1%;padding-inline-end:1rem;white-space:nowrap}.team{width:1%;white-space:nowrap;padding-inline-end:1rem}.team i{display:inline-block;width:.5em;height:.5em;border-radius:50%;background:var(--ink)}
.group th{padding-top:1.5rem;font-weight:400;font-size:.9rem;border-bottom-color:var(--ink)}.group b{margin-inline-end:.6rem;color:var(--ink)}.group .critical{color:var(--trouble)}.group:first-child th{padding-top:.7rem}
.note{color:var(--soft);margin-top:.8rem}.stop{margin-top:1.1rem}.row+table,table+.figures{margin-top:.9rem}.box{display:inline-block;width:.8em;height:.8em;border:1px solid;vertical-align:-.05em}td.box-in{width:1%;text-align:end}th.box-in{text-align:end}
.decide td p{margin-top:.3rem}.decide th,.decide td{padding-inline-end:1rem}.decide .yours{width:19%;border-inline-start:1px solid var(--line);padding-inline-start:.8rem;color:var(--soft)}.decide td.yours{height:4.6rem}.paper{display:none}
article{border-top:1px solid var(--ink);padding-top:.9rem;margin-top:3rem;display:flow-root}article>*+*,.head+*{margin-top:.9rem}h2+article{margin-top:0}article table{margin:.1rem 0}ol+table{margin-top:.6rem}
.two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:1.8rem;margin-inline-start:calc(var(--label) + var(--gap))}.two :is(h3,h4)+*,.two .figures{margin-top:.25rem}.two.all{margin-inline-start:0}.row+.two{margin-top:1.1rem}section>h3{margin:2rem 0 .3rem}h2+h3{margin-top:0}.two p+.figures,.two ol+.figures{margin-top:.7rem}.two .figures{display:block;margin-inline-start:0}.two figure+figure{margin-top:.9rem}.two .today{color:var(--trouble)}.two p+p{margin-top:.4rem}
.number{font-size:1.9rem;line-height:1.05;font-weight:600;font-variant-numeric:tabular-nums}.number+*{display:block;margin-top:.35rem;font-size:.9rem}.meta{color:var(--soft);margin-top:.3rem}.proof{margin-top:.5rem}
.by{display:grid;grid-template-columns:6.5rem minmax(0,1fr);column-gap:1.2rem}.by+.by{margin-top:.7rem}.by>:first-child{color:var(--soft)}
.figures{--high:24rem;display:flex;flex-wrap:wrap;gap:1.1rem 1.5rem;margin-inline-start:calc(var(--label) + var(--gap))}.figures.full{margin-inline-start:0}.figures:has(.tall){--high:32rem}
figure{margin:0;flex:calc(1/var(--shape)) 1 0;min-width:0;max-width:calc(min(var(--own)*1.1px,var(--high)/var(--shape))*var(--fit,1))}figure.wide{flex:0 0 100%}figure img{display:block;width:100%;height:auto;border:1px solid #b5b5b5}figcaption{margin-top:.45rem}figcaption b{unicode-bidi:isolate;color:var(--ink);margin-inline-end:.6rem;white-space:nowrap}
.side{float:inline-end;width:17rem;margin-inline-start:var(--gap);margin-bottom:.6rem}.side:has(.tall){width:14.5rem}.side figure{max-width:none}.side figure+figure{margin-top:.9rem}
.plan td{padding-block:.38rem}.scale{width:52%;position:relative}.scale div{display:flex}.scale span{flex:1 1 0;min-width:0;padding-inline-end:.35rem;white-space:normal;font-weight:400}.scale .goal{padding:0;text-align:end;color:var(--trouble);font-weight:600}.scale i,.scale b{position:absolute}.scale i{top:0;bottom:0;border-inline-start:1px solid var(--line)}i.goal{border-color:var(--trouble)}.scale b{top:.72rem;height:.7rem;background:var(--ink)}.scale .wait{background:#fff;border:1.5px solid}
@media screen and (min-width:46.01rem) and (max-width:66rem){:root{--label:8rem;--gap:1.4rem}.by{grid-template-columns:minmax(0,1fr);row-gap:.1rem}.side{width:14rem}.side:has(.tall){width:12rem}}
@media screen and (max-width:46rem){main{padding:2rem 1.15rem 4rem}h1{font-size:1.8rem}.row,.by,.two{grid-template-columns:minmax(0,1fr)}.two{margin-inline-start:0;row-gap:1.1rem}.facts .row>:first-child,.answers>.k{color:var(--soft);font-size:.9rem;font-weight:400}.answers>.k{margin-bottom:.35rem}.figures{margin-inline-start:0}.figures figure{min-width:min(100%,9.5rem)}.side{float:none;margin:.9rem 0 0;max-width:100%}.k .soft{display:inline;margin-inline-start:.5rem}
 table,tbody,tr,td,.group th{display:block;width:auto}thead{display:none}tr{padding:.7rem 0;border-bottom:1px solid var(--line)}td{border:0;padding:.1rem 0}.team:has(i){display:none}.plan td{padding-block:0}.plan .scale{width:auto;height:1.2rem}.plan .scale b{top:.35rem}td[data-head]:not(:empty)::before{content:attr(data-head) ": ";color:var(--soft)}td.box-in{width:auto;text-align:start}.decide .yours{width:auto;height:auto!important;border:0;padding-inline-start:0}td:empty{display:none}.group{padding:0}.no{font-weight:600}tr:has(>td.no){display:grid;grid-template-columns:minmax(1.1rem,auto) minmax(0,1fr);column-gap:.5rem}tr:has(>td.no)>:not(.no){grid-column:2}}
@media(pointer:coarse){td a,.refs a{min-width:2.6rem;padding:.65rem 0}.no+td a{margin:-.65rem 0}.done a{padding:.6rem 0}.done>li+li{margin-top:1.15rem}}
@media print{*{print-color-adjust:exact;-webkit-print-color-adjust:exact}:root{--label:26mm;--gap:5mm}html{font-size:calc(10pt*var(--size,1))}body{line-height:max(1.42,var(--text,0) - .05)}
 main{max-width:none;padding:0}a{text-decoration:none}td a{min-width:1.7em;padding:0}.refs a{min-width:0;padding:0}.refs a:not(:last-child)::after{content:var(--comma,",")}.no+td a{margin:0}section{margin-top:10mm}.end+.end{margin-top:4mm}article{margin-top:7mm;padding-top:.7rem}li+li{margin-top:.18rem}.by+.by{margin-top:.5rem}.row>:last-child{max-width:none}article>*+*,.head+*,.row+.row{margin-top:.62rem}
 .paper{display:table-cell;width:1%;text-align:end}.two{column-gap:7mm}.decide td.yours{height:17mm}
 .row.answers{margin-top:6mm}.facts{margin-top:7mm}.facts .row{margin:0}
 h1,h2,.head,thead,.group,section>h3{break-after:avoid}section>h3{margin-top:7mm}h1,h2,.head,tr,figure,li,.row,.by,.side,.whole{break-inside:avoid}.row:has(.by+.by,li+li+li+li){break-inside:auto}thead{display:table-header-group}.turn{break-before:page;margin-top:0!important}.k[data-of]::before{content:attr(data-of) " · "}
 .done>li::before{top:calc((max(1.4,var(--text,0) - .05) - .78)*.5em)}
 .by{grid-template-columns:18mm minmax(0,1fr);column-gap:4mm}.figures{--high:62mm;gap:4mm 5mm}.figures:has(.tall){--high:84mm}.figures figure{min-width:min(44mm*var(--fit,1),100%)}.figures figure.tall{min-width:min(36mm*var(--fit,1),100%)}.side{width:calc(56mm*var(--fit,1));margin-inline-start:7mm}.side:has(.tall){width:calc(44mm*var(--fit,1))}
 .two .figures{--high:62mm}.two .figures:has(.tall){--high:78mm}.two.all .figures:has(.tall){--high:104mm}.worklist .figures{--high:46mm}.worklist .figures:has(.tall){--high:66mm}}
`;

/**
 * Letters with marks above and below: the least height of a line in titles and in texts (languages.md has the
 * measurements), and how much smaller the letters are set because they look larger. All others are set like English.
 */
const TALL = { my: [1.65, 1.85, 0.91], km: [1.7, 1.9, 0.91], lo: [1.65, 1.85, 0.91], th: [1.55, 1.8, 0.91], ml: [1.55, 1.7], bo: [2.4, 2.4] };
for (const language of ['ar', 'fa', 'ur', 'ps', 'ckb', 'ug', 'sd']) TALL[language] = [1.6, 1.8];
for (const language of ['hi', 'mr', 'ne', 'bn', 'ta', 'te', 'kn', 'gu', 'pa', 'si']) TALL[language] = [1.45, 1.65];
const FROM_THE_RIGHT = /^(?:ar|fa|he|ur|ps|ckb|ug|sd|dv|yi)\b/;

const DAY = 864e5;
const dayOf = (text) => Date.parse(`${text}T00:00:00Z`);
/** The weeks until a date: who works when, what waits for others, and where the date to meet stands. The dates stand there in words too. */
function timeline(plan, t, language, inline) {
  const steps = plan.steps.map((step) => ({ ...step, start: dayOf(step.from ?? step.to), end: dayOf(step.to ?? step.from) + DAY }));
  const people = steps.some((step) => step.who);
  const goal = plan.to && dayOf(plan.to) + DAY;
  const first = Math.min(...steps.map((step) => step.start));
  const last = Math.max(goal || 0, ...steps.map((step) => step.end));
  const place = (time) => `${(((time - first) / (last - first)) * 100).toFixed(2)}%`;
  const every = [1, 2, 7, 14, 28, 56].find((days) => (last - first) / DAY / days <= 8) ?? 112;
  const marks = [];
  // From a week on the lines stand on Mondays.
  for (let time = first + (every < 7 ? 0 : ((8 - new Date(first).getUTCDay()) % 7) * DAY); time < last - every * DAY * 0.3; time += every * DAY) marks.push(time);
  const lines = marks.map((time) => `<i style="inset-inline-start:${place(time)}"></i>`).join('') + (goal ? `<i class="goal" style="inset-inline-start:calc(${place(goal)} - 1px)"></i>` : '');
  const day = (time) => escape(dateWords(time, language));
  // The month once: "26 Dec", "28", "30", "1 Jan". A span may turn only after its dash.
  const month = (time) => new Date(time).getUTCMonth();
  const mark = (time, before) => (before !== undefined && month(before) === month(time) ? dayWords(time, language) : day(time));
  const span = (from, to) => { const words = escape(spanWords(from, to, language)); return words.replaceAll(' ', '\u00a0').replace(/\u00a0–\u00a0/, month(from) === month(to) ? '\u00a0–\u00a0' : '\u00a0– '); };
  // The dates stand in the flow, each as wide as the time until the next one: long month names and enlarged text wrap instead of covering their neighbour.
  const dates = [];
  let reached = first;
  const until = (time, text = '', kind = '') => {
    if (time > reached) dates.push(`<span${kind} style="flex-grow:${Math.round((time - reached) / DAY * 2) / 2}">${text}</span>`);
    reached = Math.max(reached, time);
  };
  const named = marks.filter((time) => !goal || goal - time > (last - first) * 0.24);
  until(named[0] ?? first);
  named.forEach((time, i) => until(named[i + 1] ?? (goal ? (time + goal) / 2 : last), mark(time, named[i - 1])));
  if (goal) until(goal, day(goal - DAY), ' class="goal"');
  until(last);
  return `<table class="plan"><thead><tr><th>${escape(t.task)}</th>${people ? `<th>${escape(t.who)}</th>` : ''}<th>${escape(t.when)}</th><th class="scale"><div>${dates.join('')}</div></th></tr></thead><tbody>${steps.map((step) => `<tr><td>${inline(step.what)}</td>${people ? `<td>${inline(step.who ?? '')}</td>` : ''}<td class="days">${span(step.start, step.end - DAY)}</td><td class="scale">${lines}<b${step.wait ? ' class="wait"' : ''} style="inset-inline-start:${place(step.start)};width:${(((step.end - step.start) / (last - first)) * 100).toFixed(2)}%"></b></td></tr>`).join('')}</tbody></table>
<p class="note">${[plan.note && inline(plan.note), goal && `${day(goal - DAY)}: ${inline(t.goal)}${t.stop}`, steps.some((step) => step.wait) && `${inline(t.waiting[0].toUpperCase() + t.waiting.slice(1))}${t.stop}`].filter(Boolean).join(' ')}</p>`;
}

/** "**Title** – text" becomes a label and its text, so that a list of remarks can be read down its left edge. */
const labelled = (item) => (typeof item === 'string' ? item.match(/^\*\*([^*]+)\*\*\s*(?:[—–:-]\s*)?([\s\S]+)$/)?.slice(1) : item.title ? [item.title, item.text] : null);

/** "kind" is report (one paper for everybody), owners or worklist. */
export function page(data, t, { kind = 'report', fonts = '', family, logo, below = [], paper = PAPER.a4 } = {}) {
  const { teams } = data;
  const language = data.language ?? 'en';
  const paperTitle = kind === 'worklist' ? data.worklist : data;
  const word = (f) => `<span class="${f.priority}">${escape(t[f.priority])}</span>`;
  const link = (id) => `<a href="#f-${escape(id)}">${escape(id)}</a>`;
  const links = (ids) => ids.map(link).join(' ');
  const linked = (f) => `<a href="#f-${escape(f.id)}">${inline(f.title)}</a>`;
  // "level": 4 inside a finding, 3 right under the title of a section, none for the facts under the title of the report.
  const row = (label, body, { extra = '', level = 4 } = {}) => `<div class="row${extra}"><${level ? `h${level}` : 'p'} class="k">${label}</${level ? `h${level}` : 'p'}><div>${body}</div></div>`;
  const section = (title, body, look) => (body ? `<section${look ? ` class="${look}"` : ''}><h2>${inline(title)}</h2>${body}</section>` : '');
  const rows = (items) => items.map(([title, body]) => row(inline(title), body, { level: 3 })).join('');
  /** heads: texts, or [text, class]; lines: rows of cells, each a text of HTML or [HTML, class or attributes]. A group is a line with one text. */
  const table = (heads, lines, look = '') => {
    // On a small screen a line becomes a block, and every cell but the number and the name says what it is.
    const named = [heads[0]].flat()[0] ? 0 : 1;
    const cell = (tag, value, i) => { const [body, more = ''] = Array.isArray(value) ? value : [value]; const name = [heads[i]].flat()[0]; return `<${tag}${tag === 'td' && i > named && name ? ` data-head="${escape(name)}"` : ''}${more && ` ${more}`}>${body}</${tag}>`; };
    return `<table${look && ` class="${look}"`}>${heads.some((head) => [head].flat()[0]) ? `<thead><tr>${heads.map((head, i) => cell('th', Array.isArray(head) ? [escape(head[0]), head[1]] : escape(head), i)).join('')}</tr></thead>` : ''}<tbody>${lines.map((line) => (typeof line === 'string' ? `<tr class="group"><th colspan="${heads.length}">${line}</th></tr>` : `<tr>${line.map((value, i) => cell('td', value, i)).join('')}</tr>`)).join('')}</tbody></table>`;
  };
  const NO = 'class="no"';
  const TICK = ['<i class="box"></i>', 'class="box-in"'];
  const places = (items) => table([t.where, t.now, t.fix], items.map((item) => [inline(item.where), inline(item.now ?? ''), inline(item.fix ?? '')]));
  /** Numbers side by side: the first line of the list is the head. */
  const numbers = ([head, ...lines]) => table(head.map(String), lines.map((line) => line.map((value) => inline(String(value)))));
  const remarks = (items) => {
    const entries = list(items);
    if (!entries.length) return '';
    const split = entries.map(labelled);
    if (split.every(Boolean)) return rows(split.map(([title, text]) => [title, `<p>${inline(text)}</p>`]));
    return `<div class="row"><div></div>${bullets(entries.map((item, i) => split[i]?.join(': ') ?? item))}</div>`;
  };
  // The short lists at the end hang on their titles, so that they do not take a page each.
  const closing = (title, items) => (list(items).length ? `<section class="end"><div class="row"><h2>${inline(title)}</h2><div>${bullets(list(items).map((item) => labelled(item)?.join(': ') ?? (typeof item === 'string' ? item : [item.quote && `“${item.quote}”`, item.time && `(${item.time})`, item.text ?? item.why].filter(Boolean).join(' '))))}</div></div></section>` : '');
  const ticks = (items) => `<ul class="done">${list(items).map((item) => `<li>${inline(item)}</li>`).join('')}</ul>`;

  let shown = 0;
  const figures = (items) => list(items).map((e) => {
    shown += 1;
    // Nobody refers to a picture by its number in the paper for those who decide, so there the messages name its caption.
    const name = kind === 'owners' ? `“${String(e.caption ?? e.image).replaceAll('`', '')}”` : `${t.figure} ${shown}`;
    return `<figure class="${e.tall ? 'tall' : e.wide || e.own > 760 ? 'wide' : ''}" data-name="${escape(name)}" style="--own:${Math.round(e.own)};--shape:${(e.height / e.width).toFixed(3)}"><img src="${e.data}" width="${Math.round(e.width)}" height="${Math.round(e.height)}" alt="${escape(String(e.caption ?? '').replaceAll('`', ''))}"><figcaption>${kind === 'owners' ? '' : `<b>${escape(name)}</b>`}${inline(e.caption ?? '')}</figcaption></figure>`;
  }).join('');
  // Only a picture of a whole window needs the full width of the page.
  const gallery = (items) => (list(items).length ? `<div class="figures${items.some((e) => e.own > 760) ? ' full' : ''}">${figures(items)}</div>` : '');

  /** For those who build: the place, what happens, why, what to change, how to check it. */
  const order = (f) => {
    const pictures = list(f.evidence);
    // Upright pictures stand beside the text, unless that needs more paper. A low strip would be tiny there.
    const beside = pictures.length > 0 && pictures.every((e) => e.tall || (e.own < 460 && e.height > 0.6 * e.width)) && !f.places && !f.table && !below.includes(String(f.id));
    const said = f.quote && quoted(f.quote);
    const sure = list(f.confidence).map((name) => t[name]).join(t.comma);
    const proof = f.proof ? `<p class="meta proof">${inline(`${sure ? `${sure[0].toUpperCase()}${sure.slice(1)}: ` : ''}${f.proof}`)}</p>` : '';
    const own = teams.filter((team) => f.fix[team]);
    const orders = own.length > 1 ? own.map((team) => `<div class="by"><span>${escape(team)}</span>${bullets(f.fix[team])}</div>`).join('') : bullets(f.fix[own[0]]);
    const waits = kind === 'worklist' ? waitsFor(data, f.id) : [];
    return `<article id="f-${escape(f.id)}">
<div class="row head"><div><div class="number">${escape(f.id)}</div>${word(f)}</div><div><h3>${inline(f.title)}</h3><p class="meta">${[inline(f.where), f.time && escape(f.time), f.source && escape(t[f.source]), !proof && escape(sure), f.change && `<code>${escape(f.change)}</code>`, waits.length && `${escape(t.decisions)}: ${escape(waits.join(t.comma))}`].filter(Boolean).join(' · ')}</p></div></div>
${beside ? `<div class="side">${figures(pictures)}</div>` : ''}
${said ? row(`${escape(t.quote)}${said.time ? ` <span class="soft">${escape(said.time)}</span>` : ''}`, `<p>“${inline(said.text)}”</p>`) : ''}
${row(escape(t.now), `${f.now ? block(f.now) : ''}${f.places ? places(f.places) : ''}${f.table ? numbers(f.table) : ''}${proof}`, { extra: ' now' })}
${beside ? '' : gallery(pictures)}
${f.why ? row(escape(t.why), block(f.why)) : ''}
${f.cause ? row(escape(t.cause), block(f.cause)) : ''}
${row(`${escape(t.fix)}${teams.length > 1 && own.length === 1 ? ` <span class="soft">${escape(own[0])}</span>` : ''}`, orders)}
${f.risks ? row(escape(t.risks), bullets(f.risks)) : ''}
${f.cases ? row(escape(t.cases), bullets(f.cases)) : ''}
${row(escape(t.accept), ticks(f.accept))}
</article>`;
  };

  /** For those who decide: how it is today beside how it will be, each with its picture. */
  const pair = (f) => {
    // Side by side only where both sides have a picture that can be read at half the width. All others stand below.
    const pictures = list(f.evidence);
    const slim = pictures.filter((e) => e.own <= 560 || e.height >= 0.7 * e.width);
    const beside = slim.some((e) => e.after) && slim.some((e) => !e.after) ? slim : [];
    const column = (title, look, words, own) => `<div><h4${look}>${escape(title)}</h4>${block(words)}${own.length ? `<div class="figures">${figures(own)}</div>` : ''}</div>`;
    const waits = waitsFor(data, f.id);
    return `<article id="f-${escape(f.id)}">
<div class="row head"><div><div class="number">${escape(f.id)}</div></div><div><h3>${inline(f.title)}</h3>${waits.length ? `<p class="meta">${escape(t.youDecide)}: ${waits.map((id) => `<a href="#d-${escape(id)}">${escape(id)}</a>`).join(t.comma)}</p>` : ''}</div></div>
<div class="two now">${column(t.today, ' class="today"', f.today ?? f.now ?? f.why, beside.filter((e) => !e.after))}${column(t.after, '', f.after, beside.filter((e) => e.after))}</div>
${f.table ? `<div class="row"><div></div>${numbers(f.table)}</div>` : ''}
${gallery(pictures.filter((e) => !beside.includes(e)))}
</article>`;
  };

  const late = laterOnes(data);
  const [first, second] = [data.findings.filter((f) => !late.has(String(f.id))), data.findings.filter((f) => late.has(String(f.id)))];
  const byId = new Map(data.findings.map((f) => [String(f.id), f]));
  const sizes = data.findings.some((f) => f.size);
  const chosen = data.checklists && teams.filter((team) => data.findings.some((f) => f.fix[team]));
  const affects = (d) => (list(d.findings).length ? `<p class="soft refs">${escape(t.affects)}: ${links(d.findings)}</p>` : '');
  const stepName = (name) => inline(String(name).replace(/^(step|အဆင့်)\s*[\d၀-၉]+\s*[—–:.။-]*\s*(?=\S)/i, ''));
  // On paper nobody can follow a link, so the address stands there.
  const sources = list(data.sources).map((source) => (typeof source === 'string' ? source : `${source.title}: [${source.url.replace(/^https?:\/\/(www\.)?|\/$/g, '')}](${source.url})`));

  const write = {
    worst: () => {
      const mended = list(data.worst).some((item) => item.fix);
      return section(t.worst, list(data.worst).length && table(mended ? [['', NO], t.today, t.fix] : ['', ''], data.worst.map((item) => [[links(list(item.finding ?? item.findings)), NO], inline(item.text ?? item), ...(mended ? [inline(item.fix ?? '')] : [])]), 'worst'), 'whole');
    },
    /** A page that they want to change, as a whole: today beside afterwards, the new order of its parts, every text that is replaced. */
    pages: () => list(data.pages).map((one) => {
      const pictures = todayFirst(one.evidence);
      const side = (title, look, own) => `<div><h3${look}>${escape(title)}</h3><div class="figures">${figures(own)}</div></div>`;
      const both = pictures.some((e) => e.after) && pictures.some((e) => !e.after);
      const named = list(one.texts).some((item) => item.finding);
      return section(one.title ?? t.pages, [
        one.text && `<div class="row"><div></div><div>${block(one.text)}</div></div>`,
        both ? `<div class="two all">${side(t.today, ' class="today"', pictures.filter((e) => !e.after))}${side(t.after, '', pictures.filter((e) => e.after))}</div>` : gallery(pictures),
        list(one.parts).length && `<h3>${escape(t.parts)}</h3>${table([['', NO], t.part, t.today, t.reason], newOrder(one.parts, t).map(([place, ...cells]) => [[escape(place), NO], ...cells.map((value) => inline(String(value)))]))}`,
        list(one.texts).length && `<h3>${escape(t.newTexts)}</h3>${table([...(named ? [['', NO]] : []), t.where, t.now, t.fix], one.texts.map((item) => [...(named ? [[links(list(item.finding)), NO]] : []), inline(item.where), inline(item.now ?? t.isNew), inline(item.fix ?? t.gone)]))}`,
      ].filter(Boolean).join(''), 'whole');
    }).join('\n'),
    use: () => section(t.use, list(paperTitle.use).length && `<div class="row"><div></div><ol>${paperTitle.use.map((item) => `<li>${inline(item)}</li>`).join('')}</ol></div>`, 'whole'),
    // One team needs no column of its own: then the numbers stand there.
    order: () => section(teams.length > 1 ? t.order : t.orderOne, list(data.order).length && table([['', NO], t.step, ...(teams.length > 1 ? teams : [t.affects])], data.order.map((step, i) => [[i + 1, NO], `<b>${stepName(step.name)}</b>${step.goal ? `<br>${inline(step.goal)}` : ''}`,
      ...teams.map((team) => { const own = list(step.findings).filter((id) => byId.get(String(id))?.fix[team]); return `${step.teams?.[team] ? `${inline(step.teams[team])}<br>` : ''}${links(own)}`; })])), 'whole'),
    decisions: () => {
      const own = list(data.decisions);
      const advised = own.some((d) => d.advice);
      // The pictures of all decisions stand together, so each says whose it is.
      const pictures = own.flatMap((d) => list(d.evidence).map((e) => (own.length > 1 ? { ...e, caption: [d.id, e.caption].filter(Boolean).join(': ') } : e)));
      return section(t.decisions, own.length && `${table([['', NO], t.question, t.choices, ...(advised ? [t.advice] : []), [t.answer, 'class="yours"']], own.map((d) => [[`<span id="d-${escape(d.id)}">${escape(d.id)}</span>`, NO],
        `<b>${inline(d.question)}</b>${d.today ? `<p>${escape(t.today)}: ${inline(d.today)}</p>` : ''}${affects(d)}`,
        list(d.options).length > 1 ? `<ol>${d.options.map((option) => `<li>${inline(option)}</li>`).join('')}</ol>` : inline(list(d.options)[0] ?? ''), ...(advised ? [inline(d.advice ?? '')] : []), [d.by ? `${escape(t.by)} ${escape(dateWords(d.by, language))}` : '', 'class="yours"']]), 'decide')}${gallery(pictures)}`, 'whole');
    },
    otherwise: () => { const own = list(data.decisions).filter((d) => d.otherwise); return section(t.otherwise, own.length && table([['', NO], t.question, t.follows, t.another], own.map((d) => [[escape(d.id), NO], `${inline(d.question)}${affects(d)}`, inline(d.advice ?? list(d.options)[0] ?? ''), inline(d.otherwise)]))); },
    plan: () => section(t.plan, data.plan && timeline(data.plan, t, language, inline), 'whole'),
    rules: () => section(t.rules, remarks(data.rules)),
    works: () => section(t.works, remarks(data.works)),
    all: () => {
      const dots = teams.length > 1 ? teams : [];
      return section(t.summary, `${table([['', NO], t.finding, ...(sizes ? [t.size] : []), ...dots.map((team) => [team, 'class="team"'])], PRIORITIES.flatMap((name) => {
        const group = data.findings.filter((f) => f.priority === name);
        return group.length ? [`<b class="${name}">${escape(t[name])}</b>${inline(t[`${name}Means`])}`, ...group.map((f) => [[escape(f.id), NO], `${linked(f)}${f.time ? ` <small>${escape(f.time)}</small>` : ''}`, ...(sizes ? [escape(f.size ?? '')] : []), ...dots.map((team) => [f.fix[team] ? `<i role="img" aria-label="${escape(team)}"></i>` : '', 'class="team"'])])] : [];
      }))}${sizes ? `<p class="note">${escape(t.size)}: ${['S', 'M', 'L'].map((name) => `${name} = ${inline(t[name])}`).join(t.comma)}</p>` : ''}`);
    },
    // What stands the same in every line says nothing, so that column is left out.
    mend: () => {
      const work = (f) => [f.size && t[`size${f.size}`], waitsFor(data, f.id).length && t.youDecide.toLowerCase()].filter(Boolean).join(t.comma);
      const differ = new Set(first.map(work)).size > 1;
      return section(t.mend, first.length && table([['', NO], '', ...(differ ? [t.work] : []), [t.page, 'class="paper"']], byTheme(first).flatMap(([theme, own]) => [...(theme ? [`<b>${inline(theme)}</b>`] : []), ...own.map((f) => [[escape(f.id), NO], linked(f), ...(differ ? [escape(work(f))] : []), ['', `class="paper" data-page-of="f-${escape(f.id)}"`]])])));
    },
    details: () => {
      const entry = kind === 'owners' ? pair : order;
      const groups = kind === 'owners' ? byTheme(first) : kind === 'worklist' && second.length ? [...byTheme(first), [t.wait, second]] : byTheme(data.findings);
      return groups.map(([theme, own]) => section(theme || t.details, own.map(entry).join('\n'), 'details')).join('\n');
    },
    wait: () => section(t.wait, second.length && table([['', NO], '', ...(second.some((f) => f.meanwhile) ? [t.meanwhile] : [])], second.map((f) => [[`<span id="f-${escape(f.id)}">${escape(f.id)}</span>`, NO], inline(f.title), ...(second.some((other) => other.meanwhile) ? [inline(f.meanwhile ?? '')] : [])]))),
    small: () => section(t.small, list(data.small).length && table([t.where, t.now, t.fix], data.small.map((item) => { const [where, text] = typeof item === 'string' ? labelled(item) ?? ['', item] : [item.where ?? '', item.text ?? '']; return [inline(where), [inline(text), item.fix ? '' : 'colspan="2"'], ...(item.fix ? [inline(item.fix)] : [])]; }))),
    rehearsal: () => {
      if (!data.rehearsal) return '';
      const { text, steps, stop } = data.rehearsal;
      let who = '';
      const lines = steps.flatMap((step, i) => { const head = step.who && step.who !== who ? [`<b>${inline(step.who)}</b>`] : []; who = step.who ?? who; return [...head, [[i + 1, NO], inline(step.do), inline(step.expect), TICK]]; });
      return section(t.rehearsal, `${text ? `<div class="row"><div></div><div>${block(text)}</div></div>` : ''}${table([['', NO], t.do, t.expect, [t.good, 'class="box-in"']], lines, 'steps')}${stop ? `<p class="stop"><b>${inline(stop)}</b></p>` : ''}`, 'whole');
    },
    lastCheck: () => section(t.lastCheck, list(data.lastCheck).length && `<div class="row"><div></div>${ticks(data.lastCheck)}</div>`),
    texts: () => section(t.texts, list(data.texts).length && table([['', NO], t.text, t.means, [t.good, 'class="box-in"']], data.texts.map((item) => [[item.finding ? escape(item.finding) : '', NO], inline(item.text), inline(item.means ?? ''), TICK]))),
    checklists: () => section(t.checklists, chosen && chosen.map((team) => row(escape(team), `<ul class="done">${data.findings.filter((f) => f.fix[team]).sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority)).map((f) => `<li>${escape(f.id)} ${linked(f)} ${word(f)}${data.checklists === 'full' ? bullets(f.fix[team]) : ''}</li>`).join('')}</ul>`, { extra: ' long', level: 3 })).join('')),
    ideas: () => closing(t.ideas, data.ideas),
    leftOut: () => closing(t.leftOut, data.leftOut),
    later: () => closing(t.later, data.later),
    checked: () => closing(t.checked, list(data.about).map(([term, value]) => `${term}: ${value}`)),
    notChecked: () => closing(t.notChecked, data.notChecked),
    sources: () => closing(t.sources, sources),
  };

  const count = `${data.findings.length} (${PRIORITIES.map((name) => [name, data.findings.filter((f) => f.priority === name).length]).filter(([, n]) => n).map(([name, n]) => `${n} <span class="${name}">${escape(t[name])}</span>`).join(t.comma)})`;
  const subtitle = paperTitle.subtitle ?? data.subtitle;
  // The title runs along the top of every printed page but the first; a style sheet needs its own kind of escaping.
  const letters = family ? `"${family}",${language.startsWith('en') ? 'Arial,' : ''}sans-serif` : 'Arial,sans-serif';
  const running = String(paperTitle.title).replace(/[`*]/g, '').replace(/["\\\n<]/g, (c) => `\\${c.codePointAt(0).toString(16)} `);
  const rtl = FROM_THE_RIGHT.test(language);
  const [start, end] = rtl ? ['right', 'left'] : ['left', 'right'];
  const sheet = `@page{size:${paper.size};margin:21mm 18mm 19mm;@top-${start}{content:"${running}";font:8pt ${letters};color:#5c5c5c}@bottom-${end}{content:counter(page) " / " counter(pages);font:8pt ${letters};color:#5c5c5c}}@page:first{@top-${start}{content:none}}`;
  const tall = TALL[language.split('-')[0]];
  const own = [tall && `--title:${tall[0]};--text:${tall[1]};--size:${tall[2] ?? 1};--track:0`, t.comma !== ', ' && `--comma:"${t.comma.trim()}"`].filter(Boolean).join(';');

  return `<!doctype html><html lang="${escape(language)}"${rtl ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(String(paperTitle.title).replace(/[`*]/g, ''))}</title><style>${fonts}${CSS}${own && `:root{${own}}`}${sheet}${family ? `:root{--body:"${family}",Arial,sans-serif}` : ''}</style></head><body><main class="${kind}">
<div class="title"><div><h1>${inline(paperTitle.title)}</h1>${subtitle ? `<p class="subtitle">${inline(subtitle)}</p>` : ''}</div>${logo ? `<img src="${logo}" alt="">` : ''}</div>
${paperTitle.summary ? `<div class="row lead"><div></div><div>${list(paperTitle.summary).map((line) => `<p>${inline(line)}</p>`).join('')}</div></div>` : ''}
${kind !== 'worklist' && list(data.answers).length ? `<div class="row answers"><p class="k">${escape(t.asked)}</p><dl>${data.answers.map((a) => `<div><dt>${inline(a.question)}</dt><dd>${list(a.answer).map((line) => `<p>${inline(line)}</p>`).join('')}</dd></div>`).join('')}</dl></div>` : ''}
${kind === 'report' ? `<div class="facts">${row(escape(t.findings), count, { level: 0 })}${list(data.about).map(([term, value]) => row(inline(term), inline(value), { level: 0 })).join('')}</div>` : ''}
${PARTS[kind].map((name) => write[name]()).filter(Boolean).join('\n')}
</main></body></html>\n`;
}
