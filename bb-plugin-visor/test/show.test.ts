// A show from the plugin: the host starts show-tell into the thread's storage and reads its result back, and the
// result reaches the session as the user's message with its frames as images. A stand-in script plays show-tell.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { showHandlers } from "../host/show.js";
import { createKernel, typedSince, userSaid } from "../kernel/index.js";
import { createShow, SHOW_SWEEP_SERVICE } from "../domains/show/index.js";
import { hostClient, hostContract, SHOW_KEEP_DAYS, SHOW_KEEP_MS, showDetail, showLines, shownApp, taskSchema, type ShowFolder, type ShowResult, type Task } from "../model/index.js";
import plugin from "../server.js";
import { applyIntent } from "../domains/intent/index.js";
import { aRepo, call, refusal, workHost } from "./support/host.js";
import { tempDir } from "./support/repo.js";
import { until } from "./support/until.js";

/** Where the test's home holds its stand-in show-tell, named as the tools setting names it, "~" for the home. */
const SHOW_TELL_PATH = "visor/show-tell/.build/release/show-tell";
const startShow = showHandlers.showStart as unknown as (input: { out: string; label: string; bin: string }) => Promise<object>;
const showStart = (input: { out: string; label: string }) => startShow({ ...input, bin: `~/${SHOW_TELL_PATH}` });
const showWait = showHandlers.showWait as unknown as (input: { out: string; waitMs: number }) => Promise<{ result: ShowResult | null }>;
const showFrames = showHandlers.showFrames as unknown as (input: { paths: string[] }) => Promise<{ frames: string[] }>;
const showFolders = showHandlers.showFolders as unknown as (input: { root: string }) => Promise<{ shows: ShowFolder[] }>;
const showDelete = showHandlers.showDelete as unknown as (input: { out: string }) => Promise<object>;
const showStarted = showHandlers.showStarted as unknown as (input: { out: string; taskId: string }) => Promise<object>;
const WAIT_MS = 10_000;

/** What the plugin logs, as it logs it: a cleanup tells only the log what it did. */
function logsOf(bb: { log: { info: (line: string) => void; warn: (line: string) => void } }): string[] {
  const lines: string[] = [];
  const { info, warn } = bb.log;
  bb.log.info = (line) => (lines.push(line), info(line));
  bb.log.warn = (line) => (lines.push(line), warn(line));
  return lines;
}

/** A sent show as show-tell writes it, with two frames in the show's folder. */
const sentIn = (out: string): ShowResult => ({
  status: "sent",
  durationMs: 12400,
  sentences: [{ startMs: 3100, text: "Move this button here.", locale: "en-CA" }],
  words: [{ startMs: 3100, endMs: 3400, text: "Move" }],
  frames: [
    { atMs: 3900, path: join(out, "frame-0m03.900s.jpg"), why: "cue", word: "this" },
    { atMs: 12400, path: join(out, "frame-0m12.400s.jpg"), why: "last" },
  ],
  video: join(out, "video.mov"),
  audio: join(out, "audio.m4a"),
});

/** Writes each frame of a sent show into its folder, its bytes naming it, as show-tell writes the JPEGs. */
const writeFrames = (result: ShowResult) => {
  for (const { path } of result.frames ?? []) writeFileSync(path, `bytes of ${basename(path)}`);
};

/** bb's attachment upload as a project's: it keeps what it got and names each file as bb stores a paste. */
function attachments() {
  const uploads: { projectId: string; filename: string; mimeType: string; bytes: string }[] = [];
  const upload = async ({ projectId, clientFile, filename, mimeType }: { projectId: string; clientFile: Uint8Array; filename: string; mimeType: string }) => {
    uploads.push({ projectId, filename, mimeType, bytes: Buffer.from(clientFile).toString() });
    return { type: "localImage", path: `image-${uploads.length}-${filename}`, name: filename, sizeBytes: clientFile.length };
  };
  return { uploads, sdk: { attachments: { upload } } };
}

/** A home of the test's own, where the host looks for show-tell: the laptop's own build is never run. */
function homeOf(t: TestContext): string {
  const home = tempDir(t, "home-");
  const before = process.env.HOME;
  process.env.HOME = home;
  t.after(() => (process.env.HOME = before));
  return home;
}

/** A stand-in for show-tell, where bin/setup-bb builds it in the test's home: `body` runs with $out set to its --out folder. */
function standIn(t: TestContext, body: string): string {
  const script = join(homeOf(t), SHOW_TELL_PATH);
  mkdirSync(dirname(script), { recursive: true });
  writeFileSync(script, `#!/bin/bash\nout=$2\n${body}\n`);
  chmodSync(script, 0o755);
  return script;
}

/** A stand-in that writes `result` whole, as show-tell does, once a release file shows up in its folder. */
const writesOnRelease = (t: TestContext, result: (out: string) => ShowResult) =>
  standIn(t, `until [ -f "$out/release" ]; do sleep 0.05; done\ncat > "$out/result.json.part" <<'JSON'\n${JSON.stringify(result("OUT"))}\nJSON\nsed "s#OUT#$out#g" "$out/result.json.part" > "$out/result.json.tmp" && mv "$out/result.json.tmp" "$out/result.json"`);

test("a show started on the host records until it ends, and its wait then reads its result", async (t) => {
  writesOnRelease(t, sentIn);
  const out = join(tempDir(t, "show-"), "show", "1");
  await showStart({ out, label: "Add the export" });
  assert.deepEqual(await showWait({ out, waitMs: 0 }), { result: null });
  writeFileSync(join(out, "release"), "");
  assert.deepEqual(await showWait({ out, waitMs: WAIT_MS }), { result: sentIn(out) });
});

test("a show asks show-tell to bring bb back to the front when it stops", async (t) => {
  standIn(t, 'echo "$@" > "$out/args"; exit 1');
  const out = join(tempDir(t, "show-"), "1");
  await showStart({ out, label: "Add the export" });
  await showWait({ out, waitMs: WAIT_MS });
  assert.match(readFileSync(join(out, "args"), "utf8"), /--return-to dev\.bb\.desktop\n/);
});

test("a show-tell that ends with no result is a failed show that says what it printed", async (t) => {
  standIn(t, 'echo "show-tell: the display went away" >&2; exit 1');
  const out = join(tempDir(t, "show-"), "1");
  await showStart({ out, label: "Add the export" });
  const { result } = await showWait({ out, waitMs: WAIT_MS });
  assert.equal(result?.status, "failed");
  assert.match(result?.error ?? "", /show-tell ended with no result: show-tell: the display went away/);
});

test("a show on a laptop where show-tell is not built fails at its start, naming the fix", async (t) => {
  homeOf(t);
  await assert.rejects(showStart({ out: join(tempDir(t, "show-"), "1"), label: "x" }), /show-tell is not built at .*: run the setup's bin\/setup-bb/);
});

test("the host lists every show folder in the thread storage, with the tasks it started and whether it still records", async (t) => {
  writesOnRelease(t, sentIn);
  const root = tempDir(t, "storage-");
  const sent = join(root, "thr_chief", "show", "1797605869533");
  mkdirSync(sent, { recursive: true });
  writeFileSync(join(sent, "result.json"), JSON.stringify(sentIn(sent)));
  writeFileSync(join(sent, "started.json"), JSON.stringify(["thr_task"]));
  const lost = join(root, "thr_chief", "show", "1797567805274");
  mkdirSync(lost, { recursive: true });
  writeFileSync(join(lost, "show.pid"), "999999999");
  const live = join(root, "thr_task", "show", "1797606722068");
  await showStart({ out: live, label: "Add the export" });
  mkdirSync(join(root, "thr_task", "show", "notes"));
  mkdirSync(join(root, "thr_plain", "proof"), { recursive: true });
  writeFileSync(join(root, ".DS_Store"), "");
  // A symlink a session could plant, and a copy that is no thread: the cleanup never lists through either.
  const elsewhere = join(tempDir(t, "elsewhere-"), "1797605869533");
  mkdirSync(elsewhere, { recursive: true });
  mkdirSync(join(root, "thr_planted"));
  symlinkSync(dirname(elsewhere), join(root, "thr_planted", "show"));
  symlinkSync(join(root, "thr_chief"), join(root, "thr_link"));
  mkdirSync(join(root, "thr_chief copy", "show", "1797567805274"), { recursive: true });

  const { shows } = await showFolders({ root });
  const byId = (a: ShowFolder, b: ShowFolder) => a.showId.localeCompare(b.showId);
  assert.deepEqual(shows.sort(byId), [
    { threadId: "thr_chief", showId: "1797567805274", started: [], recording: false },
    { threadId: "thr_chief", showId: "1797605869533", started: ["thr_task"], recording: false },
    { threadId: "thr_task", showId: "1797606722068", started: [], recording: true },
  ]);
  writeFileSync(join(live, "release"), "");
  await showWait({ out: live, waitMs: WAIT_MS });
});

test("a show call refuses a folder that is not a show's, or climbs out of one", () => {
  for (const out of ["/storage/thr_chief", "/storage/thr_chief/show", "/storage/thr_chief/show/../../x/show/1", "storage/thr_chief/show/1"]) {
    assert.equal(hostContract.showDelete.input.safeParse({ out }).success, false, out);
  }
  assert.equal(hostContract.showDelete.input.safeParse({ out: "/storage/thr_chief/show/1797605869533" }).success, true);
});

test("a started mark adds a task to a show once, and a delete leaves no folder, even twice", async (t) => {
  const out = join(tempDir(t, "storage-"), "thr_chief", "show", "1797605869533");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "frame-0m03.900s.jpg"), "bytes");
  await showStarted({ out, taskId: "thr_a" });
  await showStarted({ out, taskId: "thr_b" });
  await showStarted({ out, taskId: "thr_a" });
  assert.deepEqual(JSON.parse(readFileSync(join(out, "started.json"), "utf8")), ["thr_a", "thr_b"]);
  await showDelete({ out });
  assert.equal(existsSync(out), false);
  assert.equal(existsSync(dirname(out)), true);
  await showDelete({ out });
});

test("a show records into the thread's storage on its machine, named by the thread, and is sent after what the user typed, with the frames as images", async (t) => {
  writesOnRelease(t, sentIn);
  const storage = tempDir(t, "storage-");
  const calls: { method: string; input: unknown; hostId: string | undefined }[] = [];
  const sent: { threadId: string; mode: string; input: unknown[] }[] = [];
  const { uploads, sdk: projects } = attachments();
  const { bb } = workHost(t, {
    sdk: {
      projects,
      threads: {
        storageLocation: async () => ({ hostId: "host_mac", storageRootPath: storage }),
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_shop", title: "Add the export" }),
        send: async ({ threadId, mode, input }: { threadId: string; mode: string; input: unknown[] }) => void sent.push({ threadId, mode, input }),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
      },
    } as never,
    experimental_callHostRpc: ({ method, input, hostId }) => {
      calls.push({ method, input, hostId });
      if (method === "showStart") return showStart(input as never);
      if (method === "repoRoot") return aRepo(input);
      if (method === "showWait") return showWait({ ...(input as { out: string }), waitMs: 0 });
      if (method === "showFrames") return showFrames(input as never);
      throw new Error(`no host method ${method} in this test`);
    },
  });
  const kernel = createKernel(bb);
  const show = createShow(bb, { host: hostClient(bb), tell: kernel.tell, showing: kernel.showing, openThreads: async () => [], chiefId: () => null, showTell: async () => `~/${SHOW_TELL_PATH}` });

  const { showId } = await show.handlers.show_start({ threadId: "thr_task" });
  const out = join(storage, "show", showId);
  assert.deepEqual(calls[0]?.input, { out, label: "Add the export", bin: `~/${SHOW_TELL_PATH}` });
  assert.deepEqual(await show.handlers.show_wait({ threadId: "thr_task", showId }), { result: null });
  await assert.rejects(show.handlers.show_send({ threadId: "thr_task", showId, note: null }), /has no sent result to send \(still recording\)/);
  writeFileSync(join(out, "release"), "");
  let result: ShowResult | null = null;
  while (!result) result = (await show.handlers.show_wait({ threadId: "thr_task", showId })).result;
  assert.deepEqual(result, sentIn(out));
  await assert.rejects(show.handlers.show_send({ threadId: "thr_task", showId, note: null }), /ENOENT/);
  assert.deepEqual([sent.length, uploads.length], [0, 0]);
  writeFrames(result);

  await show.handlers.show_send({ threadId: "thr_task", showId, note: "Keep the old one too." });
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.mode, "steer-if-active");
  const [text, ...rest] = sent[0]!.input as [{ type: string; text: string; visibility?: string }, ...unknown[]];
  assert.equal(text.type, "text");
  assert.equal(text.visibility, undefined);
  assert.equal(text.text, 'Keep the old one too.\n\nI showed what to change (0:12), and said:\n0:03 Move this button here.\nFrames: 0:03 "this" · 0:12 end');
  assert.doesNotMatch(text.text, /video|ffmpeg|\//);
  assert.deepEqual(rest, [
    { type: "localImage", path: "image-1-frame-0m03.900s.jpg" },
    { type: "localImage", path: "image-2-frame-0m12.400s.jpg" },
    {
      type: "text",
      text: `This is show ${showId}. The frames are attached in the order of the Frames line. The show's video is ${join(out, "video.mov")}, and its mic ${join(out, "audio.m4a")}.\nFor a frame at another moment: ffmpeg -ss <m:ss> -i <video> -frames:v 1 <out>.jpg\nIts files (the video, the mic and the zooms) are deleted once every task started from it closed; one that started none goes with its thread when that is a task that closes, else 7 days after it. A path of it that is missing was cleaned up; the frames stay attached to this message.`,
      mentions: [],
      visibility: "agent-only",
    },
  ]);
  assert.deepEqual(uploads, [
    { projectId: "proj_shop", filename: "frame-0m03.900s.jpg", mimeType: "image/jpeg", bytes: "bytes of frame-0m03.900s.jpg" },
    { projectId: "proj_shop", filename: "frame-0m12.400s.jpg", mimeType: "image/jpeg", bytes: "bytes of frame-0m12.400s.jpg" },
  ]);
  assert.deepEqual(calls.map(({ hostId }) => hostId).filter((each) => each !== "host_mac"), []);
});

test("each decide bar's Send back, an Intent answer and a card's answer with a show send the words, what was said and the frames as images", async (t) => {
  const storage = tempDir(t, "storage-");
  const out = join(storage, "show", "17");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "result.json"), JSON.stringify(sentIn(out)));
  writeFileSync(join(out, "show.pid"), String(process.pid));
  writeFrames(sentIn(out));
  const { sdk: projects } = attachments();
  const waiting = { version: 1, status: "waiting" };
  const panes = [
    ["plan_decide", "plan", { kind: "plan", ...waiting, body: { intent: "x", context: [{ text: "x" }], approach: [{ text: "x" }], steps: [{ title: "x", owner: "claude" }], risk: { reversible: true, undo: "x", reach: "x" } } }, { choices: [] }],
    ["built_decide", "built", { kind: "built", ...waiting, body: { outcome: "x", approach: ["x"], changes: [{ text: "x" }], tryIt: ["x"], visible: false, doneWhen: [], reviewedBy: [] } }, {}],
    ["answer_decide", "answer", { kind: "answer", ...waiting, body: { answer: "x", findings: [{ text: "x", source: "a.ts:1" }], read: ["x"] } }, {}],
    ["pulls_decide", "pulls", { kind: "pulls", ...waiting, body: { pulls: [{ repo: "shop", title: "feat: export", why: "x", changes: ["x"], risk: { reversible: true, undo: "x", reach: "x" } }] } }, {}],
    ["replies_decide", "replies", { kind: "replies", ...waiting, body: { repo: "shop", replies: [{ thread: "t1", where: "a.ts:1", comment: "x", reply: "Done." }] } }, { kept: [] }],
    ["outgoing_decide", "outgoing", { kind: "outgoing", ...waiting, body: { channel: "C1", thread: "2.0", to: "#shop", text: "Merged." } }, { text: "" }],
  ] as const;
  const userBranch = { id: "format", title: "The format", plain: "Which format?", question: "What format?", why: "It decides the format.", changes: null, take: "CSV.", dependsOn: [], rests: [], precedent: null, whose: "user" as const, tried: [], whyNot: null };
  const { interview } = applyIntent(null, { ask: "Add an export", criteria: null, asStated: false, branches: [userBranch], keep: [], drop: [], settled: [], answers: [], understanding: null, agreed: null }, 1);
  const card = { id: "q1", question: "Which format?", options: [{ label: "CSV", effect: "One file." }, { label: "PDF", effect: "A page." }], reversible: true, status: "waiting", askedAt: 900 };
  const answers = [
    ["intent_answer", "intent", { interview }, { id: "format", words: "Keep the old one too." }],
    ["decision_answer", "card", { decisions: [card] }, { id: "q1", choice: 0, note: "Keep the old one too." }],
  ] as const;
  const sent: { threadId: string; input: unknown[] }[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      projects,
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_shop", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null }),
        update: async () => ({}),
        list: async () => [],
        send: async ({ threadId, input }: { threadId: string; input: unknown[] }) => void sent.push({ threadId, input }),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        storageLocation: async () => ({ hostId: "host_mac", storageRootPath: storage }),
      },
    } as never,
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => {
      if (method === "showWait") return showWait(input as never);
      if (method === "showFrames") return showFrames(input as never);
      throw new Error(`no host method ${method} in this test`);
    },
  } as never);
  for (const [, kind, artifact] of panes) await bb.storage.kv.set(`task:${kind}`, taskSchema.parse({ title: kind, [kind]: artifact }));
  for (const [, kind, fields] of answers) await bb.storage.kv.set(`task:${kind}`, taskSchema.parse({ title: kind, ...fields }));
  await bb.storage.kv.set("index", [...panes, ...answers].map(([, kind]) => kind));
  await plugin(bb);
  for (const [method, kind, , extra] of panes) {
    await harness.callRpc(method, { threadId: kind, version: 1, decision: "send-back", note: "Keep the old one too.", showId: "17", ...extra } as never);
    const message = sent.find((each) => each.threadId === kind);
    assert.ok(message, `${method} sent nothing`);
    const [text, ...frames] = message.input as [{ text: string }, ...unknown[]];
    assert.match(text.text, /Keep the old one too\.\n\nI showed what to change \(0:12\), and said:\n0:03 Move this button here\./, method);
    assert.deepEqual(frames.map((part) => (part as { path?: string; visibility?: string }).path?.replace(/^image-\d+-/, "") ?? (part as { visibility: string }).visibility), ["frame-0m03.900s.jpg", "frame-0m12.400s.jpg", "agent-only"], method);
  }
  for (const [method, kind, , press] of answers) {
    await harness.callRpc(method, { threadId: kind, showId: "17", ...press } as never);
    const message = sent.find((each) => each.threadId === kind);
    assert.ok(message, `${method} sent nothing`);
    const [text, ...frames] = message.input as [{ text: string }, ...unknown[]];
    assert.match(text.text, /Keep the old one too\.\n+I showed what to change \(0:12\), and said:\n0:03 Move this button here\./, method);
    assert.deepEqual(frames.map((part) => (part as { path?: string; visibility?: string }).path?.replace(/^image-\d+-/, "") ?? (part as { visibility: string }).visibility), ["frame-0m03.900s.jpg", "frame-0m12.400s.jpg", "agent-only"], method);
  }
});

test("what the user said and typed in a show is theirs for the chief's and a task session's quote checks, and the show's framing and a press's fixed text are not", async (t) => {
  const storage = tempDir(t, "storage-");
  const out = join(storage, "show", "18");
  mkdirSync(out, { recursive: true });
  const said: ShowResult = { ...sentIn(out), sentences: [{ startMs: 2000, text: "J'aimerais réduire cette fonte ici", locale: "fr-CA" }] };
  writeFileSync(join(out, "result.json"), JSON.stringify(said));
  writeFileSync(join(out, "show.pid"), String(process.pid));
  writeFrames(said);
  const rows: Record<string, object[]> = {};
  const { sdk: projects } = attachments();
  const { bb } = workHost(t, {
    sdk: {
      projects,
      threads: {
        storageLocation: async () => ({ hostId: "host_mac", storageRootPath: storage }),
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_shop", title: threadId }),
        // bb's timeline holds what the plugin sent with the user's marks as a row the user typed, with no sender.
        send: async ({ threadId, input }: { threadId: string; input: { text?: string }[] }) =>
          void (rows[threadId] ??= []).push({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: input[0]!.text, createdAt: Date.now() }),
        timeline: async ({ threadId }: { threadId: string }) => ({ rows: rows[threadId] ?? [], timelinePage: { olderCursor: null } }),
      },
    } as never,
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => {
      if (method === "showWait") return showWait(input as never);
      if (method === "showFrames") return showFrames(input as never);
      throw new Error(`no host method ${method} in this test`);
    },
  } as never);
  const kernel = createKernel(bb);
  const show = createShow(bb, { host: hostClient(bb), tell: kernel.tell, showing: kernel.showing, openThreads: async () => [], chiefId: () => null, showTell: async () => `~/${SHOW_TELL_PATH}` });
  const sendBack = show.withShow(async ({ threadId, note }: { threadId: string; showId?: string; note: string | null }) => kernel.tell(threadId, ["Sent back.", ...(note ? [note] : [])]), "note");

  for (const threadId of ["thr_chief", "thr_task"]) {
    await show.handlers.show_send({ threadId, showId: "18", note: "Make the title smaller." });
    for (const quote of ["J'aimerais réduire cette fonte ici", "réduire cette fonte ici", "Make the title smaller."]) assert.equal(await userSaid(bb, threadId, quote), true, `${threadId}: ${quote}`);
    for (const quote of ["I showed what to change", "Frames: 0:03"]) assert.equal(await userSaid(bb, threadId, quote), false, `${threadId}: ${quote}`);
  }
  assert.deepEqual(await typedSince(bb, "thr_task", 0), ["Make the title smaller.\nJ'aimerais réduire cette fonte ici"]);

  await sendBack({ threadId: "thr_press", showId: "18", note: "Not this font." });
  await kernel.tell("thr_plain", ["Approved.", "Ship the smaller font."]);
  for (const [threadId, quote, theirs] of [
    ["thr_press", "Not this font.", true],
    ["thr_press", "réduire cette fonte", true],
    ["thr_press", "Sent back.", false],
    ["thr_plain", "Ship the smaller font.", false],
  ] as const) assert.equal(await userSaid(bb, threadId, quote), theirs, `${threadId}: ${quote}`);
});

test("the cleanup deletes a show once every task it started closed, or once it aged with none, on the plugin's start, an archive, a delete and a new show", async (t) => {
  const root = tempDir(t, "storage-");
  const DAY_MS = SHOW_KEEP_MS / SHOW_KEEP_DAYS;
  const aged = String(Date.now() - SHOW_KEEP_MS - DAY_MS);
  const young = String(Date.now() - DAY_MS);
  const older = (days: number) => String(Number(aged) - days);
  /** A show folder of a thread, with the tasks it started, and a result unless it still records under this test's process. */
  const showIn = (threadId: string, showId: string, started: string[] = [], records = false) => {
    const out = join(root, threadId, "show", showId);
    mkdirSync(out, { recursive: true });
    if (records) writeFileSync(join(out, "show.pid"), String(process.pid));
    else writeFileSync(join(out, "result.json"), JSON.stringify(sentIn(out)));
    if (started.length) writeFileSync(join(out, "started.json"), JSON.stringify(started));
    return out;
  };
  const open = new Set(["thr_open", "thr_later"]);
  const archived = new Set(["thr_closed"]);
  const gone = new Set(["thr_gone"]);
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        storageLocation: async ({ threadId }: { threadId: string }) => ({ hostId: "host_mac", storageRootPath: join(root, threadId) }),
        get: async ({ threadId }: { threadId: string }) => {
          if (gone.has(threadId)) throw Object.assign(new Error("no such thread"), { code: "thread_not_found" });
          return { id: threadId, projectId: "proj_shop", title: "Chief", archivedAt: archived.has(threadId) ? 1 : null, deletedAt: null };
        },
      },
    } as never,
    experimental_callHostRpc: ({ method, input }) => {
      if (method === "showFolders") return showFolders(input as never);
      if (method === "showDelete") return showDelete(input as never);
      if (method === "showStart") return mkdirSync((input as { out: string }).out, { recursive: true }), {};
      throw new Error(`no host method ${method} in this test`);
    },
  });
  const kernel = createKernel(bb);
  const show = createShow(bb, { host: hostClient(bb), tell: kernel.tell, showing: kernel.showing, openThreads: async () => [...open], chiefId: () => "thr_chief", showTell: async () => `~/${SHOW_TELL_PATH}` });

  const waitsOnOpen = showIn("thr_chief", aged, ["thr_open"]);
  const allClosed = showIn("thr_chief", older(1), ["thr_closed"]);
  const oneOpen = showIn("thr_chief", older(2), ["thr_closed", "thr_open"]);
  const startedGone = showIn("thr_chief", older(3), ["thr_gone"]);
  const agedNone = showIn("thr_chief", older(4));
  const youngNone = showIn("thr_chief", young);
  const recording = showIn("thr_chief", older(5), [], true);
  const inOpenTask = showIn("thr_open", aged);
  const inClosedTask = showIn("thr_closed", young);
  const inClosedRecording = showIn("thr_closed", older(1), [], true);
  const inPlain = showIn("thr_plain", aged);
  const youngAllClosed = showIn("thr_chief", String(Number(young) - 1), ["thr_closed"]);
  const startedFromClosed = showIn("thr_closed", String(Number(young) - 2), ["thr_open"]);
  const there = (paths: string[]) => paths.filter((path) => existsSync(path));

  const logged = logsOf(bb);
  harness.runService(SHOW_SWEEP_SERVICE);
  await until(() => logged.filter((line) => line.includes(" deleted: ")).length, (deleted) => deleted >= 6, "the start's cleanup");
  assert.deepEqual(
    there([waitsOnOpen, allClosed, oneOpen, startedGone, agedNone, youngNone, recording, inOpenTask, inClosedTask, inClosedRecording, inPlain, youngAllClosed, startedFromClosed]),
    [waitsOnOpen, oneOpen, youngNone, recording, inOpenTask, inClosedRecording, startedFromClosed],
  );

  open.delete("thr_open");
  archived.add("thr_open");
  await harness.emitThreadEvent("thread.archived", { thread: { id: "thr_open" } } as never);
  await until(() => there([waitsOnOpen, oneOpen, inOpenTask, startedFromClosed]), (left) => left.length === 0, "the archive's cleanup");
  assert.deepEqual(there([youngNone, recording, inClosedRecording]), [youngNone, recording, inClosedRecording]);

  const waitsOnLater = showIn("thr_chief", older(6), ["thr_later"]);
  open.delete("thr_later");
  gone.add("thr_later");
  await harness.emitThreadEvent("thread.deleted", { thread: { id: "thr_later" } } as never);
  await until(() => there([waitsOnLater]), (left) => left.length === 0, "the delete's cleanup");

  const agedSince = showIn("thr_plain", older(7));
  await show.handlers.show_start({ threadId: "thr_chief" });
  await until(() => there([agedSince]), (left) => left.length === 0, "the new show's cleanup");
  assert.deepEqual(there([youngNone, recording, inClosedRecording]), [youngNone, recording, inClosedRecording]);
});

test("a thread read that fails for another reason than a gone thread stops the cleanup, and deletes nothing", async (t) => {
  const root = tempDir(t, "storage-");
  const out = join(root, "thr_chief", "show", String(Date.now() - 2 * SHOW_KEEP_MS));
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "result.json"), JSON.stringify({ status: "cancelled" }));
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        storageLocation: async ({ threadId }: { threadId: string }) => ({ hostId: "host_mac", storageRootPath: join(root, threadId) }),
        get: async () => {
          throw Object.assign(new Error("bb is busy"), { code: "internal" });
        },
      },
    } as never,
    experimental_callHostRpc: ({ method, input }) => {
      if (method === "showFolders") return showFolders(input as never);
      if (method === "showDelete") return showDelete(input as never);
      throw new Error(`no host method ${method} in this test`);
    },
  });
  const kernel = createKernel(bb);
  createShow(bb, { host: hostClient(bb), tell: kernel.tell, showing: kernel.showing, openThreads: async () => [], chiefId: () => "thr_chief", showTell: async () => `~/${SHOW_TELL_PATH}` });
  const logged = logsOf(bb);
  harness.runService(SHOW_SWEEP_SERVICE);
  await until(() => logged.find((line) => line.startsWith("the shows not cleaned up on the plugin's start: Error: bb is busy")), Boolean, "the failed cleanup's warning");
  assert.equal(existsSync(out), true);
});

test("a show whose files were cleaned up is refused, saying so, where a session or a press reads it", async (t) => {
  const storage = join(tempDir(t, "storage-"), "thr_chief");
  const { bb } = workHost(t, {
    sdk: { threads: { storageLocation: async () => ({ hostId: "host_mac", storageRootPath: storage }) } } as never,
    experimental_callHostRpc: ({ method, input }) => {
      if (method === "showWait") return showWait(input as never);
      throw new Error(`no host method ${method} in this test`);
    },
  });
  const kernel = createKernel(bb);
  const show = createShow(bb, { host: hostClient(bb), tell: kernel.tell, showing: kernel.showing, openThreads: async () => [], chiefId: () => null, showTell: async () => `~/${SHOW_TELL_PATH}` });
  await assert.rejects(show.sentResult("thr_chief", "1797605869533"), /has no files: it was cleaned up, or never recorded in this thread/);
});

test("a press's frames go only to the thread it was pressed in, never with work it set off for another", async (t) => {
  const sent: { threadId: string; input: unknown[] }[] = [];
  const { bb } = workHost(t, { sdk: { threads: { send: async ({ threadId, input }: { threadId: string; input: unknown[] }) => void sent.push({ threadId, input }), timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }) } } as never });
  const kernel = createKernel(bb);
  const frame = { type: "localImage" as const, path: "image-1-frame-1.jpg" };
  await kernel.showing("thr_task", [frame], [], async () => {
    await kernel.tell("thr_task", ["Sent back."]);
    await kernel.tell("thr_other", ["Your wait ended."]);
  });
  assert.deepEqual(sent.map(({ threadId, input }) => [threadId, input.length]), [["thr_task", 2], ["thr_other", 1]]);
});

test("a show with nothing said names each unworded frame by its moment, and one with no video gives the session no detail", () => {
  const silent: ShowResult = {
    status: "sent",
    durationMs: 65_000,
    frames: [
      { atMs: 0, path: "/s/1.jpg", why: "first" },
      { atMs: 7000, path: "/s/2.jpg", why: "click" },
      { atMs: 65_000, path: "/s/3.jpg", why: "last" },
    ],
  };
  assert.deepEqual(showLines(silent), ["I showed what to change (1:05), and said nothing.", "Frames: 0:00 start · 0:07 click · 1:05 end"]);
  assert.equal(showDetail(silent, "17"), null);
  assert.deepEqual(showLines({ ...silent, frames: [{ atMs: 3000, path: "/s/4.jpg", why: "cue" }] }), ["I showed what to change (1:05), and said nothing.", "Frames: 0:03 pointed"]);
  assert.deepEqual(showLines({ status: "sent", durationMs: 1000 }), ["I showed what to change (0:01), and said nothing."]);
  assert.equal(showDetail({ status: "sent", video: "/s/video.mov" }, "17"), "This is show 17. The frames are attached in the order of the Frames line. The show's video is /s/video.mov.\nFor a frame at another moment: ffmpeg -ss <m:ss> -i <video> -frames:v 1 <out>.jpg\nIts files (the video, the mic and the zooms) are deleted once every task started from it closed; one that started none goes with its thread when that is a task that closes, else 7 days after it. A path of it that is missing was cleaned up; the frames stay attached to this message.");
});

test("a show with pointer data names each frame's pointer, what lay under it and its zoom for the session", () => {
  const pointed: ShowResult = {
    status: "sent",
    durationMs: 5500,
    video: "/s/video.mov",
    frames: [
      { atMs: 4000, path: "/s/2.jpg", why: "cue", word: "ici", pointer: { x: 415, y: 432 }, app: "bb", window: "Chief · Task", crop: "/s/2-zoom.jpg" },
      { atMs: 5500, path: "/s/3.jpg", why: "last", pointer: { x: 20, y: 5 }, crop: "/s/3-zoom.jpg" },
      { atMs: 1100, path: "/s/1.jpg", why: "click" },
    ],
  };
  const lines = showDetail(pointed, "17")!.split("\n");
  assert.match(lines[1]!, /^Read a zoom first: /);
  assert.deepEqual(lines.slice(2, 5), [
    '0:04 "ici": pointer at 415,432 over bb · Chief · Task, zoom /s/2-zoom.jpg',
    "0:05 end: pointer at 20,5, zoom /s/3-zoom.jpg",
    "0:01 click: the pointer was off the recorded screen",
  ]);
});

test("the chief starts a task from a show with the show in its ask and records it, a show of bb with no project starts in the setup, and the plugin's start cleans up an aged show", async (t) => {
  const ASK = "Make the link under Merge the size of its label";
  const CHIEF_ASK = "Size the link under Merge to its label's text, at a desk and on a phone.";
  const SETUP = "/code/setup";
  const storage = join(tempDir(t, "storage-"), "thr_chief");
  const shows = { "42": "bb", "43": "Yab" };
  const archived = new Set<string>();
  const agedAtStart = join(storage, "show", "41");
  mkdirSync(agedAtStart, { recursive: true });
  writeFileSync(join(agedAtStart, "result.json"), JSON.stringify({ status: "cancelled" }));
  /** The shows that start tasks, written once the plugin's start cleaned up: they are as aged as the one it deletes. */
  const writeShows = () => {
    for (const [id, app] of Object.entries(shows)) {
      const out = join(storage, "show", id);
      mkdirSync(out, { recursive: true });
      const frame = { atMs: 4000, path: join(out, "frame-2.jpg"), why: "cue", word: "ici", pointer: { x: 415, y: 432 }, app, window: "Chief", crop: join(out, "frame-2-zoom.jpg") };
      writeFileSync(join(out, "show.pid"), String(process.pid));
      writeFileSync(join(out, "result.json"), JSON.stringify({ status: "sent", durationMs: 5500, sentences: [{ startMs: 0, text: "Ce lien ici.", locale: "fr-CA" }], frames: [frame], video: join(out, "video.mov") }));
    }
  };
  const spawned: { projectId: string; prompt?: string }[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_setup", status: "idle", archivedAt: archived.has(threadId) ? 1 : null, deletedAt: null }),
        timeline: async () => ({ rows: [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: ASK, createdAt: 1 }], timelinePage: { olderCursor: null } }),
        list: async () => [],
        update: async () => ({}),
        spawn: async (args: { projectId: string; prompt?: string }) => (spawned.push(args), { id: `thr_new${spawned.length}` }),
        send: async () => ({}),
        storageLocation: async () => ({ hostId: "host_mac", storageRootPath: storage }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: {
        list: async () => [
          { id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: "/code/shop", isDefault: true }] },
          { id: "proj_setup", name: "config", sources: [{ type: "local_path", hostId: "host_1", path: SETUP, isDefault: true }] },
        ],
      },
    } as never,
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => {
      if (method === "showWait") return showWait(input as never);
      if (method === "showStarted") return showStarted(input as never);
      if (method === "showFolders") return showFolders(input as never);
      if (method === "showDelete") return showDelete(input as never);
      if (method === "repoRoot") return aRepo(input);
      if (method === "originAhead") return { base: "main", ahead: 0 };
      if (method === "missingFiles") {
        const { root, files } = input as { root: string; files: string[] };
        return { missing: root === SETUP ? [] : files };
      }
      throw new Error(`no host method ${method} in this test`);
    },
  });
  await bb.storage.kv.set("chief", { threadId: "thr_chief" });
  await plugin(bb);
  harness.runService(SHOW_SWEEP_SERVICE);
  await until(() => existsSync(agedAtStart), (left) => !left, "the plugin's start's cleanup");
  writeShows();
  const start = { goal: { fit: "none" }, title: "Start a task", summary: "The work you asked for is done.", ask: CHIEF_ASK, kind: "change", quote: ASK };
  assert.match(await call(harness, "visor_chief_start", { ...start, show: "42" }, { threadId: "thr_chief" }), /Started a change task/);
  assert.equal(spawned[0]?.projectId, "proj_setup");
  const prompt = spawned[0]?.prompt ?? "";
  assert.ok(prompt.startsWith(`/run-task ${CHIEF_ASK}\n\nThe user's show:\n`), prompt);
  assert.match(prompt, /0:00 Ce lien ici\./);
  assert.match(prompt, /0:04 "ici": frame \S+frame-2\.jpg, pointer at 415,432 over bb · Chief, zoom \S+frame-2-zoom\.jpg/);
  // The task keeps the user's words, the chief's ask and its summary, without the show the session reads from its prompt.
  const { asked } = (await harness.callRpc("task_get", { threadId: "thr_new1" })) as Task;
  assert.deepEqual(asked, { quote: ASK, ask: CHIEF_ASK, summary: "The work you asked for is done.", first: null, brainstorm: false });
  assert.match(await refusal(harness, "visor_chief_start", { ...start, show: "43" }, { threadId: "thr_chief" }), /Name the project/);
  assert.match(await refusal(harness, "visor_chief_start", start, { threadId: "thr_chief" }), /Name the project/);
  assert.match(await refusal(harness, "visor_chief_start", { ...start, show: "44" }, { threadId: "thr_chief" }), /Cannot read show 44/);
  assert.match(await call(harness, "visor_chief_start", { ...start, project: "shop", show: "43" }, { threadId: "thr_chief" }), /Started a change task/);
  assert.equal(spawned[1]?.projectId, "proj_shop");

  const startedOf = (id: string) => JSON.parse(readFileSync(join(storage, "show", id, "started.json"), "utf8"));
  assert.deepEqual([startedOf("42"), startedOf("43")], [["thr_new1"], ["thr_new2"]]);
  const there = () => Object.keys(shows).filter((id) => existsSync(join(storage, "show", id)));
  archived.add("thr_other");
  await harness.emitThreadEvent("thread.archived", { thread: { id: "thr_other" } } as never);
  archived.add("thr_new1");
  await harness.emitThreadEvent("thread.archived", { thread: { id: "thr_new1" } } as never);
  await until(there, (left) => left.length < 2, "the cleanup after the first task closed");
  assert.deepEqual(there(), ["43"]);
});

test("a show's app is the one its pointing frames lie over, its first and last frames only when nothing pointed", () => {
  const frame = (why: "cue" | "click" | "first" | "last", app?: string) => ({ atMs: 0, path: "/s/1.jpg", why, ...(app ? { app } : {}) });
  assert.equal(shownApp({ status: "sent", frames: [frame("cue", "bb"), frame("last", "Yab")] }), "bb");
  assert.equal(shownApp({ status: "sent", frames: [frame("cue", "bb"), frame("click")] }), null);
  assert.equal(shownApp({ status: "sent", frames: [frame("cue", "bb"), frame("click", "Yab")] }), null);
  assert.equal(shownApp({ status: "sent", frames: [frame("first", "bb"), frame("last", "bb")] }), "bb");
});
