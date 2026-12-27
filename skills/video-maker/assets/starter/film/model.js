// Parts for the main thing of a film, when it is built: stems, roots, branches, cables (tube), leaves and petals (leaf), many of one kind (crowd), the order of seeds and scales (spiral), a surface that is not plastic (skin).
// Everything is made from its measures again, nothing remembers the picture before: a thing that grows is `swap(mesh, tube(points, r, { to: age(t) }))`. How to work with them: references/built-film.md of the skill.
import * as THREE from 'three';
import { TAU, clamp, lerp, hash } from './util.js';
import { mat } from './set.js';
const V3 = THREE.Vector3, GA = Math.PI * (3 - Math.sqrt(5));   // GA: the golden angle

export const NOISE = `float bh(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float bn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(bh(i), bh(i + vec3(1, 0, 0)), f.x), mix(bh(i + vec3(0, 1, 0)), bh(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(bh(i + vec3(0, 0, 1)), bh(i + vec3(1, 0, 1)), f.x), mix(bh(i + vec3(0, 1, 1)), bh(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
  float bf(vec3 p) { return bn(p) * .5 + bn(p * 2.1 + 7.0) * .3 + bn(p * 4.3 + 19.0) * .2; }`;

// A surface with patches of two colours, small spots, fine grain that is felt too (bump), a drier edge, and a little difference from one thing to the next in a crowd.
// scale: patches for one unit; it is measured on the thing itself, so it does not swim when the thing moves. userData.u.age 0..1 goes over to the colour `old` (ripe, burnt, rusty, dry), patch by patch
export function skin({ a = '#6d8f3c', b = '#486b2a', spot = null, spots = .25, old = null, edge = null, scale = 1, grain = .14, bump = .02, rough = .55, vary = .16, veins = 0, ...o } = {}) {
  const c = h => ({ value: new THREE.Color(h) }), uniforms = { cA: c(a), cB: c(b), cS: c(spot || a), cO: c(old || a), cE: c(edge || a), sk: { value: new THREE.Vector4(scale, spot ? spots : 0, grain, bump) }, vy: { value: vary }, ed: { value: edge ? 1 : 0 }, vn: { value: veins }, age: { value: 0 } };
  return mat({ color: '#ffffff', roughness: rough, uniforms, ...o, glsl: {
    vert: 'varying vec3 vO; varying vec2 vQ; varying float vSeed;', vmain: `vO = position; vQ = uv; vSeed = 0.0;
      #ifdef USE_INSTANCING
      vSeed = fract(sin(float(gl_InstanceID) * 12.99 + 4.1) * 43758.5);
      #endif`,
    frag: `varying vec3 vO; varying vec2 vQ; varying float vSeed; uniform vec3 cA, cB, cS, cO, cE; uniform vec4 sk; uniform float vy, ed, vn, age; float bHigh; ${NOISE}`,
    color: `vec3 q = vO * sk.x + vSeed * 31.0; float big = bf(q), fine = bn(q * 9.0) * .6 + bn(q * 23.0) * .4, sp = smoothstep(1.0 - sk.y * .55, 1.02 - sk.y * .55 + .04, bn(q * 5.0 + 3.0)); vec3 k = mix(cA, cB, smoothstep(.36, .64, big)); k = mix(k, cS, sp);
      float rib = abs(vQ.x - .5) * 2.0, vein = vn * max(1.0 - smoothstep(.02, .08, rib), (1.0 - smoothstep(.01, .06, abs(fract(vQ.y * 8.0 - rib * 1.3 - .4 * rib * rib) - .5))) * .6 * (1.0 - rib * rib)); k = mix(k, k * 1.35 + .012, vein * .7); k = mix(k, cE, ed * smoothstep(.72, 1.0, rib) * .8);
      k = mix(k, cO, smoothstep(.0, .35, age * 1.35 - big)); k *= 1.0 + (fine - .5) * 2.0 * sk.z; k *= 1.0 + (vSeed - .5) * 2.0 * vy; bHigh = fine * .7 + big * .6 + sp * .5 - vein * .8; diffuseColor.rgb *= k;`,
    rough: 'roughnessFactor = clamp(roughnessFactor + (bHigh - .6) * .25, .06, 1.0);',
    normal: `{ vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float d0 = dot(px, r1); normal = normalize(abs(d0) * normal - sign(d0) * (dFdx(bHigh) * r1 + dFdy(bHigh) * r2) * sk.w / sk.x); }` } });
}
const net = (nu, nv, at) => { const P = [], U = [], I = [], v = new V3(); for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { at(i / nu, j / nv, v); P.push(v.x, v.y, v.z); U.push(j / nv, i / nu); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, c = a + nv + 1; I.push(a, a + 1, c, a + 1, c + 1, c); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g; };

// A round line through points [[x, y, z], …]. r: number or r(u); to: how much of it has grown, its tip stays pointed; knots: small swellings, as twigs and bamboo have them
export function tube(points, r = .1, { to = 1, n = 80, m = 14, tip = .06, knots = 0 } = {}) {
  const c = new THREE.CatmullRomCurve3(points.map(p => new V3(...p)), false, 'centripetal'), N = Math.max(4, Math.round(n * clamp(to, .02, 1))), K = clamp(to, .02, 1), R = typeof r === 'function' ? r : () => r, P = [], T = [], X = []; let x = new V3();
  for (let i = 0; i <= N; i++) { P.push(c.getPoint(i / N * K)); T.push(c.getTangent(i / N * K).normalize()); if (!i) x.set(1, 0, 0).cross(T[0]).lengthSq() < .01 ? x.set(0, 0, 1) : x.set(1, 0, 0); x = x.clone().addScaledVector(T[i], -x.dot(T[i])).normalize(); X.push(x); }
  const y = new V3(), g = net(N, m, (u, v, o) => { const i = Math.round(u * N), s = u * K, a = v * TAU, q = R(s) * Math.sqrt(clamp((K - s) / tip, 0, 1)) * (1 + (knots ? .22 * Math.pow(Math.abs(Math.cos(s * knots * Math.PI)), 24) : 0)); y.crossVectors(T[i], X[i]); o.copy(P[i]).addScaledVector(X[i], Math.cos(a) * q).addScaledVector(y, Math.sin(a) * q); });
  const N3 = g.attributes.normal, w = m + 1, a = new V3(); for (let i = 0; i <= N; i++) { a.set(N3.getX(i * w) + N3.getX(i * w + m), N3.getY(i * w) + N3.getY(i * w + m), N3.getZ(i * w) + N3.getZ(i * w + m)).normalize(); N3.setXYZ(i * w, a.x, a.y, a.z); N3.setXYZ(i * w + m, a.x, a.y, a.z); } return g;                 // no seam
}
export const along = (points, u) => { const c = new THREE.CatmullRomCurve3(points.map(p => new V3(...p)), false, 'centripetal'); return { at: c.getPoint(u), dir: c.getTangent(u).normalize() }; };                     // where something sits on a tube

// A leaf or petal: foot at 0, 0, 0, tip towards +z, upper side +y. broad 0..1: where it is widest; fold: how deep the middle lies; droop: how far it bends down (radians); wave: its edge; both sides are drawn (side: THREE.DoubleSide)
export function leaf(L = 1, W = .4, { broad = .42, fold = .25, droop = .8, wave = .04, curl = 0, seed = 0, n = 36, m = 10 } = {}) {
  const pw = Math.log(.5) / Math.log(clamp(broad, .1, .9)), S = 48, Z = [0], Y = [0]; for (let i = 1; i <= S; i++) { const a = droop * Math.pow(i / S, 1.6) - .25 * droop; Z.push(Z[i - 1] + Math.cos(a) * L / S); Y.push(Y[i - 1] - Math.sin(a) * L / S); }
  return net(n, m, (s, v, o) => { const w = W / 2 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(s, .001, .999), pw)), .8) + W * .02 * (1 - s), q = (v - .5) * 2, i = s * S, k = Math.min(S - 1, Math.floor(i)), f = i - k, e = Math.abs(q), roll = curl * e * e;
    o.set(q * w * Math.cos(fold * .6) * (1 - roll * .3), lerp(Y[k], Y[k + 1], f) + e * w * Math.sin(fold) + roll * w + Math.sin(s * 17 + seed * 9 + (q > 0 ? 2 : 0)) * wave * W * e * e, lerp(Z[k], Z[k + 1], f)); });
}
// place i of n in the order of a sunflower, a pine cone, leaves around a stem: angle in radians and how far out (0..1)
export const spiral = (i, n) => ({ a: i * GA, u: Math.sqrt((i + .5) / n), y: (i + .5) / n });

// Many of one kind, drawn in one go. place(i) → { at: [x, y, z], rot: [x, y, z] or look: [x, y, z] (its +z goes there), s: size or [x, y, z], tint: colour }; null = not there. `.userData.set(place)` moves them (for each picture)
export function crowd(geometry, material, n, place, o) {
  const M = new THREE.InstancedMesh(geometry, material, n), d = new THREE.Object3D(), c = new THREE.Color(); M.castShadow = o?.cast ?? true; M.receiveShadow = o?.get ?? true; M.frustumCulled = false;
  M.userData.set = f => { for (let i = 0; i < n; i++) { const p = f(i) || { s: 0 }; d.position.set(...(p.at || [0, 0, 0])); d.rotation.set(0, 0, 0); if (p.look) d.lookAt(d.position.x + p.look[0], d.position.y + p.look[1], d.position.z + p.look[2]); if (p.rot) { d.rotateY(p.rot[1]); d.rotateX(p.rot[0]); d.rotateZ(p.rot[2]); } Array.isArray(p.s) ? d.scale.set(...p.s) : d.scale.setScalar(p.s ?? 1); d.updateMatrix(); M.setMatrixAt(i, d.matrix); M.setColorAt(i, c.set(p.tint || '#ffffff')); }
    M.instanceMatrix.needsUpdate = true; if (M.instanceColor) M.instanceColor.needsUpdate = true; return M; };
  return M.userData.set(place);
}
export const swap = (m, g) => { m.geometry.dispose(); m.geometry = g; return m; };                                                             // a new shape for a mesh, the old one is thrown away
export const some = (i, a, b, k = 0) => lerp(a, b, hash(i * 7.31 + k * 3.17));                                                                 // the irregularity of number i, always the same: some(i, .9, 1.1)
