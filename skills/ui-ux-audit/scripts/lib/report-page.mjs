/** How the audit report looks: the words around the findings, the page, and the Markdown copy. report.mjs builds it. */

export const PRIORITIES = ['critical', 'high', 'medium', 'low'];

export const LABELS = {
  en: {
    findings: 'Findings', figure: 'Fig.', quote: 'In the recording', where: 'Where', order: 'What first, and who does it', step: 'Step', rules: 'Rules for the whole product', works: 'Works well: keep it while you fix the rest', summary: 'All findings',
    finding: 'Finding', time: 'Time', priority: 'Priority', size: 'Size', now: 'What happens now', why: 'What it costs people', fix: 'What to change', accept: 'Done when', risks: 'Take care',
    details: 'One by one', checklists: 'List for each team', decisions: 'For the owner to decide', affects: 'Findings', small: 'Small things: fix them when you are there', ideas: 'New ideas, not faults', leftOut: 'Said, but not a finding', later: 'Later', notChecked: 'Not checked',
    said: 'said in the recording', added: 'found while checking', seen: 'seen', measured: 'measured', inferred: 'a guess',
    critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low',
    criticalMeans: 'the main task cannot be finished, money or data is lost, or people see data of others', highMeans: 'many people fail, give up or decide wrongly, or some cannot use it at all', mediumMeans: 'costs time or trust, and there is a way around', lowMeans: 'rare or cosmetic',
    S: 'one place', M: 'several places, or two teams', L: 'a new part, or a change of the data',
  },
  my: {
    findings: 'တွေ့ရှိချက်', figure: 'ပုံ', quote: 'ပြောခဲ့သည်', where: 'နေရာ', order: 'ဘာကို အရင် လုပ်မလဲ၊ ဘယ်သူ လုပ်မလဲ', step: 'အဆင့်', rules: 'တစ်ခုလုံး လိုက်နာရန် စည်းမျဉ်းများ', works: 'ကောင်းနေသော အပိုင်းများ (ပြင်ရင်း မပျက်စေရန်)', summary: 'တွေ့ရှိချက် အားလုံး',
    finding: 'တွေ့ရှိချက်', time: 'အချိန်', priority: 'ဦးစားပေး', size: 'အရွယ်', now: 'ယခု ဖြစ်နေပုံ', why: 'ဘာကြောင့် အရေးကြီးသလဲ', fix: 'ပြင်ရန်', accept: 'ပြင်ပြီးကြောင်း စစ်ရန်', risks: 'ပြင်ရင်း သတိထားရန်',
    details: 'တွေ့ရှိချက် တစ်ခုချင်း', checklists: 'အဖွဲ့အလိုက် စာရင်း', decisions: 'ပိုင်ရှင် ဆုံးဖြတ်ပေးရန်', affects: 'ဆိုင်သော တွေ့ရှိချက်', small: 'အသေးအဖွဲများ (အနီးရှိ အလုပ်နှင့် တွဲပြင်ရန်)', ideas: 'အကြံအသစ်များ (အမှား မဟုတ်ပါ)', leftOut: 'ပြောခဲ့သော်လည်း တွေ့ရှိချက်ထဲ မထည့်သည်များ', later: 'နောက်မှ လုပ်နိုင်သည်များ', notChecked: 'မစစ်ရသေးသည်များ',
    said: 'recording ထဲတွင် ပြောခဲ့သည်', added: 'စစ်ရင်း ထပ်တွေ့သည်', seen: 'မျက်မြင်', measured: 'တိုင်းတာပြီး', inferred: 'ခန့်မှန်း',
    critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low',
    criticalMeans: 'အဓိက အလုပ် မပြီးနိုင်၊ ငွေ သို့မဟုတ် ဒေတာ ဆုံးရှုံး၊ သူတစ်ပါး၏ အချက်အလက် မြင်ရ', highMeans: 'လူအများ မှား သို့မဟုတ် လက်လျှော့၊ တချို့ လုံးဝ မသုံးနိုင်', mediumMeans: 'အချိန်ကုန်၊ ယုံကြည်မှု လျော့၊ သို့သော် တခြားနည်း ရှိ', lowMeans: 'အသေးအဖွဲ သို့မဟုတ် ဖြစ်ခဲ',
    S: 'တစ်နေရာ', M: 'နေရာ အများ သို့မဟုတ် အဖွဲ့ ၂ ဖွဲ့', L: 'အပိုင်းသစ် သို့မဟုတ် ဒေတာ ပြောင်းရ',
  },
};

export const list = (value) => (Array.isArray(value) ? value : value ? [value] : []);
const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Words from the screen stand in quotation marks, in the font of the text. Only addresses, names in the code and values look like typing. */
const isCode = (text) => /^\/[!-~…]*$/.test(text) || (!/[^\x00-\x7f]/.test(text) && /^[/.#@$<{[]|^-+[a-z]|\w[=(]["'\w)]|[<>{};_]|\[\w|^\d{3}$|^[a-z]+(?:[A-Z]|-[a-z])|^[a-z-]+: ?[\w#"'-]|\.[a-z]{2,4}$|^https?:|^[A-Z]{2,} \//.test(text));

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

const inline = (text) => escape(text)
  .replace(/`([^`]+)`/g, (_, words) => (isCode(words) ? `<code>${words}</code>` : `<q-l>“${words}”</q-l>`))
  .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>')
  .replace(/(<[^>]*>)|([^<]+)/g, (_, tag, words) => tag ?? (/[\u1000-\u109f]/.test(words) ? phrases(words) : words));
const block = (value) => (Array.isArray(value) && value.length > 1 ? `<ol>${value.map((item) => `<li>${inline(item)}</li>`).join('')}</ol>` : `<p>${inline(list(value)[0] ?? '')}</p>`);
const bullets = (items) => `<ul>${list(items).map((item) => `<li>${inline(item)}</li>`).join('')}</ul>`;
const quoted = (quote) => (typeof quote === 'string' ? { text: quote } : quote);

/**
 * The look is that of a printed report: one grid with the labels hanging on the left, thin rules, white space, type in
 * two weights, and one colour that means "here is the trouble". No tinted boxes, stripes, pills or shadows: they shout
 * at every finding equally, and a page made of them looks as if nobody had designed it.
 */
const CSS = `
:root{--ink:#1a1a1a;--soft:#5c5c5c;--line:#d2d2d2;--trouble:#c1002f;--label:10.5rem;--gap:2rem;--body:"Source Sans 3","Helvetica Neue",Arial,"Noto Sans","Noto Sans Myanmar","Myanmar Text","Myanmar Sangam MN",sans-serif}
*{box-sizing:border-box}
html{font-size:17px;-webkit-text-size-adjust:100%}
body{margin:0;color:var(--ink);background:#fff;font:1rem/1.5 var(--body)}
html:is(:lang(my),:lang(km),:lang(th),:lang(lo)){font-size:15.5px}html:is(:lang(my),:lang(km),:lang(th),:lang(lo)) body{line-height:1.85}
main{max-width:62rem;margin:0 auto;padding:4rem 2rem 6rem}
h1,h2,h3,h4,b,th{font-weight:600}h1,h2,h3,h4,p{margin:0}
.title{display:flex;justify-content:space-between;align-items:start;gap:2rem;margin-bottom:2rem}.title img{max-width:11rem;max-height:3.6rem;flex:none}h1{font-size:2.3rem;line-height:1.15;letter-spacing:-.015em;text-wrap:balance}h2{font-size:1.4rem;line-height:1.3;margin-bottom:1.1rem}h3{font-size:1.18rem;line-height:1.35;text-wrap:pretty}h4,.k{font-size:1rem;font-weight:600;line-height:inherit}
html:is(:lang(my),:lang(km),:lang(th),:lang(lo)) :is(h1,h2,h3:not(.k)){line-height:1.65;letter-spacing:0}html:is(:lang(my),:lang(km)) h1{font-size:1.9rem}
section{margin-top:3.5rem;padding-top:.8rem;border-top:2px solid}.end+.end{margin-top:1.3rem;border-top:1px solid var(--line)}.end h2{font-size:1rem;line-height:inherit;margin:0}
ul,ol{margin:0;padding:0;list-style:none}li{position:relative;padding-inline-start:1.15rem}li+li{margin-top:.3rem}ul>li::before{content:"–";position:absolute;inset-inline-start:0}ol{counter-reset:n}ol>li{counter-increment:n;padding-inline-start:1.4rem}ol>li::before{content:counter(n) ".";position:absolute;inset-inline-start:0}
.done>li{padding-inline-start:1.6rem}.done>li::before{content:"";inset-inline-start:0;top:.42em;width:.78em;height:.78em;border:1px solid}
a{color:inherit;text-underline-offset:.2em;text-decoration-thickness:1px}td a,.refs a{display:inline-block;min-width:1.6rem;padding:.15rem 0}td:has(a+a){min-width:5.6rem}.no+td a{margin:-.15rem 0}.done a{padding:.25rem 0}td a,.refs a,.done a{text-decoration-color:var(--line)}
w-p{display:inline-block;max-width:100%;text-decoration:inherit}
code{font:.88em ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow-wrap:anywhere}
small,.soft,figcaption,th{color:var(--soft)}small,.meta,figcaption,table,.note{font-size:.9rem}th{font-size:.85rem}
.row{display:grid;grid-template-columns:var(--label) minmax(0,1fr);column-gap:var(--gap)}.row>:last-child{max-width:44rem}.row+.row{margin-top:.9rem}
.lead{font-size:1.18rem}.lead p+p{margin-top:.6rem}
.facts{margin-top:2.2rem}.facts .row{padding:.35rem 0;border-top:1px solid var(--line);margin:0}.facts .row:last-child{border-bottom:1px solid var(--line)}
.critical{color:var(--trouble)}.critical,.high{font-weight:600}.low{color:var(--soft)}
table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}th,td{text-align:start;vertical-align:top;padding:.45rem 1.2rem .45rem 0;border-bottom:1px solid var(--line)}th:last-child,td:last-child{padding-inline-end:0}thead th{border-bottom-color:currentColor;color:var(--ink);white-space:nowrap}
.no{width:1%;padding-inline-end:1rem;white-space:nowrap}.team{width:1%;white-space:nowrap;padding-inline-end:1rem}.team i{display:inline-block;width:.5em;height:.5em;border-radius:50%;background:var(--ink)}
.group th{padding-top:1.5rem;font-weight:400;font-size:.9rem;border-bottom-color:var(--ink)}.group b{margin-inline-end:.6rem;color:var(--ink)}.group .critical{color:var(--trouble)}.group:first-child th{padding-top:.7rem}
.note{color:var(--soft);margin-top:.8rem}
article{border-top:1px solid var(--ink);padding-top:.9rem;margin-top:3rem}article>*+*,.head+*{margin-top:.9rem}h2+article{margin-top:0}
.number{font-size:1.9rem;line-height:1.05;font-weight:600;font-variant-numeric:tabular-nums}.number+*{display:block;margin-top:.35rem;font-size:.9rem}.meta{color:var(--soft);margin-top:.3rem}
.by{display:grid;grid-template-columns:6.5rem minmax(0,1fr);column-gap:1.2rem}.by+.by{margin-top:.7rem}.by>:first-child{color:var(--soft)}
.figures{--high:24rem;display:flex;flex-wrap:wrap;gap:1.1rem 1.5rem;margin-inline-start:calc(var(--label) + var(--gap))}.figures.full{margin-inline-start:0}.figures:has(.tall){--high:32rem}
figure{margin:0;flex:calc(1/var(--shape)) 1 0;min-width:0;max-width:min(var(--own)*1.1px,var(--high)/var(--shape))}figure.wide{flex:0 0 100%}figure img{display:block;width:100%;height:auto;border:1px solid #b5b5b5}figcaption{margin-top:.45rem}figcaption b{color:var(--ink);margin-inline-end:.6rem}
.beside{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:var(--gap)}.beside figure{width:17rem;max-width:calc(var(--own)*1.1px)}.beside figure.tall{width:14.5rem}
@media(max-width:46rem){main{padding:2rem 1.15rem 4rem}h1{font-size:1.8rem}.row,.beside,.by{grid-template-columns:minmax(0,1fr)}.facts .row>:first-child{color:var(--soft);font-size:.9rem;font-weight:400}.figures{margin-inline-start:0}.figures figure{min-width:min(100%,9.5rem)}.beside figure{margin-top:.9rem}
 table,tbody,tr,td,.group th{display:block;width:auto}thead{display:none}tr{padding:.7rem 0;border-bottom:1px solid var(--line)}td{border:0;padding:.1rem 0}.team:has(i){display:none}td[data-head]:not(:empty)::before{content:attr(data-head) ": ";color:var(--soft)}td:empty{display:none}.group{padding:0}.no{font-weight:600}tr:has(>td.no){display:grid;grid-template-columns:minmax(1.1rem,auto) minmax(0,1fr);column-gap:.5rem}tr:has(>td.no)>:not(.no){grid-column:2}}
@media(pointer:coarse){td a,.refs a{min-width:2.6rem;padding:.65rem 0}.no+td a{margin:-.65rem 0}.done a{padding:.6rem 0}.done>li+li{margin-top:1.15rem}}
@media print{*{print-color-adjust:exact;-webkit-print-color-adjust:exact}:root{--label:30mm;--gap:6mm}html{font-size:10.4pt}html:is(:lang(my),:lang(km),:lang(th),:lang(lo)){font-size:9.2pt}
 main{max-width:none;padding:0}a{text-decoration:none}td a,.refs a{min-width:1.7em;padding:0}.no+td a{margin:0}section{margin-top:11mm}.end+.end{margin-top:4mm}article{margin-top:9mm}.row>:last-child{max-width:none}
 h1,h2,.head,thead,.group{break-after:avoid}h1,h2,.head,tr,figure,li,.row,.by,.beside,.start,.whole{break-inside:avoid}.long,.long>*,.row:has(.by+.by){break-inside:auto}thead{display:table-header-group}
 .by{grid-template-columns:20mm minmax(0,1fr);column-gap:4mm}.figures{--high:62mm;gap:4mm 5mm}.figures:has(.tall){--high:84mm}.beside figure{width:56mm}.beside figure.tall{width:44mm}}
`;

/** "**Title** – text" becomes a label and its text, so that a list of remarks can be read down its left edge. */
const labelled = (item) => (typeof item === 'string' ? item.match(/^\*\*([^*]+)\*\*\s*(?:[—–:-]\s*)?([\s\S]+)$/)?.slice(1) : item.title ? [item.title, item.text] : null);

export function page(data, t, { fonts = '', family, logo } = {}) {
  const { teams } = data;
  const language = data.language ?? 'en';
  const word = (f) => `<span class="${f.priority}">${escape(t[f.priority])}</span>`;
  const link = (id) => `<a href="#f-${escape(id)}">${escape(id)}</a>`;
  const links = (ids) => ids.map(link).join(' ');
  const linked = (f) => `<a href="#f-${escape(f.id)}">${inline(f.title)}</a>`;
  // "level": 4 inside a finding, 3 right under the title of a section, none for the facts under the title of the report.
  const row = (label, body, { extra = '', level = 4 } = {}) => `<div class="row${extra}"><${level ? `h${level}` : 'p'} class="k">${label}</${level ? `h${level}` : 'p'}><div>${body}</div></div>`;
  const section = (title, body) => (body ? `<section><h2>${inline(title)}</h2>${body}</section>` : '');
  const remarks = (items) => {
    const entries = list(items);
    if (!entries.length) return '';
    const split = entries.map(labelled);
    if (split.every(Boolean)) return split.map(([title, text]) => row(inline(title), `<p>${inline(text)}</p>`, { level: 3 })).join('');
    return `<div class="row"><div></div>${bullets(entries.map((item, i) => split[i]?.join(': ') ?? item))}</div>`;
  };
  // The short lists at the end hang on their titles, so that they do not take a page each.
  const closing = (title, items) => (list(items).length ? `<section class="end"><div class="row"><h2>${inline(title)}</h2><div>${bullets(list(items).map((item) => labelled(item)?.join(': ') ?? (typeof item === 'string' ? item : [item.quote && `“${item.quote}”`, item.time && `(${item.time})`, item.text ?? item.why].filter(Boolean).join(' '))))}</div></div></section>` : '');
  const sizes = data.findings.some((f) => f.size);
  let shown = 0;
  const figures = (items) => list(items).map((e) => { shown += 1; return `<figure class="${e.tall ? 'tall' : e.wide || e.own > 760 ? 'wide' : ''}" style="--own:${Math.round(e.own)};--shape:${(e.height / e.width).toFixed(3)}"><img src="${e.data}" alt="${escape(e.caption ?? '')}"><figcaption><b>${escape(t.figure)} ${shown}</b>${inline(e.caption ?? '')}</figcaption></figure>`; }).join('');
  // Only a picture of a whole window needs the full width of the page.
  const gallery = (items) => (list(items).length ? `<div class="figures${items.some((e) => e.own > 760) ? ' full' : ''}">${figures(items)}</div>` : '');

  const finding = (f) => {
    const pictures = list(f.evidence);
    const beside = pictures.length === 1 && (pictures[0].tall || pictures[0].own < 460);
    const said = f.quote && quoted(f.quote);
    const words = [said && row(`${escape(t.quote)}${said.time ? ` <span class="soft">${escape(said.time)}</span>` : ''}`, `<p>“${inline(said.text)}”</p>`), row(escape(t.now), block(f.now)), f.why && row(escape(t.why), block(f.why))].filter(Boolean);
    const head = `<div class="row head"><div><div class="number">${escape(f.id)}</div>${word(f)}</div><div><h3>${inline(f.title)}</h3><p class="meta">${[inline(f.where), f.time && escape(f.time), f.size && `${escape(t.size)} ${escape(f.size)}`, f.source && escape(t[f.source]), f.confidence && escape(t[f.confidence])].filter(Boolean).join(' · ')}</p></div></div>`;
    const own = teams.filter((team) => f.fix[team]);
    const orders = teams.length > 1 ? own.map((team) => `<div class="by"><span>${escape(team)}</span>${bullets(f.fix[team])}</div>`).join('') : bullets(f.fix[own[0]]);
    // The title and the first words stay on one page: "start" holds them together.
    return `<article id="f-${escape(f.id)}">
${beside ? `<div class="start">${head}<div class="beside"><div>${words.join('')}</div>${figures(pictures)}</div></div>` : `<div class="start">${head}${words[0]}</div>${words.slice(1).join('')}${gallery(pictures)}`}
${row(escape(t.fix), orders)}
${f.risks ? row(escape(t.risks), bullets(f.risks)) : ''}
${row(escape(t.accept), `<ul class="done">${list(f.accept).map((item) => `<li>${inline(item)}</li>`).join('')}</ul>`)}
</article>`;
  };

  const byId = new Map(data.findings.map((f) => [String(f.id), f]));
  const steps = list(data.order).length && `<table><thead><tr><th class="no"></th><th>${escape(t.step)}</th>${teams.map((team) => `<th>${escape(team)}</th>`).join('')}</tr></thead><tbody>${data.order.map((step, i) => `<tr><td class="no">${i + 1}</td><td><b>${inline(String(step.name).replace(/^(step|အဆင့်)\s*[\d၀-၉]+\s*[—–:.။-]*\s*(?=\S)/i, ''))}</b>${step.goal ? `<br>${inline(step.goal)}` : ''}</td>${teams.map((team) => {
    const own = list(step.findings).filter((id) => byId.get(String(id))?.fix[team]);
    return `<td data-head="${escape(team)}">${step.teams?.[team] ? `${inline(step.teams[team])}<br>` : ''}${links(own)}</td>`;
  }).join('')}</tr>`).join('')}</tbody></table>`;
  const columns = 2 + (sizes ? 1 : 0) + teams.length;
  const all = `<table><thead><tr><th class="no"></th><th>${escape(t.finding)}</th>${sizes ? `<th>${escape(t.size)}</th>` : ''}${teams.map((team) => `<th class="team">${escape(team)}</th>`).join('')}</tr></thead><tbody>${PRIORITIES.map((name) => {
    const group = data.findings.filter((f) => f.priority === name);
    return group.length ? `<tr class="group"><th colspan="${columns}"><b class="${name}">${escape(t[name])}</b>${inline(t[`${name}Means`])}</th></tr>${group.map((f) => `<tr><td class="no">${escape(f.id)}</td><td>${linked(f)}<br><small>${[inline(f.where), f.time && escape(f.time)].filter(Boolean).join(' · ')}</small></td>${sizes ? `<td data-head="${escape(t.size)}">${escape(f.size ?? '')}</td>` : ''}${teams.map((team) => `<td class="team">${f.fix[team] ? `<i role="img" aria-label="${escape(team)}"></i>` : ''}</td>`).join('')}</tr>`).join('')}` : '';
  }).join('')}</tbody></table>${sizes ? `<p class="note">${escape(t.size)}: ${['S', 'M', 'L'].map((name) => `${name} = ${inline(t[name])}`).join(', ')}</p>` : ''}`;
  const decisions = list(data.decisions).map((d) => `<div class="row"><h3 class="k">${escape(d.id)}</h3><div><b>${inline(d.question)}</b><ol>${list(d.options).map((option) => `<li>${inline(option)}</li>`).join('')}</ol>${list(d.findings).length ? `<p class="meta refs">${escape(t.affects)}: ${links(d.findings)}</p>` : ''}</div></div>${gallery(d.evidence)}`).join('');
  const checklists = data.checklists && teams.filter((team) => data.findings.some((f) => f.fix[team])).map((team) => row(escape(team), `<ul class="done">${data.findings.filter((f) => f.fix[team]).sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority)).map((f) => `<li>${escape(f.id)} ${linked(f)} ${word(f)}${data.checklists === 'full' ? bullets(f.fix[team]) : ''}</li>`).join('')}</ul>`, { extra: ' long', level: 3 })).join('');
  const small = list(data.small).length && `<table><thead><tr><th>${escape(t.where)}</th><th>${escape(t.now)}</th><th>${escape(t.fix)}</th></tr></thead><tbody>${data.small.map((item) => { const [where, text] = typeof item === 'string' ? labelled(item) ?? ['', item] : [item.where ?? '', item.text ?? '']; return `<tr><td>${inline(where)}</td><td${item.fix ? '' : ' colspan="2"'}>${inline(text)}</td>${item.fix ? `<td data-head="${escape(t.fix)}">${inline(item.fix)}</td>` : ''}</tr>`; }).join('')}</tbody></table>`;
  const count = `${data.findings.length} (${PRIORITIES.map((name) => [name, data.findings.filter((f) => f.priority === name).length]).filter(([, n]) => n).map(([name, n]) => `${n} <span class="${name}">${escape(t[name])}</span>`).join(', ')})`;

  // The title runs along the top of every printed page but the first; a style sheet needs its own kind of escaping.
  const letters = family ? `"${family}",${language.startsWith('en') ? 'Arial,' : ''}sans-serif` : 'Arial,sans-serif';
  const running = String(data.title).replace(/[`*]/g, '').replace(/["\\\n<]/g, (c) => `\\${c.codePointAt(0).toString(16)} `);
  const sheet = `@page{size:A4;margin:21mm 18mm 19mm;@top-left{content:"${running}";font:8pt ${letters};color:#5c5c5c}@bottom-right{content:counter(page) " / " counter(pages);font:8pt ${letters};color:#5c5c5c}}@page:first{@top-left{content:none}}`;

  return `<!doctype html><html lang="${escape(language)}"${/^(ar|fa|he|ur|ps)\b/.test(language) ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(String(data.title).replace(/[`*]/g, ''))}</title><style>${fonts}${CSS}${sheet}${family ? `:root{--body:"${family}",Arial,sans-serif}` : ''}</style></head><body><main>
<div class="title"><h1>${inline(data.title)}</h1>${logo ? `<img src="${logo}" alt="">` : ''}</div>
${data.summary ? `<div class="row lead"><div></div><div>${list(data.summary).map((line) => `<p>${inline(line)}</p>`).join('')}</div></div>` : ''}
<div class="facts">${row(escape(t.findings), count, { level: 0 })}${list(data.about).map(([term, value]) => row(inline(term), inline(value), { level: 0 })).join('')}</div>
${section(t.order, steps)}
${section(t.decisions, decisions)}
${section(t.rules, remarks(data.rules))}
${section(t.works, remarks(data.works))}
${section(t.summary, all)}
${section(t.details, data.findings.map(finding).join('\n'))}
${section(t.small, small)}
${section(t.checklists, checklists)}
${closing(t.ideas, data.ideas)}
${closing(t.leftOut, data.leftOut)}
${closing(t.later, data.later)}
${closing(t.notChecked, data.notChecked)}
</main></body></html>\n`;
}

export function markdown(data, t) {
  const cell = (text) => String(text ?? '').replaceAll('|', '\\|').replaceAll('\n', '<br>');
  const items = (value, mark = '-') => list(value).map((item, i) => `${mark === '1' ? `${i + 1}.` : mark} ${item}`).join('\n');
  const text = (value) => (Array.isArray(value) && value.length > 1 ? items(value, '1') : list(value)[0]);
  const talk = (entries) => items(list(entries).map((item) => (typeof item === 'string' ? item : item.title ? `${item.title}: ${item.text}` : [item.quote && `“${item.quote}”`, item.time, item.text ?? item.why].filter(Boolean).join(' · '))));
  // The same numbers as in the page and the PDF: there too the decisions come before the findings.
  let shown = 0;
  const pictures = (evidence) => list(evidence).map((e) => { shown += 1; return `![${(e.caption ?? '').replace(/[[\]]/g, '')}](${e.file})\n\n${t.figure} ${shown}: ${e.caption ?? ''}`; });
  const { teams } = data;
  const out = [`# ${data.title}`, list(data.summary).join('\n\n'), items(list(data.about).map(([term, value]) => `${term}: ${value}`))];
  const part = (title, ...body) => { if (body.some(Boolean)) out.push(`## ${title}`, ...body); };
  part(t.order, items(list(data.order).map((step) => `**${step.name}** (${list(step.findings).join(', ')})${step.goal ? `: ${step.goal}` : ''}${step.teams ? ` ${teams.filter((team) => step.teams[team]).map((team) => `${team}: ${step.teams[team]}`).join(' ')}` : ''}`), '1'));
  part(t.decisions, ...list(data.decisions).flatMap((d) => [`**${d.id}. ${d.question}** (${t.affects}: ${list(d.findings).join(', ') || '–'})`, items(d.options), ...pictures(d.evidence)]));
  part(t.rules, talk(data.rules));
  part(t.works, talk(data.works));
  part(t.summary, items([...PRIORITIES.map((name) => `${t[name]}: ${t[`${name}Means`]}`), `${t.size}: ${['S', 'M', 'L'].map((name) => `${name} = ${t[name]}`).join(', ')}`]),
    [`| # | ${[t.finding, t.priority, t.size, ...teams].join(' | ')} |`, `|${[4, 44, 13, 8, ...teams.map(() => 11)].map((n) => '-'.repeat(n)).join('|')}|`, // pandoc takes the widths from the dashes
      ...data.findings.map((f) => `| ${[f.id, `${f.title} (${[f.time, f.where].filter(Boolean).join(' · ')})`, t[f.priority], f.size, ...teams.map((team) => (f.fix[team] ? '✓' : ''))].map(cell).join(' | ')} |`)].join('\n'));
  out.push(`## ${t.details}`);
  for (const f of data.findings) {
    out.push(`### ${f.id}. ${f.title}`, [`**${t[f.priority]}**`, f.time, f.where, f.size && `${t.size} ${f.size}`, f.source && t[f.source], f.confidence && t[f.confidence]].filter(Boolean).join(' · '),
      f.quote && `> “${quoted(f.quote).text}”${quoted(f.quote).time ? ` ${quoted(f.quote).time}` : ''}`, `**${t.now}**`, text(f.now), ...(f.why ? [`**${t.why}**`, text(f.why)] : []), ...pictures(f.evidence),
      `**${t.fix}**`, ...teams.filter((team) => f.fix[team]).map((team) => `${teams.length > 1 ? `${team}:\n\n` : ''}${items(f.fix[team])}`), ...(f.risks ? [`**${t.risks}**`, items(f.risks)] : []), `**${t.accept}**`, items(f.accept, '- [ ]'));
  }
  part(t.small, items(list(data.small).map((item) => (typeof item === 'string' ? item : [item.where, item.text, item.fix].filter(Boolean).join(' → ')))));
  part(t.ideas, talk(data.ideas));
  part(t.leftOut, talk(data.leftOut));
  part(t.later, talk(data.later));
  part(t.notChecked, talk(data.notChecked));
  return `${out.filter(Boolean).join('\n\n').replace(/[\u2060\u200b]/g, '')}\n`; // no invisible joints in a text that people copy
}
