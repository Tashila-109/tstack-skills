# Empirical research

**You own the verdict, not the build.**

The [empirical-research skill](../../empirical-research/SKILL.md) owns the method.
This playbook makes each step leave a file.
Brief it as a scout.
Building the idea is a separate ship task.

1. Run the skill's steps 1 and 2.
   Write the claim, what the project does today, the principles and goals it touches, the check, and the result that means build, change or drop to `evidence/claim.md`.
   When a principle rules the idea out, name it there in place of the check.
   Artifact: `evidence/claim.md`
2. Run the skill's step 3, in the task folder or a scratch directory.
   Delegate a check that needs its own session, as [dispatch](../references/dispatch.md) says.
   Write what ran, on which commit, and its output or the path to it to `evidence/check.md`.
   When a principle ruled the idea out, write `skip: ruled out by <principle>` instead.
   Artifact: `evidence/check.md`
3. Give the skill's step 4 verdict in `report.md`, built from both files.
   For build or change, put the task line the human can start from under `## Follow-ups`.
   For drop, put the fact that decided it under `## Remember`, so the idea does not come back without new evidence.
   Apply the **unslop** skill.

**Reply:** the skill's reply, and the task line when there is one.
