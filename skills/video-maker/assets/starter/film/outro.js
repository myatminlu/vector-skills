// EXAMPLE of an end, 20 seconds, to the opening in opening.js (references/built-film.md, "The end"). In a film it is film/scenes/end.js.
// Copy how it is made, not what it says: the whole way once more in one breath, the first picture again but now one knows more, a wish that belongs to the life of the viewer, the name. No new fact any more.
// The photos are those of the film itself. htamein: the cloth from the first second, silkworm: the little one that made it
// The words, "show" in script.json; "after": 5.5 for the name at the end:
//   0 ပိုးကောင်လေးကနေ | / *ထဘီလေး* | / ဖြစ်တဲ့အထိ                              From the little worm to the cloth.
//   1 အသက် ၁၃၀ ရှိပေမဲ့ | / *အခုထိ* | / တောက်ပနေတုန်းပဲ                          130 years old, and it still shines.
//   2 ပိုးထည်လေး ကိုင်မိရင် | / *ဒီ ကောင်လေးကို* | / သတိရပေးပါနော်                  When you touch silk again, remember this little one.
import { full, ACCENT } from '../kit.js';
import { poster, recap, title, credits } from '../looks.js';
import { W, H } from '../config.js';
const GOLD = '#ffc21a', LEAF = '#0f6a4c', M = Math.min(W, H);

export default S => {
  const { t0, t1, L } = S, back = L(1).t0 - .3, wish = L(2).t0 - .3, name = L(2).t1 + .7;
  for (let i = 0; i < 3; i++) S.words(i, { on: 'dark' });

  // every stage of the film for a moment in one frame, its name rolls above it
  recap(S, t0, back, [['worm-16', 'ပိုးကောင်'], ['cocoon-1', 'ပိုးအိမ်'], ['scroll-reeling', 'ချည်'], ['weavers-up', 'ရက်ကန်း'], ['htamein', 'ထဘီ', { zoom: 1.6 }]], { behind: 'weavers', color: GOLD });

  // the picture of the first second again; this time all the dots around it are lit
  S.shot(back, wish, poster('htamein', { behind: 'weavers', fx: .75, color: ACCENT, y: M * .20, h: H * .5, r: M * .41, wave: 36, turn: 5, lit: [back - 1, back + .6], keep: null, via: 'iris', land: [0, M * .2] }));

  // on the same disc: who it was. held: only the subject changes, and the disc its colour (green like the leaves it eats). The big word is yellow, so no disc behind words is yellow
  S.shot(wish, name, poster('silkworm', { color: LEAF, held: true, h: H * .5, tilt: -.55, gain: .7, float: 3, lit: [wish - 1, wish], sfx: [[wish, 'whoosh', .4]] }));

  // the name, long enough to be read, and who took the photos
  S.shot(name, t1, full('htamein_b', { photo: true, name: true, zoom: 1.15, push: [1.02, 1.1], gain: .55, via: 'dip', ui: async ui => {
    title(ui, name + .3, 'ပိုးချည်', 'ပိုးကောင်လေး တစ်ကောင်ရဲ့ လက်ဆောင်'); credits(ui, name + 2.2, ['Photos: names of the people, as their licences want it (CC BY 4.0)', 'and of the museums and archives (public domain)'], { y: -H * .24 });
  } }));
};
