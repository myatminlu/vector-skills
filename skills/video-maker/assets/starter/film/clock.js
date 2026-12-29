// The seconds written in scenes/*.js are those of scenes/timeline.json: the voice that each scene was made with. When the voice changes (tools/timeline.py),
// a clock for each scene moves them along: what came with a sentence or a word still comes with it, and what lies between two of them is spread out evenly.
const gap = (p, q) => Math.min(q[0] - p[0], q[1] - p[1]), speed = (p, q) => (q[1] - p[1]) / (q[0] - p[0]), calm = (p, q) => gap(p, q) > .25 && speed(p, q) > .5 && speed(p, q) < 2;
export function clock(made, now) {
  const P = [[made.t0, now.t0]], put = q => { if (gap(P.at(-1), q) > .02) P.push(q); }, end = [made.t1, now.t1];          // points: [second written in the scene, second in the film]
  if (made.lines.length === now.lines.length) made.lines.forEach((l, i) => {
    const m = now.lines[i], stop = [l.t1, m.t1]; put([l.t0, m.t0]);
    if (l.words.length === m.words.length) l.words.forEach((w, j) => { const q = [w.t, m.words[j].t]; if (calm(P.at(-1), q) && calm(q, stop)) P.push(q); });     // not the few words that would make the pictures run more than twice as fast or slow
    put(stop);
  });
  while (P.length > 1 && gap(P.at(-1), end) < .02) P.pop(); P.push(end);
  const d = now.t0 - made.t0, whole = Math.round(d * 30) / 30, by = Math.abs(d - whole) < .002 ? whole : d;                 // a scene that only moved, moved by whole pictures: what was drawn of it still fits
  if (P.every(([a, b]) => Math.abs(b - a - by) < .002)) return { film: x => x + by, scene: t => t - by, long: (x, n) => n };
  const go = (x, a, b) => { let i = 1; while (i < P.length - 1 && P[i][a] < x) i++; const p = P[i - 1], q = P[i]; return x < p[a] ? p[b] + x - p[a] : x > q[a] ? q[b] + x - q[a] : p[b] + (x - p[a]) * (q[b] - p[b]) / (q[a] - p[a]); };
  return { film: x => go(x, 0, 1), scene: t => go(t, 1, 0), long: (x, n) => go(x + n, 0, 1) - go(x, 0, 1) };                 // second of the scene -> of the film, back again, how long n seconds from x on last
}
