/**
 * Measures a rendered page: overflow, touch and pointer targets, text contrast by pixels, clipped text, names, headings,
 * focus order and focus visibility. Used by the audit and by the designer's own check of a prototype.
 *
 * Shared by several skills in this collection. Edit the canonical copy (skills/ui-ux-audit/scripts/lib/measure.mjs)
 * and run `python3 scripts/validate-skills.py --sync`.
 *
 * Everything here is a measurement, not a verdict. A person or an agent still looks at the screenshot.
 */

/** Runs inside the page and leaves window.__measure behind. It must not use anything from this file's scope. */
function install() {
  if (window.__measure) return;
  const INTERACTIVE = [
    'a[href]', 'button', 'input:not([type=hidden])', 'select', 'textarea', 'summary', 'audio[controls]', 'video[controls]', '[contenteditable=""]', '[contenteditable=true]',
    ...['button', 'link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'slider', 'spinbutton', 'combobox', 'textbox', 'searchbox', 'treeitem'].map((role) => `[role=${role}]`),
    '[tabindex]:not([tabindex^="-"])',
  ].join(',');

  /** The document and every open shadow root in it. */
  const roots = () => {
    const list = [document];
    for (const root of list) for (const el of root.querySelectorAll('*')) if (el.shadowRoot) list.push(el.shadowRoot);
    return list;
  };
  const all = (selector) => roots().flatMap((root) => [...(root.body ?? root).querySelectorAll(selector)]);
  const parentOf = (node) => node.parentElement ?? node.getRootNode().host ?? null;

  const shown = (el) => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })) return false;
    const box = el.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return false;
    // Text for screen readers only: one pixel, or clipped away.
    const style = getComputedStyle(el);
    return !(box.width <= 1 && box.height <= 1) && !/inset\(50%|inset\(100%/.test(style.clipPath) && !(style.position === 'absolute' && /rect\(0/.test(style.clip));
  };
  const words = (el) => (el.getAttribute?.('aria-label') || [...(el.labels ?? [])].map((label) => label.innerText).join(' ') || el.innerText || el.placeholder || el.value || el.alt || el.title || '').replace(/\s+/g, ' ').trim().slice(0, 60);

  /** Short, readable and good enough to find the element again. */
  const nameOf = (el) => {
    const own = (node) => {
      if (node.id && !/\d{3,}|:/.test(node.id)) return `#${CSS.escape(node.id)}`;
      const test = node.getAttribute('data-testid') ?? node.getAttribute('data-test-id');
      if (test) return `[data-testid="${test}"]`;
      const names = [...node.classList].filter((name) => name.length < 24 && !/[[\]:/@!.]|^(css|sc|jsx)-|\d{4,}/.test(name)).slice(0, 2);
      const twins = node.parentElement ? [...node.parentElement.children].filter((other) => other.localName === node.localName) : [];
      return node.localName + names.map((name) => `.${CSS.escape(name)}`).join('') + (twins.length > 1 ? `:nth-of-type(${twins.indexOf(node) + 1})` : '');
    };
    const steps = [];
    for (let node = el; node && node !== document.body && node.nodeType === 1 && steps.length < 4; node = parentOf(node)) {
      steps.unshift(own(node));
      if (/^[#[]/.test(steps[0])) break;
    }
    return steps.join(' > ') || el.localName;
  };

  const boxOf = (el) => {
    const parts = [...el.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    const boxes = parts.length ? parts : [el.getBoundingClientRect()];
    const [left, top] = [Math.min(...boxes.map((b) => b.left)), Math.min(...boxes.map((b) => b.top))];
    return { x: left + scrollX, y: top + scrollY, width: Math.max(...boxes.map((b) => b.right)) - left, height: Math.max(...boxes.map((b) => b.bottom)) - top };
  };
  const join = (a, b) => {
    const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)];
    return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
  };
  const round = (b) => ({ x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width * 10) / 10, height: Math.round(b.height * 10) / 10 });
  const center = (b) => [b.x + b.width / 2, b.y + b.height / 2];

  const targets = () => {
    const seen = all(INTERACTIVE).filter((el) => shown(el) && !el.closest('[inert]'));
    // A checkbox inside or beside a visually hidden input is drawn by its label; the label is what people press.
    const hiddenInputs = all('input:not([type=hidden])').filter((el) => !shown(el) && [...(el.labels ?? [])].some(shown));
    const list = [...seen, ...hiddenInputs]
      // The outermost control is the target: <a><button>…</button></a> is counted once.
      .filter((el) => !seen.some((other) => other !== el && other.contains(el) && !el.matches('input,select,textarea')))
      .map((el) => {
        const type = el.localName === 'input' ? el.type : '';
        let box = shown(el) ? boxOf(el) : null;
        if (['checkbox', 'radio', 'file'].includes(type)) for (const label of el.labels ?? []) if (shown(label)) box = box ? join(box, boxOf(label)) : boxOf(label);
        const style = getComputedStyle(el);
        const block = el.closest('p,li,td,dd,dt,figcaption,blockquote,label,h1,h2,h3,h4,h5,h6') ?? el.parentElement;
        const inline = el.localName === 'a' && style.display === 'inline' && !!block
          && [...block.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim().length > 1);
        const native = ['checkbox', 'radio', 'range', 'color'].includes(type) && style.appearance !== 'none' && !(el.labels ?? []).length;
        return { el, box, inline, native, disabled: el.matches(':disabled,[aria-disabled=true]') };
      })
      .filter((t) => t.box && t.box.width > 0 && t.box.height > 0);
    const small = (t) => t.box.width < 23.95 || t.box.height < 23.95;
    return list.map((t) => {
      let crowded = null;
      if (small(t)) {
        const [cx, cy] = center(t.box);
        for (const other of list) {
          if (other === t || other.el.contains(t.el) || t.el.contains(other.el)) continue;
          const [ox, oy] = center(other.box);
          const dx = Math.max(other.box.x - cx, 0, cx - (other.box.x + other.box.width));
          const dy = Math.max(other.box.y - cy, 0, cy - (other.box.y + other.box.height));
          // WCAG 2.5.8 spacing exception: the 24 px circle must miss other targets and the circles of other small targets.
          if (Math.hypot(dx, dy) < 12 || (small(other) && Math.hypot(ox - cx, oy - cy) < 24)) { crowded = nameOf(other.el); break; }
        }
      }
      return { selector: nameOf(t.el), text: words(t.el), role: t.el.getAttribute('role') ?? t.el.localName, ...round(t.box), inline: t.inline, native: t.native, disabled: t.disabled, under24: small(t), crowdedBy: crowded };
    });
  };

  /** Elements that look clickable (pointer cursor) and are not a control of any kind: no keyboard, no name, no role. */
  const fakeControls = () => all('div,span,li,img,svg,p,td,tr,i,section,article')
    .filter((el) => getComputedStyle(el).cursor === 'pointer' && getComputedStyle(parentOf(el)).cursor !== 'pointer' && shown(el)
      && !el.closest(`${INTERACTIVE},label`) && !el.querySelector(INTERACTIVE))
    .map((el) => ({ selector: nameOf(el), text: words(el), ...round(boxOf(el)) }));

  const chain = (el) => { const list = []; for (let node = el; node; node = parentOf(node)) list.push(node); return list; };

  /** True when something else is drawn on top: a cookie bar, an open dialog, a sticky header. Only the current view can be asked. */
  const covered = (el, rects) => {
    const middle = rects.map((r) => [r.left + r.width / 2, r.top + r.height / 2]).filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight);
    if (!middle.length) return false;
    const family = chain(el);
    return middle.every(([x, y]) => { const hit = document.elementFromPoint(x, y); return hit && !family.includes(hit) && !el.contains(hit) && !el.getRootNode().elementFromPoint?.(x, y)?.contains(el); });
  };

  /** Bars, bubbles and dialogs that stay in place while the page scrolls under them. */
  const floats = (el) => ['fixed', 'sticky'].includes(getComputedStyle(el).position);
  let lifted = [];
  const liftFloating = () => {
    lifted = all('*').filter((el) => floats(el) && shown(el)).map((el) => [el, el.style.getPropertyValue('visibility'), el.style.getPropertyPriority('visibility')]);
    for (const [el] of lifted) el.style.setProperty('visibility', 'hidden', 'important');
    return lifted.length;
  };
  const putBack = () => {
    for (const [el, value, priority] of lifted) el.style.setProperty('visibility', value, priority);
    lifted = [];
  };

  /** Every run of visible text with its style, and the boxes it covers, in page coordinates. */
  const texts = () => {
    const found = [];
    const add = (el, content, rects, style, kind) => {
      const parents = chain(el);
      const opacity = parents.reduce((total, node) => total * Number.parseFloat(getComputedStyle(node).opacity), 1);
      const odd = parents.some((node) => { const s = getComputedStyle(node); return s.mixBlendMode !== 'normal' || (s.filter !== 'none' && !/^drop-shadow/.test(s.filter)); });
      const px = Number.parseFloat(style.fontSize);
      const weight = Number.parseInt(style.fontWeight, 10);
      found.push({
        selector: nameOf(el), text: content.slice(0, 80), kind, color: style.webkitTextFillColor || style.color, opacity,
        gradientText: style.webkitBackgroundClip === 'text' || style.backgroundClip === 'text', odd,
        px, weight, lineHeight: style.lineHeight === 'normal' ? null : Number.parseFloat(style.lineHeight), letterSpacing: Number.parseFloat(style.letterSpacing) || 0,
        family: style.fontFamily, large: px >= 24 || (px >= 18.66 && weight >= 700),
        disabled: !!el.closest(':disabled,[aria-disabled=true],[inert]'), ariaHidden: !!el.closest('[aria-hidden=true]'),
        floating: parents.some(floats), wraps: kind === 'text' && !/nowrap|^pre$/.test(style.whiteSpace),
        separator: !/[^\s·•|/–—,:-]/.test(content),
        rects: rects.map((r) => ({ x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height })),
      });
    };
    const range = document.createRange();
    for (const root of roots()) {
      const walker = document.createTreeWalker(root.body ?? root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const content = node.textContent.replace(/\s+/g, ' ').trim();
        const el = parentOf(node);
        if (!content || !el || el.closest('script,style,noscript,template,select') || !shown(el)) continue;
        range.selectNodeContents(node);
        const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
        if (!rects.length || covered(el, rects)) continue;
        const style = getComputedStyle(el);
        add(el, content, rects, style, 'text');
        if (rects.length > 1 && TALL.test(content)) {
          const lines = linesOf(node).map((line) => inkLine(line, style));
          found.at(-1).overlap = Math.max(...lines.slice(1).map((line, i) => lines[i].bottom - line.top));
        }
      }
    }
    for (const el of all('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]):not([type=image]),textarea,select')) {
      const box = el.getBoundingClientRect();
      if (!shown(el) || covered(el, [box])) continue;
      const style = getComputedStyle(el);
      const inner = { left: box.left + Number.parseFloat(style.paddingLeft) + 2, top: box.top + box.height / 2 - 6, width: Math.min(60, Math.max(4, box.width - 24)), height: 12 };
      const value = el.localName === 'select' ? el.selectedOptions[0]?.text : el.type === 'password' ? '' : el.value;
      if (value) add(el, value, [inner], style, 'value');
      else if (el.placeholder) add(el, el.placeholder, [inner], getComputedStyle(el, '::placeholder'), 'placeholder');
    }
    return found;
  };

  /** What sticks out of the page on the right, outermost first. Content inside its own scroller does not count. */
  const overflow = () => {
    const page = document.scrollingElement;
    const extra = page.scrollWidth - page.clientWidth;
    if (extra <= 1) return { extra: 0, culprits: [] };
    const wide = all('*').filter((el) => {
      const box = el.getBoundingClientRect();
      if (box.right + scrollX <= page.clientWidth + 1 || box.width === 0 || !shown(el)) return false;
      return !chain(parentOf(el)).some((node) => node !== document.body && node !== document.documentElement && getComputedStyle(node).overflowX !== 'visible');
    });
    return { extra, culprits: wide.filter((el) => !wide.includes(parentOf(el))).slice(0, 8).map((el) => ({ selector: nameOf(el), text: words(el), ...round(boxOf(el)) })) };
  };

  /** Scripts with marks stacked above and below the letters. */
  const TALL = /[\u0600-\u06ff\u0750-\u077f\u0900-\u0dff\u0e00-\u0fff\u1000-\u109f\u1780-\u17ff\ua9e0-\ua9ff\uaa60-\uaa7f]/;
  const pen = document.createElement('canvas').getContext('2d');
  /**
   * How far the drawn letters reach above and below the baseline, and the font's own box around them. The letters are
   * measured eight times as large, because small ones are rounded to whole pixels.
   */
  const inkOf = (text, style) => {
    const px = Number.parseFloat(style.fontSize);
    const size = (value) => { pen.font = `${style.fontStyle} ${style.fontWeight} ${value}px ${style.fontFamily}`; return pen.measureText(style.textTransform === 'uppercase' ? text.toUpperCase() : text); };
    const large = size(px * 8);
    const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = size(px);
    return { above: large.actualBoundingBoxAscent / 8, below: large.actualBoundingBoxDescent / 8, ascent, descent };
  };

  /** The lines of a text node, each with its box and its words. */
  const linesOf = (node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    if (rects.length < 2) return rects.map(({ top, height }) => ({ top, height, text: node.data }));
    const lines = [];
    for (let i = 0; i < Math.min(node.data.length, 4000); i += 1) {
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const { top, height } = range.getBoundingClientRect();
      const last = lines.at(-1);
      if (height && (!last || Math.abs(last.top - top) > 2)) lines.push({ top, height, text: node.data[i] });
      else if (last) last.text += node.data[i];
    }
    return lines;
  };

  /** Where the letters of a line really begin and end: the browser centres the font's own box in the one it reports. */
  const inkLine = ({ top, height, text }, style) => {
    const { above, below, ascent, descent } = inkOf(text, style);
    const ratio = height / (ascent + descent);
    const by = ratio > 0.9 && ratio < 1.1 ? 1 : ratio; // more than that is text enlarged by zoom or scale
    const baseline = top + (height - (ascent + descent) * by) / 2 + ascent * by;
    return { top: baseline - above * by, bottom: baseline + below * by };
  };

  /** The nearest ancestor that hides what sticks out of it. Null when it can be scrolled into view, or nothing hides it. */
  const cutterOf = (el) => {
    let { position } = getComputedStyle(el);
    for (let node = el; node && node !== document.body && node !== document.documentElement; node = parentOf(node)) {
      const style = getComputedStyle(node);
      if (node !== el) {
        // An element placed absolutely is only cut by ancestors that hold it.
        if (position === 'fixed') return null;
        if (position === 'absolute' && style.position === 'static' && style.transform === 'none') continue;
        position = style.position;
      }
      if (['inline', 'contents'].includes(style.display)) continue;
      // What hangs out of a scroller can be scrolled into view, except letters that hang out of its only line.
      if (['auto', 'scroll'].includes(style.overflowY)) return node.scrollHeight > node.clientHeight + 1 ? null : node;
      if (['hidden', 'clip'].includes(style.overflowY)) return node;
    }
    return null;
  };
  const textNodes = (el) => [...el.childNodes].filter((node) => node.nodeType === 3 && node.data.trim());

  /** From here on a cut can be seen: a mark under a small letter is hardly thicker than a pixel. */
  const CUT = 0.9;

  /**
   * Text that is cut off. Up and down the drawn letters are compared with the edge that hides them, because the browser's
   * scrollHeight speaks of the font's box: it reports uncut Burmese as cut and misses Khmer that is. `intended` marks an
   * ellipsis or a line clamp, which may still hide something that matters.
   */
  const clipped = () => {
    const found = new Map();
    const add = (el, words_, how, intended) => { if (!found.has(el)) found.set(el, { selector: nameOf(el), text: words_.replace(/\s+/g, ' ').trim().slice(0, 60), how, intended, ...round(boxOf(el)) }); };
    for (const el of all('*')) {
      const nodes = textNodes(el);
      if (!nodes.length || !shown(el) || el.matches('textarea,select,option')) continue;
      const style = getComputedStyle(el);
      if (['hidden', 'clip'].includes(style.overflowX) && el.scrollWidth > el.clientWidth + 1 && style.display !== 'inline') {
        const dots = style.textOverflow === 'ellipsis';
        add(el, words(el), dots ? 'ends in an ellipsis' : 'cut at the side', dots);
      }
      if (style.writingMode !== 'horizontal-tb') continue;
      const cutter = cutterOf(el);
      if (!cutter || found.has(cutter)) continue;
      const frame = getComputedStyle(cutter);
      const box = cutter.getBoundingClientRect();
      const [top, bottom] = [box.top + Number.parseFloat(frame.borderTopWidth), box.bottom - Number.parseFloat(frame.borderBottomWidth)];
      if (bottom - top < 2) continue; // folded away
      const near = Number.parseFloat(style.fontSize) * 0.7;
      const lines = nodes.flatMap((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        const all_ = range.getBoundingClientRect();
        return all_.top - near >= top && all_.bottom + near <= bottom ? [] : linesOf(node);
      });
      const clamp = frame.webkitLineClamp !== 'none' || style.webkitLineClamp !== 'none';
      let hidden = 0;
      let visible = 0;
      let worst = null;
      for (const line of lines) {
        const middle = line.top + line.height / 2;
        if (middle > bottom || middle < top) { hidden += 1; continue; }
        visible += 1;
        const ink = inkLine(line, style);
        const lost = Math.max(top - ink.top, ink.bottom - bottom);
        if (lost > CUT && lost > (worst?.lost ?? 0)) worst = { lost, edge: top - ink.top > ink.bottom - bottom ? 'top' : 'bottom', text: line.text };
      }
      if (worst) add(cutter, worst.text, `${Math.round(worst.lost)} px of the letters are cut at the ${worst.edge}`, false);
      else if (hidden && visible) add(cutter, words(el), `${hidden} of ${hidden + visible} lines are hidden`, clamp);
    }
    // The line of an input is as high as its line height and cuts what is taller.
    for (const el of all('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]):not([type=image]):not([type=password])')) {
      const text = el.value || el.placeholder;
      const style = getComputedStyle(el);
      if (!text || !shown(el) || style.lineHeight === 'normal') continue;
      const { above, below, ascent, descent } = inkOf(text, style);
      const lead = (Number.parseFloat(style.lineHeight) - ascent - descent) / 2;
      const lost = Math.max(above - ascent - lead, below - descent - lead);
      if (lost > CUT) add(el, text, `${Math.round(lost)} px of the letters are cut by the line height`, false);
    }
    return [...found.values()];
  };

  /** Gives the text the spacing a reader may set (WCAG 1.4.12). It says "at least", so nothing is made tighter. */
  const spaceOut = () => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;line-height:normal';
    document.body.append(probe);
    const natural = new Map();
    const plan = all('*').filter((el) => shown(el)).map((el) => {
      const style = getComputedStyle(el);
      const px = Number.parseFloat(style.fontSize);
      const own = textNodes(el).map((node) => node.data).join(' ').trim() || el.placeholder || '';
      let height = Number.parseFloat(style.lineHeight);
      if (style.lineHeight === 'normal') {
        const key = [style.fontFamily, px, style.fontWeight, TALL.test(own)].join('|');
        if (!natural.has(key)) {
          Object.assign(probe.style, { fontFamily: style.fontFamily, fontSize: style.fontSize, fontWeight: style.fontWeight });
          probe.textContent = own.slice(0, 40) || 'x';
          natural.set(key, probe.getBoundingClientRect().height);
        }
        height = natural.get(key);
      }
      const set = [];
      if (height < px * 1.5) set.push(['line-height', '1.5']);
      if (own && !TALL.test(own)) {
        if ((Number.parseFloat(style.letterSpacing) || 0) < px * 0.12) set.push(['letter-spacing', '0.12em']);
        if ((Number.parseFloat(style.wordSpacing) || 0) < px * 0.16) set.push(['word-spacing', '0.16em']);
      }
      if (el.localName === 'p' && Number.parseFloat(style.marginBottom) < px * 2) set.push(['margin-bottom', '2em']);
      return [el, set];
    });
    probe.remove();
    for (const [el, set] of plan) for (const [name, value] of set) el.style.setProperty(name, value, 'important');
  };

  const outline = () => {
    const headings = all('h1,h2,h3,h4,h5,h6,[role=heading]').filter(shown).map((el) => ({ level: Number(el.getAttribute('aria-level') ?? el.localName.slice(1)) || 2, text: words(el) }));
    const count = (selector) => document.querySelectorAll(selector).length;
    return {
      title: document.title, lang: document.documentElement.lang, viewport: document.querySelector('meta[name=viewport]')?.content ?? null, headings,
      landmarks: { main: count('main,[role=main]'), nav: count('nav,[role=navigation]'), header: count('body > header,[role=banner]'), footer: count('body > footer,[role=contentinfo]') },
      iframes: all('iframe').filter(shown).map((el) => el.src || 'inline'),
      imagesWithoutAlt: all('img').filter((el) => !el.hasAttribute('alt') && !el.closest('[aria-hidden=true]') && !/^(presentation|none)$/.test(el.getAttribute('role') ?? '') && shown(el)).map((el) => ({ selector: nameOf(el), src: el.currentSrc.slice(-80), ...round(boxOf(el)) })),
    };
  };

  const fields = () => all('input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]),select,textarea')
    .filter((el) => shown(el) || [...(el.labels ?? [])].some(shown))
    .map((el) => ({
      selector: nameOf(el), type: el.type, name: el.name || el.id, autocomplete: el.autocomplete, inputmode: el.inputMode, required: el.required, placeholder: el.placeholder ?? '', px: Number.parseFloat(getComputedStyle(el).fontSize), ...round(boxOf(el)),
      label: [...(el.labels ?? [])].map((label) => label.innerText.trim()).join(' ') || el.getAttribute('aria-label') || (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.innerText.trim() ?? '').join(' '),
    }));

  /** Movement that is still running: with reduced motion asked for, this list should hold nothing large or endless. */
  const moving = () => document.getAnimations({ subtree: true })
    .filter((animation) => animation.playState === 'running' && animation.effect?.target)
    .map((animation) => {
      const timing = animation.effect.getComputedTiming();
      const properties = [...new Set(animation.effect.getKeyframes().flatMap((frame) => Object.keys(frame)))].filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key));
      return { selector: nameOf(animation.effect.target), name: animation.animationName ?? animation.transitionProperty ?? animation.id, seconds: Number(timing.duration) / 1000, endless: timing.iterations === Infinity, properties };
    });

  const focused = () => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    if (!el || el === document.body || el === document.documentElement) return null;
    // A visually hidden checkbox or radio is drawn by its label, and so is its focus ring.
    const drawn = shown(el) ? el : [...(el.labels ?? [])].find(shown) ?? el;
    const box = drawn.getBoundingClientRect();
    const inView = box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth;
    // Four points a little inside the box: when every one belongs to something else, the focused control is covered.
    const points = [[0.5, 0.5], [0.15, 0.3], [0.85, 0.3], [0.5, 0.85]].map(([fx, fy]) => [box.left + box.width * fx, box.top + box.height * fy]).filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight);
    const hits = points.map(([x, y]) => document.elementFromPoint(x, y));
    const family = chain(el);
    const mine = (hit) => hit && (el.contains(hit) || family.includes(hit) || [...(el.labels ?? [])].some((label) => label.contains(hit)));
    return { selector: nameOf(el), text: words(el), tag: el.localName, visible: shown(drawn), inView, outline: getComputedStyle(drawn).outlineStyle !== 'none' && Number.parseFloat(getComputedStyle(drawn).outlineWidth) > 0, coveredBy: inView && points.length && !hits.some(mine) ? nameOf(hits[0] ?? document.body) : null, ...round(boxOf(drawn)) };
  };

  const cover = new CSSStyleSheet();
  const hideText = (css) => {
    if (css) cover.replaceSync(`@layer hidden{${css}}`);
    for (const root of roots()) {
      root.adoptedStyleSheets = [...root.adoptedStyleSheets].filter((sheet) => sheet !== cover);
      if (css) root.adoptedStyleSheets.push(cover);
    }
  };

  window.__measure = { hideText, liftFloating, putBack, nameOf, boxOf: (el) => round(boxOf(el)), targets, fakeControls, texts, overflow, clipped, spaceOut, outline, fields, moving, focused };
}

export async function prepare(page) {
  await page.evaluate(install);
}

/** Calls one of the measurements above by name. */
export async function measure(page, what) {
  await prepare(page);
  return page.evaluate((name) => window.__measure[name](), what);
}

/** Controls and images whose accessible name, as the browser computes it, is empty. */
export async function unnamed(page) {
  await prepare(page);
  const roles = new Set(['button', 'link', 'textbox', 'searchbox', 'combobox', 'listbox', 'checkbox', 'radio', 'switch', 'slider', 'spinbutton', 'tab', 'menuitem', 'image', 'dialog']);
  const { nodes } = await page.call('Accessibility.getFullAXTree');
  const found = [];
  for (const node of nodes) {
    if (node.ignored || !roles.has(node.role?.value) || node.name?.value?.trim() || !node.backendDOMNodeId) continue;
    const { object } = await page.call('DOM.resolveNode', { backendNodeId: node.backendDOMNodeId }).catch(() => ({}));
    if (!object) continue;
    const { result } = await page.call('Runtime.callFunctionOn', { objectId: object.objectId, returnByValue: true, functionDeclaration: 'function(){return this.nodeType===1?{selector:window.__measure.nameOf(this),...window.__measure.boxOf(this),tag:this.localName}:null}' });
    if (result.value && result.value.width > 0) found.push({ role: node.role.value, ...result.value });
    if (found.length >= 60) break;
  }
  return found;
}

/**
 * The fonts the browser really drew with, most used first: { family, own, glyphs, sample }. `own` = loaded by the page,
 * otherwise it is one of this machine's. A family the style sheet asks for and that is not in this list was not there.
 */
export async function fontsUsed(page, limit = 600) {
  await Promise.all([page.call('DOM.enable'), page.call('CSS.enable')]);
  const { root } = await page.call('DOM.getDocument', { depth: 0 });
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('body *')) if ([...el.childNodes].some((node) => node.nodeType === 3 && node.data.trim()) && el.checkVisibility()) el.setAttribute('data-has-words', '');
  });
  const { nodeIds } = await page.call('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-has-words]' });
  const found = new Map();
  await Promise.all(nodeIds.slice(0, limit).map(async (nodeId) => {
    const { fonts } = await page.call('CSS.getPlatformFontsForNode', { nodeId }).catch(() => ({ fonts: [] }));
    for (const { familyName, isCustomFont, glyphCount } of fonts) {
      const entry = found.get(familyName) ?? { family: familyName, own: isCustomFont, glyphs: 0, nodeId };
      entry.glyphs += glyphCount;
      found.set(familyName, entry);
    }
  }));
  const list = [...found.values()].sort((a, b) => b.glyphs - a.glyphs);
  await Promise.all(list.map(async (entry) => {
    const { object } = await page.call('DOM.resolveNode', { nodeId: entry.nodeId });
    const { result } = await page.call('Runtime.callFunctionOn', { objectId: object.objectId, returnByValue: true, functionDeclaration: 'function(){return this.textContent.trim().replace(/\\s+/g," ").slice(0,40)}' });
    entry.sample = result.value;
    delete entry.nodeId;
  }));
  await page.evaluate(() => document.querySelectorAll('[data-has-words]').forEach((el) => el.removeAttribute('data-has-words')));
  return list;
}

/** Drawn when no real font has the letters: boxes or pixel shapes, never what a reader should see. */
export const LAST_RESORT = /unifont|last ?resort/i;

/** Scrolls through the page so lazy images and scroll-triggered content appear, then returns to the top. */
export function wake(page) {
  return page.evaluate(async () => {
    const step = Math.max(200, innerHeight * 0.8);
    const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
    for (let y = 0; y < Math.min(document.scrollingElement.scrollHeight, 20_000); y += step) { scrollTo({ top: y, behavior: 'instant' }); await pause(60); }
    scrollTo({ top: 0, behavior: 'instant' });
    await Promise.race([Promise.all([...document.images].filter((img) => !img.complete).map((img) => img.decode().catch(() => {}))), pause(3000)]);
    await Promise.race([Promise.allSettled(document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished)), pause(2000)]);
    await pause(100);
  });
}

const HIDE_TEXT = `*,*::before,*::after{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;
  text-decoration-color:transparent!important;caret-color:transparent!important;transition:none!important;animation-play-state:paused!important}
  ::placeholder{color:transparent!important;-webkit-text-fill-color:transparent!important}`;

/**
 * Contrast of every text run against the pixels that are really behind it, so gradients, photos and translucent layers
 * count. `lens` is a second, empty page used to read the screenshot.
 *
 * ratio = contrast with the typical (median) pixel; worst = with the least favourable tenth of the pixels.
 * A run whose ratio passes and whose worst fails sits on an uneven background: look at it.
 */
export async function textContrast(page, lens) {
  const runs = await measure(page, 'texts');
  const picture = async () => (await page.screenshot({ fullPage: true, rough: true })).toString('base64');
  let withBars;
  let withoutBars;
  await page.evaluate((css) => window.__measure.hideText(css), HIDE_TEXT);
  try {
    withBars = await picture();
    // Text that happens to lie under a fixed bar is judged by its own background, not by the bar.
    if (await page.evaluate(() => window.__measure.liftFloating())) withoutBars = await picture();
  } finally {
    await page.evaluate(() => { window.__measure.putBack(); window.__measure.hideText(null); });
  }
  const pageWidth = await page.evaluate(() => Math.max(innerWidth, Math.min(document.scrollingElement.scrollWidth, 16384)));
  const read = (image, items) => lens.evaluate(async (data, width, list) => {
    const source = new Image();
    source.src = `data:image/png;base64,${data}`;
    await source.decode();
    const canvas = new OffscreenCanvas(source.width, source.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(source, 0, 0);
    const scale = source.width / width;
    const probe = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    const rgba = (color) => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = color; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data]; };
    const light = (v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
    const luminance = (r, g, b) => 0.2126 * light(r) + 0.7152 * light(g) + 0.0722 * light(b);
    return list.map((item) => {
      const [r, g, b, a] = rgba(item.color);
      const alpha = (a / 255) * item.opacity;
      const found = [];
      for (const rect of item.rects) {
        const x = Math.max(0, Math.floor(rect.x * scale));
        const y = Math.max(0, Math.floor(rect.y * scale));
        const w = Math.min(canvas.width - x, Math.ceil(rect.width * scale));
        const h = Math.min(canvas.height - y, Math.ceil(rect.height * scale));
        if (w < 1 || h < 1) continue;
        const { data: pixels } = context.getImageData(x, y, w, h);
        const step = Math.max(1, Math.floor((w * h) / 1500));
        for (let i = 0; i < w * h; i += step) {
          const [pr, pg, pb] = [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]];
          const text = luminance(r * alpha + pr * (1 - alpha), g * alpha + pg * (1 - alpha), b * alpha + pb * (1 - alpha));
          const back = luminance(pr, pg, pb);
          found.push({ ratio: (Math.max(text, back) + 0.05) / (Math.min(text, back) + 0.05), rgb: [pr, pg, pb] });
        }
      }
      if (!found.length) return null;
      found.sort((p, q) => p.ratio - q.ratio);
      const middle = found[Math.floor(found.length / 2)];
      const hex = (values) => `#${values.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
      const seen = [r, g, b].map((v, i) => v * alpha + middle.rgb[i] * (1 - alpha));
      return { ratio: middle.ratio, worst: found[Math.floor(found.length * 0.1)].ratio, text: hex(seen), background: hex(middle.rgb) };
    });
  }, image, pageWidth, items.map(({ color, opacity, rects }) => ({ color, opacity, rects })));
  const measured = new Map();
  for (const [image, group] of [[withBars, runs.filter((run) => run.floating || !withoutBars)], [withoutBars, runs.filter((run) => !run.floating && withoutBars)]]) {
    if (group.length) (await read(image, group)).forEach((result, index) => measured.set(group[index], result));
  }
  // Without a letter or digit it is an icon (✕ ›): graphics need 3:1.
  return runs.map((run) => ({ ...run, contrast: measured.get(run), need: run.large || !/[\p{L}\p{N}]/u.test(run.text) ? 3 : 4.5 }));
}

/**
 * Walks the page with the Tab key. For each stop: is anything drawn when it gets focus, is it on screen, is it covered?
 * Ends when focus leaves the page, comes back to the first stop, or after `limit` stops, and then walks back up.
 */
export async function focusWalk(page, lens, limit = 40) {
  await prepare(page);
  // Inside a layer, !important beats every !important of the page that is in none.
  await page.addStyle('@layer calm{*{caret-color:transparent!important;transition:none!important;scroll-behavior:auto!important}}');
  await page.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); });
  const stops = [];
  for (let step = 0; step < limit; step += 1) {
    await page.press('Tab');
    const stop = await page.evaluate(() => window.__measure.focused());
    if (!stop) break;
    if (stops.length && stop.selector === stops[0].selector && stop.x === stops[0].x && stop.y === stops[0].y) break;
    const previous = stops.at(-1);
    stop.stuck = !!previous && previous.selector === stop.selector && previous.x === stop.x && previous.y === stop.y;
    if (stop.inView && stop.visible) {
      const margin = 8;
      const clip = { x: Math.max(0, stop.x - margin), y: Math.max(0, stop.y - margin), width: Math.min(stop.width + margin * 2, 1600), height: Math.min(stop.height + margin * 2, 900) };
      const withFocus = await page.screenshot({ clip, rough: true });
      // Take focus away without moving the page, look again, and give it back.
      await page.evaluate(() => { window.__held = document.activeElement; window.__at = [scrollX, scrollY]; window.__held.blur(); scrollTo(...window.__at); });
      const without = await page.screenshot({ clip, rough: true });
      await page.evaluate(() => { window.__held.focus({ preventScroll: true, focusVisible: true }); scrollTo(...window.__at); });
      stop.changed = await lens.evaluate(async (first, second) => {
        const read = async (data) => {
          const picture = new Image();
          picture.src = `data:image/png;base64,${data}`;
          await picture.decode();
          const context = new OffscreenCanvas(picture.width, picture.height).getContext('2d');
          context.drawImage(picture, 0, 0);
          return context.getImageData(0, 0, picture.width, picture.height).data;
        };
        const [a, b] = [await read(first), await read(second)];
        let count = 0;
        for (let i = 0; i < Math.min(a.length, b.length); i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) count += 1;
        return count;
      }, withFocus.toString('base64'), without.toString('base64'));
    }
    stops.push(stop);
    if (stop.stuck) break;
  }
  // A bar at the top hides what is focused on the way back up, never on the way down.
  if (!stops.at(-1)?.stuck && await page.evaluate(() => document.scrollingElement.scrollHeight > innerHeight * 1.2)) {
    for (let step = stops.length; step > 0; step -= 1) {
      const stop = await page.evaluate(() => window.__measure.focused());
      const same = stop?.coveredBy && stops.find((item) => item.selector === stop.selector && !item.coveredBy);
      if (same) Object.assign(same, { coveredBy: stop.coveredBy, backwards: true });
      await page.press('Shift+Tab');
    }
  }
  return stops;
}

/** Scripts with marks stacked above and below the letters, so Latin line heights cut them. Null for all others. */
export const tallScript = (text) => {
  if (/[\u1000-\u109f\ua9e0-\ua9ff\uaa60-\uaa7f]/.test(text)) return 'Burmese';
  if (/[\u0e00-\u0e7f]/.test(text)) return 'Thai';
  if (/[\u1780-\u17ff]/.test(text)) return 'Khmer';
  if (/[\u0e80-\u0eff]/.test(text)) return 'Lao';
  if (/[\u0f00-\u0fff]/.test(text)) return 'Tibetan';
  if (/[\u0600-\u06ff\u0750-\u077f]/.test(text)) return 'Arabic script';
  return /[\u0900-\u0dff]/.test(text) ? 'Indic script' : null;
};

/** Under this multiple of the text size the lines of a script usually touch, whatever the font. */
export const LOWEST_LINE = { Burmese: 1.5, Khmer: 1.6, Lao: 1.5, Thai: 1.4, Tibetan: 2.1, 'Arabic script': 1.4, 'Indic script': 1.3 };
