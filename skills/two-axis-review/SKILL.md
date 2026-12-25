---
name: two-axis-review
description: Review a frozen diff or document on two separate axes, standards and spec, with one read-only reviewer worker per axis. Use when a lead reviews a stage, a branch, a PR head, a design, or a spec, or when the human asks to review the changes since a fixed point.
---

# Two-axis review

Review one frozen scope on two axes, each by its own reviewer:

- **Standards**: does the change follow this repo's documented standards and stay clear of the smell baseline?
- **Spec**: does the change do what its spec and ticket asked, no less, no more, and correctly?

A change can pass one axis and fail the other.
Code that follows every standard but builds the wrong thing passes standards and fails spec.
Code that does exactly what was asked but breaks the repo's conventions passes spec and fails standards.
Separate reviewers in separate contexts keep one axis from masking the other.

The lead runs this skill.
Each axis runs as a read-only worker delegated on a `review` seat, never as the lead's own subagent, so its report is a result file the lead keeps.
A coordinator asks a lead for a review instead of running one, and a worker never delegates reviewers.

## 1. Freeze the scope

Pick the scope:

- `code`: the diff from a fixed point to a head commit.
- `doc`: one or more documents, such as a design or a spec, at a head commit.

Commit what the review covers, so the checkout is clean.
A document the human keeps out of Git is frozen by its SHA-256 instead: record `shasum -a 256` for each one, and compare again when you collect.
Stop writing, and let no worker write in this checkout until both reports are collected.
Record the head with `git rev-parse HEAD`.
For `code`, resolve the fixed point with `git rev-parse <fixed-point>`.
The diff is `git diff <base>...<head>` and the commits are `git log --oneline <base>..<head>`.
When the human or the brief names the fixed point, use that.
Otherwise, for a task's first review it is `git merge-base HEAD <base branch>`, where the base branch is the default branch, or the parent branch in a stack.
For a later stage it is the last reviewed head.
A bad ref, an empty diff, or a missing document fails here, before any delegation.

## 2. Find the spec sources

List what the change was asked to do:

1. The ticket or stage brief the change implements.
2. The spec, design, or plan the task names, such as `docs/<branch>/spec.md`.
3. The task brief's goal and finish, and the human's later words in decisions and steers.
4. For a `doc` scope, the record the document must honor: the grill record for a design, the approved design for a spec.

Every tstack task has a brief, so the spec axis always has at least its goal and finish.

## 3. Find the standards sources

List the files that say how work is done in this repo: `AGENTS.md` and what it points at, `CONTRIBUTING.md`, style and docs conventions, and the owning skill or doc of any contract the change touches.
Leave out rules that tooling already enforces, such as the formatter's.
The reviewer brings the smell baseline from [REVIEWER.md](REVIEWER.md) itself.

## 4. Brief and delegate both reviewers

Write one brief per axis under the task home, at `tasks/<id>/briefs/review-<label>-standards.md` and `tasks/<id>/briefs/review-<label>-spec.md`, so `tstack.mjs check` holds the task until each has a result.
`<label>` names the deliverable under review, such as `01` for a ticket, `design`, or `final` for the branch.
Every round on that deliverable reuses its label, so its aggregate `<label>.md` always covers the last reviewed head.
From round 2 on, each brief, worker and result adds its round, such as `review-<label>-spec-r2`, so a new round never passes on an old round's result.
A rerun within a round adds a letter too, such as `review-<label>-spec-r2b`, or `-r1b` in round 1, and the failed attempt keeps its files.
`tstack.mjs check` counts only each axis's latest attempt in the round, so cite that one and see that it ends `DONE`.
Each brief carries:

- the axis and the scope;
- the checkout and the head SHA, and for `code` the base SHA with the exact diff and log commands;
- for `doc`, the document paths;
- that axis's sources from step 2 or step 3, by absolute path;
- the line `Read <this skill's directory>/REVIEWER.md and follow the <axis> section.`, with the directory as an absolute path.

Resolve the seats with `tstack.mjs seat review --runtime <runtime> --task <id>`.
The first seat reviews standards and the second reviews spec.
Delegate both at once, as [dispatch](../tstack/references/dispatch.md) says, each worker named as its brief is, round and rerun suffix included, with its result at `tasks/<id>/results/<that name>.md`.
The `review` seats should run models from different families, so each axis also gets an independent model.
For a `doc` scope, prefer review seats whose model did not write the document, and say in the aggregate which seats you used.
Each round after the first lists the previous round's accepted findings in both briefs, so the reviewers confirm each fix, including a fix the lead wrote.
Both reviewers read the same checkout at once, and neither writes anything but its own result file.

## 5. Collect and check the freeze

Collect each reviewer once it is done, as the runtime reference says.
If a reviewer reports a head-changed incident, or `git rev-parse HEAD` or a recorded document hash no longer matches, the review covers nothing.
Freeze again and rerun both axes.

## 6. Aggregate

Write `tasks/<id>/evidence/reviews/<label>.md` with:

- a first line naming the reviewed head and the round, such as `Head 1a2b3c4, round 2`;
- the scope, base, and each reviewer's name, seat and result path, as `results/<name>.md`, which `tstack.mjs check` requires to end `DONE` for this round on both axes, or from the one reviewer of [Opening a PR](../tstack/playbooks/opening-a-pr.md)'s `final` review;
- `## Standards` and `## Spec`, each report verbatim or lightly cleaned;
- one closing line with each axis's verdict, its finding counts by severity, and the worst finding within that axis.

Never merge, dedupe, or rerank findings across the axes, and never name one worst finding overall.
That reranking is what the separation exists to prevent.

## 7. Act on the findings

Decide each finding under [decisions](../tstack/references/decisions.md#what-a-lead-decides-alone).
The scope counts as reviewed only when no accepted Must remains.
Only an accepted Must gets a repair and another review: the repair makes a new head, and a new head needs a fresh review on both axes.
Round 1 reviews the whole scope.
Each later round of a `code` review reviews the repair diff, `git diff <previous head>..<new head>`, plus the previous round's accepted Musts, because round 1 already covered the rest.
A repair brief lists only the blocking findings.
The lead may write a repair itself, red first, when the next review round covers it.
First implementation still goes to a worker.
A code repair, written by the lead or by a worker, keeps its coverage.
It reruns the project's full test suite on the new head, not only the tests near the fix, because an edit can fail a test that reaches it from another file.
For each test it replaces, deletes, or loosens, it names the refusal or behavior that test checked and the test that checks it now.
A refusal or behavior left with no test gets a new test in the same repair.
A worker repair's brief asks for the suite result and that list in the worker's result.
The lead copies the list into the aggregate and into the next round's spec brief, so the spec reviewer checks each entry.
After each repair of a `code` scope, and before the next round, run the new head on its real surface.
Delegate it on the `verify` seat, named `verify-<label>-<round>`, with the project's `verify-*` skill or the runtime's surface tools, or run it yourself when the check is one command.
Record `pass`, `fail` or `could not run` in the aggregate with the evidence path.
`fail` blocks like an accepted Must.
`could not run` is not a pass and starts no repair: tell the human.
A Should or Could never opens a repair or a review round on its own.
Wording in an architecture or design document is a Should unless it contradicts what the code does.
Record each one in the aggregate with the reason it stays, or fix it only when the fix is trivial and the lead is writing a Must's repair itself.
The same rule holds for blocking and non-blocking findings from an external or agent review of a PR head.
When a finding recurs, encode the fix as a check instead of more text, as [principle-encode-lessons-in-structure](../principle-encode-lessons-in-structure/SKILL.md) says.
When two rounds in a row accept a Must of the same class, such as two races on one lifecycle, stop fixing instances.
Find the shared premise as [principle-attack-the-premise](../principle-attack-the-premise/SKILL.md) says, and make the next repair remove it.
A round collects both axes on one frozen head for one deliverable.
A repair series follows that deliverable across heads under its one label.
After three complete rounds with an accepted Must still open, open a `question` decision named `review-<label>` under [decisions](../tstack/references/decisions.md#open-a-decision-lead), with the rounds and the open findings, and the last round's frozen head as its subject.
Wait for the human's answer before another repair or round 4.
Each answered `review-<label>` decision allows three more rounds, and the next one is named `review-<label>-2`, then `review-<label>-3`.
`tstack.mjs check` refuses a task whose aggregate names a round past what its answered decisions allow.
It reads the round, and for `--head` the head, only from a first line in exactly that `Head <sha>, round <n>` shape.
Record the repair series, round number, each earlier round's head and accepted Musts, and any checkpoint decision in the aggregate.
