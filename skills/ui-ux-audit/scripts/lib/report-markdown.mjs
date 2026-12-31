/** The same papers as text: for tickets, for Word through pandoc, and for an assistant that goes on with the work. */

import { byTheme, dateWords, laterOnes, list, newOrder, PARTS, PRIORITIES, quoted, spanWords, todayFirst, waitsFor } from './report-words.mjs';

export function markdown(data, t, kind = 'report') {
  const { teams } = data;
  const language = data.language ?? 'en';
  const head = kind === 'worklist' ? data.worklist : data;
  const cell = (text) => String(text ?? '').replaceAll('|', '\\|').replaceAll('\n', '<br>');
  const items = (value, mark = '-') => list(value).map((item, i) => `${mark === '1' ? `${i + 1}.` : mark} ${item}`).join('\n');
  const text = (value) => (Array.isArray(value) && value.length > 1 ? items(value, '1') : list(value)[0]);
  const talk = (entries) => items(list(entries).map((item) => (typeof item === 'string' ? item : item.title ? `${item.title}: ${item.text}` : [item.quote && `“${item.quote}”`, item.time, item.text ?? item.why].filter(Boolean).join(' · '))));
  // pandoc takes the widths of the columns from the dashes.
  const table = (heads, body, widths = heads.map(() => 3)) => [`| ${heads.map(cell).join(' | ')} |`, `|${widths.map((n) => '-'.repeat(n + 2)).join('|')}|`, ...body.map((cells) => `| ${cells.map(cell).join(' | ')} |`)].join('\n');
  let shown = 0;
  const pictures = (evidence) => list(evidence).map((e) => {
    shown += 1;
    return `![${(e.caption ?? '').replace(/[[\]]/g, '')}](${e.file})\n\n${kind === 'owners' ? e.caption ?? '' : `${t.figure} ${shown}: ${e.caption ?? ''}`}`;
  });
  const numbers = (lines) => lines && table(lines[0], lines.slice(1));
  const ids = (value) => list(value).join(', ');
  const until = (d) => (d.by ? `${t.by} ${dateWords(d.by, language)}` : '');

  const out = [`# ${head.title}`, head.subtitle ?? data.subtitle, list(head.summary).join('\n\n')];
  const part = (title, ...body) => { if (body.some(Boolean)) out.push(`## ${title}`, ...body); };
  if (kind !== 'worklist') out.push(...list(data.answers).map((a) => `**${a.question}** ${list(a.answer).join(' ')}`));
  if (kind === 'report') out.push(items(list(data.about).map(([term, value]) => `${term}: ${value}`)));

  const order = (f) => [`### ${f.id}. ${f.title}`, [`**${t[f.priority]}**`, f.time, f.where, f.size && `${t.size} ${f.size}`, f.change && `\`${f.change}\``, f.source && t[f.source], list(f.confidence).map((name) => t[name]).join(t.comma)].filter(Boolean).join(' · '),
    f.quote && `> “${quoted(f.quote).text}”${quoted(f.quote).time ? ` ${quoted(f.quote).time}` : ''}`, `**${t.now}**`, text(f.now), f.places && table([t.where, t.now, t.fix], f.places.map((item) => [item.where, item.now, item.fix])), numbers(f.table), f.proof,
    ...(f.why ? [`**${t.why}**`, text(f.why)] : []), ...(f.cause ? [`**${t.cause}**`, text(f.cause)] : []), ...pictures(f.evidence),
    `**${t.fix}**`, ...teams.filter((team) => f.fix[team]).map((team) => `${teams.length > 1 ? `${team}:\n\n` : ''}${items(f.fix[team])}`), ...(f.risks ? [`**${t.risks}**`, items(f.risks)] : []), ...(f.cases ? [`**${t.cases}**`, items(f.cases)] : []), `**${t.accept}**`, items(f.accept, '- [ ]')];
  const pair = (f) => [`### ${f.id}. ${f.title}`, waitsFor(data, f.id).length && `${t.youDecide}: ${waitsFor(data, f.id).join(t.comma)}`,
    `**${t.today}**`, text(f.today ?? f.now ?? f.why), numbers(f.table), ...pictures(list(f.evidence).filter((e) => !e.after)), `**${t.after}**`, text(f.after), ...pictures(list(f.evidence).filter((e) => e.after))];
  const late = laterOnes(data);
  const [first, second] = [data.findings.filter((f) => !late.has(String(f.id))), data.findings.filter((f) => late.has(String(f.id)))];

  const write = {
    worst: () => part(t.worst, items(list(data.worst).map((item) => `${item.text ?? item}${item.finding ?? item.findings ? ` (${ids(item.finding ?? item.findings)})` : ''}${item.fix ? ` → ${item.fix}` : ''}`))),
    pages: () => { for (const one of list(data.pages)) part(one.title ?? t.pages, text(one.text), ...todayFirst(one.evidence).flatMap((e, i, all) => [(!i || all[i - 1].after !== e.after) && `**${e.after ? t.after : t.today}**`, ...pictures(e)]),
      ...(list(one.parts).length ? [`### ${t.parts}`, table(['#', t.part, t.today, t.reason], newOrder(one.parts, t), [4, 24, 8, 40])] : []),
      ...(list(one.texts).length ? [`### ${t.newTexts}`, table([t.where, t.now, t.fix], one.texts.map((item) => [`${item.where}${item.finding ? ` (${ids(item.finding)})` : ''}`, item.now ?? t.isNew, item.fix ?? t.gone]), [24, 30, 30])] : [])); },
    use: () => part(t.use, items(head.use, '1')),
    order: () => part(teams.length > 1 ? t.order : t.orderOne, items(list(data.order).map((step) => `**${step.name}** (${ids(step.findings)})${step.goal ? `: ${step.goal}` : ''}${step.teams ? ` ${teams.filter((team) => step.teams[team]).map((team) => `${team}: ${step.teams[team]}`).join(' ')}` : ''}`), '1')),
    decisions: () => part(t.decisions, ...list(data.decisions).flatMap((d) => [`**${d.id}. ${d.question}** (${[until(d), `${t.affects}: ${ids(d.findings) || '–'}`].filter(Boolean).join('; ')})`, d.today && `${t.today}: ${d.today}`, items(d.options), d.advice && `${t.advice}: ${d.advice}`, kind === 'owners' && `${t.answer}: ……………`, ...pictures(d.evidence)])),
    otherwise: () => { const own = list(data.decisions).filter((d) => d.otherwise); part(t.otherwise, own.length && table(['', t.question, t.follows, t.another], own.map((d) => [d.id, `${d.question} (${ids(d.findings)})`, d.advice ?? list(d.options)[0], d.otherwise]), [4, 24, 24, 30])); },
    plan: () => { if (data.plan) part(t.plan, table([t.task, ...(data.plan.steps.some((step) => step.who) ? [t.who] : []), t.when], data.plan.steps.map((step) => [step.what, ...(data.plan.steps.some((other) => other.who) ? [step.who] : []), spanWords(step.from, step.to, language)])), data.plan.note); },
    rules: () => part(t.rules, talk(data.rules)),
    works: () => part(t.works, talk(data.works)),
    all: () => part(t.summary, items([...PRIORITIES.map((name) => `${t[name]}: ${t[`${name}Means`]}`), `${t.size}: ${['S', 'M', 'L'].map((name) => `${name} = ${t[name]}`).join(t.comma)}`]),
      table(['#', t.finding, t.priority, t.size, ...(teams.length > 1 ? teams : [])], data.findings.map((f) => [f.id, `${f.title} (${[f.time, f.where].filter(Boolean).join(' · ')})`, t[f.priority], f.size, ...(teams.length > 1 ? teams.map((team) => (f.fix[team] ? '✓' : '')) : [])]), [2, 42, 11, 6, ...(teams.length > 1 ? teams.map(() => 9) : [])])),
    mend: () => part(t.mend, items(byTheme(first).flatMap(([theme, own]) => own.map((f) => `${f.id}. ${f.title}${theme ? ` (${theme})` : ''}`)))),
    details: () => {
      const groups = kind === 'owners' ? byTheme(first) : kind === 'worklist' && second.length ? [...byTheme(first), [t.wait, second]] : byTheme(data.findings);
      for (const [theme, own] of groups) out.push(`## ${theme || t.details}`, ...own.flatMap(kind === 'owners' ? pair : order));
    },
    wait: () => part(t.wait, second.length && table(['#', t.finding, t.meanwhile], second.map((f) => [f.id, f.title, f.meanwhile]), [2, 40, 40])),
    small: () => part(t.small, items(list(data.small).map((item) => (typeof item === 'string' ? item : [item.where, item.text, item.fix].filter(Boolean).join(' → '))))),
    rehearsal: () => { if (data.rehearsal) part(t.rehearsal, text(data.rehearsal.text), table(['', ...(data.rehearsal.steps.some((step) => step.who) ? [t.who] : []), t.do, t.expect, t.good], data.rehearsal.steps.map((step, i) => [i + 1, ...(data.rehearsal.steps.some((other) => other.who) ? [step.who] : []), step.do, step.expect, '☐'])), data.rehearsal.stop && `**${data.rehearsal.stop}**`); },
    lastCheck: () => part(t.lastCheck, items(data.lastCheck, '- [ ]')),
    texts: () => part(t.texts, list(data.texts).length && table(['#', t.text, t.means, t.good], data.texts.map((item) => [item.finding, item.text, item.means, '☐']), [2, 36, 36, 5])),
    ideas: () => part(t.ideas, talk(data.ideas)),
    leftOut: () => part(t.leftOut, talk(data.leftOut)),
    later: () => part(t.later, talk(data.later)),
    checked: () => part(t.checked, items(list(data.about).map(([term, value]) => `${term}: ${value}`))),
    notChecked: () => part(t.notChecked, talk(data.notChecked)),
    sources: () => part(t.sources, items(list(data.sources).map((source) => (typeof source === 'string' ? source : `[${source.title}](${source.url})`)))),
  };
  for (const name of PARTS[kind]) write[name]?.();
  return `${out.filter(Boolean).join('\n\n').replace(/[\u2060\u200b]/g, '')}\n`; // no invisible joints in a text that people copy
}
