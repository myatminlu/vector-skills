# Motion in iOS, Android and React Native apps

Read this when the movement will live in SwiftUI, UIKit, Jetpack Compose or React Native, whether you write it or specify it.
First `references/interface-motion.md`, sections 1, 2 and 5: whether it should move at all, and the rules that hold everywhere.

What was checked, in December 2026: the Swift samples against Apple's documentation and by a parser, the Kotlin samples by the compiler
against the signatures of androidx, the TypeScript by its compiler. **None of them has run on a phone here.** Try them on a real one,
then record the screen (section 7).

## 1. The platform's own part first

A sheet, a pushed page, a menu, swipe to delete and pull to refresh exist on both platforms. They follow the finger, can be caught in
flight, know the back gesture and the reduced-motion setting, and change with the next system version. Build your own only when the
thing is part of what makes this product, and then build all of that too.

| You need | iOS | Android | React Native |
| --- | --- | --- | --- |
| Sheet | `.sheet` with `.presentationDetents` | `ModalBottomSheet` | `presentation: 'formSheet'` with `sheetAllowedDetents` in the native stack |
| Card becomes page | `.navigationTransition(.zoom(…))`, iOS 18 | `SharedTransitionLayout`, `Modifier.sharedElement` | the native stack; shared elements of Reanimated 4.8 and later |
| Something appears, leaves | `.transition(…)` | `AnimatedVisibility` | `entering`, `exiting` |
| Rows close up | `List` does it, inside `withAnimation` | `Modifier.animateItem()` | `layout={LinearTransition}` |
| Several steps, one after the other | `phaseAnimator`, `keyframeAnimator`, iOS 17 | `Animatable` in a coroutine | `withSequence` |

## 2. One movement, three languages

Agree on one line with a length as felt and a bounce, and convert it: `node easing.mjs spring:0.35,0 --for swiftui,compose,reanimated`

| | Without bounce, 0.35 s |
| --- | --- |
| SwiftUI | `.spring(duration: 0.35, bounce: 0)` |
| Compose | `spring(dampingRatio = 1f, stiffness = 322f)` |
| Reanimated | `withSpring(to, { stiffness: 322, damping: 36, mass: 1 })` |

Never leave the numbers out. The defaults differ: Compose is much faster than SwiftUI, and Reanimated changed its own between 3 and 4.
In a Material 3 app take the theme's: `MaterialTheme.motionScheme.defaultSpatialSpec()` for place, size and shape,
`defaultEffectsSpec()` for colour and opacity; `fast…` for buttons and switches, `slow…` for the whole screen. The scheme
`MotionScheme.expressive()` overshoots, `standard()` hardly does. Stable since Material3 1.5.0 (November 2026), marked experimental before.

## 3. SwiftUI

```swift
struct PullSheet<Content: View>: View {
    let height: CGFloat
    let close: () -> Void
    @ViewBuilder let content: Content
    @State private var pulled: CGFloat = 0

    var body: some View {
        content
            .frame(height: height)
            .offset(y: pulled)
            .gesture(
                DragGesture()
                    .onChanged { value in
                        let y = value.translation.height
                        pulled = y < 0 ? y / 3 : y
                    }
                    .onEnded { value in
                        let closes = pulled + value.velocity.height * 0.1 > height / 2
                        // iOS 17: the spring starts with the speed the finger had, without further help.
                        withAnimation(.spring(duration: 0.35, bounce: 0)) {
                            pulled = closes ? height : 0
                        } completion: {
                            if closes && pulled == height { close() }
                        }
                    }
            )
    }
}

struct Seats: View {
    @State private var isOpen = false
    @Environment(\.accessibilityReduceMotion) private var calm

    var body: some View {
        ZStack(alignment: .bottom) {
            Button("Choose a seat") { isOpen = true }
            if isOpen {
                PullSheet(height: 420, close: { isOpen = false }) { SeatList() }
                    .transition(calm ? .opacity : .move(edge: .bottom))
            }
        }
        .animation(calm ? .easeOut(duration: 0.15) : .spring(duration: 0.35, bounce: 0), value: isOpen)
        .sensoryFeedback(.selection, trigger: isOpen)
    }
}
```

The cover in the list grows into the page. The way back follows the finger without a line of yours:

```swift
NavigationLink {
    BookPage(book).navigationTransition(.zoom(sourceID: book.id, in: space))   // @Namespace private var space
} label: {
    Cover(book).matchedTransitionSource(id: book.id, in: space)
}
```

- `.animation(_:value:)` always with a value. Without one, everything below moves, whatever changed.
- The state holds the end value while the picture is still on its way. Something that must be caught in the middle of its flight, exactly
  where it is, is a job for the system's sheet or for UIKit.
- Text that jumps to its new width while its box still grows: `.geometryGroup()` on the box (iOS 17).
- iPhones show more than 60 pictures a second in your own `CADisplayLink` or `CAAnimation` only with
  `CADisableMinimumFrameDurationOnPhone` in Info.plist. SwiftUI and UIKit choose the rate themselves.

## 4. Jetpack Compose

```kotlin
private val come = spring<Float>(dampingRatio = 1f, stiffness = 322f) // easing.mjs spring:0.35,0

/** height in pixels. Comes up by itself, follows the finger, can be caught in flight. */
@Composable
fun PullSheet(height: Float, onClosed: () -> Unit, content: @Composable () -> Unit) {
    val y = remember { Animatable(height) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) { y.animateTo(0f, come) }

    Box(
        Modifier
            .offset { IntOffset(0, y.value.roundToInt()) } // read here, not in the composition: no recomposition in each frame
            .draggable(
                orientation = Orientation.Vertical,
                startDragImmediately = y.isRunning,
                state = rememberDraggableState { delta ->
                    scope.launch { y.snapTo(y.value + if (y.value < 0f) delta / 3 else delta) } // stops a running animation
                },
                onDragStopped = { velocity ->
                    val closes = y.value + velocity * 0.1f > height / 2
                    y.animateTo(if (closes) height else 0f, come, initialVelocity = velocity)
                    if (closes) onClosed() // not reached when it is caught again on the way
                },
            ),
    ) { content() }
}
```

The back gesture shows where it leads while the finger is still on the screen. In an app that targets Android 16 (API 36, which Google Play asks
of updates since 31 August 2026) this is switched on by itself, and `onBackPressed` is no longer called: what you close yourself needs a
handler like the one below. A full screen shrinks to 90 %, the one behind comes from 110 %, and what is fading changes over at 35 % of the way
(Android's pages, December 2026; the current page decides).

```kotlin
private val giveWay = CubicBezierEasing(0f, 0f, 0f, 1f) // quick at first: Android asks not to use the progress as it comes

@Composable
fun LeavesOnBack(onBack: () -> Unit, content: @Composable () -> Unit) {
    val scale = remember { Animatable(1f) }
    val scope = rememberCoroutineScope()
    PredictiveBackHandler { gesture ->
        try {
            gesture.collect { event -> scale.snapTo(1f - 0.1f * giveWay.transform(event.progress)) }
            onBack()
        } catch (cancelled: CancellationException) {
            scope.launch { scale.animateTo(1f, spring(dampingRatio = 1f, stiffness = 322f)) }
            throw cancelled
        }
    }
    Box(Modifier.graphicsLayer { scaleX = scale.value; scaleY = scale.value }) { content() }
}
```

- `tween` forgets the speed when it is interrupted. For whatever a finger touches take `spring`.
- Read moving values in `offset { }`, `graphicsLayer { }` or a draw block. Read in the composition, they build the whole part again for
  every picture.
- `InfiniteTransition` and `Animatable` obey "remove animations". Movement you count yourself, with `withFrameNanos`, does not.

## 5. React Native

Reanimated 4 and Gesture Handler 3, new architecture. Which version fits which React Native stands in Reanimated's
`compatibility.json`; with Expo let `npx expo install` choose.

```tsx
const SPRING = { stiffness: 322, damping: 36, mass: 1 }; // easing.mjs spring:0.35,0

export function Sheet({ height, onClosed, children }: { height: number; onClosed: () => void; children: ReactNode }) {
  const y = useSharedValue(0);
  const from = useSharedValue(0);
  const drag = usePanGesture({
    onActivate: () => { from.value = y.value; },
    onUpdate: (event) => {
      const down = from.value + event.translationY;
      y.value = down < 0 ? down / 3 : down;
    },
    onDeactivate: (event) => {
      const closes = y.value + event.velocityY * 0.1 > height / 2;
      y.value = withSpring(closes ? height : 0, { ...SPRING, velocity: event.velocityY }, (arrived) => {
        if (arrived && closes) scheduleOnRN(onClosed); // from react-native-worklets
      });
    },
  });
  const place = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <GestureDetector gesture={drag}><Animated.View style={place}>{children}</Animated.View></GestureDetector>;
}
```

A state that changes needs no worklet, a CSS transition on an `Animated.View` is enough. It does **not** know the reduced-motion setting:

```tsx
const calm = useReducedMotion(); // read once, when the app starts
<Animated.View style={{ backgroundColor: on ? '#0b5563' : '#dfe8ee', transform: [{ scale: on && !calm ? 1.04 : 1 }], transitionProperty: ['backgroundColor', 'transform'], transitionDuration: 150, transitionTimingFunction: cubicBezier(0.2, 0, 0, 1) }} />
```

- Everything that moves runs on the UI thread. `useState` in `onUpdate` is the usual reason for a sheet that lags behind the finger.
- Old code: `runOnJS(fn)(x)` is now `scheduleOnRN(fn, x)`, `runOnUI` is `scheduleOnUI`. Moti had its last release in
  January 2025 (npm, December 2026); new work does not need it.
- The makers of Reanimated give about 100 moving parts at once as the limit for a cheap Android phone.

## 6. Less motion, and what one can feel

| | Ask | What listens by itself |
| --- | --- | --- |
| SwiftUI | `@Environment(\.accessibilityReduceMotion)` | system sheets and pages, not your `withAnimation` |
| UIKit | `UIAccessibility.isReduceMotionEnabled`, `prefersCrossFadeTransitions` | the same |
| Compose | `ValueAnimator.areAnimatorsEnabled()` | all animations of Compose: they end at once |
| React Native | `useReducedMotion()` | `withTiming`, `withSpring`; not its CSS transitions |

Instead of the way: a fade of 0.1 to 0.2 s. Springs lose their bounce. What the finger holds still follows it.

A light tap in the hand belongs to moments that matter: something snaps in, is done, or was refused. Never to scrolling, never as the
only sign. iOS `.sensoryFeedback(.success, trigger:)`, Compose `LocalHapticFeedback.current.performHapticFeedback(HapticFeedbackType.Confirm)`,
Expo `Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)`. The tap comes in the picture in which the thing arrives, not before.

## 7. Judge it on the phone

Record the screen of a real phone, or of a simulator (`xcrun simctl io booted recordVideo sheet.mov`; `adb shell screenrecord
/sdcard/sheet.mp4`, then `adb pull /sdcard/sheet.mp4`), and look at the frames:

```
node motion-check.mjs sheet.mp4
```

It lays the uneven frames of a recording on an even grid, puts each movement in a row of poses and says where it hangs. A recorder leaves
out pictures itself, so record twice before you blame the code. Whether it follows the finger, only a finger can tell: ask the person to
drag slowly, throw, catch it on its way, and go back halfway.

A frame has 16 ms at 60 Hz, 11 ms at 90, 8 ms at 120. One millisecond too late, and the whole frame is missing.

## Before you go on

- [ ] You use the platform's own part, or can say why not.
- [ ] The springs have numbers, and iOS and Android come from the same line.
- [ ] Interrupted, thrown, caught, taken back: tried on a phone, or the person knows that nobody has tried it yet.
- [ ] With reduced motion nothing travels, except what the finger holds.
