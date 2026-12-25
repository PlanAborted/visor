// A task's pull requests on GitHub: its template, opening it, its status and review threads, the replies, the push and the merge.
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { corrected, type Differs, differsInNothing, type HostHandlers, type PullThread, type Reviewer, TEMPLATE_NAME, TEMPLATE_PLACES, WaitsOn } from "../model/index.js";
import { git, gh, ghAs, type Gh } from "./run.js";

/** GitHub's state of a pull request that is still open, in gh's JSON. */
const OPEN = "OPEN";

/** What gh says when the branch already has a pull request into the base; its last line is that pull request's link. */
const ALREADY_EXISTS = /already exists/;

/** How many of a review conversation's latest comments a read takes: GitHub's GraphQL API gives at most 100 nodes a page. */
const COMMENTS_READ = 100;
/** How much of a review comment the session reads: a reviewer's point fits, and a bot's long summary is cut. */
const COMMENT_CHARS = 1200;

interface BranchPull {
  number: number;
  url: string;
  state: string;
  author: { login: string };
}

/** What a pull request holds that its draft also names. */
interface DraftedParts {
  title: string;
  body: string;
  reviewRequests: { login?: string }[];
  latestReviews: { author: { login: string } | null }[];
}

interface PullText extends DraftedParts {
  number: number;
  author: { login: string };
}

/** Run `write` with the body in a file of its own, for gh's --body-file, and remove the file after. */
async function withBodyFile<T>(body: string, write: (file: string) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), "work-pull-"));
  try {
    const file = join(folder, "body.md");
    await writeFile(file, body, "utf8");
    return await write(file);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** The owner, repo name and number of a GitHub pull request link. */
function pullWhere(url: string): { owner: string; name: string; number: string } {
  const where = /github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/.exec(url);
  if (!where) throw new Error(`Not a GitHub pull request link: ${url}`);
  return { owner: where[1]!, name: where[2]!, number: where[3]! };
}

/**
 * Ask the reviewers on the pull request; gh's answer when the ask failed, else null.
 * GitHub's review request endpoint only adds: `gh pr edit --add-reviewer` sends the whole
 * set from a read taken before GitHub's code-owner requests land, and removes them.
 */
async function askReviewers(as: Gh, url: string, reviewers: string[]): Promise<string | null> {
  if (reviewers.length === 0) return null;
  const { owner, name, number } = pullWhere(url);
  try {
    await as("api", "--method", "POST", `repos/${owner}/${name}/pulls/${number}/requested_reviewers`, ...reviewers.flatMap((reviewer) => ["-f", `reviewers[]=${reviewer}`]));
    return null;
  } catch (cause) {
    return ghFailure(cause);
  }
}

/** The pull request's text and reviewers as GitHub holds them. */
async function pullText(as: Gh, url: string): Promise<PullText> {
  return JSON.parse(await as("pr", "view", url, "--json", "number,author,title,body,reviewRequests,latestReviews")) as PullText;
}

/** What gh said when it failed: its stderr, or the error itself when it printed none. */
function ghFailure(cause: unknown): string {
  const stderr = (cause as { stderr?: unknown }).stderr;
  return typeof stderr === "string" && stderr.trim() !== "" ? stderr.trim() : String(cause);
}

/** GitHub ends the lines of a text typed on its site with \r\n: with \n alone, a passage reads the same wherever it was typed. */
const withPlainLineEnds = (text: string) => text.replace(/\r\n/g, "\n");

/** A text as GitHub gives it back, so a line ending or a trailing newline is no difference. */
const textOf = (text: string) => withPlainLineEnds(text).trim();

/** How the pull request on GitHub differs from the draft; null when it matches. */
function differsOf(pull: DraftedParts, draft: { title: string; body: string; reviewers: string[] }, refused: string | null): Differs | null {
  const asked = new Set([
    ...pull.reviewRequests.flatMap((request) => (request.login ? [request.login] : [])),
    ...pull.latestReviews.flatMap((review) => (review.author ? [review.author.login] : [])),
  ].map((name) => name.toLowerCase()));
  const missing = draft.reviewers.filter((reviewer) => !asked.has(reviewer.toLowerCase()));
  const differs = {
    title: textOf(pull.title) === textOf(draft.title) ? null : pull.title,
    body: textOf(pull.body) === textOf(draft.body) ? null : pull.body,
    reviewers: missing,
    // GitHub can answer the ask with a 422 though every reviewer is asked, as when its own code-owner requests land at once: nothing failed then.
    refused: missing.length > 0 ? refused : null,
  };
  return differsInNothing(differs) ? null : differs;
}

interface ReviewThread {
  id: string;
  path: string | null;
  line: number | null;
  author: string;
  reviewer: Reviewer | null;
  body: string;
  url: string;
}

/**
 * A review thread GitHub reports unresolved. A thread the user answered last
 * stays open until its reviewer resolves it: it waits on the reviewer, and the
 * user can still add to it.
 */
interface OpenThread extends ReviewThread {
  /** Whether the last word in the conversation is the user's. */
  answered: boolean;
  /** Whether that last word asks the reviewer something back. */
  asks: boolean;
  /** GitHub's id of that last word. */
  last: string | null;
  /** The words after the first comment since the user last spoke in the conversation, oldest first. */
  replies: { author: string; body: string }[];
}

/** An open thread as the pull request keeps it: where it is, who opened it, and whose word it waits on. */
const pullThreadOf = (thread: OpenThread): PullThread => ({
  thread: thread.id,
  where: `${thread.path ?? "the pull request"}${thread.line ? `:${thread.line}` : ""}`,
  url: thread.url,
  author: thread.author,
  waitsOn: thread.answered ? WaitsOn.reviewer : WaitsOn.user,
  last: thread.last,
});

/** Every conversation of the pull request that is not resolved, with who spoke last: the user when it is `login`, or gh's active account when `login` is empty. */
async function openThreads(command: string, path: string, url: string, login: string): Promise<OpenThread[]> {
  const where = pullWhere(url);
  const answer = JSON.parse(
    await gh(
      command, path, "api", "graphql",
      "-f", `query=query($owner:String!,$name:String!,$number:Int!){viewer{login} repository(owner:$owner,name:$name){pullRequest(number:$number){reviewThreads(first:100){nodes{id isResolved path line first:comments(first:1){nodes{id author{login avatarUrl(size:64) ... on User{name}} body url}} recent:comments(last:${COMMENTS_READ}){nodes{id author{login} body}}}}}}}`,
      "-F", `owner=${where.owner}`, "-F", `name=${where.name}`, "-F", `number=${where.number}`,
    ),
  ) as {
    data: {
      viewer: { login: string };
      repository: { pullRequest: { reviewThreads: { nodes: {
        id: string; isResolved: boolean; path: string | null; line: number | null;
        first: { nodes: { id: string; author: { login: string; avatarUrl: string; name?: string | null } | null; body: string; url: string }[] };
        recent: { nodes: { id: string; author: { login: string } | null; body?: string }[] };
      }[] } } };
    };
  };
  const me = login || answer.data.viewer.login;
  return answer.data.repository.pullRequest.reviewThreads.nodes
    .filter((node) => !node.isResolved && node.first.nodes.length > 0)
    .map((node) => {
      const opening = node.first.nodes[0];
      const author = opening?.author ?? null;
      const recent = node.recent.nodes;
      const final = recent.at(-1);
      const sinceUser = recent.slice(recent.map((comment) => comment.author?.login).lastIndexOf(me) + 1);
      return {
        id: node.id,
        path: node.path,
        line: node.line,
        author: author?.login ?? "a reviewer",
        // A bot or an app has no profile name; an empty one is no name.
        reviewer: author ? { login: author.login, name: author.name || null, avatar: author.avatarUrl } : null,
        body: node.first.nodes[0]?.body ?? "",
        url: node.first.nodes[0]?.url ?? url,
        answered: final?.author?.login === me,
        asks: (final?.body ?? "").includes("?"),
        last: final?.id ?? null,
        replies: sinceUser.filter((comment) => comment.id !== opening?.id).map((comment) => ({ author: comment.author?.login ?? "a reviewer", body: comment.body ?? "" })),
      };
    });
}

async function resolveThread(as: Gh, thread: string): Promise<void> {
  await as(
    "api", "graphql",
    "-f", "query=mutation($thread:ID!){resolveReviewThread(input:{threadId:$thread}){thread{isResolved}}}",
    "-f", `thread=${thread}`,
  );
}

interface Check {
  status?: string;
  conclusion?: string;
  state?: string;
  name?: string;
  context?: string;
  detailsUrl?: string;
  targetUrl?: string;
  workflowName?: string;
  startedAt?: string;
}

/** Sorts after every ISO time: a check not started yet is the newest run of its check. */
const NOT_STARTED = "~";
const startOf = (check: Check): string => check.startedAt || NOT_STARTED;

/**
 * The latest run of each check, by its workflow and name. GitHub's rollup also keeps a run that a later run
 * of the same workflow superseded on the same commit, as `gh pr checks` leaves out.
 */
function latestChecks(rollup: readonly Check[]): Check[] {
  const latest = new Map<string, Check>();
  for (const check of rollup) {
    const key = `${check.workflowName ?? ""}\n${check.name ?? check.context ?? ""}`;
    const kept = latest.get(key);
    if (!kept || startOf(check) > startOf(kept)) latest.set(key, check);
  }
  return [...latest.values()];
}

const failed = (check: Check) =>
  ["FAILURE", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "ERROR"].includes(check.conclusion ?? check.state ?? "");

/**
 * Which run of the checks failed: the head commit and each failed check's own link. A new commit, or a
 * re-run that fails under a new link, gives another key, so a wait recorded on one failure does not hold
 * for the next. A failed check with no link is keyed by its name, and its re-run keeps that key.
 */
function failedRunOf(rollup: readonly Check[], head: string | undefined): string | null {
  const links = rollup.filter(failed).map((check) => check.detailsUrl ?? check.targetUrl ?? check.name ?? check.context ?? "");
  return links.length === 0 ? null : [head ?? "", ...links.sort()].join("\n");
}

function checksOf(rollup: readonly Check[]): "none" | "running" | "passing" | "failing" {
  if (rollup.length === 0) return "none";
  const settled = (check: Check) =>
    check.status === "COMPLETED" || ["SUCCESS", "FAILURE", "ERROR"].includes(check.state ?? "");
  if (rollup.some(failed)) return "failing";
  return rollup.every(settled) ? "passing" : "running";
}

interface Review {
  author: { login: string } | null;
  state: string;
}
/** A review that gives no verdict: it leaves the reviewer's earlier one in force. */
const NO_VERDICT = ["COMMENTED", "PENDING"];
/** Who approves a pull request, from all its reviews, oldest first. GitHub's latestReviews would drop one who commented since. */
function approversOf(reviews: readonly Review[]): string[] {
  const verdicts = new Map<string, string>();
  for (const { author, state } of reviews) if (author && !NO_VERDICT.includes(state)) verdicts.set(author.login, state);
  return [...verdicts].filter(([, state]) => state === "APPROVED").map(([login]) => login);
}

/** Where the review stands on a repo with no rule that asks for one, where GitHub gives no decision: who is asked and has not answered, then what they said. */
function reviewAsked({ reviewRequests, latestReviews }: { reviewRequests?: readonly unknown[]; latestReviews: readonly { state?: string }[] }, approvedBy: readonly string[]): "waiting" | "changes" | "approved" | "none" {
  if (reviewRequests?.length) return "waiting";
  if (latestReviews.some((review) => review.state === "CHANGES_REQUESTED")) return "changes";
  return approvedBy.length > 0 ? "approved" : "none";
}

/** Whether a reviewer's latest review requests changes and no commit came after it. */
function changesAsked(reviews: readonly { state?: string; submittedAt?: string }[], commits: readonly { committedDate?: string }[]): boolean {
  const last = commits.at(-1)?.committedDate;
  return reviews.some((review) => review.state === "CHANGES_REQUESTED" && (!last || (review.submittedAt ?? "") > last));
}

/**
 * What the worktree would push over GitHub's head, or null. Only a branch that once held that head
 * pushes, as git's --force-if-includes asks: a push then drops no commit the worktree did not see.
 * A rebase in progress leaves HEAD detached, and pushes nothing. A worktree rewound behind that head
 * (a reset to an older commit) has nothing new: pushing it would only drop commits a reviewer saw.
 */
async function pushOf(path: string, head: string): Promise<{ from: string; to: string; forced: boolean } | null> {
  const branch = await git(path, "symbolic-ref", "--quiet", "--short", "HEAD").then((out) => out.trim(), () => null);
  if (!branch) return null;
  const to = (await git(path, "rev-parse", "HEAD")).trim();
  if (to === head) return null;
  const held = (await git(path, "reflog", "show", "--format=%H", `refs/heads/${branch}`)).split("\n");
  if (!held.includes(head)) return null;
  if (await git(path, "merge-base", "--is-ancestor", to, head).then(() => true, () => false)) return null;
  const forced = await git(path, "merge-base", "--is-ancestor", head, to).then(() => false, () => true);
  return { from: head, to, forced };
}

/** The branches the plugin never pushes, whatever pull request names them as its head. */
const MAIN_BRANCHES = ["main", "master"];
/** How often the plugin reads GitHub's head after a push: PR #512 still gave the old head at once after its push (2026-12-14). */
const HEAD_LOOK_MS = 1_000;
/** How long the plugin waits for the pushed head, reads included: well inside its two minutes for a write. */
const HEAD_WAIT_MS = 30_000;

/**
 * Whether GitHub's pull request shows `head` within HEAD_WAIT_MS: it updates its head a moment after a push lands. A read
 * that fails counts as not seen, since the push already landed: the caller says so.
 */
async function headSeen(command: string, path: string, head: string): Promise<boolean> {
  const until = Date.now() + HEAD_WAIT_MS;
  while (Date.now() < until) {
    const read = await gh(command, path, "pr", "view", "--json", "headRefOid").then((out) => (JSON.parse(out) as { headRefOid: string }).headRefOid, () => null);
    if (read === head) return true;
    await new Promise((wait) => setTimeout(wait, HEAD_LOOK_MS));
  }
  return false;
}

export const pullHandlers: Pick<
  HostHandlers,
  "reviewThreads" | "correctDescription" | "postReplies" | "pullFacts" | "pullTemplate" | "openPull" | "updatePull" | "pullStatus" | "pushPull" | "mergePull" | "pullMergeCommit"
> = {
  pullMergeCommit: async ({ path, gh: command, url }) => {
    const pull = JSON.parse(await gh(command, path, "pr", "view", url, "--json", "mergeCommit")) as { mergeCommit?: { oid?: string } | null };
    return { commit: pull.mergeCommit?.oid ?? null };
  },
  // The description of the branch's pull request, and its unresolved review
  // threads: what a reviewer asked, where, and whose word each waits on, read
  // from the machine with the folder's login.
  reviewThreads: async ({ path, gh: command, login }) => {
    const pull = JSON.parse(await gh(command, path, "pr", "view", "--json", "number,url,body")) as { url: string; body: string };
    const threads = await openThreads(command, path, pull.url, login);
    return {
      description: withPlainLineEnds(pull.body),
      threads: threads.map((thread) => ({
        ...pullThreadOf(thread),
        reviewer: thread.reviewer,
        body: thread.body.slice(0, COMMENT_CHARS),
        replies: thread.replies.map((reply) => ({ ...reply, body: reply.body.slice(0, COMMENT_CHARS) })),
      })),
    };
  },

  correctDescription: async ({ path, login, gh: command, corrections }) => {
    const as = await ghAs(command, path, login);
    const pull = JSON.parse(await as("pr", "view", "--json", "url,body")) as { url: string; body: string };
    const { text, notFound } = corrected(withPlainLineEnds(pull.body), corrections);
    if (notFound.length > 0) {
      throw new Error(`The description of ${pull.url} is not as it was when this was drafted, so no reply was posted. It changed since, or an earlier press already corrected it. Not found exactly once: ${notFound.map((was) => JSON.stringify(was)).join(", ")}. Send this back, so the session reads the description again.`);
    }
    await withBodyFile(text, (file) => as("pr", "edit", pull.url, "--body-file", file));
    return {};
  },

  // The user's press: the commits behind the replies go up first, then each reply.
  postReplies: async ({ path, login, gh: command, replies }) => {
    const as = await ghAs(command, path, login);
    await git(path, "push", "origin", "HEAD");
    let posted = 0;
    let resolved = 0;
    for (const reply of replies) {
      await as(
        "api", "graphql",
        "-f", "query=mutation($thread:ID!,$body:String!){addPullRequestReviewThreadReply(input:{pullRequestReviewThreadId:$thread,body:$body}){comment{url}}}",
        "-f", `thread=${reply.thread}`, "-f", `body=${reply.body}`,
      );
      posted += 1;
      // An answer that asks nothing back closes its conversation: that is our side of the review.
      if (reply.resolve) {
        await resolveThread(as, reply.thread);
        resolved += 1;
      }
    }
    return { posted, resolved };
  },

  pullFacts: async ({ path, gh: command }) => ({
    facts: await gh(command, path, "pr", "view", "--json", "number,state,mergedAt,mergedBy,mergeCommit,closedAt,updatedAt,autoMergeRequest"),
  }),

  pullTemplate: async ({ path }) => {
    const root = (await git(path, "rev-parse", "--show-toplevel")).trim();
    for (const place of TEMPLATE_PLACES) {
      let names: string[];
      try {
        names = await readdir(join(root, place));
      } catch (cause) {
        // A folder the repo lacks holds no template; any other failure is not an answer.
        if ((cause as NodeJS.ErrnoException).code === "ENOENT") continue;
        throw cause;
      }
      const name = names.find((each) => each.toLowerCase() === TEMPLATE_NAME);
      if (!name) continue;
      const file = join(root, place, name);
      if (!(await stat(file)).isFile()) continue;
      return { path: place ? `${place}/${name}` : name, text: await readFile(file, "utf8") };
    }
    return null;
  },

  openPull: async ({ path, title, body, base, login, gh: command, reviewers }) => {
    const as = await ghAs(command, path, login);
    const branch = (await git(path, "symbolic-ref", "--short", "HEAD")).trim();
    const onBranch = JSON.parse(await as("pr", "list", "--head", branch, "--state", "all", "--json", "number,url,state,author")) as BranchPull[];
    const open = onBranch.find((pull) => pull.state === OPEN);
    const ended = onBranch.find((pull) => pull.state !== OPEN);
    if (!open && ended) {
      throw new Error(`The branch ${branch} already had pull request #${ended.number}, now ${ended.state.toLowerCase()} (${ended.url}): I do not open it again. Reopen it on GitHub, or work on a new branch.`);
    }
    if (open) {
      const viewer = (await as("api", "user", "--jq", ".login")).trim();
      if (open.author.login !== viewer) {
        throw new Error(`The branch ${branch} already has pull request #${open.number} by ${open.author.login}, not ${viewer} (${open.url}): I do not take it over.`);
      }
    }
    await git(path, "push", "--set-upstream", "origin", "HEAD");
    let url = open?.url;
    let adopted = open !== undefined;
    let refused: string | null = null;
    if (!url) {
      let out: string;
      try {
        out = await withBodyFile(body, (file) => as("pr", "create", "--title", title, "--body-file", file, "--base", base));
      } catch (cause) {
        // The list can miss a pull request GitHub holds (one opened between the two calls): gh's answer names it.
        const answer = ghFailure(cause);
        const link = answer.split("\n").at(-1) ?? "";
        if (!ALREADY_EXISTS.test(answer) || !/^https?:\/\//.test(link)) throw cause;
        out = link;
        adopted = true;
      }
      url = out.trim().split("\n").at(-1) ?? "";
      if (!/^https?:\/\//.test(url)) throw new Error(`gh printed no pull request link: ${out.trim()}`);
      // The reviewers are asked apart from the open: GitHub refusing one leaves the pull request open, and it is kept.
      if (!adopted) refused = await askReviewers(as, url, reviewers);
    }
    let onGitHub = await pullText(as, url);
    if (refused !== null) {
      // GitHub can refuse a whole ask that lands with its own code-owner requests: the reviewers still missing are asked once more.
      const missing = differsOf(onGitHub, { title, body, reviewers }, null)?.reviewers ?? [];
      if (missing.length > 0) {
        refused = await askReviewers(as, url, missing);
        onGitHub = await pullText(as, url);
      }
    }
    if (adopted && open === undefined) {
      const viewer = (await as("api", "user", "--jq", ".login")).trim();
      if (onGitHub.author.login !== viewer) {
        throw new Error(`The branch ${branch} already has pull request #${onGitHub.number} by ${onGitHub.author.login}, not ${viewer} (${url}): I do not take it over.`);
      }
    }
    return { url, number: onGitHub.number, adopted, differs: differsOf(onGitHub, { title, body, reviewers }, refused) };
  },

  updatePull: async ({ path, url, title, body, reviewers, seen, login, gh: command }) => {
    const as = await ghAs(command, path, login);
    const before = await pullText(as, url);
    if (seen) {
      const now = differsOf(before, { title, body, reviewers }, null);
      if ((now?.title ?? null) !== seen.title || (now?.body ?? null) !== seen.body) return { differs: now, unseen: true };
    }
    await withBodyFile(body, (file) => as("pr", "edit", url, "--title", title, "--body-file", file));
    const missing = differsOf(before, { title, body, reviewers }, null)?.reviewers ?? [];
    const refused = await askReviewers(as, url, missing);
    return { differs: differsOf(await pullText(as, url), { title, body, reviewers }, refused) };
  },

  pullStatus: async ({ path, gh: command, login, draft }) => {
    let out: string;
    try {
      out = await gh(
        command, path, "pr", "view", "--json",
        "number,url,state,isDraft,reviewDecision,statusCheckRollup,mergeStateStatus,baseRefName,latestReviews,reviews,commits,headRefOid,mergeCommit,title,body,reviewRequests",
      );
    } catch (cause) {
      if (/no pull requests found/i.test(String(cause))) return null;
      throw cause;
    }
    const pull = JSON.parse(out) as DraftedParts & {
      number?: number;
      url: string;
      state: string;
      isDraft?: boolean;
      reviewDecision?: string;
      statusCheckRollup?: Check[];
      mergeStateStatus?: string;
      baseRefName?: string;
      latestReviews: { state?: string; submittedAt?: string }[];
      reviews?: Review[];
      commits?: { committedDate?: string }[];
      headRefOid?: string;
      mergeCommit?: { oid?: string } | null;
    };
    // Review threads are not a field of `gh pr view`. When the question
    // fails, none is counted, since the rest of the status still stands.
    const threads = await openThreads(command, path, pull.url, login).catch(() => []);
    const comments = threads.map(pullThreadOf);
    const checks = latestChecks(pull.statusCheckRollup ?? []);
    const approvedBy = approversOf(pull.reviews ?? []);
    return {
      url: pull.url,
      number: pull.number ?? null,
      state:
        pull.state === "MERGED"
          ? ("merged" as const)
          : pull.state === "CLOSED"
            ? ("closed" as const)
            : pull.isDraft
              ? ("draft" as const)
              : ("open" as const),
      checks: checksOf(checks),
      failedRun: failedRunOf(checks, pull.headRefOid),
      head: pull.headRefOid ?? null,
      // GitHub refuses the merge while a rule of the branch is not met, whatever the checks and the review say.
      blocked: pull.mergeStateStatus === "BLOCKED",
      base: pull.baseRefName ?? null,
      conflict: pull.mergeStateStatus === "DIRTY",
      changesAsked: changesAsked(pull.latestReviews, pull.commits ?? []),
      push: pull.state === "OPEN" && pull.headRefOid ? await pushOf(path, pull.headRefOid) : null,
      review:
        pull.reviewDecision === "APPROVED"
          ? ("approved" as const)
          : pull.reviewDecision === "CHANGES_REQUESTED"
            ? ("changes" as const)
            : pull.reviewDecision === "REVIEW_REQUIRED"
              ? ("waiting" as const)
              : reviewAsked(pull, approvedBy),
      approvedBy,
      comments,
      differs: draft ? differsOf(pull, draft, draft.refused) : null,
      mergeCommit: pull.mergeCommit?.oid ?? null,
    };
  },

  // The plugin's push of a resting session's commits: a lease on the head GitHub holds, which the worktree once held,
  // so the push overwrites nothing it did not see, and GitHub refuses it if the branch moved since the read. It never
  // pushes a pull request whose head branch is a main branch.
  pushPull: async ({ path, gh: command }) => {
    const pull = JSON.parse(await gh(command, path, "pr", "view", "--json", "headRefName,headRefOid")) as { headRefName: string; headRefOid: string };
    if (MAIN_BRANCHES.includes(pull.headRefName)) throw new Error(`The pull request's head is ${pull.headRefName}: the plugin never pushes a main branch`);
    const push = await pushOf(path, pull.headRefOid);
    if (!push) throw new Error(`The worktree holds nothing to push over ${pull.headRefOid.slice(0, 7)}, or never held that commit`);
    await git(path, "push", `--force-with-lease=refs/heads/${pull.headRefName}:${push.from}`, "origin", `HEAD:refs/heads/${pull.headRefName}`);
    return { pushed: push.to, seen: await headSeen(command, path, push.to) };
  },

  mergePull: async ({ path, url, head, login, gh: command }) => {
    await (await ghAs(command, path, login))("pr", "merge", url, "--squash", "--match-head-commit", head);
    return { merged: true };
  },
};
