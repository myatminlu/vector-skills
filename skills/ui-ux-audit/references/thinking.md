# Thinking while you look

Every rule in this collection began as a surprise: somebody saw something odd, asked why, and found a cause. A list can
only bring back the surprises of yesterday. These questions find those of today. They are few, and each has its moment.
Asked at the end, to tick them off, they find nothing.

Contents: 1 Before you begin: what is it for? · 2 At every page and every press: what did I expect? · 3 Something odd:
when does it happen, and when not? · 4 Every finding: five directions · 5 All of them together · 6 The notebook · 7 One
audit in notes

## 1. Before you begin: what is it for?

They do not want a report. They want something afterwards, and the report is on the way there. Answer three questions
from their message, in their words, before you open the product:

1. What will they do on the day after they have read it?
2. What do they need in their hands for that?
3. What would they be sorry to learn only afterwards?

| They say | The day after, they | So they need |
|---|---|---|
| "We want to change this page" | sit down and change it | the page after your repairs as a picture beside the page of today, the new order of its parts with a reason for each, every text that is replaced (`report.md` 7, `pages`) |
| "Can it open on 1 March?" | say yes or no to others | the answer first, then a plan with dates and what can wait (`report.md` 9) |
| "Write it up for the team" | take the first job | a work list: place, change, test |
| "Do we meet the law, WCAG, the store?" | sign, or do not sign | each requirement with its answer and its proof, and what nobody can say yet |
| "My boss does not believe me" | show it in a meeting | two pages: what happens to one customer, in pictures and numbers, and what the repair costs |
| "What do you think of it?" | go on drawing | a few sentences in the chat |

Their wish decides the form, never the other way round: one file if they ask for one file. The third question decides
where you look first. Somebody who starts to advertise on Monday is sorry about visitors who cannot buy, not about a
pale grey.

## 2. At every page and every press: what did I expect?

**A page.** Before you read it, name the three to five things that this person wants to know here: what is it, what does
it cost, when does it come, how do I pay, what if it does not fit. Then read. Which are answered, in which order, which
not at all? What is missing shows up in no measurement. And the order of these questions is the reason for a new
order of the parts, if they want one.

**A press.** Say **before** it, in half a sentence, what should come and **what should stay**. What stays is what people
forget to check: the menu, the place on the page, the language, what was typed, what lies in the basket, who I am, and
whatever I have set on this thing before. Then look at the whole screen, not only at the thing you were waiting for.
What has gone? What is new, different, slower? If all is as you said, go on. If not, you have a lead, and it goes into
the notebook.

The sentence has to come first. Afterwards everything looks normal, because the eye finds a reason for whatever is
there. On a website `step.mjs` presses nothing before it has your sentence. A script that walks the whole way for you
says none: look at its pictures from before and from after each press.

- **A link is checked when you have pressed it,** not when you have read where it leads. A menu that you opened and
  listed is not checked.
- **One page has several doors:** pressed from here, pressed from there, its address typed, reloaded, with Back, after
  signing in. Behind each may stand another page. The one you looked at is the one you came to.

## 3. Something odd: when does it happen, and when not?

Do not explain it away, and do not write it down and walk on. Change **one thing at a time** until you can switch it on
and off: the same address typed · after a reload · from another button · signed out, signed in · another width · another
item · another language · the second time · with an empty basket.

When you can say "it happens when …, and not when …", you have the cause, and the cause tells you where else to look.
"The language sometimes jumps back to English" sends a developer searching. "It is English whenever somebody comes from
the link in the mail, and Thai from the menu" can be repaired.

Each lead ends in one of three ways: it is a finding, it belongs to another finding, or it is harmless **because** … and
the reason stands there. Some odd things are right: in many countries nobody may delete an invoice that has been booked,
so a missing `Delete` is no fault, and what is missing is a sentence that says so. If you give a lead up, say under "not
checked" what you saw.

## 4. Every finding: five directions

A finding is not the end of a thought. Before it goes into the list, turn it round. Each direction is something to
**do**, not something to consider.

| | Ask | Do |
|---|---|---|
| Sideways | Where else does this cause act? | Go there and look: the same part, the same call, the same text, the other role |
| Backwards | Whom has it hit already? | Say what the owner can look up and put right today, without a developer |
| Together | What happens to one person who meets this **and** the others? | Tell that person's way in four sentences. Two medium faults on one way can be the place where everybody leaves |
| Forwards | What does my repair touch? | Reach the new place the way people will reach it, and look at all of it. Look at the neighbours. Does it run into another finding? Then the order matters |
| Against | What would make it right as it is? | Look for that: a law, a habit of these people, a reason in the code. If you find it, it is another finding or none |

A repair that you have only thought of is a guess. A link that shall lead elsewhere is tried with the same kind of link,
and a new text is read in its place, at its width, and beside their terms. "Without a word", "nowhere" and "it works"
are the claims that turn out wrong most often: read the whole screen once more after the last press before you write one.

## 5. All of them together

Put the list aside and say in one sentence what is wrong with this product: "Every page was built for itself, and nobody
has walked from one to the next." If most of the findings follow from it, it belongs into the summary, for it tells them
what to do differently from now on. If no sentence comes, do not make one up.

Then read your list as the person who asked. What will they do first? Could they do it with what stands there? Which of
their questions is still open? What would they ask back?

## 6. The notebook

Thoughts that nobody writes down are forgotten at the third press. Keep `ux-audit/notes.md`, for yourself, not for them.
Four short parts: what it is for (section 1, three lines), `## Leads`, `## Rules` (`scripts/rules.mjs` puts the chosen
ones there), `## Findings` (what the five directions gave you to do).

- Everything that is still to be done is an open box: `- [ ]`. It is closed when it is done, with `→` and what came out.
- Write the expectation first, then what came. Short: nobody else reads it.
- `report.mjs` names the boxes that are still open, and those that were ticked without a result. An honest open box goes
  under "not checked".

## 7. One audit in notes

A pharmacy that delivers. "From Monday we pay for advertisements. Please look at the shop, she decides tomorrow."

```text
For: she says yes or no to the advertisements tomorrow.
Needs: the answer, what has to be repaired by Sunday, what can wait.
Sorry afterwards: about visitors she has paid for and who cannot buy.

## Leads
- [x] Product page, `Add`. Expected 3 in the basket, the 2 from before stay. It says 1.
      From the list: 3. Product page reloaded: 1. Its address typed: 1. Signed in: 3.
      → a guest who opens a product page by its address gets a new, empty basket. Finding 1
- [x] Delivery 2,500 in the basket, 3,000 at the end → the second is Sunday, and it says so. Harmless
- [x] `Pay` lies under the bar of the chat at 390 px → only while the chat greets, four seconds. Finding 4

## Rules
- [x] P45 Never lose what someone typed. Do: fill in the address, look into the basket, come back → empty. Finding 3
- [x] P71 One price, one length. Do: one product in list, page, basket, receipt → the same

## Findings
- [x] 1 sideways: what else is opened by its address? → search engines, links in messages, and every advertisement
- [x] 1 backwards: → orders of guests with a single item: she can count them today, and ask three of them
- [x] 1 forwards: my repair keeps the old basket (tried) → now `Buy again` puts everything in twice: finding 2, before 1
- [x] 1 and 3 together: → a guest comes from the advertisement, loses the basket, fills it again, loses the address
- [x] 3 against: is the address left out for privacy on shared computers? → no, it is kept after signing in
```

Without the search for "when, and when not" finding 1 would read "The basket sometimes loses items", medium. Without the
purpose it would stand somewhere in the middle. Together they give the first sentence of the report: "Not on Monday.
Everybody who comes from an advertisement starts with an empty basket and loses what they had chosen before."
