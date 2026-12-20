// A test host for one domain: a fake bb with the real kernel and the real task store, and no server.ts or host.ts,
// so a domain's test loads, and select.mjs reaches, that domain and what it imports alone. The test builds the
// domain with its create function and the deps it names, serves the domain's rpc handlers and commands as
// server.ts does, and seeds the task it needs instead of driving other domains' tools to reach it.
import type { TestContext } from "node:test";
import { createFakePluginHost, type CreateFakePluginHostOptions } from "@get-bb/plugin-sdk/testing";
import { createKernel, registerCli, serveRpc, type Command } from "../../kernel/index.js";
import { createStore } from "../../domains/tasks/store.js";
import type { Notifier } from "../../domains/tasks/notify.js";
import { briefSchema, rpcContract, taskSchema, type Task } from "../../model/index.js";
import { BRIEF, fakeSdk } from "./tools.js";

/** The brief a seeded task holds, as visor_brief stores BRIEF: the plugin refuses a question without one. */
export const BRIEFED = briefSchema.parse({ ...BRIEF, version: 1, at: 1 });

/** No notice of bb's own reaches a user in a domain's test: the notifier, the tasks domain's, does nothing. */
const quietNotifier = { mute: async () => {}, schedule: () => {} } as unknown as Notifier;

export function domainHost(t: TestContext, options: CreateFakePluginHostOptions = {}) {
  const host = createFakePluginHost({ pluginId: "visor", ...options, sdk: fakeSdk(options.sdk) });
  t.after(() => host.harness.dispose());
  const { bb } = host;
  const kernel = createKernel(bb);
  const store = createStore(bb, { projectOf: async () => null, runAs: async () => {}, notifier: () => quietNotifier, waitFactsChanged: async () => {}, keysChanged: async () => {}, changed: () => {} });
  /** Serve the domain's rpc handlers, with the tasks domain's task_get over the store, and its commands with the kernel's. */
  function serve({ handlers = {}, commands = [] }: { handlers?: object; commands?: readonly Command[] }): void {
    serveRpc(bb, rpcContract, { task_get: ({ threadId }: { threadId: string }) => store.readTask(threadId), ...handlers } as never);
    registerCli(bb, { name: "visor", summary: "One domain of the visor plugin, under test", commands: [...kernel.commands, ...commands] });
  }
  /** Write a thread's task as the test needs it, each part it does not name at its default. */
  const seedTask = (threadId: string, task: Partial<Task>) => store.replaceTask(threadId, taskSchema.parse(task));
  return { ...host, kernel, store, serve, seedTask };
}
