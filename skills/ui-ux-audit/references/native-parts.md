# Part by part: what the system calls it

The hand-over of a native design is not a picture of a switch. It is the sentence "this is the system's switch". A
developer who gets the name builds it in a minute and gets dark mode, large text, the screen reader and next year's look
for nothing. A developer who gets the picture draws it.

- **Designing:** `prototype.mjs parts` reads this table and writes for every screen which parts of which system it
  consists of, which icons it uses, and which parts are your own (`data-own`), with what your team has to build for each
  of those.
- **Auditing:** look for the drawn version of a row in the source, and name the part in this table as the fix.

Compared in December 2026 with:

- SwiftUI and UIKit: the SDK of iOS 27.
- Compose: Material 3 1.5.0.
- Expo: `expo-router` 58.1.2, `@expo/ui` 58.2.1, `react-native-screens` 4.31.0. Where no package is named, a part for
  iPhone comes from `@expo/ui/swift-ui` and one for Android from `@expo/ui/jetpack-compose`; both stand in a `Host`.
- Flutter: 3.50.

Names of frameworks move faster than looks: check one you have not used against the version in the project.

## The table

| Part | Prototype | SwiftUI | UIKit | Compose | Expo | Flutter |
|---|---|---|---|---|---|---|
| Tab bar | `.tabs` | `TabView` with `Tab` | `UITabBarController` | `NavigationSuiteScaffold(navigationItems = …)`: `ShortNavigationBar`, a rail when wide | `NativeTabs` from `expo-router/native-tabs` | `NavigationBar`; for iOS 26 and later only a package with native views |
| Search or main tab that stands apart | `.tabs .alone` | `Tab(role: .search)`; iOS 27 `.prominent` | `UISearchTab`; iOS 27 `prominentTabIdentifier` | an ordinary destination | iPhone: `NativeTabs.Trigger` with `role="search"`, or `prominent` (iOS 27); Android: an ordinary `NativeTabs.Trigger` | an ordinary destination |
| Number on a tab | `.tabs .badge` | `.badge(2)` | `UITab.badgeValue` | `BadgedBox` with `Badge` | `NativeTabs.Trigger.Badge` | `Badge` |
| Top bar with a title | `.top:not(.large)` | `NavigationStack`, `.navigationTitle`, `.toolbar` | `UINavigationController` | `TopAppBar` | the header of `Stack` from `expo-router` | `AppBar` |
| Large title that shrinks | `.top.large` | `.navigationBarTitleDisplayMode(.large)` | `prefersLargeTitles` | `MediumFlexibleTopAppBar` | iPhone: the header of `Stack` with `headerLargeTitleEnabled`; Android: the ordinary header, `Stack` draws no large title there | `SliverAppBar.medium` |
| Buttons in the bar | `.top .icon-button:not(.main)` | `ToolbarItem`; groups with `ToolbarSpacer(.fixed)` | `UIBarButtonItem`, `.fixedSpace()` | `IconButton` in `actions` | iPhone: `Stack.Toolbar.Button` in `Stack.Toolbar placement="right"`, `icon` is an SF Symbol; Android: the same, `icon` has to be a picture (`require` of a PNG or XML), without one nothing is drawn | `IconButton` in `actions` |
| Main action in the bar | `.top .main` | `ToolbarItem(placement: .confirmationAction)` | `UIBarButtonItem(systemItem: .done)` | `Button` or `FilledIconButton` in `actions` | iPhone: `Stack.Toolbar.Button` with `variant="prominent"`; Android: a `Button` in `Stack.Toolbar.View`, because the button of the toolbar shows no words there | `FilledButton` in `actions` |
| Button that stays at the bottom | `.bar .button:not(.wallet)` | `.safeAreaBar(edge: .bottom)`, `.buttonStyle(.glassProminent)`, `.controlSize(.large)`, `.buttonSizing(.flexible)` | `UIButton.Configuration.prominentGlass()` | `Button` 56 high in `Scaffold(bottomBar = …)` | iPhone: the main button with `controlSize("large")` in a `View` of your own above the safe area; Android: the main button in such a `View` | `FilledButton` in `bottomNavigationBar` |
| Apple Pay, Google Pay | `.button.wallet` | `PayWithApplePayButton` | `PKPaymentButton` | `PayButton` from `com.google.pay.button:compose-pay-button` | `PlatformPayButton` from `@stripe/stripe-react-native`; give it a height, it has none of its own | `ApplePayButton`, `GooglePayButton` from the package `pay` |
| Main button | `main .button:not(.second, .quiet, .danger, .wallet)` | `.buttonStyle(.borderedProminent)` | `UIButton.Configuration.filled()` | `Button` | `Button` from `@expo/ui` | `FilledButton` |
| Second button | `.button.second` | `.buttonStyle(.bordered)` | `.gray()` or `.tinted()` | `FilledTonalButton` | iPhone: `Button` with `buttonStyle("bordered")`; Android: `FilledTonalButton` | `FilledButton.tonal` |
| Quiet button | `.button.quiet` | `.buttonStyle(.borderless)` | `.plain()` | `TextButton` | iPhone: `Button` with `buttonStyle("borderless")`; Android: `TextButton` | `TextButton` |
| Button that destroys | `.button.danger` | `Button(role: .destructive)` | `UIAction` with `.destructive` | `Button` in `error` colours | iPhone: `Button` with `role="destructive"` and `buttonStyle("bordered")`; Android: `Button` with `error` and `onError` of `useMaterialColors()` as its `colors` | `FilledButton` in `error` colours |
| Strip above the tab bar: what is playing, a call, a timer | `.strip` | `.tabViewBottomAccessory` (iOS 26) | `UITabBarController.bottomAccessory` | own `Surface` above the navigation bar, no part for it | iPhone: `NativeTabs.BottomAccessory` (iOS 26 and later); Android: own `View` above the bar | own widget above the bar |
| Floating button | `.fab` | none: the main action goes into the bar or a prominent tab | none | `FloatingActionButton`; several actions `FloatingActionButtonMenu` | iPhone: none; Android: `FloatingActionButton`, `ExtendedFloatingActionButton` | `FloatingActionButton` |
| Switch | `.switch` | `Toggle` | `UISwitch` | `Switch` | `Switch` from `@expo/ui` (that of React Native is the older one on Android) | `Switch.adaptive` (its iOS look is the one before iOS 26) |
| Choice between two to five views | `.segments` | `Picker` with `.pickerStyle(.segmented)` | `UISegmentedControl` | `ToggleButton`s with `ButtonGroupDefaults.connected…ButtonShapes` | `SegmentedControl` from `@expo/ui/community/segmented-control` | `SegmentedButton` |
| Filter that is on or off | `.chip` | `Toggle` with `.toggleStyle(.button)` | `UIButton` with `changesSelectionAsPrimaryAction` | `FilterChip` | iPhone: `Toggle` with `toggleStyle("button")`; Android: `FilterChip` | `FilterChip` |
| Search field | `.search` | `.searchable(text:)` | `UISearchController` | `SearchBar`, `AppBarWithSearch` (experimental) | `Stack.SearchBar` from `expo-router` | `SearchAnchor` |
| List | `.list:not(.grouped)` | `List` with `.listStyle(.plain)` | `UICollectionView` list, `.plain` | `LazyColumn` with `ListItem` | `FlatList` with own rows; a short one `List` with `ListItem` from `@expo/ui` | `ListTile` in `ListView.builder` |
| Grouped list, settings | `.list.grouped` | `Form`, or `List` with `.insetGrouped` | `UICollectionView` list, `.insetGrouped` | `SegmentedListItem` | `FieldGroup` with `FieldGroup.Section` and `ListItem` from `@expo/ui` | `ListTile` on a `Card` |
| Slider | `input[type=range]` | `Slider` | `UISlider` | `Slider` | `Slider` from `@expo/ui` | `Slider.adaptive` |
| Minus and plus for a small number | `.stepper` | `Stepper`, name and number in its label | `UIStepper`, the number in a `UILabel` before it | two `FilledTonalIconButton` and a `Text`, no part for it | iPhone: `Stepper`; Android: two `FilledTonalIconButton` and a `Text`, no part for it | two `IconButton.filledTonal` and a `Text` |
| Text field | `.field input:not([type=checkbox], [type=radio], [type=date], [type=time], [type=range])` | `TextField`, `SecureField` | `UITextField` | `TextField` or `OutlinedTextField` | iPhone: `TextInput` from `@expo/ui` or React Native; Android: `TextField` or `OutlinedTextField` | `TextField` |
| Button at the end of a field | `.field > .icon-button` | own `Button` beside the field, no place for it inside | `rightView` of `UITextField` | `trailingIcon` of `TextField` | iPhone: own `Pressable` over the end of the field; Android: `TextField.TrailingIcon` | `suffixIcon` of `InputDecoration` |
| Long text | `.field textarea` | `TextEditor`, or `TextField(axis: .vertical)` | `UITextView` | `TextField` with several lines | iPhone: `TextInput` with `multiline`; Android: `TextField` with `minLines` | `TextField(maxLines: …)` |
| One of many | `.field select` | `Picker` with `.pickerStyle(.menu)` | `UIButton` with a menu | `ExposedDropdownMenuBox` | `Picker` with `Picker.Item` from `@expo/ui` | `DropdownMenu` |
| Date or time | `input[type=date], input[type=time]` | `DatePicker` | `UIDatePicker` | `DatePickerDialog`, `TimePicker` | iPhone: `DatePicker`; Android: `DatePickerDialog`, `TimePickerDialog` | `showDatePicker`, `showTimePicker` |
| Checkbox or radio | `:is(input[type=checkbox], input[type=radio]):not(.switch *, .segments *, .chip *)` | `Toggle`, or a list row with a check mark | list row with a check mark | `Checkbox`, `RadioButton` | iPhone: a row with a check mark (`Checkbox` from `@expo/ui` draws a switch there); Android: `Checkbox`, `RadioButton` | `Checkbox.adaptive`, `Radio.adaptive` |
| Sheet at half height | `dialog:not(.full, .alert, .menu, .actions)` | `.sheet` with `.presentationDetents([.medium, .large])` | `UISheetPresentationController` | `ModalBottomSheet` | iPhone: `presentation: "formSheet"` with `sheetAllowedDetents` on the `Stack`, or `BottomSheet` from `@expo/ui`; Android: the same, three heights at most, no header and no `Stack` inside | `showModalBottomSheet` |
| Sheet at full height, a task of its own | `dialog.full` | `.sheet`, or `.fullScreenCover`; way out: `ToolbarItem(placement: .cancellationAction)` with Cancel, or `Button(role: .close)` (iOS 26) | `.pageSheet`, `.fullScreen`; way out: `UIBarButtonItem(systemItem: .cancel)` or `.close` | a destination of its own, or `Dialog` with `usePlatformDefaultWidth = false`; way out: the icon `close` as `navigationIcon` of the `TopAppBar` | iPhone: `presentation: "modal"` on the `Stack`, way out: Cancel or `xmark` in `Stack.Toolbar placement="left"`; Android: the same, way out: the arrow of the header, with `headerBackIcon` a cross | `showDialog` with `Dialog.fullscreen`; way out: `CloseButton` as `leading` of the `AppBar` |
| Page of the phone or of somebody else: payment, bank, calendar | `dialog[data-only-model]` | not built: `PayWithApplePayButton` opens the payment sheet | not built: `PKPaymentAuthorizationController` | not built: `PaymentsClient.loadPaymentData` | not built: `confirmPlatformPayPayment` of Stripe's package | not built: the two buttons of `pay` open it |
| Alert: something must be decided | `dialog.alert` | `.alert(_:isPresented:actions:message:)` | `UIAlertController(.alert)` | `AlertDialog` | iPhone: `Alert.alert` from React Native; Android: `AlertDialog` (`Alert.alert` is the older one there, three buttons at most) | `showAdaptiveDialog`, `AlertDialog.adaptive` |
| Menu at a button | `dialog.menu` | `Menu` | `UIMenu` | `DropdownMenu` | iPhone: `Menu`, in the bar `Stack.Toolbar.Menu`; Android: `DropdownMenu`, in the bar `Stack.Toolbar.Menu` | `MenuAnchor` |
| Choices for one action | `dialog.actions` | `.confirmationDialog` on the button itself | `UIAlertController(.actionSheet)` with its source | `ModalBottomSheet` with rows | iPhone: `ConfirmationDialog` around the button itself; Android: `ModalBottomSheet` with rows | `showModalBottomSheet` with rows |
| Short message that goes by itself | `.toast` | none: show the change on the page | none | `Snackbar` in a `SnackbarHost` | iPhone: none: show the change on the page; Android: `Snackbar` in a `SnackbarHost` | `SnackBar` |
| Card | `.card` | own view with `.clipShape(.rect(cornerRadius:))` | own view with `UICornerConfiguration` | `Card`, `OutlinedCard` | iPhone: own `View`; Android: `Card`, `OutlinedCard` | `Card` |
| Waiting without an end in sight | `.spinner` | `ProgressView()` | `UIActivityIndicatorView` | `CircularProgressIndicator`; `LoadingIndicator` (experimental) | iPhone: `ProgressView`; Android: `CircularProgressIndicator`, `LoadingIndicator` | `CircularProgressIndicator.adaptive` |
| Progress | `progress` | `ProgressView(value:)` | `UIProgressView` | `LinearProgressIndicator`, `LinearWavyProgressIndicator` | iPhone: `ProgressView` with `value`; Android: `LinearProgressIndicator`, `LinearWavyProgressIndicator` | `LinearProgressIndicator` |
| Nothing here yet | `.empty` | `ContentUnavailableView` | `UIContentUnavailableConfiguration` | own, no part for it | iPhone: `ContentUnavailableView`; Android: own `View` | own widget |
| Icon | `[data-icon]` | `Image(systemName:)` | `UIImage(systemName:)` | the XML from Google Fonts Icons, style Rounded, with `painterResource` | iPhone: `Icon` from `@expo/ui` or `SymbolView` from `expo-symbols`, in the tab bar `sf`; Android: `Icon` from `@expo/ui` with the XML that `npx add-material-symbols --style rounded` fetches (`--fill` for the filled one), in the tab bar `src` with a PNG (`md` and `@expo/material-symbols` have the style Outlined only) | `CupertinoIcons`; `Icons.…_outlined`, filled `Icons.…_rounded` |

## Things people do that no box shows

| What people do | iPhone | Android |
|---|---|---|
| Go back | swipe from anywhere in the content; the button at the top | the system's gesture or button; the navigation of the library shows the page behind while people swipe (predictive back) |
| Act on a row | `.swipeActions`, and the same commands in `.contextMenu` | `SwipeToDismissBox`, long press selects |
| Load again | `.refreshable` | `PullToRefreshBox` |
| Share | `ShareLink`, `UIActivityViewController` | the system's share sheet, `Intent.createChooser` |
| Feel that it worked | `.sensoryFeedback` | `HapticFeedback` |
| Sign in, fill in a code | `.textContentType(.username)`, `.password`, `.oneTimeCode` | `contentType = ContentType.Username` and so on |
| Pay | Apple Pay button of the system | Google Pay button of the library |
| Choose a photo | `PhotosPicker`, `PHPickerViewController`: no permission to ask for | the system's photo picker, `PickVisualMedia`: no permission to ask for |
| Take a photo | `UIImagePickerController` with `.camera`: asks for the camera, so the app states its reason | `TakePicture`: the camera app takes it, without a question as long as your app does not declare `CAMERA` itself |
| Choose the speaker | `AVRoutePickerView` | the output switcher in the system's media player, from Android 11; inside the app `MediaRouteButton` |

**A large title on Android** exists in Compose, but not in Expo: its `Stack` has the large title on iPhone only, and
Android gets the small bar. A prototype that Expo will build carries `data-framework="expo"` on `<html>`: then
`.top.large` is the small bar on Android, as it will be built, and stays large on iPhone.

**React Native without Expo.** The column "Expo" holds for a bare project too, as soon as the package `expo` is in it.
Without it take `createNativeBottomTabNavigator` (from `@react-navigation/bottom-tabs/unstable`) for the tab bar,
`@react-navigation/native-stack` for top bar, large title, search and sheets (`headerLargeTitleEnabled`,
`headerSearchBarOptions`, `presentation`, `sheetAllowedDetents`), `@react-native-menu/menu` for menus,
`@react-native-community/datetimepicker` and `@react-native-community/slider`. Switch, text field, alert and share sheet
are in React Native itself.

## What an own part owes

Mark it in the prototype with `data-own="bed plan"`. Everything a system part does by itself is work for your team now.
`parts` prints this list above the own parts; an audit goes through it.

1. **Name, role, state** for the screen reader ("Bed 4, free, button"), and a way to change a value without dragging.
2. **Reachable** by keyboard and switch control, with focus that can be seen; its name can be said to Voice Control.
3. **Size**: 44 × 44 pt or 48 × 48 dp to touch, whatever it looks like.
4. **Text at 200 %**, and bold text, without cutting.
5. **Dark mode, more contrast, less transparency, less motion**, each of them seen in a picture.
6. **Right to left**, if the product will ever have Arabic, Hebrew or Urdu.
7. **States**: pressed, focused, selected, disabled, busy, failed.
8. **Its gesture gives way** to swipe back, and Back closes it if it lies over the page.
9. **Autofill, paste and one-time codes**, if it takes text.
10. **Windows of every size**, rotated, folded, beside a second app.
11. **A test identifier**, so that a test can press it.
12. **Next year's look**: somebody compares it with the system again after every big release.
