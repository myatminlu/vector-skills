# Native, mixed or custom

Read it for every app before the first screen is drawn, and in an audit before the first part is judged. It answers one
question: what does the system draw, and what do we draw? How big and where stands in `native-ios.md` and
`native-android.md`, what the parts are called in code in `native-parts.md`.

Lines marked *(judgement)* are advice drawn from public cases and from what the platforms write; everything else has a
source that was checked in December 2026.

**Contents:** 1 the answer in short · 2 three levels · 3 deciding in five steps · 4 what the framework allows · 5 where
the brand lives · 6 one product, two systems · 7 where the flow breaks · 8 easy and fast, in numbers · 9 proof before
release

## 1. The answer in short

- **Start native.** Everything that is only useful stays a part of the system: navigation, back, lists, fields,
  keyboard, pickers, alerts, paying, signing in, permissions, sharing. People know these parts, and each brings dark
  mode, large text, the screen reader and next autumn's look with it.
- **Own design goes into the content, and into one part** in which the product really is different: the seat map, the
  timeline, the picture of the day.
- **"Almost like the system" is the worst level.** People cannot tell which of their habits still work. Take the
  system's part, or something clearly different with a gain that fits into one sentence.
- **A strong brand needs no controls of its own.** It lives in colour, type, pictures, words and movement (part 5).
- **No store asks for the system's look.** But both stores have rules for a handful of pages, whoever draws them: asking
  for a permission, signing in, paying, rating, deleting the account (step 1).

## 2. Three levels

| Level | Who draws what | On a picture | In the code | For the screen reader |
|---|---|---|---|---|
| **Native** | The system draws bars, lists, fields, pickers, sheets. Brand through accent, headings, pictures, words | looks like the platform's own apps, in the newest look | SwiftUI, UIKit, Compose Material; React Native with native tabs, native stack, Expo UI | name, role and state are there |
| **Mixed** | The frame is the system's; own surfaces in the content and a few own controls, each with a reason | bars like the platform, content like nobody else | the same, plus a small folder of own controls | complete in the frame; check the own ones |
| **Custom** | The app draws bars and controls too | the same on every version of the system | canvas, game engine, web view, Flutter, a tab bar of its own | often one big thing, or parts without names |

A custom app is not worse. It has taken over duties, and is finished when they are done (`native-parts.md`, "What an own
part owes"). Which level is it really? Two minutes with a phone:

1. Set the largest text: do headings, rows and buttons grow and stay whole?
2. Switch on Increase Contrast and Reduce Transparency (Android: contrast High): do the bars change?
3. VoiceOver or TalkBack on the tab bar, one switch and one sheet: name, role, state?
4. Swipe back on a page, on an open sheet, and in the middle of a carousel.
5. Turn the phone, make the window small, come back from another app: is everything still there?

Every "no" is an unpaid duty *(judgement: from three on, the own layer is not finished)*.

## 3. Deciding in five steps

**Step 1: what is decided already,** whatever the brand wants.

| Point | Rule |
|---|---|
| Own page before a permission question | **The two systems want the opposite.** iPhone: exactly one button, "Continue" or "Next", never "Allow", no Cancel, nothing that looks like the alert; before the tracking question no reward either. Android: with "No thanks", and the app goes on without it. One page for both breaks a rule on one side |
| After a refusal | the job goes on another way (type the address, choose one picture). Android never asks again after the second refusal: from then on lead to the settings |
| Photos, contacts | the system's picker for the one picture or person, not access to all of them |
| Signing in | without an account wherever nothing needs one. Google, Facebook and the like only beside an equal way that asks for name and address only and can hide the address, such as Sign in with Apple |
| Buttons of Apple, Google, Apple Pay, Google Pay | the ones the company provides, or an own one within its limits: wording, colours, proportions |
| Account | whoever can open one can delete it in the app; Google Play also wants a web page for it |
| Subscription | name, period, full price, what comes after the trial, restore, terms, privacy; the system's sheet confirms and is never copied |
| Rating | the system's own question only, after something went well, not on the first day; iPhone shows it at most three times a year |
| Start picture | iPhone: the empty first page, no text, a logo only if it stands on the first page anyway. Android: the icon in the system's frame, no second picture after it |
| Back on Android | button and gesture, no "press again to leave" |
| Size and direction of the window | cannot be fixed any more on large Android screens (games may); iPhone apps are resized on iPad and Mac |
| The new look of iOS | cannot be refused in apps built for iOS 27, and from April 2027 every upload is |
| The other system | its name, signs and pictures do not appear in the iPhone app or on its store page |

**Step 2: the level for this kind of product** *(the levels are judgement)*.

| Kind | Level | Stays with the system | Own design pays in | Test first |
|---|---|---|---|---|
| Tool for work | native | navigation, lists, fields, menus, windows | the one view where the work happens: board, plan, editor | what is done fifty times a day |
| Finance | native, strictly | sign-in, codes, amounts, confirming, paying | charts, cards, a calm tone | send money, take it back, block the card |
| Health | native | permissions, health data, large text | the picture of the day, words that encourage | note a value, show it to a doctor |
| Shop | mixed: flow native, showcase own | search, filter, basket, address, paying | product pictures, campaigns | from product to paid order as a guest |
| Booking, travel | native | date, time, place, map, wallet | the signs of the subject: seat map, ticket, board | change or cancel under stress, offline |
| Reading, music, video | mixed | player controls, lists, text size, downloads | type for reading, covers, the way into the content | find, start, go on where I stopped |
| Social | mixed; more only with a large team | feed, sharing, photos, notifications | writing, reactions, profile | post, answer, report, block |
| Game | own in play, native around it | store, account, paying, pause | everything in the game | first start to first play |
| Camera, creative tool | own canvas in a native frame | files, sharing, undo, permissions | canvas, tools, timeline | make, undo, export |
| Kiosk, counter | own shell out of ordinary fields and buttons | fields, payment terminal | large guided steps | start again, time-out, wrong tap |

**Step 3: what moves the level** *(judgement)*.

| More native | More own |
|---|---|
| people use it rarely, under stress, are old, or read in many languages | experts sit in it for hours every day |
| two systems and one design team | one system, or a game or kiosk that is the same everywhere |
| few people, a release in under three months, a product that will live for years | a team that keeps an own library and tests it every autumn |
| shop, bank, public body in the EU: accessibility has to be proven for each own part | an internal tool for a few known people |

**Step 4: the gate for each own part** *(judgement)*. One "no" means: take the system's part and style it within its
limits.

1. **Gain:** what can people do with it that they cannot do with the system's part? One sentence.
2. **Duties:** who builds and tests each of the twelve, on each system?
3. **Next autumn:** what happens when the system changes its look or its sizes?
4. **Proof:** do five people finish the task with it at least as easily as with the system's part?

**Step 5: write it down** in `BRIEF.md`: level, reason, what stays with the system, own parts with their gain, where the
brand lives, and what a tablet and an unfolded phone show. In the prototype own parts carry `data-own="name"`. The list
of own parts is complete only after every page has been read element by element: main button, field, the sign that
closes, notices, the grey shapes while something loads. For each part of the system look into the package at the version
you build with, whether it can draw what you drew.

## 4. What the framework allows

Ask for framework and version first: it can decide the level by itself.

| Built with | The system's bars, sheets, glass | Honest advice |
|---|---|---|
| SwiftUI, UIKit | all; newest look by building with the newest SDK | native or mixed |
| Compose with Material 3 | all | native or mixed |
| Expo, React Native | part by part: `NativeTabs`, `Stack` with its own header, `formSheet`, `@expo/ui`. One background colour on the header takes its glass away | native frame, brand in the content. See the search list below |
| Flutter | draws everything itself. Its iPhone parts have the look before iOS 26, its Material parts are real Material | one own look with adaptive behaviour: back, scrolling, dialogs, sharing, text size. No copied glass |
| Compose Multiplatform | Android yes; on iPhone only with native bars around the pages (SwiftUI or UIKit) | that shell, or say plainly that the iPhone app has its own look |
| .NET MAUI, NativeScript, Skip | iPhone yes; Android too, MAUI after switching Material 3 on | native |
| Capacitor, Ionic, web view | the tab bar through a plug-in (`@capacitor/native-tabs`), nothing else; copies in CSS are of the look before iOS 26 | the plug-in for the tabs, own design for the page, no imitated system bars; four safe edges. Apple can refuse a mere website (4.2) |
| Installed website | no | own design |

**Search list for an Expo or React Native project.** Drawn: `expo-router/ui`, `js-tabs`, `tabBar=`,
`createBottomTabNavigator`, `headerShown: false` with an own row, `<Modal transparent>`, `BlurView`, `snapToInterval`,
`accessibilityRole="switch"` on a `View`. The header above `Tabs` is drawn with them: taking its colour away brings no
glass, only a `Stack` inside each tab has the system's header. System: `expo-router/native-tabs`, `Stack.Toolbar`,
`presentation: "formSheet"`, `@expo/ui`. The system's part, but changed: `headerStyle.backgroundColor` (no longer
glass), `contentStyle` on a sheet, a colour on the tab bar. A drawn part is a question, not a fault: ask for its reason.

**Large text** is where drawn parts fail first, and each framework has its own trap:

| Built with | What happens | So |
|---|---|---|
| React Native | every text grows by one table: a drawn title of 34 becomes 121 at the largest setting, the system's own only 60 | `dynamicTypeRamp` on drawn text; look for `allowFontScaling={false}` and `maxFontSizeMultiplier` |
| Flutter | bars limit their own words, which is right; the pages must grow | test the pages, leave the bars alone |
| Web view, installed website | px and rem do not follow the phone's text size | base the page on `font: -apple-system-body` on iPhone, or offer an own setting. Fields from 16 px, or iPhone zooms in |

Dark mode has one too: an Expo app stays light on Android without `expo-system-ui`.

## 5. Where the brand lives

| Place | How far |
|---|---|
| Content: pictures, illustration, video | the main place; up to the edges, under the bars |
| Colour | accent on the one main action, the current tab, a number; large areas in the page, not in the bars |
| Type | own typeface in headings, the system's or an equally calm one in text; it must grow with the setting |
| Signs | an own set in one weight, always with words where it is new; not for Back, Close, Share |
| Words | free, and the strongest place of all; buttons stay plain verbs |
| Empty, finished, first time | voice and picture, and the next step |
| Movement | on the way into the content; short, never on something that is done fifty times a day |
| Sound, vibration | sparingly, with the system's patterns |
| Logo | not in every bar. Icon, sign-in page, the first page if it scrolls away |

## 6. One product, two systems

Same: names, order of the steps, content, colours, pictures, tone, data. Different on purpose: navigation, back, where
the main action sits, sheets, dialogs, pickers, switches, sharing, text sizes. Somebody who changes phones recognises
the product, and nobody has to learn an iPhone gesture on Android.

Draw the page once; the prototype turns it into both (`data-only="ios"` and `"android"` for what differs). Then list the
differences:

| Place | iPhone | Android |
|---|---|---|
| New | at the end of the top bar, or a tab that stands apart | floating button |
| More for this page | "…" in the glass group | three dots at the end |
| Delete | red in a menu, then an alert | menu, then Undo in the message that goes by itself, or a dialog |
| Short choice | opens at the button | sheet from below |
| Saved | the change can be seen where it happened | the same, or a message that goes by itself |
| Date | small calendar at the field | dialog |
| Words on buttons, in English | capitals as in a title: "Move Ticket" | only the first word: "Move ticket" |

At the end lay each page of both phones side by side. A page that looks the same on both needs a reason as well.

## 7. Where the flow breaks

**In a redesign:** daily tasks move or vanish. Two well-known apps lost users and money that way, in 2018 and in 2024. So
before anything is drawn, list every task of the old app: kept, moved (where to, and how people learn it), gone (who
agreed). A daily task that is gone stops the release *(judgement)*.

**Through the framework,** although the design is right. Try each in the finished build:

| What happens | Where |
|---|---|
| All tabs lose their place when one tab is shown or hidden, for example after signing in | Expo native tabs |
| The sheet has no title and no Done | Android, `formSheet` |
| The main button is out of sight at the smallest height of the sheet | both, `formSheet` |
| The fourth answer is missing | Android, `Alert` shows three |
| "More" opens nothing | Android, `ActionSheetIOS` |
| The choices come from the bottom edge instead of out of the button | iPhone, `ActionSheetIOS`: take the menu or the confirmation of `@expo/ui` |
| A tab with `disabled` still opens through a link; one with `hidden` opens in no way, and its link ends on the first tab | Expo native tabs: guard the page, not the tab. A page that needs no tab lies outside the tabs |
| A link from outside opens a sheet over nothing | Expo: the sheet needs an `anchor` |
| Swiping a carousel leaves the page | iOS 26 and later: back works on the whole width |
| Back does not close an own sheet | Android 16 with target 36 |
| The keyboard lies over the field or the main button | Android with native tabs; every own bottom bar |
| Text lies under the camera or the bars at the side | iPhone in landscape, iPhone Duo closed |
| No way back from a page two steps deep | a website in a web view |
| The tab bar lies on top of an open sheet | Flutter with somebody's glass package |

**Everywhere:** what was typed survives a call, a turn of the phone, a lost network and an expired session; Back leads
to where people came from; every dead end ("nothing found", "refused", "not allowed") names the next step.

## 8. Easy and fast, in numbers

Say for each number where it comes from: from the prototype, from people, from the finished app. An audit of pictures
can only give the first kind.

| Question | Number | Where it can be measured |
|---|---|---|
| Do people finish? | on average 78 % of tasks are finished; the best quarter of products reaches 92 % | with people |
| How easy was it? | one question after each task, 1 to 7: average 5.3 to 5.6 | with people |
| How good is the whole? | ten questions (SUS): 68 is the middle of everything ever tested, software for everyone stands at about 77 today; there is no own average for apps | with people |
| How many people? | 5 find most faults, about 40 are needed for a number | |
| How much work? | presses, characters, seconds of a practised hand | prototype: `check` counts them |
| Can it be hit? | 44 pt, 48 dp | prototype, picture |
| Does it answer? | under 0.1 s feels immediate, from 1 s say so, from 10 s show how far | finished app |
| Does it start? | Android calls 5 s after a full stop and 1.5 s from the background too slow | finished app |
| Is it stable? | Google Play marks apps from 1.09 % of users with a crash, 0.47 % with a freeze | after release |
| How long is paying? | 7 to 8 fields are enough | prototype |

A goal for the main task when nothing better is known *(judgement)*: five of five finish alone, 5.5 or more for "how
easy was it", no more steps than before, no dead end.

**What it is held against,** if somebody asks for the standard: ISO 9241-11 (usable: finished, with little effort,
content), ISO 9241-110 (principles of dialogue), WCAG 2.2 AA and EN 301 549 for accessibility, Apple's Human Interface
Guidelines, Material 3 and Android's core app quality.

## 9. Proof before release

1. The list of old tasks is complete, and nothing daily is gone.
2. `check` walks every flow: no dead end, within the agreed presses and seconds.
3. Dark, high contrast, less movement, text at 200 %, the longest language: looked at.
4. Empty, one, very many, very long, refused, offline: drawn.
5. Five people do the main task alone.
6. In the finished app: one automatic test for each main task on each system (`tests` writes them), and the
   accessibility check of the platform on every page of the flow.
7. Leave in the middle and come back; Back on every page, sheet and dialog.
8. Release in steps, with a way back. A new place for something daily never comes on the same day as a new look.

A prototype can show the order and number of steps, dead ends, words, sizes, contrast and all states. It cannot show the
real glass over real content, the system's gestures, autofill, vibration, speed and what the screen reader says: these
stand under "not tested" until somebody has held the finished app.

Test the look before the newest one too: in June 2026 four of five iPhones ran iOS 26, so about one in five shows bars
without glass. On Android the versions of your own people stand in the Play Console.
