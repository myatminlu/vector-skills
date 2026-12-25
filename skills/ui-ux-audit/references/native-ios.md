# iPhone and iPad, to the point

For iOS 26 and 27, the look Apple calls Liquid Glass. Read it to draw a screen that is an iPhone screen, and to say of a
screenshot what is the system's, what is a copy, and what is years old. What the parts are called in code stands in
`native-parts.md`; whether to use them at all stands in `native-or-custom.md`.

Apple publishes rules, text sizes and colours, but hardly any sizes of bars, sheets and switches. Those were measured in
December 2026 on screens and design material of iOS 26.5 and 27. Allow 1 pt in a real screenshot and 2 pt in a scaled
one. One odd value is a hint, three in the same part are evidence, the code or the accessibility tree is the proof.

**Contents:** 1 the idea · 2 glass · 3 sizes · 4 text and colour · 5 part by part · 6 moving through the app · 7 signs
of a copy or an old look · 8 pictures to take · 9 iPad, landscape, foldable · 10 drawing it

## 1. The idea

The page is one sheet from edge to edge. What people do with it floats above it as glass: the bars, the menu, the sheet,
the one floating button. So there are two layers, and every decision follows from which one a thing is in.

- **Page:** your content, your colours, your pictures, your typeface. Solid, no glass.
- **Glass:** the system's controls. No background, no line, no gradient, no brand colour except on the one main action.

The material is drawn by the phone, not by the app. On iOS 27 it changed without a new build, and people can set it from
very clear to fully tinted. A design that is only readable at one setting is not finished.

## 2. Glass

| Question | Answer |
|---|---|
| Where? | Tab bar, buttons and groups in the top bar, toolbar, sidebar, sheet at half height, menu, popover, alert, one floating control such as a player |
| Where never? | Cards, list rows, page backgrounds, badges, and on other glass. Only the knob of a switch or slider and the chosen part of a segmented control turn to glass, while they are held |
| Regular or clear? | Regular. Clear only over photos or video, with a dark layer of 35 % under it and bold bright signs on it; never both on one screen |
| Colour? | None. The one main action is tinted with the accent. A button that deletes is not, except where people came to delete (Empty Trash) |
| Several glass parts side by side? | In one container (`GlassEffectContainer`), so that they are lit alike and flow into each other when they move |
| Shape? | Capsule, circle, or a corner that is concentric with what surrounds it: outer radius minus the distance |
| An own glass button? | `.buttonStyle(.glass)` or `.glassProminent` (UIKit `glass()`, `prominentGlass()`), its shape by `.buttonBorderShape`; not a glass effect around a finished button |
| Over an empty, one-coloured area? | An own glass part shows nothing there: use a plain fill. The bars of the system keep theirs, which is no fault |

A blur is not glass: glass bends the lines at its edge. In code a material, a blur view or a white gradient stroke is
the look of iOS 15 to 18. When Reduce Transparency is on, the system's glass turns frosty and solid by itself, and it
follows what the person has set between clear and tinted. No app can ask for that setting, so an own copy cannot follow
it. Glass is never faded in or out with its opacity: it switches off.

**Before iOS 26** the system's own parts take their old look by themselves: a flat bar over the whole width, no glass,
nothing to do. Only own glass needs a second branch: `if #available(iOS 26, *)`, and a plain fill or a material in the
other. In Expo `GlassView` draws nothing at all there, nor on Android, so its words float without a ground: ask
`isLiquidGlassAvailable()` and give the plain version a background. Draw one screen in the old look and read it too.

## 3. Sizes

Points on an iPhone of 402 × 874 (17, 17 Pro, 18 Pro), upright, default text size.

| Part | Size |
|---|---|
| Free space | 62 at the top, 34 at the bottom (Air 68; 16, 15 and 14 Pro 59; notch 47; SE 20 and 0). In landscape 0 at the top, 20 at the bottom, and at both sides what is free at the top in portrait |
| Side margin | 16; 20 from a width of 414. In landscape the bars stand 38 from the edge, the content 16 inside the free space |
| Top bar | 54 high: buttons 44, then 10. It ends at 116. In a sheet the buttons begin 16 below its edge |
| Button in the bar | circle of 44, 16 from the side; two or three signs share one capsule, 44 high and about 50 for each |
| Small title | 17 semibold in the middle, on the line of the buttons; at the start on iPad in browsers and editors, and since iOS 27.2 where an app asks for it |
| Large title | 34 bold at the left margin, in the page, below the buttons; its letters begin at 133 |
| Tab bar | capsule 62 high, 21 from the left, the right and the bottom; the current tab lies on a capsule of 54, 4 inside |
| Tab | filled sign in a box of 28, drawn 21 to 24 large, its middle over the middle of the word; word 10 medium, the only place where the system goes below 11, and it does not grow |
| Number on a tab | 20 high and at least as wide, digits 13 regular; it begins 7 after the middle of the sign, its own middle lies 5 to 6 above it |
| Tab that stands apart | circle of 62, 8 beside the bar |
| Strip above the tab bar | capsule as wide as the bar, about 50 high, 8 above it |
| End of the page | 83 free, so that the last row can be scrolled out from under the bar |
| List, plain | rows of 52 and more, line of 0.5 from where the text begins |
| List, grouped | the same rows, group radius 26, 16 from the side, line 16 short of both ends, none after the last row |
| Main button at the bottom | capsule, 50 high, 24 from the sides |
| Other buttons | capsules: 28 small, 34 regular, with 44 for the finger. All grow with the text |
| Bar at the bottom | capsules of 48, 8 apart, about 22 from the sides and 27 from the bottom |
| Switch | 63 × 28, oval knob 37 × 24 |
| Segmented control | 32 high (50 in the large size), white capsule of 28, words 14 medium that do not grow |
| Slider | line of 6, white oval knob 37 × 24, glass only while it is held |
| Stepper | 94 × 32: minus and plus are its two halves, with 44 for the finger. Measured in Apple's picture, which still shows the look before iOS 26: check it on a phone |
| Search field | capsule, 44 high |
| Sheet, half | 8 from the sides and the bottom, radius 38 above, concentric with the phone below, bar 57 × 4 when it has two heights. Nearly solid: about 90 % of #F2F2F7 with white rows on it, and a bright line at its edge |
| Sheet, full | solid, touches both sides, begins at 67, radius 38 above only |
| Alert | 320 wide, radius 34, title 17 semibold and text 15, both from the left and 30 inside, two capsules of 48 side by side if both words fit on one line |
| Menu | 250 wide and more, radius 32 to 33, rows 42 to 45; a line only between groups, 24 short of both sides |
| To touch | 44 × 44, whatever it looks like; about 12 between buttons with a shape, 24 between bare signs |

Sizes to test: 402 × 874, 440 × 956, and 375 × 667, which iOS 27 still runs on. Screenshots for the store have their own
sizes; read them on the day.

## 4. Text and colour

San Francisco comes with the system: ask for a text style, never for a size, and it grows with the person's setting.

| Style | Size/line | | Style | Size/line |
|---|---|---|---|---|
| Large Title | 34/41 | | Body | 17/22 |
| Title 1 | 28/34 | | Callout | 16/21 |
| Title 2 | 22/28 | | Subheadline | 15/20 |
| Title 3 | 20/25 | | Footnote | 13/18 |
| Headline | 17/22 semibold | | Caption 1, Caption 2 | 12/16, 11/13 |

Body runs from 14 to 53 over the twelve settings. 11 is the smallest. Latin letters are spaced by the system (17: −0.43,
34: +0.40); other scripts take no spacing, and stacked ones such as Burmese need more line height than this table. With
a language of tall letters among those of the phone, Thai or Hindi for example, the system makes every line higher, the
English ones too. So no text, button or alert has a fixed height, and the sizes above hold for a phone in English.

- **Text:** black; grey is that black at 60 %; a hint at 30 %. On white, the 60 % reaches only 3.4 : 1: fine for a
  second line nobody needs, too weak for a price, a date or an error.
- **Grounds:** white, and #F2F2F7 with white groups for forms and settings. Dark: black with #1C1C1E, a sheet #1C1C1E
  with #2C2C2E.
- **System colours changed in iOS 26:** blue #0088FF (dark #0091FF), red #FF383C, green #34C759, orange #FF8D28. #007AFF
  and #FF3B30 typed into the code are the old ones. As text on white nearly all of them fail 4.5 : 1 (blue 3.5, green
  2.2), so they are for signs, fills and large words. An own accent needs four values: light, dark, and both once more
  for Increase Contrast.
- **Dark mode is part of the product.** People blame the app for a white page between dark system parts. It follows the
  setting of the phone; the app has no switch of its own for it.

SF Symbols go into buttons and lists, in one weight, filled only for the current tab. Not into app icons or logos.

## 5. Part by part

**Top bar.** Where am I, and what can I do here. It carries the name of the page, never the logo. Signs that belong
together share one capsule; words, Done, Close and the main action stand alone. Back and Close are signs without a
circle around them, Edit and Select stay words. One main action at the end, tinted, often a check mark. If it gets
tight, decide yourself what goes into the overflow menu, or the system will take your main action. Where the system adds
that menu (always possible on iPhone Duo) the three dots belong to it, and extra commands go into it; on other iPhones
an own "More" is fine.

**Tab bar.** Two to five places, always with a word. (Five is advice, not Apple's limit: with more, the last one turns
into "More" and hides the rest.) It is there on every page except under a full cover and while people select or edit,
and it never holds an action of one page. It may shrink while people read (only if you ask for it). Search can stand
apart at the end; from iOS 27 one other tab can (New, Scan). A red number means something waits there for this person.

**Strip above the tab bar.** For something that lasts through the whole app: what is playing, a running call, a timer.
Never the button of one page. When the bar shrinks, the strip moves into its line and must say the same with less.

**Search** has three good places: a tab of its own when people come to search, the bar at the bottom when there is one
with room (the field then rises above the keyboard), the top or directly above its list when the bottom must stay free.
Beside more than two other buttons at the bottom it may start as a round button that opens into the field.

**Sheet.** A task beside the page. Half height when people still need to see the page, full height when they do not. No
background of its own, or it stops being glass. Close at the start, main action at the end. With steps: Cancel first,
later Back, and Done stays grey until the last step. On a sheet of one page Done can be pressed and says at the field
what is missing. It never stands alone. Pulling the sheet down must not throw away what was typed: ask, and only then.

**Alert.** For what must be decided now. Question as the title, consequence as the text, the answers as verbs. "Delete"
in red, "Cancel" beside it. Not for "Saved", not when the app starts, and not before something that can be undone.

**Choices for one action** open out of the button that was pressed, not from the bottom edge, and have no Cancel: a tap
beside them cancels. The rest of the page stays usable meanwhile, so what must be decided is an alert.

**Menu.** Opens out of its button and covers it. In one group every line has a sign or none; what deletes comes last, in
red, behind a line. The first commands of a long press are the ones of the swipe on that row.

**List.** Titles of groups as written, not in capitals. An arrow only where a new page opens. A switch only in a row.
The whole row can be pressed. A value that has no room beside its name goes under it; the system's rows do that by
themselves.

**Buttons.** Capsules. The main one differs by its fill, not by its size. Where two stand side by side they are equally
large.

**Slider.** For a value that is felt, not known: volume, brightness, size. The number, if it matters, stands beside it.
It moves only by its knob, a tap on the line does nothing; so give people who cannot drag another way.

**Stepper.** For a small number that goes up and down by a few. It does not show the number: that stands in front of it.
Where people may want to go far, there is a field to type in as well.

**Text fields.** Name to the left in the row or above the group, example as a hint, keyboard and autofill chosen for
what is typed. A mistake is said in words under the field.

**Messages that vanish** are no part of the system. Show the change where it happened, and offer Undo there.

**First start.** The launch screen is the empty first page, without text, and without a logo unless it stands on that
page anyway. It has to be there: an upload built with the iOS 27 SDK and no launch screen in its Info.plist is refused.
Titles of welcome pages stand at the left and are bold. Ask for a permission when the thing that needs it is pressed. If
it needs explaining, one page before the question with one button, "Continue": no Cancel, not "Allow".

## 6. Moving through the app

These are the places where a design that looks right breaks the flow.

| People expect | So |
|---|---|
| Swiping from the left goes back, from anywhere on the page | the swipe actions of a system list win over it by themselves. A carousel, a map or cards of your own have to be told who goes first, or a drag throws people out of the page |
| What a swipe does, a button does too | deleting, closing and refreshing are also possible without knowing the gesture |
| Each tab remembers where they were | leaving a tab and coming back shows the same page, scrolled the same, with the same text typed |
| Pressing the current tab goes to its start | first to the top of the list, then to the first page |
| Back leads to the page they came from | not to Home, and not into a form they have sent |
| The main button is above the keyboard | also on the smallest phone and with large text |
| A sheet closes by pulling | with a question if something was typed |
| Search is in the same place on every page | choose one form: a tab, a field on top, a field at the bottom |

## 7. Signs of a copy or an old look

One odd value is a hint, three on one screen mean that it was never moved to iOS 26, or was drawn by hand. The table is
for iPhones with iOS 26 and later. On iOS 18 and older this is simply what the system draws: top bar 44, tab bar 49 and
the free space, rows of 44, groups with corners of 10, switch 51 × 31, slider with a round knob, alert 270 wide with
corners of 14.

| You see | It means |
|---|---|
| Tab bar across the full width, with a line on top, 49 or 50 high plus the free space | drawn, or the look of iOS 18 |
| Top bar in one colour or with a line under it | a background of its own; it also stops the title from shrinking |
| "‹ Back" or "Close" as words, a circle around a sign inside the glass circle | drawn, or old names of signs |
| All signs of the bar in the brand colour | brought along from iOS 18 |
| Logo in every bar | brand in the wrong layer |
| Choices at the bottom edge with a separate Cancel block | the old action sheet |
| Alert 270 wide, corners 14, centred text, lines between the answers | the old alert, or drawn |
| Switch 51 × 31 with a round knob | the old switch; Flutter's copy still draws it |
| Group corners of 10, rows of 44, titles in capitals | the old list |
| Half sheet that touches the edges or is one flat colour | own drawing or own background |
| Cards or rows of glass, an own glass panel with nothing behind it | glass as decoration |
| The page behind a sheet shrinks and gets round corners | the look of iOS 17 and 18, or a copy of it |
| A switch or picker that gives no small knock under the finger | probably drawn: the system's give it by themselves, unless the person has turned that off |
| #007AFF | the old blue, typed in |
| Nothing changes with Reduce Transparency, or text stays small at the largest size | not the system's glass, not the system's text |

In the accessibility tree a bar of the system is a tab bar, a sheet is a sheet and a switch is a switch. If the tree
only shows buttons where a tab bar can be seen, it is drawn.

## 8. Pictures to take before judging

1. The same page on iOS 26 and 27; on 27 with the glass setting at both ends.
2. Straight after opening, then scrolled so that text, a dark photo and a white area lie under the bars.
3. Light and dark; dark with Increase Contrast, with Reduce Transparency, and with both.
4. Largest text size, Bold Text, Show Borders. Hold a tab: the system shows it large.
5. A sheet, a menu and a choice while they open, and swiping back from the middle of a page: as a recording.
6. The smallest and the largest phone, landscape, and on iPad a window at a third of the width.

Not every oddity is the app's. Look into Apple's release notes for the version before a strange blur or edge is
reported: iOS 27.0 to 27.2 drew the soft edge above some bottom bars fully transparent, and 27.3 mended it. Since iOS 27
the system also adds "Ask Siri" to menus by itself.

## 9. iPad, landscape, foldable

- **Layouts follow the size class**, never the name of the device: windows have any size, an iPhone app can be resized
  on iPad and on a Mac, and an opened iPhone Duo is as "regular" as an iPad. Making a window small and large again must
  not lose the open record or half a form.
- **iPad:** the tab bar stands at the top and can turn into a sidebar. Sheets become cards in the middle. Pictures run
  on under the sidebar. Every command is in the menu bar, grey when it does not apply. Things react to the pointer.
- **Landscape:** the tab bar is lower, with the sign beside the word; content keeps clear of the camera, and only on the
  side where it is.
- **iPhone Duo (iOS 27.1):** on the outer display, and open in landscape, the bars of the system stand upright at the
  side: closed at the side of the camera, open at the right edge, also in languages that run from right to left. Open in
  portrait, and in the first columns of a split view, they lie as usual. Bars that were drawn stay at the bottom. Give
  every item a sign and a word: an item with only a word stays behind in a second bar, one with a view of its own too
  unless it says that it may turn. Upright tabs show the sign alone, so each must be clear without its word. Nothing to
  read or press in the fold. What it shows also tells how old a build is: a small window in the middle comes from the
  iOS 26 SDK or older, a page that leaves the right edge free from 27.0, the whole display from 27.1. From April 2027
  the store asks for its pictures from apps built for iOS 27.1.

## 10. Drawing it

`prototype.mjs new … --platform ios` draws the parts above with these sizes: write the classes, not the looks.

| For | Write |
|---|---|
| Large title that shrinks | `<header class="top large">` with `h1`; buttons first |
| Signs that share a capsule | `<div class="group">` around the `.icon-button`s; the main one outside, with `.main`; what stands at the end, if it is more than one thing, in `<div class="end">` |
| Tab that stands apart | class `alone` on the link in `.tabs` |
| Grouped list, form | `.list.grouped`, with `.field` in the rows; second line of a row `<small>`; title `.list-title`, explanation `.list-note` |
| Strip above the tab bar | `.strip`, between `main` and `.tabs` |
| Slider | `<input type="range">` |
| Stepper | `.stepper`, the number in an `<output>` |
| Sheet, full sheet, alert, menu, choices | `dialog`, and `.full`, `.alert`, `.menu`, `.actions` |
| Apple Pay | `.button.wallet` with the words, no logo: it stands for Apple's own button |
| A page that the phone or somebody else draws | `dialog` with `data-only-model` |
| An own part | `data-own="name"`: the check leaves it alone, `parts` lists what it owes |

`check` names what is not the way of the system ("glass in the content", "7 tabs", "Done stands alone"), and the grey
text that is too weak. Draw what fails most often as states: scrolled, dark, long text.

The browser shows glass as a blur with the right brightness; the bending at the edge and the change of light and dark
over a picture exist only on the phone. For pictures that show the real material use Apple's design kit in Figma or
Sketch, or the simulator. The system's typeface may be used for mock-ups of Apple apps only; Inter is the free one that
comes closest, and `fonts.mjs` loads it.

**Read more:** developer.apple.com/design/human-interface-guidelines (Materials, Toolbars, Tab bars, Sheets, Layout),
and "Adopting Liquid Glass" in Apple's documentation. Apple changes these pages several times a year.
