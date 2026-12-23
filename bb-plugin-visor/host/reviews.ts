// A colleague's pull request: the requests for the user's review, one read in full, the worktree its review reads, and the review the user submits.
import { mkdir, mkdtemp, realpath, rm, rmdir, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { repoOfPull, type HostHandlers } from "../model/index.js";
import { copyIgnored, ENV_PATHS, envFile, INSTRUCTION_PATHS, instructionFile, removeWorktree } from "./repos.js";
import { run, MAX, gh, ghAs, git } from "./run.js";

/**
 * Where the plugin keeps the worktrees of review sessions. bb refuses a session's folder inside its own storage,
 * which holds the plugin's data folder, so they live outside it, in the user's state folder.
 */
const reviewsOf = () => join(homedir(), ".local", "state", "bb-work", "reviews");

/** The git config key that holds the commit a review's branch was made at: only an unmoved branch is deleted. */
const reviewMark = (branch: string) => `branch.${branch}.workReviewAt`;

/** The main checkout of the repo a folder is in: the folder that holds the shared .git. */
async function mainCheckout(path: string): Promise<string> {
  return dirname(resolve(path, (await git(path, "rev-parse", "--git-common-dir")).trim()));
}

export const reviewHandlers: Pick<HostHandlers, "peerRequests" | "peerPull" | "peerRead" | "peerCheckout" | "dropPeerCheckout" | "peerSubmit"> = {
  peerRequests: async ({ gh: command, cwd, login }) => {
    const at = cwd || homedir();
    // Read as the source's own account, whichever is active, as the pr-triage gate reads:
    // read as another, every request would look withdrawn and its draft would be dropped.
    // An account gh holds no token for fails the read, which drops nothing.
    const env = login === "" ? process.env : { ...process.env, GH_TOKEN: (await gh(command, at, "auth", "token", "--user", login)).trim() };
    const rows = JSON.parse(
      (await run(
        command,
        ["search", "prs", "--review-requested=@me", "--state=open", "--limit", "50", "--json", "number,title,url,repository,author,updatedAt,isDraft"],
        { cwd: at, maxBuffer: MAX, env },
      )).stdout,
    ) as {
      number: number; title: string; url: string; updatedAt?: string; isDraft?: boolean;
      repository?: { nameWithOwner?: string }; author?: { login?: string };
    }[];
    return {
      pulls: rows.map((row) => ({
        url: row.url,
        repo: row.repository?.nameWithOwner ?? "",
        number: row.number,
        title: row.title,
        author: row.author?.login ?? "",
        updatedAt: row.updatedAt ?? "",
        isDraft: row.isDraft ?? false,
      })),
    };
  },

  peerPull: async ({ gh: command, cwd, login, pull }) => {
    const as = await ghAs(command, cwd || homedir(), login);
    const row = JSON.parse(await as("pr", "view", pull, "--json", "number,title,url,author,updatedAt,isDraft,state")) as {
      number: number; title: string; url: string; author?: { login?: string }; updatedAt?: string; isDraft?: boolean; state: string;
    };
    const author = row.author?.login ?? "";
    const me = login || (await as("api", "user", "--jq", ".login")).trim();
    return {
      url: row.url,
      repo: repoOfPull(row.url) ?? "",
      number: row.number,
      title: row.title,
      author,
      updatedAt: row.updatedAt ?? "",
      isDraft: row.isDraft ?? false,
      open: row.state === "OPEN",
      mine: author.toLowerCase() === me.toLowerCase(),
    };
  },

  peerRead: async ({ gh: command, cwd, url }) => {
    const at = cwd || homedir();
    const pull = JSON.parse(
      await gh(command, at, "pr", "view", url, "--json", "title,body,author,baseRefName,headRefName,files"),
    ) as {
      title: string; body?: string; author?: { login?: string }; baseRefName?: string; headRefName?: string;
      files?: { path: string; additions?: number; deletions?: number }[];
    };
    const diff = await gh(command, at, "pr", "diff", url);
    const LIMIT = 250_000;
    return {
      title: pull.title,
      body: pull.body ?? "",
      author: pull.author?.login ?? "",
      base: pull.baseRefName ?? "",
      head: pull.headRefName ?? "",
      files: (pull.files ?? []).map((file) => ({
        path: file.path,
        additions: file.additions ?? 0,
        deletions: file.deletions ?? 0,
      })),
      diff: diff.slice(0, LIMIT),
      cut: diff.length > LIMIT,
    };
  },

  // The checkout's branch and its files stay as they are: git fetches the pull request into it, adds the worktree,
  // and marks the branch it made in its config, which dropPeerCheckout reads.
  // The env files and the instructions git ignores come along. Its node_modules do not: they belong to
  // the checkout's branch, whose lockfile may differ from the pull request's.
  peerCheckout: async ({ gh: command, cwd, url, source, id }) => {
    const { headRefName: head, headRefOid: commit, number } = JSON.parse(
      await gh(command, cwd || homedir(), "pr", "view", url, "--json", "headRefName,headRefOid,number"),
    ) as { headRefName: string; headRefOid: string; number: number };
    const prefix = (await git(source, "rev-parse", "--show-prefix")).trim();
    const main = await mainCheckout(source);
    // The commit is GitHub's own answer, not FETCH_HEAD, which another fetch in the checkout can replace meanwhile.
    await git(main, "fetch", "--quiet", "origin", `pull/${number}/head`);
    const root = join(reviewsOf(), id, basename(main));
    await mkdir(dirname(root), { recursive: true });
    const taken = await git(main, "rev-parse", "--verify", "--quiet", `refs/heads/${head}`).then(() => true, () => false);
    if (taken) {
      await git(main, "worktree", "add", "--quiet", "--detach", root, commit);
    } else {
      // Made from a commit, the branch has no upstream: bb finds its pull request by the branch's name.
      await git(main, "worktree", "add", "--quiet", "-b", head, root, commit);
      await git(main, "config", reviewMark(head), commit);
    }
    let copied: string[];
    try {
      copied = await copyIgnored(main, root, [...ENV_PATHS, ...INSTRUCTION_PATHS], (file) => envFile(file) || instructionFile(file));
    } catch (cause) {
      // No session reads a worktree whose copy failed: it goes, forced, as it holds only what was copied.
      await git(main, "worktree", "remove", "--force", root);
      await rmdir(dirname(root));
      if (!taken) {
        await git(main, "config", "--unset", reviewMark(head));
        await git(main, "update-ref", "-d", `refs/heads/${head}`, commit);
      }
      throw cause;
    }
    return { path: prefix ? join(root, prefix).replace(/\/$/, "") : root, branch: taken ? null : head, copied };
  },

  // A branch that moved since peerCheckout made it holds someone's commits, and stays.
  dropPeerCheckout: async ({ path }) => {
    const kept = { removed: false, reason: `${path} is not a review's worktree` };
    const reviews = await realpath(reviewsOf()).catch(() => null);
    const real = await realpath(path).catch(() => null);
    if (reviews === null || real === null) return kept;
    const under = relative(reviews, real);
    if (under === "" || under.startsWith("..")) return kept;
    const top = (await git(real, "rev-parse", "--show-toplevel")).trim();
    const branch = (await git(top, "rev-parse", "--abbrev-ref", "HEAD")).trim();
    const main = await mainCheckout(top);
    const removed = await removeWorktree(main, top);
    if (!removed.removed) return removed;
    await rmdir(dirname(top));
    const made = branch === "HEAD" ? "" : await git(main, "config", "--get", reviewMark(branch)).then((sha) => sha.trim(), () => "");
    if (made === "") return removed;
    await git(main, "config", "--unset", reviewMark(branch));
    const now = (await git(main, "rev-parse", `refs/heads/${branch}`)).trim();
    if (now === made) await git(main, "update-ref", "-d", `refs/heads/${branch}`, made);
    return removed;
  },

  // The one write of a review: it runs only from the user's press on the Reviews page.
  peerSubmit: async ({ gh: command, cwd, login, url, event, body, comments }) => {
    const at = cwd || homedir();
    const as = await ghAs(command, at, login);
    const where = /github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/.exec(url);
    if (!where) throw new Error(`Not a GitHub pull request link: ${url}`);
    const folder = await mkdtemp(join(tmpdir(), "work-review-"));
    const file = join(folder, "review.json");
    try {
      await writeFile(
        file,
        JSON.stringify({
          event: event === "approve" ? "APPROVE" : "COMMENT",
          body,
          comments: comments.map((each) => ({ path: each.path, line: each.line, side: "RIGHT", body: each.body })),
        }),
      );
      const answer = JSON.parse(
        await as("api", "--method", "POST", `repos/${where[1]}/${where[2]}/pulls/${where[3]}/reviews`, "--input", file),
      ) as { html_url?: string };
      return { url: answer.html_url ?? url };
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  },
};
