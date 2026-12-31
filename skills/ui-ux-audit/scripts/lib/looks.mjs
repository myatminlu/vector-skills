/**
 * Two looks at a page (`look()` of a visitor in flow.mjs), and what lies between them: which words are new, which have gone,
 * what was typed and is empty now, what the bars have lost. For flow-walk.mjs, which goes a way many times, and for step.mjs,
 * which goes it once, one press at a time.
 */
import { sleep } from './browser.mjs';
import { pathOf } from './flow.mjs';

/** Words of a refusal. They only help to tell a message from other new words. */
export const FAILURE = /\b(errors?|fail(ed|ure|s)?|invalid|incorrect|wrong|unable|can ?not|can['’]t|could ?n[o'’]t|did ?n[o'’]t|was ?n[o'’]t|sorry|try again|try later|expired|denied|offline|problem|required|missing|no (internet|network|connection)|already (taken|used|in use|exists|registered|reserved|booked)|too (short|long|many)|not (yet |been )*(found|valid|possible|allowed|available|saved|sent|stored|reserved|booked|paid|changed))\b|မအောင်မြင်|မှားယွင်း|မှားနေ|မမှန်|ကြိုးစား|ထပ်စမ်း|မရပါ|မရသေး|မရနိုင်|မတွေ့|လိုအပ်|ပြဿနာ|ပြတ်တောက်/i;
/** Words that a program says to a program. */
export const FOR_MACHINES = [
  /\b(failed to fetch|fetch failed|networkerror|network request failed|load failed|internal server error|axioserror|(type|reference|syntax)error|traceback|stack trace)\b/i,
  /\b(status|error|http)( code)?\W{0,3}[45]\d\d\b|^\W*[45]\d\d\W*($|error|internal|bad |not found|server|service)/i,
  /^\W*(network error|bad request|unauthori[sz]ed|forbidden|unprocessable (entity|content)|conflict|service unavailable|bad gateway|gateway time-?out)\W*$/i,
  /unexpected (token|end of)|in JSON at|not valid JSON|cannot read propert|is not a function|\bis (null|not defined)\b|\bundefined\b|\[object |\bNaN\b/,
  /\bE[A-Z]{4,}(REFUSED|RESET|FOUND|OUT)\b|\b(E|ERR|ERROR)_[A-Z_]{3,}|\b[A-Z]+_[A-Z_]*(ERROR|FAILED|FAILURE|INVALID|EXCEPTION|VIOLATION|REQUIRED|EXISTS|FOUND|DENIED|TIMEOUT|UNAUTHORIZED|FORBIDDEN)\b/,
  /SQLSTATE|SQL syntax|duplicate (key|entry)|(foreign key|unique) constraint|\b\w+(Exception|Error)\b\s*:/,
];
export const forMachines = (text) => FOR_MACHINES.some((words) => words.test(text));

export const quote = (text, most = 60) => `"${text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text}"`;
export const some = (words, most = 3) => `${words.slice(0, most).map((word) => quote(word)).join(', ')}${words.length > most ? ` and ${words.length - most} more` : ''}`;
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const two = (n) => String(n).padStart(2, '0');
export const capital = (text) => `${text[0].toUpperCase()}${text.slice(1)}`;
/** What brings a session, not an order. */
export const SIGN_IN = /\/(sign-?in|log-?in|sessions?|auth|authenticate|authorize|token|oauth2?)(\/|$)/i;

// ------------------------------------------------------------------------------------------------ what is different

/** A line that says that something is wrong: it is dressed as an error, or it is announced and speaks of one. */
export const complains = (line) => !line.control && (line.error || (line.alert && (FAILURE.test(line.text) || forMachines(line.text))));
export const same = (text) => text.toLowerCase();
export const wordsOf = (look) => new Set(look.lines.map(({ text }) => same(text)));
/** How often each line stands there. With `plain` every number counts as the same. */
export const countsOf = (look, plain) => { const counts = new Map(); for (const { text } of look.lines) { const line = plain ? same(text).replace(/\d+/g, '0') : same(text); counts.set(line, (counts.get(line) ?? 0) + 1); } return counts; };
/** Boxes that are ticked and buttons that stay pressed say something too. */
export const statesOf = (look) => [...look.fields.filter((field) => field.choice && field.on && field.shown).map(({ name }) => name), ...look.chosen];
export const without = (list, others) => { const known = new Set(others); return list.filter((item) => !known.has(item)); };
/** Every text once, with all that is known of it: the same words may stand in the page and be announced in another place. */
export const once = (lines) => {
  const met = new Map();
  for (const line of lines) {
    const had = met.get(same(line.text));
    if (!had) { met.set(same(line.text), { ...line }); continue; }
    for (const mark of ['alert', 'error', 'seen']) had[mark] ||= line[mark];
    for (const mark of ['control', 'frame']) had[mark] &&= line[mark];
  }
  return [...met.values()];
};
/** Lines that stand in `after` and not in `before`. */
export const fresh = (before, after) => { const known = wordsOf(before); return once(after.lines.filter(({ text }) => !known.has(same(text)))); };
/** Lines that stand in `after` more often than in `before`: one more row of a list says "Paid". */
export const grown = (before, after) => { const [had, has] = [countsOf(before), countsOf(after)]; return once(after.lines.filter(({ text }) => has.get(same(text)) > (had.get(same(text)) ?? 0))); };
export const placeOf = (url) => { try { return new URL(url).pathname; } catch { return url; } };
/** Nothing that a person could read or see chosen is different. */
export const sameSight = (a, b) => a.url === b.url && a.dialog === b.dialog && Math.abs(a.y - b.y) < 4 && a.lines.length === b.lines.length && !fresh(a, b).length && !fresh(b, a).length && !without(statesOf(a), statesOf(b)).length && !without(statesOf(b), statesOf(a)).length;

/** The control that was pressed and a little around it: its ring and its shade say nothing about what follows. */
export const aroundOf = (look) => look.pressed && [look.pressed.box[0] - 6, look.pressed.box[1] - 6, look.pressed.box[2] + 12, look.pressed.box[3] + 12];

/** What a person had typed or chosen and no longer finds. A password that is asked for again is good manners. */
export function lostFields(before, after) {
  const now = new Map(after.fields.map((field) => [field.key, field]));
  return before.fields.filter((field) => field.kind !== 'password' && (field.choice ? field.on : field.value)).filter((field) => { const other = now.get(field.key); return other && (field.choice ? !other.on : !other.value); });
}
/** "Name" and "Phone" are empty, "Ladders" is no longer chosen */
export const saysLost = (fields) => {
  const [typed, chosen] = [false, true].map((choice) => [...new Set(fields.filter((field) => !!field.choice === choice).map(({ name }) => name))]);
  return [typed.length ? `${some(typed)} ${typed.length > 1 ? 'are' : 'is'} empty` : '', chosen.length ? `${some(chosen)} ${chosen.length > 1 ? 'are' : 'is'} no longer chosen` : ''].filter(Boolean).join(', ');
};

/** The lines that make two looks different, or null when they are few: a clock, a counter, one more message. */
export function otherLines(left, now) {
  const [was, is] = [countsOf(left, true), countsOf(now, true)];
  const [gone, come] = [[...was.keys()].filter((line) => !is.has(line)), [...is.keys()].filter((line) => !was.has(line))];
  if (is.size < 3 && was.size > 5) return 'it is almost empty';
  if (!((gone.length > 1 && gone.length > was.size * 0.15) || (come.length > 1 && come.length > is.size * 0.15))) return null;
  const words = (keys, look) => once(look.lines.filter(({ text }) => keys.includes(same(text).replace(/\d+/g, '0')))).map(({ text }) => text);
  return [gone.length ? `${plural(gone.length, 'line')} gone (${some(words(gone, left), 2)})` : '', come.length ? `${plural(come.length, 'other line')} there (${some(words(come, now), 2)})` : ''].filter(Boolean).join(', ');
}

export const ASKS_FIRST = 'the browser asks whether the form shall be sent again, in the place of the page. The page was the answer to a form: let the server answer a form with a redirect (303) to a page of its own';

/**
 * How a page differs from the page that was left: words for each thing that is not as it was, or an empty list. Words
 * that went `on` to the next address are used up: a search field may be empty again.
 */
export function changedSince(left, now, on = '') {
  const taken = same(pathOf(on).replaceAll('+', ' '));
  if (/^chrome-error:/.test(now.url)) return [ASKS_FIRST];
  if (placeOf(left.url) !== placeOf(now.url)) return [`it leads to ${now.url === 'about:blank' ? 'an empty window' : pathOf(now.url)}, not to ${pathOf(left.url)}`];
  const out = [];
  const lost = lostFields(left, now).filter((field) => field.choice || !taken.includes(same(field.value)));
  const other = left.fields.filter((field) => !field.choice && field.value && field.kind !== 'password').map((field) => [field, now.fields.find(({ key }) => key === field.key)]).filter(([field, there]) => there?.value && there.value !== field.value);
  const unchosen = without(without(left.chosen, now.chosen), lost.map(({ name }) => name));
  if (lost.length) out.push(saysLost(lost));
  if (other.length) out.push(other.slice(0, 2).map(([field, there]) => `${quote(field.name)} says ${quote(there.value, 30)} and no longer ${quote(field.value, 30)}`).join(', '));
  if (unchosen.length) out.push(`${some(unchosen)} ${unchosen.length > 1 ? 'are' : 'is'} no longer chosen`);
  const lines = otherLines(left, now);
  if (lines) out.push(lines);
  // Less than one window is no way: a step of a form may begin at its top again.
  if (left.y > left.height && Math.abs(left.y - now.y) > left.height / 2) out.push(`people were ${left.y} px down the page and are now at ${now.y ? `${now.y} px` : 'the top'}`);
  return out;
}

/** The new words, those first that tell something: a message, then the text of the page, then its menu and its buttons. */
export const newsOf = (before, after) => fresh(before, after).map((line) => ({ ...line, weight: (complains(line) || line.alert ? 0 : 2) + (line.frame ? 2 : 0) + (line.control ? 1 : 0) })).sort((a, b) => a.weight - b.weight).map(({ text }) => text);

/** What the bars of a page have when its address is opened, and have not after the press that led there. A counter that has moved on is no other button. */
const lostBars = (had, has) => { const plain = (name) => same(name).replace(/\p{N}+/gu, '0'); const known = new Set(had.map(plain)); return has.filter((name) => !known.has(plain(name))); };

/** Looks again and again while a wheel turns, for at most six seconds. */
export async function rest(visitor, before) {
  for (const end = Date.now() + 6000; ;) {
    const look = await visitor.look();
    if (Date.now() > end || !look.busy.some((one) => !one.startsWith('moving ') && !before.busy.includes(one))) return look;
    await visitor.pause(200);
  }
}

/** What the bars had `before` and have no more. */
export const goneFromBars = (before, after) => lostBars(after, before);

/**
 * The page that somebody was led to, beside the same address opened in a window of its own: a bookmark, a link that was
 * sent. It has to be the same page with the same way to everything else. Looks more than once, for either may be late.
 * Returns { again, here, there, lost, other }: `lost` is what only the bars of the opened page have, `other` says in words what
 * comes when it is another page. Close `again` when its picture is taken.
 */
export async function beside(visitor) {
  const again = await visitor.afresh();
  const isOther = (here, there) => !there.heading !== !here.heading || placeOf(here.url) !== placeOf(there.url) || (there.status ?? 200) >= 400 || (same(here.heading) !== same(there.heading) && !!otherLines(here, there));
  try {
    for (let tries = 0; ; tries += 1) {
      const bars = await visitor.bars();
      const [here, there] = [await visitor.look(), await again.look()];
      const lost = lostBars(bars, await again.bars());
      const other = isOther(here, there);
      if ((lost.length || other) && tries <= 5) { await sleep(400); continue; }
      const comes = /^chrome-error:/.test(there.url) ? 'the error page of the browser' : [placeOf(here.url) !== placeOf(there.url) && pathOf(there.url), there.heading ? quote(there.heading) : 'a page without a heading', there.status >= 400 && `answered ${there.status}`].filter(Boolean).join(', ');
      return { again, here, there, lost, other: other ? comes : null };
    }
  } catch (error) { await again.close(); throw error; }
}
