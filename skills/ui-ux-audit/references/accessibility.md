# Accessibility: WCAG 2.2, Level A and AA

What the scripts can tell you, what only a person or an agent with hands and eyes can, and how to write a finding that
holds up. Read from the published standard in December 2026.

Contents: 1 What to claim · 2 Order of work · 3 The criteria · 4 Traps · 5 Apps · 6 axe-core and Lighthouse

## 1. What to claim

- WCAG 2.2 has **55 criteria at Level A and AA** (31 + 24). 4.1.1 Parsing is gone. New since 2.1: 2.4.11, 2.5.7, 2.5.8,
  3.2.6, 3.3.7, 3.3.8.
- **Never report AAA as a failure:** 1.4.6 (7:1), 2.3.3 (reduced motion), 2.4.12, 2.4.13 (thickness of the focus ring),
  2.5.5 (44 px), 3.3.9. Recommend them, and say that they are recommendations.
- **Do not round:** 4.499:1 fails 4.5:1, and 2.999:1 fails 3:1.
- **Say what you did.** "Tested against WCAG 2.2 A and AA on these screens, with keyboard and scripts, without a screen
  reader" is worth more than "accessible". A page conforms only as a whole, in every width, and with the whole process
  it belongs to.
- **Laws:** do not say which law applies. If it is asked for, use this: "This audit measures against WCAG 2.2 Level A
  and AA, which includes everything in 2.1 A and AA except the withdrawn 4.1.1. Which law applies, and which WCAG
  version it names, depends on the client, its sector and where its users are; this is not legal advice." Dates and
  versions in this field moved several times in 2026: look them up on the day.
- **The European Accessibility Act asks for more than a score.** A service explains in its terms and conditions, or in a
  document like them, how it meets the requirements (Directive (EU) 2019/882, annex V); very small firms that offer
  services are exempt (article 4(5)). So a line in the footer proves nothing. Offer one that is true today, and say what
  has to be tested by hand before a stronger one may stand there.

## 2. Order of work

1. `page-audit.mjs` on each important screen and state: contrast against real pixels, names, labels, targets, what has no
   room between 320 and 1440 px, text at 200 %, text spacing, focus.
2. **Keyboard only, one whole task:** Tab, Shift+Tab, Enter, Space, arrows, Esc. Is everything reachable, in an order
   that makes sense, always visible? Does a dialog take the focus, keep it while it is open, close with Esc and give it
   back? `flow-walk.mjs` walks a task by keyboard and says what it could not reach; whether the order makes sense you
   have to see.
3. **Zoom:** browser at 200 %, then a 1280 px window at 400 % (equals 320 px). The script sets the text to 200 %; open
   its picture, and list the pages you did not run under "not checked".
4. **Listen or read the tree:** names, roles, states, headings, landmarks, order; what is announced when something
   changes without a new page. A choice (seat, day, size) says what it is, what it costs, and whether it is free, taken
   or chosen. After a failed send the focus goes to the first mistake, or to a summary that leads there. And listen for
   too much: a countdown in a live region is read out every second.
5. **Colour and motion:** meaning without colour, forced colours, reduced motion, anything that moves by itself.
6. **Media:** captions, transcript, audio description, nothing that starts with sound.

## 3. The criteria

"S" = the scripts give a signal, "H" = by hand. Every signal is confirmed by looking.

| Criterion | Level | | Look for |
|---|---|---|---|
| 1.1.1 Non-text content | A | S H | `alt` says what the picture tells; decoration has `alt=""`; `alt="IMG_2034"` is no name |
| 1.2.1–1.2.5 Audio and video | A, AA | H | captions, transcript, audio description of what is only seen |
| 1.3.1 Info and relationships | A | S H | headings, lists, tables, groups of fields are that in the code too |
| 1.3.2 Meaningful sequence · 1.3.3 Sensory characteristics | A | H | order without CSS; no "press the round button on the right" |
| 1.3.4 Orientation | AA | H | works upright and sideways |
| 1.3.5 Input purpose | AA | S | `autocomplete` on fields about the person |
| 1.4.1 Use of colour | A | H | links in text, required fields, status, charts readable without colour |
| 1.4.2 Audio control | A | H | sound over 3 seconds can be stopped |
| 1.4.3 Contrast | AA | S | 4.5:1; 3:1 from 24 px, or 18.66 px bold; also placeholder, hover, text on pictures |
| 1.4.4 Resize text | AA | S H | at every step up to 200 % without loss; text sized only in `vw` fails |
| 1.4.5 Images of text | AA | H | real text, except logos |
| 1.4.10 Reflow | AA | S | 320 px wide without scrolling sideways; a table, map or code block may scroll inside its own frame |
| 1.4.11 Non-text contrast | AA | H | 3:1 for what identifies a control, its state, or a part of a chart; ✕ and › used as icons count here |
| 1.4.12 Text spacing | AA | S | nothing cut at line height 1.5, letters 0.12, words 0.16, paragraphs 2 |
| 1.4.13 Hover or focus content | AA | H | closes with Esc, the pointer can move on to it, it stays |
| 2.1.1 Keyboard · 2.1.2 No trap | A | S H | everything works without a mouse, and one always gets out |
| 2.1.4 Character key shortcuts | A | H | single letters can be switched off or changed |
| 2.2.1 Timing · 2.2.2 Pause, stop, hide | A | H | limits can be extended; what moves over 5 s, or updates by itself, can be stopped |
| 2.3.1 Three flashes | A | H | never more than three in a second |
| 2.4.1 Bypass blocks · 2.4.2 Page titled | A | S H | a way past the menu; the title names page and product |
| 2.4.3 Focus order | A | S H | order fits the meaning; a dialog takes the focus or is the next stop, and gives it back |
| 2.4.4 Link purpose · 2.4.6 Headings and labels | A, AA | H | ten times "Read more" says nothing |
| 2.4.5 Multiple ways | AA | H | at least two of menu, search, site map, links |
| 2.4.7 Focus visible | AA | S | every stop can be seen, as long as it has the focus |
| 2.4.11 Focus not obscured | AA | S | the focused control is not completely hidden under a bar |
| 2.5.1 Gestures · 2.5.2 Cancellation · 2.5.4 Motion | A | H | no gesture as the only way; action on release; shaking has a button |
| 2.5.3 Label in name | A | H | the spoken name contains the visible words |
| 2.5.7 Dragging | AA | H | the same without dragging, with one pointer; a keyboard way alone is not enough |
| 2.5.8 Target size | AA | S | 24 × 24 px, or enough space around it |
| 3.1.1, 3.1.2 Language | A, AA | S H | page and foreign parts are marked |
| 3.2.1, 3.2.2 On focus, on input | A | H | nothing jumps because something got focus or a value |
| 3.2.3, 3.2.4 Consistent | AA | H | same order of navigation, same names |
| 3.2.6 Consistent help | A | H | if help is offered on several pages, it stands at the same place |
| 3.3.1, 3.3.2 Errors, labels | A | S H | the field is named and the mistake described in words; rules stand there before |
| 3.3.3, 3.3.4 Suggestion, prevention | AA | H | says how to correct; money, contracts, deletion can be checked, confirmed or undone |
| 3.3.7 Redundant entry | A | H | nothing asked twice in one process |
| 3.3.8 Accessible authentication | AA | H | paste and password managers work; no puzzle as the only way |
| 4.1.2 Name, role, value | A | S H | custom controls tell what they are and their state |
| 4.1.3 Status messages | AA | H | "3 results", "Saved", errors are announced without moving the focus |

## 4. Traps

- **Four criteria have exceptions that turn a finding into nothing.** Go through them before you write:

  | Criterion | No failure if | |---|---| | 1.4.3 Contrast | the control is switched off; the text is part of a logo; it
  is decoration, invisible, or part of a picture that shows mainly something else | | 2.5.8 Target size | a circle of 24
  px around it touches no other target (20 × 20 with 4 px of air passes); the same can be done with a larger control on
  this page; it is a link in a sentence; the browser draws it and nobody changed it; the size is essential (a point on a
  map) | | 3.3.7 Redundant entry | typing again is the purpose (a new password twice), it is needed for security, or the
  first answer is no longer valid. Offering the earlier answer to choose from is enough | | 3.3.8 Accessible
  authentication | there is another way in, something helps (paste, a password manager), or the test only asks to
  recognise objects or the person's own pictures |

- **Under 44 pt or 48 dp** is a platform matter: write "Apple" or "Android", not "WCAG".
- **Links inside text** need an underline or another sign that is not colour, or a colour that differs from the words
  around it by 3:1. Both still need 4.5:1 on the background.
- **A thin border on a field is a failure only if nothing else shows the field.** A label or icon inside is enough. An
  empty field with its label above has only its border: 3:1.
- **Contrast** is measured on the pixels behind the text, not on the CSS value: opacity, gradients, pictures and
  overlays change it. `page-audit.mjs` does that. For a pair of colours use `contrast.mjs`.
- **An animation that ignores "reduce motion" is no AA failure** by itself. Under 2.2.2 it is one if it runs longer than
  5 seconds beside other content and cannot be stopped.
- **Text sizes in px are fine** in browsers with zoom. Sizes only in `vw` are not.
- **`user-scalable=no`** is ignored by iOS Safari and respected by others: still a finding.
- **Focus under a sticky header** shows up mostly on the way back, with Shift+Tab.
- **A focus ring made only of `box-shadow`** disappears in Windows contrast themes; add
  `outline: 2px solid transparent`.
- **Blocked paste in a password or code field** fails 3.3.8 unless there is another way in. So do six boxes for a code
  that do not take the whole code at once. A missing `one-time-code` token is only advice.
- **HTML mistakes** are no longer a criterion, for clients bound to 2.1 neither. Report the effect: a label that points
  nowhere (1.3.1, 4.1.2).
- **Tab leaves a native `<dialog>` for the browser's own bar** and comes back: that is no leak and no trap.

## 5. Apps

WCAG was written for the web; for apps read "screen" for page and points or dp for CSS px. W3C's
[guidance for mobile](https://github.com/w3c/matf) is a draft note: advice, not a standard, and still open on contrast,
text size and reflow. Apple and Google have their own, partly softer numbers (Apple accepts 3:1 from 18 pt and for any
bold text, Android from 18 sp): name the yardstick.

- iPhone: every control has a label, a trait and, if it changes, a value. VoiceOver order, Dynamic Type at AX3 (about
  235 % of Body), Reduce Motion, Increase Contrast, Bold Text. `performAccessibilityAudit()` in a UI test (Xcode 15, iOS
  17) checks the current screen for contrast, hit regions, clipped text and missing descriptions.
- Android: `contentDescription`, roles, TalkBack order, font size 200 % (large text grows less than small: that is
  intended), touch targets 48 dp. Accessibility Scanner gives a first list.
- React Native: `accessibilityLabel`, `accessibilityRole`, `accessibilityState`; `accessibilityLiveRegion` on Android
  for messages; `accessibilityViewIsModal` on iOS.
- A drawn control owes everything a system control does by itself: `app-audit.md` and the last part of
  `native-parts.md`. Voice Control on iPhone ("Show numbers") is the quickest way to find what has no name.

## 6. axe-core and Lighthouse

- `page-audit.mjs --axe` runs axe-core if it is installed (version 4.14.1 was tested), including the one 2.2 rule, which
  axe leaves off by default.
- **No violations is not a pass.** Of 17 pages built with typical defects, 11 had no axe violation: no visible focus,
  hover content that cannot be reached, cut text, sideways scrolling, unclear errors. In a comparison of 13 tools by the
  UK government (2018) the best one found less than half of the planted barriers, and all together missed about 30 %.
- Items marked "incomplete" need a decision by you: they are often real (text on gradients and pictures).
- `impact` in axe is a hint for the priority, not the priority: ask what it does to this task.
- A Lighthouse accessibility score of 93 was measured on a page where the keyboard focus could not be seen. Do not use
  the score as a result.
