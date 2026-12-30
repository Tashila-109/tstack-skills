# Steer with principle names

tstack ships 24 engineering principles as skills.
Leads read the ones a step applies, and their final report names each principle and the decision it changed.
You use the names to steer: each name points at a complete rule the agent can read, so one phrase redirects work more precisely than a paragraph.

## Steering in practice

When a lead is about to add a new adapter beside three old ones:

```text
use subtract before you add. Delete the obsolete adapters first, then design what's left.
```

When a lead claims success because the build passed:

```text
apply prove it works. Run the real import and show me the written records.
```

When two attempts are about to write to the same branch:

```text
separate before serializing shared state. Give each attempt its own worktree.
```

Send these to the lead in its thread.

A principle the report names with no decision behind it was name-dropped, not applied.
Leads may cite only principles whose `SKILL.md` they read during the task.

## The 24

The core principles decide how much to build and when to rethink:
- **Laziness Protocol**: prefer deletion and the smallest change that solves the problem.
- **Foundational Thinking**: choose the core data structures before writing logic.
- **Redesign from First Principles**: integrate a new requirement as if it had been there from day one.
- **Attack the Premise**: write down the premise two failed fixes shared and test it directly.
- **Subtract Before You Add**: remove dead weight before building on it.
- **Minimize Reader Load**: collapse layers and hidden state a reader must hold.
- **Outcome-Oriented Execution**: converge on the target design instead of keeping throwaway compatibility.
- **Experience First**: choose the user's result over implementation convenience.
- **Exhaust the Design Space**: build two or three competing prototypes when there is no precedent.
- **Build the Lever**: build the script that does or proves the work.
  When an agent keeps doing the same thing by hand, have it write the tool or skill it wishes it had.
  If a script can do a step the same way every time, use the script, and save agents for the judgment calls.

The architecture principles decide where state, validation and compatibility live:
- **Model the Domain**: encode repeated rules in one structure, not scattered conditionals.
- **Boundary Discipline**: validate at the boundary and trust internal types.
- **Type System Discipline**: make illegal states unrepresentable.
- **Make Operations Idempotent**: converge retries on the same end state.
- **Migrate Callers Then Delete Legacy APIs**: migrate and delete in one wave.
- **Separate Before Serializing Shared State**: remove the sharing before adding coordination.

The verification principles define what counts as proof:
- **Prove It Works**: verify the real artifact, not a proxy.
- **Fix Root Causes**: fix where the system first went wrong; a guard is a fix only for a legitimate state.
- **Sequence Work into Verifiable Units**: end each small unit in a check before starting the next.
- **Test Behavior, Not Implementation**: assert what the code's users can observe, so the test survives a change to the internals.
- **Explain the Number**: name the result that would change a decision before you measure, and find what limits a measured number before trusting it.
  `benchmark-checklist` turns it into seven questions you answer from real runs.

The delegation principles keep parallel work sane:
- **Guard the Context Window**: route bulk reading to subagents and keep summaries.
- **Never Block on the Human**: proceed on reversible work and present the result.

And one meta principle:
- **Encode Lessons in Structure**: turn advice repeated twice into a check or a script.
  `correct` applies it to a whole repo, as [Recipes and pitfalls](09-recipes-and-pitfalls.md) shows.

Skim the list now, and come back when an agent does something one of these names would have prevented.

## Write your project's own principles

The 24 hold for any codebase.
They cannot say whether your project puts exact results before fast ones, so a lead asks you.
Type `/design-principles` in the project, or `$design-principles` in Codex and T3, or `/skill:design-principles` in Pi.

The agent lists the choices you already made, drafts three to seven rules from them, and settles each one with you.
It keeps some of your past choices aside and has a fresh agent answer them with your principles, so you can see how often it picks what you picked.
You approve the text before it goes into `PRINCIPLES.md`, which you can commit or keep private in `.tstack/`.

From then on, every new task's brief names the file.
A lead decides a product or architecture call itself when a principle plainly picks a side, and lists each of those calls in its report, so you can overrule one before you merge.
Merges, anything irreversible or security-sensitive, and a wider scope still come to you.
Only you change the file, even when you told a lead you are away.

## Say how the project measures success

Type `/project-goals`, or `$project-goals`, or `/skill:project-goals`.
The agent settles one to five goals with you and writes them to `GOALS.md`.
Each goal has a command that measures it, today's value from a real run, a target, and a limit on what must not get worse.
A task that can move a goal reports the value before and after, and asks you before a merge that makes a limit worse.

Write the principles and goals early, then change them when you overrule a lead or answer the same question twice.
