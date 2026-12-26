import { clamp, lerp, smooth, E } from '../util.js';
import { pill, ACCENT, SECOND, WHITE, INK } from '../kit.js';
import { mat, mesh } from '../set.js';
import { room, block } from '../things.js';
import { HH } from '../config.js';
import * as THREE from 'three';

export default S => {
  const { t0, t1, L, w } = S, come = w(0, 1) - .3, grow = w(0, 3), more = w(1, 1), same = L(2).t0 - .3, a = 7, big = a * 1.0295;      // 9 % more room = 2.95 % longer on each side
  for (const i of [0, 1, 2]) S.words(i, { y: -HH * .45 });
  const pair = async () => { const P = await room(); return { P, water: P.add(block('#3a9bd6')), ice: P.add(block('#e6f5fd')) }; };

  S.shot(t0, same, { via: 'zoom', free: async (ui, s) => {
    const { P, water, ice } = await pair();
    ui.add(pill('ရေ', 50, { fill: ACCENT, weight: 700 }), { rise: t0 + .5, mv: () => P.on([-6, 10.6, 0]) }); ui.add(pill('ရေခဲ', 50, { fill: WHITE, ink: INK, weight: 700 }), { rise: come + .3, mv: () => P.on([6, 10.6, 0]) });      // P.on(point): where a point of the place is in the picture
    ui.add(pill('+၉%', 120, { fill: SECOND, weight: 800 }), { stamp: more, y: HH * .61, sfx: 'stamp' });
    return t => {
      const wide = lerp(a, big, E.back(clamp((t - grow) / .7))) + .5 * Math.exp(-Math.max(0, t - grow) * 5) * smooth(grow - .05, grow + .05, t), u = Math.max(.01, E.back(clamp((t - come) / .6)));
      water.scale.setScalar(a); water.position.set(-6, a / 2, 0); ice.visible = t > come; ice.scale.setScalar(wide * u); ice.position.set(6, wide * u / 2, 0);
      const x = clamp((t - t0) / (same - t0)); return { ...P.look(t, { at: [0, 4, 0], az: lerp(98, 84, x), el: 14, d: lerp(96, 88, x), fov: 30, up: .06, lens: .35, rad: 40 }), keep: [P.box(water, 'ရေတုံး'), ...(ice.visible ? [P.box(ice, 'ရေခဲတုံး')] : [])] };
    };
  }, sfx: [[come, 'crackle', 1.2], [grow, 'grow']] });

  S.shot(same, t1, { free: async (ui, s) => {                                                // the same weight: the balance stays level
    const { P, water, ice } = await pair(), wood = mat({ color: '#7a4e30', roughness: .55 }), beam = P.add(mesh(new THREE.BoxGeometry(22, .8, 8), wood)); P.add(mesh(new THREE.CylinderGeometry(.4, 3, 6, 48), wood, { at: [0, 3, 0] }));
    ui.add(pill('=', 100, { fill: INK, weight: 800 }), { pop: w(2, 1), y: HH * .54, sfx: 'ding' });
    return t => {
      const u = Math.max(0, t - same), r = .13 * Math.exp(-u * 2.0) * Math.cos(u * 7), x = clamp((t - same) / (t1 - same)); beam.position.set(0, 6.4, 0); beam.rotation.z = r;
      for (const [o, q, k] of [[water, -6.4, a * .9], [ice, 6.4, big * .9]]) { o.scale.setScalar(k); o.rotation.z = r; o.position.set(q, 6.8 + k / 2 + q * r, 0); }
      return { ...P.look(t, { at: [0, 7, 0], az: lerp(82, 91, x), el: lerp(9, 14, x), d: 92, fov: 30, up: .05, lens: .35, rad: 40 }), keep: [P.box(beam, 'ချိန်ခွင်'), P.box(water, 'ရေတုံး'), P.box(ice, 'ရေခဲတုံး')] };
    };
  } });
};
