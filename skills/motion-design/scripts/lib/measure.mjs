/**
 * Measures a rendered page: overflow, touch and pointer targets, text contrast by pixels, clipped text, names, headings,
 * focus order and focus visibility. Used by the audit and by the designer's own check of a prototype.
 *
 * Shared by several skills in this collection. Edit the canonical copy (skills/ui-ux-audit/scripts/lib/measure.mjs)
 * and run `python3 scripts/validate-skills.py --sync`.
 *
 * Everything here is a measurement, not a verdict. A person or an agent still looks at the screenshot.
 */

import fs from 'node:fs';

/** Runs inside the page and leaves window.__measure behind. It must not use anything from this file's scope. */
function install() {
  if (window.__measure) return;
  const CONTROLS = [
    'a[href]', 'button', 'input:not([type=hidden])', 'select', 'textarea', 'summary', 'audio[controls]', 'video[controls]', '[contenteditable=""]', '[contenteditable=true]',
    ...['button', 'link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'slider', 'spinbutton', 'combobox', 'textbox', 'searchbox', 'treeitem'].map((role) => `[role=${role}]`),
  ].join(',');
  const INTERACTIVE = `${CONTROLS},[tabindex]:not([tabindex^="-"])`;

  /** The document and every open shadow root in it. */
  const roots = () => {
    const list = [document];
    for (const root of list) for (const el of root.querySelectorAll('*')) if (el.shadowRoot) list.push(el.shadowRoot);
    return list;
  };
  const all = (selector) => roots().flatMap((root) => [...(root.body ?? root).querySelectorAll(selector)]);
  const parentOf = (node) => node.parentElement ?? node.getRootNode().host ?? null;

  /** Text for screen readers only: one pixel, or clipped away. */
  const forReaders = (el) => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return (box.width <= 1 && box.height <= 1 && style.overflowX !== 'visible') || /inset\(50%|inset\(100%/.test(style.clipPath) || (style.position === 'absolute' && /rect\(0/.test(style.clip));
  };
  /** Put beside the page, where no scrolling leads: a link that comes into view with the focus, a field that is a trap for robots. */
  const beside = (el, box) => {
    if (box.bottom > 0 && box.right > 0) return false;
    const leftwards = getComputedStyle(document.documentElement).direction === 'rtl'; // such a page scrolls to the left
    const off = (left, top) => box.bottom + top <= 0 || (box.right + left <= 0 && !leftwards);
    return off(scrollX, scrollY) || (off(0, 0) && chain(el).some((node) => getComputedStyle(node).position === 'fixed'));
  };
  const shown = (el) => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })) return false;
    const box = el.getBoundingClientRect();
    return box.width >= 1 && box.height >= 1 && !(box.width <= 1 && box.height <= 1) && !chain(el).slice(0, 4).some(forReaders) && !beside(el, box);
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

  /** Where a control can be pressed besides its own box: a link stretched over its card with ::after, a child that sticks out. */
  const stretched = (el) => {
    const number = (value) => Number.parseFloat(value) || 0;
    const inline = getComputedStyle(el).display === 'inline'; // its own box is one line high, whatever stands in it
    const parts = [...el.querySelectorAll('*')].slice(0, 40).filter((child) => { const style = getComputedStyle(child); return (inline || style.position === 'absolute') && style.pointerEvents !== 'none' && shown(child); }).map(boxOf);
    for (const name of ['::before', '::after']) {
      const style = getComputedStyle(el, name);
      if (style.content === 'none' || style.position !== 'absolute' || style.pointerEvents === 'none' || style.display === 'none') continue;
      let holder = el;
      while (holder !== document.body && getComputedStyle(holder).position === 'static' && getComputedStyle(holder).transform === 'none') holder = parentOf(holder);
      const frame = holder.getBoundingClientRect();
      const inner = style.boxSizing === 'border-box';
      const width = number(style.width) + (inner ? 0 : number(style.paddingLeft) + number(style.paddingRight));
      const height = number(style.height) + (inner ? 0 : number(style.paddingTop) + number(style.paddingBottom));
      const { e, f } = new DOMMatrixReadOnly(style.transform === 'none' ? '' : style.transform);
      const [tx = '0', ty = '0'] = style.translate === 'none' ? [] : style.translate.split(' ');
      const by = (value, whole) => (value.endsWith('%') ? (number(value) / 100) * whole : number(value));
      parts.push({ x: frame.left + scrollX + holder.clientLeft + number(style.left) + e + by(tx, width), y: frame.top + scrollY + holder.clientTop + number(style.top) + f + by(ty, height), width, height });
    }
    return parts.filter((box) => box.width > 1 && box.height > 1);
  };

  const wordsIn = new Intl.Segmenter(undefined, { granularity: 'word' });
  /**
   * WCAG 2.5.8 leaves out what the text around it makes that low: a word in a sentence, a name in a line of code. A word or
   * two beside a control ("Address: Change") are no sentence.
   */
  const inSentence = (el, style) => {
    if (!/^inline(-block)?$/.test(style.display) || !/[\p{L}\p{N}]/u.test(el.textContent) || paints(el, 0.1) || Number.parseFloat(style.borderTopWidth) > 0) return false;
    if (el.closest('pre,code')) return true;
    let block = parentOf(el);
    while (block && /^(inline|contents)$/.test(getComputedStyle(block).display)) block = parentOf(block);
    if (!block || !/^(block|list-item|table-cell|inline-block|flow-root)$/.test(getComputedStyle(block).display)) return false;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let count = 0;
    for (let node = walker.nextNode(); node && count < 3; node = walker.nextNode()) {
      let around = parentOf(node);
      if (around.closest(INTERACTIVE) || !shown(around)) continue;
      while (around !== block && /^(inline|contents)$/.test(getComputedStyle(around).display)) around = parentOf(around);
      if (around !== block) continue; // words in a block of their own stand on other lines
      for (const { segment, isWordLike } of wordsIn.segment(node.data)) if (isWordLike && /\p{L}/u.test(segment)) count += 1;
    }
    return count > 2;
  };

  const targets = () => {
    const seen = all(INTERACTIVE).filter((el) => shown(el) && !el.closest('[inert]'));
    // A checkbox inside or beside a visually hidden input is drawn by its label; the label is what people press.
    const hiddenInputs = all('input:not([type=hidden])').filter((el) => !shown(el) && [...(el.labels ?? [])].some(shown));
    // <a><button>Buy</button></a> is one target, the outer one. A scroll area that takes the focus, or a row with its own small button, is not the button.
    const same = (el) => seen.some((other) => other !== el && other.contains(el) && !el.matches('input,select,textarea') && words(other) === words(el));
    const frames = seen.filter((el) => !el.matches(CONTROLS) && el.querySelector(INTERACTIVE));
    const list = [...seen, ...hiddenInputs]
      .filter((el) => !frames.includes(el) && !same(el))
      .map((el) => {
        const type = el.localName === 'input' ? el.type : '';
        let box = shown(el) ? stretched(el).reduce(join, boxOf(el)) : null;
        if (['checkbox', 'radio', 'file'].includes(type)) for (const label of el.labels ?? []) if (shown(label)) box = box ? join(box, boxOf(label)) : boxOf(label);
        const style = getComputedStyle(el);
        const block = el.closest('p,li,td,dd,dt,figcaption,blockquote,label,h1,h2,h3,h4,h5,h6') ?? el.parentElement;
        const inline = (el.localName === 'a' && style.display === 'inline' && !!block
          && [...block.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim().length > 1)) || inSentence(el, style);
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

  const alphaOf = (color) => (color === 'transparent' ? 0 : Number(color.match(/^rgba\(.*,\s*([\d.]+)\)$|\/\s*([\d.]+)\)$/)?.slice(1).find(Boolean) ?? 1));
  /** Whether this element puts something over what lies below it: a picture, a ground at least this dense, or frosted glass. */
  const paints = (el, alpha) => { const style = getComputedStyle(el); return /^(img|video|canvas|iframe|picture)$/.test(el.localName) || alphaOf(style.backgroundColor) > alpha || style.backgroundImage !== 'none' || parseFloat(style.backdropFilter?.match(/blur\(([\d.]+)px/)?.[1]) >= 6; };
  /** The parents of `el`, itself included, that `other` does not share. */
  const apart = (el, other) => { const across = chain(other); const up = chain(el); return up.slice(0, up.findIndex((node) => across.includes(node))); };

  /** What is drawn on top of all these boxes: a cookie bar, an open dialog, a sticky header. Only the current view can be asked. */
  const onTopOf = (el, rects) => {
    const middle = rects.map((r) => [r.left + r.width / 2, r.top + r.height / 2]).filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight);
    const family = chain(el);
    const hits = middle.map(([x, y]) => {
      const hit = document.elementFromPoint(x, y);
      // A link stretched over a card is on top and hides nothing.
      return hit && !family.includes(hit) && !el.contains(hit) && !el.getRootNode().elementFromPoint?.(x, y)?.contains(el) && apart(hit, el).some((node) => paints(node, 0.1)) ? hit : null;
    });
    return hits.every(Boolean) ? hits[0] : undefined;
  };

  /** Bars, bubbles and dialogs that stay in place while the page scrolls under them. */
  const floats = (el) => ['fixed', 'sticky'].includes(getComputedStyle(el).position);
  let lifted = [];
  /** The boxes of all that floats, to see which texts lie under them. */
  const floating = () => all('*').filter((el) => floats(el) && shown(el)).map((el) => round(boxOf(el)));
  const liftFloating = () => {
    lifted = all('*').filter((el) => floats(el) && shown(el)).map((el) => [el, el.style.getPropertyValue('visibility'), el.style.getPropertyPriority('visibility')]);
    for (const [el] of lifted) el.style.setProperty('visibility', 'hidden', 'important');
    return lifted.length;
  };
  const putBack = () => {
    for (const [el, value, priority] of lifted) el.style.setProperty('visibility', value, priority);
    lifted = [];
  };

  /** Whether a line can break inside this text. A name of one syllable or a time of day never needs a second line. */
  const breakable = (el, content, style) => {
    if (/nowrap|^pre$/.test(style.whiteSpace)) return false;
    if (!TALL.test(content)) return true;
    const probe = document.createElement('div');
    probe.lang = el.closest('[lang]')?.lang ?? '';
    probe.textContent = content;
    for (const name of ['font', 'wordBreak', 'lineBreak', 'whiteSpace']) probe.style[name] = style[name];
    Object.assign(probe.style, { position: 'absolute', visibility: 'hidden', width: 0 });
    document.documentElement.append(probe);
    const range = document.createRange();
    range.selectNodeContents(probe);
    const lines = range.getClientRects().length;
    probe.remove();
    return lines > 1;
  };

  /**
   * Marks texts that are drawn over each other with `over`. A bar that floats above what scrolls, and a menu with a
   * ground of its own, cover the text below them and are no mistake. A line that its frame cuts off is drawn over nothing.
   */
  const markPiles = (found, live) => {
    const runs = live.map(({ el, node, rects, style }, index) => ({
      el, node, rects, style, run: found[index], left: Math.min(...rects.map((r) => r.left)), right: Math.max(...rects.map((r) => r.right)), top: Math.min(...rects.map((r) => r.top)), bottom: Math.max(...rects.map((r) => r.bottom)),
    })).filter(({ node, run }) => node && run.opacity > 0.1).sort((a, b) => a.top - b.top);
    const inks = (run) => (run.inks ??= linesOf(run.node).flatMap((line, i) => {
      const { top, bottom } = inkLine(line, run.style);
      const { left = 0, right = 0 } = run.rects[i] ?? {};
      const seen = inSight(run.el, { x: left + scrollX, y: top + scrollY, width: right - left, height: bottom - top });
      return seen.by ? [] : [{ left: seen.x, right: seen.x + seen.width, top: seen.y, bottom: seen.y + seen.height }];
    }));
    const meet = (a, b) => inks(a).some((p) => inks(b).some((q) => Math.min(p.right, q.right) - Math.max(p.left, q.left) > 3
      && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > Math.max(2, 0.25 * Math.min(p.bottom - p.top, q.bottom - q.top))));
    runs.forEach((a, i) => {
      for (let j = i + 1; j < runs.length && runs[j].top < a.bottom; j += 1) {
        const b = runs[j];
        if (a.el === b.el || a.run.over || a.run.floating !== b.run.floating || Math.min(a.right, b.right) - Math.max(a.left, b.left) < 3 || !meet(a, b)) continue;
        if (![...apart(a.el, b.el), ...apart(b.el, a.el)].some((el) => paints(el, 0.6))) a.run.over = { selector: b.run.selector, text: b.run.text };
      }
    });
  };

  /**
   * What of a box can be seen, after everything around it that scrolls or cuts. If nothing is left: `by`, the frame that hides
   * it. Boxes are measured from the top left of the page.
   */
  const inSight = (el, { x, y, width, height }) => {
    let [left, right, top, bottom] = [x - scrollX, x - scrollX + width, y - scrollY, y - scrollY + height];
    let { position } = getComputedStyle(el);
    for (let node = el; node && node !== document.body && node !== document.documentElement; node = parentOf(node)) {
      const style = getComputedStyle(node);
      if (node !== el) {
        if (position === 'fixed') break;
        if (position === 'absolute' && style.position === 'static' && style.transform === 'none') continue;
        position = style.position;
      }
      if (['inline', 'contents'].includes(style.display)) continue;
      const own = node.getBoundingClientRect();
      if (style.overflowX !== 'visible') [left, right] = [Math.max(left, own.left), Math.min(right, own.right)];
      if (style.overflowY !== 'visible') [top, bottom] = [Math.max(top, own.top), Math.min(bottom, own.bottom)];
      if (right - left < 1 || bottom - top < 1) return { by: node };
    }
    return { x: left + scrollX, y: top + scrollY, width: right - left, height: bottom - top };
  };
  const scrolls = (node) => { const { overflowX, overflowY } = getComputedStyle(node); return /auto|scroll/.test(overflowX + overflowY) && (node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1); };
  /** Whether somebody can scroll it free from what covers it: a row under the bar of its own sheet, or beyond the edge of its list. */
  const comesFree = (el, on) => {
    const { by } = inSight(el, boxOf(el));
    return by ? scrolls(by) : chain(el).some((node) => node !== document.body && node !== document.documentElement && node.contains(on) && scrolls(node));
  };
  /** Covered for good, like a page behind a dialog. */
  const buried = (el, rects) => { const on = onTopOf(el, rects); return !!on && !comesFree(el, on); };

  /** The texts found last, for `sight` and `reveal`: they are asked again after something has been scrolled. */
  let last = [];
  /** Where the letters of these texts can be seen now. `waits`: nowhere, but somebody can scroll them into sight. */
  const sight = () => last.map(({ el, at, rects }) => {
    const now = boxOf(el);
    const parts = el.isConnected ? rects.map((r) => inSight(el, { x: r.x + now.x - at.x, y: (r.inkY ?? r.y) + now.y - at.y, width: r.width, height: r.ink ?? r.height })) : [];
    const seen = parts.filter(({ by }) => !by).map((r) => ({ ...r, on: onTopOf(el, [{ left: r.x - scrollX, top: r.y - scrollY, width: r.width, height: r.height }]) }));
    const hidden = parts.length > 0 && seen.every(({ on }) => on);
    return { rects: seen.map(({ on, ...r }) => ({ ...r, covered: !!on })), waits: hidden && (seen.length ? comesFree(el, seen[0].on) : scrolls(parts[0].by)) };
  });
  const moved = new Map();
  /** Scrolls one of these texts into the middle of everything around it that scrolls. `rest` puts all of it back. */
  const reveal = (index) => {
    const { el } = last[index];
    for (const node of [document.scrollingElement, ...chain(el)]) if (!moved.has(node)) moved.set(node, [node.scrollLeft, node.scrollTop]);
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  };
  const rest = () => { for (const [node, [left, top]] of moved) if (node.scrollLeft !== left || node.scrollTop !== top) node.scrollTo({ left, top, behavior: 'instant' }); moved.clear(); };

  /** Every run of visible text with its style, and the boxes it covers, in page coordinates. */
  const texts = () => {
    const found = [];
    const live = [];
    const add = (el, content, rects, style, kind, node) => {
      const parents = chain(el);
      live.push({ el, node, rects, style });
      const opacity = parents.reduce((total, node) => total * Number.parseFloat(getComputedStyle(node).opacity), 1);
      const odd = parents.some((node) => { const s = getComputedStyle(node); return s.mixBlendMode !== 'normal' || (s.filter !== 'none' && !/^drop-shadow/.test(s.filter)); });
      const px = Number.parseFloat(style.fontSize);
      const weight = Number.parseInt(style.fontWeight, 10);
      const drawing = el instanceof SVGElement && !!el.ownerSVGElement;
      const flat = !drawing || !/^url|^none|context/.test(style.fill);
      found.push({
        selector: nameOf(el), text: content.slice(0, 80), kind, color: drawing && flat ? style.fill : style.webkitTextFillColor || style.color, opacity: drawing ? opacity * Number.parseFloat(style.fillOpacity) : opacity,
        gradientText: style.webkitBackgroundClip === 'text' || style.backgroundClip === 'text' || !flat, odd,
        px, weight, lineHeight: style.lineHeight === 'normal' ? null : Number.parseFloat(style.lineHeight), letterSpacing: Number.parseFloat(style.letterSpacing) || 0,
        family: style.fontFamily, large: px >= 24 || (px >= 18.66 && weight >= 700),
        disabled: !!el.closest(':disabled,[aria-disabled=true],[inert]'), ariaHidden: !!el.closest('[aria-hidden=true]'),
        floating: parents.some(floats), wraps: kind === 'text' && (rects.length > 1 || breakable(el, content, style)),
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
        if (!rects.length || buried(el, rects)) continue;
        const style = getComputedStyle(el);
        const flat = style.writingMode === 'horizontal-tb';
        add(el, content, rects, style, 'text', flat ? node : null);
        // The box of a line is as tall as its font, and that of a tall script reaches out of its button. The ground that
        // counts is the one behind the letters.
        if (flat) {
          const ink = content.slice(0, 200);
          for (const [i, rect] of rects.entries()) {
            const { top, bottom } = inkLine({ top: rect.top, height: rect.height, text: ink }, style);
            if (bottom - top > 1) Object.assign(found.at(-1).rects[i], { inkY: top + scrollY, ink: bottom - top });
          }
        }
        if (rects.length > 1 && TALL.test(content)) {
          const lines = linesOf(node).map((line) => inkLine(line, style));
          found.at(-1).overlap = Math.max(...lines.slice(1).map((line, i) => lines[i].bottom - line.top));
        }
      }
    }
    for (const el of all('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]):not([type=image]),textarea,select')) {
      const box = el.getBoundingClientRect();
      if (!shown(el) || buried(el, [box])) continue;
      const style = getComputedStyle(el);
      const inner = { left: box.left + Number.parseFloat(style.paddingLeft) + 2, top: box.top + box.height / 2 - 6, width: Math.min(60, Math.max(4, box.width - 24)), height: 12 };
      const value = el.localName === 'select' ? el.selectedOptions[0]?.text : el.type === 'password' ? '' : el.value;
      if (value) add(el, value, [inner], style, 'value');
      else if (el.placeholder) add(el, el.placeholder, [inner], getComputedStyle(el, '::placeholder'), 'placeholder');
    }
    markPiles(found, live);
    last = found.map(({ rects }, i) => ({ el: live[i].el, at: boxOf(live[i].el), rects }));
    return found;
  };

  /** By how many px the page scrolls sideways. One that hides what sticks out does not scroll: `cutAway` says what is lost there. */
  const spill = () => {
    const page = document.scrollingElement;
    const [root, body] = [document.documentElement, document.body].map((el) => getComputedStyle(el).overflowX);
    const extra = page.scrollWidth - page.clientWidth;
    return extra <= 1 || /hidden|clip/.test(root === 'visible' ? body : root) ? 0 : extra;
  };

  /** What sticks out of the page on the right, outermost first. Content inside its own scroller does not count. */
  const overflow = () => {
    const page = document.scrollingElement;
    const extra = spill();
    if (!extra) return { extra, culprits: [] };
    const out = all('*').filter((el) => {
      const box = el.getBoundingClientRect();
      if (box.right + scrollX <= page.clientWidth + 1 || box.width === 0) return false;
      return !chain(parentOf(el)).some((node) => node !== document.body && node !== document.documentElement && getComputedStyle(node).overflowX !== 'visible');
    });
    // Text for screen readers only can push the page wider too, and nobody sees why.
    let wide = out.some(shown) ? out.filter(shown) : out;
    // A long word leaves its box, and the box stays as narrow as before.
    if (!wide.length) {
      const range = document.createRange();
      wide = all('*').filter((el) => textNodes(el).some((node) => { range.selectNodeContents(node); return range.getBoundingClientRect().right + scrollX > page.clientWidth + 1; }) && shown(el));
    }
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
   * ellipsis or a line clamp, which may still hide something that matters. `lost` is the share of the lines that is hidden.
   * With `whole`, frames that hide all of their text count too: most are folded on purpose, so ask before and after a change.
   */
  const clipped = (whole = false) => {
    const found = new Map();
    const add = (el, words_, how, intended, lost = 0) => { if (!found.has(el)) found.set(el, { selector: nameOf(el), text: words_.replace(/\s+/g, ' ').trim().slice(0, 60), how, intended, lost, ...round(boxOf(el)) }); };
    for (const el of all('*')) {
      const nodes = textNodes(el);
      if (!nodes.length || !shown(el) || el.matches('textarea,select,option')) continue;
      const style = getComputedStyle(el);
      let block = el; // a link in a cell is cut by the cell
      while (['inline', 'contents'].includes(getComputedStyle(block).display) && parentOf(block)) block = parentOf(block);
      const own = getComputedStyle(block);
      if (['hidden', 'clip'].includes(own.overflowX) && block.scrollWidth > block.clientWidth + 1) {
        const dots = own.textOverflow === 'ellipsis';
        add(block, words(block), dots ? 'ends in an ellipsis' : 'cut at the side', dots);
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
      if (worst) add(cutter, worst.text, `${Math.round(worst.lost)} px of the letters are cut at the ${worst.edge}`, false, hidden / (hidden + visible));
      else if (hidden && visible) add(cutter, words(el), `${hidden} of ${hidden + visible} lines are hidden`, clamp, hidden / (hidden + visible));
      else if (hidden && whole) add(cutter, words(el), hidden > 1 ? `all ${hidden} lines are hidden` : 'its only line is hidden', clamp, 1);
    }
    // The line of an input is as high as its line height and cuts what is taller. An empty one is asked with words of this
    // page: what people type is as tall as what the page writes.
    const lostIn = (content, style) => {
      const { above, below, ascent, descent } = inkOf(content, style);
      const lead = (Number.parseFloat(style.lineHeight) - ascent - descent) / 2;
      return Math.max(above - ascent - lead, below - descent - lead);
    };
    let typed = [...new Set(document.body.innerText.match(/[\p{L}\p{M}]{1,29}/gu) ?? [])].filter((word) => TALL.test(word)).slice(0, 300);
    for (const el of all('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]):not([type=image]):not([type=password])')) {
      const text = el.value || el.placeholder;
      const style = getComputedStyle(el);
      if (!shown(el) || style.lineHeight === 'normal') continue;
      const lost = text ? lostIn(text, style) : 0;
      if (lost > CUT) add(el, text, `${Math.round(lost)} px of the letters are cut by the line height`, false);
      if (lost > CUT || !typed.length || !/^(text|search|tel)$/.test(el.type)) continue;
      const samples = el.type === 'tel' || /numeric|decimal|tel/.test(el.inputMode) ? (/[\u1000-\u109f]/.test(typed[0]) ? ['၀၉၂၃၅၆၇'] : []) : typed;
      const worst = samples.map((word) => ({ word, lost: lostIn(word, style) })).sort((a, b) => b.lost - a.lost);
      if (samples === typed) typed = worst.slice(0, 12).map(({ word }) => word); // enough for the next field
      if (worst[0]?.lost > CUT) add(el, words(el) || el.name, `${Math.round(worst[0].lost)} px of the letters will be cut by the line height when somebody types "${worst[0].word}"`, false);
    }
    // What somebody types scrolls along; a hint does not.
    for (const el of all('input[placeholder]')) {
      const style = getComputedStyle(el);
      if (el.value || !el.placeholder || !shown(el) || found.has(el)) continue;
      pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const more = pen.measureText(el.placeholder).width - (el.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight));
      if (more > 1) add(el, el.placeholder, `the hint is ${Math.ceil(more)} px longer than its field`, false);
    }
    return [...found.values()];
  };

  /**
   * Burmese has spaces between phrases, not between words, and the browser ends a line where it can: `torn` when the next
   * one begins with the letter that closes a syllable, which is wrong everywhere. The others are lines that end inside a
   * phrase, in short texts of controls and headings only.
   */
  const splits = () => {
    const found = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = parentOf(node);
      if (!/[\u1000-\u109f\ua9e0-\ua9fe\uaa60-\uaa7f]/.test(node.data) || !el || el.closest('script,style,noscript,textarea') || !shown(el)) continue;
      const short = node.data.trim().length <= 70 && el.closest('h1,h2,h3,h4,[role=heading],button,a,label,legend,th,summary,[role=tab],[role=button]');
      const lines = linesOf(node).map(({ text }) => text.replace(/[\u2060\u200b]/g, ''));
      lines.slice(1).forEach((line, i) => {
        const torn = /^[\u1000-\u1021]\u1037?[\u103a\u1039]/.test(line) && /[\u1000-\u109f]$/.test(lines[i]);
        if (torn || (short && !/[\s\u104a\u104b,.:;!?/)\u2013\u2014-]$/.test(lines[i]) && !/^\s/.test(line))) found.push({ selector: nameOf(short || el), text: `${lines[i].slice(-14)}|${line.slice(0, 14)}`, torn, ...round(boxOf(short || el)) });
      });
    }
    return found;
  };

  /**
   * Words of Latin, Greek or Cyrillic letters that a line break tears in two, because their column is too narrow and the
   * style allows it. Not reported: a break with a hyphen, and what has to break somewhere, such as an address or a number.
   */
  const torn = () => {
    const found = [];
    const range = document.createRange();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = parentOf(node);
      if (!/[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]{4}/u.test(node.data) || !el || el.closest('script,style,noscript,textarea,code,pre,kbd,samp')) continue;
      range.selectNodeContents(node);
      if (range.getClientRects().length < 2 || !shown(el) || getComputedStyle(el).hyphens === 'auto') continue;
      for (const { 0: token, index } of node.data.matchAll(/\S{4,30}/g)) {
        if (/[\d@/_\u00ad\u200b]|\w\.\w/.test(token)) continue;
        for (const { 0: word, index: at } of token.matchAll(/[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{M}]{4,}/gu)) {
          range.setStart(node, index + at);
          range.setEnd(node, index + at + word.length);
          const tops = [...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top));
          if (Math.max(...tops) - Math.min(...tops) < 4) continue;
          let cut = 1; // the first letter that stands on another line
          for (; cut < word.length - 1; cut += 1) { range.setStart(node, index + at + cut); range.setEnd(node, index + at + cut + 1); if (Math.abs(range.getBoundingClientRect().top - tops[0]) > 3) break; }
          found.push({ selector: nameOf(el), text: `${word.slice(0, cut)}|${word.slice(cut)}`, ...round(boxOf(el)) });
          break;
        }
        if (found.length >= 40) return found;
      }
    }
    return found;
  };

  /**
   * Text that sticks out of the box that is drawn round it: a label wider than its button, a line below the edge of its
   * card. Neither the page nor the box says so, because nothing is cut and nothing scrolls. What is placed on an edge on
   * purpose (a badge, a floating label) has a position of its own and does not count.
   */
  const outside = () => {
    const found = [];
    const range = document.createRange();
    const seen = new Set();
    for (const el of all('*')) {
      const nodes = textNodes(el);
      if (!nodes.length || !shown(el) || el.closest('svg') || el.matches('option,textarea,select')) continue;
      let box = null;
      for (let node = el; node && node !== document.body && node !== document.documentElement; node = parentOf(node)) {
        const style = getComputedStyle(node);
        if (style.display === 'inline' || style.display === 'contents') continue;
        if (style.overflowX !== 'visible' || style.overflowY !== 'visible') break; // it scrolls, or it cuts: that is another question
        const sides = ['Top', 'Right', 'Bottom', 'Left'].filter((side) => Number.parseFloat(style[`border${side}Width`]) > 0 && alphaOf(style[`border${side}Color`]) > 0.1).length;
        if (sides === 4 || alphaOf(style.backgroundColor) > 0.1 || style.backgroundImage !== 'none') { box = node; break; }
        if (style.position === 'absolute' || style.position === 'fixed' || style.transform !== 'none' || style.translate !== 'none') break;
      }
      if (!box || seen.has(box) || box === document.body) continue;
      const frame = box.getBoundingClientRect();
      const style = getComputedStyle(el);
      for (const node of nodes) {
        range.selectNodeContents(node);
        const lines = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
        if (!lines.length) continue;
        const wide = Math.max(frame.left - Math.min(...lines.map((r) => r.left)), Math.max(...lines.map((r) => r.right)) - frame.right);
        const last = lines.reduce((low, line) => (line.bottom > low.bottom ? line : low));
        const low = style.writingMode === 'horizontal-tb' ? inkLine({ top: last.top, height: last.height, text: node.data.trim().slice(-40) }, style).bottom - frame.bottom : 0;
        if (Math.max(wide, low) < 2) continue;
        seen.add(box);
        found.push({ selector: nameOf(box), text: node.data.replace(/\s+/g, ' ').trim().slice(0, 60), how: wide >= low ? `${Math.round(wide)} px wider than its box` : `${Math.round(low)} px below the edge of its box`, ...round(boxOf(box)) });
        break;
      }
    }
    return found;
  };

  /**
   * The nearest frame that cuts this box away: 'side' or 'height', and nothing scrolls it into view. A row of slides that is
   * pushed along, a drawer that waits outside and a part that is folded together hide on purpose and do not count.
   * `lost` says how much has to be missing, from the px that lie outside and the share that is still to be seen. `inside`: the
   * box is something in the element, such as its letters, which the element itself may cut.
   */
  const frameOver = (el, box, lost, inside = false) => {
    let [left, right, top, bottom] = [box.left, box.right, box.top, box.bottom];
    let { position } = getComputedStyle(el);
    let [moved, placed] = [false, null];
    for (let node = el; node; node = parentOf(node)) {
      const style = getComputedStyle(node);
      const whole = node === document.body || node === document.documentElement;
      if (node !== el) {
        if (position === 'fixed') return null;
        if (position === 'absolute' && style.position === 'static' && style.transform === 'none' && !whole) continue;
        position = style.position;
      }
      if (['inline', 'contents'].includes(style.display)) continue;
      if ((node !== el || inside) && (style.overflowX !== 'visible' || style.overflowY !== 'visible')) {
        const own = node.getBoundingClientRect();
        const px = (name) => Number.parseFloat(style[name]) || 0;
        // What the page itself cuts ends at the window. Downwards a page always scrolls.
        const frame = whole ? { left: 0, right: document.documentElement.clientWidth, top: -1e6, bottom: 1e6 }
          : { left: own.left + px('borderLeftWidth'), right: own.right - px('borderRightWidth'), top: own.top + px('borderTopWidth'), bottom: own.bottom - px('borderBottomWidth') };
        if (frame.right - frame.left < 24 || frame.bottom - frame.top < 24) return null; // folded together
        const away = placed && (placed.left >= frame.right - 1 || placed.right <= frame.left + 1 || placed.top >= frame.bottom - 1 || placed.bottom <= frame.top + 1);
        if (moved || away || style.scrollSnapType !== 'none') return null;
        for (const [way, from, to, start, end] of [['side', left, right, frame.left, frame.right], ['height', top, bottom, frame.top, frame.bottom]]) {
          const rule = way === 'side' ? style.overflowX : style.overflowY;
          const scrolls = ['auto', 'scroll'].includes(rule) && (way === 'side' ? node.scrollWidth > node.clientWidth + 1 : node.scrollHeight > node.clientHeight + 1);
          if (rule === 'visible') continue;
          if (!scrolls && lost(way, Math.max(start - from, to - end), (Math.min(to, end) - Math.max(from, start)) / Math.max(1, to - from))) return { frame: node, way };
          // Scrolled into view it stands inside, so the next frame outwards has to cut the frame itself.
          if (way === 'side') [left, right] = [Math.max(left, start), Math.min(right, end)]; else [top, bottom] = [Math.max(top, start), Math.min(bottom, end)];
          if (way === 'side' ? right <= left : bottom <= top) { if (way === 'side') [left, right] = [start, end]; else [top, bottom] = [start, end]; }
        }
      }
      if (style.transform !== 'none' || style.translate !== 'none') moved = true;
      if (['absolute', 'fixed'].includes(style.position)) placed = node.getBoundingClientRect();
      if (node === document.documentElement) return null;
    }
    return null;
  };

  /**
   * Parts of the page that a frame cuts away although nothing scrolls there: controls that nobody can reach with a finger, and
   * letters behind the side of a card. One entry for each frame.
   */
  const cutAway = () => {
    const found = new Map();
    const note = (frame, kind, text) => { const entry = found.get(frame) ?? { controls: new Set(), texts: new Set() }; entry[kind].add(text); found.set(frame, entry); };
    for (const el of all(INTERACTIVE)) {
      if (!shown(el) || el.closest('[inert],[aria-hidden=true]')) continue;
      const hit = frameOver(el, el.getBoundingClientRect(), (way, px, seen) => px > 2 && seen < 0.5);
      if (hit) note(hit.frame, 'controls', words(el) || nameOf(el));
    }
    const range = document.createRange();
    for (const el of all('*')) {
      const nodes = textNodes(el);
      if (!nodes.length || !shown(el) || el.closest(`svg,[aria-hidden=true],[inert],${INTERACTIVE}`) || el.matches('option,textarea,select')) continue;
      for (const node of nodes) {
        range.selectNodeContents(node);
        const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
        if (!rects.length) continue;
        const box = { left: Math.min(...rects.map((r) => r.left)), right: Math.max(...rects.map((r) => r.right)), top: rects[0].top, bottom: rects.at(-1).bottom };
        const hit = frameOver(el, box, (way, px) => way === 'side' && px > 2, true);
        // What a box cuts of its own words is told by `clipped`.
        if (hit && hit.frame !== el && getComputedStyle(hit.frame).textOverflow !== 'ellipsis') { note(hit.frame, 'texts', node.data.replace(/\s+/g, ' ').trim().slice(0, 40)); break; }
      }
    }
    return [...found].map(([frame, { controls, texts: letters }]) => {
      const names = [...new Set([...controls, ...letters])];
      const how = [controls.size && `${controls.size} control${controls.size > 1 ? 's' : ''}`, letters.size && `${letters.size} text${letters.size > 1 ? 's' : ''}`].filter(Boolean).join(' and ');
      const box = frame === document.body || frame === document.documentElement ? { x: 0, y: 0, width: innerWidth, height: innerHeight } : boxOf(frame);
      return { selector: nameOf(frame), text: names.slice(0, 4).join(', ').slice(0, 80), how: `${how} cut away, and nothing scrolls there`, ...round(box) };
    });
  };

  /** All that has no room at the present width, each with its kind. */
  const noRoom = () => {
    const { extra, culprits } = overflow();
    const list = (kind, items) => items.map((item) => ({ kind, ...item }));
    return [
      ...(extra ? list('wide', culprits.length ? culprits : [{ selector: '', text: '' }]).map((item) => ({ ...item, extra, how: `${extra} px too wide` })) : []),
      ...list('torn', torn()), ...list('outside', outside()), ...list('clipped', clipped()), ...list('cutAway', cutAway()),
    ];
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

  /** Doubles the size of all text and nothing else, as a browser that zooms only text does (WCAG 1.4.4). */
  const enlarge = () => {
    const plan = all('*').filter((el) => shown(el) && !el.closest('svg') && (textNodes(el).length || el.matches('input,select,textarea'))).map((el) => {
      const style = getComputedStyle(el);
      return [el, Number.parseFloat(style.fontSize) * 2, Number.parseFloat(style.lineHeight) * 2];
    });
    for (const [el, size, line] of plan) {
      el.style.setProperty('font-size', `${size}px`, 'important');
      if (line) el.style.setProperty('line-height', `${line}px`, 'important');
    }
  };

  const outline = () => {
    // A heading that is only read out belongs to the outline too.
    const readOut = (el) => el.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true }) && !el.closest('[aria-hidden=true],[inert]');
    const headings = all('h1,h2,h3,h4,h5,h6,[role=heading]').filter(readOut).map((el) => ({ level: Number(el.getAttribute('aria-level') ?? el.localName.slice(1)) || 2, text: words(el) }));
    const count = (selector) => document.querySelectorAll(selector).length;
    return {
      title: document.title, lang: document.documentElement.lang, viewport: document.querySelector('meta[name=viewport]')?.content ?? null, headings,
      landmarks: { main: count('main,[role=main]'), nav: count('nav,[role=navigation]'), header: count('body > header,[role=banner]'), footer: count('body > footer,[role=contentinfo]') },
      iframes: all('iframe').filter(shown).map((el) => el.src || 'inline'),
      imagesWithoutAlt: all('img').filter((el) => !el.hasAttribute('alt') && !el.closest('[aria-hidden=true]') && !/^(presentation|none)$/.test(el.getAttribute('role') ?? '') && shown(el)).map((el) => ({ selector: nameOf(el), src: el.currentSrc.slice(-80), ...round(boxOf(el)) })),
    };
  };

  /** How many letters of each script stand under the language of the page, without those under a `lang` of their own. */
  const scripts = () => {
    const SCRIPTS = { my: /\p{Script=Myanmar}/gu, th: /\p{Script=Thai}/gu, km: /\p{Script=Khmer}/gu, lo: /\p{Script=Lao}/gu, bo: /\p{Script=Tibetan}/gu, ar: /\p{Script=Arabic}/gu, he: /\p{Script=Hebrew}/gu, hi: /\p{Script=Devanagari}/gu, bn: /\p{Script=Bengali}/gu, ta: /\p{Script=Tamil}/gu, te: /\p{Script=Telugu}/gu, el: /\p{Script=Greek}/gu, ru: /\p{Script=Cyrillic}/gu, ja: /[\p{Script=Hiragana}\p{Script=Katakana}]/gu, ko: /\p{Script=Hangul}/gu, zh: /\p{Script=Han}/gu, latin: /\p{Script=Latin}/gu };
    const count = {};
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!node.data.trim() || !el || el.closest('script,style,noscript,template') || (el.closest('[lang]') ?? document.documentElement) !== document.documentElement || !shown(el)) continue;
      for (const [name, pattern] of Object.entries(SCRIPTS)) { const letters = node.data.match(pattern)?.length; if (letters) count[name] = (count[name] ?? 0) + letters; }
    }
    return count;
  };

  /** What can be read or pressed, and where it stands: so a report can mark a place by its words. */
  const places = () => [
    ...texts().map(({ selector, text, rects }) => ({ selector, text, ...round(rects.reduce(join)) })),
    ...targets().map(({ selector, text, x, y, width, height }) => ({ selector, text, x, y, width, height })),
  ].filter(({ text }) => text);

  const mixed = new Map();
  /** A colour as people name it: hue in degrees, strength and lightness from 0 to 1. */
  const tone = (color) => {
    if (!mixed.has(color)) {
      pen.clearRect(0, 0, 1, 1);
      pen.fillStyle = color;
      pen.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
      const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)];
      const range = most - least || 1;
      const hue = most === r ? (60 * (g - b)) / range : most === g ? (60 * (b - r)) / range + 120 : (60 * (r - g)) / range + 240;
      mixed.set(color, { hue: (hue + 360) % 360, strength: a ? (most - least) / 255 : 0, light: (most + least) / 510, alpha: a / 255 });
    }
    return mixed.get(color);
  };
  const turn = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

  /**
   * Looks that generated pages fall into when nobody has chosen one: stripes at one side of a box, gradient text, emoji as
   * icons, a small spaced label above every heading. Each can be right. Several together say that the look came from habit.
   */
  const habits = () => {
    const signs = { stripe: [], gradientText: [], gradientGround: [], emoji: [], eyebrow: [], pill: [], iconTile: [], tint: [], nested: [], numbered: [] };
    const px = (value) => Number.parseFloat(value) || 0;
    const strong = (color) => { const { strength, alpha } = tone(color); return strength > 0.2 && alpha > 0.5; };
    const colours = (image) => (image.match(/(?:rgba?|hsla?|oklch|oklab|lch|lab|color)\([^()]*\)/g) ?? []).map(tone).filter(({ alpha, strength }) => alpha > 0.3 && strength > 0.2);
    const cards = new Set();
    for (const el of all('*')) {
      if (el.closest('svg') || !shown(el)) continue;
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      const text = (el.innerText ?? '').trim();
      const colourful = colours(style.backgroundImage);
      const spread = colourful.length > 1 && colourful.some((a) => turn(a.hue, colourful[0].hue) > 12);
      if (/text/.test(`${style.webkitBackgroundClip} ${style.backgroundClip}`)) { if (text && style.backgroundImage !== 'none') signs.gradientText.push(el); } else if (spread && text && ((box.width > innerWidth * 0.6 && box.height > 100) || el.matches(CONTROLS))) signs.gradientGround.push(el);
      if (!text) continue;
      const menu = el.closest('nav,[role=navigation],[role=tablist],[role=menu],[role=listbox],[role=tree],[aria-current],[aria-selected]');
      const large = box.width >= 120 && box.height >= 28 && !el.matches('td,th,tr,input,select,textarea') && style.display !== 'inline';
      const line = (side) => (style[`border${side}Style`] === 'none' ? 0 : px(style[`border${side}Width`]));
      const ground = tone(style.backgroundColor);
      const framed = ['Top', 'Right', 'Bottom', 'Left'].every((side) => line(side) > 0 && tone(style[`border${side}Color`]).alpha > 0.05);
      const lifted_ = style.boxShadow !== 'none' && !/^rgba\([\d, ]+0\)/.test(style.boxShadow);
      if (large && !menu) {
        const [left, right, top] = ['Left', 'Right', 'Top'].map(line);
        const side = left > right ? 'Left' : 'Right';
        const bar = Math.max(left, right) >= 3 && Math.min(left, right) <= 1.5 && strong(style[`border${side}Color`]);
        const roof = top >= 3 && line('Bottom') <= 1.5 && strong(style.borderTopColor) && (framed || lifted_ || px(style.borderTopLeftRadius) > 0) && box.width < innerWidth * 0.95;
        // The same stripe, drawn as a box of its own.
        const drawn = ['::before', '::after'].some((name) => { const own = getComputedStyle(el, name); return own.content !== 'none' && own.position === 'absolute' && px(own.width) >= 2 && px(own.width) <= 8 && px(own.height) >= box.height * 0.7 && strong(own.backgroundColor); })
          || [...el.children].some((child) => { const own = child.getBoundingClientRect(); return own.width >= 2 && own.width <= 8 && own.height >= box.height * 0.7 && !child.innerText?.trim() && strong(getComputedStyle(child).backgroundColor); });
        if (bar || roof || drawn) signs.stripe.push(el);
      }
      const round_ = px(style.borderTopLeftRadius);
      if (box.height >= 14 && box.height <= 34 && box.width > box.height && text.length <= 28 && round_ >= box.height * 0.45 && ground.alpha > 0.05 && !el.closest(CONTROLS) && !el.querySelector(CONTROLS)) signs.pill.push(el);
      if (box.width >= 120 && box.height >= 40 && ground.alpha > 0.5 && ground.light > 0.85 && ground.strength > 0.03 && ground.strength < 0.3 && !el.matches(CONTROLS)) signs.tint.push(el);
      if (box.width >= 120 && box.height >= 48 && round_ >= 6 && (framed || lifted_) && !el.matches(CONTROLS) && !el.closest('dialog,[role=dialog]')) {
        if (chain(parentOf(el)).some((node) => cards.has(node))) signs.nested.push(el);
        cards.add(el);
      }
    }
    const EMOJI = /(?![\u{1f1e6}-\u{1f1ff}])(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\ufe0f)/u;
    const START = new RegExp(`^\\s*${EMOJI.source}`, 'u');
    const TILE = /^[\s\p{Emoji_Presentation}\p{Extended_Pictographic}\ufe0f\u200d]*$/u;
    const numbers = new Set();
    for (const el of all('*')) {
      const own = textNodes(el).map((node) => node.data).join(' ').trim();
      if (!own || !shown(el) || el.closest('script,style,svg')) continue;
      if (EMOJI.test(own) && (TILE.test(own) || (START.test(own) && el.closest('h1,h2,h3,h4,button,a,label,summary,th,li,[role=heading]')))) signs.emoji.push(el);
      if (/^0[1-9][.)]?$/.test(own) && !numbers.has(own)) { numbers.add(own); signs.numbered.push(el); }
    }
    for (const heading of all('h1,h2,h3,[role=heading]').filter(shown)) {
      const before = heading.previousElementSibling ?? parentOf(heading)?.previousElementSibling;
      if (!before || !shown(before) || before.matches('h1,h2,h3,nav,ul,ol,table')) continue;
      const label = [before, ...before.querySelectorAll('*')].find((el) => el instanceof HTMLElement && textNodes(el).length && shown(el));
      const words_ = label?.innerText.trim() ?? '';
      if (!label || before.innerText?.trim() !== words_ || words_.length > 48 || !/\p{Lu}{3}/u.test(words_) || /\p{Ll}/u.test(words_)) continue;
      const style = getComputedStyle(label);
      if (px(style.fontSize) <= 15 && px(style.letterSpacing) >= px(style.fontSize) * 0.03) signs.eyebrow.push(label);
    }
    // Three or more neighbours that each begin with a picture in a tinted square.
    for (const row of all('*').filter((el) => el.children.length >= 3 && el.children.length <= 12 && shown(el))) {
      const tiles = [...row.children].filter((card) => [...card.querySelectorAll('*')].slice(0, 6).some((el) => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return box.width >= 28 && box.width <= 80 && Math.abs(box.width - box.height) < 4 && px(style.borderTopLeftRadius) >= 4 && (tone(style.backgroundColor).alpha > 0.05 || style.backgroundImage !== 'none') && (el.querySelector('svg,img,i') || TILE.test(el.innerText ?? '')) && !el.closest(CONTROLS);
      }) && (card.innerText ?? '').trim().length > 20);
      if (tiles.length >= 3) signs.iconTile.push(...tiles);
    }
    const hues = signs.tint.map((el) => tone(getComputedStyle(el).backgroundColor).hue);
    if (!hues.some((a) => hues.some((b) => turn(a, b) > 50))) signs.tint = [];
    const FROM = { stripe: 1, gradientText: 1, gradientGround: 1, emoji: 2, eyebrow: 2, pill: 6, iconTile: 3, tint: 3, nested: 2, numbered: 3 };
    return Object.entries(signs).filter(([name, list]) => list.length >= FROM[name]).map(([habit, list]) => ({ habit, count: list.length, selector: nameOf(list[0]), text: words(list[0]), ...round(boxOf(list[0])) }));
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

  const inFocus = () => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el && el !== document.body && el !== document.documentElement ? el : null;
  };
  /** The control that got the focus last, with its name and place: a script may take it away before anybody asks for it. */
  let got = null;
  document.addEventListener('focusin', (event) => { const [el] = event.composedPath(); got = { el, told: false, thrown: got && !got.el.isConnected ? got.stop : null, stop: { selector: nameOf(el), text: words(el), tag: el.localName, ...round(boxOf(el)) } }; }, true);
  /** That control, or the one that stands in its place now that a script has drawn it anew. */
  const heir = (last = got) => {
    if (!last || last.el.isConnected) return last?.el;
    const at = center(last.stop);
    const away = (el) => { const [x, y] = center(boxOf(el)); return Math.hypot(x - at[0], y - at[1]); };
    try { return [...document.querySelectorAll(last.stop.selector)].sort((a, b) => away(a) - away(b))[0]; } catch { return null; /* the name of a control inside a component is no selector */ }
  };
  /** Gives the focus to the new one when a script has drawn anew what had it. */
  const follow = () => {
    if (!got || got.el.isConnected) return;
    const { thrown } = got; // it stays where Tab has put it
    heir()?.focus({ preventScroll: true, focusVisible: true });
    got.thrown = thrown;
  };
  /** Takes the control that had the focus last out of the way of the Tab key, without touching it: it would be drawn anew again. So is each one that a script still puts in its place. */
  const skip = () => {
    const last = got;
    const away = () => { const el = heir(last); if (el) el.inert = true; };
    away();
    new MutationObserver(away).observe(document, { childList: true, subtree: true });
  };
  /** Does a script take away the control that has just got the focus? */
  const leaves = async () => {
    const { el } = got;
    for (let i = 0; i < 20 && el.isConnected; i += 1) await new Promise((resolve) => { setTimeout(resolve, 20); });
    return !el.isConnected;
  };
  let held = null; // the control that was asked last
  /** Takes the focus away without moving the page, and gives it back. False when the control does not have it then. */
  const release = () => { const at = [scrollX, scrollY]; held.blur(); scrollTo(...at); };
  const giveBack = () => { const at = [scrollX, scrollY]; held.focus({ preventScroll: true, focusVisible: true }); scrollTo(...at); return inFocus() === held; };

  /** The control that has the focus. Null: none has it. With `gone`: this one got it, and a script took it away at once. */
  const focused = () => {
    follow();
    const el = inFocus();
    if (!el) {
      if (!got || got.told || got.el.isConnected) return null;
      got.told = true;
      return { gone: true, thrown: got.thrown, visible: true, inView: true, coveredBy: null, changed: 0, ...got.stop };
    }
    const same = held === el;
    held = el;
    // A visually hidden checkbox or radio is drawn by its label, and so is its focus ring.
    const drawn = shown(el) ? el : [...(el.labels ?? [])].find(shown) ?? el;
    const box = drawn.getBoundingClientRect();
    const inView = box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth;
    // Four points a little inside the box: when every one belongs to something else, the focused control is covered.
    const points = [[0.5, 0.5], [0.15, 0.3], [0.85, 0.3], [0.5, 0.85]].map(([fx, fy]) => [box.left + box.width * fx, box.top + box.height * fy]).filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight);
    const hits = points.map(([x, y]) => document.elementFromPoint(x, y));
    const family = chain(el);
    const mine = (hit) => hit && (el.contains(hit) || family.includes(hit) || [...(el.labels ?? [])].some((label) => label.contains(hit)));
    // The ring may also be drawn on what holds the control: its label, a frame with an icon in it, a whole row.
    let around = box;
    for (const node of [...(el.labels ?? []), ...chain(drawn).slice(1, 4)]) {
      const other = node.getBoundingClientRect();
      const both = { left: Math.min(around.left, other.left), top: Math.min(around.top, other.top), right: Math.max(around.right, other.right), bottom: Math.max(around.bottom, other.bottom) };
      if (node === document.body || both.bottom - both.top > box.height + 120 || both.right - both.left > 1600) break;
      around = both;
    }
    return { same, thrown: got?.thrown, types: el.matches('input:not([type=button],[type=submit],[type=reset],[type=checkbox],[type=radio],[type=range],[type=color],[type=file],[type=image]),textarea,[contenteditable]:not([contenteditable=false])'), around: { x: around.left + scrollX, y: around.top + scrollY, width: around.right - around.left, height: around.bottom - around.top }, selector: nameOf(el), text: words(el), tag: el.localName, visible: shown(drawn), inView, outline: getComputedStyle(drawn).outlineStyle !== 'none' && Number.parseFloat(getComputedStyle(drawn).outlineWidth) > 0, coveredBy: inView && points.length && !hits.some(mine) ? nameOf(hits[0] ?? document.body) : null, ...round(boxOf(drawn)) };
  };

  const cover = new CSSStyleSheet();
  const hideText = (css) => {
    if (css) cover.replaceSync(`@layer hidden{${css}}`);
    for (const root of roots()) {
      root.adoptedStyleSheets = [...root.adoptedStyleSheets].filter((sheet) => sheet !== cover);
      if (css) root.adoptedStyleSheets.push(cover);
    }
  };

  window.__measure = { hideText, floating, liftFloating, putBack, sight, reveal, rest, nameOf, boxOf: (el) => round(boxOf(el)), targets, fakeControls, texts, spill, overflow, clipped, outside, splits, torn, cutAway, noRoom, spaceOut, enlarge, outline, scripts, fields, moving, focused, follow, skip, leaves, release, giveBack, places, habits };
}

export async function prepare(page) {
  if (!await page.evaluate('!!window.__measure')) await page.evaluate(install);
}

/** The names of the looks that `habits` counts, for a sentence such as "a coloured stripe at one side of a box ×6". */
export const HABITS = {
  stripe: 'a coloured stripe at one side of a box', gradientText: 'text filled with a gradient', gradientGround: 'a colourful gradient behind text', emoji: 'emoji in the place of icons', eyebrow: 'a small spaced label in capitals above a heading',
  pill: 'small tinted pills', iconTile: 'cards in a row that each begin with an icon in a tinted square', tint: 'text boxes tinted in several colours', nested: 'a card inside a card', numbered: 'parts numbered 01, 02, 03',
};

/** Calls one of the measurements above by name. */
export async function measure(page, what, ...values) {
  await prepare(page);
  return page.evaluate((name, list) => window.__measure[name](...list), what, values);
}

/**
 * Writes <file>.boxes.json beside a picture of the page: where every text and control stands in it, in parts of its width and
 * height, so that a report can mark or cover a place by its words. `area` is what the picture shows, in CSS px from the top
 * left of the page; without it, the window.
 */
export async function keepPlaces(page, file, area) {
  const [x, y, width, height] = area ? [area.x, area.y, area.width, area.height] : await page.evaluate(() => [scrollX, scrollY, innerWidth, innerHeight]);
  const part = (value) => Math.round(value * 10_000) / 10_000;
  const boxes = (await measure(page, 'places')).map((box) => {
    const [left, top, right, bottom] = [Math.max(0, box.x - x), Math.max(0, box.y - y), Math.min(width, box.x - x + box.width), Math.min(height, box.y - y + box.height)];
    return { text: box.text, selector: box.selector, x: part(left / width), y: part(top / height), width: part((right - left) / width), height: part((bottom - top) / height) };
  }).filter((box) => box.width > 0 && box.height > 0);
  fs.writeFileSync(`${file}.boxes.json`, `[\n${boxes.map((box, i) => JSON.stringify(i ? box : { picture: Math.round(width), ...box })).join(',\n')}\n]\n`);
}

/** Takes a picture and keeps the places in it. `options` are those of page.screenshot: fullPage, clip, quality. */
export async function snap(page, file, options = {}) {
  const image = await page.screenshot({ ...options, path: file });
  await keepPlaces(page, file, image.area);
  return image;
}

/** Runs inside the page: the last widths before one of its style sheets changes something. */
function readBreakpoints() {
  const found = new Set();
  const px = (value, unit) => Number(value) * (unit === 'px' ? 1 : 16);
  const read = (media) => {
    const text = media?.mediaText ?? '';
    for (const [, way, value, unit] of text.matchAll(/(min|max)-width:\s*([\d.]+)(px|em|rem)/g)) found.add(way === 'min' ? Math.ceil(px(value, unit)) - 1 : Math.floor(px(value, unit)));
    for (const [, sign, value, unit] of text.matchAll(/width\s*([<>]=?)\s*([\d.]+)(px|em|rem)/g)) found.add(/^(>=|<)$/.test(sign) ? Math.ceil(px(value, unit)) - 1 : Math.floor(px(value, unit)));
    for (const [, value, unit, sign] of text.matchAll(/([\d.]+)(px|em|rem)\s*([<>]=?)\s*width/g)) found.add(/^(<=|>)$/.test(sign) ? Math.ceil(px(value, unit)) - 1 : Math.floor(px(value, unit)));
  };
  const visit = (rules) => { for (const rule of rules) { read(rule.media); if (rule.styleSheet) look(rule.styleSheet); else if (rule.cssRules) visit(rule.cssRules); } };
  const look = (sheet) => { read(sheet.media); try { visit(sheet.cssRules); } catch { /* of another origin */ } };
  for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) look(sheet);
  return [...found].sort((a, b) => a - b);
}
export const breakpoints = (page) => page.evaluate(readBreakpoints);

/** Common windows between the narrowest and the widest one, and both sides of every place where the styles change. */
export function widthsBetween(points, from, to) {
  const sides = points.flatMap((point) => [point, point + 1]);
  const common = [360, 600, 768, 820, 1024, 1160].filter((width) => !sides.some((side) => Math.abs(side - width) < 30));
  return [...new Set([...sides, ...common])].filter((width) => width > from + 20 && width < to - 20).sort((a, b) => a - b).slice(0, 14);
}

/**
 * Nobody draws the widths in between, and that is where things break. Goes through them and says what has no room there:
 * [{ kind, selector, text, how, widths, boxes }], each thing once, `boxes` with its place at each width.
 * kind: 'wide', 'torn', 'outside', 'clipped' or 'cutAway'.
 */
export async function sweep(page, widths) {
  const found = new Map();
  for (const width of widths) {
    await page.setView({ width });
    await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))); }));
    for (const item of await measure(page, 'noRoom')) {
      if (item.intended) continue;
      // A word is torn elsewhere at each width, and a frame cuts away more or less.
      const key = `${item.kind}|${item.kind === 'wide' ? '' : item.kind === 'cutAway' ? item.selector : item.text?.replace('|', '') || item.selector}`;
      if (!found.has(key)) found.set(key, { ...item, widths: [], boxes: new Map() });
      const entry = found.get(key);
      if (!entry.boxes.has(width)) entry.widths.push(width);
      entry.boxes.set(width, { x: item.x, y: item.y, width: item.width, height: item.height });
    }
  }
  return [...found.values()];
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
  svg text,svg tspan,svg textPath{fill:transparent!important;stroke:transparent!important}
  ::placeholder{color:transparent!important;-webkit-text-fill-color:transparent!important}
  ::selection{color:transparent!important;-webkit-text-fill-color:transparent!important;background-color:transparent!important}`;

/** How often a sheet or a row is scrolled on to measure what it hides. A list longer than this repeats itself. */
const SCROLLS = 60;

/** What lies behind the texts of `wanted`, some of `runs`: a map from the run to { ratio, worst, text, background }. */
async function groundsOf(page, lens, runs, wanted) {
  const look = () => page.evaluate(() => ({ bars: window.__measure.floating(), sight: window.__measure.sight(), view: { x: scrollX, y: scrollY, width: innerWidth, height: innerHeight } }));
  const meets = (r, bar) => r.x < bar.x + bar.width && r.x + r.width > bar.x && r.y < bar.y + bar.height && r.y + r.height > bar.y;
  const picture = async (options) => (await page.screenshot({ ...options, rough: true })).toString('base64');
  const { bars, sight } = await look();
  const items = runs.map((run, index) => {
    const { rects, waits } = sight[index];
    const under = !run.floating && rects.some((r) => bars.some((bar) => meets(r, bar)));
    return { index, run, under, waits: waits && !under, rects: under ? rects : rects.filter(({ covered }) => !covered) };
  }).filter(({ run }) => wanted.has(run));
  const pageWidth = await page.evaluate(() => Math.max(innerWidth, Math.min(document.scrollingElement.scrollWidth, 16384)));
  const pictures = []; // each with the px it shows from side to side, and the texts that are read in it
  await page.evaluate((css) => window.__measure.hideText(css), HIDE_TEXT);
  try {
    pictures.push([await picture({ fullPage: true }), pageWidth, items.filter(({ rects, under }) => rects.length && !under)]);
    // Text that happens to lie under a fixed bar is judged by its own background, not by the bar.
    const under = items.filter((item) => item.under);
    if (under.length && await page.evaluate(() => window.__measure.liftFloating())) pictures.push([await picture({ fullPage: true }), pageWidth, under]);
    await page.evaluate(() => window.__measure.putBack());
    let waiting = items.filter(({ waits }) => waits);
    for (let step = 0; waiting.length && step < SCROLLS; step += 1) {
      await page.evaluate((index) => window.__measure.reveal(index), waiting[0].index);
      const now = await look();
      const inside = (r) => r.x >= now.view.x && r.y >= now.view.y && r.x + r.width <= now.view.x + now.view.width && r.y + r.height <= now.view.y + now.view.height;
      const come = waiting.map(({ index, run }) => ({ index, run, rects: now.sight[index].rects.filter((r) => inside(r) && !r.covered && (run.floating || !now.bars.some((bar) => meets(r, bar)))).map((r) => ({ ...r, x: r.x - now.view.x, y: r.y - now.view.y })) })).filter(({ rects }) => rects.length);
      if (come.length) pictures.push([await picture(), now.view.width, come]);
      const done = new Set([waiting[0].index, ...come.map(({ index }) => index)]);
      waiting = waiting.filter(({ index }) => !done.has(index));
    }
  } finally {
    await page.evaluate(() => { window.__measure.putBack(); window.__measure.rest(); window.__measure.hideText(null); });
  }
  const read = (image, width, list) => lens.evaluate(async (data, across, texts) => {
    const source = new Image();
    source.src = `data:image/png;base64,${data}`;
    await source.decode();
    const canvas = new OffscreenCanvas(source.width, source.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(source, 0, 0);
    const scale = source.width / across;
    const probe = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    const rgba = (color) => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = color; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data]; };
    const light = (v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
    const luminance = (r, g, b) => 0.2126 * light(r) + 0.7152 * light(g) + 0.0722 * light(b);
    return texts.map((item) => {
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
  }, image, width, list.map(({ run: { color, opacity }, rects }) => ({ color, opacity, rects })));
  const measured = new Map();
  for (const [image, width, list] of pictures) if (list.length) (await read(image, width, list)).forEach((result, i) => measured.set(list[i].run, result));
  return measured;
}

/**
 * Contrast of every text run against the pixels that are really behind it, so gradients, photos and translucent layers
 * count. `lens` is a second, empty page used to read the screenshot. What only stands in sight after somebody has scrolled
 * a sheet, a list or a row is scrolled there first; what nobody can scroll into sight gets no contrast.
 *
 * ratio = contrast with the typical (median) pixel; worst = with the least favourable tenth of the pixels.
 * A run whose ratio passes and whose worst fails sits on an uneven background: look at it.
 */
export async function textContrast(page, lens) {
  const runs = await measure(page, 'texts');
  // Without a letter or digit it is an icon (✕ ›): graphics need 3:1.
  const needOf = (run) => (run.large || !/[\p{L}\p{N}]/u.test(run.text) ? 3 : 4.5);
  const measured = await groundsOf(page, lens, runs, new Set(runs));
  // What is too faint must be so in a second picture too: in the first one the ground may have been missing (see takePicture).
  const faint = runs.filter((run) => measured.get(run)?.ratio < needOf(run));
  if (faint.length) for (const [run, again] of await groundsOf(page, lens, runs, new Set(faint))) if (again?.ratio > measured.get(run).ratio) measured.set(run, again);
  return runs.map((run) => ({ ...run, contrast: measured.get(run), need: needOf(run) }));
}

/** How many pixels of two pictures are different. */
const differ = (lens, one, other) => lens.evaluate(async (first, second) => {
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
}, one.toString('base64'), other.toString('base64'));

/**
 * Walks the page with the Tab key. For each stop: is anything drawn when it gets focus, is it on screen, is it covered?
 * Ends when focus leaves the page, comes back to the first stop, or after `limit` stops, and then walks back up.
 * A script may draw a control anew while it is looked at: then the new one is asked. `torn` is one that is drawn anew each
 * time it gets the focus. Whoever presses Tab never gets past it: they are thrown back to where its part of the page
 * begins. The walk switches it off and goes on, so give it a page that nothing else is asked of afterwards.
 */
export async function focusWalk(page, lens, limit = 40) {
  await prepare(page);
  // Inside a layer, !important beats every !important of the page that is in none.
  await page.addStyle('@layer calm{*{caret-color:transparent!important;transition:none!important;scroll-behavior:auto!important}}');
  await page.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); });
  /** What changes in the picture when the control has the focus, and whether it is still the same control afterwards. */
  const compare = async ({ x, y, width, height }) => {
    const margin = 8;
    const clip = { x: Math.max(0, x - margin), y: Math.max(0, y - margin), width: Math.min(width + margin * 2, 1600), height: Math.min(height + margin * 2, 900) };
    const withFocus = await page.screenshot({ clip, rough: true });
    await page.evaluate(() => window.__measure.release());
    const without = await page.screenshot({ clip, rough: true });
    const kept = await page.evaluate(() => window.__measure.giveBack());
    return { changed: await differ(lens, withFocus, without), kept };
  };
  const look = async (stop) => { const near = await compare(stop); return near.changed < 12 && near.kept ? compare(stop.around) : near; };
  const stops = [];
  const isAt = (stop) => (other) => other?.selector === stop.selector && other.x === stop.x && other.y === stop.y;
  const pass = () => page.evaluate(() => window.__measure.skip());
  const threw = new Set(); // stops that were drawn anew after they had been looked at, just before the next Tab
  let [lost, back, twice] = [null, false, false];
  for (let step = 0; stops.length < limit && step < limit * 3; step += 1) {
    await page.evaluate(() => window.__measure.follow());
    await page.press('Tab');
    const stop = await page.evaluate(() => window.__measure.focused());
    if (!stop) break;
    if (stop.thrown) {
      // This Tab did not go on: it began again where the part of the page begins that was drawn anew. That may happen once.
      const from = stops.findIndex(isAt(stop.thrown));
      if (threw.has(from)) stops[from].torn = true;
      else if (from >= 0) threw.add(from);
      back = true;
    }
    delete stop.thrown;
    const known = stops.findIndex(isAt(stop));
    if (stop.gone) {
      // The first time it may only have been drawn anew. The second time nobody gets past it.
      if (isAt(stop)(lost)) {
        if (known < 0) stops.push({ ...stop, torn: true });
        else stops[known].torn = true;
        await pass();
      }
      [lost, back] = [stop, true];
      continue;
    }
    if (back && known >= 0) {
      if (threw.has(known) && !stops[known].torn) stops[known].torn = await page.evaluate(() => window.__measure.leaves());
      if (stops[known].torn) await pass();
      continue;
    }
    back = false;
    if (known === 0) break;
    const again = known >= 0 && known === stops.length - 1;
    if (again && !stop.same && !twice) { twice = true; continue; }
    stop.stuck = again;
    twice = false;
    if (stop.inView && stop.visible) {
      let seen = await look(stop);
      for (let turn = 0; seen.changed < 12 && !seen.kept && turn < 2; turn += 1) {
        const anew = await page.evaluate(() => window.__measure.focused());
        if (anew?.selector !== stop.selector || anew.gone) break;
        seen = await look(anew);
      }
      stop.changed = seen.changed;
      stop.torn = seen.changed < 12 && !seen.kept;
      if (stop.torn) { await pass(); back = true; }
    }
    delete stop.around;
    delete stop.same;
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
