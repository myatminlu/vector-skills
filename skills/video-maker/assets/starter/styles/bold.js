// Giant letters: the words are the picture. One flat colour, rows as wide as the screen, the thing stands between them.
import { cut, INK, WHITE } from '../kit.js';
import { sheetOf, giant } from '../styles.js';
export default S => { S.words(0, null); const w = j => S.w(0, j), a = S.t0; S.shot(a, S.t1, sheetOf('flat', async B => {
  giant(B, [['WHERE DOES', w(0)], ['THE MORNING', w(2), WHITE], ['GO?', w(4)]], { color: INK, gap: .07, max: 420, align: 'left', order: 2 }); B.add(await cut('clock', 690, { shadow: .5, spread: .02 }), { x: 600, y: -190, z: 60, order: 20, t0: w(3), d0: .5, from: { y: -900, a: 1, r: .4 }, mv: t => ({ r: .10 + (t > w(4) ? .03 * Math.sin(t * 46) * Math.exp(-(t - w(4)) * 1.2) : 0) }) }); return () => ({ keep: [[600, -190, 200, 'the clock']] });
})); };
