// Things made of light, for what nobody can photograph: rays, sparks, glowing balls, a dark space with dust in it.
import * as THREE from 'three';
import { Place } from './set.js';
import { clamp, hash, rng } from './util.js';

let DOT; const dot = () => { if (DOT) return DOT; const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [p, a] of [[0, 1], [.18, .95], [.4, .28], [1, 0]]) g.addColorStop(p, `rgba(255,255,255,${a})`); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return DOT = new THREE.CanvasTexture(c); };
// a ball of light. add: true adds to what is behind (dark places), false lies on it (a bright sky, else it is not seen); gain over 1 makes it bloom
export function spot(color, size = 1, { a = 1, add = true, gain = 1 } = {}) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot(), color: new THREE.Color(color).multiplyScalar(gain), transparent: true, opacity: a, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false })); s.scale.setScalar(size); return s; }
// a straight ray that stands across the view of a camera at az = 90 (the plane z = const). ray.set([x, y, z], [x, y], part 0..1): it grows from the first point to the second
export function beam(color, width = 1, { a = .9, add = true } = {}) {
  const o = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(.5, 0, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(color) }, a: { value: a } }, vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 v; uniform vec3 c; uniform float a; void main() { float d = abs(v.y - .5) * 2.0; gl_FragColor = vec4(c, a * smoothstep(0.0, .04, v.x) * (exp(-d * d * 14.0) + .35 * (1.0 - d) * (1.0 - d))); }' }));
  o.set = (p, q, u = 1) => { const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) * clamp(u); o.position.set(p[0], p[1], p[2] || 0); o.rotation.z = Math.atan2(dy, dx); o.scale.set(Math.max(.001, l), width, 1); o.visible = u > .001; }; return o;
}
// a dark space with dust that drifts; the light on solid things comes from a painted studio, whose boxes they mirror (room: { walls, floor, lamps } for your own, engine.js; or the name of a photographed room). In the shot: P.drift(t), camera at az near 90. Words there: on: 'dark'
export async function space(color = '#061022', { room = 'studio', n = 130, wide = 34, tints = ['#5d8fd8', '#cfe3ff'], ...o } = {}) {
  const P = await Place.make(room, { bg: 0, env: .8, sun: 1.4, ...o }), r = rng(7); P.scene.background = new THREE.Color(color);
  const D = Array.from({ length: n }, (_, i) => ({ m: P.add(spot(tints[i % 4 ? 0 : tints.length - 1], wide * (.0024 + .009 * r() ** 3), { a: .25 + .4 * r() })), x: r() - .5, y: r(), v: .2 + .4 * r(), z: r() - .65 }));
  P.drift = t => D.forEach((d, i) => d.m.position.set(d.x * wide + Math.sin(t * .3 + i) * .015 * wide, ((d.y + t * d.v * .02) % 1 - .5) * wide * 1.5, d.z * wide)); return P;
}
// sparks that leave a point and fade: S.at([x, y, z], seconds since the start), the same for the same second
export function sparks(P, color, { n = 90, size = .8, far = 9, life = 1.3, add = true } = {}) {
  const L = Array.from({ length: n }, () => P.add(spot(color, size, { add })));
  return { list: L, at(p, t, reach = 1) { L.forEach((s, i) => { const a = i * 2.399963, wait = hash(i + 3), k = (t / (life * (.8 + .5 * hash(i))) + wait) % 1, r = far * reach * (.12 + .88 * k); s.visible = t > wait * .3; s.position.set(p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r, (p[2] || 0) + (hash(i + 8) - .5) * r); s.scale.setScalar(size * (.6 + .7 * hash(i + 2)) * (1 - k * .6)); s.material.opacity = 1 - k ** 3; }); } };
}
