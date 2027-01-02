# Walking the tasks

An audit that starts with a checklist finds small faults and misses the big one: that people cannot do what they came
for. So walk real tasks first, as a particular person, and write down every moment of doubt. The lists come after that.

Contents: 1 Choose the tasks · 2 Walk and note · 3 Read the notes · 4 Heuristics · 5 Words · 6 Forms · 7 Pressure and
trust · 8 Easy and fast · 9 Comparing with other products

## 1. Choose the tasks

Three to seven tasks. Take the one that earns the money or fulfils the purpose, the first one a new person does, the one
done most often, the one with the most complaints, and one that goes wrong (cancel, return, change, lost password).
Write each as a wish with a person and a situation, without the words of the interface:

> Aye, 34, on a bus with a weak connection, wants to move Saturday's appointment to Sunday. She booked by phone last
> time.

Not "use the reschedule function". Agree on the list if someone is there to ask; otherwise state it in the report.

## 2. Walk and note

Start where the person starts (search result, message, home screen), not on the right page. On a website walk with
`step.mjs`: it wants to know before each press what should come and what should stay, and then says what has gone. At
every step answer five questions:

1. Is what they want to know here on the page? You have named it before you read the page (`thinking.md` 2).
2. Do they know what to do next, and do they see the thing to press, without scrolling or hunting?
3. Do they understand from its words that this is the one?
4. After pressing: do they see that it worked and that they are closer?
5. Is everything still there that should have stayed: menu, language, basket, place, who they are?

Every "no" and every "well…" is an open box in the notebook (`ux-audit/notes.md`): step, what I expected, what happened,
the picture. Follow it before you walk on (`thinking.md` 3).

Then walk it again in a hurry, with one hand on a phone, with the wrong input, with Back in the middle, with the
connection cut before the last step, and as a guest or a second role. After each action look at three things: this page,
every other page that shows the same fact, and both again after a reload. **Follow what was typed to the person who has
to read it:** the note at the counter, the address in the shop's list, the name on the receipt. Look from the other side
too: publish, then search for it as a reader; invite, then accept; give a right, then use it. In a second language do
not only read: type in it, search with half a word, sort.

**Press where something is saved, sent or paid once more, while it goes wrong.** That is where products do the most harm
and look the most innocent:

| Try | A good product | The usual fault |
|---|---|---|
| Two quick presses | one order | two orders, two messages, paid twice |
| An answer that takes three seconds | says at once that it works, takes no second press | nothing moves, so people press again |
| The connection breaks after the server has it | says that it is finding out; sending again finds the first order | "failed", so people press again: two orders, or "already taken" by themselves |
| An error from the server | says so, keeps what was typed, works when pressed again | says "Saved", and nothing is saved |
| No connection | the same | an empty page, or typed text is gone |

**Where money moves, each way of paying gets five more:** confirm and close the page at once; come back after the time
limit; pay a second way after the first went through; pay less or more than is due, if that is possible; restart the
server in between, if it is yours. After each look at what the staff see and at the places or goods that are still for
sale, not only at the buyer's page.

**Leave the page and come back.** A page shows what was true when it was loaded. For everything on it that can change
(places left, a price, a state, who is signed in) try four moments: it was changed on another page or device; the tab or
the app returns after an hour in the background; it is tomorrow; the session has ended meanwhile. The right value stands
there, or the page says of when it is.

**Put two rules together.** Each works alone, and the faults sit between them: move, then cancel; cancel, then check in;
change to something dearer, then to something cheaper; pay in cash, then cancel on the phone. After each pair compare
the amount, the ticket or receipt, the help page and the view of the staff: four places, one truth.

**Do not tidy up between two tries.** A tester takes back what they have just tried and begins the next try with a clean
account. No customer has one. So set everything that can be set on one thing, and leave it: a reminder, a note, a second
passenger, an old price. Then use every other action on it once, and look after each one whether all of it still stands.
That is one row of presses, not every pair, and it finds what no try with a clean account can find.

**Sit down on the other side.** Everything that can be bought has to appear at the counter: each day, each place, each
way of paying. Count both. Then do every action there three times in a row, as with a queue in front of you: where does
the page land, what stays filled in, does a wrong number look like an error or like nothing? And do each form once more
signed in: does it still ask for what it knows?

On a website `flow-walk.mjs` does all of this for you. Write each task as a flow in the words on the screen (`--example`
prints one to start from) and let it walk: as on a phone, with the keyboard alone, with Back from every new page unless
something was sent on the way to it, and each writing press again twice, slowly, with its answer lost, with an error and
offline. Every page that a press led to is opened once more by its address and compared: is it another page, or the same
without its menu? `flows.md` says for every flow what broke, what to look at and what was sent, and leads to the
pictures. It really does what the steps say: what a flow sends last goes out up to six times, and what it sends on the
way there, a sign-in or an earlier form, about a dozen times. So run it on a test system only, and write `{n}` where
something may exist only once, such as `su-{n}@example.com`.

**It does not replace your own walk.** It presses only what you wrote down, it does not hesitate, it expects nothing,
and it cannot tell whether the words make sense. Walk the main task yourself first, press the entries of the menu and
the second button too, and look at the pictures of the script as at your own. "Nothing stood out" means that nothing
stood out to a script.

If a flow is worth keeping, `--test flows.spec.ts` writes it as a Playwright test for the project, so that it is noticed
when it breaks.

## 3. Read the notes

- **Look for the cause above the symptoms.** Five notes about lost input are one finding: the form does not keep what
  was typed. Then turn it in five directions (`thinking.md` 4).
- **Where would they give up?** Mark that step. It is usually the first finding of the report.
- **What did they have to know beforehand?** Internal words, order of steps, where things live.
- **What was good?** Note it with the picture. It goes into the report, so that nobody breaks it while repairing.

## 4. Heuristics

Go through each task once more with Nielsen's ten heuristics as questions. They name the kind of problem; they do not
prove that there is one.

| Heuristic | Ask |
|---|---|
| 1 Visibility of system status | Is it clear what is happening, what is saved, where I am, how long it takes? |
| 2 Match with the real world | Are these the words and the order people use outside this product? |
| 3 User control and freedom | Can I go back, undo, cancel, close, change my mind at every step? |
| 4 Consistency and standards | Same thing, same word, same place, same look; as on the rest of this platform? |
| 5 Error prevention | Is the mistake possible at all? Is the dangerous thing apart from the usual one? |
| 6 Recognition rather than recall | Must I remember anything from another screen? |
| 7 Flexibility and efficiency | Is the tenth time faster than the first? |
| 8 Aesthetic and minimalist design | What on this screen does not help this task? What is the first thing I see, and is it the right one? |
| 9 Recognise, diagnose, recover from errors | Does the message say what to do, at the place, in everyday words? |
| 10 Help and documentation | Is help where the question comes up? |

Then about ten rules of this collection, chosen by their names with `scripts/rules.mjs` after what you have seen, each
done on this product: they are P1 to P75 in `product-patterns.md` and W1 to W52 in `work-tools.md`. Then
`platform-rules.md`, and for apps `app-audit.md`. One evaluator finds about a third of the problems, and two evaluators
often agree on less than half. So make a second pass with fresh eyes, another role or another agent before you write the
report, and never call a list complete.

## 5. Words

Read only the words of each screen, from top to bottom, without the layout. Then:

- Does each heading say what the screen gives, and each button what will happen ("Pay 12,000 Ks", not "Submit")?
- Is one thing called one thing? Make a small table of the terms, screen by screen, and mark the doubles.
- Could a tired person who reads slowly understand it the first time? Cut what they do not need now.
- Do messages say what happened, what is kept, what to do? No blame, no "oops", no codes without words.
- Is there anything a person would be ashamed or afraid to press, because it does not say what follows?

## 6. Forms

For every field: does the task need it, now, from this person? Is it known already? Label above, visible while typing;
the right keyboard; `autocomplete`; the format explained before, not after; paste allowed; errors at the field. Compare
the count with the task: a usual checkout asks for about 11 fields where about 8 are enough (Baymard, 2024). Try: a name
with one word, a name in another script, a phone number with spaces, +95 and 09, an e-mail with a trailing space,
yesterday's date, 0, a very large number, an emoji, Enter in the middle, submit twice. If the product has a second
language, type it into every field, also where a name in Latin letters is expected.

## 7. Pressure and trust

Note, in neutral words, what pushes people instead of helping them. Describe what is there and what it does; leave the
word "illegal" to lawyers.

| Look for | How to test |
|---|---|
| Urgency or scarcity that is not real | Two fresh sessions some seconds apart: does the countdown start again, does "17 people are looking" jump? |
| Costs that appear late | Price on the first page against the amount on the last |
| Boxes ticked in advance, add-ons in the basket | Go through without touching anything and see what you would buy |
| Accepting is easier than refusing | Count steps, compare size, colour and words of both |
| Joining is easier than leaving | Steps to subscribe against steps to cancel, delete the account, stop the mails |
| Asking again and again for something refused | Say no, come back twice |
| Shaming words | "No, I don't want to save money" |
| Advertising that looks like content; invented reviews | Is it labelled? Can anyone check it? |

Invented deadlines and invented demand are of high priority, and the advice is plain: do not go live with this. A false
deadline stands on the lists of practices that are always unfair, in the EU (Directive 2005/29/EC, annex I, no. 7) and
in the UK (DMCC Act 2024, schedule 20, no. 7): name it and let a lawyer judge the case. If the figures turn out to be
real, it is a small finding: say what is counted and since when, give the end as a date and a time that is the same for
everybody, and let people hide a running clock (WCAG 2.2.2) and get more time for what they have reserved (2.2.1).

And what builds trust: who is behind this, how to reach a person, what happens to my data, what it costs in total, how
to get out again.

## 8. Easy and fast

**Count what the task asks for,** and compare it with what it really needs: screens, presses, fields, characters to
type, waits, things to remember, words not understood. `flow-walk.mjs` counts presses, fields and characters and gives
the seconds that somebody needs who knows the way (from the keystroke-level model: 1.35 s to decide, 1.2 s for a press,
0.33 s for a character on a phone). Use the seconds to compare two ways, never as a promise. The number of clicks alone
says little: there is no evidence for a three-click rule, and a clear path with six easy steps beats two hard ones.

**What makes a task shorter,** in the order in which it pays: do not ask (known already, or not needed now), choose
instead of type, a good default, the last answer offered again, two pages in one, the common case first.

**Say what people feel:** "The list appears after five seconds; the page is blank until then." Core Web Vitals count at
the 75th percentile of real visits (largest content 2.5 s, reaction 200 ms, layout shift 0.1): ask for field data
(Search Console, analytics) before you state a figure. A lab run on your machine shows causes: huge pictures, blocking
scripts, fonts that change the layout. It never gives the reaction time of real people.

## 9. Comparing with other products

Compare the product with itself first: card against tab against badge, this form against that one, one role against the
other; then with the version in use today. Another product comes last. It helps when it shows one exact part ("the
filter keeps its values after Back", with a picture and the date) and says why it fits here. Choose products the same
people use. Never copy a whole screen, and never use popularity as a reason.
