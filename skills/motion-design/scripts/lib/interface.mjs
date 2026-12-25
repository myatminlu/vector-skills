/**
 * Judges the movement of an interface: is it short, does it answer at once, can it be interrupted, what does it cost, can loops be
 * stopped, and is everything there for people who asked for less motion? Used by motion-check.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';

import { sleep, UserError } from './browser.mjs';
import { frameName, openScene } from './scene.mjs';
import { follow, gather, movementsOf, readable, step } from './track.mjs';

export const at = (seconds) => `${seconds.toFixed(2)} s`;
export const short = (text, max = 44) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
export const several = (list, max = 4) => `${list.slice(0, max).join(', ')}${list.length > max ? ` and ${list.length - max} more` : ''}`;

/** "click #a; wait 300" → [{ verb, what }] */
export function readSteps(text) {
  return (text ?? '').split(';').map((part) => part.trim()).filter(Boolean).map((part) => {
    const [, verb, what] = part.match(/^(click|hover|press|wait|scroll)\s+(.+)$/) ?? [];
    if (!verb || (/wait|scroll/.test(verb) && !(Number(what) >= 0))) throw new UserError(`"${part}" is not a step. Write click #a, hover .b, press Escape, wait 300 or scroll 600, divided by semicolons.`);
    return { verb, what };
  });
}

async function act(page, { verb, what }) {
  if (verb === 'press') return page.press(what);
  if (verb === 'scroll') return page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), Number(what));
  const spot = await page.evaluate((selector) => {
    const el = document.querySelector(selector);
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
 * Lets a page run and follows everything in it. With steps the page first comes to rest, then they are done and recorded; with
 * interrupt { ms, item } the last one, or that item, is done so many ms later. pictures is a folder for every second frame.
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
  if (interrupt && queue.length) queue.push({ due: queue.at(-1).due + interrupt.ms, item: interrupt.item ?? queue.at(-1).item, again: true });
  const samples = [];
  let interruptedAt = null;
  let actedAt = 0;
  let before = null; // the last picture before the action
  let altered = false;
  const count = Math.max(2, Math.round(seconds * fps));
  for (let i = 0; i < count; i += 1) {
    samples.push(await step(page, start + i * gap, i ? ticks : 1));
    if (pictures && i % 2 === 0) {
      const picture = await page.shot();
      fs.writeFileSync(path.join(pictures, frameName(i / 2)), picture);
      if (i <= actedAt || !before) before = picture; else altered ||= !picture.equals(before);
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
  return { changes: !one.equals(await page.shot()), boxes };
}

export async function judgeInterface(found, { browser, url, page, view, run, moves, moved, fps, steps, seconds, warnings }) {
  const { animations, samples, always, actedAt, interruptedAt } = run;
  const endless = animations.filter((animation) => animation.endless && animation.duration > 0 && !animation.loader && !animation.byScroll);
  const crossing = animations.filter(crosses);
  if (crossing.length) found.facts.push(`View transition: ${several([...new Set(crossing.map((animation) => animation.target.match(/\((.+)\)/)?.[1]))])}, ${Math.max(...crossing.map((animation) => animation.end ?? 0))} ms. Its movement is only in the pictures`);

  const later = await judgeLoops(found, { page, run, endless, warnings });

  // ---- how long, and how soon
  if (steps.length) {
    const first = samples.findIndex((sample, i) => i > actedAt && [...sample.boxes.map(([id]) => id), ...sample.looks].some((id) => !always.has(id)));
    const wait = Math.round(((first - actedAt) / fps) * 1000);
    if (first < 0 && !crossing.length && !run.altered) found.look.push('Nothing on the page changes after the action.');
    if (first > 0) found.facts.push(`The page answers ${wait} ms after the action`);
    if (first > 0 && wait > 100) found.look.push(`The page answers only ${wait} ms after the action. Up to 100 ms feels immediate: show something at once, then move.`);
  } else {
    if (!moved && !moves.length && !animations.length) found.look.push('Nothing moved. If something should: give the action with --do "click #button", or --seconds.');
    const late = readable(samples, run.texts, fps).filter((text) => text.from > 1 && text.words > 1).sort((a, b) => b.size - a.size)[0];
    if (late) found.look.push(`“${short(late.text, 40)}” can be read only ${at(late.from)} after the page is there. The content must not wait for its own entrance.`);
  }
  for (const move of moves) {
    const lasts = Math.round(((move.to - move.from) / fps) * 1000);
    const loops = move.to >= samples.length - 2 && later.changes; // it has no end of its own
    if (interruptedAt === null && lasts > 500 && !loops) found.look.push(`${short(move.name)} moves for ${lasts} ms. People wait for it every time: most interface movement is over in 150 to 400 ms.`);
  }
  if (interruptedAt !== null) judgeInterruption(found, run, fps);

  // ---- what each frame costs
  const slow = new Map();
  const note = (what, prop) => slow.set(prop, [...new Set([...(slow.get(prop) ?? []), short(what, 40)])]);
  for (const animation of animations) if (!crosses(animation)) for (const prop of animation.props) if (LAYOUT.test(prop)) note(animation.target, prop);
  for (const track of run.tracks) for (const prop of track.drives) if (LAYOUT.test(prop)) note(track.name, prop);
  for (const [prop, targets] of slow) found.look.push(`${prop} is animated on ${several(targets, 3)}: the browser works out the whole layout again in every frame. Use transform and opacity; a box that opens may use grid-template-rows on a small part of the page.`);

  await judgeCalm(found, { browser, url, page, view, run, steps, seconds, moved: moved || moves.length + animations.length > 0 });
}

/** The second action comes while the first movement is still going on. */
function judgeInterruption(found, { tracks, interruptedAt }, fps) {
  for (const track of tracks) {
    if (!track.drives.some((name) => !/opacity|filter/.test(name))) continue;
    const place = (f) => track.frames[f] && [(track.frames[f][0] + track.frames[f][2]) / 2, (track.frames[f][1] + track.frames[f][3]) / 2];
    const speed = (f) => { const [a, b] = [place(f - 1), place(f)]; return a && b ? [b[0] - a[0], b[1] - a[1]] : [0, 0]; };
    const before = speed(interruptedAt);
    const was = Math.hypot(...before);
    if (was < 1) continue;
    const next = [1, 2, 3].map((k) => speed(interruptedAt + k));
    const jump = next.find((v) => Math.hypot(...v) > Math.max(3 * was, 24));
    const pace = (v) => Math.round(((v[0] * before[0] + v[1] * before[1]) / was) * fps);
    if (jump) {
      found.wrong.push(`Interrupted at ${Math.round((interruptedAt / fps) * 1000)} ms, ${short(track.name)} jumps ${Math.round(Math.hypot(...jump))} px in one frame. It must go on from where it is: start the new movement from the current value.`);
      continue;
    }
    found.facts.push(`Interrupted: ${short(track.name, 30)} went at ${pace(before)} px/s, then ${next.map(pace).join(', ')} px/s in the next three frames`);
    const answer = Array.from({ length: 30 }, (_, k) => pace(speed(interruptedAt + 1 + k))).findIndex((value) => value < pace(before) * 0.5);
    if (answer > 5) found.look.push(`${short(track.name)} goes on for ${Math.round(((answer + 1) / fps) * 1000)} ms before it answers the second action. A movement must be interruptible at any moment.`);
    else if (pace(next[0]) < 0 && was * fps > 300) found.look.push(`${short(track.name)} turns round within one frame, from ${pace(before)} to ${pace(next[0])} px/s. Under a finger, or for something large, a spring that keeps its speed feels better (assets/spring.js).`);
  }
}

/** What a control that stops things is called. */
const STOPS = /pause|stop|animat|motion|ရပ်|လှုပ်ရှားမှု|หยุด|إيقاف|रोक/i;

/** Films that play by themselves and long enough to disturb. */
const filmsOf = (page) => page.evaluate(() => [...document.querySelectorAll('video')].filter((el) => (el.autoplay || !el.paused) && !el.controls && (el.loop || el.duration > 5)).map((el) => `the film ${(el.currentSrc || el.src).split('/').at(-1)}`));

/** What still moves after five seconds, and is there a way to stop it? */
async function judgeLoops(found, { page, run, endless, warnings }) {
  const later = await goesOn(page, run.end + 5200);
  const films = await filmsOf(page);
  const control = (await page.evaluate(() => [...document.querySelectorAll('button,[role=button],[role=switch],input[type=checkbox],summary')].map((el) => (el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.textContent).replace(/\s+/g, ' ').trim()))).find((name) => STOPS.test(name));
  const pictures = warnings.filter((text) => /animated picture/.test(text)).map((text) => text.split(' is an animated')[0]);
  let loops = [...new Set([...endless.map((animation) => short(animation.target, 40)), ...films, ...pictures])];
  if (!loops.length && later.changes && !run.animations.some((animation) => animation.loader)) loops = later.boxes.length ? [...new Set(later.boxes.map(([id]) => short(run.names[id]?.name ?? 'something new', 40)))] : ['Something drawn by a script'];
  if (!loops.length) return later;
  const who = `${several(loops, 3)} ${loops.length === 1 ? 'does' : 'do'} not stop.`;
  if (control) found.look.push(`${who} There is a control named “${short(control, 30)}”: try whether it really stops all of it.`);
  else found.wrong.push(`${who} What moves by itself for more than 5 seconds needs a way to pause it (WCAG 2.2.2): a pause button, or let it end after a few turns.`);
  return later;
}

/** The same page for people who asked for less motion. */
async function judgeCalm(found, { browser, url, page, view, run, steps, seconds, moved }) {
  const calm = await openScene(browser, url, { ...view, reducedMotion: true });
  try {
    const again = await record(calm, { fps: 30, seconds, steps, settle: 1500 });
    const late = await goesOn(calm, again.end + 1000);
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
    const large = names.filter((name) => !small.includes(name)).map((name) => short(name, 40));
    large.push(...await filmsOf(calm));
    if (!names.length && !large.length && late.changes && !after.animations.some((animation) => animation.loader || !MOVES.test(animation.props.join()))) large.push('something drawn by a script or an animated picture');
    if (large.length) found.wrong.push(`With “reduce motion” switched on, ${several(large)} still move${large.length === 1 ? 's' : ''}. Put the movement into @media (prefers-reduced-motion: no-preference), ask matchMedia for it in a script, or show a short fade instead.`);
    if (small.length) found.look.push(`With “reduce motion” switched on, ${several(small.map((name) => short(name, 40)))} still move${small.length === 1 ? 's' : ''} a little (up to 24 px). That is fine when it explains something, such as a switch.`);

    const left = [...after.content];
    const lost = before.content.filter(({ what, seen, control }) => {
      const i = left.findIndex((item) => item.what === what);
      const other = i < 0 ? null : left.splice(i, 1)[0];
      return seen && !other?.seen && !(control && STOPS.test(what)); // “Pause” may say “Play” there
    }).map(({ what }) => `“${short(what, 40)}”`);
    if (lost.length) found.wrong.push(`With “reduce motion” switched on, ${several(lost)} ${lost.length === 1 ? 'is' : 'are'} not there. Without the movement everything must stand where it would have arrived.`);
    if (!names.length && !large.length && !lost.length && !running.length) found.facts.push(`Reduced motion: nothing moves${moved ? '' : ' (nothing moved before either)'}, and all content is there`);
  } finally {
    await calm.close();
  }
}
