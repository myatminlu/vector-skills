// Clean numbers: much empty paper, one question, bars that begin at zero, one of them in colour. (The minutes are made up for this picture.)
import { label, INK } from '../kit.js';
import { sheetOf, bars } from '../styles.js';
import { W, HW } from '../config.js';
export default S => { S.words(0, null); const w = j => S.w(0, j); S.shot(S.t0, S.t1, sheetOf('flat', async (B, ui) => {
  const X = -HW * .895; ui.add(label('Where does the morning go?', 84, { color: INK, shadow: 0, weight: 700 }), { x: X, y: 350, fade: w(0), sfx: 'none' }); ui.add(label('Minutes between waking up and leaving', 38, { color: '#7a7266', shadow: 0, weight: 400 }), { x: X, y: 275, fade: w(1), sfx: 'none' });
  bars(ui, [['Phone', 38], ['Shower', 14], ['Breakfast', 12], ['Clothes', 9], ['Keys', 6]], { x: -HW * .56, y: -120, w: W * .56, h: 82, gap: 30, t0: w(2), unit: ' min', px: 44, color: '#d3cab9' });
}, { ground: { color: '#f7f3ea' } })); };
