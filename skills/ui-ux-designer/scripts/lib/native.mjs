/**
 * What a prototype for iPhone or Android has to do with the system: the signs that a screen does something another way
 * (used by `check`), and the list of its parts with the names a developer needs (`parts`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { UserError } from './browser.mjs';

/**
 * Runs inside the page, on one screen in one state. A product may have its reasons, so all of it is to decide.
 * Parts inside data-own are left alone: there the product has decided already.
 */
export function nativeSigns() {
  const { platform } = document.documentElement.dataset;
  const ios = platform === 'ios';
  const screen = document.querySelector('[data-screen]:not([hidden])');
  if (!screen || !platform) return [];
  const dialog = [...screen.querySelectorAll('dialog[open]')].at(-1);
  const seen = (el) => !el.closest('[data-own]') && el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && el.getBoundingClientRect().width > 0;
  const all = (selector, root = dialog ?? screen) => [...root.querySelectorAll(selector)].filter(seen);
  const words = (el) => (el.innerText?.trim() || el.getAttribute('aria-label') || el.localName).replace(/\s+/g, ' ').trim().slice(0, 40);
  const found = [];
  const say = (what, detail) => found.push({ what, detail });
  const dense = (color) => color !== 'transparent' && Number(color.match(/^rgba\(.*,\s*([\d.]+)\)$|\/\s*([\d.]+)\)$/)?.slice(1).find(Boolean) ?? 1) > 0.5;

  const tabBar = dialog ? undefined : all('.tabs')[0];
  if (tabBar && innerWidth < 700) {
    const tabs = all('a,button', tabBar);
    if (tabs.length > 5) say(`${tabs.length} tabs`, ios ? 'iPhone shows five; the fifth turns into "More" and hides the rest' : 'Material takes three to five');
    if (tabs.length < (ios ? 2 : 3)) say(`${tabs.length} tabs`, ios ? 'one page needs no tab bar' : 'for two pages Material takes tabs at the top of the page');
    for (const tab of tabs) if (!(ios && tab.matches('.alone')) && !tab.innerText.trim()) say(`tab "${words(tab)}"`, 'a picture without its word');
    if (all('.bar').length) say('two bars at the bottom', 'the tab bar belongs to the whole app, a button of this one page goes into the page or into the top bar');
  }
  if (tabBar?.querySelector('[aria-current]') && all('.top [data-icon="back"], .top [data-icon="arrow-left"]').length) say('Back on a main page', 'a page that stands in the tab bar has nothing to go back to');

  const filled = all('.button:not(.second, .quiet, .danger), .icon-button.main');
  if (filled.length > 2) say(`${filled.length} filled buttons at once`, 'one main action, two at most: the others are .second or .quiet');
  for (const part of all('.segments')) { const count = part.querySelectorAll('label,button,a').length; if (count > 5) say(`${count} parts in one control`, 'up to five can be read and hit: more of them are a menu or chips'); }
  // A page that explains a permission before the system asks for it: the two systems want opposite things from it.
  const { state } = window.prototype.parse(location.hash);
  if (/permission/i.test(`${screen.dataset.screen} ${state ?? ''}`)) {
    const answers = all('a, button').filter((el) => !el.closest('.tabs'));
    if (ios && answers.length !== 1) say('page before a permission question', `${answers.length} buttons: iPhone wants exactly one, "Continue", which opens the question of the system`);
    if (ios && /^(allow|ok|yes|enable|turn on)\b/i.test(answers[0]?.innerText.trim() ?? '')) say('page before a permission question', `"${words(answers[0])}" on its button: write "Continue" or "Next", the word for allowing belongs to the system`);
    if (!ios && answers.length < 2) say('page before a permission question', 'no way to say no: on Android "No thanks" stands beside it, and the app goes on without');
  }

  const written = (el) => [...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data).join('').trim();
  const leaves = all('*').filter((el) => !el.closest('svg') && written(el));
  for (const el of leaves.filter((leaf) => leaf.closest('h1,h2,h3,label,legend,.list-title,.button,.tabs a'))) {
    const text = written(el);
    if (/\p{Ll}/u.test(text) ? getComputedStyle(el).textTransform === 'uppercase' : (text.match(/\p{Lu}/gu) ?? []).length > 4 && / /.test(text)) say(`"${words(el)}"`, ios ? 'in capitals: since iOS 26 titles stand as they are written' : 'in capitals: that is the look of Material 2');
  }
  for (const el of leaves) if (!el.closest('.tabs, .badge') && parseFloat(getComputedStyle(el).fontSize) < 10.9) say(`"${words(el)}"`, `${getComputedStyle(el).fontSize}: the smallest size of the system is 11`);

  const blurred = (el) => [null, '::before', '::after'].some((part) => /blur\((?!0px)/.test(getComputedStyle(el, part).backdropFilter ?? ''));
  const glass = all('*', screen).filter(blurred);
  for (const el of glass) {
    if (!ios) say(`"${words(el)}"`, 'glass: Android has none, Material shows what lies above by its colour');
    else if (!el.closest('.top, .bar, .tabs, .strip, dialog, .toast')) say(`"${words(el)}"`, 'glass in the content: it belongs to what floats above, bars, menus and sheets');
    else if (glass.some((other) => other !== el && other.contains(el) && !other.matches('.tabs, .bar, .top'))) say(`"${words(el)}"`, 'glass on glass');
  }

  if (dialog && !dialog.matches('.alert, .menu, .actions')) {
    const buttons = all('.top a, .top button');
    if (buttons.length === 1 && buttons[0].matches('.main')) say(`"${words(buttons[0])}" stands alone`, 'next to it belongs a way out without saving: Close, or Back');
    if (!all('a,button').length) say('a sheet without a button', 'pulling it down is a gesture that not everybody knows or can make');
  }
  if (dialog?.matches('.alert')) {
    const answers = all('.button, .answers button');
    if (!all('h1,h2').length) say('an alert without a title', 'the title carries the question; many read nothing else');
    if (answers.length > 3) say(`an alert with ${answers.length} answers`, ios ? 'more than three choices are an action sheet' : 'more than three choices are a bottom sheet with rows; React Native drops the fourth without a word');
    if (answers.length > 1) for (const el of answers) if (/^(ok|okay|yes|no)$/i.test(words(el))) say(`"${words(el)}"`, 'an answer that needs the question: name what happens, "Delete" and "Keep"');
  }
  if (dialog?.matches('.menu')) {
    const groups = [[]];
    for (const el of dialog.querySelectorAll('a,button,hr')) if (el.localName === 'hr') groups.push([]); else groups.at(-1).push(!!el.querySelector('[data-icon]:not([data-icon="check"])'));
    if (groups.some((group) => group.includes(true) && group.includes(false))) say('a menu with some pictures', 'in one group every line has one or none');
  }
  if (ios) {
    for (const el of all('.toast', screen)) say(`"${words(el)}"`, 'a message that goes by itself is no part of iPhone: show the change on the page, or ask with an alert');
    for (const el of all('.fab', screen)) say(`"${words(el)}"`, 'iPhone has no floating button: put it at the end of the top bar, or make it a tab that stands apart (iOS 27)');
    for (const el of all('.switch')) if (!el.closest('li, .list, .field, fieldset')) say(`switch "${words(el)}"`, 'stands only in the row of a list; elsewhere a button that stays pressed');
    for (const el of all('.top, .tabs, .bar', screen)) if (dense(getComputedStyle(el).backgroundColor) && !el.closest('dialog')) say(`${el.matches('.tabs') ? 'tab bar' : el.matches('.top') ? 'top bar' : 'bottom bar'} with a colour of its own`, 'the bars of iOS 26 and later take none: the colour goes into the page below them');
    const probe = document.createElement('span');
    probe.style.color = 'var(--color-accent-text)';
    screen.append(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    for (const el of all('.top .icon-button:not(.main)')) if (getComputedStyle(el).color === accent) say(`"${words(el)}"`, 'in the accent colour: signs in the bar are black or white, only the one main action gets the colour');
  } else {
    if (all('.fab', screen).length > 1) say('two floating buttons', 'one per page; more actions open out of it');
    for (const el of all('.toast', screen)) if (el.querySelectorAll('a,button').length > 1) say(`"${words(el)}"`, 'a snackbar carries one action');
    if (all('.list [data-icon="chevron-right"]').length) say('arrows at the end of the rows', 'a habit of iPhone');
  }
  return found.filter((item, i) => found.findIndex((other) => other.what === item.what && other.detail === item.detail) === i);
}

// ------------------------------------------------------------------------------------------------ parts

const TABLE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'references', 'native-parts.md');
const FRAMEWORKS = { swiftui: 'SwiftUI', uikit: 'UIKit', compose: 'Compose', expo: 'Expo', flutter: 'Flutter' };
const SYSTEMS = { ios: ['swiftui', 'uikit', 'expo', 'flutter'], android: ['compose', 'expo', 'flutter'] };

/** The rows of the table in native-parts.md: { part, selector, names }. */
export function readTable(text = fs.readFileSync(TABLE, 'utf8')) {
  const lines = text.split('\n').filter((line) => line.startsWith('|'));
  const start = lines.findIndex((line) => line.startsWith('| Part | Prototype |'));
  const cells = (line) => line.slice(1, line.lastIndexOf('|')).split('|').map((cell) => cell.trim());
  const [, , ...columns] = cells(lines[start]);
  const rows = [];
  for (const line of lines.slice(start + 2)) {
    const [part, selector, ...names] = cells(line);
    if (names.length !== columns.length) break;
    rows.push({ part, selector: selector.replaceAll('`', ''), names: Object.fromEntries(columns.map((name, i) => [name, names[i]])) });
  }
  return rows;
}

/** Runs inside the page: which rows of the table can be seen now, and what is pressed here that no row names. */
function readParts(rows) {
  const screen = document.querySelector('[data-screen]:not([hidden])');
  const dialog = [...screen.querySelectorAll('dialog[open]')].at(-1);
  const plain = (text) => text.replace(/\s+/g, ' ').trim().slice(0, 30);
  const labels = (el) => (el.localName === 'ul' || el.localName === 'ol' ? [...el.children].map((row) => row.querySelector('.grow > strong, .grow, label') ?? row) : el.matches('.tabs') ? [...el.querySelectorAll('a,button')] : el.matches('.segments') ? [...el.querySelectorAll('label,button')] : null)?.map((part) => plain(part.innerText || part.getAttribute('aria-label') || '')).filter(Boolean);
  const words = (el) => { const list = labels(el); return list ? list.slice(0, 5).join(', ') + (list.length > 5 ? ` and ${list.length - 5} more` : '') : plain(el.getAttribute('aria-label') || el.querySelector('h1,h2,label,legend')?.innerText || el.closest('.field')?.querySelector('label')?.innerText || el.innerText || el.getAttribute('placeholder') || ''); };
  const seen = (el) => el.checkVisibility({ visibilityProperty: true });
  const here = [...screen.querySelectorAll('*')].filter((el) => (dialog ? dialog === el || dialog.contains(el) : !el.closest('dialog')) && seen(el));
  const own = here.filter((el) => el.matches('[data-own]') && !el.parentElement.closest('[data-own]'));
  const free = here.filter((el) => !el.closest('[data-own]'));
  const top = (el) => el.getBoundingClientRect().top;
  const parts = rows.map(({ part, selector }) => ({ part, els: free.filter((el) => el.matches(selector)) })).filter(({ els }) => els.length).sort((a, b) => top(a.els[0]) - top(b.els[0]));
  const named = new Set(parts.flatMap(({ els }) => els));
  const loose = free.filter((el) => el.matches('a[href],button,input,select,textarea,[role=button],[tabindex="0"]') && ![...named].some((other) => other === el || other.contains(el)));
  return {
    parts: parts.map(({ part, els }) => ({ part, words: [...new Set(els.map(words))].filter(Boolean).slice(0, 4) })),
    own: own.map((el) => ({ name: el.dataset.own, role: el.getAttribute('role') ?? el.localName, says: el.getAttribute('aria-label') ?? '', pressed: el.querySelectorAll('a,button,input,[role],[tabindex]').length, width: Math.round(el.getBoundingClientRect().width), height: Math.round(el.getBoundingClientRect().height) })),
    loose: [...new Set(loose.map(words))],
  };
}

/** Writes parts.md: every part of every screen with its name in the framework, and the own parts with what they owe. */
export async function writeParts({ browser, page, info }, values, folder) {
  try {
    const systems = info.platforms.filter((name) => SYSTEMS[name]);
    if (!systems.length) throw new UserError('This prototype is drawn for the web. Native parts need "platforms": ["ios", "android"] in the first JSON block, and the styles that `new --platform ios,android` copies.');
    const wanted = (values.framework ?? '').split(',').map((name) => name.trim().toLowerCase()).filter(Boolean);
    const odd = wanted.filter((name) => !FRAMEWORKS[name]);
    if (odd.length) throw new UserError(`--framework knows ${Object.keys(FRAMEWORKS).join(', ')} (got "${odd.join(', ')}").`);
    const chosen = Object.fromEntries(systems.map((system) => [system, wanted.find((name) => SYSTEMS[system].includes(name)) ?? SYSTEMS[system][0]]));
    const rows = readTable();
    const places = [];
    for (const system of systems) {
      const [width, height] = info.sizes[system];
      await page.setView({ width, height });
      for (const screen of info.screens) {
        for (const state of screen.states) {
          await page.evaluate((next) => new Promise((resolve) => { document.addEventListener('screen', () => setTimeout(resolve, 20), { once: true }); setTimeout(resolve, 1000); window.prototype.go(next, { replace: true }); }).then(() => true), `#/${screen.name}?state=${state}&platform=${system}&still=1`);
          places.push({ system, screen, state, ...await page.evaluate(readParts, rows) });
        }
      }
    }
    const used = rows.map((row) => ({ ...row, where: [...new Set(places.filter(({ parts }) => parts.some(({ part }) => part === row.part)).map(({ screen }) => screen.name))] })).filter(({ where }) => where.length);
    const columns = [...new Set(systems.map((system) => chosen[system]))];
    const title = (name) => `${systems.filter((system) => chosen[system] === name).map((system) => ({ ios: 'iPhone', android: 'Android' })[system]).join(' and ')}: ${FRAMEWORKS[name]}`;
    const lines = ['# Parts', '', `What the screens consist of and what each system calls it. A part of the system is taken as it is, and not drawn after this picture: size, colours, dark mode, large text and the screen reader come with it.`, '',
      `| Part | Where | ${columns.map(title).join(' | ')} |`, `|---|---|${'---|'.repeat(columns.length)}`,
      ...used.map(({ part, where, names }) => `| ${part} | ${where.length === info.screens.length && where.length > 3 ? 'everywhere' : where.join(', ')} | ${columns.map((name) => names[FRAMEWORKS[name]]).join(' | ')} |`), '', '## Screen by screen', ''];
    for (const screen of info.screens) {
      const mine = places.filter((place) => place.screen === screen && place.system === systems[0]);
      const list = (parts) => parts.map(({ part, words }) => (words.length ? `${part} (${words.map((text) => `"${text}"`).join(', ')})` : part)).join('; ');
      const [first, ...rest] = mine;
      lines.push(`**${screen.title}** (\`${screen.name}\`), from top to bottom: ${list(first.parts) || 'nothing the table names'}.`);
      for (const place of rest) {
        const more = place.parts.filter(({ part }) => !first.parts.some((other) => other.part === part));
        if (more.length) lines.push(`- in the state \`${place.state}\`: ${list(more)}`);
      }
      lines.push('');
    }
    const own = new Map();
    for (const place of places) for (const part of place.own) own.set(part.name, { ...part, screens: new Set([...(own.get(part.name)?.screens ?? []), place.screen.name]) });
    if (own.size) {
      const owes = fs.readFileSync(TABLE, 'utf8').split('## What an own part owes')[1].match(/^\d+\. [\s\S]*?(?=\n\d+\. |\n*$(?![\s\S]))/gm).map((item) => item.replace(/\s+/g, ' '));
      lines.push('## Own parts', '', 'Your team builds these, and with them everything a system part does by itself:', '', ...owes, '');
      for (const [name, part] of own) lines.push(`- **${name}** on ${[...part.screens].join(', ')}: ${part.width} × ${part.height}, role \`${part.role}\`, ${part.says ? `says "${part.says}"` : 'has no name for the screen reader yet'}, ${part.pressed} parts inside that can be reached`);
      lines.push('');
    }
    const loose = [...new Set(places.flatMap((place) => place.loose.map((text) => `"${text}" on ${place.screen.name}`)))];
    if (loose.length) lines.push('## No name for these', '', 'Something is pressed or typed here that is neither in the table nor marked as an own part. Use a class of the shell, or mark it with `data-own`:', '', ...loose.map((text) => `- ${text}`), '');
    const out = path.resolve(values.out ?? path.join(folder, '..', 'parts.md'));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, lines.join('\n'));
    console.log(`→ ${path.relative(process.cwd(), out)}: ${used.length} parts of the system${own.size ? `, ${own.size} own` : ''}${loose.length ? `, ${loose.length} without a name` : ''}`);
    return 0;
  } finally {
    await browser.close();
  }
}
