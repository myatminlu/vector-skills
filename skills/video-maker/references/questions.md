# The questions: all that is asked before a film, in one place

FORM: three

That word is the switch: `three` (usual), `one` (quickest) or `full` (work for a client). A line `questions: one` in the owner's `house-style.md` counts more than it. Everything else in this skill only points here.

## When, and how
1. Open what was given first: the link, the logo, the recording, the folder (a few minutes, nothing is built). A question whose answer lies in there makes you look careless.
2. Ask **once**, all together, in the user's language, with the tool for questions when you have one: choices to tap, several at once where it makes sense, your recommendation first, room for their own words. Then go on with the research that does not depend on the answer (brief.md).
3. Say first what you take for granted, so that it can be corrected and need not be asked:
   > I understand it like this, correct me where I am wrong. **Who watches:** owners of small shops who know their trade and have no time. **What they shall take away:** count your stock on one fixed day. **Tone:** calm, one owner to another.
4. End with a way to say yes to all of it at once: "Go on as recommended".

The length (B) is asked with two or three choices, the recommended one first, each with what fits in and what falls out:
> 1. **1:30 (recommended)**: the question, the three steps, the answer; fits TikTok, Reels and Shorts
> 2. 0:40: only the question and the answer, quickly made
> 3. 4:00: with the history and two examples, for YouTube

## The questions
| | Question | Choices to offer | one | three | full |
|---|---|---|---|---|---|
| A | **Which film do you like, and what do you dislike?** | films of theirs, two or three that you found, a link of their own · dislikes: like a cartoon, like an advertisement, too much text, too fast | ● | ● | ● |
| B | **Where is it shown, how long, by when?** | the length that you recommend for this subject and place (SKILL.md 2) first, then a short and a long one, each with what fits in | | ● | ● |
| C | **What is there already, what must be in it, what must not?** | logo and colours · my own voice · photos, footage · an account for the voice (only when none is known, script-voice.md has the words) · nothing, you choose | | ● | ● |
| D | Who watches? | two or three kinds of people, never "everybody" | say | say | ● |
| E | What shall they do or think afterwards? | know it · trust us · come, buy, write | say | say | ● |
| F | Which tone? | calm and grown-up · warm · quick and bright | say | say | ● |
| G | Music? | very quiet · only sounds of the things · none | | | ● |
| H | Who says yes to it at the end? | I do · somebody else | | | ● |
| I | What may it cost? | only free material · an account for the voice · bought pictures | | | ● |

● = asked, "say" = not asked, but said as in 3. What the form leaves out is decided by you and said in one sentence.

**One more for some kinds**, only the line that fits, and only when the order does not tell it:

| Kind | Ask |
|---|---|
| Product, advertisement | a photo of what is sold now, its price, the proof for what is promised |
| Event | day, hour, place, link |
| Health, money, law | who checks the facts |
| For children | how old, and where they watch |
| Memorial, wedding | the spelling of names, years, pictures that must not be in it |
| Brand, for a client | who approves |
| A recording that is there | what may be left out |

**The one question that stops the work:** a film, a voice, music or pictures that exist already shall be used ("make this video anew", a link). *Do you have the right to use its voice, its pictures, its music?* A link proves nothing. Until somebody said yes, nothing of it is loaded or built in. No, not sure, or nobody there: make a new film on the same subject, with your own words, voice and pictures, and say so.

**Never ask** what can be found out (their colours, what others film about it, facts, formats) or what is your trade (3D or photos, fonts, number of scenes, effects). Nor what `house-style.md` answers (`tools/taste.py` shows it): say it with what you take for granted, "as always: quiet, wide, your own voice".

## When nobody answers
It must never happen that a film does not come because a question stood open.

| | Then |
|---|---|
| "Just do it", "don't ask me anything" | ask nothing. `"asked": "told not to ask"` |
| **Nobody is there**: an automatic run, a schedule, an order from a program or another agent, one single turn, no way to ask, a question that comes back empty or refused | do not end your turn with a question. `"asked": "nobody there"` |
| Somebody is there but silent | go on with everything that does not depend on the answer; then as if nobody were there |

In all three: take your recommendation for every question, mark it `"from": "assumed"` in `script/brief.json`, tell all assumptions in one short paragraph at the beginning of your message, **and go on in the same turn, up to the finished film**. Later choices (which look, which opening) you make yourself too and say why. Four things are never assumed: a right to use what belongs to others, a purchase, a fact that only the client knows (price, day, proof: the film is made without it, `"left out: the price"`), and that grown-ups like a drawn face.

| What a lone agent may miss | Then |
|---|---|
| An account for the voice | `"engine": "edge"` in script.json, without `agreed`; `check` tells it at the end and lets the film through, because nobody was there |
| Another agent as judge of the opening | after something else, answer as `"myself"`, stricter than you like (brief.md, *The gate*) |
| A browser for pictures of good films | no `build/bar`: everything has to be 7 or more |
| The net | `"internet": "none"` in the brief, `"from": "own knowledge"`; no invented links. The user hears that nothing was looked up |
| The user, who answered at the beginning and is gone | `film.py gate --go "what stays weak" --alone` |

At the end say once more, first of all, what was assumed and what a different answer would change.
