// Reads and presses the parts that are not made by React Native itself: @expo/ui (SwiftUI and Compose), native tabs, buttons and menus of the header, menus of a Link.
// Every such part is only a name with properties here. So the rules go by the property that hides it and by the event that a person causes.
const { phone } = globalThis, flat = (style) => require('react-native').StyleSheet.flatten(style) ?? {};
const PRESS = /^on(ButtonPress(ed)?|ItemPressed|NativeClick|SurfaceClick|IsOnChange|CheckedChange|Selected|IsExpandedChange|ExpandedChange)$/;
const OTHER = /^on(?!Focus|Global|Layout|Window|Scroll|PageScroll|Visibility|Available|Responsive)\w*(Changed?|Selected|Delete|Move|Refresh|Search|Scanned)$/; // what else a person can cause
const isOpen = (tab) => tab.isFocused ?? tab.pointerEvents !== 'none'; // native tabs: all pages are there at once
const typed = new WeakMap(); // the text of fields that keep it on the native side only
const label = (one) => one.title || one.accessibilityLabel || one.label || '';

exports.seen = ({ props: p, children }) => { // the children that can be seen. Of a closed part (isPresented, isExpanded) that is only what opens it
  const closed = p.isPresented === false || p.isExpanded === false;
  return children.filter(({ type, props: c = {} }) => (!closed || /^(trigger|label|header|footer)$/.test(c.name))
    && c.hidden !== true && c.visible !== false && flat(c.style).display !== 'none' && (c.expanded !== false || !!c.onExpandedChange) && (!/TabsScreen/.test(type) || isOpen(c)));
};
exports.shut = ({ props: p }) => (flat(p.style).pointerEvents ?? p.pointerEvents) === 'none' || !!p.modifiers?.some?.((one) => one.disabled); // nothing in it can be pressed
exports.covers = ({ props: p }) => p.isPresented === true || /^(AlertDialog|ModalBottomSheet|DatePickerDialog|DateRangePickerDialog|TimePickerDialog)View$/.test(p.part); // a dialog or a sheet over the page
exports.close = ({ type, props: p }) => { // Back on Android, a swipe down on iPhone
  if (require('react-native').Platform.OS === 'ios' && (p.part === 'AlertView' || (type === 'Modal' && !p.allowSwipeDismissal))) return phone.say('   (on iPhone this window closes only by its own buttons)');
  (p.onRequestClose ?? p.onDismissRequest ?? p.onIsPresentedChange)?.({ nativeEvent: { isPresented: false } });
};

// What the part says and how it is pressed. below: the parts in it. button: makes a part that can be pressed. id: tells several buttons of one node apart.
exports.read = (node, below, button) => {
  const { type, props: p, children } = node, pressable = below.filter((one) => one.press), modifier = (test) => p.modifiers?.find?.(test);
  if (p.isPresented === false || /TabsScreen/.test(type)) return below; // its own title cannot be seen
  if (/Switch$/.test(type)) return [button({ on: p.on ?? p.value, native: () => p.onChange({ nativeEvent: { value: !(p.on ?? p.value) } }) })]; // the one of React Native
  // The header of iOS gets its buttons and menus as data
  const item = (one) => (one.type === 'spacing' ? [] : (one.menu ?? one).items ? [{ name: `menu "${label(one)}"` }, ...(one.menu ?? one).items.flatMap(item)]
    : button({ id: label(one), name: one.title, also: one.accessibilityLabel, on: one.state === 'on' || undefined, off: one.disabled, native: one.onPress }));
  if (/HeaderConfig/.test(type)) return [{ name: `title "${p.title ?? ''}"` }, ...[p.headerLeftBarButtonItems, p.headerRightBarButtonItems].flat().filter(Boolean).flatMap(item), ...below];
  if (type === 'NativeLinkPreviewAction' && children.length) return [{ name: `menu "${label(p)}"` }, ...below]; // of a Link: a long press opens it
  // The bar of native tabs: SDK 56 and later, SDK 55 and before
  const select = p.onTabSelected ?? p.onNativeFocusChange;
  if (select) return [...below, ...children.map(({ props: tab }) => button({ id: tab.title, name: `tab ${tab.title}`, also: tab.title, on: isOpen(tab) || undefined, native: () => select({ nativeEvent:
    { selectedScreenKey: tab.screenKey, tabKey: tab.tabKey, provenance: (p.navStateRequest?.baseProvenance ?? 0) + 1, actionOrigin: 'user' } }) }))];
  // A field of @expo/ui, which can keep its text in an object of the phone (see packages.js), and the search of the header
  if (/SearchBar|TextField|SecureField/.test(`${type} ${p.part}`)) {
    const kept = phone.texts?.get(p.text ?? p.value), told = p.onTextChange ?? p.onValueChange ?? p.onQueryChange ?? p.onChangeText;
    const fill = (text) => { typed.set(node, text); kept?.setValue({ value: text }); told?.({ nativeEvent: { value: text, text, selection: { start: text.length, end: text.length } } }); };
    return [button({ ...(p.placeholder && { name: p.placeholder }), field: true, off: p.readOnly || p.enabled === false, text: kept?.getValue() ?? typed.get(node) ?? p.defaultValue ?? '', fill })];
  }
  // Buttons, switches, rows
  const event = Object.keys(p).find((key) => p[key] && PRESS.test(key)), tap = modifier((one) => one.eventListener && /tap|click|select|toggle/i.test(one.$type));
  const on = p.isOn ?? p.selected ?? p.checked ?? p.isExpanded ?? p.expanded ?? (typeof p.value === 'boolean' ? p.value : tap?.value ?? tap?.selected ?? below.find((one) => 'shows' in one)?.shows);
  if ((p.nativeClickable ?? p.clickable) === false && !tap) return [...below, { shows: on }]; // a switch or radio button that only shows the state, the row around it takes the press
  const off = p.disabled || p.enabled === false || tap?.enabled === false || exports.shut(node);
  const press = event ? () => p[event]({ nativeEvent: { isOn: !on, value: !on, checked: !on, isExpanded: !on, expanded: !on } }) : () => tap.eventListener({ event: 'click' });
  if (p.isExpanded === true) { // an open group, its first words are its name
    const title = label(p) ? undefined : below.find((one) => one.name);
    return [button({ name: title?.name ?? label(p), on, off, native: press }), ...below.filter((one) => one !== title)];
  }
  if (p.onExpandedChange) { // a field with a menu
    const field = below.find((one) => one.field), chosen = node.queryAll((one) => one.props.selected === true)[0]?.queryAll((one) => one.props.text)[0]?.props.text;
    return [button({ name: `${field?.name ?? ''} ${chosen ?? field?.text ?? ''}`, on, off, native: press }), ...pressable.filter((one) => one !== field)];
  }
  if (event || tap) return [button({ on, off, native: press }), ...pressable];
  // The choices of a picker on iOS
  const tag = modifier((one) => one.$type === 'tag');
  if (tag) return [{ name: p.text ?? below.map((one) => one.name).join(' '), tag }];
  if (p.part === 'PickerView') return below.map((one) => (one.tag ? button({ id: one.name, name: one.name, on: one.tag.tag === p.selection, native: () => p.onSelectionChange({ nativeEvent: { selection: one.tag.tag } }) }) : one));
  // SwiftUI closes a question as soon as one of its buttons is pressed
  if (p.isPresented && /^(Alert|ConfirmationDialog)View$/.test(p.part)) return [{ name: label(p) }, ...below.map((one) => (one.native ? { ...one, native: () => { one.native(); p.onIsPresentedChange?.({ nativeEvent: { isPresented: false } }); } } : one))];
  // Everything else is named with the events it knows, for tell()
  const events = /^ViewManagerAdapter|^RNC/.test(type) && !/^List/.test(p.part) ? Object.keys(p).filter((key) => p[key] && OTHER.test(key) && key !== 'onIsPresentedChange') : [];
  if (events.length) return [{ name: `<${[p.part ?? type, label(p), p.selection ?? p.initialDate ?? p.value].filter((one) => one || one === 0).join(' ')}: ${events.join(', ')}>` }, ...below];
};
