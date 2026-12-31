/**
 * The guide: what a client sees beside the phones, or beside the website, in a wide window. It names the flows to try and
 * follows them step by step, shows the open screen in its other states, and switches dark, large text and the language.
 * Phones that stand side by side do the same: what is pressed, typed, chosen or scrolled in one happens in the others.
 *
 * shell.js starts it. It reads all of this from the prototype, so there is nothing to write for it, and no design is in
 * this file. The client reads the names of your flows, the words of their steps and data-title here: write those in the
 * client's language. The guide speaks the first language of the prototype if that is English or Burmese, else English. Any
 * of its words can stand in the "strings" block under the first language instead, and so can those of every other language:
 *
 *   guide.about    guide.open     guide.close    guide.try      guide.again    guide.where    guide.fill
 *   guide.happen   guide.alone    guide.nothing  guide.whatif   guide.look     guide.light    guide.dark
 *   guide.size     guide.normal   guide.large    guide.language
 *   state.<name>   a state in words: "state.taken": "Somebody else has just taken the seat". Without them the name of the
 *                  state stands there, with spaces for its dashes
 */
window.prototypeGuide = ({ source, config, strings, languages, screens, parse, format, sizeOf, begin, handheld, opened }) => {
  const WORDS = {
    en: {
      'guide.about': 'A model to try out. Nothing is sent and nothing is paid.', 'guide.open': 'Guide', 'guide.close': 'Close',
      'guide.try': 'Try these', 'guide.again': 'Start again', 'guide.where': 'Show me where',
      'guide.fill': 'Fill it in for me', 'guide.happen': 'Let it happen',
      'guide.alone': 'This goes on by itself.', 'guide.nothing': 'There is nothing to press for this step.',
      'guide.whatif': 'What if', 'guide.look': 'Look', 'guide.light': 'Light', 'guide.dark': 'Dark',
      'guide.size': 'Text size', 'guide.normal': 'Normal', 'guide.large': 'Large', 'guide.language': 'Language',
      'state.ready': 'Normal', 'state.loading': 'Still loading', 'state.empty': 'Nothing there yet',
      'state.error': 'Something goes wrong', 'state.offline': 'No network',
    },
    my: {
      'guide.about': 'စမ်းကြည့်ဖို့ ပုံစံပါ။ ဘာမှ မပို့ပါ၊ ငွေလည်း မပေးရပါ။', 'guide.open': 'လမ်းညွှန်', 'guide.close': 'ပိတ်ရန်',
      'guide.try': 'စမ်းကြည့်ရန်', 'guide.again': 'အစက ပြန်စရန်', 'guide.where': 'ဘယ်နေရာလဲ ပြပါ',
      'guide.fill': 'ဖြည့်ပေးပါ', 'guide.happen': 'ရှေ့ဆက်ရန်',
      'guide.alone': 'အလိုအလျောက် ဆက်သွားပါမယ်။', 'guide.nothing': 'ဒီအဆင့်မှာ နှိပ်စရာ မရှိပါ။',
      'guide.whatif': 'ဒီလိုဖြစ်ခဲ့ရင်', 'guide.look': 'အပြင်အဆင်', 'guide.light': 'အလင်း', 'guide.dark': 'အမှောင်',
      'guide.size': 'စာလုံးအရွယ်', 'guide.normal': 'ပုံမှန်', 'guide.large': 'အကြီး', 'guide.language': 'ဘာသာစကား',
      'state.ready': 'ပုံမှန်', 'state.loading': 'ဖွင့်နေဆဲ', 'state.empty': 'ဘာမှ မရှိသေးပါ',
      'state.error': 'တစ်ခုခု မှားနေပါတယ်', 'state.offline': 'အင်တာနက် မရှိပါ',
    },
  };
  const NAMES = { ios: 'iPhone', android: 'Android', web: 'Web' };
  // Chrome does not know these languages by their own names.
  const OWN_NAMES = { my: 'မြန်မာ', km: 'ខ្មែរ', lo: 'ລາວ', shn: 'တႆး' };

  const first = languages[0];
  const known = WORDS[first.split('-')[0]] ?? {};
  const say = (key) => strings[first]?.[key] ?? known[key] ?? WORDS.en[key];
  /** A phrase of Burmese stays in one piece: its lines end at a space only, as in the prototype itself. */
  const whole = (text) => text.replace(/(?<=[\u1000-\u109f])(?<!\u1039)(?=[\u1000-\u102a\u103f](?!\u1037?[\u1039\u103a]))/g, '\u2060');
  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.map((child) => (typeof child === 'string' ? whole(child) : child)));
    return node;
  };

  const screenOf = (name) => screens.find((screen) => screen.name === name);
  /** A place as shell.js writes it: "#/cart?state=empty", without the state when it is the first one. */
  const placeOf = (route) => { const { screen, state } = parse(route); return format({ screen, state }); };
  const flows = config.flows.map((flow) => ({
    ...flow, steps: flow.steps.map((step) => { const [route, words, how = {}] = [step].flat(); return { route, words, how, place: placeOf(route) }; }),
  }));

  const alone = config.guide === false; // only the phones, and each of them for itself
  const from = location.hash || begin;
  const look = { theme: parse(from).theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'), lang: parse(from).lang ?? first, size: 'normal' };
  let flow = flows[0]; // the one that is open
  let at = 0; // the step in it that is next
  let left = []; // what is still to be pressed in this step, where it names it
  let frames = [];
  let leader; // the phone somebody used last: the others follow it

  // ---------------------------------------------------------------------------------------------- the phones

  /** The prototype in this phone. It is there as soon as the phone has a place. */
  const inside = (frame) => frame.node.contentWindow.prototype;

  /** Opens every phone anew, as if nobody had used it: what a script of the prototype kept in mind is gone. */
  function openFrames(route) {
    const platforms = handheld ? config.platforms.slice(0, 1) : config.platforms;
    frames = platforms.map((platform) => {
      const name = platforms.length > 1 ? NAMES[platform] ?? platform : document.title;
      const node = el('iframe', { title: name, srcdoc: source });
      node.dataset.route = format({ ...parse(route), platform, theme: look.theme, lang: look.lang });
      const ring = el('i', { hidden: true });
      const figure = el('figure', { className: platform }, el('div', { className: 'device' }, node, el('div', { className: 'glass' }, ring)), el('figcaption', {}, name));
      return { platform, node, ring, figure };
    });
    leader = frames.find(({ platform }) => platform === leader?.platform) ?? frames[0];
    stage.replaceChildren(...frames.map(({ figure }) => figure));
    layout();
  }

  /** Leads every phone to this place, in the look that is chosen. One that is still opening opens there. */
  function lead(route, options) {
    const { screen, state } = parse(route);
    const place = { screen, state, theme: look.theme, lang: look.lang };
    for (const frame of frames) if (frame.place) inside(frame).go(format(place), options); else frame.node.dataset.route = format({ ...place, platform: frame.platform });
  }

  /**
   * The phones stand complete in the window, in one size. A website fills the room, and so does a page for a desk among
   * the screens of an app; below 1024 px such a page would be another one, so it gets smaller instead.
   */
  function layout() {
    const device = (alone ? null : flow?.device ?? screenOf(parse(leader.place ?? from).screen)?.device) ?? config.device;
    const website = config.platforms.every((name) => name === 'web');
    const fills = handheld || device === 'desktop' || (website && device === config.device);
    const room = { width: stage.clientWidth, height: stage.clientHeight };
    const shown = frames.filter((frame) => !fills || frame === leader);
    const sizes = shown.map(({ platform }) => (fills ? [Math.max(room.width, device === 'desktop' ? 1024 : 0), 0] : sizeOf(device, platform)));
    const [edge, gap, margin, caption] = [12, 40, 24, shown.length > 1 ? 32 : 0];
    const scale = fills ? room.width / sizes[0][0] : Math.min(1,
      (room.height - 2 * margin - caption) / (Math.max(...sizes.map(([, height]) => height)) + 2 * edge),
      (room.width - 2 * margin - gap * (sizes.length - 1)) / sizes.reduce((sum, [width]) => sum + width + 2 * edge, 0));
    stage.className = fills ? 'fills' : '';
    for (const frame of frames) frame.figure.hidden = !shown.includes(frame);
    shown.forEach(({ figure }, i) => {
      const [width, height] = [sizes[i][0], fills ? room.height / scale : sizes[i][1]];
      for (const [name, value] of Object.entries({ '--width': `${width}px`, '--height': `${height}px`, '--scale': scale, '--edge': `${fills ? 0 : edge}px` })) figure.style.setProperty(name, value);
      figure.lastChild.hidden = !caption;
    });
  }

  /** Every phone reports each of its moves, the first one when it stands. */
  addEventListener('prototype-moved', ({ detail }) => {
    const frame = frames.find(({ node }) => node === detail.frame);
    if (!frame) return;
    const fresh = !frame.place;
    frame.place = format({ screen: detail.screen, state: detail.state });
    if (fresh) frame.figure.classList.add('stands');
    if (alone) return;
    if (fresh) { enlarge(frame); listen(frame); }
    compareSoon();
    if (frame !== leader) return;
    // A switch for the language or the colours inside the phone counts like the one in the guide.
    Object.assign(look, { theme: detail.theme ?? look.theme, lang: detail.lang });
    follow();
    layout();
    draw();
    // The address follows, so that the back button of the browser leads back here and a place can be sent as a link.
    if (frame.place !== location.hash) history[fresh || detail.replaced ? 'replaceState' : 'pushState'](null, '', frame.place);
  });
  addEventListener('popstate', () => lead(location.hash || begin, { replace: true }));

  // ---------------------------------------------------------------------------------------------- the phones move together

  const CONTROL = 'a[href],button,summary,input:not([type=hidden]),select,textarea,label,[role=button],[role=tab],[role=link],[role=option],[role=switch],[role=menuitem],[tabindex]:not([tabindex="-1"]),[data-go]:not(form)';

  /** The element at the same place in another phone: the same way down from the screen it stands on. */
  function twinOf(node, doc) {
    if (node.nodeType === Node.DOCUMENT_NODE) return doc;
    const top = node.closest('[data-screen]') ?? node.ownerDocument.body;
    const way = [];
    for (let step = node; step !== top; step = step.parentElement) { if (!step.parentElement) return null; way.unshift([...step.parentElement.children].indexOf(step)); }
    let twin = top.dataset.screen ? doc.querySelector(`[data-screen="${CSS.escape(top.dataset.screen)}"]`) : doc.body;
    for (const i of way) twin = twin?.children[i];
    return twin?.localName === node.localName ? twin : null;
  }

  const isChoice = (node) => node.matches('input[type=checkbox],input[type=radio]');
  /** What somebody does in one phone, done once more on the same element of another one. */
  const AGAIN = {
    click(node, twin, { detail, clientX, clientY }) {
      // A label passes the click on to its field, and a field says itself what was chosen. What leaves the prototype opens once.
      if (node.control || isChoice(node) || node.matches('select,a[href]:not([href^="#"])')) return;
      // At the same spot of the element, for a map or a drawing that asks where it was pressed.
      const [ours, theirs] = [node, twin].map((one) => one.getBoundingClientRect());
      const spot = { clientX: theirs.left + ((clientX - ours.left) * theirs.width) / (ours.width || 1), clientY: theirs.top + ((clientY - ours.top) * theirs.height) / (ours.height || 1) };
      setTimeout(() => twin.dispatchEvent(new MouseEvent('click', { detail, ...spot, bubbles: true, cancelable: true, view: twin.ownerDocument.defaultView })));
    },
    input(node, twin) {
      if (isChoice(node) || !('value' in node)) return;
      if (node.type === 'file') twin.files = node.files; else twin.value = node.value;
      twin.dispatchEvent(new Event('input', { bubbles: true }));
    },
    change(node, twin) { if (!isChoice(node)) twin.dispatchEvent(new Event('change', { bubbles: true })); else if (twin.checked !== node.checked) twin.click(); },
    focusout(node, twin) { twin.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); },
    keydown(node, twin, { key, code, shiftKey, ctrlKey, altKey, metaKey }) { twin.dispatchEvent(new KeyboardEvent('keydown', { key, code, shiftKey, ctrlKey, altKey, metaKey, bubbles: true, cancelable: true })); },
    // With a button in the form, the browser has pressed that one.
    submit(node, twin, { submitter }) { if (!submitter && node.ownerDocument.activeElement.matches('input')) twin.requestSubmit(); },
    close(node, twin) { if (twin.open) twin.close(); },
    scroll(node, twin) {
      const [ours, theirs] = [node, twin].map((area) => area.scrollingElement ?? area);
      const part = (at, size, seen) => (ours[at] / (ours[size] - ours[seen] || 1)) * (theirs[size] - theirs[seen]);
      theirs.scrollTo({ top: part('scrollTop', 'scrollHeight', 'clientHeight'), left: part('scrollLeft', 'scrollWidth', 'clientWidth'), behavior: 'instant' });
    },
  };

  /** Only what a person does counts, and only in the phone they use. What it sets off in the others does not come back. */
  function listen(frame) {
    const phone = frame.node.contentWindow;
    const on = (type, action) => phone.addEventListener(type, (event) => { if (event.isTrusted) action(event); }, { capture: true, passive: true });
    for (const type of ['pointerdown', 'touchstart', 'wheel', 'keydown']) on(type, () => { leader = frame; });
    for (const type of Object.keys(AGAIN)) {
      on(type, (event) => {
        if (frame !== leader) return;
        const node = type === 'click' ? event.target.closest(CONTROL) ?? event.target : event.target;
        if (type === 'click') tick(event.target);
        for (const other of frames) {
          const twin = other !== leader && other.place && twinOf(node, other.node.contentDocument);
          if (twin) AGAIN[type](node, twin, event);
        }
        compareSoon();
      });
    }
  }

  /** Where one system has something else at that place, the others are led to where the phone in use has gone, once. */
  let comparing;
  const compareSoon = () => { clearTimeout(comparing); comparing = setTimeout(compare, 300); };
  function compare() {
    const standsAt = (frame) => { const { screen, state, theme, lang } = inside(frame).view; return format({ screen, state, theme, lang }); };
    for (const frame of frames) {
      if (frame === leader || !frame.place || !leader.place) continue;
      const wanted = standsAt(leader);
      if (standsAt(frame) === wanted) frame.led = null;
      else if (frame.led !== wanted) { frame.led = wanted; inside(frame).go(wanted, { replace: true }); }
    }
  }

  // ---------------------------------------------------------------------------------------------- the flow and its next step

  const pressesOf = (step) => [step?.how.press ?? []].flat();
  /** Nothing is pressed in this step and it leads nowhere else: something happens by itself, or somebody only writes. */
  const stays = (step) => !step.how.press && step.place === flow.steps[flow.steps.indexOf(step) + 1]?.place;
  const writes = (step) => stays(step) && !step.how.outside && !!step.how.type;
  /** Has somebody done a part of the presses that this step names? Between two of them the phone may stand anywhere. */
  const started = () => left.length < pressesOf(flow?.steps[at]).length;

  /** From here on this step is the next one. */
  function stand(i) {
    at = i;
    left = pressesOf(flow?.steps[at]);
    unring();
    note.textContent = '';
    draw();
    keepInView();
  }
  const keepInView = () => { for (const { item, name, steps } of list) if (item === flow) for (const row of [name, steps[at]]) row?.scrollIntoView({ block: 'nearest' }); };

  /** The next step follows from where the phone stands: one further, back to an earlier one, or further ahead. */
  function follow() {
    if (!flow || flow.steps[at].place === leader.place) return;
    const isHere = (step) => step.place === leader.place;
    const { steps } = flow;
    const earlier = steps.findLastIndex((step, i) => i < at && isHere(step));
    const found = steps[at + 1] && isHere(steps[at + 1]) ? at + 1 : earlier >= 0 ? earlier : steps.findIndex(isHere);
    if (found >= 0) stand(found);
    else if (started() && (ringed() || note.textContent)) ringNow(); // the next press of this step is here, or comes
  }

  /** Opens a flow at its beginning. Every flow counts on a prototype that nobody has used yet. */
  function openFlow(next) {
    flow = next;
    stand(0);
    if (flow) openFrames(flow.steps[0].route);
  }

  function goToStep(i) { lead(flow.steps[i].route); stand(i); }

  /** A step that names its presses and stays where it is, is done with the last of them. */
  function tick(target) {
    if (!left.length || (leader.place !== flow.steps[at].place && !started())) return;
    // A form that still lacks something refuses, so nothing is done yet.
    const button = target.closest('button,input');
    if (button?.type === 'submit' && button.form?.matches(':invalid')) return;
    const doc = leader.node.contentDocument;
    const done = left.findIndex((words) => { const control = named(doc, words); return [control, control?.control, ...(control?.labels ?? [])].some((node) => node?.contains(target)); });
    if (done < 0) return;
    const [pressed] = left.splice(done, 1);
    if (left.length) { if (ringed()) ringNow(); return; }
    if (flow.steps[at + 1].place === leader.place) stand(at + 1);
    else left = [pressed]; // until the phone has moved: a form may still want something
  }

  // ---------------------------------------------------------------------------------------------- show me where

  // The control that leads on is found by the rules of `check` (scripts/lib/walk.mjs).
  const clean = (text) => (text ?? '').replace(/[\u2060\u200b]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const nameOf = (node) => clean(node.getAttribute('aria-label') || [...(node.labels ?? [])].map((label) => label.innerText).join(' ') || node.innerText || node.title || node.placeholder);
  const usable = (node) => node.checkVisibility({ visibilityProperty: true }) && !node.closest('[inert]') && !node.matches(':disabled,[aria-disabled=true]');
  /** What can be used now: the open dialog alone, or the whole screen. */
  const scope = (doc) => [...doc.querySelectorAll('dialog[open]')].at(-1) ?? doc.querySelector('[data-screen]:not([hidden])');

  /** The control with these words, or the one a CSS selector names. */
  function named(doc, words) {
    const all = [...scope(doc).querySelectorAll(CONTROL)].filter(usable);
    const best = (list) => list.find((node) => !list.some((other) => other !== node && node.contains(other)));
    const control = best(all.filter((node) => nameOf(node) === clean(words))) ?? best(all.filter((node) => nameOf(node).includes(clean(words))));
    if (control) return control;
    try { return [...scope(doc).querySelectorAll(words)].find(usable); } catch { return undefined; }
  }

  const goalOf = (node) => node.dataset.go ?? (node.matches('a[href^="#/"]') ? node.getAttribute('href') : node.type === 'submit' ? node.form?.dataset.go : undefined);

  /** Where this place goes on to by itself, after the wait of its data-after. */
  function after(doc, place) {
    const { screen, state = screenOf(screen)?.states[0] } = parse(place);
    const fits = (node) => { for (let up = node; up; up = up.parentElement) if (up.dataset.when && !up.dataset.when.split(/[\s,]+/).includes(state)) return false; return true; };
    const node = [...doc.querySelectorAll(`[data-screen="${CSS.escape(screen)}"] [data-after]`)].find(fits);
    return node && placeOf(node.dataset.after.trim().split(/\s+/)[1]);
  }

  /** The control that leads to the next step: the one the step names, or one that goes there, at once or after a wait. */
  function wayOn(doc) {
    if (left.length) return named(doc, left[0]);
    const wanted = flow.steps[at + 1].place;
    const ways = [...scope(doc).querySelectorAll('a[href^="#/"],[data-go]:not(form),button,input[type=submit]')].filter((node) => usable(node) && goalOf(node) && goalOf(node) !== 'back');
    const reaches = (node) => { for (let place = placeOf(goalOf(node)), i = 0; place && i < 4; place = after(doc, place), i += 1) if (place === wanted) return true; return false; };
    return ways.find((node) => placeOf(goalOf(node)) === wanted) ?? ways.find(reaches);
  }

  const ringed = () => frames.some((frame) => frame.ringed);
  function unring() { for (const frame of frames) { frame.ringed = null; frame.ring.hidden = true; } }
  /** What gets the ring in this phone. A field that is drawn by its label has no size of its own. */
  function target(frame) {
    const control = wayOn(frame.node.contentDocument);
    return control && (control.getBoundingClientRect().width > 1 ? control : control.labels?.[0] ?? control);
  }

  /** Leads whoever has walked away from the step back to where it begins. */
  function backToStep() {
    const step = flow.steps[at];
    if (leader.place === step.place || (started() && leader.place && wayOn(leader.node.contentDocument))) return;
    left = pressesOf(step);
    lead(step.route);
  }

  /**
   * Does something as soon as every phone stands where the one in use stands: a phone needs a while to open, and a script
   * of the prototype a moment to draw. If the step has gone on by itself until then, there is nothing left to do.
   */
  function soon(action, tries = 20) {
    const step = flow.steps[at];
    setTimeout(() => {
      if (flow?.steps[at] !== step) return;
      if (frames.some(({ place }) => !place || (tries > 0 && place !== leader.place))) soon(action, tries - 1); else action();
    }, 60);
  }

  /** Rings the control that leads on, in every phone. */
  const ringNow = () => soon(() => {
    for (const frame of frames) { frame.ringed = target(frame); if (frame.ringed) bringIntoView(frame.ringed); }
    note.textContent = ringed() ? '' : whole(say(inside(leader).waiting().length ? 'guide.alone' : 'guide.nothing'));
    cancelAnimationFrame(holding);
    hold();
    draw();
  });
  function showWhere() { backToStep(); ringNow(); }

  /** Types in every phone what the step says: nobody has to invent a card number, or to know the code from the email. */
  function fillIn() {
    backToStep();
    soon(() => {
      for (const [name, value] of Object.entries(flow.steps[at].how.type)) {
        for (const { node } of frames) {
          const fields = [...scope(node.contentDocument).querySelectorAll('input,select,textarea')].filter(usable);
          const field = fields.find((one) => [one.id, one.name].includes(name) || nameOf(one) === clean(name)) ?? fields.find((one) => nameOf(one).includes(clean(name)));
          if (!field) continue;
          if (isChoice(field)) { if (field.checked !== !!value) field.click(); continue; }
          const option = [...field.options ?? []].find((one) => [one.value, one.text.trim()].includes(String(value))); // the words in a list, or their value
          if (field.type === 'file') { const files = new DataTransfer(); files.items.add(new File(['-'], String(value))); field.files = files.files; } else if (option || !field.options) field.value = option ? option.value : value;
          for (const type of ['input', 'change']) field.dispatchEvent(new Event(type, { bubbles: true }));
        }
      }
      if (writes(flow.steps[at])) stand(at + 1); else ringNow();
    });
  }

  function bringIntoView(node) {
    const box = node.getBoundingClientRect();
    const hit = node.ownerDocument.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    if (hit && (node.contains(hit) || hit.contains(node))) return;
    node.scrollIntoView({ block: 'center', inline: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }

  /** The ring stays on its control while the screen moves, and when a script draws the control again. */
  let holding;
  function hold() {
    for (const frame of frames) {
      if (frame.ringed && !frame.ringed.isConnected) frame.ringed = target(frame);
      const box = frame.ringed?.checkVisibility() ? frame.ringed.getBoundingClientRect() : null;
      frame.ring.hidden = !box;
      if (!box) continue;
      const [space, corner] = [6, parseFloat(getComputedStyle(frame.ringed).borderRadius) || 0];
      const [x, y] = [Math.max(2, box.left - space), Math.max(2, box.top - space)];
      const [right, bottom] = [Math.min(frame.node.clientWidth - 2, box.right + space), Math.min(frame.node.clientHeight - 2, box.bottom + space)];
      Object.assign(frame.ring.style, { left: `${x}px`, top: `${y}px`, width: `${right - x}px`, height: `${bottom - y}px`, borderRadius: `${Math.max(6, corner) + space}px` });
    }
    if (ringed()) holding = requestAnimationFrame(hold);
  }

  // ---------------------------------------------------------------------------------------------- the panel

  /** A question with one answer, as radio buttons of the browser: the arrow keys and every screen reader know them. */
  function choice(name, options, action) {
    const inputs = options.map(([value]) => el('input', { type: 'radio', name, value, onchange: () => action(value) }));
    return { inputs, labels: options.map(([, words], i) => el('label', {}, inputs[i], el('span', {}, words))), set(value) { for (const input of inputs) input.checked = input.value === value; } };
  }
  const group = (heading, ...children) => { const box = el('div', {}, ...children); box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-labelledby', heading.id); return box; };

  const where = el('button', { className: 'where', onclick: showWhere }, say('guide.where'));
  const fill = el('button', { onclick: fillIn }, say('guide.fill'));
  const happen = el('button', { onclick: () => goToStep(at + 1) }, say('guide.happen'));
  const note = el('p');
  note.setAttribute('role', 'status');
  const help = el('div', { className: 'help' }, where, fill, happen, note);

  const list = flows.map((item) => {
    const name = el('button', { onclick: () => openFlow(item === flow ? undefined : item) }, el('span', {}, item.name));
    const steps = item.steps.slice(0, -1).map((step, i) => el('li', {}, el('button', { onclick: () => goToStep(i) }, el('span', {}, step.words ?? screenOf(parse(item.steps[i + 1].route).screen)?.title ?? ''))));
    return { item, name, steps, all: el('ol', {}, ...steps) };
  });

  const whatIf = { heading: el('h2', { id: 'whatif' }, say('guide.whatif')), title: el('span'), box: el('section') };

  const nameOfLanguage = (code) => {
    let name = OWN_NAMES[code.split('-')[0]];
    try { name ??= new Intl.DisplayNames([code], { type: 'language' }).of(code); } catch { name = code; } // "en_GB" is no language code
    return name[0].toLocaleUpperCase() + name.slice(1);
  };
  const change = (name) => (value) => {
    look[name] = value;
    if (name === 'size') frames.filter(({ place }) => place).forEach(enlarge); else lead(leader.place ?? leader.node.dataset.route, { replace: true });
  };
  const looks = [
    ['theme', el('h2', { id: 'look' }, say('guide.look')), [['light', say('guide.light')], ['dark', say('guide.dark')]]],
    ['size', el('span', { id: 'size' }, say('guide.size')), [['normal', say('guide.normal')], ['large', say('guide.large')]]],
    ...(languages.length > 1 ? [['lang', el('span', { id: 'language' }, say('guide.language')), languages.map((code) => [code, nameOfLanguage(code)])]] : []),
  ].map(([name, heading, options]) => ({ name, heading, ...choice(name, options, change(name)) }));

  /** The large text of `check`: 200 % for everything that is measured in rem. */
  function enlarge({ node: { contentDocument: doc } }) {
    doc.getElementById('guide-size')?.remove();
    if (look.size === 'large') doc.head.append(Object.assign(doc.createElement('style'), { id: 'guide-size', textContent: 'html{font-size:200%!important}' }));
  }

  /** Brings the panel up to date: the flow with its steps, the states of the open screen, the look. */
  function draw() {
    const held = root.activeElement;
    for (const { item, name, steps, all } of list) {
      const open = item === flow;
      name.setAttribute('aria-expanded', String(open));
      all.hidden = !open;
      steps.forEach((step, i) => {
        step.className = open && i < at ? 'done' : '';
        if (open && i === at) step.firstChild.setAttribute('aria-current', 'step'); else step.firstChild.removeAttribute('aria-current');
      });
      if (!open) continue;
      const [step, next] = [item.steps[at], item.steps[at + 1]];
      const unpressed = !!next && (step.how.outside || stays(step));
      if (!next) help.remove(); else if (help.parentNode !== steps[at]) steps[at].append(help);
      where.hidden = unpressed;
      fill.hidden = !next || step.how.outside || !step.how.type;
      happen.hidden = (!unpressed || writes(step)) && !note.textContent;
    }
    // The buttons go along with the step, and so does the focus that was on one of them.
    if (help.contains(held) && (held.hidden || root.activeElement !== held)) (help.isConnected ? [where, happen, fill].find((button) => !button.hidden) : list.find(({ item }) => item === flow)?.name)?.focus();

    const { screen, state } = parse(leader?.place ?? from);
    const { title, states = [] } = screenOf(screen) ?? {};
    if (whatIf.screen !== screen) {
      const options = [...states].sort((a, b) => (b === 'ready') - (a === 'ready')).map((name) => [name, say(`state.${name}`) ?? name.replaceAll('-', ' ')]);
      Object.assign(whatIf, { screen, ...choice('state', options, (name) => lead(format({ screen: whatIf.screen, state: name }), { replace: true })) });
      whatIf.title.textContent = whole(title ?? '');
      whatIf.box.replaceChildren(el('div', { className: 'head' }, whatIf.heading, whatIf.title), group(whatIf.heading, ...whatIf.labels));
      whatIf.box.hidden = states.length < 2;
    }
    whatIf.set(state ?? states[0]);
    for (const { name, set } of looks) set(look[name]);
  }

  function show(open) { panel.hidden = !open; opener.hidden = open; }
  const close = el('button', { className: 'quiet', onclick: () => { show(false); opener.focus(); } }, say('guide.close'));
  const opener = el('button', { className: 'opener', onclick: () => { show(true); close.focus(); } }, say('guide.open'));
  const panel = el('aside', {},
    el('header', {}, el('div', { className: 'head' }, el('h1', {}, document.title), close), el('p', {}, say('guide.about'))),
    el('div', { className: 'middle' },
      el('section', { hidden: !flows.length },
        el('div', { className: 'head' }, el('h2', {}, say('guide.try')), el('button', { className: 'quiet', onclick: () => { stand(0); openFrames(flow?.steps[0].route ?? begin); } }, say('guide.again'))),
        ...list.flatMap(({ name, all }) => [el('h3', {}, name), all])),
      whatIf.box),
    el('footer', {}, ...looks.flatMap(({ heading, labels }) => [heading, group(heading, ...labels)])));
  panel.setAttribute('aria-label', say('guide.open'));
  // In a narrow window the panel lies over the phones: whoever has chosen something to see there wants to see it.
  panel.addEventListener('click', ({ target, detail }) => { if (detail && innerWidth < 1000 && target.closest('li,section label')) show(false); });
  const stage = el('main');

  const root = el('div').attachShadow({ mode: 'open' });
  const page = el('div', { className: 'page', lang: known['guide.try'] || strings[first]?.['guide.try'] ? first : 'en' }, ...(alone ? [stage] : [panel, stage, opener]));
  page.dir = /^(ar|fa|he|ur|ps)/.test(page.lang) ? 'rtl' : 'ltr';
  root.append(el('style', { textContent: style() }), page);
  document.documentElement.style.cssText = document.body.style.cssText = 'margin:0;padding:0;height:100%;overflow:hidden;background:#e9ebee';
  document.body.replaceChildren(root.host);
  show(opened);
  stand(0);
  openFrames(from);
  new ResizeObserver(layout).observe(stage);
  new ResizeObserver(keepInView).observe(panel.querySelector('section'));

  // ---------------------------------------------------------------------------------------------- how it looks

  /**
   * A quiet instrument that nobody takes for a part of the design: a very light grey, so that it is not the sidebar of a
   * white website, thin lines, and one colour for the ring and the focus.
   */
  function style() {
    return `
      :host{all:initial}
      *{box-sizing:border-box;margin:0;padding:0} [hidden]{display:none!important}
      .page{--mark:#0a66d8;--panel:#f6f7f8;--line:#dfe3e7;--quiet:#59636e;position:fixed;inset:0;display:flex;font:14px/1.45 system-ui,var(--font-body,sans-serif);color:#1f2328;color-scheme:light;overflow-wrap:break-word}
      .page:lang(my),.page:lang(km),.page:lang(lo),.page:lang(th){line-height:1.8}
      button,input{font:inherit;color:inherit} button{background:none;border:0;border-radius:6px;min-height:32px;text-align:start;cursor:pointer}
      :focus-visible{outline:2px solid var(--mark);outline-offset:1px}
      aside{flex:none;width:clamp(304px,24vw,340px);display:flex;flex-direction:column;background:var(--panel);border-inline-end:1px solid #d0d5da}
      header,section,footer{padding:16px 20px} section+section:not([hidden]),footer{border-top:1px solid var(--line)}
      .middle{flex:1;min-height:0;display:flex;flex-direction:column;border-top:1px solid var(--line)} .middle section{overflow-y:auto} .middle section+section{flex:none;max-height:46%}
      .head{display:flex;align-items:baseline;justify-content:space-between;gap:12px} .head>span{color:var(--quiet);text-align:end}
      section{padding-top:0;scroll-padding-top:48px} section .head{position:sticky;top:-1px;z-index:1;padding:17px 0 4px;background:var(--panel)}
      h1{font-size:18px;line-height:1.3;font-weight:600} h2{font-size:14px;font-weight:600} h3{font:inherit} header p{color:var(--quiet);margin-top:2px}
      .quiet{flex:none;margin:-5px -8px;padding:0 8px;color:var(--quiet)} .quiet:hover,h3 button:hover,li>button:hover,label:hover{background:#e9edf0;color:#1f2328}
      ol{list-style:none;counter-reset:step;padding-bottom:8px}
      h3 button,li>button{display:grid;grid-template-columns:20px minmax(0,1fr);align-items:baseline;width:calc(100% + 16px);margin-inline:-8px;padding:5px 8px}
      h3 button[aria-expanded=true]{font-weight:600}
      h3 button::before{content:"";width:6px;height:6px;border:solid var(--quiet);border-width:0 1.5px 1.5px 0;transform:translateY(-2px) rotate(-45deg)} h3 button[aria-expanded=true]::before{transform:translateY(-3px) rotate(45deg)}
      li{counter-increment:step;padding-inline-start:20px} li>button::before{content:counter(step);color:var(--quiet);font-weight:400}
      .done>button{color:var(--quiet)} .done>button::before{content:"";width:5px;height:9px;border:solid var(--quiet);border-width:0 1.5px 1.5px 0;transform:translate(1px,-1px) rotate(40deg)}
      [aria-current]{font-weight:600}
      .help{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:2px 0 10px 20px} .help p{flex-basis:100%;color:var(--quiet)} .help p:empty{display:none}
      .help button{display:inline-flex;align-items:center;gap:8px;padding:0 12px;border:1px solid #b9c0c8;background:#fff} .help button:hover,.opener:hover{background:#f1f3f5}
      .where::before{content:"";width:12px;height:12px;border:2px solid var(--mark);border-radius:50%}
      label{display:flex;align-items:baseline;gap:8px;min-height:32px;padding:5px 8px;border-radius:6px;cursor:pointer} label input{flex:none;width:15px;height:15px;accent-color:#1f2328;transform:translateY(2px)}
      section [role=radiogroup]{margin:0 -8px} section label span::first-letter{text-transform:uppercase}
      footer{display:grid;grid-template-columns:auto minmax(0,1fr);gap:0 10px;align-items:baseline;padding-block:10px} footer [role=radiogroup]{display:flex;flex-wrap:wrap;gap:0 4px;margin-inline-end:-10px} footer label{gap:6px;padding-inline:4px}
      main{position:relative;flex:1;min-width:0;display:flex;flex-wrap:wrap;justify-content:center;align-content:center;align-items:flex-end;gap:40px;overflow:hidden;background:#e9ebee}
      figure{flex:none;width:calc((var(--width) + 2*var(--edge))*var(--scale))}
      .device{position:relative;width:calc(var(--width) + 2*var(--edge));height:calc(var(--height) + 2*var(--edge));padding:var(--edge);margin-bottom:calc((var(--height) + 2*var(--edge))*(var(--scale) - 1));transform:scale(var(--scale));transform-origin:0 0;border-radius:calc(var(--round) + var(--edge));background:#17191d;box-shadow:0 0 0 1px #3a3e45,0 16px 40px rgb(23 25 29/.18)}
      figure{--round:28px} .ios{--round:62px} iframe{display:block;width:100%;height:100%;border:0;border-radius:var(--round);background:#fff;visibility:hidden} .stands iframe{visibility:visible}
      figcaption{padding-top:10px;font-size:13px;line-height:22px;text-align:center;color:var(--quiet)}
      .device::after{content:"";position:absolute;inset:calc(var(--edge) + 2px);border-radius:calc(var(--round) - 2px);box-shadow:0 0 0 5px #17191d;pointer-events:none}
      .fills{display:block} .fills figure{--round:0px;width:100%} .fills .device{background:#fff;box-shadow:none} .fills .device::after{content:none}
      .glass{position:absolute;inset:var(--edge);border-radius:var(--round);overflow:hidden;pointer-events:none}
      .glass i{position:absolute;border:calc(3px/var(--scale)) solid var(--mark);box-shadow:0 0 0 calc(2px/var(--scale)) #fff,inset 0 0 0 calc(2px/var(--scale)) #fff;animation:here .5s ease-out 2}
      @keyframes here{from{transform:scale(1.12);opacity:.2}} @media (prefers-reduced-motion:reduce){.glass i{animation:none}}
      .opener{position:absolute;inset-block-end:12px;inset-inline-start:12px;padding:0 14px;border:1px solid #b9c0c8;background:#fff}
      @media (max-width:999px){aside{position:absolute;inset-block:0;inset-inline-start:0;z-index:1;width:min(340px,100%);box-shadow:0 0 40px rgb(23 25 29/.2)} .opener{inset:40% 8px auto auto}}
      @media (pointer:coarse){h3 button,li>button,label{padding-block:12px} .help button,.quiet,.opener{min-height:44px} .quiet{margin-block:-11px}}
      @media (max-height:560px){aside{overflow-y:auto} .middle{flex:none;overflow:visible}}`;
  }
};
