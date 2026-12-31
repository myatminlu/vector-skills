// The cover: one picture that is understood in half a second, small on a phone. Title and subject stay in the middle 3:4 (y from -720 to 720 of 1080 x 1920), because the lists of the apps cut the rest off
import { label, INK } from '../kit.js';
import { room, drink } from '../things.js';
export default S => S.shot(S.t0, S.t1, { free: async ui => {
  const P = await room(), D = drink(P), T = (text, px, y, color) => ui.add(label(text, px, { weight: 800, color, align: 'center', shadow: .95, halo: '255,255,255' }), { y });
  T('ရေခဲ', 190, 500, '#0a3a63'); T('ဘာကြောင့် ပေါ်နေလဲ', 100, 262, INK);                     // letters of Burmese go a quarter of their size below the line: leave room between two rows
  return t => { const y = D.set(.70); D.ice.scale.setScalar(4.6); D.ice.rotation.set(.15, .6, .16); D.ice.position.y = y - 1.7; return { ...P.look(t, { at: [0, 7, 0], az: 86, el: 13, d: 66, fov: 30, up: -.15, lens: .4, rad: 34 }), keep: [P.box(D.g.children[4], 'ဖန်ခွက်')] }; };
} });
