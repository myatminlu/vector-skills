/**
 * Runs the prototype. There is no design in this file: change index.html, base.css and the tokens, and leave it alone.
 *
 *   A screen          <section data-screen="cart" data-title="Cart" data-states="ready, loading, empty, error">…</section>
 *                     and data-device="desktop" (tablet, phone) where one part of the product stands on another device
 *   Part of a state   data-when="loading" or data-when="empty error"; without it the element is always there
 *   A dialog          <dialog data-when="remove">: opens as a real one in that state, Escape and the backdrop close it
 *                     and lead to data-back="#/cart", or to the first state of its screen
 *   Going somewhere   <a href="#/cart">, data-go="#/cart?state=empty" on a button or a form, data-go="back".
 *                     On a form it waits until every required field is right.
 *   Going by itself   data-after="1200 #/cart" on anything inside the state that is showing
 *   One system only   data-only="ios" or data-only="android web"; the systems stand in "platforms" of the first JSON block.
 *                     <html data-framework="expo"> draws what that framework builds differently: the title bar of Android
 *   Not yours         <dialog data-only-model> stands for a page that the phone or somebody else draws (payment sheet, bank),
 *                     on a <section> for a start page that is only for trying out: nobody builds it
 *   Shared parts      <template data-part="tabs">…</template> once, <nav data-use="tabs"></nav> where it belongs;
 *                     the link to the open screen gets aria-current (name another one with data-current="cart")
 *   A slider          <input type="range">: how far it stands is kept in --at (0 to 1), for the styles
 *   A counter         <div class="stepper" data-min="1" data-max="10">, written out in base.css: it counts by itself, stops at
 *                     its ends, and tells your own script with a "change" event; the number is the value of its <output>
 *   Icons             <i data-icon="search"></i>, names in icons.js; "back", "more", "share" and "close" are drawn the way
 *                     each system does it
 *   Menus, choices    <dialog class="menu"> and <dialog class="actions"> open at the button whose data-go leads to them
 *   Words             <span data-t="cart.title">Cart</span>, data-t-placeholder, data-t-aria-label;
 *                     the other languages are in <script type="application/json" id="strings">. Words that only your own
 *                     script writes stand there in every language, the first one too: { "en": { "left": "{n} left" }, … }
 *
 * The first JSON block of index.html: "device", "flows", "start", "platforms", "widths", "guide", "decided" (points of the
 * check that are right as they are, with the reason) and "icons" (icons of your own with the names a phone has for them, SF
 * Symbol and Material Symbol: "icons": {"ferry": ["ferry", "directions_boat"]}). A step of a flow is
 * ["cart?state=empty", "taps Continue", how]. `check` walks every flow and finds the control that leads on, and so does the
 * guide. Only where your own script leads on, `how` names it:
 *   { "press": "Pay" }                       the words on it, or a CSS selector: "#seat-4a"; a list for several in a row
 *   { "type": { "Phone": "09 123 456" } }    what goes into which field, by its label, id or name; true for a checkbox or a
 *                                            radio button, by its id: { "type": { "by-card": true } }
 *   { "outside": true }                      nobody presses anything: the courier arrives, the bank answers
 *   { "sees": "Su Su" }                      what must stand on the next screen; a list for several
 * Beside the name of a flow: "budget": {"presses": 6, "seconds": 25} says what it may cost, "device": "tablet" where it is
 * done if not on the devices of its screens, "walk": false that it only shows states side by side.
 *
 * Your own script, for what must really work (a sum, a filter, a map). It stands before this file, waits for the screen,
 * and dresses what it adds. It must not count on being asked once only: every state and every language calls it again.
 *
 *   document.addEventListener('screen', ({ detail: { screen, state, lang, theme, platform } }) => {
 *     if (screen !== 'cart') return;
 *     const list = document.querySelector('[data-screen=cart] .list');
 *     list.innerHTML = goods.map((item) => `<li>${item.name[lang]} <i data-icon="x"></i></li>`).join('');
 *     window.prototype.dress(list);          // icons, shared parts and data-after in what was just added
 *   });
 *   window.prototype.t('left', { n: 3 })     // "3 left", in the language that is showing
 *   window.prototype.go('#/cart?state=done') // leads on; with { replace: true } the back button does not come back here
 *   window.prototype.number('၁,၅၀၀ ကျပ်')    // 1500: an amount in the digits of any script, with spaces, separators and the
 *                                            // name of the money; null for what is not clearly one amount, never 0
 *   window.prototype.tel('+၉၅ ၉ ၁၂၃ ၄၅၆')    // '+959123456': the same for a telephone number, as text
 *
 * What somebody has typed stays: a field that your script draws again on the same screen, with the same id or name, gets its
 * value back after a change of state, language or theme and after Back. Drawn with another value, it keeps that one.
 *
 * Opened in a browser it shows the board: every flow as a row of live screens, then every state. A click opens one. On a
 * phone it starts with the first screen. index.html?raw#/cart?state=empty&theme=dark&lang=my shows that screen alone.
 * "start": "home" in the first JSON block opens the product itself; ?board shows the board all the same. In a wide window an
 * app stands there as one phone for each system, and from 1000 px on a guide stands beside it: the flows to try, the states of
 * the open screen as "What if", dark, large text and the languages (guide.js, which has nothing to fill in). "guide": false in
 * the first JSON block leaves it out, ?guide asks for it in every window.
 */
(() => {
  const source = `<!doctype html>${document.documentElement.outerHTML}`;
  const json = (id) => { const text = document.getElementById(id)?.textContent.trim(); return text ? JSON.parse(text) : {}; };
  const own = json('prototype');
  const PHONES = { web: [390, 844], ios: [402, 874], android: [412, 915] };
  const config = { device: 'phone', flows: [], platforms: ['web'], ...own };
  const sizeOf = (device, platform = config.platforms[0]) => (device === 'phone' && !own.widths?.phone && PHONES[platform]) || config.widths[device];
  config.widths = { phone: PHONES.web, tablet: [820, 1180], desktop: [1280, 800], ...own.widths };
  const strings = json('strings');
  const firstLanguage = document.documentElement.lang || 'en';
  const languages = [firstLanguage, ...Object.keys(strings).filter((code) => code !== firstLanguage)];
  const screens = [...document.querySelectorAll('[data-screen]')].map((el) => ({
    name: el.dataset.screen, title: el.dataset.title ?? el.dataset.screen, el, states: (el.dataset.states ?? 'ready').split(/[\s,]+/).filter(Boolean), device: el.dataset.device ?? config.device,
  }));
  for (const screen of screens) if (!config.widths[screen.device]) { console.error(`Screen "${screen.name}" stands on a "${screen.device}", which is not in "widths"`); screen.device = 'phone'; }
  const byName = (name) => screens.find((screen) => screen.name === name);

  /** "#/cart?state=empty&theme=dark" or "cart?state=empty" → { screen, state, … } */
  const parse = (route) => {
    const [, name, query] = String(route).match(/^#?\/?([^?]*)\??(.*)$/);
    return { ...Object.fromEntries(new URLSearchParams(query)), screen: name };
  };
  const format = ({ screen, state, platform, theme, lang, still }) => {
    const query = new URLSearchParams(Object.entries({ state: state === byName(screen)?.states[0] ? undefined : state, platform, theme, lang, still }).filter(([, value]) => value));
    return `#/${screen}${query.size ? `?${query}` : ''}`;
  };

  let holder = null;
  try { holder = window.frameElement; } catch { /* another site's frame */ }
  const inBoard = holder?.dataset.route !== undefined;
  const asked = new URLSearchParams(location.search);
  const begin = config.start ?? [config.flows[0]?.steps[0]].flat()[0] ?? screens[0]?.name;
  // For the people who will use it: no board. In a wide window an app stands there as one phone for each system, with a guide.
  const asProduct = (!!config.start || asked.has('guide')) && !asked.has('board');
  const handheld = innerWidth < 700 || (innerHeight < 500 && matchMedia('(pointer: coarse)').matches); // upright or sideways
  const guided = config.guide !== false && (asked.has('guide') || (innerWidth >= 1000 && !handheld));
  const phones = !handheld && config.platforms.some((name) => name !== 'web');
  // Somebody who opens it on a phone gets the look of that phone.
  if (asProduct && handheld) { const theirs = /Android/.test(navigator.userAgent) ? 'android' : /iPhone|iPad/.test(navigator.userAgent) ? 'ios' : 'web'; if (config.platforms.includes(theirs)) config.platforms = [theirs, ...config.platforms.filter((name) => name !== theirs)]; }
  if (inBoard || asked.has('raw')) screenMode(); else if (!asProduct) boardMode(); else if (guided || phones) withGuide(); else screenMode();

  /** guide.js draws the phones and what stands beside them. In a bundled file it is there already; in the folder it is loaded now. */
  function withGuide() {
    const draw = () => { document.body.hidden = false; window.prototypeGuide({ source, config, strings, languages, screens, parse, format, sizeOf, begin, handheld, opened: guided }); };
    if (window.prototypeGuide) { draw(); return; }
    document.body.hidden = true;
    const failed = () => { console.error('guide.js is missing beside index.html: copy it from the skill, like shell.js'); document.body.hidden = false; screenMode(); };
    document.head.append(Object.assign(document.createElement('script'), { src: 'guide.js', onload: draw, onerror: failed }));
  }

  // ---------------------------------------------------------------------------------------------- what people type

  /** The digits of every script as 0 to 9, wide letters as normal ones, every space as one, and nothing that cannot be seen. */
  function plain(text) {
    // The ten digits of a script stand in a row: the way back to the first one is the number.
    const digit = (sign) => { let zero = sign.codePointAt(0); while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero -= 1; return (sign.codePointAt(0) - zero) % 10; };
    return String(text ?? '').normalize('NFKC').replace(/\p{Cf}/gu, '')
      .replace(/(?<=[\u1040-\u1049][\u101d ,.-]*)\u101d|\u101d(?=[\u1040-\u1049])/g, '0') // the letter ဝ looks like the zero ၀ and gets typed for it
      .replace(/\p{Nd}/gu, digit).replace(/\s+/g, ' ').trim();
  }

  /** The words for money in English and in the languages of the prototype: "mmk", "kyat", "dollar". */
  function moneyWords() {
    const names = ['en', ...languages].map((lang) => new Intl.DisplayNames([lang], { type: 'currency' }));
    moneyWords.all ??= new Set(['ks', 'rs', 'ကျပ်', ...Intl.supportedValuesOf('currency').flatMap((code) => [code, ...names.flatMap((name) => name.of(code).split(' '))])].map((word) => word.toLowerCase()));
    return moneyWords.all;
  }

  /** An amount somebody has typed. "5 lakh" and "12 34" are null: to ask again is better than a wrong amount. */
  function number(text) {
    const [, before, amount, after] = plain(text).replace(/[٬،၊]/g, ',').replace(/٫/g, '.').replace(/^(?=[.,]\d)/, '0').match(/^(\D*)(\d(?:.*\d)?)(\D*)$/) ?? [];
    if (amount === undefined) return null;
    // What stands around it must be money: "Ks", "$", "US$", "MMK", "1500/-".
    const words = `${before.replace(/^[-−+]/, '')} ${after.replace(/^\s*[.,/]?\s*[-–—]/, '')}`.replace(/[a-z]{0,3}\p{Sc}/giu, ' ').toLowerCase().split(/[\s.]+/).filter(Boolean);
    if (words.length && !words.every((word) => moneyWords().has(word) || moneyWords().has(word.replace(/s$/, '')))) return null;
    // One or two digits after the last point or comma are the small money, three are thousands. 1,50,000 is written that way too.
    const [, whole, sign, part = 0] = amount.match(/^(0)([.,])(\d+)$/) ?? amount.match(/^(.+?)(?:([.,])(\d{1,2}))?$/);
    if (whole.includes(sign) || !/^(\d+|[1-9]\d{0,2}([ ,.'’])(\d{2,3}\2)*\d{3})$/.test(whole)) return null;
    return Number(`${/^[-−]/.test(before) ? '-' : ''}${whole.replace(/\D/g, '')}.${part}`);
  }

  /** A telephone number somebody has typed: "(09) 123-456" is "09123456". It has 3 to 15 digits, and a + only in front. */
  function tel(text) {
    const digits = plain(text).replace(/^(\+.*)\(0\)/, '$1').replace(/[\s().\/−\p{Pd}]/gu, '');
    return /^\+?\d{3,15}$/.test(digits) ? digits : null;
  }

  // ---------------------------------------------------------------------------------------------- one screen

  function screenMode() {
    const view = { screen: undefined, state: undefined, theme: undefined, lang: firstLanguage, platform: config.platforms[0] };
    const past = []; // the places the back button leads to
    let pressed = null;
    let swapped = false;
    const place = ({ screen, state }) => format({ screen, state });
    let system = config.platforms[0]; // what was asked for; a screen on a desk is a website all the same
    const missing = new Set();
    const waiting = new Map(); // what goes on by itself here, under the words of its data-after

    // Several frames show the same and move together. Only the one in use may take the focus, or the next letter somebody
    // types lands in another one. A dialog takes it by itself when it opens, and gives it back when it closes.
    if (inBoard) {
      const { focus } = HTMLElement.prototype;
      HTMLElement.prototype.focus = function (options) { if (document.hasFocus()) focus.call(this, options); };
      const calm = (name, reached) => {
        const asEver = HTMLDialogElement.prototype[name];
        HTMLDialogElement.prototype[name] = function (...args) {
          const area = reached(this);
          const still = !document.hasFocus() && !area.inert;
          if (still) area.inert = true;
          asEver.apply(this, args);
          if (still) area.inert = false;
        };
      };
      for (const name of ['show', 'showModal']) calm(name, (dialog) => dialog);
      calm('close', () => document.documentElement);
    }

    /**
     * Burmese writes no spaces between words. They stand between phrases, and a browser may end a line inside a word, even
     * before the letter that closes a syllable. The word joiner before that letter prevents it (it is not copied along). In
     * texts of up to two or three lines every phrase stays whole here. Tags of their own, so that no rule for spans hits them.
     */
    const keepSyllables = (words) => words.replace(/(?<=[\u1000-\u109f])(?=[\u1000-\u1021]\u1037?[\u103a\u1039])/g, '\u2060');
    document.addEventListener('copy', (event) => {
      const words = String(getSelection());
      if (!words.includes('\u2060') || !event.clipboardData) return;
      event.clipboardData.setData('text/plain', words.replaceAll('\u2060', ''));
      event.preventDefault();
    });
    const joined = (before, after) => (/[\d\u1040-\u1049]$/.test(before) && /^[\d\u1000-\u102a\u1040-\u1049]/.test(after)) // a number with its unit
      || (/[A-Za-z]$/.test(before) && /^(ကို|က|မှာ|နဲ့|ရဲ့|ထဲ|သို့)/.test(after)); // a Latin word with its particle
    const make = (name, ...content) => { const el = document.createElement(name); el.append(...content); return el; };
    const keepPhrases = (root) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const texts = [];
      while (walker.nextNode()) if (/[\u1000-\u109f]/.test(walker.currentNode.data)) texts.push(walker.currentNode);
      for (const text of texts) {
        if (text.parentElement.closest('whole-phrase,option,textarea,svg,script,style,title,template')) continue;
        const short = text.length < 130 && /[\u1000-\u109f]\S* +\S/.test(text.data);
        if (!text.data.includes('\u2060')) text.data = keepSyllables(text.data);
        if (!short) continue;
        const parts = text.data.split(/( +)/); // word, gap, word, gap, word
        for (let i = 2; i < parts.length;) if (joined(parts[i - 2], parts[i])) parts.splice(i - 2, 3, parts.slice(i - 2, i + 1).join('')); else i += 2;
        const whole = make('whole-text', ...parts.map((part) => (/^ *$/.test(part) ? part : make('whole-phrase', part))));
        // Underlines and strikes do not reach into an inline block. The style sheet takes over those of the parent, this those from further up.
        let line = 'none';
        for (let el = text.parentElement.parentElement; line === 'none' && el && el !== document.body; el = el.parentElement) line = getComputedStyle(el).textDecorationLine;
        if (line !== 'none' && getComputedStyle(text.parentElement).textDecorationLine === 'none') whole.style.textDecorationLine = line;
        text.replaceWith(whole);
      }
    };
    const drawIcons = (root) => {
      const theirs = { ios: window.ICONS_IOS, android: window.ICONS_ANDROID }[view.platform];
      for (const el of root.querySelectorAll('[data-icon]')) {
        const name = el.dataset.icon;
        const [line, fill] = theirs?.[name] ?? [];
        el.setAttribute('aria-hidden', 'true');
        if (line) { el.innerHTML = `<svg viewBox="${theirs.view}" fill="currentColor">${fill ? `<path class="line" d="${line}"/><path class="fill" d="${fill}"/>` : `<path d="${line}"/>`}</svg>`; continue; }
        if (!window.ICONS?.[name]) console.error(`No icon "${name}" in icons.js`);
        el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${window.ICONS?.[name] ?? ''}</svg>`;
      }
    };
    const standAt = (el) => el.style.setProperty('--at', (el.value - (el.min || 0)) / ((el.max || 100) - (el.min || 0)));
    /** Counts on by this much. At an end the button stays where it is and keeps the focus. */
    const count = (el, by = 0) => {
      const shown = el.querySelector('output');
      const [less, more] = el.querySelectorAll('button');
      if (!shown || !more || !/^\s*-?\d+\s*$/.test(shown.value)) return; // drawn in another way: that is up to its own script
      const now = Number(shown.value) + by;
      if (by) shown.value = now;
      less.ariaDisabled = String(now <= (el.dataset.min ?? 0));
      more.ariaDisabled = String(now >= (el.dataset.max ?? 99));
      if (by) el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    /**
     * How far up reaches what stays at the lower edge of a screen: the tabs in --foot, the bar in --bar. By these the styles
     * place what stands above them, such as a toast, however high large text or a second button makes them.
     */
    const edge = new ResizeObserver((entries) => {
      for (const screen of new Set(entries.map(({ target }) => target.closest('[data-screen]')).filter(Boolean))) {
        const of = (name) => [...screen.querySelectorAll(name)].filter((el) => el.offsetHeight && !el.closest('dialog'));
        const tabs = of('.tabs').map((el) => el.getBoundingClientRect()).find(({ width, bottom }) => width > innerWidth / 2 && Math.round(bottom) >= innerHeight); // not those at the side
        if (tabs) screen.style.setProperty('--foot', `${innerHeight - tabs.top}px`); else screen.style.removeProperty('--foot');
        screen.style.setProperty('--bar', `${Math.max(0, ...of('.bar').map((el) => el.offsetHeight + (Number.parseFloat(getComputedStyle(el).bottom) || 0)))}px`);
      }
    });
    const dress = (root) => {
      for (const el of root.querySelectorAll('[data-use]')) {
        const part = document.querySelector(`template[data-part="${el.dataset.use}"]`);
        if (part && !el.childElementCount) el.append(part.content.cloneNode(true));
      }
      drawIcons(root);
      // Otherwise it would be the button that the Enter key presses in this form.
      for (const button of root.querySelectorAll('form :is(button[data-go], .stepper button):not([type])')) button.type = 'button';
      root.querySelectorAll('.stepper').forEach((el) => count(el));
      root.querySelectorAll('.bar, .tabs').forEach((el) => edge.observe(el));
      askOurselves();
      keepPhrases(root);
    };
    /** The browser would answer a form that is not complete in its own language and its own looks. */
    const askOurselves = () => { for (const form of document.forms) form.noValidate = true; };
    dress(document);

    const translate = () => {
      document.documentElement.lang = view.lang;
      document.documentElement.dir = /^(ar|fa|he|ur|ps)/.test(view.lang) ? 'rtl' : 'ltr';
      for (const el of document.querySelectorAll('*')) {
        for (const { name, value: key } of [...el.attributes]) {
          if (!/^data-t(-|$)/.test(name)) continue;
          const place = name === 'data-t' ? null : name.slice(7);
          // Words would take the place of everything in the element, also of a link or an icon: it stays as it is, and `check` says so.
          const inner = !place && [...el.children].find((child) => !/^(whole-text|w?br)$/.test(child.localName));
          if (inner) { missing.add(`${view.lang}: ${key} (<${inner.localName}> stands in it, so put data-t on a <span> around the words alone)`); continue; }
          el.firstWords ??= {};
          el.firstWords[name] ??= place ? el.getAttribute(place) : el.textContent;
          const words = view.lang === firstLanguage ? el.firstWords[name] : strings[view.lang]?.[key];
          if (words === undefined) missing.add(`${view.lang}: ${key}`);
          if (place) el.setAttribute(place, words ?? el.firstWords[name]); else el.textContent = words ?? el.firstWords[name];
        }
      }
      keepPhrases(document.body);
    };

    const listed = (words) => words.split(/[\s,]+/);
    /** Does this element belong to the screen, state and system that are showing? */
    const belongs = (el) => el.closest('[data-screen]')?.dataset.screen === view.screen
      && (!el.dataset.when || listed(el.dataset.when).includes(view.state)) && (!el.dataset.only || listed(el.dataset.only).includes(view.platform));

    /** Every data-after that can be seen now, under its words: "1200 #/cart". */
    const going = () => new Set([...byName(view.screen)?.el.querySelectorAll('[data-after]') ?? []].filter((el) => !el.closest('[hidden],dialog:not([open])')).map((el) => el.dataset.after.trim()));
    /** Starts what goes on by itself. Nothing starts twice: a list that is drawn again every second must not wait for ever. */
    const goOnLater = () => {
      for (const words of going()) {
        if (waiting.has(words)) continue;
        const [wait, target] = words.split(/\s+/);
        // In a picture, and with ?hold, it is only noted down: whoever walks through the screens says when.
        const timer = view.still || asked.has('hold') ? 0 : setTimeout(() => { if (going().has(words)) go(target, { replace: true }); }, Number(wait));
        waiting.set(words, { wait: Number(wait), target, timer });
      }
    };

    /** What stands in the fields of a screen, under their id, or under their name and a number, as several may have the same. */
    const fields = (root) => {
      const list = [...root.querySelectorAll('input:not([type=file]),select,textarea')].filter(({ id, name }) => id || name);
      const choice = ({ type }) => type === 'checkbox' || type === 'radio';
      return new Map(list.map((field, i) => [field.id || `${field.name} ${list.slice(0, i).filter(({ name }) => name === field.name).length}`, {
        field,
        value: choice(field) ? field.checked : field.value,
        drawn: choice(field) ? field.defaultChecked : field.defaultValue ?? [...field.options].find((option) => option.defaultSelected)?.value,
        set(value) { if (choice(field)) field.checked = value; else field.value = value; if (field.type === 'range') standAt(field); },
      }]));
    };
    const typed = new Map(); // the fields of each screen, as they were when somebody left it
    /** A field that a script has drawn again, just as it was, gets back what somebody had typed into it. */
    const giveBack = () => {
      for (const [key, { field, drawn, set }] of fields(byName(view.screen).el)) {
        const before = typed.get(view.screen)?.get(key);
        if (before && before.field !== field && before.drawn === drawn) set(before.value);
      }
    };

    /** In a picture the system's own bars are drawn; on a real phone they are there. */
    const drawBars = () => {
      const { dataset } = document.documentElement;
      if ((inBoard || view.still || asked.has('hold')) && view.platform !== 'web' && innerWidth < 600) dataset.frame = ''; else delete dataset.frame;
    };
    addEventListener('resize', drawBars);

    const show = (route, { focus = true, back = false, replaced = false } = {}) => {
      if (view.screen) typed.set(view.screen, fields(byName(view.screen).el));
      const wanted = parse(route);
      const screen = byName(wanted.screen) ?? byName(parse(begin).screen) ?? screens[0];
      if (!screen) return;
      if (wanted.screen && !byName(wanted.screen)) console.error(`No screen "${wanted.screen}"`);
      const state = wanted.state ?? screen.states[0];
      if (!screen.states.includes(state)) console.error(`Screen "${screen.name}" has no state "${state}" in data-states`);
      const stays = view.screen === screen.name && !wanted.still;
      const languageChanged = wanted.lang && wanted.lang !== view.lang;
      system = wanted.platform ?? system;
      const platform = screen.device === 'desktop' ? 'web' : system;
      const systemChanged = platform !== view.platform;
      Object.assign(view, { ...wanted, screen: screen.name, state, theme: wanted.theme ?? view.theme, lang: wanted.lang ?? view.lang, platform, still: wanted.still ?? view.still });
      const { dataset } = document.documentElement;
      if (view.theme) dataset.theme = view.theme; else delete dataset.theme;
      if (view.platform !== 'web') dataset.platform = view.platform; else delete dataset.platform;
      drawBars();
      if (systemChanged) drawIcons(document);
      if (languageChanged || dataset.ready === undefined) translate();
      for (const { timer } of waiting.values()) clearTimeout(timer);
      waiting.clear();
      for (const { el, name } of screens) el.hidden = name !== screen.name;
      for (const dialog of document.querySelectorAll('dialog[data-when][open]')) if (!belongs(dialog)) dialog.close();
      for (const el of screen.el.querySelectorAll('[data-when],[data-only]')) {
        if (!el.matches('dialog[data-when]')) el.hidden = !belongs(el);
        else if (belongs(el) && !el.open) el.showModal();
      }
      const over = screen.el.querySelector('dialog[open]');
      view.over = !!over;
      if (over?.matches('.menu,.actions')) {
        const leadsHere = (el) => { const to = parse(el.dataset.go ?? el.getAttribute('href')); return to.screen === screen.name && to.state === state && !over.contains(el) && el.checkVisibility(); };
        document.querySelectorAll('[style*="anchor-name"]').forEach((el) => { el.style.anchorName = ''; });
        const opener = [pressed, ...screen.el.querySelectorAll('[data-go],a[href^="#/"]')].find((el) => el?.isConnected && leadsHere(el));
        if (opener) opener.style.anchorName = '--opener';
      }
      for (const link of screen.el.querySelectorAll('[data-use] a[href^="#/"]')) {
        const current = link.closest('[data-use]').dataset.current ?? screen.name;
        if (parse(link.getAttribute('href')).screen === current) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
      }
      document.title = screen.title;
      if (view.still) document.activeElement?.blur(); // no focus ring in a picture
      if (focus && !stays) scrollTo(0, 0);
      dataset.ready = '';
      screen.el.querySelectorAll('input[type="range"]').forEach(standAt);
      for (const bar of screen.el.querySelectorAll('.top.large')) bar.dataset.title = bar.querySelector('h1')?.textContent.trim() ?? ''; // the small title that comes when the large one has scrolled away
      document.dispatchEvent(new CustomEvent('screen', { detail: { ...view } }));
      if (stays || back) giveBack();
      goOnLater(); // after the event, so that what the prototype's own script has just drawn goes on as well
      askOurselves();
      keepPhrases(screen.el);
      // Only now, because what the prototype's own script draws again has lost the focus. Whoever closes a dialog or
      // changes something is back at the control they used, if it is still there.
      const held = document.activeElement;
      if (focus && !view.still && !((over || stays) && held !== document.body && (over ?? screen.el).contains(held) && held.checkVisibility())) {
        const next = over ? over.querySelector('[autofocus],a[href],button,input,select,textarea') ?? over : [...screen.el.querySelectorAll('h1')].find((el) => el.checkVisibility()) ?? screen.el;
        if (!next.matches('a,button,input,select,textarea')) next.tabIndex = -1;
        next.focus({ preventScroll: !over });
      }
      if (inBoard) window.parent.dispatchEvent(new CustomEvent('prototype-moved', { detail: { ...view, frame: holder, replaced } }));
    };

    function go(target, { replace = false } = {}) {
      if (target === 'back') {
        if (inBoard) show(past.pop() ?? begin, { back: true }); else history.back();
        return;
      }
      // A dialog is not a place: whoever leaves it does not come back into it with the back button.
      const over = replace || view.over;
      const known = byName(parse(target).screen);
      const returning = view.over && known && past.at(-1) === place({ state: known.states[0], ...parse(target) });
      if (inBoard) {
        const back = returning || (replace && past.at(-1) === place(parse(target))); // the guide passes on the back button of the browser
        if (back) past.pop(); else if (!over) past.push(place(view));
        show(target, { back, replaced: over });
      } else if (returning) history.back();
      else if (location.hash === target) show(target);
      else if (over) { swapped = true; location.replace(target); } else location.hash = target;
    }

    document.addEventListener('click', (event) => {
      const link = event.target.closest('a[href^="#/"], [data-go]:not(form)');
      if (!link || link.matches('[aria-disabled=true]')) return;
      event.preventDefault();
      pressed = link;
      go(link.dataset.go ?? link.getAttribute('href'));
    });
    document.addEventListener('click', (event) => {
      const pressed = event.target.closest('.stepper button');
      const whole = pressed?.closest('.stepper');
      if (whole && pressed.ariaDisabled !== 'true' && !event.defaultPrevented) count(whole, pressed === whole.querySelector('button') ? -1 : 1);
    });
    // A field complains when it is left, not while someone is still typing, and stops as soon as it is right.
    const judge = (field) => field.willValidate && field.setAttribute('aria-invalid', String(!field.validity.valid));
    document.addEventListener('focusout', (event) => { if (event.target.matches?.('input,select,textarea') && event.target.value) judge(event.target); });
    document.addEventListener('input', (event) => { if (event.target.getAttribute('aria-invalid') === 'true') judge(event.target); });
    document.addEventListener('input', (event) => { if (event.target.type === 'range') standAt(event.target); });
    document.addEventListener('submit', (event) => {
      const over = event.target.method === 'dialog' && event.target.closest('dialog');
      if (over && document.hasFocus()) return; // the browser closes it
      event.preventDefault();
      if (over) { over.close(event.submitter?.value); return; }
      const wrong = [...event.target.elements].filter((field) => { judge(field); return field.willValidate && !field.validity.valid; });
      if (wrong.length) wrong[0].focus();
      else if (event.target.dataset.go) go(event.target.dataset.go);
    });
    for (const dialog of document.querySelectorAll('dialog[data-when]')) {
      // This also comes, a moment later, when the prototype has closed the dialog itself on the way to another state.
      dialog.addEventListener('close', () => { if (belongs(dialog) && !dialog.open) go(dialog.dataset.back ?? format({ screen: view.screen })); });
      dialog.addEventListener('click', (event) => {
        const box = dialog.getBoundingClientRect();
        if (event.target === dialog && event.detail && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) dialog.close();
      });
    }

    window.prototype = {
      go, format, parse, sizeOf, missing, view, config, strings, languages, number, tel,
      /** Words for your own script, in the language that is showing: t('left', { n: 3 }) puts 3 in the place of {n}. */
      t(key, values = {}) {
        const words = strings[view.lang]?.[key];
        if (words === undefined) missing.add(`${view.lang}: ${key}`);
        return (words ?? strings[firstLanguage]?.[key] ?? key).replace(/\{(\w+)\}/g, (all, name) => values[name] ?? all);
      },
      dress(root) { dress(root); if (view.screen) goOnLater(); },
      /** What goes on by itself from here, the next one first. */
      waiting: () => { const now = going(); return [...waiting].filter(([words]) => now.has(words)).map(([, { wait, target }]) => ({ wait, target })).sort((a, b) => a.wait - b.wait); },
      screens: screens.map(({ name, title, states, device }) => ({ name, title, states, device })), begin,
    };
    if (inBoard) show(holder.dataset.route, { focus: false });
    else {
      addEventListener('hashchange', () => {
        const before = place(view);
        show(location.hash, { back: past.at(-1) === place(parse(location.hash || begin)) });
        if (past.at(-1) === place(view)) past.pop(); else if (!swapped) past.push(before);
        swapped = false;
      });
      show(location.hash || begin, { focus: false });
    }
  }

  // ---------------------------------------------------------------------------------------------- the board

  function boardMode() {
    // Each screen on its own device, until somebody chooses one for all.
    const mixed = screens.some(({ device }) => device !== config.device);
    const look = { device: mixed ? 'own' : config.device, platform: config.platforms[0], theme: 'light', lang: firstLanguage };
    // ?board#/seats?platform=android&theme=dark: the address may ask for more than the screen.
    for (const [key, known] of [['platform', config.platforms], ['theme', ['light', 'dark']], ['lang', languages]]) { const wanted = parse(location.hash)[key]; if (known.includes(wanted)) look[key] = wanted; }
    // Someone who opens the file on a phone wants to use the product, not to study forty small pictures of it.
    const small = innerWidth < 600;
    if (small && !location.hash) { look.device = 'full'; history.replaceState(null, '', format({ state: byName(parse(begin).screen)?.states[0], ...parse(begin) })); }
    const host = document.createElement('div');
    document.body.replaceChildren(host);
    document.documentElement.style.cssText = document.body.style.cssText = 'margin:0;background:#1e2126';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      :host{all:initial;display:block;font:14px/1.6 system-ui,var(--font-body,sans-serif);color:#e8eaee;color-scheme:dark}
      *{box-sizing:border-box} [hidden]{display:none!important}
      button,a.open{font:inherit;color:inherit;background:none;border:1px solid transparent;border-radius:8px;min-height:36px;padding:0 12px;cursor:pointer;white-space:nowrap;text-decoration:none;display:inline-flex;align-items:center}
      button:hover,a.open:hover{background:#343942} button[aria-pressed=true]{background:#434a55;font-weight:600}
      :focus-visible{outline:3px solid #7cb7ff;outline-offset:1px}
      header{position:sticky;top:0;z-index:2;background:#15171b;display:flex;flex-wrap:wrap;gap:4px 18px;padding:8px 16px;align-items:center}
      header strong{margin-right:auto;font-size:15px} header div{display:flex;flex-wrap:wrap}
      main{padding:8px 24px 64px} h2{font-size:17px;margin:32px 0 4px} h2+p{margin:0 0 14px;color:#b3b9c4;max-width:70ch}
      ol{list-style:none;display:flex;gap:0;margin:0;padding:8px 0 14px;overflow-x:auto} .grid{flex-wrap:wrap;gap:18px 0;overflow:visible}
      li{display:flex;flex:none;align-items:flex-start} .step{width:92px;padding:0 10px;text-align:center;font-size:12px;line-height:1.35;color:#c9ced8;align-self:center} .step::after{content:"→";display:block;font-size:22px;line-height:1.2} .grid li{margin-right:22px}
      .shot{position:relative;display:block;padding:0;border:0;border-radius:12px;overflow:hidden;background:#fff;min-height:0}
      .shot iframe{border:0;transform-origin:0 0;pointer-events:none;display:block;background:#fff} figure{margin:0} figcaption{font-size:12.5px;margin-top:6px;color:#dfe2e8;max-width:300px} figcaption span{color:#a5adba}
      .stage{display:grid;justify-content:center;padding:18px 8px} .stage iframe{border:0;border-radius:14px;background:#fff;max-width:100%;box-shadow:0 12px 40px rgb(0 0 0/.4)}
      @media (max-width:700px){main{padding:0 14px 40px} .stage{padding:0} .stage iframe{border-radius:0} header{padding:4px 8px;gap:0 8px} header strong{display:none}}
      .small main:has(.stage){padding:0} .small:has(.stage) header{position:fixed;inset:auto 0 0;max-height:60dvh;overflow:auto} .small:has(.stage) header.shut{display:none}
      #open{display:none} .small:has(.stage) #open{display:block;position:fixed;z-index:3;inset-inline-end:8px;top:40%;min-height:44px;min-width:32px;padding:0 8px;background:#15171b;opacity:.72;border-radius:16px}
    </style><div class="${small ? 'small' : ''}"><header class="shut"></header><main></main><button id="open" aria-label="Show the controls of the prototype">⋮</button></div>`;
    const bar = root.querySelector('header');
    root.getElementById('open').onclick = () => bar.classList.toggle('shut');
    const main = root.querySelector('main');
    const el = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
    const size = (screen) => (look.device === 'full' ? [innerWidth, innerHeight - (small ? 0 : bar.offsetHeight)] : sizeOf(look.device === 'own' ? byName(screen)?.device ?? config.device : look.device, look.platform));

    const frame = (route, scale, still) => {
      const [width, height] = size(parse(route).screen);
      const node = el('iframe', { width, height, title: route, tabIndex: scale < 1 ? -1 : 0 });
      node.dataset.route = format({ ...parse(route), platform: config.platforms.length > 1 ? look.platform : undefined, theme: look.theme, lang: look.lang, still });
      node.style.transform = scale < 1 ? `scale(${scale})` : '';
      return node;
    };
    // Dozens of live screens at once are heavy, so each one starts when it comes near the window.
    const near = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      near.unobserve(entry.target);
      entry.target.querySelector('iframe').srcdoc = source;
    }), { rootMargin: '600px' });

    const shot = (route) => {
      const { screen, state } = parse(route);
      const [width, height] = size(screen);
      const scale = width > 700 ? 340 / width : 0.5;
      const known = byName(screen);
      const button = el('button', { className: 'shot', onclick: () => open(route) }, frame(route, scale, '1'));
      button.style.cssText = `width:${width * scale}px;height:${height * scale}px`;
      button.setAttribute('aria-label', `Open ${known?.title ?? screen}${state ? `, ${state}` : ''}`);
      near.observe(button);
      return el('figure', {}, button, el('figcaption', {}, known?.title ?? `No screen "${screen}"`, el('span', { textContent: ` ${state ?? known?.states[0] ?? ''}` })));
    };

    function board() {
      const rows = config.flows.map((flow, index) => [
        el('h2', { textContent: `${index + 1}. ${flow.name}` }), el('p', { textContent: flow.goal ?? '' }),
        el('ol', {}, ...flow.steps.flatMap((step, i) => {
          const [route, action] = [step].flat();
          return [el('li', {}, shot(route), ...(i < flow.steps.length - 1 ? [el('div', { className: 'step', textContent: action ?? '' })] : []))];
        })),
      ]);
      const states = screens.map((screen) => [el('h2', { textContent: screen.title }), el('ol', { className: 'grid' }, ...screen.states.map((state) => el('li', {}, shot(`${screen.name}?state=${state}`))))]);
      main.replaceChildren(...rows.flat(), ...(rows.length ? [el('h2', { textContent: 'Every screen in every state' }), el('p', {})] : []), ...states.flat());
    }

    let live = null;
    function stage(route) {
      live = frame(route, 1);
      live.srcdoc = source;
      main.replaceChildren(el('div', { className: 'stage' }, live));
      live.focus();
    }

    const choice = (name, options, action) => {
      const group = el('div', {}, ...options.map(([value, label]) => {
        const button = el('button', { textContent: label, onclick: () => action(value) });
        button.setAttribute('aria-pressed', String(value === (name === 'state' ? current.state : look[name])));
        return button;
      }));
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', name);
      return group;
    };
    let current = {};
    function toolbar() {
      const known = byName(current.screen);
      const change = (key) => (value) => { look[key] = value; render(); };
      bar.replaceChildren(
        el('strong', { textContent: known?.title ?? (document.title || 'Prototype') }),
        ...(known ? [el('button', { textContent: '▦ All screens', onclick: () => open('') }), choice('state', known.states.map((state) => [state, state]), (state) => open(format({ screen: known.name, state })))] : []),
        ...(config.platforms.length > 1 ? [choice('platform', config.platforms.map((name) => [name, { ios: 'iPhone', android: 'Android', web: 'Web' }[name] ?? name]), change('platform'))] : []),
        choice('device', [...(mixed ? [['own', 'its own']] : []), ...Object.keys(config.widths).map((name) => [name, name]), ...(known ? [['full', 'full']] : [])], change('device')),
        choice('theme', [['light', 'light'], ['dark', 'dark']], change('theme')),
        ...(languages.length > 1 ? [choice('lang', languages.map((code) => [code, code]), change('lang'))] : []),
      );
    }
    function render() {
      current = parse(location.hash);
      bar.classList.add('shut');
      if (!byName(current.screen)) { current = {}; if (look.device === 'full') look.device = mixed ? 'own' : config.device; }
      else { current.state ??= byName(current.screen).states[0]; if (small) look.device = 'full'; }
      toolbar();
      if (current.screen) stage(format(current)); else board();
    }
    function open(route) { location.hash = route ? format(parse(route)) : ''; }
    addEventListener('hashchange', render);
    // The open screen was clicked further: the address and the bar follow, the screen itself stays as it is.
    addEventListener('prototype-moved', (event) => {
      if (!live?.contentWindow || !current.screen) return;
      const { screen, state } = event.detail;
      if (event.detail.still || (screen === current.screen && state === current.state)) return;
      current = { screen, state };
      history.replaceState(null, '', format(current));
      toolbar();
    });
    addEventListener('keydown', (event) => { if (event.key === 'Escape' && current.screen) open(''); });
    render();
  }
})();
