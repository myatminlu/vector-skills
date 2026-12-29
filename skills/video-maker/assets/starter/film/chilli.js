// An example of something that lives, built from the parts of model.js: a chilli plant, 1 unit = 1 cm. set(age, t): age 0 seedling … .6 grown … .85 green fruit … 1 ripe; t is the second of the film, for the wind.
// To see it: copy it into film/, P = await Place.make('meadow_2', { soft: 2, stand: 160 }) (the name into "rooms" of film.json), c = chilli(), P.add(c.g, catcher(60, .6)), and for each picture c.set(age, t) and P.look(t, { at: [0, 19, 0], az: P.sunAz + 60, el: 8, d: 110, lens: .6 }).
import * as THREE from 'three';
import { TAU, clamp, lerp, smooth, noise } from './util.js';
import { mesh } from './set.js';
import { skin, tube, leaf, crowd, along, swap, some } from './model.js';
export function chilli() {
  const g = new THREE.Group(), stem = [[0, 0, 0], [.4, 9, .3], [-.3, 19, .1], [.5, 29, -.4]], forks = Array.from({ length: 7 }, (_, i) => { const u = .42 + .08 * i, a = i * 2.399, p = along(stem, u).at, l = some(i, 9, 14) * (1.15 - u * .5); return { u, p: [[p.x, p.y, p.z], [p.x + Math.cos(a) * l * .5, p.y + l * .42, p.z + Math.sin(a) * l * .5], [p.x + Math.cos(a) * l, p.y + l * .62, p.z + Math.sin(a) * l]], a }; });
  const bark = skin({ a: '#6f8f45', b: '#54733a', old: '#7a6b48', scale: .5, bump: .05, rough: .6 }), green = skin({ a: '#3f6d22', b: '#2f5a1c', edge: '#5d7f2f', spot: '#6b8f35', spots: .12, scale: .45, veins: 1, bump: .06, rough: .42, thru: [.16, .24, .04], side: THREE.DoubleSide });
  const fruit = skin({ a: '#4d7d24', b: '#3a6a1e', old: '#b3150c', scale: .35, grain: .05, bump: .012, rough: .22, clearcoat: .8, clearcoatRoughness: .12 }), cap = skin({ a: '#5f8a35', b: '#4c7a2a', scale: .8, rough: .5 });
  const S = mesh(tube(stem, .5), bark), F = forks.map(f => mesh(tube(f.p, .2), bark)); g.add(S, ...F);
  const N = 78, leaves = crowd(leaf(7.5, 3.4, { broad: .40, fold: .30, droop: .9, wave: .05 }), green, N, () => null); g.add(leaves);
  const shape = u => .62 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(u * .93 + .07), .42)), .7), M = 13, pods = crowd(tube([[0, 0, 0], [.1, -2.2, 0], [-.1, -4.6, .2], [.25, -7, .5]], u => shape(u) * (1 + .05 * Math.sin(u * 23)), { m: 24, tip: .2 }), fruit, M, () => null), caps = crowd(tube([[0, 2.1, .3], [0, 1.0, 0], [0, .1, 0], [.02, -.35, 0]], u => u < .6 ? .13 : .13 + (u - .6) * 1.25, { m: 16, tip: .02 }), cap, M, () => null); g.add(pods, caps);
  return { g, set(age, t = 0) {
    const up = clamp(age * 1.6), H = lerp(.16, 1, up); swap(S, tube(stem, u => lerp(.62, .22, u) * lerp(.17, 1, up), { to: H, knots: 6 })); forks.forEach((f, i) => { const k = smooth(f.u, f.u + .35, up * 1.25) * smooth(f.u, f.u + .08, H); F[i].visible = k > .02; if (k > .02) swap(F[i], tube(f.p, u => lerp(.26, .12, u), { to: k, n: 30, m: 10 })); });
    leaves.userData.set(i => { const main = i < 22, f = forks[i % 7], u = main ? .12 + .86 * i / 22 : .35 + .65 * ((i * .377) % 1), grown = main ? smooth(u - .02, u + .3, H * 1.12) : smooth(f.u + .15, f.u + .75, up * 1.25 * lerp(1.15, .9, u)); if (i < 2) { const k = lerp(.42, 0, smooth(.25, .5, age)), q = along(stem, .125).at; return k < .02 ? null : { at: [q.x, q.y, q.z], look: [i ? -1 : 1, .35, .2], s: k }; }              // the first pair, which every seedling has and loses
      if (grown < .02) return null; const q = main ? along(stem, Math.min(u, H)) : along(f.p, u), a = i * 2.399 + some(i, -.3, .3), sway = noise(t * .5 + i) * .05;
      return { at: [q.at.x, q.at.y, q.at.z], look: [Math.cos(a), some(i, .05, .55) + sway, Math.sin(a)], rot: [0, 0, some(i, -.35, .35, 2) + sway], s: grown * some(i, .62, 1.1, 1) * (main ? lerp(1, .55, u) : 1) }; });
    const pod = i => { const f = forks[i % 7], u = .45 + .5 * ((i * .618) % 1), q = along(f.p, u).at, k = smooth(.62 + .02 * i, .84 + .01 * i, age); return k < .03 ? null : { at: [q.x, q.y - 1.9 * k, q.z], rot: [some(i, -.12, .12), i * 1.7, some(i, -.12, .12, 1) + noise(t * .4 + i) * .02], s: k * some(i, .8, 1.1, 3) }; };
    pods.userData.set(pod); caps.userData.set(pod); fruit.userData.u.age.value = smooth(.84, 1, age);
  } };
}
