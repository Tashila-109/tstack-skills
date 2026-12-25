# Visuals

Read this before you put a plan, a finished change or a scout's answer to the human.
It says when you owe the human a page and what the page holds.
[t3-visual](../../t3-visual/SKILL.md) owns how to build, preview and show one.

## Which page

| When | File under the task folder | What it shows |
| --- | --- | --- |
| A design or spec gate, or a phase list the human will read | `evidence/pages/design.html`, `spec.html` or `plan.html` | what will change for users, how it works today and how it would work, the phases in order with what proves each one, the options with your pick, and what you need answered |
| Finish of a ship task | `evidence/pages/change.html` | what changed for users, before and after screenshots of each changed screen, where the change is in the code, the proof table, and what the human must decide |
| Finish of a scout | `evidence/pages/answer.html`, or the chart itself for a charting task | the answer as a picture: the path a request takes, the ranked options, or the numbers |

Show what exists at that point and leave the rest off, such as phases at a design gate or a proof table before there is a proof.
A status question gets the pictures the **ketchup** skill asks for, not a page from this table.

## Make it worth opening

- Start from [page.html](../../t3-visual/page.html), keep the sections this page needs, and delete the rest with its `TEMPLATE` comment.
- Put what changes for the human first and the code last.
- Draw what connects, such as a flow or a dependency, with the [chart skill](../../chart/SKILL.md).
  Put what compares in a table, and screenshots side by side.
  A paragraph belongs in the reply.
- For the code, group the diff by what each part does instead of listing files.
  Lead with the part that carries the idea, then what connects it, and give mechanical edits one line together.
  Mark the parts that need a careful read, and say why.
- Take line counts from `git diff --numstat <base>...<head>`, and leave them off a part that shares a file with another part.
  Take verdicts from `evidence/verify.md`, and phases from the document, never from memory.
- The page says nothing its source document does not say.
  A gate's page names the document and its commit or hash, because the human grants the document and not the page.
  Build the page again when the document changes, before you ask.

## Show it

1. On T3, preview and show the page as t3-visual says.
   On another harness with a tool that draws a page or a diagram in the conversation, use that tool.
   Otherwise give the file's absolute path.
2. Show the page before you ask for the decision it supports.
   Do not show it again at Finish when it has not changed since.
3. Say the outcome and the question in the reply too, so the human can act without opening the page.

Upload a page to a hosted service only when the human asks, even when the link would be private, because it can hold their code.
When the human names another visual tool, such as a plan or diagram skill they installed, use it instead of the template, and keep what it writes under `evidence/pages/`.
For a gate or a phase list, the page's own file then holds `skip: shown as evidence/pages/<file>, for <commit or hash>`, naming the version of the document the visual shows.
`check` looks for both.
Update the visual before you change that version.
Show it the way that tool does.
On T3, put a picture the tool only saves to a file, such as an SVG, into an HTML document first, because T3 shows nothing else.
When the tool shows its visual only with your final reply, ask for the decision in that same reply.
A lead that a coordinator launched skips the phase list page, because nobody reads its thread.
It gives its other pages by absolute path in its `decision` or `report` message, and the coordinator shows them.

## When to skip it

Skip the page when a few lines of reply say everything and no screen changed.
For a gate or a phase list, write `skip: <reason>` in the page's file.

`report.md` has one line above `## Remember` for the page you show at Finish: `Visual: evidence/pages/change.html`, or `Visual: none, <reason>`.
Copy a chart that lives in the repo into `evidence/pages/` first, because the line names a file in the task folder.
A task that ends on a page the human already answered, such as an approved spec or a denied design, writes `Visual: none` with that reason.
`tstack.mjs check` refuses a page that is blank or still has the template's comment, a gate's page that does not name the version its latest decision asks about, and a report without its one `Visual:` line.
