# Motion specification: <feature>

Version <1> · <date> · for <web, iOS, Android> · film or prototype: <file or link> · questions to <role>

**What it is for.** <One sentence: what does the movement tell people, and what would be missing without it?>

## Curves and lengths

Written with `node easing.mjs <curve> --distance <px>`; copy the lines for your platforms. The names are the ones used below.

| Name | Curve | Length | Web | iOS | Android |
| --- | --- | --- | --- | --- | --- |
| come | spring, no bounce | 0.35 s as felt, at rest after 0.52 s | `spring.js`, length 0.35 | `.spring(duration: 0.35, bounce: 0)` | `spring(dampingRatio = 1f, stiffness = 322.3f)` |
| leave | spring, no bounce | 0.28 s as felt, at rest after 0.41 s | `spring.js`, length 0.28 | `.spring(duration: 0.28, bounce: 0)` | `spring(dampingRatio = 1f, stiffness = 503.6f)` |
| fade | cubic 0.2, 0, 0, 1 | 0.15 s | `cubic-bezier(0.2, 0, 0, 1)` | `.timingCurve(0.2, 0, 0, 1, duration: 0.15)` | `tween(150, easing = CubicBezierEasing(0.2f, 0f, 0f, 1f))` |

## 1. The sheet with all times opens   <!-- a filled example, delete it -->

**Trigger.** Tap on "All times today".
**Answers after** at most 100 ms, also when the times are not loaded yet: the sheet comes with three grey rows.

| Element | Property | From | To | Starts at | Curve | Note |
| --- | --- | --- | --- | --- | --- | --- |
| Sheet | vertical distance from its open place | its own height | 0 | 0 ms | come | the only thing that has a time of its own |
| Shade | opacity | 0 | 0.45 | with the sheet | none | worked out from the sheet: 0.45 × (1 − distance ÷ height) |

**Leaving.** A tap beside it, a tap on the grip, Escape, or the back button of the phone. The same way back, `leave`, from wherever it is. The page behind it can be used from the first frame.
**Under the finger.** Follows 1:1. Above its open place it follows at a third. Let go: rests = position + speed × 0.1 s; it closes when that lies beyond half of its height. Thrown upwards faster than 800 points a second: bounce 0.15, otherwise 0.
**Interrupted.** Can be caught at any moment and goes on with the speed it has.
**Reduced motion.** No movement. The sheet is there at once, opacity 0 to 1, `fade`.
**Sound, vibration.** None.
**Right-to-left languages.** Nothing changes; a movement from the side would come from the other side.
**Long content.** At most 90 % of the height of the screen, then the list scrolls inside; the grip stays.

## 2. <Name of the moment>

**Trigger.** <what the person or the system does>
**Answers after** <at most 100 ms; what is shown when the data is not there yet>

| Element | Property | From | To | Starts at | Curve | Note |
| --- | --- | --- | --- | --- | --- | --- |
| | | | | | | |

**Leaving.** <how it goes away, usually faster than it came>
**Under the finger.** <what follows, what decides at the end; or: no gesture>
**Interrupted.** <what happens when the person acts again before it is over>
**Reduced motion.** <what people see instead>
**Sound, vibration.** <name, moment, file; or none>
**Right-to-left languages.** <what is mirrored>
**Long content.** <what happens with the longest text and the largest letters>

## Accepted when

- [ ] It answers within 100 ms on the slowest phone we support, and keeps the frame rate of the screen there.
- [ ] Every movement can be interrupted, and nothing jumps when it is.
- [ ] With reduced motion switched on everything is there and nothing travels.
- [ ] Nothing waits for an animation: buttons work from the first frame.
- [ ] Nothing moves by itself for more than 5 seconds without a way to stop it, and nothing flashes more than three times a second.
- [ ] Web: `node motion-check.mjs <page> --do "<trigger>" --interrupt 120` reports nothing that must be fixed.
