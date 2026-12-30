---
name: empirical-research
description: "Judge whether an idea is worth building, against the project's principles and goals, by testing the assumption it most depends on. Use for /empirical-research."
disable-model-invocation: true
---

# Empirical research

Judge one idea, request or claim before anyone builds it.
The result is a verdict with evidence, and no project file changes.

Match the effort to the cost of being wrong.
An idea that is cheap to undo gets a check you can do by reading.
One that is expensive or hard to undo gets a check you run.

1. **State the claim.**
   Read `PRINCIPLES.md` and `GOALS.md`, each at the root of the primary checkout or in its `.tstack/` folder.
   When one is missing, take the goal from the human's words, and say in the result that the verdict rests on them.
   Search the project for what it does today, because the idea may exist already or have been dropped before.
   Then write the idea as a claim that can be wrong: who it helps, what changes for them, and which goal's measure moves by how much.
   When a principle rules the idea out, go to step 4 with the verdict drop, and name the principle so the human can overrule it.
2. **Choose the check before you run it.**
   Write down the assumption the idea most depends on, and how you will test it.
   Use the first of these that can show the assumption is false:
   - the code, its history, or data the project already has;
   - a goal's measure, run on the project as it is;
   - a primary source, such as official docs, a paper or another project's code;
   - a throwaway sketch, as the [Prototype playbook](../tstack/playbooks/prototype.md) says;
   - a blinded comparison, as the [Eval playbook](../tstack/playbooks/eval.md) says, when the idea changes how an agent behaves.

   Then write which result means build, which means change, and which means drop.
3. **Run it.**
   Keep the command, its output and the commit, or the quote and its link.
   Vet a number with [benchmark-checklist](../benchmark-checklist/SKILL.md).
   When the check turns out to test the wrong thing, say so, write a new one as step 2 says, and keep the first result in the record.
   Never move a threshold after you have seen the result.
4. **Give one verdict.**
   - **Build**: the claim held. Name the smallest version worth building and how to tell afterwards that it worked.
   - **Change**: a different version holds up better. Name it and the evidence that led to it.
   - **Drop**: the claim failed, a principle rules it out, or the project does it already. Name the one fact that decided it, and what would reopen it.
   - **Can't tell**: no check you could run settles it. Name what is missing and the cheapest way to get it.

   When only taste or priorities are left to settle, say so and put that question to the human with your recommendation.
   When the evidence contradicts a principle or a goal, propose new text for it, and leave the file alone.

**Reply:** the verdict first, then the claim, the check and its result, the principles and goals it rests on, and the strongest evidence against the verdict.
