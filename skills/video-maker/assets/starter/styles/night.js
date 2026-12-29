// Real things at night: one scanned thing, one warm lamp, thin and strong words at the left.
import { play, lamps, desk, scan, centred, far, type } from '../real.js';
import * as THREE from 'three';
import { DEG } from '../util.js';
export default S => { S.words(0, null); const { $, shot } = play(S); shot(null, s => lamps(s, { key: 8, front: 2.6, edge: 3, sun: 1.2, side: 0 }), { grade: { vig: .55 } }, async K => {
  await desk(K.P, 'smoked_walnut_veneer', { color: '#6a5a4c' }); const g = new THREE.Group(); g.add(centred(await scan('alarm_clock_01'))); K.keep(K.add(g, 0, 0, 0, -58 * DEG), 'the clock'); const f = far(K.P, { a: .30 }); K.run(t => f.at(t));
  type(K.ui, [['Where does', $('Where')], ['the morning', $('the'), 'big'], ['go?', $('go'), 'accent']], { y: 0, big: 150, small: 78 }); return K.view({ d: 58, az: 80, el: 7, at: [-9, 8.4, 0] }, { d: 52, az: 86, el: 7 });
}); };
