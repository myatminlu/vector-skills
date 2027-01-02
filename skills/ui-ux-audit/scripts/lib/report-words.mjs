/** What the report is made of: its parts, the words around the findings in the languages that are built in, and what counts as code. */

export const PRIORITIES = ['critical', 'high', 'medium', 'low'];

export const LABELS = {
  en: {
    comma: ', ', stop: '.', findings: 'Findings', figure: 'Fig.', quote: 'In the recording', where: 'Where', order: 'What first, and who does it', orderOne: 'What first', step: 'Step', rules: 'Rules for the whole product', works: 'Works well: keep it while you fix the rest', summary: 'All findings',
    finding: 'Finding', time: 'Time', priority: 'Priority', size: 'Size', now: 'Now', why: 'Why it matters', cause: 'Cause', fix: 'Change', accept: 'Done when', risks: 'Take care', cases: 'Tried with the change',
    details: 'One by one', checklists: 'List for each team', decisions: 'To decide', affects: 'Findings', small: 'Small things: fix them when you are there', ideas: 'New ideas, not faults', leftOut: 'Said, but not a finding', later: 'Later', notChecked: 'Not checked', sources: 'Sources',
    asked: 'You asked', plan: 'Plan', task: 'What', who: 'Who', when: 'When', by: 'by', waiting: 'an open bar is time that others need', goal: 'the date to meet',
    question: 'Question', today: 'Today', choices: 'Choices', advice: 'My advice', answer: 'Your decision', youDecide: 'You decide',
    worst: 'What goes wrong today', pages: 'The page after the changes', parts: 'New order of the parts', part: 'Part', reason: 'Reason', isNew: 'new', gone: 'Taken out', newTexts: 'Every text that changes', mend: 'What has to be changed', after: 'After the change', work: 'Work', page: 'Page', wait: 'What can wait', meanwhile: 'Until it is changed', checked: 'How this was checked',
    rehearsal: 'Rehearsal with real people', do: 'Do this', expect: 'This has to happen', good: 'Good',
    use: 'How to use this list', otherwise: 'If the decision is another one', follows: 'The orders below follow', another: 'For another answer', lastCheck: 'Last check before it goes live', texts: 'New texts: somebody who grew up with the language reads them first', text: 'Text', means: 'Meaning',
    said: 'said in the recording', added: 'found while checking', seen: 'seen', tried: 'tried', measured: 'measured', read: 'read in the source', inferred: 'inferred, not seen',
    critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low',
    criticalMeans: 'the main task cannot be finished, money or data is lost, people see data of others, or a store will refuse the app', highMeans: 'many people fail, give up or decide wrongly, or some cannot use it at all', mediumMeans: 'costs time or trust, and there is a way around', lowMeans: 'rare or cosmetic',
    S: 'one place', M: 'several places, or two teams', L: 'a new part, or a change of the data', sizeS: 'small', sizeM: 'medium', sizeL: 'large',
  },
  my: {
    comma: '၊ ', stop: '။', findings: 'တွေ့ရှိချက်', figure: 'ပုံ', quote: 'ပြောခဲ့သည်', where: 'နေရာ', order: 'ဘာကို အရင် လုပ်မလဲ၊ ဘယ်သူ လုပ်မလဲ', orderOne: 'ဘာကို အရင် လုပ်မလဲ', step: 'အဆင့်', rules: 'တစ်ခုလုံး လိုက်နာရန် စည်းမျဉ်းများ', works: 'ကောင်းနေသော အပိုင်းများ (ပြင်ရင်း မပျက်စေရန်)', summary: 'တွေ့ရှိချက် အားလုံး',
    finding: 'တွေ့ရှိချက်', time: 'အချိန်', priority: 'ဦးစားပေး', size: 'အရွယ်', now: 'ယခု', why: 'ဘာကြောင့်', cause: 'အကြောင်းရင်း', fix: 'ပြင်ရန်', accept: 'ပြီးပြီလား စစ်ရန်', risks: 'သတိထားရန်', cases: 'ပြင်ပြီး စမ်းထားသည်များ',
    details: 'တွေ့ရှိချက် တစ်ခုချင်း', checklists: 'အဖွဲ့အလိုက် စာရင်း', decisions: 'ဆုံးဖြတ်ရန်', affects: 'ဆိုင်သော တွေ့ရှိချက်', small: 'အသေးအဖွဲများ (အနီးရှိ အလုပ်နှင့် တွဲပြင်ရန်)', ideas: 'အကြံအသစ်များ (အမှား မဟုတ်ပါ)', leftOut: 'ပြောခဲ့သော်လည်း တွေ့ရှိချက်ထဲ မထည့်သည်များ', later: 'နောက်မှ လုပ်နိုင်သည်များ', notChecked: 'မစစ်ရသေးသော အပိုင်း', sources: 'ကိုးကားချက်များ',
    asked: 'မေးထားသည်များ', plan: 'အချိန်ဇယား', task: 'အလုပ်', who: 'ဘယ်သူ', when: 'ရက်', by: 'နောက်ဆုံးရက်', waiting: 'အလယ်လွတ် အတန်းများသည် တခြားသူကို စောင့်ရမည့် အချိန်', goal: 'မီရမည့် ရက်',
    question: 'မေးခွန်း', today: 'ယခု', choices: 'ရွေးနိုင်သည်များ', advice: 'အကြံပြုချက်', answer: 'သင့် ဆုံးဖြတ်ချက်', youDecide: 'ဆုံးဖြတ်ပေးရန်',
    worst: 'ယခု ဖြစ်နေသည်များ', pages: 'ပြင်ပြီးနောက် စာမျက်နှာ', parts: 'အပိုင်းများ၏ အစီအစဉ် အသစ်', part: 'အပိုင်း', reason: 'အကြောင်းပြချက်', isNew: 'အသစ်', gone: 'ဖြုတ်ရန်', newTexts: 'ပြောင်းရမည့် စာသား အားလုံး', mend: 'ပြင်ရမည့် အချက်များ', after: 'ပြင်ပြီးနောက်', work: 'အလုပ်', page: 'စာမျက်နှာ', wait: 'စောင့်နိုင်သည့် အချက်များ', meanwhile: 'မပြင်မီ ကာလ', checked: 'စစ်ဆေးပုံ',
    rehearsal: 'လူအစစ်များနှင့် စမ်းသပ်ခြင်း', do: 'လုပ်ရန်', expect: 'ဖြစ်ရမည့် ရလဒ်', good: 'ရပြီ',
    use: 'ဤစာရင်း အသုံးပြုပုံ', otherwise: 'တခြား ဆုံးဖြတ်ချက် ဆိုလျှင်', follows: 'ဤစာရင်း လိုက်နာထားသည့် အဖြေ', another: 'တခြားအဖြေ ဆိုလျှင် ပြင်ရန်', lastCheck: 'အသုံးမပြုမီ နောက်ဆုံး စစ်ရန်', texts: 'စာသားအသစ်များ (ထိုဘာသာစကား ပြောသူ အရင် ဖတ်ပေးရန်)', text: 'စာသား', means: 'အဓိပ္ပာယ်',
    said: 'recording ထဲတွင် ပြောခဲ့သည်', added: 'စစ်ရင်း ထပ်တွေ့သည်', seen: 'မျက်မြင်', tried: 'စမ်းကြည့်ပြီး', measured: 'တိုင်းတာပြီး', read: 'code ထဲတွင် ဖတ်၍ တွေ့သည်', inferred: 'ခန့်မှန်း',
    critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low',
    criticalMeans: 'အဓိက အလုပ် မပြီးနိုင်၊ ငွေ သို့မဟုတ် ဒေတာ ဆုံးရှုံး၊ သူတစ်ပါး၏ အချက်အလက် မြင်ရ၊ store က app ကို လက်မခံ', highMeans: 'လူအများ မှား သို့မဟုတ် လက်လျှော့၊ တချို့ လုံးဝ မသုံးနိုင်', mediumMeans: 'အချိန်ကုန်၊ ယုံကြည်မှု လျော့၊ သို့သော် တခြားနည်း ရှိ', lowMeans: 'အသေးအဖွဲ သို့မဟုတ် ဖြစ်ခဲ',
    S: 'တစ်နေရာ', M: 'နေရာ အများ သို့မဟုတ် အဖွဲ့ 2 ဖွဲ့', L: 'အပိုင်းသစ် သို့မဟုတ် ဒေတာ ပြောင်းရ', sizeS: 'အသေး', sizeM: 'အလတ်', sizeL: 'အကြီး',
  },
};

/** The parts of each paper, in the order in which its reader needs them. The page and the Markdown both follow it. */
export const PARTS = {
  report: ['worst', 'pages', 'order', 'decisions', 'plan', 'rules', 'works', 'all', 'details', 'small', 'rehearsal', 'lastCheck', 'texts', 'checklists', 'ideas', 'leftOut', 'later', 'notChecked', 'sources'],
  owners: ['worst', 'pages', 'works', 'decisions', 'plan', 'mend', 'details', 'wait', 'rehearsal', 'ideas', 'leftOut', 'later', 'checked', 'notChecked'],
  worklist: ['use', 'order', 'otherwise', 'rules', 'pages', 'details', 'small', 'works', 'lastCheck', 'texts', 'sources'],
};

export const list = (value) => (Array.isArray(value) ? value : value ? [value] : []);
export const quoted = (quote) => (typeof quote === 'string' ? { text: quote } : quote);
/** What does not come out twice, and what belongs to the time after the date to meet. */
export const laterOnes = (data) => new Set(list(data.order).filter((step) => step.later).flatMap((step) => list(step.findings).map(String)));
/** Findings in the order of the file, together under their theme: [theme, findings]. Without themes there is one group with no name. */
export function byTheme(findings) {
  const groups = new Map();
  for (const f of findings) { const name = f.theme ?? ''; groups.set(name, [...groups.get(name) ?? [], f]); }
  return [...groups];
}
/** The parts of a page in their new order, at the end those that go: [new place, name, place today, reason]. */
export function newOrder(parts, t) {
  let place = 0;
  return [...list(parts).filter((one) => !one.gone), ...list(parts).filter((one) => one.gone)].map((one) => (one.gone ? ['–', one.part, one.today ?? '', [t.gone, one.why].filter(Boolean).join(': ')] : [place += 1, one.part, one.today ?? t.isNew, one.why ?? '']));
}
/** The pictures of a page: first those of today, then those after the changes. */
export const todayFirst = (evidence) => [...list(evidence).filter((e) => !e.after), ...list(evidence).filter((e) => e.after)];
/** The decisions that a finding waits for. */
export const waitsFor = (data, id) => list(data.decisions).filter((d) => list(d.findings).map(String).includes(String(id))).map((d) => d.id);

/**
 * Words from the screen stand in quotation marks, in the font of the text. Only addresses, names in the code and values
 * look like typing. A name that could be both ("Switch") counts as a word; ``Switch`` with two backticks is always code.
 */
const CODE = [
  /^\/[!-~…]*$/, // an address in the product
  /^[!-~]+\.[a-z]{2,4}:\d+(?:[–-]\d+)?$/, // file:line
  /^[/.#@<{[]|^\$[a-z_]|^\?\w+=|^-+[a-z]|\w[=(]["'\w)]|[<>{};_]|\[\w|^\d{3}$|^[a-z]+(?:[A-Z]|-[a-z])|^[a-z-]+: ?[\w#"'-]|\.[a-z]{2,4}$|^https?:/,
  /^[A-Z]\w+(?:\.[A-Z]\w+)+$|^(?:[A-Z]+[a-z\d]+){3,}$|^[A-Z]{2,} \//, // Stack.Toolbar, NavigationBarView, POST /orders
  /^[a-z_$][\w$]*(?:\??\.[a-z_$][\w$]*)+(?:\(\))?$/, // booking.status
  /^(?:text|image|application|audio|video|multipart|font)\/[\w.+*-]+$/, // text/html
  /^(?:Accept|Cache|Content|Retry|Set|User|If|Last|Access|Strict|Referrer|Idempotency|Sec|Cross|X)-[A-Z][\w-]*(?::.*)?$/, // Retry-After
];
export const isCode = (text) => CODE.slice(0, 2).some((rule) => rule.test(text)) || (!/[^\x00-\x7f]/.test(text) && CODE.slice(2).some((rule) => rule.test(text)));

/** Words of the workshop. They mean nothing to somebody who runs a shop, a school or a bus company. */
const WORKSHOP = /\b(?:API|ARIA|CSS|DOM|HTML|HTTP|JSON|SDK|SQL|URL|WCAG|JavaScript|TypeScript|React|back-?end|front-?end|breakpoints?|cookies?|deploy\w*|endpoints?|idempoten\w+|localhost|middleware|modals?|null|payload|props?|refactor\w*|repository|status code|timeout|tokens?|viewport)\b/i;
const FILE = /(?<![\w@/.])[\w./-]*\w\.(?:mjs|cjs|jsx?|tsx?|css|scss|html?|php|py|rb|go|kt|swift|vue|json|ya?ml|sql|diff|patch)(?![\w@])(?::\d+)?/i;
/** The first thing in a text that only a developer reads, else null. */
export function forDevelopers(text) {
  const code = [...String(text).matchAll(/``([^`]+)``|`([^`]+)`/g)].map(([, sure, words]) => sure ?? (isCode(words) ? words : null)).find(Boolean);
  return code ?? String(text).match(FILE)?.[0] ?? String(text).replace(/`[^`]*`/g, '').match(WORKSHOP)?.[0] ?? null;
}

const dayOf = (text) => Date.parse(`${text}T00:00:00Z`);
const timeOf = (value) => (/^\d{4}-\d\d-\d\d$/.test(value) ? dayOf(value) : Number(value));
/** Findings, pages and lists are numbered with 0 to 9, so dates are too. The short names of Burmese months say something else as words. */
const dates = (language, month = /^my\b/.test(language) ? 'long' : 'short') => new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : language, { day: 'numeric', month, timeZone: 'UTC', numberingSystem: 'latn' });
/** "2026-12-29" as people of that language write it, without the year. What is no date stays as it is. */
export const dateWords = (value, language) => (Number.isNaN(timeOf(value)) ? String(value) : dates(language).format(timeOf(value)));
/** Only the day of the month, for a row of dates that has named the month already. */
export const dayWords = (value, language) => dates(language, undefined).formatToParts(timeOf(value)).find(({ type }) => type === 'day').value;
/** "26 – 28 Dec", "27 Dec – 2 Jan": the month once, never the year. */
export function spanWords(from, to, language) {
  const [first, last] = [from ?? to, to ?? from].map(timeOf);
  if (first === last || Number.isNaN(first + last)) return [...new Set([from ?? to, to ?? from])].map((value) => dateWords(value, language)).join(' – ');
  const near = new Date(first).getUTCFullYear() === new Date(last).getUTCFullYear();
  return near ? dates(language).formatRange(first, last).replace(/[\u2009\u202f]/g, ' ') : `${dateWords(first, language)} – ${dateWords(last, language)}`;
}
