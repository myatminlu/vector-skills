/**
 * Tests for native-parts.mjs. A fixture is a small project; its lines carry the truth in marks that are taken out before
 * the files are written: ⟦tabs=system⟧ = this line is evidence for a system tab bar, ⟦tabs=drawn@ios⟧ = only on iOS,
 * ⟦bar-background⟧ = this line gives this signal, ⟦!bar-background⟧ = this line looks like it and must not give it.
 * The script has to find exactly the marked lines, so every line without a mark is a negative case too.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'ui-ux-audit', 'scripts', 'native-parts.mjs');
const MARK = /⟦(!?)([\w-]+)(?:=(system|drawn|unclear))?(?:@(ios|android))?⟧/g;
let tmp;

function run(args, expected = 0, cwd = tmp) {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [SCRIPT, ...args], { cwd, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      const code = error ? error.code : 0, out = `${stdout}${stderr}`;
      try {
        assert.equal(code, expected, `exit ${code} instead of ${expected}:\n${out}`);
        assert.doesNotMatch(out, /\n\s+at .+:\d+:\d+/, 'a stack trace');
        resolve({ stdout, stderr });
      } catch (problem) { reject(problem); }
    });
  });
}

/** Which systems a mark without @ios or @android means: Swift is for iOS, Kotlin for Android, everything else for both. */
function sidesOf(rel) {
  if (/\.(?:swift|m|h|storyboard|xib|plist|pbxproj)$|\.ios\.|\/iosMain\//.test(rel)) return ['ios'];
  if (/\.(?:java|xml)$|\.android\.|\/androidMain\//.test(rel) || (rel.endsWith('.kt') && !rel.includes('/commonMain/'))) return ['android'];
  return ['ios', 'android'];
}

/** Writes a fixture and gives its folder and the lines the script has to find. */
function project(files) {
  const dir = fs.mkdtempSync(path.join(tmp, 'app ')), parts = [], signals = [];
  for (const [rel, content] of Object.entries(files)) {
    const text = content.split('\n').map((line, i) => line.replace(MARK, (_, not, id, kind, side) => {
      if (kind) for (const one of side ? [side] : sidesOf(rel)) parts.push(`${id} ${kind} on ${one} ${rel}:${i + 1}`);
      else if (!not) signals.push(`${id} ${rel}:${i + 1}`);
      return '';
    })).join('\n');
    fs.mkdirSync(path.join(dir, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  return { dir, parts: parts.sort(), signals: [...new Set(signals)].sort() };
}

async function scan(dir, ...args) { return JSON.parse((await run([dir, '--json', ...args])).stdout); }
/** Three places of each kind are shown, and all are counted: with more than three marks the shown ones have to be among them. */
function sameParts(result, marked) {
  const groups = new Map();
  for (const mark of marked) { const id = mark.slice(0, mark.lastIndexOf(' ')); groups.set(id, [...(groups.get(id) ?? []), mark]); }
  const wrong = [];
  for (const part of result.parts) {
    for (const key of ['ios', 'android']) {
      for (const [kind, count] of Object.entries(part[key]?.counts ?? {})) {
        const id = `${part.id} ${kind} on ${key}`, truth = groups.get(id) ?? [], shown = part[key].evidence.filter((one) => one.kind === kind).map((one) => `${id} ${one.file}:${one.line}`);
        groups.delete(id);
        const extra = shown.filter((one) => !truth.includes(one)), missing = truth.length <= 3 ? truth.filter((one) => !shown.includes(one)) : [];
        if (extra.length || missing.length || count !== new Set(truth).size) wrong.push({ id, count, marks: new Set(truth).size, extra, missing });
      }
    }
  }
  return [...wrong, ...[...groups].map(([id, missing]) => ({ id, count: 0, marks: missing.length, extra: [], missing }))];
}
const foundSignals = (result) => result.signals.flatMap((one) => one.places.map((place) => `${one.id} ${place.file}:${place.line}`)).sort();

/** The script finds the marked lines, all of them, and no other. */
async function exact(files, ...args) {
  const { dir, parts, signals } = project(files), result = await scan(dir, ...args);
  assert.deepEqual(sameParts(result, parts), [], 'parts');
  assert.deepEqual(foundSignals(result), signals, 'signals');
  return result;
}
const verdict = (result, id, key) => result.parts.find((part) => part.id === id)[key].verdict;
const signal = (result, id) => result.signals.find((one) => one.id === id);

before(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'native parts ပုံ ')); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// ---- fixtures. Name of the test: its files

const FIXTURES = {};

FIXTURES['SwiftUI: parts of the system'] = {
  'App/Root.swift': String.raw`import SwiftUI

// TODO replace TabView { } with an own bar
/* NavigationStack { /* nested */ List { } } */
@main
struct ShopApp: App {
  let hint = "TabView { List { } }"
  var body: some Scene {
    WindowGroup {
      ⟦tabs=system⟧TabView {
        Tab("Home", ⟦icons=system⟧systemImage: "house") { HomeView() }
        Tab("Search", ⟦icons=system⟧systemImage: "magnifyingglass", role: .search) { SearchView() }
      }
    }
  }
}

struct Onboarding: View {
  var body: some View {
    TabView { Text("One"); Text("Two") }
      .tabViewStyle(.page)
  }
}
`,
  'App/Home.swift': String.raw`import SwiftUI

struct HomeView: View {
  @State private var open = false
  var body: some View {
    ⟦header=system⟧NavigationStack {
      ⟦list=system⟧List(items) { item in
        ⟦back=system⟧NavigationLink(value: item) { Text(item.name).⟦type=system⟧font(.body) }
      }
      .⟦header=system⟧navigationTitle("Home")
      .⟦largeTitle=system⟧navigationBarTitleDisplayMode(.large)
      .⟦back=system⟧navigationDestination(for: Item.self) { DetailView(item: $0) }
      .⟦toolbar=system⟧toolbar {
        ⟦toolbar=system⟧ToolbarItem(placement: .topBarTrailing) { ⟦menu=system⟧Menu("More") { Button("Copy") { } } }
      }
      .⟦sheet=system⟧sheet(isPresented: $open) { FilterView() }
      .⟦cover=system⟧fullScreenCover(isPresented: $open) { Camera() }
      .⟦alert=system⟧alert("Delete?", isPresented: $open) { Button("Delete", role: .destructive) { } }
      .⟦choice=system⟧confirmationDialog("Photo", isPresented: $open) { Button("Camera") { } }
      .⟦search=system⟧searchable(text: $query)
      .⟦haptics=system⟧sensoryFeedback(.success, trigger: open)
    }
  }
}

#Preview {
  NavigationStack { List { } }.toolbarBackground(.red, for: .navigationBar)
}
`,
  'App/Form.swift': String.raw`import SwiftUI

struct LoginView: View {
  var body: some View {
    ⟦list=system⟧Form {
      ⟦switch=system⟧Toggle("Stay signed in", isOn: $stay)
      ⟦picker=system⟧DatePicker("Birthday", selection: $day)
      ⟦picker=system⟧Picker("Country", selection: $country) { ForEach(all) { Text($0) } }
      ⟦segmented=system⟧Picker("View", selection: $view) { Text("Day"); Text("Week") }
        .pickerStyle(.segmented)
      ⟦field=system⟧TextField("Name", text: $name)
      ⟦field=system⟧⟦!key-offer⟧SecureField("Password", text: $password).textContentType(.password)
      ⟦share=system⟧ShareLink(item: url)
      Text("Hint").⟦colours=system⟧foregroundStyle(.secondary).background(Color.clear)
    }
    .⟦menu=system⟧contextMenu { Button("Copy") { } }
  }
}

struct Buttons: View {
  var body: some View {
    ⟦glass=system⟧GlassEffectContainer(spacing: 12) {
      Image(⟦icons=system⟧systemName: "star").⟦glass=system⟧⟦!glass-clear⟧glassEffect(.regular.interactive())
      Text("Glass").⟦glass=system⟧⟦!glass-no-container⟧⟦!glass-around-button⟧⟦!glass-on-content⟧glassEffect()
    }
  }
}
`,
  'App/Info.plist': `<?xml version="1.0"?>
<plist><dict>
  <!-- <key>UIDesignRequiresCompatibility</key><true/> -->
  ⟦!old-look-key⟧<key>UIDesignRequiresCompatibility</key><false/>
  ⟦splash=system⟧<key>UILaunchScreen</key><dict/>
  ⟦!portrait-lock⟧<key>UISupportedInterfaceOrientations</key>
  <array><string>UIInterfaceOrientationPortrait</string><string>UIInterfaceOrientationLandscapeLeft</string></array>
</dict></plist>
`,
};

FIXTURES['SwiftUI: drawn parts'] = {
  'App/Shell.swift': String.raw`import SwiftUI

struct Shell: View {
  var body: some View {
    ZStack(alignment: .bottom) {
      VStack { HeaderView(title: "Home"); Content() }
      CustomTabBar(selected: $tab)
      if open { BottomSheetView { Filter() } }
      if menu { DropdownMenu() }
      if ask { CustomAlert(text: "Delete?") }
      if photo { OptionsSheet() }
      if first { SplashView() }
      if tour { WelcomeModal() }
      BottomToolbar()
    }
  }
}

⟦tabs=drawn⟧struct CustomTabBar: View {
  var body: some View { HStack { ForEach(tabs) { Text($0.title) } } }
}
⟦header=drawn⟧struct HeaderView: View {
  var body: some View { HStack { Text(title); Spacer() }.frame(height: 56) }
}
⟦sheet=drawn⟧struct BottomSheetView<Content: View>: View {
  var body: some View { VStack { content }.offset(y: drag) }
}
⟦menu=drawn⟧struct DropdownMenu: View { var body: some View { VStack { Text("Copy") } } }
⟦alert=drawn⟧struct CustomAlert: View { var body: some View { VStack { Text(text) } } }
⟦choice=drawn⟧struct OptionsSheet: View { var body: some View { VStack { Text("Camera") } } }
⟦splash=drawn⟧struct SplashView: View { var body: some View { ZStack { Image("logo") } } }
⟦cover=drawn⟧struct WelcomeModal: View { var body: some View { VStack { Text("Hello") } } }
⟦toolbar=drawn⟧struct BottomToolbar: View { var body: some View { HStack { Button("Edit") { } } } }
struct OldTabBar: View { var body: some View { HStack { Text("nobody uses this one") } } }
struct Menu: Codable { let name: String }
`,
  'App/Parts.swift': String.raw`import SwiftUI

struct Settings: View {
  var body: some View {
    ScrollView {
      SearchBar(text: $query)
      ⟦list=drawn⟧LazyVStack { ForEach(rows) { Row($0) } }
      LazyVStack { Text("one block, no rows") }
      CustomSwitch(on: $on)
      SegmentedControl(items: days)
      TimePickerView(time: $time)
      PinPad(code: $code)
      ProfileHeader()
    }
    .⟦back=drawn⟧⟦back-hidden⟧navigationBarBackButtonHidden(true)
  }
}

⟦search=drawn⟧struct SearchBar: View { var body: some View { HStack { ⟦field=system⟧TextField("Search", text: $text) } } }
⟦switch=drawn⟧struct CustomSwitch: View { var body: some View { Capsule()⟦tap-not-button⟧.onTapGesture { on.toggle() } } }
struct RoundStyle⟦switch=drawn⟧: ToggleStyle { func makeBody(configuration: Configuration) -> some View { Capsule() } }
⟦segmented=drawn⟧struct SegmentedControl: View { var body: some View { HStack { ForEach(items) { Text($0) } } } }
⟦picker=drawn⟧struct TimePickerView: View { var body: some View { ScrollView { VStack { Text("08") } } } }
⟦field=drawn⟧struct PinPad: View { var body: some View { HStack { ForEach(0..<4) { _ in RoundedRectangle(cornerRadius: 8) } } } }
struct ProfileHeader: View { var body: some View { VStack { Text(name) } } }
`,
  'App/Looks.swift': String.raw`import SwiftUI
import CoreHaptics

struct Card: View {
  let engine = try? ⟦haptics=drawn⟧CHHapticEngine()
  var body: some View {
    HStack {
      ⟦icons=drawn⟧Image("ic_heart")
      Text("Price").⟦type=drawn⟧⟦fixed-text⟧font(.system(size: 17, weight: .bold))
      Text("Brand").⟦type=drawn⟧⟦!fixed-text⟧font(.custom("Inter", size: 17))
      Text("Small").font(⟦type=drawn⟧⟦fixed-text⟧Font.custom("Inter", fixedSize: 11))
    }
    .background(⟦colours=drawn⟧Color(red: 0.1, green: 0.2, blue: 0.3))
    .background(⟦colours=drawn⟧Color("Brand"))
    .overlay(photo.⟦glass=drawn⟧blur(radius: 20))
  }
}
`,
};

FIXTURES['SwiftUI: signals'] = {
  'App/Bars.swift': String.raw`import SwiftUI

struct Bars: View {
  var body: some View {
    ScrollView { Text("a") }
      .⟦bar-background⟧toolbarBackground(.indigo, for: .navigationBar)
      .⟦bar-background⟧toolbarBackgroundVisibility(.visible, for: .tabBar)
      .⟦!bar-background⟧toolbarBackground(.hidden, for: .tabBar)
      .toolbarBackgroundVisibility(.automatic, for: .tabBar)
      .⟦soft-edge⟧scrollEdgeEffectStyle(.soft, for: .top)
      .⟦!soft-edge⟧scrollEdgeEffectStyle(.hard, for: .bottom)
      .⟦own-bottom-bar⟧safeAreaInset(edge: .bottom) { Text("Total") }
      .⟦!own-bottom-bar⟧safeAreaBar(edge: .top) { Text("Filter") }
      .⟦one-look⟧preferredColorScheme(.light)
      .⟦text-scaling-off⟧dynamicTypeSize(.large)
      .⟦text-scaling-off⟧dynamicTypeSize(...DynamicTypeSize.xxxLarge)
      .⟦!text-scaling-off⟧dynamicTypeSize(...DynamicTypeSize.accessibility3)
      .⟦!one-look⟧preferredColorScheme(nil)
  }
}
`,
  'App/Glass.swift': String.raw`import SwiftUI

struct Loose: View {
  var body: some View {
    HStack {
      Image("photo").⟦glass=system⟧⟦glass-clear⟧glassEffect(.clear)
      Text("b").⟦glass=system⟧⟦glass-no-container⟧glassEffect(.regular, in: .capsule)
      Button("Send") { send() }.padding(12).⟦glass=system⟧⟦glass-around-button⟧glassEffect()
    }
  }
}
`,
  'App/Rows.swift': String.raw`import SwiftUI

struct Rows: View {
  var body: some View {
    ⟦list=system⟧List { ForEach(items) { Text($0).padding().⟦glass=system⟧⟦glass-on-content⟧glassEffect() } }
      .⟦toolbar=system⟧toolbar {
        ⟦toolbar=system⟧ToolbarItem { Button { } label: { Image(⟦icons=system⟧⟦toolbar-circle⟧systemName: "xmark.circle") } }
        ⟦toolbar=system⟧ToolbarItem { ⟦toolbar-empty⟧if busy { ProgressView() } }
        if busy { ⟦toolbar=system⟧ToolbarItem { Button("Stop") { }.⟦glass=system⟧⟦glass-in-toolbar⟧buttonStyle(.glass) } }
        ⟦toolbar=system⟧ToolbarItem { ⟦!toolbar-empty⟧if ready { Text("a") } else { Text("b") } }
        ⟦toolbar=system⟧ToolbarItem { Button { } label: { Image(⟦icons=system⟧⟦!toolbar-circle⟧systemName: "xmark") } }
        ⟦toolbar=system⟧ToolbarItem { Button("Save") { }.⟦!glass-in-toolbar⟧buttonStyle(.bordered) }
      }
  }
}
`,
  'App/Sheets.swift': String.raw`import SwiftUI

struct Sheets: View {
  var body: some View {
    Text("a")
      .⟦sheet=system⟧sheet(isPresented: $a) {
        Text("x")
          .⟦sheet-grabber⟧presentationDetents([.medium, .large])
          .⟦sheet-radius⟧presentationCornerRadius(24)
          .⟦sheet-background⟧presentationBackground(.white)
          .⟦sheet-locked⟧interactiveDismissDisabled()
      }
      .⟦sheet=system⟧sheet(isPresented: $b) { Text("y").⟦!sheet-grabber⟧presentationDetents([.medium]).⟦!sheet-locked⟧interactiveDismissDisabled(hasChanges) }
  }
}
`,
  'App/Sheets2.swift': String.raw`import SwiftUI

struct Sheets2: View {
  var body: some View {
    Text("a").⟦sheet=system⟧sheet(isPresented: $a) { Text("x").⟦!sheet-grabber⟧⟦!sheet-radius⟧⟦!sheet-background⟧presentationDetents([.medium, .large]).presentationDragIndicator(.visible) }
  }
}
`,
  'App/Small.swift': String.raw`import SwiftUI

struct Small: View {
  let wide = ⟦fixed-screen⟧UIScreen.main.bounds.width
  let fine = ⟦!fixed-screen⟧proxy.size.width
  let blue = Color(⟦old-blue⟧⟦colours=drawn⟧hex: "#007AFF")
  let own = Color(⟦!old-blue⟧⟦colours=drawn⟧hex: "#0057D9")
  var body: some View {
    VStack {
      Text("Account").⟦capital-headings⟧textCase(.uppercase)
      Text("Account").⟦!capital-headings⟧textCase(nil)
      ⟦switch=system⟧⟦switch-frame⟧Toggle("", isOn: $a).frame(width: 51, height: 31)
      ⟦switch=system⟧⟦!switch-frame⟧Toggle("", isOn: $b).frame(maxWidth: .infinity)
      ⟦field=system⟧⟦key-offer⟧SecureField("Password", text: $p)
      Button("A") { }.buttonStyle(.borderedProminent)
      Button("B") { }.⟦!glass-prominent⟧buttonStyle(.borderedProminent)
      Button("C") { }.⟦glass=system⟧⟦glass-prominent⟧buttonStyle(.glassProminent)
    }
    .⟦!back-hidden⟧navigationBarBackButtonHidden(false)
  }
}
`,
  'App/Info.plist': `<plist><dict>
  ⟦old-look-key⟧<key>UIDesignRequiresCompatibility</key><true/>
  ⟦portrait-lock⟧<key>UISupportedInterfaceOrientations</key>
  <array><string>UIInterfaceOrientationPortrait</string></array>
</dict></plist>
`,
};

FIXTURES['UIKit in Swift: parts of the system'] = {
  'App/MainTabs.swift': String.raw`import UIKit

⟦tabs=system⟧final class MainTabs: UITabBarController {
  override func viewDidLoad() {
    super.viewDidLoad()
    let home = ⟦header=system⟧⟦back=system⟧UINavigationController(rootViewController: HomeController())
    home.navigationBar.⟦largeTitle=system⟧prefersLargeTitles = true
    viewControllers = [home]
  }
}
`,
  'App/HomeController.swift': String.raw`import UIKit

⟦list=system⟧final class HomeController: UITableViewController {
  private let day = ⟦picker=system⟧UIDatePicker()
  private let wifi = ⟦switch=system⟧UISwitch()
  private let kind = ⟦segmented=system⟧UISegmentedControl(items: ["Day", "Week"])
  private let name = ⟦field=system⟧UITextField()

  func setUp() {
    navigationItem.rightBarButtonItem = ⟦toolbar=system⟧UIBarButtonItem(image: ⟦icons=system⟧UIImage(systemName: "plus"), style: .plain, target: self, action: #selector(add))
    navigationItem.searchController = ⟦search=system⟧UISearchController(searchResultsController: nil)
    name.font = .⟦type=system⟧preferredFont(forTextStyle: .body)
    name.textColor = ⟦colours=system⟧UIColor.label
    // UITabBar() and UIToolbar() by hand would be drawn
  }

  @objc func add() {
    let box = ⟦alert=system⟧UIAlertController(title: "Delete?", message: nil, preferredStyle: .alert)
    present(box, animated: true)
    ⟦haptics=system⟧UIImpactFeedbackGenerator(style: .light).impactOccurred()
  }

  func choose(_ button: ⟦toolbar=system⟧UIBarButtonItem) {
    let list = ⟦choice=system⟧⟦!choice-source⟧UIAlertController(title: nil, message: nil, preferredStyle: .actionSheet)
    list.popoverPresentationController?.sourceItem = button
    present(list, animated: true)
  }

  func open() {
    navigationController?.⟦back=system⟧pushViewController(DetailController(), animated: true)
    let page = FilterController()
    page.⟦sheet=system⟧modalPresentationStyle = .pageSheet
    let film = CameraController()
    film.⟦cover=system⟧modalPresentationStyle = .fullScreen
    present(⟦share=system⟧UIActivityViewController(activityItems: [url], applicationActivities: nil), animated: true)
  }
}
`,
  'App/Glass.swift': String.raw`import UIKit

final class GlassController: UIViewController {
  func setUp() {
    let look = ⟦!bar-background⟧UINavigationBarAppearance()
    look.configureWithTransparentBackground()
    navigationItem.standardAppearance = look
    let first = UIVisualEffectView(effect: ⟦glass=system⟧UIGlassEffect())
    let second = UIVisualEffectView(effect: ⟦glass=system⟧⟦!glass-no-container⟧UIGlassEffect())
    let group = UIVisualEffectView(effect: ⟦glass=system⟧UIGlassContainerEffect())
    let page = ⟦!webview-no-swipe-back⟧WKWebView(frame: .zero)
    page.allowsBackForwardNavigationGestures = true
    navigationController?.interactivePopGestureRecognizer?.⟦!swipe-back-off⟧isEnabled = true
  }
}
`,
  'App/Fonts.swift': String.raw`import UIKit

enum Fonts {
  static let title = UIFontMetrics(forTextStyle: .title1).scaledFont(for: ⟦type=drawn⟧⟦!fixed-text⟧UIFont(name: "Inter", size: 28)!)
}
`,
};

FIXTURES['UIKit in Swift: signals'] = {
  'App/Bars.swift': String.raw`import UIKit
import WebKit

final class BarsController: UIViewController {
  let toolbar = ⟦toolbar=system⟧⟦own-bar-object⟧UIToolbar()
  func setUp() {
    let look = ⟦bar-background⟧UINavigationBarAppearance()
    look.configureWithOpaqueBackground()
    navigationItem.standardAppearance = look
    navigationController?.⟦swipe-back-off⟧interactivePopGestureRecognizer?.isEnabled = false
    navigationItem.⟦back=drawn⟧⟦back-hidden⟧hidesBackButton = true
    ⟦sheet-locked⟧isModalInPresentation = true
    ⟦one-look⟧overrideUserInterfaceStyle = .light
    sheet.⟦sheet-grabber⟧detents = [.medium(), .large()]
    sheet.⟦sheet-radius⟧preferredCornerRadius = 20
    label.font = .⟦type=drawn⟧⟦fixed-text⟧systemFont(ofSize: 17)
    let first = UIVisualEffectView(effect: ⟦glass=system⟧UIGlassEffect())
    let second = UIVisualEffectView(effect: ⟦glass=system⟧⟦glass-no-container⟧UIGlassEffect())
    let page = ⟦webview-no-swipe-back⟧WKWebView(frame: view.bounds)
  }

  func choose() {
    let list = ⟦choice=system⟧⟦choice-source⟧UIAlertController(title: nil, message: nil, preferredStyle: .actionSheet)
    present(list, animated: true)
  }
}
`,
  'App/Kind.swift': String.raw`import UIKit

let isPad = UIDevice.current.⟦fixed-screen⟧userInterfaceIdiom == .pad
⟦!own-bar-object⟧extension UITabBar { var height: CGFloat { 49 } }
func cell(for table: ⟦list=system⟧UITableView) -> UITableViewCell? { nil }
if let bar = view as? UINavigationBar { bar.isHidden = true }
`,
};

FIXTURES['UIKit in Objective-C, storyboard and xib'] = {
  'App/RootController.h': String.raw`#import <UIKit/UIKit.h>

@class UITabBarController;
⟦list=system⟧@interface RootController : UITableViewController
@end
`,
  'App/RootController.m': String.raw`#import <UIKit/UIKit.h>
#import "RootController.h"

@implementation RootController
- (void)setUp {
  /* UISwitch *old = [[UISwitch alloc] init]; */
  ⟦switch=system⟧UISwitch *wifi = [[UISwitch alloc] init];
  self.navigationController.navigationBar.⟦largeTitle=system⟧prefersLargeTitles = YES;
  self.navigationController.⟦swipe-back-off⟧interactivePopGestureRecognizer.enabled = NO;
  self.⟦sheet-locked⟧modalInPresentation = YES;
  self.title.font = [UIFont ⟦type=system⟧preferredFontForTextStyle:UIFontTextStyleBody];
  self.price.font = [UIFont ⟦type=drawn⟧⟦fixed-text⟧systemFontOfSize:17];
  self.price.textColor = [⟦colours=system⟧UIColor secondaryLabelColor];
  self.view.backgroundColor = [UIColor ⟦colours=drawn⟧colorWithRed:0.1 green:0.2 blue:0.3 alpha:1];
  self.icon.image = [UIImage ⟦icons=system⟧systemImageNamed:@"star"];
  [⟦toolbar=system⟧⟦own-bar-object⟧[UIToolbar alloc] initWithFrame:CGRectZero];
  self.bar.⟦bar-background⟧barTintColor = UIColor.redColor;
  ⟦webview-no-swipe-back⟧[[WKWebView alloc] initWithFrame:CGRectZero];
}

- (void)choose {
  ⟦choice=system⟧⟦choice-source⟧UIAlertController *list = [UIAlertController alertControllerWithTitle:nil message:nil preferredStyle:UIAlertControllerStyleActionSheet];
  NSLog(@"UITabBar and UINavigationController are only words here");
}
@end
`,
  'App/Base.lproj/Main.storyboard': `<?xml version="1.0" encoding="UTF-8"?>
<document type="com.apple.InterfaceBuilder3.CocoaTouch.Storyboard.XIB">
  <!-- <switch opaque="NO"/> -->
  <scenes>
    ⟦tabs=system⟧<tabBarController id="t1">
      ⟦tabs=system⟧⟦bar-background⟧<tabBar key="tabBar" contentMode="scaleToFill">
        <color key="barTintColor" white="1" alpha="1" colorSpace="custom" customColorSpace="genericGamma22GrayColorSpace"/>
      </tabBar>
    </tabBarController>
    ⟦header=system⟧⟦back=system⟧<navigationController id="n1">
      ⟦header=system⟧⟦!bar-background⟧⟦largeTitle=system⟧<navigationBar key="navigationBar" largeTitles="YES"/>
    </navigationController>
    ⟦list=system⟧<tableView id="v1"/>
    ⟦switch=system⟧<switch opaque="NO"/>
    ⟦field=system⟧<textField placeholder="Name">⟦type=system⟧<fontDescription key="fontDescription" style="UICTFontTextStyleBody"/></textField>
    <label text="Price">⟦type=drawn⟧⟦fixed-text⟧<fontDescription key="fontDescription" type="system" pointSize="17"/></label>
    <label text="Hint"><color key="textColor" ⟦colours=system⟧systemColor="secondaryLabelColor"/></label>
    <view>⟦colours=drawn⟧<color key="backgroundColor" red="0.1" green="0.2" blue="0.3" alpha="1" colorSpace="custom" customColorSpace="sRGB"/></view>
    <image name="star" ⟦icons=system⟧catalog="system"/>
  </scenes>
</document>
`,
  'App/Row.xib': `<?xml version="1.0" encoding="UTF-8"?>
<document type="com.apple.InterfaceBuilder3.CocoaTouch.XIB">
  ⟦segmented=system⟧<segmentedControl opaque="NO"/>
  ⟦picker=system⟧<datePicker/>
</document>
`,
  'App/Base.lproj/LaunchScreen.storyboard': `⟦splash=system⟧<document launchScreen="YES"><tabBar/></document>
`,
};

FIXTURES['Xcode project, colour sets, app icons'] = {
  'Shop.xcodeproj/project.pbxproj': String.raw`// !$*UTF8*$!
{
	buildSettings = {
		⟦portrait-lock⟧INFOPLIST_KEY_UISupportedInterfaceOrientations_iPhone = UIInterfaceOrientationPortrait;
		⟦old-look-key⟧INFOPLIST_KEY_UIDesignRequiresCompatibility = YES;
		⟦one-look⟧INFOPLIST_KEY_UIUserInterfaceStyle = Dark;
		⟦splash=system⟧INFOPLIST_KEY_UILaunchScreen_Generation = YES;
		IPHONEOS_DEPLOYMENT_TARGET = 18.0;
	};
	buildSettings = { IPHONEOS_DEPLOYMENT_TARGET = 17.0; };
}
`,
  'Shop/App.swift': 'import SwiftUI\n',
  'Shop/Assets.xcassets/Brand.colorset/Contents.json': `⟦colour-versions⟧{ "colors": [
  { "idiom": "universal", "color": { "color-space": "srgb", "components": { "red": "0.1" } } },
  { "idiom": "universal", "appearances": [{ "appearance": "luminosity", "value": "dark" }], "color": { "components": { "red": "0.9" } } }
] }
`,
  'Shop/Assets.xcassets/Label.colorset/Contents.json': '{ "colors": [{ "idiom": "universal", "color": { "platform": "ios", "reference": "labelColor" } }] }\n',
};

FIXTURES['Colour sets with all four versions'] = {
  'Shop/App.swift': 'import SwiftUI\n',
  'Shop/Assets.xcassets/Brand.colorset/Contents.json': `⟦!colour-versions⟧{ "colors": [
  { "idiom": "universal", "color": { "components": { "red": "0.1" } } },
  { "idiom": "universal", "appearances": [{ "appearance": "luminosity", "value": "dark" }], "color": { "components": { "red": "0.9" } } },
  { "idiom": "universal", "appearances": [{ "appearance": "contrast", "value": "high" }], "color": { "components": { "red": "0" } } },
  { "idiom": "universal", "appearances": [{ "appearance": "luminosity", "value": "dark" }, { "appearance": "contrast", "value": "high" }], "color": { "components": { "red": "1" } } }
] }
`,
};

FIXTURES['Jetpack Compose: parts of the system'] = {
  'app/build.gradle.kts': String.raw`plugins { id("com.android.application") }
android { defaultConfig { minSdk = 26; ⟦!old-target⟧targetSdk = 36 } }
dependencies {
  // implementation("androidx.compose.material:material:1.7.0")
  implementation(platform("androidx.compose:compose-bom:2026.12.00"))
  implementation("androidx.compose.material3:material3")
}
`,
  'app/src/main/java/shop/Main.kt': String.raw`package shop

import androidx.activity.compose.BackHandler
⟦!material2-compose⟧import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.*
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.navigation.compose.NavHost

// NavigationRail { } and ModalDrawer { } are only words here
@Composable
fun Main() {
  val haptics = ⟦haptics=system⟧LocalHapticFeedback.current
  ⟦!scaffold-padding⟧Scaffold(
    topBar = {
      ⟦header=system⟧⟦largeTitle=system⟧LargeTopAppBar(title = { Text("NavigationBar") }, navigationIcon = {
        IconButton(onClick = back) { Icon(⟦icons=system⟧⟦!ios-marks⟧Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back") }
      })
    },
    bottomBar = {
      ⟦tabs=system⟧NavigationBar {
        NavigationBarItem(selected = true, onClick = {}, icon = {}, label = { Text("Home") }, ⟦!tabs-without-words⟧alwaysShowLabel = true)
      }
    },
  ) { padding ->
    ⟦back=system⟧NavHost(nav, startDestination = "home", modifier = Modifier.padding(padding)) { }
  }
  ⟦back=drawn⟧⟦!back-caught⟧BackHandler(enabled = hasChanges) { ask = true }
  CompositionLocalProvider(⟦!small-targets⟧LocalMinimumInteractiveComponentSize provides 48.dp) { ⟦!old-segmented⟧ButtonGroup(overflowIndicator = { }) { } }
}
`,
  'app/src/main/java/shop/Form.kt': String.raw`package shop

import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.ListItem
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedSecureTextField
import androidx.compose.material3.Switch as M3Switch
import androidx.compose.material3.TextField
import androidx.compose.material3.TimePicker
import androidx.compose.material3.SearchBar

@Composable
fun Form() {
  LazyColumn { items(rows) { ⟦list=system⟧ListItem(headlineContent = { Text(it.name, style = ⟦type=system⟧MaterialTheme.typography.bodyLarge) }) } }
  ⟦switch=system⟧M3Switch(checked = on, onCheckedChange = { on = it })
  ⟦field=system⟧TextField(state = name, modifier = Modifier.background(⟦colours=system⟧MaterialTheme.colorScheme.surface))
  ⟦field=system⟧⟦!key-offer⟧OutlinedSecureTextField(state = password, modifier = Modifier.semantics { contentType = ContentType.Password })
  ⟦picker=system⟧TimePicker(state = rememberTimePickerState())
  ⟦menu=system⟧DropdownMenu(expanded = open, onDismissRequest = { open = false }) { }
  ⟦sheet=system⟧⟦!two-back-presses⟧ModalBottomSheet(onDismissRequest = close) { }
  ⟦alert=system⟧AlertDialog(onDismissRequest = close, confirmButton = { })
  ⟦search=system⟧SearchBar(inputField = { }, expanded = open, onExpandedChange = { open = it }) { }
  context.startActivity(Intent.⟦share=system⟧createChooser(send, null))
}

@Preview
@Composable
fun FormPreview() {
  NavigationBar { }
  BackHandler { }
}
`,
  'app/src/main/java/shop/Theme.kt': String.raw`package shop

import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.lightColorScheme

private val Light = ⟦!contrast-versions⟧⟦!baseline-purple⟧lightColorScheme(primary = ⟦colours=drawn⟧Color(0xFF0B57D0))
private val LightHighContrast = lightColorScheme(primary = ⟦colours=drawn⟧Color(0xFF002A6B))

@Composable
fun ShopTheme(content: @Composable () -> Unit) {
  ⟦!expressive-purple⟧MaterialExpressiveTheme(colorScheme = if (Build.VERSION.SDK_INT >= 31) ⟦colours=system⟧dynamicLightColorScheme(LocalContext.current) else Light, content = content)
}
`,
  'app/src/main/java/shop/MainActivity.kt': String.raw`package shop

import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen

class MainActivity : ComponentActivity() {
  override fun onCreate(state: Bundle?) {
    ⟦splash=system⟧installSplashScreen()
    enableEdgeToEdge()
    ⟦!back-old-code⟧onBackPressedDispatcher.addCallback(this) { }
    ⟦!live-colours⟧Notification.ProgressStyle().addProgressSegment(Segment(100))
    ⟦!old-announce⟧view.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE)
    view.⟦haptics=system⟧performHapticFeedback(⟦!buzz⟧HapticFeedbackConstants.CONFIRM)
    controller.show(⟦!bars-hidden⟧WindowInsetsCompat.Type.systemBars())
  }
}
`,
  'app/src/main/AndroidManifest.xml': `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  ⟦!sms-codes⟧<uses-permission android:name="android.permission.VIBRATE"/>
  ⟦!rtl-off⟧<application android:supportsRtl="true" ⟦!back-preview-off⟧android:enableOnBackInvokedCallback="true">
    ⟦!second-splash⟧<activity android:name=".MainActivity" ⟦!portrait-lock⟧android:screenOrientation="unspecified" android:exported="true"/>
  </application>
</manifest>
`,
  'app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml': `<!-- icon -->
⟦!icon-one-colour⟧<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@color/icon"/><foreground android:drawable="@drawable/icon"/><monochrome android:drawable="@drawable/icon_one"/>
</adaptive-icon>
`,
};

FIXTURES['Jetpack Compose: drawn parts'] = {
  'app/build.gradle.kts': 'plugins { id("com.android.application") }\nandroid { defaultConfig { targetSdk = 36 } }\n',
  'app/src/main/java/shop/Home.kt': String.raw`package shop

import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.ui.draw.blur
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.Popup

@Composable
fun Home() {
  AppTopBar(title = "Home")
  ⟦list=drawn⟧LazyColumn { items(rows) { Row { Text(it.name, fontSize = ⟦type=drawn⟧15.sp) } } }
  ⟦field=drawn⟧BasicTextField(value = name, onValueChange = { })
  ⟦alert=drawn⟧Dialog(onDismissRequest = close) { Box { Text("Delete?") } }
  ⟦menu=drawn⟧Popup { Column { Text("Copy") } }
  Box(Modifier.⟦glass=drawn⟧blur(20.dp).background(⟦colours=drawn⟧Color(0x80FFFFFF)))
  BottomNavBar(selected)
  AppSwitch(on) { }
  BottomSheetPanel()
  ShareMenu()
  ActionSheet()
  WheelPicker()
  SearchField()
  SplashScreen()
}

@Composable
⟦tabs=drawn⟧fun BottomNavBar(selected: Int) { Row { Icon(painterResource(R.drawable.home), null) } }

@Composable
⟦header=drawn⟧fun AppTopBar(title: String) { Row(Modifier.height(56.dp)) { Text(title) } }

@Composable
⟦switch=drawn⟧fun AppSwitch(on: Boolean, change: (Boolean) -> Unit) { Box(Modifier.clickable { change(!on) }) }

@Composable
⟦sheet=drawn⟧fun BottomSheetPanel() = Surface(Modifier.offset(y = drag)) { Text("Filter") }

@Composable
fun UnusedTopBar() { Row { Text("nobody calls this") } }
@Composable
⟦share=drawn⟧fun ShareMenu() { Column { Text("Mail") } }
@Composable
⟦choice=drawn⟧fun ActionSheet() { Column { Text("Camera") } }
@Composable
⟦picker=drawn⟧fun WheelPicker() { Column { Text("08") } }
@Composable
⟦search=drawn⟧fun SearchField() { Row { ⟦field=drawn⟧BasicTextField(state) } }
@Composable
⟦splash=drawn⟧fun SplashScreen() { Box { Image(painterResource(R.drawable.logo), null) } }
`,
};

FIXTURES['Jetpack Compose: signals'] = {
  'gradle/libs.versions.toml': `[versions]
material3 = "1.5.0"
⟦old-target⟧targetSdk = "35"
# targetSdk = "34"
[libraries]
material3 = { group = "androidx.compose.material3", name = "material3", version.ref = "material3" }
`,
  'app/build.gradle.kts': 'plugins { id("com.android.application") }\n',
  'app/src/main/java/shop/Looks.kt': String.raw`package shop

⟦material2-compose⟧import androidx.compose.material.BottomNavigation
import androidx.activity.compose.BackHandler
import androidx.compose.material.icons.Icons
import androidx.compose.material3.CenterAlignedTopAppBar
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedSecureTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme

private val Light = ⟦contrast-versions⟧lightColorScheme(primary = ⟦colours=drawn⟧Color(0xFF0B57D0))
private val Dark = ⟦baseline-purple⟧darkColorScheme()

@Composable
fun Looks() {
  ⟦expressive-purple⟧MaterialExpressiveTheme { Content() }
  ⟦scaffold-padding⟧Scaffold(topBar = { ⟦header=system⟧⟦centred-title⟧CenterAlignedTopAppBar(title = { Text("Shop") }) }) { _ -> List() }
  ⟦tabs=system⟧BottomNavigation { Item(⟦tabs-without-words⟧alwaysShowLabel = false) }
  ⟦sheet=system⟧⟦two-back-presses⟧ModalBottomSheet(onDismissRequest = close) { }
  ⟦field=system⟧⟦key-offer⟧OutlinedSecureTextField(state = password)
  ⟦segmented=system⟧⟦old-segmented⟧SingleChoiceSegmentedButtonRow { }
  ⟦back=drawn⟧⟦back-caught⟧BackHandler { }
  Icon(⟦icons=system⟧⟦ios-marks⟧Icons.Filled.ArrowBackIosNew, null)
  Text("Price", ⟦type=drawn⟧⟦text-in-dp⟧fontSize = with(LocalDensity.current) { 14.dp.toSp() })
  Box(Modifier.clickable(source, ⟦no-ripple⟧indication = null) { })
  CompositionLocalProvider(⟦small-targets⟧LocalMinimumInteractiveComponentSize provides Dp.Unspecified) { }
  val state = rememberTimePickerState(⟦clock-fixed⟧is24Hour = true)
  if (⟦fixed-screen⟧isTablet()) Wide()
}
`,
  'app/src/main/java/shop/MainActivity.kt': String.raw`package shop

class MainActivity : ComponentActivity() {
  ⟦back-old-code⟧override fun onBackPressed() { finish() }
  fun setUp() {
    ⟦bar-colours⟧window.statusBarColor = 0
    controller.⟦bars-hidden⟧hide(WindowInsetsCompat.Type.systemBars())
    val top = resources.getIdentifier(⟦status-bar-number⟧"status_bar_height", "dimen", "android")
    ⟦portrait-lock⟧requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
    view.⟦old-announce⟧announceForAccessibility("Saved")
    (getSystemService(VIBRATOR_SERVICE) as Vibrator).⟦buzz⟧vibrate(effect)
    ⟦one-look⟧AppCompatDelegate.setDefaultNightMode(AppCompatDelegate.MODE_NIGHT_NO)
    Notification.⟦live-colours⟧ProgressStyle().addProgressSegment(Segment(100).setColor(Color.GREEN))
  }
}
⟦second-splash⟧class SplashActivity : ComponentActivity()
`,
  'app/src/main/AndroidManifest.xml': `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <!-- android:screenOrientation="landscape" -->
  ⟦sms-codes⟧<uses-permission android:name="android.permission.READ_SMS"/>
  <application ⟦rtl-off⟧android:supportsRtl="false"
    ⟦back-preview-off⟧android:enableOnBackInvokedCallback="false">
    ⟦second-splash⟧<activity android:name=".SplashActivity"
      ⟦portrait-lock⟧android:screenOrientation="portrait">
      <intent-filter>⟦splash=system⟧<category android:name="android.intent.category.LAUNCHER"/></intent-filter>
    </activity>
  </application>
</manifest>
`,
  'app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml': `⟦icon-one-colour⟧<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@color/icon"/><foreground android:drawable="@drawable/icon"/>
</adaptive-icon>
`,
};

FIXTURES['Jetpack Compose: a centred title on one page only'] = {
  'app/build.gradle.kts': 'plugins { id("com.android.application") }\n',
  'app/src/main/java/shop/Bars.kt': String.raw`package shop

import androidx.compose.material3.CenterAlignedTopAppBar
import androidx.compose.material3.TopAppBar

@Composable
fun Bars() {
  ⟦header=system⟧⟦!centred-title⟧CenterAlignedTopAppBar(title = { Text("Shop") })
  ⟦header=system⟧TopAppBar(title = { Text("Cart") })
}
`,
};

FIXTURES['Android Views: parts of the platform'] = {
  'app/build.gradle': String.raw`plugins { id 'com.android.application' }
android { defaultConfig { ⟦!old-target⟧targetSdkVersion 37 } }
dependencies { implementation 'com.google.android.material:material:1.14.0' }
`,
  'app/src/main/res/layout/activity_main.xml': `<?xml version="1.0" encoding="utf-8"?>
<androidx.coordinatorlayout.widget.CoordinatorLayout xmlns:android="http://schemas.android.com/apk/res/android" xmlns:app="http://schemas.android.com/apk/res-auto">
  <!-- <Switch android:id="@+id/old"/> -->
  ⟦header=system⟧<com.google.android.material.appbar.AppBarLayout>
    ⟦largeTitle=system⟧<com.google.android.material.appbar.CollapsingToolbarLayout>
      ⟦header=system⟧<com.google.android.material.appbar.MaterialToolbar app:navigationIcon="@drawable/arrow_back"/>
    </com.google.android.material.appbar.CollapsingToolbarLayout>
  </com.google.android.material.appbar.AppBarLayout>
  ⟦list=drawn⟧<androidx.recyclerview.widget.RecyclerView android:id="@+id/list"/>
  ⟦switch=system⟧<com.google.android.material.materialswitch.MaterialSwitch android:text="Wi-Fi"/>
  ⟦field=system⟧<com.google.android.material.textfield.TextInputLayout android:hint="Password">
    ⟦field=system⟧⟦!key-offer⟧<com.google.android.material.textfield.TextInputEditText android:inputType="textPassword" android:autofillHints="password"/>
  </com.google.android.material.textfield.TextInputLayout>
  <TextView android:textSize=⟦!text-in-dp⟧⟦type=drawn⟧"16sp" ⟦!tall-scripts⟧android:includeFontPadding="true" android:textColor="⟦colours=system⟧?attr/colorOnSurface"/>
  <TextView ⟦type=system⟧android:textAppearance="?attr/textAppearanceBodyLarge" android:textColor="⟦colours=drawn⟧#FF112233"/>
  ⟦tabs=system⟧<com.google.android.material.bottomnavigation.BottomNavigationView ⟦!tabs-without-words⟧app:labelVisibilityMode="labeled"/>
</androidx.coordinatorlayout.widget.CoordinatorLayout>
`,
  'app/src/main/res/values/themes.xml': `<resources>
  ⟦!material2-theme⟧<style name="Theme.Shop" parent="Theme.Material3.DayNight.NoActionBar">
    ⟦!bar-colours⟧<item name="android:statusBarColor">@android:color/transparent</item>
    ⟦!edge-to-edge-off⟧<item name="android:windowOptOutEdgeToEdgeEnforcement">false</item>
  </style>
  ⟦splash=system⟧<style name="Theme.Shop.Start" parent="Theme.SplashScreen"/>
  ⟦!status-bar-number⟧<dimen name="bar_height">64dp</dimen>
</resources>
`,
  'app/src/main/java/shop/MainActivity.java': String.raw`package shop;

import android.view.View;
import androidx.appcompat.widget.PopupMenu;
import com.google.android.material.bottomsheet.BottomSheetDialogFragment;
import com.google.android.material.datepicker.MaterialDatePicker;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.google.android.material.search.SearchView;
import com.google.android.material.timepicker.MaterialTimePicker;
import com.google.android.material.button.MaterialButtonToggleGroup;
import com.google.android.material.snackbar.Snackbar;

public class MainActivity extends AppCompatActivity {
  void open(View button) {
    ⟦menu=system⟧PopupMenu menu = new PopupMenu(this, button);
    new ⟦alert=system⟧MaterialAlertDialogBuilder(this).setTitle("Delete?").show();
    ⟦picker=system⟧MaterialDatePicker.Builder.datePicker().build();
    new ⟦picker=system⟧MaterialTimePicker.Builder().⟦!clock-fixed⟧setHour(8).build();
    ⟦search=system⟧SearchView search = findViewById(R.id.search);
    ⟦segmented=system⟧MaterialButtonToggleGroup group = findViewById(R.id.days);
    String words = "new BottomNavigationView(this)";
  }
  static class Filter ⟦sheet=system⟧extends BottomSheetDialogFragment { }
}
`,
};

FIXTURES['Android Views: signals'] = {
  'app/build.gradle': String.raw`plugins { id 'com.android.application' }
android { defaultConfig { minSdkVersion 23
  ⟦old-target⟧targetSdkVersion 34 } }
`,
  'app/src/main/res/layout/activity_login.xml': `<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android" xmlns:app="http://schemas.android.com/apk/res-auto">
  <TextView ⟦text-in-dp⟧android:textSize="14dp"/>
  <TextView ⟦tall-scripts⟧android:includeFontPadding="false" ⟦!text-in-dp⟧⟦type=drawn⟧android:textSize="14sp"/>
  ⟦field=system⟧⟦key-offer⟧<EditText android:inputType="textPassword"/>
  ⟦field=system⟧⟦!key-offer⟧<EditText android:inputType="text"/>
  ⟦switch=system⟧<Switch android:text="Wi-Fi"/>
  <ImageView android:src="⟦ios-marks⟧@drawable/ic_arrow_back_ios"/>
  ⟦segmented=system⟧<com.google.android.material.tabs.TabLayout/>
  ⟦tabs=system⟧<com.google.android.material.bottomnavigation.BottomNavigationView ⟦tabs-without-words⟧app:labelVisibilityMode="unlabeled"/>
</LinearLayout>
`,
  'app/src/main/res/values/themes.xml': `<resources>
  ⟦material2-theme⟧<style name="Theme.Shop" parent="Theme.MaterialComponents.DayNight">
    ⟦bar-colours⟧<item name="android:statusBarColor">@color/brand</item>
    <item name="⟦edge-to-edge-off⟧android:windowOptOutEdgeToEdgeEnforcement">true</item>
  </style>
  ⟦status-bar-number⟧<dimen name="status_bar_height">24dp</dimen>
</resources>
`,
  'app/src/main/java/shop/LoginActivity.java': String.raw`package shop;

import android.view.KeyEvent;
import android.view.View;
import androidx.appcompat.app.AlertDialog;

public class LoginActivity extends AppCompatActivity {
  @Override public ⟦back-old-code⟧void onBackPressed() { super.onBackPressed(); }
  @Override public boolean onKeyDown(int key, KeyEvent event) { return key == KeyEvent.⟦back-old-code⟧KEYCODE_BACK; }
  void ask() { new ⟦alert=system⟧AlertDialog.Builder(this).show(); }
  void full(View view) { view.setSystemUiVisibility(View.⟦bars-hidden⟧SYSTEM_UI_FLAG_IMMERSIVE_STICKY); }
}
`,
};

FIXTURES['Flutter: every part is drawn'] = {
  'pubspec.yaml': `name: shop
environment:
  sdk: ^3.10.0
  flutter: ">=3.50.0"
dependencies:
  flutter:
    sdk: flutter
  cupertino_native: ^0.4.0
⟦splash=system⟧flutter_native_splash:
  color: "#ffffff"
`,
  'lib/main.dart': String.raw`import 'package:flutter/material.dart';
import 'package:flutter/cupertino.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';

// CupertinoTabBar( is only a word here
class Home extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: ⟦header=drawn⟧AppBar(title: Text('AlertDialog(', style: Theme.of(context).⟦type=drawn⟧textTheme.titleLarge)),
      bottomNavigationBar: ⟦tabs=drawn⟧NavigationBar(destinations: const []),
      body: ⟦list=drawn⟧ListView(children: [
        ⟦list=drawn⟧ListTile(title: Text('Price', style: TextStyle(⟦type=drawn⟧fontSize: 14))),
        ⟦switch=drawn⟧⟦!material-switch-on-ios⟧Switch.adaptive(value: on, onChanged: change),
        ⟦field=drawn⟧⟦!key-offer⟧TextField(obscureText: true, autofillHints: const [AutofillHints.password]),
        ⟦menu=drawn⟧PopupMenuButton<String>(itemBuilder: items),
        ⟦segmented=drawn⟧SegmentedButton<int>(segments: days, selected: {1}),
        Icon(⟦icons=drawn⟧⟦!ios-marks⟧Icons.arrow_back),
        Container(color: Theme.of(context).⟦colours=system⟧colorScheme.surface),
        Container(color: ⟦colours=drawn⟧Color(0xFF0B57D0)),
      ]),
    );
  }
  void more(BuildContext context) {
    ⟦sheet=drawn⟧showModalBottomSheet(context: context, builder: filter);
    ⟦alert=drawn⟧showDialog(context: context, builder: ask);
    ⟦picker=drawn⟧showDatePicker(context: context, firstDate: a, lastDate: b);
    HapticFeedback.lightImpact();⟦haptics=system⟧
    SharePlus.instance.share(ShareParams(text: 'a'));⟦share=system⟧
  }
}

class Ask extends StatelessWidget {
  Widget build(BuildContext context) => ⟦back=drawn⟧⟦!pop-scope⟧PopScope(canPop: false, child: ⟦search=drawn⟧SearchAnchor(builder: b, suggestionsBuilder: s));
}
`,
  'lib/tabs.dart': String.raw`import 'package:flutter/widgets.dart';
import 'package:cupertino_native/cupertino_native.dart';

Widget tabs() => ⟦tabs=system@ios⟧CNTabBar(items: items, currentIndex: 0);
`,
  'lib/model.dart': String.raw`import 'package:shop/api.dart';

class Drawer { final String name; Drawer(this.name); }
final drawer = Drawer('kitchen');
`,
};

FIXTURES['Flutter: signals'] = {
  'pubspec.yaml': 'name: shop\ndependencies:\n  flutter:\n    sdk: flutter\n',
  'lib/main.dart': String.raw`import 'package:flutter/material.dart';
import 'package:flutter/cupertino.dart';
import 'package:liquid_glass_renderer/liquid_glass_renderer.dart';⟦glass=drawn⟧

Widget page() => ⟦back=drawn⟧⟦pop-scope⟧WillPopScope(onWillPop: ask, child: Column(children: [
  ⟦header=drawn⟧⟦flutter-old-bars⟧CupertinoNavigationBar(middle: Text('Shop')),
  ⟦header=drawn⟧⟦largeTitle=drawn⟧⟦flutter-old-bars⟧CupertinoSliverNavigationBar(largeTitle: Text('Shop')),
  ⟦sheet=drawn⟧BottomSheet(onClosing: close, builder: (_) => rows),
  ⟦header=drawn⟧⟦!flutter-old-bars⟧AppBar(title: Text('Shop')),
  ⟦switch=drawn⟧⟦material-switch-on-ios⟧Switch(value: on, onChanged: change),
  ⟦field=drawn⟧TextField(⟦key-offer⟧obscureText: true),
  ⟦field=drawn⟧TextField(obscureText: false),
  ⟦glass=drawn⟧⟦see-through⟧BackdropFilter(filter: blur),
  Icon(⟦icons=drawn⟧⟦ios-marks⟧Icons.arrow_back_ios_new),
  MediaQuery(data: data.copyWith(textScaler: ⟦text-scaling-off⟧TextScaler.noScaling), child: child),
  MediaQuery(data: data.copyWith(textScaler: ⟦!text-scaling-off⟧TextScaler.linear(1.4)), child: child),
]));

void main() {
  SystemChrome.⟦portrait-lock⟧setPreferredOrientations([DeviceOrientation.portraitUp, DeviceOrientation.portraitDown]);
  SystemChrome.⟦!portrait-lock⟧setPreferredOrientations([DeviceOrientation.portraitUp, DeviceOrientation.landscapeLeft]);
  SystemChrome.setEnabledSystemUIMode(⟦bars-hidden⟧SystemUiMode.immersive);
  SystemChrome.setEnabledSystemUIMode(⟦!bars-hidden⟧SystemUiMode.edgeToEdge);
  runApp(MaterialApp(⟦one-look⟧themeMode: ThemeMode.light, theme: ThemeData(⟦no-ripple⟧splashFactory: NoSplash.splashFactory)));
  runApp(MaterialApp(⟦!one-look⟧themeMode: ThemeMode.system, theme: ThemeData(⟦!no-ripple⟧splashFactory: InkSparkle.splashFactory)));
}
`,
};

FIXTURES['.NET MAUI: controls of the system'] = {
  'Shop.csproj': `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup><TargetFrameworks>net10.0-android;net10.0-ios</TargetFrameworks>⟦!maui-material2⟧<UseMaui>true</UseMaui><UseMaterial3>true</UseMaterial3></PropertyGroup>
  <ItemGroup>⟦splash=system⟧<MauiSplashScreen Include="Resources/Splash/splash.svg"/></ItemGroup>
</Project>
`,
  'AppShell.xaml': `<?xml version="1.0" encoding="UTF-8" ?>
⟦header=system⟧⟦back=system⟧⟦!empty-shell⟧<Shell xmlns="http://schemas.microsoft.com/dotnet/2021/maui" ⟦!bar-background⟧Shell.TitleColor="Black">
  <!-- <FlyoutPage/> -->
  ⟦tabs=system⟧<TabBar><Tab Title="Home"/></TabBar>
</Shell>
`,
  'MainPage.xaml': `<ContentPage xmlns="http://schemas.microsoft.com/dotnet/2021/maui">
  ⟦list=drawn⟧<CollectionView ItemsSource="{Binding Items}"/>
  ⟦switch=system⟧<Switch IsToggled="True"/>
  ⟦field=system⟧<Entry Placeholder="Name"/>
  ⟦picker=system⟧<DatePicker/>
  ⟦search=system⟧<SearchBar/>
  <Label Text="Price" ⟦type=drawn⟧FontSize="17" ⟦!text-scaling-off⟧FontAutoScalingEnabled="True" ⟦colours=drawn⟧TextColor="#112233"/>
</ContentPage>
`,
  'MainPage.xaml.cs': String.raw`namespace Shop;
public partial class MainPage : ContentPage {
  async void Ask() {
    await ⟦alert=system⟧DisplayAlertAsync("Delete?", "DisplayActionSheet(", "Yes");
    await ⟦choice=system⟧DisplayActionSheetAsync("Photo", "Cancel", null, "Camera");
    await Navigation.⟦cover=system⟧PushModalAsync(new CameraPage());
    await ⟦share=system⟧Share.Default.RequestAsync(new ShareTextRequest("a"));
    ⟦haptics=system⟧HapticFeedback.Default.Perform(HapticFeedbackType.Click);
  }
}
`,
  'Other.xaml': '<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"><Switch/></Window>\n',
};

FIXTURES['.NET MAUI: signals'] = {
  'Shop.csproj': `<Project><PropertyGroup><TargetFrameworks>net8.0-android;net8.0-ios</TargetFrameworks>
  ⟦maui-material2⟧<UseMaui>true</UseMaui></PropertyGroup></Project>
`,
  'AppShell.xaml': `⟦header=system⟧⟦back=system⟧⟦empty-shell⟧<Shell xmlns="http://schemas.microsoft.com/dotnet/2021/maui"
  ⟦bar-background⟧Shell.BackgroundColor="{StaticResource Brand}">
  <Label Text="Price" ⟦text-scaling-off⟧FontAutoScalingEnabled="False"/>
  <Label Text="Terms" ⟦colours=drawn⟧TextColor=⟦old-blue⟧"#007AFF"/>
  <Label Text="Help" ⟦colours=drawn⟧TextColor=⟦!old-blue⟧"#0057D9"/>
</Shell>
`,
};

FIXTURES['Compose Multiplatform: system on Android, drawn on iOS'] = {
  'gradle/libs.versions.toml': '[plugins]\ncomposeMultiplatform = { id = "org.jetbrains.compose", version = "1.10.0" }\n',
  'composeApp/src/commonMain/kotlin/App.kt': String.raw`package shop

import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch

@Composable
fun App() {
  ⟦tabs=system@android⟧⟦tabs=drawn@ios⟧NavigationBar { }
  ⟦switch=system@android⟧⟦switch=drawn@ios⟧Switch(checked = on, onCheckedChange = { })
  ⟦field=system@android⟧⟦field=drawn@ios⟧OutlinedTextField(value = name, onValueChange = { })
}
`,
  'composeApp/src/androidMain/kotlin/MainActivity.kt': 'package shop\n\nclass MainActivity : ComponentActivity()\n',
  'composeApp/src/iosMain/kotlin/MainViewController.kt': String.raw`package shop

import androidx.compose.ui.window.ComposeUIViewController
import platform.UIKit.UIActivityViewController

fun MainViewController() = ⟦drawn-shell⟧ComposeUIViewController { App() }
fun share() = ⟦share=system⟧UIActivityViewController(listOf("a"), null)
`,
  'composeApp/src/desktopMain/kotlin/main.kt': 'package shop\nimport androidx.compose.material3.NavigationRail\nfun main() { NavigationRail { } }\n',
  'iosApp/iosApp/App.swift': 'import SwiftUI\n@main struct App: SwiftUI.App { var body: some Scene { WindowGroup { ComposeView() } } }\n',
};

FIXTURES['Compose Multiplatform under a SwiftUI shell'] = {
  'gradle/libs.versions.toml': '[plugins]\ncomposeMultiplatform = { id = "org.jetbrains.compose", version = "1.10.0" }\n',
  'composeApp/src/iosMain/kotlin/MainViewController.kt': String.raw`package shop

fun HomeController() = ⟦!drawn-shell⟧ComposeUIViewController { Home() }
`,
  'iosApp/iosApp/App.swift': String.raw`import SwiftUI

struct Shell: View {
  var body: some View { ⟦tabs=system⟧TabView { HomeView() } }
}
`,
};

const EXPO = (more = {}) => JSON.stringify({ name: 'shop', dependencies: { expo: '~58.1.5', 'expo-router': '~58.1.2', 'react-native': '0.88.2', 'expo-system-ui': '~58.0.1', ...more } }, null, 2);
const EXPO_SETTINGS = `{ "expo": {
  "name": "shop",
  ⟦!portrait-lock⟧"orientation": "default",
  ⟦!one-look⟧⟦!look-needs-package⟧"userInterfaceStyle": "automatic",
  "android": { ⟦!back-preview-off⟧"predictiveBackGestureEnabled": true, "adaptiveIcon": { ⟦!icon-one-colour⟧"monochromeImage": "./one.png" } }
} }
`;

FIXTURES['Expo: parts of the system'] = {
  'package.json': EXPO({ '@expo/ui': '~58.2.1', 'expo-glass-effect': '~58.0.6', 'expo-symbols': '~58.0.3', 'expo-haptics': '~58.0.2', 'react-native-webview': '13.16.0' }),
  'app.json': EXPO_SETTINGS,
  'app/_layout.tsx': String.raw`import { NativeTabs } from 'expo-router/native-tabs';
// import { Tabs } from 'expo-router';

export default function Layout() {
  const text = '<Tabs><Tabs.Screen /></Tabs>';
  return (
    ⟦tabs=system⟧⟦!native-tabs-colours⟧<NativeTabs>
      ⟦!tab-comes-and-goes⟧<NativeTabs.Trigger name="home" hidden={false}>
        ⟦icons=system⟧<NativeTabs.Trigger.Icon sf="house.fill" md="home" />
        <NativeTabs.Trigger.Label>Home, Modal, BlurView</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      ⟦!too-many-tabs⟧<NativeTabs.Trigger name="search" role="search" />
    </NativeTabs>
  );
}
`,
  'app/home/_layout.tsx': String.raw`import { Stack } from 'expo-router/stack';

export default function HomeLayout() {
  return (
    ⟦back=system⟧<Stack screenOptions={{ ⟦largeTitle=system@ios⟧headerLargeTitleEnabled: true }}>
      ⟦header=system⟧<Stack.Screen name="index" options={{ title: 'Home', ⟦search=system⟧headerSearchBarOptions: { placeholder: 'Search' } }} />
      <Stack.Screen name="filter" options={{ ⟦sheet=system⟧⟦!form-sheet-header⟧⟦!sheet-background⟧presentation: 'formSheet', headerShown: false,
        ⟦!sheet-grabber⟧sheetAllowedDetents: [0.5, 1], sheetGrabberVisible: true }} />
      <Stack.Screen name="camera" options={{ ⟦cover=system⟧presentation: 'fullScreenModal', ⟦!swipe-back-off⟧gestureEnabled: true }} />
      ⟦toolbar=system⟧<Stack.Toolbar placement="bottom" />
    </Stack>
  );
}
`,
  'app/home/index.tsx': String.raw`import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { ActionSheetIOS, Alert, Platform, PlatformColor, Share, Switch, Text, TextInput, View } from 'react-native';
import { Color, Link } from 'expo-router';
import { BottomSheet, Picker } from '@expo/ui';
import Slider from '@react-native-community/slider';

export default function Home() {
  const ask = () => ⟦alert=system⟧Alert.alert('Delete?');
  const choose = () => {
    if (Platform.OS === 'ios') ⟦choice=system@ios⟧⟦!choice-ios-only⟧⟦choice-source⟧ActionSheetIOS.showActionSheetWithOptions(options, done);
    else setOpen(true);
  };
  const send = () => ⟦share=system⟧Share.share({ message: 'a' });
  const tap = () => ⟦haptics=system⟧Haptics.selectionAsync();
  return (
    <View>
      ⟦switch=system⟧⟦!thumb-colour⟧<Switch value={on} onValueChange={setOn} />
      ⟦field=system⟧⟦!key-offer⟧<TextInput secureTextEntry autoComplete="password" />
      ⟦sheet=system⟧<BottomSheet isPresented={open} onDismiss={close} />
      ⟦picker=system⟧<Picker selectedValue={day} />
      ⟦icons=system⟧⟦!symbol-ios-only⟧<SymbolView name={{ ios: 'house', android: 'home' }} />
      <Text style={{ color: ⟦colours=system⟧PlatformColor('label') }} ⟦type=system@ios⟧dynamicTypeRamp="body">Home</Text>
      <Text style={{ color: ⟦colours=system@ios⟧Color.ios.label }}>Home</Text>
      ⟦!link-menu-unreachable⟧<Link href="/a"><Link.Trigger>A</Link.Trigger>
        ⟦menu=system@ios⟧<Link.Menu><Link.MenuAction title="Copy" /></Link.Menu>
      </Link>
    </View>
  );
}
`,
  'app/home/glass.tsx': String.raw`import { GlassContainer, GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { WebView } from 'react-native-webview';

export default function Glass() {
  if (!isLiquidGlassAvailable()) return <Plain />;
  return (
    ⟦glass=system@ios⟧⟦!glass-container-spacing⟧<GlassContainer spacing={12}>
      ⟦glass=system@ios⟧⟦!glass-no-container⟧⟦!glass-old-systems⟧⟦!glass-square⟧⟦!glass-fade⟧⟦!glass-on-content⟧<GlassView style={{ borderRadius: 20 }} />
      ⟦glass=system@ios⟧<GlassView style={{ borderRadius: 20 }} />
      ⟦!webview-no-swipe-back⟧<WebView source={{ uri }} allowsBackForwardNavigationGestures />
    </GlassContainer>
  );
}
`,
  'app/home/filter.web.tsx': 'import { Modal } from \'react-native\';\nexport default () => <Modal transparent />;\n',
};

FIXTURES['Expo: drawn parts'] = {
  'package.json': EXPO({ '@gorhom/bottom-sheet': '^5.2.0', '@expo/vector-icons': '^15.0.0', 'expo-blur': '~58.0.2', '@shopify/flash-list': '2.1.0' }),
  'app.json': EXPO_SETTINGS,
  'app/_layout.tsx': String.raw`import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppHeader } from '../components/AppHeader';

export default function Layout() {
  return (
    ⟦tabs=drawn⟧<Tabs>
      ⟦header=drawn⟧<Tabs.Screen name="index" options={{ tabBarIcon: () => ⟦icons=drawn⟧<Ionicons name="home" /> }} />
      <Tabs.Screen name="shop" options={{ ⟦header=drawn⟧header: () => <AppHeader title="Shop" /> }} />
    </Tabs>
  );
}
`,
  'app/index.tsx': String.raw`import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import BottomSheet from '@gorhom/bottom-sheet';
import { FlashList } from '@shopify/flash-list';
import { BlurView } from 'expo-blur';
import { router } from 'expo-router';
import { AppSwitch } from '../components/AppSwitch';
import { SegmentedControl } from '../components/SegmentedControl';
import { ActionSheet, DropdownMenu, ShareSheet } from '../components/layers';
import DateField from '../components/PriceCard';

export default function Home() {
  return (
    <View>
      ⟦list=drawn⟧<FlatList data={items} renderItem={row} />
      ⟦list=drawn⟧<FlashList data={items} renderItem={row} />
      ⟦sheet=drawn⟧<BottomSheet snapPoints={['50%']}><Text>Filter</Text></BottomSheet>
      ⟦alert=drawn⟧⟦modal-no-back⟧<Modal visible={ask} transparent animationType="fade"><View><Text>Delete?</Text></View></Modal>
      ⟦picker=drawn⟧<FlatList data={hours} snapToInterval={44} />⟦list=drawn⟧
      ⟦search=drawn⟧⟦field=system⟧<TextInput placeholder="Search products" returnKeyType="search" />
      ⟦back=drawn⟧⟦no-answer-to-touch⟧<Pressable onPress={() => router.back()}><Text>{'‹'}</Text><Icon name="chevron-left" /></Pressable>
      ⟦glass=drawn⟧⟦!blur-in-bar⟧⟦see-through⟧<BlurView intensity={40} />
      ⟦switch=drawn⟧<Pressable accessibilityRole="switch" onPress={toggle} />
      <AppSwitch on={on} /><SegmentedControl items={days} />
      <ActionSheet /><DropdownMenu /><ShareSheet />
      <DateField />
    </View>
  );
}

const styles = StyleSheet.create({ title: { ⟦type=drawn⟧fontSize: 20, color: ⟦colours=drawn⟧'#112233' } });
`,
  'components/AppHeader.tsx': String.raw`import { Text, View } from 'react-native';
⟦header=drawn⟧export function AppHeader({ title }) { return <View><Text>{title}</Text></View>; }
`,
  'components/AppSwitch.tsx': String.raw`import { Pressable, View } from 'react-native';
⟦switch=drawn⟧export const AppSwitch = ({ on }) => <Pressable><View /></Pressable>;
`,
  'components/SegmentedControl.tsx': String.raw`import { Pressable, View } from 'react-native';
⟦segmented=drawn⟧export function SegmentedControl({ items }) { return <View>{items.map((one) => <Pressable key={one} />)}</View>; }
`,
  'components/layers.tsx': String.raw`import { Text, View } from 'react-native';
⟦choice=drawn⟧export function ActionSheet() { return <View><Text>Camera</Text></View>; }
⟦menu=drawn⟧export function DropdownMenu() { return <View><Text>Copy</Text></View>; }
⟦share=drawn⟧export function ShareSheet() { return <View><Text>Mail</Text></View>; }
export function UnusedToolbar() { return <View><Text>nobody uses this one</Text></View>; }
`,
  'components/PriceCard.tsx': 'import { View } from \'react-native\';\nexport default function PriceCard() { return <View />; }\n',
};

FIXTURES['Expo: signals'] = {
  'package.json': JSON.stringify({ name: 'shop', dependencies: { expo: '~55.0.1', 'expo-router': '~55.0.2', 'react-native': '0.83.1', 'expo-glass-effect': '~55.0.1', 'expo-symbols': '~55.0.1',
    'expo-blur': '~55.0.1', 'react-native-webview': '13.16.0' } }, null, 2),
  'app.config.ts': String.raw`export default {
  name: 'shop',
  ⟦portrait-lock⟧orientation: 'portrait',
  ⟦look-needs-package⟧userInterfaceStyle: 'automatic',
  ios: { infoPlist: { ⟦old-look-key⟧UIDesignRequiresCompatibility: true } },
  android: { ⟦back-preview-off⟧predictiveBackGestureEnabled: false, ⟦icon-one-colour⟧adaptiveIcon: { foregroundImage: './icon.png' } },
  plugins: [['expo-build-properties', { android: { ⟦old-target⟧targetSdkVersion: 35 } }]],
};
`,
  'app/_layout.tsx': String.raw`import { NativeTabs } from 'expo-router/unstable-native-tabs';

export default function Layout() {
  return (
    ⟦tabs=system⟧<NativeTabs ⟦native-tabs-colours⟧backgroundColor="#fff" ⟦native-tabs-hex⟧tintColor="#112233">⟦colours=drawn⟧
      <NativeTabs.Trigger name="a" />
      <NativeTabs.Trigger name="b" ⟦tab-comes-and-goes⟧hidden={!signedIn} />
      <NativeTabs.Trigger name="c" />
      <NativeTabs.Trigger name="d" />
      <NativeTabs.Trigger name="e" />
      ⟦too-many-tabs⟧<NativeTabs.Trigger name="f" />
    </NativeTabs>
  );
}
`,
  'app/a/_layout.tsx': String.raw`import { Stack } from 'expo-router';

export default function A() {
  return (
    ⟦back=system⟧<Stack screenOptions={{ ⟦bar-background⟧headerStyle: { backgroundColor: brand }, ⟦ios-slide⟧animation: 'ios_from_right' }}>
      ⟦header=system⟧<Stack.Screen name="form" options={{ ⟦swipe-back-off⟧gestureEnabled: false, ⟦back-hidden⟧headerBackVisible: false }} />
      <Stack.Screen name="filter" options={{ ⟦sheet=system⟧⟦form-sheet-header⟧⟦sheet-background⟧presentation: 'formSheet', contentStyle: { backgroundColor: 'white' },
        ⟦sheet-grabber⟧sheetAllowedDetents: [0.5, 1], ⟦sheet-radius⟧sheetCornerRadius: 24, ⟦sheet-locked⟧gestureEnabled: false }} />
      <Stack.Screen name="me" options={{ ⟦toolbar=drawn⟧⟦header-own-view⟧headerRight: () => <Avatar /> }} />
      <Stack.Screen name="you" options={{ ⟦!ios-slide⟧animation: 'slide_from_right', ⟦!header-own-view⟧headerRight: () => null }} />
      ⟦toolbar=system⟧<Stack.Toolbar><Stack.Toolbar.Menu /></Stack.Toolbar>
    </Stack>
  );
}
`,
  'app/a/index.tsx': String.raw`import { AccessibilityInfo, ActionSheetIOS, BackHandler, I18nManager, Platform, Switch, Text, TextInput, TouchableOpacity, Vibration, View } from 'react-native';
import { GlassContainer as Unused, GlassView } from 'expo-glass-effect';
import { SymbolView } from 'expo-symbols';
import { BlurView } from 'expo-blur';
import { Link } from 'expo-router';
import { WebView } from 'react-native-webview';

⟦rtl-off⟧I18nManager.allowRTL(false);

export default function Page() {
  useEffect(() => ⟦back-caught⟧BackHandler.addEventListener('hardwareBackPress', close), []);
  const choose = () => ⟦choice=system@ios⟧⟦choice-ios-only⟧⟦choice-source⟧ActionSheetIOS.showActionSheetWithOptions(options, done);
  const say = () => ⟦old-announce⟧AccessibilityInfo.announceForAccessibility('Saved');
  const wide = ⟦fixed-screen⟧Platform.isPad;
  return (
    <View>
      <Text ⟦text-scaling-off⟧allowFontScaling={false} style={{ ⟦tall-scripts⟧includeFontPadding: false, fontFamily: ⟦sf-on-android⟧'SF Pro Text' }}>Price</Text>
      <Text ⟦!text-scaling-off⟧allowFontScaling style={{ ⟦!tall-scripts⟧includeFontPadding: true, fontFamily: ⟦!sf-on-android⟧'Inter' }}>Price</Text>
      <Text ⟦!text-scaling-off⟧maxFontSizeMultiplier={2} style={{ color: ⟦old-blue⟧⟦colours=drawn⟧'#007AFF' }}>Link</Text>
      ⟦switch=system⟧<Switch ⟦thumb-colour⟧thumbColor="white" value={on} />
      ⟦field=system⟧⟦key-offer⟧<TextInput secureTextEntry />
      ⟦icons=system⟧⟦symbol-ios-only⟧<SymbolView name="house.fill" />
      ⟦glass=system@ios⟧⟦glass-old-systems⟧⟦glass-no-container⟧⟦glass-square⟧<GlassView ⟦glass-fade⟧style={{ opacity: 0.5 }} />
      {items.map((one) => ⟦glass=system@ios⟧⟦glass-on-content⟧⟦glass-old-systems⟧⟦glass-no-container⟧⟦glass-square⟧<GlassView key={one} />)}
      ⟦fade-only⟧<TouchableOpacity onPress={() => ⟦buzz⟧⟦haptics=drawn⟧Vibration.vibrate(10)} />
      ⟦webview-no-swipe-back⟧<WebView source={{ uri }} />
      ⟦link-menu-unreachable⟧<Link href="/b"><Link.Preview /></Link>
      <TabBar />
    </View>
  );
}

⟦tabs=drawn⟧function TabBar() {
  return <View>⟦glass=drawn⟧⟦blur-in-bar⟧<BlurView intensity={80} /></View>;
}
`,
};

FIXTURES['Expo: glass, colours and touch, the finer points'] = {
  'package.json': EXPO({ 'expo-glass-effect': '~58.0.6' }),
  'app.json': EXPO_SETTINGS,
  'app/_layout.tsx': String.raw`import { NativeTabs } from 'expo-router/native-tabs';
import { DynamicColorIOS } from 'react-native';

export default () => (
  ⟦tabs=system⟧<NativeTabs ⟦native-tabs-colours⟧⟦!native-tabs-hex⟧tintColor={⟦colours=system⟧DynamicColorIOS({ light: 'black', dark: 'white' })}>
    <NativeTabs.Trigger name="index" />
  </NativeTabs>
);
`,
  'app/index.tsx': String.raw`import { GlassContainer, GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Pressable, TouchableOpacity } from 'react-native';

export default () => (
  ⟦glass=system@ios⟧⟦glass-container-spacing⟧<GlassContainer>
    ⟦glass=system@ios⟧<GlassView style={{ borderRadius: 12 }} />
    ⟦glass=system@ios⟧⟦!glass-no-container⟧<GlassView style={{ borderRadius: 12 }} />
    <Pressable android_ripple={{ borderless: true }} />
    ⟦!fade-only⟧<TouchableOpacity />
  </GlassContainer>
);
`,
};

const NAVIGATION = (tabs, more = {}) => JSON.stringify({ name: 'shop',
  dependencies: { 'react-native': '0.88.2', '@react-navigation/native': tabs, '@react-navigation/bottom-tabs': tabs, ...more } }, null, 2);
const TABS = String.raw`import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
`;

FIXTURES['React Navigation 7: native stack, drawn tab bar'] = {
  'package.json': NAVIGATION('^7.24.0'),
  'src/Tabs.tsx': `${TABS}
export function Tabs() {
  return (
    ⟦tabs=drawn⟧<Tab.Navigator>
      ⟦header=drawn⟧<Tab.Screen name="Home" component={HomeStack} options={{ ⟦!bar-background⟧headerStyle: { backgroundColor: 'red' } }} />
    </Tab.Navigator>
  );
}
function HomeStack() {
  return (
    ⟦back=system⟧<Stack.Navigator>
      ⟦header=system⟧<Stack.Screen name="List" component={List} />
      <Stack.Screen name="Film" component={Film} options={{ headerShown: false, ⟦cover=system⟧presentation: 'modal', ⟦sheet-locked⟧gestureEnabled: false }} />
    </Stack.Navigator>
  );
}
`,
  'src/Old.tsx': String.raw`import { createStackNavigator } from '@react-navigation/stack';
import { createDrawerNavigator } from '@react-navigation/drawer';
import { createMaterialTopTabNavigator } from '@react-navigation/material-top-tabs';

const OldStack = createStackNavigator();
const Drawer = createDrawerNavigator();
const Top = ⟦segmented=drawn⟧createMaterialTopTabNavigator();
export const Old = () => (
  ⟦back=drawn⟧<OldStack.Navigator screenOptions={{ headerShown: false }}>
    <OldStack.Screen name="A" component={A} />
  </OldStack.Navigator>
);
export const Side = () => ⟦tabs=drawn⟧<Drawer.Navigator screenOptions={{ headerShown: false }}><Drawer.Screen name="B" component={B} /></Drawer.Navigator>;
export const Days = () => <Top.Navigator />;
`,
};

FIXTURES['React Navigation 8: tab bar of the system, or custom'] = {
  'package.json': NAVIGATION('8.0.0-alpha.59'),
  'src/Tabs.tsx': `${TABS}
export const Tabs = () => ⟦tabs=system⟧<Tab.Navigator><Tab.Screen name="Home" component={Home} /></Tab.Navigator>;
export const Own = () => ⟦tabs=drawn⟧⟦header=drawn⟧<Tab.Navigator implementation="custom"><Tab.Screen name="Home" component={Home} /></Tab.Navigator>;
`,
};

FIXTURES['React Navigation, screens in one object'] = {
  'package.json': NAVIGATION('^7.24.0'),
  'src/navigation.ts': `${TABS}
import { createNativeBottomTabNavigator } from '@react-navigation/bottom-tabs/unstable';

const Home = ⟦back=system⟧⟦header=system⟧createNativeStackNavigator({ screens: { List: { screen: List }, Film: { screen: Film, options: { headerShown: false } } } });
const Bare = ⟦back=system⟧createNativeStackNavigator({ screenOptions: { headerShown: false }, screens: { A: { screen: A } } });
const Real = ⟦tabs=system⟧createNativeBottomTabNavigator({ screens: { Home: { screen: Home } } });
const Drawn = ⟦tabs=drawn⟧createBottomTabNavigator({ screenOptions: { headerShown: false }, screens: { Home: { screen: Home } } });
`,
};

FIXTURES['React Navigation without a version'] = {
  'package.json': NAVIGATION('*'),
  'src/Tabs.tsx': `${TABS}export const Tabs = () => ⟦tabs=unclear⟧<Tab.Navigator><Tab.Screen name="Home" component={Home} /></Tab.Navigator>;
`,
};

FIXTURES['React Native: wrappers, platform files, packages it does not know'] = {
  'package.json': JSON.stringify({ name: 'shop', dependencies: { 'react-native': '0.88.2', 'fancy-sheet': '1.0.0', '@shop/ui': 'workspace:*' } }, null, 2),
  'src/Page.tsx': String.raw`import { FancySheet } from 'fancy-sheet';
import { SearchBar } from '@shop/ui';
import { AppSwitch } from './AppSwitch';
import { FormSwitch } from './FormSwitch';
import { AppHeader } from './AppHeader';
import DateSheet from './MyBottomSheet';
import { ToolBar as Toolbar } from './names';
import { Alert, Modal, Switch } from 'react-native';
import { TopBar } from './TopBar';

export default function Page() {
  return (
    <>
      ⟦sheet=unclear⟧<FancySheet />
      <SearchBar /><AppSwitch /><FormSwitch /><AppHeader /><DateSheet /><Toolbar />
    </>
  );
}
`,
  'src/AppSwitch.tsx': String.raw`import { Switch, View } from 'react-native';
export function AppSwitch() { return <View>⟦switch=system⟧<Switch value /></View>; }
`,
  'src/FormSwitch.tsx': String.raw`import { Text, View } from 'react-native';
import { AppSwitch } from './AppSwitch';
export function FormSwitch() { return <View><Text>Wi-Fi</Text><AppSwitch /></View>; }
`,
  'src/AppHeader.ios.tsx': String.raw`import { View } from 'react-native';
⟦header=drawn⟧export function AppHeader() { return <View />; }
`,
  'src/AppHeader.android.tsx': String.raw`import { View } from 'react-native';
⟦header=drawn⟧export function AppHeader() { return <View />; }
`,
  'src/MyBottomSheet.tsx': String.raw`import { View } from 'react-native';
⟦sheet=drawn⟧export default function MyBottomSheet() { return <View />; }
`,
  'src/names.tsx': String.raw`import { View } from 'react-native';
⟦toolbar=drawn⟧function Toolbar() { return <View />; }
export { Toolbar as ToolBar };
`,
  'src/TopBar.tsx': 'import { View } from \'react-native\';\nexport const TopBar = () => <View />;\n',
  'src/Types.ts': String.raw`import type { Switch } from 'react-native';
export type Header = { Switch: string };
export const labels = { Modal: 'Modal', Alert: 'Alert', TabBar: '<TabBar />' };
`,
  'src/Page.test.tsx': 'import { Modal } from \'react-native\';\nexport const x = <Modal transparent />;\n',
};

FIXTURES['Android signs in React Native'] = {
  'package.json': JSON.stringify({ name: 'shop', dependencies: { 'react-native': '0.88.2', '@expo/vector-icons': '^15.0.0' } }),
  'src/Back.tsx': String.raw`import { MaterialIcons } from '@expo/vector-icons';
import { Platform } from 'react-native';

export const Back = () => ⟦icons=drawn⟧<MaterialIcons ⟦ios-marks⟧name="arrow-back-ios" />;
export const Share = () => ⟦icons=drawn⟧<MaterialIcons name={Platform.OS === 'ios' ? ⟦!ios-marks⟧'ios-share' : 'share'} />;
`,
};

FIXTURES['Capacitor and Ionic: drawn by the page'] = {
  'package.json': JSON.stringify({ name: 'shop', dependencies: { '@capacitor/core': '^9.0.0', '@capacitor/haptics': '^9.0.0', '@ionic/react': '^8.7.0', react: '19.2.0', 'react-dom': '19.2.0' } }, null, 2),
  'capacitor.config.ts': String.raw`export default { appId: 'a.b', server: { ⟦!site-in-a-shell⟧url: 'http://localhost:5173' } };
`,
  'src/App.tsx': String.raw`import { IonHeader, IonTitle, IonToggle } from '@ionic/react';
import { Haptics } from '@capacitor/haptics';

export const App = () => (
  <>
    ⟦header=drawn⟧<IonHeader />
    ⟦largeTitle=drawn⟧<IonTitle size="large">Bag</IonTitle>
    <IonTitle>Bag</IonTitle>
    ⟦switch=drawn⟧<IonToggle checked />
    <button onClick={() => ⟦haptics=system⟧Haptics.impact()}>Buy</button>
    <TabBar />
    <div style={{ ⟦!see-through⟧backdropFilter: 'none' }} />
  </>
);
⟦tabs=drawn⟧function TabBar() { return <nav><a href="/">Home</a></nav>; }
`,
  'src/page.html': '<ion-app>⟦list=drawn⟧<ion-list></ion-list><!-- <ion-modal> --></ion-app>\n⟦largeTitle=drawn⟧<ion-title size="large">Bag</ion-title>\n',
  'src/app.css': `/* .bar { backdrop-filter: blur(9px) } */
body { ⟦!web-fixed-text⟧font: -apple-system-body; padding-top: ⟦!web-safe-area⟧env(safe-area-inset-top); }
.bar { ⟦glass=drawn⟧⟦!see-through⟧⟦!web-url-blur⟧backdrop-filter: blur(20px); }
.card { backdrop-filter: none; ⟦!web-private-glass⟧-webkit-appearance: none; }
@media (prefers-reduced-transparency: reduce) { .bar { backdrop-filter: none; background: white; } }
`,
  'ios/App/App/public/app.js': 'const Modal = 1;\n',
};

FIXTURES['Web shells: signals'] = {
  'package.json': `{ "name": "shop", "dependencies": {
  ⟦web-fixed-text⟧"@capacitor/core": "^9.0.0"
} }
`,
  'capacitor.config.json': '{ "appId": "a.b", "server": { ⟦site-in-a-shell⟧"url": "https://shop.example" } }\n',
  'src/app.css': `.bar { ⟦glass=drawn⟧⟦see-through⟧⟦web-url-blur⟧backdrop-filter: url(#bend) blur(20px); }
.top { padding-top: ⟦web-safe-area⟧var(--safe-area-inset-top); }
.glass { ⟦web-private-glass⟧-apple-visual-effect: -apple-system-glass-material; }
`,
};

FIXTURES['A website next to the app'] = {
  'apps/mobile/package.json': JSON.stringify({ name: 'mobile', dependencies: { 'react-native': '0.88.2' } }),
  'apps/mobile/src/App.tsx': 'import { Switch } from \'react-native\';\nexport const App = () => ⟦switch=system⟧<Switch value />;\n',
  'apps/web/package.json': JSON.stringify({ name: 'web', dependencies: { next: '17.0.0', 'react-dom': '19.2.0' } }),
  'apps/web/src/Header.tsx': 'export const Header = () => <div style={{ fontSize: 12, color: \'#112233\' }} />;\nexport const Page = () => <Header />;\n',
  'apps/web/src/site.css': '.bar { backdrop-filter: blur(9px) }\n',
};
FIXTURES['Swift: code for other systems and debug builds, content of sheets, names from packages'] = {
  'App/Main.swift': String.raw`import SwiftUI
import FloatingPanel

struct Main: View {
  var body: some View {
    #if os(tvOS)
    TabView { Text("television") }
    #elseif os(macOS) || targetEnvironment(macCatalyst)
    NavigationSplitView { List { } } detail: { }
    #else
    ⟦header=system⟧NavigationStack { Content() }
    #endif
    #if !os(watchOS) && canImport(UIKit)
    ⟦list=system⟧List { Text("phone") }
      #if DEBUG
      Toggle("Slow network", isOn: $slow)
      #endif
    #endif
    #if BETA
    ⟦switch=system⟧Toggle("New search", isOn: $beta)
    #else
    SearchField()
    #endif
  }
}

struct Content: View {
  var body: some View {
    VStack { Rows() }
      .⟦sheet=system⟧sheet(isPresented: $filter) { FilterSheet() }
      .⟦cover=system⟧fullScreenCover(isPresented: $hello) { WelcomeModal() }
      .⟦!sheet-locked⟧⟦sheet=unclear⟧overlay(BottomSheetView(position: $place))
    if sorting { SortSheet() }
    let menu: MoreMenu { build() }
  }
}
struct FilterSheet: View { var body: some View { VStack { Text("Filter") } } }
struct WelcomeModal: View { var body: some View { VStack { Text("Hello") } } }
⟦sheet=drawn⟧struct SortSheet: View { var body: some View { VStack { Text("Sort") } } }
`,
  'App/SearchField.swift': 'import SwiftUI\n⟦search=drawn⟧struct SearchField: View { var body: some View { HStack { ⟦field=system⟧TextField("Search", text: $text) } } }\n',
  'App/Other.swift': String.raw`import SwiftUI

struct Other: View {
  var body: some View { Text("a").⟦sheet=system⟧sheet(isPresented: $a) { SortSheet() } }
}
`,
};

FIXTURES['UIKit: the window of the app, controllers named like a part, types only'] = {
  'App/SceneDelegate.swift': String.raw`import UIKit

final class SceneDelegate: UIResponder {
  var window: UIWindow? = UIWindow(frame: ⟦!fixed-screen⟧UIScreen.main.bounds)
  func start() {
    let width = ⟦fixed-screen⟧UIScreen.main.bounds.width
    root.present(FilterSheet(), animated: true)
    root.present(ShareDialog(), animated: true)
  }
}

final class FilterSheet: UIViewController {
  override func viewDidLoad() { view.addSubview(UIStackView()) }
}
`,
  'App/Dialog.swift': String.raw`import UIKit

⟦share=drawn⟧final class ShareDialog: UIViewController {
  override func viewDidLoad() { transitioningDelegate = self; view.addSubview(UIStackView()) }
}
`,
  'App/Old.m': String.raw`#import <UIKit/UIKit.h>
#if TARGET_OS_TV
UITabBar *television = [[UITabBar alloc] init];
#endif
#if TARGET_OS_IOS && !TARGET_OS_MACCATALYST
UISwitch *phone = [[⟦switch=system⟧UISwitch alloc] init];
#endif
void ask(void) {
  ⟦alert=system⟧[[[UIAlertView alloc] initWithTitle:@"Delete?" message:nil delegate:nil cancelButtonTitle:@"No" otherButtonTitles:nil] show];
  ⟦glass=system⟧UIVisualEffectView *pane = [[UIVisualEffectView alloc] initWithEffect:effect];
}
`,
};

FIXTURES['Android Views: own classes, views from packages, windows, measures'] = {
  'app/build.gradle': 'plugins { id \'com.android.application\' }\nandroid { defaultConfig { targetSdkVersion 36 } }\n',
  'app/src/main/res/layout/activity_main.xml': `<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android">
  <shop.ui.SideBar/>
  <shop.ui.BottomBar/>
  ⟦tabs=unclear⟧<com.example.curved.CurvedBottomNavigationView/>
  <androidx.legacy.widget.ContentLoadingProgressBar/>
  <TextView android:textColorLink="⟦old-blue⟧⟦colours=drawn⟧#007AFF"/>
</LinearLayout>
`,
  'app/src/main/java/shop/ui/SideBar.kt': String.raw`package shop.ui

import com.google.android.material.bottomnavigation.BottomNavigationView

class SideBar(context: Context) : FrameLayout(context) {
  private val bar = ⟦tabs=system⟧BottomNavigationView(context)
  init { addView(bar) }
}
`,
  'app/src/main/java/shop/ui/BottomBar.java': String.raw`package shop.ui;

⟦tabs=drawn⟧public class BottomBar extends LinearLayout {
  BottomBar(Context context) { super(context); addView(new TextView(context)); }
}
`,
  'app/src/main/java/shop/target/Screens.kt': String.raw`package shop.target

import android.app.Dialog
import android.util.TypedValue
import androidx.fragment.app.DialogFragment
import com.composables.core.ModalBottomSheet
import com.example.fields.PasswordField
import shop.widgets.SearchBar

class Ask : ⟦alert=drawn⟧DialogFragment() {
  override fun onCreateView(inflater: LayoutInflater) = inflater.inflate(R.layout.ask, null)
}

@Composable
fun Screens() {
  ⟦sheet=unclear⟧ModalBottomSheet(state) { }
  ⟦field=unclear⟧PasswordField(state)
  SearchBar(state)
  val gap = ⟦!text-in-dp⟧TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, 8f, metrics)
  label.⟦text-in-dp⟧setTextSize(TypedValue.COMPLEX_UNIT_DIP, 14f)
  title.⟦!text-in-dp⟧setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
  window.⟦!bar-colours⟧statusBarColor = Color.TRANSPARENT
  window.⟦bar-colours⟧navigationBarColor = Color.BLACK
  val blue = ⟦colours=drawn⟧Color(⟦old-blue⟧0xFF007AFF)
  @Field(key = "wide") val wide = true
}
`,
  'app/src/main/java/shop/widgets/SearchBar.kt': String.raw`package shop.widgets

@Composable
⟦search=drawn⟧fun SearchBar(state: State) { Row { Text(state.text) } }
`,
  'app/src/main/java/shop/SplashDialog.kt': 'package shop\nimport android.app.Dialog\nfun splash(context: Context) = Dialog(context, R.style.Splash).show()\n',
};

FIXTURES['Flutter: top tabs, own box, a bar from a package'] = {
  'pubspec.yaml': 'name: shop\ndependencies:\n  flutter:\n    sdk: flutter\n  salomon_bottom_bar: ^3.3.2\n',
  'lib/main.dart': String.raw`import 'package:flutter/material.dart';
import 'package:salomon_bottom_bar/salomon_bottom_bar.dart';
import 'bar.dart';

Widget page() => Column(children: [
  ⟦segmented=drawn⟧TabBar(tabs: tabs),
  ⟦alert=drawn⟧Dialog(child: Text('Delete?')),
  ⟦tabs=unclear⟧SalomonBottomBar(items: items),
  ShopBottomBar(),
  Text('Link', style: TextStyle(color: ⟦colours=drawn⟧Color(⟦old-blue⟧0xFF007AFF))),
]);
`,
  'lib/bar.dart': 'import \'package:flutter/material.dart\';\n⟦tabs=drawn⟧class ShopBottomBar extends StatelessWidget { Widget build(BuildContext context) => Row(children: tabs); }\n',
};

FIXTURES['.NET MAUI: code for one system'] = {
  'Shop.csproj': '<Project><PropertyGroup><TargetFrameworks>net10.0-android;net10.0-ios</TargetFrameworks><UseMaui>true</UseMaui><UseMaterial3>true</UseMaterial3></PropertyGroup></Project>\n',
  'MainPage.xaml.cs': String.raw`namespace Shop;
public partial class MainPage : ContentPage {
  async void Ask() {
#if ANDROID
    await ⟦alert=system@android⟧DisplayAlertAsync("Delete?", "It is gone then.", "Yes");
#elif IOS || MACCATALYST
    await ⟦choice=system@ios⟧DisplayActionSheetAsync("Delete?", "Cancel", "Delete");
#else
    await Navigation.PushModalAsync(new AskPage());
#endif
  }
}
`,
};

FIXTURES['React Native: files for one system and their twins'] = {
  'package.json': JSON.stringify({ name: 'shop', dependencies: { 'react-native': '0.88.2', '@expo/vector-icons': '^15.0.0', 'expo-symbols': '~58.0.3' } }, null, 2),
  'src/Icon.ios.tsx': 'import { SymbolView } from \'expo-symbols\';\nexport const Icon = ({ name }) => ⟦icons=system⟧<SymbolView name={name} />;\n',
  'src/Icon.tsx': 'import { MaterialIcons } from \'@expo/vector-icons\';\nexport const Icon = ({ name }) => ⟦icons=drawn@android⟧<MaterialIcons name={name} />;\n',
  'src/Card.tsx': 'import { Modal } from \'react-native\';\nexport const Card = () => <Modal transparent />;\n',
  'src/Card.native.tsx': 'import { Switch } from \'react-native\';\nexport const Card = () => ⟦switch=system⟧<Switch value />;\n',
};

FIXTURES['React Native: what is no evidence'] = {
  'package.json': JSON.stringify({ name: 'shop', dependencies: { 'react-native': '0.88.2', '@react-navigation/drawer': '^7.5.0', 'react-native-gesture-handler': '~3.0.0',
    'react-native-drawer-layout': '^4.2.0', 'some-sheet': '2.0.0' } }, null, 2),
  'src/Side.tsx': String.raw`import { Drawer, useDrawerProgress, DRAWER_WIDTH, DrawerProvider } from 'react-native-drawer-layout';
import { Switch, TextInput } from 'react-native-gesture-handler';
import { I18nManager, Modal, StatusBar } from 'react-native';
import { ConfirmDialog } from './ConfirmDialog';
import type { Sheet } from 'some-sheet';

type Look = { fontSize: number; fontWeight: string };

if (language === 'ar') I18nManager.allowRTL(true);
else ⟦!rtl-off⟧I18nManager.allowRTL(false);

export function Side({ field, look }: { field: unknown; look: Look }) {
  const progress = useDrawerProgress(), input = field as TextInput;
  return (
    <DrawerProvider width={DRAWER_WIDTH}>
      <StatusBar ⟦bar-colours⟧backgroundColor="#0B57D0" />⟦colours=drawn⟧
      <StatusBar ⟦!bar-colours⟧backgroundColor="transparent" />
      ⟦tabs=drawn⟧<Drawer open={open} />
      ⟦switch=system⟧<Switch value />
      ⟦field=system⟧<TextInput />
      ⟦cover=system⟧⟦modal-no-back⟧<Modal visible={ask}><ConfirmDialog /></Modal>
    </DrawerProvider>
  );
}
`,
  'src/ConfirmDialog.tsx': 'import { Text, View } from \'react-native\';\nexport const ConfirmDialog = () => <View><Text>Delete?</Text></View>;\n',
};

FIXTURES['React Navigation: screens named like a part, bars of a drawn stack'] = {
  'package.json': NAVIGATION('^7.24.0', { '@react-navigation/stack': '^7.4.4', '@react-navigation/material-bottom-tabs': '6.2.29' }),
  'src/App.tsx': String.raw`import { createStackNavigator } from '@react-navigation/stack';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createMaterialBottomTabNavigator } from '@react-navigation/material-bottom-tabs';
import { FilterModal } from './FilterModal';

const Old = createStackNavigator();
const New = createNativeStackNavigator();
const Tab = createMaterialBottomTabNavigator();
export const A = () => (
  ⟦back=drawn⟧<Old.Navigator screenOptions={{ ⟦!bar-background⟧headerStyle: { backgroundColor: 'red' } }}>
    ⟦header=drawn⟧<Old.Screen name="A" component={Page} options={{ ⟦toolbar=drawn⟧⟦!header-own-view⟧headerRight: () => <Avatar /> }} />
  </Old.Navigator>
);
export const B = () => (
  ⟦back=system⟧<New.Navigator screenOptions={{ ⟦bar-background⟧headerStyle: { backgroundColor: 'red' }, ⟦bar-colours⟧navigationBarColor: 'black' }}>
    ⟦header=system⟧<New.Screen name="B" component={Page} />
    <New.Screen name="Filter" component={FilterModal} options={{ ⟦cover=system⟧presentation: 'modal', ⟦!bar-colours⟧navigationBarColor: 'transparent' }} />
  </New.Navigator>
);
export const C = () => ⟦tabs=drawn⟧<Tab.Navigator><Tab.Screen name="C" component={Page} /></Tab.Navigator>;
`,
  'src/FilterModal.tsx': 'import { Text, View } from \'react-native\';\nexport const FilterModal = () => <View><Text>Filter</Text></View>;\n',
};

FIXTURES['Tamagui draws, unless the tag asks for the system'] = {
  'package.json': JSON.stringify({ name: 'shop', dependencies: { 'react-native': '0.88.2', tamagui: '3.3.3' } }),
  'src/Page.tsx': String.raw`import { Input, Menu, Sheet, Switch, YStack } from 'tamagui';

export const Page = () => (
  <YStack>
    ⟦switch=drawn⟧<Switch checked />
    ⟦switch=system⟧<Switch native checked />
    ⟦switch=drawn⟧<Switch native={false} />
    ⟦sheet=drawn⟧<Sheet open />
    ⟦sheet=system@ios⟧⟦sheet=drawn@android⟧<Sheet native open />
    ⟦field=system⟧<Input />
    ⟦menu=unclear⟧<Menu />
  </YStack>
);
`,
};

FIXTURES['Expo: what is missing is shown where the settings are'] = {
  'package.json': EXPO(),
  'app.config.ts': 'import type { ExpoConfig } from \'expo/config\';\nexport default ({ config }): ExpoConfig => ({ ...config, extra: { api: process.env.API } });\n',
  'app.json': `{
  ⟦one-look⟧"expo": {
    "name": "shop",
    ⟦back-preview-off⟧"android": {
      ⟦icon-one-colour⟧"adaptiveIcon": { "foregroundImage": "./icon.png" }
    }
  }
}
`,
  'assets/fonts/SF-Pro-Text-Regular.otf': '⟦sf-on-android⟧',
  'ios-only/ios/SF-Pro.ttf': '⟦!sf-on-android⟧',
  'app/index.tsx': 'export default () => null;\n',
};

FIXTURES['React Native: own components under other names, in layers, and as views of native modules'] = {
  'package.json': JSON.stringify({ name: 'shop', dependencies: { 'react-native': '0.88.2' } }, null, 2),
  'src/App.tsx': String.raw`import { Alert, View } from 'react-native';
import AppBar from './Header';
import { SearchBar as Find } from './SearchBar';
import * as UI from './ui';
import { AppSwitch, EditSheet, HomeTopTabs, MagnifyingGlass, NavBarHeight, Dialog } from './more';
import RatingPicker from './RatingPicker';

export const App = () => (
  <View>
    <AppBar /><Find /><UI.ActionSheet /><AppSwitch /><EditSheet /><HomeTopTabs /><MagnifyingGlass size={NavBarHeight} /><Dialog /><RatingPicker />
  </View>
);
`,
  // the file, the import and the component have three different names, and the drawing stands one level deeper
  'src/Header.tsx': String.raw`import { memo } from 'react';
import { Row } from './Row';

const Inner = () => <Row />;
⟦header=drawn⟧const MyHeader = memo(Inner);
export default MyHeader;
`,
  'src/Row.tsx': 'import { View } from \'react-native\';\nexport const Row = ({ children }) => <View>{children}</View>;\n',
  'src/SearchBar.tsx': String.raw`import { TextInput, View } from 'react-native';
⟦search=drawn⟧export const SearchBar = () => <View>⟦field=system⟧<TextInput /></View>;
`,
  'src/ui.tsx': 'import { View } from \'react-native\';\n⟦choice=drawn⟧export const ActionSheet = () => <View />;\nexport const TabBar = () => <View />;\n',
  'src/more.tsx': String.raw`import { Alert, View } from 'react-native';
import { AppSwitch as BaseSwitch } from './base/AppSwitch';
import { TabView } from './tabs';
import { Dialog as NativeDialog } from './native/Dialog';

export const NavBarHeight = 44;
export const HEADER = <View />;
// a wrapper with the name of what it wraps
export const AppSwitch = () => <View><BaseSwitch /></View>;
⟦sheet=drawn⟧export const EditSheet = () => ⟦tap-not-button⟧<View onTouchEnd={() => ⟦alert=system⟧Alert.alert('Delete?')} />;
⟦segmented=drawn⟧export const HomeTopTabs = () => <View><TabView /></View>;
export const MagnifyingGlass = () => <View />;
export const Dialog = () => <View><NativeDialog /></View>;
`,
  'src/tabs.tsx': 'import { View } from \'react-native\';\nexport const TabView = () => <View />;\n',
  'src/base/AppSwitch.tsx': 'import { Switch } from \'react-native\';\nexport const AppSwitch = () => ⟦switch=system⟧<Switch />;\n',
  'src/native/Dialog.tsx': 'import { requireNativeComponent } from \'react-native\';\n⟦alert=unclear⟧export const Dialog = requireNativeComponent(\'ShopDialog\');\n',
  'src/RatingPicker.tsx': 'import { View } from \'react-native\';\nimport Wheel from \'./RatingPickerNativeComponent\';\nexport default () => <View><Wheel /></View>;\n',
  'src/RatingPickerNativeComponent.ts': String.raw`import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
⟦picker=unclear⟧export default codegenNativeComponent<Props>('RatingPicker');
`,
};

FIXTURES['SwiftUI: own components made of own components, and grouped in a namespace'] = {
  'App/App.swift': String.raw`import SwiftUI

struct Root: View { var body: some View { Design.AppHeader(title: "Shop"); AppToggle(isOn: $on); Label("Find", systemImage: name) } }
struct Row: View { var systemImage: String; var body: some View { Text(systemImage) } }
struct ToggleRow: View { var body: some View { Text("Alerts"); ⟦switch=system⟧Toggle("", isOn: $on) } }
struct AppToggle: View { var body: some View { ToggleRow() } }
`.replace('Label("Find", systemImage', 'Label("Find", ⟦icons=system⟧systemImage'),
  'App/Design.swift': String.raw`import SwiftUI

enum Design {
  ⟦header=drawn⟧struct AppHeader: View { let title: String; var body: some View { HeaderContent(title: title) } }
  struct HeaderContent: View { let title: String; var body: some View { HStack { Text(title) } } }
}
`,
};

FIXTURES['SwiftUI: parts drawn inline, without a name that says so'] = {
  'App/Page.swift': String.raw`import SwiftUI

struct Page: View {
  var body: some View {
    ZStack(alignment: .top) {
      ⟦back=drawn⟧Button { dismiss() } label: { ⟦icons=system⟧Image(systemName: "chevron.left") }
      Button(action: { dismiss() }) { ⟦icons=system⟧Image(systemName: "xmark") }
      Button { month -= 1 } label: { ⟦icons=system⟧Image(systemName: "chevron.left") }
      ⟦back=drawn⟧Button(action: { path.removeLast() }) {
        ⟦icons=system⟧Image(systemName: "arrow.backward")
      }
      Color.black.opacity(0.3).ignoresSafeArea()
      Photo().overlay(Color.black.opacity(0.3)⟦tap-not-button⟧.onTapGesture { zoom() })
    }
  }
}
struct Setting: View {
  var body: some View {
    Capsule().overlay(Circle().⟦switch=drawn⟧offset(x: isOn ? 10 : -10))⟦tap-not-button⟧.onTapGesture { isOn.toggle() }
  }
}
struct Badge: View {
  var body: some View { Text("New").offset(x: isWide ? 10 : 0)⟦tap-not-button⟧.onTapGesture { isWide.toggle() } }
}
struct Choice: View {
  var body: some View {
    HStack {
      ForEach(Kind.allCases) { kind in
        Text(kind.name).background { if kind == chosen { Capsule().⟦segmented=drawn⟧matchedGeometryEffect(id: "mark", in: space) } }
      }
    }
    ScrollView(.horizontal, showsIndicators: false) {
      HStack { ForEach(filters) { one in Text(one).background { Capsule().matchedGeometryEffect(id: "chip", in: space) } } }
    }
    ForEach(photos) { photo in Photo(photo).matchedGeometryEffect(id: photo.id, in: space) }
  }
}
`,
  'App/Days.swift': String.raw`import SwiftUI

struct Days: View {
  let columns = Array(⟦picker=drawn⟧repeating: GridItem(.flexible(), spacing: 0), count: 7)
  let photos = Array(repeating: GridItem(.flexible()), count: 3)
  let calendar = Calendar.current
}
`,
  'App/Week.swift': 'import SwiftUI\nstruct Heat: View { let columns = Array(repeating: GridItem(.flexible()), count: 7) }\n',
  'App/Ask.swift': String.raw`import SwiftUI

struct Ask: View {
  var body: some View {
    if open {
      ⟦alert=drawn⟧Color.black.opacity(0.4)
        .edgesIgnoringSafeArea(.all)
        .onTapGesture { open = false }
      VStack { Text("Delete?") }
    }
  }
}
struct Filter: View {
  var body: some View {
    Color.black.opacity(0.4).ignoresSafeArea().onTapGesture { open = false }
    VStack { Text("Filter") }.offset(y: drag).transition(.move(edge: .bottom))
      .gesture(⟦sheet=drawn⟧DragGesture().onChanged { drag = $0.translation.height })
  }
}
⟦tabs=drawn⟧struct SideMenu: View {
  var body: some View { ZStack { Color.black.opacity(0.4).ignoresSafeArea().onTapGesture { open = false }; VStack { Text("Orders") } } }
}
struct Page: View { var body: some View { SideMenu() } }
struct Card: View {
  var body: some View { Text("Swipe").offset(x: drag).gesture(DragGesture().onChanged { drag = $0.translation.width }) }
}
`,
  'App/Old.swift': String.raw`import UIKit

final class Page: UIViewController {
  override func viewDidLoad() {
    let leave = #selector(leavePage)
    navigationItem.leftBarButtonItem = ⟦back=drawn⟧⟦toolbar=system⟧⟦icons=system⟧UIBarButtonItem(image: UIImage(systemName: "chevron.left"), style: .plain, target: self, action: leave)
    navigationItem.rightBarButtonItem = ⟦toolbar=system⟧⟦icons=system⟧UIBarButtonItem(image: UIImage(systemName: "chevron.right"), style: .plain, target: self, action: #selector(more))
  }
}
`,
};

FIXTURES['Compose: parts drawn inline, and rows of tabs'] = {
  'app/src/main/java/shop/Page.kt': String.raw`package shop

import androidx.compose.foundation.layout.Box
import androidx.compose.material3.PrimaryTabRow

@Composable
fun Page() {
  ⟦segmented=system⟧PrimaryTabRow(selectedTabIndex = 0) { }
  Box(Modifier.toggleable(value = on, ⟦switch=drawn⟧role = Role.Switch, onValueChange = { on = it }))
  Box(modifier = Modifier.fillMaxSize().background(⟦alert=drawn⟧Color.Black.copy(alpha = 0.5f)).clickable { close() })
  Box(modifier = Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.5f)))
  Box(modifier = Modifier.height(40.dp).background(Color.Black.copy(alpha = 0.5f)).clickable { open() })
}
`,
  'app/src/main/java/shop/Row.kt': String.raw`package shop

import androidx.compose.material3.Switch

@Composable
fun Setting() {
  Row(Modifier.toggleable(value = on, role = Role.Switch, onValueChange = { on = it })) { ⟦switch=system⟧Switch(checked = on, onCheckedChange = null) }
}
`,
};

FIXTURES['Rows of buttons that switch tabs, in SwiftUI, Compose and React Native'] = {
  'Swift/Root.swift': String.raw`import SwiftUI

struct Root: View {
  var body: some View {
    VStack {
      page
      ⟦tabs=drawn@ios⟧HStack {
        Button { selectedTab = .home } label: { ⟦icons=system@ios⟧Image(systemName: selectedTab == .home ? "house.fill" : "house") }
        Button { selectedTab = .bag } label: { ⟦icons=system@ios⟧Image(systemName: "bag") }
        Button { selectedTab = .me } label: { ⟦icons=system@ios⟧Image(systemName: "person") }
      }
    }
  }
}
struct Loop: View {
  var body: some View {
    ⟦tabs=drawn@ios⟧HStack {
      ForEach(Tab.allCases) { tab in
        Button(action: { model.currentTab = tab }) { ⟦icons=system@ios⟧Image(systemName: tab.icon).opacity(tab == model.currentTab ? 1 : 0.5) }
      }
    }
  }
}
struct Shortcuts: View {
  var body: some View {
    HStack {
      Button { selectedTab = .orders } label: { ⟦icons=system@ios⟧Label("Orders", systemImage: "bag") }
      Button { selectedTab = .help } label: { ⟦icons=system@ios⟧Label("Help", systemImage: "questionmark") }
    }
    HStack { Button { selectedTab = .home } label: { Text(selectedTab == .home ? "Here" : "Home") } }
  }
}
struct Reviews: View {
  var body: some View {
    ⟦segmented=drawn@ios⟧HStack {
      Button { tab = 0 } label: { Text("About").bold(tab == 0) }
      Button { tab = 1 } label: { Text("Reviews").bold(tab == 1) }
    }
  }
}
struct Main: View { var body: some View { MainTabBar() } }
⟦tabs=drawn@ios⟧struct MainTabBar: View {
  var body: some View {
    HStack {
      Button { selectedTab = 0 } label: { ⟦icons=system@ios⟧Image(systemName: "house").opacity(selectedTab == 0 ? 1 : 0.5) }
      Button { selectedTab = 1 } label: { ⟦icons=system@ios⟧Image(systemName: "bag") }
      Button { selectedTab = 2 } label: { ⟦icons=system@ios⟧Image(systemName: "person") }
    }
  }
}
`,
  'app/src/main/java/shop/Root.kt': String.raw`package shop

import androidx.compose.foundation.layout.Row
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar

@Composable
fun Root() {
  ⟦tabs=drawn@android⟧Row(modifier = Modifier.fillMaxWidth()) {
    items.forEach { item ->
      Box(Modifier.clickable { currentTab = item }) { Icon(painterResource(item.icon), tint = if (currentTab == item) on else off) }
    }
  }
  Row { Body(tab = tab, chosen = tab == 1); Body(tab = tab, chosen = tab == 2) }
}
@Composable
fun System() {
  Row { ⟦tabs=system@android⟧NavigationBar { items.forEach { item -> Item(selected = tab == item, onClick = { tab = item }) { Icon(item.icon) } } } }
}
`,
};
FIXTURES['React Native: rows of buttons that switch tabs'] = {
  'package.json': '{ "dependencies": { "react-native": "0.88.2" } }',
  'src/Home.tsx': String.raw`import { Pressable, Text, View } from 'react-native';
import { House, Bag, Person } from './pictures';

export function Home() {
  return (
    <View>
      ⟦tabs=drawn⟧<View style={styles.low}>
        ⟦no-answer-to-touch⟧<Pressable onPress={() => setActiveTab('home')}><House icon on={activeTab === 'home'} /></Pressable>
        ⟦no-answer-to-touch⟧<Pressable onPress={() => setActiveTab('bag')}><Bag /></Pressable>
        ⟦no-answer-to-touch⟧<Pressable onPress={() => setActiveTab('me')}><Person /></Pressable>
      </View>
      ⟦tabs=drawn⟧<View>{pages.map((page) => ⟦no-answer-to-touch⟧<Pressable onPress={() => setCurrentTab(page.id)}><page.Icon on={page.id === currentTab} /></Pressable>)}</View>
      <View>
        ⟦no-answer-to-touch⟧<Pressable onPress={() => setActiveTab('orders')}><Text>Orders</Text></Pressable>
        ⟦no-answer-to-touch⟧<Pressable onPress={() => setHelpTab('help')}><Text>Help</Text></Pressable>
      </View>
      ⟦segmented=drawn⟧<View>
        ⟦no-answer-to-touch⟧<Pressable onPress={() => setTab(0)}><Text>{tab === 0 ? 'About.' : 'About'}</Text></Pressable>
        ⟦no-answer-to-touch⟧<Pressable onPress={() => setTab(1)}><Text>Reviews</Text></Pressable>
      </View>
      <View>⟦no-answer-to-touch⟧<Pressable onPress={() => setTab(2)}><Text>{tab === 2 ? 'Here' : 'Next'}</Text></Pressable></View>
    </View>
  );
}
`,
};

FIXTURES['UIKit: the size of the screen in Objective-C'] = {
  'App/AppDelegate.m': String.raw`#import <UIKit/UIKit.h>
@implementation AppDelegate
- (void)start {
  self.window = [[UIWindow alloc] initWithFrame:[[UIScreen ⟦!fixed-screen⟧mainScreen] bounds]];
  CGFloat wide = [⟦fixed-screen⟧UIScreen mainScreen].bounds.size.width;
  CGFloat top = [UIApplication sharedApplication].⟦fixed-screen⟧statusBarFrame.size.height;
  if (UIDevice.currentDevice.⟦fixed-screen⟧userInterfaceIdiom == UIUserInterfaceIdiomPad) { return; }
}
@end
`,
};

FIXTURES['React Native: what every control owes people'] = {
  'package.json': JSON.stringify({ name: 'shop', dependencies: { 'react-native': '0.88.2', '@expo/vector-icons': '^15.0.0', 'react-native-paper': '5.15.5', 'expo-image-picker': '~58.0.10' } }, null, 2),
  'src/names.tsx': String.raw`import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { IconButton } from 'react-native-paper';
import { CloseIcon } from './pictures';
import Heart from '../assets/heart.svg';

export function Names({ label, children, busy, ...rest }) {
  return (
    <View>
      ⟦icon-no-name⟧<TouchableOpacity onPress={close} style={styles.room}>⟦icons=drawn⟧<Ionicons name="trash" size={24} /></TouchableOpacity>
      ⟦!icon-no-name⟧<TouchableOpacity onPress={close} style={styles.room} accessibilityLabel="Delete">⟦icons=drawn⟧<Ionicons name="trash" size={24} /></TouchableOpacity>
      ⟦!icon-no-name⟧<TouchableOpacity onPress={close} style={styles.room}>⟦icons=drawn⟧<Ionicons name="trash" accessibilityLabel="Delete" /></TouchableOpacity>
      ⟦icon-no-name⟧<TouchableOpacity onPress={close} style={styles.room}><View><Heart /></View></TouchableOpacity>
      ⟦icon-no-name⟧<TouchableOpacity onPress={close} style={styles.room}>
        {/* the bin */}
        <Image source={bin} />
      </TouchableOpacity>
      ⟦!icon-no-name⟧<TouchableOpacity onPress={close} style={styles.room}><Image source={bin} alt="Delete" /></TouchableOpacity>
      ⟦!icon-no-name⟧<TouchableOpacity onPress={close} style={styles.room}><CloseIcon /> {label}</TouchableOpacity>
      ⟦!icon-no-name⟧<TouchableOpacity onPress={close} style={styles.room}><CloseIcon /><Text>Delete</Text></TouchableOpacity>
      ⟦!icon-no-name⟧<TouchableOpacity onPress={close} style={styles.room} {...rest}><CloseIcon /></TouchableOpacity>
      ⟦!icon-no-name⟧<TouchableOpacity onPress={close} style={styles.room}>{children}</TouchableOpacity>
      ⟦icon-no-name⟧<TouchableOpacity onPress={close} style={styles.room}>{busy ? <Heart /> : <CloseIcon />}</TouchableOpacity>
      ⟦!icon-no-name⟧<TouchableOpacity onPress={close} style={styles.room} accessible={false}><CloseIcon /></TouchableOpacity>
      ⟦icon-no-name⟧⟦icons=drawn⟧<Ionicons name="menu" size={48} onPress={open} />
      ⟦!icon-no-name⟧⟦icons=drawn⟧<Ionicons name="menu" size={48} onPress={open} accessibilityLabel="Menu" />
      ⟦icon-no-name⟧<IconButton icon="menu" onPress={open} />
      ⟦!icon-no-name⟧<IconButton icon="menu" onPress={open} accessibilityLabel="Menu" />
    </View>
  );
}
const styles = StyleSheet.create({ room: { padding: 12 } });
`,
  'src/size.tsx': String.raw`import { Platform, Pressable, StyleSheet, Text, TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

const SIDE = 24;
export const Days = ({ style }) => (
  <>
    ⟦small-touch⟧<Pressable accessibilityLabel="Next day" onPress={next} style={({ pressed }) => [styles.arrow, pressed && styles.down]}><Text>›</Text></Pressable>
    ⟦small-touch⟧<Pressable accessibilityLabel="Next day" onPress={next} hitSlop={4} style={({ pressed }) => [styles.arrow, pressed && styles.down]}><Text>›</Text></Pressable>
    ⟦!small-touch⟧<Pressable accessibilityLabel="Next day" onPress={next} hitSlop={10} style={({ pressed }) => [styles.arrow, pressed && styles.down]}><Text>›</Text></Pressable>
    ⟦!small-touch⟧<TouchableOpacity accessibilityLabel="Next day" onPress={next} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={styles.arrow}><Text>›</Text></TouchableOpacity>
    ⟦!small-touch⟧<TouchableOpacity accessibilityLabel="Next day" onPress={next} hitSlop={slop} style={styles.arrow}><Text>›</Text></TouchableOpacity>
    ⟦!small-touch⟧<TouchableOpacity accessibilityLabel="Next day" onPress={next} style={[styles.arrow, style]}><Text>›</Text></TouchableOpacity>
    ⟦!small-touch⟧<TouchableOpacity accessibilityLabel="Next day" onPress={next} style={[styles.arrow, styles.large]}><Text>›</Text></TouchableOpacity>
    ⟦!small-touch⟧<TouchableOpacity accessibilityLabel="Next day" onPress={next} style={styles.wide}><Text>Next</Text></TouchableOpacity>
    ⟦small-touch⟧<TouchableOpacity accessibilityLabel="Next day" onPress={next} style={{ padding: 4 }}>⟦icons=drawn⟧<Ionicons name="chevron-forward" size={SIDE} /></TouchableOpacity>
    ⟦!small-touch⟧<TouchableOpacity accessibilityLabel="Next day" onPress={next} style={{ padding: 10 }}>⟦icons=drawn⟧<Ionicons name="chevron-forward" size={SIDE} /></TouchableOpacity>
    ⟦!small-touch⟧<TouchableOpacity accessibilityLabel="Next day" onPress={next}>⟦icons=drawn⟧<Ionicons name="chevron-forward" size={size} /></TouchableOpacity>
  </>
);
const styles = StyleSheet.create({ arrow: { width: 24, height: SIDE }, large: { width: 48, height: 48 }, wide: { width: 200, height: 32 }, down: { opacity: 0.6 } });
`,
  'src/touch.tsx': String.raw`import { Keyboard, Platform, Pressable, StyleSheet, Text, TouchableWithoutFeedback, View } from 'react-native';

const android = Platform.OS === 'android';
const look = ({ pressed }) => pressed && styles.down;
const box = [styles.room];
export const Buttons = ({ field }) => (
  <>
    ⟦no-answer-to-touch⟧<Pressable onPress={go}><Text>Buy</Text></Pressable>
    ⟦no-answer-to-touch⟧<Pressable onPress={go} style={box}><Text>Buy</Text></Pressable>
    ⟦no-answer-to-touch⟧<Pressable onPress={go} android_ripple={ripple}><Text>Buy</Text></Pressable>
    ⟦no-answer-to-touch⟧<Pressable onPress={go} style={({ pressed }) => [Platform.OS === 'ios' && pressed && styles.down]}><Text>Buy</Text></Pressable>
    ⟦!no-answer-to-touch⟧<Pressable onPress={go} android_ripple={ripple} style={({ pressed }) => [!android && pressed && styles.down]}><Text>Buy</Text></Pressable>
    ⟦!no-answer-to-touch⟧<Pressable onPress={go} style={({ pressed: held }) => (held ? styles.down : null)}><Text>Buy</Text></Pressable>
    ⟦!no-answer-to-touch⟧<Pressable onPress={go} style={(state) => state.pressed && styles.down}><Text>Buy</Text></Pressable>
    ⟦!no-answer-to-touch⟧<Pressable onPress={go} style={look}><Text>Buy</Text></Pressable>
    ⟦!no-answer-to-touch⟧<Pressable onPress={go}>{({ pressed }) => <Text>{pressed ? 'Buying' : 'Buy'}</Text>}</Pressable>
    ⟦!no-answer-to-touch⟧<Pressable onPress={go} onPressIn={shrink}><Text>Buy</Text></Pressable>
    ⟦!no-answer-to-touch⟧<Pressable onPress={go} className="active:opacity-60"><Text>Buy</Text></Pressable>
    ⟦!no-answer-to-touch⟧<Pressable onPress={go} accessibilityRole="checkbox"><Text>Gift</Text></Pressable>
    ⟦!no-answer-to-touch⟧<Pressable onPress={Keyboard.dismiss}><Text>Text</Text></Pressable>
    ⟦!no-answer-to-touch⟧<Pressable onPress={shut} style={StyleSheet.absoluteFill} />
    ⟦no-answer-to-touch⟧<TouchableWithoutFeedback onPress={go}><View><Text>Buy</Text></View></TouchableWithoutFeedback>
    ⟦!no-answer-to-touch⟧<TouchableWithoutFeedback onPress={() => field.current.blur()}><View><Text>Buy</Text></View></TouchableWithoutFeedback>
    ⟦tap-not-button⟧<View onTouchEnd={go}><Text>Buy</Text></View>
    ⟦!tap-not-button⟧<View onTouchStart={follow}><Text>Buy</Text></View>
    ⟦!tap-not-button⟧<View onTouchEnd={onThumbUp}><Text>50 %</Text></View>
    ⟦!no-answer-to-touch⟧<Pressable onPress={onBackgroundPress}><Text>Text</Text></Pressable>
  </>
);
const styles = StyleSheet.create({ room: { padding: 12 }, down: { opacity: 0.6 } });
`,
  'src/layers.tsx': String.raw`import { ActivityIndicator, Button, StyleSheet, View } from 'react-native';

export const Layers = ({ open, busy, setOpen, onClose }) => (
  <View>
    ⟦layer-no-back⟧{open ? <View accessibilityViewIsModal style={styles.viewer}><Button title="Close" onPress={() => setOpen(false)} /></View> : null}
    ⟦layer-no-back⟧{open && <View style={StyleSheet.absoluteFill}><Button title="Close" onPress={onClose} /></View>}
    ⟦layer-no-back⟧{open && <View style={styles.cover}><Button title="Close" onPress={onClose} /></View>}
    ⟦!layer-no-back⟧{busy && <View style={StyleSheet.absoluteFill}><ActivityIndicator /></View>}
    ⟦!layer-no-back⟧{open && <View style={styles.note}><Button title="Close" onPress={onClose} /></View>}
  </View>
);
const styles = StyleSheet.create({
  viewer: { flex: 1 },
  cover: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  note: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
`,
  'src/modals.tsx': String.raw`import { Modal, Text, View } from 'react-native';

export const Terms = ({ open, onClose }) => (
  <View>
    ⟦modal-no-back⟧⟦cover=system⟧<Modal visible={open}><Text>Terms</Text></Modal>
    ⟦!modal-no-back⟧⟦cover=system⟧<Modal visible={open} onRequestClose={onClose}><Text>Terms</Text></Modal>
  </View>
);
`,
  'src/caught.tsx': String.raw`import { Button, StyleSheet, View } from 'react-native';
import { useBackHandler } from './back';

export function Caught({ open, onClose }) {
  useBackHandler(open, onClose);
  return ⟦!layer-no-back⟧open ? <View style={StyleSheet.absoluteFill}><Button title="Close" onPress={onClose} /></View> : null;
}
`,
  'src/form.tsx': String.raw`import { Button, ScrollView, TextInput } from 'react-native';
import { Field } from './field';

export const Forms = () => (
  <>
    ⟦tap-lost⟧<ScrollView>
      ⟦field=system⟧<TextInput placeholder="Street" />
      <Button title="Save" onPress={save} />
    </ScrollView>
    ⟦!tap-lost⟧<ScrollView keyboardShouldPersistTaps="handled">
      ⟦field=system⟧<TextInput placeholder="Street" />
      <Button title="Save" onPress={save} />
    </ScrollView>
    ⟦!tap-lost⟧<ScrollView>⟦field=system⟧<TextInput placeholder="Street" /></ScrollView>
    ⟦!tap-lost⟧<ScrollView horizontal>⟦field=system⟧<TextInput placeholder="Street" /><Button title="Save" onPress={save} /></ScrollView>
    ⟦code-no-autofill⟧⟦field=system⟧<TextInput placeholder="Code" keyboardType="number-pad" maxLength={6} />
    ⟦code-no-autofill⟧<Field label="Verification code" inputMode="numeric" maxLength={6} />
    ⟦code-no-autofill⟧⟦field=system⟧<TextInput value={otp} onChangeText={setOtp} keyboardType="number-pad" maxLength={4} />
    ⟦!code-no-autofill⟧⟦field=system⟧<TextInput placeholder="Code" keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" />
    ⟦!code-no-autofill⟧⟦field=system⟧<TextInput placeholder="Postal code" keyboardType="number-pad" maxLength={5} />
    ⟦!code-no-autofill⟧⟦field=system⟧<TextInput value={promoCode} keyboardType="number-pad" maxLength={8} />
    ⟦!code-no-autofill⟧⟦field=system⟧<TextInput placeholder="Code" maxLength={6} />
  </>
);
`,
  'src/page.tsx': String.raw`import { Platform, StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  page: { flex: 1, ⟦safe-area-number⟧paddingTop: 62 },
  foot: { flex: 1, paddingTop: 16, ⟦safe-area-number⟧paddingBottom: 34 },
  plain: { flex: 1, ⟦!safe-area-number⟧paddingTop: 24 },
  card: { ⟦!safe-area-number⟧paddingTop: 44 },
  head: { ⟦safe-area-number⟧paddingTop: Platform.OS === 'ios' ? 50 : 30 },
  row: { ⟦!safe-area-number⟧paddingTop: Platform.OS === 'ios' ? 12 : 8 },
});
`,
  'src/measured.tsx': String.raw`import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const Page = () => <View style={[styles.page, { paddingBottom: useSafeAreaInsets().bottom }]} />;
const styles = StyleSheet.create({ page: { flex: 1, ⟦!safe-area-number⟧paddingTop: 62 } });
`,
  'src/picture.tsx': String.raw`import * as ImagePicker from 'expo-image-picker';

export async function pick() {
  await ImagePicker.⟦photo-permission⟧requestMediaLibraryPermissionsAsync();
  return ImagePicker.launchImageLibraryAsync({});
}
`,
  'src/keep.tsx': String.raw`import * as MediaLibrary from 'expo-media-library';
import * as ImagePicker from 'expo-image-picker';

export async function keep(file) {
  await ImagePicker.⟦!photo-permission⟧requestMediaLibraryPermissionsAsync(true);
  await ImagePicker.launchImageLibraryAsync({});
  await MediaLibrary.saveToLibraryAsync(file);
}
`,
  'src/list.tsx': String.raw`import { FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

const ios = Platform.OS === 'ios';
export const Orders = ({ orders }) => (
  <View>
    ⟦list=drawn⟧<FlatList data={orders} renderItem={({ item }) => (
      <Pressable onPress={() => open(item)} style={({ pressed }) => pressed && styles.down}>
        <Text>{item.name}</Text>
        ⟦row-arrows⟧⟦icons=drawn⟧<Ionicons name="chevron-forward" size={20} />
        <View style={styles.line} />
      </Pressable>
    )} />
    {orders.map((item) => (
      <Pressable onPress={() => open(item)} style={({ pressed }) => pressed && styles.down}>
        <Text>{item.name}</Text>
        ⟦!row-arrows⟧{ios && ⟦icons=drawn@ios⟧<Ionicons name="chevron-forward" size={20} />}
      </Pressable>
    ))}
    <Pressable accessibilityLabel="Next page" onPress={next} style={({ pressed }) => [styles.room, pressed && styles.down]}>⟦!row-arrows⟧⟦icons=drawn⟧<Ionicons name="chevron-forward" size={20} /></Pressable>
    ⟦floating-on-iphone⟧<Pressable accessibilityLabel="New order" onPress={add} style={({ pressed }) => [styles.add, pressed && styles.down]}>
      ⟦icons=drawn⟧<Ionicons name="add" size={24} />
    </Pressable>
    ⟦!floating-on-iphone⟧<Pressable accessibilityLabel="Back to the top" onPress={up} style={({ pressed }) => [styles.add, pressed && styles.down]}>
      ⟦icons=drawn⟧<Ionicons name="arrow-up" size={24} />
    </Pressable>
  </View>
);
const styles = StyleSheet.create({ add: { position: 'absolute', right: 16, bottom: 16, width: 56, height: 56, borderRadius: 28 }, room: { padding: 14 }, line: { height: 1 }, down: { opacity: 0.6 } });
`,
};

FIXTURES['React Native: accounts and permissions, as the stores and the systems want them'] = {
  'package.json': EXPO({ '@react-native-google-signin/google-signin': '^16.0.0', 'expo-camera': '~58.0.1', 'expo-notifications': '~58.1.12' }),
  'app.json': EXPO_SETTINGS,
  'app/_layout.tsx': String.raw`import { useEffect } from 'react';
import { Stack } from 'expo-router';
import * as Tracking from 'expo-tracking-transparency';
import { register, load } from '../src/push';
import { usePush } from '../src/use-push';

export default function Root({ ordered }) {
  useEffect(() => {
    ⟦permission-at-start⟧Tracking.requestTrackingPermissionsAsync();
    ⟦permission-at-start⟧register();
    ⟦!permission-at-start⟧load();
  }, []);
  useEffect(() => { if (ordered) ⟦!permission-at-start⟧register(); }, [ordered]);
  ⟦permission-at-start⟧usePush();
  return ⟦header=system⟧⟦back=system⟧<Stack />;
}
`,
  'src/push.ts': String.raw`import * as Notifications from 'expo-notifications';

const ask = async () => ⟦!permission-at-start⟧Notifications.requestPermissionsAsync();
export async function register() { if (await ask()) send(); }
export async function load() { return fetch('/orders'); }
`,
  'src/use-push.ts': String.raw`import { useEffect } from 'react';
import { register } from './push';

export function usePush() {
  useEffect(() => { register(); }, []);
}
`,
  'src/sign-in.tsx': String.raw`import { Button, Text } from 'react-native';
import { GoogleSignin } from '@react-native-google-signin/google-signin';

export const SignIn = () => (
  <>
    <Button title="Continue with Google" onPress={() => ⟦login-one-way⟧⟦account-no-delete⟧GoogleSignin.signIn()} />
    <Text>To close your account, write to hello@example.com</Text>
    <Button title="Pause account" onPress={pause} />
  </>
);
`,
  'src/camera.tsx': String.raw`import { Button, Text } from 'react-native';
import { useCameraPermissions } from 'expo-camera';

export function Before() {
  const [, requestPermission] = useCameraPermissions();
  return (
    <>
      <Text>Take a photo of the damage, so that we can see it.</Text>
      ⟦permission-own-page⟧<Button title="Allow camera" onPress={requestPermission} />
      <Button title="Not now" onPress={leave} />
    </>
  );
}
`,
  'src/camera-next.tsx': String.raw`import { Button, Platform } from 'react-native';
import { useCameraPermissions } from 'expo-camera';

export function Before() {
  const [, requestPermission] = useCameraPermissions();
  return (
    <>
      ⟦!permission-own-page⟧<Button title="Continue" onPress={requestPermission} />
      {Platform.OS === 'android' && ⟦!permission-own-page⟧<Button title="Not now" onPress={leave} />}
    </>
  );
}
`,
};

FIXTURES['React Native: an account that can be deleted, and a second way in'] = {
  'package.json': JSON.stringify({ name: 'shop', dependencies: { 'react-native': '0.88.2', '@react-native-google-signin/google-signin': '^16.0.0' } }, null, 2),
  'src/sign-in.tsx': String.raw`import { Button } from 'react-native';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { AppleButton, appleAuth } from '@invertase/react-native-apple-authentication';

export const SignIn = () => (
  <>
    <Button title="Continue with Google" onPress={() => ⟦!login-one-way⟧⟦!account-no-delete⟧GoogleSignin.signIn()} />
    <AppleButton onPress={() => appleAuth.performRequest()} />
  </>
);
`,
  'src/settings.tsx': String.raw`import { Button } from 'react-native';

export const Settings = () => <Button title="Delete account" onPress={ask} />;
`,
};

// App/ beside app/ would be one folder on Windows and on most Macs.
FIXTURES['Swift, Kotlin, Flutter and layouts: the same duties'] = {
  'Shop/Page.swift': String.raw`import SwiftUI
import PhotosUI

struct Page: View {
  var body: some View {
    VStack {
      Photo()⟦tap-not-button⟧.onTapGesture { open() }
      Photo()⟦!tap-not-button⟧.onTapGesture { open() }.accessibilityAddTraits(.isButton)
      Photo()⟦!tap-not-button⟧.onTapGesture { focus = nil }
      Photo()⟦!tap-not-button⟧.onTapGesture(count: 2) { like() }
      ⟦field=system⟧⟦code-no-autofill⟧TextField("Code", text: $code).keyboardType(.numberPad)
      ⟦field=system⟧⟦!code-no-autofill⟧TextField("Postal code", text: $post).keyboardType(.numberPad)
    }
    ⟦safe-area-number⟧.padding(.top, 59)
    ⟦!safe-area-number⟧.padding(.top, 16)
    .ignoresSafeArea()
  }
}
struct Pick: View {
  var body: some View { PhotosPicker("Choose", selection: $item) }
  func ask() { ⟦photo-permission⟧PHPhotoLibrary.requestAuthorization { _ in } }
}
`,
  'Shop/AppDelegate.swift': String.raw`import UIKit

final class AppDelegate: UIResponder, UIApplicationDelegate {
  func application(_ app: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
    UNUserNotificationCenter.current().⟦permission-at-start⟧requestAuthorization(options: [.alert]) { _, _ in }
    return true
  }
  func ordered() { UNUserNotificationCenter.current().⟦!permission-at-start⟧requestAuthorization(options: [.alert]) { _, _ in } }
}
`,
  'app/src/main/java/a/Page.kt': String.raw`package a
import androidx.compose.material3.*

@Composable fun Page() {
  IconButton(onClick = close) { ⟦icon-no-name⟧Icon(Icons.Default.Close, contentDescription = null) }
  IconButton(onClick = close) { ⟦!icon-no-name⟧Icon(Icons.Default.Close, contentDescription = "Close") }
  ⟦list=system⟧ListItem(headlineContent = { Text("Orders") }, ⟦row-arrows⟧trailingContent = { Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null) })
  ⟦list=system⟧ListItem(headlineContent = { Text("Orders") }, ⟦!row-arrows⟧trailingContent = { Text("3") })
}
@Composable fun Card() { Box(Modifier.pointerInput(Unit) { ⟦tap-not-button⟧detectTapGestures(onTap = { open() }) }) }
@Composable fun Form() { Box(Modifier.pointerInput(Unit) { ⟦!tap-not-button⟧detectTapGestures(onTap = { focus.clearFocus() }) }) }
`,
  'app/src/main/java/a/Main.kt': String.raw`package a
class Main : ComponentActivity() {
  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    ask⟦permission-at-start⟧.launch(Manifest.permission.POST_NOTIFICATIONS)
    button.setOnClickListener { ask⟦!permission-at-start⟧.launch(Manifest.permission.CAMERA) }
  }
}
`,
  'app/src/main/res/layout/page.xml': String.raw`<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android">
  ⟦icon-no-name⟧<ImageButton android:src="@drawable/ic_close" />
  ⟦!icon-no-name⟧<ImageButton android:src="@drawable/ic_close" android:contentDescription="@string/close" />
</LinearLayout>
`,
  'app/src/main/AndroidManifest.xml': String.raw`<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  ⟦photo-permission⟧<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />
  ⟦!photo-permission⟧<uses-permission android:name="android.permission.CAMERA" />
</manifest>
`,
};

FIXTURES['Flutter: the same duties'] = {
  'pubspec.yaml': 'name: shop\ndependencies:\n  flutter:\n    sdk: flutter\n  google_sign_in: ^7.0.0\n',
  'lib/main.dart': String.raw`import 'package:flutter/material.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:permission_handler/permission_handler.dart';

Future<void> main() async {
  await ⟦permission-at-start⟧Permission.notification.request();
  runApp(const Shop());
}
Future<void> ordered() async { await ⟦!permission-at-start⟧Permission.notification.request(); }

class Page extends StatelessWidget {
  Widget build(BuildContext context) => Scaffold(
    ⟦floating-on-iphone⟧floatingActionButton: add,
    body: Column(children: [
      ⟦icon-no-name⟧IconButton(icon: const Icon(⟦icons=drawn⟧Icons.close), onPressed: close),
      ⟦!icon-no-name⟧IconButton(icon: const Icon(⟦icons=drawn⟧Icons.close), tooltip: 'Close', onPressed: close),
      ⟦no-answer-to-touch⟧GestureDetector(onTap: open, child: const Text('Buy')),
      ⟦!no-answer-to-touch⟧GestureDetector(onTap: () => FocusScope.of(context).unfocus(), child: const Text('Form')),
      ⟦list=drawn⟧ListTile(title: const Text('Orders'), ⟦row-arrows⟧trailing: const Icon(⟦icons=drawn⟧Icons.chevron_right)),
      ⟦list=drawn⟧ListTile(title: const Text('Orders'), ⟦!row-arrows⟧trailing: const Text('3')),
      ⟦field=drawn⟧⟦code-no-autofill⟧TextField(maxLength: 6, keyboardType: TextInputType.number, decoration: InputDecoration(labelText: 'Code')),
      ⟦field=drawn⟧⟦!code-no-autofill⟧TextField(maxLength: 6, keyboardType: TextInputType.number, autofillHints: const [AutofillHints.oneTimeCode], decoration: InputDecoration(labelText: 'Code')),
    ]),
  );
}
class SignIn { Future<void> go() => ⟦login-one-way⟧⟦account-no-delete⟧GoogleSignIn.instance.authenticate(); }
`,
};

const EXPO_PACKAGE = (more) => JSON.stringify({ name: 'studio', dependencies: { expo: '~58.1.5', 'expo-router': '~58.1.2', 'react-native': '0.89.1', 'expo-system-ui': '~58.0.1', ...more } }, null, 2);
const SERVICES = { 'expo-notifications': '~58.1.12', '@react-native-google-signin/google-signin': '^16.1.0', 'expo-splash-screen': '~58.0.4' };
FIXTURES['Expo: what a service needs on each system is missing'] = {
  'package.json': EXPO_PACKAGE(SERVICES),
  'app.json': `{
  "expo": {
    "name": "Studio",
    "userInterfaceStyle": "automatic",
    "ios": { "infoPlist": { ⟦old-look-idle⟧⟦!old-look-key⟧"UIDesignRequiresCompatibility": true }, "googleServicesFileOld": "x" },
    "android": { "predictiveBackGestureEnabled": true },
    ⟦splash=system⟧"plugins": [["expo-splash-screen", { "backgroundColor": "#fff", "dark": { "backgroundColor": "#000" } }], "expo-notifications"]
  }
}
`,
  'eas.json': JSON.stringify({ build: { base: { ios: { image: 'macos-tahoe-26.6-xcode-27.1' } }, production: { extends: 'base', ios: { image: 'macos-tahoe-26.6-xcode-27.1' } } } }, null, 2),
  'lib/push.ts': String.raw`import * as Notifications from 'expo-notifications';
export async function address() { try { return (await Notifications.⟦push-no-google-file⟧getExpoPushTokenAsync()).data; } catch { return null; } }
`,
  'lib/session.ts': String.raw`import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { AppleButton } from './apple';
⟦google-login-no-id⟧GoogleSignin.configure({ webClientId: process.env.EXPO_PUBLIC_WEB });
export const deleteAccount = () => fetch('/me', { method: 'DELETE' });
`,
  'theme/index.ts': String.raw`import { Appearance } from 'react-native';
export function start() { ⟦!theme-choice-start⟧Appearance.setColorScheme('unspecified'); }
export function choose(choice) { ⟦theme-choice-start⟧Appearance.setColorScheme(choice === 'system' ? 'unspecified' : choice); }
`,
};
FIXTURES['Expo: the same services with all they need'] = {
  'package.json': EXPO_PACKAGE(SERVICES),
  'app.config.ts': `export default { expo: {
  name: 'Studio',
  userInterfaceStyle: 'automatic',
  ios: { googleServicesFile: process.env.GOOGLE_PLIST ?? './GoogleService-Info.plist', infoPlist: { ⟦old-look-key⟧⟦!old-look-idle⟧UIDesignRequiresCompatibility: true } },
  android: { predictiveBackGestureEnabled: true, googleServicesFile: process.env.GOOGLE_JSON },
  ⟦splash=system⟧plugins: [['expo-splash-screen', { backgroundColor: '#fff' }], 'expo-notifications'],
} };
`,
  // one profile is still built with the older Xcode, so the key still works there
  'eas.json': JSON.stringify({ build: { production: { ios: { image: 'macos-tahoe-26.6-xcode-27.1' } }, old: { ios: { image: 'macos-sequoia-15.6-xcode-26.0' } } } }, null, 2),
  'lib/push.ts': String.raw`import * as Notifications from 'expo-notifications';
export async function address() { return (await Notifications.⟦!push-no-google-file⟧getExpoPushTokenAsync()).data; }
`,
  'lib/session.ts': String.raw`import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { AppleButton } from './apple';
⟦!google-login-no-id⟧GoogleSignin.configure({ webClientId: process.env.EXPO_PUBLIC_WEB });
export const deleteAccount = () => fetch('/me', { method: 'DELETE' });
`,
  'theme/index.ts': String.raw`import { Appearance } from 'react-native';
export function choose(choice) { ⟦!theme-choice-start⟧Appearance.setColorScheme(choice); }
`,
};
FIXTURES['Expo: Google sign-in that names its iPhone client, or hands the options on'] = {
  'package.json': EXPO_PACKAGE(SERVICES),
  'app.json': JSON.stringify({ expo: { name: 'Studio', userInterfaceStyle: 'automatic', android: { predictiveBackGestureEnabled: true } } }, null, 2),
  'lib/a.ts': String.raw`import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { AppleButton } from './apple';
⟦!google-login-no-id⟧GoogleSignin.configure({ webClientId: WEB, iosClientId: IOS });
⟦!google-login-no-id⟧GoogleSignin.configure({ ...options });
⟦!google-login-no-id⟧GoogleSignin.configure(options);
export const deleteAccount = () => fetch('/me', { method: 'DELETE' });
`,
  'lib/b.ts': String.raw`import { GoogleSignin } from '@react-native-google-signin/google-signin';
⟦google-login-no-id⟧GoogleSignin.configure();
`,
};
FIXTURES['Expo: a bar at the lower edge, with and without room for the home line'] = {
  'package.json': EXPO_PACKAGE({ '@react-native-google-signin/google-signin': '^16.1.0' }),
  'app.json': JSON.stringify({ expo: { name: 'Studio', userInterfaceStyle: 'automatic', android: { predictiveBackGestureEnabled: true } } }, null, 2),
  'app/_layout.tsx': `import { Stack } from 'expo-router';
export default function Layout() { return <⟦header=system⟧⟦back=system⟧Stack />; }
`,
  'app/(tabs)/_layout.tsx': `import { Tabs } from 'expo-router';
export default function Layout() { return <⟦tabs=drawn⟧⟦header=drawn⟧Tabs><Tabs.Screen name="basket" /></Tabs>; }
`,
  // the tab bar of the app stands below this one
  'app/(tabs)/basket.tsx': String.raw`import { FlatList, StyleSheet, View } from 'react-native';
import { Button } from '../../ui/Button';
export default function Basket() {
  return <View style={styles.page}><⟦list=drawn⟧FlatList data={rows} renderItem={row} /><⟦!lower-bar-no-room⟧View style={styles.bar}><Button title="Pay" onPress={pay} /></View></View>;
}
const styles = StyleSheet.create({ page: { flex: 1 }, bar: { padding: 8 } });
`,
  'app/pay.tsx': String.raw`import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '../ui/Button';
export default function Pay() {
  return (
    <View style={styles.page}>
      <ScrollView><Text>Summary</Text></ScrollView>
      ⟦lower-bar-no-room⟧<View style={styles.bar}>
        <Button title="Pay" onPress={pay} />
      </View>
      {open ? <Calendar onChange={set} /> : null}
    </View>
  );
}
const styles = StyleSheet.create({ page: { flex: 1 }, bar: { paddingHorizontal: 16, paddingVertical: 8 } });
`,
  'app/room.tsx': String.raw`import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../ui/Button';
export default function Room() {
  const insets = useSafeAreaInsets();
  return <View style={styles.page}><ScrollView><Text>Summary</Text></ScrollView>
    ⟦!lower-bar-no-room⟧<View style={[styles.bar, { paddingBottom: insets.bottom + 8 }]}><Button title="Pay" onPress={pay} /></View></View>;
}
const styles = StyleSheet.create({ page: { flex: 1 }, bar: { padding: 8 } });
`,
  // room from the page, from another file, from a wrapper of the app; a bar that is no button bar; one with a part below it
  'app/other.tsx': String.raw`import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '../ui/Button';
import { Frame } from '../ui/Frame';
import { space } from '../theme';
export function A() { return <View style={styles.low}><ScrollView><Text>A</Text></ScrollView>
  ⟦!lower-bar-no-room⟧<View style={styles.bar}><Button title="Pay" onPress={pay} /></View></View>; }
export function B() { return <View style={styles.page}><ScrollView><Text>B</Text></ScrollView>
  ⟦!lower-bar-no-room⟧<View style={styles.far}><Button title="Pay" onPress={pay} /></View></View>; }
export function C() { return <Frame><View style={styles.page}><ScrollView><Text>C</Text></ScrollView>
  ⟦!lower-bar-no-room⟧<View style={styles.bar}><Button title="Pay" onPress={pay} /></View></View></Frame>; }
export function D() { return <View style={styles.page}><ScrollView><Text>D</Text></ScrollView>
  ⟦!lower-bar-no-room⟧<View style={styles.bar}><Text>12 pieces</Text></View></View>; }
export function E() { return <View style={styles.page}><ScrollView><Text>E</Text></ScrollView>
  ⟦!lower-bar-no-room⟧<View style={styles.bar}><Button title="Pay" onPress={pay} /></View><Text>Below</Text></View>; }
const styles = StyleSheet.create({ page: { flex: 1 }, low: { flex: 1, paddingBottom: 40 }, bar: { padding: 8 }, far: { padding: 8, paddingBottom: space.home } });
`,
};
FIXTURES['Expo: safe areas around all pages'] = {
  'package.json': EXPO_PACKAGE({}),
  'app.json': JSON.stringify({ expo: { name: 'Studio', userInterfaceStyle: 'automatic', android: { predictiveBackGestureEnabled: true } } }, null, 2),
  'app/_layout.tsx': `import { Slot } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
export default function Layout() { return <SafeAreaView style={{ flex: 1 }}><Slot /></SafeAreaView>; }
`,
  'app/pay.tsx': String.raw`import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '../ui/Button';
export default function Pay() { return <View style={styles.page}><ScrollView><Text>A</Text></ScrollView>
  ⟦!lower-bar-no-room⟧<View style={styles.bar}><Button title="Pay" onPress={pay} /></View></View>; }
const styles = StyleSheet.create({ page: { flex: 1 }, bar: { padding: 8 } });
`,
};

describe('finds exactly the marked lines', { concurrency: 4 }, () => {
  for (const [name, files] of Object.entries(FIXTURES)) test(name, async () => { await exact(files); });
});

test('every signal has a line that gives it and a twin that must not, every part is found as system and as drawn', () => {
  const source = fs.readFileSync(SCRIPT, 'utf8'), block = (name) => source.slice(source.indexOf(`const ${name} = {`)).split('\n};')[0], marks = JSON.stringify(Object.values(FIXTURES));
  const signals = [...block('SIGNALS').matchAll(/^ {2}'([\w-]+)': \[/gm)].map((m) => m[1]), parts = [...block('PARTS').matchAll(/\b(\w+): '/g)].map((m) => m[1]);
  assert.ok(signals.length > 90 && parts.length > 20, `${signals.length} signals, ${parts.length} parts`);
  assert.deepEqual(signals.filter((id) => !marks.includes(`⟦${id}⟧`)), [], 'signals that no test gives');
  assert.deepEqual(signals.filter((id) => !marks.includes(`⟦!${id}⟧`)), [], 'signals without a twin');
  assert.deepEqual(parts.filter((id) => !marks.includes(`⟦${id}=system`)), [], 'parts never found as system');
  assert.deepEqual(parts.filter((id) => !marks.includes(`⟦${id}=drawn`)), [], 'parts never found as drawn');
});

const EXPO_APP = {
  'package.json': JSON.stringify({ name: 'shop', dependencies: { expo: '~58.1.5', 'expo-router': '~58.1.2', 'react-native': '0.88.2', '@expo/ui': '~58.2.1' } }, null, 2),
  'app.json': JSON.stringify({ expo: { name: 'Shop', orientation: 'portrait', userInterfaceStyle: 'automatic', android: { predictiveBackGestureEnabled: true } } }, null, 2),
  'app/_layout.tsx': `import { NativeTabs } from 'expo-router/unstable-native-tabs';

export default function Layout() { return <NativeTabs><NativeTabs.Trigger name="index" /></NativeTabs>; }
`,
  'app/index.tsx': `import { FilterSheet } from '../src/FilterSheet';

export default function Home() { return <FilterSheet />; }
`,
  'src/FilterSheet.tsx': `import { Pressable, Text } from 'react-native';

export function FilterSheet() { return <Pressable><Text>Filter</Text></Pressable>; }
`,
};
const settingsOf = (result) => result.settings.map((one) => `${one.label} ${one.value} ${one.file}:${one.line}`);

describe('the answer', { concurrency: 4 }, () => {
  test('says what the app is built with: versions and settings with file and line', async () => {
    const expo = await scan(project(EXPO_APP).dir);
    assert.deepEqual(expo.builtWith.map((kit) => `${kit.name} ${kit.version} ${kit.file}:${kit.line}`), ['Expo SDK ~58.1.5 package.json:4', 'React Native 0.88.2 package.json:6']);
    assert.deepEqual(settingsOf(expo), ['expo-router ~58.1.2 package.json:5', '@expo/ui ~58.2.1 package.json:7', 'Orientation portrait app.json:4', 'Look light and dark app.json:5',
      'Back preview (Android) on app.json:7']);
    const android = await scan(project({
      'gradle/libs.versions.toml': '[versions]\nm3 = "1.5.0"\nbom = "2026.12.00"\ntargetSdk = "37"\n[libraries]\n'
        + 'material3 = { group = "androidx.compose.material3", name = "material3", version.ref = "m3" }\n'
        + 'bom = { module = "androidx.compose:compose-bom", version.ref = "bom" }\n',
      'app/build.gradle.kts': 'plugins { id("com.android.application") }\nandroid {\n  defaultConfig {\n    minSdk = 26\n    targetSdk = 35\n  }\n}\n'
        + 'dependencies {\n  implementation("com.google.android.material:material:1.14.0")\n}\n',
      'app/src/main/AndroidManifest.xml': '<manifest><application\n  android:enableOnBackInvokedCallback="true">\n  <activity android:screenOrientation="portrait"/></application></manifest>\n',
      'app/src/main/java/shop/Home.kt': 'package shop\nimport androidx.compose.material3.Switch\n@Composable\nfun Home() { Switch(checked = on, onCheckedChange = null) }\n',
      'gradle.properties': '# edgeToEdgeEnabled=false\nedgeToEdgeEnabled=true\n',
      'app/src/main/java/shop/Main.kt': 'package shop\nclass Main : ComponentActivity() { override fun onCreate(b: Bundle?) { enableEdgeToEdge() } }\nfun enableEdgeToEdge() {}\n',
    }).dir);
    assert.deepEqual(android.systems, ['android']);
    assert.deepEqual(settingsOf(android).sort(), ['Back preview on app/src/main/AndroidManifest.xml:2', 'Compose BOM 2026.12.00 gradle/libs.versions.toml:7',
      'Edge to edge asked for in the code app/src/main/java/shop/Main.kt:2', 'Edge to edge on gradle.properties:2',
      'Material Components 1.14.0 app/build.gradle.kts:9', 'Orientation (Android) portrait app/src/main/AndroidManifest.xml:3',
      'material3 1.5.0 gradle/libs.versions.toml:6', 'minSdk 26 app/build.gradle.kts:4', 'targetSdk 35 app/build.gradle.kts:5', 'targetSdk 37 gradle/libs.versions.toml:4']);
    const ios = await scan(project({
      'Shop.xcodeproj/project.pbxproj': '// !$*UTF8*$!\nIPHONEOS_DEPLOYMENT_TARGET = 18.0;\nIPHONEOS_DEPLOYMENT_TARGET = 17.0;\n'
        + 'INFOPLIST_KEY_UISupportedInterfaceOrientations_iPhone = UIInterfaceOrientationPortrait;\n',
      'Shop/Info.plist': '<plist><dict>\n<key>UIDesignRequiresCompatibility</key>\n<true/>\n<key>UIUserInterfaceStyle</key><string>Light</string>\n</dict></plist>\n',
      'Shop/App.swift': 'import SwiftUI\nstruct Home: View { var body: some View { Toggle("On", isOn: $on) } }\n',
    }).dir);
    assert.deepEqual(ios.systems, ['ios']);
    assert.deepEqual(settingsOf(ios).sort(), ['Look light only Shop/Info.plist:4', 'Orientation (iPhone) portrait only Shop.xcodeproj/project.pbxproj:4',
      'UIDesignRequiresCompatibility true Shop/Info.plist:2', 'iOS deployment target 17.0 Shop.xcodeproj/project.pbxproj:3']);
    const flutter = await scan(project({ 'pubspec.yaml': 'name: shop\nenvironment:\n  sdk: ^3.12.0\n  flutter: ">=3.50.0"\ndependencies:\n  flutter:\n    sdk: flutter\n  cupertino_ui: ^1.0.0\n',
      'lib/main.dart': 'import \'package:flutter/material.dart\';\nfinal bar = AppBar();\n' }).dir);
    assert.deepEqual([...flutter.builtWith.map((kit) => `${kit.name} ${kit.version}`), ...settingsOf(flutter)], ['Flutter >=3.50.0', 'cupertino_ui ^1.0.0 pubspec.yaml:8']);
  });

  test('names several kits at once and counts their files', async () => {
    const result = await scan(project({
      'ios/A.swift': 'import SwiftUI\nstruct A: View { var body: some View { Text("a") } }\n',
      'ios/B.swift': 'import UIKit\nfinal class B: UIViewController { let s = UISwitch() }\n',
      'ios/C.swift': 'import SwiftUI\nimport UIKit\n',
      'android/app/src/main/java/a/A.kt': 'package a\nimport androidx.compose.material3.Text\n',
      'android/app/src/main/java/a/B.java': 'package a;\nimport android.widget.EditText;\nclass B { EditText t = new EditText(this); }\n',
      'android/app/src/main/res/layout/main.xml': '<LinearLayout><Switch/></LinearLayout>\n',
    }).dir);
    assert.deepEqual(result.builtWith.map((kit) => `${kit.name} ${kit.files}`), ['SwiftUI 2', 'UIKit 2', 'Jetpack Compose 1', 'Android Views 2']);
    assert.deepEqual(result.systems, ['ios', 'android']);
  });

  test('says for which system versions and platforms a line counts', async () => {
    const { parts } = await exact({
      'package.json': '{ "dependencies": { "react-native": "0.88.2" } }',
      'ios/Bar.swift': 'import SwiftUI\nstruct Bar: View {\n  var body: some View {\n    if #available(iOS 26, *) {\n      ⟦glass=system⟧Text("a").glassEffect()\n'
        + '    } else {\n      ⟦glass=system⟧Text("a").background(.ultraThinMaterial)\n    }\n  }\n}\n',
      'android/app/src/main/java/a/Buzz.kt': 'package a\nimport android.widget.EditText\nfun make() {\n  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {\n'
        + '    ⟦field=system⟧EditText(this)\n  }\n}\n',
      'src/Row.android.tsx': 'import { Switch } from \'react-native\';\nexport const Row = () => ⟦switch=system⟧<Switch value />;\n',
      'src/Ask.tsx': 'import { Alert, Platform, Share } from \'react-native\';\n'
        + 'export const ask = () => (Platform.OS === \'ios\' ? ⟦alert=system@ios⟧Alert.alert(\'a\') : ⟦share=system@android⟧Share.share({}));\n',
    });
    const when = (id, key) => parts.find((part) => part.id === id)[key].evidence.map((one) => one.when);
    assert.deepEqual(when('glass', 'ios'), ['iOS 26+', 'before iOS 26']);
    assert.deepEqual(when('field', 'android'), ['SDK >= R']);
    assert.deepEqual([when('switch', 'android'), when('switch', 'ios')], [['Android only'], []]);
    assert.deepEqual([when('alert', 'ios'), when('alert', 'android'), when('share', 'android')], [['iOS only'], [], ['Android only']]);
  });

  test('a system part next to a drawn one is "both", with a sentence for each', async () => {
    const result = await exact({
      'App/A.swift': 'import SwiftUI\nstruct Page: View {\n  var body: some View {\n    ⟦switch=system⟧Toggle("a", isOn: $a)\n    AppSwitch()\n  }\n}\n'
        + '⟦switch=drawn⟧struct AppSwitch: View { var body: some View { Capsule() } }\n',
    }), { verdict: word, counts, evidence, follows } = result.parts.find((part) => part.id === 'switch').ios;
    assert.equal(word, 'both');
    assert.deepEqual(counts, { drawn: 1, system: 1 });
    assert.deepEqual(evidence.map(({ kind, name, snippet }) => [kind, name, snippet]),
      [['drawn', 'own AppSwitch', 'struct AppSwitch: View { var body: some View { Capsule() } }'], ['system', 'Toggle', 'Toggle("a", isOn: $a)']]);
    assert.deepEqual(follows.map((one) => one.kind), ['drawn', 'system']);
    assert.match(follows[0].text, /yours to build/);
    assert.match(follows[1].text, /come with it/);
  });

  test('says when only a type was seen, when a header is switched off, and when a part is made and used nowhere', async () => {
    const types = await scan(project({ 'App/A.swift': 'import UIKit\nfinal class A: UIViewController { @IBOutlet weak var bar: UITabBar! }\n' }).dir);
    assert.match(types.parts.find((part) => part.id === 'tabs').ios.notes.join(), /Only its type is named/);
    const native = await scan(project({
      'package.json': '{ "dependencies": { "@react-navigation/native-stack": "^7.0.0", "react-native": "0.88.2" } }',
      'src/Nav.tsx': 'import { createNativeStackNavigator } from \'@react-navigation/native-stack\';\nconst Stack = createNativeStackNavigator();\n'
        + 'export const Nav = () => <Stack.Navigator screenOptions={{ headerShown: false }}><Stack.Screen name="a" component={A} /></Stack.Navigator>;\n',
    }).dir);
    assert.equal(verdict(native, 'header', 'ios'), 'not found');
    assert.deepEqual(native.parts.find((part) => part.id === 'header').ios.notes, ['The system\'s header is switched off at src/Nav.tsx:3.']);
    const drawn = await scan(project({
      'package.json': '{ "dependencies": { "@react-navigation/stack": "^7.0.0", "react-native": "0.88.2" } }',
      'src/Nav.tsx': 'import { createStackNavigator } from \'@react-navigation/stack\';\nconst Stack = createStackNavigator();\n'
        + 'export const Nav = () => <Stack.Navigator screenOptions={{ headerShown: false }}><Stack.Screen name="a" component={A} /></Stack.Navigator>;\nexport function AppHeader() { return <View />; }\n',
    }).dir), header = drawn.parts.find((part) => part.id === 'header').android;
    assert.equal(header.verdict, 'not found');
    assert.deepEqual(header.notes, ['The header of the drawn navigator is switched off at src/Nav.tsx:3.', 'Defined but used nowhere, not counted: src/Nav.tsx:4 (AppHeader).']);
  });

  test('counts what text fields say about keyboard, autofill and hidden input', async () => {
    const note = async (files, key) => (await scan(project(files).dir)).parts.find((part) => part.id === 'field')[key].notes.join();
    const said = (keyboard, autofill, secure) => `In the whole code a keyboard is chosen ${keyboard}, the content for autofill is named ${autofill}, the input is hidden ${secure}.`;
    assert.equal(await note({ 'A.swift': `import SwiftUI
struct A: View { var body: some View { TextField("a", text: $a).keyboardType(.emailAddress).textContentType(.username)
  // .keyboardType(.numberPad)
  SecureField("b", text: $b).textContentType(.password)
  SecureField("c", text: $c).textContentType(.newPassword) } }
` }, 'ios'), said('once', '3 times', '2 times'));
    const own = { 'package.json': '{ "dependencies": { "react-native": "0.88.2" } }',
      'src/Field.tsx': 'import { TextInput } from \'react-native\';\nexport const Field = (props: Props) => <TextInput {...props} />;\n',
      'src/Login.tsx': 'import { Field } from \'./Field\';\ntype Props = { keyboardType: string; secureTextEntry?: boolean };\n'
        + 'export const Login = () => <><Field keyboardType="email-address" autoComplete="email" /><Field secureTextEntry autoComplete="off" /></>;\n' };
    assert.equal(await note(own, 'android'), said('once', 'once', 'once'));
    assert.equal(await note({ 'app/src/main/java/a/A.kt': `package a
import androidx.compose.material3.SecureTextField
import androidx.compose.material3.TextField
@Composable
fun A() {
  TextField(state = a, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email), modifier = Modifier.semantics { contentType = ContentType.Username })
  SecureTextField(state = b)
  client.post(url) { contentType(ContentType.Application.Json) }
}
` }, 'android'), said('once', 'once', 'once'));
    assert.equal(await note({ 'app/src/main/res/layout/a.xml': '<LinearLayout>\n<EditText/>\n<EditText android:inputType="textPassword" android:autofillHints="password"/></LinearLayout>\n' }, 'android'),
      said('once', 'once', 'once'));
    assert.equal(await note({ 'A.swift': 'import SwiftUI\nstruct A: View { var body: some View { TextField("a", text: $a) } }\n' }, 'ios'), said('nowhere', 'nowhere', 'nowhere'));
  });

  test('judges only the systems the app is made for', async () => {
    const js = { 'package.json': '{ "peerDependencies": { "react-native": "*" } }', 'src/A.tsx': 'import { Switch } from \'react-native\';\nexport const A = () => <Switch value />;\n' };
    const systems = async (more, ...args) => (await scan(project({ ...js, ...more }).dir, ...args)).systems;
    assert.deepEqual(await systems({}), ['ios', 'android']);
    assert.deepEqual(await systems({ 'ios/Podfile': 'platform :ios, \'16.0\'\n' }), ['ios']);
    assert.deepEqual(await systems({ 'android/settings.gradle': 'include \':app\'\n' }), ['android']);
    assert.deepEqual(await systems({ 'ios/Podfile': '', 'android/settings.gradle': '' }), ['ios', 'android']);
    assert.deepEqual(await systems({}, '--only', 'android'), ['android']);
    assert.deepEqual(await systems({ 'package.json': '{ "dependencies": { "expo": "~58.1.5" } }', 'app.json': '{ "expo": { "platforms": ["ios"] } }' }), ['ios']);
    const { signals } = await scan(project({ ...js, 'src/B.tsx': 'import { ActionSheetIOS } from \'react-native\';\nexport const ask = () => ActionSheetIOS.showActionSheetWithOptions({}, go);\n' }).dir,
      '--only', 'ios');
    assert.deepEqual(signals.map((one) => [one.id, one.systems]), [['choice-source', ['ios']]]);
  });

  test('a page it cannot read is no "not found"', async () => {
    const pages = await scan(project({ 'package.json': '{ "dependencies": { "@nativescript/core": "^9.0.0" } }', 'app/main-page.xml': '<Page><Switch checked="true"/></Page>\n' }).dir);
    assert.match(pages.blind, /does not read the pages of this app \(NativeScript\): "not found" says nothing here/);
    const { dir } = project({ 'Shop.xcodeproj/project.pbxproj': 'IPHONEOS_DEPLOYMENT_TARGET = 18.0;\n' });
    assert.match((await run(['.'], 0, dir)).stdout, /does not read the pages of this app \(Xcode project\): "not found" says nothing here/);
    assert.match(fs.readFileSync(path.join(dir, 'ux-audit', 'native-parts.md'), 'utf8'), /"not found" says nothing here/);
    assert.equal((await scan(project(EXPO_APP).dir)).blind, null);
  });

  test('leaves out what is not the app, and says so', async () => {
    const drawn = 'import { Switch } from \'react-native\';\nexport const Bad = () => <Switch value />;\n', files = {
      '.gitignore': '# made by Expo\n/ios\n/android/\n!/keep\nsecret-*.tsx\n', 'app.json': '{ "expo": { "userInterfaceStyle": "light" } }',
      'package.json': '{ "dependencies": { "expo": "~58.1.5", "react-native": "0.88.2" } }',
      'src/Good.tsx': 'import { Share } from \'react-native\';\nexport const good = () => Share.share({});\n',
      'ios/Shop/A.swift': 'import SwiftUI\nstruct A: View { var body: some View { Toggle("a", isOn: $a) } }\n', 'android/app/A.kt': 'package a\nimport android.widget.Switch\nval s = Switch(this)\n',
      'src/secret-plan.tsx': drawn, 'src/legacy/ios/A.tsx': 'export const nothing = 1;\n',
      'big.js': `${drawn}//${'x'.repeat(1024 * 1024)}\n`, 'src/min.js': `${'a();'.repeat(6000)}${drawn}`,
    };
    for (const folder of ['node_modules/kit', 'Pods/kit', 'build', 'dist', 'DerivedData', '.gradle/kit', '.dart_tool', 'vendor', '__tests__', 'e2e', 'stories']) files[`${folder}/Bad.tsx`] = drawn;
    for (const name of ['Bad.test.tsx', 'Bad.stories.tsx', 'Bad.min.js', 'bad.d.ts', 'Bad.web.tsx', 'Bad.windows.tsx']) files[`src/${name}`] = drawn;
    const { dir } = project(files), outside = project({ 'Bad.tsx': drawn }).dir;
    fs.symlinkSync(outside, path.join(dir, 'src', 'linked'));
    fs.symlinkSync(path.join(outside, 'Bad.tsx'), path.join(dir, 'src', 'Linked.tsx'));
    const result = await scan(dir), { leftOut } = result;
    assert.equal(verdict(result, 'switch', 'ios'), 'not found');
    assert.equal(verdict(result, 'share', 'ios'), 'system');
    assert.deepEqual(Object.keys(leftOut.folders).sort(), ['DerivedData', 'Pods', 'build', 'dist', 'node_modules', 'vendor']);
    assert.deepEqual(leftOut.git, ['android/', 'ios/']);
    assert.deepEqual(leftOut.big, ['big.js']);
    assert.deepEqual([leftOut.tests, leftOut.made, leftOut.web, leftOut.other, leftOut.links], [5, 3, 1, 1, 2]);
    const { stdout } = await run([dir]);
    assert.match(stdout, /Left out: folders .*node_modules.*; git-ignored android\/, ios\/; tests and stories; generated or minified files; 1 file for the web only;/);
    assert.match(stdout, /; 1 file for other systems; over 1 MB: big\.js; 2 links/);

    // the rules can stand at the top of a big repository; native folders that git keeps are the team's own code
    const repo = project({ '.gitignore': 'apps/*/ios\n', '.git/HEAD': '', 'apps/shop/package.json': files['package.json'], 'apps/shop/ios/A.swift': files['ios/Shop/A.swift'],
      'apps/shop/android/A.kt': files['android/app/A.kt'] }).dir;
    const shop = await scan(path.join(repo, 'apps', 'shop'));
    assert.deepEqual([verdict(shop, 'switch', 'ios'), verdict(shop, 'switch', 'android'), shop.leftOut.git.join()], ['not found', 'system', 'ios/']);
  });

  test('says when several apps lie in one folder', async () => {
    const one = (name) => ({ [`apps/${name}/package.json`]: `{ "name": "${name}", "dependencies": { "react-native": "0.88.2" } }`,
      [`apps/${name}/App.tsx`]: 'import { Switch } from \'react-native\';\nexport const App = () => <Switch value />;\n' });
    const { dir } = project({ 'package.json': '{ "workspaces": ["apps/*"], "devDependencies": { "typescript": "^7.0.0" } }', ...one('shop'), ...one('driver') });
    assert.deepEqual((await scan(dir)).severalApps, ['apps/driver', 'apps/shop']);
    assert.match((await run([dir])).stdout, /Several apps in one folder \(apps\/driver, apps\/shop\): give the folder of one app/);
    assert.deepEqual((await scan(path.join(dir, 'apps', 'shop'))).severalApps, []);
  });

  test('explains itself, and says in one sentence what is wrong', async () => {
    const { dir } = project(EXPO_APP), says = async (args, pattern) => { const { stderr } = await run(args, 2); assert.match(stderr, pattern); assert.equal(stderr.trim().split('\n').length, 1, stderr); };
    for (const flag of ['--help', '-h']) { const { stdout } = await run([flag]); assert.match(stdout, /node native-parts\.mjs \.\/my-app/); assert.match(stdout, /must NOT conclude/); }
    assert.match((await run([], 2)).stdout, /node native-parts\.mjs/);
    await says([dir, '--nope'], /--nope/);
    await says([path.join(dir, 'nowhere')], /No such folder: .*nowhere/);
    await says([path.join(dir, 'package.json')], /package\.json is a file\. Give the folder/);
    await says([dir, '--only', 'windows'], /--only takes ios or android, not "windows"/);
    await says([dir, dir], /One folder at a time/);
    await says([dir, '--out', dir], /--out needs the name of a file/);
    await says([dir, '--out'], /--out/);
    await says([project({ 'index.html': '<p>Hello</p>', 'src/main.ts': 'const a = 1;' }).dir], /No app for iOS or Android found/);
    await says([project({}).dir], /No app for iOS or Android found/);
    await says([project({ 'A.swift': 'import SwiftUI\nstruct A: View { var body: some View { Text("a") } }\n' }).dir, '--only', 'android'], /no part for Android/);
  });

  test('writes the table where it is told, and with --json only then', async () => {
    const { dir } = project(EXPO_APP), out = path.join(dir, 'report', 'parts.md'), usual = path.join(dir, 'ux-audit', 'native-parts.md');
    await run([dir, '--json'], 0, dir);
    assert.equal(fs.existsSync(usual), false);
    const { stdout } = await run([dir, '--json', '--out', out], 0, dir);
    assert.deepEqual([JSON.parse(stdout).systems, fs.existsSync(out), fs.existsSync(usual)], [['ios', 'android'], true, false]);
    assert.match((await run([dir], 0, dir)).stdout, /✔ ux-audit[\\/]native-parts\.md \(all evidence/);
    assert.equal(fs.readFileSync(usual, 'utf8'), fs.readFileSync(out, 'utf8'));
  });

  test('the screen stays short, whatever is found', async () => {
    const all = Object.fromEntries(Object.values(FIXTURES).flatMap((files, i) => Object.entries(files).map(([rel, content]) => [`${i}/${rel}`, content]))), { dir } = project(all);
    const lines = (await run(['.'], 0, dir)).stdout.trimEnd().split('\n'), result = await scan(dir);
    assert.ok(result.signals.length > 70, `${result.signals.length} signals`);
    assert.ok(lines.length <= 60, `${lines.length} lines`);
    assert.ok(lines.every((line) => line.length <= 420), lines.find((line) => line.length > 420));
    assert.match(lines.join('\n'), /Worth a look, strongest first \(\d of \d+\)/);
    // strongest first, and every signal has its three sentences
    const weights = result.signals.map((one) => one.weight);
    assert.deepEqual(weights, [...weights].sort((a, b) => b - a));
    for (const one of result.signals) for (const key of ['title', 'why', 'check', 'by']) assert.ok(one[key]?.length > 3 && !/undefined|\bnull\b/.test(one[key]), `${one.id} ${key}`);
    const markdown = fs.readFileSync(path.join(dir, 'ux-audit', 'native-parts.md'), 'utf8');
    assert.doesNotMatch(markdown, /undefined|\bNaN\b|\[object/);
    for (const one of result.signals) assert.ok(markdown.includes(`**${one.title}**`), one.id);
  });

  test('the table: evidence, what follows, what the code cannot say, and a test on the device for drawn parts only', async () => {
    const read = async (files) => { const { dir } = project(files); await run(['.'], 0, dir); return fs.readFileSync(path.join(dir, 'ux-audit', 'native-parts.md'), 'utf8'); };
    const text = await read(EXPO_APP), part = (title) => text.split(`\n## ${title}\n`)[1].split('\n## ')[0];
    assert.deepEqual([...text.matchAll(/^## (.*)$/gm)].map((m) => m[1]), ['Built with', 'Part by part', 'Worth a look', 'What the code cannot say', 'Two-minute test on the device']);
    assert.match(part('Part by part'), /\| Tab bar, rail, drawer \| system \| system \|/);
    assert.match(part('Part by part'), /### Sheet: iOS drawn, Android drawn\n\n- drawn: src\/FilterSheet\.tsx:3 `export function FilterSheet\(\)/);
    assert.match(part('Part by part'), /- iOS: No glass and not inset on iOS 26\+/);
    assert.match(part('What the code cannot say'), /whether a screen is ever reached|Whether a screen is ever reached/);
    const steps = part('Two-minute test on the device');
    assert.match(steps, /1\. Largest text size.* Look at: Sheet\./);
    assert.doesNotMatch(steps, /Tab bar/);
    assert.match(steps, /The order of the steps is our own, no rule of Apple or Google/);
    const clean = await read({ 'A.swift': 'import SwiftUI\nstruct A: View { var body: some View { Toggle("a", isOn: $a) } }\n' });
    assert.match(clean, /No part was found drawn or unclear, so no part has to prove itself here/);
    assert.match(clean, /Nothing found that switches the look or the settings of the system off/);
  });

  test('--json holds the whole answer', async () => {
    const result = await scan(project(EXPO_APP).dir);
    assert.deepEqual(Object.keys(result), ['root', 'files', 'ms', 'systems', 'leftOut', 'builtWith', 'settings', 'parts', 'blind', 'signals', 'unknown', 'severalApps', 'cannotSay', 'deviceTest']);
    assert.equal(result.parts.length, 23);
    assert.deepEqual(Object.keys(result.parts[0]), ['id', 'name', 'ios', 'android']);
    const { verdict: word, counts, evidence, follows } = result.parts[0].ios;
    assert.deepEqual([result.parts[0].id, word, counts, evidence, follows.length], ['tabs', 'system', { system: 1 }, [{ kind: 'system', file: 'app/_layout.tsx', line: 3, name: 'NativeTabs',
      snippet: 'export default function Layout() { return <NativeTabs><NativeTabs.Trigger name="index" …' }], 1]);
    const [first] = result.signals;
    assert.deepEqual(Object.keys(first), ['id', 'weight', 'systems', 'title', 'count', 'places', 'why', 'check', 'by']);
    assert.deepEqual([first.id, first.places[0].file, first.places[0].line], ['look-needs-package', 'app.json', 5]);
  });

  test('reads a big project with 180,000 finds in a few seconds', async () => {
    const files = { 'package.json': '{ "dependencies": { "react-native": "0.88.2" } }' };
    const head = `import { Switch, Text, View } from 'react-native';\n${'// a long comment about Switch\n'.repeat(20)}`, rows = '<Text style={{ fontSize: 17 }} />\n'.repeat(60);
    for (let i = 0; i < 3000; i++) files[`src/${i % 60}/Card${i}.tsx`] = `${head}export function Card${i}() { return <View><Switch value />\n${rows}</View>; }\n`;
    const { parts, ms } = await scan(project(files).dir);
    assert.equal(parts.find((part) => part.id === 'switch').ios.counts.system, 3000);
    assert.equal(parts.find((part) => part.id === 'type').ios.counts.drawn, 180000);
    assert.ok(ms < 60000, `${ms} ms`); // 4 s here, 22 on a busy Windows machine; what grows with the square of the finds takes minutes
  });
});
