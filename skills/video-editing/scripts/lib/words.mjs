/**
 * Words with times. A transcript becomes a list of small units that may stand at the end of a line: words in English,
 * words with their particles in Burmese, Thai, Khmer, Lao, Japanese and Chinese, which are written without spaces.
 *
 *   const words = readWords('take.json', { fixes: { 'Wizper': 'Whisper' } });   // [{ text, glue, start, end, after, exact, cue }]
 *   const heard = filmWords(film, new Map([['host', words]]));                   // the same with times of the film
 */
import fs from 'node:fs';
import path from 'node:path';

import { UserError } from './browser.mjs';
import { readJson, readText, show } from './edit.mjs';
import { clock as minutes, readTranscript } from './media.mjs';

const SCRIPTS = [['my', /[\u1000-\u109f\ua9e0-\ua9ff\uaa60-\uaa7f]/], ['th', /[\u0e00-\u0e7f]/], ['lo', /[\u0e80-\u0eff]/], ['km', /[\u1780-\u17ff]/], ['ja', /[\u3040-\u30ff]/], ['zh', /[\u3400-\u9fff]/],
  ['ko', /[\uac00-\ud7af]/], ['ar', /[\u0600-\u06ff\u0750-\u077f]/], ['hi', /[\u0900-\u097f]/], ['he', /[\u0590-\u05ff]/], ['ru', /[\u0400-\u04ff]/]];
/** Language by its letters; English when they say nothing more. */
export const languageOf = (text) => SCRIPTS.find(([, letters]) => letters.test(text))?.[0] ?? 'en';
const UNSPACED = new Set(['my', 'th', 'lo', 'km', 'ja', 'zh']);

const SENTENCE = /[.?!…。！？။؟।៕]["'”’)\]]*$/;
const CLAUSE = /[,;:、，；：၊،؛៖–—]["'”’)\]]*$/;
/** Never at the beginning of a line: they belong to the word before them. In Burmese also the small verbs behind a verb. */
const TAIL = {
  my: new RegExp(`^(?:${'က ကို ကား သည် သည့် မှာ တွင် ၌ မှ သို့ ဆီ နှင့် နဲ့ ဖြင့် အတွက် ကြောင့် ရဲ့ ၏ များ တွေ တို့ လည်း လဲ ပဲ ပင် တောင် ဟာ ဆို ရင် လျှင် ပြီး ပြီ လို့ သော တဲ့ မယ့် နော် လား ဖို့ ရန် တာ မှု ချက် ရေး ခြင်း ဦး ယောက် ခု ကောင် လုံး စု စုက စီ စီကို ချင်း ချင်းစီ ထဲ ထဲက ထဲမှာ ထဲကို ပေါ် ပေါ်က ပေါ်မှာ ထိ အထိ တိုင်း စွာ လောက် အောင် အတွင်း အတွင်းမှာ အတွင်းက အကြား ကြား ကြားမှာ အောက် အောက်မှာ နောက် နောက်မှာ ရှေ့ ရှေ့မှာ ဘေး ဘေးမှာ'.split(' ').join('|')})$|^(?:${'တယ် မယ် ဘူး ပါ ခဲ့ နေ ထား လိုက် ကြ ရ စေ တော့ သွား လာ ပေး နိုင် ဖူး တတ် သင့် ချင် သေး လိမ့်'.split(' ').join('|')})(?!\\p{M})(?!\\p{L}\u1037?[\u1039\u103a])`, 'u'),
  th: /^(ๆ|ฯ|ครับ|ค่ะ|คะ|นะ|นี้|นั้น|แล้ว|ได้|อยู่|ไป|มา)$/, lo: /^(ໆ|ນີ້|ນັ້ນ|ແລ້ວ|ໄດ້)$/, km: /^(ៗ|ទេ|នេះ|នោះ|ហើយ)$/,
  ja: /^[\u3040-\u309fー]+$/, zh: /^[的了着过吗呢吧啊们地得]$/,
};
/** Never at the end of a line: "not" stands before the Burmese verb, a number before what it counts, what the dictionary tears off a Burmese word (အ|ရင်, တ|ကယ့်) before the rest of it, and the Thai, Lao and Khmer words for "and", "with", "of" or "that" before what they open. */
const HEAD = { my: /^(?:မ|အ|တ|တစ်|နှစ်|သုံး|လေး|ငါး|ခြောက်|ခုနစ်|ခုနှစ်|ရှစ်|ကိုး|ဆယ်|ရာ|ထောင်|သောင်း|သိန်း|သန်း|[၀-၉]+)$/, zh: /^[不没]$/,
  th: /^(ไม่|จะ|และ|กับ|พร้อม|พร้อมกับ|หรือ|ที่|ของ|ใน|จาก|โดย|เพื่อ|แต่|ซึ่ง|เพราะ|ถ้า|เมื่อ|การ|ความ)$/, lo: /^(ບໍ່|ຈະ|ແລະ|ກັບ|ຫຼື|ທີ່|ຂອງ|ໃນ|ຈາກ|ເພື່ອ)$/, km: /^(មិន|និង|ឬ|នៅ|ក្នុង|ដែល|ពី|របស់|ជាមួយ|ដើម្បី)$/ };
/** Here a Burmese syllable begins. The dictionary also cuts where none does: အကော|င့်. */
const SYLLABLE = /^(?=\p{Script=Myanmar})[\p{Lo}\p{Nd}\p{P}](?!\u1037?[\u103a\u1039])/u;
/** Good places to stop: the phrase is complete after these. */
const CLOSED = { my: /(က|ကို|မှာ|တွင်|မှ|သို့|နှင့်|နဲ့|ဖြင့်|အတွက်|ကြောင့်|လည်း|ရင်|လျှင်|ပြီး|လို့|ဖို့|ရန်|တယ်|မယ်|ဘူး|တော့)$/, ja: /(は|が|を|に|で|と|も|へ|から|まで|て|ます|です|た)$/ };
/** Never at the end of a line: the next word belongs to them. Other languages in Latin letters: every very short word. */
const HANGING = {
  en: new RegExp(`^(?:${'a an the of to in on at by for from with into onto about above across against along among around behind below beside between beyond during near over per through toward towards under until upon via within without and or nor but as if than that which who whom whose what when where while because before after since though although unless whether how why so my your his her its our their this these those another any both each either every some such only just almost even is are was were am be been has have had do does did will would can could should must may might not no very more most i you he she we they it cannot'.replaceAll(' ', '|')}|(?:i|you|he|she|it|we|they|there|who|what|that|let)['’](?:m|re|s|ve|ll|d)|[a-z]+n['’]t)$`, 'i'),
  ar: /^(?:[وف]?(?:في|من|على|إلى|الى|عن|مع|أن|ان|إن|لا|ما|لم|لن|قد|هل|كم|هذا|هذه|ذلك|تلك|كل|غير|بين|أو|او|ثم|يا)|ومعه|ومعها|ومعهم)$/,
};
/** Words that open something new: a clause (a good place), or only a phrase. */
const CLAUSES = { en: /^(and|or|nor|but|because|so|that|which|who|whose|what|how|why|when|while|if|then|before|after|since|until|where|although|though|unless|whether|i|he|she|we|they)$/i };
const PHRASES = { en: /^(to|in|on|at|by|for|from|with|into|onto|about|over|under|through|between|without|during|against|around|behind|across|above|below|beside|beneath|beyond|near|inside|outside|within|towards?|along)$/i };
/** "an old | man": the word behind one of these is often an adjective, and then the noun is still to come. */
const NOUN_TO_COME = /^(a|an|the|my|your|his|her|its|our|their|this|these|those|another|every|each|some|any|no)$/i;
/** English verbs with a second part ("came in", "ran out of"), which stands before another small word or ends the sentence. */
const SECOND = /^(in|on|out|up|down|off|over|away|back|through|around|along|about|by)$/i;
/** Numbers, also written as words: they stay together, and with what they count. */
const NUMBER = /^(\d[\d.,]*|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion)$/i;
/** Words that describe the noun behind them: the common ones, and endings that few other words have. "two small | leaves" tears them apart. */
const DESCRIBES = new RegExp(`^(?:${'first second third last next previous same own other main whole entire only few many several most enough new old young big small large little tiny huge long short high low tall wide narrow deep thin thick heavy light good better best bad worse worst great nice real right wrong left early late hot cold warm cool dry wet fresh raw hard soft strong weak fast quick slow full empty clean dirty clear dark bright black white red green blue yellow brown grey gray orange pink purple plain simple easy free cheap expensive public private local common special important different single double extra final basic normal usual average daily modern ancient sharp blunt loud quiet rich poor'.replaceAll(' ', '|')}|(?!vegetable|timetable|constable)[a-z]{3,}(?:ful|ous|[stc]ive|able|ible|less|ical))$`, 'i');
/** "about what", "in which": here the small word opens the question; in "find out what" it belongs to the verb. */
const [BEFORE_ASKING, ASKING] = [/^(in|on|by|about|over|through|around|along)$/i, /^(what|which|who|whom|whose|how|why|when|where|whether)$/i];
const BEING = /^(is|are|was|were|has|have|had)$/i;
/** "The second thing I learned": a clause that hangs on its noun without a "that". */
const CARRIES = /^(things?|way|reason|part|person|people|something|everything|anything|nothing)$/i;
const OBJECT = /^(me|him|us|them|myself|yourself|himself|herself|itself|ourselves|themselves)$/i;
const word = (unit) => unit.text.replace(/^[("“‘«]+|[)\]"”’».,;:!?…]+$/gu, '');
/** Hindi puts the small words behind the noun. */
const BEHIND = { hi: /^(का|की|के|को|में|से|पर|ने|तक|भी|ही|तो|है|हैं|था|थी|थे|हूँ|हो)$/ };
const SHORT = /^\p{Script=Latin}{1,3}$/u;

/** How good a line may end after `unit`: 3 end of a sentence, 2 end of a clause, 1 good, 0.5 fair, 0 possible, -0.5 poor, -0.75 worse, -1 bad. `later` follows `next`. */
export function strength(unit, next, language, later, before) {
  if (SENTENCE.test(unit.text) || !next) return 3;
  if (CLAUSE.test(unit.text)) return 2;
  if (UNSPACED.has(language)) return next.glue ? 2 : CLOSED[language]?.test(unit.text) ? 1 : 0;
  // A first name and a family name, New York. German writes every noun with a capital.
  if (language !== 'de' && /^\p{Lu}\p{Ll}/u.test(unit.text) && /^\p{Lu}\p{Ll}/u.test(next.text)) return -1;
  if (language === 'en') {
    const opens = (other) => other && (PHRASES.en.test(word(other)) || CLAUSES.en.test(word(other)) || /^of$/i.test(word(other)));
    const second = (part, follows) => SECOND.test(word(part)) && (!follows || CLAUSE.test(part.text) || SENTENCE.test(part.text) || opens(follows));
    const number = NUMBER.test(word(unit));
    if (/^of$/i.test(word(next))) return SECOND.test(word(unit)) ? -0.5 : number || HANGING.en.test(word(unit)) ? -1 : 0;
    if (/^there$/i.test(word(next)) && later && BEING.test(word(later)) && !HANGING.en.test(word(unit))) return 1;
    if (number) return CLAUSES.en.test(word(next)) ? 1 : -1;
    if (/^there$/i.test(word(unit)) && BEING.test(word(next))) return -1;
    if (BEING.test(word(unit)) && NOUN_TO_COME.test(word(next))) return -0.5; // "there was | no other shop" rather than "was | going"
    if (/^(do|does|did)$/i.test(word(unit)) && PHRASES.en.test(word(next))) return 0.5; // "what that does | to a company"
    if (PHRASES.en.test(word(unit)) && (NOUN_TO_COME.test(word(next)) || NUMBER.test(word(next)))) return -0.75; // "about | the most expensive mistake" is better than "the most | expensive"
    if (/^(this|these|those)$/i.test(word(unit)) && opens(next)) return CLAUSES.en.test(word(next)) ? 1 : 0.5; // "do this | on Monday": it stands for the noun
    if (second(next, later) || OBJECT.test(word(next))) return -1;
    if (/^(you|it)$/i.test(word(unit)) && opens(next)) return CLAUSES.en.test(word(next)) ? 1 : 0.5; // "thank you | for", "fix it | before"
    if (later && OBJECT.test(word(later)) && (PHRASES.en.test(word(next)) || /^(after|before)$/i.test(word(next)))) return 0; // "ran after him" is short enough to stay whole
    if (second(unit, next)) return BEFORE_ASKING.test(word(unit)) && ASKING.test(word(next)) ? -1 : 1;
    if (CARRIES.test(word(unit)) && /^(I|you|he|she|we|they|it)$/i.test(word(next)) && !(before && /^(this|that)$/i.test(word(before)))) return -0.5; // "this way | I can" is another clause
    if (CARRIES.test(word(next)) && before && NOUN_TO_COME.test(word(before))) return -1; // "the second | thing"
    if (DESCRIBES.test(word(unit)) && !HANGING.en.test(word(next)) && !opens(next)) return -1; // "small | leaves"
  }
  if ((HANGING[language] ?? (language === 'vi' ? /^$/ : SHORT)).test(unit.text) || BEHIND[language]?.test(next.text)) return -1;
  if (CLAUSES[language]?.test(next.text) || BEHIND[language]?.test(unit.text)) return 1;
  if ((PHRASES[language] ?? SHORT).test(next.text)) return 0.5;
  // In "my doctor | tells me" the next word is a verb, so the noun was there already.
  const verb = later && (OBJECT.test(word(later)) || NOUN_TO_COME.test(word(later)));
  if (language === 'en' && before && (NOUN_TO_COME.test(word(before)) || NUMBER.test(word(before))) && !HANGING.en.test(word(next)) && !verb) return -0.5;
  // "mit einem grünen | Fahrrad": in German the noun is the one with the capital.
  return language === 'de' && /^\p{Ll}/u.test(unit.text) && /^\p{Lu}\p{Ll}/u.test(next.text) ? -0.5 : 0;
}

/** "and, um, I asked" → "and I asked", but "he said, um, my doctor" → "he said, my doctor": the commas around a filler that goes. */
export const bridged = (text, language) => (text.endsWith(',') && HANGING[language]?.test(text.slice(0, -1)) ? text.slice(0, -1) : text);

/** The language a transcript names itself: Whisper writes it into the file, people write it into the name (film.es.srt). */
function languageIn(file) {
  if (/\.json$/i.test(file)) { const data = readJson(file); const told = data.language ?? data.result?.language; if (/^[a-z]{2,3}$/.test(told)) return told; }
  const [, code] = path.basename(file).match(/(?:^|[._-])([a-z]{2})(?:[_-][A-Z]{2})?\.\w+$/) ?? [];
  return code && new Intl.DisplayNames(['en'], { type: 'language' }).of(code) !== code ? code : undefined;
}

/**
 * Transcripts that lie beside a recording under its name, the best first: one with times for every word, then talk.json,
 * talk.srt and talk.vtt, last the others, such as talk.es.srt. talk-words.json and talk_transcript.srt count as well.
 */
export function wordsBeside(file) {
  const [folder, plain] = [path.dirname(file), (name) => name.normalize('NFC').toLowerCase()];
  if (!fs.existsSync(folder)) return [];
  const base = plain(path.basename(file).replace(/\.\w+$/, ''));
  const found = fs.readdirSync(folder, { withFileTypes: true }).filter((entry) => !entry.isDirectory()).flatMap(({ name }) => {
    if (!plain(name).startsWith(base)) return [];
    const [, others, ending] = plain(name).slice(base.length).match(/^((?:[-_ .](?:words|transcript))?|\.[^/]*)\.(json|srt|vtt)$/) ?? [];
    if (!ending) return [];
    const text = ending === 'json' ? fs.readFileSync(path.join(folder, name), 'utf8') : '';
    // Phones and clouds put .json files beside a recording that hold other facts about it.
    if (text && !/^\uFEFF?\s*\[|"(segments|transcription|chunks)"\s*:/.test(text)) return [];
    const exact = /"(words|tokens)"\s*:\s*\[\s*\{/.test(text);
    return [{ name, rank: (/^\./.test(others) && !/^\.(words|transcript)$/.test(others) ? 10 : exact ? 0 : 1) + ['json', 'srt', 'vtt'].indexOf(ending) }];
  });
  return found.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name)).map(({ name }) => path.join(folder, name));
}

/** Text → pieces that must stay together: [{ text, glue, at }]; `keep` holds names that a dictionary would tear apart. */
export function unitsOf(text, language = languageOf(text), keep = []) {
  const units = [];
  if (!UNSPACED.has(language)) {
    for (const match of text.matchAll(/\S+/g)) units.push({ text: match[0], glue: units.length ? ' ' : '', at: match.index });
    // A dash or a quotation mark alone is no word.
    return units.reduce((list, unit) => { if (list.length && /^[\p{P}\p{S}]+$/u.test(unit.text) && !/^[(\["“‘«]/.test(unit.text)) list.at(-1).text += unit.glue + unit.text; else list.push(unit); return list; }, []);
  }
  const held = keep.filter(Boolean).flatMap((name) => { const found = []; for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + name.length)) found.push([at, at + name.length]); return found; });
  let [glue, head] = ['', false];
  for (const { segment, index } of new Intl.Segmenter(language, { granularity: 'word' }).segment(text)) {
    if (!segment.trim()) { [glue, head] = [' ', false]; continue; }
    const last = units.at(-1);
    const inside = held.some(([from, to]) => index > from && index < to);
    const sign = /^[\p{P}\p{S}\p{M}]+$/u.test(segment) && !/^[(\["“‘«「『（]/.test(segment);
    const torn = /^\p{Script=Myanmar}/u.test(segment) && (!SYLLABLE.test(segment) || text[index - 1] === '\u1039');
    const latin = last && /[A-Za-z0-9.%/-]$/.test(last.text) && /^[A-Za-z0-9.%/-]/.test(segment);
    const opened = last && /[(\["“‘«「『（]$/.test(last.text);
    if (last && !glue && (head || inside || sign || torn || latin || opened || TAIL[language]?.test(segment))) last.text += segment;
    else units.push({ text: segment, glue: units.length ? glue : '', at: index });
    [glue, head] = ['', HEAD[language]?.test(segment) ?? false];
  }
  return units;
}

/** Characters as a reader counts them: signs above and below a letter are part of it. */
export const lengthOf = (text) => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].length;

/** The timed lines of a transcript or a caption file: [{ start, end, text, words? }]. What is wrong with the file is told with its name. */
export function cuesOf(file) {
  if (/\.json$/i.test(file)) readJson(file); else readText(file);
  try {
    return readTranscript(file);
  } catch (error) {
    throw error instanceof UserError ? new UserError(error.message.replaceAll(file, show(path.resolve(file)))) : error;
  }
}

/** whisper.cpp writes tokens (-ojf), not words: put them together again. */
function tokenWords(file) {
  if (!/\.json$/i.test(file)) return null;
  const data = readJson(file);
  if (!data.transcription?.some((cue) => cue.tokens?.length)) return null;
  return data.transcription.filter((cue) => cue.text?.trim()).map((cue) => {
    const words = [];
    for (const { text = '', offsets } of cue.tokens ?? []) {
      if (/^\[_.*\]$/.test(text) || !offsets) continue;
      if (/^\s/.test(text) || !words.length) words.push({ text: text.trim(), start: offsets.from / 1000, end: offsets.to / 1000 }); else Object.assign(words.at(-1), { text: words.at(-1).text + text, end: offsets.to / 1000 });
    }
    return { start: cue.offsets.from / 1000, end: cue.offsets.to / 1000, text: cue.text.trim(), words: words.filter((word) => word.text) };
  });
}

/** Lines with one word each (whisper.cpp -ml 1 and others) are words, not sentences. */
function gathered(cues) {
  if (cues.some((cue) => cue.words) || cues.filter((cue) => !/\s/.test(cue.text) && cue.end - cue.start < 1.2).length < cues.length * 0.8 || UNSPACED.has(languageOf(cues.map((cue) => cue.text).join('')))) return cues;
  const sentences = [];
  for (const { text, start, end } of cues) {
    const last = sentences.at(-1);
    if (last && !SENTENCE.test(last.text) && start - last.end < 1) { last.words.push({ text, start, end }); last.text += ` ${text}`; last.end = end; } else sentences.push({ text, start, end, words: [{ text, start, end }] });
  }
  return sentences;
}

/** For every letter of the line the moment it is spoken: from the word times, or spread evenly when there are none. */
function clockOf(cue) {
  const times = new Float64Array(cue.text.length + 1);
  const spread = (from, to, start, end) => { for (let i = from; i <= to; i += 1) times[i] = start + ((end - start) * (i - from)) / Math.max(1, to - from); };
  spread(0, cue.text.length, cue.start, cue.end);
  const ends = [];
  let at = 0;
  for (const word of cue.words ?? []) {
    const found = cue.text.indexOf(word.text, at);
    if (found < 0 || found > at + 40) continue;
    spread(found, found + word.text.length, word.start, word.end);
    ends.push([found + word.text.length, word.end]);
    at = found + word.text.length;
  }
  return { at: (i) => times[i], endAt: (i) => ends.find(([place]) => place === i)?.[1] ?? times[i], exact: ends.length > 0 };
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Burmese in the old Zawgyi encoding: the sign e and the medial r stand before their letter. In Unicode no word begins with them. */
const ZAWGYI = /(?:^|[\s"'“‘([၊။])[\u1031\u103b]/;

/** One line of a transcript as units with times. */
export function timed(cue, { language, keep = [], fixes = {}, cue: number = 0 } = {}) {
  if (ZAWGYI.test(cue.text)) throw new UserError(`"${cue.text.slice(0, 40)}" is Burmese in the old Zawgyi encoding: in the film and on every phone the letters would stand in the wrong order. Convert the text to Unicode first (references/captions.md).`);
  let line = cue;
  for (const [wrong, right] of Object.entries(fixes)) {
    // Corrected words take the time of the wrong ones, so the line is rebuilt around them.
    const spaced = !UNSPACED.has(languageOf(wrong));
    const pattern = new RegExp(`${spaced ? '(?<![\\p{L}\\p{N}])' : ''}${escape(wrong)}${spaced ? '(?![\\p{L}\\p{N}])' : ''}`, 'giu');
    for (let match = pattern.exec(line.text); match; match = pattern.exec(line.text)) {
      const clock = clockOf(line);
      const [from, to] = [match.index, match.index + match[0].length];
      const words = clock.exact ? [...line.text.slice(0, from).matchAll(/\S+/g)].map((m) => ({ text: m[0], start: clock.at(m.index), end: clock.endAt(m.index + m[0].length) }))
        .concat({ text: right, start: clock.at(from), end: clock.endAt(to) }, [...line.text.slice(to).matchAll(/\S+/g)].map((m) => ({ text: m[0], start: clock.at(to + m.index), end: clock.endAt(to + m.index + m[0].length) }))) : undefined;
      line = { ...line, text: line.text.slice(0, from) + right + line.text.slice(to), words };
      pattern.lastIndex = from + right.length;
    }
  }
  const spoken = language ?? languageOf(line.text);
  const clock = clockOf(line);
  const units = unitsOf(line.text, UNSPACED.has(languageOf(line.text)) ? languageOf(line.text) : spoken, keep).map((unit) => ({ text: unit.text, glue: unit.glue, start: clock.at(unit.at), end: clock.endAt(unit.at + unit.text.length), exact: clock.exact, cue: number }));
  return units.map((unit, i) => ({ ...unit, after: strength(unit, units[i + 1], languageOf(line.text) === 'en' ? spoken : languageOf(line.text), units[i + 2], units[i - 1]) }));
}

/** How a caption file breaks its own entries: for each one the letters before the end of every line. */
function ownLines(file) {
  if (/\.json$/i.test(file)) return [];
  const entries = readText(file).replace(/\r/g, '').split(/\n\s*\n/).map((entry) => entry.match(/-->[^\n]*\n([\s\S]*)/)?.[1].replace(/<[^>]+>|\{\\[^}]*\}/g, '').split('\n').map((line) => bare(line).length)).filter((lines) => lines?.some(Boolean));
  return entries.map((lines) => lines.filter(Boolean).map((_, i, all) => all.slice(0, i + 1).reduce((sum, count) => sum + count, 0)));
}

/** The whole transcript as one list of units; list.language is what the file says about itself, word.line the line it stands in there. */
export function readWords(file, options = {}) {
  const given = cuesOf(file);
  const language = options.language ?? languageIn(file);
  const cues = tokenWords(file) ?? gathered(given);
  for (const cue of cues) if (cue.words) cue.words = cue.words.filter((word) => word.text.trim());
  const lines = cues === given ? ownLines(file) : [];
  const words = cues.flatMap((cue, number) => {
    const units = timed(cue, { ...options, language, cue: number });
    let count = 0;
    const ends = lines.length === cues.length ? units.map((unit) => { count += bare(unit.text).length; return count; }) : [];
    // A line that ends inside a unit is no line any more: a word was corrected on the way.
    if (ends.length && lines[number].every((end) => ends.includes(end))) units.forEach((unit, i) => { unit.line = lines[number].findIndex((end) => ends[i] <= end); });
    return units;
  });
  for (let i = 1; i < words.length; i += 1) if (!words[i].glue) words[i].glue = words[i].cue === words[i - 1].cue ? '' : ' ';
  return Object.assign(words, { language });
}

/**
 * Better guesses for words without times of their own. Subtitles only say when a line begins and ends: inside it the end of a
 * sentence belongs to a pause that can be heard, and where nobody speaks no word can be. stretches = where somebody speaks.
 */
export function settle(words, stretches) {
  for (let i = 0; i < words.length;) {
    let end = i;
    while (end < words.length && words[end].cue === words[i].cue) end += 1;
    const line = words.slice(i, end);
    i = end;
    if (line[0].exact) continue;
    const [from, to] = [line[0].start, line.at(-1).end];
    const spoken = stretches.filter(([a, b]) => b > from && a < to).map(([a, b]) => [Math.max(a, from), Math.min(b, to)]);
    const spread = (part, sounds) => {
      const total = sounds.reduce((sum, [a, b]) => sum + b - a, 0);
      const [first, last] = [part[0].start, part.at(-1).end];
      if (total < 0.05 || last <= first) return;
      const at = (time) => { let left = ((time - first) / (last - first)) * total; for (const [a, b] of sounds) { if (left <= b - a + 1e-9) return a + left; left -= b - a; } return sounds.at(-1)[1]; };
      for (const word of part) Object.assign(word, { start: at(word.start), end: at(word.end) });
    };
    if (spoken.reduce((sum, [a, b]) => sum + b - a, 0) < (to - from) * 0.2) continue;
    spread(line, spoken);
    let [k, begin] = [0, 0];
    line.forEach((word, n) => {
      if (word.after !== 3 || n === line.length - 1) return;
      const pauses = spoken.slice(begin + 1).map(([next], g) => ({ g: begin + g, long: next - spoken[begin + g][1], away: Math.max(0, spoken[begin + g][1] - word.end, word.end - next) })).filter(({ long, away }) => long > 0.12 && away < 1.5);
      const [best] = pauses.sort((a, b) => b.long - b.away * 0.35 - (a.long - a.away * 0.35));
      if (!best) return;
      spread(line.slice(k, n + 1), spoken.slice(begin, best.g + 1));
      [k, begin] = [n + 1, best.g + 1];
      spread(line.slice(k), spoken.slice(begin));
    });
  }
  return words;
}

/** The recording through which a source is heard, and how its clock runs there: time there = (time - offset) * ratio. */
export const toneOf = (own, folder) => ({ file: path.resolve(folder, own.sound?.file || own.file || ''), offset: own.sound?.file ? own.sound.offset ?? 0 : 0, ratio: 1 + (own.sound?.file ? own.sound.drift ?? 0 : 0) / 1e6 });
/**
 * The recording by which a source is compared with everything that ran beside it: its recorder. A film that is named twice,
 * once heard through the recorder and once through itself, has the same times and therefore the same tape.
 */
export const tapeOf = (own, { sources }, folder) => toneOf(Object.values(sources ?? {}).find((other) => other.sound?.file && path.resolve(folder, other.file ?? '') === path.resolve(folder, own.file ?? '')) ?? own, folder);

/**
 * Words of all sources, each in its own time: Map name → words. Sources on the same tape share one transcript; such a list
 * carries the name of the source it was taken from: words.from.
 */
export function allWords(edit, folder, options = {}) {
  const found = new Map();
  const settings = { fixes: edit.fixes, keep: Object.values(edit.fixes ?? {}), ...options };
  const moved = (words, to) => Object.assign(words.map((word) => ({ ...word, start: word.start / to.ratio + to.offset, end: word.end / to.ratio + to.offset })).filter((word) => word.end > 0), { language: words.language });
  const sources = Object.entries(edit.sources ?? {}).filter(([, own]) => own.sound !== false);
  for (const [name, own] of sources) {
    if (own.sound?.transcript) found.set(name, moved(readWords(path.resolve(folder, own.sound.transcript), settings), toneOf(own, folder)));
    else if (own.transcript) found.set(name, readWords(path.resolve(folder, own.transcript), settings));
  }
  for (const [name, own] of sources) {
    if (found.has(name)) continue;
    const tape = tapeOf(own, edit, folder);
    const twin = [...found.keys()].find((other) => !found.get(other).from && tapeOf(edit.sources[other], edit, folder).file === tape.file);
    if (!twin) continue;
    const from = tapeOf(edit.sources[twin], edit, folder);
    found.set(name, Object.assign(moved(found.get(twin).map((word) => ({ ...word, start: (word.start - from.offset) * from.ratio, end: (word.end - from.offset) * from.ratio })), tape), { from: twin }));
  }
  return found;
}

export const textOf = (words) => words.map((word, i) => (i ? word.glue : '') + word.text).join('');

/**
 * What is heard in the film, in film time. A word belongs to a piece when its middle is inside. The words of `says` win
 * over the transcript, which only gives them their times: so a name is corrected in one place, edit.json.
 * sounds = where somebody speaks in the sources without a transcript, name → [[from, to], …].
 */
export function filmWords(film, transcripts, { language, keep, fixes, notes = [], sounds = new Map() } = {}) {
  const heardIn = film.pieces.map((piece, i) => (piece.kind === 'film' && piece.heard ? [piece.from + film.time(piece.join.sound) * piece.speed, piece.from + (film.time(piece.frames) + film.time(film.pieces[i + 1]?.join.sound ?? 0)) * piece.speed] : null));
  /** Subtitles have no word times. Where only a breath or a filler was cut out of a line, all its words stay in the film. */
  const bridge = (a, b) => (heardIn[a] && heardIn[b] && film.pieces[a].media.name === film.pieces[b].media.name && heardIn[b][0] >= heardIn[a][1] && heardIn[b][0] - heardIn[a][1] < 1.2 ? (heardIn[a][1] + heardIn[b][0]) / 2 : null);
  const used = new Map();
  const found = film.pieces.flatMap((piece, i) => {
    if (!heardIn[i]) return [];
    const words = transcripts.get(piece.media.name);
    const [from, to] = heardIn[i];
    const [low, high] = [bridge(i - 1, i) ?? from, bridge(i, i + 1) ?? to];
    const inside = (words ?? []).filter((word) => { const middle = (word.start + word.end) / 2; return word.exact ? middle >= from && middle < to : middle >= low && middle < high; }).map((word) => {
      if (!word.exact) used.set(word, film.time(piece.start));
      const clip = (time) => Math.max(from, Math.min(to, time));
      return { ...word, start: clip(word.start), end: clip(word.end) };
    });
    let heard = inside;
    if (piece.says && film.edit.pieces[i].says) {
      const same = agreement(piece.says, textOf(inside));
      if (words && inside.length && same < 0.5) notes.push(`piece ${piece.id}: "says" and the transcript have little in common there; the transcript was used`);
      else if (piece.says.trim() !== textOf(inside)) {
        heard = timed({ text: piece.says.trim(), start: inside[0]?.start ?? from + 0.1, end: inside.at(-1)?.end ?? to - 0.2, words: inside.length ? borrowed(piece.says.trim(), inside) : undefined }, { language, keep, fixes });
        if (!inside.length && sounds.has(piece.media.name)) settle(heard, sounds.get(piece.media.name));
      }
    }
    return heard.map((word, k) => ({ ...word, glue: k ? word.glue : ' ', start: film.time(piece.start) + (word.start - piece.from) / piece.speed, end: film.time(piece.start) + (word.end - piece.from) / piece.speed, piece: piece.id, source: piece.media.name }));
  });
  // A sentence that runs on over a cut stays one sentence. Without a single full stop in the text nobody can tell.
  if (found.some((word) => SENTENCE.test(word.text))) found.forEach((word, i) => {
    const next = found[i + 1];
    if (next && next.piece !== word.piece) word.after = strength(word, next, languageOf(word.text) === 'en' ? language ?? 'en' : languageOf(word.text), found[i + 2], found[i - 1]);
  });
  for (const words of transcripts.values()) for (const cue of new Set([...used.keys()].filter((word) => words.includes(word)).map((word) => word.cue))) {
    const line = words.filter((word) => word.cue === cue);
    const kept = line.filter((word) => used.has(word));
    if (textOf(kept).length < textOf(line).length * 0.85) notes.push(`only a part of the line "${textOf(line).slice(0, 60)}" is in the film (${minutes(used.get(kept[0]))}): "${textOf(kept).slice(0, 60)}". Without word times the rest was guessed: read it`);
  }
  return found;
}

export const bare = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, '');

/** Longest common run, in order: pairs [i, j] of equal letters (or words) in two lists. */
export function matched(a, b) {
  const wide = b.length + 1;
  const table = new Uint16Array((a.length + 1) * wide);
  for (let i = a.length - 1; i >= 0; i -= 1) for (let j = b.length - 1; j >= 0; j -= 1) table[i * wide + j] = a[i] === b[j] ? table[(i + 1) * wide + j + 1] + 1 : Math.max(table[(i + 1) * wide + j], table[i * wide + j + 1]);
  const pairs = [];
  for (let [i, j] = [0, 0]; i < a.length && j < b.length;) if (a[i] === b[j]) { pairs.push([i, j]); i += 1; j += 1; } else if (table[(i + 1) * wide + j] >= table[i * wide + j + 1]) i += 1; else j += 1;
  return pairs;
}
/** 1 = the same words, 0 = nothing in common. */
export const agreement = (one, two) => { const [a, b] = [[...bare(one)], [...bare(two)]]; return a.length && b.length ? (2 * matched(a, b).length) / (a.length + b.length) : 0; };

/** Times for the words of `text`, taken from the equal words among `known`. */
function borrowed(text, known) {
  const place = [];
  const letters = known.flatMap((word) => { const own = [...bare(word.text)]; return own.map((letter, i) => { place.push(word.start + ((word.end - word.start) * i) / own.length); return letter; }); });
  const found = [];
  const own = [...text.matchAll(/\S+/g)].map((match) => ({ text: match[0], letters: [...bare(match[0])] }));
  const flat = own.flatMap((word, k) => word.letters.map((letter) => ({ letter, k })));
  for (const [i, j] of matched(flat.map((item) => item.letter), letters)) (found[flat[i].k] ??= []).push(place[j]);
  const ends = known.map((word) => word.end);
  const words = own.map((word, k) => (found[k] ? { text: word.text, start: Math.min(...found[k]), end: ends.find((end) => end >= Math.max(...found[k])) } : { text: word.text }));
  // Words that were not in the transcript share the time between their neighbours.
  words.forEach((word, k) => { if (word.start === undefined) { const next = words.slice(k).find((item) => item.start !== undefined); word.start = words[k - 1]?.end ?? known[0].start; word.end = Math.max(word.start, next?.start ?? known.at(-1).end); } });
  return words;
}
