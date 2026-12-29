// A flat scene ("board"): shapes, photos and words one behind the other, seen by a camera that moves a little. 1 unit = 1 pixel, 0, 0 is the middle, y goes up
import * as THREE from 'three';
import { clamp, lerp, E } from '../util.js';
import { box, label, line, pill, INK, WHITE, SECOND } from '../kit.js';
import { W, H, HH } from '../config.js';

function ice(size) {                                                                        // a piece of ice with soft corners and a line around it
  const g = new THREE.Group(), of = (h, r, color, a) => { const s = new THREE.Shape(); s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.absarc(h - r, -h + r, r, -Math.PI / 2, 0); s.lineTo(h, h - r); s.absarc(h - r, h - r, r, 0, Math.PI / 2); s.lineTo(-h + r, h); s.absarc(-h + r, h - r, r, Math.PI / 2, Math.PI); s.lineTo(-h, -h + r); s.absarc(-h + r, -h + r, r, Math.PI, Math.PI * 1.5); const m = new THREE.Mesh(new THREE.ShapeGeometry(s, 16), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: a, depthTest: false })); m.userData.base = a; return m; };
  g.add(of(size / 2, size * .14, '#7fc0e4', 1), of(size / 2 - 9, size * .13, '#eefaff', 1)); for (const [x, y, w, k] of [[-.26, .30, .26, 1], [-.35, .12, .09, .8]]) { const m = box(size * w, size * .05, WHITE, { a: k }); m.position.set(size * x, size * y, 0); m.rotation.z = .5; g.add(m); } return g;
}

export default S => {
  const { t0, t1, L, w } = S, ten = w(1, 0), level = 330, size = 560, top = level + size * .1;      // a tenth of the ice is over the water
  S.words(0, { y: -HH * .47, on: 'dark' }).words(1, { y: -HH * .47, big: 104, on: 'dark' });          // on: 'dark' = white words, for a dark ground
  S.shot(t0, t1, { via: 'whipU', board: async (B, ui) => {
    B.add(box(W * 2, H * 2, '#dbeef8'), { z: -900, order: 0 }); B.add(box(W * 2, H * 1.4, '#1b6ea9'), { y: level - H * .7, order: 1 }); B.add(ice(size), { y: top - size / 2, order: 2, rise: t0 + .1, mv: t => ({ y: 5 * Math.sin(t * 1.6) }) });
    B.add(box(W * 2, H * 1.4, '#1b6ea9', { a: .30 }), { y: level - H * .7, order: 3 }); B.add(box(W * 2, 9, WHITE), { y: level, order: 4 });      // the water once behind the ice and once, thin, in front of it
    for (let i = 1; i < 10; i++) { const y = top - size * i / 10; B.add(line(-size / 2 + 6, y, size / 2 - 6, y, 4, i === 1 ? SECOND : '#1b6ea9', { a: i === 1 ? 1 : .45 }), { t0: ten + i * .05, order: 5 }); }
    ui.add(pill('၁', 70, { fill: SECOND, weight: 800 }), { x: size / 2 + 90, y: top + 34, pop: ten + .2 }); ui.add(label('၉', 170, { weight: 800, color: WHITE, shadow: .5, align: 'center' }), { x: size / 2 + 90, y: top - size * .62, pop: ten + .6 });
    return t => ({ cam: { push: lerp(1.06, 1, E.io2(clamp((t - t0) / (t1 - t0)))) }, clear: 0xdbeef8, keep: [[0, top - size / 2, size * .44, 'ရေခဲ']] });      // keep: tools/layout.py tells when a word lies on it
  }, sfx: [[t0 + .2, 'plop'], [ten, 'tick'], [ten + .6, 'ding']] });
};
