# Motion in interfaces, and on the web

Read this when something moves in a page or an app: whether it should, which tool, tested patterns for the web, waiting, reduced motion.
Apps with SwiftUI, Compose or React Native: sections 1, 2 and 5, then `references/native-motion.md`. Curves: `references/timing-and-easing.md`.

## 1. Should it move at all

A movement in an interface has one of five jobs. Name the job, or leave it out.

| Job | Example |
| --- | --- |
| It answers | the button gives way when it is pressed |
| It says where something comes from and where it went | the sheet comes from the button, the deleted row closes up |
| It keeps one thing the same thing | the small picture in the list becomes the large one |
| It shows what has changed | the total counts up, the new row is lit for a moment |
| It says that something is going on | a bar that really follows the upload |

Better without movement: what people do many times a day (switching tabs, typing, sorting a table), text they are reading, whole pages
that fade in block by block while one scrolls, anything they must wait for before they can go on. A success moment is for things that
are rare and matter to the person: the first order, not every "saved".

## 2. Rules for all platforms

1. **Something answers within 100 ms**, also when the data is not there yet. Draw the first frame first, then do the heavy work.
2. **Nobody waits for an animation.** Buttons work from the first frame. What is typed during a transition arrives.
3. **It can be interrupted at any moment** and goes on from where it is, without a jump. Whoever closes a menu while it opens is right.
4. **The finger leads.** What is held follows 1:1; when let go it takes over the speed. And everything that can be dragged can also be
   done with a tap or a key (WCAG 2.5.7).
5. **The content is there without the movement.** Nothing is said by motion alone; status is also text or an icon, and is announced
   (`role="status"`).
6. **It comes from where it was called**, and leaves to the same place, faster.
7. **What starts by itself and goes on for more than 5 seconds beside other content can be stopped** (WCAG 2.2.2). Nothing flashes.
8. **Reduced motion is designed**, not switched off: section 6.

## 3. Which tool on the web

Take what the project has. Otherwise the first line that is enough:

| You need | Take |
| --- | --- |
| A state changes: hover, pressed, open, selected | CSS transition |
| Something comes out of `display: none` | the same with `@starting-style` |
| One view turns into another, one thing goes on living in it | View Transitions |
| Places that only the script knows: a sorted list, a thrown card | `element.animate()` |
| A finger holds it, or it is interrupted all the time | a real spring: `assets/spring.js`, Motion, or the platform |
| React, with leaving elements, layout and gestures | Motion (`motion/react`) |
| A long timeline, SVG morphing, scenes tied to scrolling | GSAP |
| A drawing from After Effects, a figure with states | Lottie, Rive: `references/formats-and-delivery.md` |

Support, read in the data of web-features and MDN in December 2026; the current page decides:

| Feature | State |
| --- | --- |
| `linear()` for springs | everywhere |
| `@starting-style`, `allow-discrete` | all current browsers since August 2024. But popovers and dialogs **leave** animated only in Chromium: Firefox lacks it, Safari 27 switched it off. They vanish at once there, which is fine |
| View transitions in one page / between pages | all current browsers since October 2025 / December 2026. Older ones simply change the view |
| `animation-timeline: scroll()`, `view()` | all current browsers since October 2026 |
| `sibling-index()` for a stagger | all current browsers since August 2026 |
| `<dialog closedby="any">`: a tap beside it closes it | all current browsers since December 2026 (Safari 27.3). Older ones need the few lines in `assets/examples/sheet.html` |
| `interpolate-size`, `calc-size()` | Chromium only; use the grid pattern below |

## 4. Patterns that were run and measured

One set of values for the whole product, and the finished state is the base style. Movement is added only for people who want it.

```css
:root { --fast: 120ms; --base: 200ms; --slow: 320ms; --enter: cubic-bezier(0, 0, 0, 1); --exit: cubic-bezier(0.3, 0, 1, 1); --move: cubic-bezier(0.2, 0, 0, 1); }

/* Press */
.button { transition: scale var(--fast) var(--move); }
.button:active { scale: 0.97; }
@media (prefers-reduced-motion: reduce) { .button:active { scale: none; } }

/* Menu: <div class="menu" popover>. Everyone gets the fade, the way only those who want movement. */
.menu { opacity: 0; transition: opacity var(--fast) linear, display var(--fast) allow-discrete, overlay var(--fast) allow-discrete; }
.menu:popover-open { opacity: 1; }
@starting-style { .menu:popover-open { opacity: 0; } }
@media (prefers-reduced-motion: no-preference) {
  .menu { translate: 0 -8px; transition: opacity var(--fast) linear, translate var(--base) var(--enter), display var(--base) allow-discrete, overlay var(--base) allow-discrete; }
  .menu:popover-open { translate: 0 0; }
  @starting-style { .menu:popover-open { translate: 0 -8px; } }
}

/* Unfold: <button aria-expanded="false"> and after it <div class="fold"><div>…</div></div> */
.fold { display: grid; grid-template-rows: 0fr; visibility: hidden; }
.fold > * { overflow: hidden; min-height: 0; }
[aria-expanded=true] + .fold { grid-template-rows: 1fr; visibility: visible; }
@media (prefers-reduced-motion: no-preference) { .fold { transition: grid-template-rows var(--base) var(--move), visibility var(--base); } }

/* A tick that is drawn: <path pathLength="1">. Without movement it is simply there. */
@media (prefers-reduced-motion: no-preference) {
  .tick path { stroke-dasharray: 1; animation: draw 260ms 80ms var(--move) backwards; }
  @keyframes draw { from { stroke-dashoffset: 1; } }
}

/* A card that turns over: <button class="card" aria-pressed="false"><span><span>front</span><span>back</span></span></button>. A press turns it as well,
   for fingers and keys: card.addEventListener('click', () => card.setAttribute('aria-pressed', card.ariaPressed !== 'true')). */
.card { perspective: 900px; }
.card > span { display: grid; height: 100%; transform-style: preserve-3d; }
.card > span > span { grid-area: 1 / 1; backface-visibility: hidden; border-radius: 16px; overflow: hidden; }
.card > span > :last-child, .card[aria-pressed=true] > span { rotate: y 180deg; }
@media (hover: hover) { .card:hover > span { rotate: y 180deg; } }
@media (prefers-reduced-motion: no-preference) { .card > span { transition: rotate 400ms var(--move); } }

/* How far one has read. The timeline must stand after the shorthand, which would reset it. */
.progress { transform-origin: 0 50%; animation: grow linear; animation-timeline: scroll(root); }
@keyframes grow { from { scale: 0 1; } }
```

Something is added to a list, or it is sorted or filtered: remember the places, change, let every row come from where it was seen.

```js
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function reorder(list, change) {
  const before = new Map([...list.children].map((item) => [item, item.getBoundingClientRect()]));
  change();
  for (const item of list.children) {
    for (const way of item.getAnimations()) if (way.id === 'way') way.cancel(); // or the new place is measured in the middle of the last way
    const [from, to] = [before.get(item), item.getBoundingClientRect()];
    if (!from) item.animate({ opacity: [0, 1] }, 200);
    else if (!calm.matches && (from.top !== to.top || from.left !== to.left)) item.animate({ translate: [`${from.left - to.left}px ${from.top - to.top}px`, '0 0'] }, { id: 'way', duration: 250, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
  }
}
```

```css
/* The new row is lit for a moment, long enough for the eye to get there. Rows have a ground of their own, so that they uncover it. */
.row { background: #fff; }
.new { animation: lit 1.4s 0.3s backwards; }
@keyframes lit { from { background-color: #ffe6a0; } }
```

The picture in the list becomes the picture of the page. Only the thing that goes on living gets a name, and only for that moment:

```js
async function show(card, render) {
  if (!document.startViewTransition) return render();
  const cover = card.querySelector('.cover');
  cover.style.viewTransitionName = 'cover';
  const transition = document.startViewTransition(async () => {
    cover.style.viewTransitionName = '';
    await render(); // puts the new view into the page and the focus on its heading
    document.querySelector('main .cover').style.viewTransitionName = 'cover';
  });
  await transition.finished;
  document.querySelector('main .cover').style.viewTransitionName = '';
}
```

```css
::view-transition-group(*) { animation-duration: 300ms; animation-timing-function: cubic-bezier(0.2, 0, 0, 1); }
::view-transition-old(root), ::view-transition-new(root) { animation-duration: 150ms; }
/* Two pictures of different proportions: both fill the box while it changes, or one shows below the other. */
::view-transition-old(cover), ::view-transition-new(cover) { width: 100%; height: 100%; object-fit: cover; overflow: clip; }
@media (prefers-reduced-motion: reduce) { ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation: none !important; } }

/* The same between two pages of one site: in the CSS of both, and the same view-transition-name on both covers. */
@view-transition { navigation: auto; }
@media (prefers-reduced-motion: reduce) { @view-transition { navigation: none; } }
```

**Sheet, drawer, card under the finger:** `assets/examples/sheet.html`, a real `<dialog>` with `assets/spring.js`. It can be caught in
flight, closes with Escape or a tap beside it, and has a calm version. For React with Motion the same in `assets/examples/sheet.tsx`.

The list in React with Motion, which finds the places by itself:

```tsx
<MotionConfig reducedMotion="user">
  <ul>
    <AnimatePresence initial={false} mode="popLayout">
      {items.map((item) => (
        <motion.li
          key={item.id} layout initial={{ opacity: 0, backgroundColor: '#ffe6a0' }} animate={{ opacity: 1, backgroundColor: '#ffffff' }} exit={{ opacity: 0 }}
          transition={{ duration: 0.2, layout: { duration: 0.25, ease: [0.2, 0, 0, 1] }, backgroundColor: { duration: 1.4, delay: 0.3 } }}
        >{item.name}</motion.li>
      ))}
    </AnimatePresence>
  </ul>
</MotionConfig>
```

GSAP: everything that moves goes into `gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => { … })`, and
`.revert()` when the view goes away.

Traps, all measured: with Motion the click at the end of a drag still arrives, so a grip that closes on a click also closes what was only
pulled a little: `sheet.tsx` shows how to tell them apart. `height: 0` to `auto` does not animate. `animation-fill-mode: forwards` leaves a transform behind, and a
`position: fixed` child then sits in the wrong place: use `backwards`. The same `view-transition-name` twice, and there is no
transition at all. A CSS transition that is interrupted starts again from standing still. **A card that trembles** when the pointer comes from the side has
its `:hover` on the part that turns: that part turns away from under the pointer (22 times in and out in our test, once with the pattern above). `overflow:
hidden`, `opacity`, `filter` or `clip-path` on the part that turns make it flat, and people see the front in the mirror: round corners belong to the two
sides. Without `perspective` it is squeezed, not turned.

## 5. Waiting

| It takes | Show |
| --- | --- |
| under 1 s | nothing but the pressed button. A loader that flashes up for 200 ms looks like an error |
| 1 to 10 s | what is being done, in words, with a calm loop; or grey shapes in the size of what will come, so that nothing jumps |
| more than 10 s | how far it is, in steps or percent, a way to cancel, and what happens if one leaves |

- Never make somebody wait longer so that the animation can finish. A loop is left at the next good place, at most 0.3 s later.
- A bar that runs without knowing anything is a lie. Say "Checking the file" instead.
- The success replaces the waiting in the same place and stays until the person goes on. Text beside it, always.
- **When the app goes on by itself**, back to the list for example, it goes at once. The list then shows what was done: the new row stands on top, lit for a
  moment, and says "Saved". Nobody is held back for a second so that a tick can be seen; a short message beside it stands for 4 s or more.
- **What can be finished later is not waited for.** With a network that comes and goes the entry is taken in at once, says "Not sent yet", and sends itself.
- **The first press locks the button**, which keeps its width while its words change. Two presses with a wet thumb must not become two entries.

## 6. Reduced motion

People switch this on because movement makes them dizzy or ill. They still need to see what has changed.

| Instead of | Give |
| --- | --- |
| sliding, growing, turning, blur that comes and goes, view transitions with ways | the new state at once, or a fade of 100 to 200 ms. Only colour and opacity count as "no movement" (WCAG 2.3.3; blur was taken off that list in 2025) |
| parallax, zoom while scrolling, moving backgrounds | nothing |
| a loop that explains | its best still picture, with a play button |
| a spinner | text; a calm change of opacity is allowed |
| a bar that shows progress, a thing under the finger | the same as for everyone: it carries information or obeys the hand |

Who listens to the setting without your help (sources read in December 2026)? **No:** CSS, `element.animate()`, View Transitions, Motion
(set `reducedMotion="user"`), GSAP 3, anime.js, lottie-web, dotlottie-web, Rive, the CSS animations of Reanimated. **Yes:** Reanimated
`withTiming` and `withSpring`, its `entering`, `exiting` and layout animations, Compose through the system's "remove animations", AutoAnimate.

`* { animation: none !important }` is not a solution: whatever fades in stays invisible for ever.

## 7. Speed

- `translate`, `scale`, `rotate`, `transform` and `opacity` move without new layout. `width`, `height`, `top`, `margin` push everything
  around in each frame; use them for small things only. Blur and shadows cost with their area.
- A frame has 16.7 ms at 60 Hz and 8.3 ms at 120 Hz, and the browser needs a part. Move by time, never by frames.
- `will-change` only for a problem you have measured, and take it off again.
- Test on a slow, real phone. The checker shows which slow properties move, not how fast that phone is.

## 8. Check

```
node motion-check.mjs page.html --do "click #menu"                                 what it sets off, how long, how far in one frame
node motion-check.mjs page.html --do "click #menu" --interrupt 120                 the same action again after 120 ms: does anything jump?
node motion-check.mjs page.html --do "click #open" --interrupt "80 press Escape"   another action in the middle
node motion-check.mjs page.html --do "click #open; wait 900; click 200,60"         a tap at a place, for example beside the sheet
```

Each run also looks at the page with reduced motion; whether all content is there it compares only without `--interrupt`. It works with a
dev server's address too. Then try it by hand: ten times in a row, fast, and once with the keyboard alone.

## Before you go on

- [ ] Every movement has one of the five jobs, and the frequent things are the shortest.
- [ ] Interrupting, clicking twice and going back were tried, not assumed.
- [ ] With reduced motion everything is there and nothing travels.
- [ ] Somebody else has to build it? Then fill in `assets/motion-spec.md`, one section for each moment.
