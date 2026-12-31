export const TAU = Math.PI * 2, DEG = Math.PI / 180, GA = 137.50776 * DEG;
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const ramp = (a, b, x) => clamp((x - a) / (b - a));
export const map = (x, a, b, c, d) => lerp(c, d, clamp((x - a) / (b - a)));
export const E = {                                  // x runs from 0 to 1
  in2: x => x * x, in3: x => x * x * x, in4: x => x ** 4, out2: x => 1 - (1 - x) ** 2, out3: x => 1 - (1 - x) ** 3, out4: x => 1 - (1 - x) ** 4, out5: x => 1 - (1 - x) ** 5,
  io2: x => x < .5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2, io3: x => x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2, io4: x => x < .5 ? 8 * x ** 4 : 1 - (2 - 2 * x) ** 4 / 2,
  expo: x => x >= 1 ? 1 : 1 - 2 ** (-10 * x), back: x => 1 + 2.3 * (x - 1) ** 3 + 1.3 * (x - 1) ** 2, soft: x => 1 - Math.exp(-5 * x) * (1 - x * .02) - (x >= 1 ? 0 : 0),
};
export const ease = (f, a, b, x) => f(clamp((x - a) / (b - a)));
export const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const hash = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const g1 = i => hash(i) * 2 - 1;
export const noise = x => { const i = Math.floor(x), f = x - i, u = f * f * f * (f * (f * 6 - 15) + 10); return lerp(g1(i) * f, g1(i + 1) * (f - 1), u) * 2; };   // smooth, about -1..1
export const drift = (t, s = 0) => .6 * noise(t * .23 + s * 17.3) + .3 * noise(t * .61 + s * 5.1) + .1 * noise(t * 1.7 + s * 9.7);                            // a hand that holds the camera
// points [[x, y], ...] joined by a smooth curve
export const curve = pts => x => {
  if (x <= pts[0][0]) return pts[0][1]; const n = pts.length; if (x >= pts[n - 1][0]) return pts[n - 1][1];
  let i = 0; while (x > pts[i + 1][0]) i++; const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = x1 - x0, t = (x - x0) / h;
  const m = k => { if (k <= 0 || k >= n - 1) return 0; const a = (pts[k][1] - pts[k - 1][1]) / (pts[k][0] - pts[k - 1][0]), b = (pts[k + 1][1] - pts[k][1]) / (pts[k + 1][0] - pts[k][0]); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m(i) + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m(i + 1);
};
export const noise3 = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = [x - i, y - j, z - k].map(q => q * q * (3 - 2 * q)), h = (a, b, c) => { const q = Math.sin((i + a) * 127.1 + (j + b) * 311.7 + (k + c) * 74.7) * 43758.5453; return q - Math.floor(q); }; const m = (a, b) => lerp(lerp(h(0, a, b), h(1, a, b), f[0]), 0, 0); return lerp(lerp(m(0, 0), m(1, 0), f[1]), lerp(m(0, 1), m(1, 1), f[1]), f[2]) * 2 - 1; };          // in space, about -1..1
// what the words on footage get by themselves: white on dark, a row comes whole, and the first line of the film stands there from the first picture on, for many phones begin without sound. Heavier letters and the shade behind them only
// where no dark line around the letters (style: 'outline') does that work
export const onFootage = ({ outline, first, hi }) => ({ on: 'dark', by: 'row', ...(outline ? {} : { small: 74, wSmall: 700, wBig: 800, shadow: .95, dark: .74, hi }), ...(first ? { from: -.5 } : {}) });
// where the disc of a poster stands: a held one keeps the place and size of the first of its row (looks.js). Told by the shots alone, for any picture may be drawn first
export const discOf = s => s.held && s.prev?.disc ? discOf(s.prev) : s.disc;

// the ground a word stands on: the middle light of the points around its letters that are not the letters themselves (0..1, linear), and that of the letters
const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
export function textGround(b, x, W, H) {
  const w = W / 2, h = H / 2, c = x.rgb, L = [], pad = 5, x0 = Math.max(0, Math.floor((x.x0 + W / 2) / 2) - pad), x1 = Math.min(w - 1, Math.ceil((x.x1 + W / 2) / 2) + pad), y0 = Math.max(0, Math.floor((H / 2 - x.y1) / 2) - pad), y1 = Math.min(h - 1, Math.ceil((H / 2 - x.y0) / 2) + pad);          // the first row is the top one
  const ink = .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]);
  // During an exit the whole label can be outside the frame. JSON omits undefined,
  // but layout.py needs a null luminance to report clipping and skip only contrast.
  if (x1 < x0 || y1 < y0) return { l: null, ink };
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const k = (j * w + i) * 4, d = Math.abs(b[k] - c[0]) + Math.abs(b[k + 1] - c[1]) + Math.abs(b[k + 2] - c[2]); if (d > 190) L.push(.2126 * lin(b[k]) + .7152 * lin(b[k + 1]) + .0722 * lin(b[k + 2])); }
  L.sort((a, b) => a - b); const all = (x1 - x0 + 1) * (y1 - y0 + 1); return { l: L.length > all * .12 ? L[L.length >> 1] : null, ink };
}
