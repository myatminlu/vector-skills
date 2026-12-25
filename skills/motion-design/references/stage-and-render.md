# Building a scene and rendering it

Read this when the board is agreed and you build the film, loop, GIF or sticker. It decides how a scene is built so that it can still be changed
on the last day, and which command turns it into files. What moves and when: `references/film-and-titles.md`.

## 1. Which way to build it

| You need | Build it as | Remarks |
| --- | --- | --- |
| Titles, logos, explainers, posts, charts from scratch | a scene with `assets/stage` | HTML, CSS, SVG and one line for each move; the checks then know beats, texts and moves |
| Snow, waves, liquid, noise, 3D | the same scene with `film.draw()` and a canvas or three.js | the picture comes from the time, never from the frame before |
| Something the project already has in GSAP, Motion, anime.js, Lottie, Rive, CSS | the page as it is, with `--seconds` | the renderer steers the clock of the whole page |
| Film or photo behind the graphics | `<video muted src="…">` in the scene | goes along frame by frame; take a film with the same frame rate |
| A finished still that shall move: a poster, a post | the same scene, with the parts of its source file (SVG, PDF, Figma, PSD) as elements. HTML or SVG from `graphic-design` is made of parts already | with a flat JPG only three things are honest: a camera that moves over it, uncovering it, and words set again on a clean ground. Ask for the source first |

Do not bring a library into a project for one film. Remotion, HyperFrames and the like are good when the project already uses them
(licences: `references/formats-and-delivery.md`).

## 2. In this order

1. Copy the folder `assets/stage` next to the project's files and rename it after the film. Fonts, pictures and sounds go into it.
2. Fill in idea and beats, draw the finished picture of each beat, and look: `node render-motion.mjs scene.html --board`.
3. HTML and CSS of the moment when everything has arrived, for every shape. No animation yet.
4. The moves, one line each. The comment at the head of `assets/stage/stage.js` lists everything that `move()` knows.
5. Open the page in a browser: it plays itself, with a bar for time, beats and speed. Space plays and stops, the arrow keys go
   frame by frame, with shift from beat to beat. This is also what you give to somebody who wants to try times.
6. Render, look at the sheets, check, change, again. Three rounds are normal.

## 3. Habits that keep a scene easy to change

1. **Finished picture first, then where it came from.** Every move is `[from, to]`, and `to` is mostly 0 or 1: the place in the CSS.
2. **No time without a beat.** `at: 'stamp+0.2'`, not `at: 4.1`. Then one number moves a whole section and its sound.
3. **Sizes in hundredths of the stage**: `cqw`, `cqh`, `cqmin`. A whole drawing gets one unit, `--u: 1cqmin`, and everything in it
   is `calc(12 * var(--u))`, so that things that touch each other still touch in every shape.
4. **What belongs together hangs on one variable.** The dot runs and the words appear behind it: both read `--far`. Two separate
   moves drift apart as soon as one of them is changed.
5. **What must fit together lies in one wrapper**: the stamp and its print, the key and the lock.
6. **Let things stand behind each other** instead of cutting them with masks: the title rises behind the stalls.
7. **Turn a box to flip it, not its parts**, and give the back `backface-visibility: hidden`.
8. **Never add up from frame to frame.** `x += speed` gives another film at 60 frames than at 30, and none can jump into its middle.

## 4. Recipes

```js
// Thrown in an arc: sideways evenly, up and down with their own curves.
film.move('#ball', { at: 'throw', for: 0.9, x: ['-40cqw', 0], ease: 'linear' });
film.move('#ball', { at: 'throw', for: 0.45, y: [0, '-34cqh'], ease: 'rise' });
film.move('#ball', { at: 'throw+0.45', for: 0.45, y: ['-34cqh', 0], ease: 'fall' });

// A landing that settles: 6 px too far (of 1080), then back within five frames. 'now' takes a thing from wherever the move before has
// brought it, also in the middle of that move. For something light: ease: 'spring(0.4, 0.15)', without for.
film.move('#mark', { at: 'drop', for: 0.5, y: ['-30cqh', '0.55cqh'], ease: 'fall' });
film.move('#mark', { at: 'drop+0.5', for: 0.17, y: ['now', 0], ease: 'inOut' });

// Weight, for what may be bent: flat for a moment when it lands, then back (CSS: transform-origin: 50% 100%). 'land' = throw + 0.9.
film.move('#ball', { at: 'land', for: 0.07, scaleY: [1, 0.72], scaleX: [1, 1.16], ease: 'rise' });
film.move('#ball', { at: 'land+0.07', for: 0.25, scaleY: [0.72, 1], scaleX: [1.16, 1], ease: 'inOut' });

// A blow: fast and faster, four frames of rest, slowly away. What is hit gives way, and the sound sits on the same beat.
film.move('#stamp', { at: 'hit-0.2', for: 0.2, y: ['-40cqh', 0], ease: 'fall' });
film.move('#stamp', { at: 'hit+0.13', for: 0.4, y: [0, '-60cqh'], ease: 'in' });
film.move('#page', { at: 'hit', for: 0.05, y: [0, '0.6cqh'], ease: 'rise' });
film.move('#page', { at: 'hit+0.05', for: 0.25, y: ['0.6cqh', 0], ease: 'inOut' });
film.cue('hit', { at: 'hit', file: 'sounds/hit.wav', gain: -4 });

// Lines come up from behind an edge, one .mask for each line: <h1><span class="mask"><span>Open again</span></span> …</h1>
film.move('.mask > span', { at: 'name', for: 0.6, each: 0.08, y: ['140%', 0], ease: 'out' });

// Typed: every letter has its place from the start, so nothing shifts.
film.move(film.split('h1', 'letters'), { at: 'type', for: 0, each: 2 / 30, opacity: [0, 1] });

// A picture is uncovered, and inside its frame it comes to rest.
film.move('#photo', { at: 'show', for: 0.8, reveal: [0, 1], side: 'left', ease: 'inOut' });
film.move('#photo img', { at: 'show', for: 1.4, scale: [1.15, 1], ease: 'out' });

// One scene, two films. With its ground it begins as a picture, because the first frame is what people see before they press play. Without
// one (--transparent) it lies over another film, begins with nothing and fades in. CSS sees the same as [data-transparent].
if (film.transparent) film.move('#mark', { at: 0, for: 5 / film.fps, opacity: [0, 1], ease: 'linear' });

// Camera: everything that belongs to the place lies in one #world. Near layers move farther than distant ones, all from one variable:
//   #hills { translate: calc(var(--cam, 0) * -3cqw) 0 }   #ground { translate: calc(var(--cam, 0) * -12cqw) 0 }
film.move('#world', { at: 'closer', for: 1.4, scale: [1, 1.5], '--cam': [0, 1], ease: 'inOut' });

// A glitch that does not flash: strips of the title jump to both sides, the brightness stays. A picture that switches to and fro can hurt people.
const title = document.querySelector('h1'); // position: absolute, so that its copies lie on it
const strips = [-7, 4, -3, 6, -5, 3, -6, 5].map((x, i) => {
  const el = i ? title.parentNode.appendChild(title.cloneNode(true)) : title;
  el.style.clipPath = `inset(${i ? i * 12.5 : -20}% -10% ${i < 7 ? 86.5 - i * 12.5 : -20}%)`; // 1 % more below, or hairlines stay between them
  return { el, x };
});
film.draw(({ part }) => {
  const p = part('hit', 1.2) * 5;
  const push = [0, 1, -0.7, 0.5, -0.3, 0.15, 0][p && 1 + Math.floor(p)];
  for (const { el, x } of strips) el.style.translate = `${x * push}cqw 0`;
});

// Computed pictures: from the number of the thing and the time.
const chance = (i) => { const x = Math.sin(i * 127.1) * 43758.5453; return x - Math.floor(x); };
film.draw(({ t }) => {
  c.clearRect(0, 0, 400, 380);
  for (let i = 0; i < 90; i += 1) c.fillRect(chance(i) * 400, (chance(i + 500) * 400 + t * (30 + 60 * chance(i + 900))) % 400 - 10, 3, 8);
});
```

`part('beat', seconds, ease)` inside `draw()` gives 0 to 1, for everything that has a beginning and an end there.

## 5. One scene, several shapes

- Name them in `stage({ shapes: { wide: [1920, 1080], square: [1080, 1080], story: [1080, 1920] } })`. The first is the main one.
- Design wide and upright first, together. What works in both also works in a square.
- What must stand differently: `@container (aspect-ratio < 1.3) { h1 { font-size: 12.5cqmin; } }`, or for a single shape
  `[data-shape=story] #sign { … }`.
- An upright picture is not a cropped wide one: put things below each other, make words larger, keep the lowest quarter free.
- Times often change too: a way of 60 % of the height is longer in a story than in a wide picture. Look at the strips of every shape.

## 6. One scene, many names, prices or languages

An element takes its words from the address of the page, and the list has an entry for each film:

```html
<div id="name" data-from="name">The longest name in the list</div>
```
```
people.json     [{ "name": "…", "role": "…" }, { "name": "…", "role": "…", "lang": "my" }]
node render-motion.mjs scene.html --list people.json --transparent --to still      all of them as stills, and on one sheet
node render-motion.mjs scene.html --list people.json --transparent --to mov        then the films
```

- The names come from the client in writing, never from what one hears in a recording. Show the sheet `look/<name>-all.jpg` to somebody who
  knows the people, before the films are made.
- The longest entry stands first: only the first one gets the sheets of its movement. Check it alone, too:
  `node motion-check.mjs "scene.html?name=…&role=…"`. It tells you when a role is too long for its time.
- The first value of an entry becomes part of the file's name. `lang` sets the language, and with it font and line height of `stage.css`.
- Boxes are as wide as their words: `width: max-content; max-width: 62cqw`. What wraps into two lines needs the few lines of script in
  `assets/examples/lower-third.html`.
- 6 s at 1280x720 took about 14 s for each name on four cores. Start a long list in the background.
- A page without `assets/stage` reads `new URLSearchParams(location.search).get('name')` itself.

## 7. Letters and languages

- Load the brand's font from a file next to the scene, with `@font-face`. The renderer prints every font that was really drawn.
  "(of this machine)" means that another computer may draw something else.
- Give every text its `lang`, and Arabic, Persian, Hebrew and Urdu `dir="rtl"`. `assets/stage/stage.css` then sets a font of that
  script, enough line height, and no letter-spacing, capitals or slanting. This wins over `h1 { … }`, so that a design for English does
  not cut Burmese: a font or a line height of your own for such a text needs a class or an id, `.title { … }`.
- Brand font and Burmese in one line: load the Burmese font with the family's own name and only for its letters:
  `@font-face { font-family: Brand; src: url(NotoSansMyanmar-Bold.ttf); unicode-range: U+1000-109F, U+200B-200D, U+A9E0-A9FE, U+AA60-AA7F; }`
- Line heights at which nothing is cut in one line behind an edge, measured with Noto fonts in bold: Khmer 1.95, Burmese 1.6 (with a
  serif font 2.2), Lao 1.6, Arabic 1.6 (with vowel marks 1.95), Thai 1.5, Malayalam 1.5, Hindi, Bengali, Telugu and Kannada 1.4, Urdu in
  Nastaliq 2.9, Tibetan 2.4.
- Burmese digits differ in height: ၂ ၃ ၄ ၅ ၇ ၉ hang half their size below the line, ၆ rises as far above the others. Try a counter, a
  round badge or a wheel of digits with ၁, ၃ and ၆.
- Break lines yourself in titles, with a `<br>` between phrases, never inside a word. Where a phrase ends, ask somebody who reads it.
- Machines without real fonts often draw Burmese or Khmer with a coarse pixel font. The renderer reports it as an error: load a font.

## 8. Rendering

Run the commands in the folder that holds everything the page uses. Results go to `motion/`, nothing is overwritten outside it.

| Now you want | Command |
| --- | --- |
| to agree on the story | `node render-motion.mjs scene.html --board` |
| to judge a movement quickly | `node render-motion.mjs scene.html --from 1.2 --until 2.4 --every` |
| the film in all shapes | `node render-motion.mjs scene.html --shape wide,square,story` |
| to hear whether sound and picture agree | `node render-motion.mjs scene.html --clicks` |
| a transparent lower third or sticker | `node render-motion.mjs scene.html --transparent --to webm,hevc,webp`; for an editor `--to mov,frames` |
| the best picture as a still, or another one as a cover | `node render-motion.mjs scene.html --to still`, or `--to still --from 3.2` |
| fast movement without a strobe | `--blur 12`: twelve pictures for each frame, half a frame of shutter; takes about four times as long |
| four times the pixels | `--scale 2`; for 4K better than a stage of 3840 pixels, because the design stays the same |
| a page of the project | `node render-motion.mjs http://localhost:5173/intro --seconds 4 --size 1280x720` |

How long it takes, on four cores: about 1.5 s for each second of film at 1280x720, and `motion-check.mjs` about 2 s for each second at
1920x1080. Start what is longer than half a minute in the background, and work on it in parts: both take `--from 20 --until 30`, and
the times they print are those of the whole film. Cut at the beats, or texts that are cut off are not judged.

30 frames a second for screens, 25 for editors who work in 25 (most of Europe, much of Asia), 24 for cinema, 60 for fast films of
interfaces. Ask the editor for the frame rate of the project before you render, not after.

A page that has to fetch something says when it is ready: `window.motionReady = load().then(show);`. Time stands at 0 until then.

## 9. When something is wrong

| What the renderer says or shows | Reason | What to do |
| --- | --- | --- |
| "How long is it? The page does not say" | a script drives the movement | `--seconds 4` |
| "Nothing moves" | it waits for a click or for scrolling | start it from the script when the page is opened with `?film`, or build the moment as a scene of its own |
| "window.motionReady did not resolve" | it waits for a timer, and time stands still | wait for the loading itself, not for a delay |
| "… did not load" | the file lies above the folder you started in, or the address is wrong | start in the folder that holds everything |
| "Two runs of this page do not look alike" | something counts frames or real time | take positions from the time; the film is still right, but look closely |
| "The renderer cannot steer …", "… moves by itself" | a web worker, sound made in the page, a frame from another site, an animated GIF or SVG file | draw it in the page itself, write the SVG into it; turn a GIF into a film and use `<video>` |
| "mov was left out", "writes transparent ProRes with two faults" | ffmpeg older than 7 | another ffmpeg for this one command: `references/formats-and-delivery.md`, section 2 |
| "The picture jumps by a part of a pixel when it comes to rest" | the finished drawing takes the place of the parts that moved, and does not lie exactly on them | whole pixels for `left`, `top`, `width` and `height` of both |
| "Nothing is transparent" | body, html or a wrapper paints a ground | `[data-transparent] body { background: none }` |
| A font is another one than expected | the file did not load, or has no such letters | read the line "Fonts:", check `src` and `unicode-range` |
| Flickering hairlines between parts | edges meet on half a pixel | let them overlap by one or two pixels |
| It takes very long | many pixels, blur, or a heavy filter over the whole picture | judge at `--scale 0.5` (edges may tremble by a shade there), render the final once |

## Before you go on

- [ ] Every move starts at a beat, and every shape was looked at, not only the first.
- [ ] The renderer's last line says "Checked: every file has all its frames …".
- [ ] The fonts in the line "Fonts:" are the ones you wanted, and none is only "of this machine" when others will render it again.
- [ ] `motion-check.mjs scene.html` finds nothing that must be fixed, and you have looked at the sheets (`references/judging-motion.md`).
