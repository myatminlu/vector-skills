// Real things by day: the same kind of thing, a pale room, soft light from everywhere, dark words.
import { play, lamps, scan, centred, type } from '../real.js';
import * as THREE from 'three';
import { mat, mesh } from '../set.js';
import { DEG } from '../util.js';
export default S => { S.words(0, null); const { $, shot } = play(S); shot(null, s => lamps(s, { bg: '#e8dfd0', wall: '#f6f0e4', floor: '#cbbda6', key: 2.6, front: 1.8, edge: .8, top: 1.0, sun: 1.9, env: .75, fill: .40, soft: 3, warm: '#fff0d8', tint: '#ffffff', fog: .0022 }), { grade: { vig: .12 } }, async K => {
  K.P.add(mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), mat({ color: '#d9c4a2', roughness: .85, spec: .15 }))); const g = new THREE.Group(); g.add(centred(await scan('alarm_clock_01'))); K.keep(K.add(g, 0, 0, 0, -58 * DEG), 'the clock');
  type(K.ui, [['Where does', $('Where')], ['the morning', $('the'), 'big'], ['go?', $('go'), 'accent']], { y: 60, big: 150, small: 78, on: 'light' }); return K.view({ d: 58, az: 80, el: 11, at: [-9, 7.6, 0] }, { d: 52, az: 86, el: 11 });
}); };
