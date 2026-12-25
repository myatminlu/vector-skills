/**
 * Colour of a source, worked out once and written as a 3D table (.cube) that every ffmpeg can apply: HDR (HLG, PQ) and
 * wide-gamut pictures become ordinary Rec. 709, and the small corrections of edit.json (exposure, contrast, saturation,
 * warmth, tint) go into the same step. ffmpeg's own HDR tools need zscale, which Homebrew's ordinary build does not have.
 *
 *   const text = lookTable({ transfer: 'arib-std-b67', primaries: 'bt2020' }, { exposure: 0.3 });   // null = nothing to do
 */
const SIZE = 33;
const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));

// RGB to XYZ (D65) for the primaries that cameras and screens write.
const TO_XYZ = {
  bt709: [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.072175], [0.0193339, 0.119192, 0.9503041]],
  bt2020: [[0.6369580, 0.1446169, 0.1688810], [0.2627002, 0.6779981, 0.0593017], [0, 0.0280727, 1.0609851]],
  smpte432: [[0.4865709, 0.2656677, 0.1982173], [0.2289746, 0.6917385, 0.0792869], [0, 0.0451134, 1.0439444]],
};
const FROM_XYZ = [[3.2404542, -1.5371385, -0.4985314], [-0.969266, 1.8760108, 0.041556], [0.0556434, -0.2040259, 1.0572252]];
const times = (m, [x, y, z]) => m.map((row) => row[0] * x + row[1] * y + row[2] * z);

/** Signal of one channel to light, 1 = white of an ordinary picture (203 nits in HDR, ITU-R BT.2408). */
const LIGHT = {
  hlg(rgb) {
    const [a, b, c] = [0.17883277, 0.28466892, 0.55991073];
    const scene = rgb.map((v) => (v <= 0.5 ? (v * v) / 3 : (Math.exp((v - c) / a) + b) / 12));
    // Display of 1000 nits: the brighter a point is, the more the system curve lifts it.
    const luma = 0.2627 * scene[0] + 0.678 * scene[1] + 0.0593 * scene[2];
    return scene.map((v) => (1000 / 203) * v * Math.max(luma, 1e-6) ** 0.2);
  },
  pq(rgb) {
    const [m1, m2, c1, c2, c3] = [0.1593017578125, 78.84375, 0.8359375, 18.8515625, 18.6875];
    return rgb.map((v) => { const p = clamp(v) ** (1 / m2); return (10000 / 203) * (Math.max(p - c1, 0) / (c2 - c3 * p)) ** (1 / m1); });
  },
  sdr: (rgb) => rgb.map((v) => clamp(v) ** 2.4),
};

/** Leaves everything up to the knee alone and bends the highlights, so that `peak` lands on white. */
function roll(x, peak, knee = 0.6) {
  if (x <= knee || peak <= 1) return Math.min(x, 1);
  const [t, end] = [(x - knee) / (1 - knee), (peak - knee) / (1 - knee)];
  return knee + (1 - knee) * Math.min(1, (t * (1 + t / (end * end))) / (1 + t));
}

export const isPlain = ({ transfer, primaries }, change = {}) => !Object.values(change).some((value) => typeof value === 'number' && value !== 0)
  && !['arib-std-b67', 'smpte2084'].includes(transfer) && !(primaries === 'bt2020' || primaries === 'smpte432');

/**
 * What becomes of a recorded colour ([r, g, b], 0 to 1) in the film.
 * change: exposure in stops, contrast, saturation, warmth and tint from -100 to 100 (0 = as it is).
 * Warmth goes from blue to amber, tint from green to magenta.
 */
export function develop({ transfer, primaries }, change = {}) {
  const kind = { 'arib-std-b67': 'hlg', smpte2084: 'pq' }[transfer] ?? 'sdr';
  const peak = { hlg: 1000 / 203, pq: 1000 / 203, sdr: 1 }[kind];
  const wide = TO_XYZ[primaries] && primaries !== 'bt709' ? TO_XYZ[primaries] : null;
  const { exposure = 0, contrast = 0, saturation = 0, warmth = 0, tint = 0 } = change;
  const gains = [1 + warmth * 0.0025 + tint * 0.0012, 1 - tint * 0.0024, 1 - warmth * 0.0035 + tint * 0.0012].map((gain) => gain * 2 ** exposure);
  const top = Math.max(peak, peak * Math.max(...gains));
  return (recorded) => {
    let light = LIGHT[kind](recorded);
    if (wide) light = times(FROM_XYZ, times(wide, light));
    light = light.map((v, i) => v * gains[i]);
    // Bend all three channels by the same factor, or bright colours would change their hue. Very bright ones fade to white.
    const most = Math.max(...light, 1e-6);
    const factor = roll(most, top) / most;
    const luma = 0.2126 * light[0] + 0.7152 * light[1] + 0.0722 * light[2];
    const fade = clamp((most - 1) / Math.max(top - 1, 1e-6)) * 0.6;
    let rgb = light.map((v) => clamp((v + (luma - v) * fade) * factor) ** (1 / 2.4));
    if (contrast) rgb = rgb.map((v) => { const s = clamp(0.42 + (v - 0.42) * (1 + contrast / 100)); return s + (v - s) * 0.15; });
    if (saturation) { const y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]; rgb = rgb.map((v) => y + (v - y) * (1 + saturation / 100)); }
    return rgb.map((v) => clamp(v));
  };
}

/** The same for all colours, as the text of a .cube file. null = nothing to do. */
export function lookTable(profile, change = {}) {
  if (isPlain(profile, change)) return null;
  const shown = develop(profile, change);
  const lines = [`LUT_3D_SIZE ${SIZE}`];
  for (let b = 0; b < SIZE; b += 1) for (let g = 0; g < SIZE; g += 1) for (let r = 0; r < SIZE; r += 1) lines.push(shown([r, g, b].map((v) => v / (SIZE - 1))).map((v) => v.toFixed(5)).join(' '));
  return `${lines.join('\n')}\n`;
}
