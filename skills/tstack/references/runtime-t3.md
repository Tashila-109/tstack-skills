# T3 runtime

Use this when you run in a T3 Code thread: the `t3-code` MCP tools are available and `t3_thread_list` returns a `currentThreadId`.
[dispatch.md](dispatch.md) owns the verbs, seats and depth.
This file owns the calls.
The calls were measured on T3 Code (Nightly), 2026-10-05, and checked against T3's source on 2026-10-28.
Moving a lead with `t3_worktree_handoff` ran live on 2026-10-14.
On 2026-10-29 these ran live on a trial project: launches with a `clientRequestId`, including a retry that returned the same thread; delegated workers and their completion wakes; a failed seat stopping for the human; worktree-isolated arena candidates; PR linking, watching and unwatching with the `pr-state` loop; and an autopilot-full coordinator that pinned its thread, launched two leads, took their `queue` reports, armed a heartbeat and deleted it by its `scheduledTaskId`, merged under its grant, and archived the leads.
On 2026-11-01, on T3 Code 0.1.6-nightly.20261031, `html_preview` drew a chart page from `chart.mjs render --theme t3` in the thread's dark and light colors with no console errors, and `html_render` showed it.
On 2026-11-03, on T3 Code 0.1.7-nightly.20261103.4119, a lead ran the charting playbook live on a trial project. It ran `chart.mjs check`, a verify worker reviewed the citations, the lead rendered and showed the `--theme t3` page, and a chart committed in a PR passed `stale` until a cited file changed.
On 2026-11-02 a heartbeat run fired live in a coordinator's thread, an hour after the human interrupted its program, and the coordinator then deleted it.
That run's T3 version was not recorded, so a heartbeat run still needs a live run on a recorded version before it counts as measured.
The surface tools, history, hold and worker cancellation follow T3's own tool definitions, and have not yet run in a live task.
On 2026-12-25, on T3 Code 0.1.18-nightly.20261224.6746, `orchestrator_capabilities` answered `search` and `refresh`, and an async `delegate_task` returned a `next` that says to end the turn, and its completion woke the caller.
On the same day this file was checked against T3's source at commit 75f4e27f75b6, which that build was made from.
On 2026-12-28, on T3 Code 0.1.19-nightly.20261228.6924, these ran live on a trial project: a lead handing its task to a fresh lead, a session the human started taking a task over while the earlier lead's worker ran, and a coordinator replaced while its two leads ran.
Each one moved its heartbeat, and the replaced lead woke on its worker's completion, read `lead.txt` and changed nothing.
Unless a line names the date and version it was measured on, read it as taken from that source and not yet run live.
On 2026-12-29, on T3 Code 0.1.19-nightly.20261228.6952, a one-time `schedule_task` was moved to a new time by its ID and then woke its own thread on time, T3 still listed it while it ran, and T3 refused a time that had already passed.
No lead or coordinator has set a one-time wake in a live task yet.

`tstack.mjs` means `node <tstack skill directory>/scripts/tstack.mjs`.

## Facts to rely on

- Your own thread ID is `currentThreadId` in `t3_thread_list`.
- `t3_thread_launch` starts the new thread in its caller's runtime and interaction modes, and refuses a broader mode than the caller's.
  When the seat's provider does not support the caller's mode, T3 steps the thread down to a narrower one, so it may ask for more approvals than its caller does.
  T3 runs the project action on worktree create only when the asking thread has Full access and is not in Plan mode, so otherwise a per-project install would leave the new worktree with no skills.
  So without both, when the primary checkout has a `skills-lock.json`, do not launch: use the refused-launch fallback in [launch-lead](#launch-lead), whose New worktree thread runs that action.
  Pass a `clientRequestId`, and after an error or a lost response, look the thread up with `t3_thread_list` and that `clientRequestId`, or retry with the same key.
  A lookup that finds nothing can mean the launch is still in flight.
- T3 starts a top-level thread only when the human asked for a new thread.
  A coordinator's leads and a lead's handoff are that ask, because the human asked for the program or the handoff.
  A worker is never a new thread: it is a `delegate_task`.
- A launched thread does not wake its caller by default, so a lead reports by sending a message.
  `notifyOnCompletion: true` wakes the caller once, after the thread's first run and the workers it started have ended, and T3 calls it best effort.
  Set it only when you must act on that one result, and never in place of a lead's reports.
- `t3_thread_send` with mode `auto` starts an idle target, steers a busy target's turn, or queues.
  Mode `queue` waits for the busy turn to end and starts an idle target at once.
  Always send with `queue`, so a report arrives as a turn of its own.
  T3 refuses a send to a target that runs with broader modes than the sender's.
  The result's `delivery` says `started` or `queued`, and its `runId` names a queued message.
  Before you send the same message again, call `t3_queue` with `action: "list"` on the target thread, and `action: "read"` with that `runId` as `queuedRunId`.
  A queued message arrives on its own unless the target's queue is held, such as after the human stopped that thread, so edit or cancel it there instead of sending a duplicate.
  When the queue is held, tell the human which thread needs them.
  Never use `promote_to_steer` for a report, because it steers the running turn.
- With a per-project install, a new T3 worktree gets the skills only through the project action that `tstack-setup` asks the human to add.
- `t3_worktree_status` says whether your thread is bound to a worktree.
  `t3_worktree_handoff` moves an unbound thread into a new worktree, keeps the conversation, and resumes the task there in the next turn.
  Its result says whether that turn was scheduled or skipped.
- Call `orchestrator_capabilities` once in each thread before that thread's first `delegate_task`, and again only after an error or a provider change the human names.
  A coordinator's check does not cover a lead's thread, so each lead checks in its own.
  T3 returns a short model list for some instances, with `omittedModels` counting the rest, and its `search` input finds up to eight matches, so search for the exact model ID.
  When `check-seats` reports an incomplete catalog, save `orchestrator_capabilities` with `search` set to each model it names, and run `check-seats` again with the unfiltered result first and every search result after it.
  After a provider error, save a fresh result with `refresh: true` and start the set again.
- A native subagent of your own harness serves a foreground worker on your own provider and model with no settings beyond yours.
  Every tstack worker runs in the background with `mode: "async"`, and T3 sends a background worker through `delegate_task`, so every seat uses it, `inherit` included.
- Leave out `runtimeMode` on `delegate_task`, so the worker inherits yours.
  T3 steps the worker down when its provider does not support your mode, and then, as in any narrower mode, it pauses for the human's approval.
  T3 refuses a broader mode.
- A delegated worker runs in its parent's checkout, unless it was delegated with `isolation: "worktree"`.
  Its completion wakes the parent as a new turn, and the wake carries the worker's final message when it fits.
  A running delegate's `next` says to go on with other work and end your turn when none is left: do that, and never poll it.
- Seats come from `tstack.mjs seat`.
  A `+fast` seat sets `fastMode` on a Claude model and `serviceTier` `priority` on a Codex model, which T3 Code 0.1.12-nightly.20261121.5038 offered on 2026-11-21.
  That T3 listed each option's choices as `values`, and `check-seats` reads that shape and the older `options` one.
  On T3 Code 0.1.18-nightly.20261224.6746, 2026-12-25, `claude-opus-5-6` offered no fast option, while `claude-opus-5-5` and `claude-fable-5-2` did.
  A launch takes `modelSelection: { instanceId, model, options }`.
  A delegation takes `target: { providerInstanceId, model, options }`.
  The seat output uses `providerInstanceId`, so rename it to `instanceId` for a launch.
- Grok runs on the `cursor` instance, which T3 shows as Grok Build, and the `grok` instance is retired and runs no task, measured on that same build.
  Option IDs on `cursor` differ by model: effort is `reasoning_effort` on `grok-4.7`, `effort` on `grok-4.6` and `reasoning` on `gpt-6.2-sol`.
  The `t3 instances` line holds one effort option per harness name, so give a second model there its own name, such as `grok46=cursor/effort`.
- A seat without `+fast` leaves the fast option unset, so T3 keeps a value the caller or the human's saved settings carry for that model, and otherwise the model's own default.
  Grok is the exception: T3 lists fast as the default on `grok-4.7`, but its Grok adapter sends fast off when nothing sets it.

## Lead

### Your thread

The human opens a thread for each task and talks to you there.
A thread opened in New worktree mode already runs in its own worktree, on a branch T3 named, so intake's checkout check passes.
The worktree belongs to T3.
Never delete it yourself.

Your address in `lead.txt` is your `currentThreadId`.

To stop an earlier lead's wakes when you take its task over, use each thread ID on the `taking over from:` line of `lead.txt`.
When one is unknown, search for the task ID with `t3_thread_search`, and ask the human which thread it was when that does not settle it.
Then, for each thread:

1. Read that thread with `t3_thread_read`, whose `worktreePath` is also the task's checkout.
   When it still runs, tell the human.
2. Send it `lead <id>: I took this task over. Change nothing in it, even when a worker finishes.` with mode `queue`, because its workers' completions still wake it.
   When T3 refuses the send because that thread runs with broader modes than yours, ask the human to send that line there, and go on only when they say they did.
   Then wait with `t3_thread_wait` until the turn that line starts has ended, which also waits out any turn before it.
3. When `<home>/tasks/<id>/heartbeat.txt` exists, find the schedule it names with `list_scheduled_tasks`, put its interval and prompt in the handoff file, then delete it with `delete_scheduled_task`, then that file.
4. Call `unwatch_pull_request` with each PR's `url` and the earlier `threadId`.
5. No worker it left running wakes you, so wait on each one with `t3_thread_wait`, the worker's `threadId` and `untilDelegatedWorkSettled: true`, and wait again on a timeout.

### launch-lead

A coordinator uses this to start each lead, and a lead uses it to hand off its task to a fresh thread.
A lead moving its own ship task out of the primary checkout uses [Moving your own task](#moving-your-own-task) instead.
When the launch is refused, ask the human to open a thread in New worktree mode and send the launch block as its first message, then stop.
A coordinator adds one line under that launch block: `First send the coordinator report <id>: thread <your currentThreadId>.`, and writes that thread ID to `<home>/tasks/<id>/lead.txt` when the report arrives.
For a refused handoff, ask instead for a thread in the lead's existing worktree, at its path on its current branch, so the replacement keeps the branch and any uncommitted work, and never for a new worktree.

1. Run `tstack.mjs seat "lead <playbook>" --runtime t3 --task <id>`.
   A coordinator also checks that the seat's instance lists its own runtime mode under `runtimeModes` in `orchestrator_capabilities`, when it lists any.
   When it does not, T3 would step the lead down, and a lead in a narrower mode than its coordinator cannot send it a report, so ask the human for another seat for that lead.
2. Pick the base:
   - a base the human or the brief names;
   - otherwise, for an item that builds on another item, such as in autopilot-stack, or on commits not yet pushed, that local branch, with `startFromOrigin: false`;
   - otherwise, for independent work, the default branch on its remote, such as `origin/main`, with `startFromOrigin: true`, or the local default branch with `false` when the project has no remote.
     Take the remote from `git remote`: the only one, or with several, the one the local default branch tracks, `git for-each-ref --format='%(upstream:remotename)' refs/heads/<default>`.
     When there are several and that prints nothing, ask the human which remote to use.
     Take that remote's default branch from `git rev-parse --abbrev-ref <remote>/HEAD`, after `git remote set-head <remote> --auto` when that ref is missing.
     Use the local default branch with `false` only when `git remote` prints nothing.
3. Call `t3_thread_launch` with:
   - `title`: `<id> lead`
   - `workspaceStrategy`: `{ "type": "worktree", "baseRef": "<base>", "branch": "task/<id>", "startFromOrigin": <from step 2> }`;
     for a handoff, `{ "type": "existing_worktree", "worktreePath": "<the lead's worktree>" }`, with no `branch`, because T3 may have named the branch itself and reads it from the checkout, and skip step 2
   - `modelSelection`: the seat, with `providerInstanceId` renamed to `instanceId`; leave it out for `inherit`
   - `message`: the launch block from dispatch.md; a coordinator sets `coordinator:` to its `currentThreadId`, and a lead moving its own task leaves that line out
   - `clientRequestId`: `<id>-lead`, or `<id>-lead-<n>` for the nth handoff
4. A coordinator writes the returned `threadId` to `<home>/tasks/<id>/lead.txt` at once, launches every other lead that can start now, and then ends its turn, because the leads' reports arrive as new turns.
   A lead handing off its task gives the human the `link` the launch returned, copied exactly, and stops.
   Cite any other thread to the human by its `link` too, never by a bare ID.

### Moving your own task

When intake finds you in the primary checkout, move this thread instead of starting another.

1. Call `t3_worktree_status`.
   If it reports a worktree, you are already out of the primary checkout, so go on with intake.
2. Tell the human, in this turn, that the thread is moving to the worktree on `task/<id>` and that work goes on there by itself, or once they send any message if it does not.
3. Call `t3_worktree_handoff` as the last action of the turn, with `branch`: `task/<id>`, `baseRef`: the primary checkout's current branch, and `startFromOrigin`: `false`.
4. T3 starts the next turn in the worktree.
   In that turn, run `git rev-parse --git-dir --git-common-dir` and confirm the two paths differ.
   With a per-project install, also confirm this skill's directory exists in the worktree, and when it does not, ask the human to run the project action that installs it.
   Then follow [Lead](../SKILL.md#lead).

### report and decide (a coordinator's lead)

Send with `t3_thread_send`: `{ "threadId": "<the coordinator's thread, as dispatch's report verb says>", "message": "...", "mode": "queue", "clientRequestId": "<id>-lead-<n>" }`.
Start the message with `report <id>:`, `decision <id>:` or `handoff <id>:`.
For a decision, end your turn after sending, and wait for the coordinator's answer.

### notify (another task's lead)

Send with `t3_thread_send`: `{ "threadId": "<the other lead's thread>", "message": "from <id> lead: ...", "mode": "queue", "clientRequestId": "<id>-notify-<n>" }`.

### delegate

1. Run `tstack.mjs seat "<role>" --runtime t3 --task <id>`.
   A panel prints one line per seat.
2. Write each worker's brief, per dispatch.md.
3. For each seat, call `delegate_task` with:
   - `task`: the filled worker preamble
   - `target`: the seat line; leave it out for `inherit`
   - `title`: `<id> <name>`
   - `role`: the closest of `implementation`, `research`, `review`, `design`, `test` or `general`
   - `mode`: `async`
   - `clientRequestId`: `<id>-<name>-<round>`, where round 1 is the first brief and each fix round, or restart of a worker you stopped, adds one; keep it stable when you resend the same request, because T3 answers a repeated key with the earlier task
4. When every independent worker is launched, do the work you have that needs none of their results, then end your turn.

### collect

Each completion wakes you with the worker's task ID and, when it fits, its final message, which is its verdict line.
Read the worker's result file.
Call `task_status` with the `taskId` only when the wake did not carry the final message.
When a result's `executedModel` names another model than its seat, say so in your report.
When the human asks you to wait on a thread, call `t3_thread_wait` with its `threadId`.
With no `runId` it waits on the latest run, and `untilDelegatedWorkSettled: true` also waits for that thread's own workers and names the run with its answer as `resultRun`.
On a timeout with `next`, follow `next` and end your turn, and on one without it, wait again.
A fix round or a re-review is a new `delegate_task` with consolidated scope, never a message to the finished worker.
When the human asks to keep working with one reviewer, send to that worker's `childThreadId` with `t3_thread_send` instead, even after it finished.
Give that round its own brief and result path, and when the send returns a new `taskId`, follow that one, because the old task still shows its old result.
When a worker's thread waits on a question, read it with `t3_pending_request` and answer only from the brief or the human's words.
An approval is always the human's.
To stop a running worker, call `task_cancel` with its `taskId`, never `t3_thread_interrupt`.
A cancel is a request, and it also drops the worker's completion wake, so call `t3_thread_wait` after it, with the worker's `childThreadId` and `untilDelegatedWorkSettled: true`.
The worker has ended when that wait returns with `timedOut` false.
On a timeout, wait again at once, because nothing else wakes you when it stops.
When it has not ended after five minutes, keep the checkout and its locks, tell the human which worker will not stop, and ask them for a message to check again.

### A candidate that needs its own checkout

Arena and swarm candidates that must build or run code need their own worktree, and T3 makes one for each:

1. Commit what the candidates start from, because an isolated worktree starts from your last commit and leaves uncommitted edits out.
   In a project folder that holds several repositories, a sibling repository starts from the branch with the same name as yours, and otherwise from its own default branch, or its current checkout when T3 cannot find that.
   So commit in every repository the candidates use, and before you compare results, check the commit each candidate started from in each one.
2. Record `git status --porcelain` in your own worktree.
3. Delegate each candidate as [delegate](#delegate) says, with `isolation: "worktree"`.
   Its brief's SCOPE says it works in its own new worktree, and its SKILLS name each `SKILL.md` by absolute path in your checkout, because a per-project install may be missing from the new worktree.
4. After you collect it, read the candidate's `worktreePath` and `branch` with `t3_thread_read` on its child thread, and take what you need from that branch.
5. Confirm `git status --porcelain` in your worktree is unchanged.
   An unchanged status shows no stray edit is left, but not that the candidate never wrote there, so also read the candidate's result for any path outside its own worktree.

T3 owns those worktrees and names their branches.
Never delete one yourself.

Design sketches that only write files need no worktree: give each candidate its own directory under `<home>/tasks/<id>/evidence/`.

### Opening and watching a PR

When T3 lists the `pull_request_*` tools, use them, not `gh`, for each PR step a playbook names that they cover, unless the human asks for `gh`:

| A playbook says | On T3 |
| --- | --- |
| `gh pr create` | `pull_request_create`, which pushes your branch, opens the PR and links it to your thread |
| `gh pr list` | `pull_request_list` |
| `gh pr view` | `pull_request_read`, whose `headSha` the review and merge tools need; review threads and other details come only from the sections you name in `include`, a page at a time, so follow each cursor; a thread with `moreComments` true, or a result with `truncated` true, is still incomplete after the last page, so read the rest with `gh api` before you act on it |
| `gh pr edit`, `gh pr ready`, `gh pr close` | `pull_request_update` |
| `gh pr comment`, or a reply to or resolve of a review thread | `pull_request_respond` |
| `gh pr merge <pr> --match-head-commit <sha>` | `pull_request_merge` with `expectedHeadSha` set to that SHA, and the brief's method |
| a failed check's log or a rerun | `ci_logs` and `ci_rerun` |

`tstack.mjs pr-state` still gives the verdict, and it needs `gh` installed and logged in, which `preflight` checks.
T3's own PR summary cannot replace it, because its head and base distance can be empty and its check and thread lists can be cut short.
When `pr-state` cannot run, tell the human the PR has no verdict, and do not merge.
Use `gh` for anything the tools do not cover, such as `--attach` on images, a reaction, or `gh pr update-branch`.

When you create a PR any other way, take one over, or push to one, make your next call `link_pull_request` with its full `url`, or `link_pull_requests` with every layer of a stack as `urls`.
If linking fails, or the result lists any `invalidUrls`, tell the human.
Do not link a PR you only read or review.
When T3 lists `link_issue`, call it for each tracker issue you take on or file.
A linked PR shows beside your thread, and T3 can settle the thread when it merges.

Watch while the PR waits on something that will happen without you, such as running checks, a review, or the human's approval, or when the human asks you to monitor it.

1. Handle the review threads already on the PR, because a watch wakes you only on new ones.
2. Push every fix, then run `tstack.mjs pr-state <pr number>` once, without `--wait`.
3. Act on a verdict that is not `WAITING` as the babysit playbook says.
   When the human asked you to monitor the PR, go on to step 5 even on `READY`.
4. On `WAITING`, first do what the wait needs from the human or a schedule.
   On `WAITING review-required` or `WAITING approval`, tell the human the PR waits on their review or approval.
   On a `WAITING` that no watch event ends, do what the paragraph on settle windows below says.
5. When a watch is already armed, end your turn.
   Otherwise call `watch_pull_request` as your last call, with the PR's `url`, and with `until: "merged"` when you will act on the PR after its checks, such as answering a review or merging under a grant, then end your turn.
   `until` sets how long the thread shows as working, not how long the watch lasts: the default `checks` until checks finish, and `merged` until the PR merges, closes or is unwatched.
   The watch itself stays on either way, so a review that lands after green checks still wakes you.
   Read the watch's result before you end your turn, because the PR can change between step 2 and the watch.
   No wake comes for a `checksState` that is already final.
   On `passing`, go on from step 1 now.
   On `failing`, call `unwatch_pull_request`, then go on from step 1, so you push the fix first and watch after it.
   When its `state` says the PR already merged or closed, nothing is watched, so push nothing more, tell the human, and end your turn.
6. On each wake, start again at step 1.
   A wake is news, not a merge decision.
7. When you stop, hand the PR back, or the PR merges, call `unwatch_pull_request`.

The watch lasts across pushes and past green checks, whatever its `until`, so never call `watch_pull_request` again on a wake, unless its last wake said it stopped or you unwatched it.
It wakes you on a failed check, passing required checks, the other checks settling, checks awaiting approval, no checks reported for 15 minutes on a host that always reports them, a new comment or review from another account, a conflict or a rebase the host requires, a removal from the merge queue, and once on a merge or close that you did not make.
It skips some bot acknowledgements, and it never wakes on the base moving ahead without a conflict, or on review bots going quiet.
After ten wakes in a row for comments only, it stops waking and that wake's text says so, so arm it again only when the PR still waits.
T3 ignores comments and reviews from the account it reads with, so a human who reviews with that account must send you a message, and only a top-level thread can watch, so a worker never watches.

`pr-state` holds `WAITING` through a review bot's settle window, and no watch event marks the end of that window.
When the only wait left is one no watch event ends, such as a settle window, `bot-review`, or mergeability GitHub has not computed yet, and the human agreed to check-ins, set a [one-time wake](#one-time-wake).
Set it even with a heartbeat armed, because an hourly one can leave a finished PR waiting for up to an hour.
Otherwise tell the human which wait is left and that any message from them makes you check again.
Never loop or sleep in your turn, and never read silence as ready.

Because the watch never wakes on a moved base, a `READY` can go stale while the PR waits on the human.
`pr-state` compares the head with the base on every read, so start every wake at step 1, even a wake for a comment you need not answer.
The router's [Finish](../SKILL.md#finish) runs `pr-state` once more before the merge, so a base that moved after the last wake still shows as `BLOCKER base-moved`.
Never arm a timer to poll the base.

An approving `pull_request_review` needs `expectedHeadSha`, the `headSha` from the `pull_request_read` you reviewed, and T3 refuses it when the head has moved.
`pull_request_merge` with `stack: true` merges every open layer below the PR too, so pass it only under a grant that names each of those PRs.

When T3's review guides are on, `write_pull_request_guides` with `{ "pullRequests": [{ "url": "<PR URL>" }] }` starts a run that writes a reviewer's tour of the change into the PR's Guide tab, for up to 20 PRs at once.
Read the result with `read_pull_request_guide`.
It fails when guides are off, which changes nothing else.

### After the merge

Leave your thread for the human to archive.
With `pr` delivery, T3 can settle it when the linked PR merges, if the human has automatic settling on and nothing in the thread still runs or waits.
T3 removes a merged worktree only when the project's storage settings say so and its own safety checks pass.
Otherwise the worktree stays for the human.

### A secret only the human has

Use access you already have first.
For a password, token or code only the human can give, call `request_secret` with a `label` and a `reason`, and never ask for it in chat.
It returns a one-use `secretRef` for a T3 tool, or with `delivery: "file"` the path of a file to read inside the one command that needs it.
Keep the value out of chat, briefs, decisions and evidence.

### A background command you wait on

A shell command or monitor that still runs when your turn ends does not show the thread as working.
When T3 lists `t3_background_wait`, call it with the command's `taskIds` first.
When only the human can end the wait, tell them what you need and add `needsUserAction: true`, or leave that out if T3 refuses it.
Clear a mark you no longer need with `waiting: false`.
It marks the thread and wakes nothing, so never use it for a worker, a dev server or a PR.

## Coordinator

Start with Full access and outside Plan mode, so your leads launch with it and their worktrees run the project action that runs on worktree create.
A supervised coordinator can launch leads too, but its leads ask the human for each approval, and with a per-project install it launches them as [Facts to rely on](#facts-to-rely-on) says.
A coordinator that replaces another runs in the same mode as the leads it takes over, because T3 refuses their reports to a thread with broader modes than theirs.
When yours is broader, change nothing, and ask the human for a thread in the leads' mode.
Pin your own thread with `t3_thread_organize` and `{ "action": "pin" }`, so T3 never auto-settles it.

### Talking to a lead

Send with `t3_thread_send`: `{ "threadId": "<lead>", "message": "...", "mode": "queue", "clientRequestId": "<id>-coordinator-<n>" }`.
To see where a quiet lead is, read it with `t3_thread_read` or check its run status in `t3_thread_list`.
Never steer or restart a lead to check on it.

### hold

Call `t3_thread_interrupt` with the lead's `threadId`, then send `hold <id>: <the human's words>` with mode `queue` and a `clientRequestId`, which starts the now idle lead at once.
Leave out `stop: true`, because it also holds the lead's queued messages, so your hold would not arrive.
When the interrupt returns `interrupt_requested`, the turn may still be ending, so the hold can arrive as `queued` and start once it ends.
The lead stops its workers and answers `report <id>: held`, and it counts as held only when that arrives.
When it does not, or the lead's queue is held, tell the human which lead needs them.
When the send is refused because the lead runs with broader modes than yours, tell the human to hold that lead in its own thread.
To release it, send `release <id>:` with mode `queue`.

### After the merge

Archive the lead's thread with `t3_thread_organize`.
The worktree follows the lead's rule above.
Never delete a T3 worktree yourself.

## Heartbeat

T3 keeps `schedule_task` for a schedule the human asked for, so arm a heartbeat only on the human's yes.
Ask with the other questions you put to them before unattended work or an autopilot program starts, such as "Should I check in every hour while you are away, and once more when a PR's wait for review bots ends?".
When the human leaves in the middle of a task, offer it in your reply and go on without waiting for the answer.
Without a yes, the wakes are your workers' completions, your leads' reports, the PR watch and the human's messages.

On a yes, call `schedule_task` with `schedule: { "type": "interval", "everyMs": <ms, at least 60000> }`, a `title` that names the task or program, and the prompt below.
Each run posts that prompt into your own thread, after a busy turn ends.
At once, write the `scheduledTaskId` it returns to `<home>/tasks/<id>/heartbeat.txt`, or to `<home>/autopilot-<name>-heartbeat.txt` for a program.
Then tell the human when the next run is.

A lead's prompt, with every `<...>` filled in:

```text
tstack heartbeat for task <id>, until <predicate>.
Run node <path to tstack.mjs> status <id>.
If its lead line names another thread than yours, that lead owns the task: end your turn and change nothing.
If the human stopped or interrupted you and has not since told you to go on, or status shows the task held, a hold requested, or the task closed, call delete_scheduled_task with the ID in <home>/tasks/<id>/heartbeat.txt, delete that file, and end your turn.
Otherwise collect each finished worker that status lists and you have not read, then check the predicate.
```

A coordinator's prompt names its program and runs `status` with no ID.
It deletes the schedule the same way when the human stopped or interrupted the coordinator and has not since told it to go on, or the program is held or its queue has ended, and otherwise runs the program playbook's check-in.
The prompt carries the delete because a human interrupt ends your turn without giving you another one to delete the schedule, and a schedule outlives a stop and would start the work again.
Delete it the same way when the lead reports done, the predicate or the away grant you armed it for ends, the program's queue ends, or the human stops you.
When the human releases a hold, keep the recorded heartbeat when `list_scheduled_tasks` still shows its ID. Otherwise arm a new one and write its ID file only when they had agreed to one and what it was for is still open.
The project holds other scheduled tasks, so never delete one whose ID you did not record.
`run_scheduled_task_now` with its ID as `taskId` runs it once, and only the turn that follows proves it posts what you expect.

### One-time wake

The human's yes to check-ins also covers a one-time wake for a PR wait that no watch event ends.
A coordinator's lead has that yes when its brief says the human agreed to check-ins.

Call `schedule_task` with `schedule: { "type": "once", "runAt": "<time>" }`, the title `tstack wake <id> PR <number>`, and the prompt below.
For `runAt`, use the time that a `settle` or `bot-review` verdict gives after `until`, and two minutes from now for mergeability.
A new push, comment or review moves that time, so keep one wake for each PR: when `list_scheduled_tasks` still shows one under that title whose `boundThreadId` is your thread, pass its ID as `scheduledTaskId` with the new `schedule`.
Never move one bound to another thread, because it would still wake that thread, so set your own.
T3 refuses a time that has already passed, so when the call fails, run `pr-state` again now and act on its verdict.
When the PR still waits and a second call fails too, tell the human which wait is left and that any message from them makes you check again.
Write no ID file for it, because it runs once and its prompt checks who owns the task before it does anything.

```text
tstack one-time wake for task <id>, PR <number>.
Run node <path to tstack.mjs> status <id>.
If its <lead or coordinator> line names another thread than yours, end your turn and change nothing.
If the human stopped or interrupted you and has not since told you to go on, or status shows the task held, a hold requested, or the task closed, end your turn.
Otherwise run pr-state on the PR again and act on its verdict.
```

Fill in `lead` when you are the task's lead, and `coordinator` when you run its program.

## Proving on the real surface

When browser access is on for the project, its sessions have T3's browser tools, a delegated worker's included.
Device access gives the simulator tools the same way, on a machine with device support.
When the tools the proof needs are missing, say so.
T3 allows the browser tools only when the current request asks for browser work or names a page or tab.
So use them, or the simulator, when the human's request or the brief written from it asks for a check in the app, and a project's `verify-*` skill alone is not that request.
"Full stop" and "full send" are that request, because each asks for the test methods the proof needs, as [proof](proof.md#permission-to-test) says.
Otherwise, when the proof needs the app and the request does not say so, ask the human once, at intake when you can already tell.
For a web UI, switch to another browser driver, such as one a verify skill names, only when the tools are absent, `preview_open` says the browser is unsupported, the human asks, or two preview calls fail on one step, and quote the error when you switch.
For a simulator, always use the device tools, even when a verify skill or a brief names another driver such as `xcrun simctl`, `idb` or `adb`.
Drive a device another way only when the human explicitly asks.
Those commands stay fine for builds, installs, logs and what `agent-device` cannot do.

- A web UI: call `preview_status` first, and use only your own tab or one nobody claimed, never a tab the human controls.
  Workers that share a session each open theirs with `reuseExistingTab: false` and pass its `tabId`.
  With no such tab, call `preview_open`, then `preview_navigate` with `{ "target": { "kind": "environment-port", "port": <dev server port> } }`.
  Drive it with `preview_act`, whose `action` is `click`, `type`, `press`, `hover`, `select`, `drag`, `upload` or `scroll`, and `preview_wait_for`, and read it with `preview_snapshot`.
  T3 0.1.9-nightly.20261111 offered these on 2026-11-12, in place of the separate click, type and press tools.
  Prefer the snapshot's locators to coordinates.
  Before you reply, close each tab you opened with `t3_preview_close` and its `tabId`, unless the human asked for it or uses it.
- A simulator: call `device_list` unless your brief gives them, then `device_open` with the `hostId` and, as `deviceId`, the `id` it lists, which returns the `agent-device` command for that device.
  Run `open <app>` with that command before any snapshot, screenshot or input, drive the app with it, and look at the screen with `device_screenshot`.
  After a stale selector or a rejected input, look again and try another way with the same command.
  When two inputs that were delivered have no effect, report it and go on with the other checks.
  On any other failure, quote the error and follow its advice once, and if it still fails, tell the human and stop.
  Never reuse or close another session's device, and call `device_close` only on the session you opened.
  A lead that delegates device work passes the `hostId` and `deviceId` and tells the worker to use `device_open`.
- Evidence: `preview_snapshot` with `save: true` returns a screenshot's path, `preview_recording_stop` returns the path of the recording `preview_recording_start` began, and `agent-device screenshot <path>` saves a simulator's screen.
  Copy each file into the task's `evidence/` folder, or the path your brief names, and cite that copy.

## Showing a visual

To show a chart, a comparison or an evidence page in a thread, follow the [t3-visual skill](../../t3-visual/SKILL.md), which owns `html_preview` and `html_render`.

## History

T3 keeps every thread in the project, a delegated worker's included.
Where a skill reads chat history or transcripts, find threads by topic with `t3_thread_search`, list them newest first with `t3_thread_list`, and read one with `t3_thread_read`.
`t3_thread_search` covers one project, the calling thread's or the `projectId` you pass, so search once per project from `t3_project_list` when the work spans projects.
It searches active threads only, skips delegated workers, and is not exhaustive.
To find every worker, page through `t3_thread_list` with `includeSubagents: true`, once as it is and once with `archived: true`, then read each by its ID.
`t3_thread_read` returns the latest page, oldest item first.
To look back past a compaction, read your own thread the same way.
Bound each read with `maxCharsPerItem`, and page back with `beforePosition` set to the `earlierPosition` it returns, or read from the start with `afterPosition: -1` and go on with the `nextPosition` it returns.
Expand one item with `itemId` and `textOffset` only when it matters.

## Worktrees in use

A worktree is in use while a T3 thread is bound to it, whatever `worktree-audit.sh` says.
`t3_thread_list` does not return a thread's worktree, so page through it with `includeSubagents: true`, archived threads too, and read each thread's `worktreePath` from `t3_thread_read`.

## Worker

Never call `delegate_task`, `t3_thread_launch`, `t3_thread_send` or `watch_pull_request`.
Your final message is your verdict line, which reaches your lead in its completion wake.
The [worker preamble](worker-preamble.md) gives the one line T3 wants after it when your brief had you act on a PR.
