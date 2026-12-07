# The council: questioning a big decision before it is made

Use a council when a decision is big, hard to undo, or you are not very sure. Its purpose is not to reach agreement but to find what is wrong with the answer before it is given.

## Roles

1. **Decider** — frames the problem, widens the options, gives the first answer with its reasons and confidence.
2. **Second opinion** — decides the same question independently, **without seeing the Decider's answer**. Ideally a different model or agent family, because the same model shares the same blind spots. If its answer differs, that is a strong signal of real uncertainty.
3. **Advocate** — makes the strongest case for the chosen answer, and also for the best rejected option (steelman). "What would make this clearly right? What is the best argument for the alternative?"
4. **Opponent** — argues against: "It is a month later and this turned out wrong. Why? What broke, who noticed, can it be undone?" (a pre-mortem).
5. **The person's voice** — asks what the person would ask, from their priorities and earlier decisions.
6. **Doubter** — trusts no agent. Turns every claim (from the asker, the Decider and the council) into a yes/no question and checks it in the code, the history and the results, **without being told the answer**, so that it checks without wanting a result. Each claim: holds, does not hold, or could not be checked.
7. **Judge** — reads everything and decides only if every important question is answered.

## How questions are answered

- Questions that evidence can answer go to the doubter, who checks them by looking.
- Questions that only the asking agent can answer ("did you run the migration?") are asked to it — and its answer is again a claim to check if possible.
- Questions that only the person can answer (a fact only they know, a matter of taste, a value judgement) go to the person, as a short list.

## When the council leaves the decision to the person

- The second opinion answers differently, and the step is hard to undo.
- A claim the answer depends on does not hold when checked.
- An important question can only be answered by the person.
- The council could not run or could not question the answer.

## Keeping it affordable

Run the full council only for big decisions. For normal ones, the Decider asks itself the person's questions and checks its own main claims. Run the roles in parallel where they are independent (second opinion and doubter do not need the Decider's answer).

## The final arbiter is not an agent

The doubter is also an agent. Where possible, let deterministic checks have the last word: does the cited file and line exist, does the test pass, what does git show. Agents agreeing with each other is not evidence.
