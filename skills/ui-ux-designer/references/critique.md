# Looking at your own work

A check by script tells you that nothing is broken. Whether it is good, you find out by looking, the way a critical
colleague would. At least two rounds; the first version is never the one to hand over.

Contents: 1 The loop · 2 What to look at · 3 Questions for each sheet · 4 Faults that generated screens have · 5 Fresh
eyes · 6 Testing with people · 7 When to stop

## 1. The loop

1. `prototype.mjs check`, and fix what must be fixed. It looks again only at what your change can have touched, and
   names those sheets at the end: open these, the others show what you have already seen.
2. **Open the pictures and look.** Not the code: the pictures. Zoom into anything small.
3. Write down what you see in plain words, worst first: "On *Pay* I see the picture first, the amount last."
4. Change causes, not symptoms: if four screens feel crowded, the spacing scale or the content is wrong.
5. Check again. Compare old and new side by side. Is it better, or only different?

Change one thing at a time when you compare looks. Keep the previous version until the new one has won.

## 2. What to look at

| Picture | For |
|---|---|
| `flow-1.jpg` … | Does the story hold? Does every step lead to the next, does the end feel like an end? The forms are shown filled in: is what was typed still readable, and does the button say what now happens? |
| `states.jpg` | Do empty, error and loading belong to the same product? Do things jump between loading and ready? |
| `long.jpg` | Does the order still make sense further down? Is the main action where people arrive? |
| The table of flows in `check.md` | Which step costs most? Could it be filled in, guessed or left out? |
| `wide.jpg`, `tablet.jpg` | Is the room used, or is it a phone in the middle of a field? |
| `narrow.jpg`, `large.jpg` | A small phone, and text at 200 %: what falls out of its box, is cut or pushed out of sight? Can one still pay? |
| `dark.jpg` | Glare, vanished borders, pictures with white boxes |
| `my.jpg` and other languages | Cut marks, breaks inside words, buttons in two lines, mixed fonts |
| `style.jpg` | One set of sizes and colours, or many that nearly match? |
| The prototype itself | Click the main task with the keyboard only, then at 200 % zoom |

## 3. Questions for each sheet

**Task.** Can I say in five seconds what this screen is for and what to press? Is anything on it that does not help? Do
I have to remember something? What if I am in a hurry, wrong, or back after a week?

**Order.** What do I see first, second, third at a quarter of the size? Is that the right order? Do equal things look
equal, and different things different?

**Words.** Read only the headings and buttons. Is it a conversation? Does each button say what happens? Is one thing
called one name?

**Craft.** Edges in line? Distances from the scale? Text never touching a border? Icons of one weight? One accent, one
main button?

**Character.** Does it belong to this trade and this brief, on the fourth screen as much as on the first? Would the logo
of another company fit as well?

Then the numbered rules for the groups your flow touches: `references/product-patterns.md`, for tools
`references/work-tools.md`.

**What the script cannot see.** After the first green check go through these; they were the faults that stayed longest
in our own trials.

*Press.*

- Every visible button once: each has to change something. Every way of paying through to its end; the page that stands
  in for a bank or a wallet needs a button, or goes on by itself.
- What one role does and the other never sees: book as a customer, then open the owner's day and look for it. Write such
  a flow with `"sees"`, then the script looks as well. Then the table of events and people, cell by cell (W51).
- In every form: change the language, reload, go back, press twice. Is what was typed still there?
- An entry that brings a message bar, then the last item of the list and every link at the bottom: does the bar cover
  one? What does a fixed panel cover with the largest order?
- One tap that destroys, sends or books something, without a question or an undo.

*Read.*

- A promise that only holds for the easy example: "no mouse needed" with ten strips and three loose tablets, "the stock
  is right" when somebody pays for more than there is.
- "Please call us": can the desk do what the caller asks for (W48)? "Nothing found", "taken", "not possible": is the
  next step a button (P44)?
- A label of one or two words that means something else when it is read alone: "From?" can ask for a place.
- An action offered before it makes sense ("Print" before anything is saved), or still offered after it is done.
- Two screens that say different things about the same fact: a price, a time, a count.
- Words that are correct and that nobody says.

*Ask.*

- A screen that loads something and has no loading state, or an action without busy, done and failed?
- The day on which everything is different: closed, holiday, ill, sold out, moved, cancelled by the business?
- Who gets the message, and what do they see when they open it?
- With iPhone and Android: put each page of both side by side. What differs, and is there a reason for a page that looks
  the same on both?

## 4. Faults that generated screens have

| Look for | Repair |
|---|---|
| Everything is a card of the same size | List, table or plain text; size by importance |
| Grey small text for things that matter | Normal size and colour; remove what does not matter |
| A home page that greets, shows statistics and offers nothing | The first task at the top |
| Three buttons of equal weight | One main one, the others quiet |
| Perfect sample data: short names, round numbers, all pictures there | The longest name, no picture, 0, 1 and 4,812 |
| States missing or all alike: an icon, "Something went wrong" | What happened here, what is kept, what to do |
| A bar at the bottom covers the last row or the button | Space under the content; test with the keyboard open |
| Labels that sound good: "Explore", "Manage", "Insights" | The thing that is there: "Courses", "Staff", "Sales" |
| Icons without words, or a different icon for the same thing | Words; one icon for one meaning |
| Decoration in the place of a missing thought: blobs, badges, stripes, gradients, tinted boxes. `check` lists them under "machine-made" | Take it away (`visual-direction.md`, 8); if the page is empty then, the content is missing |
| The wide version is the phone stretched | Another arrangement: list beside detail, summary beside form |
| Second language only in the switch | Every screen in it, looked at closely |
| Screens that forget: the chosen date is gone one step later | Carry it along and show it |

## 5. Fresh eyes

You know too much after an hour. If you can start another agent, give it only the pictures or the bundled file and the
task, not your reasons. Put `?raw` behind the address of the file, or the guide beside it names every press:

> You are Aye, 34, on a phone. You want to move your appointment from Saturday to Sunday. Here are the screens in order.
> Say for each what you understand, what you would press and why, and where you hesitate. Then name the three worst
> problems. Do not suggest a new style.

Compare its path with yours. Where it hesitates, people will. Do not argue with it; change the screen or note why not.
If nobody else is there, do something else first, then start with the last screen and go backwards.

## 6. Testing with people

Five people of the right kind find most of the big problems. Prepare for the owner, half a page:

- the wish in their own words, without any label from the screen: "You cannot come on Saturday. What do you do?";
- the prototype on their own phone; they speak while they act, you are silent. It needs a web address: an iPhone, as its
  users report, shows an HTML file from a message only as a preview in which nothing can be pressed. On a computer close
  the guide first;
- write down where they stop, what they press first, what they say, whether they get there; not whether they like it;
- at the end one question: "What would you expect to happen now?"

Change after each round of a few people, not after each person.

## 7. When to stop

- Nothing in `check.md` must be fixed; everything "to decide" is decided and noted.
- Two rounds of looking, and the last one found only small things.
- The main task works from its real start to its real end in the prototype, in all states, languages, themes, phone and
  wide.
- You can give the reason for each screen, and for the one thing people will remember.
- What you are not sure of is written down as a question for a test, not hidden.
