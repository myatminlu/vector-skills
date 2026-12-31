// Cut paper: coloured sheets, torn edges, a photo torn out of a magazine, laid down by hand in a few steps.
import { cut, ACCENT, SECOND, PAPER, INK, WHITE } from '../kit.js';
import { sheetOf, torn, snip, blob, rays, tape, scraps, laid, boil, twos } from '../styles.js';
import { W, H } from '../config.js';
export default S => { S.words(0, null); const w = j => S.w(0, j); S.shot(S.t0, S.t1, sheetOf('paper', async B => {
  const a = S.t0, sun = rays(300, 620, 14, '#f3c04b', { seed: 3, wide: .52, shadow: .14 }); B.add(sun, { x: 440, y: 60, z: -300, t0: a, d0: .5, from: { s: .4, a: 1 }, mv: t => ({ r: twos(t, 4) * .05 }) }); B.add(snip(blob(330, 23, 2), ACCENT), { x: 440, y: 60, z: -260, ...laid(a, { y: 900 }) });
  B.add(torn(W * 1.3, 330, PAPER, { seed: 9, rough: 26, core: 12 }), { x: 0, y: -H * .52, z: -160, r: -.03, ...laid(a + .1, { y: -500 }) }); B.add(torn(W * 1.3, 210, '#d9573f', { seed: 5, rough: 20, core: 12 }), { x: 0, y: -H * .56, z: -90, r: .025, ...laid(a + .2, { y: -500 }) });
  const c = await cut('clock-paper', 860, { shadow: .42, spread: .012, dx: .010, dy: -.014 }); B.add(c, { x: 440, y: 10, z: 0, r: .05, ...laid(a + .15, { y: 1100 }), mv: t => { const b = boil(t, 3, 5), on = t > w(3) ? 1 : 0; return { x: b.x * 4 * on, r: b.r * .012 * on }; } }); B.add(tape(210, 58), { x: 250, y: 430, z: 20, r: .7, pop: a + .8 });
  scraps(B, [['Where does the', w(0), PAPER, INK, .82], ['morning', w(3), INK, WHITE, 1.72], ['go?', w(4), '#f3c04b', INK, 1.25]], { x: -W * .435, y: 250, px: 100 }); return () => ({ keep: [[440, 10, 300, 'the clock']] });
}, { ground: { color: SECOND } })); };
