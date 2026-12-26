// The things of this film that more than one scene shows. They belong here and not into a scene: tools/parts.py then knows that a change makes all those scenes old.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Place, mat, mesh, glass } from './set.js';
import { TAU } from './util.js';

// the room with a table, 1 unit = 1 centimetre. The table has spec: 0: else each of the many lamps of a frame leaves a hard spot on it
export async function room() {
  const P = await Place.make('brown_photostudio_02', { soft: 5, bg: 1.1 });
  P.add(mesh(new THREE.CylinderGeometry(70, 70, 2, 96), mat({ color: '#d8cfc3', roughness: .7, spec: 0 }), { at: [0, -1, 0] })); return P;
}

export const block = (color, o = {}) => mesh(new RoundedBoxGeometry(1, 1, 1, 6, .09), mat({ color, roughness: .16, clearcoat: 1, clearcoatRoughness: .08, spec: 0, ...o }));

// a glass of water; set(level) says how high the water stands (0..1), ice is a cube that the scene moves
export function drink(P, { r = 4.2, h = 13 } = {}) {
  const g = new THREE.Group(), wall = mesh(new THREE.CylinderGeometry(r, r * .92, h, 96, 1, true), glass(), { cast: false, get: false }), foot = mesh(new THREE.CylinderGeometry(r * .92, r * .90, .9, 96), glass({ clear: .25 }), { cast: false, get: false }), rim = mesh(new THREE.TorusGeometry(r, .10, 12, 96).rotateX(Math.PI / 2), glass({ clear: .5, edge: .9 }), { cast: false, get: false });
  const water = mesh(new THREE.CylinderGeometry(r * .97, r * .90, 1, 96, 1, true), glass({ tint: '#2f93cf', clear: .42, edge: .80, power: 1.6 }), { cast: false, get: false }), top = mesh(new THREE.CircleGeometry(r * .97, 96).rotateX(-Math.PI / 2), mat({ color: '#6fbbe4', roughness: .05, spec: 0, transparent: true, opacity: .55, depthWrite: false }), { cast: false, get: false });
  const ice = block('#f2faff', { transparent: true, opacity: .93, roughness: .22 }); wall.position.y = h / 2 + .6; foot.position.y = .45; rim.position.y = h + .6; g.add(foot, ice, water, top, wall, rim); [foot, ice, water, top, wall, rim].forEach((m, i) => { m.renderOrder = i + 1; });
  // a soft shade under the glass (glass itself throws none here)
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(r * 5, r * 5).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 v; void main() { v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 v; void main() { gl_FragColor = vec4(.10, .13, .16, .42 * pow(max(0.0, 1.0 - length(v)), 1.4)); }' })); shade.position.y = .03; g.add(shade); P.add(g);
  const drops = Array.from({ length: 14 }, (_, i) => { const m = mesh(new THREE.SphereGeometry(.10 + .10 * (i % 3), 16, 12), glass({ tint: '#9fd3ee', clear: .5 }), { cast: false }); m.visible = false; g.add(m); return m; });
  return { g, ice, h: h + .6, set(level) { const y = Math.max(.02, level * (h - .4)); water.scale.y = y; water.position.y = .9 + y / 2; top.position.y = .9 + y; water.visible = top.visible = level > .004; return .9 + y; },
    splash(u, y) { drops.forEach((m, i) => { const a = i / 14 * TAU + i, v = 9 + 5 * (i % 4), x = r * (.25 + .5 * ((i * 7) % 5) / 5), q = y + v * u - 34 * u * u; m.visible = u > 0 && q > y; m.position.set(Math.cos(a) * (x + 3 * u), q, Math.sin(a) * (x + 3 * u)); }); } };
}
