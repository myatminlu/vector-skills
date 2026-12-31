// A figure: the thing itself has a face and a mood, modelled in clay. For small children, or for one that is funny on purpose.
import * as THREE from 'three';
import { play, lamps } from '../real.js';
import { label, INK } from '../kit.js';
import { mat, mesh, toward } from '../set.js';
import { face, jelly } from '../cast.js';
import { DEG, TAU } from '../util.js';
import { HW } from '../config.js';
const clay = color => mat({ color, roughness: .72, spec: .25, env: .8 });
export default S => { S.words(0, null); const w = j => S.w(0, j), { shot } = play(S); shot(null, s => lamps(s, { bg: '#f3b7a4', wall: '#f9d2c0', floor: '#e79f8a', key: 2.8, front: 2.2, edge: 1, top: 1, sun: 1.9, env: .7, fill: .38, soft: 3, warm: '#fff0dc', tint: '#ffffff', fog: .0016 }), { grade: { vig: .1 } }, async K => {
  const floor = mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), mat({ color: '#f0a892', roughness: .9, spec: .1 })); K.P.add(floor); const body = new THREE.Group(), teal = clay('#2f8f8a'), cream = clay('#fff1d6'), gold = clay('#f2b33d');
  const pts = [[0, -2.6], [5.2, -2.6], [6.2, -2.2], [6.6, -1.2], [6.6, 1.2], [6.2, 2.2], [5.5, 2.5], [5.2, 2.1], [0, 2.1]].map(p => new THREE.Vector2(...p)); body.add(mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(80), 96).rotateX(Math.PI / 2), teal)); const dial = mesh(new THREE.SphereGeometry(5.35, 64, 32).scale(1, 1, .20), cream); dial.position.z = 1.9; body.add(dial);
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, m = mesh(new THREE.SphereGeometry(i % 3 ? .20 : .36, 20, 14), teal); m.position.set(Math.sin(a) * 4.5, Math.cos(a) * 4.5, 2.45); body.add(m); } for (const s of [-1, 1]) { const b = new THREE.Group(), cap = mesh(new THREE.SphereGeometry(2.5, 48, 24, 0, TAU, 0, Math.PI * .52).scale(1, .82, 1), gold), k = mesh(new THREE.SphereGeometry(.55, 24, 16), teal), n = mesh(new THREE.CylinderGeometry(.32, .32, 2, 20), teal); k.position.y = 2.3; n.position.y = -.6; b.add(cap, k, n); b.position.set(s * 4.1, 6.5, 0); b.rotation.z = -s * 32 * DEG; body.add(b); const leg = mesh(new THREE.CapsuleGeometry(.55, 2.6, 8, 20), gold); leg.position.set(s * 3.9, -6.6, 0); leg.rotation.z = s * 28 * DEG; body.add(leg); }
  const f = face({ size: 5.2, color: '#fff1d6', bend: 12, eye: .24, lift: .05 }); f.g.position.set(0, .1, 2.95); body.add(f.g); body.position.y = 8.3; const all = new THREE.Group(); all.add(body); K.keep(K.add(all, 0, 0, 0, toward(80) - 16 * DEG), 'the clock');
  K.run(t => { f.at(t, { mood: [[S.t0, 'calm'], [w(3), 'shock']], look: [[S.t0, .4, .1], [w(3), -.5, .1]] }); body.scale.set(...jelly(t, [w(3)], .10)); body.position.y = 8.3; });
  const X = -HW * .895; for (const [text, px, y, t, c] of [['Where does the', 92, 90, w(0), INK], ['morning go?', 156, -70, w(3), INK]]) K.ui.add(label(text, px, { color: c, shadow: 0, weight: 800 }), { x: X, y, t0: t, d0: .4, from: { y: -30 }, sfx: 'none' }); return K.view({ d: 52, az: 80, el: 8, at: [-9.5, 8.2, 0] }, { d: 49, az: 84, el: 7 });
}); };
