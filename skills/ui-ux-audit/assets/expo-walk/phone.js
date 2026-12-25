// THE PHONE. Runs before the app at every start. jest-expo brings most of the native side, this adds what it lacks.
const phone = (globalThis.phone ??= { saved: new Map(), files: {}, told: new Set(), say() {} }); // saved, files: what the app keeps on the phone
Object.assign(phone, { alert: undefined, modules: {} }); // your own answers: phone.modules.ExpoLocation = { getCurrentPositionAsync: async () => ({ ... }) }
phone.once = (text) => phone.told.has(text) || (phone.told.add(text), phone.say(`(phone: ${text})`));
phone.instead = (name, make) => jest.doMock(name, make, { virtual: true }); // virtual: the package need not be there
const core = (phone.core = require(require.resolve('expo-modules-core', { paths: [require.resolve('expo/package.json')] })));

// Native modules. half: what jest-expo has under this name. Everything else gets a function that answers nothing and says so once.
const standIn = (phone.standIn = (name, half) => new Proxy(half ?? new core.NativeModule(), { get(target, key) {
  const own = phone.modules[name], value = target[key];
  if (own && key in own) return own[key];
  if (typeof key === 'symbol' || key === 'then') return value;
  if (/^[A-Z]/.test(key)) return value ?? (target[key] = class { constructor() { return standIn(`${name}.${key}`); } }); // a class, such as the player of expo-audio
  if (half && typeof value !== 'function') return value;
  if (key === 'addListener') return (...given) => core.NativeModule.prototype.addListener.apply(target, given); // gives something to remove()
  if (/PermissionsAsync$/.test(key)) return async () => ({ status: 'granted', granted: true, canAskAgain: true, expires: 'never' });
  if (!half && key === 'getConstants') return () => ({});
  return (...given) => {
    if (/^(open|launch|share|schedule|present|show|toast|print|compose|send|save|setString|authenticate|signIn|impact|notification)/.test(key)) phone.say(`PHONE ${name}.${key}(${JSON.stringify(given).slice(1, -1)})`);
    if (!half) return phone.once(`${name}.${key}() has no stand-in and answers nothing`), Promise.resolve();
    const answer = value.apply(target, given); // jest-expo always gives a promise, a real function only with "Async" in its name
    return answer?.then && !/Async$/.test(key) ? null : answer;
  };
} }));
const made = {}, { requireNativeModule, requireOptionalNativeModule, requireNativeViewManager } = core;
const find = (real, name) => { try { return made[name] ?? real(name); } catch {} };
core.requireNativeModule = (name) => (made[name] ??= standIn(name, find(requireNativeModule, name)));
core.requireOptionalNativeModule = (name) => // jest-expo pretends to be Expo Go, a built app is not
  (/^Expo(Go|Observe|AppMetrics|Updates)$/.test(name) || !find(requireOptionalNativeModule, name) ? null : core.requireNativeModule(name));
core.requireNativeViewManager = (name, part) => { // part: the name of a native view, which jest-expo drops
  const View = requireNativeViewManager(name);
  return (props) => require('react').createElement(View, { ...props, part });
};
const turbo = require('react-native/Libraries/TurboModule/TurboModuleRegistry');
turbo.getEnforcing = (name) => (made[name] ??= turbo.get(name) ?? standIn(name));

// What the app keeps on the phone: SecureStore, AsyncStorage and the key-value store of expo-sqlite. SQL is in packages.js
const { saved } = phone, read = (key) => saved.get(key) ?? null, write = (key, value) => void saved.set(key, value), drop = (key) => void saved.delete(key);
phone.modules.ExpoSecureStore = { getValueWithKeySync: read, setValueWithKeySync: (value, key) => write(key, value),
  getValueWithKeyAsync: async (key) => read(key), setValueWithKeyAsync: async (value, key) => write(key, value), deleteValueWithKeyAsync: async (key) => drop(key) };
const store = { getItem: read, setItem: write, removeItem: drop, getAllKeys: () => [...saved.keys()], clear: () => saved.clear(),
  multiGet: (keys) => keys.map((key) => [key, read(key)]), multiSet: (pairs) => pairs.forEach(([key, value]) => write(key, value)), multiRemove: (keys) => keys.forEach(drop),
  getMany: (keys) => Object.fromEntries(keys.map((key) => [key, read(key)])), setMany: (all) => Object.entries(all).forEach(([key, value]) => write(key, value)), removeMany: (keys) => keys.forEach(drop) };
const storage = Object.fromEntries(Object.entries(store).flatMap(([name, act]) => [[`${name}Sync`, act], ...['', 'Async'].map((end) => [name + end, async (...given) => act(...given)])]));
phone.instead('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: storage, createAsyncStorage: () => storage }));
phone.instead('expo-sqlite/kv-store', () => ({ __esModule: true, default: storage, Storage: storage, AsyncStorage: storage }));

phone.instead('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default); // without it SafeAreaProvider shows nothing
phone.modules.ExponentConstants = { manifest: globalThis.uxApp }; // Constants.expoConfig
phone.modules.ExpoUI = { getMaterialColors: () => ({}) };

// React Native itself
const { ActionSheetIOS, Alert, BackHandler, DeviceEventEmitter, Linking, PermissionsAndroid, Platform, Share, ToastAndroid } = require('react-native');
const ask = (text, buttons) => { // as parts of the page, see walk.js
  const press = (one) => () => { phone.alert = undefined; one.onPress?.(); };
  phone.alert = [{ name: text }, ...buttons.map((one) => ({ node: one, name: one.text, press: true, native: press(one) }))];
};
Alert.alert = (title, message, buttons) => ask(`ALERT ${title}: ${message ?? ''}`, buttons?.length ? buttons : [{ text: 'OK' }]);
globalThis.alert = (text) => Alert.alert('Alert', text);
ActionSheetIOS.showActionSheetWithOptions = ({ title, options }, done) => ask(`MENU ${title ?? ''}`, options.map((text, at) => ({ text, onPress: () => done(at) })));
ToastAndroid.show = (text) => phone.say(`PHONE shows for a moment "${text}"`);
Share.share = async (content) => { phone.say(`PHONE shares ${JSON.stringify(content)}`); return { action: Share.sharedAction }; };
Object.assign(PermissionsAndroid, { check: async () => true, request: async () => 'granted', requestMultiple: async (all) => Object.fromEntries(all.map((one) => [one, 'granted'])) });
Linking.openURL = async (url) => phone.say(`PHONE leaves the app for ${url}`);
Linking.openSettings = async () => phone.say('PHONE leaves the app for its settings');
BackHandler.exitApp = () => phone.say('PHONE closes the app');
phone.back = () => { // on iOS the arrow at the top or the swipe
  if (Platform.OS === 'android') return DeviceEventEmitter.emit('hardwareBackPress');
  phone.navigation.canGoBack() ? phone.navigation.goBack() : phone.say('   (there is no page to go back to)');
};
Object.defineProperty(globalThis, 'REACT_NAVIGATION_DEVTOOLS', { configurable: true, get: () => ({ set: (ref) => { phone.navigation = ref; } }), set() {} }); // where React Navigation shows its state
require('react-native/Libraries/Components/View/ViewNativeComponent').Commands ??= { hotspotUpdate() {}, setPressed() {} }; // the ripple of Android
AbortSignal.timeout = (ms) => { // on the clock of the walk
  const stop = new AbortController();
  setTimeout(() => stop.abort(new DOMException('The operation timed out.', 'TimeoutError')), ms);
  return stop.signal;
};
// Nothing reaches a real server. walk.js answers fetch, and what goes out another way ends here
globalThis.WebSocket = class { close() {} send() {} addEventListener() {} removeEventListener() {} };
require('node:net').Socket.prototype.connect = function (...given) {
  const { host = 'another program', port } = given.flat().find((one) => one && typeof one === 'object') ?? {};
  phone.say(`THE APP WANTED TO REACH ${host}${port ? `:${port}` : ''} and was not let out`);
  process.nextTick(() => this.destroy(new Error('There is no real network in this walk')));
  return this;
};
for (const kind of ['error', 'warn']) console[kind] = (...all) => {
  const [line] = require('node:util').format(...all).trim().split('\n');
  if (!/removed from Expo Go/.test(line)) phone.say(`(${kind}: ${line})`); // this is not Expo Go
};
// The press of the testing library ignores preventDefault(), and then a Link with its own onPress goes to its page as well
const event = () => ({ target: {}, timeStamp: 0, persist() {}, isPersistent: () => false, stopPropagation() {}, isPropagationStopped: () => false,
  preventDefault() { this.defaultPrevented = true; }, isDefaultPrevented() { return !!this.defaultPrevented; } });
for (const path of ['events/builders', 'event-builder']) try { jest.doMock(require.resolve(`@testing-library/react-native/dist/${path}/base`), () => ({ baseSyntheticEvent: event })); } catch {}
