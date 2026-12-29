// Pen: black lines on white paper, one flat colour that does not quite fit, words by hand.
import { cut, ACCENT, INK } from '../kit.js';
import { sheetOf, word, hand, arrowhead, boil } from '../styles.js';
import { W } from '../config.js';
export default S => { S.words(0, null); const w = j => S.w(0, j), a = S.t0; S.shot(a, S.t1, sheetOf('sketch', async B => {
  B.add(await cut('clock-ink', 850, { shadow: 0 }), { x: 470, y: -20, t0: a, d0: .3, mv: t => { const b = boil(t, 2, 6), on = t > w(3) ? 1 : 0; return { r: b.r * .010 + on * .02 * Math.sin(Math.floor(t * 12) * 2.6), x: b.x * 2 }; } }); const X = -W * .43, put = (text, px, x, y, t, c = INK) => B.add(word(text, px, { color: c }), { x, y, z: 10, r: .025, t0: t, d0: .2, from: { a: 0 }, sfx: 'none' });
  put('Where does the', 150, X, 170, w(0)); put('morning', 330, X - 10, -90, w(3)); put('go?', 190, X + 30, -330, w(4)); const go = [], pen = (P, t0, d, c = INK, wide = 9, seed = 1) => { const h = hand(P, wide, c, { seed }); B.add(h, { z: 12 }); go.push(t => h.userData.go((t - t0) / d, t)); };
  pen([[X + 10, -150], [X + 260, -128], [X + 520, -146], [X + 790, -112]], w(3) + .25, .45, ACCENT, 20, 4); const tip = [165, -250]; pen([[X + 330, -290], [X + 480, -370], [X + 680, -350], tip], w(4) + .15, .5, INK, 9, 7); pen(arrowhead(tip, .52, 54), w(4) + .6, .2, INK, 9, 8);
  for (const [x, y, k] of [[196, 408, 2.5], [150, 330, 2.85], [760, 420, .62], [812, 344, .28]]) pen([[x, y], [x + Math.cos(k) * 74, y + Math.sin(k) * 74]], w(3) + .2, .15, INK, 10, x); return t => { go.forEach(f => f(t)); return { keep: [[470, -20, 280, 'the clock']] }; };
})); };
