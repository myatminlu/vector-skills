// The film studio on this computer: serves the film, passes orders to the page in the headless browser and pipes its frames to ffmpeg.
//   node tools/server.mjs port            (tools/film.py starts and stops it; with CHROME and PAGE in the environment it opens the headless browser itself and closes it at the end)
// It answers only to this computer and only to its own page: a web page that is open in another browser must not be able to read the folder or give orders.
//   /cmd/shot?t=12.3&w=540&h=960&n=8&out=build/look/a.png   one picture      /cmd/reload   load the code again
//   /cmd/layout?t=1,2.5   where every word is and what is behind it (tools/layout.py)
//   /cmd/events  every shot and line with its times          /cmd/log?out=build/events.json   the same with every sound (opens every shot, takes longer)
//   /cmd/video?from=0&to=10&w=1080&h=1920&fps=30&n=16&out=build/parts/a.mp4  frames go straight into ffmpeg, nothing is kept on the disk
//   /cmd/used   the files that the page asked for since it was loaded, each with the SHA-1 of what it got (tools/parts.py)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { spawn } from 'node:child_process'; import os from 'node:os'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = +(process.argv[2] || 8124), [WIDE, HIGH] = JSON.parse(fs.readFileSync(path.join(ROOT, 'film.json'), 'utf8')).size;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2', '.hdr': 'application/octet-stream', '.wav': 'audio/wav', '.mp4': 'video/mp4' };
let pages = [], next = 1, sent = {}; const waiting = new Map(), videos = new Map();
const inBuild = p => { const f = path.resolve(ROOT, p); if (!f.startsWith(path.join(ROOT, 'build') + path.sep)) throw new Error('only into build/'); fs.mkdirSync(path.dirname(f), { recursive: true }); return f; };
const read = req => new Promise((ok, no) => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); req.on('error', no); });
const send = (page, o) => page.write(`data: ${JSON.stringify(o)}\n\n`);
function order(o, ms, page = pages[0]) {
  return new Promise((ok, no) => { if (!page) return no(new Error('no page is open')); const id = next++; const timer = setTimeout(() => { waiting.delete(id); no(new Error('the page did not answer in time')); }, ms);
    waiting.set(id, (type, body) => { clearTimeout(timer); waiting.delete(id); type === 'error' ? no(new Error(body.toString())) : ok(body); }); send(page, { ...o, id }); });
}
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), q = Object.fromEntries(u.searchParams), here = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
  if (!here.includes(req.headers.host) || (req.headers.origin && !here.some(h => req.headers.origin === 'http://' + h)) || ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) { res.writeHead(403); return res.end('only for the studio itself'); }
  try {
    if (u.pathname === '/events') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' }); res.write('\n'); const old = pages; pages = q.many ? [...pages, res] : [res]; if (!q.many) old.forEach(p => p.end()); req.on('close', () => { pages = pages.filter(p => p !== res); }); return; }
    if (u.pathname === '/result') { const b = await read(req); waiting.get(+q.id)?.(q.type, b); return res.end('ok'); }
    if (u.pathname === '/log') { console.log('page:', (await read(req)).toString().slice(0, 2000)); return res.end('ok'); }
    if (u.pathname === '/frame') {
      const v = videos.get(q.job), b = await read(req); if (!v) { res.writeHead(410); return res.end('gone'); }
      v.wait.set(+q.i, b); while (v.wait.has(v.at)) { const f = v.wait.get(v.at); v.wait.delete(v.at++); if (!v.ff.stdin.write(f)) await new Promise(ok => v.ff.stdin.once('drain', ok)); }
      return res.end('ok');
    }
    if (u.pathname === '/cmd/reload') { sent = {}; pages.forEach(p => send(p, { do: 'reload' })); return res.end('ok\n'); }
    if (u.pathname === '/cmd/used') return res.end(JSON.stringify(sent) + '\n');
    if (u.pathname === '/cmd/state') return res.end(JSON.stringify({ root: ROOT, pages: pages.length, videos: [...videos].map(([k, v]) => [k, v.at]) }) + '\n');
    if (u.pathname === '/cmd/ready') { await order({ do: 'ready' }, 120000); return res.end('ready\n'); }
    if (u.pathname === '/cmd/bench') { const b = await order({ do: 'bench', ...q }, 300000); return res.end(b + '\n'); }
    if (u.pathname === '/cmd/log') { const b = await order({ do: 'log' }, 300000); fs.writeFileSync(inBuild(q.out || 'build/events.json'), b); return res.end('ok ' + b.length + '\n'); }
    if (u.pathname === '/cmd/events') { const b = await order({ do: 'events' }, 120000); return res.end(b); }
    if (u.pathname === '/cmd/layout') { const b = await order({ do: 'layout', ...q }, 300000); return res.end(b); }
    if (u.pathname === '/cmd/shot') { const f = inBuild(q.out), t0 = Date.now(), b = await order({ do: 'shot', ...q }, 120000); fs.writeFileSync(f, b); return res.end(`${q.out} ${Date.now() - t0} ms\n`); }
    if (u.pathname === '/cmd/video') {
      const f = inBuild(q.out), job = String(next++), w = q.w || WIDE, h = q.h || HIGH, fps = q.fps || 30;
      const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', fps, '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv', '-c:v', 'libx264', '-preset', q.preset || 'medium', '-crf', q.crf || '14', '-g', fps, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', f], { stdio: ['pipe', 'inherit', 'inherit'] });
      const done = new Promise(ok => ff.on('close', ok)); videos.set(job, { ff, wait: new Map(), at: 0 }); const t0 = Date.now(), page = pages[+(q.page || 0)];
      try { const r = JSON.parse(await order({ do: 'video', job, ...q, w, h, fps }, 7200000, page)); ff.stdin.end(); const code = await done; return res.end(`${q.out} ${r.frames} frames ${((Date.now() - t0) / 1000).toFixed(1)} s, ffmpeg ${code}\n`); }
      finally { videos.delete(job); ff.stdin.destroyed || ff.stdin.end(); }
    }
    const f = path.join(ROOT, decodeURIComponent(u.pathname)), name = path.relative(ROOT, f); if (!f.startsWith(ROOT + path.sep) || name.split(path.sep).some(p => p.startsWith('.')) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { sent[name] = null; res.writeHead(404); return res.end('not here'); }
    const b = fs.readFileSync(f); sent[name] = createHash('sha1').update(b).digest('hex'); res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(b);
  } catch (e) { res.writeHead(500); res.end(String(e.message || e) + '\n'); }
}).on('error', e => { console.log('error ' + e.message); process.exit(1); }).listen(PORT, '127.0.0.1', () => { console.log('studio on http://127.0.0.1:' + PORT); if (process.env.CHROME) browser(process.env.CHROME); });

// the browser belongs to this process: it goes when the studio goes, also when film.py was killed (its end of our input closes then)
function browser(bin) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'film-')), card = ['/dev/dri', '/dev/nvidia0'].some(d => fs.existsSync(d));   // without a graphics card (container, CI) the processor draws: right, but slow
  const own = (process.env.CHROME_FLAGS || '').split(' ').filter(Boolean), gl = own.some(f => /angle|use-gl|swiftshader/.test(f)) ? own : own.concat(process.platform === 'darwin' ? ['--use-gl=angle', '--use-angle=metal'] : process.platform === 'win32' ? ['--use-gl=angle', '--use-angle=d3d11'] : card ? ['--use-gl=angle', '--use-angle=gl-egl'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']);         // CHROME_FLAGS are added; only when they name a way to draw do they replace the one of the computer
  const c = spawn(bin, ['--headless=new', '--no-sandbox', '--disable-gpu-sandbox', '--ignore-gpu-blocklist', ...gl, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--no-first-run', '--disable-extensions', '--disable-sync', '--disable-component-update',
    `--user-data-dir=${dir}`, `--window-size=${WIDE},${HIGH}`, '--js-flags=--max-old-space-size=4096', `http://127.0.0.1:${PORT}/film/index.html?${process.env.PAGE || 'film=film'}`], { stdio: 'ignore' });
  let going = false; const bye = code => { if (going) return; going = true; const end = () => { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }); process.exit(code); }; c.exitCode !== null || c.signalCode ? end() : (c.on('close', end), c.kill(), setTimeout(() => c.kill('SIGKILL'), 4000).unref()); };
  c.on('error', e => { console.log('error the browser does not start: ' + e.message); bye(1); }); c.on('close', () => { if (!going) { console.log('error the browser has ended'); bye(1); } });
  for (const k of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(k, () => bye(0)); process.stdin.on('end', () => bye(0)).on('error', () => bye(0)).resume();
}
