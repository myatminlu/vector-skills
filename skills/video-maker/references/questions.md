# The questions: everything the user alone can tell, asked before a film

FORM: full

That word is the usual size: `full` (all questions), `short` (without the finer ones) or `one` (only the style). A line `questions: short` in the owner's `house-style.md`, or the user saying so, counts more than it. The questions themselves stand in `assets/questions.json`, in English and Burmese, each with choices; `scripts/ask.py` makes the form and reads the answer. Everything else in this skill only points here.

**Why so many?** A film that nobody was asked about looks like the last one: same dark table, same voice, same music. The user sees it only when it is finished, and then it is expensive. So all of it is asked, but so that it costs them one minute: every question has choices, the recommended one is ticked already, each takes their own words too, and "OK" is an answer to all of it.

## Contents
The way · What is asked · The questions of this film · What to recommend · The one question that stops the work · When nobody answers

## The way
1. **Open what was given first**: the link, the logo, the recording, the folder (a few minutes, nothing is built). A question whose answer lies in there makes you look careless.
2. **Fill in the plan.** `python3 SKILL/scripts/ask.py plan ask.json --order "their words" --kind product --lang my` (kinds: knowledge, howto, story, product, brand, event, children, celebration, memorial, health, talk, remake; the kind changes the questions and the choices). In it: how you understand the order, what it answers already (`known`: shown, not asked), viewers and lengths for this subject, three styles, what you recommend elsewhere, the questions of this film (`extra`), what it does not need (`skip`). `ask.py --help` explains each field. What `house-style.md` says is in it by itself.
3. **Show it once, all together**, in the first way that works here:

| Can you | Then |
|---|---|
| show a page, or give a file that they open in a browser | `ask.py page ask.json`: one page with the pictures of the styles. They tap, write where they like, press "Copy my answer" and paste one line into the chat. It works without the net and can send nothing. Hand over the file, never its contents: with twelve pictures it is half a megabyte |
| ask with a tool that has choices | `ask.py cards ask.json`: groups of four questions with four choices. `answer` is what a choice means; for the style show the `picture` of each. What has only a field for text goes into the message |
| only write | `ask.py text ask.json`: numbers and letters; with it the pictures of the three styles, when the chat shows pictures |

4. **Read the answer** with `ask.py answers ask.json "OK | 5c | 8: their words"`. They write as they like ("the third one, but shorter"): you turn that into such a line, never the user. It shows what was understood.
5. **Into the film:** `new_film.py FOLDER --length …` with the length they chose, then the same line with `--film FOLDER`: it fills `script/brief.json`. What they chose is `"answered"`, what they left as you offered it is `"recommended"`; `film.py brief` refuses `"assumed"` for a question that somebody was there to answer.
6. Go on with the research that does not depend on the answer while you wait (brief.md). **Ask once**: what comes up later you decide and say, only a right, a purchase or a fact of theirs is worth a second question.

## What is asked
| | Questions (`id` in the plan) |
|---|---|
| Who and what for | who watches `viewer`, what they shall do or think afterwards `goal`, where it is shown `place`, how long `length` |
| How it looks | the style, with pictures `style`, the tone `tone`, what they do not want to see `disliked`, a film they like `liked`, colours `colours` |
| Sound and words | who speaks `voice`, languages `language`, music `music`, words in the picture `words`, the account for the voice `account` (only when none was found) |
| What is there, what must be in it | material of theirs `have`, what must be in it `must`, what must not `never`, may we use what belongs to somebody `rights` (only when something shall be used) |
| How we work | what they want to see before it is finished `see`, by when `by`, what it may cost `cost` |

**No two films get the same form.** Four things change it:

| What | How |
|---|---|
| The kind | its own questions: product (price, proof, a photo of what is sold now), event (day and hour, place and link), brand (who says yes at the end), children (how old, who watches with them), health, money and law (who checks the facts), howto (who does it in the picture, where beginners go wrong), celebration and memorial (names and dates, pictures that must not be in it), a recording (what may be left out), remake (what is bad in the old one). And its own choices for what shall happen afterwards, the tone, and what they do not want: a farewell is not asked whether it shall be funny, a film for children not whether somebody shall buy |
| The answers | a question that hangs on an answer comes only after it: the own voice: is it recorded already? · upright and wide: which first? · buy, write or come: where shall they go? · a figure: who is it? · photos or clips of theirs: where are they, and do the people in them agree to be shown? · bought pictures: how much at most? |
| The subject | `extra`, two to six questions that only this film has |
| What it does not need | `skip`, with what you take instead. They read it and can say no |

**Never ask** what can be found out (their colours when there is a website, what others film about it, facts, formats) nor what is your trade (3D or photos, fonts, number of scenes, effects). **Never ask for a password or a key**: only where it lies; what looks like one in an answer is not written down.

## The questions of this film
The best questions are the ones that nobody could have asked about another film. Before you write them, see the finished film in your head and stop where you have to guess:
- **What is the hero?** Which of the things, people, places; from which side does one see it? (tea: the ice and the drops · the pouring · the face at the first sip)
- **Which variant?** Hot or iced, the old recipe or the new one, the whole field or one tree.
- **Where does it begin and end?** With the first meeting or with today; asleep or awake in the morning.
- **What do they know that no search tells?** Why they began, what customers always ask, the one thing that went wrong.
- **What can go wrong between you and them?** The word that nobody in their trade uses, the rival that must not be seen.

Each has two to six choices **in the words of this subject**, the recommended one first, each with a few words on what one would see, or only a field for text when nothing can be guessed. `changes` says what another answer makes different in the film: when you cannot write that, do not ask it. An answer that calls for another question gets it with `if`. Also give the fixed questions choices of this subject where it helps (`options`: for `must` the name of the shop, the address, the hours). Twenty-four questions at most: for each one of yours look for one that this film does not need.

What they answered stands in the brief as `film`, and each line has to be seen in the film.

## What to recommend
- **Style:** three that are really different and suit these viewers (styles.md, *The twelve*), the best one first. Not the one of the film before: look at what lies beside this one. The style is asked also when everything else is known. For grown-ups a figure with a face is never the first.
- **Length:** the one that this subject needs (SKILL.md 2), then a short and a long one, each with what fits in and what falls out: "1:30: the question, the three steps, the answer" · "0:40: only the question and the answer" · "4:00: with the history and two examples, for YouTube".
- **Viewers:** two or three kinds of people with what they know and what bothers them, never "everybody".
- **The rest** has a usual choice; say another one in `recommend` when this film wants it.

## The one question that stops the work
A film, a voice, music or pictures that exist already shall be used ("make this video anew", a link, a recording): put `rights` into `ask`. *May we use its voice, its pictures, its music?* A link proves nothing. Nothing is ticked there beforehand, and "OK" does not answer it: until somebody said yes, nothing of it is loaded or built in. No, not sure, or nobody there: make a new film on the same subject, with your own words, voice and pictures, and say so.

## When nobody answers
It must never happen that a film does not come because a question stood open.

| | Then |
|---|---|
| "Just do it", "don't ask me anything" | ask nothing. `"asked": "told not to ask"` |
| **Nobody is there**: an automatic run, a schedule, an order from a program or another agent, one single turn, no way to ask, a question that comes back empty or refused | do not end your turn with a question. `"asked": "nobody there"` |
| Somebody is there but silent | go on with everything that does not depend on the answer; then as if nobody were there |

In all three: fill in the plan for yourself (it is quickly done and keeps you from forgetting something), take your recommendation for every question, mark it `"from": "assumed"` in `script/brief.json`, tell all assumptions in one short paragraph at the beginning of your message, **and go on in the same turn, up to the finished film**. Later choices (which look, which opening) you make yourself too and say why. Four things are never assumed: a right to use what belongs to others, a purchase, a fact that only the client knows (price, day, proof: the film is made without it, `"left out: the price"`), and that grown-ups like a drawn face.

| What a lone agent may miss | Then |
|---|---|
| An account for the voice | `"engine": "edge"` in script.json, without `agreed`; `check` tells it at the end and lets the film through, because nobody was there |
| Another agent as judge of the opening | after something else, answer as `"myself"`, stricter than you like (brief.md, *The gate*) |
| A browser for pictures of good films | no `build/bar`: everything has to be 7 or more |
| The net | `"internet": "none"` in the brief, `"from": "own knowledge"`; no invented links. The user hears that nothing was looked up |
| The user, who answered at the beginning and is gone | `film.py gate --go "what stays weak" --alone` |

At the end say once more, first of all, what was assumed and what a different answer would change.
