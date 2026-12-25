# Android, to the point

For Android 16 and 17 with Material 3 in its expressive form. Read it to draw a screen that is an Android screen, and to
say of a screenshot what is current, what is years old, and what was carried over from iPhone. What the parts are called
in code stands in `native-parts.md`; whether to use them at all stands in `native-or-custom.md`.

The sizes are those of Compose Material 3 1.5.0 (November 2026), read in its source, in dp at the default setting.
Phones of other makers change the typeface, the system bars and the icons on the home screen, not the parts inside an
app.

**Contents:** 1 the idea · 2 colour · 3 sizes · 4 text · 5 part by part · 6 movement · 7 moving through the app · 8
signs of an old or a copied look · 9 what to try by hand · 10 what each version forces · 11 drawing it

## 1. The idea

Android has no glass. What lies above is told apart by its **surface colour**, not by blur, line or shadow. What matters
is told by **size, shape and colour**: the one main button is large, round and filled; what is chosen changes its shape
as well as its colour; what moves does it with a spring. A screen in which everything has the same size and corner is
Material on paper and nothing in the hand.

And Android belongs to its owner: they may choose the colours, the size of text and icons, gestures or three buttons,
one window or three. A design that only works with one of these is not finished.

## 2. Colour

Colours are roles, made out of one seed colour, and always used in pairs: what stands on `primary` is `onPrimary`.

| Role | For |
|---|---|
| `surface` | the page |
| `surfaceContainerLow`, `surfaceContainer`, `…High`, `…Highest` | sheet; navigation bar and scrolled top bar; dialog and search; filled card and text field |
| `primary` / `onPrimary` | the main button, a switch that is on, the current text field |
| `primaryContainer` | the floating button |
| `secondaryContainer` | what is chosen: the pill in the navigation bar, a chip, the second button |
| `onSurface`, `onSurfaceVariant` | text; second line, signs |
| `outline`, `outlineVariant` | edge of a field; edge of chips, outlined buttons and cards, lines |
| `error`, `errorContainer` | what went wrong, what deletes |
| `inverseSurface` | the message that goes by itself |

- **From where?** Colours of the wallpaper (from Android 12) where personal feeling counts, the brand's seed where the
  brand counts. Decide it once; a brand colour that must not shift stays outside of the wallpaper colours.
- **Grey neutrals.** The greys come out of the seed as well, so a red, pink or orange brand tints page, bars, fields and
  second buttons: the whole app turns pink. Where nobody meant that, or a client wants little of the brand, the greys
  stay grey and the brand stands only at `primary` and its container. How to build it stands below the table of greys.
- **Contrast:** the roles are readable in pairs, and people can ask for more (Android 14). But `outlineVariant` reaches
  only 1.6 : 1 on the page and the pill of the navigation bar 1.1 : 1 on the bar. Neither may be the only sign: the
  filled picture of the current tab and the words in a chip have to say it as well.
- **Dark** is a set of its own, not the light one turned round: lighter accents, and the higher a surface the lighter it
  is. In Compose an expressive theme without its own colour scheme stays light in dark mode. An app without a dark set
  can be turned dark by the system (Android 16 QPR2 and later), and the brand colours come out wrong.

| Grey role | Light | Dark | | Grey role | Light | Dark |
|---|---|---|---|---|---|---|
| `surface`, `background` | #F9F9F9 | #131313 | | `onSurface`, `onBackground` | #1B1B1B | #E2E2E2 |
| `surfaceContainerLowest` | #FFFFFF | #0E0E0E | | `onSurfaceVariant` | #474747 | #C6C6C6 |
| `surfaceContainerLow` | #F3F3F3 | #1B1B1B | | `outline` | #777777 | #919191 |
| `surfaceContainer` | #EEEEEE | #1F1F1F | | `outlineVariant` | #C6C6C6 | #474747 |
| `surfaceContainerHigh` | #E8E8E8 | #2A2A2A | | `secondary` | #5E5E5E | #C6C6C6 |
| `surfaceContainerHighest` | #E2E2E2 | #353535 | | `secondaryContainer` | #E2E2E2 | #474747 |
| `inverseSurface` | #303030 | #E2E2E2 | | `onSecondaryContainer` | #474747 | #E2E2E2 |
| `inverseOnSurface` | #F1F1F1 | #303030 | | | | |

These are what Google's colour library makes of greys without any colour. A grey seed does not do it: the usual scheme
turns it turquoise. In Compose write them into `lightColorScheme()` and `darkColorScheme()` one by one, because a role
that is left out is Google's violet grey, and do not take the wallpaper's scheme. In Expo they go into `colorOverrides`
of every `Host` from `@expo/ui/jetpack-compose`, which otherwise takes the wallpaper's colours, and into
`backgroundColor`, `indicatorColor`, `iconColor` and `labelStyle` of `NativeTabs`. Views of React Native take them from
your own tokens.

## 3. Sizes

| Part | Size | Corner | Colour |
|---|---|---|---|
| Status bar | 24 and more (the camera decides), clock 14 | | see-through |
| Gesture bar | 24, handle 108 × 4 | | see-through |
| Top bar | 64: title 22/28 at 16, after a Back arrow at 56; signs 24 in boxes of 48, 4 from the edge | 0 | page; scrolled: container |
| Top bar with a large title | 112, title 28/36; or 120, title 36/44; taller with a second line | 0 | shrinks to 64 |
| Navigation bar | 64 and the gesture bar: pill 56 × 32, sign 24, word 12 medium | pill full | container, no shadow |
| Rail, from a width of 600 | 96 wide, same pills; opened 220 to 360 | | page |
| Button | 40 high to look at, 48 to touch; sides 16 | full, pressed 8 | filled, tonal, outlined, text |
| Main button of a page | 56 high, sides 24, words 16 medium | full | filled |
| Floating button | 56, 80 or 96 | 16, 20, 28 | primary container, shadow |
| Card | free; inside 16 | 12 | highest container, or low with a shadow, or an edge |
| Row of a list | 56, 72, 88 for one, two, three lines; sides 16 | 0 | no lines |
| Group of rows | the same rows, 2 apart | 4, outer ends 16 | each row its own ground |
| Text field | 56, its name inside on top, help 4 below | 4 above, or 4 with a line | highest container |
| Search | 56 | full | high container |
| Buttons in one row (one of several) | 40, 2 apart, words 14 medium | 8 inside, ends and chosen full | tonal, chosen filled |
| Chip | 32 | 8 | line; chosen: secondary container |
| Switch | 52 × 32, knob 16 off, 24 on, 28 pressed | full | |
| Slider | line of 16, upright handle 4 × 44 (2 wide while held) with a gap of 6 on both sides, dot of 4 at the end | full | primary, the rest secondary container |
| Minus, number, plus | no part of the system: two tonal buttons of 40, 48 to touch, and the number between them | full | secondary container |
| Checkbox, radio | 18 (Compose draws 20), 20 | 2, full | |
| Sheet from below | as high as its content, at most 640 wide; handle 32 × 4 with 22 above and below | 28 above | low container |
| Dialog | 280 to 560 wide, inside 24, title 24/32 | 28 | high container |
| Menu | 112 to 280 wide, rows 48 | 4 | container, shadow |
| Message that goes by itself | 48, 12 from the edge | 4 | inverse surface |
| Number on a tab | 16, point 6 | full | error |

To touch: 48 × 48 dp, 8 apart. Margins of the page: 16, from 600 wide 24. Sizes to test: 412 × 915, 360 × 640, and a
window of 840 and more.

## 4. Text

| Style | Size/line | | Style | Size/line |
|---|---|---|---|---|
| Display L, M, S | 57/64, 45/52, 36/44 | | Body L, M, S | 16/24, 14/20, 12/16 |
| Headline L, M, S | 32/40, 28/36, 24/32 | | Label L, M, S | 14/20, 12/16, 11/16, all medium |
| Title L, M, S | 22/28, 16/24 medium, 14/20 medium | | | |

Every style has an emphasised twin, one step bolder, for the thing that matters on the page. Sizes are `sp` and grow to
200 %; line heights must be `sp` too, or lines run into each other. Roboto is the typeface of plain Android; other
makers bring their own, so do not count letters. Apple's San Francisco may not be used here, not even in a mock-up.

Tall scripts, Burmese among them, have their letters and lines at full height by default in apps with target 35, and
with target 36 nobody can switch that off (`elegantTextHeight`). Rows of a fixed height cut them, which is a reason not
to have any. Google's own faces have no Burmese: the system falls back to Noto Sans Myanmar in regular, medium and bold,
so a brand face needs a named partner for it, and a look at both together.

## 5. Part by part

**Top bar.** Title at the left. Back only on pages one has gone into. Two or three signs, the rest behind three dots at
the end. It lifts itself off by its colour when the page is scrolled under it.

**Navigation bar.** Three to five places, always with a word. For two, take tabs on top of the page. Not for an action,
and not inside a task such as writing a message. From a width of 600 it becomes a rail; a bar across a tablet is a phone
that was stretched.

**Floating button.** The one thing people come to this page to do, most often to make something. One on a page, at the
lower end corner, and the last row can be scrolled out from under it. Several things to make open out of it. Many pages
need none.

**Buttons.** One filled, one tonal, the rest as text. In a dialog text buttons stand at the end, the safe one first.
Words with a capital letter only at the start.

**Sheet from below.** For choices and small tasks next to the page. Back closes it, and so does pulling. It has a
handle, no title bar: a heading begins where the text begins, and a Close, if there is one, stands at the end of its
line. A long form is a page of its own.

**Dialog.** For a decision that cannot wait. Title as a question, one or two answers as verbs, no sign of a cross.

**Message that goes by itself (snackbar).** What happened, and one action: "Deleted. Undo". It stands above the
navigation bar and the floating button. Nothing that must be read may stand in it alone.

**List.** No lines between rows and no arrows at their ends. Rows that belong together stand 2 apart on their own
ground. Swiping a row acts on it only if the same thing can be reached another way.

**Slider.** For a value that is felt, not known: volume, brightness, size. The number, if it matters, stands beside it.

**What plays or runs through the whole app** (a song, a call, a timer) has no part of its own in Material: draw one flat
surface across the width, directly above the navigation bar, and the message and the floating button stand above it.

**Text fields.** The name stays visible while something is typed. A mistake stands below in words and with a sign, not
only in red. Say what the field takes (`KeyboardType`, content type), so that the right keyboard and saved data come.

**Waiting.** Under five seconds the moving shape, longer a line or circle that shows how far it is wherever that can be
known, a page that is known in grey blocks.

## 6. Movement

Springs instead of fixed times: things that move may swing over a little, colours and transparency never do. In CSS:

| For | Time and curve |
|---|---|
| Small parts: switch, chip, pressed button | 320 ms `linear(0, 0.127, 0.39, 0.662, 0.877, 1.013, 1.079, 1.095, 1.081, 1.055, 1.03, 1.01, 0.998, 0.992, 0.991, 0.993, 1)` |
| Sheets, cards, the rail | 370 ms `linear(0, 0.08, 0.249, 0.439, 0.611, 0.75, 0.853, 0.924, 0.969, 0.996, 1.009, 1.014, 1.015, 1.013, 1.01, 1.007, 1)` |
| Whole pages | the second curve, 510 ms |
| Colour, transparency | 120 to 260 ms, without swinging |

With the system's "Remove animations" every movement jumps to its end. So no step, hint or message may exist only as a
movement.

## 7. Moving through the app

| People expect | So |
|---|---|
| Back, by swiping from either edge or by the button | the order is keyboard, menu, sheet, page, tab, home. With target 36 old code for Back no longer runs, unless the manifest asks for it for the time being: an own sheet then stays open and the page goes |
| To see what lies behind while they swipe back | use the navigation of the library; Expo switches the preview off by default (`predictiveBackGestureEnabled`) |
| Nothing is lost | when they turn, fold or split the phone, answer a call, or come back a day later |
| Edge to edge | the page runs under both system bars, and nothing to press or read lies under them; with three buttons too. Clock and battery stay readable on your header: their colour follows the system's theme, not your picture |
| The keyboard moves the page | the field and the main button stay above it (`adjustResize`, and the keyboard's space as padding) |
| The outer 30 dp on both sides are the gesture's, for some people 40 | no slider, map or carousel begins there |
| Sharing, picking a photo, signing in | with the system's own pages: no permission needed, everything they have is there. On a new phone they are still signed in (Restore Credentials) |
| A question for a permission | when they press the thing that needs it. After a no the rest goes on working; after two the system does not ask again: show the way to the settings |
| Their language | the app is in the system's list "App languages", and an own switch agrees with it |

## 8. Signs of an old or a copied look

| You see | It means |
|---|---|
| Glass, blur, a tab bar that floats as a capsule | carried over from iPhone |
| "‹" with a word, arrows at the end of rows, pages that slide in from the right over the whole width | carried over from iPhone. A title in the middle alone proves nothing: Material has that bar too |
| Round switch 51 × 31, choices with a Cancel block | carried over from iPhone |
| Top bar in the brand colour with a shadow, capitals on buttons, corners of 4, purple #6200EE, turquoise #03DAC6 | Material 2, before 2021 |
| Thin switch with a knob that is larger than its track | parts from before Material 3; React Native's `Switch` draws it |
| Navigation bar 80 high, bold word, pill 64 | Material 3 before the expressive update: old, not wrong |
| Outlined buttons in one row with a check mark, floating button of 40, bottom bar with a button in it | the same |
| Black or white strip under the page | not drawn edge to edge |
| Phone page stretched over a tablet | no layout for wide windows |
| Icon on the home screen in a white circle, with a double corner, or grey-tinted among the coloured ones | no layers, an own frame or corner drawn into it (people choose the shape), or no one-coloured layer |

Find out first which toolkit draws the app. Google's older one for Views differs from Compose in small things: faint
shadows under bars and sheets, line under tabs 2 instead of 3, larger words in menus. These are no signs of age.

## 9. What to try by hand, in ten minutes

1. Swipe back slowly on a page, on an open sheet, in a form with text, on the first page.
2. Open a short sheet and press Back once: it must close. (Compose 1.5.0 needs two presses, a fault of the library.)
3. Turn the phone in the middle of a form. Split the screen. Come back after an hour. Refuse each permission once.
4. Text at 200 % and the longest language; then the icons of the system at the largest size.
5. Dark, then contrast "High".
6. Three-button navigation: scroll to the last row, open the keyboard.
7. TalkBack through one whole task.
8. A fresh start in dark mode: one picture, then the page, under two seconds.

## 10. What each version forces

| Version | What changes, asked or not | For whom |
|---|---|---|
| 13 | no notifications before people agree | new installations |
| 14 | text to 200 %, levels of contrast | everybody |
| 15 | edge to edge | apps with target 35 |
| 16 | edge to edge without a way out; preview of Back, old code for Back off | target 36, which Google Play demands since 31 August 2026 |
| 16 QPR2 | dark by force for apps without a dark set; shape and tint of icons chosen by the person | everybody |
| 17 | any app as a bubble | everybody |
| 17 | no lock of direction or size from 600 dp; codes from text messages arrive three hours late if the app reads them itself; one more question before the app may talk to printers and players at home | target 37 |

## 11. Drawing it

`prototype.mjs new … --platform android` draws these parts, and makes the roles out of the accent in the tokens. The
colours are close to Google's, not the same: for the final values put the seed into Material Theme Builder and write
them into the block at the top of `android.css`, or leave them to the wallpaper.

| For | Write |
|---|---|
| Top bar with a large title | `<header class="top large">`; if Expo builds the app see "A large title on Android" in `native-parts.md` |
| Greys without the brand's colour (2) | `data-neutral="grey"` on `<html>` |
| Floating button | `<a class="fab">`, with `data-only="android"` if iPhone has it in the bar |
| Buttons in one row | `.segments` |
| Slider | `<input type="range">` |
| Minus, number, plus | `.stepper`, the number in an `<output>` |
| Strip for what plays or runs | `.strip`, between `main` and `.tabs` |
| Group of rows, form | `.list.grouped`, `.field` in the rows; second line of a row `<small>` |
| Sheet, page over the page, dialog, menu | `dialog`, and `.full`, `.alert`, `.menu`; `.actions` becomes a sheet with rows |
| Message that goes by itself | `.toast`, with one button |
| Google Pay | `.button.wallet` with the words, no logo: it stands for Google's own button |
| A page that the phone or somebody else draws | `dialog` with `data-only-model` |
| Rail | comes by itself from 600 wide |

`check` names what is not Android's way ("glass", "arrows at the end of the rows", "two floating buttons") and targets
under 48. Google's design kit for Figma has the same parts with every state.

**Read more:** m3.material.io for when to use what, developer.android.com/design for the system, and the release notes
of Compose Material 3 for what is stable.
