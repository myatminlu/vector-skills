# Design: what makes it look made by a studio

## Contents
Structure of a film · Words · Burmese · Colour · Light and material · Camera and motion · Photos · Cover · Look at it

## Structure of a film
- **First 3 seconds**: something odd to see, or a question; no logo, no greeting. The picture moves and the words stand there from the first frame: on many phones the film starts without sound. The best openings were pictures that hide something ("one of these five nails is not a nail").
- **One thread** through the whole film: a figure, a counter, a plant that grows, a map that is walked along. It answers "how far am I?" without words. The bar of the chapters helps, it does not replace the thread.
- **One world**: one light, two or three colours, places that lead into each other (built-film.md). It weighs more than any single picture.
- **Pace**: footage: a new picture every 2 to 4 seconds; a built film: every 4 to 5, with two or three things that happen in each. A new *idea* every 20 to 40. A shot of over 7 seconds needs something that changes in it. A memorial or a calm film goes slower on purpose: release.md section 1.
- **Each line shows what it says**, at the word: a number appears when it is spoken, not when the sentence begins.
- **End**: the way once more in one breath, the first picture again, a wish that belongs to the life of the viewer (built-film.md, *The end*). Rest for a second, do not cut into the last word.

**Length**: the one that was agreed with the user (SKILL.md section 2), never a usual one. Each minute has 2 to 3 scenes and 10 to 13 lines, mostly of 3 to 4 seconds; the voice speaks in 60 to 70 % of the time, the rest is pictures and breath. Text for a minute: about 250 Burmese letters (without the signs above and below; 6.5 in a second of voice) or 100 to 120 English words. A film that gets too long loses ideas, not breath: take a whole thought out instead of speaking faster.

## Words
Spoken words come one by one, at the moment they are said: small light words, one **big** word in each line. Upright 1080 × 1920: small 62, big 104 to 150, signs at least 44, nothing under 36.
- That is for a calm ground. **On a subject that is pale, busy or everywhere: `"style": "outline"`** (film-kit.md, *Words*). A grey veil behind the words over the whole lower third, and three sizes in one line, were named as the ugliest thing of a film that lost.
- Not more than three rows at a time and two short words in a row beside the big one.
- The big word is the one that you would shout, usually a noun or a number.
- Position: the lower third over the buttons of the app (default). Move a line (`y`) when the subject is there, never both.
- One family of fonts, two weights. A second family only for a brand's name.
- Signs (pills, arrows) name things. If a sign repeats the spoken words, leave it out.

## Burmese
- Let the browser shape it: canvas or HTML in Chrome. Pillow without raqm, ffmpeg's drawtext, many 3D text tools break the letters apart (check: ကြွ, မြန်မာ, သင်္ဘော, ဩဇာ).
- Measure ink, not the height of the font: signs above and below take a quarter to a half of the size.
- Digits: ၁ ၂ ၃ in the text, and their reading in the voice. Mixed "3 ရက်" looks foreign.
- Narrow letters make the big word larger in an upright film: `"font": {…, "stretch": "condensed"}` with `"words": {"big": 168, "small": 70, "wBig": 800, "wSmall": 600, "max": 838}` in film.json (fonts with a width axis: Noto Sans, Noto Sans Myanmar).
- Break rows between words, never inside a syllable; no hyphens. ။ and ၊ are not needed in big type.
- Free fonts (SIL Open Font License): Noto Sans Myanmar, Noto Serif Myanmar, Padauk. Some pretty ones are free for private use only. ZawGyi fonts are the wrong encoding: text looks right in one program and broken in all others.
- Spoken style, not written style: တယ်/ပါတယ်, not သည်/၏.

## Colour
One accent for what matters, one second colour for the opposite, ink, paper. In `film.json`, not in the scenes. Backgrounds of nature: take the accent from its opposite (green plants → warm red or violet). Red only for wrong, green only for right, in the same film always the same. Contrast of words at least 3, small signs 4.5. The subject stands on a ground of another hue, clearly darker or lighter than itself: red gums, red room and red words around a tooth were "one red soup"; one of the two has to give way.

## Light and material
Flat grey light is what makes 3D look cheap.
- Light the scene with a real place (`rooms` in film.json, Poly Haven, CC0). Choose one with one bright side (window, low sun), not a room that is lit from everywhere.
- What shines needs soft boxes to mirror, not a room: `Place.make('studio', { bg: 0 })` (built-film.md, *Building it*).
- Every object: slightly round edges, roughness between .15 and .7, a colour that is not pure. A little variation (noise in colour and roughness) beats any amount of detail.
- Depth of field: a little (`lens` about distance / 150), focus on the subject. Shadow under everything that stands, also on the ground of a photo (`stand`, `catcher`).
- Real places beat built ones: a landscape from a sky photo with ground in it, a room, a table. People and grass made of simple shapes look like toys and make the whole film cheap; show a hand, an object, a photo that you may use, or a small figure far away. The one main thing of the film is worth hours: built-film.md.
- Glass and water: `glass()`; a soft shade under it, since it throws none itself.
- Real things in real size (1 unit = 1 cm or 1 mm for the whole scene): then shadows and depth are right by themselves.

## Camera and motion
- One slow move in each shot (5 to 10 % closer, or 10 to 20 degrees around). It ends as slowly as it began: `E.io2`.
- **Signs come one after the other**, .05 to .15 seconds apart, never all at once; two or three of them for each shot, each at its word. A number rolls (`counter`), a line draws itself, a ring closes around the place: a sign that only appears is half a sign.
- **Distance changes from shot to shot**: whole, close, very close, from above, beside a hand for the size. The thing in the middle and equally large three times in a row is the commonest sign of a film made by a program.
- Things come fast and settle softly (`E.out4`, `E.back` for something light), leave faster than they came.
- **Changes of shot.** Footage: hard cuts on the word; an effect at each cut looks like a template. Built film: most changes move and say how the pictures belong together; the best are made by the picture itself (the camera flies in, the thing opens, something wipes the picture away), the others by the lamp (`zoom`, `whip`, `iris` …). Tables: built-film.md, *Changes that tell*, and film-kit.md, *Shots*. Not the same move again and again (seven zooms of eight changes: "a habit"), and never one that contradicts what is said.
- **The last second moves too.** A picture that has come to rest before the end looks as if the film had been forgotten there.
- Something always lives: a drift of the camera (built in), leaves, dust, water. But only one thing at a time asks for attention.
- Motion blur and soft shadows come from 24 pictures for each frame: `render` does it; `draft` is hard-edged, that is normal.

## Photos
`film.py photo NAME FILE` cuts the subject out, cleans the edge, makes the soft copy behind it; `film/looks.js` puts them on the screen (built-film.md, *Who plays the main thing*). One kind of grading for all of them, a soft shadow, layers at different depths. A photo at least as large as it is shown. No stretched, watermarked or generated pictures of real people.

## Cover
Judge it at 150 pixels wide: the title can be read there when its letters are 110 pixels high or more in 1080 (a rule of thumb, look yourself). Air between title and subject, nothing touches. One subject, title of two to four words, a colour that no neighbour has. Title and subject inside the middle 3:4.

## Look at it
Before you draw the film: `draft`, then every sheet, with these questions: What do I see first? Is it what is being said? Does anything touch? Would I stop scrolling? Which shot is the weakest? Make that one new.
