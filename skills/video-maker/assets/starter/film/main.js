import * as THREE from 'three';
import { R, start, size, frame, pixels } from './engine.js';
import { W, H, fonts } from './config.js';
const q = new URLSearchParams(location.search), say = m => fetch('/log', { method: 'POST', body: String(m) }).catch(() => 0);
addEventListener('error', e => say('error ' + e.message + ' ' + (e.filename || '').split('/').pop() + ':' + e.lineno)); addEventListener('unhandledrejection', e => say('error ' + (e.reason?.stack || e.reason)));
for (const k of ['warn', 'error']) { const f = console[k]; console[k] = (...a) => { f(...a); say(k + ' ' + a.map(String).join(' ').slice(0, 1200)); }; }
const canvas = document.createElement('canvas'); document.body.append(canvas); start(canvas); size(W, H);
const wants = q.get('film') || 'film', load = fonts().then(() => import(`./${wants}.js`)).then(m => m.default()).then(async f => { await document.fonts.ready; say('ready ' + wants); return f; });
load.catch(e => say('error while loading ' + (e.stack || e)));
const answer = (id, type, body) => fetch(`/result?id=${id}&type=${type}`, { method: 'POST', body });
// the ground a word stands on: the middle light of the points around its letters that are not the letters themselves (0..1, linear), and that of the letters
const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
function ground(b, x) {
  const w = W / 2, h = H / 2, c = x.rgb, L = [], pad = 5, x0 = Math.max(0, Math.floor((x.x0 + W / 2) / 2) - pad), x1 = Math.min(w - 1, Math.ceil((x.x1 + W / 2) / 2) + pad), y0 = Math.max(0, Math.floor((H / 2 - x.y1) / 2) - pad), y1 = Math.min(h - 1, Math.ceil((H / 2 - x.y0) / 2) + pad);          // the first row is the top one
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const k = (j * w + i) * 4, d = Math.abs(b[k] - c[0]) + Math.abs(b[k + 1] - c[1]) + Math.abs(b[k + 2] - c[2]); if (d > 190) L.push(.2126 * lin(b[k]) + .7152 * lin(b[k + 1]) + .0722 * lin(b[k + 2])); }
  L.sort((a, b) => a - b); const all = (x1 - x0 + 1) * (y1 - y0 + 1); return { l: L.length > all * .12 ? L[L.length >> 1] : null, ink: .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]) };
}
// empty bands (tools/layout.py): the share of the height that has one colour from left to right (words not counted), when it is nearly black, or when a picture with a straight edge from side to side lies between such bands. An even wall behind a 3D thing is none
function bands(b, boxes) {
  const w = W / 2, h = H / 2, X = boxes.map(x => [(x.x0 + W / 2) / 2 - 24, (x.x1 + W / 2) / 2 + 24, (H / 2 - x.y1) / 2 - 24, (H / 2 - x.y0) / 2 + 24]), rows = []; let dark = 0, even = 0, edge = false;
  for (let j = 0; j < h; j += 2) {
    const R = X.filter(x => j >= x[2] && j <= x[3]), lo = [255, 255, 255], hi = [0, 0, 0]; let seen = 0;
    for (let i = 4; i < w - 4; i += 3) { if (R.some(x => i >= x[0] && i <= x[1])) continue; seen++; const k = (j * w + i) * 4; for (let c = 0; c < 3; c++) { const v = b[k + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; } }
    const flat = !seen || Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) < 26, mid = seen ? lo.map((v, c) => (v + hi[c]) / 2) : null; rows.push(flat ? mid || rows.at(-1) || null : null); if (flat) { even++; if (!mid || Math.max(...mid) < 48) dark++; }
  }
  for (let r = 1; r < rows.length; r++) { const band = rows[r] || rows[r - 1]; if (!band || !!rows[r] === !!rows[r - 1]) continue; const j = Math.min(h - 1, Math.max(0, (rows[r] ? r - 3 : r + 2) * 2)); let off = 0, n = 0; for (let i = 4; i < w - 4; i += 3) { const k = (j * w + i) * 4; n++; if (Math.max(Math.abs(b[k] - band[0]), Math.abs(b[k + 1] - band[1]), Math.abs(b[k + 2] - band[2])) > 20) off++; } if (off > n * .8) edge = true; }
  const all = rows.length; return edge ? even / all : dark / all;
}
const jobs = {
  async ready(o) { await load; return 'ok'; },
  async shot(o) { const f = await load; size(+(o.w || W / 2), +(o.h || H / 2)); await f.option?.(o); await frame(f, +o.t, { n: +(o.n || 8), seed: Math.round(o.t * 30) }); return new Promise(ok => canvas.toBlob(ok, o.out.endsWith('.jpg') ? 'image/jpeg' : 'image/png', .93)); },
  // how long the parts of one moment take, in milliseconds: /cmd/bench?t=70&w=1080&h=1920
  async bench(o) { const f = await load, T = +o.t, gl = R.r.getContext(), now = () => performance.now(), px = new Uint8Array(4), done = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); size(+(o.w || W), +(o.h || H)); await frame(f, T, { n: 4 }); done(); let a = now(); for (let i = 0; i < 20; i++) f.at(T + i * .001, 0, 1); const js = (now() - a) / 20; const out = { js }; for (const n of [1, 8, 24]) { await frame(f, T, { n }); done(); a = now(); await frame(f, T, { n }); const cpu = now() - a; done(); out['n' + n] = [Math.round(cpu), Math.round(now() - a)]; } out.info = { ...R.r.info.render }; return JSON.stringify(out); },
  // what lies where at some moments: /cmd/layout?t=1.2,3.4   (tools/layout.py looks for words on words, words out of the picture, words that cannot be read)
  async layout(o) { const f = await load, out = []; for (const t of String(o.t).split(',').map(Number)) { size(W / 2, H / 2); await f.option?.({}); await frame(f, t, { n: 2, seed: 1, flip: 1 }); const b = pixels(new Uint8Array(R.w * R.h * 4)), boxes = f.boxes(t); for (const x of boxes) x.ground = ground(b, x); out.push({ t, scene: f.sceneAt(t), boxes, keep: f.keep(t), empty: bands(b, boxes) }); } return JSON.stringify(out); },
  async events() { return JSON.stringify((await load).events()); },
  async log() { return JSON.stringify({ ...(await load).events(), log: await (await load).log() }); },
  async video(o) {
    const f = await load, w = +o.w, h = +o.h, fps = +o.fps, i0 = Math.round(+o.from * fps), i1 = Math.round(+o.to * fps); size(w, h); await f.option?.(o); const busy = new Set();
    for (let i = i0; i < i1; i++) { await frame(f, i / fps, { n: +(o.n || 16), fps, flip: 1, seed: i }); const b = pixels(new Uint8Array(w * h * 4)); const p = fetch(`/frame?job=${o.job}&i=${i - i0}`, { method: 'POST', body: b }).then(r => { if (!r.ok) throw new Error('frame refused'); }).finally(() => busy.delete(p)); busy.add(p); if (busy.size > 3) await Promise.race(busy); if (R.r.getContext().getError()) say('warn gl error at ' + i / fps); }
    await Promise.all(busy); return JSON.stringify({ frames: i1 - i0 });
  },
};
const es = new EventSource('/events' + (q.get('many') ? '?many=1' : '')); let line = Promise.resolve();
es.onmessage = m => { const o = JSON.parse(m.data); if (o.do === 'reload') return location.reload(); line = line.then(async () => { try { await answer(o.id, 'ok', await jobs[o.do](o)); } catch (e) { await answer(o.id, 'error', String(e.stack || e)); } }); };
