/**
 * What every control owes people, whoever draws it: a name, room for the finger, an answer to the touch, a way out with
 * Back; and what an app may ask of people, and when. native-parts.mjs calls these readers for every file and settles at
 * the end what only the whole project can say. A place is given only where the file itself proves the point: a size that
 * comes from another file, a spread or a variable that may hold a name keeps a line silent.
 */
import { ANDROID_ONLY, BOTH, IOS, attribute, closing, componentsOf, each, expressionEnd, has, isOff, systemsAt, valueOf, wholeCall } from './native-source.mjs';

/** Same shape as SIGNALS in native-parts.mjs: weight, systems, what was found, why it matters, how to see it, who says so. */
export const DUTIES = {
  'modal-no-back': [3, 'android', 'A Modal without onRequestClose', 'Back is handed to onRequestClose and to nothing else: without it the button is dead while the Modal is open.',
    'Android: open it and press Back. Does it close?', 'React Native'],
  'layer-no-back': [3, 'both', 'A layer over the page that is only a View', 'Back does not know about it: it leaves the page underneath, and the layer goes with it.',
    'Open it and go back, by button and by swipe: does only the layer close? VoiceOver, TalkBack: can the page behind it be reached?', 'React Native, own reading'],
  'icon-no-name': [3, 'both', 'A button with only a picture, and no name', 'A screen reader says "button" and nothing more, or reads the name of a file.',
    'VoiceOver, TalkBack: go to the button. Does it say what it does?', 'WCAG 4.1.2'],
  'login-one-way': [3, 'ios', 'Sign-in with Google, Facebook or the like, and none that can hide the e-mail address',
    'App Review 4.8 asks for an equal second way that takes only name and e-mail address and can keep the address private. Sign in with Apple does that.',
    'Read the exceptions in 4.8: own accounts only, an existing school or company account, an official ID, a client for that very service.', 'Apple, App Review 4.8'],
  'account-no-delete': [3, 'both', 'People get an account here, and nothing in the code deletes one',
    'App Review 5.1.1(v) asks for the deletion inside the app; Google Play asks for it too, and for a web page besides.',
    'Look in the settings of the app: can the account be deleted there, not only paused, and without writing to somebody?', 'Apple, App Review 5.1.1(v); Google Play'],

  'google-login-no-id': [3, 'ios', 'Google sign-in is set up without an iPhone client',
    'On iPhone configure() needs iosClientId or a GoogleService-Info.plist. With neither it reports "failed to determine clientID", and nobody gets in this way.',
    'iPhone: press the Google button. Does the window with the accounts come?', 'source code of google-signin'],
  'push-no-google-file': [3, 'android', 'The address for push messages is fetched, and no google-services.json is named',
    'On Android push runs through Firebase. Without the file the call fails, and if the error is caught, nobody notices that no message ever comes.',
    'Android, a build as for the store: say yes to notifications and send one. Does it come?', 'source code of expo-notifications'],

  'small-touch': [2, 'both', 'A button under 44 x 44, and nothing makes its area larger', 'Apple asks for 44 x 44 pt, Google for 48 x 48 dp. hitSlop helps only as far as the next button.',
    'Tap it ten times with the thumb while walking: how often does nothing happen, or the neighbour answer?', 'Apple, Google'],
  'safe-area-number': [2, 'both', 'The space for the clock or the home bar as a fixed number', 'It is another number on almost every phone: 20 to 68 at the top, 0 or 34 below. On Android the phone decides.',
    'Open it on the smallest and on the tallest phone, and on Android with three buttons: something under the clock, or an empty strip?', 'Apple, Google'],
  'lower-bar-no-room': [2, 'both', 'A bar at the lower edge that leaves no room for the home line',
    'The line of an iPhone needs 34 pt, the gesture line of Android 24 dp and its three buttons 48 dp. Below that the button of the bar lies under them. With a tab bar underneath it is fine.',
    'iPhone without a home button, Android with three buttons: is the whole button free?', 'Apple, Google'],
  'no-answer-to-touch': [2, 'both', 'A button that does not answer the finger', 'It shows nothing by itself when it is pressed: no ripple, no dimming. People think it did not work and press again.',
    'Press and hold: does anything change?', 'Apple, Google'],
  'tap-lost': [2, 'both', 'The first tap in a form only closes the keyboard', 'A ScrollView lets no tap through while the keyboard is open, unless keyboardShouldPersistTaps says so: every button has to be pressed twice.',
    'Type in the last field, then press the button once: does it act?', 'React Native'],
  'code-no-autofill': [2, 'both', 'A field for a code from a message that does not say what it is', 'The phone offers the code above the keyboard only if it knows: oneTimeCode on iPhone, sms-otp on Android.',
    'Let a code be sent to you: is it offered above the keyboard, and can it be pasted?', 'Apple, Google'],
  'permission-at-start': [2, 'both', 'A permission is asked for as soon as the app starts', 'Nobody knows yet what it is for, so many refuse, and iPhone asks only once.',
    'Delete the app, install it again and open it: does a question come before anything was seen?', 'Apple, Google'],
  'permission-own-page': [2, 'ios', 'An own page before the permission question that says "Allow", or lets people out',
    'iPhone wants one button there, "Continue" or "Next", and it always leads to the question. Android wants the opposite: a way out.',
    'iPhone: is there one button only, and does the system\'s question follow it?', 'Apple'],
  'photo-permission': [2, 'both', 'The whole photo library is asked for, to pick a picture', 'The picker of the system needs no permission: it hands over only what was chosen.',
    'Take the permission out: can a picture still be chosen?', 'Expo, Google'],
  'tap-not-button': [2, 'both', 'A tap on something that is no button', 'A screen reader does not say that it can be pressed, and nothing shows the press.',
    'VoiceOver, TalkBack: is it called a button?', 'Apple, own reading'],

  'row-arrows': [1, 'android', 'Arrows at the end of the rows', 'The mark of an iPhone list. Google: indicators are not used on lists, to keep visual noise to a minimum.',
    'Put the list next to one in the phone\'s settings.', 'Google'],
  'theme-choice-start': [1, 'both', 'People can choose light or dark in the app, and the start screen follows the phone',
    'Whoever chose light on a dark phone sees a dark page at every start, then a light one. Android 12 and later can be told (UiModeManager.setApplicationNightMode); on iPhone only a soft change helps.',
    'Set the phone to dark and the app to light, close the app and open it: does it flash?', 'Google, own reading'],
  'floating-on-iphone': [1, 'ios', 'A round button that floats over the page', 'It is the mark of Android. On iPhone the main action stands in a bar or in a prominent tab.',
    'Would it fit into the bar?', 'own reading of Apple\'s guidelines'],
};

// ---- styles of React Native: which numbers a control really has

/** Every StyleSheet.create of a file: its name, and for each style the range of its object. */
function sheetsOf(f) {
  if (f.sheets) return f.sheets;
  f.sheets = new Map();
  for (const m of f.code.matchAll(/\bStyleSheet\s*\.\s*create\s*(?:<[^()]*>)?\(\s*\{/g)) {
    const open = m.index + m[0].length - 1, stop = closing(f.code, open), rules = new Map();
    const name = /\b(?:const|let|var)\s+([\w$]+)[^;]*$/.exec(f.code.slice(Math.max(0, m.index - 200), m.index))?.[1] ?? '';
    for (let i = open + 1; i < stop;) {
      const key = /^[\s,]*([\w$]+)\s*:\s*/.exec(f.code.slice(i, i + 200)), from = i + (key?.[0].length ?? 0);
      const end = Math.min(expressionEnd(f.code, from, ','), stop);
      if (key && f.code[from] === '{') rules.set(key[1], [from, end]);
      i = end + 1;
    }
    f.sheets.set(name, rules);
  }
  return f.sheets;
}

/** The parts of an array, an object or a list of arguments: [from, to] of each, brackets left out. */
function partsOf(code, open) {
  const stop = closing(code, open), out = [];
  for (let i = open + 1; i < stop;) {
    const end = Math.min(expressionEnd(code, i, ','), stop), from = i + (/^\s*/.exec(code.slice(i, end))[0].length);
    if (from < end) out.push([from, end]);
    i = end + 1;
  }
  return out;
}

/** The objects behind a style attribute that always count. `open`: something in it cannot be read here, so its numbers may be others. */
function rulesOf(f, el) {
  const attr = attribute(el, 'style');
  if (!attr) return { rules: [], names: [], open: Boolean(attribute(el, 'className') ?? attribute(el, '...')) };
  const { code } = f, rules = [], names = [];
  let unread = Boolean(attribute(el, '...') ?? attribute(el, 'className'));
  const read = (from, to) => {
    const arrow = /^\s*(?:\([^()]*\)|[\w$]+)\s*(?::[^=]+)?=>\s*/.exec(code.slice(from, to));
    if (arrow) {
      const body = from + arrow[0].length, back = code[body] === '{' ? /\breturn\b/.exec(code.slice(body, to)) : null;
      read(back ? body + back.index + 6 : body, back ? expressionEnd(code, body + back.index + 6, ';') : to);
      return;
    }
    const start = from + (/^[\s(]*/.exec(code.slice(from, to))[0].length), one = code.slice(start, to).replace(/[\s)]+$/, '');
    if (one[0] === '[') { for (const part of partsOf(code, start)) read(...part); return; }
    if (one[0] === '{') { rules.push([start, closing(code, start) + 1]); return; }
    const m = /^([\w$]+)\s*\.\s*([\w$]+)$/.exec(one);
    if (m?.[1] === 'StyleSheet') { names.push(m[2]); return; }
    if (m) {
      const sheets = sheetsOf(f), rule = sheets.get(m[1])?.get(m[2]) ?? (sheets.size === 1 ? [...sheets.values()][0].get(m[2]) : null);
      names.push(m[2]);
      if (rule) rules.push(rule); else unread = true;
    } else if (/&&|\?|\|\|/.test(one)) {
      // a look for one state, such as `pressed && styles.pressed`: only its size would matter
      for (const [, sheet, key] of one.matchAll(/\b([\w$]+)\.([\w$]+)\b/g)) {
        const rule = sheetsOf(f).get(sheet)?.get(key);
        if (rule && /\b(?:width|height|size|padding\w*|inset|minWidth|minHeight)\s*:/.test(code.slice(...rule))) unread = true;
      }
    } else if (one && !/^(?:null|undefined|false)$/.test(one)) unread = true;
  };
  // the value stands in braces of its own: style={styles.close}
  if (code[attr.from] === '{') read(attr.from + 1, attr.to - 1); else unread = true;
  return { rules, names, open: unread };
}

/** A value in the given objects, the last one wins: a number, a word, or undefined if it is not there. NaN: it is there and cannot be read. */
function styleOf(f, { rules }, ...keys) {
  let found;
  for (const [from, to] of rules) {
    if (f.code[from] !== '{') continue;
    for (const [a, b] of partsOf(f.code, from)) {
      const m = /^([\w$]+)\s*:\s*([\s\S]*)$/.exec(f.text.slice(a, Math.min(b, to)).trim());
      if (!m || !keys.includes(m[1])) continue;
      found = numberOf(f, m[2].trim());
    }
  }
  return found;
}
function numberOf(f, value) {
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value);
  const word = /^['"]([^'"]*)['"]$/.exec(value);
  if (word) return word[1];
  const name = /^[A-Za-z_$][\w$]*$/.exec(value)?.[0], there = name ? new RegExp(`\\bconst\\s+${name.replace(/\$/g, '\\$')}\\s*(?::[^=]+)?=\\s*(-?\\d+(?:\\.\\d+)?)\\s*[;\\n]`).exec(f.code) : null;
  return there ? Number(there[1]) : NaN;
}

// ---- React Native

const BUTTONS = /^(?:Pressable|TouchableOpacity|TouchableHighlight|TouchableWithoutFeedback|TouchableNativeFeedback|RectButton|BorderlessButton|BaseButton)$/;
const ICON_PACKAGE = new RegExp('^(?:@expo/vector-icons|react-native-vector-icons|@react-native-vector-icons/|lucide-react-native|phosphor-react-native|@tabler/icons-react-native|react-native-heroicons'
  + '|expo-symbols$|@fortawesome/react-native-fontawesome|@hugeicons/react-native|iconsax-react-native)');
const IMAGE_PACKAGE = /^(?:react-native|expo-image|react-native-fast-image|@d11\/react-native-fast-image)$/;
const NAMES = new Set(['accessibilityLabel', 'aria-label', 'accessibilityLabelledBy', 'aria-labelledby', 'alt', 'title', 'label', '...']);
const LEAVES = /\b(?:set\w+\s*\(\s*(?:false|null|undefined|''|""|!|\(\s*\w*\s*\)\s*=>\s*!)|(?:on)?(?:[cC]los|[dD]ismiss|[hH]id|[cC]ancel)\w*)/;
const ASKS_FOR = new RegExp('\\brequest\\w*(?:Permissions?|Authorization)\\w*\\s*\\(|\\bPermissionsAndroid\\s*\\.\\s*request\\w*\\s*\\('
  + '|(?<![\\w.])request(?:Multiple|Notifications)?\\s*\\(\\s*\\[?\\s*PERMISSIONS\\b', 'g');
const SAFE = ['useSafeAreaInsets', 'SafeAreaView', 'SafeAreaProvider', 'useSafeAreaFrame', 'SafeAreaInsetsContext', 'initialWindowMetrics', 'getStatusBarHeight', 'statusBarHeight', 'insets'];

const originOf = (el, origin) => origin.get(el.name.split('.')[0]);
const nameIn = (el, origin) => { const one = originOf(el, origin); return el.name.includes('.') ? el.name.slice(el.name.indexOf('.') + 1) : one?.name === 'default' || one?.name === '*' ? el.name : one?.name ?? el.name; };
const isButton = (el, origin) => /^react-native(?:-gesture-handler)?$/.test(originOf(el, origin)?.from ?? '') && BUTTONS.test(nameIn(el, origin));
function isPicture(el, origin) {
  const one = originOf(el, origin);
  if (!one) return false;
  return ICON_PACKAGE.test(one.from) || /\.svg$/.test(one.from) || (IMAGE_PACKAGE.test(one.from) && /^(?:Image|FastImage)$/.test(nameIn(el, origin))) || (one.from.startsWith('.') && /(?:Icon|Svg)$|^Icon(?!Button)/.test(el.name));
}
const insideOf = (f, el) => f.elements.filter((one) => one !== el && one.at >= el.tagEnd && one.at < el.end);
const textOf = (f, attr) => (attr ? f.code.slice(attr.from, attr.to) : '');
const hidden = (f, el) => isOff(valueOf(f, attribute(el, 'accessible'))) || /^['"]no/.test(valueOf(f, attribute(el, 'importantForAccessibility')) ?? '')
  || ['accessibilityElementsHidden', 'aria-hidden'].some((name) => attribute(el, name) && !isOff(valueOf(f, attribute(el, name))));

/** What stands between the tags of an element besides other elements: words, or a variable that may hold some. */
function wordsIn(f, el, inside) {
  let rest = f.source.slice(el.tagEnd, el.end);
  for (const one of inside) rest = rest.slice(0, one.at - el.tagEnd) + ' '.repeat(one.tagEnd - one.at) + rest.slice(one.tagEnd - el.tagEnd);
  rest = rest.replace(/<\/[\w$.:-]*\s*>/g, ' ').replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, ' ');
  if (/\S/.test(rest.replace(/\{[\s\S]*\}/, ' '))) return true;
  // {busy ? <Wheel /> : <Icon />} leaves nothing behind its question; {label} does
  for (const [, body] of rest.matchAll(/\{([\s\S]*)\}/g)) {
    const pieces = body.split(/(\?\?|\?|:|&&|\|\|)/), out = pieces.length === 1 ? pieces : pieces.filter((_, i) => i % 2 === 0 && i > 0);
    if (out.some((piece) => /\S/.test(piece.replace(/[()\s]|\b(?:null|undefined|false)\b/g, '')))) return true;
  }
  return false;
}

/** Width and height a finger can hit, if the file says them; else null. */
function boxOf(f, el, origin) {
  const style = rulesOf(f, el);
  if (style.open) return null;
  const pad = (...keys) => styleOf(f, style, ...keys) ?? 0, content = { w: 0, h: 0 };
  if (isPicture(el, origin)) {
    const size = numberOf(f, valueOf(f, attribute(el, 'size')) ?? '');
    content.w = content.h = size;
  } else {
    const inside = insideOf(f, el), first = inside.filter((one) => one.parent === el);
    if (first.length !== 1 || wordsIn(f, el, inside)) content.w = content.h = NaN;
    else { const box = boxOf(f, first[0], origin); content.w = box?.w ?? NaN; content.h = box?.h ?? NaN; }
  }
  if (['flex', 'flexGrow', 'aspectRatio', 'left', 'inset', 'alignSelf'].some((key) => styleOf(f, style, key) !== undefined && !(key === 'left' && styleOf(f, style, 'right') === undefined))) return null;
  const w = styleOf(f, style, 'width', 'minWidth') ?? content.w + pad('padding', 'paddingHorizontal', 'paddingLeft', 'paddingStart') + pad('padding', 'paddingHorizontal', 'paddingRight', 'paddingEnd');
  const h = styleOf(f, style, 'height', 'minHeight') ?? content.h + pad('padding', 'paddingVertical', 'paddingTop') + pad('padding', 'paddingVertical', 'paddingBottom');
  return Number.isFinite(w) && Number.isFinite(h) ? { w, h } : null;
}
/** How far hitSlop makes a control larger: { w, h }, or null if that cannot be read. */
function slopOf(f, el) {
  const attr = attribute(el, 'hitSlop');
  if (!attr) return { w: 0, h: 0 };
  const value = valueOf(f, attr), one = numberOf(f, value);
  if (Number.isFinite(one)) return { w: 2 * one, h: 2 * one };
  const side = (key) => Number(new RegExp(`\\b${key}\\s*:\\s*(\\d+)`).exec(value)?.[1] ?? 0);
  return /^\{?\s*\w+\s*:\s*\d/.test(value) ? { w: side('left') + side('right'), h: side('top') + side('bottom') } : null;
}

/** For which systems a Pressable answers the finger. */
function answersOn(f, el, origin) {
  if (nameIn(el, origin) !== 'Pressable') return nameIn(el, origin) === 'TouchableWithoutFeedback' ? 0 : BOTH;
  if (['...', 'onPressIn'].some((name) => attribute(el, name)) || /\bactive:/.test(f.text.slice(el.at, el.tagEnd))) return BOTH;
  let on = attribute(el, 'android_ripple') ? ANDROID_ONLY : 0;
  const style = attribute(el, 'style'), body = [[style?.from ?? 0, style?.to ?? 0], [el.tagEnd, el.end]];
  // a style that is only a name may be a function, unless the file shows that it is none
  const name = style && /^\{\s*([\w$]+)\s*\}$/.exec(f.code.slice(style.from, style.to))?.[1];
  if (name && !new RegExp(`\\b(?:const|let)\\s+${name.replace(/\$/g, '\\$')}\\s*(?::[^=]+)?=\\s*(?:(?:React\\.)?useMemo\\s*(?:<[^()]*>)?\\(\\s*\\(\\)\\s*=>\\s*\\(?\\s*)?[\\[{]`).test(f.code)) return BOTH;
  for (const [from, to] of body) {
    const arrow = /(?:\(\s*\{\s*([^{}]*)\}[^()]*\)|\(\s*([\w$]+)[^()]*\)|([\w$]+))\s*=>/.exec(f.code.slice(from, to));
    if (!arrow || (from === el.tagEnd && !/^\s*\{\s*(?:\(|\w+\s*=>)/.test(f.code.slice(from, to)))) continue;
    const start = from + arrow.index + arrow[0].length;
    // ({ pressed: down }) => … or (state) => state.pressed
    const word = arrow[1] ? /\bpressed\s*:\s*([\w$]+)/.exec(arrow[1])?.[1] ?? (/\bpressed\b/.test(arrow[1]) ? 'pressed' : null) : 'pressed';
    if (word) for (const m of f.code.slice(start, to).matchAll(new RegExp(`\\b${word}\\b`, 'g'))) on |= systemsAt(f, start + m.index);
  }
  return on;
}

const SCROLLS = /^(?:Animated\.)?(?:ScrollView|FlatList|SectionList|VirtualizedList|FlashList|LegendList|KeyboardAwareScrollView)$/;
const PLAIN = /^(?:(?:Animated\.)?View|MotiView|KeyboardAvoidingView|GestureHandlerRootView|React\.Fragment|Fragment|)$/;
/** A View after the part that scrolls, with a button in it, whose own space at the bottom is a fixed number under 34: the bar of a page, without the inset. */
function isLowerBar(f, el, origin, button) {
  const { parent } = el, page = parent && rulesOf(f, parent);
  if (!parent || !PLAIN.test(parent.name) || styleOf(f, page, 'flex') !== 1) return false;
  for (let up = parent; up; up = up.parent) if (!PLAIN.test(up.name)) return false;
  const row = insideOf(f, parent).filter((one) => one.parent === parent), before = row.slice(0, row.indexOf(el)), after = row.slice(row.indexOf(el) + 1);
  // what follows may only be a layer: a sheet, a dialog, a picker behind a question
  if (after.some((one) => !/\?\s*\(?\s*$|&&\s*\(?\s*$/.test(f.code.slice(Math.max(0, one.at - 40), one.at)) && !/Modal|Sheet|Dialog|Alert|Toast|Snackbar|Portal|StatusBar/.test(one.name))) return false;
  // the page above it: a list, or a part of the app's own that holds the rest of the page
  if (!before.some((one) => SCROLLS.test(one.name) || (origin.get(one.name)?.from?.startsWith('.') || origin.get(one.name)?.from?.startsWith('@/')) && insideOf(f, one).length > 3 && !attribute(one, 'onPress'))) return false;
  const style = rulesOf(f, el);
  if (style.open || !insideOf(f, el).some(button)) return false;
  const first = (from, keys) => keys.split(' ').map((key) => styleOf(f, from, key)).find((one) => one !== undefined) ?? 0, pad = 'paddingBottom paddingVertical padding';
  // NaN, for a number from somewhere else, keeps it silent
  return first(style, pad) + first(style, 'marginBottom marginVertical margin bottom') + first(page, pad) < 24;
}

const SLIDES = /track|thumb|slid|swip|drag|\bpan|scrub|seek|knob|scroll/i;
const BACKDROP = /back ?drop|overlay|scrim|mask|dim|shade|absoluteFill/i;
/** Something that covers the page to catch taps beside a layer: no button anybody looks for. */
function isBackdrop(f, el) {
  if (el.end === el.tagEnd || hidden(f, el)) return true;
  const { names } = rulesOf(f, el);
  return names.some((name) => BACKDROP.test(name)) || /\bKeyboard\s*\.\s*dismiss\b|\bblur\s*\(|(?:back(?:drop|ground)|outside|overlay|scrim)\w*\b/i.test(textOf(f, attribute(el, 'onPress')));
}

const CODE_FIELD = /\b(?:otp|one[-_ ]?time|verification|verify|confirm(?:ation)?[-_ ]?code|sms[-_ ]?code|login[-_ ]?code|auth[-_ ]?code|code)\b|(?:otp|smsCode|verificationCode|confirmationCode|loginCode|authCode)\b/i;
const OTHER_CODE = /\b(?:post(?:al|leit)?|zip|promo|coupon|voucher|discount|referral|invit\w*|gift|area|country|dial(?:ling)?|currency|bar|qr|colou?r|source|tax|bank|sort|pin|class|room|door|access|product|item)\b/i;
const RIGHT_ARROW = /['"](?:chevron[._-](?:right|forward)(?:[._-]\w+)*|(?:keyboard|ios)?[-_]?arrow[-_](?:right|forward[-_]ios)|navigate[-_]next|(?:angle|caret)[-_]right)['"]|<(?:Icon)?(?:Chevron|Caret)Right(?:Icon)?\b/;
const PLUS = /['"](?:plus|add|pencil|edit|create|square\.and\.pencil|compose)(?:[._-]\w+)*['"]|<(?:Icon)?(?:Plus|Add|Pencil|Edit)(?:Icon)?\b/i;

export function dutiesOfJs(f, app, origin) {
  const { code, text } = f, from = (name) => origin.get(name)?.from ?? '';
  const settle = (app.duties ??= newDuties());
  const isView = (el) => /^(?:View|Animated\.View|MotiView|SafeAreaView|KeyboardAvoidingView)$/.test(el.name) && Boolean(originOf(el, origin));
  for (const el of f.elements) {
    const name = nameIn(el, origin), press = attribute(el, 'onPress'), button = isButton(el, origin), picture = isPicture(el, origin);
    if (name === 'Modal' && from(el.name) === 'react-native' && !attribute(el, 'onRequestClose') && !attribute(el, '...')) app.signal(f, el.at, 'modal-no-back');
    if (button || (picture && press)) {
      const inside = insideOf(f, el), pictures = inside.filter((one) => isPicture(one, origin)), linked = el.parent && attribute(el.parent, 'asChild');
      if ((picture || (pictures.length && inside.every((one) => pictures.includes(one) || pictures.some((had) => one.at > had.at && one.at < had.end) || isView(one)) && !wordsIn(f, el, inside)))
        && ![el, ...inside].some((one) => one.attrs.some((attr) => NAMES.has(attr.name))) && !hidden(f, el) && !(linked && el.parent.attrs.some((attr) => NAMES.has(attr.name)))) {
        app.signal(f, el.at, 'icon-no-name');
      }
      if ((press || linked) && !isBackdrop(f, picture ? { ...el, end: el.tagEnd + 1 } : el)) {
        const box = boxOf(f, el, origin), slop = slopOf(f, el);
        if (box && slop && box.w > 0 && box.h > 0 && box.w + slop.w < 44 && box.h + slop.h < 44) app.signal(f, el.at, 'small-touch', `${box.w} x ${box.h}${slop.w || slop.h ? `, with hitSlop ${box.w + slop.w} x ${box.h + slop.h}` : ''}: ${nameOf(f, el)}`);
        const shows = /switch|checkbox|radio|tab\b/.test(['accessibilityRole', 'role'].map((one) => valueOf(f, attribute(el, one)) ?? '').join(' '));
        const silent = picture || shows ? 0 : BOTH & ~answersOn(f, el, origin);
        if (silent && !(name === 'TouchableWithoutFeedback' && LEAVES.test(textOf(f, press)))) app.signal(f, el.at, 'no-answer-to-touch', undefined, silent);
      }
      // round, above the page, with a plus: the main action of Android
      const style = rulesOf(f, el), size = [styleOf(f, style, 'width'), styleOf(f, style, 'height')];
      if (styleOf(f, style, 'position') === 'absolute' && styleOf(f, style, 'bottom') !== undefined && (styleOf(f, style, 'right') ?? styleOf(f, style, 'end')) !== undefined
        && size.every((one) => one === undefined || Number.isNaN(one) || (one >= 48 && one <= 96)) && PLUS.test(text.slice(el.at, el.end))) app.signal(f, el.at, 'floating-on-iphone');
    }
    // IconButton of react-native-paper and its like: the picture is given by name, so nothing else can speak
    if (/^(?:IconButton|FAB)$/.test(name) && /^(?:react-native-paper|native-base|@rneui\/)/.test(from(el.name.split('.')[0])) && attribute(el, 'icon') && !el.attrs.some((attr) => NAMES.has(attr.name))) app.signal(f, el.at, 'icon-no-name');
    if (/^(?:FAB|FloatingActionButton)$/.test(name) && originOf(el, origin) && !/^@expo\/ui/.test(from(el.name))) app.signal(f, el.at, 'floating-on-iphone');
    // a finger that is followed, on a slider or a card to swipe, is no tap
    const lets = ['onTouchEnd', 'onResponderRelease'].map((one) => attribute(el, one)).find(Boolean);
    if (isView(el) && lets && !['onTouchStart', 'onTouchMove', 'onResponderMove', 'onResponderGrant'].some((one) => attribute(el, one)) && (lets.name === 'onTouchEnd' || attribute(el, 'onStartShouldSetResponder'))
      && !SLIDES.test(`${textOf(f, lets)} ${rulesOf(f, el).names.join(' ')} ${f.file.split('/').pop()}`)) app.signal(f, el.at, 'tap-not-button');
    if (isView(el)) readLayer(f, app, el, origin);
    if (el.name === 'View' && isView(el) && PAGE_FILE.test(f.rel) && !has(f, ...SAFE) && isLowerBar(f, el, origin, (one) => attribute(one, 'onPress') && !hidden(f, one))) settle.lowerBars.push({ f, index: el.at });
    if (/ScrollView$/.test(el.name) && from(el.name.split('.')[0]) === 'react-native' && !attribute(el, 'keyboardShouldPersistTaps') && !attribute(el, '...') && !attribute(el, 'horizontal')) {
      const inside = insideOf(f, el);
      if (inside.some((one) => /(?:TextInput|TextField|Input|Field)$/.test(one.name)) && inside.some((one) => attribute(one, 'onPress'))) app.signal(f, el.at, 'tap-lost');
    }
    if (/(?:TextInput|TextField|Input|Field)$/.test(el.name) && !['autoComplete', 'textContentType', '...'].some((one) => attribute(el, one))) {
      const says = ['label', 'placeholder', 'accessibilityLabel', 'aria-label', 'name', 'value', 'onChangeText', 'testID', 'title'].map((one) => valueOf(f, attribute(el, one)) ?? '').join(' ');
      const digits = /number|numeric|decimal|digit/i.test(`${valueOf(f, attribute(el, 'keyboardType')) ?? ''}${valueOf(f, attribute(el, 'inputMode')) ?? ''}`), most = Number(valueOf(f, attribute(el, 'maxLength')) ?? 0);
      if (digits && most >= 4 && most <= 8 && CODE_FIELD.test(says) && !OTHER_CODE.test(says.replace(/([a-z])([A-Z])/g, '$1 $2'))) app.signal(f, el.at, 'code-no-autofill');
    }
    // an arrow behind words, in something that is repeated
    if (picture && systemsAt(f, el.at) & ANDROID_ONLY && RIGHT_ARROW.test(text.slice(el.at, el.tagEnd)) && el.parent && !(/\bios\s*:/.test(text.slice(el.at, el.tagEnd)) && !/\bandroid\s*:/.test(text.slice(el.at, el.tagEnd)))) {
      const row = insideOf(f, el.parent).filter((one) => one.parent === el.parent), last = row.slice(row.indexOf(el) + 1).every((one) => isView(one) && !insideOf(f, one).length), others = row.some((one) => one !== el && (/(?:Text|Title|Label)$/.test(one.name) || insideOf(f, one).some((more) => /(?:Text|Title|Label)$/.test(more.name))));
      const around = componentsOf(f).find((one) => el.at >= one.from && el.at < one.to)?.name ?? '', before = code.slice(Math.max(0, el.at - 3000), el.at);
      if (last && others && (/(?:Row|Item|Cell|Entry|Line)$/.test(around) || /\brenderItem\s*[=:]|\.map\s*\(/.test(before))) app.signal(f, el.at, 'row-arrows');
    }
  }
  // paddingTop: Platform.OS === 'ios' ? 50 : 30, and pages that start with the number of one iPhone
  if (/\b(?:padding|margin)(?:Top|Bottom)\b/.test(code)) {
    for (const m of each(f, /\b(?:padding|margin)(?:Top|Bottom)\s*:\s*(?:(?:Platform\.OS|process\.env\.EXPO_OS)\s*===?\s*['"]ios['"]\s*\?\s*|(?:isIOS|isIos|IS_IOS)\s*\?\s*|Platform\.select\s*\(\s*\{\s*ios\s*:\s*)(\d+)\b/g, 'text')) {
      if (Number(m[1]) >= 20) app.signal(f, m.index, 'safe-area-number');
    }
    if (!has(f, ...SAFE)) {
      const page = (rule) => styleOf(f, { rules: [rule] }, 'flex') === 1;
      for (const rule of [...sheetsOf(f).values()].flatMap((rules) => [...rules.values()])) {
        if (!page(rule)) continue;
        const top = styleOf(f, { rules: [rule] }, 'paddingTop', 'marginTop'), low = styleOf(f, { rules: [rule] }, 'paddingBottom', 'marginBottom');
        if ([44, 47, 50, 54, 59, 60, 62, 68].includes(top) || low === 34) {
          const at = rule[0] + code.slice(...rule).search([44, 47, 50, 54, 59, 60, 62, 68].includes(top) ? /\b(?:padding|margin)Top\b/ : /\b(?:padding|margin)Bottom\b/);
          app.signal(f, at, 'safe-area-number');
        }
      }
    }
  }
  if (has(f, 'launchImageLibraryAsync')) for (const m of each(f, /\b(?:requestMediaLibraryPermissionsAsync|useMediaLibraryPermissions)\s*\((?!\s*(?:true|\{\s*writeOnly\s*:\s*true))/g)) app.signal(f, m.index, 'photo-permission');
  ownPermissionPage(f, app, origin);
  servicesOf(f, settle, origin);
  startOfJs(f, settle);
  accountsOf(f, app, settle);
  for (const [local, { from: pack }] of origin) {
    const names = SOCIAL.find(([test]) => test.test(pack))?.[1];
    if (names && (names === '*' || names.split(' ').some((one) => f.words.has(one)))) {
      const at = f.body.search(new RegExp(`(?<![\\w$.])${local.replace(/\$/g, '\\$')}(?![\\w$])`));
      if (at >= 0) settle.logins.push({ f, index: at });
    }
  }
}
/** What a button is called, or how its tag begins. */
const nameOf = (f, el) => /^['"](.+)['"]$/.exec(valueOf(f, attribute(el, 'accessibilityLabel') ?? attribute(el, 'aria-label')) ?? '')?.[1] ?? f.source.slice(el.at, el.tagEnd).replace(/\s+/g, ' ').slice(0, 60);

/** A View that lies over the whole page while a state says so, with a button that closes it: a page of its own for the person, nothing for Back. */
function readLayer(f, app, el, origin) {
  if (has(f, 'BackHandler', 'useBackHandler', 'useAndroidBackHandler', 'onRequestClose', 'usePreventRemove', 'FullWindowOverlay')) return;
  if (!/(?:&&|\?|:)\s*\(?\s*$/.test(f.code.slice(Math.max(0, el.at - 60), el.at))) return;
  for (let up = el.parent; up; up = up.parent) if (/Modal|Sheet|Overlay|Portal/.test(up.name)) return;
  const style = rulesOf(f, el), all = style.rules.map(([from, to]) => f.code.slice(from, to)).join(' ') + f.code.slice(attribute(el, 'style')?.from ?? 0, attribute(el, 'style')?.to ?? 0);
  const zero = ['top', 'left', 'right', 'bottom'].every((key) => styleOf(f, style, key) === 0) || styleOf(f, style, 'inset') === 0;
  const over = /\babsoluteFill(?:Object)?\b/.test(all) || (styleOf(f, style, 'position') === 'absolute' && zero);
  const modal = attribute(el, 'accessibilityViewIsModal') ?? attribute(el, 'aria-modal');
  if (!over && !(modal && !isOff(valueOf(f, modal)))) return;
  if (insideOf(f, el).some((one) => LEAVES.test(textOf(f, attribute(one, 'onPress'))) && !(isButton(one, origin) && isBackdrop(f, one) && one.end === one.tagEnd))) app.signal(f, el.at, 'layer-no-back');
}

const ALLOW = /^(?:allow|enable|grant|give|accept|turn on|permit)\b/i, WAY_OUT = /^(?:not now|skip|later|maybe later|no,? thanks?|cancel|close)\b/i;
/** The page before the system's question: which buttons does it have on iPhone? */
function ownPermissionPage(f, app, origin) {
  const asks = f.code.search(/\brequest\w*(?:Permissions?|Authorization)\w*\s*\(|\buse\w*Permissions?\s*\(/);
  if (asks < 0) return;
  const says = (el) => ['label', 'title'].map((name) => (/['"]((?:[^'"\\]|\\.)*)['"]\s*\}?$/.exec(valueOf(f, attribute(el, name)) ?? '')?.[1] ?? '')).find(Boolean)
    ?? (isButton(el, origin) ? f.source.slice(el.tagEnd, el.end).replace(/<[^<>]*>|[{}'"`]/g, ' ').replace(/\s+/g, ' ').trim() : '');
  const buttons = f.elements.filter((el) => attribute(el, 'onPress') && !/Switch|Row|Item|Toggle/.test(el.name)), found = buttons.filter((el) => ALLOW.test(says(el)));
  const out = buttons.filter((el) => WAY_OUT.test(says(el)));
  const first = found[0] ?? (out.length && /\brequest\w*Permission|\bask\b/.test(buttons.map((el) => textOf(f, attribute(el, 'onPress'))).join(' ')) ? out[0] : null);
  if (first) app.signal(f, first.at, 'permission-own-page');
}

// ---- what only the whole project can say: accounts, sign-in, permissions at the start

const newDuties = () => ({ logins: [], accounts: [], private: false, deletes: false, asks: new Map(), calls: new Map(), starts: [], lowerBars: [], aroundAll: false, push: [], google: [], themes: [] });

const PAGE_FILE = /(?:^|\/)(?:src\/)?app\/(?!.*(?:^|\/)_layout\.)[^+]*\.[jt]sx$|(?:Screen|Page)(?:\.(?:ios|android|native))?\.[jt]sx$|(?:^|\/)(?:screens|pages)\/.*\.[jt]sx$/;
/** What a service needs on each system, and an own choice between light and dark: the places. Whether the settings have it is known at the end. */
function servicesOf(f, settle, origin) {
  const from = (name) => origin.get(name)?.from ?? '';
  if (ROOT_FILE.test(f.rel) && has(f, 'SafeAreaView')) settle.aroundAll = true;
  if ([...origin.values()].some((one) => one.from === 'expo-notifications')) {
    const m = [...each(f, /\bget(?:Expo|Device)PushTokenAsync\s*\(/g)][0];
    if (m) settle.push.push({ f, index: m.index });
  }
  if (/google-signin$/.test(from('GoogleSignin'))) {
    // only an object that stands there in full proves what is missing
    for (const m of each(f, /\bGoogleSignin\s*\.\s*configure\s*\(\s*(\{|\))/g)) {
      const open = m.index + m[0].length - 1, options = m[1] === '{' ? f.code.slice(open, closing(f.code, open)) : '';
      if (!/\biosClientId\b|\bgoogleServicePlistPath\b|\.\.\./.test(options)) settle.google.push({ f, index: m.index });
    }
  }
  const own = [...each(f, /\bAppearance\s*\.\s*setColorScheme\s*\(\s*(?!['"]|null|undefined)/g, 'text')][0];
  if (own && from('Appearance') === 'react-native') settle.themes.push({ f, index: own.index });
}

/** Packages for the accounts of others: package, and the names of it that sign in (`*`: any). */
const SOCIAL = [[/^@react-native-google-signin\/google-signin$/, '*'], [/^react-native-fbsdk-next$/, 'LoginManager LoginButton'], [/^expo-auth-session\/providers\//, '*'],
  [/^@react-native-seoul\/\w+-login$|^@react-native-kakao\/user$|^react-native-(?:twitter-signin|linkedin)/, '*']];
const BY_ACCOUNT_OF_OTHERS = /\b(?:signInWithOAuth|signInWithIdToken|startSSOFlow|startOAuthFlow|useOAuth|useSSO|signInWithProvider|signInWithPopup)\b/;
const PRIVATE_LOGIN = /\b(?:AppleAuthentication\w*|appleAuth\w*|AppleAuthProvider|SignInWithApple\w*|signInWithApple|AppleButton|ASAuthorizationAppleID\w*|oauth_apple)\b|['"]apple['"]|expo-apple-authentication|react-native-apple-authentication|sign_in_with_apple/;
const NEW_ACCOUNT = new RegExp('\\b(?:createUserWithEmailAndPassword|createAccount|createUser|registerUser|useSignUp|signUp(?:With\\w+)?|SignUp(?:Screen|View|Page|Form)?'
  + '|signInWith(?:Otp|OTP|Code|Phone\\w*|Google|Facebook|Apple|OAuth|IdToken|Credential|SMS|MagicLink)|GoogleSignin|GoogleSignIn|createUserWithEmail)\\s*[(.,;)<]');
const DELETED = /(?:delet|remov|eras|destroy|terminat)\w*?_?(?:account|profile|membership|user|me)(?![a-z])|clos(?:e|ing)_?(?:my|your|the|user)?_?(?:account|membership)|account_?(?:delet|remov|clos|eras)/i;
const DELETE_WORDS = /['"`>]\s*(?:permanently )?(?:delete|close|erase|remove)(?: my| your| the| this)? (?:account|profile|membership)(?: permanently)?(?: …|\.\.\.)?\s*['"`<]|(?:delete|close|remove)[-_/](?:my[-_])?account|account[-_/](?:delet|clos|remov)\w*/i;

/** Accounts of the app: where one is made, and whether anything takes it away again. Works on words, so for every language. */
export function accountsOf(f, app, settle = (app.duties ??= newDuties())) {
  if (PRIVATE_LOGIN.test(f.text)) settle.private = true;
  if (!settle.deletes) {
    settle.deletes = [...f.words].some((word) => DELETED.test(word)) || DELETE_WORDS.test(f.source) || /\b(?:currentUser|user)\s*[?!]?\s*\??\.\s*delete\s*\(/.test(f.code) || /(?:delete|close|remove)[-_]?account/i.test(f.rel);
  }
  const made = NEW_ACCOUNT.exec(f.code);
  if (made && !/^\s*import\b/.test(f.code.slice(f.code.lastIndexOf('\n', made.index) + 1, made.index + 1))) settle.accounts.push({ f, index: made.index });
  if (BY_ACCOUNT_OF_OTHERS.test(f.code)) {
    for (const m of each(f, /['"](?:oauth_)?(?:google|facebook|twitter|x|github|linkedin(?:_oidc)?|discord|tiktok|kakao|line|wechat)['"]/g, 'text')) { settle.logins.push({ f, index: m.index }); break; }
  }
}

/** Named functions of a file, the inner ones too. */
function functionsOf(f) {
  const out = [], { code } = f;
  for (const m of code.matchAll(/\bfunction\s+([\w$]+)\s*(?:<[^()]*>)?\(|\b(?:const|let|var)\s+([\w$]+)\s*(?::[^=\n]+)?=\s*(?:useCallback\s*\(\s*)?(?:async\s*)?(?:\([^()]*(?:\([^()]*\)[^()]*)*\)|[\w$]+)\s*(?::[^=\n]+)?=>\s*/g)) {
    let from = m.index + m[0].length;
    if (m[1]) { from = code.indexOf('{', closing(code, from - 1)); if (from < 0) continue; }
    out.push({ name: m[1] ?? m[2], from, to: code[from] === '{' ? closing(code, from) + 1 : expressionEnd(code, from, ',;') });
  }
  return out;
}
/** Effects that run once: [from, to] of their code. */
const effectsOf = (f) => [...f.code.matchAll(/\buse(?:Layout)?Effect\s*\(/g)].map((m) => { const open = m.index + m[0].length - 1; return [open, closing(f.code, open)]; })
  .filter(([from, to]) => /,\s*\[\s*\]\s*,?\s*$/.test(f.code.slice(from + 1, to)));
const ROOT_FILE = /(?:^|\/)(?:src\/)?app\/_layout\.[jt]sx?$|^(?:[^/]+\/)?(?:src\/)?App\.[jt]sx?$/;

function startOfJs(f, settle) {
  const functions = functionsOf(f), effects = has(f, 'useEffect', 'useLayoutEffect') ? effectsOf(f) : [];
  const around = (at) => functions.filter((one) => at >= one.from && at < one.to).sort((a, b) => (a.to - a.from) - (b.to - b.from))[0];
  const once = (at) => effects.some(([from, to]) => at > from && at < to), root = ROOT_FILE.test(f.rel);
  for (const m of f.code.matchAll(ASKS_FOR)) {
    if (root && once(m.index)) { settle.starts.push({ f, index: m.index, name: null }); continue; }
    const one = around(m.index);
    // in a hook only what its effect does by itself counts
    if (one && (!/^use[A-Z]/.test(one.name) || once(m.index))) settle.asks.set(one.name, true);
  }
  for (const one of functions) {
    const hook = /^use[A-Z]/.test(one.name), found = settle.calls.get(one.name) ?? new Set();
    for (const m of f.code.slice(one.from, one.to).matchAll(/(?<![\w$.])([\w$]+)\s*\(/g)) if (!hook || once(one.from + m.index) || /^use[A-Z]/.test(m[1])) found.add(m[1]);
    settle.calls.set(one.name, found);
  }
  if (!root) return;
  for (const [from, to] of effects) for (const m of f.code.slice(from, to).matchAll(/(?<![\w$.])([\w$]+)\s*\(/g)) settle.starts.push({ f, index: from + m.index, name: m[1] });
  for (const m of f.code.matchAll(/(?<![\w$.])(use[A-Z][\w$]*)\s*\(/g)) if (!once(m.index)) settle.starts.push({ f, index: m.index, name: m[1] });
}

export function settleDuties(app) {
  const { duties } = app;
  if (!duties) return;
  // the package or the entitlement is there: somebody has thought of it, even if its button comes from elsewhere
  duties.private ||= app.packages.some(({ deps }) => Object.keys(deps).some((name) => /apple-authentication$/.test(name))) || app.expoConfig?.ios?.usesAppleSignIn === true;
  if (!duties.private && duties.logins.length) for (const { f, index } of duties.logins.slice(0, 5)) app.signal(f, index, 'login-one-way');
  if (!duties.deletes && duties.accounts.length) for (const { f, index } of duties.accounts.slice(0, 5)) app.signal(f, index, 'account-no-delete');
  // a function that calls one that asks, asks too; three steps are enough
  const asks = new Set(duties.asks.keys());
  for (let i = 0; i < 3; i++) for (const [name, calls] of duties.calls) if (!asks.has(name) && [...calls].some((one) => asks.has(one))) asks.add(name);
  for (const { f, index, name } of duties.starts) if (name === null || asks.has(name)) app.signal(f, index, 'permission-at-start');
  // the page itself is bare, and nothing around all pages leaves the room; under a tab bar of the app the bar stands on that
  const tabs = app.stacks.filter((one) => one.type === 'tabs').map(({ f }) => f.rel.replace(/[^/]*$/, ''));
  if (!duties.aroundAll) for (const { f, index } of duties.lowerBars) if (!tabs.some((dir) => /(?:^|\/)app\//.test(dir) && f.rel.startsWith(dir))) app.signal(f, index, 'lower-bar-no-room');
}

// ---- Swift, Kotlin, Flutter, Android XML: the same duties, as far as one file can say them

export function dutiesOfSwift(f, app) {
  const { code, text } = f, settle = (app.duties ??= newDuties());
  accountsOf(f, app, settle);
  if (/^\s*import\s+(?:GoogleSignIn|GoogleSignInSwift|FBSDKLoginKit|FacebookLogin)\b/m.test(code) && has(f, 'GIDSignIn', 'GoogleSignInButton', 'LoginManager', 'FBLoginButton')) {
    settle.logins.push({ f, index: code.search(/\b(?:GIDSignIn|GoogleSignInButton|LoginManager|FBLoginButton)\b/) });
  }
  for (const m of each(f, /\.onTapGesture\s*(?:\(\s*(?:perform\s*:[^)]*)?\)\s*)?(?=\{|\()/g)) {
    const end = wholeCall(code, m.index + 1), body = code.slice(m.index, end), chain = code.slice(end, end + 400);
    if (/\bcount\s*:\s*[2-9]/.test(body) || /[fF]ocus|hideKeyboard|endEditing|resignFirstResponder|\bdismiss\b|=\s*(?:false|nil)\b/.test(body)) continue;
    if (!/^[^}]*\.accessibility(?:AddTraits|Hidden|Element|Action)\b/.test(chain)) app.signal(f, m.index, 'tap-not-button');
  }
  if (has(f, 'ignoresSafeArea', 'edgesIgnoringSafeArea')) {
    for (const m of each(f, /\.padding\s*\(\s*\.(?:top|bottom)\s*,\s*(\d+)\s*\)/g)) if ([44, 47, 50, 54, 59, 62, 68].includes(Number(m[1])) || (m[1] === '34' && /bottom/.test(m[0]))) app.signal(f, m.index, 'safe-area-number');
  }
  if (has(f, 'TextField') && !has(f, 'oneTimeCode', 'textContentType') && /\.keyboardType\s*\(\s*\.(?:numberPad|asciiCapableNumberPad)\b/.test(code)) {
    for (const m of each(f, /\bTextField\s*\(/g)) { const own = text.slice(m.index, m.index + 160).split('\n')[0]; if (CODE_FIELD.test(own) && !OTHER_CODE.test(own)) app.signal(f, m.index, 'code-no-autofill'); }
  }
  if (has(f, 'PHPickerViewController', 'PhotosPicker')) for (const m of each(f, /\bPHPhotoLibrary\s*\.\s*requestAuthorization\s*[({]/g)) app.signal(f, m.index, 'photo-permission');
  // asked while the app starts: in the delegate, or in the struct that is the App
  const starts = [...code.matchAll(/\bdidFinishLaunchingWithOptions\b[^{]*\{|\bstruct\s+\w+\s*:\s*(?:SwiftUI\.)?App\b[^{]*\{/g)].map((m) => { const open = m.index + m[0].length - 1; return [open, closing(code, open)]; });
  for (const m of each(f, /\brequest(?:\w*Authorization|Access|\w*Permission)\s*[({]/g)) if (starts.some(([from, to]) => m.index > from && m.index < to)) app.signal(f, m.index, 'permission-at-start');
}

export function dutiesOfKotlin(f, app) {
  const { code } = f, settle = (app.duties ??= newDuties());
  accountsOf(f, app, settle);
  if (has(f, 'IconButton', 'FilledIconButton', 'FilledTonalIconButton', 'OutlinedIconButton', 'FloatingActionButton', 'SmallFloatingActionButton')) {
    for (const m of each(f, /(?<![\w.])(?:\w*IconButton|(?:Small|Large)?FloatingActionButton)\s*\(/g)) {
      const body = code.slice(m.index, wholeCall(code, m.index)), none = /\bIcon\s*\((?:[^()]|\([^()]*\))*?(?:contentDescription\s*=\s*null\b|,\s*null\s*[,)])/.exec(body);
      if (none && !/\bcontentDescription\s*=(?!\s*null\b)|\bText\s*\(|\bonClickLabel\b/.test(body)) app.signal(f, m.index + none.index, 'icon-no-name');
    }
  }
  if (has(f, 'detectTapGestures') && !has(f, 'semantics')) {
    for (const m of each(f, /\bdetectTapGestures\s*[({]/g)) if (!/[fF]ocus|hide|clear/.test(code.slice(m.index, wholeCall(code, m.index)))) app.signal(f, m.index, 'tap-not-button');
  }
  for (const m of each(f, /\btrailingContent\s*=\s*\{[^{}]*?\bIcon\s*\([^{}]*?\b(?:KeyboardArrowRight|ChevronRight|ArrowForwardIos|NavigateNext)\b/g)) app.signal(f, m.index, 'row-arrows');
  const starts = [...code.matchAll(/\boverride\s+fun\s+onCreate\s*\([^)]*\)\s*\{|\b(?:protected|public)\s+void\s+onCreate\s*\([^)]*\)\s*\{/g)].map((m) => { const open = m.index + m[0].length - 1; return [open, closing(code, open)]; });
  for (const m of each(f, /\brequestPermissions\s*\(|\.launch\s*\(\s*(?:arrayOf\s*\(\s*)?(?:Manifest\.permission\.|android\.Manifest\.permission\.)\w+/g)) {
    // behind a button it is no question at the start
    const [from] = starts.find(([a, b]) => m.index > a && m.index < b) ?? [];
    if (from !== undefined && !/\bonClick\w*\s*[=({][^}]*$|\bsetOnClickListener\s*[({][^}]*$/.test(code.slice(from, m.index))) app.signal(f, m.index, 'permission-at-start');
  }
}

export function dutiesOfDart(f, app) {
  const { code, text } = f, settle = (app.duties ??= newDuties());
  accountsOf(f, app, settle);
  const social = /import\s+'package:(?:google_sign_in|flutter_facebook_auth|flutter_login_facebook|twitter_login)\//.exec(text);
  if (social) settle.logins.push({ f, index: Math.max(0, code.search(/\b(?:GoogleSignIn|FacebookAuth|FacebookLogin|TwitterLogin)\b/)) });
  const widget = (at) => code.slice(at, wholeCall(code, at)), words = (at) => text.slice(at, wholeCall(code, at));
  for (const m of each(f, /(?<![\w.])IconButton(?:\.\w+)?\s*\(/g)) if (!/\btooltip\s*:|\bsemanticLabel\s*:|\bSemantics\s*\(|\bText\s*\(/.test(widget(m.index))) app.signal(f, m.index, 'icon-no-name');
  for (const m of each(f, /(?<![\w.])GestureDetector\s*\(/g)) {
    const tap = /\bonTap\s*:\s*/.exec(widget(m.index));
    if (!tap) continue;
    const from = m.index + tap.index + tap[0].length, body = code.slice(from, expressionEnd(code, from, ','));
    if (!/[uU]nfocus|\bpop\s*\(|=\s*false\b|\bnull\b/.test(body)) app.signal(f, m.index, 'no-answer-to-touch');
  }
  for (const m of each(f, /\btrailing\s*:\s*(?:const\s+)?Icon\s*\(\s*Icons\.(?:chevron_right|arrow_forward_ios|navigate_next|keyboard_arrow_right)\w*/g)) app.signal(f, m.index, 'row-arrows');
  for (const m of each(f, /\bfloatingActionButton\s*:\s*(?!null\b)/g)) app.signal(f, m.index, 'floating-on-iphone');
  for (const m of each(f, /\bMaterialTapTargetSize\.shrinkWrap\b/g)) app.signal(f, m.index, 'small-targets');
  for (const m of each(f, /(?<![\w.])(?:TextField|TextFormField)\s*\(/g)) {
    const own = words(m.index);
    if (/\bmaxLength\s*:\s*[4-8]\b|LengthLimitingTextInputFormatter\s*\(\s*[4-8]\b/.test(own) && /TextInputType\.number\b/.test(own) && !/\bautofillHints\s*:/.test(own) && CODE_FIELD.test(own) && !OTHER_CODE.test(own)) app.signal(f, m.index, 'code-no-autofill');
  }
  const starts = [...code.matchAll(/\bmain\s*\(\s*\)\s*(?:async\s*)?\{/g), ...(has(f, 'runApp') ? code.matchAll(/\bvoid\s+initState\s*\(\s*\)\s*\{/g) : [])].map((m) => { const open = m.index + m[0].length - 1; return [open, closing(code, open)]; });
  for (const m of each(f, /\bPermission\s*\.\s*\w+\s*\.\s*request\s*\(|\brequest\w*Permissions?\s*\(/g)) if (starts.some(([from, to]) => m.index > from && m.index < to)) app.signal(f, m.index, 'permission-at-start');
}

/** Android layouts and the manifest. */
export function dutiesOfXml(f, app) {
  for (const m of f.code.matchAll(/<(?:ImageButton|androidx\.appcompat\.widget\.AppCompatImageButton|com\.google\.android\.material\.floatingactionbutton\.FloatingActionButton)\b[^>]*>/g)) {
    if (!/android:contentDescription="(?!@null)[^"]+"|android:importantForAccessibility="no|tools:visibility="gone"/.test(m[0])) app.signal(f, m.index, 'icon-no-name');
  }
  for (const m of f.code.matchAll(/<uses-permission\b[^>]*android\.permission\.READ_MEDIA_(?:IMAGES|VIDEO)"/g)) { app.signal(f, m.index, 'photo-permission'); break; }
}
