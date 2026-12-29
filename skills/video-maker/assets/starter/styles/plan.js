// A plan: white lines on blue, measures, names with fine lines. For how a thing is made and how it works.
import { cut, ring, line, frameBox, box } from '../kit.js';
import { sheetOf, word, measure } from '../styles.js';
import { W, H, HW, HH } from '../config.js';
const C = '#e6f0ff', HI = '#ffd66b';
export default S => { S.words(0, null); const w = j => S.w(0, j), a = S.t0; S.shot(a, S.t1, sheetOf('plan', async B => {
  const go = [], M = (...q) => { const t0 = q.pop(), m = measure(...q); B.add(m, { z: 5 }); go.push(t => m.userData.go((t - t0) / .6)); }; B.add(await cut('clock-plan', 800, { shadow: 0 }), { x: 420, y: -20, t0: a, d0: .6, from: { a: 0 } }); for (const [r, t] of [[318, 1.5], [430, 1.2]]) B.add(ring(r, t, C, { a: .45, hdr: true }), { x: 420, y: -85, t0: a + .2, d0: .8, from: { s: .7 } });
  for (const [x0, y0, x1, y1] of [[420, -HH * .92, 420, HH * .86], [30, -85, 850, -85]]) B.add(line(x0, y0, x1, y1, 1.2, C, { a: .4, hdr: true })); M(140, -HH * .87, 700, -HH * .87, '118 mm', { off: 0 }, a + .5); M(735, -418, 735, 378, '164 mm', { off: -4 }, a + .7);
  const tag = (text, x, y, dx, dy, t) => { const l = line(x, y, x + dx, y + dy, 2, HI, { hdr: true }), n = word(text, 30, { color: HI, weight: 500, align: dx < 0 ? 'right' : 'left' }); B.add(l, { t0: t, d0: .3 }); B.add(n, { x: x + dx + (dx < 0 ? -14 : 14), y: y + dy - 10, t0: t + .15, d0: .3, sfx: 'none' }); B.add(ring(8, 3, HI, { hdr: true }), { x, y, t0: t, d0: .2 }); }; tag('BELL', 200, 240, -120, 110, w(3)); tag('HAMMER', 420, 212, 190, 226, w(3) + .25);
  const X = -HW * .895; B.add(word('WHERE DOES THE', 62, { color: C, weight: 500 }), { x: X, y: 120, t0: w(0), sfx: 'none' }); B.add(word('MORNING', 176, { color: '#ffffff', weight: 700 }), { x: X - 6, y: -40, t0: w(3), sfx: 'none' }); B.add(word('GO?', 62, { color: HI, weight: 500 }), { x: X, y: -140, t0: w(4), sfx: 'none' }); B.add(box(720, 2, C, { a: .7, hdr: true }), { x: X + 360, y: -76, t0: w(3), d0: .4 }); B.add(frameBox(W * .955, H * .92, 3, C, { a: .8, hdr: true }));
  return t => { go.forEach(f => f(t)); return { keep: [[420, -20, 300, 'the clock']] }; };
})); };
