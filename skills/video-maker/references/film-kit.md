# Film kit: how to write scenes

Read the `example/` folder of a new film first: `hook.js` (a real place), `why.js` (signs that follow things), `end.js` (flat board), `cover.js` and `things.js`. They are short and show every pattern below at work (in a film they would lie in `film/scenes/` and `film/things.js`). This file is the list to look things up in.

## Contents
Files · A scene · Shots · Words · Somebody with a face · Stage: how things come and go · Shapes and signs · A real place · Outdoors · Real things · Light, rays, dark space · Materials · Flat board · Photos and footage (where to find it) · Numbers over time · The look of the picture · Rules · When something is wrong

## Files
```
film.json              size, name, title, fonts, colours, chapters, rooms, grounds, models
script/brief.json      for whom, which look, made of what (brief.md)
script/script.json     what is said and shown        script/facts.md   sources        script/page.md   text for the page ({{chapters}}, {{credits}})
film/scenes/<id>.js    one file for each scene, the same id as in script.json; cover.js is the cover
film/things.js         things that several scenes show (never import one scene from another: a change would not be noticed)
sound/plan.json        moods                          assets/           photos, fonts, voice, credits.json
film/{film,main,engine,stage,kit,looks,cast,real,set,light,model,gate,util,clock,config}.js     the machine. Change it only when every scene should change: all are drawn again then
```
A scene without a file is an empty picture with its words, so the film can be watched from the first minute (`film.py draft`).

## A scene
```js
import { clamp, lerp, E } from '../util.js';
import { pill, INK } from '../kit.js';
import { room } from '../things.js';
import { HH } from '../config.js';
export default S => {
  const { t0, t1, L, w } = S, cut = L(1).t0 - .3;          // w(line, word) = second in which this word is spoken; word counts the parts between the | of "show"
  S.words(0, { y: -HH * .45 }).words(1, null);              // options for the spoken words of a line; null = do not show them
  S.shot(t0, cut, { via: 'zoom', free: async (ui, s) => { /* build once */ return t => ({ /* for each picture */ }); }, sfx: [[w(0, 2), 'pop']] });
  S.shot(cut, t1, { board: async (B, ui, s) => { /* … */ return t => ({ cam: { push: 1.05 } }); } });
};
```
Shots follow each other without a hole, from `t0` to `t1`. All seconds are seconds of the film.

`S`: `t0 t1`, `L(i)` line `{t0, t1, src, words}`, `w(i, j)` (negative j counts from the end), `words(i, options)`, `split(i, row)` shows a line in two halves, `nobar(a, b)` hides the chapter bar (its colour follows the words by itself: `on: 'dark'` makes it white), `shot(a, b, options)`.

## Shots
`via` = how the shot comes. **Which one depends on the kind of film.** In a film of footage: `cut`, hard, on the word. In a built film most changes *move*, because the move tells how the next picture belongs to this one (209 of 223 changes in the three films that people liked), and the best ones are made by the picture itself (built-film.md, *Changes that tell*):

| What comes next | `via` | |
|---|---|---|
| goes **into** what one sees, and both can stand in one place | no change at all: `P.fly` in one shot | below, *A real place*; `views: 3` in the options of the shot tells `draft` that it holds three pictures |
| goes **into** what one sees, into another place: inside, the cause | `zoom` | `hit: [x, y]` = the spot in the picture before into which the camera goes (the mouth, the door, the crack); the next picture is what is behind it |
| the whole again, the place around it | `pull` | `land: [x, y]` = the spot in the new picture out of which it comes |
| the word itself hits ("No."), or the same shape at the same place | `cut` | |
| the next of its kind, the next step | `whipL whipR whipU whipD` | the same direction for the same order of things |
| another thing in the same role: wrong answer, right answer, five kinds | `poster(…, { held: true })` | the disc stays, only the subject changes, and the colour of the disc if you give another |
| a new chapter, a question that opens | `iris` (a disc grows out of `hit` and opens again at `land`), `wipeL wipeR wipeU wipeD` (an edge runs through) | in the accent colour, or `tone: '#…'`, not the colour of the big word; once or twice a minute |
| another time or place, the name at the end | `dip` | through black |
| a shock, a photo being taken | `flash`, `spin` | once in a film |

Never more than half of the changes of one kind (`draft` tells). Spoken words and the bar stand still and sharp while the picture under them changes. `film.py look c cut` shows the pictures around every change; `film.py draft` counts them. `free` (3D) or `board` (flat). `sfx: [[second, name, length], …]` (names: sound.md). A function that `free`/`board` returns gets the second `t` and must give the same picture for the same `t`, whatever was drawn before: frames are drawn in pieces, in any order. So no counters, no `Math.random()`, no `+=`; use `t`, `hash(i)`, `rng(seed)`.

`free` returns `{ ...P.look(…), keep: […] }`. `board` returns `{ cam: {x, y, push, rx, ry, r}, clear: 0xrrggbb, keep: […] }`.
`keep`: what must stay free of words and whole in the picture: `P.box(object, 'name')`, or `[x, y, radius, 'name']`, on a board too in the units of the signs and words (`ui`), not in those of the board. **Without it `film.py layout` is blind for the most frequent mistake.**

## Words
**Free for words** in 1080 × 1920: x −480 … 480, y −662 … 797, and under the middle only up to x 430: there stands the column of buttons (like, comment, share). The apps lay their own things over the rest. The block stands with its middle at `y` (usual: −430; three rows move up by themselves so that the last one stays above −540). **Paid as an advertisement on Instagram or Facebook** more is covered: Meta wants 14 % at the top, 35 % at the bottom and 6 % at the sides without words or logos. `"advert": true` in film.json moves the words up and lets `layout` measure with that.

Options of `S.words(i, …)`: `x y` middle of the block, `align`, `small` 62, `big` 126, `max` width, `gap`, `on: 'dark'` (white words, the big one in a light kind of the accent, for a dark ground; `"bright"` in the colours of film.json sets it), `color`, `hi` (colour of the big word), `stay` seconds after the line, `out` second when they leave, `from` second from which the whole line stands there, `by: 'row'` each row comes whole with its first word (usual on footage: the whole row stands there from the start), `dark` strength of the soft shade behind, `ground` (.6 to .8, best for the whole film) for white words on a pale subject: the picture goes softly dark from above the first row down to the edge, over its whole width. `style: 'outline'` (best for the whole film: `"words": {"style": "outline", "on": "dark"}`): nearly one size (80 and 96), heavy, white with a dark line around each letter, nothing behind it; a row that is too wide becomes two: **take it whenever the subject is pale, busy or fills the picture**; the thin words with a soft shade are for calm grounds. In a wide film (16:9) with footage they stand low on the left, one edge for all lines; `x` or `align` in one line, or in film.json for all, changes that. For the whole film: `"words": {…}` in film.json.

## Somebody with a face (cast.js)
Who it is and what it does: built-film.md, *Somebody to watch*.
```js
import { face, jelly, hop, bubble } from '../cast.js';
const body = mesh(new THREE.SphereGeometry(1, 64, 48), mat({ color: '#7cc6b5', roughness: .4, clearcoat: .3 })), f = face({ size: 1.25, bend: .8, color: '#7cc6b5' });   // bend = radius of the body / size: the face lies on it
f.g.position.z = 1; body.add(f.g); const hit = w(1, 0);                                                          // on the surface; the face looks along +z, the camera at az 90 sees it from the front
ui.add(bubble('It wasn\'t me!', 56, { to: [60, -230] }), { pop: hit + .5, x: -40, y: 560 });                       // to: where its mouth is, seen from the middle of the bubble
return t => { f.at(t, { mood: [[t0, 'smug'], [hit, 'shock']], look: [[t0, .8, 0], [hit, 0, 0]], talk: [[hit + .5, hit + 1.5]] });
  body.scale.set(...jelly(t, [hit, hit + .6])); body.position.y = hop(t, hit + .16, hit + .6) * .7; return { ...P.look(t, { az: 90, d: 7 }), keep: [P.box(f.g, 'its face')] }; };
```
Moods: `calm happy smug shock angry sad pain think sleep`; they turn in a quarter of a second, with a blink. `look`: x and y from -1 to 1, the eyes jump there; let them go to what is spoken about. `face` also: `eye` and `gap` (larger, wider = younger), `iris`, `brows: false`, `mouth: false`, `more: { lid: .2 }` in `at` adds to a mood. Many of one kind: a face for the three or four in front, the others are only bodies. Arms and legs: `tube` from model.js, thin, with a dark line of colour; a prop (helmet, brush, bag) tells more than an arm. A body with ribs or dents cuts into the open mouth: `lift: .04`, and look at it once at full size.

## Stage: how things come and go
`ui.add(object, options)`; the same for `B.add`.
- Come: one of `pop rise sink fade left right up down stamp grow: second`, or by hand `t0, d0, from: {x, y, s, r, a}, ease`.
- Go: `t1, d1, to: {…}`.
- Place: `x y z s r a`, `order` (what lies on top), `float: 6` (hangs in the air), `spin`.
- `mv: t => ({x, y, s, r, a})` is added to the place. A sign that follows a thing: `mv: () => P.on([0, 12, 0])`.
- Every way to come has its small sound; `sfx: 'plop'` takes another one, `sfx: 'none'` keeps it silent.
- `ui.each(t => …)` for everything else.

What `add` gives back is a group around your object: keep the object itself in a variable when you want to change its material or scale later.

`ui` lies over the picture (units = pixels of the finished film, 0,0 the middle, y up; `HW HH` are half the width and height).

## Shapes and signs (kit.js)
`label(text, px, {weight, color, align, shadow, halo})` · `pill(text, px, {fill, ink, c, weight})` · `disc(r, colour, {a})` · `ring(r, width, colour, {from, arc})` · `box(w, h, colour, {a})` · `frameBox` · `line(x0, y0, x1, y1, width, colour)` with `.userData.draw(0..1)` · `arrow(length, width)` · `swoop(width, colour)` with `.userData.set(bow(a, b, c), 0..1)`: an arrow that draws itself · `ribbon` · `cross` · `star` · `spark` · `dots` · `sunIcon` · `crescent` · `barcode` · `formula('H2O', px)` · `veil(height, strength, 'b')` · `digits(14)` → ၁၄ · `counter(4, 200, { own: digits, after: 'm' })` with `.userData.set(value)`: a number whose digits roll (in `ui.each`).
Colours from film.json: `ACCENT SECOND INK WHITE PAPER GOOD BAD WARN`.
A text that lies on another on purpose: `object.userData.ok = true`. Only for a number on its own disc and the like: it makes `layout` silent, not the viewer blind. A fact in a small sign on the subject wants a place beside it, or a shot of its own (`layout` lists what was silenced).

## A real place (set.js)
```js
const P = await Place.make('brown_photostudio_02', { soft: 5, bg: 1.1 });    // a name from "rooms" in film.json
P.add(mesh(geometry, mat({ color, roughness }), { at: [x, y, z] }));
return t => P.look(t, { at: [0, 5, 0], az: 90, el: 12, d: 70, fov: 30, lens: .4, up: .06, rad: 40 });
```
`make`: the name `'studio'` instead of a room: painted soft boxes for things that shine, with `bg: 0`; `{ walls: [low, high], floor, lamps: [{ at: [x, y, z], size: [w, h], color, power }] }` paints your own, seen from a camera at `az` 90, the first lamp also throws the shadow. `sun` and `sky` strength of the lamps, `soft` size of the sun in degrees (5 = soft), `bg` brightness of the picture behind, `sat`, `tint`, `fill`, `dir` and `col` of the sun, `fog`.
`look`: camera around `at`: `az` angle (turn it until the bright side is beside, not behind you), `el` height (below 0 looks up; not under the ground), `d` distance, `lens` depth of field, in units of the scene: about `d / 150` (d 70 → .45, d 7 → .04); more turns grass, hair and everything close to the camera into streaks, `focus`, `side`/`up` move the thing in the picture (in parts of it), `rad` radius of the shadows (as small as the scene allows), `shake`.
`P.fly(t, [[t0, { az: 40, d: 12 }], [w(1, 2), { d: 1.4, at: [0, .6, 0], lens: .01 }], …])`: one shot, several views, the camera travels through them without a cut; what a view leaves out stays as in the one before, the same view twice = it waits there. Between two views 1 to 2 seconds. `lens` goes down with `d` (d / 150).
`P.on(point)` → place in the picture. `P.box(object, name)` → for keep. `ground('wood_table_001', {size, rep})` a scanned surface (from "grounds").

## Photos that move (looks.js)
`python3 tools/film.py photo NAME FILE [--only 1,2] [--crop x0,y0,x1,y1] [--without x,y,x,y,x,y] [--no-cut]` (`--without`: takes a stand or a hand off the subject), then `poster living burst steps title lens versus many hang pointer through`, and for the end `recap card credits`, from `../looks.js`: one line for a shot, table in built-film.md, whole examples `example/opening.js` and `example/outro.js`. A dark veil under the words is in them (`shade`). Words on a bright, busy photo: `on: 'dark'`; when the photo has the colour of the big word, `hi: WHITE`.

## Outdoors
A sky photo that has ground in it gives a real landscape for nothing: names from polyhaven.com/hdris (CC0), into "rooms". Good ones: `golden_gate_hills` (hills, path), `meadow_2` (grass, trees), `noon_grass`, `alps_field`, `sunflowers`, `spiaggia_di_mondello` (beach), `lilienstein` (evening).
```js
const P = await Place.make('meadow_2', { soft: 1.5, stand: 1.6 });          // stand: the photo was taken 1.6 m above the ground. 1 unit = 1 m here, for small things in cm: stand: 160
P.add(thing, catcher(5, .6));                                                // thing stands on y = 0; catcher: an invisible floor that takes its shadow
return t => ({ ...P.look(t, { at: [0, .5, 0], az: P.sunAz + 140, el: 4, d: 7, fov: 40, lens: .04, up: .06 }), keep: [P.box(thing, 'name')] });
```
`P.sunAz` = the side of the sun: `+ 180` looks at it from behind the camera's subject (evening light, silhouettes), `+ 40` has the light from beside the camera, `+ 140` a bright edge. Turn `az` until the background is calm behind the words. The photo is soft close to the camera: fine behind words, not as a subject. Landscapes and people built from code (grass of cones, figures of capsules) look like toys: take a photo, a hand, an object, or a small dark figure far away.
`*_puresky` names have no ground: only for looking up.

## Paper, print, pen, plan, paint, giant letters, numbers
`film/styles.js` and `film.py treat`: styles.md has the twelve styles with their pictures, recipes and every function.

## Real things (real.js)
The look for people who decide about money, a profession or something grave (brief.md, *The look*): scanned things on a real desk in the light of a few lamps, a photograph or a clip behind, a few words at one side. `example/real_things.js` is one whole scene of 14 seconds; read it first. One unit is one centimetre and a scan has its true size, so two things beside each other are right by themselves.

1. **Get the thing:** `python3 tools/find.py "pocket watch" --thing` (Poly Haven, CC0, about 500 things), `--take 1`, a desk into `"grounds"` (`wood_table_001`, `smoked_walnut_veneer`), `film.py setup`. Is it not there: a real photograph cut out (`film.py photo`), a clip, or another thing that says the same. No plain cylinder in its place.
2. **Write the scene.** A shot hangs on the words with which the *next* one begins, not on a second:
```js
import { play, lamps, desk, scan, centred, behind, type, shade } from '../real.js';
export default S => {
  S.lines.forEach((_, i) => S.words(i, null));                       // the words come with type(), at the side
  const { $, shot, reel } = play(S);                                 // $('one year') = the second in which this is said
  shot('and then the bill', s => lamps(s, { key: 8, front: 2 }), {}, async K => {
    await desk(K.P, 'wood_table_001'); K.keep(K.add(centred(await scan('pocket_watch')), 2, 0, 0), 'the watch');
    type(K.ui, [['It took', $('It took')], ['one year', $('one year'), 'big']]);
    return K.view({ d: 30, at: [-3, 3, 0] }, { d: 24, az: 84 });      // from here to there while the shot lasts; or a list [[second, view], …]
  });
  reel(null, 'market', { from: 2 }, K => { shade(K.ui); type(K.ui, [['Nobody', $('Nobody'), 'big']]); });      // a clip over the whole picture; null = to the end of the scene
};
```
- **K** in a shot: `P` the place, `ui` the signs, `a b d` begin, end, length, `add(thing, x, y, z, turn)`, `keep(thing, name)`, `run(t => …)` for every picture, `sfx(second, name)`, `view(…)`.
- **Things:** `scan(name, { nodes: ['king'], look })` some of its parts, in another finish: `IVORY LACQUER GOLDEN STEEL`; `out.userData.parts` has them by name. `grounded`, `centred` stand it on the desk. `coin(colour)`, `pile(n)` with `userData.show(k)`: no real money on it. `struck((x, S) => …)` presses any drawing into metal (a seal, a medal), `coin(colour, { maps: struck(…) })`.
- **Light:** `lamps(s, { key, front, edge, top, side, sun, env, fill, bg })`. `key` is the warm lamp at the upper left, `edge` the thin light in the accent colour from behind. An office by day: more `key` and `front`. `side: 0` where the words stand: a shining desk shows that lamp as a stripe. The lamp may wander: `K.P.rig.dir`.
- **Behind:** `behind(P, photo)` and `footage(K, clip)` bring a photograph or a clip into the light of the desk, `far(P)` the lights of a street.
- **Signs:** `type(ui, rows)` small words and one strong one, `shade(ui)` darkens that side over a clip, `mark(ui, P, point, name, second)` a fine line to a thing, `climb` a line like a price, `tally` a number that runs, `ruler` days or years.

What keeps it from looking cheap: one thing in each shot and one idea; one warm lamp, not five; two finishes in a film, not four; the camera moves slowly and never stands; three to six words on the screen; the dark part of the picture is wanted (`film.py look` on a phone: the thing must still be seen). `front` a little higher when it is lost.

## Light, rays, dark space (light.js)
For what cannot be photographed (light, molecules, signals, stars): `const P = await space('#07142e')`, in the shot `P.drift(t)` · `spot(colour, size, { a, add, gain })` a ball of light; `add: false` before a bright sky · `const ray = P.add(beam(colour, width))`, `ray.set([x, y, z], [x, y], 0..1)` for a camera at `az` near 90 · `const s = sparks(P, colour, { n, far })`, `s.at([x, y, z], t - start)`. Words there: `on: 'dark'`. `grade: { bloom: .45 }` lets them shine. Solid things in it are lit by the painted studio (`room: 'name'` takes a photographed one); keep them light in colour.

## Materials
`mat({ color, roughness, metalness, clearcoat, map, normalMap, spec, env, thru: [r, g, b], glsl: { frag, color, rough, normal, emit } })` = MeshPhysicalMaterial with the light of the place and soft shadows. `spec: 0` on tables and floors and on everything glossy. `thru` = light that shines through (leaves, skin). Colours that turn with the angle (pearl, shell, soap, oil, beetle): `iridescence: .5, iridescenceIOR: 1.4, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 420` with `clearcoat: 1`, in the light of `'studio'` (`iridescenceThicknessRange` is the old name). A `crowd` that stands before a lamp throws hard specks of light onto what is behind it: `{ cast: false }`. `glass({ tint, clear, edge })`. `glow(r, g, b)` shines by itself.
Things made by code look real through round edges (`RoundedBoxGeometry`, `LatheGeometry`, bevels), real sizes and small irregularities. Stems, leaves, crowds and a surface that is not plastic: `model.js` (`tube leaf crowd skin`), built-film.md. Models: only with a licence that allows it, as `.glb` in assets, loaded with GLTFLoader from `three/addons/`.

## Flat board
`B.add(object, { z })`: at z = 0 one unit is one pixel; farther back (`z: -900`) it moves less: depth. `await B.back('photo', { z: -1500 })` puts `my-film/assets/bg/photo.jpg` behind everything. `await lit(B, 'room')` and `solid(object, k)` put real 3D things among the photos.

## Photos and footage
`await cut('name', height)`: a cut-out `my-film/assets/photo/name.webp` with a soft shadow. `await plate('name', height, { w, fx, fy, zoom, gain, blur })`: a full photo `my-film/assets/bg/name.jpg` (`blur: .03, gain: .35`: dark and out of focus, a ground for a drawing or a number); `onPhoto(plate)(u, v)` finds a spot on it.
Footage: `python3 tools/film.py clip talk footage/talk.mov --from 12 --to 40`, then `B.add(await clip(s, 'talk', { h: H, start: t0, from: 0, speed: 1, sound: 1 }))`. HDR from phones is made ordinary by itself.

### Footage
The best way for a short film about something that a camera can show; for the way of one thing from its first stage to its last: built-film.md, with clips where they show more. It was measured: two films about the same thing, one with clips over the whole screen and hard cuts, the other with photos in boxes, drawings and whips in between. The judge, who did not know which was which, clearly took the first: "looks like a normal Reel, the other like slides".

**So it looks filmed**
- Two thirds of the seconds and more are *moving* pictures over the **whole** screen. A photo stands 3 seconds at most, a drawn part 4 seconds at most and only for what no camera shows.
- The first picture moves, and the question is on the screen from the first frame, not after a second.
- **Every clip once.** One barista five times, a green cup seven times, the same pan started three times for "one, two, three cups": three judges called it cheap, and one took it for a stuck video. Not enough clips? Search on, or make another style lead. `draft` counts them.
- **Is there a free place for the words?** They lay on cups, hands and a notebook in nearly every shot of that film. Choose clips with a calm half, or `fx`/`fy`/`zoom` that make one.
- **Hard cuts on the word**, a new picture every 1.5 to 4 seconds. `zoom` or a whip once or twice in the film, where the place really changes (into the dough, out again). A pretty transition at each cut looks like a template.
- One warm or cool treatment for all clips (`grade`); food, skin, plants rather bright and warm, never grey.
- Nothing small on a dark ground: no box, no card, no window with a caption under it, no blurred copy of the clip above and below. `film.py layout` tells of empty bands.

**How**
1. For each line of the text one search with one or two plain English words (Mixkit wants all of them to fit, three find almost nothing): `python3 tools/find.py "dough kneading"`, look at the sheet `build/find/….jpg`, take with `--take 3 --as dough`. It takes the largest free size, leaves out what is for personal use only and writes the licence into `my-film/assets/credits.json`. Search wide: twice as many clips as you need, several for each moment; a poor clip is worth another search ("flour hands", "baker", "bakery", "oven bread") more than a drawing. Microscope pictures, old photographs, animals: `--photo`. Volcanoes, weather, space: `--from nasa`. The streets, shops and people of one country: `"category:Markets in Thailand" --photo --from commons`. One search after the other: the places let only a few pass at a time, Openverse only a few in a day without an account, so search for photos last and with good words. Still too little? Coverr and Pexels have whole series of kitchens, trades and nature, but want a person who downloads: ask the user for it, with the address and the words, or make do.
2. Look at each clip (`tools/sheets.py footage/dough-3.mp4 build/look/dough --every 1`) and take only the best 2 to 5 seconds: `film.py clip dough footage/dough-3.mp4 --from 4 --to 9`. A clip with 24 or 25 pictures a second stutters a little where the camera glides: `--slow` takes each picture once: such a clip then glides, but runs a quarter faster; one with 50 or 60 pictures a second becomes true slow motion. Is it the right thing at the right stage (no brioche after a rye dough, no finished loaves where the dough goes in)? Not a brand, not a face in close-up, not another shop's sign, no money, plugs or writing of another country in a film about this one, no pattern on a cup or a cloth that means something elsewhere (enlarge it), and the thing that the film is about looks the same in every clip: a green cup stays a green cup; no loud colour (a pink sleeve) that takes the eye? Three questions more for a film with people: do they *do* what is said at that moment ("take your time" over men at work is wrong), would the viewer want to be there (nervous guests: bright, calm water, no face lost in bubbles), and can one person or one place carry the whole film? Clips from one source look like one film.
3. One line for each shot; the text of the films sets the cuts:
```js
import { full, pill } from '../kit.js';
export default S => {
  const { t0, t1, L, w } = S, warm = { expo: 1.08, sat: 1.08, gain: [1.04, 1, .95] }, a = w(0, 2) - .1, b = L(1).t0 - .1;
  S.shot(t0, a, full('flour', { fx: .4, grade: warm }));
  S.shot(a, b, full('knead', { fx: .6, from: 1.2, grade: warm, keep: [40, 250, 260, 'hands'] }));
  S.shot(b, t1, full('yeast-10', { photo: true, zoom: 1.3, grade: warm, ui: (ui, s) => ui.add(pill('real yeast, under a microscope', 40, { fill: '#2a1c14' }), { y: 700, rise: s.ta + .2 }) }));
};
```
   `fx` 0 … 1 (left to right) and `fy` 0 … 1 (**bottom** to top) say which part of a wide clip stays in the upright picture: keep the action there; `to: { fx: .8 }` follows something that moves out of it. `full` tells when a clip is shorter than its shot and when a photo stands too long.
4. **Size:** 1080 rows or more. Where only 720 rows are free: take it for a short shot with much movement, or another clip.
5. The words lie on the clip, in its lower third, never beside it on a black ground; in a wide film low on the left, all at one edge. The subject belongs into the free part: choose `fx` and `zoom` so that no word lies on a body or a face for longer than a moment, and write it into `keep`. Over `full` they are white, heavier, with a stronger shade by themselves (with `style: 'outline'`: the dark line instead of the shade), and the first line of the film stands there from the first picture on (`S.words(0, { from: undefined })` takes that away). On a very bright place `layout` says so: another `fy`, `gain: .8`, or the words higher (`y`).
6. Drawn parts between the clips: in their colours (take three or four out of the clips, with a hint of grey; skin and organs in the colours of skin, never pure blue and pink, which looks like a schoolbook) and with as much depth as they have: solids with light on them (3D), or a photo of the same place behind the drawing, `plate(name, H * 1.06, { w: W * 1.06, blur: .03, gain: .35 })`. Flat circles on black look like another, cheaper film. A sign says what is drawn or enlarged when it can be mistaken.
7. The end: in a feed the last shot may cut hard back to the first. On a website or in a room the last shot stands for a second after the last word, the music comes to rest, the picture goes softly dark or stays.
8. The cover is twice as large as the film: a photo of 2000 rows or more, a picture out of a clip is soft there. The same clip twice in one film is seen: another clip, or at least another part and size of it.
8. A film without any 3D place needs no room: `"rooms": []` in film.json, as every new film begins. Own shaders (the inside of dough, smoke) take up to 20 seconds of drawing for one second of film.

Pictures go through `load(url)`, so that they are ready before the frame is drawn.

## Numbers over time (util.js)
`clamp(x)` 0..1, `lerp(a, b, u)`, `smooth(a, b, t)`, `map`, `ease(E.out4, a, b, t)`, `E.in2 out3 out4 out5 io2 io3 back expo`, `curve([[t, value], …])` a smooth path, `noise(t)`, `drift(t, seed)` a hand that holds the camera, `hash(i)`, `rng(seed)`. The usual line: `const u = clamp((t - start) / length)`.

## The look of the picture
A shot may return `grade: { expo, con, sat, bloom, vig, grain, lift: [r, g, b], gain: [r, g, b] }`. Small steps: `expo` 1.05, `sat` 1.08.

## Rules
1. No seconds by hand. 2. The same picture for the same `t`, whichever picture is drawn first: what a shot takes over from the one before it, it reads from the options of that shot (`s.prev`), never from something that its board has set while it was drawn. 3. `keep` in every shot with a subject. 4. Shared things in `things.js`. 5. No text in photos or textures: words belong into `ui`, where they are measured. 6. After each scene: `film.py look NAME <id>`, then `film.py layout`. 7. Not three times the same framing in a row (`layout` tells): whole, very close, from above, beside its size.

## When something is wrong
- *The page does not come / the film does not load*: the message has file and line. A name that is not imported is the usual reason.
- *Black or empty picture*: camera inside a thing, `d` too small, `order`, or a thing with `t0` later than the shot.
- *Grey, dull 3D*: turn `az` by 90°, another room, `sun: 1.5`, `fill: .2`.
- *White dots or a hard spot that jumps*: `spec: 0`.
- *A thing hangs in the air before a photo*: `stand` and `catcher`, see Outdoors.
- *Streaks near the camera*: `lens` too large.
- *A sign shakes*: it follows a moving camera; give the camera `shake: 0`, or the sign a fixed place.
- *Slow*: `film.py doctor`; fewer different materials; pictures not larger than they are shown.
