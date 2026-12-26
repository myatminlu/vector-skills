// Does the clock of a scene (film/clock.js) do what it should? node tools/clock_test.mjs   (no studio needed)
import fs from 'node:fs'; import assert from 'node:assert/strict';
const at = f => new URL('../film/' + f, import.meta.url), { clock } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(at('clock.js'), 'utf8')));
const own = at('scenes/timeline.json'), T = JSON.parse(fs.readFileSync(fs.existsSync(own) ? own : at('../build/timeline.json'), 'utf8')).scenes, near = (a, b, d, s) => assert.ok(Math.abs(a - b) < d, `${s}: ${a} is not ${b}`), copy = x => JSON.parse(JSON.stringify(x));
const change = (s, f) => { const g = x => Math.round(f(x) * 1000) / 1000, c = copy(s); c.t0 = g(s.t0); c.t1 = g(s.t1); for (const l of c.lines) { l.t0 = g(l.t0); l.t1 = g(l.t1); for (const w of l.words) w.t = g(w.t); } return c; };
let n = 0;
for (const s of T) {
  // the same voice: the same seconds, to the last digit
  const same = clock(s, s); for (let x = s.t0 - 1; x < s.t1 + 1; x += .0371) { assert.equal(same.film(x), x); assert.equal(same.scene(x), x); } assert.equal(same.long(5, 1.2345), 1.2345);
  // a scene that only moved: every picture is the same picture as before
  for (const k of [1, 7, 41, 333, -20]) { const c = clock(s, change(s, x => x + k / 30)); for (let i = Math.round(s.t0 * 30); i < s.t1 * 30; i++) near(c.scene((i + k) / 30), i / 30, 1e-9, s.id); }
  // one sentence takes 2.4 times as long: every sentence still begins and ends with its pictures, also when it has other words now
  const i = s.lines.length >> 1, l = s.lines[i], long = change(s, x => x <= l.t0 ? x : x >= l.t1 ? x + (l.t1 - l.t0) * 1.4 : l.t0 + (x - l.t0) * 2.4), other = copy(long); other.lines[i].words.pop();
  for (const now of [long, other]) { const c = clock(s, now); near(c.film(s.t0), now.t0, .003, s.id); near(c.film(s.t1), now.t1, .003, s.id); s.lines.forEach((q, j) => { near(c.film(q.t0), now.lines[j].t0, .021, s.id); near(c.film(q.t1), now.lines[j].t1, .021, s.id); }); }
  // a sentence less: spread out evenly from the beginning to the end of the scene
  const less = copy(long); less.lines.pop(); const even = clock(s, less); near(even.film(s.t0), less.t0, 1e-9, s.id); near(even.film(s.t1), less.t1, 1e-9, s.id);
  // time only goes forward, and the way back leads to the same second
  for (const c of [clock(s, long), clock(s, other), even]) { let was = -1e9; for (let x = s.t0 - 2; x < s.t1 + 2; x += .013) { const y = c.film(x); assert.ok(y > was, s.id); was = y; near(c.scene(y), x, 1e-6, s.id); n++; } }
}
console.log('clock fine:', T.length, 'scenes,', n, 'moments');
