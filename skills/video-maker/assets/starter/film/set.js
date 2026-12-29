// A real place around the things of a shot: a sky or a room (Poly Haven) gives the light, the shadows, the mirror images and the background.
import * as THREE from 'three';
import { TAU, DEG, clamp, curve, drift } from './util.js';
import { sky, studio, texture } from './engine.js';
import { HW, HH, ASP } from './config.js';
const V3 = THREE.Vector3, A = '/assets/', C = THREE.ShaderChunk;
export const FILL = { value: .35 };                                              // how much of the light of the place comes without shadow; the rest comes from the many lamps of one frame
// what each place needs to look right: strength of the sun and of the rest, of the picture behind, and for a sun the colour and height
const LOOK = {
  spiaggia_di_mondello: { col: [3.2, 2.7, 2.1] }, umhlanga_sunrise: { col: [2.6, 1.35, .7], el: 14, sky: 1.15 }, blouberg_sunrise_2: { col: [2.0, 1.45, 1.0], el: 16, sky: 1.2 },
};
const PLACES = new Map();
// name: a photographed room or sky (film.json: rooms), 'studio' (painted, engine.js), or { walls, floor, lamps } for a studio of your own
async function placeOf(from) {
  const own = from === 'studio' ? {} : typeof from === 'object' ? from : null, name = own ? 'studio' + JSON.stringify(own) : from;
  if (PLACES.has(name)) { const p = PLACES.get(name); PLACES.delete(name); PLACES.set(name, p); return p; }
  const p = own ? sky(studio(own)).then(s => ({ ...s, map: null })) : Promise.all([sky(A + `hdri/${name}_2k.hdr`), texture(A + `sky/${name}.jpg`)]).then(([s, map]) => ({ ...s, map })); PLACES.set(name, p);
  if (PLACES.size > 4) { const [k, v] = PLACES.entries().next().value; PLACES.delete(k); v.then(s => { s.map?.dispose(); s.env.dispose(); }); } return p;
}
// two lamps with shadows that jump around within one frame: the sun (a small disc) and the rest of the place
export class Rig {
  constructor(s, { map = 2048 } = {}) {
    Object.assign(this, { s, soft: 1.2, rad: 5, sun: 1, sky: 1, col: s.sun.col, dir: s.sun.dir.clone(), target: new V3() }); this.group = new THREE.Group(); this.a = new THREE.DirectionalLight(0xffffff, 1); this.b = new THREE.DirectionalLight(0xffffff, 1);
    for (const l of [this.a, this.b]) { l.castShadow = true; l.shadow.mapSize.set(map, map); l.shadow.bias = -.0006; l.shadow.normalBias = .012; l.shadow.camera.near = 1; l.shadow.camera.far = 160; this.group.add(l, l.target); }
  }
  apply(k, n, c, d) {
    const far = Math.max(70, this.rad * 3); for (const l of [this.a, this.b]) { const q = l.shadow.camera, r = this.rad; if (q.right !== r) { q.left = q.bottom = -r; q.right = q.top = r; q.far = far * 2.3; q.updateProjectionMatrix(); l.shadow.normalBias = Math.max(.012, r / l.shadow.mapSize.x * 1.6); l.shadow.bias = -.0004; } }
    const a = c * TAU, r = Math.sqrt(d) * this.soft * DEG, z = this.dir, u = new V3(0, 1, 0).cross(z).normalize(), v = z.clone().cross(u), w = z.clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r).normalize();
    this.a.target.position.copy(this.target); this.a.position.copy(this.target).addScaledVector(w, far); this.a.color.setRGB(...this.col); this.a.intensity = this.sun; this.a.visible = this.sun > 0 && w.y > -.05; SUN.dir.value.copy(this.dir); SUN.col.value.set(...this.col).multiplyScalar(this.a.visible ? this.sun : 0);
    const N = this.s.rays.length, q = this.s.rays[Math.floor(((k * 7 % n) + .5 + (c - .5) * .8) / n * N) % N]; this.b.target.position.copy(this.target); this.b.position.copy(this.target).addScaledVector(q.dir, far); this.b.color.setRGB(...q.col); this.b.intensity = this.sky * (1 - FILL.value);
  }
}
// stand: the photo was taken from this height above the ground: what lies below the horizon is laid flat onto y = 0, so that things stand on the grass or sand of the photo instead of hanging before it
export function dome(map, radius = 900) {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { map: { value: map }, gain: { value: 1 }, tint: { value: new V3(1, 1, 1) }, sat: { value: 1 }, lift: { value: 0 }, stand: { value: 0 } },
    vertexShader: 'varying vec3 d, e; void main() { d = position; e = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d, e; uniform sampler2D map; uniform float gain, sat, lift, stand; uniform vec3 tint; void main() { vec3 n = normalize(d); if (stand > 0.0) { n = normalize(e); if (n.y < -1e-4 && cameraPosition.y > 0.0) n = normalize(cameraPosition + n * (cameraPosition.y / -n.y) - vec3(0.0, stand, 0.0)); } n.y += lift; n = normalize(n); vec2 uv = vec2(atan(n.z, n.x) / 6.2831853 + .5, asin(clamp(n.y, -1.0, 1.0)) / 3.14159265 + .5);
      vec2 dx = dFdx(uv), dy = dFdy(uv); if (abs(dx.x) > .5) dx.x = 0.0; if (abs(dy.x) > .5) dy.x = 0.0; vec3 c = textureGrad(map, uv, dx, dy).rgb; float l = dot(c, vec3(.2126, .7152, .0722)); gl_FragColor = vec4(mix(vec3(l), c, sat) * tint * gain, 1.0); }` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), m); s.renderOrder = -10; s.frustumCulled = false; return s;
}
// a material with depth: its light is split as above. spec: share of the glint of the two lamps (0 for metal, glass and lacquer: these mirror the place, and a lamp that jumps would leave spots on them)
const swap = (s, a, b) => { if (!s.includes(a)) console.warn('shader has no', a); return s.replaceAll(a, b); };
// glsl: own code { vert, vmain, frag, color, rough, normal, emit } put into the shader of three.js
// baked: the light on it was worked out before (tools/bake.py, attribute `light`); here only the shadows of what moves are taken away from it, and the mirror light is added
export const LAMP = { value: new V3(1, 1, 1) }, DOOR = { value: new THREE.Vector4(0, -1e5, 0, -1) }, WIDE = { value: 1e5 };               // colour of the light in the lamp; where its door is (x, z) and which way it goes in; half its width
export const SUN = { dir: { value: new V3(0, 1, 0) }, col: { value: new V3() } };
const DIR = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]';
export function mat({ spec = null, env = 1, thru = null, glsl = {}, uniforms = {}, baked = false, ...o } = {}) {
  const { vert = '', vmain = '', frag = '', color = '', rough = '', normal = '', emit = '' } = glsl;
  const m = new THREE.MeshPhysicalMaterial({ roughness: .5, ...o }); spec ??= (o.metalness || 0) > .5 || (o.roughness ?? .5) < .2 || (o.clearcoat || 0) > .3 ? 0 : 1; const U = { uFill: FILL, uSpec: { value: spec }, uEnv: { value: env }, uThru: { value: new V3(...(thru || [0, 0, 0])) }, uLamp: LAMP, uDoor: DOOR, uWide: WIDE, uAo: { value: 1.3 }, ...uniforms }; m.userData.u = U; m.customProgramCacheKey = () => [baked, vert, vmain, frag, color, rough, normal, emit].join('|'); if (baked) Object.assign(U, { uSunDir: SUN.dir, uSunCol: SUN.col });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + vert).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vmain).replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_INSTANCING\nvWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFill, uSpec, uEnv; uniform vec3 uThru; uniform vec3 uLamp; uniform vec4 uDoor; uniform float uWide; varying vec3 vWP;\n' + frag).replace('#include <color_fragment>', '#include <color_fragment>\n' + color).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + rough).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + normal).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + emit)
      .replace('#include <opaque_fragment>', '{ vec2 lq = vWP.xz - uDoor.xy; outgoingLight *= mix(vec3(1.0), uLamp, smoothstep(-8.0, 26.0, dot(lq, uDoor.zw)) * smoothstep(uWide + 8.0, uWide - 8.0, abs(dot(lq, vec2(-uDoor.w, uDoor.z))))); }\n#include <opaque_fragment>').replace('#include <lights_physical_pars_fragment>', swap(swap(swap(C.lights_physical_pars_fragment, 'clearcoatSpecularDirect += ccIrradiance', 'clearcoatSpecularDirect += uSpec * ccIrradiance'), 'reflectedLight.directSpecular += irradiance', 'reflectedLight.directSpecular += uSpec * irradiance'), 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );', '$&\n reflectedLight.directDiffuse += saturate(dot(-geometryNormal, directLight.direction)) * directLight.color * uThru * BRDF_Lambert(vec3(1.0));'))
      .replace('#include <lights_fragment_maps>', swap(swap(C.lights_fragment_maps, 'irradiance += getIBLIrradiance( geometryNormal );', 'irradiance += getIBLIrradiance( geometryNormal ) * uFill;'), 'radiance += iblRadiance;', 'radiance += iblRadiance * uEnv;'));
    if (baked) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 light; varying vec3 vLight;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLight = light * light * 4.0;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLight; uniform vec3 uSunDir, uSunCol; vec3 was, blocked = vec3(0.0); float ao = 1.0;')
        .replace('#include <lights_fragment_begin>', swap(C.lights_fragment_begin, DIR, 'was = directLight.color; ' + DIR).replace('#include <x>', '').replace(/(vDirectionalShadowCoord\[ i \] \) : 1\.0;)/, '$1 blocked += (was - directLight.color) * saturate(dot(smoothN, directLight.direction));').replace('IncidentLight directLight;', 'IncidentLight directLight; vec3 smoothN = normalize(vNormal);\n#ifdef DOUBLE_SIDED\nsmoothN *= faceDirection;\n#endif\n'))
        .replace('#include <lights_fragment_end>', `vec3 wn = inverseTransformDirection(smoothN, viewMatrix), rough0 = getIBLIrradiance(smoothN), full = rough0 + uSunCol * saturate(dot(wn, uSunDir)) + 1e-3; ao = clamp(dot(vLight, vec3(.33)) * PI / dot(full, vec3(.33)) * uAo, 0.0, 1.0); radiance *= ao;
          #ifdef USE_CLEARCOAT
          clearcoatRadiance *= ao;
          #endif
          #include <lights_fragment_end>
          reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vLight * diffuseColor.rgb * (1.0 - blocked / full) * mix(vec3(1.0), clamp(getIBLIrradiance(geometryNormal) / max(rough0, vec3(1e-3)), .4, 1.8), .8);`).replace('uniform float uFill,', 'uniform float uAo, uFill,');
    }
  }; return m;
}
export const toward = az => Math.atan2(Math.cos(az * DEG), Math.sin(az * DEG));                                                                       // turn about y that makes +z look at a camera that stands at az
export const glow = (r, g, b, o = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), toneMapped: false, ...o });       // shines by itself, may be brighter than white
export const mesh = (g, m, { cast = true, get = true, at = null } = {}) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = get; if (at) o.position.set(...at); return o; };
export const catcher = (r = 6, a = .5, y = .002) => mesh(new THREE.CircleGeometry(r, 96).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: a, transparent: true, depthWrite: false }), { cast: false, at: [0, y, 0] });      // an invisible floor that only takes shadows, for things that stand in a photo (Place.make: stand)
export async function ground(name, { size = 40, rep = 8, disp = 0, seg = 1, ...o } = {}) {                                                    // a scanned surface
  const T = await Promise.all(['diff', 'nor', 'rough'].map(k => texture(A + `tex/${name}_${k}.jpg`, { srgb: k === 'diff', repeat: true }))); for (const t of T) t.repeat.set(rep, rep); const g = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2), m = mesh(g, mat({ map: T[0], normalMap: T[1], roughnessMap: T[2], roughness: 1, ...o }), { cast: false }); m.userData.tex = T; return m;
}

// solid things among the flat photos of a board: the light of a place, no lamps. 1 unit of the thing = k pixels
export async function lit(B, name, { env = 1, turn = 0 } = {}) { const s = await placeOf(name); B.scene.environment = s.env; B.scene.environmentIntensity = env; B.scene.environmentRotation.y = turn; B.each(() => { FILL.value = 1; }); return B; }
export function solid(o, k = 1) { const g = new THREE.Group(); g.add(o); o.scale.multiplyScalar(k); o.traverse(c => { for (const m of [c.material].flat()) if (m) m.transparent = true; }); return g; }

export class Place {
  static async make(name, { sun = 1, sky = 1, bg = 1, sat = 1, tint = [1, 1, 1], soft = 1.2, env = 1, lift = 0, stand = 0, fill = .35, dir = null, col = null, map = 2048, fog = null } = {}) {
    const P = new Place(), s = await placeOf(name), L = LOOK[name] || {}; P.s = s; P.fill = fill; P.scene = new THREE.Scene(); P.camera = new THREE.PerspectiveCamera(30, ASP, .05, 3000); P.scene.environment = s.env; P.scene.environmentIntensity = env; P.dome = dome(s.map); const u = P.dome.material.uniforms; u.gain.value = bg * (L.bg ?? 1); u.sat.value = sat; u.tint.value.set(...tint); u.lift.value = lift; u.stand.value = stand; if (bg > 0 && s.map) P.scene.add(P.dome);
    const r = P.rig = new Rig(s, { map }); P.scene.add(r.group); r.sun = sun * (L.sun ?? 1); r.sky = sky * (L.sky ?? 1); r.soft = soft; r.col = col || L.col || s.sun.col; const d = r.dir; if (dir) d.set(...dir).normalize(); else if (L.el != null) { const h = Math.hypot(d.x, d.z) || 1; d.set(d.x / h * Math.cos(L.el * DEG), Math.sin(L.el * DEG), d.z / h * Math.cos(L.el * DEG)); } if (fog) P.scene.fog = new THREE.FogExp2(...fog); P.sunAz = Math.atan2(d.z, d.x) / DEG; return P;
  }
  add(...o) { this.scene.add(...o); return o[0]; }
  // from d away: az goes around, el up; up and side move the thing in the picture (parts of its height and width)
  look(t, { az = 0, el = 8, d = 10, at = [0, 0, 0], fov = 30, roll = 0, shake = 1, lens = 0, focus = null, rad = null, side = 0, up = 0 } = {}) {
    const c = this.camera, a = (az + drift(t, 1) * .8 * shake) * DEG, e = clamp(el + drift(t, 2) * .5 * shake, -89, 89) * DEG, T = new V3(...at); c.fov = fov; c.position.set(T.x + Math.cos(a) * Math.cos(e) * d, T.y + Math.sin(e) * d, T.z + Math.sin(a) * Math.cos(e) * d); c.up.set(0, 1, 0); if (Math.abs(el) > 80) c.up.set(-Math.cos(a) * Math.sign(el), 0, -Math.sin(a) * Math.sign(el)); c.lookAt(T);
    if (side || up) { const f = 2 * d * Math.tan(fov * DEG / 2); c.translateX(-side * f * ASP); c.translateY(-up * f); } if (roll) c.rotateZ(roll * DEG); c.near = Math.max(.004, d * .03); c.far = 3000; { const l = this.lamp || [1, 1, 1, -1e5]; LAMP.value.set(l[0], l[1], l[2]); if (l.length > 4) DOOR.value.set(l[3], l[4], l[5], l[6]), WIDE.value = l[7]; else DOOR.value.set(0, l[3], 0, -1), WIDE.value = 1e5; } this.rig.target = T; this.rig.rad = rad ?? Math.max(1, d * Math.tan(fov * DEG / 2) * 1.3); FILL.value = this.fill; c.aspect = ASP; c.updateProjectionMatrix(); c.updateMatrixWorld(true);
    return { scene: this.scene, camera: c, focus: focus ?? d, lens, light: (k, n, a, b) => this.rig.apply(k, n, a, b) };
  }
  // one shot, several views: the camera travels through them without a cut (into the thing, around it, out again): P.fly(t, [[S.t0, { az: 40, d: 12 }], [S.w(1, 2), { d: 1.4, at: [0, .6, 0] }]]). What a view does not say stays as it was in the one before; the same view twice = it waits there
  fly(t, keys, more = {}) {
    let was = { az: 0, el: 8, d: 10, at: [0, 0, 0], fov: 30, roll: 0, lens: 0, side: 0, up: 0 }; const K = keys.map(([s, v]) => [s, was = { ...was, ...v }]), way = f => curve(K.map(([s, v]) => [s, f(v)]))(t), o = {};
    for (const k in was) if (k !== 'at' && K.every(([, v]) => typeof v[k] === 'number')) o[k] = k === 'd' ? Math.exp(way(v => Math.log(v.d))) : way(v => v[k]); o.at = [0, 1, 2].map(i => way(v => v.at[i])); return this.look(t, { ...o, ...more });
  }
  on(p) { const v = (p.isVector3 ? p.clone() : new V3(...p)).project(this.camera); return { x: v.x * HW, y: v.y * HH }; }                                // where a point of the place is on the picture
  // for keep of a shot: where a thing is in the picture. tools/layout.py tells when a word lies on it and when it is cut off at the edge. whole: false = it may be cut off
  box(o, name = 'the subject', { whole = true } = {}) { this.scene.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o); if (b.isEmpty()) return { name, x0: 0, x1: 0, y0: 0, y1: 0, whole: false }; const X = [], Y = []; for (let i = 0; i < 8; i++) { const v = this.on([i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z]); X.push(v.x); Y.push(v.y); } return { name, x0: Math.min(...X), x1: Math.max(...X), y0: Math.min(...Y), y1: Math.max(...Y), whole }; }
  // the materials are not thrown away: with the last one of a kind its shader would go too, and the next shot would have to build it again (many seconds)
  dispose() { this.scene.traverse(c => { if (!c.geometry?.userData.keep) c.geometry?.dispose?.(); if (c.isInstancedMesh) c.dispose(); c.shadow?.dispose?.(); c.userData.tex?.forEach?.(t => t.dispose()); }); }
}

// thin glass (or clear plastic): almost nothing where you look straight through it, bright at its edges, as real glass is. tint: colour of its edge
export const glass = ({ tint = '#dfeef2', clear = .07, edge = .80, power = 2.6, ...o } = {}) => { const m = mat({ color: tint, roughness: .04, spec: 0, env: 1.3, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uClear: { value: clear }, uEdge: { value: edge }, uPow: { value: power } }, ...o, glsl: { frag: 'uniform float uClear, uEdge, uPow;', normal: 'diffuseColor.a = mix(uClear, uEdge, pow(1.0 - abs(dot(normal, normalize(vViewPosition))), uPow));' } }); return m; };
