// An example of the look "real things" (film/real.js; references/film-kit.md, Real things): 14 seconds, three shots, no figure, no music needed. Read how it is made, not what it says.
//   film.json: "models": ["Camera_01"], "grounds": ["wood_table_001"], "size": [1920, 1080]
//   the lines: "This camera took a thousand pictures." · "Fifty years later, nobody knows the names." · "Write them on the back. Today."
import * as THREE from 'three';
import { play, lamps, desk, scan, centred, far, type, ruler } from './real.js';
import { mat, mesh } from './set.js';
import { clamp, lerp, E, DEG } from './util.js';
export default S => {
  S.lines.forEach((_, i) => S.words(i, null));                                               // the words come with type() here, at the left, not in the middle
  const { $, shot } = play(S), dark = { via: 'cut', grade: { vig: .55 } }, camera = async K => { const c = centred(await scan('Camera_01', { nodes: ['Camera_01'] })); c.rotation.y = -24 * DEG; K.add(c, 0, 0, 0, -24 * DEG); return K.keep(c, 'the camera'); };
  // 1. the thing itself, large, in one warm light; it says at once what the film is about
  shot('Fifty years', s => lamps(s, { key: 9, front: 3.4, sun: 1.4, side: 0 }), dark, async K => {
    await desk(K.P, 'wood_table_001', { color: '#5a4a3e' }); await camera(K); const f = far(K.P, { a: .22 }); K.run(t => f.at(t)); K.sfx($('thousand') + .1, 'sub');
    type(K.ui, [['This camera took', $('This')], ['a thousand', $('a thousand'), 'big'], ['pictures.', $('pictures')]], { y: 0 });
    return K.view({ d: 52, az: 74, el: 9, at: [-8, 4.6, 0] }, { d: 45, az: 82, el: 7 });
  });
  // 2. time goes by: the lamp wanders like the sun, the ruler counts the years. One idea, shown with the same thing and not with a new one
  shot('Write them', s => lamps(s, { key: 4.5, front: 1, sun: 2.8, env: .6, fill: .16, soft: 2.4, side: 0 }), dark, async K => {
    await desk(K.P, 'wood_table_001', { color: '#463a32' }); await camera(K); const u = t => E.io2(clamp((t - K.a - .2) / (K.d - .8)));
    K.run(t => { const a = lerp(200, -10, u(t)) * DEG, e = (12 + 34 * Math.sin(u(t) * Math.PI)) * DEG; K.P.rig.dir.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e) + .15).normalize(); }); ruler(K.ui, K.a + .1, 50, u, { every: 10 });
    type(K.ui, [['Fifty years later,', $('Fifty')], ['nobody knows', $('nobody'), 'big'], ['the names.', $('the names'), 'accent']], { y: 40 });
    return K.view({ d: 62, az: 97, el: 8, at: [-11, 5.4, 0] }, { d: 65, az: 106, el: 12 });
  });
  // 3. what one can do, done: the back of a photograph, the writing comes with the voice
  shot(null, s => lamps(s, { key: 5, front: 1.2, sun: .8, edge: 1.2, side: 0 }), dark, async K => {
    await desk(K.P, 'wood_table_001', { color: '#5a4a3e' }); const c = document.createElement('canvas'); c.width = 1200; c.height = 800; const x = c.getContext('2d'), t0 = new THREE.CanvasTexture(c); t0.colorSpace = THREE.SRGBColorSpace; t0.anisotropy = 8; const says = ['Grandmother, with her', 'sister Rosa', 'Summer 1976'];
    const paper = mesh(new THREE.BoxGeometry(15, .06, 10), mat({ color: '#a59c8c', map: t0, roughness: .8, spec: .2 })); K.keep(K.add(paper, 2.2, .04, 1, 9 * DEG), 'the photograph'); const a = $('Write');
    K.run(t => { x.fillStyle = '#efe7d6'; x.fillRect(0, 0, 1200, 800); x.fillStyle = '#0c1424'; x.font = 'italic 700 100px "Snell Roundhand", "Segoe Script", "URW Chancery L", cursive'; let n = says.join('').length * clamp((t - a) / 2.2); says.forEach((q, i) => { x.fillText(q.slice(0, Math.max(0, Math.round(n))), 110, 250 + i * 170); n -= q.length; }); t0.needsUpdate = true; });
    type(K.ui, [['Write them', $('Write')], ['on the back.', $('on the back'), 'big'], ['Today.', $('Today'), 'accent']], { y: 0 });
    return K.view({ d: 47, az: 84, el: 40, at: [-4.6, 0, 0] }, { d: 42, az: 88, el: 47 });
  });
};
