/**
 * Makes a copy of an SVG that looks the same everywhere: text becomes outlines, styles become plain attributes (design
 * programs do not know CSS variables), pictures move into the file, scripts and editor data go.
 *
 * The outlines come from the browser itself: it sets the text, prints it to a PDF, and the letter shapes are read from
 * there. So ligatures, Burmese stacks, spacing and text on a curve stay exactly as they were drawn.
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import { UserError } from './browser.mjs';
import { svgText } from './image.mjs';
import { apply, glyphShape, openPdf, walkPage } from './pdf.mjs';

/** Runs in the page. Every element that holds words gets a colour of its own, so that its letters can be found in the PDF. */
function markText() {
  const svgs = [...document.querySelectorAll('svg')].filter((svg) => !svg.parentElement.closest('svg'));
  const words = [];
  for (const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); walker.nextNode();) {
    const el = walker.currentNode.parentElement;
    if (walker.currentNode.data.trim() && !el.closest('svg') && !/^(script|style)$/i.test(el.localName) && el.checkVisibility()) words.push(walker.currentNode.data.trim());
  }
  if (svgs.length !== 1 || words.length) return { svgs: svgs.length, words: words.slice(0, 3) };
  const style = document.createElement('style');
  style.id = 'outline-mode';
  style.textContent = `html{width:${innerWidth}px!important;height:${innerHeight}px!important}html,body,body *{overflow:visible!important}svg, svg *{filter:none!important;mask:none!important;clip-path:none!important;opacity:1!important;mix-blend-mode:normal!important}svg text{visibility:visible}svg :not(text,tspan,textPath,g,svg,a,style){visibility:hidden!important}`;
  const list = [...svgs[0].querySelectorAll('text, tspan, textPath, a')].filter((el) => [...el.childNodes].some((node) => node.nodeType === 3 && node.data.trim()) && el.checkVisibility());
  document.head.append(style);
  // What lies beside the paper is not printed, and a page wider than its paper is shrunk. So the page is moved and the paper
  // made large enough for every word, also for those that reach out of the picture.
  const range = document.createRange();
  const reach = () => list.map((el) => [...el.childNodes].filter((node) => node.nodeType === 3 && node.data.trim()).map((node) => {
    range.setStart(node, node.data.search(/\S/));
    range.setEnd(node, node.data.trimEnd().length);
    return range.getBoundingClientRect();
  }).reduce((all, { left, top, right, bottom }) => [Math.min(all[0], left), Math.min(all[1], top), Math.max(all[2], right), Math.max(all[3], bottom)], [Infinity, Infinity, -Infinity, -Infinity]));
  const before = reach();
  const move = [0, 1].map((side) => Math.ceil(Math.max(0, 2 - Math.min(...before.map((box) => box[side])))));
  style.textContent += `body{translate:${move[0]}px ${move[1]}px!important}`;
  list.forEach((el, i) => {
    const n = i + 1;
    el.setAttribute('data-outline', n);
    el.setAttribute('data-old-style', el.getAttribute('style') ?? '');
    el.style.setProperty('fill', `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`, 'important');
    el.style.setProperty('stroke', 'none', 'important');
  });
  const boxes = reach();
  return {
    svgs: 1, words: [], boxes, sheet: [innerWidth, innerHeight].map((length, side) => Math.max(length + move[side], ...boxes.map((box) => box[side + 2])) + 4),
    list: list.map((el) => { const m = el.getScreenCTM(); const back = m.inverse(); return { text: el.textContent.trim(), size: parseFloat(getComputedStyle(el).fontSize), zoom: Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)), back: [back.a, back.b, back.c, back.d, back.e, back.f] }; }),
  };
}

/** Runs in the page. Puts the outlines in and turns every computed style into an attribute. Returns the file's text. */
function rebuild(paths, files, title) {
  document.getElementById('outline-mode').remove();
  for (const el of document.querySelectorAll('[data-old-style]')) { const old = el.getAttribute('data-old-style'); if (old) el.setAttribute('style', old); else el.removeAttribute('style'); el.removeAttribute('data-old-style'); }
  const source = document.querySelector('svg');
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  /** Any CSS colour as [#rrggbb, opacity]. */
  const plain = (colour) => {
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = colour;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
    const own = colour.match(/^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/);
    const three = own ? own.slice(1, 4).map(Number) : [r, g, b];
    return [`#${three.map((value) => value.toString(16).padStart(2, '0')).join('')}`, own ? Number(own[4] ?? 1) : a / 255];
  };
  const INHERITED = { fill: 'rgb(0, 0, 0)', 'fill-opacity': '1', 'fill-rule': 'nonzero', stroke: 'none', 'stroke-width': '1px', 'stroke-linecap': 'butt', 'stroke-linejoin': 'miter', 'stroke-miterlimit': '4', 'stroke-dasharray': 'none', 'stroke-dashoffset': '0px', 'stroke-opacity': '1', 'clip-rule': 'nonzero', 'paint-order': 'normal', 'marker-start': 'none', 'marker-mid': 'none', 'marker-end': 'none' };
  const OWN = { opacity: '1', 'clip-path': 'none', mask: 'none', filter: 'none', 'mix-blend-mode': 'normal', 'stop-color': 'rgb(0, 0, 0)', 'stop-opacity': '1', 'flood-color': 'rgb(0, 0, 0)', 'flood-opacity': '1', 'vector-effect': 'none' };
  const SIZES = { circle: ['cx', 'cy', 'r'], ellipse: ['cx', 'cy', 'rx', 'ry'], rect: ['x', 'y', 'width', 'height', 'rx', 'ry'], image: ['x', 'y', 'width', 'height'], use: ['x', 'y', 'width', 'height'] };
  const number = (value) => String(+parseFloat(value).toFixed(4));
  const tidy = (value) => value.replace(/url\("([^"]*)"\)/g, (_, link) => `url(${link.includes('#') ? link.slice(link.indexOf('#')) : link})`).replace(/(\d)px\b/g, '$1');
  const make = (name) => document.createElementNS('http://www.w3.org/2000/svg', name);

  const copy = (el, above) => {
    if (el.nodeType !== 1) return null;
    const name = el.localName;
    if (el.namespaceURI !== 'http://www.w3.org/2000/svg' || /^(script|style|metadata|foreignObject|animate.*|set)$/.test(name)) return null;
    if (/^(title|desc)$/.test(name)) { if (!el.textContent.trim()) return null; const words = make(name); words.textContent = el.textContent.trim(); return words; }
    const style = getComputedStyle(el);
    const inDefs = !!el.closest('defs, symbol, clipPath, mask, marker, pattern, linearGradient, radialGradient, filter');
    if (style.display === 'none' && !inDefs) return null;
    if (style.visibility !== 'visible' && !el.children.length) return null;
    const isText = /^(text|tspan|textPath)$/.test(name);
    const out = make(isText ? 'g' : name);
    for (const { name: key, value } of el.attributes) {
      if (/^(class|style|data-|aria-|role$|on)/.test(key) || /:/.test(key) && !/^(xlink:href|xml:space)$/.test(key) || key === 'xmlns') continue;
      if (isText && !/^(id|transform)$/.test(key)) continue;
      if (key in INHERITED || key in OWN) continue;
      out.setAttribute(key === 'xlink:href' ? 'href' : key, value);
    }
    if (files[el.getAttribute('href') ?? el.getAttribute('xlink:href')]) out.setAttribute('href', files[el.getAttribute('href') ?? el.getAttribute('xlink:href')]);
    const now = {};
    for (const key of Object.keys(INHERITED)) {
      now[key] = style.getPropertyValue(key);
      if (now[key] === above[key]) continue;
      if (/^(fill|stroke)$/.test(key) && /^(rgb|color|ok|lab|lch|hsl)/.test(now[key])) {
        const [hex, see] = plain(now[key]);
        out.setAttribute(key, hex);
        if (see < 1) out.setAttribute(`${key}-opacity`, number(see * parseFloat(style.getPropertyValue(`${key}-opacity`))));
      } else if (!(key.endsWith('-opacity') && out.hasAttribute(key))) out.setAttribute(key, tidy(now[key]));
    }
    for (const [key, first] of Object.entries(OWN)) {
      const value = style.getPropertyValue(key);
      if (!value || value === first || (/^stop-/.test(key) && name !== 'stop') || (/^flood-/.test(key) && !/^feFlood|feDropShadow$/.test(name))) continue;
      if (key === 'mix-blend-mode') out.setAttribute('style', `mix-blend-mode:${value}`);
      else if (/color$/.test(key)) { const [hex, see] = plain(value); out.setAttribute(key, hex); if (see < 1) out.setAttribute(key.replace('color', 'opacity'), number(see)); } else out.setAttribute(key, tidy(value));
    }
    if (name === 'stop' && !out.hasAttribute('stop-color')) out.setAttribute('stop-color', '#000000');
    for (const key of SIZES[name] ?? []) if (!el.hasAttribute(key)) { const value = style.getPropertyValue(key); if (/^-?[\d.]+px$/.test(value) && parseFloat(value)) out.setAttribute(key, number(value)); }
    // A transform that comes from CSS turns around its own origin; an attribute turns around 0 0.
    if (style.transform !== 'none' && el !== source) {
      const own = el.transform?.baseVal.consolidate()?.matrix;
      const m = new DOMMatrix(style.transform);
      const [x, y] = style.transformOrigin.split(' ').map(parseFloat);
      const whole = new DOMMatrix().translate(x, y).multiply(m).translate(-x, -y);
      const parts = [whole.a, whole.b, whole.c, whole.d, whole.e, whole.f];
      if (!own || [own.a, own.b, own.c, own.d, own.e, own.f].some((value, i) => Math.abs(value - parts[i]) > 1e-4)) out.setAttribute('transform', `matrix(${parts.map(number).join(' ')})`);
    }
    if (name === 'text') out.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    if (el.dataset.outline && paths[el.dataset.outline]) { const path = make('path'); path.setAttribute('d', paths[el.dataset.outline]); out.append(path); }
    for (const child of el.childNodes) { const inner = copy(child, now); if (inner) out.append(inner); }
    // A group that says nothing and holds one thing or nothing is only noise in a layer list.
    if (out.localName === 'g' && !out.attributes.length && el !== source) { if (!out.childNodes.length) return null; if (out.childNodes.length === 1) return out.firstChild; }
    return out;
  };
  const box = source.viewBox.baseVal;
  const { width, height } = source.getBoundingClientRect();
  const view = box?.width ? [box.x, box.y, box.width, box.height] : [0, 0, width, height];
  const out = copy(source, INHERITED);
  for (const key of [...out.getAttributeNames()].filter((key) => /^(width|height|x|y|version|viewBox|preserveAspectRatio)$/.test(key))) out.removeAttribute(key);
  out.setAttribute('viewBox', view.map(number).join(' '));
  out.setAttribute('width', number(view[2]));
  out.setAttribute('height', number(view[3]));
  if (title && !out.querySelector(':scope > title')) { const name = make('title'); name.textContent = title; out.prepend(name); }
  return new XMLSerializer().serializeToString(out).replace(/>\s*\n\s*</g, '>\n<');
}

/** The copy as text, plus how many pieces of text became outlines. `page` shows the SVG, opened by openArtwork. */
export async function svgCopy(page, { title } = {}) {
  const marked = await page.evaluate(markText);
  if (marked.svgs !== 1 || marked.words.length) throw new UserError(`An SVG copy needs artwork that is one <svg>, and this page has ${marked.svgs === 1 ? `words outside of it ("${marked.words[0].slice(0, 30)}")` : `${marked.svgs} of them`}. Use --type pdf instead: Illustrator and Affinity open it.`);
  const paths = {};
  if (marked.list.length) {
    await page.addStyle(`@page{size:${marked.sheet.map((length) => `${length / 96}in`).join(' ')};margin:0}`);
    const { data } = await page.call('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0, pageRanges: '1' }, 60_000);
    const pdf = openPdf(Buffer.from(data, 'base64'));
    const [sheet] = pdf.pages();
    const { height: top } = pdf.box(sheet, 'MediaBox');
    const drawn = marked.list.map(() => [Infinity, -Infinity]);
    walkPage(pdf, sheet, {
      text: ({ font, glyphs, colour: { values }, words }) => {
        const n = values.reduce((sum, value) => sum * 256 + Math.round(value * 255), 0) - 1;
        if (!marked.list[n]) throw new UserError(`The letters of "${words}" could not be matched with the SVG. Is this text made by a script or a <use>? Turn it into plain <text>.`);
        const { size, back } = marked.list[n];
        const digits = Math.max(0, Math.min(5, Math.ceil(3 - Math.log10(size))));
        const show = (value) => String(+value.toFixed(digits));
        let path = '';
        for (const { code, matrix } of glyphs) for (const [name, ...numbers] of glyphShape(pdf, font, code)) {
          path += name;
          for (let i = 0; i < numbers.length; i += 2) {
            const [x, y] = apply(matrix, numbers[i], numbers[i + 1]).map((value, side) => ((side ? top - value : value) * 96) / 72);
            drawn[n] = [Math.min(drawn[n][0], x), Math.max(drawn[n][1], x)];
            const [a, b] = apply(back, x, y);
            path += `${i ? ' ' : ''}${show(a)} ${show(b)}`;
          }
        }
        paths[n + 1] = (paths[n + 1] ?? '') + path;
      },
    });
    // The outlines must begin and end where the words do. If they do not, letters are missing or stand elsewhere.
    const lost = marked.list.find(({ size, zoom }, n) => [0, 1].some((side) => Math.abs(drawn[n][side] - marked.boxes[n][side * 2]) > size * zoom));
    if (lost) throw new UserError(`The outlines of "${lost.text.slice(0, 40)}" do not cover the whole text, so no copy was written. Make them in a design program (Create outlines, Outline stroke).`);
  }
  const links = await page.evaluate(() => [...document.querySelectorAll('svg image, svg feImage')].map((el) => el.getAttribute('href') ?? el.getAttribute('xlink:href')).filter((link) => link && !/^data:|^#/.test(link)));
  const files = {};
  for (const link of new Set(links)) {
    if (!/^file:/i.test(link)) throw new UserError(`The SVG shows a picture from the network (${link.slice(0, 60)}). Save it beside the SVG first.`);
    const bytes = fs.readFileSync(fileURLToPath(link));
    const type = bytes.subarray(0, 4).toString('latin1') === '\x89PNG' ? 'png' : bytes[0] === 0xff ? 'jpeg' : bytes.subarray(8, 12).toString('latin1') === 'WEBP' ? 'webp' : 'svg+xml';
    files[link] = `data:image/${type};base64,${bytes.toString('base64')}`;
  }
  return { svg: `${await page.evaluate(rebuild, paths, files, title)}\n`, outlined: marked.list.length, pictures: Object.keys(files).length };
}

/**
 * Where the ink of an SVG lies, also outside of its viewBox. null when the file is broken, else { shows, flat, inside: share of
 * the ink that the viewBox shows, side and far: where it is cut most and by how much of the width, fits: the box for it }.
 */
export async function svgInk(browser, source) {
  const page = await browser.newPage({ width: 200, height: 200 });
  return page.evaluate(async (text) => {
    const root = document.importNode(new DOMParser().parseFromString(text, 'image/svg+xml').documentElement, true);
    const view = (root.getAttribute('viewBox') ?? `0 0 ${parseFloat(root.getAttribute('width'))} ${parseFloat(root.getAttribute('height'))}`).trim().split(/[\s,]+/).map(Number);
    if (root.localName !== 'svg' || root.querySelector('parsererror') || !view.every(Number.isFinite) || !(view[2] > 0 && view[3] > 0)) return null;
    // The drawing keeps its own box, so that 100% and 50% in it stay what they are, and stands in a larger one.
    ['x', 'y', 'width', 'height'].forEach((key, i) => { root.setAttribute(key, view[i]); if (i > 1) root.style.setProperty(key, `${view[i]}px`, 'important'); });
    root.style.setProperty('overflow', 'visible', 'important');
    const frame = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    frame.append(root);
    document.body.append(frame);
    const pen = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    const look = async ([x, y, w, h], detail = 700) => {
      const zoom = detail / Math.max(w, h);
      const [across, down] = [w, h].map((length) => Math.max(1, Math.round(length * zoom)));
      frame.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
      frame.setAttribute('width', across);
      frame.setAttribute('height', down);
      const image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(frame))}`;
      await image.decode();
      [pen.canvas.width, pen.canvas.height] = [across, down];
      pen.drawImage(image, 0, 0);
      const { data } = pen.getImageData(0, 0, across, down);
      let [left, right, top, bottom, all, inside, flat] = [across, 0, down, 0, 0, 0, true];
      for (let i = 0; i < across * down; i += 1) {
        const at = i * 4;
        if (flat && [0, 1, 2, 3].some((c) => Math.abs(data[at + c] - data[c]) > 2)) flat = false;
        if (data[at + 3] < 128) continue;
        const [px, py] = [i % across, Math.floor(i / across)];
        all += 1;
        left = Math.min(left, px); right = Math.max(right, px + 1); top = Math.min(top, py); bottom = Math.max(bottom, py + 1);
        const [ux, uy] = [x + (px + 0.5) / zoom, y + (py + 0.5) / zoom];
        if (ux > view[0] && ux < view[0] + view[2] && uy > view[1] && uy < view[1] + view[3]) inside += 1;
      }
      return { zoom, all, flat, inside, box: all ? [x + left / zoom, y + top / zoom, x + right / zoom, y + bottom / zoom] : null };
    };
    const { x, y, width, height } = root.getBBox();
    const own = await look(view);
    // First a wide look at everything that is drawn, then a close one at the ink that was found.
    const span = [Math.min(view[0], x), Math.min(view[1], y), Math.max(view[0] + view[2], x + width), Math.max(view[1] + view[3], y + height)];
    const spare = Math.max(span[2] - span[0], span[3] - span[1]) * 0.1;
    const { box: rough } = await look([span[0] - spare, span[1] - spare, span[2] - span[0] + 2 * spare, span[3] - span[1] + 2 * spare]);
    if (!rough) return { shows: own.all > 0, flat: false, inside: 1, far: 0 };
    const edge = Math.max(rough[2] - rough[0], rough[3] - rough[1]) * 0.02 + (Math.max(span[2] - span[0], span[3] - span[1]) + 2 * spare) / 350;
    const { zoom, box, all, inside } = await look([rough[0] - edge, rough[1] - edge, rough[2] - rough[0] + 2 * edge, rough[3] - rough[1] + 2 * edge], 2400);
    const digits = view[2] < 30 ? 2 : view[2] < 300 ? 1 : 0;
    const blur = Math.min(0.25, 10 ** digits / zoom); // an edge is known to about one pixel
    const round = (value, up) => +((up ? Math.ceil : Math.floor)(value * 10 ** digits + (up ? -blur : blur)) / 10 ** digits).toFixed(digits);
    const [fx, fy] = [round(box[0]), round(box[1])];
    const [side, far] = Object.entries({ left: view[0] - box[0], right: box[2] - view[0] - view[2], top: view[1] - box[1], bottom: box[3] - view[1] - view[3] }).sort((p, q) => q[1] - p[1])[0];
    return { shows: own.all > 0, flat: own.flat && own.all > 0, inside: inside / all, side, far: far / view[2], fits: `viewBox="${fx} ${fy} ${+(round(box[2], true) - fx).toFixed(digits)} ${+(round(box[3], true) - fy).toFixed(digits)}"` };
  }, source).finally(() => page.close());
}

const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Why an SVG will not look the same on another computer or in a design program: [{ level: 'fault' | 'warn' | 'note', text }]. */
export async function svgFaults(browser, file) {
  const whole = svgText(file);
  const source = whole.replace(/<!--[\s\S]*?-->/g, ''); // what is switched off by a comment is not drawn
  const faults = [];
  const say = (level, text) => faults.push({ level, text });
  const count = (pattern) => (source.match(pattern) ?? []).length;
  const page = await browser.newPage({ width: 200, height: 200 });
  const broken = await page.evaluate((text) => new DOMParser().parseFromString(text, 'image/svg+xml').querySelector('parsererror')?.textContent ?? '', whole).finally(() => page.close());
  const reason = broken.match(/error on (line [^\n]*)/)?.[1].replace(/\{[^}]*\}?/g, '').replace(/Below is a rendering.*$/, '').trim();
  if (reason) say('fault', `It is not valid XML (${reason.slice(0, 110)}). Browsers forgive that inside a page, design programs do not.`);
  const root = source.match(/<svg[^>]*>/)?.[0] ?? '';
  if (!/viewBox\s*=/.test(root)) say('fault', 'It has no viewBox, so it is cropped and not scaled when it is placed at another size.');
  if (!/xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/.test(root)) say('fault', 'xmlns="http://www.w3.org/2000/svg" is missing: as a file of its own it will not open.');
  const words = count(/<text[\s>]/g);
  const named = [...new Set([...source.matchAll(/font(?:-family)?\s*[:=]\s*["']?([^;"'}<]+)/g)].map(([, name]) => name.replace(/^.*\d(?:px|pt|em|rem|%)?(?:\/[\d.]+\w*)?\s+/, '').trim()).filter((name) => /[a-z]/i.test(name)))].slice(0, 4);
  if (words) say('fault', `${many(words, 'piece')} of live text (${named.join(', ') || 'no font named'}). On a computer without the font it changes. Make the copy with outlines: render.mjs --type svg.`);
  // Only what is drawn counts: a link around the drawing (<a href>) is lost nowhere.
  const drawn = [...source.matchAll(/<(?:image|feImage|use|script|img)\b[^>]*?\s(?:xlink:href|href|src)\s*=\s*(["'])([^#][\s\S]*?)\1/g)].map(([, , link]) => link);
  const links = [...drawn, ...[...source.matchAll(/url\(\s*["']?([^"')#][^"')]*)["']?\s*\)/g), ...source.matchAll(/@import\s+["']([^"']+)["']/g)].map(([, link]) => link)].filter((link) => !link.startsWith('data:')).map((link) => link.split(/[\\/]/).filter(Boolean).pop() ?? link);
  if (links.length) say('fault', `It points to other files (${[...new Set(links)].slice(0, 3).join(', ').slice(0, 120)}). They are lost as soon as it is sent or used as a picture: put them inside.`);
  if (/<script|\son[a-z]+\s*=/i.test(source)) say('fault', 'It contains a script. Many uploads refuse that.');
  if (/<foreignObject/.test(source)) say('fault', 'It contains HTML (foreignObject), which design programs do not show.');
  if (/var\(--/.test(source)) say('fault', 'It uses CSS variables. Design programs show such colours as black: write the colours out (render.mjs --type svg does).');
  if (/(?:\/Users\/|\/home\/|[A-Z]:\\Users\\)[^"'<>\s]{1,60}/.test(whole)) say('fault', "It gives away a folder name of somebody's computer. Export it clean.");
  if (count(/<image[\s>]/g)) say('warn', `${many(count(/<image[\s>]/g), 'picture')} made of pixels inside. A logo must be shapes only.`);
  if (/<filter|<mask|mix-blend-mode/.test(source)) say('warn', 'Filters, masks or blend modes: design programs and cutting machines often drop them. Look at it there.');
  const fades = count(/<(linear|radial)Gradient[\s>]/g);
  if (fades) say('note', `${many(fades, 'gradient')}. Stamps, engraving, embroidery and one-colour printing cannot make them: keep a flat version too.`);
  const strokes = count(/\sstroke\s*=\s*["'](?!none)/g) + count(/stroke\s*:\s*(?!none)/g);
  if (strokes) say('note', `${many(strokes, 'line')} drawn as strokes. In the master file of a logo turn them into shapes, or the line keeps its thickness when somebody scales it.`);
  const editor = /<(sodipodi|inkscape):|<i:pgf|<metadata/.test(source);
  if (editor || whole.length > 200_000) say('note', `${Math.round(whole.length / 1000)} KB${editor ? ' with data of the drawing program in it' : ''}. A clean export is smaller.`);
  return faults;
}
