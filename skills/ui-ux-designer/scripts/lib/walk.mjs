/**
 * Walks the flows of a prototype the way a person does: presses what is on the screen, fills in the fields and looks where
 * that leads. Then again with the keyboard alone, then back, and every form and dialog the wrong way round.
 *
 * A step of a flow is [route, what the person does, how]. Without `how` the visible control that leads to the next step is
 * pressed, and required fields get a sample that fits them. `how` is for what only the prototype's own script understands:
 *   { "press": "Pay" }                         the words people read on it, or a CSS selector; a list for several in a row
 *   { "type": { "Phone": "09 123 456" } }      what goes into which field
 *   { "outside": true }                        nobody presses anything: the courier arrives, the bank answers
 *   { "sees": "Su Su, 1:30 pm" }               what must stand on the next screen; a list for several
 */
import { sleep } from './browser.mjs';

/** Runs inside the page. Everything about one place is asked here, so that the outside only presses, types and waits. */
function install() {
  if (window.__walk) return;
  const { parse, screens } = window.prototype;
  const clean = (text) => (text ?? '').replace(/[\u2060\u200b]/g, '').replace(/\s+/g, ' ').trim();
  const nameOf = (el) => clean(el.getAttribute('aria-label') || [...(el.labels ?? [])].map((label) => label.innerText).join(' ') || el.innerText || el.title || el.placeholder);
  /** The words of a row or a message up to its first change of style: a finished product rarely joins the rest the same way. */
  const firstWords = (el) => {
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const box = texts.currentNode.parentElement.closest(':not(whole-text,whole-phrase)');
      const words = clean(box.innerText);
      if (words && box.checkVisibility()) return words.length > 3 ? words : null;
    }
    return null;
  };
  const left = [];
  // A telephone number, a mail, another website: the browser would ask which program takes it and answer no press until
  // somebody says so, or it would leave the prototype.
  window.navigation?.addEventListener('navigate', (event) => {
    if (event.destination.sameDocument || event.navigationType === 'reload' || !event.cancelable) return;
    event.preventDefault();
    left.push(event.destination.url);
  });
  const placeOf = (route) => { const { screen, state } = parse(route); return `${screen} ${state ?? screens.find((item) => item.name === screen)?.states[0]}`; };
  const here = () => `${window.prototype.view.screen} ${window.prototype.view.state}`;
  /** What can be used now: the open dialog alone, or the whole screen. */
  const scope = () => { const open = [...document.querySelectorAll('dialog[open]')].at(-1); return open ?? document.querySelector('[data-screen]:not([hidden])'); };
  const CONTROL = 'a[href],button,summary,input:not([type=hidden]),select,textarea,label,[role=button],[role=tab],[role=link],[role=option],[role=switch],[role=menuitem],[tabindex]:not([tabindex="-1"]),[data-go]:not(form)';
  const usable = (el) => el.checkVisibility({ visibilityProperty: true }) && !el.closest('[inert]') && !el.matches(':disabled,[aria-disabled=true]');

  /** Where something that goes by itself ends, starting from this place: "paying" leads to "paid" after a second. */
  const after = (place) => {
    const [screen, state] = place.split(' ');
    for (const el of document.querySelectorAll(`[data-screen="${CSS.escape(screen)}"] [data-after]`)) {
      const whens = []; for (let node = el; node; node = node.parentElement) if (node.dataset?.when) whens.push(node.dataset.when.split(/[\s,]+/));
      if (whens.every((list) => list.includes(state))) { const [wait, target] = el.dataset.after.trim().split(/\s+/); return { wait: Number(wait), target, place: placeOf(target) }; }
    }
    return null;
  };
  const arrives = (target, wanted) => { for (let place = placeOf(target), i = 0; i < 4; i += 1) { if (place === wanted) return true; const next = after(place); if (!next) return false; place = next.place; } return false; };
  const goal = (el) => el.dataset.go ?? (el.getAttribute('href')?.startsWith('#/') ? el.getAttribute('href') : (el.type === 'submit' || el.type === 'image') && el.form ? el.form.dataset.go : undefined);

  const spot = (el) => {
    const drawn = el.checkVisibility() && el.getBoundingClientRect().width > 1 ? el : el.labels?.[0] ?? el;
    const seen = () => { const box = drawn.getBoundingClientRect(); return box.top >= 0 && box.bottom <= innerHeight; };
    const scrolled = !seen();
    if (scrolled) drawn.scrollIntoView({ block: 'center', behavior: 'instant' });
    const box = [...drawn.getClientRects()].find((r) => r.width > 0 && r.height > 0) ?? drawn.getBoundingClientRect();
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
    const hit = document.elementFromPoint(x, y);
    const free = hit && (drawn.contains(hit) || hit.contains(drawn) || hit.closest('label')?.control === el);
    return { x, y, scrolled, name: nameOf(el), first: el.hasAttribute('aria-label') || el.labels?.length ? null : firstWords(el), role: el.getAttribute('role') ?? { a: 'link', button: 'button', select: 'combobox' }[el.localName] ?? el.localName, coveredBy: free ? null : clean(hit?.innerText).slice(0, 40) || hit?.localName || 'the edge of the window' };
  };
  const label = (words) => {
    const all = [...scope().querySelectorAll(CONTROL)].filter(usable);
    const wanted = clean(words).toLowerCase();
    const named = all.filter((el) => nameOf(el).toLowerCase() === wanted);
    const part = all.filter((el) => nameOf(el).toLowerCase().includes(wanted));
    // The innermost one: a label holds its field, a row holds its button.
    const best = (list) => list.find((el) => !list.some((other) => other !== el && el.contains(other)));
    if (best(named) ?? best(part)) return best(named) ?? best(part);
    try { return [...scope().querySelectorAll(words)].find(usable) ?? null; } catch { return null; }
  };

  const SAMPLES = {
    email: ['name@example.com'], url: ['https://example.com'], password: ['correct horse 7 Battery'], tel: ['09 123 456 789', '0912345678', '+959123456789', '1234567'], number: ['1', '5', '10', '100'],
    date: ['2027-03-15'], time: ['10:30'], 'datetime-local': ['2027-03-15T10:30'], month: ['2027-03'], week: ['2027-W11'], color: ['#336699'], range: ['5'], search: ['ma', 'tea'],
    code: ['123456', '1234', '12345678', '123'], text: ['Ei Phyu', 'Aung Aung', 'Yangon', 'AB1234', 'မအိဖြူ'],
  };
  /** Something that this field accepts, or null. */
  const sample = (field) => {
    if (field.localName === 'select') return [...field.options].find((option) => option.value && !option.disabled)?.value ?? null;
    const kind = field.localName === 'textarea' ? 'text' : /one-time-code/.test(field.autocomplete) || (field.inputMode === 'numeric' && field.type !== 'tel') ? 'code' : SAMPLES[field.type] ? field.type : 'text';
    const probe = field.cloneNode();
    const wide = 'A few words that are long enough for this field';
    return [...SAMPLES[kind], field.min, field.max, wide.slice(0, field.minLength > 0 ? Math.max(field.minLength, 8) : 24), ...SAMPLES.code, ...SAMPLES.tel, ...SAMPLES.text].filter(Boolean)
      .find((value) => { probe.value = value; return probe.value && probe.checkValidity(); }) ?? null;
  };
  const isText = (field) => field.matches('textarea,input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=date]):not([type=time]):not([type=datetime-local]):not([type=month]):not([type=week]):not([type=color]):not([type=range])');
  const pending = (form, given) => [...(form?.elements ?? scope().querySelectorAll('input,select,textarea'))].filter((field) => field.matches('input:not([type=hidden]),select,textarea') && usable(field) && (field.checkVisibility() || field.labels?.[0]?.checkVisibility()))
    .map((field) => {
      const words = nameOf(field);
      const key = Object.keys(given).find((name) => words.toLowerCase().includes(clean(name).toLowerCase()) || field.matches(`#${CSS.escape(name)},[name="${CSS.escape(name)}"]`));
      const choice = ['checkbox', 'radio'].includes(field.type);
      const empty = choice ? !(field.type === 'radio' ? form?.querySelector(`[name="${CSS.escape(field.name)}"]:checked`) : field.checked) : !field.value;
      if (key === undefined && !(field.required && empty && form)) return null;
      return { field, words, value: key === undefined ? (choice ? true : sample(field)) : given[key], choice, text: isText(field), key };
    }).filter(Boolean).filter((item, i, list) => item.field.type !== 'radio' || item.key !== undefined || list.findIndex((other) => other.field.name === item.field.name) === i);

  const seen = new Set();
  window.__walk = {
    here, placeOf,
    /** How long it takes until this place goes on by itself, or null. */
    alone: () => after(here())?.wait ?? null,
    /** Goes on now where the screen would go on by itself after a while. */
    goOn() { const next = after(here()); if (next) window.prototype.go(next.target, { replace: true }); return !!next; },
    /** The control that leads to `wanted`, or the one that is named. */
    way(wanted, press) {
      const el = press ? label(press) : [...scope().querySelectorAll('a[href^="#/"],[data-go]:not(form),button,input[type=submit]')].filter(usable).find((node) => goal(node) && goal(node) !== 'back' && arrives(goal(node), wanted));
      if (el) return { ...spot(el), form: !!el.form && (el.type === 'submit' || !!press), href: el.getAttribute('href') };
      const alone = after(here());
      return alone && (alone.place === wanted || arrives(alone.place.replace(' ', '?state='), wanted)) ? { wait: alone.wait } : null;
    },
    /** The next field that still needs something before `press` can be pressed. */
    field(wanted, press, given) {
      const el = press ? label(press) : [...scope().querySelectorAll('button,input[type=submit]')].filter(usable).find((node) => goal(node) && arrives(goal(node), wanted));
      const next = pending(el?.type === 'submit' ? el.form : null, given).find((item) => !('walked' in item.field.dataset));
      if (!next) return null;
      next.field.dataset.walked = '';
      if (next.value === null) return { ...spot(next.field), words: next.words, missing: true };
      if (next.text || next.choice) { if (next.text) next.field.select?.(); return { ...spot(next.field), words: next.words, value: next.text ? String(next.value) : null, done: next.choice && next.field.checked === !!next.value }; }
      // A date or a list is a wheel of the system: here it is set directly.
      next.field.value = next.value;
      for (const type of ['input', 'change']) next.field.dispatchEvent(new Event(type, { bubbles: true }));
      return { ...spot(next.field), words: next.words, value: next.field.localName === 'select' ? next.field.selectedOptions[0].text.trim() : String(next.value), set: next.field.localName === 'select' ? 'list' : 'picker' };
    },
    forget() { for (const el of document.querySelectorAll('[data-walked]')) delete el.dataset.walked; },
    /** The address the last press wanted to open outside of the prototype. */
    left() { return left.splice(0).at(-1) ?? null; },
    /** Which of these words cannot be read here, in a text or in a field? */
    misses(words) {
      const shown = clean([scope().innerText, ...[...scope().querySelectorAll('input,textarea,select')].filter(usable).map((el) => el.selectedOptions?.[0]?.text ?? el.value)].join(' ')).toLowerCase();
      return words.filter((text) => !shown.includes(clean(text).toLowerCase()));
    },
    /** What tells people that they have arrived: the heading, or whatever is new while the heading stays the same. */
    sign() {
      const all = [...scope().querySelectorAll('h1,h2,h3,[role=heading],[role=status],[role=alert],strong,p,li,dt,dd')].filter((el) => el.checkVisibility())
        .map((el) => ({ text: el.matches('[role=status],[role=alert],li') ? firstWords(el) : clean(el.innerText), heading: el.matches('h1,h2,h3,[role=heading]') })).filter(({ text }) => text && text.length <= 80);
      const fresh = all.filter(({ text }) => !seen.has(text));
      for (const { text } of all) seen.add(text);
      return fresh.find(({ heading }) => heading) ?? fresh[0] ?? all.find(({ heading }) => heading) ?? null;
    },
    focus() {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      return { name: nameOf(el), inside: scope().contains(el), wanted: null };
    },
    isFocused(wanted, press) { const el = document.activeElement; return !!el && el !== document.body && (press ? label(press) === el : !!goal(el) && goal(el) !== 'back' && arrives(goal(el), wanted)); },
    /** Every form that goes somewhere, in every state it can be seen in. */
    forms() {
      const list = [];
      for (const form of document.querySelectorAll('[data-screen] form[data-go]')) {
        const screen = form.closest('[data-screen]').dataset.screen;
        const whens = []; for (let node = form; node; node = node.parentElement) if (node.dataset?.when) whens.push(node.dataset.when.split(/[\s,]+/));
        const state = screens.find((item) => item.name === screen).states.find((name) => whens.every((words) => words.includes(name)));
        const required = [...form.elements].some((field) => field.required);
        // Next to a real submit button, "Skip" may lead to the same place. A main button in the bar above the form may not.
        const sends = [...form.elements].some((el) => el.type === 'submit');
        const around = [...form.closest('dialog,[data-screen]').querySelectorAll('[data-go]')].find((el) => (form.contains(el) ? !sends : el.matches('.main')) && placeOf(el.dataset.go) === placeOf(form.dataset.go));
        if (state && required) list.push({ screen, state, index: [...document.querySelectorAll('[data-screen] form[data-go]')].indexOf(form), around: around && nameOf(around) });
      }
      return list;
    },
    /** Sends a form empty, as somebody in a hurry does. */
    refuse(index) {
      const form = document.querySelectorAll('[data-screen] form[data-go]')[index];
      for (const field of form.elements) if (field.required && !['checkbox', 'radio'].includes(field.type)) field.value = ''; else if (field.required) field.checked = false;
      const visible = () => [...form.querySelectorAll('.error,[role=alert],[aria-live]')].filter((el) => el.checkVisibility() && clean(el.innerText)).length;
      const before = [here(), visible()];
      form.requestSubmit();
      const first = [...form.elements].find((field) => field.willValidate && !field.validity.valid);
      const described = first && [first.getAttribute('aria-describedby'), first.getAttribute('aria-errormessage')].filter(Boolean).join(' ').split(/\s+/).some((id) => id && document.getElementById(id)?.checkVisibility() && clean(document.getElementById(id).innerText));
      return { name: clean(form.querySelector('[type=submit],button:not([type=button])')?.innerText) || 'the form', accepted: here() !== before[0], says: visible() > before[1] || !!described, focused: document.activeElement === first, field: first && nameOf(first), button: [...form.elements].some((el) => el.type === 'submit') || !!form.querySelector('input[type=image]') };
    },
  };
}

/**
 * Seconds of the keystroke-level model (Card, Moran and Newell): 1.35 to decide, 1.1 to point and 0.1 to press, 0.28 for a
 * key. On a phone people type about 36 words a minute, which is 0.33 for a character. A scroll is counted like a press.
 */
const TIME = { decide: 1.35, press: 1.2, key: 0.28, touchKey: 0.33 };

/** Asks again and again until the answer is yes. A busy computer needs longer; waiting costs time only where something is wrong. */
async function until(ask, limit = 1500) {
  for (const end = Date.now() + limit; ;) {
    const answer = await ask();
    if (answer || Date.now() > end) return answer;
    await sleep(25);
  }
}

/** One flow from its first step to its last. `keyboard`: Tab and Enter instead of pressing. */
async function walkFlow(browser, { url, flow, view, lang, platform, keyboard }) {
  const page = await browser.newPage({ width: view.size[0], height: view.size[1], mobile: view.touch && !keyboard, scale: 1, reducedMotion: true });
  const problems = [];
  const total = { presses: 0, fields: 0, characters: 0, scrolls: 0, waits: 0, tabs: 0 };
  const record = [];
  const steps = flow.steps.map((step) => { const [route, action = '', how = {}] = [step].flat(); return { route, action, how }; });
  const at = () => page.evaluate(() => window.__walk.here());
  try {
    const query = new URLSearchParams({ lang, ...(platform ? { platform } : {}) });
    await page.goto(url(`#/${steps[0].route.replace(/^#?\/?/, '')}${steps[0].route.includes('?') ? '&' : '?'}${query}`), { settle: 0 });
    await page.evaluate(install);
    const places = await page.evaluate((routes) => routes.map((route) => window.__walk.placeOf(route)), steps.map((step) => step.route));
    const press = async (target) => {
      if (keyboard) return;
      total.presses += 1;
      if (target.scrolled) total.scrolls += 1;
      await page.click(target.x, target.y);
    };
    const goOn = () => page.evaluate(() => window.__walk.goOn());
    /** Waits until the prototype stands at this place. What goes on by itself after a while goes on at once. */
    const arrive = async (wanted) => {
      const [start, began] = [await at(), Date.now()];
      let hops = 0;
      await until(async () => {
        const place = await at();
        if (place === wanted) return true;
        // The press needs a moment before it shows.
        if ((place !== start || Date.now() > began + 100) && hops < 4 && await goOn()) hops += 1;
        return false;
      });
      return at();
    };
    record.push({ sign: await page.evaluate(() => window.__walk.sign()), from: places[0] });
    for (let i = 0; i < steps.length - 1; i += 1) {
      const { action, how } = steps[i];
      const [from, wanted] = [places[i], places[i + 1]];
      const step = `step ${i + 1} to ${i + 2}`;
      const broken = (text) => problems.push({ kind: keyboard ? 'keyboard' : 'flow-broken', place: from, what: `"${flow.name}", ${step}${action ? ` (${action})` : ''}`, detail: text });
      const entry = { action, typed: [], pressed: [] };
      record.push(entry);
      const skip = async () => { await page.evaluate((route) => window.prototype.go(route.startsWith('#') ? route : `#/${route}`), steps[i + 1].route); await arrive(wanted); };
      const look = async () => {
        entry.sign = await page.evaluate(() => window.__walk.sign());
        entry.sees = [how.sees ?? []].flat();
        if (keyboard || !entry.sees.length) return;
        for (const text of await page.evaluate((words) => window.__walk.misses(words), entry.sees)) problems.push({ kind: 'flow-broken', place: wanted, what: `"${flow.name}", ${step}${action ? ` (${action})` : ''}`, detail: `"${text}" should stand here and does not` });
      };
      if (how.outside || (from === wanted && !how.press)) { if (how.outside) { total.waits += 1; entry.outside = true; } await skip(); await look(); continue; }
      let lost = false;
      const names = how.press ? [how.press].flat() : [null];
      for (const name of names) {
        await page.evaluate(() => window.__walk.forget());
        for (;;) {
          const field = await page.evaluate((...args) => window.__walk.field(...args), wanted, name, how.type ?? {});
          if (!field) break;
          if (field.missing) { broken(`no sample fits "${field.words}": say what to type with {"type": {"${field.words}": "…"}}`); lost = true; break; }
          total.fields += 1;
          entry.typed.push({ field: field.words, value: field.value, set: field.set });
          if (field.set || field.done) { total.presses += field.set ? 2 : 0; continue; }
          total.presses += 1;
          await page.click(field.x, field.y);
          if (field.value !== null) { await page.type(field.value); total.characters += field.value.length; }
        }
        if (lost) break;
        const way = () => page.evaluate((...args) => window.__walk.way(...args), wanted, name);
        const target = await (name ? until(way, 400) : way());
        if (!target) { broken(name ? `no control "${name}" on ${await at()}` : `nothing on "${from}" leads to "${wanted}". A control of your own script is named with {"press": "…"}, something nobody presses with {"outside": true}, and a flow that only shows states side by side gets "walk": false`); lost = true; break; }
        if (target.wait !== undefined) { total.waits += 1; await goOn(); break; }
        if (target.coveredBy) { problems.push({ kind: 'covered', place: from, what: `"${target.name}"`, detail: `lies under "${target.coveredBy}" when somebody presses it` }); lost = true; break; }
        entry.pressed.push({ name: target.name, first: target.first ?? target.name, role: target.role });
        if (keyboard) {
          let reached = await page.evaluate((...args) => window.__walk.isFocused(...args), wanted, name);
          for (let tabs = 0; !reached && tabs < 80; tabs += 1) { await page.press('Tab'); total.tabs += 1; reached = await page.evaluate((...args) => window.__walk.isFocused(...args), wanted, name); }
          if (!reached) { broken(`Tab never reaches "${target.name}"`); lost = true; break; }
          await page.press('Enter');
        } else await press(target);
        await sleep(30);
        if (await page.evaluate(() => window.__walk.left())) entry.pressed.at(-1).opens = target.href || true;
      }
      const place = lost ? await at() : await arrive(wanted);
      if (!lost && place !== wanted) broken(`"${entry.pressed.at(-1)?.name ?? 'waiting'}" led to "${place}", not to "${wanted}"`);
      if (place !== wanted) await skip();
      else if (keyboard) { const focus = await page.evaluate(() => window.__walk.focus()); if (!focus?.inside) problems.push({ kind: 'focus-lost', place: wanted, what: `after "${entry.pressed.at(-1)?.name ?? action}"`, detail: 'the focus is nowhere on the new screen' }); }
      await look();
    }
    // And out again with the back button. What is over must not come back: a payment being sent, a question answered.
    if (!keyboard) {
      const { currentIndex } = await page.call('Page.getNavigationHistory');
      const seen = [];
      for (let i = 1; i < currentIndex && i < 12; i += 1) {
        await page.evaluate(() => new Promise((resolve) => { addEventListener('popstate', () => setTimeout(resolve, 30), { once: true }); setTimeout(resolve, 1500); history.back(); }));
        const place = await at();
        const trap = await page.evaluate(() => ({ over: !!document.querySelector('dialog[open]'), alone: window.__walk.alone() !== null }));
        if (trap.over || trap.alone) { problems.push({ kind: 'back', place, what: `"${flow.name}"`, detail: trap.over ? 'the back button opens a dialog that was already answered' : 'the back button leads into a state that is over and goes on by itself' }); break; }
        seen.push(place);
      }
      record.back = seen;
    }
    for (const problem of page.problems.splice(0)) problems.push({ kind: 'error', place: `flow "${flow.name}"`, what: `${problem.kind}: ${problem.text}`, detail: '' });
  } finally {
    await page.close();
  }
  const seconds = (steps.length - 1 - total.waits) * TIME.decide + (total.presses + total.scrolls) * TIME.press + total.characters * (view.touch ? TIME.touchKey : TIME.key);
  return { name: flow.name, steps: steps.length, screens: new Set(steps.map(({ route }) => route.replace(/^#?\/?/, '').split('?')[0])).size, ...total, seconds: Math.round(seconds), budget: flow.budget, problems, record };
}

/** Forms sent empty, and dialogs left with Escape. */
async function wrongWays(browser, { url, view, lang, screens, dialogs }) {
  const page = await browser.newPage({ width: view.size[0], height: view.size[1], mobile: view.touch, scale: 1, reducedMotion: true });
  const problems = [];
  try {
    await page.goto(url(`#/${screens[0].name}?lang=${lang}`), { settle: 0 });
    await page.evaluate(install);
    const open = async (screen, state) => { await page.evaluate((route) => window.prototype.go(route), `#/${screen}?state=${state}`); await until(() => page.evaluate((place) => window.__walk.here() === place, `${screen} ${state}`)); };
    for (const { screen, state, index, around } of await page.evaluate(() => window.__walk.forms())) {
      await open(screen, state);
      const result = await page.evaluate((i) => window.__walk.refuse(i), index);
      const what = `"${around ?? result.name}"`;
      if (around) problems.push({ kind: 'form-silent', place: `${screen} ${state}`, what, detail: 'has a data-go of its own and leads on without looking at the fields: make it the submit button (outside the form with form="its id")' });
      if (result.accepted) problems.push({ kind: 'form-silent', place: `${screen} ${state}`, what, detail: 'sent empty, and it goes on as if everything were there' });
      else if (!result.says) problems.push({ kind: 'form-silent', place: `${screen} ${state}`, what, detail: `sent empty, it does not say what is missing${result.field ? ` ("${result.field}")` : ''}` });
      if (!result.button) problems.push({ kind: 'form-no-button', place: `${screen} ${state}`, what, detail: 'no button sends this form, so Enter does nothing either: give one type="submit"' });
    }
    for (const { screen, state } of dialogs) {
      await open(screen, state);
      const before = await page.evaluate(() => !!document.querySelector('dialog[open]'));
      if (!before) { problems.push({ kind: 'no-dialog', place: `${screen} ${state}`, what: 'the dialog of this state does not open', detail: '' }); continue; }
      await page.press('Escape');
      const left = await until(() => page.evaluate((place) => !document.querySelector('dialog[open]') || window.__walk.here() !== place, `${screen} ${state}`));
      if (!left) problems.push({ kind: 'escape', place: `${screen} ${state}`, what: 'Escape does not close the dialog', detail: '' });
    }
  } finally {
    await page.close();
  }
  return problems;
}

/**
 * Everything together: { flows: [{ name, presses, fields, characters, seconds, record … }], problems: [{ kind, place, what, detail }] }.
 * A flow with "walk": false only shows states side by side and is left out.
 */
export async function walk(browser, { url: address, flows, screens, dialogs, view, lang, platform }) {
  const url = (route) => address(route).replace('?raw', '?raw&hold');
  const jobs = flows.filter((flow) => flow.steps.length > 1 && flow.walk !== false).flatMap((flow) => [{ flow, keyboard: false }, { flow, keyboard: true }]);
  const results = await Promise.all([
    ...jobs.map((job) => walkFlow(browser, { url, view, lang, platform, ...job }).then((result) => ({ ...result, keyboard: job.keyboard }))),
    wrongWays(browser, { url, view, lang, screens, dialogs }),
  ]);
  const wrong = results.pop();
  const pressed = results.filter((result) => !result.keyboard);
  const broken = new Set(pressed.flatMap((result) => result.problems.filter(({ kind }) => kind === 'flow-broken').map(({ what }) => what)));
  // What nobody can press cannot be reached with Tab either: that is one problem, not two.
  const byKeys = results.filter((result) => result.keyboard).flatMap((result) => result.problems.filter(({ kind, what }) => ['keyboard', 'focus-lost'].includes(kind) && !broken.has(what)));
  return { flows: pressed.map((result) => ({ ...result, tabs: results.find((other) => other.keyboard && other.name === result.name)?.tabs })), problems: [...pressed.flatMap((result) => result.problems), ...byKeys, ...wrong] };
}
