// The pulls domain: a task's pull requests and the replies to their reviews. A session drafts them
// (visor_propose_pulls, visor_propose_replies) and reads the review (visor_review_comments); the user opens, posts,
// pushes and merges from the Land tab; the pulls schedule reads every open pull request.
// Its bb visor commands read a task's pull requests and their reviews now.
// Its parts: drafts.ts (the pull request drafts and their opening), replies.ts (the review's comments and the
// replies to them), live.ts (each open pull request read now, the pulls schedule, merge and push).
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type { HostClient } from "../../model/index.js";
import type { Kernel, Notice } from "../../kernel/index.js";
import type { Decisions } from "../decisions/index.js";
import type { Landing } from "../landing/index.js";
import type { Repos } from "../repos/index.js";
import type { Settings } from "../settings/index.js";
import type { Tasks } from "../tasks/index.js";
import type { Tickets } from "../tickets/index.js";
import { createDrafts } from "./drafts.js";
import { createLive } from "./live.js";
import { createReplies } from "./replies.js";

export interface PullsDeps {
  host: HostClient;
  outward: Kernel["outward"];
  tell: Kernel["tell"];
  readTask: Tasks["readTask"];
  updateTask: Tasks["updateTask"];
  requireTask: Tasks["requireTask"];
  propose: Tasks["propose"];
  openThreads: Tasks["openThreads"];
  remember: Decisions["remember"];
  reposOf: Repos["reposOf"];
  loginFor: Settings["loginFor"];
  projectAt: Settings["projectAt"];
  ghFor: Settings["ghFor"];
  refreshTickets: Tickets["refreshTickets"];
  moveTickets: Tickets["moveTickets"];
  afterMerge: Tickets["afterMerge"];
  statusesToMoveTo: Tickets["statusesToMoveTo"];
  /** Close a task that finished, when nothing on it waits (the landing domain). */
  closeFinished: Landing["closeFinished"];
  /** Send a resting session on for its changed move, or else wake the chief (the sessions domain). */
  moved: (threadId: string) => Promise<void>;
  /** Send a resting session a notice once per key (the sessions domain). */
  sendOnce: (threadId: string, key: string, content: Notice) => Promise<boolean>;
  /** Forget the move a session was last sent on (the sessions domain). */
  forgetSent: (threadId: string) => Promise<void>;
}

export function createPulls(bb: BbPluginApi, deps: PullsDeps) {
  const live = createLive(bb, deps);
  const drafts = createDrafts(bb, deps, live.refreshPulls);
  const replies = createReplies(bb, deps, live.refreshPulls, live.repoOf);
  return {
    handlers: { ...drafts.handlers, ...replies.handlers, ...live.handlers },
    commands: [live.refresh, ...replies.commands, live.prFacts],
    refreshPulls: live.refreshPulls,
  };
}
