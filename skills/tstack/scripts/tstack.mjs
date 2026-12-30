#!/usr/bin/env node
// tstack: the facts tstack-skills keeps on disk. No dependencies; runs on Node 20+ or Bun.
//
//   node tstack.mjs home
//   node tstack.mjs brief <id> --playbook <name> --goal <text> --finish <text> [--kind ship|scout] [--delivery local-only|pr]
//                         [--design <link or path>] [--acceptance phase|branch] [--push stage|word] [--merge squash|merge|rebase]
//   node tstack.mjs check <id> [--through <step>] [--head <sha>]
//   node tstack.mjs backlog <id>
//   node tstack.mjs status [<id>]
//   node tstack.mjs seat <role> --runtime t3|herdr|standalone [--task <id>] [--cross <model> [--avoid <model>,...]]
//   node tstack.mjs check-seats <saved orchestrator_capabilities result> [<saved search result>...] [--task <id>]
//   node tstack.mjs preflight [--runtime t3|herdr|standalone] [--task <id>]
//   node tstack.mjs lock <name> --task <id>
//   node tstack.mjs unlock <name> --task <id>
//   node tstack.mjs pr-state <pr number> [--wait <seconds, at most 540>]
//   node tstack.mjs exclude [--project-skills]
//   node tstack.mjs link-skills <worktree>
//
// Exit 0 on success, 1 on a refusal (the reason is on stderr), 2 on a usage error, 3 on anything unexpected.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, linkSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL_DIR = dirname(dirname(fileURLToPath(import.meta.url)));
const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const GRANTED = /^##\s+Answer\s*\n+\s*granted\b/im;
const DELEGATED = new Set(["evidence/dispatch.md", "evidence/fix.md"]);
// A step that delegates only on some paths, such as modernize's rework: held like a fix unless it has a skip: line.
const MAYBE_DELEGATED = new Set(["evidence/rework.md"]);
const RESULT = /\bresults\/[a-z0-9][a-z0-9.-]*\.md\b/g;
const BRIEF = /\bbriefs\/[a-z0-9][a-z0-9.-]*\.md\b/g;
const PROOF = "evidence/verify.md";
const CITED = /`(evidence\/[^`\r\n]+)`/g;
const SKIPPED = /^\s*skip:\s*[^\s<]/im;
// A whole file skipped: its first line is the skip line, so a stray skip note inside a finished file excuses nothing.
const WHOLLY_SKIPPED = /^\s*skip:\s*[^\s<]/i;
const PR_VERDICT = /^(READY|MERGED|WAITING|BLOCKER|CLOSED)\b.*\(head ([0-9a-f]{12})\)\s*$/gm;
const LOOSE_COMMIT = /^Subject:[^\n`]*`[^`]+`\s+at\s+(?![0-9a-f]{7,40}\b)(\S+)/im;
const ANSWERED = /^##\s+Answer\s*\n+\s*(granted|answered)\b/im;
const ANSWERED_QUESTION = /^##\s+Answer\s*\n+\s*answered\b/im;
const ANSWERED_OR_DENIED = /^##\s+Answer\s*\n+\s*(granted|answered|denied)\b/im;
const REVIEW_ROUNDS = 3;
const VERDICT = /^(DONE|BLOCKED|FAILED)\b/;
const HASHED_SUBJECT = /^Subject:[^\n`]*`([^`]+)`[^\n]*?\b([0-9a-f]{64})\b/im;
const COMMITTED_SUBJECT = /^Subject:[^\n`]*`([^`]+)`[^\n]*?\b([0-9a-f]{7,40})\b/im;
// A table's header line and the separator below it.
const TABLE_START = /^.*\|.*\r?\n[ \t]*\|?[ \t]*:?-+:?[ \t]*\|/m;
const HEAD_FIELD = /\bhead(?:\s+(?:sha|commit))?[^0-9a-z\n]*([0-9a-f]{7,40})\b/gi;
// A brief's SKILLS field, up to the next heading or the next field of dispatch.md's template. A one-paragraph brief names its fields inline, in capitals.
const FIELDS = "goal|scope|context|acceptance|verify|forbidden|report";
const SKILLS_FIELD = new RegExp(`^\\W*skills\\b([\\s\\S]*?)(?=^#|^\\W*(?:${FIELDS})\\b|$(?![\\s\\S]))`, "im");
const SKILLS_INLINE = new RegExp(`\\bSKILLS\\b([\\s\\S]*?)(?=\\b(?:${FIELDS.toUpperCase()})\\b|$)`);
// The skill's own name or its SKILL.md, not a folder further up another skill's path.
const TDD = /(?<![\w.-])tdd(?:\/SKILL\.md)?(?![\w/-])/;
const REVIEW_HEAD = /^Head ([0-9a-f]{7,40}), round (\d+)\s*$/;
const CHECKED_SPEC = /^(\/.+) sha256 ([0-9a-f]{64})$/gm;
const PLAN_SUMMARY = /^\d+ phase sections?, (\d+) problems$/gm;
// The kind each document gate needs, so its file cannot choose a weaker one.
const GATE_KINDS = new Map([["design", "design-approval"], ["spec", "spec-approval"]]);
// Playbooks that work on PRs that already exist, so their task opens none of its own.
const EXISTING_PRS = new Set(["babysit", "shipping"]);
// The project's own rules and measures, each with the skill that says how a task uses it.
// A committed file lives at the primary checkout's root and a private one in the project home.
// A brief names the primary checkout's copy, so a task never decides under its own unmerged edit.
const PROJECT_FILES = [
	["Project principles", "PRINCIPLES.md", "design-principles"],
	["Project goals", "GOALS.md", "project-goals"],
];
// The babysit modes that end in a report, whatever the verdict. drive, the default, ends at merge-ready.
const REPORT_MODES = new Set(["background", "threads-only", "check"]);
// A proof that reuses an earlier run records the comparison as this command, and check --head runs it again against the head.
const REUSED = /`git diff --quiet ([0-9a-f]{7,40}) \S+ -- ([^`]+)`/g;
// The page template opens its body with this comment, so a page that still holds it was never finished.
const TEMPLATE = "<!-- TEMPLATE";
// A gate or a phase list shown with another tool names that tool's file instead of holding a page.
// Backticks let the file's name hold a comma.
const SHOWN_AS = /^\s*skip:\s*shown as\b[ \t]*(?:`([^`\n]*)`|([^`\n,]*))/i;
const PAGE = /^evidence\/pages\/([a-z0-9][a-z0-9-]*)\.html$/;
const LIST_ITEM = /^\s{0,3}(?:[-*+]|\d+[.)])\s+(.*\S)\s*$/;
const ACCEPTANCE = {
	phase: "The human accepts each phase before the next one starts: show its commit, its proof and a summary to review the code from, and wait for their word.",
	branch: "The human reviews the whole branch once, at Finish, so the phases run on without stopping for review.",
};
const PUSH = {
	stage: "Push the task branch after each verified stage commit, whatever the delivery.",
	word: "Push nothing until the human says so, not even the push that opens a PR.",
};
const MERGE_METHODS = ["squash", "merge", "rebase"];
const AWAY_GRANT = /^away(-\d+)?\.md$/;
const CITED_GRANT = /\bdecisions\/(away(?:-\d+)?\.md)\b/;

export class Refusal extends Error {}
class Usage extends Error {}

const globalHome = () => process.env.TSTACK_GLOBAL_DIR ?? join(homedir(), ".tstack");

function existingTask(home, id) {
	if (!ID.test(id ?? "")) throw new Usage(`task id must match ${ID}: ${id}`);
	const dir = join(home, "tasks", id);
	if (!existsSync(join(dir, "task.json"))) throw new Refusal(`no task ${id} at ${dir}`);
	return dir;
}

function gitCommonDir(cwd) {
	let common;
	try {
		common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
			cwd,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();
	} catch {
		throw new Refusal(`not inside a Git checkout: ${cwd}`);
	}
	if (!common.endsWith(`${sep}.git`)) throw new Refusal(`no primary checkout for Git dir ${common}`);
	return common;
}

export function taskHome(cwd = process.cwd()) {
	return join(dirname(gitCommonDir(cwd)), ".tstack");
}

const SKILL_DIRS = [".agents/skills", ".claude/skills", ".pi/skills"];

function projectSkills(primary) {
	const lock = join(primary, "skills-lock.json");
	if (!existsSync(lock)) throw new Refusal(`no per-project install: ${lock} is missing`);
	const names = Object.keys(JSON.parse(readFileSync(lock, "utf8")).skills ?? {});
	const bad = names.filter((n) => !ID.test(n));
	if (bad.length) throw new Refusal(`skills-lock.json names that are not skill names: ${bad.join(", ")}`);
	return names;
}

export function exclude(cwd, projectSkillsToo) {
	const common = gitCommonDir(cwd);
	const primary = dirname(common);
	const wanted = ["/.tstack/"];
	if (projectSkillsToo) {
		wanted.push("/skills-lock.json");
		for (const name of projectSkills(primary)) wanted.push(...SKILL_DIRS.map((d) => `/${d}/${name}`));
	}
	const path = join(common, "info", "exclude");
	const have = new Set(existsSync(path) ? readFileSync(path, "utf8").split("\n").map((l) => l.trim()) : []);
	const added = wanted.filter((line) => !have.has(line));
	if (added.length) {
		mkdirSync(dirname(path), { recursive: true });
		const text = existsSync(path) ? readFileSync(path, "utf8") : "";
		appendFileSync(path, `${text && !text.endsWith("\n") ? "\n" : ""}${added.join("\n")}\n`);
	}
	return added.length ? `added to ${path}:\n${added.join("\n")}` : `nothing to add to ${path}`;
}

export function linkSkills(cwd, worktree) {
	const primary = dirname(gitCommonDir(cwd));
	const target = resolve(worktree);
	if (target === primary) throw new Refusal("link-skills takes a linked worktree, not the primary checkout");
	if (!existsSync(target) || dirname(gitCommonDir(target)) !== primary) throw new Refusal(`not a worktree of ${primary}: ${target}`);
	let linked = 0;
	for (const name of projectSkills(primary)) {
		for (const dir of SKILL_DIRS) {
			const from = join(primary, dir, name);
			const to = join(target, dir, name);
			if (!existsSync(from) || existsSync(to) || isLink(to)) continue;
			mkdirSync(join(target, dir), { recursive: true });
			symlinkSync(from, to);
			linked++;
		}
	}
	return `linked ${linked} skill path${linked === 1 ? "" : "s"} into ${target}`;
}

function isLink(path) {
	try {
		return lstatSync(path).isSymbolicLink();
	} catch {
		return false;
	}
}

// The markdown with every fenced code line blanked, so an example never counts as the real thing.
export function prose(markdown) {
	let fence;
	return markdown
		.split("\n")
		.map((line) => {
			// A fence closes only on a bare run of its own character at least as long; a backtick info string opens none.
			const run = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
			if (!fence && run && !(run[1][0] === "`" && run[2].includes("`"))) fence = run[1];
			else if (fence && run?.[1][0] === fence[0] && run[1].length >= fence.length && !run[2].trim()) fence = undefined;
			else if (!fence) return line;
			return "";
		})
		.join("\n");
}

export function parseSteps(markdown) {
	const steps = [];
	for (const line of prose(markdown).split("\n")) {
		const step = line.match(/^(\d+)\.\s+(.*)$/);
		const artifact = line.match(/^\s*Artifact:\s*(.+)$/);
		if (step) steps.push({ n: Number(step[1]), text: step[2].trim(), artifacts: [] });
		else if (artifact && steps.length) {
			const paths = [...artifact[1].matchAll(/`([^`]+)`/g)].map((m) => m[1]);
			steps.at(-1).artifacts.push(...(paths.length ? paths : [artifact[1].trim()]));
		}
	}
	return steps;
}

function hasVerifySkill(primary) {
	return SKILL_DIRS.some((dir) => existsSync(join(primary, dir)) && readdirSync(join(primary, dir)).some((name) => name.startsWith("verify-")));
}

function insideTask(taskDir, path) {
	const full = resolve(taskDir, path);
	const rel = relative(taskDir, full);
	if (!rel || rel.startsWith("..") || rel.startsWith(sep)) throw new Refusal(`artifact path leaves the task directory: ${path}`);
	if (existsSync(full) && relative(realpathSync(taskDir), realpathSync(full)).startsWith(".."))
		throw new Refusal(`artifact ${path} is a link to outside the task directory: copy the file in instead`);
	return full;
}

export function brief(home, id, opts) {
	if (!ID.test(id)) throw new Usage(`task id must match ${ID}: ${id}`);
	for (const key of ["playbook", "goal", "finish"]) if (!opts[key]) throw new Usage(`--${key} is required`);
	if (!ID.test(opts.playbook)) throw new Usage(`--playbook must be a playbook name: ${opts.playbook}`);
	const kind = opts.kind ?? "ship";
	const existing = EXISTING_PRS.has(opts.playbook);
	const delivery = opts.delivery ?? (existing && kind === "ship" ? "pr" : "local-only");
	if (!["ship", "scout"].includes(kind)) throw new Usage(`--kind must be ship or scout: ${kind}`);
	if (!["local-only", "pr"].includes(delivery)) throw new Usage(`--delivery must be local-only or pr: ${delivery}`);
	if (kind === "scout" && delivery === "pr") throw new Usage("a scout writes report.md and never opens a PR");
	if (opts.design !== undefined && !opts.design.trim()) throw new Usage("--design needs a link or a path");
	if (opts.acceptance !== undefined && !Object.hasOwn(ACCEPTANCE, opts.acceptance)) throw new Usage(`--acceptance must be phase or branch: ${opts.acceptance}`);
	if (opts.push !== undefined && !Object.hasOwn(PUSH, opts.push)) throw new Usage(`--push must be stage or word: ${opts.push}`);
	if (opts.merge !== undefined && !MERGE_METHODS.includes(opts.merge)) throw new Usage(`--merge must be squash, merge or rebase: ${opts.merge}`);
	if (opts.merge !== undefined && delivery !== "pr") throw new Usage("--merge names how a PR merges, and a local-only task fast-forwards: drop it, or pass --delivery pr");
	const playbookPath = join(opts.playbooksDir ?? join(SKILL_DIR, "playbooks"), `${opts.playbook}.md`);
	if (!existsSync(playbookPath)) throw new Refusal(`no playbook named ${opts.playbook} at ${playbookPath}`);
	const taskDir = join(home, "tasks", id);
	if (existsSync(taskDir)) throw new Refusal(`task ${id} already exists at ${taskDir}`);

	const steps = parseSteps(readFileSync(playbookPath, "utf8"));
	if (steps.some((s, i) => s.n !== i + 1)) throw new Refusal(`playbook ${opts.playbook} numbers its steps ${steps.map((s) => s.n).join(", ")}; they must run from 1 without gaps`);
	for (const step of steps) for (const path of step.artifacts) insideTask(taskDir, path);
	const answers = Object.fromEntries(["design", "acceptance", "push", "merge"].filter((key) => opts[key] !== undefined).map((key) => [key, opts[key]]));
	const task = { id, playbook: opts.playbook, kind, delivery, ...answers, goal: opts.goal, finish: opts.finish, created: new Date().toISOString(), steps };

	mkdirSync(join(taskDir, "evidence"), { recursive: true });
	writeFileSync(join(taskDir, "task.json"), `${JSON.stringify(task, null, "\t")}\n`);
	const projectFiles = PROJECT_FILES.map(([label, file, skill]) => [label, [dirname(home), home].map((dir) => join(dir, file)).find(existsSync), join(dirname(SKILL_DIR), skill, "SKILL.md")]).filter(([, path]) => path);
	const learningsPath = join(home, "learnings.md");
	const learnings = existsSync(learningsPath) ? readFileSync(learningsPath, "utf8").trim() : "";
	const lines = [
		`# Task ${id}`,
		"",
		`Goal: ${opts.goal}`,
		`Finish: ${opts.finish}`,
		`Kind: ${kind}. Delivery: ${delivery}${existing ? ", on PRs that already exist: this task opens none of its own" : ""}.`,
		...(opts.design ? [`Design source: ${opts.design}. Prove the change against it, as the Prove against a design section of ${join(SKILL_DIR, "references", "proof.md")} says.`] : []),
		...(opts.acceptance ? [`Acceptance: ${opts.acceptance}. ${ACCEPTANCE[opts.acceptance]}`] : []),
		...(opts.push ? [`Push: ${opts.push}. ${PUSH[opts.push]}`] : []),
		...(opts.merge ? [`Merge: ${opts.merge}. At Finish, merge with \`gh pr merge <pr> --${opts.merge} --match-head-commit <head SHA>\`.`] : []),
		`Playbook: ${opts.playbook}, at ${playbookPath}. Read it in full.`,
		`Task directory: ${taskDir}`,
		...projectFiles.map(([label, path, skill]) => `${label}: ${path}. Read it, and follow the In a tstack task section of ${skill}.`),
		"",
		"## Steps",
		"",
		"Copy these into your todo list, in order, before any task-specific item.",
		"A step you skip stays on the list as `skip: <reason>`, and any artifact it names still gets written, holding that line.",
		"",
		...(steps.length
			? steps.map((s) => `${s.n}. ${s.text}${s.artifacts.length ? ` Artifact: ${s.artifacts.map((a) => `\`${a}\``).join(", ")}` : ""}`)
			: ["This playbook has no numbered steps. Follow its prose."]),
		"",
		...(steps.some((s) => s.artifacts.includes(PROOF)) && !hasVerifySkill(dirname(home))
			? [
					"This project has no `verify-*` skill.",
					"If the change has a UI, CLI or service surface, run create-verification-skill before you verify, or say in `evidence/verify.md` why not.",
					"",
				]
			: []),
		"The final report goes in `report.md` in the task directory.",
		`\`node ${fileURLToPath(import.meta.url)} check ${id} --head <head SHA>\` must pass before you report done.`,
		...(learnings ? ["", "## Learnings from earlier tasks", "", learnings] : []),
		"",
	];
	const briefPath = join(taskDir, "brief.md");
	writeFileSync(briefPath, lines.join("\n"));
	return briefPath;
}

// The task's frozen steps, with every artifact its playbook names today added, so a tampered or stale task.json drops none.
function readTask(taskDir) {
	const task = JSON.parse(readFileSync(join(taskDir, "task.json"), "utf8"));
	task.steps ??= [];
	const playbookPath = ID.test(task.playbook ?? "") ? join(SKILL_DIR, "playbooks", `${task.playbook}.md`) : "";
	if (playbookPath && existsSync(playbookPath)) {
		for (const fresh of parseSteps(readFileSync(playbookPath, "utf8"))) {
			const frozen = task.steps.find((s) => s.n === fresh.n);
			if (!frozen) task.steps.push({ ...fresh, added: true });
			else frozen.artifacts = [...new Set([...frozen.artifacts, ...fresh.artifacts])];
		}
	}
	return task;
}

// What a named decision still lacks, from its newest revision, or "" when it counts.
function gateGap(taskDir, path) {
	const family = path.match(/^decisions\/([a-z0-9][a-z0-9-]*)\.md$/)?.[1];
	return decisionGap(family, latestDecision(taskDir, family)?.text ?? "");
}

// What an artifact still lacks, or undefined when it counts: a decision once it is answered as its gate needs, a page once it is finished, and any other once it is not blank.
function artifactGap(taskDir, path, text) {
	if (path.startsWith("decisions/")) return gateGap(taskDir, path) || undefined;
	if (PAGE.test(path)) return pageGap(taskDir, path, text);
	return text.trim() ? undefined : "";
}

// The human reads a gate's page to answer the gate, so it names the version the latest decision asks about.
// A visual from another tool may be an image, so the line that points to it names the version instead.
function pageGap(taskDir, path, text) {
	const shown = text.match(SHOWN_AS);
	const other = shown && (shown[1] ?? shown[2]).trim();
	if (shown && !(/^evidence\/pages\/./.test(other) && !other.split("/").includes("..") && finishedVisual(taskDir, other)))
		return `, which says it was shown as ${other || "nothing"}, and that is not a finished page under evidence/pages/`;
	if (!shown && WHOLLY_SKIPPED.test(text)) return undefined;
	if (!shown && (!/<!doctype html|<html/i.test(text) || text.includes(TEMPLATE))) return ", which is not a finished page or a skip: <reason> line";
	const subject = subjectOf(latestDecision(taskDir, path.match(PAGE)[1])?.text ?? "");
	const version = (subject?.hash ?? subject?.commit)?.slice(0, 7);
	// The pointed-to file's name is not the version its line declares.
	const declared = shown ? text.slice(shown[0].length) : text;
	return version && !declared.includes(version) ? `, which does not name ${version}, the version its latest decision asks about: build the page again` : undefined;
}

// Whether the task ends in a PR of its own.
const opensPr = (task) => task.delivery === "pr" && !EXISTING_PRS.has(task.playbook);

// Whether the text holds a skip line of its own, outside any pasted output.
const skipped = (text) => SKIPPED.test(prose(text));

// The cleanup and review a new PR needs were really done: a worker's result ends DONE, and a record holds more than skip lines, in any order.
function closingGaps(taskDir, path, text) {
	if (path.startsWith("results/")) {
		const latest = latestRevisions(taskDir, "results").get(path.slice("results/".length, -".md".length));
		return resultVerdict(taskDir, latest) === "DONE" ? [] : [`does not end DONE in its latest attempt, results/${latest}: run that worker again under its next name`];
	}
	const records = prose(text).split("\n").filter((line) => line.trim() && !/^\s*(#|skip:)/i.test(line));
	return records.length ? [] : ["holds only a skip: line, and a task that opens a PR cannot skip it"];
}

export function check(home, id, through, head, cwd = process.cwd(), globalDir = globalHome()) {
	if (!ID.test(id)) throw new Usage(`task id must match ${ID}: ${id}`);
	const taskDir = join(home, "tasks", id);
	if (!existsSync(join(taskDir, "task.json"))) throw new Refusal(`no task ${id} at ${taskDir}`);
	const task = readTask(taskDir);
	const wanted = task.steps
		.filter((s) => through === undefined || s.n <= through)
		.flatMap((s) => s.artifacts.map((path) => ({ step: `step ${s.n}${s.added ? " (added to the playbook after the brief)" : ""}`, path })));
	const closed = closedBy(taskDir);
	const final = through === undefined;
	// Whatever the playbook, a new PR gets Opening a PR's cleanup and review, unless the task closed with nothing to merge.
	const closing = opensPr(task) && !closed ? parseSteps(readFileSync(join(SKILL_DIR, "playbooks", "opening-a-pr.md"), "utf8")).flatMap((s) => s.artifacts) : [];
	if (final) {
		for (const path of opensPr(task) ? [...closing, "evidence/babysit.md"] : []) if (!wanted.some((w) => w.path === path)) wanted.push({ step: "pr delivery", path });
		wanted.push({ step: "final report", path: "report.md" });
	}
	const problems = [];
	for (const { step, path } of wanted) {
		const full = insideTask(taskDir, path);
		const text = existsSync(full) && statSync(full).isFile() ? readFileSync(full, "utf8") : "";
		if (waived(closed, path, text)) continue;
		const gap = artifactGap(taskDir, path, text);
		if (gap !== undefined) problems.push(`missing ${step}: ${path}${gap}`);
		else if (path === PROOF) problems.push(...proofGaps(taskDir, text, Boolean(task.design)).map((gap) => `${step}: ${path} ${gap}`));
		else if (DELEGATED.has(path)) problems.push(...delegationGaps(taskDir, path, text).map((gap) => `${step}: ${path} ${gap}`));
		else if (closing.includes(path)) problems.push(...closingGaps(taskDir, path, text).map((gap) => `${step}: ${path} ${gap}`));
		else if (MAYBE_DELEGATED.has(path) && !skipped(text)) problems.push(...delegationGaps(taskDir, path, text).map((gap) => `${step}: ${path} ${gap}`));
		else if (path === "report.md") problems.push(...reportGaps(taskDir, text));
	}
	// A proof no step names, such as one the lead wrote for a playbook without a proving step, is still held to its shape.
	const proof = readIfFile(insideTask(taskDir, PROOF));
	if (final && !closed && proof.trim() && !wanted.some((w) => w.path === PROOF)) problems.push(...proofGaps(taskDir, proof, Boolean(task.design)).map((gap) => `${PROOF} ${gap}`));
	if (final) problems.push(...workerGaps(taskDir), ...lockGaps(home, id, globalDir));
	if (head !== undefined) problems.push(...headGaps(taskDir, head, cwd, final ? task : undefined, closed));
	problems.push(...reviewGaps(taskDir, closed), ...staleGaps(taskDir, cwd, closed), ...awayGaps(taskDir, namedDecisions(task)));
	if (problems.length) throw new Refusal(problems.join("\n"));
	return `ok ${id}: ${wanted.length} required file${wanted.length === 1 ? "" : "s"} present`;
}

// The lines above a decision's first ## section, so a line in its Proposal cannot change what it needs.
const header = (text) => text.split(/^##\s/m)[0];

const kindOf = (text) => header(text).match(/^Kind:[^a-z\n]*([a-z-]+)/im)?.[1].toLowerCase();

// The document a decision names, with the SHA-256 or the commit of the version the human was asked about.
function subjectOf(text) {
	const hashed = header(text).match(HASHED_SUBJECT);
	if (hashed) return { path: hashed[1], hash: hashed[2] };
	const committed = header(text).match(COMMITTED_SUBJECT);
	return committed ? { path: committed[1], commit: committed[2] } : undefined;
}

// A gate a playbook names needs a granted answer, and a question it names needs an answered one.
function decisionGap(family, text) {
	const kind = kindOf(text);
	const expected = GATE_KINDS.get(family);
	if (!expected && kind === "question") return ANSWERED_QUESTION.test(text) ? "" : " with the human's answer";
	if (!GRANTED.test(text)) return " with a granted answer";
	if (expected && kind !== expected) return ` with the line Kind: ${expected}`;
	if (expected && !subjectOf(text)) return " with a Subject line that names its document in backticks and the commit SHA or SHA-256 the human approved";
	return "";
}

// A decision file's family and revision: design-2.md is revision 2 of design, while bot-42.md, review-01.md and review-amend-1.md each open a family of their own.
function revision(name) {
	const m = name.match(/^((?:bot|review|review-amend)-\d+|.+?)(?:-(\d+))?\.md$/);
	return m ? { name, family: m[1], n: Number(m[2] ?? 1) } : undefined;
}

// A gate denied and reopened as <name>-2, -3 and so on is decided by its highest-numbered file, and a revision needs its original.
function latestDecision(taskDir, family) {
	const read = (name) => prose(readIfFile(insideTask(taskDir, `decisions/${name}`)));
	if (!family || !read(`${family}.md`).trim()) return undefined;
	const name = latestRevisions(taskDir).get(family);
	return { path: `decisions/${name}`, text: read(name) };
}

// The newest file of each family in a task folder, such as design-2.md over design.md. check and status both judge a decision by it.
function latestRevisions(taskDir, folder = "decisions") {
	const newest = new Map();
	for (const { name, family, n } of mdFiles(join(taskDir, folder)).map(revision).filter(Boolean)) if (!(newest.get(family)?.n >= n)) newest.set(family, { name, n });
	return new Map([...newest].map(([family, { name }]) => [family, name]));
}

// The path of the granted decision that closes this task, or undefined while it is open.
function closedBy(taskDir) {
	const close = latestDecision(taskDir, "close");
	return close && GRANTED.test(close.text) && (kindOf(close.text) ?? "close") === "close" ? close.path : undefined;
}

// The families of the decisions the task's playbook names.
function namedDecisions(task) {
	return new Set(task.steps.flatMap((s) => s.artifacts).filter((path) => path.startsWith("decisions/")).map((path) => revision(path.slice("decisions/".length))?.family));
}

const plain = (cell) => cell.replace(/[*_`~]/g, "").trim().toLowerCase();

// Each table row below a separator line, with the plain header cells above that separator and the table's width.
// A row may drop its outer pipes, so split on them and drop the empty edge cells.
// Only rows below a separator are data, so a prose line with pipes is not one.
function tableRows(markdown) {
	const rows = [];
	let previous = [];
	let table;
	for (const line of prose(markdown).split("\n")) {
		// An escaped pipe, \|, belongs to its cell.
		const cells = line.split(/(?<!\\)\|/).map((cell) => cell.trim());
		const row = cells.slice(cells[0] === "" ? 1 : 0, cells.at(-1) === "" ? -1 : undefined);
		if (row.length > 1 && row.every((cell) => /^:?-+:?$/.test(cell))) table = { header: previous.map(plain), width: row.length };
		else if (table && row.length > 1) rows.push({ ...table, cells: row });
		else table = undefined;
		previous = row;
	}
	return rows;
}

// What a proof's citation points at. Only a file under evidence/ other than the proof is evidence, however its path is spelled.
function citation(taskDir, path) {
	const full = insideTask(taskDir, path);
	// A command with arguments, such as `evidence/run.sh --all`, starts with a file that exists.
	if (!hasContent(full)) return /\s/.test(path) && hasContent(insideTask(taskDir, path.split(/\s/)[0])) ? "command" : "missing";
	const [stat, proof] = [statSync(full), statSync(join(taskDir, PROOF))];
	if (stat.ino === proof.ino && stat.dev === proof.dev) return "proof";
	if (relative(realpathSync(join(taskDir, "evidence")), realpathSync(full)).startsWith("..")) return "outside";
	return stat.isFile() ? "file" : "folder";
}

function proofGaps(taskDir, markdown, design) {
	const text = prose(markdown);
	// The verdict is the column headed Verdict, or the last column when no header says so.
	const claims = tableRows(text).map(({ header, width, cells }) => ({ cells, said: plain(cells[header.includes("verdict") ? header.indexOf("verdict") : width - 1] ?? "") }));
	const failed = claims.filter(({ said }) => said === "failed").map(({ cells }) => `has a failed claim: ${cells[0]}: repair it and prove it again, or ask the human`);
	if (failed.length) return failed;
	if (skipped(text)) return [];
	const cited = new Map([...text.matchAll(CITED)].map((m) => [m[1], citation(taskDir, m[1])]));
	const paths = (kind) => [...cited.keys()].filter((path) => cited.get(path) === kind);
	const citesFile = (part) => [...part.matchAll(CITED)].some((m) => ["file", "missing"].includes(cited.get(m[1])));
	// Against a design, every claim but a blocked one shows its side-by-side.
	const uncited = design ? claims.filter(({ said, cells }) => said !== "blocked" && !citesFile(cells.join(" | "))).map(({ cells }) => cells[0]) : [];
	return [
		...(design && !claims.length ? ["has no table of claims: a task with a design source proves each screen in a row (see references/proof.md)"] : []),
		...(citesFile(text) ? [] : ["cites no file under evidence/ and has no skip: line (see references/proof.md)"]),
		...uncited.map((claim) => `has a claim that cites no file under evidence/: ${claim}: a task with a design source shows a side-by-side of the design and the built screen in every row (see references/proof.md)`),
		...paths("missing").map((path) => `cites ${path}, which is missing or empty`),
		...paths("outside").map((path) => `cites ${path}, which is not under evidence/`),
	];
}

function delegationGaps(taskDir, path, text) {
	const names = (pattern) => [...new Set(prose(text).match(pattern) ?? [])].map((p) => p.slice(p.indexOf("/") + 1));
	const results = names(RESULT);
	if (!results.length) return [`cites no results/<name>.md: this step delegates${DELEGATED.has(path) ? ", and a skip: line does not excuse it" : " unless it holds a skip: line"}`];
	const gaps = results.filter((name) => !resultVerdict(taskDir, name)).map((name) => `cites results/${name}, which has no DONE, BLOCKED or FAILED line at its end`);
	const done = results.filter((name) => resultVerdict(taskDir, name) === "DONE");
	if (path === "evidence/dispatch.md") return gaps.length || done.length ? gaps : ["cites no result that ends DONE: the work this step delegates never finished"];
	// The worker that wrote the fix is the one whose brief lists tdd under SKILLS, so another worker's success does not stand in for it.
	const builders = names(BRIEF).filter((name) => {
		const brief = readIfFile(insideTask(taskDir, `briefs/${name}`));
		return TDD.test((brief.match(SKILLS_FIELD) ?? brief.match(SKILLS_INLINE))?.[1]);
	});
	if (!builders.length) gaps.push("cites no brief under briefs/ that lists the tdd skill under SKILLS");
	else if (!gaps.length && !builders.some((name) => done.includes(name))) gaps.push("cites no result that ends DONE from a worker whose cited brief lists the tdd skill: the work this step delegates never finished");
	return gaps;
}

function reportGaps(taskDir, text) {
	const body = prose(text);
	return [
		...visualGaps(taskDir, body),
		...["## Remember", "## Follow-ups"].filter((h) => !new RegExp(`^${h}\\s*$`, "m").test(body)).map((h) => `report.md has no ${h} heading`),
		...(/\u2014/.test(body) ? ["report.md uses a long dash: rewrite the sentence, as the unslop skill says"] : []),
	];
}

// Any format counts, because the human may ask for a visual another tool makes.
function finishedVisual(taskDir, path) {
	const text = readIfFile(insideTask(taskDir, path));
	return Boolean(text.trim()) && !/^\s*skip:/i.test(text) && !text.includes(TEMPLATE);
}

function visualGaps(taskDir, body) {
	const said = [...body.replace(/<!--[\s\S]*?-->/g, "").matchAll(/^Visual:(.*)$/gm)].map((m) => m[1].trim().replace(/^`(.*)`$/, "$1"));
	if (said.length === 1 && /^none,\s*[^\s<]/.test(said[0])) return [];
	if (said.length !== 1 || !/^(evidence|charts)\/./.test(said[0]) || said[0].split("/").includes(".."))
		return ["report.md needs one Visual: line: name the page under evidence/ or charts/ you show the human, or write none, <reason> (see references/visuals.md)"];
	return finishedVisual(taskDir, said[0]) ? [] : [`report.md names ${said[0]}, which is not a finished page`];
}

// The commit a proof covers, from the prose above its table: its Head field, or else the first SHA there.
// A SHA further down, such as a pending rerun's, proves nothing. A date or a run number is all digits and names no commit.
function provenCommit(text, tree) {
	const opening = text.split(TABLE_START, 1)[0];
	const shas = [...opening.matchAll(HEAD_FIELD), ...opening.matchAll(/\b([0-9a-f]{7,40})\b/g)].map((m) => m[1]);
	return shas.find((sha) => /[a-f]/i.test(sha) || tree(sha));
}

// Each review or proof must name a commit whose tree is the head's, so a later commit cannot ride on old evidence.
// A file that only records a skipped step, such as a closed PR's verify, holds a skip: line and names no commit.
function headGaps(taskDir, head, cwd, finished, closed) {
	const object = (rev, type) => {
		try {
			return execFileSync("git", ["rev-parse", "--verify", "--quiet", `${rev}^{${type}}`], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
		} catch {
			return "";
		}
	};
	const tree = (rev) => object(rev, "tree");
	const want = /^[0-9a-f]{7,40}$/.test(head) ? tree(head) : "";
	if (!want) throw new Refusal(`--head must be a commit SHA in ${cwd}: ${head}`);
	// A closed task merges nothing, so its proof, review and PR state need not describe the head.
	if (closed) return [];
	const gaps = [PROOF, "evidence/reviews/final.md"]
		.filter((path) => existsSync(join(taskDir, path)))
		.filter((path) => {
			const text = readFileSync(join(taskDir, path), "utf8");
			const sha = path === PROOF ? provenCommit(prose(text), tree) : text.split("\n", 1)[0].match(REVIEW_HEAD)?.[1];
			// A skip line excuses a proof with no claims. Claims were run on some commit, so they name it.
			if (!sha && (path === PROOF ? skipped(text) && !tableRows(text).length : WHOLLY_SKIPPED.test(text))) return false;
			return !sha || tree(sha) !== want;
		})
		.map((path) => `${path} names no commit with the same tree as ${head} where it opens: verify or review again on this head`);
	for (const [, sha, paths] of prose(readIfFile(join(taskDir, PROOF))).matchAll(REUSED)) {
		// Paths are split on spaces, so a quoted or escaped path would compare the wrong files: refuse it.
		if (/['"\\]/.test(paths)) {
			gaps.push(`${PROOF} reuses the run at ${sha} with a quoted or escaped path: list paths without quotes, or prove the claim again`);
			continue;
		}
		const words = paths.trim().split(/\s+/);
		// :(top) reads a path from the repository root, but :(top). and :(top)./src match nothing, so drop the dot first.
		const specs = words.map((p) => (p.startsWith(":") ? p : `:(top)${p.replace(/^\.(\/+|$)/, "")}`));
		// A path with a space splits into words that name nothing, and a diff of nothing passes: refuse a pathspec that matches no file in either commit.
		// Listing a commit's files against the empty tree reads each pathspec as git diff does, magic and all.
		const empty = execFileSync("git", ["hash-object", "-t", "tree", "--stdin"], { cwd, input: "", encoding: "utf8" }).trim();
		const holds = (commit, spec) => {
			try {
				return execFileSync("git", ["diff", "--name-only", empty, commit, "--", spec], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() !== "";
			} catch {
				return false;
			}
		};
		const absent = words.filter((p, i) => !holds(sha, specs[i]) && !holds(head, specs[i]));
		if (absent.length) {
			gaps.push(`${PROOF} reuses the run at ${sha} with ${absent.join(", ")}, which neither commit holds: name paths that exist, and prove a claim that reads a path with a space again`);
			continue;
		}
		try {
			execFileSync("git", ["diff", "--quiet", sha, head, "--", ...specs], { cwd, stdio: "ignore" });
		} catch (err) {
			gaps.push(
				err.status === 1
					? `${PROOF} reuses the run at ${sha}, but ${paths.trim()} changed before ${head}: run that claim again on this head`
					: `${PROOF} reuses the run at ${sha}, which this checkout does not hold: run check from the task's worktree`,
			);
		}
	}
	const babysits = finished?.playbook === "babysit";
	if (babysits || (finished && opensPr(finished))) {
		const text = readIfFile(join(taskDir, "evidence", "babysit.md"));
		// Checks and reviews start again on every push, so a verdict covers its own commit and not another with the same tree.
		const commit = object(head, "commit");
		const latest = [...text.matchAll(PR_VERDICT)].filter((m) => commit.startsWith(m[2])).at(-1)?.[1];
		const mode = [...prose(text).matchAll(/^Mode:(.*)$/gim)].at(-1)?.[1];
		const reports = babysits && REPORT_MODES.has(plain(mode ?? ""));
		if (reports ? !latest : !["READY", "MERGED"].includes(latest))
			gaps.push(`evidence/babysit.md's latest pr-state line for ${head} is ${latest ?? "missing"}${reports ? "" : ", not READY or MERGED"}: paste the pr-state output for this head`);
	}
	return gaps;
}

// Appends each list item under report.md's ## Follow-ups to <home>/backlog.md, once, with an ID that stays the same on a rerun.
export function backlog(home, id) {
	if (!ID.test(id)) throw new Usage(`task id must match ${ID}: ${id}`);
	const reportPath = join(home, "tasks", id, "report.md");
	if (!existsSync(reportPath)) throw new Refusal(`no report.md for task ${id} at ${reportPath}`);
	const lines = prose(readFileSync(reportPath, "utf8")).split("\n");
	const start = lines.findIndex((line) => /^##\s+Follow-ups\s*$/.test(line));
	if (start < 0) throw new Refusal(`${reportPath} has no ## Follow-ups heading`);
	const items = [];
	let open = false;
	for (const line of lines.slice(start + 1)) {
		if (/^#{1,6}\s/.test(line)) break;
		const item = line.match(LIST_ITEM);
		if (item) items.push(item[1]);
		else if (open && /^\s+\S/.test(line)) items[items.length - 1] += ` ${line.trim()}`;
		if (item || /^\S/.test(line)) open = Boolean(item);
	}
	const path = join(home, "backlog.md");
	const existing = readIfFile(path);
	const rows = new Map();
	for (const text of items.map((t) => t.replace(/\s+/g, " ")).filter((t) => !/^(none|n\/a)\.?$/i.test(t))) {
		const key = `${id}-${createHash("sha256").update(text).digest("hex").slice(0, 6)}`;
		if (!existing.includes(`\`${key}\``)) rows.set(key, text);
	}
	if (!rows.size) return `ok ${id}: no new follow-ups for ${path}`;
	const date = new Date().toISOString().slice(0, 10);
	const top = existing ? (existing.endsWith("\n") ? "" : "\n") : "# Backlog\n\nFollow-ups from finished tasks. Name an item's ID in a request to take it.\n\n";
	appendFileSync(path, `${top}${[...rows].map(([key, text]) => `- \`${key}\` ${text} (task \`${id}\`, ${date})`).join("\n")}\n`);
	return `ok ${id}: added ${rows.size} follow-up${rows.size === 1 ? "" : "s"} to ${path}`;
}

function readIfFile(path) {
	return existsSync(path) && statSync(path).isFile() ? readFileSync(path, "utf8") : "";
}

// The verdict on a result's last line, or undefined while it has none, so a log line further up is no verdict.
function resultVerdict(taskDir, name) {
	return readIfFile(insideTask(taskDir, `results/${name}`)).trimEnd().split("\n").at(-1).match(VERDICT)?.[1];
}

function mdFiles(dir) {
	return existsSync(dir) ? readdirSync(dir).filter((name) => name.endsWith(".md")).sort() : [];
}

// Each brief whose worker has written no verdict yet.
function unfinishedBriefs(taskDir) {
	return mdFiles(join(taskDir, "briefs")).filter((name) => !resultVerdict(taskDir, name));
}

function workerGaps(taskDir) {
	return unfinishedBriefs(taskDir).map(
		(name) => `briefs/${name} has no results/${name} with a DONE, BLOCKED or FAILED line at its end: collect its worker, or write why it never ran`,
	);
}

// The reviewers whose finished work an aggregate needs: both axes, or for the final review one that read both.
const reviewers = (label) => [...(label === "final" ? [[""]] : []), ["-standards", "-spec"]];

// Whether the aggregate cites each reviewer's latest attempt in its round, and that attempt ends DONE.
// Round 1's files are review-<label>.md or review-<label>-<axis>.md, a later round adds -r<n>, and a rerun in a round adds a letter.
function reviewedInRound(taskDir, label, round, text) {
	const cited = prose(text).match(RESULT) ?? [];
	const names = ["briefs", "results"].flatMap((dir) => mdFiles(join(taskDir, dir)));
	const finished = (axis) => {
		const attempt = new RegExp(`^review-${label}${axis}(${round === 1 ? "|-r1[a-z]?" : `-r${round}[a-z]?`})\\.md$`);
		const suffix = names.map((name) => name.match(attempt)?.[1]).filter((s) => s !== undefined).sort().at(-1);
		const latest = `review-${label}${axis}${suffix}.md`;
		return suffix !== undefined && cited.includes(`results/${latest}`) && resultVerdict(taskDir, latest) === "DONE";
	};
	return reviewers(label).some((axes) => axes.every(finished));
}

function reviewGaps(taskDir, closed) {
	const reviews = join(taskDir, "evidence", "reviews");
	if (!existsSync(reviews)) return [];
	const decisions = join(taskDir, "decisions");
	const answered = existsSync(decisions)
		? readdirSync(decisions).filter((name) => ANSWERED.test(prose(readFileSync(join(decisions, name), "utf8"))))
		: [];
	const gaps = [];
	for (const name of readdirSync(reviews)) {
		const label = name.match(/^([a-z0-9][a-z0-9-]*)\.md$/)?.[1];
		if (!label || /-(standards|spec|brief)$/.test(label)) continue;
		const text = readFileSync(join(reviews, name), "utf8");
		const first = text.split("\n", 1)[0].match(REVIEW_HEAD);
		if (!first) {
			// A closed task's half-written review may carry its skip line below the start.
			if (!(closed ? skipped(text) : WHOLLY_SKIPPED.test(text))) gaps.push(`evidence/reviews/${name} does not open with "Head <sha>, round <n>": write that line first, as two-axis-review step 6 says`);
			continue;
		}
		const round = Number(first[2]);
		if (!closed && !reviewedInRound(taskDir, label, round, text)) {
			const suffix = round > 1 ? `-r${round}` : "";
			const needs = reviewers(label).map((axes) => axes.map((axis) => `results/review-${label}${axis}${suffix}.md`).join(" and "));
			gaps.push(`evidence/reviews/${name} cites no reviewer that finished round ${round}: it needs ${needs.join(", or ")}, or each one's latest rerun, ending DONE, as two-axis-review step 4 says`);
		}
		const checkpoints = answered.filter((d) => d === `review-${label}.md` || new RegExp(`^review-${label}-\\d+\\.md$`).test(d)).length;
		if (round > REVIEW_ROUNDS * (checkpoints + 1))
			gaps.push(
				`review ${label} is at round ${round}, past ${REVIEW_ROUNDS * (checkpoints + 1)}: ask the human with an answered decisions/review-${label}${checkpoints ? `-${checkpoints + 1}` : ""}.md first`,
			);
	}
	return gaps;
}

// The bodies of every `## <heading>` section, joined, or undefined when the markdown has none.
function sections(markdown, heading) {
	const parts = markdown.split(/^(?=##\s)/m).filter((part) => new RegExp(`^##\\s+${heading}\\s*$`, "i").test(part.split("\n", 1)[0]));
	return parts.length ? parts.map((part) => part.slice(part.indexOf("\n") + 1)).join("\n") : undefined;
}

// A lead answers a question itself only under the human's granted away grant, and only until the human returns.
// What is wrong with one decision's use of an away grant: undefined when it neither opens with taken nor cites a grant, "" when its use is sound.
// `named` holds the decisions the playbook names, which need the human's own answer.
function awayGap(taskDir, name, named) {
	const text = prose(readIfFile(insideTask(taskDir, `decisions/${name}`)));
	const answer = sections(text, "Answer") ?? "";
	const taken = /^\s*taken\b/i.test(answer);
	const grant = answer.match(CITED_GRANT)?.[1];
	if (!taken && !grant) return undefined;
	const kind = kindOf(text);
	const grantText = grant ? prose(readIfFile(insideTask(taskDir, `decisions/${grant}`))) : "";
	const ended = sections(grantText, "Ended");
	const listed = new Set([...(ended ?? "").matchAll(/\bdecisions\/([a-z0-9][a-z0-9-]*\.md)/g)].map((m) => m[1]));
	if (kind !== "question")
		return `decisions/${name} is ${kind ? `a ${kind} decision` : "a decision with no Kind line"}, which waits for the human: an away grant answers question decisions only`;
	if (/^(review-|bot-\d)/.test(name)) return `decisions/${name} is a review checkpoint, which waits for the human: an away grant never answers one`;
	if (/^(principles|goals)(-[a-z0-9-]+)?\.md$/.test(name)) return `decisions/${name} is about the project's principles or goals, which only the human changes: an away grant never answers one`;
	if (named.has(revision(name)?.family)) return `decisions/${name} is a question the playbook names, which waits for the human: an away grant never answers one`;
	if (!taken) return `decisions/${name} cites decisions/${grant}, so its answer must open with taken`;
	if (!grant) return `decisions/${name} is taken under no away grant: cite the decisions/away.md the human granted`;
	if (!GRANTED.test(grantText)) return `decisions/${name} cites decisions/${grant}, which is missing or not granted`;
	if (kindOf(grantText) !== "away") return `decisions/${name} cites decisions/${grant}, which is not a Kind: away grant`;
	if (ended !== undefined && !listed.has(name))
		return `decisions/${name} is taken under decisions/${grant}, which ended without listing it: ask the human, or list it there if you took it before they returned`;
	return "";
}

function awayGaps(taskDir, named) {
	return [...latestRevisions(taskDir).values()].filter((f) => !AWAY_GRANT.test(f)).map((name) => awayGap(taskDir, name, named)).filter(Boolean);
}

const digest = (content) => createHash("sha256").update(content).digest("hex");

const sha256 = (path) => digest(readFileSync(path));

function staleGaps(taskDir, cwd, closed) {
	const gaps = [];
	const decisions = join(taskDir, "decisions");
	const latest = new Map();
	for (const { name, family, n } of mdFiles(decisions).map(revision).filter(Boolean)) {
		const text = prose(readFileSync(join(decisions, name), "utf8"));
		const loose = header(text).match(LOOSE_COMMIT);
		if (loose) gaps.push(`decisions/${name} names its document at ${loose[1]}: write the commit SHA, as references/decisions.md says`);
		const subject = subjectOf(text);
		if (subject && GRANTED.test(text) && (latest.get(family)?.n ?? 0) < n) latest.set(family, { n, name, design: header(text).match(/^Design:.*\bdecisions\/(design(?:-\d+)?\.md)\b/im)?.[1], ...subject });
	}
	for (const { name, path, hash, commit } of closed ? [] : latest.values()) {
		if (commit) {
			gaps.push(...committedGaps(cwd, name, path, commit));
			continue;
		}
		const full = isAbsolute(path) ? path : [resolve(taskDir, path), resolve(taskDir, "..", "..", "..", path)].find((p) => existsSync(p));
		if (!full || !existsSync(full)) gaps.push(`decisions/${name} grants ${path}, which is missing`);
		else if (sha256(full) !== hash) gaps.push(`${path} changed after decisions/${name} granted it: open the next decision as references/decisions.md says`);
	}
	const [design, spec] = [latest.get("design"), latest.get("spec")];
	if (!closed && design?.n > 1 && spec && spec.design !== design.name)
		gaps.push(`decisions/${spec.name} does not follow decisions/${design.name}, the latest granted design: open the next spec decision with the line Design: decisions/${design.name}, even when the spec did not change`);
	const run = readIfFile(join(taskDir, "evidence", "check-plan.md"));
	if (!run.trim() || (closed && skipped(run))) return gaps;
	// The last run starts at the last path line, so a run cut off before its summary cannot borrow an earlier one.
	const last = [...run.matchAll(CHECKED_SPEC)].at(-1);
	const [, checked, hash] = last ?? [];
	if (!checked || [...run.slice(last.index).matchAll(PLAN_SUMMARY)].at(-1)?.[1] !== "0")
		gaps.push("evidence/check-plan.md is not a clean check-plan.mjs run: fix every problem and save its whole output, from the line with the spec's path and SHA-256 to the one that ends in 0 problems");
	else if (!existsSync(checked)) gaps.push(`evidence/check-plan.md checked ${checked}, which is missing: run check-plan.mjs on the granted spec and save its output`);
	else if (sha256(checked) !== hash) gaps.push(`evidence/check-plan.md checked an older ${checked}: run check-plan.mjs again and save its output`);
	else if (!closed && spec && (spec.hash ?? committedHash(cwd, spec)) !== hash)
		gaps.push(`evidence/check-plan.md checked ${checked}, which is not the version of ${spec.path} that decisions/${spec.name} granted: run check-plan.mjs on that spec and save its output`);
	return gaps;
}

// The SHA-256 of a document as a checkout of its commit holds it, or undefined when this checkout lacks that commit.
function committedHash(cwd, { path, commit }) {
	try {
		return digest(execFileSync("git", ["cat-file", "--filters", `${commit}:${path}`], { cwd, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 }));
	} catch {
		return undefined;
	}
}

// A committed document is stale when the checkout's copy, committed or not, differs from the one in the granted commit.
function committedGaps(cwd, name, path, commit) {
	const git = (args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
	try {
		git(["cat-file", "-e", `${commit}:${path}`]);
	} catch {
		return [`decisions/${name} grants ${path} at ${commit}, which this checkout does not hold: run check from the task's worktree`];
	}
	try {
		git(["diff", "--quiet", commit, "--", `:(top,literal)${path}`]);
		return [];
	} catch {
		return [`${path} changed after decisions/${name} granted it at ${commit}: open the next decision as references/decisions.md says`];
	}
}

function hasContent(path) {
	if (!existsSync(path)) return false;
	const stat = statSync(path);
	return stat.isDirectory() ? readdirSync(path).length > 0 : stat.size > 0;
}

// Bytes on disk under a path, counting a link as itself so nothing outside is read.
function diskSize(path) {
	const stat = lstatSync(path);
	return stat.isDirectory() ? readdirSync(path).reduce((sum, name) => sum + diskSize(join(path, name)), 0) : stat.size;
}

function humanSize(bytes) {
	const units = ["B", "KB", "MB", "GB", "TB"];
	let i = 0;
	for (; bytes >= 1024 && i < units.length - 1; i++) bytes /= 1024;
	return i ? `${bytes.toFixed(1)} ${units[i]}` : `${bytes} B`;
}

function markdownUnder(dir) {
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory() ? markdownUnder(join(dir, e.name)) : e.isFile() && e.name.endsWith(".md") ? [join(dir, e.name)] : [],
	);
}

const firstLine = (text) => text.trim().split("\n", 1)[0];
const oneLine = (text) => text.trim().split(/\s*\n\s*/).join(", ");

// The newest evidence/handoff-N.md, by number, so handoff-10 follows handoff-9. A link or a directory is not one.
function newestHandoff(taskDir) {
	const evidence = join(taskDir, "evidence");
	if (!existsSync(evidence)) return undefined;
	const number = (name) => Number(name.match(/^handoff-(\d+)\.md$/)?.[1] ?? Number.NaN);
	const names = readdirSync(evidence, { withFileTypes: true }).filter((e) => e.isFile() && number(e.name) >= 0).map((e) => e.name);
	const newest = names.sort((a, b) => number(a) - number(b)).at(-1);
	return newest && join(evidence, newest);
}

// Each autopilot queue under home, with the state of every row in its table that has a State column.
function programs(home) {
	const files = existsSync(home) ? readdirSync(home).filter((f) => /^autopilot-[a-z0-9][a-z0-9-]*\.md$/.test(f)).sort() : [];
	return files.map((file) => {
		const items = tableRows(readFileSync(join(home, file), "utf8"))
			.filter(({ header }) => header.includes("state"))
			.map(({ header, cells }) => {
				const state = cells[header.indexOf("state")] ?? "";
				const task = plain(cells[header.includes("task") ? header.indexOf("task") : 0] ?? "");
				return { task, state, word: plain(state).match(/^[a-z]+(-[a-z]+)*/)?.[0] ?? "blank" };
			});
		return { file, items, heartbeat: firstLine(readIfFile(join(home, `${file.slice(0, -3)}-heartbeat.txt`))) };
	});
}

// A granted close ends a task with nothing to merge, so its remaining steps may hold skip lines and its decisions a denied answer.
function waived(closed, path, text) {
	return closed && path !== "report.md" && Boolean(text.trim()) && (skipped(text) || (path.startsWith("decisions/") && ANSWERED_OR_DENIED.test(prose(text))));
}

function taskFacts(home, queues, id, sized) {
	const taskDir = join(home, "tasks", id);
	const task = readTask(taskDir);
	const text = (path) => readIfFile(insideTask(taskDir, path));
	const closed = closedBy(taskDir);
	const named = namedDecisions(task);
	const steps = task.steps.map((s) => ({ ...s, missing: s.artifacts.filter((path) => artifactGap(taskDir, path, text(path)) !== undefined && !waived(closed, path, text(path))) }));
	const cited = new Set([join(taskDir, "report.md"), ...markdownUnder(join(taskDir, "evidence"))].flatMap((f) => prose(readIfFile(f)).match(RESULT) ?? []));
	return {
		task,
		steps,
		reached: Math.max(0, ...steps.filter((s) => s.artifacts.length && !s.missing.length).map((s) => s.n)),
		report: Boolean(text("report.md").trim()),
		closed,
		held: queues.flatMap((q) => q.items.filter((i) => i.task === id && i.word === "held").map((i) => `${q.file} says ${i.state}`)),
		holdRequested: queues.flatMap((q) => q.items.filter((i) => i.task === id && i.word === "hold").map((i) => `${q.file} says ${i.state}`)),
		open: [...latestRevisions(taskDir).values()]
			.map((name) => ({ name, body: prose(text(`decisions/${name}`)) }))
			.filter(({ name, body }) => {
				const gap = awayGap(taskDir, name, named);
				return gap === undefined ? !ANSWERED_OR_DENIED.test(body) : gap !== "";
			})
			.map(({ name, body }) => {
				const question = body.match(/^#\s+(.+)$/m)?.[1].trim();
				return `decisions/${name}${question ? `: ${question}` : ""}`;
			}),
		uncollected: mdFiles(join(taskDir, "results"))
			.map((name) => ({ name, verdict: resultVerdict(taskDir, name) }))
			.filter(({ name, verdict }) => verdict && !cited.has(`results/${name}`))
			.map(({ name, verdict }) => `results/${name} ends ${verdict}`),
		running: unfinishedBriefs(taskDir).map((name) => `briefs/${name}`),
		heartbeat: firstLine(text("heartbeat.txt")),
		size: sized ? humanSize(diskSize(taskDir)) : undefined,
	};
}

function summaryLine(f) {
	const reached = f.reached ? `step ${f.reached} of ${f.steps.length} reached` : "no step reached";
	const created = typeof f.task.created === "string" ? f.task.created.slice(0, 10) : "unknown";
	return [f.task.playbook, f.task.kind, f.task.delivery, `created ${created}`, reached, ...(f.report ? ["report written"] : []), ...(f.closed ? ["closed"] : []), ...(f.size ? [f.size] : [])].join(", ");
}

const UNCOLLECTED = "finished workers no evidence file cites";
const RUNNING = "briefs with no verdict yet";

function queueLines(q) {
	if (!q.items.length) return [`program ${q.file}: no queue table with a State column`];
	const counts = new Map();
	for (const { word } of q.items) counts.set(word, (counts.get(word) ?? 0) + 1);
	const tally = [...counts].map(([word, n]) => `${n} ${word}`).join(", ");
	return [
		`program ${q.file}: ${q.items.length} item${q.items.length === 1 ? "" : "s"}, ${tally}${q.heartbeat ? `, heartbeat ${q.heartbeat}` : ""}`,
		...q.items.filter((i) => i.word === "held").map((i) => `  held: ${i.task}: ${i.state}`),
		...q.items.filter((i) => i.word === "hold").map((i) => `  hold requested: ${i.task}: ${i.state}`),
	];
}

// Each task's progress, what waits on the human, and what waits to be collected, so a lead or coordinator can answer "where are we?".
export function status(home, id, sized = false) {
	const queues = programs(home);
	if (id !== undefined) {
		if (!ID.test(id)) throw new Usage(`task id must match ${ID}: ${id}`);
		const taskDir = join(home, "tasks", id);
		if (!existsSync(join(taskDir, "task.json"))) throw new Refusal(`no task ${id} at ${taskDir}`);
		const f = taskFacts(home, queues, id, sized);
		const [lead, coordinator] = ["lead.txt", "coordinator.txt"].map((path) => oneLine(readIfFile(insideTask(taskDir, path))));
		const list = (label, items) => [`${label}: ${items.length || "none"}`, ...items.map((item) => `  ${item}`)];
		return [
			`task ${id}`,
			`playbook: ${f.task.playbook}, ${f.task.kind}, ${f.task.delivery} delivery, created ${typeof f.task.created === "string" ? f.task.created.slice(0, 10) : "unknown"}`,
			`goal: ${f.task.goal}`,
			`finish: ${f.task.finish}`,
			...(f.size ? [`size: ${f.size}`] : []),
			`brief: ${join(taskDir, "brief.md")}`,
			`handoff: ${newestHandoff(taskDir) ?? "none"}`,
			`lead: ${lead || "not recorded"}`,
			...(coordinator ? [`coordinator: ${coordinator}`] : []),
			...f.steps.map((s) => `step ${s.n} ${!s.artifacts.length ? "names no artifact" : s.missing.length ? `missing ${s.missing.join(", ")}` : "done"}: ${s.text}`),
			`reached: ${f.reached ? `step ${f.reached} of ${f.steps.length}` : "no step"}`,
			`report: ${f.report ? "written" : "not written"}`,
			`closed: ${f.closed ? `yes, ${f.closed} is granted` : "no"}`,
			...list("held", f.held),
			...list("hold requested, not yet acknowledged", f.holdRequested),
			...list("open decisions", f.open),
			...list(UNCOLLECTED, f.uncollected),
			...list(RUNNING, f.running),
			`heartbeat: ${f.heartbeat || "none"}`,
		].join("\n");
	}
	const dir = join(home, "tasks");
	const ids = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : [];
	const lines = [`${ids.length} task${ids.length === 1 ? "" : "s"} under ${dir}`];
	for (const name of ids) {
		if (!ID.test(name) || !existsSync(join(dir, name, "task.json"))) {
			lines.push(`${name}: ${ID.test(name) ? "no task.json" : "not a task ID"}`);
			continue;
		}
		let f;
		try {
			f = taskFacts(home, queues, name, sized);
		} catch (err) {
			lines.push(`${name}: unreadable: ${err.message}`);
			continue;
		}
		// What waits on the human comes in full; workers come as counts, which status <id> lists.
		lines.push(
			`${name}: ${summaryLine(f)}`,
			...f.held.map((item) => `  held: ${item}`),
			...f.holdRequested.map((item) => `  hold requested: ${item}`),
			...f.open.map((item) => `  open decision: ${item}`),
			...[
				[UNCOLLECTED, f.uncollected],
				[RUNNING, f.running],
			]
				.filter(([, items]) => items.length)
				.map(([label, items]) => `  ${label}: ${items.length}, which status ${name} lists`),
			...(f.heartbeat ? [`  heartbeat: ${f.heartbeat}`] : []),
		);
	}
	lines.push(...queues.flatMap(queueLines));
	return lines.join("\n");
}

export function parseModels(text) {
	const lines = new Map();
	for (const [i, raw] of text.split("\n").entries()) {
		const line = raw.trim();
		if (!line || line.startsWith("#")) continue;
		const at = line.indexOf(":");
		if (at < 1 || !line.slice(at + 1).trim()) throw new Refusal(`models file line ${i + 1} is not "role: seats": ${line}`);
		const value = line.slice(at + 1).trim();
		for (const raw of line.slice(0, at).split(",")) {
			const key = raw.trim().toLowerCase();
			if (lines.has(key)) throw new Refusal(`models file names role "${key}" twice, again on line ${i + 1}`);
			lines.set(key, value);
		}
	}
	return lines;
}

const PANELS = new Set(["arena runners", "arena cross-judge pool", "interrogate reviewers", "review"]);

function templateRoles() {
	const path = join(SKILL_DIR, "..", "tstack-setup", "SKILL.md");
	if (!existsSync(path)) return undefined;
	const block = readFileSync(path, "utf8").match(/```text\n(# tstack models[\s\S]*?)```/)?.[1];
	return block ? new Set([...parseModels(block).keys()].filter((k) => k !== "t3 instances")) : undefined;
}

const HERDR = {
	claude: { effort: (e) => ["--effort", e], autonomy: ["--permission-mode", "auto", "--prompt-suggestions", "false"] },
	codex: { effort: (e) => ["-c", `model_reasoning_effort="${e}"`], autonomy: ["--dangerously-bypass-approvals-and-sandbox"] },
	pi: { effort: (e) => ["--thinking", e], autonomy: [] },
	grok: { effort: (e) => ["--reasoning-effort", e], autonomy: ["--permission-mode", "bypassPermissions"] },
};

const EFFORTS = new Set(["off", "minimal", "low", "medium", "high", "xhigh", "max", "ultra", "ultracode", "ultrathink"]);

// dispatch.md caps every seat at xhigh. These still parse, so the refusal can name the line to change.
const ABOVE_CEILING = new Set(["max", "ultra", "ultracode", "ultrathink"]);

const FAST = /\+fast$/i;

export function parseSeat(text) {
	if (text === "inherit") return { inherit: true };
	const fast = FAST.test(text);
	const m = text.replace(FAST, "").match(/^([a-z0-9][a-z0-9-]*)\/([A-Za-z0-9][A-Za-z0-9._:/+@[\]-]*)$/i);
	if (!m) throw new Refusal(`seat must be harness/model[@effort][+fast] or inherit, with no spaces or leading dashes: ${text}`);
	const at = m[2].lastIndexOf("@");
	const tail = at > 0 ? m[2].slice(at + 1) : "";
	const effort = EFFORTS.has(tail.toLowerCase()) ? tail.toLowerCase() : undefined;
	return { harness: m[1].toLowerCase(), model: effort ? m[2].slice(0, at) : m[2], effort, ...(fast ? { fast } : {}) };
}

// The vendor family: the model ID's first word, with OpenAI's o-series counted as gpt.
function family(model) {
	const word = model.split("/").pop().split("-")[0].toLowerCase();
	return /^o\d+$/.test(word) ? "gpt" : word;
}

function modelId(model) {
	return model.split("/").pop().toLowerCase();
}

export function seat(models, role, runtime, cross, avoid) {
	if (!["t3", "herdr", "standalone"].includes(runtime)) throw new Usage(`--runtime must be t3, herdr or standalone: ${runtime}`);
	const key = role.trim().toLowerCase();
	const value = models.get(key) ?? (key.startsWith("lead ") ? models.get("lead") : undefined);
	if (!value) throw new Refusal(`no line for role "${role}" in the models file; run tstack-setup to write it`);
	let seats = value.split(",").map((s) => parseSeat(s.trim()));
	if (avoid !== undefined && cross === undefined) throw new Usage("--avoid needs --cross");
	if (cross !== undefined) {
		const others = seats.filter((s) => !s.inherit && family(s.model) !== family(cross));
		if (!others.length) throw new Refusal(`no "${role}" seat outside the ${family(cross)} family; add one to that line`);
		const ran = (avoid ?? "").split(",").map((m) => m.trim()).filter(Boolean).map(modelId);
		const count = (s) => ran.filter((m) => m === modelId(s.model)).length;
		seats = [others.reduce((best, s) => (count(s) < count(best) ? s : best))];
	}
	return seats.map((parsed) => {
		if (parsed.inherit) return parsed;
		if (runtime !== "standalone" && ABOVE_CEILING.has(parsed.effort)) throw new Refusal(`${role}: ${parsed.harness}/${parsed.model}@${parsed.effort} is above xhigh, the highest effort a seat may run at: change it to @xhigh in the models file`);
		if (runtime === "t3") {
			// Each pair is <harness>=<instance>/<effort option>[/<fast option>[=<value>]], and a fast option with no value is on/off.
			const instances = new Map(
				(models.get("t3 instances") ?? "").split(",").filter(Boolean).map((pair) => {
					const at = pair.includes("=") ? pair.indexOf("=") : pair.length;
					const [instance, option, fast = ""] = pair.slice(at + 1).trim().split("/");
					const [fastId, fastValue = true] = fast.split("=");
					return [pair.slice(0, at).trim().toLowerCase(), { instance, option, fast: fastId ? { id: fastId, value: fastValue } : undefined }];
				}),
			);
			const t3 = instances.get(parsed.harness);
			if (!t3?.instance) throw new Refusal(`no T3 instance for harness ${parsed.harness}; add it to the "t3 instances" line`);
			if (parsed.effort && !t3.option) throw new Refusal(`no effort option ID for harness ${parsed.harness} in the "t3 instances" line`);
			if (parsed.fast && !t3.fast) throw new Refusal(`no fast option for harness ${parsed.harness} in the "t3 instances" line; add it after the effort option, such as fastMode or serviceTier=priority`);
			const options = [...(parsed.effort ? [{ id: t3.option, value: parsed.effort }] : []), ...(parsed.fast ? [t3.fast] : [])];
			return { providerInstanceId: t3.instance, model: parsed.model, ...(options.length ? { options } : {}) };
		}
		if (runtime === "herdr") {
			const flags = HERDR[parsed.harness];
			if (!flags) throw new Refusal(`no Herdr launch flags known for harness ${parsed.harness}`);
			if (parsed.fast) throw new Refusal(`no Herdr fast-mode flag known for harness ${parsed.harness}: drop +fast from the seat`);
			const override = models.get(`herdr args ${parsed.harness}`);
			const autonomy = override === undefined ? flags.autonomy : override.split(/\s+/).filter(Boolean);
			return {
				kind: parsed.harness,
				args: ["--model", parsed.model, ...(parsed.effort ? flags.effort(parsed.effort) : []), ...autonomy],
			};
		}
		// No orchestrator: every seat runs on the caller's own model, and the configured seat is kept so the lead can name what it could not honor.
		return { inherit: true, configured: `${parsed.harness}/${parsed.model}${parsed.effort ? `@${parsed.effort}` : ""}${parsed.fast ? "+fast" : ""}` };
	});
}

// T3 returns a short model list per instance and counts the rest in `omittedModels`, so a model can be missing only from the list.
// Each further catalog, such as an `orchestrator_capabilities` result for `search: "<model>"`, adds its models to the instance's.
// A search lists only its matches and does not echo its term, so it proves the models it lists and nothing about the rest.
// A model counts as not advertised only when the first catalog, the short list, lists that instance with nothing omitted.
function mergeCatalogs([first, ...searches]) {
	const providers = new Map();
	for (const p of first?.providers ?? [])
		providers.set(p.providerInstanceId, { ...p, models: [...(p.models ?? [])], complete: !(p.omittedModels > 0), omittedModels: p.omittedModels ?? 0 });
	for (const caps of searches)
		for (const p of caps.providers ?? []) {
			const seen = providers.get(p.providerInstanceId);
			if (!seen) {
				providers.set(p.providerInstanceId, { ...p, models: [...(p.models ?? [])], complete: false, omittedModels: p.omittedModels ?? 0 });
				continue;
			}
			for (const m of p.models ?? []) if (!seen.models.some((x) => x.id === m.id)) seen.models.push(m);
		}
	return providers;
}

export function checkSeats(models, caps, roles = templateRoles()) {
	const providers = mergeCatalogs(Array.isArray(caps) ? caps : [caps]);
	const problems = new Set();
	const unlisted = new Set();
	const checked = new Set();
	for (const role of roles ?? []) if (!models.has(role)) problems.add(`no line for role "${role}"; every role needs one`);
	for (const role of models.keys()) {
		if (role === "t3 instances" || role.startsWith("herdr args")) continue;
		if (roles && !roles.has(role) && !(role.startsWith("lead ") && existsSync(join(SKILL_DIR, "playbooks", `${role.slice(5)}.md`))))
			problems.add(`unknown role "${role}"; check its spelling against the tstack-setup template`);
		let seats;
		try {
			seats = seat(models, role, "t3");
		} catch (err) {
			if (!(err instanceof Refusal)) throw err;
			problems.add(err.message);
			continue;
		}
		const real = seats.filter((s) => !s.inherit);
		if (new Set(real.map((s) => JSON.stringify(s))).size < real.length) problems.add(`${role}: the same seat is listed twice`);
		if (PANELS.has(role) && new Set(real.map((s) => family(s.model))).size < 2)
			problems.add(`${role}: a panel needs seats from at least two model families, and inherit does not count`);
		for (const s of real) {
			checked.add(JSON.stringify(s));
			const where = `${role}: ${s.providerInstanceId} ${s.model}`;
			const provider = providers.get(s.providerInstanceId);
			const model = provider?.models?.find((m) => m.id === s.model);
			const why = provider?.constraints?.length ? ` (${provider.constraints.join(" ")})` : "";
			if (!provider) problems.add(`${where}: no instance ${s.providerInstanceId} in this T3`);
			else if (!provider.canRunChildTask) problems.add(`${where}: instance ${s.providerInstanceId} cannot run child tasks here${why}`);
			else if (provider.canRunCrossProviderChildTask === false)
				problems.add(`${where}: instance ${s.providerInstanceId} cannot run a child for a parent on another provider${why}`);
			else if (!model) {
				const near = provider.models.filter((m) => m.id.endsWith(`/${s.model}`)).map((m) => m.id);
				const hint = near.length ? `; listed as ${near.join(" or ")}` : "";
				if (!provider.complete)
					unlisted.add(`${where}: not in T3's short list, which left out ${provider.omittedModels} model${provider.omittedModels === 1 ? "" : "s"}, or in a saved search${hint}; save orchestrator_capabilities with search "${s.model}" and pass that file too`);
				else if (near.length) problems.add(`${where}: model not advertised; advertised as ${near.join(" or ")}`);
				else problems.add(`${where}: model not advertised`);
			} else
				for (const o of s.options ?? []) {
					// T3 lists an option's choices as `values`, or in older catalogs as `options` beside a `type`.
					const option = model.options?.find((x) => x.id === o.id);
					const values = option?.values ?? option?.options?.map((v) => v.id) ?? [];
					const onOff = option?.type === "boolean" || (values.length > 0 && values.every((v) => typeof v === "boolean"));
					if (onOff && o.value !== true) problems.add(`${where}: ${o.id} is an on/off option, so drop the @${o.value} effort`);
					else if (!onOff && !values.includes(o.value)) problems.add(`${where}: ${o.id} ${o.value} not offered (${values.join(", ") || "no such option"})`);
				}
		}
	}
	if (unlisted.size) problems.add(["incomplete catalog: these seats are unchecked until a search lists them", ...unlisted].join("\n"));
	if (problems.size) throw new Refusal([...problems].join("\n"));
	return `ok: ${checked.size} seat${checked.size === 1 ? "" : "s"} advertised`;
}

// The global file, then the project's, then with a task its own, each overriding the one before line by line.
export function loadModels(home, globalDir = globalHome(), task) {
	const merged = new Map();
	const read = (path) => {
		try {
			return existsSync(path) ? parseModels(readFileSync(path, "utf8")) : new Map();
		} catch (err) {
			throw err instanceof Refusal ? new Refusal(`${path}: ${err.message}`) : err;
		}
	};
	for (const [k, v] of read(join(globalDir, "models.md"))) merged.set(k, v);
	for (const path of [join(home, "models.md"), ...(task === undefined ? [] : [join(existingTask(home, task), "models.md")])])
		for (const [k, v] of read(path)) {
			if (k.startsWith("herdr args")) throw new Refusal(`"${k}" in ${path} is allowed only in ${join(globalDir, "models.md")}, because launch flags can grant an agent more access`);
			merged.set(k, v);
		}
	return merged;
}

const SIGN_MS = 60_000;
const HERDR_NAME_MAX = 32;
const HERDR_NAME = /^[a-z][a-z0-9_-]{0,31}$/;
const errorLine = (text) => String(text ?? "").split("\n").map((l) => l.trim()).find(Boolean) ?? "no output";

// What has stopped unattended runs before, each as a line saying what only the human can do about it.
export function preflight(home, runtime, task, { cwd = process.cwd(), env = process.env, globalDir = globalHome() } = {}) {
	if (runtime !== undefined && !["t3", "herdr", "standalone"].includes(runtime)) throw new Usage(`--runtime must be t3, herdr or standalone: ${runtime}`);
	const taskDir = task === undefined ? undefined : existingTask(home, task);
	const problems = [];
	let roles = 0;
	if (![join(globalDir, "models.md"), join(home, "models.md"), ...(taskDir ? [join(taskDir, "models.md")] : [])].some((p) => existsSync(p))) problems.push(`no models file at ${join(globalDir, "models.md")}: run tstack-setup`);
	else
		try {
			const models = loadModels(home, globalDir, task);
			for (const role of new Set([...(templateRoles() ?? []), ...models.keys()])) {
				if (role === "t3 instances" || role.startsWith("herdr args")) continue;
				roles++;
				try {
					seat(models, role, runtime ?? "standalone");
				} catch (err) {
					if (!(err instanceof Refusal)) throw err;
					problems.push(`seat "${role}": ${err.message}`);
				}
			}
		} catch (err) {
			if (!(err instanceof Refusal)) throw err;
			problems.push(`${err.message}: fix that file, or run tstack-setup`);
		}

	// Herdr agent names hold 32 characters, and a handoff names the lead <id>-lead-<n>, so the ID must leave room for <id>-lead-99.
	if (runtime === "herdr" && task !== undefined && !/^[a-z]/.test(task))
		problems.push(`task id ${task} starts with "${task[0]}", and Herdr agent names start with a letter, so ${task}-lead will not launch: start the task again with an ID that starts with a letter`);
	else if (runtime === "herdr" && task !== undefined && !HERDR_NAME.test(`${task}-lead-99`))
		problems.push(`task id ${task} is ${task.length} characters, and Herdr agent names hold ${HERDR_NAME_MAX}, so ${task}-lead-2 or a later handoff name will not fit: start the task again with an ID of at most ${HERDR_NAME_MAX - "-lead-99".length} characters`);

	const git = (args, opts) => execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts });
	let signs = false;
	try {
		signs = git(["config", "--bool", "--get", "commit.gpgsign"]).trim() === "true";
	} catch {}
	// commit-tree writes one unreferenced commit object, which Git prunes later, and moves no ref.
	if (signs)
		try {
			// The empty tree needs no first commit, so a new repository can be checked too.
			const empty = git(["mktree"], { stdio: ["pipe", "pipe", "pipe"], input: "" }).trim();
			git(["commit-tree", "-S", "-m", "tstack preflight", empty], { timeout: SIGN_MS, env: { ...env, GIT_TERMINAL_PROMPT: "0" } });
		} catch (err) {
			const why = err.code === "ETIMEDOUT" ? `no passphrase within ${SIGN_MS / 1000} seconds` : errorLine(err.stderr);
			problems.push(`commit.gpgsign is on, and a signed commit failed (${why}): unlock your signing key, such as with its passphrase or your ssh-agent`);
		}

	const { delivery, playbook } = taskDir === undefined ? {} : JSON.parse(readFileSync(join(taskDir, "task.json"), "utf8"));
	const local = delivery === "local-only" && !EXISTING_PRS.has(playbook);
	if (!local)
		try {
			execFileSync("gh", ["auth", "status", "--active"], { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 30_000 });
		} catch (err) {
			problems.push(err.code === "ENOENT" ? "gh is not installed: install the GitHub CLI, which PR delivery and pr-state need" : `gh is not logged in (${errorLine(err.stderr)}): run gh auth login`);
		}

	if (problems.length) throw new Refusal(problems.join("\n"));
	return `ok: ${roles} roles resolve${runtime ? ` on ${runtime}` : ""}; ${signs ? "a signed commit works" : "commits need no signature"}; ${local ? "gh not needed for a local-only task" : "gh is logged in"}`;
}

function lockPath(name, globalDir) {
	if (!ID.test(name ?? "")) throw new Usage(`lock name must match ${ID}: ${name}`);
	return join(globalDir, "locks", name);
}

// The lock's holder, or undefined when no lock is there, including one released while this reads it.
function holderOf(path) {
	let text;
	try {
		text = readFileSync(path, "utf8");
	} catch (err) {
		if (err.code === "ENOENT") return undefined;
		throw err;
	}
	const field = (key) => text.match(new RegExp(`^${key}: (.+)$`, "m"))?.[1] ?? "unknown";
	return { task: field("task"), home: field("home"), since: field("since") };
}

const heldBy = (holder) => `task ${holder.task} in ${holder.home} since ${holder.since}`;

// One machine's desktop, simulators, ports and local databases are shared by every task on it, so the lock lives in the global directory.
export function lock(home, name, task, globalDir = globalHome()) {
	const path = lockPath(name, globalDir);
	existingTask(home, task);
	mkdirSync(dirname(path), { recursive: true });
	for (let attempt = 0; ; attempt++) {
		// The holder is written to a private file first and linked into place, so no reader sees a half-written lock and a failed write leaves none.
		const draft = `${path}.${process.pid}.draft`;
		writeFileSync(draft, `task: ${task}\nhome: ${home}\nsince: ${new Date().toISOString()}\n`);
		try {
			linkSync(draft, path);
			return `locked ${name} for task ${task}`;
		} catch (err) {
			if (err.code !== "EEXIST") throw err;
		} finally {
			rmSync(draft, { force: true });
		}
		const holder = holderOf(path);
		// Released between the create and the read, so try the create once more.
		if (!holder && attempt === 0) continue;
		if (holder?.task === task && holder.home === home) return `${name} is already locked for task ${task} since ${holder.since}`;
		throw new Refusal(`${name} is locked by ${holder ? heldBy(holder) : "another task"} (${path}): notify that task's lead, and never ask the human to relay`);
	}
}

export function unlock(home, name, task, globalDir = globalHome()) {
	const path = lockPath(name, globalDir);
	if (!ID.test(task ?? "")) throw new Usage(`task id must match ${ID}: ${task}`);
	const holder = holderOf(path);
	if (!holder) return `${name} is not locked`;
	if (holder.task !== task || holder.home !== home) throw new Refusal(`${name} is locked by ${heldBy(holder)}, not by task ${task}: only that task's lead unlocks it`);
	rmSync(path);
	return `unlocked ${name}`;
}

function lockGaps(home, id, globalDir) {
	const dir = join(globalDir, "locks");
	return (existsSync(dir) ? readdirSync(dir) : [])
		.filter((name) => ID.test(name))
		.filter((name) => {
			const holder = holderOf(join(dir, name));
			return holder?.task === id && holder.home === home;
		})
		.map((name) => `task ${id} still holds lock ${name}: run tstack.mjs unlock ${name} --task ${id}`);
}

const SETTLE_MS = 10 * 60 * 1000;
// How long pr-state waits for a review bot to review the head, counted like the settle from the last push, comment or review.
// The bound lets a bot that paused or ran out of reviews end as READY bot-unreviewed instead of a wait that never ends.
const BOT_WAIT_MS = 2 * SETTLE_MS;
const FAILED_RUN = new Set(["FAILURE", "TIMED_OUT", "CANCELLED", "STARTUP_FAILURE", "STALE"]);
// Sections of a review bot's review body, such as CodeRabbit's, whose findings are in no review thread.
// Its "Actionable comments posted" count is not one of them, because those comments are the review's threads.
const BODY_FINDINGS = /\b(outside diff range|nitpick|duplicate) comments \((\d+)\)/gi;
// CodeRabbit posts no review when a pass finds nothing. It says so only in its summary comment, which also names the range it read.
// Both are read from the sections about its last finished pass, because a pass still running names the head in a section above them.
const LAST_PASS = /<!-- (recent_review(?:_status)?)_start -->[\s\S]*?<!-- \1_end -->/g;
const CLEAN_PASS = "No actionable comments were generated";
const PASS_RANGE = /\bbetween [0-9a-f]{40} and ([0-9a-f]{40})\b/;
// CodeRabbit gives this section of a review no count.
const ARCHITECTURE_FINDINGS = /^#### Architecture Findings/m;
const FINDING_NAMES = { "outside diff range": "outside-diff", nitpick: "nitpick", duplicate: "duplicate" };
// GitHub's compare API lists at most 300 changed files.
const COMPARE_FILES = 300;
const PR_QUERY = `query($owner: String!, $repo: String!, $n: Int!, $checks: String, $threads: String, $files: String, $reviews: String) { repository(owner: $owner, name: $repo) { pullRequest(number: $n) {
  state isDraft baseRefName mergeable mergeStateStatus reviewDecision headRefOid updatedAt
  commits(last: 1) { nodes { commit { committedDate statusCheckRollup { contexts(first: 100, after: $checks) { pageInfo { hasNextPage endCursor } nodes {
    __typename ... on CheckRun { name status conclusion } ... on StatusContext { context state } } } } } } }
  reviewThreads(first: 100, after: $threads) { pageInfo { hasNextPage endCursor } nodes { id isResolved path line } }
  files(first: 100, after: $files) { pageInfo { hasNextPage endCursor } nodes { path changeType } }
  comments(last: 100) { nodes { createdAt body author { __typename login } } }
  reviews(last: 100, before: $reviews) { pageInfo { hasPreviousPage startCursor } nodes { id submittedAt body author { __typename login } commit { oid } reactionGroups { viewerHasReacted } } }
} } }`;

// Each connection PR_QUERY pages through, by the variable that holds its cursor. Reviews page backwards, because the newest matter first.
const CONNECTIONS = {
	checks: (pr, paged) => {
		const commit = pr.commits?.nodes?.[0]?.commit;
		// GitHub gives a head with no checks a null rollup, which is a whole answer, unless an earlier page held checks.
		return commit?.statusCheckRollup === null && !paged ? { nodes: [], pageInfo: { hasNextPage: false } } : commit?.statusCheckRollup?.contexts;
	},
	threads: (pr) => pr.reviewThreads,
	files: (pr) => pr.files,
	reviews: (pr) => pr.reviews,
};

// The PR with every page of its checks, threads, files and reviews. `read` takes the cursors and returns one page of each.
// A push between two pages would mix two heads' checks, so the read starts again on the new head, once.
function readPages(read) {
	const pr = readOneHead(read) ?? readOneHead(read);
	if (!pr) throw new Refusal("the PR's head or base moved twice while pr-state read it: run pr-state again");
	return pr;
}

// Undefined when the head or the base moved between two pages. Every read repeats the PR's own fields and its one-page lists, so the last read's count.
// A list that GitHub cut short is refused, because an unread check, thread or review could block the PR.
function readOneHead(read) {
	const long = new Map();
	const used = new Set();
	let version;
	for (let cursors = {}; ; ) {
		const pr = read(cursors);
		// A merged or closed PR has its verdict already, so a page that cannot be read never hides it.
		if (pr.state === "MERGED" || pr.state === "CLOSED") return pr;
		const now = `${pr.headRefOid} ${pr.baseRefName}`;
		version ??= now;
		if (now !== version) return undefined;
		const next = {};
		for (const [name, connection] of Object.entries(CONNECTIONS)) {
			const list = connection(pr, long.has(name));
			const backwards = name === "reviews";
			const { hasNextPage, endCursor, hasPreviousPage, startCursor } = list?.pageInfo ?? {};
			const [more, cursor] = backwards ? [hasPreviousPage, startCursor] : [hasNextPage, endCursor];
			if (!Array.isArray(list?.nodes) || typeof more !== "boolean" || (more && !cursor)) throw new Refusal(`gh returned an incomplete list of the PR's ${name}: run pr-state again`);
			const before = long.get(name);
			if (before && !cursors[name]) {
				// This list is already whole, and a read for another list repeats its first page.
				list.nodes = before;
				continue;
			}
			if (before) list.nodes = backwards ? [...list.nodes, ...before] : [...before, ...list.nodes];
			if (before || more) long.set(name, list.nodes);
			if (!more) continue;
			if (used.has(`${name} ${cursor}`)) throw new Refusal(`gh repeated a cursor in the PR's ${name}: run pr-state again`);
			used.add(`${name} ${cursor}`);
			next[name] = cursor;
		}
		if (!Object.keys(next).length) return pr;
		cursors = next;
	}
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

const isBot = (author) => author?.__typename === "Bot" || Boolean(author?.login?.endsWith("[bot]"));

// What the review bots said on this PR. A bot's pass is a review with a body, because a review with an empty body is a reply in a thread.
// For a bot that has posted a review, a comment that reports a clean pass is one too, on the head it names.
// A bot's round count is how many heads it has passed.
function reviewBots(pr) {
	const bots = new Map();
	for (const r of pr.reviews?.nodes ?? []) {
		const login = r.author?.login;
		if (!login || !r.body?.trim() || !isBot(r.author)) continue;
		const bot = bots.get(login) ?? { heads: new Set(), onHead: [] };
		if (r.commit?.oid) bot.heads.add(r.commit.oid);
		if (r.commit?.oid === pr.headRefOid) bot.onHead.push(r);
		bots.set(login, bot);
	}
	for (const c of pr.comments?.nodes ?? []) {
		if (!isBot(c.author)) continue;
		const pass = (c.body?.match(LAST_PASS) ?? []).join("\n");
		const to = pass.includes(CLEAN_PASS) && pass.match(PASS_RANGE)?.[1];
		if (to) bots.get(c.author.login)?.heads.add(to);
	}
	// A bot that passed two heads reviews pushes. One that passed a single head, such as the Codex connector, may review only on request.
	const missing = [...bots].filter(([, b]) => b.heads.size >= 2 && !b.heads.has(pr.headRefOid)).map(([login]) => login);
	// Findings in the body of a pass on this head. A reaction from the gh account on that review marks them triaged.
	const findings = [];
	for (const [login, b] of bots)
		for (const r of b.onHead) {
			if (r.reactionGroups?.some((g) => g.viewerHasReacted)) continue;
			const counts = new Map();
			for (const [, label, n] of r.body.matchAll(BODY_FINDINGS)) {
				const name = FINDING_NAMES[label.toLowerCase()];
				if (!counts.has(name)) counts.set(name, Number(n));
			}
			const items = [...counts].filter(([, n]) => n > 0).map(([name, n]) => `${n} ${name}`);
			if (ARCHITECTURE_FINDINGS.test(r.body)) items.push("architecture");
			if (items.length) findings.push(`${login} ${r.id} (${items.join(", ")})`);
		}
	return {
		missing,
		findings: findings.length ? `bot-findings: comments outside any review thread in ${findings.join(", ")}: triage them, then react to each review` : "",
		rounds: bots.size ? `bot-rounds: ${[...bots].map(([login, b]) => `${login} ${b.heads.size}`).join(", ")}` : "",
	};
}

// One verdict for a PR from GitHub's own state. WAITING means nothing is wrong yet but it is not ready.
// `required` names the base branch's required checks, so one that has not started yet still counts as pending.
// `base` is the compare from the head to the base branch: how many commits the base is ahead, and the files those commits change.
export function prVerdict(pr, now = Date.now(), required = [], base) {
	const head = pr.headRefOid?.slice(0, 12) ?? "unknown";
	// An outdated thread still counts: branch protection's resolve-conversations rule counts it.
	// Every blocker lists the unresolved threads and the bot findings, so a threads-only pass can answer them without touching the blocker.
	const open = (pr.reviewThreads?.nodes ?? []).filter((t) => !t.isResolved);
	const list = open.map((t) => `${t.id} ${t.path ?? "?"}${t.line ? `:${t.line}` : ""}`).join(", ");
	const threads = `review-threads: ${open.length} unresolved${list ? `: ${list}` : ""}`;
	const bots = reviewBots(pr);
	const notes = [open.length ? threads : "", bots.findings, bots.rounds].filter(Boolean);
	const say = (verdict, reason) =>
		`${verdict}${reason ? ` ${reason}` : ""}${verdict === "BLOCKER" ? notes.filter((n) => n !== reason).map((n) => `; ${n}`).join("") : ""} (head ${head})`;
	if (pr.state === "MERGED") return say("MERGED");
	if (pr.state === "CLOSED") return say("CLOSED", "closed without merging");
	if (pr.isDraft) return say("BLOCKER", "draft: mark it ready");
	if (pr.mergeable === "CONFLICTING") return say("BLOCKER", "conflicts: merge the base branch in");
	// A base that moved in files this PR changes can break it with no conflict, so the proof has to run again on the merged tree.
	if (base?.behind) {
		const mine = new Set((pr.files?.nodes ?? []).map((f) => f.path));
		const shared = [...new Set(base.files.filter((f) => mine.has(f)))];
		// GitHub gives a renamed file's new path only, so a base change to its old path cannot be seen: block on any base change.
		const renamed = base.files.length > 0 && (pr.files?.nodes ?? []).some((f) => f.changeType === "RENAMED");
		const unread = base.count >= COMPARE_FILES;
		const which = shared.length
			? `files this PR changes: ${shared.slice(0, 5).join(", ")}${shared.length > 5 ? ` and ${shared.length - 5} more` : ""}`
			: unread
				? "more files than pr-state reads"
				: "files, and this PR renames a file whose old path GitHub does not report";
		if (shared.length || unread || renamed)
			return say("BLOCKER", `base-moved: ${pr.baseRefName} is ${plural(base.behind, "commit")} ahead and changes ${which}; merge it in and run the proof again`);
	}
	const commit = pr.commits?.nodes?.[0]?.commit;
	const checks = (commit?.statusCheckRollup?.contexts?.nodes ?? []).map((c) =>
		c.__typename === "StatusContext"
			? { name: c.context, failed: ["FAILURE", "ERROR"].includes(c.state), pending: ["PENDING", "EXPECTED"].includes(c.state) }
			: { name: c.name, failed: FAILED_RUN.has(c.conclusion), pending: c.status !== "COMPLETED", approval: c.conclusion === "ACTION_REQUIRED" },
	);
	const failed = checks.filter((c) => c.failed).map((c) => c.name);
	if (failed.length) return say("BLOCKER", `failing-checks: ${failed.join(", ")}`);
	if (open.length) return say("BLOCKER", threads);
	if (bots.findings) return say("BLOCKER", bots.findings);
	if (pr.reviewDecision === "CHANGES_REQUESTED") return say("BLOCKER", "changes-requested");
	const reported = new Set(checks.map((c) => c.name));
	const pending = [...checks.filter((c) => c.pending).map((c) => c.name), ...required.filter((name) => !reported.has(name)).map((name) => `${name} (required, not started)`)];
	if (pending.length) return say("WAITING", `checks: ${pending.join(", ")}`);
	const latest = Math.max(
		...[commit?.committedDate, pr.updatedAt, ...(pr.comments?.nodes ?? []).map((c) => c.createdAt), ...(pr.reviews?.nodes ?? []).map((r) => r.submittedAt)].filter(Boolean).map((t) => Date.parse(t)),
	);
	const ago = Math.round((now - latest) / 1000);
	const until = (ms) => new Date(latest + ms).toISOString();
	if (bots.missing.length && now - latest < BOT_WAIT_MS)
		return say("WAITING", `bot-review: ${bots.missing.join(", ")} reviewed earlier heads but not this one yet; the last push, comment, review or edit was ${ago}s ago, and bots get ${BOT_WAIT_MS / 60000} minutes, until ${until(BOT_WAIT_MS)}`);
	if (now - latest < SETTLE_MS) return say("WAITING", `settle: the last push, comment, review or edit was ${ago}s ago, and review bots get ${SETTLE_MS / 60000} minutes, until ${until(SETTLE_MS)}`);
	if (pr.mergeable === "UNKNOWN" || pr.mergeStateStatus === "UNKNOWN") return say("WAITING", "mergeable-unknown: GitHub is still computing whether it merges");
	if (pr.mergeStateStatus === "BEHIND") return say("BLOCKER", "behind-base: merge the base branch in");
	if (pr.reviewDecision === "REVIEW_REQUIRED") return say("WAITING", "review-required: a human must review");
	// ACTION_REQUIRED is a gate waiting on a person, such as an owner's approval, not a failed run.
	const approval = checks.filter((c) => c.approval).map((c) => c.name);
	if (approval.length) return say("WAITING", `approval: ${approval.join(", ")} waits on a person`);
	if (pr.mergeStateStatus === "BLOCKED") return say("BLOCKER", "merge-blocked: a branch rule GitHub does not name blocks the merge");
	const ready = [];
	if (!checks.length) ready.push("ci-none: no checks reported; trust it only when a second run on the same head agrees");
	if (bots.missing.length) ready.push(`bot-unreviewed: ${bots.missing.join(", ")} reviewed earlier heads but not this one in ${BOT_WAIT_MS / 60000} minutes; ask once for a review of this head`);
	if (base?.behind) ready.push(`base: ${pr.baseRefName} is ${plural(base.behind, "commit")} ahead, in none of this PR's files`);
	return say("READY", ready.join("; "));
}

const TRANSIENT = /HTTP (5\d\d|429)|secondary rate limit|timed? ?out|connection (reset|refused)|\bEOF\b|temporar|could not resolve host|TLS handshake/i;

export const isTransient = (message) => TRANSIENT.test(message);

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Runs gh, and retries a server error, a secondary rate limit or a network failure four times with backoff.
// A spent primary rate limit resets within the hour, so it is not retried.
function gh(args) {
	for (let attempt = 0; ; attempt++) {
		try {
			return execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
		} catch (err) {
			const message = String(err.stderr || err.message).trim();
			if (attempt === 4 || !isTransient(message)) throw new Error(message);
			sleep(2000 * 2 ** attempt);
		}
	}
}

// A branch name as a URL path, so a character such as `#` or `?` stays part of the name.
export const refPath = (ref) => ref.split("/").map(encodeURIComponent).join("/");

// The base branch's required checks, from rulesets and from classic branch protection.
// Reading protection needs admin rights, so a refusal means only that this source is unknown.
function requiredChecks(base) {
	const sources = [
		[`repos/{owner}/{repo}/rules/branches/${refPath(base)}`, '.[] | select(.type == "required_status_checks") | .parameters.required_status_checks[].context'],
		[`repos/{owner}/{repo}/branches/${refPath(base)}/protection/required_status_checks`, ".contexts[]?"],
	];
	const names = new Set();
	for (const [path, jq] of sources) {
		try {
			for (const name of gh(["api", path, "--jq", jq]).split("\n")) if (name) names.add(name);
		} catch {}
	}
	return [...names];
}

// How far the base branch is ahead of the head, and the files it changed since they parted, in one compare call.
function baseAhead(pr) {
	const jq = "{behind: .ahead_by, count: (.files // [] | length), files: [.files[]? | .filename, (.previous_filename // empty)]}";
	return JSON.parse(gh(["api", `repos/{owner}/{repo}/compare/${pr.headRefOid}...${refPath(pr.baseRefName)}`, "--jq", jq]));
}

export function prState(number, waitSeconds = 0) {
	if (!/^\d+$/.test(String(number))) throw new Usage(`pr-state takes a PR number: ${number}`);
	if (!(waitSeconds >= 0 && waitSeconds <= 540)) throw new Usage("--wait must be 0 to 540 seconds, under the 600-second tool cap");
	const deadline = Date.now() + waitSeconds * 1000;
	let required;
	for (;;) {
		const pr = readPages((cursors) => {
			let raw;
			try {
				raw = gh(["api", "graphql", "-F", "owner={owner}", "-F", "repo={repo}", "-F", `n=${number}`, ...Object.entries(cursors).flatMap(([name, cursor]) => ["-f", `${name}=${cursor}`]), "-f", `query=${PR_QUERY}`]);
			} catch (err) {
				throw new Refusal(`gh could not read PR ${number}: ${err.message}`);
			}
			const body = JSON.parse(raw);
			if (body.errors?.length || !body.data?.repository?.pullRequest) throw new Refusal(`gh could not read PR ${number}: ${JSON.stringify(body.errors ?? body)}`);
			return body.data.repository.pullRequest;
		});
		let base;
		if (pr.state === "OPEN") {
			required ??= requiredChecks(pr.baseRefName);
			try {
				base = baseAhead(pr);
			} catch (err) {
				throw new Refusal(`gh could not compare PR ${number}'s head with ${pr.baseRefName}: ${err.message}`);
			}
		}
		const verdict = prVerdict(pr, Date.now(), required ?? [], base);
		const left = deadline - Date.now();
		if (!verdict.startsWith("WAITING") || left <= 0) return verdict;
		sleep(Math.min(60_000, left));
	}
}

const BOOLEAN_FLAGS = new Set(["--project-skills", "--size"]);

function flags(args) {
	const out = { _: [] };
	for (let i = 0; i < args.length; i++) {
		if (!args[i].startsWith("--")) out._.push(args[i]);
		else if (BOOLEAN_FLAGS.has(args[i])) out[args[i].slice(2)] = true;
		else if (i + 1 >= args.length) throw new Usage(`${args[i]} needs a value`);
		else out[args[i].slice(2)] = args[++i];
	}
	return out;
}

const ALLOWED = {
	home: [],
	brief: ["playbook", "goal", "finish", "kind", "delivery", "design", "acceptance", "push", "merge"],
	check: ["through", "head"],
	backlog: [],
	status: ["size"],
	seat: ["runtime", "task", "cross", "avoid"],
	"check-seats": ["task"],
	preflight: ["runtime", "task"],
	lock: ["task"],
	unlock: ["task"],
	"pr-state": ["wait"],
	exclude: ["project-skills"],
	"link-skills": [],
};

export function main(argv) {
	const [command, ...rest] = argv;
	const f = flags(rest);
	const unknown = Object.keys(f).filter((k) => k !== "_" && !(ALLOWED[command] ?? []).includes(k));
	if (command in ALLOWED && unknown.length)
		throw new Usage(`${command} takes no ${unknown.map((k) => `--${k}`).join(", ")}; its flags are ${ALLOWED[command].map((k) => `--${k}`).join(", ") || "none"}`);
	switch (command) {
		case "home":
			return taskHome();
		case "brief":
			if (f._.length !== 1) throw new Usage("brief takes one task id");
			return brief(taskHome(), f._[0], f);
		case "check": {
			if (f._.length !== 1) throw new Usage("check takes one task id");
			const through = f.through === undefined ? undefined : Number(f.through);
			if (through !== undefined && !(Number.isInteger(through) && through > 0)) throw new Usage(`--through must be a step number: ${f.through}`);
			return check(taskHome(), f._[0], through, f.head);
		}
		case "backlog":
			if (f._.length !== 1) throw new Usage("backlog takes one task id");
			return backlog(taskHome(), f._[0]);
		case "status":
			if (f._.length > 1) throw new Usage("status takes at most one task id");
			return status(taskHome(), f._[0], f.size === true);
		case "seat":
			if (f._.length < 1) throw new Usage("seat takes a role name");
			return seat(loadModels(taskHome(), undefined, f.task), f._.join(" "), f.runtime, f.cross, f.avoid)
				.map((s) => JSON.stringify(s))
				.join("\n");
		case "check-seats": {
			if (!f._.length) throw new Usage("check-seats takes the paths of saved orchestrator_capabilities results, the short list first");
			const catalogs = f._.map((path) => {
				const caps = JSON.parse(readFileSync(path, "utf8"));
				return Array.isArray(caps) ? JSON.parse(caps[0].text) : caps;
			});
			return checkSeats(loadModels(taskHome(), undefined, f.task), catalogs);
		}
		case "preflight":
			if (f._.length) throw new Usage("preflight takes no arguments, only --runtime and --task");
			return preflight(taskHome(), f.runtime, f.task);
		case "lock":
		case "unlock":
			if (f._.length !== 1) throw new Usage(`${command} takes one lock name`);
			if (f.task === undefined) throw new Usage(`${command} needs --task <id>`);
			return (command === "lock" ? lock : unlock)(taskHome(), f._[0], f.task);
		case "pr-state":
			if (f._.length !== 1) throw new Usage("pr-state takes one PR number");
			return prState(f._[0], f.wait === undefined ? 0 : Number(f.wait));
		case "exclude":
			return exclude(process.cwd(), f["project-skills"] === true);
		case "link-skills":
			if (f._.length !== 1) throw new Usage("link-skills takes one worktree path");
			return linkSkills(process.cwd(), f._[0]);
		default:
			throw new Usage("commands: home, brief, check, backlog, status, seat, check-seats, preflight, lock, unlock, pr-state, exclude, link-skills");
	}
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
	try {
		console.log(main(process.argv.slice(2)));
	} catch (err) {
		console.error(err.message);
		process.exit(err instanceof Usage ? 2 : err instanceof Refusal ? 1 : 3);
	}
}
