# Timing and easing

Read this when you choose how long something takes and which curve it follows, in a film or in an interface, and when a movement feels
wrong and you do not know why. `easing.mjs` computes everything in here for your own numbers.

## 1. Film and interface need different curves

A film shows 24 to 30 pictures a second and nobody can hurry it. An interface shows 60 to 120, and somebody is waiting for it. So a
curve that feels right in an app can look broken in a film.

The number that tells is the **largest step**: how much of its whole way a thing does between two pictures.

| Curve and length | 24 fps | 25 fps | 30 fps | 60 fps | 120 fps | Good for |
| --- | --- | --- | --- | --- | --- | --- |
| Interface: `0, 0, 0, 1` in 250 ms | 58 % | 56 % | 52 % | 36 % | 24 % | comes in, 60 fps and more only |
| Interface: `0.2, 0, 0, 1` in 300 ms | 34 % | 35 % | 35 % | 21 % | 11 % | changes its place |
| Spring 0.35 s without bounce | 27 % | 26 % | 21 % | 11 % | 5 % | interface, whatever a finger holds |
| Film: `out` in 600 ms | 20 % | 19 % | 16 % | 8 % | 4 % | arrives |
| Film: `inOut` in 800 ms | 15 % | 14 % | 12 % | 6 % | 3 % | goes from here to there |
| Film: `snap` in 800 ms | 29 % | 28 % | 24 % | 13 % | 6 % | arrives with a jerk, short ways only |

Our own working rule for films: **no step larger than a quarter of the way, and none larger than the thing itself.** Beyond that
the eye sees several of it, or a jump. A large shape has a second limit, because its edges are seen one by one: about 40 px in one
frame at 24 to 30 fps, in a picture whose shorter side is 1080, measured at the corner that goes farthest. `motion-check.mjs`
names that corner. Then slow it down, shorten the way, choose a calmer start, or render with `--blur 12`. A blow, a stamp, a cut
may break the rule: they are over before one looks.

See it before you believe it: `node easing.mjs standard out inOut --plot` draws where the thing is in every frame.

## 2. Which curve

Ask what happens to the thing, not what looks smooth.

| It … | Film (`assets/stage`) | Interface | Because |
| --- | --- | --- | --- |
| arrives and stays | `out` | `0, 0, 0, 1` or a spring without bounce | it had speed before we saw it |
| leaves for good | `in` | `0.3, 0, 1, 1` | nobody waits for it, so it gets faster |
| goes from here to there | `inOut` | `0.2, 0, 0, 1` or a spring | it starts and stops before our eyes |
| falls, is thrown, hits | `fall` down, `rise` up, then it settles | not needed | weight: speed grows evenly until it lands |
| is held or thrown by a finger | | a spring that takes over the speed of the finger | any curve would begin at zero |
| changes colour or opacity | `linear`, short | `linear` or `0.2, 0, 0, 1`, never with bounce | overshoot in colour is a flicker |
| turns or runs without end | `linear` | `linear` | every other curve limps once in each round |
| is moved by scrolling | | `linear` over the way of the scroll | the finger already gives the rhythm |

The same thing never slows down in the middle of its way: two moves one after the other with `out` make it stop twice. Take one long
move, or let the second begin before the first has ended.

## 3. How long: interfaces

Put together from the tokens of Material, IBM Carbon and Fluent (read in their sources, December 2026):

| What | Length |
| --- | --- |
| Press, toggle, check, colour under the pointer | 70 to 150 ms |
| Tooltip, menu, small move | 150 to 250 ms |
| Dialog, sheet, accordion, card that opens | 250 to 400 ms |
| Change of the whole screen | 400 to 500 ms |
| Background, ambient | 700 ms and more |

- Leaving takes 40 to 80 % of the time of coming.
- What happens often is shorter. Something seen fifty times a day is best at 100 ms, or without movement.
- Several things that come together: about 20 ms from one to the next, all of them within 500 ms (Carbon's rule). From the eighth
  on, let the rest come together.
- Large areas and long ways take the next step up, but never in proportion. Rule of thumb: twice the way, 1.3 times the time.
- If you must choose between two, take the shorter one. Too slow is the usual mistake.

A design system in the project has the last word. `ui-ux-designer` works with 120, 200 and 320 ms and the curves
`0.2, 0, 0, 1`, `0, 0, 0, 1` and `0.3, 0, 1, 1`; keep to them when its tokens are there.

## 4. How long: films

Our own working rules for 24 to 30 fps:

| Way | Length |
| --- | --- |
| Shorter than the thing itself (a nudge, a tick) | 0.2 to 0.4 s |
| A third of the picture | 0.5 to 0.8 s |
| The whole picture | 0.9 to 1.4 s |
| Camera, large background | 1.2 to 3 s |
| Half a turn of something flat (a page, a card); under a pointer 0.4 s | 1 to 1.2 s |
| A hit: down | 0.15 to 0.25 s, then 3 to 5 frames of rest |

- Letters or parts one after the other: 0.03 to 0.1 s apart. When they do not move but appear at once, take whole frames
  (`each: 2 / 30`); otherwise two come in the same picture and the next one waits, which looks uneven.
- Heavy things start slowly and stop late; light ones start at once and are easily thrown back.
- Nothing goes from 20 px in one frame to none in the next. What lands takes 3 to 5 frames more: a few pixels too far and back, a
  small tilt, or a ground that gives way (`references/stage-and-render.md`, section 4).
- Look at the strip and count. "A bit slower" is a guess; "eight frames instead of five" can be tried.

## 5. Springs

A spring has no length, it has a character. Two numbers that people understand: **length as felt** and **bounce**. SwiftUI, Motion
(`visualDuration`) and `assets/stage` use them (in a scene leave out `for`: it presses the whole swing, until it rests, into that
length). Everything else is converted:

stiffness = (2π ÷ length)² · damping ratio = 1 − bounce · damping = 2 × ratio × √stiffness (mass 1)

| Bounce | Feels | Use |
| --- | --- | --- |
| 0 | arrives and stands | the rule: sheets, menus, pages, lists |
| 0.1 to 0.2 | alive | after a throw, for something small that a person has just touched |
| 0.3 and more | playful | a mascot, a sticker, a game; nothing with text |

Traps, all of them met in practice:

1. **Felt length is not the time until it rests.** 0.5 s without bounce is nearly there after 529 ms and rests after 735 ms. Whoever puts
   0.5 s into `transition-duration` for a `linear()` spring cuts off its end. `easing.mjs` prints the right one.
2. **A CSS transition is not a real spring.** Interrupted, it starts again from standing still, and when it is sent back the browser also
   shortens it. For things a finger holds take `assets/spring.js`, Motion, or the platform's own spring.
3. **The same word means different things.** Without numbers a spring in Compose rests after 0.24 s without bounce, in Motion it goes
   12 % too far, in Reanimated 4 it is calm, in Reanimated 3 the same line went 16 % too far. Always write the numbers.
4. **Opacity and colour get no bounce.** Material has a spring of its own for them, with ratio 1.
5. **A spring that a finger throws needs its speed**, in the unit of the value for each second. Without it the thing stops dead for a
   moment under the finger.

| Given | Command |
| --- | --- |
| "SwiftUI snappy", also for the web and Android | `node easing.mjs snappy --for css,compose,motion` |
| Stiffness 380 and ratio 0.8 from Compose | `node easing.mjs ratio:380,0.8` |
| Stiffness 500 and damping 30 from Motion or Reanimated | `node easing.mjs physics:500,30` |
| A curve from Figma, and the sheet travels 640 px | `node easing.mjs 0.2,0,0,1 --ms 300 --distance 640` |
| The same movement in After Effects | `node easing.mjs 0.33,1,0.68,1 --ms 600 --distance 640 --for ae`: influence and speed for the two keyframes; for a spring an expression |

## 6. It feels wrong

| It feels | Mostly it is | Change |
| --- | --- | --- |
| sluggish | an interface that starts slowly (`ease-in`, `ease-in-out`), or takes more than 400 ms | start fast: `0, 0, 0, 1`; shorten |
| nervous | several things with the same length at the same time, or bounce on everything | let one lead, the others later and smaller; bounce 0 |
| cheap, like a slide show | everything fades and slides up by the same 20 px | give each thing its reason and direction, or let it stand |
| weightless | even speed, no reaction of the surroundings | `fall`, a short landing, what is hit gives way |
| like rubber | bounce on something hard or large | bounce 0 and a small nudge of what is hit |
| mechanical | equal distances in time, equal lengths, straight ways | put one beat out of the row, use arcs, vary by a few frames |
| jerky, although it runs at full speed | steps too large for the frame rate | section 1 |
| limping loop | `ease` in a loop, or the first frame shown twice | `linear`; `motion-check.mjs film.mp4 --loop` |
| dead at the end | everything stops in the same frame | let one small part come to rest 0.1 to 0.2 s later |

## Before you go on

- [ ] Every curve was chosen from what happens, and there are at most three of them.
- [ ] Films: `motion-check.mjs` names no step above a quarter, or you want it there.
- [ ] Interfaces: nothing people wait for is longer than 400 ms, leaving is shorter than coming.
- [ ] Springs are written with numbers, with the unit and the platform they are for.
