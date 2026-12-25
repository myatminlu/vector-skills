# Judging an iPhone or Android app: the system's parts, copies, own design

An app audit has one question that a website audit does not have: which parts does the system draw, and which does the
app draw itself? A part of the system brings the newest look, large text, the screen reader and the gestures along. A
drawn part owes all of that, so it is checked point by point. Drawn is not wrong, and system is not right by itself.

Read with it: `native-or-custom.md` (what belongs to whom, rules of the stores), `native-ios.md` and `native-android.md`
(how the parts look, in numbers), `native-parts.md` (what they are called in code).

Contents: 1 Order of work · 2 Is this part the system's? · 3 With a device · 4 With pictures only · 5 With the source,
and nothing starts · 6 The rules of the stores · 7 What is a finding, and how heavy · 8 Writing it · 9 Not the app's
fault

## 1. Order of work

1. **Walk the main tasks** (`tasks-and-heuristics.md`). What stops people comes before how a bar looks.
2. **What is it built with,** which version, and which systems do its people use? The framework decides much of the rest
   (`native-or-custom.md`, 4).
3. **System or drawn,** part by part (section 2). With the source: `native-parts.mjs`.
4. **Which level did they want?** Native, mixed or own design. Ask, or read it from the parts: a native frame with one
   drawn switch is a slip, fifteen drawn parts in one style are a decision.
5. **Check against that level.** Native: is it today's part, whole, used for what it is for? Own: does it keep the
   twelve duties (`native-parts.md`, last part)? "Almost like the system" is the case to look at hardest: people cannot
   tell which of their habits still work.
6. **The questions of the stores** (section 6).

Read only what the case needs: with source and pictures sections 4 to 6 here, step 1 and 2 of `native-or-custom.md`, the
row of each drawn part in `native-parts.md`, and the signs of a copy in `native-ios.md`, 7 and `native-android.md`,
8. The long tables of sizes are for the moment when you doubt one part.

## 2. Is this part the system's?

Four witnesses, the best first. Name in the report which one you had.

| Witness | How | How far it can be trusted |
|---|---|---|
| Source | `node <this skill>/scripts/native-parts.mjs ./app` lists every part as system, changed or drawn, with file and line, and points at places where apps fall short: Back, touch areas, names for the screen reader, permissions, sign-in, deleting the account | knows names, not whether a screen is ever reached or how it looks |
| Accessibility tree | `uiautomator dump`, `maestro hierarchy`, Accessibility Inspector: a tab bar is a tab bar there, a switch is a switch | a careful own part can carry the same role |
| Behaviour | hold a tab, pull a sheet down, set large text, switch on Reduce Transparency (section 3) | needs the running app |
| Picture | `node <this skill>/scripts/screen-measure.mjs home.png` measures bars, rows, buttons and margins and compares them with the parts of this system and the one before | one sign says little, three of one kind say much. A good copy has the same numbers |

Look at the version of the system too: a bar without glass on iOS 18 is right, on iOS 26 it is a question. About one
iPhone in five still ran a version without glass in June 2026.

## 3. With a device

Two minutes that show most of what a copy forgets. Put every setting back afterwards.

1. Largest text: do headings, rows and buttons grow and stay whole? On iPhone hold a tab: the system's shows it large.
2. Increase Contrast and Reduce Transparency; Android: contrast High. Do the bars change?
3. VoiceOver or TalkBack on the tab bar, one switch, one sheet: name, role, state?
4. Swipe back on a page, on an open sheet, in the middle of a carousel; Android also with the button. What was typed is
   still there, or a question comes.
5. Turn the phone, make the window small, answer a call, come back an hour later.
6. Sign in: does the saved password appear above the keyboard, does pasting work?
7. Refuse a permission twice. Does the job go on another way?
8. Scroll a list to its end under the bars; open the keyboard on the last field.
9. Tap beside an open sheet. On Android look at each sheet with a fixed height, and at each fixed bar at the bottom, on
   a low window (640 and 800 dp) and with three buttons in place of the gesture line (they take 48 dp).

`native-android.md`, 9 and `native-ios.md`, 8 have the longer lists. Record the gestures: a still picture cannot show
them.

## 4. With pictures only

Pictures show the look, the words and the order. They do not show gestures, large text, names for the screen reader or
what happens on failure: these go under "not checked", with a word on why they matter here.

- Ask for each page in light and dark, at the largest text size, scrolled so that something lies under the bars.
- Measure before you say "too small" or "too close". `--zoom` enlarges a place with a fine ruler, `--area` gives the
  colour of the words, the ground and the contrast (from a JPG often only a range: ask for the PNG). For a picture that
  was cut or made smaller say how wide the screen is (`--width 402`). Android: where the script says ASSUMED it found no
  part of the system to take the scale from; give the density (`adb shell wm density`).
- "Not measurable" is an answer: a photo behind glass has no single contrast.
- Under the table the script says in words what it recognised: an alert or a list of choices from before iOS 26, a
  button or a switch of the other system, a button that lies where the home line or the gesture line needs its room.
- Signs of a copy or an old look stand in `native-ios.md`, 7 and `native-android.md`, 8.

## 5. With the source, and nothing starts

The code tells what a picture cannot: what happens when something fails. `native-parts.mjs` lists the parts and the
usual gaps. Then read these places, in this order:

1. **Every `catch`,** the empty ones above all, and every place that shows "Saved" or "Booked". Does it wait for the
   answer? What stands there after a failure, and does it stay beside the button until the next try? A message that goes
   by itself is for good news only.
2. **Every press that writes.** Locked at once, not only after the answer? One number for each choice that stays the
   same for every repeat, and a server that answers a repeat with the first result? Without that a slow connection books
   twice, and a new number for each try is as good as none.
3. **What a sheet or a page forgets.** Swiped away, left for the sign-in, closed by a call: where is what was typed and
   chosen kept?
4. **What the services need on each system.** Notifications on Android need `google-services.json`
   (`android.googleServicesFile` in Expo). Signing in with Google needs a client number for iOS and, on Android, the
   fingerprint of the key with which the store signs the app, not only of your own. A library that can ask for photos or
   the camera needs its sentence of purpose in the iPhone app, also if nobody presses that button: upload a test build
   early, Apple's answer names what is missing. The people who review the app need a way in, such as one account with a
   fixed code.
5. **The other platform.** A question by `Alert.alert` (Android draws an old dialog there), an icon named only by its SF
   Symbol, a `Pressable` without an answer to the touch, a layer that is neither page nor `Modal` and so knows nothing
   of Back: right on one phone, wrong or missing on the other.
6. **What the app assumes about the trade.** Presets, limits, units, opening hours, the longest name: hold them against
   what the client writes and says. A preset that suits half of the goods harms the other half.
7. **What was chosen against what starts.** Dark chosen in the app and a light phone: the first picture follows the
   phone, so each start flashes. `allowFontScaling={false}` and fixed heights: what happens to large text?

What you find here counts as seen, if you prove it: write into `proof` what you ran or searched for and what came out
("no call of `deleteAccount` in the whole app"), with file and line, and set `confidence` to `read` or `tried`.

**An Expo app can be walked all the same.** Its real pages run in Jest, once as iPhone and once as Android, against a
server that you write. That shows what reading only suggests: how many requests two presses send, what stands there when
the answer is lost, where somebody lands after signing in, what a closed sheet has forgotten.

```bash
node <this skill>/scripts/expo-walk.mjs new ../shop ../shop-walk   # a copy outside the project, about 1 GB from npm
node <this skill>/scripts/expo-walk.mjs run ../shop-walk           # writes ux-run/ios.txt and ux-run/android.txt
```

- **The first run** opens the app and names every request that nobody answers. Give each a route in
  `ux-run/first.test.js`, as the app's own API file describes it, and note which rules of the server you assumed.
- **Then each main task,** from the start page on, as a person goes. After that the bad days: the last press twice while
  its answer is on its way, the answer lost, an error, signing in half-way, a page with typed text closed and opened
  again.
- **What the record cannot press by itself** it names: `<DatePickerView …: onDateChange>` wants
  `tell('onDateChange', { date })`, "has no stand-in" an answer in `phone.modules`. How, stands in `ux-run/walk.js` and
  `ux-run/phone.js`.
- **In the finding** quote the record: the requests and their times, the words on the page, the path. It was "tried
  against a server of our own", never "seen on a phone".
- **It shows no** layout, colour, size of text, keyboard, gesture, speed or screen reader, and of a long list only the
  first ten rows. Those come from pictures and the source, or they stand under "not checked".
- If it does not run after the second try, go back to the source and say so.

## 6. The rules of the stores

Go through step 1 of `native-or-custom.md` line by line; each is a yes or no: own page before a permission question,
after a refusal, pickers instead of full access, signing in with others, buttons of Apple and Google, deleting the
account, what stands beside a subscription, rating, start picture, Back, names and pictures of the other system. With
the source, `native-parts.mjs` points at half of them; that it stays silent about one is no yes. A "no" can stop a
release, whoever drew the page. Quote today's text of the rule with its number, look it up on the day, and leave the
whole store check to `app-store-play-store-submission`.

The two systems want the opposite in one place: before a permission question iPhone allows only one button that goes on,
Android wants a way to say no. One shared page is wrong on one of them.

## 7. What is a finding, and how heavy

| What you see | What it is |
|---|---|
| Back, the swipe or pulling down does not do what it does everywhere else; typed text is lost by it | **high**: it breaks the task |
| Text does not grow, a control has no name or role, the drawn switch cannot be used with the screen reader | **high** if it stands in a main task: it shuts people out |
| A drawn part misses duties nobody in a main task meets | **medium**, one finding for the part with the list of duties |
| A copy that is 1 or 2 pt off | nothing. Say it only if the copy as a whole is a finding |
| Three signs of the look before iOS 26 on a phone with iOS 26 | a **decision** for the owner, with a date: from April 2027 every upload is built with the iOS 27 SDK, which draws system parts in the new look and leaves drawn ones as they are |
| The same screens on iPhone and Android with one system's habits | **medium** where people lose their way (no Back, an arrow at every row, choices at the wrong place), else a rule for the whole product |
| An own design that keeps its duties and gives people something | nothing to complain about. Put it under what works |
| "It does not look native" | no finding. Say what people cannot do or do not recognise |

## 8. Writing it

Name the part of the system as the fix, in the words of the project's own framework (`native-parts.md`). A developer who
reads the name builds it in minutes; a developer who reads sizes draws the copy again.

| Weak | Strong |
|---|---|
| "The tab bar is not native." | "The tab bar is drawn (`TabBar.tsx:18`). Holding a tab does not show its word large, and the screen reader says 'button' for all five, never which one is open." Fix: `NativeTabs` from `expo-router/native-tabs`, the four colours as they are. |
| "Use Liquid Glass." | "The sheet for filters has a white background of its own (`contentStyle`), so on iOS 26 it lies there as a flat card and its grey text is on a second white." Fix: take the background away. |
| "The switch looks wrong." | "The switch is a `Pressable`. TalkBack says neither 'switch' nor 'on'." Fix: the system's `Switch`; if it has to stay drawn: role, state, 48 dp. |

Write once at the top of the report which level the app has, by which witness, and which one fits this product
(`native-or-custom.md`, step 2), with the reason in one sentence. Changing the level is a decision for the owner, with
what it costs and what it saves, not a finding.

## 9. Not the app's fault

- iOS 27.0 to 27.2: the soft edge above some bottom bars is fully transparent in apps built with the iOS 26 SDK, and web
  apps on the home screen have too strong a blur at the top. Both mended in 27.3.
- Compose Material 1.5.0: a short sheet from below needs Back twice, and AM/PM in the time picker is cut at a large text
  size. Name the library and the version that mends it.
- The words of the tab bar on iPhone do not grow (hold a tab instead), and Flutter's bars limit how far theirs do. That
  is meant so; the page must grow.
- Since iOS 27 the system adds "Ask Siri" to menus.
- The status bar, the keyboard, the share sheet, payment and permission windows belong to the system: judge when they
  come, not how they look.

Look into the release notes of the version before a strange edge, blur or jump is reported, and try it in an app of the
system itself.
