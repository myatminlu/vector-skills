// The gate for a thing that is built in 3D (python3 tools/film.py model NAME --photo assets/bg/real.jpg): NAME() is taken out of things.js or out of NAME.js and shown on a plain table without any words.
// 15 seconds = 15 pictures: five ages (set(0) … set(1); a thing without set() is turned instead), three times: whole and all in one scale, filling the picture, close to its surface
import * as THREE from 'three';
import { Place, mat, mesh } from './set.js';
import { CFG } from './config.js';
const FAR = ['whole', 'near', 'close'];
export default name => S => S.shot(0, 15, { free: async () => {
  let make; for (const f of ['./things.js', `./${name}.js`]) { try { make ??= (await import(f))[name]; } catch (e) { if (!/fetch|import/i.test(e.message)) throw e; } }
  if (!make) throw new Error(`nothing called ${name} is exported by film/things.js or film/${name}.js`);
  const P = await Place.make(CFG.rooms?.[0] ?? 'studio', { soft: 4, bg: 1 }), it = await make(P), g = it.g ?? it; if (!g.parent) P.add(g);
  const measure = () => { g.updateMatrixWorld(true); const box = new THREE.Box3(); g.traverseVisible(c => { if (!c.isMesh) return; const m = c.isInstancedMesh ? c : c.geometry; m.boundingBox = null; m.computeBoundingBox(); box.union(m.boundingBox.clone().applyMatrix4(c.matrixWorld)); }); return box; };          // only what can be seen, and as it is after set()
  const boxes = [0, .25, .5, .75, 1].map(a => { it.set?.(a, 0); return measure(); }), all = boxes.reduce((a, b) => a.union(b), new THREE.Box3()), big = all.getSize(new THREE.Vector3()), R = Math.max(big.x, big.y, big.z);
  P.add(mesh(new THREE.CylinderGeometry(R * 3, R * 3, R * .02, 96), mat({ color: '#8b857c', roughness: .85, spec: 0 }), { at: [0, all.min.y - R * .01, 0] })); const asp = .75;
  return t => { const i = Math.min(14, Math.floor(t)), k = i % 5, far = Math.floor(i / 5), b = it.set ? boxes[k] : boxes[4], s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), whole = Math.max(big.y, big.x / asp, big.z / asp), own = Math.max(s.y, s.x / asp, s.z / asp, R * .02); it.set?.(k / 4, 0);
    const see = [whole * 1.2, own * 1.12, own * .4][far], at = far ? [c.x, far > 1 ? b.min.y + s.y * .72 : c.y, c.z] : [all.getCenter(new THREE.Vector3()).x, (all.min.y + all.max.y) / 2, 0], d = see / 2 / Math.tan(15 * Math.PI / 180);
    return { ...P.look(0, { at, az: 60 + (it.set ? far * 25 : k * 72), el: far ? 14 : 10, d: d + (far > 1 ? Math.hypot(s.x, s.z) * .25 : 0), fov: 30, lens: d / 220, rad: R * 1.6, shake: 0 }), grade: { vig: .2 } }; };
} });
export { FAR };
