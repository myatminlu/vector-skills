// The camera of the film: draws one moment many times (small shifts of time, lens, light and pixel) and takes the mean.
// That gives motion blur, depth of field, soft shadows and smooth edges without any trick.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { TAU, clamp, lerp } from './util.js';

export const R = {};                                 // renderer and friends, filled by start()
const V3 = THREE.Vector3;
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

const QUAD = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export function start(canvas) {
  const r = R.r = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  r.setPixelRatio(1); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.localClippingEnabled = true; r.autoClear = true; r.outputColorSpace = THREE.LinearSRGBColorSpace;
  R.pmrem = new THREE.PMREMGenerator(r); R.quadScene = new THREE.Scene(); R.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); R.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); R.quad.frustumCulled = false; R.quadScene.add(R.quad);
  const shader = (frag, u, o = {}) => new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader: frag, uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])), depthTest: false, depthWrite: false, ...o });
  R.add = shader(`varying vec2 vUv; uniform sampler2D map; uniform float k; uniform vec4 xf; uniform float rot, asp, dim; uniform vec3 tint;
    // what lies outside of the picture during a quick change: its edge, drawn out, and softer the farther out it is, else a colourful edge becomes a bar code. A mirror image shows things twice and upside down
    void main() { vec2 p = vUv - .5; p.x *= asp; float c = cos(rot), s = sin(rot); p = mat2(c, s, -s, c) * p; p.x /= asp; p = p / xf.z + .5 - xf.xy; vec2 e = clamp(p, .001, .999), o = abs(p - e); vec3 q = texture2D(map, e).rgb; float far = max(o.x, o.y);
      if (far > .002) { vec2 way = (o.x > o.y ? vec2(0.0, 1.0) : vec2(1.0, 0.0)) * min(.16, .01 + far * .9) / 8.0; for (int i = 1; i <= 8; i++) q += texture2D(map, clamp(e + way * float(i), .001, .999)).rgb + texture2D(map, clamp(e - way * float(i), .001, .999)).rgb; q /= 17.0; }
      gl_FragColor = vec4(min(q, vec3(24.0)) * dim * tint * k, 1.0); }`,
    { map: null, k: 1, xf: new THREE.Vector4(0, 0, 1, 1), rot: 0, asp: .5625, dim: 1, tint: new V3(1, 1, 1) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
  // each copy is softened by its own share of the blur, so a few copies already melt together
  R.soft = shader(`varying vec2 vUv; uniform sampler2D map, deep; uniform vec4 cam; uniform vec2 px; uniform float turn;
    float Z(vec2 p) { float d = texture2D(deep, p).r; return cam.x * cam.y / (cam.y - d * (cam.y - cam.x)); }
    float C(float z) { return min(abs(1.0 / cam.z - 1.0 / z) * cam.w, 40.0); }
    // one single pixel that is far too bright (glass over glass) would become a little ring of white dots: it gets the light of its neighbours
    vec3 T(vec2 p) { vec3 a = min(texture2D(map, p).rgb, vec3(24.0)); if (!(max(a.r, max(a.g, a.b)) < 2.5)) { vec2 e = 2.0 / vec2(textureSize(map, 0)); vec3 n = max(max(texture2D(map, p + vec2(e.x, 0.0)).rgb, texture2D(map, p - vec2(e.x, 0.0)).rgb), max(texture2D(map, p + vec2(0.0, e.y)).rgb, texture2D(map, p - vec2(0.0, e.y)).rgb)); a = min(a, n * 1.3 + .05); if (!(a.r + a.g + a.b < 80.0)) a = vec3(0.0); } return a; }
    void main() { float z = Z(vUv), c = C(z); vec3 s = T(vUv); float w = 1.0;
      if (c > .35 || true) for (int i = 0; i < 10; i++) { float r = sqrt((float(i) + .5) / 10.0), a = float(i) * 2.399963 + turn; vec2 o = vec2(cos(a), sin(a)) * r; float R1 = max(c, 0.0); vec2 q = vUv + o * R1 * px; float zi = Z(q), ci = C(zi); float k = zi > z * 1.02 ? step(.35, c) : clamp(ci - r * R1 + 1.0, 0.0, 1.0); s += T(q) * k; w += k; }
      gl_FragColor = vec4(s / w, 1.0); }`, { map: null, deep: null, cam: new THREE.Vector4(), px: new THREE.Vector2(), turn: 0 });
  R.addO = shader(`varying vec2 vUv; uniform sampler2D map; uniform float k; uniform vec4 xf; uniform float rot, asp;
    void main() { vec2 p = vUv - .5; p.x *= asp; float c = cos(rot), s = sin(rot); p = mat2(c, s, -s, c) * p; p.x /= asp; p = p / xf.z + .5 - xf.xy; vec2 q = step(vec2(0.0), p) * step(p, vec2(1.0)); gl_FragColor = texture2D(map, p) * q.x * q.y * k; }`,
    { map: null, k: 1, xf: new THREE.Vector4(0, 0, 1, 1), rot: 0, asp: .5625 }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
  R.down = shader(`varying vec2 vUv; uniform sampler2D map; uniform vec2 px; uniform float cut; void main() { vec3 c = vec3(0.0); float w = 0.0; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { float k = (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0); vec3 t = texture2D(map, vUv + vec2(x, y) * px).rgb; float l = max(t.r, max(t.g, t.b)); t *= smoothstep(cut, cut + .6, l) * step(.0001, cut) + step(cut, .0001); c += t * k; w += k; } gl_FragColor = vec4(c / w, 1.0); }`, { map: null, px: new THREE.Vector2(), cut: 0 });
  R.up = shader(`varying vec2 vUv; uniform sampler2D map, low; uniform vec2 px; uniform float mixer; void main() { vec3 c = vec3(0.0); float w = 0.0; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { float k = (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0); c += texture2D(low, vUv + vec2(x, y) * px).rgb * k; w += k; } gl_FragColor = vec4(mix(texture2D(map, vUv).rgb, c / w, mixer), 1.0); }`, { map: null, low: null, px: new THREE.Vector2(), mixer: .6 });
  R.final = shader(`varying vec2 vUv; uniform sampler2D map, glow, top; uniform float bloom, vig, grain, seed, sat, con, expo, flip, fade, ca, asp; uniform vec3 lift, gain, flash; uniform vec2 size; uniform float wet, wt, dry;
    float d_y(float y) { return y > 0.0 ? .62 : .95; }                                 // a drop is longer above than below
    float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    vec3 shoulder(vec3 x) { const float a = .62; return mix(x, a + (1.0 - a) * (1.0 - exp(-(x - a) / (1.0 - a))), step(a, x)); }
    // water over the lens (grade: { wet: 0..1.2 how high it stands, wt: second, dry: 0..1 how far a cloth has wiped from the right }): the picture swims, only the words stay sharp
    float wn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
    vec3 swim(vec2 p) {
      float line = wet * 1.22 - .10 + .030 * sin(p.x * 6.0 + wt * 3.1) + .016 * sin(p.x * 14.0 - wt * 4.3) + .06 * (wn(vec2(p.x * 3.0, wt * .7)) - .5), in0 = smoothstep(line + .003, line - .003, p.y), near = exp(-abs(p.y - line) * 46.0), soft = in0 * smoothstep(line, line - .25, p.y);
      vec2 q = p * vec2(asp, 1.0) * 5.5, o = (vec2(wn(q + vec2(wt * .9, -wt * .6)), wn(q * 1.1 + vec2(9.0, wt * 1.0))) - .5) * .085 * in0; o.y -= .05 * near * in0; float shine = 0.0, body = in0;
      for (int i = 0; i < 7; i++) { float k = float(i), born = h(vec2(k, 3.0)) * .5, a = clamp((wet - .12 - born * .5) * 5.0, 0.0, 1.0); if (a <= 0.0) continue; float fall = fract(wt * (.16 + .13 * h(vec2(k, 5.0))) + h(vec2(k, 7.0))); vec2 c = vec2(.07 + .86 * h(vec2(k, 1.0)) + .02 * sin(wt * 2.0 + k), 1.08 - 1.2 * fall * fall), d = (p - c) * vec2(asp, d_y(p.y - c.y)); float r = (.022 + .026 * h(vec2(k, 9.0))) * a, l = length(d) / r, m = smoothstep(1.0, .88, l); o += -(p - c) * 1.55 * m * (1.0 - in0); shine += m * (smoothstep(.34, .18, length(d / r - vec2(-.30, .36))) + .55 * smoothstep(.70, .98, l)) * (1.0 - in0 * .6); body = max(body, m); }
      vec3 c = vec3(0.0); float w = 0.0; for (int i = 0; i < 14; i++) { float r = sqrt((float(i) + .5) / 14.0), a = float(i) * 2.399963; c += texture2D(map, clamp(p + o + vec2(cos(a), sin(a) * asp) * r * .030 * soft, .002, .998)).rgb; w += 1.0; }
      c /= w; c = mix(c, c * vec3(.86, 1.02, 1.08) + vec3(.004, .020, .028), body); return c + vec3(.75, .95, 1.0) * (.55 * near * smoothstep(line - .03, line, p.y) * step(p.y, line + .006) + shine * .6); }
    vec3 pick(vec2 p) { vec2 d = (p - .5) * ca; return vec3(texture2D(map, p + d).r, texture2D(map, p).g, texture2D(map, p - d).b); }
    void main() { vec2 p = vec2(vUv.x, mix(vUv.y, 1.0 - vUv.y, flip)); vec3 c = ca > 0.0 ? pick(p) : texture2D(map, p).rgb; if (wet > 0.0 && p.x < 1.0 - dry) c = swim(p); c += texture2D(glow, p).rgb * bloom; c *= expo;
      vec2 q = (p - .5) * vec2(asp, 1.0) / max(asp, 1.0) * 1.25; float d = dot(q, q); c *= 1.0 - vig * smoothstep(.10, .78, d);
      float l = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(l), c, sat), 0.0); c = c * gain + lift * (1.0 - min(c, 1.0)) * .1; c = shoulder(c); c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - .055, step(.0031308, c)); c = mix(c, c * c * (3.0 - 2.0 * c), con);
      vec3 e = mix(c / 12.92, pow((max(c, 0.0) + .055) / 1.055, vec3(2.4)), step(.04045, c)); vec4 o = texture2D(top, p); e = e * (1.0 - min(o.a, 1.0)) + o.rgb; e = mix(e, flash, fade); c = mix(e * 12.92, 1.055 * pow(max(e, 1e-5), vec3(1.0 / 2.4)) - .055, step(.0031308, e));
      vec2 g = floor(p * size); float n = h(g + seed * 61.7) + h(g * 1.31 + seed * 17.3 + 9.1) - 1.0; c += n * grain * (1.0 - .6 * l); gl_FragColor = vec4(c + (h(g + 3.7 + seed) - .5) / 255.0, 1.0); }`,
    { map: null, glow: null, top: null, bloom: .12, vig: .5, grain: .03, seed: 0, sat: 1, con: .15, expo: 1, flip: 0, fade: 0, ca: 0, asp: .5625, lift: new V3(), gain: new V3(1, 1, 1), flash: new V3(), size: new THREE.Vector2(1080, 1920), wet: 0, wt: 0, dry: 0 });
  return R;
}
export function size(w, h) {
  if (R.w === w && R.h === h) return; R.w = w; R.h = h; R.r.setSize(w, h, false); for (const k of ['scene', 'soft1', 'sum', 'out', 'over', 'mid', 'sumO']) R[k]?.dispose(); R.g?.forEach(x => x.dispose()); R.b?.forEach(x => x.dispose());
  const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  R.scene = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, samples: 0 }); R.scene.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); R.soft1 = new THREE.WebGLRenderTarget(w, h, o); R.over = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true }); R.mid = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true }); R.sumO = new THREE.WebGLRenderTarget(w, h, { ...o, type: THREE.FloatType }); R.sum = new THREE.WebGLRenderTarget(w, h, { ...o, type: THREE.FloatType }); R.out = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
  R.g = []; R.b = []; for (let i = 1; i <= 7; i++) { const q = [Math.max(2, w >> i), Math.max(2, h >> i)]; R.g.push(new THREE.WebGLRenderTarget(...q, o)); R.b.push(new THREE.WebGLRenderTarget(...q, o)); }
}
const pass = (mat, to) => { R.quad.material = mat; R.r.setRenderTarget(to); R.r.render(R.quadScene, R.quadCam); };

// ---------------------------------------------------------------- light of a real sky
const TEX = new THREE.TextureLoader(), HDR = new HDRLoader();
export const texture = (url, { srgb = true, repeat = false, aniso = 8, mip = true } = {}) => new Promise((ok, no) => TEX.load(url, t => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; if (!mip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } ok(t); }, undefined, () => no(new Error('no picture ' + url))));
// a studio that is painted by numbers: dark walls and soft boxes with clear edges. What shines (a pearl, metal, glass, a wet leaf, a tooth, a phone) shows its shape by what it mirrors, and a photographed room mostly gives it only a grey shimmer.
// lamps: { at: [x, y, z] where it stands (seen from a camera at az 90: x to the right, y up, z towards it), size: [w, h] as parts of its distance, color, power, edge }. The first one is the key: it also throws the shadow
export const LAMPS = [{ at: [-.52, .70, .52], size: [.42, .34], color: '#fff3e2', power: 9 }, { at: [.92, .12, .30], size: [.16, .85], color: '#cfe9ff', power: 3.4 }, { at: [-.85, -.25, -.35], size: [.5, .8], color: '#ffc9b4', power: 1.6 }];
export function studio({ walls = ['#16262b', '#6f8389'], floor = '#4a3a33', lamps = LAMPS } = {}, W = 512, H = 256) {
  const D = new Float32Array(W * H * 4), rgb = c => { const q = new THREE.Color(c); return [q.r, q.g, q.b]; }, A = rgb(walls[0]), B = rgb(walls[1]), F = rgb(floor), st = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
  const L = lamps.map(l => { const k = new V3(...l.at).normalize(), u = new V3(0, 1, 0).cross(k); if (u.lengthSq() < 1e-6) u.set(1, 0, 0); u.normalize(); return { k, u, v: k.clone().cross(u), s: l.size, e: l.edge ?? .035, c: rgb(l.color ?? '#ffffff').map(x => x * (l.power ?? 4)) }; }), d = new V3();
  for (let y = 0, i = 0; y < H; y++) { const v = (y + .5) / H * Math.PI, up = Math.cos(v), hi = st(-.5, 1, up), lo = st(.1, -1, up); for (let x = 0; x < W; x++, i += 4) { const a = ((x + .5) / W - .5) * TAU; d.set(Math.sin(v) * Math.cos(a), up, Math.sin(v) * Math.sin(a)); for (let c = 0; c < 3; c++) D[i + c] = lerp(A[c], B[c], hi) + F[c] * lo; D[i + 3] = 1;
    for (const l of L) { const z = d.dot(l.k); if (z <= 0) continue; const m = st(l.s[0] + l.e, l.s[0] - l.e, Math.abs(d.dot(l.u) / z)) * st(l.s[1] + l.e, l.s[1] - l.e, Math.abs(d.dot(l.v) / z)); if (m > 0) for (let c = 0; c < 3; c++) D[i + c] += l.c[c] * m; } } }
  const t = new THREE.DataTexture(D, W, H, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.flipY = true; t.colorSpace = THREE.LinearSRGBColorSpace; t.needsUpdate = true; t.userData = { key: { dir: L[0].k, col: L[0].c.map(x => x * .26) } }; return t;
}
// reads the sky: where the sun is, how strong, and 256 directions of the rest of the light. from: a photo (address), or a painted studio
export async function sky(from, { sunClip = 14, n = 128 } = {}) {
  HDR.setDataType(THREE.FloatType); const t = from.isTexture ? from : await HDR.loadAsync(from), { width: W, height: H, data: D } = t.image; const ch = D.length / (W * H);
  const lum = new Float32Array(W * H); let best = 0; for (let i = 0; i < W * H; i++) lum[i] = .2126 * D[i * ch] + .7152 * D[i * ch + 1] + .0722 * D[i * ch + 2];
  const dir = (x, y) => { const v = (y + .5) / H * Math.PI, u = ((x + .5) / W - .5) * TAU; return new V3(Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)); };
  // the sun: all light above the clip
  const sun = { dir: new V3(), col: [0, 0, 0] }, rest = new Float32Array(W * H); let sw = 0; const up = [0, 0, 0];
  for (let y = 0; y < H; y++) { const sa = Math.sin((y + .5) / H * Math.PI) * (Math.PI / H) * (TAU / W); for (let x = 0; x < W; x++) { const i = y * W + x, l = lum[i], k = l > sunClip ? sunClip / l : 1; if (k < 1) { const e = (1 - k) * sa; for (let c = 0; c < 3; c++) sun.col[c] += D[i * ch + c] * e; const d = dir(x, y); sun.dir.addScaledVector(d, l * e); sw += l * e; } rest[i] = l * k * sa; } }
  if (sw) sun.dir.normalize(); sun.power = sw; const key = t.userData.key; if (key) { sun.dir.copy(key.dir); sun.col = key.col; }
  // cumulative table, light from below counts a little (the ground gives it back)
  const cdf = new Float64Array(W * H); let a = 0; for (let y = 0; y < H; y++) { const el = Math.cos((y + .5) / H * Math.PI), wgt = el > 0 ? .35 + .65 * el : 0; for (let x = 0; x < W; x++) { a += rest[y * W + x] * wgt; cdf[y * W + x] = a; } }
  const rays = []; for (let k = 0; k < n; k++) { const q = (k + .5) / n * a; let lo = 0, hi = W * H - 1; while (lo < hi) { const m = (lo + hi) >> 1; cdf[m] < q ? lo = m + 1 : hi = m; } const x = lo % W, y = Math.floor(lo / W), el = Math.cos((y + .5) / H * Math.PI), i = lo * ch, l = Math.max(1e-6, lum[lo]); rays.push({ dir: dir(x, y), col: [D[i] / l, D[i + 1] / l, D[i + 2] / l].map(v => v * a / (.35 + .65 * el)) }); }
  const env = R.pmrem.fromEquirectangular(Object.assign(t, { mapping: THREE.EquirectangularReflectionMapping })).texture; t.dispose();
  return { env, sun, rays };
}

// ---------------------------------------------------------------- one frame
// shot(t) -> { scene, camera, focus, lens, sun, xf, grade ... }; the scene moves itself for the time t it is given
const jit = [];
export async function frame(film, t, { n = 16, fps = 30, shutter = .5, flip = 0, seed = 0 } = {}) {
  const r = R.r, asp = R.w / R.h; while (jit.length < n) { const i = jit.length + 1; jit.push([halton(i, 2), halton(i, 3), halton(i, 5), halton(i, 7)]); }
  await film.prepare?.(t); shutter = film.shutter?.(t) ?? shutter; n = Math.round(n * (film.samples?.(t) ?? 1)); while (jit.length < n) { const i = jit.length + 1; jit.push([halton(i, 2), halton(i, 3), halton(i, 5), halton(i, 7)]); } r.setRenderTarget(R.sum); r.setClearColor(0, 0); r.clear(); r.setRenderTarget(R.sumO); r.clear(); let last;
  const mO = film.moving?.(t) ? n : Math.min(n, 8), shake = (c, a, b) => { c.updateProjectionMatrix(); const e = c.projectionMatrix.elements; e[12] += (a - .5) * 2 / R.w; e[13] += (b - .5) * 2 / R.h; };
  for (let k = 0; k < n; k++) {
    const [a, b, c, d] = jit[k], tk = t + (((k + .5) / n) - .5) * shutter / fps, s = last = film.at(tk, k, n); if (!s) continue; const cam = s.camera; cam.aspect = asp; cam.updateProjectionMatrix();
    // the lens: the camera moves on a small disc and keeps looking through the plane that is sharp
    const keepP = cam.position.clone(), keepQ = cam.quaternion.clone(); cam.updateMatrixWorld();
    if (s.lens) { const rad = Math.sqrt((k * .6180339887 + .5) % 1) * s.lens, an = k * 2.399963 + (seed % 7) * 0, x = Math.cos(an) * rad, y = Math.sin(an) * rad, right = new V3().setFromMatrixColumn(cam.matrixWorld, 0), upv = new V3().setFromMatrixColumn(cam.matrixWorld, 1); cam.position.addScaledVector(right, x).addScaledVector(upv, y); const e = cam.projectionMatrix.elements, f = s.focus; e[8] -= x * e[0] / f; e[9] -= y * e[5] / f; }
    const e = cam.projectionMatrix.elements; e[8] += (a - .5) * 2 / R.w; e[9] += (b - .5) * 2 / R.h; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld(true);
    s.light?.(k, n, c, d); r.setRenderTarget(R.scene); r.setClearColor(s.clear ?? 0, 1); r.clear(); r.render(s.scene, cam);
    let img = R.scene.texture; if (s.lens) { const u = R.soft.uniforms; u.map.value = img; u.deep.value = R.scene.depthTexture; u.cam.value.set(cam.near, cam.far, s.focus, s.lens * cam.projectionMatrix.elements[0] * R.w / 2 * 1.25 / Math.sqrt(n)); u.px.value.set(1 / R.w, 1 / R.h); u.turn.value = k * 1.7; pass(R.soft, R.soft1); img = R.soft1.texture; }
    cam.position.copy(keepP); cam.quaternion.copy(keepQ);
    const u = R.add.uniforms, x = s.xf || {}; u.map.value = img; u.k.value = 1 / n; u.xf.value.set(x.x || 0, x.y || 0, x.s ?? 1, 1); u.rot.value = x.r || 0; u.asp.value = asp; u.dim.value = x.dim ?? 1; r.autoClear = false; pass(R.add, R.sum); r.autoClear = true;
    if (s.over && Math.floor(k * mO / n) !== Math.floor((k - 1) * mO / n)) { shake(s.over.camera, a, b); r.setRenderTarget(R.over); r.setClearColor(0, 0); r.clear(); r.render(s.over.scene, s.over.camera); const v = R.addO.uniforms, y = s.overXf || {}, moved = y.x || y.y || y.r || (y.s ?? 1) !== 1; let top = R.over; v.asp.value = asp; v.map.value = R.over.texture; r.autoClear = false;
      // the spoken words lie over the signs, also while these move: two layers that are only added would lose the dark edge of the words
      if (moved) { top = R.mid; r.setRenderTarget(top); r.clear(); v.k.value = 1; v.xf.value.set(y.x || 0, y.y || 0, y.s ?? 1, 1); v.rot.value = y.r || 0; pass(R.addO, top); }
      if (s.hud) { shake(s.hud.camera, a, b); r.setRenderTarget(top); r.clearDepth(); r.render(s.hud.scene, s.hud.camera); }
      v.map.value = top.texture; v.k.value = 1 / mO; v.xf.value.set(0, 0, 1, 1); v.rot.value = 0; pass(R.addO, R.sumO); r.autoClear = true; }
  }
  // glow
  const g = last?.grade || {}; let src = R.sum.texture, sw = R.w, sh = R.h; for (let i = 0; i < R.g.length; i++) { const u = R.down.uniforms; u.map.value = src; u.px.value.set(1 / sw, 1 / sh); u.cut.value = i ? 0 : g.cut ?? .75; pass(R.down, R.g[i]); src = R.g[i].texture; sw = R.g[i].width; sh = R.g[i].height; }
  let low = R.g[R.g.length - 1].texture; for (let i = R.g.length - 2; i >= 0; i--) { const u = R.up.uniforms; u.map.value = R.g[i].texture; u.low.value = low; u.px.value.set(1 / R.g[i + 1].width, 1 / R.g[i + 1].height); u.mixer.value = g.spread ?? .72; pass(R.up, R.b[i]); low = R.b[i].texture; }
  const f = R.final.uniforms; f.map.value = R.sum.texture; f.glow.value = low; f.top.value = R.sumO.texture; f.bloom.value = g.bloom ?? .35; f.vig.value = g.vig ?? .45; f.grain.value = g.grain ?? .016; f.seed.value = seed % 997; f.sat.value = g.sat ?? 1; f.con.value = g.con ?? .18; f.expo.value = g.expo ?? 1; f.flip.value = flip; f.fade.value = g.fade || 0; f.ca.value = g.ca || 0; f.wet.value = g.wet || 0; f.wt.value = g.wt || 0; f.dry.value = g.dry || 0; f.asp.value = asp; f.lift.value.set(...(g.lift || [0, 0, 0])); f.gain.value.set(...(g.gain || [1, 1, 1])); f.flash.value.set(...(g.flash || [0, 0, 0])); f.size.value.set(R.w, R.h);
  pass(R.final, flip ? R.out : null);
}
export const pixels = buf => { R.r.readRenderTargetPixels(R.out, 0, 0, R.w, R.h, buf); return buf; };
