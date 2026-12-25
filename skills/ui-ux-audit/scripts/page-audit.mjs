#!/usr/bin/env node
/**
 * Captures web pages at several widths and measures what can be measured: sideways scrolling, target sizes, text contrast
 * against the real pixels behind it, clipped text, text-spacing and 320 px reflow, names and labels, headings, zoom,
 * keyboard focus, reduced motion, layout shift and console errors.
 *
 *   node page-audit.mjs https://example.com/pricing design/index.html
 *   node page-audit.mjs http://localhost:3000/ --name menu-open --eval "document.querySelector('#menu').click()"
 *   node page-audit.mjs https://app.example.com/ --login --profile .audit-profile      once: a person signs in, then closes the window
 *   node page-audit.mjs https://app.example.com/orders --profile .audit-profile        after that: audits as that account
 *
 * Options: --out <dir> (default ux-audit) · --widths 390,768,1280 · --name <label> · --eval <script run after loading>
 *          --axe [path to axe.min.js] (also runs axe-core, which must be installed) · --no-focus · --json · --browser <path>
 *
 * Writes <out>/signals.md, <out>/signals.json and <out>/shots/*.png ("-marked" shots number the signals).
 *
 * EVERY SIGNAL IS A HYPOTHESIS. Open the screenshot, find the element, and decide whether it hurts someone before it
 * becomes a finding. Silence proves nothing either: a script sees sizes and colours, not whether the page makes sense.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { launch, runMain, sleep, toUrl, UserError } from './lib/browser.mjs';
import { focusWalk, fontsUsed, LAST_RESORT, LOWEST_LINE, measure, prepare, tallScript, textContrast, unnamed, wake } from './lib/measure.mjs';

const TOUCH_MAX_WIDTH = 900; // narrower than this is captured as a touch device
/** What each check means, and what a person has to look at before it is a finding. */
const CHECKS = {
  'sideways-scroll': ['1.4.10', 'The page is wider than the screen', 'Is it a table, map or code block (allowed, but only inside its own scroller), or is content cut off?'],
  'zoom-blocked': ['1.4.4', 'The viewport tag stops people from zooming', 'Read the meta tag. Browsers may ignore it; the intent still fails.'],
  'contrast': ['1.4.3', 'Text is too faint on its background', 'Logos, disabled controls and pure decoration are exempt. Everything else is a fail.'],
  'contrast-uneven': ['1.4.3', 'Text sits on an uneven background and is too faint in places', 'Look at the crop: is any word hard to read?'],
  'target-too-small': ['2.5.8', 'Target under 24 × 24 px with another target too close', 'Exempt when the same action exists elsewhere at full size, or the size is essential.'],
  'target-small-for-touch': ['', 'Target under 44 × 44 px on a touch layout', 'Above the WCAG AA minimum, below the platform advice (44 pt Apple, 48 dp Android). Matters most for main and frequent actions.'],
  'no-name': ['4.1.2', 'Control or image that a screen reader cannot name', 'Read the element: an icon button needs a label that says what it does.'],
  'no-label': ['3.3.2', 'Field without a visible or programmatic label', 'A placeholder disappears on the first keystroke; it is not a label.'],
  'no-alt': ['1.1.1', 'Image without an alt attribute', 'Informative: describe it. Decorative: alt="".'],
  'fake-control': ['2.1.1', 'Looks clickable but is not a control', 'Try it with the keyboard. If it does something, it must be a button or a link.'],
  'clipped-text': ['', 'Text cut off by its own box', 'Read what is lost. An ellipsis on a name or a price is still a problem.'],
  'text-spacing': ['1.4.12', 'Text is lost when the reader increases spacing', 'Fixed heights are the usual cause.'],
  'small-field': ['', 'Field text under 16 px', 'Safari on the iPhone zooms the page when such a field gets the focus. Never cure it by blocking zoom.'],
  'tiny-text': ['', 'Text under 12 px', 'Fine for a legal mark, not for anything people must read.'],
  'tight-lines': ['', 'Line height too small for this script', 'Look at the stacked vowels and marks between two lines.'],
  'spaced-letters': ['', 'Letter spacing on a script that must not have it', 'It breaks clusters apart in Burmese, Khmer, Thai, Indic and Arabic text.'],
  'headings': ['1.3.1', 'Heading order', 'Does the outline still describe the page?'],
  'language': ['3.1.1', 'Page language missing or wrong', 'Screen readers pick the voice from it.'],
  'page-title': ['2.4.2', 'Page without a title', ''],
  'autocomplete': ['1.3.5', 'Personal field without an autocomplete token', 'Only for fields about the user. Typing it again is the cost.'],
  'focus-invisible': ['2.4.7', 'Nothing changes when the control gets keyboard focus', 'Tab to it yourself and look.'],
  'focus-covered': ['2.4.11', 'The focused control is hidden behind something', 'Usually a sticky header, a cookie bar or a chat bubble.'],
  'focus-lost': ['2.4.3', 'Focus goes to something nobody can see', 'A closed menu or an off-screen panel is still in the tab order.'],
  'focus-trap': ['2.1.2', 'Tab does not move on from this control', 'Allowed only inside an open dialog that Escape closes.'],
  'motion': ['2.3.3', 'Still moving although the system asks for reduced motion', 'Fades are fine. Movement, zoom and endless loops are not; over 5 s they also need a pause control (2.2.2).'],
  'layout-shift': ['', 'The page jumps while it loads', 'Lab value on this machine. The usual causes are images without dimensions and late banners.'],
  'page-error': ['', 'The page reports an error', 'Does something visible fail because of it?'],
  'axe': ['', 'axe-core violation', 'Follow the rule\'s help page.'],
};

const PERSONAL_FIELDS = [
  [/e-?mail/i, 'email'], [/one.?time|verification.?code|\botp\b/i, 'one-time-code'], [/(first|given).?name/i, 'given-name'], [/(last|family|sur).?name/i, 'family-name'],
  [/user.?name/i, 'username'], [/full.?name|your name|^name$/i, 'name'], [/phone|mobile|\btel\b/i, 'tel'], [/card.?number/i, 'cc-number'], [/\bcv[cv]\b|security code/i, 'cc-csc'],
  [/expir/i, 'cc-exp'], [/post(al)?.?code|\bzip\b/i, 'postal-code'], [/street|address.?line|^address$/i, 'street-address'], [/\bcity\b|town/i, 'address-level2'], [/country/i, 'country'],
];

const slug = (target) => target.replace(/^(https?|file):\/\//, '').replace(/[?#].*$/, '').replace(/\.html?$/, '').split('/').filter(Boolean).slice(-2).join('-').replace(/[^\w.-]+/g, '-') || 'page';

function resolveAxe(value) {
  const tries = [value && path.resolve(value)];
  for (const from of [path.join(process.cwd(), 'x.js'), import.meta.url]) {
    try { tries.push(createRequire(from).resolve('axe-core/axe.min.js')); } catch { /* not installed there */ }
  }
  const file = tries.find((candidate) => candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile());
  if (!file) throw new UserError('axe-core is not installed. In a scratch folder: `npm install axe-core`, then --axe node_modules/axe-core/axe.min.js');
  return fs.readFileSync(file, 'utf8');
}

const loadingShift = (page) => page.evaluate(() => new Promise((resolve) => {
  const out = { shift: 0, lcp: 0, lcpElement: '' };
  new PerformanceObserver((list) => list.getEntries().forEach((entry) => { if (!entry.hadRecentInput) out.shift += entry.value; })).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((list) => list.getEntries().forEach((entry) => { out.lcp = entry.startTime; out.lcpElement = entry.element ? window.__measure.nameOf(entry.element) : ''; })).observe({ type: 'largest-contentful-paint', buffered: true });
  setTimeout(() => resolve(out), 250);
}));

/** Draws numbered boxes over the signals, takes the picture and cleans up. */
async function marked(page, signals, file) {
  await page.evaluate((items) => {
    const layer = document.createElement('div');
    layer.id = '__marks';
    layer.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none';
    for (const { n, box } of items) {
      const mark = document.createElement('div');
      mark.style.cssText = `position:absolute;left:${box.x - 2}px;top:${box.y - 2}px;width:${box.width + 4}px;height:${box.height + 4}px;outline:2px solid #e5007a;outline-offset:0`;
      const tag = document.createElement('span');
      tag.textContent = n;
      tag.style.cssText = 'position:absolute;left:-2px;top:-15px;font:700 11px/14px system-ui;background:#e5007a;color:#fff;padding:0 4px;white-space:nowrap';
      mark.append(tag);
      layer.append(mark);
    }
    document.documentElement.append(layer);
  }, signals.map(({ n, box }) => ({ n, box })));
  await page.screenshot({ path: file, fullPage: true });
  await page.evaluate(() => document.getElementById('__marks').remove());
}

async function auditPage(browser, lens, target, options) {
  const signals = [];
  const shots = [];
  const facts = {};
  const label = options.name ?? slug(target);
  const shot = (name) => path.join(options.out, 'shots', `${name}.png`);
  const add = (check, width, item, measured) => signals.push({ check, width, selector: item.selector ?? '', text: item.text ?? '', measured, box: item.width ? { x: item.x, y: item.y, width: item.width, height: item.height } : null });

  const open = async (view) => {
    const page = await browser.newPage(view);
    await page.goto(target);
    if (options.eval) await page.evaluate(`(async()=>{${options.eval}\n})()`);
    await prepare(page);
    await wake(page);
    return page;
  };

  const measureText = async (page, width, scheme = '') => {
    const suffix = scheme ? ` (${scheme})` : '';
    for (const run of await textContrast(page, lens)) {
      if (run.disabled || run.ariaHidden || run.separator || !run.contrast) continue;
      const { ratio, worst, text, background } = run.contrast;
      const cut = (value) => (Math.floor(value * 100) / 100).toFixed(2);
      if (run.gradientText || run.odd) add('contrast-uneven', width, { ...run, ...run.rects[0] }, `blend, filter or gradient text: cannot be measured, look at it${suffix}`);
      else if (ratio < run.need) add('contrast', width, { ...run, ...run.rects[0] }, `${cut(ratio)}:1, needs ${run.need}:1 — ${text} on ${background}, ${run.px} px${run.kind === 'text' ? '' : ` ${run.kind}`}${suffix}`);
      else if (worst < run.need) add('contrast-uneven', width, { ...run, ...run.rects[0] }, `${cut(worst)}:1 in the worst places, ${cut(ratio)}:1 typically, needs ${run.need}:1${suffix}`);
      if (scheme) continue;
      const script = tallScript(run.text);
      if (run.px < 12) add('tiny-text', width, { ...run, ...run.rects[0] }, `${run.px} px`);
      const height = script && run.lineHeight ? run.lineHeight / run.px : 0;
      const set = height ? `line height ${height.toFixed(2)}× the text size` : 'the font\'s own line height';
      if (run.overlap > 1) add('tight-lines', width, { ...run, ...run.rects[0] }, `${script}: marks of one line reach ${Math.round(run.overlap)} px into the next, ${set}`);
      else if (run.wraps && height && height < LOWEST_LINE[script]) add('tight-lines', width, { ...run, ...run.rects[0] }, `${script}: ${set}, the lines touch once this text wraps`);
      if (script && Math.abs(run.letterSpacing) > 0.05) add('spaced-letters', width, { ...run, ...run.rects[0] }, `${script}: letter-spacing ${run.letterSpacing} px`);
    }
  };

  const atWidth = async (width, index) => {
    const touch = width < TOUCH_MAX_WIDTH;
    const page = await open({ width, height: touch ? Math.round(Math.min(width * 2.16, 1180)) : 800, scale: touch ? 2 : 1, mobile: touch });
    await page.screenshot({ path: shot(`${label}-${width}-first-screen`) });
    const full = await page.screenshot({ path: shot(`${label}-${width}`), fullPage: true });
    shots.push(`${label}-${width}-first-screen.png`, `${label}-${width}.png${full.cut ? ' (cut at 16384 px)' : ''}`);

    const { extra, culprits } = await measure(page, 'overflow');
    if (extra) for (const item of culprits.length ? culprits : [{}]) add('sideways-scroll', width, item, `page is ${extra} px wider than the ${width} px screen`);

    for (const item of await measure(page, 'targets')) {
      if (item.disabled || item.native || item.inline) continue;
      const size = `${item.width} × ${item.height} px`;
      if (item.under24 && item.crowdedBy) add('target-too-small', width, item, `${size}, too close to ${item.crowdedBy}`);
      else if (touch && (item.width < 43.5 || item.height < 43.5)) add('target-small-for-touch', width, item, size);
    }
    for (const item of await measure(page, 'clipped')) add('clipped-text', width, item, item.how);
    if (touch) for (const field of await measure(page, 'fields')) if (field.px < 16 && !/checkbox|radio|range|color|file/.test(field.type)) add('small-field', width, { ...field, text: field.label || field.placeholder }, `${field.px} px`);
    await measureText(page, width);

    if (index === 0) {
      const outline = await measure(page, 'outline');
      Object.assign(facts, { title: outline.title, lang: outline.lang, headings: outline.headings, landmarks: outline.landmarks, iframes: outline.iframes, ...(await loadingShift(page)), fonts: await fontsUsed(page) });
      if (!outline.title.trim()) add('page-title', width, {}, 'no <title>');
      if (!outline.lang) add('language', width, {}, '<html> has no lang attribute');
      if (/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*(1(\.0*)?|0[.\d]*)\s*(,|$)/i.test(outline.viewport ?? '')) add('zoom-blocked', width, {}, outline.viewport);
      if (outline.viewport === null) add('sideways-scroll', width, {}, 'no viewport meta tag: phones draw the desktop page and shrink it');
      const levels = outline.headings.map((heading) => heading.level);
      if (!levels.includes(1)) add('headings', width, {}, 'no level 1 heading');
      outline.headings.forEach((heading, i) => { if (i && heading.level > levels[i - 1] + 1) add('headings', width, { text: heading.text }, `jumps from level ${levels[i - 1]} to ${heading.level}`); });
      for (const item of outline.imagesWithoutAlt) add('no-alt', width, item, item.src);
      for (const item of await unnamed(page)) if (item.tag !== 'img') add('no-name', width, item, item.role);
      for (const field of await measure(page, 'fields')) {
        if (!field.label) add('no-label', width, field, field.placeholder ? `placeholder "${field.placeholder}" is its only label` : `${field.type} field`);
        const hint = `${field.label} ${field.name} ${field.placeholder}`;
        const token = field.type === 'password' ? 'current-password or new-password' : PERSONAL_FIELDS.find(([pattern]) => pattern.test(hint) || pattern.test(field.label))?.[1];
        if (token && !field.autocomplete && !/search|checkbox|radio/.test(field.type)) add('autocomplete', width, { ...field, text: field.label || field.placeholder }, `expected autocomplete="${token}"`);
      }
      for (const item of await measure(page, 'fakeControls')) add('fake-control', width, item, 'pointer cursor, no role, not focusable');
      if (facts.shift >= 0.1) add('layout-shift', width, {}, `${facts.shift.toFixed(2)} while loading (0.1 is the "good" limit for CLS)`);
      for (const problem of page.problems.slice(0, 10)) add('page-error', width, {}, `${problem.kind}: ${problem.text}`);

      if (options.axe) {
        const clean = await open({ width, height: 844, scale: 1, mobile: touch });
        await clean.evaluate(`${options.axe};0`);
        const { violations, incomplete } = await clean.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }));
        facts.axeNeedsReview = incomplete.map((rule) => `${rule.id} (${rule.nodes.length})`);
        for (const rule of violations) add('axe', width, { selector: rule.nodes.slice(0, 3).map((node) => node.target.join(' ')).join(' · ') }, `${rule.id} [${rule.impact}] ×${rule.nodes.length}: ${rule.help} — ${rule.helpUrl.replace(/\?.*$/, '')}`);
        await clean.close();
      }
    }
    return page;
  };

  // The spacing a reader may set (WCAG 1.4.12).
  const withMoreSpacing = async () => {
    const width = options.widths[0];
    const page = await open({ width, height: 844, scale: 1, mobile: width < TOUCH_MAX_WIDTH });
    const before = new Set((await measure(page, 'clipped')).map((item) => item.selector));
    await measure(page, 'spaceOut');
    for (const item of await measure(page, 'clipped')) if (!before.has(item.selector)) add('text-spacing', width, item, `${item.how} once spacing grows`);
    await page.close();
  };

  // Reflow: 1280 px at 400 % zoom is 320 px wide.
  const atReflow = async () => {
    if (options.widths.includes(320)) return;
    const page = await open({ width: 320, height: 640, scale: 1, mobile: true });
    const { extra, culprits } = await measure(page, 'overflow');
    if (extra) {
      for (const item of culprits.length ? culprits : [{}]) add('sideways-scroll', 320, item, `page is ${extra} px wider than 320 px (400 % zoom on a laptop)`);
      await page.screenshot({ path: shot(`${label}-320`), fullPage: true });
      shots.push(`${label}-320.png`);
    }
    await page.close();
  };

  // Reduced motion, and the dark theme if the page has one.
  const base = options.widths.at(-1);
  const inOtherModes = async () => {
    const calm = await open({ width: base, height: 800, reducedMotion: true });
    for (const item of await measure(calm, 'moving')) {
      const moves = item.properties.filter((name) => !/^(opacity|color|background-color|backgroundColor|border-color|fill|stroke|outline)/i.test(name));
      if (moves.length || (item.endless && item.seconds < 1)) add('motion', base, item, `${item.name || 'animation'}: ${moves.join(', ') || item.properties.join(', ')}${item.endless ? ', endless' : `, ${item.seconds} s`}`);
    }
    await calm.setView({ reducedMotion: false });
    const paint = () => calm.evaluate(() => [document.documentElement, document.body, document.querySelector('main')].map((el) => el && getComputedStyle(el).backgroundColor + getComputedStyle(el).color).join());
    const lightPaint = await paint();
    await calm.setView({ colorScheme: 'dark' });
    // Some pages repaint from a script and fade over, so wait for the change, and then for it to settle.
    for (let wait = 0; wait < 15 && !facts.darkTheme; wait += 1) {
      await sleep(100);
      facts.darkTheme = (await paint()) !== lightPaint;
    }
    if (facts.darkTheme) await sleep(500);
    if (facts.darkTheme) {
      await calm.screenshot({ path: shot(`${label}-${base}-dark`), fullPage: true });
      shots.push(`${label}-${base}-dark.png`);
      await measureText(calm, base, 'dark theme');
    }
    await calm.close();
  };

  const byKeyboard = async () => {
    const page = await open({ width: base, height: 800, scale: 1, mobile: false });
    const stops = await focusWalk(page, lens);
    facts.focusOrder = stops.map((stop) => stop.text || stop.selector);
    facts.softFocus = stops.filter((stop) => stop.changed >= 12 && !stop.outline).length;
    for (const stop of stops) {
      if (stop.stuck) add('focus-trap', base, stop, 'the next Tab stayed here');
      else if (!stop.visible || !stop.inView) add('focus-lost', base, stop, stop.visible ? 'outside the visible area' : 'not visible');
      else if (stop.coveredBy) add('focus-covered', base, stop, `behind ${stop.coveredBy}${stop.backwards ? ', on the way back with Shift+Tab' : ''}`);
      else if (stop.changed < 12) add('focus-invisible', base, stop, 'no visible change on focus');
    }
    await page.close();
  };

  // Independent pages of one browser, so they run side by side. Sorting below keeps the report in a fixed order.
  const [drawn] = await Promise.all([Promise.all(options.widths.map(atWidth)), withMoreSpacing(), atReflow(), inOtherModes(), options.focus && byKeyboard()]);
  const place = (width) => (options.widths.includes(width) ? options.widths.indexOf(width) : 99);
  signals.sort((a, b) => place(a.width) - place(b.width));
  shots.sort();

  // One component repeated forty times is one signal with forty places.
  const groups = new Map();
  for (const signal of signals) {
    const pattern = signal.selector.replace(/:nth-of-type\(\d+\)/g, '');
    const key = [signal.check, pattern, signal.selector ? signal.measured.endsWith('(dark theme)') : signal.measured].join('|');
    const group = groups.get(key) ?? { ...signal, places: 0, widths: [] };
    // Contrast lines start with the ratio: keep the worst one.
    if (Number.parseFloat(signal.measured) < Number.parseFloat(group.measured) && signal.check.startsWith('contrast')) Object.assign(group, { measured: signal.measured, text: signal.text });
    group.places += 1;
    if (!group.widths.includes(signal.width)) group.widths.push(signal.width);
    groups.set(key, group);
  }
  const order = Object.keys(CHECKS);
  const list = [...groups.values()].sort((a, b) => order.indexOf(a.check) - order.indexOf(b.check) || b.places - a.places);
  list.forEach((signal, i) => { signal.n = i + 1; delete signal.width; });

  await Promise.all(options.widths.map(async (width, i) => {
    const items = list.filter((signal) => signal.box && signal.widths[0] === width).slice(0, 40);
    if (items.length) {
      await marked(drawn[i], items, shot(`${label}-${width}-marked`));
      shots.push(`${label}-${width}-marked.png`);
    }
    await drawn[i].close();
  }));
  return { target, label, facts, shots, signals: list };
}

function report(pages, browserVersion) {
  const lines = [
    '# Signals', '',
    `Measured with ${browserVersion}. Every line is a **hypothesis**: open the screenshot, find the element, decide whether it hurts someone.`,
    'What no script can see: whether the words make sense, whether the flow is right, what a control does after the click, and every state that was not open.', '',
  ];
  for (const { target, label, facts, shots, signals } of pages) {
    lines.push(`## ${label}`, '', `\`${target}\``, '');
    lines.push(`- Title "${facts.title}", language \`${facts.lang || 'none'}\`, landmarks ${Object.entries(facts.landmarks).map(([name, count]) => `${name} ${count}`).join(', ')}, dark theme ${facts.darkTheme ? 'yes' : 'no'}.`);
    lines.push(`- Headings: ${facts.headings.slice(0, 14).map((h) => `${h.level} ${h.text}`).join(' › ') || 'none'}`);
    if (facts.focusOrder) lines.push(`- Tab order (${facts.focusOrder.length}${facts.focusOrder.length === 40 ? '+' : ''} stops): ${facts.focusOrder.slice(0, 25).join(' › ') || 'nothing takes focus'}`);
    if (facts.softFocus) lines.push(`- ${facts.softFocus} of these show the focus without an outline (shadow, border or colour): in Windows contrast themes that mark is lost.`);
    lines.push(`- Fonts really drawn: ${facts.fonts.slice(0, 8).map(({ family, own, glyphs }) => `${family}${own ? '' : ' (of this machine)'} ${glyphs}`).join(', ') || 'none'}.${facts.fonts.some(({ family }) => LAST_RESORT.test(family)) ? ' **Unifont or LastResort stands in for a font this machine lacks: do not judge that text by the pictures.**' : ''}`);
    lines.push(`- Lab only, this machine, no throttling: largest content at ${Math.round(facts.lcp)} ms (${facts.lcpElement || 'n/a'}), layout shift ${facts.shift.toFixed(3)}.`);
    if (facts.iframes.length) lines.push(`- Not measured: ${facts.iframes.length} iframe${facts.iframes.length > 1 ? 's' : ''} (${facts.iframes.slice(0, 3).join(', ')}). Audit each at its own address.`);
    if (facts.axeNeedsReview?.length) lines.push(`- axe-core could not decide: ${facts.axeNeedsReview.join(', ')}.`);
    lines.push(`- Shots: ${shots.map((name) => `\`shots/${name}\``).join(', ')}`, '');
    for (const check of Object.keys(CHECKS)) {
      const items = signals.filter((signal) => signal.check === check);
      if (!items.length) continue;
      const [wcag, meaning, verify] = CHECKS[check];
      lines.push(`### ${meaning}${wcag ? ` (WCAG ${wcag})` : ''}`, '', ...(verify ? [`_${verify}_`, ''] : []));
      for (const s of items.slice(0, 15)) lines.push(`- **${s.n}** ${s.selector ? `\`${s.selector}\` ` : ''}${s.text ? `"${s.text.slice(0, 50)}" ` : ''}— ${s.measured}${s.places > 1 ? ` · ${s.places} places` : ''} · ${s.widths.join(', ')} px`);
      if (items.length > 15) lines.push(`- … ${items.length - 15} more in signals.json`);
      lines.push('');
    }
    if (!signals.length) lines.push('No signals. That is not a pass: walk the tasks and look at every shot.', '');
  }
  return `${lines.join('\n')}\n`;
}

/** Opens a normal window in which a person signs in, and waits until they have closed it. */
async function signIn(program, profile, url) {
  if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
    throw new UserError('--login opens a window, and this machine has no screen. Run it on a computer with one, or sign a test account in\nby script: open the sign-in page with --profile <folder> and an --eval that fills in the form and sends it.');
  }
  const browser = await launch({ browser: program, headed: true, profile });
  const blank = (await browser.call('Target.getTargets')).targetInfos.find((target) => target.type === 'page');
  await browser.call('Target.createTarget', { url, newWindow: true, width: 1280, height: 900 });
  if (blank) await browser.call('Target.closeTarget', { targetId: blank.targetId });
  console.log('Sign in in the window that opened, then close it.');
  const limit = Date.now() + 15 * 60_000;
  let open = true;
  while (open && Date.now() < limit) {
    await sleep(500);
    open = await browser.keepSession().catch(() => false); // with its last window the browser itself may be gone
  }
  await browser.close();
  console.log(`${open ? 'The window was still open after 15 minutes. ' : ''}The session is kept in ${profile}. Audit with --profile ${profile}, do not commit the folder, and delete it at the end.`);
  return 0;
}

await runMain(async () => {
  let parsed;
  try {
    const args = process.argv.slice(2).flatMap((arg, i, all) => (arg === '--axe' && (all[i + 1] ?? '--').startsWith('--') ? ['--axe='] : [arg]));
    parsed = parseArgs({
      args, allowPositionals: true, allowNegative: true,
      options: {
        out: { type: 'string', default: 'ux-audit' }, widths: { type: 'string', default: '390,768,1280' }, name: { type: 'string' }, eval: { type: 'string' },
        axe: { type: 'string' }, focus: { type: 'boolean', default: true }, json: { type: 'boolean' }, browser: { type: 'string' }, profile: { type: 'string' }, login: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    throw new UserError(error.message);
  }
  const { values, positionals } = parsed;
  if (values.help || !positionals.length) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  const widths = values.widths.split(',').map(Number);
  if (widths.some((width) => !(width >= 240 && width <= 3840))) throw new UserError(`--widths needs numbers from 240 to 3840, not ${values.widths}`);

  if (values.login) {
    if (!values.profile) throw new UserError('--login needs --profile <folder> to keep the session in. Do not commit that folder.');
    return signIn(values.browser, values.profile, toUrl(positionals[0]));
  }

  const options = { out: path.resolve(values.out), widths, name: positionals.length === 1 ? values.name : undefined, eval: values.eval, focus: values.focus, axe: values.axe === undefined ? null : resolveAxe(values.axe) };
  fs.mkdirSync(path.join(options.out, 'shots'), { recursive: true });
  const browser = await launch({ browser: values.browser, profile: values.profile });
  try {
    const lens = await browser.newPage({ width: 100, height: 100 });
    const pages = [];
    for (const target of positionals) {
      if (!values.json) console.error(`… ${target}`);
      pages.push(await auditPage(browser, lens, target, options));
    }
    // Two runs into one folder (another page, another state) keep both reports.
    const file = path.join(options.out, 'signals.json');
    const earlier = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).pages.filter((page) => !pages.some((now) => now.label === page.label)) : [];
    const all = [...earlier, ...pages];
    fs.writeFileSync(file, `${JSON.stringify({ browser: browser.version, pages: all }, null, 2)}\n`);
    fs.writeFileSync(path.join(options.out, 'signals.md'), report(all, browser.version));
    if (values.json) console.log(JSON.stringify(pages, null, 2));
    else for (const page of pages) {
      const checks = [...new Set(page.signals.map((signal) => signal.check))];
      const counts = checks.map((check) => `${check} ${page.signals.filter((signal) => signal.check === check).length}`);
      console.log(`${page.label}: ${page.signals.length} signals to check${counts.length ? ` — ${counts.join(', ')}` : ''}`);
    }
    if (!values.json) console.log(`→ ${path.relative(process.cwd(), path.join(options.out, 'signals.md'))} and shots/`);
  } finally {
    await browser.close();
  }
  return 0;
});
