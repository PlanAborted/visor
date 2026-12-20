// A repo's records of decision reach its sessions: the host reads them from docs/adr/ on the
// machine, and a change task's visor_begin hands each as a pointer with its title. Real folders
// in a temporary directory; bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import entry from "../host.js";
import plugin from "../server.js";
import { fixture, git, tempDir } from "./support/repo.js";
import { call, workHost } from "./support/host.js";

const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;

const records = fixture("records-", (dir) => {
  const repo = join(dir, "shop");
  mkdirSync(join(repo, "docs", "adr"), { recursive: true });
  writeFileSync(join(repo, "docs", "adr", "0002-one-price-list.md"), "Intro line\n\n# 2. One price list per shop\n\nAccepted.\n");
  writeFileSync(join(repo, "docs", "adr", "0001-keep-handlers-thin.md"), "# 1. Keep handlers thin\n");
  writeFileSync(join(repo, "docs", "adr", "README.md"), "# How we write records\n");
  writeFileSync(join(repo, "docs", "adr", "0003-no-heading.md"), "Accepted, no heading yet.\n");
  git(repo, "init", "-q", "-b", "main");
  git(repo, "add", ".");
  git(repo, "commit", "-qm", "start");
});
const repoWithRecords = (t: TestContext) => join(records(t), "shop");

test("the host reads each numbered record in order by its first heading, and a folder with no docs/adr has none", async (t) => {
  const repo = repoWithRecords(t);
  const bare = tempDir(t, "records-none-");
  const read = (await handlers.records!({ folders: [repo, bare] })) as { folders: { folder: string; records: { path: string; title: string }[] }[] };
  assert.deepEqual(read.folders, [
    {
      folder: repo,
      records: [
        { path: join(repo, "docs", "adr", "0001-keep-handlers-thin.md"), title: "1. Keep handlers thin" },
        { path: join(repo, "docs", "adr", "0002-one-price-list.md"), title: "2. One price list per shop" },
        { path: join(repo, "docs", "adr", "0003-no-heading.md"), title: "0003-no-heading.md" },
      ],
    },
    { folder: bare, records: [] },
  ]);
});

test("a docs/adr the host cannot read fails the read instead of reading as no records", async (t) => {
  const repo = repoWithRecords(t);
  chmodSync(join(repo, "docs", "adr"), 0o000);
  try {
    await assert.rejects(handlers.records!({ folders: [repo] }));
  } finally {
    chmodSync(join(repo, "docs", "adr"), 0o755);
  }
});

test("a change task's visor_begin hands its repo's records as pointers with their titles", async (t) => {
  const repo = repoWithRecords(t);
  const { bb, harness } = workHost(t, {
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => {
      const handler = handlers[method];
      if (!handler) throw new Error(`no host method ${method}`);
      return handler(input);
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_shop", environmentId: "env_1", title: threadId, parentThreadId: null }),
        update: async () => ({}),
        list: async () => [],
        send: async () => ({}),
        timeline: async () => ({ rows: [] }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: repo }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: repo }] }] },
    } as never,
  } as never);
  await plugin(bb);
  const begun = await call(harness, "visor_begin", { title: "Show the price list", kind: "change" }, { threadId: "thr_task" });
  assert.match(begun, new RegExp(`- \`${join(repo, "docs", "adr", "0001-keep-handlers-thin.md")}\`: when your work touches what it decides \\(1\\. Keep handlers thin\\)`));
  assert.match(begun, /0002-one-price-list\.md`: when your work touches what it decides \(2\. One price list per shop\)/);
  assert.doesNotMatch(begun, /README\.md/);
});
