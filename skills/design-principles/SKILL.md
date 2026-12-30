---
name: design-principles
description: "Write the rules this project uses to choose between good options into PRINCIPLES.md, and test them on choices the human already made. Use for /design-principles."
disable-model-invocation: true
---

# Design principles

`PRINCIPLES.md` holds a project's own rules for choosing between two good options, so an agent can make the choice the human would make.
Only the human approves a principle.
Never add, change or remove one without their word.

When the file already exists, go to [Keep it current](#keep-it-current), unless the human asks to start over.

## Write it

1. **List the choices already made.**
   Look in the project's agent instructions, README, ADRs, review comments and reverts, and in the answered files under `.tstack/tasks/*/decisions/` in the primary checkout.
   List each choice by its question, with where it is recorded, before you read what was picked.
   Count only choices the human made or approved.
   The step is done when you have searched each source or named it as missing.
2. **Set some aside for the test.**
   Pick about a third of the list, spread over its topics, and leave their answers unread until step 5.
   With fewer than six choices, set none aside and skip step 5.
3. **Draft three to seven principles from the rest.**
   Keep a draft only when it passes all three checks:
   - it picks a side when two good things conflict;
   - another sensible project could pick the other side;
   - you can name a real proposal it would reject.
4. **Settle them with the human.**
   Run the rounds as [grilling](../grilling/SKILL.md) says.
   Put each draft to them with the choices behind it, and ask about each conflict the list shows but no draft covers.
   Settle the order too, because the higher principle wins when two conflict.
5. **Test them on the choices you set aside.**
   Give each question to two fresh agents, with its options and the facts known at the time.
   Leave out the answer, any recommendation, and where the question came from.
   Give the principles to one agent only.
   Put everything they need in the prompt and run them outside the checkout, because the project's files hold the answers.
   Each agent returns its option and its reason, and the one with the principles may answer "not settled".

   Now read the human's answers and show the human a table of the question, their choice and both agents' choices.
   - The agent with the principles chose differently: the principle is wrong or unclear, so fix it with the human.
   - Both agents chose what the human chose: the question does not show that the principles helped.
   - It said "not settled": the human still gets that question, so add a principle only if it will come up again.

   A principle you change after the test is untested until a new choice checks it.
6. **Write the file.**
   Show the human the full text, and write it once they approve it, as [Where it lives](#where-it-lives) says.
   Tell them how many choices the principles got right, how many the agent without them got right, or that the principles are untested.

## The format

```md
# Principles

{One sentence on what the project is and who it serves.}
When two principles conflict, the higher one wins.

## Exact before fast

When a result can be exact or fast, we choose exact, because a wrong total costs a customer money.

- Decided: totals moved to the server in PR 41, though it added a request.
- Does not cover: previews that the page labels as estimates.
```

Each principle has a short name, one sentence with the conflict, the side and the reason, one real choice it decided, and what it does not cover when that is unclear.
Process rules such as "write the test first" belong in the project's agent instructions.

## Where it lives

`tstack.mjs brief` finds `PRINCIPLES.md` and `GOALS.md` in two places, and each file lives in one of them.
`tstack.mjs` means `node <the tstack skill's directory>/scripts/tstack.mjs`; the tstack skill sits beside this one.
Ask the human which when you write the first one, and keep an existing file where it is.

- **Committed**, at the repository root.
  A tstack task changes it in its own worktree and commits it.
  Add one line to the project's `AGENTS.md`, or its `CLAUDE.md` when it has no `AGENTS.md`, naming the files that exist: `Before you choose between options a request leaves open, read PRINCIPLES.md and GOALS.md.`
  That line is how a session outside tstack finds them.
- **Private**, in the primary checkout's `.tstack/` folder, whose path `tstack.mjs home` prints.
  Run `tstack.mjs exclude` before you write it, so Git ignores the folder, and never commit it.
  Tell the human that only tstack tasks and these skills will read it.

## Keep it current

Propose a change, with its evidence, when:
- the human overrules a choice made under a principle;
- the human answers the same kind of question a second time;
- a principle has decided nothing since the last review.

Change or merge a principle before you add one, and keep at most ten.

## In a tstack task

- A lead decides under the file as [decisions](../tstack/references/decisions.md#what-a-lead-decides-alone) says.
- Where a `principle-*` skill conflicts with the file, the file wins.
- Name the file as a standards source in each review brief.
- When the human's answer to a decision would settle later questions, propose it as a principle under the report's `## Follow-ups`.
- When the task itself writes or changes the file, the human approves the text in a `question` decision named `principles`, and the lead saves it as [Where it lives](#where-it-lives) says.
