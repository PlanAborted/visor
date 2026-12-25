// The Reviews page's list. bb is a stand-in: its store, the agent tools the
// plugin registers, and a host whose GitHub reads the test holds and releases.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { peerReviewSchema, REVIEWS_CHANGED, type PeerReview } from "../model/index.js";
import entry from "../host.js";
import { REVIEW_STATE } from "../model/index.js";
import { draftsToSend, groupOf, isYourMove, pullsToReview, type SessionRow } from "../read/review.js";
import { signOf } from "../read/reviewsheets.js";
import { createReviews } from "../domains/reviews/index.js";
import { wordsKeeper, type Row } from "../kernel/said.js";
import { VOICED } from "./support/voice.js";
import { tempDir } from "./support/repo.js";

type Tool = { name: string; execute(input: unknown, context: { threadId: string }): Promise<unknown> };
type Pull = { url: string; repo: string; number: number; title: string; author: string; updatedAt: string; isDraft: boolean };

type NamedPull = Pull & { open: boolean; mine: boolean };

const SOURCE = { gh: "gh", cwd: "", login: "me" };
const pull = (number: number): Pull => ({
  url: `https://github.com/acme/api/pull/${number}`,
  repo: "acme/api",
  number,
  title: `Change ${number}`,
  author: "colleague",
  updatedAt: "",
  isDraft: false,
});
const review = (number: number, fields: Partial<PeerReview> = {}): PeerReview =>
  peerReviewSchema.parse({ ...pull(number), source: SOURCE, ...fields });
const DRAFT = { verdict: "approve", does: "It changes the API.", body: "Looks right.", comments: [], checked: ["Read the callers."], unchecked: [] };

/** A hidden review session as bb lists it: working, with nothing in the background and no question. */
const session = (fields: Partial<SessionRow> = {}): SessionRow => ({
  status: "active",
  archivedAt: null,
  deletedAt: null,
  hasPendingInteraction: false,
  activity: { activeBackgroundAgentCount: 0, activeBackgroundCommandCount: 0 },
  ...fields,
});
const IDLE = { status: "idle" } as const;

// The store answers a moment later, as a real one does, so writes that are not queued interleave.
const later = <T,>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 2));

function stand(stored: PeerReview[], answer: (method: string, input: Record<string, unknown>) => Promise<unknown>, timeline: Row[] = [VOICED]) {
  const kv = new Map<string, unknown>([["reviews", stored]]);
  const tools = new Map<string, Tool>();
  const archived: string[] = [];
  const published: string[] = [];
  const listeners: Record<string, ((payload: { thread: { id: string } }) => void)[]> = {};
  const spawned: { environment: unknown; prompt: string; parentNotifications?: string }[] = [];
  // The sessions bb lists, by thread id: a hidden thread is listed only when the call asks for hidden ones.
  const sessions: Record<string, Partial<SessionRow>> = {};
  const refuseSpawn: { cause: Error | null } = { cause: null };
  const bb = {
    storage: { kv: { get: (key: string) => later(kv.get(key)), set: async (key: string, value: unknown) => void kv.set(key, await later(value)) } },
    realtime: { publish: (channel: string) => void published.push(channel) },
    events: { on: (event: string, handler: (payload: { thread: { id: string } }) => void) => void (listeners[event] ??= []).push(handler) },
    log: { warn: () => undefined, info: () => undefined },
    background: { schedule: () => undefined },
    agents: { registerTool: (tool: Tool) => void tools.set(tool.name, tool) },
    hosts: { experimental_client: () => ({ call: (method: string, input: Record<string, unknown>) => answer(method, input) }) },
    sdk: {
      projects: { list: async () => [{ id: "proj", name: "api", sources: [{ type: "local_path", hostId: "host", path: "/code/api" }] }] },
      threads: {
        archive: async ({ threadId }: { threadId: string }) => void archived.push(threadId),
        timeline: async () => ({ rows: timeline, timelinePage: { olderCursor: null } }),
        get: async ({ threadId }: { threadId: string }) => {
          if (!sessions[threadId]) throw new Error("no thread");
          return { ...session(), ...sessions[threadId], id: threadId, environmentId: `env_${threadId}` };
        },
        list: async ({ threadIds, includeHidden }: { threadIds: string[]; includeHidden?: boolean }) =>
          includeHidden ? threadIds.flatMap((id) => (sessions[id] ? [{ ...session(), ...sessions[id], id }] : [])) : [],
        spawn: async (args: { environment: unknown; prompt: string }) => {
          if (refuseSpawn.cause) throw refuseSpawn.cause;
          return (spawned.push(args), (sessions.thr_review = { status: "pending" }), { id: "thr_review" });
        },
      },
      environments: { get: async ({ environmentId }: { environmentId: string }) => ({ hostId: "host", path: `/data/reviews/${environmentId}/api` }) },
    },
  } as unknown as BbPluginApi;
  const { handlers, commands, start, takes } = createReviews(bb, {
    hostId: async () => "host",
    sources: async () => JSON.stringify([SOURCE]),
    chiefId: () => null,
    missingContext: async () => null,
    outward: (_act, _target, run) => run(),
    modeOf: async () => "full",
    records: async () => [],
    keepWords: wordsKeeper(bb),
  });
  // What the Reviews page calls: a read of GitHub, a draft and a submit.
  const reviews = {
    refresh: () => handlers.reviews_list({ refresh: true }),
    draft: (url: string) => handlers.review_draft({ url }),
    submit: handlers.review_submit,
  };
  const stored_ = () => kv.get("reviews") as PeerReview[];
  /** bb archives a thread: the listeners run, and the test waits for the work they start. */
  const archive = async (threadId: string) => {
    fire("thread.archived", threadId);
    await later(undefined);
    await later(undefined);
  };
  const list = async () => (await handlers.reviews_list({ refresh: false })).reviews;
  const fire = (event: string, threadId: string) => listeners[event]?.forEach((handler) => handler({ thread: { id: threadId } }));
  /** What bb visor reviews prints of the reviews the user posted. */
  const posted = async () => JSON.parse((await commands[0]!.run([], {} as never))?.stdout ?? "").myCommentsOnOthers as { verdict: string }[];
  return { reviews, start, takes, posted, tools, archived, spawned, sessions, list, fire, published, stored: stored_, archive, refuseSpawn };
}

test("a draft saved while a refresh waits on GitHub is kept", async () => {
  let release: (value: { pulls: Pull[] }) => void = () => undefined;
  let asked: () => void = () => undefined;
  const reading = new Promise<void>((resolve) => (asked = resolve));
  const { reviews, tools, stored } = stand([review(288, { status: "drafting", threadId: "thr_review" })], () => {
    asked();
    return new Promise((resolve) => (release = resolve));
  });
  const refreshing = reviews.refresh();
  await reading;
  // The review's session saves its draft while GitHub is still being read.
  await tools.get("review_propose")!.execute({ url: pull(288).url, ...DRAFT }, { threadId: "thr_review" });
  release({ pulls: [pull(288)] });
  await refreshing;
  const [kept] = stored();
  assert.equal(kept?.status, "waiting");
  assert.equal(kept?.draft?.body, "Looks right.");
});

test("a review is drafted only after draft-copy ran for it", async () => {
  const timeline: Row[] = [];
  const { tools, stored } = stand([review(288, { status: "drafting", threadId: "thr_review" })], async () => ({ pulls: [pull(288)] }), timeline);
  const propose = () => tools.get("review_propose")!.execute({ url: pull(288).url, ...DRAFT }, { threadId: "thr_review" });
  assert.match(JSON.stringify(await propose()), /Write this draft with the draft-copy skill first/);
  assert.equal(stored()[0]?.status, "drafting");
  timeline.push(VOICED);
  assert.match(String(await propose()), /on the user's Reviews page/);
  assert.equal(stored()[0]?.status, "waiting");
});

test("a review GitHub no longer asks for leaves the list, its session archived with its worktree, unless it was submitted", async () => {
  const dropped: string[] = [];
  const submitted = { event: "approve" as const, at: 1, comments: 0, kept: [] };
  const { reviews, stored, archived, sessions } = stand(
    [
      review(227, { status: "waiting", threadId: "thr_merged", draft: peerReviewSchema.shape.draft.parse(DRAFT) }),
      review(201, { status: "submitted", threadId: "thr_sent", submitted }),
      review(300, { status: "none" }),
      review(302, { status: "drafting", threadId: "thr_drafting" }),
      review(303, { status: "none" }),
    ],
    async (method, input) => {
      if (method === "dropPeerCheckout") return (dropped.push(String(input.path)), { removed: true, reason: null });
      return { pulls: [pull(300)] };
    },
  );
  sessions.thr_merged = IDLE;
  sessions.thr_drafting = IDLE;
  await reviews.refresh();
  assert.deepEqual(stored().map((each) => [each.number, each.requested]), [[300, true], [201, false]]);
  assert.deepEqual(archived, ["thr_merged", "thr_drafting"]);
  assert.deepEqual(dropped, ["/data/reviews/env_thr_merged/api", "/data/reviews/env_thr_drafting/api"]);
});

test("an archived review session gives its worktree back, and another thread's archive calls no host", async () => {
  const dropped: string[] = [];
  const { archive, sessions } = stand([review(288, { status: "submitted", threadId: "thr_review" })], async (method, input) => {
    if (method !== "dropPeerCheckout") throw new Error(`unexpected host call ${method}`);
    dropped.push(String(input.path));
    return { removed: true, reason: null };
  });
  sessions.thr_other = IDLE;
  sessions.thr_review = IDLE;
  await archive("thr_other");
  assert.deepEqual(dropped, []);
  await archive("thr_review");
  assert.deepEqual(dropped, ["/data/reviews/env_thr_review/api"]);
});

test("a source that cannot be read drops nothing", async () => {
  const { reviews, stored, archived } = stand([review(227, { status: "waiting", threadId: "thr_open" })], async () => {
    throw new Error("gh: not logged in");
  });
  const { problems } = await reviews.refresh();
  assert.equal(problems.length, 1);
  assert.deepEqual(stored().map((each) => each.number), [227]);
  assert.deepEqual(archived, []);
});

const TRIAGE = { door: "one-way", reach: "every client's home screen", problem: "Old codes break.", solution: "It renames them." };

test("a triage is kept on its review, and survives a refresh", async () => {
  const { reviews, tools, stored } = stand([review(300)], async () => ({ pulls: [pull(300)] }));
  const answer = await tools.get("review_triage")!.execute({ url: pull(300).url, ...TRIAGE }, { threadId: "thr_triage" });
  assert.equal(typeof answer, "string");
  await reviews.refresh();
  assert.deepEqual(stored()[0]?.triage, TRIAGE);
});

test("a triage of a request the page has not listed yet reads GitHub first; one GitHub does not ask is refused", async () => {
  const { tools, stored } = stand([], async () => ({ pulls: [pull(301)] }));
  await tools.get("review_triage")!.execute({ url: pull(301).url, ...TRIAGE }, { threadId: "thr_triage" });
  assert.deepEqual(stored().map((each) => [each.number, each.triage?.door]), [[301, "one-way"]]);
  const refused = (await tools.get("review_triage")!.execute({ url: pull(999).url, ...TRIAGE }, { threadId: "thr_triage" })) as { isError?: boolean };
  assert.equal(refused.isError, true);
});

test("two writes at once both land", async () => {
  const { tools, stored } = stand([review(300), review(301)], async () => ({ pulls: [pull(300), pull(301)] }));
  const triage = tools.get("review_triage")!;
  await Promise.all([
    triage.execute({ url: pull(300).url, ...TRIAGE }, { threadId: "thr_triage" }),
    triage.execute({ url: pull(301).url, ...TRIAGE, door: "two-way" }, { threadId: "thr_triage" }),
  ]);
  assert.deepEqual(stored().map((each) => [each.number, each.triage?.door]), [[300, "one-way"], [301, "two-way"]]);
});

test("a review posted while a refresh runs is kept as submitted", async () => {
  const draft = peerReviewSchema.shape.draft.parse(DRAFT);
  let refreshed: Promise<unknown> = Promise.resolve();
  const { reviews, stored, archived } = stand([review(288, { status: "waiting", threadId: "thr_review", draft })], async (method) => {
    if (method === "peerRequests") return { pulls: [] };
    // GitHub stops asking for the review once it is posted, and a refresh reads that before the post returns.
    refreshed = reviews.refresh();
    await refreshed;
    return { url: pull(288).url };
  });
  await reviews.submit({ url: pull(288).url, event: "approve", body: "Looks right.", draft: signOf(draft!), kept: [] });
  await refreshed;
  assert.deepEqual(stored().map((each) => [each.number, each.status]), [[288, "submitted"]]);
  assert.deepEqual(archived, ["thr_review"]);
});

test("GitHub is read as the source's account", async () => {
  const logins: unknown[] = [];
  const { reviews } = stand([], async (_method, input) => (logins.push(input.login), { pulls: [] }));
  await reviews.refresh();
  assert.deepEqual(logins, ["me"]);
});

test("a triage GitHub could not be checked is refused as not recorded, not as not asked", async () => {
  const { tools } = stand([], async () => {
    throw new Error("gh: not logged in");
  });
  const refused = (await tools.get("review_triage")!.execute({ url: pull(301).url, ...TRIAGE }, { threadId: "thr_triage" })) as {
    isError?: boolean;
    content: { text: string }[];
  };
  assert.equal(refused.isError, true);
  assert.match(refused.content[0]?.text ?? "", /not recorded: GitHub could not be read/);
});

test("refreshes that overlap share one read of GitHub, so an older read never lands after a newer one", async () => {
  let reads = 0;
  const { reviews } = stand([], async () => (reads++, later({ pulls: [pull(300)] })));
  await Promise.all([reviews.refresh(), reviews.refresh()]);
  assert.equal(reads, 1);
});

test("the host reads review requests with the source account's own token, whichever gh account is active", async (t) => {
  // A gh whose active account is someone else: it answers a search with what its token sees.
  const gh = join(tempDir(t, "reviews-"), "gh");
  writeFileSync(
    gh,
    `#!/bin/bash
if [ "$1 $2 $3" = "auth token --user" ]; then echo "token-of-$4"; exit 0; fi
if [ "$1 $2" = "search prs" ]; then
  if [ "$GH_TOKEN" = "token-of-me" ]; then echo '[{"number":300,"title":"Change 300","url":"u300"}]'; else echo '[]'; fi
  exit 0
fi
exit 1
`,
  );
  chmodSync(gh, 0o755);
  const peerRequests = entry.handlers.peerRequests as unknown as (input: unknown) => Promise<{ pulls: { number: number }[] }>;
  const { pulls } = await peerRequests({ gh, cwd: tmpdir(), login: "me" });
  assert.deepEqual(pulls.map((each) => each.number), [300]);
});

test("the host reads one named pull request: whether it is open, and whether the source's account opened it", async (t) => {
  const gh = join(tempDir(t, "reviews-"), "gh");
  // It answers each view with the pull request it was asked for, and "api user" with the active account.
  writeFileSync(
    gh,
    `#!/bin/bash
if [ "$1 $2 $3" = "auth token --user" ]; then echo "token-of-$4"; exit 0; fi
if [ "$1 $2" = "api user" ]; then echo "active"; exit 0; fi
if [ "$1 $2" = "pr view" ]; then
  case "$3" in
    300) echo '{"number":300,"title":"Change 300","url":"https://github.com/acme/api/pull/300","author":{"login":"Me"},"state":"OPEN"}';;
    301) echo '{"number":301,"title":"Change 301","url":"https://github.com/acme/api/pull/301","author":{"login":"active"},"state":"MERGED"}';;
  esac
  exit 0
fi
exit 1
`,
  );
  chmodSync(gh, 0o755);
  const peerPull = entry.handlers.peerPull as unknown as (input: unknown) => Promise<NamedPull>;
  const read = async (number: string, login: string) => {
    const { repo, open, mine } = await peerPull({ gh, cwd: tmpdir(), login, pull: number });
    return { repo, open, mine };
  };
  assert.deepEqual(await read("300", "me"), { repo: "acme/api", open: true, mine: true });
  assert.deepEqual(await read("301", "me"), { repo: "acme/api", open: false, mine: false });
  assert.deepEqual(await read("301", ""), { repo: "acme/api", open: false, mine: true });
});

/** A host whose GitHub asks the user for no review, and reads the pull requests they name. */
const namedHost = (read: (pull: string) => Promise<NamedPull> | NamedPull, calls: Record<string, unknown>[] = []) => async (method: string, input: Record<string, unknown>) => {
  calls.push({ method, ...input });
  if (method === "peerRequests") return { pulls: [] };
  if (method === "peerPull") return read(String(input.pull));
  if (method === "peerCheckout") return { path: "/data/reviews/x/api", branch: "feature/offers", copied: [] };
  if (method === "dropPeerCheckout") return { removed: true, reason: null };
  throw new Error(`unexpected host call ${method}`);
};
const named = (number: number, fields: Partial<NamedPull> = {}): NamedPull => ({ ...pull(number), open: true, mine: false, ...fields });

test("a pull request the user named goes on the page and is drafted, though GitHub asks them for nothing", async () => {
  const calls: Record<string, unknown>[] = [];
  const { start, reviews, stored, spawned } = stand([], namedHost(() => named(580), calls));
  await start(pull(580).url, null);
  assert.deepEqual(stored().map((each) => [each.number, each.status, each.named, each.requested]), [[580, "drafting", true, true]]);
  assert.match(spawned[0]?.prompt ?? "", /and I want to review it/);
  await reviews.refresh();
  assert.deepEqual(stored().map((each) => [each.number, each.requested]), [[580, true]]);
  // A number is read in the project's own checkout, a link anywhere.
  await assert.rejects(start("580", "proj"), /still drafts/);
  assert.deepEqual(calls.filter((call) => call.method === "peerPull").map((call) => [call.pull, call.cwd]), [
    [pull(580).url, ""],
    [pull(580).url, ""],
    ["580", "/code/api"],
  ]);
});

test("a pull request that cannot be reviewed is refused before it reaches the page", async () => {
  const cases: [Partial<NamedPull>, RegExp][] = [
    [{ mine: true }, /the user's own pull request/],
    [{ open: false }, /merged or closed/],
    [{ repo: "acme/other" }, /No bb project for acme\/other/],
  ];
  for (const [fields, reason] of cases) {
    const { start, stored, spawned } = stand([], namedHost(() => named(580, fields)));
    await assert.rejects(start(pull(580).url, null), reason);
    assert.deepEqual([stored(), spawned], [[], []]);
  }
  const { start } = stand([], namedHost(() => Promise.reject(new Error("gh: not found"))));
  await assert.rejects(start(pull(580).url, null), /cannot be read: gh: not found/);
});

test("the Reviews page takes a colleague's pull request in a bb project's repo, merged or not, and no other", async () => {
  const cases: [Partial<NamedPull>, boolean][] = [[{}, true], [{ mine: true }, false], [{ open: false }, true], [{ repo: "acme/other" }, false]];
  for (const [fields, want] of cases) {
    const { takes, stored } = stand([], namedHost(() => named(580, fields)));
    assert.equal(await takes("580", "proj"), want, JSON.stringify(fields));
    assert.deepEqual(stored(), []);
  }
  const unread = stand([], namedHost(() => Promise.reject(new Error("gh: not found"))));
  assert.equal(await unread.takes("https://github.com/acme/other/pull/9", "proj"), false);
  await assert.rejects(unread.takes(pull(580).url, "proj"), /cannot be read/);
});

test("an ask orders a peer review when its first line opens with one of a pull request", () => {
  const LINK = pull(580).url;
  const cases: [string, string[]][] = [
    [`Review a colleague's pull request for the user: ${LINK}, "feat: coupons", base main.\n\nThe twin is https://github.com/acme/api/pull/581.`, [LINK]],
    [`Review a colleague's pull request again, this time with the team's review skill: ${LINK} (DEMO-1), base main.`, [LINK]],
    ["Please do a fresh code review of PR 580", ["580"]],
    ["Re-review pull request #580 and #581", ["580", "581"]],
    [`Review the colleague's pull request below.\n${LINK}`, [LINK]],
    [`Watch acme/api for a colleague's pull request that fixes the failing CI checks, and review it as soon as it opens.\nTheir open one is #576, not ${LINK}.`, []],
    [`DEMO-1 Review a colleague's pull request: ${LINK}`, [LINK]],
    [`[DEMO-1]: review the changes in ${LINK}`, [LINK]],
    [`Review a colleague's CI pull request: ${LINK}`, [LINK]],
    ["Review all 4 of these pull requests: #580, #581", ["580", "581"]],
    [`Review both of the pull requests: ${LINK}`, [LINK]],
    [`Review for the user a colleague's pull request: ${LINK}`, [LINK]],
    ["Review the full diff of PR 580", ["580"]],
    ["Review the latest commits of PR 580", ["580"]],
    [`Review the comments on PR 580`, []],
    ["Review the QA of PR 580 and say what is left to test", []],
    ["Review whether PR 580 can ship before its backend", []],
    ["Review the ticket DEMO-1 against PR 580", []],
    [`Review the failing checks on ${LINK}`, []],
    ["Review the onboarding copy.\nIt came with PR 580.", []],
    [`Answer the review on ${LINK}`, []],
    [`Reviewers of ${LINK} wait on an answer`, []],
  ];
  for (const [ask, want] of cases) assert.deepEqual(pullsToReview(ask), want, ask);
});

test("a draft Claude wrote again with as many comments is refused, and so is a second press while the first is on its way", async () => {
  const draft = peerReviewSchema.shape.draft.parse(DRAFT)!;
  let posts = 0;
  let second: Promise<unknown> = Promise.resolve();
  const { reviews, stored } = stand([review(288, { status: "waiting", draft: { ...draft, body: "Written again." } })], async () => {
    posts += 1;
    second = assert.rejects(reviews.submit(press), /on its way/);
    await second;
    return { url: pull(288).url };
  });
  const press = { url: pull(288).url, event: "approve" as const, body: "Looks right.", draft: signOf({ ...draft, body: "Written again." }), kept: draft.comments.map(() => false) };
  await assert.rejects(reviews.submit({ ...press, draft: signOf(draft) }), /wrote the review again/);
  assert.deepEqual([posts, stored()[0]?.status], [0, "waiting"]);
  await reviews.submit(press);
  await second;
  assert.equal(posts, 1);
});

test("each review the user posted on one pull request is kept for the retro", async () => {
  const submitted = { event: "comment" as const, at: 1, comments: 0, kept: [] };
  const draft = peerReviewSchema.shape.draft.parse(DRAFT);
  const { reviews, posted } = stand([review(611, { named: true, status: "waiting", draft, submitted })], async () => ({ url: pull(611).url }));
  await reviews.submit({ url: pull(611).url, event: "approve", body: "Looks right.", draft: signOf(draft!), kept: [] });
  assert.deepEqual((await posted()).map((each) => each.verdict), ["comment", "approve"]);
});

test("a named review whose session cannot start says it is on the page all the same", async () => {
  const { start, stored, refuseSpawn } = stand([], namedHost(() => named(580)));
  refuseSpawn.cause = new Error("bb is down");
  await assert.rejects(start(pull(580).url, null), /is on the Reviews page, but no new draft started: bb is down/);
  assert.deepEqual(stored().map((each) => [each.number, each.status]), [[580, "none"]]);
});

test("a named review leaves the page once its pull request is closed, and stays while GitHub cannot say", async () => {
  const { reviews, stored, archived, sessions } = stand(
    [
      review(580, { named: true, status: "waiting", threadId: "thr_open" }),
      review(581, { named: true, status: "waiting", threadId: "thr_closed" }),
      review(582, { named: true, status: "waiting", threadId: "thr_unread" }),
    ],
    namedHost((url) => {
      if (url.endsWith("582")) return Promise.reject(new Error("gh: timeout"));
      return url.endsWith("581") ? named(581, { open: false }) : named(580, { title: "A new title" });
    }),
  );
  sessions.thr_closed = IDLE;
  const { problems } = await reviews.refresh();
  assert.deepEqual(stored().map((each) => [each.number, each.title, each.requested]), [[580, "A new title", true], [582, "Change 582", true]]);
  assert.deepEqual(archived, ["thr_closed"]);
  assert.match(problems.join(), /582: gh: timeout/);
});

test("a closed named review leaves the page though its source cannot be listed", async () => {
  const host = namedHost(() => named(581, { open: false }));
  const { reviews, stored } = stand([review(581, { named: true })], (method, input) =>
    method === "peerRequests" ? Promise.reject(new Error("gh: search failed")) : host(method, input),
  );
  await reviews.refresh();
  assert.deepEqual(stored(), []);
});

test("a pull request named during a refresh is kept", async () => {
  let refreshed: Promise<unknown> = Promise.resolve();
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  const host = namedHost(() => named(580));
  const { start, reviews, stored } = stand([], async (method, input) => {
    if (method === "peerRequests") await held;
    return host(method, input);
  });
  refreshed = reviews.refresh();
  await later(null);
  await start(pull(580).url, null);
  release();
  await refreshed;
  assert.deepEqual(stored().map((each) => each.number), [580]);
});

test("a review already posted is drafted afresh when the user names it again, and what they posted is kept", async () => {
  const submitted = { event: "approve" as const, at: 1, comments: 0, kept: [] };
  let open = true;
  const { start, reviews, stored, sessions } = stand(
    [review(611, { status: "submitted", threadId: "thr_sent", submitted, requested: false })],
    namedHost(() => named(611, { open })),
  );
  sessions.thr_sent = { ...IDLE, archivedAt: 1 };
  await start(pull(611).url, null);
  assert.deepEqual(stored().map((each) => [each.status, each.requested, each.submitted]), [["drafting", true, submitted]]);
  // Merged before the second review is posted: the first stays for the retro.
  open = false;
  await reviews.refresh();
  assert.deepEqual(stored().map((each) => [each.status, each.requested, each.submitted]), [["submitted", false, submitted]]);
});

test("a review's session reads a worktree of the pull request made from the project's checkout", async () => {
  const asked: Record<string, unknown>[] = [];
  const { reviews, spawned, stored } = stand([review(288)], async (method, input) => {
    if (method !== "peerCheckout") throw new Error(`unexpected host call ${method}`);
    asked.push(input);
    return { path: "/data/reviews/x/api", branch: "feature/offers", copied: [".env"] };
  });
  await reviews.draft(pull(288).url);
  assert.equal(asked[0]?.source, "/code/api");
  assert.equal(asked[0]?.url, pull(288).url);
  assert.deepEqual(spawned[0]?.environment, { type: "host", hostId: "host", workspace: { type: "unmanaged", path: "/data/reviews/x/api" } });
  assert.match(spawned[0]?.prompt ?? "", /worktree of the pull request's head branch/);
  assert.deepEqual([stored()[0]?.status, stored()[0]?.threadId], ["drafting", "thr_review"]);
});

test("a review whose session bb refuses to start gives its worktree back", async () => {
  const calls: string[] = [];
  const { reviews, refuseSpawn, stored } = stand([review(288)], async (method, input) => {
    calls.push(`${method} ${String(input.path ?? input.source)}`);
    if (method === "dropPeerCheckout") return { removed: true, reason: null };
    return { path: "/data/reviews/x/api", branch: "feature/offers", copied: [] };
  });
  refuseSpawn.cause = new Error("HTTP 409: Workspace path is inside bb-managed storage");
  await assert.rejects(reviews.draft(pull(288).url), /bb-managed storage/);
  assert.deepEqual(calls, ["peerCheckout /code/api", "dropPeerCheckout /data/reviews/x/api"]);
  assert.equal(stored()[0]?.status, "none");
});

test("a review marked drafting takes its state from its session, read as a hidden thread", async () => {
  const cases: [string, Partial<SessionRow> | null, string][] = [
    ["pending", { status: "pending" }, REVIEW_STATE.starting],
    ["starting", { status: "starting" }, REVIEW_STATE.starting],
    ["active", { status: "active" }, REVIEW_STATE.drafting],
    ["stopping", { status: "stopping" }, REVIEW_STATE.drafting],
    ["idle with a background agent", { ...IDLE, activity: { activeBackgroundAgentCount: 1, activeBackgroundCommandCount: 0 } }, REVIEW_STATE.background],
    ["idle with a background command", { ...IDLE, activity: { activeBackgroundAgentCount: 0, activeBackgroundCommandCount: 1 } }, REVIEW_STATE.background],
    ["active with a question", { hasPendingInteraction: true }, REVIEW_STATE.asksYou],
    ["idle with a question", { ...IDLE, hasPendingInteraction: true }, REVIEW_STATE.asksYou],
    ["error", { status: "error" }, REVIEW_STATE.failed],
    ["idle", IDLE, REVIEW_STATE.stopped],
    ["archived", { archivedAt: 1 }, REVIEW_STATE.stopped],
    ["deleted", { deletedAt: 1 }, REVIEW_STATE.stopped],
    ["not listed", null, REVIEW_STATE.stopped],
  ];
  const { sessions, list } = stand(
    cases.map((_, index) => review(400 + index, { status: "drafting", threadId: `thr_${index}` })),
    async () => ({ pulls: [] }),
  );
  cases.forEach(([, row], index) => row && (sessions[`thr_${index}`] = row));
  const states = (await list()).map((each) => each.state);
  assert.deepEqual(
    cases.map(([name], index) => [name, states[index]]),
    cases.map(([name, , want]) => [name, want]),
  );
});

test("a review's status decides its state before its session does", async () => {
  const draft = peerReviewSchema.shape.draft.parse(DRAFT);
  const submitted = { event: "approve" as const, at: 1, comments: 0, kept: [] };
  const { sessions, list } = stand(
    [
      review(300),
      review(301, { status: "waiting", threadId: "thr_a", draft }),
      review(302, { status: "submitted", threadId: "thr_b", submitted }),
    ],
    async () => ({ pulls: [] }),
  );
  sessions.thr_a = { status: "active" };
  sessions.thr_b = { status: "active" };
  assert.deepEqual((await list()).map((each) => each.state), [REVIEW_STATE.ask, REVIEW_STATE.drafted, REVIEW_STATE.submitted]);
});

test("Draft again is refused while the session starts, works, waits on its background work or on the user; a failed or stopped one is archived and a fresh one starts", async () => {
  const calls: string[] = [];
  const { reviews, spawned, archived, sessions, stored } = stand([review(288, { status: "drafting", threadId: "thr_old" })], async (method, input) => {
    calls.push(`${method} ${String(input.path ?? input.source)}`);
    if (method === "dropPeerCheckout") return later({ removed: true, reason: null });
    if (method !== "peerCheckout") throw new Error(`unexpected host call ${method}`);
    return { path: "/data/reviews/x/api", branch: "feature/offers", copied: [] };
  });
  const live: Partial<SessionRow>[] = [
    { status: "starting" },
    { status: "active" },
    { ...IDLE, activity: { activeBackgroundAgentCount: 1, activeBackgroundCommandCount: 0 } },
    { ...IDLE, hasPendingInteraction: true },
  ];
  for (const row of live) {
    sessions.thr_old = row;
    await assert.rejects(reviews.draft(pull(288).url), /still drafts/, JSON.stringify(row));
  }
  assert.equal(spawned.length, 0);
  sessions.thr_old = { status: "error" };
  await reviews.draft(pull(288).url);
  assert.deepEqual(archived, ["thr_old"]);
  // The earlier worktree gives the head branch's name back before the fresh one takes it.
  assert.deepEqual(calls, ["dropPeerCheckout /data/reviews/env_thr_old/api", "peerCheckout /code/api"]);
  // The fresh session stops in its turn: Draft again archives it in turn and starts another.
  sessions.thr_review = IDLE;
  const fresh = await reviews.draft(pull(288).url);
  assert.deepEqual(archived, ["thr_old", "thr_review"]);
  assert.equal(spawned[0]?.parentNotifications, "stuck");
  assert.deepEqual([stored()[0]?.status, stored()[0]?.threadId], ["drafting", "thr_review"]);
  assert.equal(fresh.state, REVIEW_STATE.starting);
});

test("a change of a review session's state reaches the page; another thread's does not", async () => {
  const { fire, published } = stand([review(288, { status: "drafting", threadId: "thr_review" })], async () => ({ pulls: [] }));
  for (const event of ["thread.active", "thread.idle", "thread.failed", "thread.archived", "interaction.pending"]) {
    published.length = 0;
    fire(event, "thr_other");
    fire(event, "thr_review");
    await later(null);
    await later(null);
    assert.deepEqual(published, [REVIEWS_CHANGED], event);
  }
});

test("Draft again archives no session that bb no longer lists or already archived", async () => {
  const { reviews, archived, sessions, spawned } = stand(
    [review(288, { status: "drafting", threadId: "thr_gone" }), review(289, { status: "drafting", threadId: "thr_archived" })],
    async () => ({ pulls: [] }),
  );
  sessions.thr_archived = { ...IDLE, archivedAt: 1 };
  await reviews.draft(pull(288).url);
  await reviews.draft(pull(289).url);
  assert.deepEqual(archived, []);
  assert.equal(spawned.length, 2);
});

test("each state has one group of the Reviews page, and the user's move is a draft, a question or Draft again", () => {
  const want = {
    [REVIEW_STATE.ask]: ["asked", false],
    [REVIEW_STATE.starting]: ["drafting", false],
    [REVIEW_STATE.drafting]: ["drafting", false],
    [REVIEW_STATE.background]: ["drafting", false],
    [REVIEW_STATE.asksYou]: ["drafting", true],
    [REVIEW_STATE.failed]: ["stopped", true],
    [REVIEW_STATE.stopped]: ["stopped", true],
    [REVIEW_STATE.drafted]: ["drafted", true],
    [REVIEW_STATE.submitted]: ["submitted", false],
  };
  assert.deepEqual(
    Object.fromEntries(Object.values(REVIEW_STATE).map((state) => [state, [groupOf(state), isYourMove(state)]])),
    want,
  );
});

test("the Reviews badge counts only the drafts the user can send and did not send", () => {
  const reviews = [...Object.values(REVIEW_STATE), REVIEW_STATE.drafted].map((state) => ({ state }));
  assert.equal(draftsToSend(reviews), 2);
  assert.equal(draftsToSend(reviews.filter((review) => review.state !== REVIEW_STATE.drafted)), 0);
});
