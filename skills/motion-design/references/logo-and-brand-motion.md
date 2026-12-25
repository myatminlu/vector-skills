# Logos, and how a brand moves

Read this for a logo animation, a sting or end card, the opening of an app, a moving sticker of a mark, or rules for the movement of a
brand. It decides the idea, the length, the files, and what a brand never does. The general rules for films
(`references/film-and-titles.md`) come first: idea, beats, one thing leads.

## 1. Ask the mark what it does

Before any effect, write down the parts of the logo and what each one could do **because of what it is**. Four places to look:

| Place | Question | Example |
| --- | --- | --- |
| How it is built | In which order would a hand draw it, or a builder put it together? | books are put on the shelf one by one |
| What the business does | Which movement does the customer know? | a key turns, a boat docks, dough rises |
| What the name says | Is there a verb in it, a direction, a size? | "Corner": the last part turns into the corner |
| What the mark hides | Two meanings in one shape? Show the one, then the other | the arrow in the gap opens |

Three sketches, one sentence each, then the choice: the one that nobody else could use. If the mark offers nothing (a plain
wordmark), let one letter do one thing, or set it with rhythm and stand still. A calm beginning is better than a borrowed effect.

`assets/examples/logo.html` shows the way from sentence to beats to moves.

## 2. Rules that protect the mark

1. **The last picture is the approved logo, exactly**: shape, colour, distances. Use the original SVG, never a redrawn one. Section 6
   shows how to prove it.
2. Bend, stretch or break it only for a few frames in passing. Nobody may take a screenshot of a wrong logo.
3. The name can be read for at least half of the length.
4. No new colours, shadows, glows or 3D, unless the brand already has them.
5. Free space around it stays free while things move.
6. No flashing, no fast zoom towards the viewer. It is shown a thousand times, also to people whom that makes ill.

## 3. Lengths and jobs

Our own working rules. A mark that people see every day needs a short version, not a better long one.

| Job | Length | Remarks |
| --- | --- | --- |
| Opening of a video | 1 to 2 s, a studio's own up to 3.5; in a series the short one | shorter is better, the content waits. To be laid over the first picture, as a transparent film, it begins with nothing and fades in over 4 to 6 frames: one scene gives both films (`references/stage-and-render.md`, section 4) |
| End card | 2 to 4 s | stands for at least 1.5 s; room for address or button |
| Start of an app | under 1 s | it ends as soon as the app is ready and never makes anybody wait; first picture = the system's launch screen |
| Waiting | loop of 1 to 2 s | only for waits of more than a second; with words after about ten |
| Header of a website | one round of about 2 s, then it rests | complete from the first moment, moves in small ways because people read beside it; again when the pointer comes. An SVG that moves by itself (section 4), and how it gets into the page: `references/formats-and-delivery.md`, section 3 |
| Under the pointer, pressed | 0.15 to 0.3 s | one part answers |
| Sticker | 1 to 3 s | loop, clear at 100 px, transparent |

Anatomy of 2.5 s on a ground of its own: something is there from the first frame (0 to 0.2 s), the action (0.2 to 1.2), the answer of the
other parts (1.2 to 1.5), standing still (from 1.5). One main hit, and sound only there. For 1.5 s halve the action, not the rest.

An opener and a loop for the same logo are two scenes in one folder. They share the idea, not the beats: in the opener the boat tows
its name into the picture, in the header one swell passes under the finished logo.

## 4. Preparing the drawing

- Work in the original SVG: give each part that moves an `id` or a class, put what moves together into one `<g>`, keep the `viewBox`.
- Parts turn and grow around their own middle. For a hinge or a foot set it in CSS:
  `#door { transform-box: fill-box; transform-origin: 0 50%; }`. Not on a part that has a `transform` of its own, as drawing
  programs write one for what is turned or mirrored: `transform-origin` shifts that part, also at rest. Put a `<g>` around it and
  move the `<g>`.
- The whole logo has one unit. In HTML scenes a variable like `--u: 1cqmin` in every size keeps the parts together in all shapes.
- Letters are outlines in most logo files. Keep them like that: a font may be missing elsewhere. Often the whole name is a single path:
  `film.split('#name', 'letters')` cuts it into one path for each letter, in its place, and gives them back for `move()` or `draw()`.
  The dot of an i stays with its letter; a colon or an equals sign comes back as two parts.
- When letters grow or rise one after the other, look at every frame of the word (`--every`). A dot or an accent that comes later
  than its letter makes another word of it.

How a mark can appear, in the words of `assets/stage`:

| Way | How | Trap |
| --- | --- | --- |
| Built from its parts | `move('.part', { y: […], each: 0.1 })` | parts of the same size at the same distance look like a machine: change the order or the beat once |
| Parts open like a fan, or lie on each other | a gap around each part that lies in front (below) | in one colour they are a lump until the gap is there, from the first frame. Open them so far that no gap bites into a neighbour |
| A line draws itself | `move('#line', { draw: [0, 1] })` | works for strokes only, not for filled outlines |
| Filled letter, as if written | a wide stroke in a `<mask>` that is drawn along the letter (below) | where the line crosses itself the pen uncovers its neighbour: cut the letter into parts with a pen each |
| Uncovered by another part | the part in front moves, `reveal` or `.mask` behind it | both take their place from **one** variable, or the edge runs away from the cover |
| One shape becomes another | numbers of two outlines (below) | both need the same number of points in the same order; make them so in the drawing program |
| Steps out of a larger picture | start with a detail, `scale: [6, 1]` | start from something the eye understands |

```html
<mask id="pen" maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="200">
  <path id="way" d="…middle line of the letter…" fill="none" stroke="#fff" stroke-width="40"/>
</mask>
<path mask="url(#pen)" d="…the letter…"/>

<!-- A gap that is a real hole, also in a transparent film: what lies behind is cut by the outline of what lies in front, 4 units wider. The
     colour stands on the group, so that the copy in the mask can be black. The mask hangs on a <g> that stands still. -->
<mask id="by-b" maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="300">
  <rect width="400" height="300" fill="#fff"/><use href="#b" fill="#000" stroke="#000" stroke-width="8"/>
</mask>
<g fill="#24407a"><g mask="url(#by-b)"><path id="a" d="…"/></g><path id="b" d="…"/></g>
<script>
  film.move('#way', { at: 'write', for: 1, draw: [0, 1], ease: 'inOut' });

  // Every number of the first outline goes to the number at the same place in the second.
  const morph = (a, b) => { const to = b.match(/-?[\d.]+/g).map(Number); return (p) => { let i = 0; return a.replace(/-?[\d.]+/g, (n) => Number(n) + (to[i++] - n) * p); }; };
  const outline = morph('M200 40 L360 40 L360 160 L200 160 Z', 'M280 20 L370 100 L280 180 L190 100 Z');
  film.draw(({ part }) => document.querySelector('#shape').setAttribute('d', outline(part('turn', 0.8, 'inOut'))));
</script>
```

**The logo as an SVG that moves by itself**, for the head of a website: the approved file with a `<style>` in it.

```html
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 72">
  <style>
    @media (prefers-reduced-motion: no-preference) {
      #sail { transform-box: fill-box; transform-origin: 0 100%; animation: swell 1.8s 0.2s ease-in-out; }
      @keyframes swell { 0%, 100% { transform: none; } 35% { transform: skewX(-7deg); } 70% { transform: skewX(3deg); } }
    }
  </style>
  …the drawing, with an id for each part that moves…
</svg>
```

Before and after the movement nothing is applied (no `animation-fill-mode`), so what stands there is the file itself. What cannot
move as it is drawn, such as a filled line that should draw itself, gets a copy that is seen only on the way: the copy has
`visibility: hidden` and is `visible` in its keyframes, the original is the other way round, both with the same times.

Look at every frame of the file alone, `node render-motion.mjs logo-moving.svg --to frames --every`: used as a picture it runs by
a clock of its own. Then check the page: `motion-check.mjs` also compares the logo at rest with the still file beside it.

## 5. The files a client needs

Ask where it will be shown, then make only these. From one scene with several shapes all of them come out of two or three commands.

- [ ] For video editors: ProRes 4444, transparent, 1920x1080 or larger, 25 or 30 fps like their films.
- [ ] For the web: WebM and HEVC, transparent; or the SVG with CSS when the movement is simple, which is sharper and far smaller.
      Its smallest size is found by its smallest letters, not by taste: an x in them is about 6 px high, as in type of 11 px,
      Apple's minimum on a phone. Below that comes a version without the small line.
- [ ] For social networks: MP4 with ground in 16:9, 1:1 and 9:16, with sound and without. Upright, the sides stay free as well
      (`references/formats-and-delivery.md`, section 8).
- [ ] On light ground, on dark ground, in one colour, if the brand has these versions. The coming in may need another idea there. A dark
      logo vanishes over a dark film: `look/<name>-grounds.jpg` shows it on white, grey and black. Ask for the light version, do not recolour it.
- [ ] A short version, and the still last frame as PNG.
- [ ] Names that say what they are: `corner-shelf-logo-dark-1080x1920-2.5s.mp4`.
- [ ] One page: idea, beats, curves, clear space, what may not be changed.

Commands and traps for each format: `references/formats-and-delivery.md`.

## 6. Prove that the last picture is the logo

Put the approved file over the scene, only for checking. What is the same becomes black:

```html
<style>
  #check { display: none; mix-blend-mode: difference; }        /* same place and size as the logo */
  [data-check] #check { display: block; }
  [data-check] #stage { background: #000; }
</style>
<img id="check" src="approved.svg" alt="">
<script>if (location.search === '?check') document.documentElement.dataset.check = '';</script>
```

`node render-motion.mjs "scene.html?check" --to still --name difference` and look: hair-thin lines at the edges are the smoothing of the
browser. Any area, however dark, is a difference in shape, place or colour.

Often the approved file itself takes the place of the moving parts at the end. Then this picture compares the file with itself and
is always black, and the fault sits one frame earlier: the logo jumps by a part of a pixel. The renderer compares the last moving
frame with the first resting one and says so. Give the file and the parts whole pixels for `left`, `top`, `width` and `height`,
the same for both.

## 7. Rules for the movement of a brand

One page that a team can really follow. Derive it from two or three finished pieces, not from adjectives.

```markdown
# How <brand> moves
**Character.** Calm, exact, a little playful at the end. Not: elastic, dizzy, loud.
**The idea behind it.** Things are put in their place. Nothing flies in, nothing is shot out.

| Name | Curve | Length | For |
| --- | --- | --- | --- |
| place | spring 0.35 s, bounce 0 | about 0.5 s until it rests | things that come or change place |
| leave | cubic 0.3, 0, 1, 1 | 0.2 s | things that go for good |
| show  | linear | 0.15 s | colour and opacity |

**Film.** Same character, slower: lengths times two, curves from `references/timing-and-easing.md` for 25 and 30 fps.
**Direction.** New things come from the side where they belong: from the shelf, that is from below.
**Never.** The mark spins, blinks, bounces more than once, or moves while people read.
**Less motion.** Everything stands at once; changes fade in 0.15 s.
**Sound.** One soft knock when the last part arrives. Never without the picture, never twice.
```

Give the curves as code for the platforms the brand really uses: `node easing.mjs spring:0.35,0 0.3,0,1,1 --for css,swiftui,compose`.
Three curves and three lengths are enough. More than that nobody uses correctly.

## Before you go on

- [ ] The sentence with the idea names a part of this mark and what it does.
- [ ] The difference picture is black, and nothing jumps when the logo comes to rest.
- [ ] The name can be read for half of the length, at the size of a phone, on the lightest and the darkest ground.
- [ ] There is a version for people who asked for less motion: the still logo.
- [ ] The person knows which file is for what.
