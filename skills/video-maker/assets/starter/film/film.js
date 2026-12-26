// The film: puts the scenes one after the other, with their words, the bar of the chapters and the moves from shot to shot.
import * as THREE from 'three';
import { clamp, lerp, smooth, E } from './util.js';
import { Stage, Board } from './stage.js';
import { Words, label, box, WHITE, INK, ACCENT, pale, tidy } from './kit.js';
import { CFG, W, H, HW, HH, COLOR } from './config.js';
import { clock } from './clock.js';
const UP = H > W, SAFE = UP ? { x: HW - 60, top: HH * (CFG.advert ? .72 : .83), bottom: -HH * (CFG.advert ? .3 : .69) } : { x: HW * .93, top: HH * .92, bottom: -HH * .90 }, SIDE = UP ? HW - W * .102 : HW;                                      // where words are not covered by the app that shows the video

// how one shot leaves (p 0..1) and the next one comes (q 0..1)
const go = (o, i, out, inn) => ({ o, i, out, inn });
const VIA = {
  cut: go(0, 0, () => ({}), () => ({})),
  zoom: go(.26, .5, p => ({ s: 1 + 1.7 * E.in3(p) }), q => ({ s: lerp(.66, 1, E.out4(q)) })), pull: go(.24, .5, p => ({ s: lerp(1, .6, E.in3(p)) }), q => ({ s: lerp(1.9, 1, E.out4(q)) })),
  whipL: go(.22, .46, p => ({ x: -E.in3(p) * .9 }), q => ({ x: (1 - E.out4(q)) * .9 })), whipR: go(.22, .46, p => ({ x: E.in3(p) * .9 }), q => ({ x: -(1 - E.out4(q)) * .9 })),
  whipU: go(.22, .46, p => ({ y: E.in3(p) * .8 }), q => ({ y: -(1 - E.out4(q)) * .8 })), whipD: go(.22, .46, p => ({ y: -E.in3(p) * .8 }), q => ({ y: (1 - E.out4(q)) * .8 })),
  spin: go(.26, .55, p => ({ s: 1 + 1.2 * E.in3(p), r: -.55 * E.in3(p) }), q => ({ s: lerp(.6, 1, E.out4(q)), r: .5 * (1 - E.out4(q)) })),
  flash: go(0, .5, () => ({}), q => ({ fade: .8 * (1 - E.out3(q)), flash: [1, .97, .9] })), dip: go(.4, .7, p => ({ fade: E.io2(p) }), q => ({ fade: 1 - E.io2(q) })),
};
// the bar of the chapters: one piece for each, the present one fills up, its name stands below (film.json: "chapters": {scene: name}, "bar": false takes it away)
class Bar {
  constructor(scenes) {
    this.group = new THREE.Group(); this.list = scenes.filter(s => CFG.chapters?.[s.id]); const n = this.list.length, long = Math.min(940, W - 140), gap = 10, w = (long - gap * (n - 1)) / Math.max(1, n); this.group.position.set(-long / 2, UP ? HH * .80 : HH * .90, 0); this.w = w;
    this.p = this.list.map((s, i) => { const back = box(w, 9, INK, { a: .28 }), fill = box(1, 9, ACCENT); back.position.set(i * (w + gap) + w / 2, 0, 0); fill.position.y = 0; fill.renderOrder = 2; this.group.add(back, fill); return { back, fill, x: i * (w + gap) }; }); this.names = {};
  }
  at(t, id, a, dark) {
    this.group.visible = a > .01 && this.list.length > 0 && CFG.bar !== false; if (!this.group.visible) return;
    this.list.forEach((s, i) => { const p = this.p[i], u = clamp((t - s.t0) / (s.t1 - s.t0)); p.fill.visible = u > 0; p.fill.scale.x = Math.max(.001, this.w * u); p.fill.position.x = p.x + this.w * u / 2; p.fill.material.opacity = a; p.back.material.opacity = (dark ? .34 : .28) * a; p.back.material.color.set(dark ? WHITE : INK); });
    const key = id + (dark ? '+' : ''); if (CFG.chapters[id] && !this.names[key]) { const l = label(CFG.chapters[id], 38, { weight: 700, color: dark ? WHITE : INK, shadow: .9, halo: dark ? '0,0,0' : '255,255,255' }); l.position.set(0, -58, 0); this.group.add(this.names[key] = l); }
    for (const k in this.names) { this.names[k].visible = k === key; if (k === key) this.names[k].userData.mat.uniforms.a.value = a; }
  }
}
export default async function () {
  const get = async f => { const r = await fetch(f); return r.ok ? r.json() : null; }, TL = await get('/build/timeline.json'), MADE = await get('/film/scenes/timeline.json') ?? TL, q = new URLSearchParams(location.search), shots = [], lines = [];
  const cam = () => new THREE.OrthographicCamera(-HW, HW, HH, -HH, -3000, 3000), over = { scene: new THREE.Scene(), camera: cam() }, hud = { scene: new THREE.Scene(), camera: cam() }, bar = new Bar(TL.scenes); hud.scene.add(bar.group); const hide = [];
  // the soft dark behind the words
  const SHADE = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { a: { value: 0 }, c: { value: new THREE.Color(1, 1, 1) } }, vertexShader: 'varying vec2 v; void main() { v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 v; uniform float a; uniform vec3 c; void main() { float d = 1.0 - smoothstep(0.0, 1.0, length(v)); gl_FragColor = vec4(c, a * d * d * (3.0 - 2.0 * d)); }' });
  if (q.get('cover')) TL.scenes.push({ id: 'cover', t0: TL.duration + 100, t1: TL.duration + 104, lines: [] });       // the cover is a scene of its own that is not in the film
  for (const { id } of TL.scenes) {
    // a scene knows only the seconds it was written in (made); everything in this file is in seconds of the film, and its clock goes between the two
    const s = TL.scenes.find(x => x.id === id), made = MADE.scenes.find(x => x.id === id) ?? s, c = clock(made, s); let mod; try { mod = await import(`./scenes/${id}.js`); } catch (e) { if (!/fetch|import/i.test(e.message)) throw e; mod = { default: S => S.shot(S.t0, S.t1, { board: async () => () => ({}) }) }; }
    const S = { ...made, L: i => made.lines[i], w: (i, j) => made.lines[i].words.at(j).t, opts: {}, words(i, o) { S.opts[i] = o; return S; }, cutAt: {}, split(i, r) { S.cutAt[i] = r; return S; }, nobar(a, b) { hide.push([c.film(a), c.film(b)]); return S; }, shot(a, b, o) { shots.push({ id: id + shots.filter(x => x.scene === id).length, scene: id, a: c.film(a), b: c.film(b), ta: a, tb: b, clock: c, via: 'cut', ...o }); return S; } };
    mod.default(S); s.lines.forEach((l, i) => { const o = S.opts[i] || {}, r = S.cutAt[i]; if (S.opts[i] === null) return; const A = l.words.filter(w => w.row < r), B = l.words.filter(w => w.row >= r); if (r == null || !A.length || !B.length) return lines.push({ line: l, o, scene: id }); lines.push({ line: { ...l, words: A }, o: { ...o, out: B[0].t - .34 }, scene: id }, { line: { ...l, words: B }, o, scene: id }); });
  }
  shots.sort((a, b) => a.a - b.a); shots.forEach((s, i) => { if (i && s.scene !== 'cover' && Math.abs(shots[i - 1].b - s.a) > .002) console.warn('hole between shots', shots[i - 1].id, shots[i - 1].b, s.id, s.a); });
  // words on footage: heavier, white, with a stronger dark behind them; and the first line of the film stands there from the first picture on, many phones begin without sound. In a wide picture they stand low on the left, one edge for the whole film: the subject is mostly in the middle or on the right
  const left = W > H && shots.some(s => s.filled) ? { align: 'left', x: -W * .445, small: 58, big: 78, gap: 20, max: W * .5 } : {}, own = o => (o.align ?? o.x ?? CFG.words?.align ?? CFG.words?.x) !== undefined;
  for (const [i, l] of lines.entries()) { const a = l.line.words[0].t, place = own(l.o) ? {} : left; if (!shots.some(s => s.filled && s.a < l.line.t1 && s.b > a)) { l.o = { ...place, ...CFG.words, ...l.o }; continue; } l.o = { on: 'dark', by: 'row', small: 74, wSmall: 700, wBig: 800, shadow: .95, dark: .74, hi: COLOR.bright || pale(ACCENT, .84), ...place, ...(i || a > 1.5 ? {} : { from: -.5 }), ...CFG.words, ...l.o }; }
  const cuts = shots.map(s => s.a); for (const [i, l] of lines.entries()) { const cut = cuts.find(c => c > l.line.t1 + .08) ?? 1e9, next = lines[i + 1]?.line.words[0].t ?? 1e9; l.out = Math.min(l.o.out ?? Math.min(l.line.t1 + (l.o.stay ?? .7), cut - .27), next - .3); l.in = l.o.from ?? l.line.words[0].t; l.over = cuts.filter(c => c > l.in - .1 && c < l.out + .2); }
  const idx = t => { let i = shots.length - 1; while (i > 0 && shots[i].a > t + 1e-6) i--; return i; };
  let now = -1, option = {};
  async function open(i) {
    const s = shots[i]; if (s.run) return s; s.ui = new Stage(); s.ui.group.visible = false; over.scene.add(s.ui.group);
    if (s.board) { s.B = new Board(); s.run = await s.board(s.B, s.ui, s); } else s.run = await s.free(s.ui, s); return s;
  }
  function close(i) { const s = shots[i]; if (!s.run) return; s.ui.dispose(); if (s.B) { s.B.dispose(); s.B = null; } s.bye?.(); s.bye = null; s.run = null; s.clips = null; s.heard = null; }
  const move = (t, i) => { const s = shots[i], n = shots[i + 1], a = VIA[s.via], b = n && VIA[n.via]; let r = {}; if (b?.o && t > s.b - b.o) r = b.out(clamp((t - s.b + b.o) / b.o)); else if (a.i && t < s.a + a.i) r = a.inn(clamp((t - s.a) / a.i)); if (s.filled && r.s < 1) r = { ...r, s: 1 }; return r; };                    // footage never gets smaller than the screen: beside it there would only be its drawn-out edge
  return {
    shots, lines, async option(o) { option = o; },
    events() { return { shots: shots.map(s => ({ id: s.id, a: s.a, b: s.b, via: s.via })), lines: lines.map(l => ({ scene: l.scene, words: l.line.words.map(w => ({ t: w.t, big: w.big })) })) }; },
    async log() { const out = []; for (let i = 0; i < shots.length; i++) { const s = await open(i); for (const st of [s.ui, s.B]) if (st) for (const [t, k] of st.log) out.push([s.clock.film(t), k, s.id]); for (const [t, k, name, from, long, gain] of s.heard || []) out.push([s.clock.film(t), k, name, from, long, gain, s.id]); if (s.sfx) for (const [t, k, n, ...x] of s.sfx) out.push([s.clock.film(t), k, ...(n == null ? [] : [typeof n === 'number' && !['note', 'layer'].includes(k) ? s.clock.long(t, n) : n]), ...x, s.id]); if (i > 1) close(i - 2); } return out.sort((a, b) => a[0] - b[0]); },
    async prepare(t) {
      const i = idx(t), s = await open(i); if (i !== now) { now = i; for (let j = 0; j < shots.length; j++) if (Math.abs(j - i) > 1) close(j); tidy(); } for (const x of shots) if (x.run) x.ui.group.visible = x === s;
      const words = option.words !== '0'; for (const l of lines) { const near = words && t > l.in - .3 && t < l.out + .5; if (near && !l.w) { l.w = new Words(l.line, { ...l.o, out: l.out }); l.w.group.traverse(c => c.renderOrder = 5000); const m = l.sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), SHADE.clone()); m.renderOrder = 4000; if ((l.o.on ?? CFG.words?.on) === 'dark') m.material.uniforms.c.value.set(COLOR.shade || '#0a0708'); m.scale.set(Math.max(W * .76, l.w.w * 1.55), l.w.h * 1.9 + 150, 1); const k = { left: .5, right: -.5 }[l.w.q.align] || 0; m.position.set(l.w.q.x + l.w.w * k, l.w.q.y, 0); over.scene.add(m, l.w.group); } else if (!near && l.w) { l.w.dispose(); l.sh.removeFromParent(); l.sh.geometry.dispose(); l.w = null; } }
      for (const c of s.clips || []) await c.seek(s.clock.scene(clamp(t, s.a, s.b - 1e-4))); if (!s.B) s.run(s.clock.scene(t))?.once?.(); s.ui.group.visible = option.ui !== '0'; const id = s.scene, off = Math.max(0, ...hide.map(([a, b]) => smooth(a - .25, a, t) * (1 - smooth(b, b + .35, t)))); const near = lines.find(l => l.scene === id && l.in < s.b && l.out > s.a); bar.at(t, id, option.hud === '0' || !CFG.chapters?.[id] ? 0 : 1 - off, (s.on ?? near?.o.on ?? CFG.words?.on) === 'dark');
    },
    // for tools/layout.py: every text that can be seen at t with the box of its ink, in overlay units; and what must stay free (a scene returns keep: [P.box(thing, name), [x, y, radius, name], ...])
    sceneAt(t) { return shots[idx(t)].id; }, keep() { return shots[now].kept || []; },
    boxes() {
      const out = [], s = shots[now], look = (root, cam, who) => { root.updateMatrixWorld(true); cam.updateMatrixWorld(); const go = (o, own) => {
        if (!o.visible) return; const k = o.userData.ink; if (k && (o.material.uniforms?.a.value ?? o.material.opacity) > .8) { const [hw, hh] = k.size ? k.size.map(v => v / 2) : [.5 - k.px, .5 - k.py], P = [[-hw, -hh], [hw, hh], [-hw, hh], [hw, -hh]].map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(o.matrixWorld).project(cam)), X = P.map(p => p.x * HW), Y = P.map(p => p.y * HH), c = new THREE.Color(k.color).getRGB({}, THREE.SRGBColorSpace); out.push({ text: k.text, own, who, x0: Math.min(...X), x1: Math.max(...X), y0: Math.min(...Y), y1: Math.max(...Y), rgb: [c.r, c.g, c.b].map(v => Math.round(v * 255)), ok: !!o.parent.userData.ok }); }
        for (const c of o.children) go(c, own); }; root.children.forEach((c, i) => go(c, who + i)); };
      look(s.ui.group, over.camera, 'sign'); lines.forEach((l, i) => { if (l.w?.group.visible) look({ updateMatrixWorld: f => l.w.group.updateMatrixWorld(f), children: [l.w.group] }, over.camera, 'words' + i + '-'); }); if (bar.group.visible) look(bar.group, hud.camera, 'bar'); if (s.B) look(s.B.group, s.B.camera, 'board'); const m = Math.min(HH, HW * 4 / 3) - 20, a = s.scene === 'cover' ? { x: HW - 50, top: m, bottom: -m } : SAFE; return out.map(b => ({ ...b, safe: b.x0 > -a.x && b.x1 < a.x && b.y0 > a.bottom && b.y1 < a.top && (s.scene === 'cover' || b.y0 >= 0 || b.x1 < SIDE) }));       // of the cover the lists of the apps show only the middle 3:4
    },
    moving(t) { return Object.keys(move(t, idx(t))).length > 0; }, shutter(t) { return Object.keys(move(t, idx(t))).length ? .9 : .5; }, samples(t) { return Object.keys(move(t, idx(t))).length ? 1.5 : 1; },
    at(t, k, n) {
      const i = now, s = shots[i]; t = clamp(t, s.a, s.b - 1e-4); const u = s.clock.scene(t), r = s.run(u) || {}, m = move(t, i); s.kept = r.keep; for (const l of lines) if (l.w) { l.w.at(t); l.sh.material.uniforms.a.value = (l.o.dark ?? ((l.o.on ?? CFG.words?.on) === 'dark' ? .42 : .36)) * smooth(l.in - .1, l.in + .4, t) * (1 - smooth(l.out, l.out + .26, t)); l.sh.visible = l.sh.material.uniforms.a.value > .002; }
      let f = r; if (s.B) { s.B.at(u); f = { scene: s.B.scene, camera: s.B.look({ t: u, ...(r.cam || {}) }), clear: r.clear }; } r.after?.(); s.ui.at(u);
      const grade = { ...(r.grade || {}) }; if (m.fade) { grade.fade = Math.max(grade.fade || 0, m.fade); grade.flash = m.flash || [0, 0, 0]; } const hold = lines.some(l => l.over.some(c => Math.abs(c - t) < .8)); return { ...f, xf: m, grade, over, hud, overXf: !hold };
    },
  };
}
