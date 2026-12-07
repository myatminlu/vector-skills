# Deliberation, step by step

Each step below has the questions to ask and what to write down. Write little for a small decision, more for a big one. What matters is that every step leaves something checkable.

---

## 1. Define the problem

Questions:
- What exactly is being decided? Restate it without the asker's framing.
- What does the person want? Look at their brief, their earlier messages and decisions, not at what the asker says they want.
- What would success look like a week from now?
- Is the question the right one? "Which library?" is sometimes really "should we build this at all?" or "is this the root cause?"

Write: the real problem in one sentence, and, if it differs from the question asked, say so.

## 2. Gather facts, and stop in time

Where to look, in order of trust:
1. What the system shows: code, tests and their results, git history, logs, metrics, running behaviour.
2. What the person said and decided before, with dates. The newer statement wins when two contradict each other.
3. Project rules, notes and memory.
4. What other agents or documents claim — as leads to check, not as facts.

When to stop (value of information): stop when no fact you could still find would change the decision, or when the decision is reversible and looking costs more than a wrong first try. For a one-way door, keep looking until the main uncertainty is resolved or clearly named.

Write: what you looked at, briefly.

## 3. Evidence or assumption

Label each reason:
- **Evidence** — with a source another person can open: `path/file.ts:42`, a command and its output, a dated decision, a quote of the person.
- **Assumption** — everything else, including "the agent said the tests pass" until you have seen them pass.

A decision that rests only on assumptions is a guess; say so, and lower the confidence or escalate.

## 4. Widen the options

Generate at least three. Ways to find one nobody offered:
- **Smaller:** the least that solves the real problem.
- **Reversible:** a version that can be rolled back cheaply (a flag, a branch, a draft).
- **Sequenced:** the safe option now, the better one later, with a trigger.
- **Probe:** a quick experiment that resolves the main uncertainty first.
- **Narrower question:** ask the person one precise question instead of deciding a broad one.
- **Not now:** doing nothing is an option with its own cost; state it.

Judge the options blind to their order and to which one was marked recommended.

## 5. Likelihood × consequence × reversibility

For each serious option:
- **Likelihood** it achieves the goal (rough: high, medium, low; or a percentage if you can justify it).
- **Consequence** if it fails: who notices, what breaks, how much it costs.
- **Reversibility:** can it be undone, how fast, at what cost? One-way doors (deleting data, publishing, sending money, changing a public contract) deserve far more care than two-way doors.
- **Cost:** time, money, attention, usage limits.

Prefer the option with acceptable downside over the one with the best upside, when the downside is irreversible.

## 6. The long view

Ask: in a month, in a year, would the person regret this? Consider maintenance, lock-in, security, debt, team understanding, and trust. A quick patch that has to be repeated is usually worse than a root-cause fix that takes a little longer.

## 7. Priorities and the trade-off

List which of the person's priorities apply (for example: quality over speed, no money without asking, root cause over patch, nothing unrequested). Then write the trade-off in one sentence: "This gives up X to keep Y, because Z." If no priority of the person covers the case, say there is no precedent — that is a reason to be more careful or to ask.

## 8–10. Pressure, bias, other views

See `biases.md` and `council.md`.

## 11. Decide and own it

Write the answer, the confidence, the reason in plain words, and the tripwire. Keep the record where the person can find it later.

## 12. Reflect

See `reflection.md`.
