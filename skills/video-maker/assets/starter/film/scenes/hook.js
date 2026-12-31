// A scene in a real place ("free"): a room from Poly Haven gives light, shadows, mirror images and the background
import { clamp, lerp, smooth, E } from '../util.js';
import { pill, INK } from '../kit.js';
import { room, drink } from '../things.js';
import { HH } from '../config.js';

export default S => {
  const { t0, t1, L, w } = S, fall = L(1).t0 - .55, wet = fall + .42, ask = w(1, 1);      // the moment of a word is w(line, word), of a line L(line).t0 and .t1. Never write seconds by hand: they are wrong as soon as the voice changes
  S.words(0, { y: -HH * .45 }).words(1, { y: -HH * .45 });

  S.shot(t0, t1, {
    free: async (ui, s) => {                                                               // built once, when the shot is near; what it returns is asked for every picture
      const P = await room(), D = drink(P), size = 4.3;
      ui.add(pill('?', 110, { fill: INK, weight: 800 }), { pop: ask, x: 370, y: 560 });
      return t => {
        const u = t - wet, y = D.set(.66 + .05 * smooth(0, .15, u)), bob = Math.exp(-Math.max(0, u) * 1.3) * Math.cos(u * 7.5), swim = y - size * .40;
        D.ice.scale.setScalar(size); D.ice.rotation.set(.10 * Math.sin(t * 1.3) + (u > 0 ? .35 * bob : .5), .6 + t * .12, .12 * Math.sin(t * 1.1) + (u > 0 ? .2 * bob : .3));
        D.ice.position.y = t < fall ? 16.9 + .25 * Math.sin(t * 2) : u < 0 ? lerp(16.9, swim, E.in2((t - fall) / (wet - fall))) : swim - 1.5 * Math.sin(Math.min(u * 7.5, 40)) * Math.exp(-u * 1.5);
        D.splash(u, y); const x = clamp((t - t0) / (t1 - t0)), near = E.io2(clamp((t - wet + .3) / 1.6));
        return { ...P.look(t, { at: [0, lerp(9.5, 7, near), 0], az: lerp(98, 84, x), el: lerp(7, 15, near), d: lerp(82, 68, near), fov: 30, up: .14, lens: .45, rad: 34 }), keep: [P.box(D.g.children[4], 'ဖန်ခွက်'), P.box(D.ice, 'ရေခဲ')] };       // keep: tools/layout.py tells when a word lies on them, or when they are cut off
      };
    },
    sfx: [[t0 + .2, 'whoosh'], [wet, 'plop'], [wet + .1, 'slosh', 1.4], [ask, 'pop']],
  });
};
