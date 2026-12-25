/**
 * The list of what a prototype for iPhone or Android consists of, with the names a developer needs (`parts`): the parts of
 * the system, screen by screen, the icons, and the parts the team builds itself. The names stand in native-parts.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { UserError } from './browser.mjs';
import { ICON_NAMES } from './icon-names.mjs';

const REFERENCE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'references', 'native-parts.md');
const FRAMEWORKS = { swiftui: 'SwiftUI', uikit: 'UIKit', compose: 'Compose', expo: 'Expo', flutter: 'Flutter' };
const SYSTEMS = {
  ios: { name: 'iPhone', frameworks: ['swiftui', 'uikit', 'expo', 'flutter'], icons: 'SF Symbol' },
  android: { name: 'Android', frameworks: ['compose', 'expo', 'flutter'], icons: 'Material Symbol' },
};
/** The row of the table for the icons: they get a list of their own. */
const ICON = '[data-icon]';

const list = (words) => [...words].map((word) => `"${word}"`).join(', ');

/** The rows of the table in native-parts.md: { part, selector, names }. */
export function readTable(text = fs.readFileSync(REFERENCE, 'utf8')) {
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

/** A name that differs between the systems is written "iPhone: …; Android: …". This takes the half of one of them. */
export function nameFor(system, names) {
  const mark = `${SYSTEMS[system].name}: `;
  return names.split(/; (?=(?:iPhone|Android): )/).find((half) => half.startsWith(mark))?.slice(mark.length) ?? names;
}

/** With which versions the names of these frameworks were compared, and when, out of the head of native-parts.md. */
function comparedWith(frameworks) {
  const [, when, lines] = fs.readFileSync(REFERENCE, 'utf8').match(/^Compared in (.+) with:\n\n([\s\S]+?)\n\n/m);
  const items = lines.split(/\n(?=- )/).map((item) => item.slice(2).replace(/\s+/g, ' '));
  return `The names were compared in ${when}. ${items.filter((item) => frameworks.some((name) => item.split(':')[0].includes(name))).join(' ')} Check one you have not used against the version in your project.`;
}

/** Runs inside the page: what can be seen on this screen in this state, from top to bottom. */
function readParts(rows, ICON) {
  const screen = document.querySelector('[data-screen]:not([hidden])');
  const dialog = [...screen.querySelectorAll('dialog[open]')].at(-1);
  const root = dialog ?? screen;
  const clean = (text) => (text ?? '').replace(/[\u2060\u200b]/g, '').replace(/\s+/g, ' ').trim();
  /** Long words end between two words, or not at all: some scripts have no spaces. */
  const short = (text) => { const words = clean(text); const end = words.slice(0, 41).lastIndexOf(' '); return words.length > 40 && end > 10 ? `${words.slice(0, end)} …` : words; };
  const drawn = (el) => el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 1;
  /** The first words somebody reads in it: a row is known by its first line. */
  const firstLine = (el) => {
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const box = texts.currentNode.parentElement.closest(':not(whole-text,whole-phrase)');
      if (clean(texts.currentNode.data) && drawn(box)) return box.innerText.trim().split('\n')[0];
    }
    return '';
  };
  const nameOf = (el) => short(el.getAttribute('aria-label') || [...(el.labels ?? [])].map((label) => firstLine(label)).join(' ') || (el.matches('dialog,header,section,article') && el.querySelector('h1,h2,h3')?.innerText) || firstLine(el) || el.getAttribute('placeholder'));
  const rowsOf = (el) => (el.matches('ul,ol') ? [...el.children] : el.matches('.tabs') ? [...el.querySelectorAll('a,button')] : el.matches('.segments') ? [...el.querySelectorAll('label,button')] : null);
  const words = (el) => {
    const names = rowsOf(el)?.filter(drawn).map(nameOf).filter(Boolean);
    return !names ? nameOf(el) : names.slice(0, 5).join('; ') + (names.length > 5 ? ` and ${names.length - 5} more` : '');
  };
  // A dialog, or a whole screen, that only stands in for what the system or another company shows.
  if (root.matches('[data-only-model]')) return { model: nameOf(root) || screen.dataset.title, parts: [], own: [], icons: [], loose: [] };

  const here = [...root.querySelectorAll('*'), ...(dialog ? [dialog] : [])].filter((el) => (dialog || !el.closest('dialog')) && !el.closest('[data-only-model]') && drawn(el));
  const has = (el, ...icons) => icons.some((name) => el.querySelector(`[data-icon="${name}"]`));
  /**
   * What the bar brings with it: Back on a page, and Cancel or a cross on a page that lies over the page. There it may also
   * be a quiet button further down that leads to where the page was opened.
   */
  const leave = (() => {
    const controls = here.filter((el) => el.matches('a,button') && !el.matches('.main'));
    const inBar = controls.filter((el) => el.closest('.top'));
    if (!dialog) return inBar.find((el) => el.dataset.go === 'back' || has(el, 'back', 'arrow-left'));
    if (!dialog.matches('.full')) return undefined;
    const at = (route) => { const { screen: name, state } = window.prototype.parse(route); return `${name} ${state ?? window.prototype.screens.find((one) => one.name === name)?.states[0]}`; };
    const leadsBack = (el) => { const to = el.dataset.go ?? el.getAttribute('href'); return to === 'back' || (!!to && at(to) === at(dialog.dataset.back ?? `#/${screen.dataset.screen}`)); };
    const title = dialog.querySelector('.top :is(h1,h2,h3)');
    return inBar.find(leadsBack) ?? inBar.find((el) => has(el, 'x', 'close')) ?? inBar.find((el) => title && el.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING)
      ?? controls.find((el) => !el.matches('.button:not(.quiet, .second)') && leadsBack(el));
  })();
  const free = here.filter((el) => !el.closest('[data-own]') && !leave?.contains(el));
  const own = here.filter((el) => el.matches('[data-own]') && !el.parentElement.closest('[data-own]'));
  const found = rows.map(({ part, selector }) => ({ part, selector, els: free.filter((el) => el.matches(selector)) })).filter(({ els }) => els.length);
  /** What a developer has to know beside the words on it. */
  const noteOf = (selector) => {
    if (selector === '.top:not(.large)' && !dialog && leave) return 'Back comes with it';
    if (selector !== 'dialog.full') return undefined;
    return leave ? `Way out: "${nameOf(leave)}"${has(leave, 'x', 'close') ? ', drawn as a cross' : has(leave, 'back', 'arrow-left') ? ', drawn as an arrow' : ''}` : null;
  };
  const named = new Set(found.flatMap(({ els }) => els));
  const loose = free.filter((el) => el.matches('a[href],button,input,select,textarea,[role=button],[tabindex="0"]') && !el.closest('[aria-hidden=true]') && ![...named].some((other) => other === el || other.contains(el)));
  const chosen = (el) => !!el.closest('[aria-current],[aria-pressed=true],[aria-selected=true],[aria-checked=true]');
  window.__own = own;
  return {
    parts: [
      ...found.map(({ part, selector, els }) => ({ part, el: els[0], words: [...new Set(els.map(words))].filter(Boolean).slice(0, 4), note: noteOf(selector) })),
      ...own.map((el) => ({ part: el.dataset.own, own: true, el, words: [] })).filter((item, i, all) => all.findIndex((other) => other.part === item.part) === i),
    ].map((item) => ({ ...item, at: item.el === dialog ? -Infinity : item.el.getBoundingClientRect().top, el: undefined })).sort((a, b) => a.at - b.at),
    own: own.map((el) => { const box = el.getBoundingClientRect(); return { name: el.dataset.own, width: Math.round(box.width), height: Math.round(box.height) }; }),
    // The system draws its own sign for going back.
    icons: here.filter((el) => el.matches(ICON) && (dialog || !leave?.contains(el))).map((el) => {
      const filled = !!el.querySelector('.fill') && getComputedStyle(el.querySelector('.fill')).display !== 'none';
      return { icon: el.dataset.icon, filled, tab: !!el.closest('.tabs'), chosen: chosen(el), words: nameOf(el.closest('a,button,label,summary,li,[role]:not([role=presentation])') ?? el.parentElement) };
    }),
    loose: [...new Set(loose.map((el) => nameOf(el) || el.localName))],
  };
}

const CONTROLS = ['button', 'link', 'checkbox', 'radio', 'switch', 'slider', 'textbox', 'searchbox', 'combobox', 'spinbutton', 'tab', 'option', 'menuitem', 'image'];
const GROUPS = ['group', 'radiogroup', 'listbox', 'grid', 'table', 'tablist', 'region', 'list', 'slider', 'application'];

/** What a screen reader is told about the own part number `i` of this place, as the browser works it out: { role, says, inside }. */
async function heard(page, i) {
  const { result } = await page.call('Runtime.evaluate', { expression: `window.__own[${i}]` });
  const { node } = await page.call('DOM.describeNode', { objectId: result.objectId });
  const nodes = (await page.call('Accessibility.queryAXTree', { objectId: result.objectId })).nodes.filter((one) => !one.ignored).map((one) => ({ id: one.backendDOMNodeId, role: one.role?.value, name: one.name?.value?.replace(/\s+/g, ' ').trim() ?? '' }));
  const itself = nodes.find(({ id }) => id === node.backendNodeId);
  const inner = nodes.filter((one) => one !== itself);
  // The box around it may be there for its looks alone. Then the group inside it is what people hear.
  const main = itself?.name || !['generic', undefined].includes(itself?.role) ? itself : inner.find(({ role, name }) => name && GROUPS.includes(role)) ?? itself;
  const inside = CONTROLS.map((role) => ({ role, names: inner.filter((one) => one !== main && one.role === role).map(({ name }) => name) })).filter(({ names }) => names.length);
  return { role: main?.role ?? 'generic', says: main?.name ?? '', heading: inner.find(({ role }) => role === 'heading')?.name, inside };
}

/** Looks at every screen in every state on every system. What an own part says is asked once for each screen it stands on. */
async function visit(page, info, systems, rows) {
  const places = [];
  const known = new Map();
  for (const system of systems) {
    const [width, height] = info.sizes[system];
    await page.setView({ width, height });
    // A screen for a desk is a website, also in the prototype of an app.
    for (const screen of info.screens.filter(({ device }) => device !== 'desktop')) {
      for (const state of screen.states) {
        await page.evaluate((next) => new Promise((resolve) => { document.addEventListener('screen', () => setTimeout(resolve, 20), { once: true }); setTimeout(resolve, 1000); window.prototype.go(next, { replace: true }); }).then(() => true), `#/${screen.name}?state=${state}&platform=${system}&still=1`);
        const place = { system, screen, state, ...await page.evaluate(readParts, rows, ICON) };
        for (const [i, part] of place.own.entries()) {
          const key = `${part.name} ${screen.name}`;
          if (!known.get(key)?.says) known.set(key, await heard(page, i));
          part.heard = known.get(key);
        }
        places.push(place);
      }
    }
  }
  return places;
}

/** One table row for each part: where it stands, and its name in the framework of each system. */
function partsTable(rows, places, systems, chosen) {
  const used = rows.map((row) => ({ ...row, where: whereIs(places.filter(({ parts }) => parts.some(({ part, own }) => !own && part === row.part)), places) })).filter(({ where }) => where);
  const names = ({ names: all }, system) => nameFor(system, all[FRAMEWORKS[chosen[system]]]);
  const alike = systems.length > 1 && used.every((row) => names(row, systems[0]) === names(row, systems[1])) && chosen[systems[0]] === chosen[systems[1]];
  const columns = alike ? [systems[0]] : systems;
  const title = (system) => `${alike ? systems.map((name) => SYSTEMS[name].name).join(' and ') : SYSTEMS[system].name}: ${FRAMEWORKS[chosen[system]]}`;
  return { used, lines: [
    `| Part | Where | ${columns.map(title).join(' | ')} |`, `|---|---|${'---|'.repeat(columns.length)}`,
    ...used.map((row) => `| ${row.part} | ${row.where} | ${columns.map((system, i) => (i && names(row, system) === names(row, columns[0]) ? 'the same' : names(row, system))).join(' | ')} |`),
  ] };
}

/** The screens of these places by name, or "everywhere". */
function whereIs(some, places) {
  const [here, all] = [some, places].map((group) => [...new Set(group.map(({ screen }) => screen.name))]);
  return here.length === all.length && here.length > 3 ? 'everywhere' : here.join(', ');
}

/** Every screen from top to bottom, then what is new in its other states, then what the second system has another way. */
function screensTable(places, systems) {
  const lines = ['| Screen | From top to bottom | Words on it |', '|---|---|---|'];
  const cell = ({ part, own, words, note }) => [own ? `**${part}**, an own part` : part, [words.join('; '), note].filter(Boolean).join('. ')];
  const row = (first, [part, words]) => lines.push(`| ${first} | ${part} | ${words.replaceAll('|', '\\|')} |`);
  const same = (one, other) => one.part === other.part && one.words.join() === other.words.join();
  for (const screen of new Set(places.map((place) => place.screen))) {
    const mine = places.filter((place) => place.screen === screen);
    const [first, ...states] = mine.filter(({ system }) => system === systems[0]);
    const known = first.parts;
    const print = (heading, parts, model) => {
      if (model) row(heading, ['only in the prototype', model]);
      for (const [i, part] of parts.entries()) row(i ? '' : heading, cell(part));
    };
    const title = `**${screen.title}** (\`${screen.name}\`)`;
    if (!first.model && !known.length) row(title, ['nothing with a name', '']);
    print(title, known, first.model);
    for (const place of states) print(`state \`${place.state}\``, place.parts.filter(({ part }) => !known.some((other) => other.part === part)), place.model);
    for (const place of mine.filter(({ system }) => system !== systems[0])) {
      const twin = mine.find(({ system, state }) => system === systems[0] && state === place.state);
      const usual = place.state === first.state;
      const heading = SYSTEMS[place.system].name + (usual ? '' : `, state \`${place.state}\``);
      const isNew = ({ part }) => usual || !known.some((one) => one.part === part);
      print(heading, place.parts.filter((part) => isNew(part) && !twin.parts.some((one) => same(one, part))));
      const gone = twin.parts.filter((part) => isNew(part) && !place.parts.some((one) => one.part === part.part));
      if (gone.length) row(heading, [`without ${gone.map(({ part }) => part).join(', ')}`, '']);
    }
  }
  return lines;
}

/**
 * The icons in the style that is drawn, with their names in the libraries of the two systems. `own` names those the
 * designer has added: { "ferry": ["ferry", "directions_boat"] }.
 */
function iconsTable(places, systems, own = {}) {
  const names = { ...ICON_NAMES, ...Object.fromEntries(Object.entries(own).map(([name, [sf, material]]) => [name, { sf, material }])) };
  const icons = new Map();
  for (const place of places) {
    for (const { icon, ...seen } of place.icons) {
      const { sf, material } = names[icon] ?? {};
      const key = sf ? `${sf} ${material}` : icon; // "x" and "close" are one and the same
      if (!icons.has(key)) icons.set(key, { icon, seen: [] });
      icons.get(key).seen.push({ ...seen, place });
    }
  }
  const cell = ({ icon, seen }, system) => {
    const mine = seen.filter(({ place }) => place.system === system);
    if (!mine.length) return 'not drawn';
    if (!names[icon]) return `own drawing \`${icon}\``;
    const { sf, material, ios } = names[icon];
    const [plain, filled] = system === 'ios' ? [`\`${sf}\`${ios ? ` (iOS ${ios})` : ''}`, `\`${sf}.fill\`${ios ? ` (iOS ${ios})` : ''}`] : [`\`${material}\``, `\`${material}\`, filled`];
    const [full, line] = [mine.filter((one) => one.filled), mine.filter((one) => !one.filled)];
    if (!full.length) return plain;
    if (!line.length) return filled;
    const when = full.every(({ tab, chosen }) => tab && chosen) ? 'in the open tab' : full.every(({ tab }) => tab) ? 'in the tab bar' : full.every(({ chosen }) => chosen) ? 'when it is chosen' : 'in some places';
    return system === 'ios' ? `${plain}, ${when} ${filled}` : `${plain}, filled ${when}`;
  };
  const words = ({ seen }) => { const all = [...new Set(seen.map((one) => one.words).filter(Boolean))]; return all.slice(0, 3).join('; ') + (all.length > 3 ? ` and ${all.length - 3} more` : ''); };
  return { unnamed: [...icons.values()].filter(({ icon }) => !names[icon]).map(({ icon }) => icon), lines: !icons.size ? [] : [
    `| For | Where | ${systems.map((system) => `${SYSTEMS[system].name}: ${SYSTEMS[system].icons}`).join(' | ')} |`, `|---|---|${'---|'.repeat(systems.length)}`,
    ...[...icons.values()].map((one) => `| ${words(one).replaceAll('|', '\\|')} | ${whereIs(one.seen.map(({ place }) => place), places)} | ${systems.map((system) => cell(one, system)).join(' | ')} |`),
  ] };
}

/** The parts the team builds itself: for each screen its size, what the screen reader says, what can be pressed inside. */
function ownParts(places) {
  const own = new Map();
  for (const { screen, system, own: mine } of places) {
    for (const { name, width, height, heard: told } of mine) {
      if (!own.has(name)) own.set(name, new Map());
      const seen = own.get(name).get(screen.name) ?? { sizes: {} };
      seen.sizes[system] ??= [width, height];
      own.get(name).set(screen.name, { ...seen, ...told });
    }
  }
  const size = ({ sizes }) => {
    const [[, first], ...others] = Object.entries(sizes);
    return first.join(' × ') + others.filter(([, other]) => other[1] !== first[1]).map(([system, other]) => ` (${SYSTEMS[system].name} ${other.join(' × ')})`).join('');
  };
  const speaks = ({ role, says, heading }) => `${role === 'generic' ? 'no role' : `role \`${role}\``}, ${says ? `says "${says}"` : heading ? `begins with the heading "${heading}"` : 'has no name for the screen reader yet'}`;
  const inside = ({ inside: all }) => (all.length ? `; inside it ${all.map(({ role, names }) => `${names.length} × \`${role}\`${names.find(Boolean) ? `, such as "${names.find(Boolean)}"` : ''}`).join('; ')}` : '');
  const line = ([screen, part]) => `on ${screen}: ${size(part)}, ${speaks(part)}${inside(part)}`;
  return {
    mute: [...own].filter(([, screens]) => [...screens.values()].some(({ says, heading }) => !says && !heading)).map(([name]) => name),
    count: own.size,
    lines: [...own].flatMap(([name, screens]) => (screens.size === 1 ? [`- **${name}** ${line([...screens][0])}`] : [`- **${name}**`, ...[...screens].map((one) => `  - ${line(one)}`)])),
  };
}

/** Writes parts.md: every part of every screen with its name in the framework, the icons, and the own parts with what they owe. */
export async function writeParts({ browser, page, info }, values, folder) {
  try {
    const systems = info.platforms.filter((name) => SYSTEMS[name]);
    if (!systems.length) throw new UserError('This prototype is drawn for the web. Native parts need "platforms": ["ios", "android"] in the first JSON block, and the styles that `new --platform ios,android` copies.');
    const wanted = (values.framework ?? await page.evaluate(() => document.documentElement.dataset.framework) ?? '').split(',').map((name) => name.trim().toLowerCase()).filter(Boolean);
    const odd = wanted.filter((name) => !FRAMEWORKS[name]);
    if (odd.length) throw new UserError(`--framework knows ${Object.keys(FRAMEWORKS).join(', ')} (got "${odd.join(', ')}").`);
    const chosen = Object.fromEntries(systems.map((system) => [system, wanted.find((name) => SYSTEMS[system].frameworks.includes(name)) ?? SYSTEMS[system].frameworks[0]]));
    const rows = readTable();
    const places = await visit(page, info, systems, rows.filter(({ selector }) => selector !== ICON));
    const frameworks = [...new Set(systems.map((system) => FRAMEWORKS[chosen[system]]))];
    const { used, lines: table } = partsTable(rows, places, systems, chosen);
    const { unnamed, lines: icons } = iconsTable(places, systems, info.icons);
    const { count: own, mute, lines: ours } = ownParts(places);
    const loose = [...new Set(places.flatMap((place) => place.loose.map((text) => `"${text}" on ${place.screen.name}`)))];
    const source = `${path.basename(path.resolve(folder))}/index.html`;
    const lines = ['# Parts', '', `What the screens in \`${source}\` consist of, and what each system calls it. Take a part of the system as it is and do not draw it after the picture: size, colours, dark mode, large text and the screen reader come with it. This list is generated from that file, so a change belongs there.`, '', ...table, '', comparedWith(frameworks), '',
      '## Screen by screen', '', `A state lists only what is not on the screen anyway.${places.some(({ model }) => model) ? ' What is only in the prototype is not built: the system or another company shows its own page there, or it only helps to try things out.' : ''}`, '', ...screensTable(places, systems), ''];
    if (icons.length) {
      const how = rows.find(({ selector }) => selector === ICON).names;
      const style = [systems.includes('ios') && 'On iPhone the pictures of the prototype only stand in for these SF Symbols.', systems.includes('android') && 'On Android they are these Material Symbols, style Rounded, weight 400.'].filter(Boolean).join(' ');
      lines.push('## Icons', '', style, '', ...icons, '', ...systems.map((system) => `- ${SYSTEMS[system].name}, ${FRAMEWORKS[chosen[system]]}: ${nameFor(system, how[FRAMEWORKS[chosen[system]]])}`), '');
    }
    if (own) {
      const owes = fs.readFileSync(REFERENCE, 'utf8').split('## What an own part owes')[1].match(/^\d+\. [\s\S]*?(?=\n\d+\. |\n*$(?![\s\S]))/gm).map((item) => item.replace(/\s+/g, ' '));
      lines.push('## Own parts', '', 'Neither system has these. Your team builds them, and with them everything a system part does by itself:', '', ...owes, '', ...ours, '');
    }
    if (loose.length) lines.push('## Still without a name', '', 'These can be pressed or typed into, and nobody has said yet which part they are:', '', ...loose.map((text) => `- ${text}`), '');
    const out = path.resolve(values.out ?? path.join(folder, '..', 'parts.md'));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, lines.join('\n'));
    console.log(`→ ${path.relative(process.cwd(), out)}: ${used.length} parts of the system${own ? `, ${own} own` : ''}${loose.length ? `, ${loose.length} without a name` : ''}`);
    // What only the designer can mend is said here, and not in the file for the builders.
    if (loose.length) console.log(`! Without a name: ${loose.slice(0, 6).join(', ')}${loose.length > 6 ? ' …' : ''}. Give it a class of the shell, or mark it with data-own="what it is".`);
    if (mute.length) console.log(`! No name for the screen reader: ${list(mute)}. A legend, an aria-label or aria-labelledby gives it one.`);
    const closed = [...new Set(places.filter(({ parts }) => parts.some(({ note }) => note === null)).map(({ screen, state }) => `${screen.name}?state=${state}`))];
    if (closed.length) console.log(`! No way out of the page over the page: ${closed.join(', ')}. It needs Cancel or a cross at the start of its bar.`);
    if (unnamed.length) console.log(`! Icons without a name: ${list(unnamed)}. Name them in the first JSON block, SF Symbol first, then Material Symbol: "icons": { "${unnamed[0]}": ["…", "…"] }. A drawing of your own goes along as an SVG file.`);
    return 0;
  } finally {
    await browser.close();
  }
}
