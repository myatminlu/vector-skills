# Files, formats and hand-off

Read this when you decide in which form the movement leaves your hands: a film, a transparent film, a GIF, a Lottie file, code, or something
for After Effects, Rive or Figma. It also holds the licences, and the limits of the platforms.

## 1. Which form

| It will be used | Give | Command after `node render-motion.mjs scene.html` |
| --- | --- | --- |
| in social networks, chats, presentations, on a screen in a shop | MP4, with its ground, in the right shape | `--shape story,square` |
| in a page, with its ground | MP4 and WebM | `--to mp4,webm` |
| in a page, transparent | WebM for Chrome, Edge and Firefox, HEVC for Safari, a still for everybody else | `--transparent --to webm,hevc,still` |
| in Premiere, Final Cut, Resolve, After Effects | ProRes in a MOV: 4444 when transparent, otherwise 422 HQ | `--transparent --to mov` |
| where no film plays: e-mail, documents, some chats | GIF with a ground; animated WebP where it is shown | `--to gif,webp` |
| as a sticker | animated WebP, or WebM; section 8 has the limits | `--size 512x512 --transparent --to webp,webm` |
| as an icon or small drawing in one website | SVG with CSS: the smallest, the sharpest, takes the colours of the page | none, it is code |
| as an icon or small drawing in several apps | Lottie | section 4 |
| as a figure that reacts and has states | Rive, or code | section 5 |
| as the movement of an interface | code, or `assets/motion-spec.md` filled in. A film only explains it | none |

How heavy? Measured with two scenes of flat shapes; photographs, grain and soft light cost many times more. The renderer prints yours.

| | MP4 | WebM | HEVC | WebP | APNG | GIF | ProRes 4444 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3 s, 640x360, transparent | cannot | 26 KB | 32 KB | 76 KB | 83 KB | 66 KB | 4.1 MB |
| 12 s, 640x640, transparent | cannot | 389 KB | 302 KB | 1.5 MB | | | |

ProRes is for cutting, not for sending: 6 s at 1920x1080 with soft light weighed 269 MB.

Too heavy? In this order: shorter, smaller (`--small 480`), fewer pictures (`--gif-fps 10`), fewer things that move at the same time,
flat colours instead of gradients. Last of all quality.

## 2. Traps, all of them measured

The renderer avoids them and reads every file back. Whoever encodes the frames in another way meets them:

- **Colour.** A browser paints in sRGB. Without a conversion to bt709, orange turns yellowish, and the tags alone do not repair it:
  `ffmpeg -framerate 30 -i %05d.png -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709" -c:v libx264 -crf 16 -movflags +faststart film.mp4`.
  The tags stand on the pictures (`setparams`), because ffmpeg 9 passes over `-color_primaries` and `-color_trc` as options of the encoder.
- **`-framerate` stands before `-i`.** Otherwise ffmpeg reads 25 pictures a second, and 3 s become 3.6 s.
- **Transparency gets lost without an error** in AV1, in older HEVC encoders, and when ffmpeg reads a WebM without `-c:v libvpx-vp9`
  before the `-i`. Always look at the finished file on a coloured ground. This is what `--to hevc` refuses to do with an ffmpeg that cannot.
- **A solid ground instead of a transparent one, on a Mac.** ffmpeg up to 6.1 writes transparent ProRes with two faults (read in
  its source): an old version number in the head of each frame, and no closing code at the end of the transparency. Players
  forgive it, editors on newer Macs were reported to show everything as solid. So the renderer makes this file only with ffmpeg 7
  or newer, and tests the head of every frame. For a film from somewhere else these two commands must print `00 01`:
  `o=$(grep -obUa icpf film.mov | head -1 | cut -d: -f1)` and `od -An -tx1 -j$((o+6)) -N2 film.mov`. At `00 00` encode it again
  from its frames. (422 HQ, which has no transparency, says `00 00` and is right.)
- **Another ffmpeg for one command, without installing it:** `python3 -m pip install --target tools imageio-ffmpeg`, then put
  `FFMPEG_PATH=$(ls tools/imageio_ffmpeg/binaries/ffmpeg-*)` before the command. `FFPROBE_PATH` names an ffprobe in the same way;
  that package has none, and an older one will do.
- **A dark rim around transparent things.** A browser leaves black under everything it has not painted. A format that keeps one
  colour for four pixels mixes it into the soft edges, and so does whoever scales colour and opacity apart (measured in a WebP: 13
  of 255 on average, and 2 when the colour goes on beyond the edge). The filter for it is `COLOUR_BEYOND` in
  `scripts/lib/encode.mjs`.
- **Safari shows no transparent WebM** (its release notes up to 27.3, December 2026). It needs HEVC.
- **GIF knows only "there" and "not there".** Soft shadows and glows on nothing get hard edges, and a white seam where the drawing was cut out on
  white. It counts in hundredths of a second: 50, 25, 20 and 10 frames a second are exact. 30 becomes 0.03, 0.04, 0.03 s: right in total, a little
  uneven, so the renderer takes 25. One at 60 plays in slow motion, because browsers show such frames for 100 ms.
- **WebP and APNG play once** unless told otherwise. The renderer lets them repeat when the scene is a loop.
- **Some places do not repeat a film.** `--times 3` puts three rounds into one file.
- **An encoder is missing.** Transparent HEVC needs ffmpeg 8 or newer, or a Mac; Homebrew's ordinary ffmpeg writes no WebP (its formula,
  December 2026). The renderer makes the other formats, and names the one it left out and what helps.
- **The first frame is the picture** people see before it plays, and where films do not start at all. It must say something.

## 3. A film in a page

A loop that starts by itself needs a button, and must not start for people who asked for less motion. So the script starts it, not
`autoplay`. HEVC comes first and is called `video/quicktime`: Safari takes it, the others pass on to the WebM.

```html
<figure>
  <video id="lock" muted loop playsinline poster="lock-first.png" width="640" height="640" aria-label="A boat goes through a lock">
    <source src="lock-safari.mov" type="video/quicktime; codecs=hvc1">
    <source src="lock.webm" type="video/webm; codecs=vp9">
  </video>
  <button type="button" aria-controls="lock">Play</button>
</figure>
<script>
  const film = document.querySelector('#lock');
  const button = document.querySelector('[aria-controls=lock]');
  const tell = () => { button.textContent = film.paused ? 'Play' : 'Pause'; };
  const rest = () => { film.poster = 'lock-still.png'; tell(); }; // the finished picture for everybody for whom it does not play
  film.addEventListener('play', tell);
  film.addEventListener('pause', tell);
  button.addEventListener('click', () => (film.paused ? film.play() : film.pause()));
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) rest(); else film.play().catch(rest); // refused in battery saving, for example
</script>
```

Two pictures, because the one before the film must not jump when it starts, and the one that stays must say everything: `--to still --from 0` makes the
first, `--to still` the finished one. A film that looks finished in every picture needs only one.

A logo in a header has no room for a button. It is complete from the first moment, moves once for about two seconds, rests, and
may play again when somebody comes to it. Width and height stand in the code, so that nothing shifts while it loads. The lightest
form for flat shapes is an SVG that moves by its own CSS, with the still file for people who asked for less motion:

```html
<a href="/" aria-label="Slow Boat, home"><picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="logo.svg">
  <img src="logo-moving.svg" width="256" height="72" alt="">
</picture></a>
```

The `<source>` line is not optional. An SVG in an `<img>` may ask for the setting itself, but Chrome tells it only once, when it
is loaded, and an emulated setting, as in a test, never reaches it; one that does not ask moves for everybody. Written into the
page, an SVG follows the setting like everything else, and weighs on every page anew. How the drawing is prepared:
`references/logo-and-brand-motion.md`, section 4.

Give its weight twice, beside that of the still logo: as a file (`wc -c < logo-moving.svg`) and as it travels, because servers
compress SVG (`gzip -9c logo-moving.svg | wc -c`).

With soft light, a photograph or many parts it is a film. The same video as above, without `loop`:

```html
<a href="/" aria-label="Slow Boat, home"><video id="mark" muted playsinline poster="mark-still.png" width="256" height="72">…the two sources…</video></a>
<script>
  const mark = document.querySelector('#mark');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const round = () => { if (!calm.matches) mark.play().catch(() => {}); }; // after the end, play() begins again at 0
  round();
  for (const when of ['pointerenter', 'focusin']) mark.closest('a').addEventListener(when, round);
</script>
```

An animated picture cannot be stopped. So it ends by itself within 5 seconds, or you take the film. Calm people get the still:

```html
<picture><source media="(prefers-reduced-motion: reduce)" srcset="lock-still.png"><img src="lock.webp" width="320" height="320" alt="A boat goes through a lock"></picture>
```

Check the page itself, not only the file: `node motion-check.mjs page.html`, and what the pointer sets off with
`--do "wait 5000; hover #mark" --seconds 4`.

## 4. Lottie

For small flat drawings that several platforms show, sharp at each size. Not for photographs, blur, glow, long scenes, or text in many
languages: that is a film, or code.

Three ways to one: from After Effects through a Lottie exporter, from Figma's animated export, or **by hand** for something small. A file
that works is `assets/examples/tick.json`, a ring and a tick. Change its numbers: times are frames, `op` is the first frame that is no
longer shown, colours go from 0 to 1, and a curve is written as `o` (the first two numbers of a cubic-bezier) and `i` (the last two).

Whoever made it, it is checked before it goes out:

```
node motion-check.mjs icon.json --for web,ios,android
```

It names every layer that a player will not show, and what to do instead. The usual ones: expressions, animated letters, luma mattes and the
effects tint, fill and stroke work on the web only; blur not on iOS; merge paths neither there nor on the web; soft mask edges and layer
styles nowhere; live text needs its font in the app, or another one appears without a word. On the web a drop shadow is cut off unless the page sets `filterSize`, and the light
player leaves out all effects.
With `lottie-web` in the project it also draws the frames. Phones have players of their own, so look at it there as well. What cannot be shown is not
simply missing: on iOS the picture under a luma matte stands there whole, and in some files the matte lies on top of it as a visible shape (read in the
source of lottie-ios 4.6.1).

Reduced motion: put a marker `reduced motion` on the picture people should see. The iOS player plays that marker, the Android player jumps to its
first frame (without one, to the last frame), and the web player knows nothing of it:

```js
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const icon = lottie.loadAnimation({ container: document.querySelector('#icon'), renderer: 'svg', loop: false, autoplay: false, path: 'tick.json' });
icon.addEventListener('DOMLoaded', () => (calm.matches ? icon.goToAndStop(icon.totalFrames - 1, true) : icon.play()));
```

What it costs a website, gzipped, December 2026: lottie-web 76 KB, its light build 46 KB (ignores expressions without a word), dotlottie-web
33 KB and a WASM file of 491 KB, which it fetches from a public server unless `DotLottie.setWasmUrl()` names your own copy. For one
icon, SVG and CSS need none of this.

## 5. Rive, After Effects, Figma

**Rive** files are made in its editor, not by you. You deliver the storyboard, the states with what leads from one to the next, lengths and
curves, and later the code around it. Its web player weighs 1.2 to 1.4 MB gzipped. It does not know reduced motion: ask for a property such as
`calm` in the file and set it from the code.

**After Effects, from you to them.** ProRes 4444 at the size and frame rate of their composition, or `--to frames`. Together with the list of
beats, and `node easing.mjs 0.33,1,0.68,1 --ms 600 --distance 640 --for ae`: influence and speed for the two keyframes, and for a spring an
expression. (Computed and checked against the exact curve; it has not run in After Effects here.) A path with more than two points brakes at
every one of them, unless those between are set to "Rove Across Time": then the curve of the first and the last carries the whole way.

**After Effects, from them to you.** ProRes 4444 or numbered PNGs with RGB and alpha, "Straight (Unmatted)", or the ground of the
composition stays as a thin seam. H.264 from the Render Queue has no transparency. Out of it a sticker, or a transparent film for a page:

```
ffmpeg -i export.mov -t 3 -an -vf "fps=30,format=gbrap,premultiply=inplace=1,scale=512:512:flags=lanczos,unpremultiply=inplace=1,format=yuva420p" -c:v libvpx-vp9 -b:v 0 -crf 40 sticker.webm
ffprobe -v error -show_entries stream_tags=alpha_mode sticker.webm   # 1: the transparency is in it. Then look at it on a light and a dark ground
```

The two `premultiply` steps keep a light figure from getting a grey seam when it is made smaller. Too heavy for a limit? Raise `-crf` step by
step, up to about 55. A target rate misses the weight: the transparency is a second picture that gets the same rate again (334 KB instead of
210 in our test). Grain, confetti and shadows cost most: take them out of the sticker, not out of the film.

**Figma, from them to you.** A screenshot of an animated frame shows only its resting state. Ask for the prototype's durations and curves, or with
a connection to Figma read the motion data of the frame (keyframes, curves, loops). Smart Animate and transitions between variants do not come out as
code. Its animated export writes films, GIF, SVG and Lottie of top-level frames (found by search, December 2026); in Lottie, shaders and
angular gradients turn into pictures, and shadows stay as they were in the first frame. **From you to them:** a cubic curve goes in with its four numbers, a spring with stiffness, damping and mass 1.

**An editor.** Transparent MOV in the frame rate of the project, longer than needed at both ends, the sound as a file of its own
(`--sound` only for the preview), and a few lines: "The first five frames fade in. The name stands from 0.8 to 4.2 s and may be
cut anywhere in between, and the last frame can be held as long as you like." No WebM: Premiere does not open it without an extra
plug-in (found by search, December 2026).

The colours in the MOV are not multiplied with the opacity (straight, "unmatted"), and they go on for a few pixels beyond every
soft edge, so that no rim appears when the clip is made smaller or larger. What an editor may see all the same:

| They see | It is | What helps |
| --- | --- | --- |
| a dark or light rim | the program takes the colours for multiplied | the setting of the clip, to "straight". Resolve: Clip Attributes, Alpha Mode. Premiere: Modify, Interpret Footage. Final Cut Pro: Info inspector, settings view, Alpha Handling (names found by search, December 2026: check) |
| the whole ground black | the transparency was not read at all, so straight or not makes no difference | is it set to be ignored there? Otherwise the numbered PNG files |

`--to mov,frames` writes both, and the PNG files hang on no codec. When nobody could try the client's program, send them unasked,
and say in the message what to do when the ground is black.

## 6. Licences

Read in the packages, December 2026; the current text decides. Say it in the hand-off when a limit touches the client.

| | Licence |
| --- | --- |
| CSS, Web Animations, View Transitions | nothing to pay or to name |
| Motion, anime.js, lottie-web, dotlottie-web, Rive's players, Reanimated, three.js | MIT |
| GSAP, with all its plugins | free, also for paid work, but **not** open source: not inside a tool with which people build animations without code and that competes with its owner |
| Remotion | free for single persons and companies of up to 3 people; others need a paid licence |
| HyperFrames | Apache 2.0 |
| Rive's editor | exports on every plan; files from the free plan show its splash screen |
| Fonts, music, sounds | each its own. A font licence for print or web does not always cover film. Ask, and keep the proof |

## 7. What you hand over

One folder: the films, a cover, and the source scene with its fonts. In its comments stand the idea and where to change words,
colours and times, nothing about your tools. Short names that say what they are: `lower-third-dark-1920x1080-25fps.mov`. Tell the
person

- what is in which file and where it is meant to go: one line for each, by its name, without the folders of your machine. In one
  sentence, why a file is another one than they asked for: the MP4 that every program reads cannot be transparent, so the film to
  lay over others is a MOV,
- for a timeline: the frame rate it has to be set to, whether the first frames fade in, that the last one can be held, the moments
  for sound, and on which grounds the film can be seen,
- at which second to look, and what you could not judge from still frames (`references/judging-motion.md`),
- which programs, browsers and devices were not tried,
- what is not theirs: fonts, music, libraries with conditions,
- where people tap: nothing in a film can be tapped, and under an Instagram post an address is plain text for most accounts. The link goes
  into the profile, and what people should copy stays on the picture long enough,
- how to change a word or a colour, and which command renders it again.

## 8. Limits of the platforms

Most of this comes from search results, not from the pages themselves, and platforms change it without notice. Checked in December
2026. **Before you deliver, the platform's current page decides.** Our own rule for everything upright: nothing important in the
top 14 % and the lowest 25 %. A logo also keeps 130 of the 1080 pixels free on both sides, because apps lay their buttons over the
right edge. Tell the client, who will otherwise ask why it is not larger.

| Place | What was found |
| --- | --- |
| Stories as ads (Facebook, Instagram) | video: 14 % at the top and 20 % at the bottom stay free |
| Instagram Reels | at least 30 fps and 720 px wide |
| YouTube Shorts as ads | 10 % at the top, 25 % at the bottom and 10 % on the right stay free |
| TikTok ads | the free part depends on the length of the caption: lay the platform's own mask over it |
| Google Ads, animated picture | ends within 30 s, GIF slower than 5 fps, 150 KB; as HTML5 a ZIP of 600 KB with at most 39 files |
| WhatsApp stickers (its own documentation, read) | WebP of exactly 512x512, 500 KB, 10 s, each frame at least 8 ms. It stops on the **first** frame, so that one is the whole picture |
| Telegram stickers | WebM (VP9) with one side of 512 px, 3 s, 30 fps, 256 KB, no sound; or its own Lottie kind, 512x512, 3 s, 60 fps, 64 KB |

## Before it leaves

- [ ] The renderer said "Checked: every file …", and `motion-check.mjs` was run on the **finished** file, too.
- [ ] Transparent files were looked at on light, dark and busy grounds, and at 200 % the soft edges have no rim
      (`look/<name>-grounds.jpg`).
- [ ] The first frame can stand alone. A loop has no jump, or it ends within 5 seconds, or it has a button.
- [ ] Size, length, weight and free zones agree with the current page of the platform.
