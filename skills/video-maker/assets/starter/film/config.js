// film.json, read once: size, font, colours, chapters. Everything that makes one film look different from another is there and in scenes/.
export const CFG = await (await fetch('/film.json')).json();
export const [W, H] = CFG.size, HW = W / 2, HH = H / 2, ASP = W / H;                       // overlay units are pixels of the finished picture, 0, 0 is its middle, y goes up
export const COLOR = { accent: '#d62839', second: '#2f6fed', ink: '#191417', white: '#ffffff', paper: '#f6f3ee', good: '#1d8a5b', bad: '#c81d2b', warn: '#f0a51c', ...CFG.colors };
export const FAMILY = ['Film', ...(CFG.font?.latin ? ['FilmLatin'] : []), ...(CFG.font?.system || []), 'Noto Sans Myanmar', 'Myanmar Sangam MN', 'Padauk', 'Noto Sans', 'Arial', 'sans-serif'].map(f => /^[a-z-]+$/.test(f) ? f : `"${f}"`).join(', ');
// film.json, font, "stretch": "condensed" (or semi-condensed): narrow letters, so that the big words can be larger. Only a font with a width axis has them (Noto Sans, Noto Sans Myanmar)
// the film's own font files, all there before the first word is drawn: else words come out in another font, and nobody notices until the film is finished
export async function fonts() {
  const sample = CFG.font?.sample || 'မြန်မာ ၀၁ Abc 01'; for (const [family, files] of [['Film', CFG.font?.files], ['FilmLatin', CFG.font?.latin]]) for (const [weight, file] of Object.entries(files || {})) { const f = new FontFace(family, `url("/${encodeURI(file)}")`, { weight, ...(CFG.font.stretch ? { stretch: '50% 100%' } : {}) }); try { document.fonts.add(await f.load()); } catch { throw new Error(`the font ${file} is not there or not a font: python3 tools/film.py setup`); } }
  await Promise.all([300, 400, 500, 700].map(w => document.fonts.load(`${w} ${CFG.font?.stretch || 'normal'} 40px ${FAMILY}`, sample))); await document.fonts.ready;
}
