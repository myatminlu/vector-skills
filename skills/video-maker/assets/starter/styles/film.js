// Filmed: a real place, nothing added but a line of words and the hour. In a film it is a clip (film.py clip), not a photo.
import { full, label, veil, ACCENT } from '../kit.js';
import { HW, HH } from '../config.js';
export default S => { S.words(0, null); S.shot(S.t0, S.t1, full('bedside-1', { photo: true, zoom: 1.02, fx: .6, fy: .45, push: [1.02, 1.07], name: true, grade: { vig: .35, grain: .05 }, ui: ui => {
  ui.add(veil(HH * 1.25, .82), { order: -5 }); ui.add(label('5:55 AM', 44, { weight: 600, color: ACCENT, shadow: .5 }), { x: -HW * .895, y: -HH * .46, fade: S.w(0, 0), sfx: 'none' });
  ui.add(label('Where does the morning go?', 92, { weight: 500, shadow: .5 }), { x: -HW * .895, y: -HH * .72, fade: S.w(0, 0), sfx: 'none' });
} })); };
