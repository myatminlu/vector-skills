# Looking, judging, presenting

This file decides whether a piece is finished. The first version shows whether the idea works; the difference between ordinary and
good is made in the rounds after it. It is also the way to judge somebody else's design, and to show your own.

## How to look

Render with `--review` and **open the sheet**. A script can measure text, contrast, fonts and edges. It cannot see that a picture
is boring, that a hand has six fingers, or that the joke is missing.

Write one sentence for each view, about what is there, not about what you meant. Pretend that somebody else made it.

| View | Question | It fails when |
| --- | --- | --- |
| **Squint** | What is seen first, second, third? | The first thing is a button, a corner, a pattern; or there is no first |
| **As people see it** | Can I read all of it without trying? | You read it only because you know it |
| **Tiny** | What is it about? | You could not say it to somebody who does not know the job |
| **Without words** | Which noun comes to mind first? What is sold or done here? | It is not the one from your idea, or it could be two things: then the drawing is wrong, not the viewer. Add the part that only this thing has |
| **Only one language** | Does this reader learn what, when, where and for how much? | A fact stands only in the other language. Whoever reads both never sees it |
| **Grey** | Does the order hold? | Two things become equal, a word disappears |
| **Colour-blind** | Is something said by hue alone? | A series, a warning or a link is gone |
| **Marked** | Is everything inside? | A frame runs along the cut, a word lies under a button |
| **By size** | Is this the order of importance in the brief? | Something nobody asked for is larger than what people act on |
| **Weakest text** | Are the letters clean? | Coloured fringes, filled eyes of e and a, marks that touch |
| **Close up** (`--close 62,40`) | Do the shapes that should meet really meet? | A hand stops short of what it holds, feet float above the ground, a bright corner ends just before the edge |
| **Overview** | One family, each on its own? | One piece looks like another one squeezed |
| **Beside others** (`--beside`) | Would I stop here? | It disappears, or it could be theirs |

Then read the words once **backwards**, line by line: names, dates, prices, addresses. And once as the person from the brief: *What
is it? Why should I care? What do I do now?* Those three answers in that order.

**Fix the worst thing first, then render again.** Small corrections before a large one are lost work. Three rounds are normal. Stop
when the last round only changed things that nobody but you would see.

## One poster, four rounds

The starter in `assets/poster/` came to be like this, and most jobs go the same way:

1. *The word "broken" stands upright over the whole sheet, a yellow tape carries the date.* Seen: the tape hides the "o", so nothing
   looks broken, only covered. The word is cut at the top. That this is a repair café is found last. Two texts touch.
2. *Word smaller, "Repair café" at the top, texts apart.* Seen: it reads in the right order now. But the break is still hidden, and
   the date fills the whole tape.
3. *The crack runs across the tape, so that both halves of the "o" stick out and do not meet. Date large, time small. One sentence cut,
   because its last word stood alone on a line.* Seen: the idea works without the small print.
4. *The same for Letter and Tabloid.* Seen: the bottom was cut there. One unit for all measures repairs every size at once.

The checks found the two touching texts. That the break could not be seen, no script reported. Only looking did.

Three more jobs, the same lesson. A library that now opens on Sundays too was drawn as seven spines on a shelf, one for each day. It
passed every check and looked like a bar chart, until each spine had two bands, a board lay under them and the new book leaned on
the others. The heap of plants in `assets/scene/` was a bouquet as long as all leaves came out of one point; with a pot under each
plant it became a load. Both faults are plain in the picture without words and invisible to whoever drew it. The book fair in
`assets/figure/` was nearly finished when one language was covered for the first time: English readers got the weekdays but no date,
Burmese readers the date but no hours. The repair was not smaller type but another order of the facts on the books.

## Common faults and what repairs them

| You see | Usually because | Do |
| --- | --- | --- |
| Nothing is first | All sizes between 1 and 2 | One element three times as large, the others smaller |
| It looks like a template | The idea is a style | Back to `references/brief-and-concept.md`, one new route |
| Too full | Nobody dared to cut the text | Fourth pile out; facts to the back or the caption |
| Falls apart | Five edges, four sizes, three gaps | One edge, three sizes, two gaps |
| The picture and the words fight | Same size, same place, same contrast | One gives way: smaller, calmer or cropped |
| The headline breaks badly | The browser broke it | By hand, for each format |
| Looks cheap | Shadow, outline and gradient on type; stretched letters | All off. One flat colour, real weights |
| Looks unfinished | Different corner radii, line widths, almost equal gaps | Make equal what is meant to be equal, and clearly different the rest |
| Text on the photo is hard to read | Restless ground | Move, crop, darken the edge; then a box |
| The small one does not work | It is the large one, scaled | A layout of its own with fewer words |
| The logo floats | It got a place because it had to | On the text edge, or alone in a quiet corner; not larger |
| Heavy at the bottom right | Everything important was added there | Turn the layout over (mirror it) and see what really belongs there |
| Red or blue letters are blurred, black ones are clean | A JPEG with halved colour resolution (4:2:0) | Export again from the source: PNG, or JPEG with 4:4:4 (`references/social-ads-store.md`, "Files") |
| Lines of text look slanted or uneven | Different optical edges | Push round letters and quotation marks out a little |

If you cannot find what is wrong, take one thing away after the other in the source and look at each step. The one that is not missed
was the fault.

## Judging somebody else's design

They asked for help, not for marks. In this order, and short:

1. **What it says to me** in the first two seconds. That alone is often the most useful sentence.
2. **What works**, precisely: "the price is found at once", not "nice colours".
3. **The one thing that stops it**, with the reason and a repair.
4. **Two or three further points**, in order of effect, each with what to do. Measured facts (4.2 px small text, 1.9:1 contrast) apart
   from judgement ("I find the frame restless").
5. **What to leave alone**, so that a good part is not lost in the next version.

Measure what can be measured: a finished PNG or JPEG goes through `preflight.mjs`, and through `mark-sheet.mjs` if it is a logo. If you
may, show the repair of the main point as a picture instead of describing it. Say which facts look invented or doubtful (awards, stars,
"No. 1") and ask for the source.

## Showing your own work

- In its place and at its size: the post on a phone, the poster on a wall from three metres, the card in a hand. Not a flat file at
  400%.
- Begin with the sentence from the brief, then the picture, then silence. If it needs an explanation, it is not finished.
- One recommendation with its reason. Alternatives only if they are real ones, and say what each costs.
- Ask for a decision, not for an opinion: *Is the word readable enough for you from across the street? Is 13 March right?*
- Name what is open: missing facts, assumed sizes, unproofed colours, words that no native speaker has read yet.

## Taking feedback

Clients name a repair; you need the complaint behind it. Ask once, then solve that.

| They say | They often mean | Offer |
| --- | --- | --- |
| Make the logo bigger | People will not know it is from us | Name into the first line, more room around the mark, colours that are ours |
| It should pop | There is no first thing | One element larger, the rest quieter; not more colour |
| Can we fill the empty space? | I pay for the whole sheet | Show it filled and unfilled at 200 px side by side |
| More modern | It reminds me of … | Ask for the example, take one property of it |
| Put this in as well | Somebody will ask me for it | Caption, back side, second card; what may go in return? |
| I do not like green | Taste, or a meaning you do not know | Ask which one. Change the ground, keep the layout |
| Can you join A and B? | They like one thing in each | Ask which. Two ideas in one piece are none |
| Everybody in the office says … | No one decides | One person who collects, one list, one round |

Answer a list with a list: done, done differently because …, not done because …. Keep the old version. Say no in one sentence, with the
reason and another way, when it becomes unreadable, untrue or unlawful; for everything else it is their piece.

## Finished?

- [ ] The sheet of every piece was opened, and there is a sentence for squint, real size and tiny.
- [ ] The largest fault of the last round is gone.
- [ ] Nothing is there because there was room for it.
- [ ] The words were compared with the brief (`--copy`) and read by a person.
- [ ] The message to the client names the open points before it names the files.
