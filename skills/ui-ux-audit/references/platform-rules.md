# Platform rules: iPhone and iPad, Android, web

What each platform expects of a screen in 2026. Use it to design for a platform and to name the yardstick in a finding
("44 × 44 pt, Apple" is not "24 × 24 px, WCAG"). Numbers were read from the official pages in December 2026; both
companies change them every year, so open the linked page before a number decides something. For an app the longer texts
come first: `native-or-custom.md` (what the system draws and what you draw), `native-ios.md`, `native-android.md`,
`native-parts.md`. Then only section 6 is needed from here.

Contents: 1 Side by side · 2 iPhone and iPad · 3 Android · 4 Web · 5 One product on several platforms · 6 States every
screen needs

## 1. Side by side

| | iPhone, iPad | Android | Web |
|---|---|---|---|
| Unit | pt | dp, text in sp | CSS px |
| Control you can hit | 44 × 44 (28 × 28 at the very least) | 48 × 48, 8 or more apart | 24 × 24 or enough space (WCAG 2.2 AA); 44 to 48 for touch |
| Reading text | Body 17/22 | Body Large 16/24 | 16 px or more, line height about 1.5 |
| Smallest text | 11 | 11 to 12 | 12 as a working rule |
| Text the person enlarges | Dynamic Type, Body up to 53 | up to 200 %, big text grows less | browser zoom 200 %, page works at 320 px width |
| Side margin on a phone | the system's (`systemMinimumLayoutMargins`) | 16 | 16 to 20 |
| Main navigation on a phone | tab bar | navigation bar, 3 to 5 places | visible links, or a bar at the bottom |
| … on a wide window | tab bar on top or sidebar | navigation rail | top bar or sidebar |
| Going back | swipe from anywhere on the page, Back at the top left | system gesture with preview | browser Back and the address |
| Short choice over the page | sheet, half or full height | bottom sheet, 640 wide at most | dialog; on phones a sheet |

## 2. iPhone and iPad

Bars, sheets, lists, glass, type sizes and the signs of an old look stand in `native-ios.md`; what the stores demand of
certain pages in `native-or-custom.md` 3. Here is only what those leave out.

- **Large text flattens the order of sizes.** At the largest setting captions grow 3.6 times, Body 3.1 times and Large
  Title only 1.8 times. So rows must be able to stack: the value goes under the name, and neither is cut.
- **Top bar:** a title under 15 characters, at most three groups of buttons.
- **Alert:** at most three buttons. The one that changes nothing is always called "Cancel", so the word can mean nothing
  else there: not "Cancel booking?" but "Give Up Your Seats?" with "Give Up Seats" and "Cancel".
- **Never hide or disable a tab.** A page that is empty or needs an account says so itself.

Pages: [typography](https://developer.apple.com/design/human-interface-guidelines/typography) ·
[accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) ·
[tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) ·
[toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars) ·
[sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) ·
[layout](https://developer.apple.com/design/human-interface-guidelines/layout) ·
[materials](https://developer.apple.com/design/human-interface-guidelines/materials) ·
[accounts](https://developer.apple.com/design/human-interface-guidelines/managing-accounts)

Apple's pages are built by a script, so a plain download holds no text. The text lies beside them as JSON:
`https://developer.apple.com/tutorials/data/design/human-interface-guidelines/tab-bars.json`, and in the same way
`…/tutorials/data/documentation/<framework>/<page>.json`. Apple does not document this address; it worked in 2026.

## 3. Android

Sizes, colours, type, parts and what each version forces stand in `native-android.md`. Here is only what it leaves out.

- **Window classes** by width: compact under 600 dp, medium to 840, expanded to 1200, large to 1600. By height: compact
  under 480. Navigation bar when width or height is compact, otherwise a rail.
- **Outdated parts and what replaces them:** navigation drawer → expanded rail; bottom app bar → docked toolbar;
  segmented button → connected button group; small FAB → the normal one; stacked FABs and speed dial → FAB menu.
- **Corner steps:** 0, 4, 8, 12, 16, 20, 28, 32, 48, full. Distances in steps of 8, for icons and type of 4.
- **A snackbar** goes after 4 or 10 seconds. One that offers Undo stays until it is answered or dismissed.
- **Tall scripts** (Burmese, Thai, Lao, Tamil and others) get their full height by default in apps with target 35; with
  target 36 an app cannot switch that off.

Pages: [window size classes](https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes)
· [accessibility](https://developer.android.com/design/ui/mobile/guides/foundations/accessibility) ·
[behaviour changes 15](https://developer.android.com/about/versions/15/behavior-changes-15) and
[16](https://developer.android.com/about/versions/16/behavior-changes-16) ·
[predictive back](https://developer.android.com/design/ui/mobile/guides/patterns/predictive-back) ·
[Material components](https://github.com/material-components/material-components-android/tree/master/docs/components)

## 4. Web

- **Widths to look at:** 320 (zoomed text), 360 or 390, 768, 1280, and 1920 for the maximum width of text. Let the
  content decide where the layout changes, not device names.
- **Inputs at 16 px or more:** Safari on the iPhone zooms into the page when a smaller field gets the focus. Never block
  zoom to stop that. Set the font of `input`, `textarea`, `select` and `button` yourself, the browser's own is 13.33 px.
  `type="text" inputmode="numeric"` for codes and card numbers, not `type="number"`. `autocomplete` on every field about
  the person.
- **What browsers can do** (state December 2026). Safe everywhere: `:has()`, container queries, `oklch()`,
  `light-dark()`, `text-wrap: balance` (headings only), `<dialog>`, subgrid, `inert`, `:user-invalid`, `dvh`. With a
  fallback: popover, anchor positioning, view transitions, `field-sizing`, `scrollbar-gutter`, scroll-driven animation.
  Only as an extra: `text-wrap: pretty`, a styled `<select>`. Look a feature up at
  [webstatus.dev](https://webstatus.dev/).
- **Hover is an extra.** Whatever appears on hover also appears on focus and has a way on touch; it can be closed with
  Esc and the pointer can move on to it.
- **Sticky bars** need `scroll-padding`, or the focused link hides below them when someone tabs backwards.
- **Speed that people feel** ([Core Web Vitals](https://web.dev/articles/vitals), three quarters of real visits):
  largest content within 2.5 s, reaction to a tap within 200 ms, layout shift 0.1 at most. A lab run is one visit on one
  machine: it can show a cause, not prove the figure.
- **Text in lines of 65 to 75 characters.** Dark theme: set placeholder and input colours yourself, the browser's
  defaults fail on dark.

## 5. One product on several platforms

Same everywhere: what things are called, the order of a task, the content, the brand's colours, pictures and tone.
Different on purpose: navigation, back, sheets and dialogs, pickers, switches, sharing, the system's own sign-in,
permission prompts, text sizes. Someone who switches phones should recognise the product, and nobody should have to
learn an iPhone gesture on Android. Draw the shared screen once, then list the differences for each platform in a small
table.

## 6. States every screen needs

| State | What people must see |
|---|---|
| Loading | Under a second nothing. Up to ten seconds a skeleton with the shape of the result, or a spinner at the place that waits. Longer: progress and a way to leave. |
| Empty, first time | What will be here, why it is worth it, one action |
| Empty, after filter or search | What was looked for, a way to widen it, clear filters |
| Error | What happened, what is kept, retry; the text can be copied |
| Offline | What still works, what is stored here and not sent yet, that it goes out by itself later |
| Not known yet | Sent or paid, and the answer never came: "We are checking whether your payment went through. Please do not pay again." Then the result, found out by the product |
| No right, not signed in, plan too small | What this is, who can give access, one next step |
| Partly there | What is missing and why, not a silent gap |
| Busy after an action | The button shows it and cannot be pressed twice; the rest stays usable |
| Done | The new state in place, undo where possible |
| Too much, too long | 200 items, the longest name, the largest text, the longest language |
| Keyboard open | The field and its button stay visible |
| Interrupted | Call, rotation, app switch, expired session: the input is still there |
