// EXAMPLE of an opening, 23 seconds, every shot of it real photos, nothing modelled (references/built-film.md, "The opening first"). In a film it is film/scenes/hook.js.
// Copy how it is made, not what it says: a real thing on its disc, a question, two wrong answers, the true one, two surprises, and what is coming.
// The photos were found with tools/find.py and made ready with one command each:  python3 tools/film.py photo silkworm assets/bg/worm-11.jpg   (only for a soft ground: --no-cut)
//   htamein: a cloth of 1894 from a museum · weavers: people at a loom, only as a soft ground · cotton · sheep · silkworm, golden against the light · cocoon-1: a basket of cocoons · ubein-14: a bridge
// Looked up before a word was written: age and stuff of the cloth, the length of a thread, the length of the bridge.
// film.json: "font": {…, "stretch": "condensed"}, "words": {"big": 168, "small": 70, "max": 815, "wBig": 800, "wSmall": 600}
// The words, "show" in script.json:
//   0 ဒီ အချိတ်ထဘီလေးက | / *အသက် ၁၃၀* | / ကျော်ပြီ                              This cloth is over 130 years old.
//   1 သူ့ရဲ့ ပိုးချည်တွေ | / *ဘယ်က* | / လာတယ် ထင်လဲ                             Where do you think its silk comes from?
//   2 *ဝါဂွမ်းကလား*                                                            From cotton?
//   3 *သိုးမွေးကလား*                                                           From wool?
//   4 မဟုတ်ဘူး | / ဒီ ကောင်လေးရဲ့ | / *ပါးစပ်ထဲကပါ*                              No. Out of the mouth of this little one.
//   5 *ချည်တစ်မျှင်တည်းနဲ့* | / သူ့အိမ်လေး | တစ်လုံးလုံး | / ဆောက်တယ်              With one single thread it builds its whole house.
//   6 အဲဒီ တစ်မျှင်ကို | ဆန့်လိုက်ရင် | / *ဦးပိန်တံတားလောက်* | / ရှည်တယ်           Pull it out, and it is as long as the U Bein bridge.
//   7 ပိုးကောင်လေးကနေ | / *ထဘီအထိ* | / အတူတူ | လိုက်ကြည့်ရအောင်                From the worm to the cloth, let us go along.
import { clamp, lerp, E, noise } from '../util.js';
import { full, label, ribbon, ring, digits, veil, counter, ACCENT, WHITE } from '../kit.js';
import { poster, burst } from '../looks.js';
import { W, H } from '../config.js';
const GOLD = '#ffc21a', M = Math.min(W, H);

export default S => {
  const { t0, t1, L, w } = S, ask = L(1).t0 - .3, no1 = L(2).t0 - .3, no2 = L(3).t0 - .3, yes = L(4).t0 - .25, home = L(5).t0 - .3, long = L(6).t0 - .3, all = L(7).t0 - .25, mouth = [-M * .322, M * .575];
  // 3: above the face; 5 and 6: the photo, the thread are as yellow as the big word
  for (let i = 0; i < 8; i++) S.words(i, i === 3 ? { on: 'dark', y: H * .29 } : i === 5 || i === 6 ? { on: 'dark', hi: WHITE } : { on: 'dark' });
  // the cloth moves in light wind; the dots around it light up until the question comes
  S.shot(t0, ask, poster('htamein', { behind: 'weavers', fx: .75, color: GOLD, tag: '၁၈၉၄ ခုနှစ်', tagAt: t0 + .9, y: M * .14, h: H * .6, r: M * .41, wave: 36, turn: 5, gain: .62, lit: [w(0, 1), ask], keep: null, sfx: [[t0 + .1, 'whoosh']] }));

  // into the cloth: hit is the spot of the picture before into which the camera goes
  S.shot(ask, no1, full('htamein', { photo: true, zoom: 2.5, fy: .55, push: [1, 1.22], gain: .8, via: 'zoom', grade: { vig: .6 }, ui: async ui => {
    ui.add(label('?', M * .95, { weight: 700, align: 'center', stroke: 5, color: GOLD, shadow: 0 }), { y: H * .02, t0: w(1, 1), d0: .5, from: { s: .7 }, sfx: 'ding' });
  }, hit: [0, M * .2] }));

  // a cover in the accent colour opens on the first wrong answer; the second one comes onto the same disc (held), and the true one too, while the disc changes its colour
  S.shot(no1, no2, poster('cotton', { color: WHITE, y: M * .16, h: H * .46, frame: false, no: L(2).t1 - .1, via: 'iris', gain: .55, sfx: [[L(2).t1 - .1, 'no']], tone: ACCENT, land: [0, M * .16] }));
  S.shot(no2, yes, poster('sheep', { color: WHITE, held: true, stand: 1.5, h: H * .5, frame: false, no: L(3).t1 - .1, gain: .6, shade: 0, sfx: [[L(3).t1 - .1, 'no'], [no2, 'whoosh', .4]] }));

  // the thread comes out of its mouth while it is said: a sign drawn onto the photo
  S.shot(yes, home, poster('silkworm', { color: ACCENT, held: true, h: H * .5, tilt: -.55, gain: .7, turn: 2, float: 3, lit: [yes, home], ui: async ui => {
    const R = ribbon(300, 9, '#ffe08a'), from = mouth, when = w(4, 2) - .15, soft = u => Math.min(1, u * 3); ui.add(R, { t0: when, d0: .01, from: {}, sfx: 'shine' });
    ui.each(t => {
      const P = Array.from({ length: 91 }, (_, i) => { const u = i / 90, a = u * 12.7; return [from[0] + u * M * .70 + (Math.sin(a) + .72) * M * .13 * soft(u), from[1] - u * M * .62 + (Math.cos(a) - .7) * M * .12 * soft(u) + 8 * noise(t * .8 + u * 3) * u]; });
      R.userData.set(P, 0, Math.max(.004, E.io2(clamp((t - when) / 1.5))));
    });
    ui.add(ring(M * .034, 4, WHITE), { x: from[0], y: from[1], pop: when - .1, sfx: 'none' });
  } }));

  // through the mouth into the cocoon, and out to the whole basket: a photo of 5760 pixels can be entered that far
  S.shot(home, long, full('cocoon-1', { photo: true, fx: .52, fy: .62, push: [2.7, 1.02], via: 'zoom', grade: { vig: .5 }, ui: async ui => { ui.add(veil(H * .66, .7), { order: -5 }); }, sfx: [[home, 'open', 2]], hit: mouth }));

  // one thread, laid along the bridge while the metres roll
  S.shot(long, all, full('ubein-14', { photo: true, fx: .47, push: [1, 1.05], via: 'wipeU', gain: .85, grade: { vig: .5 }, ui: async ui => {
    ui.add(veil(H * .66, .75), { order: -5 }); ui.add(veil(H * .42, .8, 't'), { order: -5 }); const R = ribbon(200, 16, GOLD), a = w(6, 1), b = w(6, 3); ui.add(R, { t0: a, d0: .01, from: {}, sfx: 'none' });
    ui.each(t => R.userData.set([[-20, -H * .5], [-12, -H * .3], [4, -H * .1], [16, H * .05], [22, H * .115]], 0, Math.max(.004, E.io2(clamp((t - a) / (b - a))))));
    const c = counter(4, M * .2, { own: n => digits(n), after: 'မီတာ' }); ui.add(c, { y: H * .33, fade: a, sfx: 'none' }); ui.each(t => c.userData.set(1200 * E.io2(clamp((t - a) / (b - a)))));
  }, sfx: [[w(6, 1), 'zoomin', 1.6], [w(6, 3), 'ding']], tone: ACCENT }));

  // what is coming: five pictures in the last sentence, the last is the first again
  burst(S, all, t1, ['worm-16', 'cocoon-1', 'scroll-reeling', 'weavers-up', 'htamein'], { gain: .85, at: { 'weavers-up': [.4, .4], 'scroll-reeling': [.5, .95] } });
};
