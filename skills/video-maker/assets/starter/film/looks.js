// Ready pictures: the looks that carried the films this kit comes from, one line for each shot. Real photos do the work, made ready with   python3 tools/film.py photo worm assets/bg/worm-11.jpg
//   S.shot(t0, a, poster('worm', { tag: 'Bombyx mori', lit: [w(1, 0), t1] }))      a cut-out on the bright disc
//   S.shot(a, b, living('worm', { keep: 'worm' }))                                 a photo with depth: the subject sharp in front, its place soft behind, both move
//   burst(S, b, c, ['egg', 'worm', 'cocoon', 'cloth'])                             a photo for each half second
// All of them fit 9:16, 1:1 and 16:9. `ui: (ui, s, B) => …` adds signs of your own; `via`, `hit`, `land`, `tone` and `sfx` as in every shot.
import * as THREE from 'three';
import { TAU, clamp, lerp, smooth, E, hash, discOf } from './util.js';
import { ACCENT, WHITE, INK, BAD, PAPER, cut, plate, load, sheet, disc, ring, dots, frameBox, box, line, pill, label, cross, star, digits, veil, counter, middle } from './kit.js';
import { D0 } from './stage.js';
import { W, H, HH } from './config.js';
const M = Math.min(W, H), glow = { hdr: true }, far = 1.16, seconds = s => s.tb - s.ta;
const sway = (t, s, by = 3) => lerp(-by, by, smooth(s.ta, s.tb, t));                            // the camera goes a little around the photo: that shows the depth
const back = (B, name, gain, o = {}) => B.back(`${name}_b`, { gain, ...o });                    // the soft copy that `film.py photo` makes

// A cut-out of cloth, a flag, a leaf, a sheet of paper that hangs and moves in light wind, with folds that catch the light: const c = await cut(…); const move = hang(c, 30); in each picture move(t)
export function hang(p, amp = 30, { speed = 1, folds = 1.5, light = .3 } = {}) {
  const m = p.userData.photo, q = m.material; m.geometry = new THREE.PlaneGeometry(1, 1, 48, 64); q.uniforms.hang = { value: new THREE.Vector4(0, amp, folds, light) };
  q.vertexShader = `varying vec2 vUv; varying float vL; uniform vec4 hang; void main() { vUv = uv; float d = 1.0 - uv.y, g = mix(.12, 1.0, smoothstep(0.0, 1.0, d)), a = 6.2832 * hang.z * uv.x + 2.2 * d - hang.x * 2.1, b = 6.2832 * hang.z * 1.9 * uv.x - 1.4 * d - hang.x * 1.3 + 1.1; vL = 1.0 + hang.w * g * (.72 * cos(a) + .42 * cos(b)); vec3 v = position; v.x += hang.y * g * .28 * sin(a * .5 + 1.0) / length(modelMatrix[0].xyz); v.z += hang.y * g * (sin(a) + .5 * sin(b)); v.y += hang.y * g * .10 * sin(b) / length(modelMatrix[1].xyz); gl_Position = projectionMatrix * modelViewMatrix * vec4(v, 1.0); }`;
  q.fragmentShader = q.fragmentShader.replace('varying vec2 vUv;', 'varying vec2 vUv; varying float vL;').replace('mono.a) * k;', 'mono.a) * k * vL + vec3(.10, .09, .07) * max(0.0, vL - 1.16) * 2.0;'); q.needsUpdate = true; return t => { q.uniforms.hang.value.x = t * speed; };
}

// The subject, cut out, large, on one bright disc; a thin ring and small dots that light up while time passes. The opening of a film, or the moment in which a thing is named.
// held: the disc of the poster before stays where it is and only the subject changes (and the colour of the disc, when it is another one): for things of one kind, one after the other. Then via: 'cut'
// stand: a subject that the photo cuts off below or beside (a face, a person to the chest) stands on the lower edge; 1.2 … 1.5 = so many times as wide as the picture, the words then above it. wave: hang() below. shade: how dark the ground of the words is
export const poster = (name, { behind = name, tag = null, tagAt = null, x = 0, y = M * .06, h = H * .62, r = M * .39, color = ACCENT, gain = .62, lit = null, stand = 0, frame = true, no = null, wave = 0, tilt = 0, turn = 3, push = [1, 1.1], fx = .5, fy = .5, float = 6, shade = .55, held = false, ui = null, keep = name, via = 'cut', sfx = [], ...more } = {}) => ({ ...more, via, sfx, whole: true, held, disc: { x, y, r, color }, board: async (B, over, s) => {
  const was = held ? s.prev?.disc : null, leave = s.next?.held && s.next.disc, chain = was || leave, still = v => was ? null : v; ({ x, y, r } = discOf(s));
  const a = s.ta, long = seconds(s); await back(B, behind, gain, { fx, fy }); if (shade) over.add(veil(H * .62, shade), { order: -5 }); if (was && was.color !== color) B.add(disc(r, was.color, glow), { x, y, z: -421 }); B.add(disc(r, color, glow), { x, y, z: -420, t0: was?.color === color ? null : a + .02, d0: .8, from: { s: was ? .01 : .2, a: 1 }, ease: E.out5 }); B.add(ring(r * 1.24, 2.5, WHITE, { ...glow, a: .75 }), { x, y, z: -300, t0: still(a + .2), d0: 1, from: { s: .6 } });
  const N = 48, on = []; for (let i = 0; i < N; i++) { const q = TAU / 4 - i / N * TAU, g = new THREE.Group(), d = disc(M * .0055, WHITE, { ...glow, a: .55 }), e = disc(M * .009, color === WHITE ? ACCENT : color, glow); d.position.set(Math.cos(q) * r * 1.37, Math.sin(q) * r * 1.37, 0); e.position.copy(d.position); g.add(d, e); on.push(e); B.add(g, { x, y, z: -260, t0: still(a + .3 + i * .008), d0: .4, from: {}, sfx: 'none' }); }
  const p = await cut(name, h), wide = p.userData.aspect * h, k = stand ? W * stand / wide : Math.min(1, W * .94 / wide), py = stand ? h * k / 2 - H * .54 : y + M * .01; p.scale.setScalar(k); const blow = wave ? hang(p, wave) : null; B.add(p, { x, y: py, r: tilt, t0: a, d0: was ? .55 : .9, from: was ? { x: W * 1.15, a: 1, r: -.25 } : { s: 1.3, a: 1, y: M * .14, r: .08 }, ease: E.out5, float, ...(chain && !ui ? { mv: t => ({ r: .035 * Math.sin(t * 1.1), y: M * .008 * Math.sin(t * 1.7) }) } : {}), ...(leave ? { t1: s.tb - .22, d1: .22, to: { x: -W * 1.15, a: 1, r: .25 } } : {}) });
  if (frame) over.add(frameBox(W * .89, H * .74, 2.5, WHITE, { a: .5 }), { y: M * .037, t0: still(a + .5), d0: 1, from: { s: 1.12 } }); if (tag) over.add(pill(tag, M * .03, { t: 3 }), { x: frame ? -W * .28 : 0, y: H * .333, pop: tagAt ?? a + 1 }); over.add(star(M * .028, WHITE), { x: x + r * 1.02, y: y - r * .42, ...(was ? {} : { pop: a + 1.2 }), spin: .4 });
  if (no != null) over.add(cross(M * .4, M * .043, BAD), { x, y, stamp: no }); if (ui) await ui(over, s, B); const [l0, l1] = lit || [a, s.tb];
  return t => { blow?.(t); const u = clamp((t - l0) / (l1 - l0)) * N; on.forEach((e, i) => { e.visible = i < u; e.scale.setScalar(1 + .8 * (1 - clamp((u - i) / 3))); }); const cam = chain ? { push: 1.05 + (ui ? .02 : .045) * Math.sin(t * .9), ry: turn * 1.3 * Math.sin(t * .6), rx: 1 } : { push: lerp(push[0], push[1], E.io2(clamp((t - a) / long))), ry: sway(t, s, turn), rx: 1 }; return { cam, grade: { bloom: .3, vig: .55 }, keep: keep ? [[x, stand ? py : y, h * k * .34, keep]] : [] }; };
} });

// A real photo that is no slide: its own place soft behind it, the subject cut out of the same photo exactly over it, nearer to the camera. fx fy zoom as in full(); depth 0 … 2
export const living = (name, { fx = .5, fy = .5, zoom = 1, to = null, depth = 1, gain = 1, push = [1, 1.09], turn = 3.5, shade = .7, ui = null, keep = null, via = 'cut', grade = {}, sfx = [], ...more } = {}) => ({ ...more, via, sfx, filled: true, board: async (B, over, s) => {
  if (shade) over.add(veil(H * .66, shade), { order: -5 });
  const o = await (await fetch(`/assets/photo/${name}.json`)).json(), a = o.w / o.h, hh = Math.max(H, W / a) * far * zoom, ww = hh * a, z0 = -260 * depth, z1 = 90 * depth, size = z => (D0 - z) / D0;
  const place = (u, v) => [(.5 - u) * (ww - W * 1.04), (.5 - v) * (hh - H * 1.04)], soft = await plate(`${name}_p`, hh, { gain: gain * .92 }), p = await cut(name, o.box[3] * hh, { shadow: 0, gain });
  const P = new THREE.Group(), Q = new THREE.Group(); P.add(soft); p.position.set((o.box[0] + o.box[2] / 2 - .5) * ww, (.5 - o.box[1] - o.box[3] / 2) * hh, 0); Q.add(p); P.scale.setScalar(size(z0)); Q.scale.setScalar(size(z1)); B.add(P, { z: z0, order: 0 }); B.add(Q, { z: z1, order: 1 }); if (ui) await ui(over, s, B);
  return t => { const k = smooth(0, 1, clamp((t - s.ta) / seconds(s))), [x, y] = place(to?.fx ?? fx, to?.fy ?? fy), [x0, y0] = place(fx, fy), X = to ? lerp(x0, x, k) : x0, Y = to ? lerp(y0, y, k) : y0; P.position.set(X * size(z0), Y * size(z0), 0); Q.position.set(X * size(z1), Y * size(z1), 0); return { cam: { push: lerp(push[0], push[1], k), ry: sway(t, s, turn), rx: .6 }, grade: { bloom: .2, vig: .45, ...grade }, keep: keep ? [[X + p.position.x, Y + p.position.y, Math.min(o.box[2] * ww, o.box[3] * hh) * .4, keep]] : [] }; };
} });

// A photo for each beat: from the first stage to the last in three seconds, or five answers at once
export function burst(S, a, b, names, { turn = 4, gain = .95, via = 'zoom', at = {}, shade = .7, ui = null } = {}) {
  const d = (b - a) / names.length; names.forEach((n, i) => S.shot(a + i * d, a + (i + 1) * d, { via: i ? via : 'zoom', filled: true, board: async (B, over, s) => { await B.back(n, { z: 0, k: 1.14, gain, fx: at[n]?.[0] ?? .5, fy: at[n]?.[1] ?? .5 }); if (shade) over.add(veil(H * .66, shade), { order: -5 }); if (ui) await ui(over, s, i); return t => ({ cam: { push: 1.02 + (t - s.ta) * .2, r: (i % 2 ? 1 : -1) * (t - s.ta) * turn }, grade: { bloom: .3 } }); } }));
}

// "In fourteen steps": a large number in a ring that counts while its photo stands behind it
export function steps(S, a, b, names, { from = 1, own = n => String(n).padStart(2, '0'), y = H * .18, gain = .72 } = {}) {
  const n = names.length, d = (b - a) / n; S.shot(a, b, { filled: true, board: async (B, ui) => {
    for (const [i, name] of names.entries()) { const p = await plate(name, H * 1.06, { w: W * 1.06, gain }); B.add(p, { order: i, t0: i ? a + i * d : null, d0: .01, from: { a: 1 }, sfx: 'none', mv: t => ({ s: 1 + .1 * E.out3(clamp((t - a - i * d) / .5)) }) }); }
    const r = M * .3; ui.add(ring(r, 3, WHITE, { a: .85 }), { y }); for (let i = 0; i < n; i++) { const g = new THREE.Group(), m = box(8, M * .04, ACCENT); m.position.y = r * 1.13; g.add(m); g.rotation.z = -i / n * TAU; ui.add(g, { y, t0: a + i * d, d0: .2, from: { s: .8 }, sfx: 'none' }); ui.add(label(own(from + i), M * .3, { weight: 700, align: 'center', shadow: .5 }), { y: y - M * .02, t0: a + i * d, d0: .06, from: { s: .92 }, t1: i < n - 1 ? a + (i + 1) * d : null, d1: .01, sfx: 'none' }); }
    return () => ({ cam: { shake: 0 }, grade: { bloom: .25 } });
  }, sfx: Array.from({ length: n }, (_, i) => [a + i * d, 'snap']) });
}
export const burmese = n => digits(n, 2);

// The name of the film on a disc that rises like the sun. Over any shot: a real place in 3D (free), living(), or full()
export function title(ui, t, big, small = '', { y = M * .23, r = M * .28, color = ACCENT, tag = null, line2 = null } = {}) {
  ui.add(disc(r, color), { y, t0: t, d0: 1.5, from: { y: -H * .28, a: 1 }, ease: E.out4, order: 1 }); ui.add(ring(r * 1.24, 2.5, WHITE, { a: .8 }), { y, t0: t + .5, d0: 1.2, from: { s: .7 }, order: 2 }); ui.add(dots(r * 1.4, 60, M * .0033, WHITE, { a: .8 }), { y, t0: t + .7, d0: 1.2, from: { s: .7 }, spin: .05, order: 3 });
  const T = (text, px, w = 700) => { const l = label(text, px, { weight: w, align: 'center', shadow: .5 }), wide = new THREE.Box3().setFromObject(l).getSize(new THREE.Vector3()).x; l.scale.multiplyScalar(Math.min(1, W * .88 / wide)); const g = new THREE.Group(); g.add(l); return g; };
  ui.add(T(big, M * .175), { y: line2 ? y + M * .035 : y, rise: t + .7, d0: .9 }); if (line2) ui.add(T(line2, M * .115), { y: y - M * .15, rise: t + 1, d0: .9 }); const low = y - (line2 ? M * .255 : M * .16); ui.add(box(M * .11, 4, WHITE), { y: low, t0: t + 1.4, d0: .6, from: { s: .01, a: 1 } }); if (small) ui.add(T(small, M * .048, 500), { y: y - r * 1.4 - M * .085, rise: t + 1.6 }); if (tag) ui.add(pill(tag, M * .027, { t: 2.5 }), { y: H * .365, fade: t + 2 });
}

// ---------------------------------------------------------------- the end (references/built-film.md, "The end")
// The whole way once more in one breath: each stage for a moment in one frame that stays, its name rolls above it, a line runs along below. list: [[photo, name, { fx, fy, zoom }], ...]; the last one stands longest
export function recap(S, a, b, list, { y = H * .165, h = Math.min(H * .31, W * .9), w = Math.min(W * .84, h * 1.5), last = 1.8, gain = 1, behind = list[0][0], color = ACCENT, via = 'zoom', ui: signs = null, ...more } = {}) {
  const n = list.length, d = (b - a) / (n - 1 + last), T = i => a + i * d, low = y - h / 2 - M * .058; S.nobar(a, b); S.shot(a, b, { ...more, via, filled: true, whole: true, views: n, board: async (B, ui, s) => {
    B.add(await plate(behind, H * 1.25, { w: W * 1.25, blur: .03, gain: .4 }), { z: -300, order: 0 });
    const seen = []; for (const [i, [name, , o]] of list.entries()) { const p = await plate(name, h, { w, gain, ...o, zoom: (o?.zoom || 1) * 1.14 }), fx = o?.fx ?? .5, fy = o?.fy ?? .5; seen.push(t => p.userData.part(clamp(fx + .5 * (clamp((t - T(i)) / (d * 1.6)) - .5) * (i % 2 ? -1 : 1)), fy)); B.add(p, { y, order: 2 + i, t0: i ? T(i) - .04 : null, d0: .3, from: { s: 1.18, a: 1 }, ease: E.out4, t1: i < n - 1 ? T(i + 1) + .3 : null, d1: .01, sfx: 'none' }); }
    B.add(frameBox(w, h, M * .009, WHITE), { y, order: 40 }); ui.add(box(w, M * .006, WHITE, { a: .35 }), { y: low }); const run = box(1, M * .010, color), at = new THREE.Group(); at.add(run); ui.add(at, { y: low });
    for (const [i, [, text]] of list.entries()) { const x = w * (i / (n - 1) - .5); ui.add(disc(M * .013, WHITE), { x, y: low }); ui.add(disc(M * .019, color), { x, y: low, pop: T(i), sfx: 'none' }); if (text) { const l = label(text, M * .085, { weight: 700, align: 'center', color: WHITE, shadow: .7 }), g = new THREE.Group(), wide = l.userData.w; l.scale.setScalar(Math.min(1, W * .8 / wide)); g.add(l); ui.add(g, { y: y + h / 2 + M * .062, t0: i ? T(i) : null, d0: .28, from: { y: -M * .05 }, t1: i < n - 1 ? T(i + 1) - .1 : null, d1: .12, to: { y: M * .05 }, sfx: 'none' }); } }
    if (signs) await signs(ui, s, B);
    return t => { const u = clamp((t - a) / (d * (n - 1))), k = Math.max(.002, u); run.scale.x = w * k; run.position.x = w * (k - 1) / 2; const j = clamp(Math.floor((t - a) / d), 0, n - 1); seen.forEach((f, i) => Math.abs(i - j) < 2 && f(t)); return { cam: { push: 1 + .035 * E.out4(clamp((t - T(j)) / .5)) + .02 * clamp((t - a) / (b - a)), shake: .6 }, grade: { bloom: .25, vig: .5 }, keep: [[0, y, h * .42, 'frame']] }; };
  }, sfx: list.map((_, i) => [T(i), i === n - 1 ? 'ding' : 'snap']) });
}
// What to take home, on one card that people can stop and save: 3 to 6 short rows. rows: [[cut-out or null, text], ...]; at: the second in which each is said, or one second for all. It then stands for 2.5 seconds at least
export async function card(ui, rows, at, { y = H * .06, title: head = null, w = W * .84, px = M * .046, color = ACCENT, paper = PAPER, ink = INK, own = n => String(n) } = {}) {
  const t = i => Array.isArray(at) ? at[i] : at + .3 + i * .16, first = Array.isArray(at) ? at[0] - .4 : at, row = px * 2.5, top = head ? px * 3.2 : px * 1.1, h = top + rows.length * row + px * .9, r = px * .9, sh = new THREE.Shape(); sh.moveTo(-w / 2 + r, -h / 2); sh.lineTo(w / 2 - r, -h / 2); sh.absarc(w / 2 - r, -h / 2 + r, r, -Math.PI / 2, 0); sh.lineTo(w / 2, h / 2 - r); sh.absarc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2); sh.lineTo(-w / 2 + r, h / 2); sh.absarc(-w / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI); sh.lineTo(-w / 2, -h / 2 + r); sh.absarc(-w / 2 + r, -h / 2 + r, r, Math.PI, Math.PI * 1.5);
  const plateOf = new THREE.Mesh(new THREE.ShapeGeometry(sh, 24), new THREE.MeshBasicMaterial({ color: paper, transparent: true, depthTest: false })); ui.add(plateOf, { y, up: first, order: 1 }); if (head) ui.add(label(head, px * 1.15, { weight: 800, color, align: 'left', shadow: 0 }), { x: -w / 2 + px * 1.3, y: y + h / 2 - px * 2.1, t0: first + .3, d0: .5, from: {}, order: 2, sfx: 'none' });
  for (const [i, [name, text]] of rows.entries()) {
    const cy = y + h / 2 - top - row * (i + .5), x = -w / 2 + px * 2.3; if (i) ui.add(box(w - px * 2.6, 2, ink, { a: .14 }), { y: cy + row / 2, t0: first + .3, d0: .4, from: {}, order: 2 });
    if (name) ui.add(await cut(name, row * .82, { shadow: .3 }), { x, y: cy, pop: t(i), order: 3 }); else { const g = new THREE.Group(), l = label(own(i + 1), px, { weight: 800, align: 'center', color: WHITE, shadow: 0 }); l.position.y = middle(own(i + 1), l, px, 800); l.children[0].renderOrder = 2; g.add(disc(px * .92, color), l); ui.add(g, { x, y: cy, pop: t(i), order: 3 }); }
    const l = label(text, px, { weight: 600, color: ink, shadow: 0, align: 'left' }), g = new THREE.Group(), room = w - px * 5.2; l.scale.setScalar(Math.min(1, room / l.userData.w)); l.userData.ok = false; g.add(l); ui.add(g, { x: x + px * 1.7, y: cy - px * .32, t0: t(i) + .06, d0: .45, from: { x: px }, order: 3, sfx: 'none' });
  } return { y, h, w };
}
// Names of the people whose photos are shown, small, under the title at the very end: rows of text
export function credits(ui, t, rows, { y = -H * .2, px = M * .021 } = {}) { rows.forEach((text, i) => { const l = label(text, px, { weight: 400, align: 'center', shadow: .4 }), g = new THREE.Group(); l.scale.setScalar(Math.min(1, W * .86 / l.userData.w)); l.userData.ok = true; g.add(l); ui.add(g, { y: y - i * px * 1.75, fade: t + i * .06, sfx: 'none' }); }); }

// A round piece of a photo, larger, with a thin line to the place where it was taken: what the eye would miss
export async function lens(name, r, { fx = .5, fy = .5, zoom = 3, gain = 1 } = {}) {
  const t = await load(`/assets/bg/${name}.jpg`), a = t.image.width / t.image.height, g = new THREE.CircleGeometry(r, 96), u = g.attributes.uv, k = 1 / zoom, sx = a > 1 ? k / a : k, sy = a > 1 ? k : k * a; for (let i = 0; i < u.count; i++) u.setXY(i, clamp(fx, sx / 2, 1 - sx / 2) + (u.getX(i) - .5) * sx, clamp(fy, sy / 2, 1 - sy / 2) + (u.getY(i) - .5) * sy);
  const G = new THREE.Group(), m = new THREE.Mesh(g, sheet(t)); m.material.uniforms.hdr.value = 1; m.material.uniforms.k.value.setScalar(gain); const e = ring(r + 5, 10, WHITE), o = ring(r + 22, 2.5, WHITE, { a: .7 }); e.renderOrder = 2; o.renderOrder = 2; G.add(m, e, o); return G;
}

// Two photos beside each other (upright: one above the other) with what is asked between them: with and without, before and after, real and false
export const versus = (one, two, { names = ['', ''], at = [[.5, .5], [.5, .5]], second = null, mid = 'vs', gain = .95, ui = null, via = 'whipL', sfx = [], ...more } = {}) => ({ ...more, via, sfx, filled: true, board: async (B, over, s) => {
  const up = H >= W, w = up ? W * 1.1 : W * .55, h = up ? H * .55 : H * 1.1, b = second ?? s.ta + .35, A = await plate(one, h, { w, gain, fx: at[0][0], fy: at[0][1], zoom: 1.04 }), C = await plate(two, h, { w, gain, fx: at[1][0], fy: at[1][1], zoom: 1.04 }), p = up ? [0, H * .275] : [-W * .275, 0];
  B.add(A, { x: p[0], y: p[1], order: 0 }); B.add(C, { x: -p[0], y: -p[1], order: 1, [up ? 'up' : 'right']: b }); over.add(up ? box(W, 8, WHITE) : box(8, H, WHITE), { t0: b, d0: .5, from: { s: .01, a: 1 }, order: 2 }); const g = new THREE.Group(); g.add(disc(M * .075, ACCENT), label(mid, M * .055, { weight: 800, align: 'center', shadow: 0 })); over.add(g, { pop: b + .3, order: 3 });
  names.forEach((n, i) => n && over.add(pill(n, M * .038, { fill: INK, t: 0 }), up ? { x: -W * .27, y: i ? -M * .1 : H * .33, pop: (i ? b : s.ta) + .4 } : { x: (i ? 1 : -1) * W * .25, y: H * .36, pop: (i ? b : s.ta) + .4 })); if (ui) await ui(over, s, B);
  return t => ({ cam: { push: lerp(1, 1.05, clamp((t - s.ta) / seconds(s))) }, grade: { vig: .35 } });
} });

// A number that becomes things: n small cut-outs fly into rows while the number is said. → { height } of the block, so that words find room below it
export async function many(ui, name, n, t, { cols = null, y = H * .12, wide = W * .84, tall = H * .42, d = 1.2 } = {}) {
  const tex = await load(`/assets/photo/${name}.webp`), a = tex.image.width / tex.image.height, c = cols ?? Math.ceil(Math.sqrt(n * wide / tall / a)), rows = Math.ceil(n / c), cell = Math.min(wide / c, tall / rows * a), ch = cell / a, G = new THREE.PlaneGeometry(1, 1);
  for (let i = 0; i < n; i++) { const m = new THREE.Mesh(G, sheet(tex)), r = Math.floor(i / c), last = r === rows - 1 ? n - r * c : c; m.material.uniforms.hdr.value = 0; m.scale.set(cell * .92, ch * .92, 1); ui.add(m, { x: (i % c - (last - 1) / 2) * cell, y: y + ((rows - 1) / 2 - r) * ch, r: (hash(i) - .5) * .16, t0: t + d * i / n, d0: .35, from: { s: .01, a: 1, y: 60 }, ease: E.back, sfx: i % Math.ceil(n / 8) ? 'none' : 'tick' }); } return { height: rows * ch };
}
// `line` from a spot to its lens or its name, drawn by itself
export function pointer(ui, from, to, t, { color = WHITE, w = 3 } = {}) { const l = line(from[0], from[1], to[0], to[1], w, color); ui.add(ring(M * .016, 4, color), { x: from[0], y: from[1], pop: t }); ui.add(l, { t0: t, d0: .1, from: {} }); ui.each(q => l.userData.draw(E.out3(clamp((q - t) / .5)))); return l; }
// The picture itself flies through a cloud: it closes from the spot `at` (-1..1) for p 0..1 and opens again from the middle for p 1..2
// (steam, smoke, gas, dust, flour). In the shot before: ui.each(t => c.userData.set(clamp((t - s.b + .4) / .4), t)), in the next one: set(1 + clamp((t - s.a) / .6), t), each with its own through() added with order: 90
export function through({ at = [.5, .3], dark = '#8fa09a', light = '#dfe8e4' } = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.1, H * 1.1), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { p: { value: 0 }, t: { value: 0 }, at: { value: new THREE.Vector2(...at) }, asp: { value: W / H }, dark: { value: new THREE.Color(dark) }, light: { value: new THREE.Color(light) } }, vertexShader: 'varying vec2 v; void main() { v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 v; uniform float p, t, asp; uniform vec2 at; uniform vec3 dark, light; float h(vec2 q) { vec3 a = fract(vec3(q.xyx) * .1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); } float n(vec2 q) { vec2 i = floor(q), f = fract(q); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
      float balls(vec2 q) { vec2 i = floor(q), f = fract(q); float s = 0.0; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec2 g = vec2(x, y), o = vec2(h(i + g), h(i + g + 31.7)); float d = length(g + .15 + .7 * o - f); s += exp(-14.0 * d * d) * (.7 + .6 * h(i + g + 11.0)); } return 1.0 - exp(-1.5 * s); }
      float puffs(vec2 q) { q += .35 * vec2(n(q * .9 + 3.0), n(q * .9 + 19.0)); return balls(q) * .72 + balls(mat2(.8, .6, -.6, .8) * q * 1.9 + 5.0) * .28; }
      void main() { vec2 q = v * vec2(asp, 1.0); float shut = min(p, 1.0), open = max(p - 1.0, 0.0), zoom = 1.0 - .35 * shut - .45 * open; vec2 o = at * vec2(asp, 1.0); float a, b = puffs(q * 1.9 * zoom + vec2(t * .4, -t * .7)), e = .06, lit = puffs((q + vec2(-e, e)) * 1.9 * zoom + vec2(t * .4, -t * .7)) - b;
        float close = smoothstep(.10, -.16, length(q - o) + (b - .5) * .75 - shut * 2.3 + .22), hole = smoothstep(-.10, .20, length(q * vec2(1.25, 1.0)) + (b - .5) * .80 - open * 1.75 + .10); a = open > 0.0 ? hole : close; if (p <= 0.0 || a < .003) discard;
        vec3 c = mix(dark, light, smoothstep(.15, .75, b)); c += (light * .5 + .1) * clamp(-lit * 1.4, -.22, .6); gl_FragColor = vec4(max(c, 0.0), a); }` }));
  m.frustumCulled = false; m.userData.set = (p, t) => { m.material.uniforms.p.value = p; m.material.uniforms.t.value = t; }; return m;
}
