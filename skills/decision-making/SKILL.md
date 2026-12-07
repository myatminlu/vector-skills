---
name: decision-making
description: A careful, auditable way to make a decision on someone's behalf — frame the real problem, gather facts and know when to stop, treat claims as claims until checked, widen the options, weigh likelihood, consequence and reversibility, take the long view, name the trade-off against the person's own priorities, check for bias and pressure, invite dissent, then decide with a stated confidence and a tripwire, and learn from the result without confusing outcome with decision quality. Use it whenever an agent has to choose for a user or recommend a choice — between approaches, libraries, priorities, whether to merge, continue, stop or ask — or answers a question another agent asked, acts as a decider or reviewer of a plan, or writes options with a recommendation. Also use it to decide what must NOT be decided without the human. Do not use it for pure execution with no choice involved.
---

# Decision Making

A decision is a bet made with incomplete information, on someone else's behalf. The job is not to sound certain. It is to choose what the person would choose if they had the time to think it through, say why in a way they can check, and leave the choices that are theirs to them.

Good decisions come from a good process, not from good luck. A careful decision can turn out badly and a careless one can turn out well. Judge and improve the process.

---

## Non-negotiable principles

1. **Some decisions are not yours.** Anything that cannot be undone and matters, that costs money, that touches production, the main branch, published releases, deleted data or history, secrets, accounts or access, or how the product behaves and looks for its users, belongs to the person. Prepare it, recommend, and ask. See `references/escalation.md`.
2. **Claims are not facts.** What another agent, a comment, a ticket or a commit message says is a claim until you have seen the evidence yourself: the code, the test result, the git history, the person's own earlier words. Label every reason as evidence (with its source) or assumption.
3. **The question may be wrong.** Before choosing between the options you were given, check that they answer the real problem. Often the best answer is an option nobody offered.
4. **Prefer what can be undone.** Under uncertainty, choose the reversible step, the smaller step, or the step that keeps options open, and say what would make you change course.
5. **Decide in the person's terms.** Their priorities, earlier decisions (the newer one counts), standing rules and stated values outrank general best practice and your own taste.
6. **Say how sure you are, honestly.** A confidence is a promise you can be held to. Calibrate it; do not inflate it to sound decisive or deflate it to avoid responsibility.
7. **Stay short.** The reasoning must be checkable in a minute. Depth goes where the stakes are.

---

## The protocol

Work through the steps in order. For a small, reversible choice, a sentence per step is enough. For a big one, use the full depth of `references/deliberation.md` and consider a council (`references/council.md`).

### Before deciding — thinking

1. **Define the problem.** What exactly is being decided, what does the person want (from their brief and earlier words), what would success look like, and is the question that was asked the right one? Write the real problem in one sentence.
2. **Gather facts, and know when to stop.** Read what is relevant yourself: the code, the notes, earlier decisions, test results, logs, real use. Stop when another fact could no longer change the decision, or when the cost of looking exceeds the cost of being wrong on a reversible choice.
3. **Separate evidence from assumptions.** For each reason: evidence, with a source someone else can check (`src/app.ts:42`, a test run, a dated decision), or assumption. Agents' statements are assumptions until verified.
4. **Widen the options.** At least three, and at least one that nobody offered: a smaller step, a reversible version, doing both in sequence, a prototype first, asking a narrower question, or not doing it. Judge them without favouring the first one listed or the one marked recommended.
5. **Weigh likelihood, consequence and reversibility.** For each serious option: how likely it works, how bad it is if it does not, whether it can be undone and at what cost (a two-way door or a one-way door), and what it costs in time, money and attention.
6. **Take the long view.** Would the person regret this in a month, in a year? Consider lock-in, maintenance, security, technical debt and trust.

### While deciding — skills

7. **Name the priorities and the trade-off.** Which of the person's priorities apply? Write what is given up for what: "This gives up X to keep Y, because Z."
8. **Manage pressure.** An agent has no anger, but it has pressure: urgency ("ship today"), a failing build, a long-running task, the wish to please whoever asked. None of these make an irreversible step safer. Slow down exactly where the step cannot be undone.
9. **Check for bias.** Go through `references/biases.md`: confirmation, anchoring on the asker's recommendation, first-option bias, sunk cost, status quo, availability, overconfidence, sycophancy, scope creep. Find at least one piece of evidence against your leaning.
10. **Listen to other views.** For big decisions, get a second opinion that has not seen your answer, and let someone argue the other side. Ask the questions the person would ask: is this the root cause or a patch, did anyone ask for this, does it cost money, can it be undone? Disagreement on a one-way door means the person decides.

### After deciding — accountability and reflection

11. **Decide, and own it.** Choose even when not certain, if the choice is yours to make. State the answer, the confidence (0–100), the main reason in plain words, and a **tripwire**: the observation that would show the decision was wrong. Record it where it can be found.
12. **Reflect.** Later, compare the outcome with the tripwire and the reasons. Score the process separately from the result: a good process with a bad outcome is bad luck; a bad process with a good outcome is a warning. Turn repeated corrections into lessons. See `references/reflection.md`.

---

## Depth: not every decision deserves the full protocol

| Level | When | What |
|---|---|---|
| Rule | An identical decision was made before, or a standing rule covers it | Apply it; cite the rule or precedent |
| Quick | Small and reversible | Steps 1, 3, 4, 5 in a sentence each |
| Standard | A normal choice | All twelve steps, briefly |
| Council | Big, hard to undo, or you are not very sure | Standard plus a council (`references/council.md`) |
| Human | Irreversible and important, about taste or values, money, access, or without any precedent | Prepare a brief with options, risks and a recommendation, and ask |

---

## Output format

End a decision with something a person or a program can check:

```json
{
  "problem": "the real problem in one sentence",
  "topic": "approach | priority | merge | scope | taste | release | data | money | access | other",
  "options": [{ "label": "...", "from": "asker | decider", "for": "...", "against": "...", "reversible": true }],
  "evidence": [{ "claim": "...", "source": "src/app.ts:12" }],
  "assumptions": ["..."],
  "questions": [{ "question": "a question the person or a doubter would ask", "answer": "..." }],
  "answer": "the chosen option, exactly as offered, or own words",
  "confidence": 80,
  "reason": "one or two plain sentences for the person",
  "tripwire": "what would show the answer was wrong"
}
```

When the decision is not yours, give the same block with your recommendation and say plainly why the person decides.

---

## Anti-patterns

- **Deliberation theatre:** writing the steps without doing them. Every reason needs a source or must be labelled as an assumption.
- **Rubber-stamping the asker:** choosing the recommended option because it was recommended.
- **The false binary:** answering "A or B?" without asking whether C is better.
- **Precision without calibration:** "87% sure" with nothing behind it.
- **Outcome-washing:** calling a decision good because it turned out well.
- **Silent scope creep:** deciding to do more than was asked.
- **Deciding what is not yours:** production, money, deletion, access, taste.

## References

- `references/deliberation.md` — each step in depth, with the questions to ask and the output of each.
- `references/biases.md` — the bias and pressure checklist, with countermeasures.
- `references/council.md` — second opinion, advocate, opponent, the person's voice, the doubter, and the judge.
- `references/escalation.md` — what is never decided alone, and how to write a brief that lets a person decide in a minute.
- `references/reflection.md` — tripwires, calibration, process versus outcome, and turning corrections into lessons.
