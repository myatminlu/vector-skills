/**
 * Runs the prototype. There is no design in this file: change index.html, base.css and the tokens, and leave it alone.
 *
 *   A screen          <section data-screen="cart" data-title="Cart" data-states="ready, loading, empty, error">…</section>
 *   Part of a state   data-when="loading" or data-when="empty error"; without it the element is always there
 *   A dialog          <dialog data-when="remove">: opens as a real one in that state, Escape and the backdrop close it
 *   Going somewhere   <a href="#/cart">, data-go="#/cart?state=empty" on a button or a form, data-go="back"
 *   Going by itself   data-after="1200 #/cart" on anything inside the state that is showing
 *   Shared parts      <template data-part="tabs">…</template> once, <nav data-use="tabs"></nav> where it belongs;
 *                     the link to the open screen gets aria-current (name another one with data-current="cart")
 *   Icons             <i data-icon="search"></i>, names in icons.js
 *   Words             <span data-t="cart.title">Cart</span>, data-t-placeholder, data-t-aria-label;
 *                     the other languages are in <script type="application/json" id="strings">
 *   Your own script   document.addEventListener('screen', (event) => event.detail)  // { screen, state, lang, theme }
 *
 * Opened in a browser it shows the board: every flow as a row of live screens, then every state. A click opens one.
 * index.html?raw#/cart?state=empty&theme=dark&lang=my shows that screen alone.
 */
(() => {
  const source = `<!doctype html>${document.documentElement.outerHTML}`;
  const json = (id) => { const text = document.getElementById(id)?.textContent.trim(); return text ? JSON.parse(text) : {}; };
  const config = { device: 'phone', flows: [], widths: { phone: [390, 844], tablet: [820, 1180], desktop: [1280, 800] }, ...json('prototype') };
  const strings = json('strings');
  const firstLanguage = document.documentElement.lang || 'en';
  const screens = [...document.querySelectorAll('[data-screen]')].map((el) => ({
    name: el.dataset.screen, title: el.dataset.title ?? el.dataset.screen, el, states: (el.dataset.states ?? 'ready').split(/[\s,]+/).filter(Boolean),
  }));
  const byName = (name) => screens.find((screen) => screen.name === name);

  /** "#/cart?state=empty&theme=dark" or "cart?state=empty" → { screen, state, … } */
  const parse = (route) => {
    const [, name, query] = String(route).match(/^#?\/?([^?]*)\??(.*)$/);
    return { ...Object.fromEntries(new URLSearchParams(query)), screen: name };
  };
  const format = ({ screen, state, theme, lang, still }) => {
    const query = new URLSearchParams(Object.entries({ state: state === byName(screen)?.states[0] ? undefined : state, theme, lang, still }).filter(([, value]) => value));
    return `#/${screen}${query.size ? `?${query}` : ''}`;
  };

  let holder = null;
  try { holder = window.frameElement; } catch { /* another site's frame */ }
  const inBoard = holder?.dataset.route !== undefined;
  if (inBoard || new URLSearchParams(location.search).has('raw')) screenMode(); else boardMode();

  // ---------------------------------------------------------------------------------------------- one screen

  function screenMode() {
    const view = { screen: screens[0]?.name, state: undefined, theme: undefined, lang: firstLanguage };
    const past = []; // the places the back button leads to
    let swapped = false;
    const place = ({ screen, state }) => format({ screen, state });
    const missing = new Set();
    let timers = [];

    const dress = (root) => {
      for (const el of root.querySelectorAll('[data-use]')) {
        const part = document.querySelector(`template[data-part="${el.dataset.use}"]`);
        if (part && !el.childElementCount) el.append(part.content.cloneNode(true));
      }
      for (const el of root.querySelectorAll('[data-icon]')) {
        const shape = window.ICONS?.[el.dataset.icon];
        if (!shape) console.error(`No icon "${el.dataset.icon}" in icons.js`);
        el.setAttribute('aria-hidden', 'true');
        el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${shape ?? ''}</svg>`;
      }
    };
    dress(document);

    const translate = () => {
      document.documentElement.lang = view.lang;
      document.documentElement.dir = /^(ar|fa|he|ur|ps)/.test(view.lang) ? 'rtl' : 'ltr';
      for (const el of document.querySelectorAll('*')) {
        for (const { name, value: key } of [...el.attributes]) {
          if (!/^data-t(-|$)/.test(name)) continue;
          const place = name === 'data-t' ? null : name.slice(7);
          el.firstWords ??= {};
          el.firstWords[name] ??= place ? el.getAttribute(place) : el.textContent;
          const words = view.lang === firstLanguage ? el.firstWords[name] : strings[view.lang]?.[key];
          if (words === undefined) missing.add(`${view.lang}: ${key}`);
          if (place) el.setAttribute(place, words ?? el.firstWords[name]); else el.textContent = words ?? el.firstWords[name];
        }
      }
    };

    const show = (route, { focus = true } = {}) => {
      const wanted = parse(route);
      const screen = byName(wanted.screen) ?? screens[0];
      if (!screen) return;
      if (wanted.screen && !byName(wanted.screen)) console.error(`No screen "${wanted.screen}"`);
      const state = wanted.state ?? screen.states[0];
      if (!screen.states.includes(state)) console.error(`Screen "${screen.name}" has no state "${state}" in data-states`);
      const languageChanged = wanted.lang && wanted.lang !== view.lang;
      Object.assign(view, { ...wanted, screen: screen.name, state, theme: wanted.theme ?? view.theme, lang: wanted.lang ?? view.lang, still: wanted.still ?? view.still });
      if (view.theme) document.documentElement.dataset.theme = view.theme; else delete document.documentElement.dataset.theme;
      if (languageChanged || !document.documentElement.dataset.ready) translate();
      view.over = false;
      timers.forEach(clearTimeout);
      timers = [];
      for (const dialog of document.querySelectorAll('dialog[open]')) { dialog.leaving = true; dialog.close(); }
      for (const { el, name } of screens) el.hidden = name !== screen.name;
      for (const el of screen.el.querySelectorAll('[data-when]')) {
        const on = el.dataset.when.split(/[\s,]+/).includes(state);
        if (el.localName !== 'dialog') { el.hidden = !on; continue; }
        el.leaving = false;
        if (on) { el.showModal(); view.over = true; }
        if (on && view.still) document.activeElement.blur(); // no focus ring in a picture
      }
      for (const link of screen.el.querySelectorAll('[data-use] a[href^="#/"]')) {
        const current = link.closest('[data-use]').dataset.current ?? screen.name;
        if (parse(link.getAttribute('href')).screen === current) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
      }
      document.title = screen.title;
      if (!view.still) for (const el of screen.el.querySelectorAll('[data-after]')) {
        const [wait, target] = el.dataset.after.trim().split(/\s+/);
        if (!el.closest('[hidden]')) timers.push(setTimeout(() => go(target, { replace: true }), Number(wait)));
      }
      if (focus) {
        scrollTo(0, 0);
        const heading = screen.el.querySelector('dialog[open]') ? null : screen.el.querySelector('h1') ?? screen.el;
        if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
      }
      document.documentElement.dataset.ready = '';
      document.dispatchEvent(new CustomEvent('screen', { detail: { ...view } }));
      if (inBoard) window.parent.dispatchEvent(new CustomEvent('prototype-moved', { detail: { ...view } }));
    };

    function go(target, { replace = false } = {}) {
      if (target === 'back') {
        if (inBoard) show(past.pop() ?? format({ screen: screens[0].name })); else history.back();
        return;
      }
      // A dialog is not a place: whoever leaves it does not come back into it with the back button.
      const over = replace || view.over;
      const known = byName(parse(target).screen);
      const returning = view.over && known && past.at(-1) === place({ state: known.states[0], ...parse(target) });
      if (inBoard) {
        if (returning) past.pop(); else if (!over) past.push(place(view));
        show(target);
      } else if (returning) history.back();
      else if (location.hash === target) show(target);
      else if (over) { swapped = true; location.replace(target); } else location.hash = target;
    }

    document.addEventListener('click', (event) => {
      const link = event.target.closest('a[href^="#/"], [data-go]:not(form)');
      if (!link || link.matches('[aria-disabled=true]')) return;
      event.preventDefault();
      go(link.dataset.go ?? link.getAttribute('href'));
    });
    // A field complains when it is left, not while someone is still typing, and stops as soon as it is right.
    const judge = (field) => field.willValidate && field.setAttribute('aria-invalid', String(!field.validity.valid));
    document.addEventListener('focusout', (event) => { if (event.target.matches?.('input,select,textarea') && event.target.value) judge(event.target); });
    document.addEventListener('input', (event) => { if (event.target.getAttribute('aria-invalid') === 'true') judge(event.target); });
    for (const form of document.forms) form.noValidate = true;
    document.addEventListener('submit', (event) => {
      if (event.target.method === 'dialog') return;
      event.preventDefault();
      const wrong = [...event.target.elements].filter((field) => { judge(field); return field.willValidate && !field.validity.valid; });
      if (wrong.length) wrong[0].focus();
      else if (event.target.dataset.go) go(event.target.dataset.go);
    });
    for (const dialog of document.querySelectorAll('dialog[data-when]')) {
      dialog.addEventListener('close', () => { if (!dialog.leaving) go(dialog.dataset.back ?? format({ screen: view.screen })); });
      dialog.addEventListener('click', (event) => {
        const box = dialog.getBoundingClientRect();
        if (event.target === dialog && event.detail && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) dialog.close();
      });
    }

    window.prototype = {
      go, dress, format, parse, missing, view, config, strings, languages: [firstLanguage, ...Object.keys(strings)],
      screens: screens.map(({ name, title, states }) => ({ name, title, states })),
    };
    if (inBoard) show(holder.dataset.route, { focus: false });
    else {
      addEventListener('hashchange', () => {
        const before = place(view);
        show(location.hash);
        if (past.at(-1) === place(view)) past.pop(); else if (!swapped) past.push(before);
        swapped = false;
      });
      show(location.hash, { focus: false });
    }
  }

  // ---------------------------------------------------------------------------------------------- the board

  function boardMode() {
    const languages = [firstLanguage, ...Object.keys(strings)];
    const look = { device: config.device, theme: 'light', lang: firstLanguage };
    const host = document.createElement('div');
    document.body.replaceChildren(host);
    document.body.style.cssText = 'margin:0;background:#1e2126';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      :host{all:initial;display:block;font:14px/1.5 system-ui,sans-serif;color:#e8eaee;color-scheme:dark}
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
    </style><header></header><main></main>`;
    const bar = root.querySelector('header');
    const main = root.querySelector('main');
    const el = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
    const size = () => (look.device === 'full' ? [innerWidth, innerHeight - bar.offsetHeight] : config.widths[look.device]);

    const frame = (route, scale, still) => {
      const [width, height] = size();
      const node = el('iframe', { width, height, title: route, tabIndex: scale < 1 ? -1 : 0 });
      node.dataset.route = format({ ...parse(route), theme: look.theme, lang: look.lang, still });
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
      const [width, height] = size();
      const scale = width > 700 ? 340 / width : 0.5;
      const { screen, state } = parse(route);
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
        choice('device', [...Object.keys(config.widths).map((name) => [name, name]), ...(known ? [['full', 'full']] : [])], change('device')),
        choice('theme', [['light', 'light'], ['dark', 'dark']], change('theme')),
        ...(languages.length > 1 ? [choice('lang', languages.map((code) => [code, code]), change('lang'))] : []),
      );
    }
    function render() {
      current = parse(location.hash);
      if (!byName(current.screen)) { current = {}; if (look.device === 'full') look.device = config.device; }
      else current.state ??= byName(current.screen).states[0];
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
