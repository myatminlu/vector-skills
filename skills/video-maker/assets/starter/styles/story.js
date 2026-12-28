// A picture book: watercolour ground, gouache things, a quiet serif. For something that is told, not explained.
import { cut, disc } from '../kit.js';
import { sheetOf, word, snip, hand, twos } from '../styles.js';
import { noise } from '../util.js';
import { W, HW } from '../config.js';
const hill = (y, k, seed, h = 700) => { const P = [[-W * .75, y - h]]; P.push([W * .75, y - h]); for (let i = 60; i >= 0; i--) P.push([(i / 60 - .5) * W * 1.5, y + noise(i * .07 + seed) * k + noise(i * .9 + seed * 3) * 5]); return P; };
export default S => { S.words(0, null); const w = j => S.w(0, j), a = S.t0; S.shot(a, S.t1, sheetOf('wash', async B => {
  B.add(disc(150, '#fbe3a2', { a: .55, hdr: true }), { x: -120, y: 235, z: -500 }); B.add(disc(118, '#f8cf72', { hdr: true }), { x: -120, y: 235, z: -490, t0: a, d0: 1.4, from: { y: -160, a: 0 } }); for (const [y, k, s, c, z] of [[-120, 150, 1.3, '#a9c6b4', -420], [-215, 130, 4.1, '#7fab92', -320], [-330, 90, 8.6, '#527f6b', -160]]) B.add(snip(hill(y, k, s), c, { shadow: 0 }), { z, mv: t => ({ x: z * .05 * (t - a) }) });
  B.add(await cut('clock-paint', 660, { shadow: .16, spread: .012, dx: .014, dy: -.012 }), { x: 470, y: -60, z: 0, t0: a, d0: .6, from: { y: 60, a: 0 }, mv: t => ({ r: .02 * Math.sin(twos(t, 8) * 2.2) }) }); B.add(snip(hill(-425, 60, 12.2), '#33594c', { shadow: 0 }), { z: 60 });
  [[-420, 330, 1], [-330, 372, .7], [150, 400, .8]].map(([x, y, k], i) => { const h = hand([[-34 * k, 12 * k], [-14 * k, 16 * k], [0, 0], [14 * k, 16 * k], [34 * k, 12 * k]], 5, '#3f5a58', { seed: i, wild: 1 }); B.add(h, { x, y, z: -200, mv: t => ({ x: (t - a) * 26 * k, y: Math.sin(twos(t, 8) * 3 + i) * 6 }) }); });
  const X = -HW * .895; B.add(word('Where does the', 92, { weight: 500 }), { x: X, y: 110, z: 70, t0: w(0), sfx: 'none' }); B.add(word('morning go?', 164), { x: X - 4, y: -50, z: 70, t0: w(3), sfx: 'none' }); return () => ({ keep: [[470, -60, 220, 'the clock']] });
}, { ground: { color: '#a9d0d2', to: '#fbe6c4' } })); };
