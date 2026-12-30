---
name: project-goals
description: "Write how this project and its main parts measure success into GOALS.md, each goal with a measure, today's value, a target and what must not get worse. Use for /project-goals."
disable-model-invocation: true
---

# Project goals

`GOALS.md` says what success is for a project and how to measure it, so an agent can tell whether a change helped.
Only the human approves a goal, a target or a limit.

When the file already exists, go to [Keep it current](#keep-it-current), unless the human asks to start over.

## Write it

1. **Find what the project is for.**
   Read its README, agent instructions, product docs and `PRINCIPLES.md`, and list the tests, benchmarks, logs and queries that already measure something.
   Write one sentence on who uses the project and what they get from it.
2. **Agree the goals with the human.**
   Run the rounds as [grilling](../grilling/SKILL.md) says.
   Ask what a user would notice if the project did well, and what would make the human call it a failure.
   Settle one to five goals, in order of importance.
   A goal names a result for a user, such as "an import needs no manual fix", never a solution such as "use a queue".
3. **Find a measure for each goal, and run it.**
   Name the exact command, query or steps, so another agent gets the same number.
   Record the value, the date and the commit.
   Vet a benchmark with [benchmark-checklist](../benchmark-checklist/SKILL.md) first.
   When nothing can measure a goal yet, write `Measure: none yet`, and propose building the measure as the next task.
   Never estimate a value.
4. **Set the target and the limit with the human.**
   Show them today's value first.
   The limit names what the project may not give up to improve the number, and how to measure that.
5. **Add the parts that need their own goal.**
   Add a part only when it has its own measure, and name the project goal it serves.
   Skip this step for a small project.
6. **Write the file.**
   Show the human the full text, and write it once they approve it, as [Where it lives](../design-principles/SKILL.md#where-it-lives) says.
   List the goals that have no measure yet.

## The format

```md
# Goals

{One sentence on who uses the project and what they get from it.}
The first goal matters most.

## An import needs no manual fix

- Measure: `npm run import-bench`, the share of sample files that import cleanly
- Now: 82% on 2026-12-30, at `1a2b3c4`
- Target: 95%
- Must not get worse: rows imported wrongly, 0 in the same run

## Parts

### Parser

- Serves: An import needs no manual fix
- Measure: `npm run parser-bench`, the median time for the largest sample file
- Now: 4.1 s on 2026-12-30, at `1a2b3c4`
- Target: 2 s
- Must not get worse: the parser's test suite, which passes
```

## Keep it current

- `Now` is a fact, so update it from a fresh run without asking.
- When a target is met, ask the human for a new target, or whether to turn the goal into a limit.
- When a number improves and users are no better off, the measure is wrong, so propose a better one.

## In a tstack task

- When the change can move a goal's measure, run that measure before and after the change, and put both values in the report.
- When a limit got worse, put it to the human in a `question` decision named `goals-limit` before you ask to merge.
- When the task serves no goal, say so in the report in one line, and go on.
- When the task itself writes or changes a goal, a target or a limit, the human approves the text in a `question` decision named `goals`, and the lead saves it as [Where it lives](../design-principles/SKILL.md#where-it-lives) says.
