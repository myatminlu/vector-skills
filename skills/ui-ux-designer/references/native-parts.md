# Part by part: what the system calls it

The hand-over of a native design is not a picture of a switch. It is the sentence "this is the system's switch". A
developer who gets the name builds it in a minute and gets dark mode, large text, the screen reader and next year's look
for nothing. A developer who gets the picture draws it.

- **Designing:** `prototype.mjs parts` reads this table and writes for every screen which parts of which system it
  consists of, and which parts are your own (`data-own`), with what your team has to build for each of those.
- **Auditing:** look for the drawn version of a row in the source, and name the part in this table as the fix.

Names as of December 2026: iOS 27 SDK, Compose Material 3 1.5.0, Expo SDK 58, Flutter 3.50. Names of frameworks move
faster than looks: check one you have not used against the version in the project.

## The table

| Part | Prototype | SwiftUI | UIKit | Compose | Expo | Flutter |
|---|---|---|---|---|---|---|
| Tab bar | `.tabs` | `TabView` with `Tab` | `UITabBarController` | `NavigationSuiteScaffold(navigationItems = …)`: `ShortNavigationBar`, a rail when wide | `NativeTabs` from `expo-router/native-tabs` | `NavigationBar`; for iOS 26 and later only a package with native views |
| Search or main tab that stands apart | `.tabs .alone` | `Tab(role: .search)`; iOS 27 `.prominent` | `UISearchTab`; iOS 27 `prominentTabIdentifier` | an ordinary destination | `NativeTabs.Trigger` with `role="search"` | an ordinary destination |
| Number on a tab | `.tabs .badge` | `.badge(2)` | `UITab.badgeValue` | `BadgedBox` with `Badge` | `NativeTabs.Trigger.Badge` | `Badge` |
| Top bar with a title | `.top:not(.large)` | `NavigationStack`, `.navigationTitle`, `.toolbar` | `UINavigationController` | `TopAppBar` | `Stack` with its own header | `AppBar` |
| Large title that shrinks | `.top.large` | `.navigationBarTitleDisplayMode(.large)` | `prefersLargeTitles` | `MediumFlexibleTopAppBar` | `headerLargeTitleEnabled` (iOS only) | `SliverAppBar.medium` |
| Buttons in the bar | `.top .icon-button:not(.main)` | `ToolbarItem`; groups with `ToolbarSpacer(.fixed)` | `UIBarButtonItem`, `.fixedSpace()` | `IconButton` in `actions` | `Stack.Toolbar` | `IconButton` in `actions` |
| Main action in the bar | `.top .main` | `ToolbarItem(placement: .confirmationAction)` | `UIBarButtonItem(systemItem: .done)` | `Button` or `FilledIconButton` in `actions` | `Stack.Toolbar.Button` | `FilledButton` in `actions` |
| Button that stays at the bottom | `.bar .button` | `.safeAreaBar(edge: .bottom)`, `.buttonStyle(.glassProminent)`, `.controlSize(.large)`, `.buttonSizing(.flexible)` | `UIButton.Configuration.prominentGlass()` | `Button` 56 high in `Scaffold(bottomBar = …)` | `@expo/ui` `Button`, side insets by hand | `FilledButton` in `bottomNavigationBar` |
| Main button | `main .button:not(.second, .quiet, .danger)` | `.buttonStyle(.borderedProminent)` | `UIButton.Configuration.filled()` | `Button` | `@expo/ui` `Button` | `FilledButton` |
| Second button | `.button.second` | `.buttonStyle(.bordered)` | `.gray()` or `.tinted()` | `FilledTonalButton` | `@expo/ui` `Button` | `FilledButton.tonal` |
| Quiet button | `.button.quiet` | `.buttonStyle(.borderless)` | `.plain()` | `TextButton` | `@expo/ui` `Button` | `TextButton` |
| Button that destroys | `.button.danger` | `Button(role: .destructive)` | `UIAction` with `.destructive` | `Button` in `error` colours | `@expo/ui` `Button` with a destructive role | `FilledButton` in `error` colours |
| Strip above the tab bar: what is playing, a call, a timer | `.strip` | `.tabViewBottomAccessory` (iOS 26) | `UITabBarController.bottomAccessory` | own `Surface` above the navigation bar, no part for it | `NativeTabs.BottomAccessory` (iOS 26 and later), own on Android | own widget above the bar |
| Floating button | `.fab` | none: the main action goes into the bar or a prominent tab | none | `FloatingActionButton`; several actions `FloatingActionButtonMenu` | `@expo/ui` `FloatingActionButton` (Android) | `FloatingActionButton` |
| Switch | `.switch` | `Toggle` | `UISwitch` | `Switch` | iOS `Switch` of React Native, Android `@expo/ui` `Switch` | `Switch.adaptive` (its iOS look is the one before iOS 26) |
| Choice between two to five views | `.segments` | `Picker` with `.pickerStyle(.segmented)` | `UISegmentedControl` | `ToggleButton`s with `ButtonGroupDefaults.connected…ButtonShapes` | `@expo/ui` segmented control | `SegmentedButton` |
| Filter that is on or off | `.chip` | `Toggle` with `.toggleStyle(.button)` | `UIButton` with `changesSelectionAsPrimaryAction` | `FilterChip` | `@expo/ui` `Chip` (Android), own on iOS | `FilterChip` |
| Search field | `.search` | `.searchable(text:)` | `UISearchController` | `SearchBar`, `AppBarWithSearch` (experimental) | `Stack.SearchBar` | `SearchAnchor` |
| List | `.list:not(.grouped)` | `List` with `.listStyle(.plain)` | `UICollectionView` list, `.plain` | `LazyColumn` with `ListItem` | `FlatList` with own rows | `ListTile` in `ListView.builder` |
| Grouped list, settings | `.list.grouped` | `Form`, or `List` with `.insetGrouped` | `UICollectionView` list, `.insetGrouped` | `SegmentedListItem` | `@expo/ui` `Form` or `List` (iOS), own on Android | `ListTile` on a `Card` |
| Slider | `input[type=range]` | `Slider` | `UISlider` | `Slider` | `@expo/ui` `Slider` | `Slider.adaptive` |
| Text field | `.field input:not([type=checkbox], [type=radio], [type=date], [type=time], [type=range])` | `TextField`, `SecureField` | `UITextField` | `TextField` or `OutlinedTextField` | `TextInput` | `TextField` |
| Long text | `.field textarea` | `TextEditor`, or `TextField(axis: .vertical)` | `UITextView` | `TextField` with several lines | `TextInput multiline` | `TextField(maxLines: …)` |
| One of many | `.field select` | `Picker` with `.pickerStyle(.menu)` | `UIButton` with a menu | `ExposedDropdownMenuBox` | `@expo/ui` picker | `DropdownMenu` |
| Date or time | `input[type=date], input[type=time]` | `DatePicker` | `UIDatePicker` | `DatePickerDialog`, `TimePicker` | `@expo/ui` date picker | `showDatePicker`, `showTimePicker` |
| Checkbox or radio | `:is(input[type=checkbox], input[type=radio]):not(.switch *, .segments *, .chip *)` | `Toggle`, or a list row with a check mark | list row with a check mark | `Checkbox`, `RadioButton` | `@expo/ui` `Checkbox` (Android), a row with a check mark on iOS | `Checkbox.adaptive`, `Radio.adaptive` |
| Sheet at half height | `dialog:not(.full, .alert, .menu, .actions)` | `.sheet` with `.presentationDetents([.medium, .large])` | `UISheetPresentationController` | `ModalBottomSheet` | `presentation: "formSheet"`, `sheetAllowedDetents` (Android: three at most, no header inside) | `showModalBottomSheet` |
| Sheet at full height, a task of its own | `dialog.full` | `.sheet`, or `.fullScreenCover` | `.pageSheet`, `.fullScreen` | a destination of its own, or `Dialog` with `usePlatformDefaultWidth = false` | `presentation: "modal"` | `showDialog` with `Dialog.fullscreen` |
| Alert: something must be decided | `dialog.alert` | `.alert(_:isPresented:actions:message:)` | `UIAlertController(.alert)` | `AlertDialog` | `Alert.alert` (Android: three buttons at most) | `showAdaptiveDialog`, `AlertDialog.adaptive` |
| Menu at a button | `dialog.menu` | `Menu` | `UIMenu` | `DropdownMenu` | `@expo/ui` `Menu` and `DropdownMenu` | `MenuAnchor` |
| Choices for one action | `dialog.actions` | `.confirmationDialog` on the button itself | `UIAlertController(.actionSheet)` with its source | `ModalBottomSheet` with rows | `ActionSheetIOS`, and a sheet or menu of its own on Android | `showModalBottomSheet` with rows |
| Short message that goes by itself | `.toast` | none: show the change on the page | none | `Snackbar` in a `SnackbarHost` | `@expo/ui` `Snackbar` (Android) | `SnackBar` |
| Card | `.card` | own view with `.clipShape(.rect(cornerRadius:))` | own view with `UICornerConfiguration` | `Card`, `OutlinedCard` | own `View` | `Card` |
| Waiting without an end in sight | `.spinner` | `ProgressView()` | `UIActivityIndicatorView` | `CircularProgressIndicator`; `LoadingIndicator` (experimental) | `ActivityIndicator` | `CircularProgressIndicator.adaptive` |
| Progress | `progress` | `ProgressView(value:)` | `UIProgressView` | `LinearProgressIndicator`, `LinearWavyProgressIndicator` | `@expo/ui` progress | `LinearProgressIndicator` |
| Nothing here yet | `.empty` | `ContentUnavailableView` | `UIContentUnavailableConfiguration` | own, no part for it | own `View` | own widget |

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

**React Native without Expo.** The column "Expo" holds for a bare project too, as soon as the package `expo` is in it.
Without it take `createNativeBottomTabNavigator` (from `@react-navigation/bottom-tabs/unstable`) for the tab bar,
`@react-navigation/native-stack` for top bar, large title, search and sheets (`headerLargeTitleEnabled`,
`headerSearchBarOptions`, `presentation`, `sheetAllowedDetents`), `@react-native-menu/menu` for menus,
`@react-native-community/datetimepicker` and `@react-native-community/slider`. Switch, text field, alert and share sheet
are in React Native itself.

## What an own part owes

Mark it in the prototype with `data-own="bed plan"`. Everything a system part does by itself is work for your team now.
`parts` prints this list under each own part; an audit goes through it.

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
