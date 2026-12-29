// Two inks: a poster from a small press. Cream paper, a screen of dots, two colours that do not quite meet, heavy narrow letters.
import { cut, frameBox, disc, ring, ACCENT, INK, star } from '../kit.js';
import { sheetOf, word, rays, twos } from '../styles.js';
import { W, H } from '../config.js';
export default S => { S.words(0, null); const w = j => S.w(0, j); S.shot(S.t0, S.t1, sheetOf('print', async B => {
  const a = S.t0; B.add(rays(0, 1900, 22, ACCENT, { wide: .5 }), { x: 505, y: -60, z: -400, t0: a, d0: .4, from: { a: 0, s: .9 }, mv: t => ({ r: twos(t, 6) * .02 }) }); B.add(disc(420, '#f2e5c9', { hdr: true }), { x: 505, y: -60, z: -200, t0: a, d0: .3, from: { s: .6, a: 1 } }); B.add(ring(420, 12, INK, { hdr: true }), { x: 505, y: -60, z: -199, t0: a, d0: .3, from: { s: .6, a: 1 } }); B.add(await cut('clock-print', 860, { shadow: 0 }), { x: 505, y: -10, z: 0, t0: a, d0: .35, from: { s: .85, a: 1 }, mv: t => ({ r: t > w(3) ? .025 * Math.sin(twos(t, 12) * 38) : 0 }) });
  const row = (text, y, px, t) => { for (const [c, dx, dy] of [[ACCENT, 9, -8], [INK, 0, 0]]) B.add(word(text, px, { color: c }), { x: -W * .435 + dx, y: y + dy, z: 40, t0: t, d0: .25, from: { x: -160, a: 0 }, sfx: 'none' }); };
  row('WHERE DOES', 225, 170, w(0)); row('THE MORNING', 10, 170, w(2)); row('GO?', -315, 300, w(4)); B.add(star(44, INK, 8, { hdr: true }), { x: -170, y: -230, z: 40, pop: w(4) + .2 }); B.add(frameBox(W * .955, H * .92, 10, INK, { hdr: true }), { z: 60 }); return () => ({ keep: [[505, -10, 300, 'the clock']] });
})); };
