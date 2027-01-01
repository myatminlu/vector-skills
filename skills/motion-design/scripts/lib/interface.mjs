/**
 * Judges the movement of an interface: is it short, does it answer at once, can it be interrupted, what does it cost, can loops be
 * stopped, and is everything there for people who asked for less motion? Used by motion-check.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';

import { sleep, UserError } from './browser.mjs';
import { difference, frameName, openScene, standsStill } from './scene.mjs';
import { follow, gather, movementsOf, readable, step } from './track.mjs';

export const at = (seconds) => `${seconds.toFixed(2)} s`;
export const short = (text, max = 44) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
/** "#stage > div.shelf:nth-of-type(2) > i:nth-of-type(3)" → its last parts: those tell which one is meant. */
export const nameIn = (name, max = 44) => {
  if (name.length <= max) return name;
  const parts = name.split(' > ');
  while (parts.length > 1 && parts.join(' > ').length > max - 2) parts.shift();
  return `… ${parts.join(' > ')}`;
};
export const several = (list, max = 4) => `${list.slice(0, max).join(', ')}${list.length > max ? ` and ${list.length - max} more` : ''}`;

/** "click #a; wait 300" → [{ verb, what }] */
export function readSteps(text) {
  return (text ?? '').split(';').map((part) => part.trim()).filter(Boolean).map((part) => {
    const [, verb, what] = part.match(/^(click|hover|press|wait|scroll)\s+(.+)$/) ?? [];
    if (!verb || (/wait|scroll/.test(verb) && !(Number(what) >= 0))) throw new UserError(`"${part}" is not a step. Write click #a, click 200,60 for a place, hover .b, press Escape, wait 300 or scroll 600, divided by semicolons.`);
    return { verb, what };
  });
}

async function act(page, { verb, what }) {
  if (verb === 'press') return page.press(what);
  if (verb === 'scroll') return page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), Number(what));
  const spot = /^\d+\s*,\s*\d+$/.test(what) ? what.split(',').map(Number) : await page.evaluate((selector) => {
    let el = null;
    try { el = document.querySelector(selector); } catch { /* not a selector, so nothing matches it */ }
    if (!el) return null;
    el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    const box = el.getBoundingClientRect();
    return [box.x + box.width / 2, box.y + box.height / 2];
  }, what);
  if (!spot) throw new UserError(`Nothing on the page matches "${what}".`);
  if (verb === 'click') return page.click(...spot);
  return page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: spot[0], y: spot[1] });
}

/**
 * Lets a page run and follows everything in it. With steps the page first comes to rest, then they are done and recorded until
 * `seconds` after the last one; with interrupt { ms, item } the last one, or that item, is done so many ms later. pictures is a
 * folder for every second frame.
 * Of a film a part can be recorded: from a later second on, and with `ends` it goes on after it. beside then has the frame before
 * and the frame after the part, which tell what the part cuts off.
 */
export async function record(page, { fps, seconds, from = 0, ends = false, steps = [], interrupt, pictures, settle = 0 }) {
  await follow(page);
  const gap = 1000 / fps;
  const ticks = Math.max(1, Math.round(60 / fps));
  const always = new Set(); // what moves all the time, whatever anybody does
  const lead = Array.from({ length: Math.round(from * fps) }, (_, i) => i * gap);
  const beside = { after: null };
  for (let i = 0; i < lead.length - 1; i += 100) await page.to(lead.slice(i, Math.min(i + 100, lead.length - 1)), ticks, false);
  beside.before = lead.length ? await step(page, lead.at(-1), ticks) : null;
  let time = from * 1000;
  if (steps.length) for (; time < settle; time += gap) { const { boxes } = await step(page, time, ticks); if (time > settle - 300) for (const [id] of boxes) always.add(id); }
  const start = time;
  const queue = [];
  let due = 0;
  for (const item of steps) if (item.verb === 'wait') due += Number(item.what); else queue.push({ due, item });
  const whole = (queue.at(-1)?.due ?? 0) / 1000 + seconds;
  if (interrupt && queue.length) queue.push({ due: queue.at(-1).due + interrupt.ms, item: interrupt.item ?? queue.at(-1).item, again: true });
  const samples = [];
  let interruptedAt = null;
  let actedAt = 0;
  let before = null; // the last picture before the action
  let altered = false;
  const count = Math.max(2, Math.round(whole * fps));
  for (let i = 0; i < count; i += 1) {
    samples.push(await step(page, start + i * gap, i ? ticks : 1));
    if (pictures && i % 2 === 0) {
      const picture = await page.shot();
      fs.writeFileSync(path.join(pictures, frameName(i / 2)), picture);
      if (i <= actedAt || !before) before = picture; else altered ||= !await standsStill(picture, before);
    }
    while (queue.length && queue[0].due <= i * gap) {
      const { item, again } = queue.shift();
      await act(page, item);
      await sleep(30); // the browser hands the event on in its own time
      if (again) interruptedAt = i; else actedAt = i;
    }
  }
  if (ends) beside.after = await step(page, start + count * gap, ticks);
  const state = await page.evaluate(() => ({ names: window.__track.names(), animations: window.__track.animations(), texts: window.__track.texts() }));
  return { samples, beside, tracks: gather(samples, state.names), ...state, always, altered, interruptedAt, actedAt, end: start + (count - 1) * gap };
}

/** Goes through the whole page once, so that everything waiting to be scrolled to has had its turn, and lists what can be seen. */
async function contentOf(page, time) {
  const [height, view] = await page.evaluate(() => [document.scrollingElement.scrollHeight, innerHeight]);
  for (let y = 0; y < Math.min(height, 20_000); y += view * 0.8) {
    await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), y);
    await sleep(60); // observers of scrolling answer with the next real frame
    time += 500;
    await step(page, time, 5);
  }
  await step(page, time + 1500, 5);
  return page.evaluate(() => ({ content: window.__track.content(), animations: window.__track.animations() }));
}

const LAYOUT = /^(width|height|top|left|right|bottom|inset|margin|padding|minWidth|minHeight|maxWidth|maxHeight|fontSize|font-size|lineHeight|line-height|letterSpacing|letter-spacing|wordSpacing|border.*Width|flexBasis|flex|gap|rowGap|columnGap)/;
const MOVES = /^(transform|translate|scale|rotate|offset|top|left|right|bottom|inset|width|height|margin|backgroundPosition|blur|clipPath)/;
const crosses = (animation) => /::view-transition/.test(animation.target);

/** Does the picture still change at this time? And which things have moved? */
async function goesOn(page, time) {
  await step(page, time, 10);
  const one = await page.shot();
  const { boxes } = await step(page, time + 100, 6);
  return { changes: !await standsStill(one, await page.shot()), boxes };
}

export async function judgeInterface(found, { quiet, url, page, view, run, moves, moved, fps, steps, seconds }) {
  const { animations, samples, always, actedAt, interruptedAt } = run;
  const endless = animations.filter((animation) => animation.endless && animation.duration > 0 && !animation.loader && !animation.byScroll);
  const crossing = animations.filter(crosses);
  if (crossing.length) found.facts.push(`View transition: ${several([...new Set(crossing.map((animation) => animation.target.match(/\((.+)\)/)?.[1]))])}, ${Math.max(...crossing.map((animation) => animation.end ?? 0))} ms. Its movement is only in the pictures`);

  const later = await judgeLoops(found, { page, run, endless });
  if (page.animated.length) found.facts.push(`${several(page.animated.map(({ name }) => name))} move${page.animated.length === 1 ? 's' : ''} by a clock of its own, so its times in the pictures are wrong. Check the file by itself: motion-check.mjs ${page.animated[0].name}`);

  // ---- how long, and how soon
  if (steps.length) {
    const first = samples.findIndex((sample, i) => i > actedAt && [...sample.boxes.map(([id]) => id), ...sample.looks].some((id) => !always.has(id)));
    const wait = Math.round(((first - actedAt) / fps) * 1000);
    if (first < 0 && !crossing.length && !run.altered) found.look.push('Nothing on the page changes after the action.');
    if (first > 0) found.facts.push(`The page answers ${wait} ms after the action`);
    if (first > 0 && wait > 100) found.look.push(`The page answers only ${wait} ms after the action. Up to 100 ms feels immediate: show something at once, then move.`);
  } else {
    if (!moved && !moves.length && !animations.length) found.look.push('Nothing moved. If something should: give the action with --do "click #button", or --seconds.');
    const late = readable(samples, run.texts, fps).filter((text) => text.first && text.from > 1 && text.words > 1).sort((a, b) => b.size - a.size)[0];
    if (late) found.look.push(`“${short(late.text, 40)}” can be read only ${at(late.from)} after the page is there. The content must not wait for its own entrance.`);
  }
  for (const move of moves) {
    const lasts = Math.round(((move.to - move.from) / fps) * 1000);
    const loops = move.to >= samples.length - 2 && later.changes; // it has no end of its own
    if (interruptedAt === null && lasts > 500 && !loops) found.look.push(`${nameIn(move.name)} moves for ${lasts} ms. People wait for it every time: most interface movement is over in 150 to 400 ms.`);
  }
  if (interruptedAt !== null) judgeInterruption(found, run, fps, view);

  // ---- what each frame costs
  const slow = new Map();
  const note = (what, prop) => slow.set(prop, [...new Set([...(slow.get(prop) ?? []), nameIn(what, 40)])]);
  for (const animation of animations) if (!crosses(animation)) for (const prop of animation.props) if (LAYOUT.test(prop)) note(animation.target, prop);
  for (const track of run.tracks) for (const prop of track.drives) if (LAYOUT.test(prop)) note(track.name, prop);
  for (const [prop, targets] of slow) found.look.push(`${prop} is animated on ${several(targets, 3)}: the browser works out the whole layout again in every frame. Use transform and opacity; a box that opens may use grid-template-rows on a small part of the page.`);

  await judgeCalm(found, { quiet, url, page, view, run, steps, seconds, moved: moved || moves.length + animations.length > 0 });
}

/** The second action comes while the first movement is still going on. Rows of a list do the same: one line for all of them. */
function judgeInterruption(found, { tracks, interruptedAt }, fps, view) {
  const kinds = new Map();
  for (const track of tracks) {
    if (!track.drives.some((name) => !/opacity|filter/.test(name))) continue;
    const place = (f) => track.frames[f] && [(track.frames[f][0] + track.frames[f][2]) / 2, (track.frames[f][1] + track.frames[f][3]) / 2];
    const speed = (f) => { const [a, b] = [place(f - 1), place(f)]; return a && b ? [b[0] - a[0], b[1] - a[1]] : [0, 0]; };
    const before = speed(interruptedAt);
    const was = Math.hypot(...before);
    if (was < 1) continue;
    const next = [1, 2, 3].map((k) => speed(interruptedAt + k));
    // Much faster at once, or one step that is far longer than the one before it and the one after it.
    const steps = [0, 1, 2, 3, 4].map((k) => Math.hypot(...speed(interruptedAt + k)));
    const jump = next.find((v, i) => steps[i + 1] > Math.max(3 * was, 24) || steps[i + 1] > Math.max(1.8 * Math.max(steps[i], steps[i + 2]), Math.max(steps[i], steps[i + 2]) + 10));
    const pace = (v) => Math.round(((v[0] * before[0] + v[1] * before[1]) / was) * fps);
    // It answers by turning back, or by going further than before: a second row is added while the first one makes room.
    const answer = Array.from({ length: 30 }, (_, k) => pace(speed(interruptedAt + 1 + k))).findIndex((value) => value < pace(before) * 0.5 || value > pace(before) * 1.5 + 60);
    const kind = track.name.replace(/:nth-of-type\(\d+\)$/, '');
    const [left, top, right, bottom] = track.frames[interruptedAt];
    const heavy = was * fps > 300 && (right - left) * (bottom - top) > view.width * view.height * 0.1; // of a row in a list nobody feels it
    kinds.set(kind, [...(kinds.get(kind) ?? []), { track, jump: jump ? Math.round(Math.hypot(...jump)) : 0, from: pace(before), then: next.map(pace), answer, heavy }]);
  }
  for (const same of kinds.values()) {
    const worst = same.toSorted((a, b) => b.jump - a.jump || b.answer - a.answer)[0];
    const who = (max) => `${nameIn(worst.track.name, max)}${same.length > 1 ? ` and ${same.length - 1} more like it` : ''}`;
    if (worst.jump) {
      found.wrong.push(`Interrupted at ${Math.round((interruptedAt / fps) * 1000)} ms, ${who()} jump${same.length > 1 ? '' : 's'} ${worst.jump} px in one frame. It must go on from where it is: start the new movement from the current value.`);
      continue;
    }
    found.facts.push(`Interrupted: ${who(40)} went at ${worst.from} px/s, then ${worst.then.join(', ')} px/s in the next three frames`);
    if (worst.answer > 5) found.look.push(`${who()} go${same.length > 1 ? '' : 'es'} on for ${Math.round(((worst.answer + 1) / fps) * 1000)} ms before answering the second action. A movement must be interruptible at any moment.`);
    else if (worst.then[0] < 0 && worst.heavy) found.look.push(`${who()} turn${same.length > 1 ? '' : 's'} round within one frame, from ${worst.from} to ${worst.then[0]} px/s. For something that large a spring that keeps its speed feels better (assets/spring.js).`);
  }
}

/** What a control that stops things is called. */
const STOPS = /pause|stop|animat|motion|ရပ်|လှုပ်ရှားမှု|หยุด|إيقاف|रोक/i;

/** Films that play by themselves and long enough to disturb. */
const filmsOf = (page) => page.evaluate(() => [...document.querySelectorAll('video')].filter((el) => (el.autoplay || !el.paused) && !el.controls && (el.loop || el.duration > 5)).map((el) => `the film ${(el.currentSrc || el.src).split('/').at(-1)}`));

/** What still moves after five seconds, and is there a way to stop it? */
async function judgeLoops(found, { page, run, endless }) {
  // The time of the page runs much faster here than that of a picture that moves by itself.
  if (page.animated.length) await sleep(page.openedAt + 5200 - Date.now());
  const later = await goesOn(page, run.end + 5200);
  const films = await filmsOf(page);
  const control = (await page.evaluate(() => [...document.querySelectorAll('button,[role=button],[role=switch],input[type=checkbox],summary')].map((el) => (el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.textContent).replace(/\s+/g, ' ').trim()))).find((name) => STOPS.test(name));
  const pictures = page.animated.filter(({ forever }) => forever).map(({ name }) => name);
  let loops = [...new Set([...endless.map((animation) => nameIn(animation.target, 40)), ...films, ...pictures])];
  if (!loops.length && later.changes && !run.animations.some((animation) => animation.loader)) loops = later.boxes.length ? [...new Set(later.boxes.map(([id]) => nameIn(run.names[id]?.name ?? 'something new', 40)))] : ['Something drawn by a script'];
  if (!loops.length) return later;
  const who = `${several(loops, 3)} ${loops.length === 1 ? 'does' : 'do'} not stop.`;
  if (control) found.look.push(`${who} There is a control named “${short(control, 30)}”: try whether it really stops all of it.`);
  else found.wrong.push(`${who} What moves by itself for more than 5 seconds needs a way to pause it (WCAG 2.2.2): a pause button, or let it end after a few turns.`);
  return later;
}

/** The pictures with a still one beside them for people who asked for less motion: which file each one shows, and where on the page. */
const pairsOf = (page) => page.evaluate(() => [...document.querySelectorAll('picture > img')].filter((el) => el.parentElement.querySelector('source[media*="prefers-reduced-motion"]')).map((el) => {
  const { x, y, width, height } = el.getBoundingClientRect();
  return { file: el.currentSrc.split('/').at(-1), clip: { x: x + scrollX, y: y + scrollY, width, height } };
}));

/** What such a picture looks like when its movement is over must be its still one: the last picture of a logo is the approved file. */
async function judgeRest(found, page, calm) {
  const still = await pairsOf(calm);
  for (const [i, { file, clip }] of (await pairsOf(page)).entries()) {
    if (!still[i] || still[i].file === file || !clip.width || !clip.height) continue;
    const rest = await page.screenshot({ clip });
    await sleep(200);
    if (!await standsStill(rest, await page.screenshot({ clip }))) continue; // it goes on without end
    const share = await difference(rest, await calm.screenshot({ clip: still[i].clip }));
    if (share > 0.0005) found.look.push(`At rest ${file} is not what ${still[i].file} shows, the still picture beside it: ${share < 0.01 ? 'less than 1' : Math.round(share * 100)} % of it is different. A logo comes to rest as the approved file. Often a part has a transform of its own, and transform-origin shifts it: put a <g> around it and move that.`);
  }
}

/** The same page for people who asked for less motion. quiet: opens a browser that has this setting, see below. */
async function judgeCalm(found, { quiet, url, page, view, run, steps, seconds, moved }) {
  // Not only emulated in the page: Chrome hands its own setting on to an SVG that is used as a picture, but not an emulated one.
  const browser = await quiet();
  try {
    const calm = await openScene(browser, url, { ...view, reducedMotion: true });
    const again = await record(calm, { fps: 30, seconds, steps, settle: 1500 });
    const late = await goesOn(calm, again.end + 1000);
    await judgeRest(found, page, calm);
    const before = await contentOf(page, run.end + 5300);
    const after = await contentOf(calm, again.end + 1100);
    // A thin bar that shows how far the page is scrolled moves with the finger and may stay.
    const running = after.animations.filter((animation) => !animation.loader && (animation.byScroll ? !animation.thin : animation.duration > 1) && animation.props.some((prop) => MOVES.test(prop)));
    if (running.some(crosses)) found.wrong.push('With “reduce motion” switched on, the view transition still moves. Browsers do not stop it by themselves: @media (prefers-reduced-motion: reduce) { ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation: none !important } }');
    const travel = new Map();
    for (const move of movementsOf(again.tracks)) travel.set(move.name, Math.max(travel.get(move.name) ?? 0, move.travel));
    const byScript = [...travel].filter(([name]) => !after.animations.some((animation) => animation.target === name)).map(([name]) => name);
    const names = [...new Set([...running.filter((animation) => !crosses(animation)).map((animation) => animation.target), ...byScript])];
    const small = names.filter((name) => travel.get(name) <= 24 && !running.some((animation) => animation.target === name && animation.endless));
    const large = names.filter((name) => !small.includes(name)).map((name) => nameIn(name, 40));
    large.push(...await filmsOf(calm));
    const pictures = calm.animated.filter((picture) => !picture.calm).map(({ name }) => name);
    if (pictures.length) found.wrong.push(`With “reduce motion” switched on, ${several(pictures)} still move${pictures.length === 1 ? 's' : ''}. A picture that moves needs a still one beside it: <picture><source media="(prefers-reduced-motion: reduce)" srcset="still.svg"><img src="${pictures[0]}" …></picture>.`);
    if (!names.length && !large.length && !pictures.length && late.changes && !after.animations.some((animation) => animation.loader || !MOVES.test(animation.props.join()))) large.push('something drawn by a script');
    if (large.length) found.wrong.push(`With “reduce motion” switched on, ${several(large)} still move${large.length === 1 ? 's' : ''}. Put the movement into @media (prefers-reduced-motion: no-preference), ask matchMedia for it in a script, or show a short fade instead.`);
    if (small.length) found.look.push(`With “reduce motion” switched on, ${several(small.map((name) => nameIn(name, 40)))} still move${small.length === 1 ? 's' : ''} a little (up to 24 px). That is fine when it explains something, such as a switch.`);

    // After an interruption the two pages are not in the same state: a second click may have closed what the first one opened.
    const compared = run.interruptedAt === null;
    const left = [...after.content];
    const lost = !compared ? [] : before.content.filter(({ what, seen, control }) => {
      const i = left.findIndex((item) => item.what === what);
      const other = i < 0 ? null : left.splice(i, 1)[0];
      return seen && !other?.seen && !(control && STOPS.test(what)); // “Pause” may say “Play” there
    }).map(({ what }) => `“${short(what, 40)}”`);
    if (lost.length) found.wrong.push(`With “reduce motion” switched on, ${several(lost)} ${lost.length === 1 ? 'is' : 'are'} not there. Without the movement everything must stand where it would have arrived.`);
    if (!names.length && !large.length && !pictures.length && !lost.length && !running.length) found.facts.push(`Reduced motion: nothing moves${moved ? '' : ' (nothing moved before either)'}${compared ? ', and all content is there' : '. Whether all content is there shows a run without --interrupt'}`);
  } finally {
    await browser.close();
  }
}
