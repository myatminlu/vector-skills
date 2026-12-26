// A stage holds things that come, stay and go. Times are seconds of the film.
import * as THREE from 'three';
import { TAU, DEG, clamp, lerp, E, noise, drift } from './util.js';
import { fade, plate } from './kit.js';
import { H, HH, ASP } from './config.js';
const OUT = Math.max(900, ASP * HH * 1.5);
const WAY = {                                                                     // ways to come in: t0, d0, from, ease
  pop: t => ({ t0: t, d0: .55, from: { s: .55 }, ease: E.back }), rise: t => ({ t0: t, d0: .7, from: { y: -70 }, ease: E.out4 }), sink: t => ({ t0: t, d0: .7, from: { y: 70 }, ease: E.out4 }), fade: t => ({ t0: t, d0: .5, from: {}, ease: E.out2 }),
  left: t => ({ t0: t, d0: .8, from: { x: -OUT, a: 1 }, ease: E.out5 }), right: t => ({ t0: t, d0: .8, from: { x: OUT, a: 1 }, ease: E.out5 }), up: t => ({ t0: t, d0: .9, from: { y: -1300, a: 1 }, ease: E.out5 }), down: t => ({ t0: t, d0: .9, from: { y: 1300, a: 1 }, ease: E.out5 }), stamp: t => ({ t0: t, d0: .22, from: { s: 1.9, r: .12 }, ease: E.in2 }), grow: t => ({ t0: t, d0: .9, from: { s: 0, a: 1 }, ease: E.out5 }),
};
export class Stage {
  constructor() { this.group = new THREE.Group(); this.acts = []; this.fns = []; this.n = 0; this.log = []; }
  add(obj, o = {}) {
    if (obj.isMesh) { const g = new THREE.Group(); g.add(obj); g.userData = obj.userData; obj = g; } const w = new THREE.Group(); w.add(obj); this.group.add(w); for (const k in WAY) if (o[k] != null) { this.log.push([o[k], o.sfx ?? k]); o = { ...WAY[k](o[k]), ...o }; }
    const a = { w, obj, x: 0, y: 0, z: 0, s: 1, r: 0, a: 1, t0: null, d0: .5, from: null, t1: null, d1: .28, to: null, ease: E.out4, easeOut: E.in3, float: 0, seed: this.n * 3.7, ...o }; const k = ++this.n; obj.traverse(c => { c.renderOrder = (o.order ?? k) * 10 + Math.min(9, Math.max(0, c.renderOrder)); }); this.acts.push(a); obj.userData.act = a; return obj;
  }
  each(f) { this.fns.push(f); return this; }
  at(t) {
    for (const c of this.acts) {
      const p = c.t0 == null ? 1 : clamp((t - c.t0) / c.d0), q = c.t1 == null ? 0 : clamp((t - c.t1) / c.d1), on = (c.t0 == null || t >= c.t0) && q < 1; c.w.visible = on; if (!on) continue; const e = c.ease(p), f = c.easeOut(q), F = c.from || {}, T = c.to || {}, m = c.mv ? c.mv(t) : {};
      let x = c.x + (F.x || 0) * (1 - e) + (T.x || 0) * f + (m.x || 0), y = c.y + (F.y || 0) * (1 - e) + (T.y || 0) * f + (m.y || 0), r = c.r + (F.r || 0) * (1 - e) + (T.r || 0) * f + (m.r || 0) + (c.spin || 0) * t; const s = c.s * lerp(F.s ?? 1, 1, e) * lerp(1, T.s ?? 1, f) * (m.s ?? 1), a = c.a * lerp(F.a ?? 0, 1, clamp(p * 2.5)) * lerp(1, T.a ?? 0, f) * (m.a ?? 1);
      if (c.float) { x += drift(t, c.seed) * c.float; y += drift(t, c.seed + 5) * c.float; r += drift(t * .8, c.seed + 9) * c.float * .0011; } c.w.position.set(x, y, c.z + (m.z || 0)); c.w.rotation.z = r; c.w.scale.setScalar(Math.max(s, 1e-4)); fade(c.obj, clamp(a)); c.w.visible = a > .003;
    }
    for (const f of this.fns) f(t);
  }
  dispose() { this.group.traverse(c => { c.geometry?.dispose?.(); if (c.userData.own) c.userData.own.dispose?.(); for (const x of [c.userData.tex].flat()) x?.dispose?.(); }); this.group.removeFromParent(); }
}
// flat things and photos one behind the other, seen by a camera that moves a little: 1 unit = 1 pixel at z = 0
export const D0 = HH / Math.tan(15 * DEG);
export class Board extends Stage {
  constructor() { super(); this.scene = new THREE.Scene(); this.scene.add(this.group); this.camera = new THREE.PerspectiveCamera(30, ASP, 200, 30000); }
  static cover(z, k = 1.16) { return H * (D0 - z) / D0 * k; }
  async back(name, { z = -1500, k = 1.16, ...o } = {}) { const p = await plate(name, Board.cover(z, k), { w: Board.cover(z, k) * ASP * 1.12, ...o }); this.add(p, { z, order: 0 }); this.bg = p; return p; }
  look({ x = 0, y = 0, push = 1, rx = 0, ry = 0, r = 0, t = 0, shake = 1 } = {}) {
    const c = this.camera, a = (ry + drift(t, 21) * .7 * shake) * DEG, b = (rx + drift(t, 22) * .5 * shake) * DEG, d = D0 / push; c.position.set(x + Math.sin(a) * Math.cos(b) * d, y + Math.sin(b) * d, Math.cos(a) * Math.cos(b) * d); c.up.set(0, 1, 0); c.lookAt(x, y, 0); c.rotateZ(r * DEG + drift(t, 23) * .002 * shake); return c;
  }
}
