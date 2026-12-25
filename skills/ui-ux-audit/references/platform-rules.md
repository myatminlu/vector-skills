# Platform rules: iPhone and iPad, Android, web

What each platform expects of a screen in 2026. Use it to design for a platform and to name the yardstick in a finding
("44 × 44 pt, Apple" is not "24 × 24 px, WCAG"). Numbers were read from the official pages in December 2026; both
companies change them every year, so open the linked page before a number decides something. For an app there is more:
`native-or-custom.md` (what the system draws and what you draw), `native-ios.md`, `native-android.md`,
`native-parts.md`.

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

- **Type sizes** (size/line, default setting): Large Title 34/41, Title 28/34, 22/28, 20/25, Headline 17/22 semibold,
  Body 17/22, Callout 16/21, Subhead 15/20, Footnote 13/18, Caption 12/16 and 11/13. No thin weights. Use the text
  styles, not fixed sizes, so that Dynamic Type works. At the largest setting captions grow 3.6 times, Body 3.1 times
  and Large Title only 1.8 times: the order of sizes flattens, and rows must be able to stack.
- **Tab bar:** moves between sections, never holds actions, stays visible except under a full cover. One-word labels,
  filled symbols. Never hide or disable a tab. Search may stand apart at the end, from iOS 27 one other tab too. Apple
  names no maximum for iPhone; with more than five the last one turns into "More".
- **Top toolbar:** title under 15 characters, at most three groups, one prominent action on the trailing side, the
  standard Back and Close symbols. Say which actions may move into the "More" menu first.
- **Sheet:** Cancel leading, Done trailing, one sheet at a time, swipe down closes it, and unsaved changes ask first.
  Long jobs get a full screen.
- **Alert:** only when something must be decided now; at most three buttons with verbs, the safe one is called Cancel.
  Choices for one action open at the button that was pressed (since iOS 26, without a Cancel button), the destructive
  one in red.
- **Liquid Glass** is the look of every new app: uploads need the iOS 26 SDK or later since April 2026, and apps built
  for iOS 27 cannot opt out. It belongs to bars and controls, not to content. Remove own backgrounds behind bars. Tint
  one primary action, not several. Section headings are written in title case, not in capitals.
- **A colour of your own needs four values:** light, dark, and a version of each for Increase Contrast.
- **Widths:** design for compact and regular width, not for device names; there is a foldable iPhone, where bars can
  move to the side. No layout that needs one exact width.
- **People:** ask for an account as late as possible, for a permission when the feature is first used, for a rating or
  purchase after someone has got something out of the app. A page of your own before the question has one button on
  iPhone ("Continue") and a way to say no on Android. A refused permission is respected and there is another way to the
  goal. The rating question is the system's own, never a drawn one. Deleting the account (not only switching it off)
  starts inside the app; Google Play also wants a web page for it.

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

- **Window classes** by width: compact under 600 dp, medium to 840, expanded to 1200, large to 1600. By height: compact
  under 480. Navigation bar when width or height is compact, otherwise a rail.
- **Material 3 Expressive sizes** (dp): navigation bar 64, app bar 64, button 40 (visually; the target is 48), FAB 56,
  text field at least 56, list rows 56/72/88 for one, two, three lines, search bar 56, 8 dp grid (4 for icons and type).
  Corner steps 0, 4, 8, 12, 16, 20, 28, 32, 48, full.
- **Type** (sp, size/line): Display 57/64, 45/52, 36/44; Headline 32/40, 28/36, 24/32; Title 22/28, 16/24, 14/20; Body
  16/24, 14/20, 12/16; Label 14/20, 12/16, 11/16.
- **Outdated parts and what replaces them:** navigation drawer → expanded rail; bottom app bar → docked toolbar;
  segmented button → connected button group; small FAB → the normal one; stacked FABs and speed dial → FAB menu.
- **API 36 is the normal case:** Google Play takes new apps and updates only for it since 31 August 2026. The next three
  points follow from that.
- **Edge to edge is enforced:** content runs behind transparent bars, no touch targets under the gesture areas.
- **Predictive back:** people see what lies behind while they swipe, so every screen and sheet needs a sensible
  "behind".
- **Orientation and size locks are ignored** on displays 600 dp and wider, except for games: every screen has a wide
  layout.
- **A snackbar** goes after 4 or 10 seconds. One that offers Undo stays until it is answered or dismissed.
- **Tall scripts** (Burmese, Thai, Lao, Tamil and others) get their full height by default from API 35.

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
