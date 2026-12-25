/**
 * The signs that a screen for iPhone or Android does something another way than the system (used by `check`). Runs inside
 * the page, on one screen in one state. A product may have its reasons, so all of it is to decide.
 * Parts inside data-own are left alone: there the product has decided already. So is what only stands in for a page of the
 * system or of another company (data-only-model): nobody builds it.
 */
export function nativeSigns() {
  const { platform } = document.documentElement.dataset;
  const ios = platform === 'ios';
  const screen = document.querySelector('[data-screen]:not([hidden])');
  const dialog = [...screen?.querySelectorAll('dialog[open]') ?? []].at(-1);
  if (!screen || !platform || (dialog ?? screen).closest('[data-only-model]')) return [];
  const visible = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && el.getBoundingClientRect().width > 0;
  const seen = (el) => !el.closest('[data-own], [data-only-model]') && visible(el);
  const all = (selector, root = dialog ?? screen) => [...root.querySelectorAll(selector)].filter(seen);
  const words = (el) => (el.innerText?.trim() || el.getAttribute('aria-label') || el.localName).replace(/\s+/g, ' ').trim().slice(0, 40);
  const found = [];
  const say = (what, detail) => found.push({ what, detail });
  const dense = (color) => color !== 'transparent' && Number(color.match(/^rgba\(.*,\s*([\d.]+)\)$|\/\s*([\d.]+)\)$/)?.slice(1).find(Boolean) ?? 1) > 0.5;

  const { parse, screens } = window.prototype;
  /** Screen and state of an address, the first state if it names none. */
  const placeOf = (route) => { const { screen: name, state } = parse(route); return `${name} ${state ?? screens.find((one) => one.name === name)?.states[0]}`; };
  const here = placeOf(location.hash);

  const tabBar = dialog ? undefined : all('.tabs')[0];
  const tabs = tabBar ? all('a,button', tabBar) : [];
  if (tabBar && innerWidth < 700) {
    if (tabs.length > 5) say(`${tabs.length} tabs`, ios ? 'iPhone shows five; the fifth turns into "More" and hides the rest' : 'Material takes three to five');
    if (tabs.length < (ios ? 2 : 3)) say(`${tabs.length} tabs`, ios ? 'one page needs no tab bar' : 'for two pages Material takes tabs at the top of the page');
    for (const tab of tabs) if (!(ios && tab.matches('.alone')) && !tab.innerText.trim()) say(`tab "${words(tab)}"`, 'a picture without its word');
    if (all('.bar').length) say('two bars at the bottom', 'the tab bar belongs to the whole app, a button of this one page goes into the page or into the top bar');
  }
  // A page that was pushed keeps the tab bar on iPhone and has its Back. Only the pages that a tab opens have none.
  const opens = tabs.map((tab) => tab.getAttribute('href') ?? tab.dataset.go).filter((goal) => goal?.startsWith('#/')).map(placeOf);
  if (opens.includes(here) && all('.top [data-icon="back"], .top [data-icon="arrow-left"]').length) say('Back on a main page', 'a page that stands in the tab bar has nothing to go back to');

  const filled = all('.button:not(.second, .quiet, .danger), .icon-button.main');
  if (filled.length > 2) say(`${filled.length} filled buttons at once`, 'one main action, two at most: the others are .second or .quiet');
  for (const part of all('.segments')) { const count = part.querySelectorAll('label,button,a').length; if (count > 5) say(`${count} parts in one control`, 'up to five can be read and hit: more of them are a menu or chips'); }
  // A page that explains a permission before the system asks for it: the two systems want opposite things from it.
  if (/permission/i.test(here)) {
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
    if (![...dialog.querySelectorAll('a,button,[role=button]')].some(visible)) say('a sheet without a button', 'pulling it down is a gesture that not everybody knows or can make');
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
