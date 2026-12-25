// More of the phone, for some packages only. A package that the app does not have does no harm here.
const { phone } = globalThis, { core, instead, once } = phone;
Object.defineProperty(phone.modules, 'ExpoSQLite', { enumerable: true, get: () => require('./sqlite') });
instead('@gorhom/bottom-sheet', () => require('./bottom-sheet')); // its own stand-in shows the sheet always
// Packages that bring their own stand-in. The testing library of expo-router uses the first three as well, but not in every version.
try { require('react-native-gesture-handler/jestSetup'); } catch {}
instead('react-native-reanimated', () => require('react-native-reanimated/mock'));
const still = () => ({ value: 0, get: () => 0, set() {} }); // for a hook that this stand-in lacks, such as useScrollViewOffset in version 3
try { jest.doMock('react-native-reanimated/mock', () => new Proxy(jest.requireActual('react-native-reanimated/mock'), { get: (target, key) => target[key] ?? (/^use[A-Z]/.test(String(key)) ? still : undefined) })); } catch {}
try { const file = require.resolve('react-native-worklets/src/mock'); instead('react-native-worklets', () => require(file)); } catch {}
instead('react-native-keyboard-controller', () => require('react-native-keyboard-controller/jest'));
instead('@react-native-community/netinfo', () => require('@react-native-community/netinfo/jest/netinfo-mock'));
instead('expo/fetch', () => ({ fetch: (...given) => globalThis.fetch(...given) }));
try { jest.doMock('expo-notifications/build/getExpoPushTokenAsync', () => ({ getExpoPushTokenAsync: async () => ({ type: 'expo', data: 'ExponentPushToken[walk]' }) })); } catch {}
// Sentry replaces Promise, and then the clock of the walk stands still
const nothing = new Proxy(function () {}, { get: (_, key) => (key === 'wrap' ? (one) => one : key === 'then' ? undefined : nothing), apply: (_, __, [props]) => props?.children ?? nothing });
instead('@sentry/react-native', () => nothing);

// @expo/ui: useNativeState keeps the text of a field in an object of the phone, a native view has functions of its own, a sheet of SwiftUI tells when it is gone
phone.texts = new Map();
phone.modules.ExpoUI.ObservableState = class extends core.SharedObject {
  constructor({ value }) { super(); this.kept = value; this.__expo_shared_object_id__ = phone.texts.size + 1; phone.texts.set(phone.texts.size + 1, this); }
  getValue() { return this.kept; }
  setValue({ value }) { this.kept = value; }
  setOnChange() {}
};
const { requireNativeViewManager } = core;
core.requireNativeViewManager = (name, part) => {
  const View = requireNativeViewManager(name, part), { createElement, useCallback, useEffect, useRef } = require('react');
  const lent = (view) => new Proxy(view, { get: (target, key) => (key in target || typeof key === 'symbol' ? target[key] : async () => once(`${part ?? name}.${key}() has no stand-in and answers nothing`)) });
  return ({ ref, ...props }) => {
    const open = useRef(false), give = useCallback((view) => { const one = view && lent(view); typeof ref === 'function' ? ref(one) : ref && (ref.current = one); }, [ref]);
    useEffect(() => { if (open.current && !props.isPresented) props.onDismiss?.({ nativeEvent: {} }); open.current = props.isPresented; });
    return createElement(View, { ...props, ref: give });
  };
};

const { AppState, NativeModules, Platform } = require('react-native');
if (Platform.OS === 'ios') try { // without a phone expo-router leaves out every Link that has a menu, a preview or a zoom
  const file = require.resolve('expo-router/build/link/preview/native'), part = (name) => (props) => require('react').createElement(name, props);
  jest.doMock(file, () => Object.fromEntries(Object.keys(jest.requireActual(file)).map((name) => [name, part(name)])));
} catch {}
NativeModules.RNPurchases ??= phone.standIn('RNPurchases'); // RevenueCat looks there itself and complains that it is not linked
// Leaving the app: await doing('LEAVES the app', () => phone.state('background')), and later the same with 'active'
const watching = new Set();
AppState.currentState = 'active';
AppState.addEventListener = (kind, call) => { if (kind === 'change') watching.add(call); return { remove: () => watching.delete(call) }; };
phone.state = (state) => { AppState.currentState = state; watching.forEach((call) => call(state)); };
require('react-native/Libraries/Modal/Modal').default.prototype.componentDidUpdate = function (old) { // on iOS a window tells when it is gone
  if (old.visible && !this.props.visible && Platform.OS === 'ios') this.props.onDismiss?.();
};
