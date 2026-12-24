// A path a session cites (a grounding source, a plan fact's source, a step's file, a finding's source, a changed
// file), drawn as bb's own file link: it opens in bb's preview on the thread's machine, at its line when it names one.
import { experimental_FileLink as FileLink, useRpc } from "@get-bb/plugin-sdk/app";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import type { Ticket } from "../model";
import { citedFileOf, type PathRoot } from "../read/paths";
import { ticketUrlOf } from "../read/tickets";
import { useRead, useTask, useThreadHost } from "./data";
import { ExternalLink, INLINE_LINK, ink, LINK, TicketKey, type } from "./ui";

/** Where a cited path resolves: the thread's machine, the thread's own repo, and the repos linked to its task. */
export interface PathRoots {
  hostId: string | null;
  own: PathRoot | null;
  linked: readonly PathRoot[];
}

/**
 * The thread's machine and its task's repos, read once for a pane. The own repo is the one of the task's diff repos
 * that is not linked: the diff lists repos in landing order once the task landed, so no position names it.
 */
export function usePathRoots(threadId: string): PathRoots {
  const rpc = useRpc<typeof rpcContract>();
  const hostId = useThreadHost(threadId);
  const linked = useTask(threadId)?.repos ?? [];
  const read = useRead(() => rpc.call("task_repos", { threadId }), [rpc, threadId]);
  const isLinked = (repo: PathRoot) => linked.some((each) => each.name === repo.name);
  const own = read.at === "ready" ? (read.data.find((repo) => repo.missing === null && !isLinked(repo)) ?? null) : null;
  return { hostId, own, linked };
}

/**
 * The cited path as bb's file link, its words as given or children, in font; text in font and ink when it names no
 * file or bb has not yet named where it lives. A dense one, in a line of prose, keeps the line's height on a phone.
 */
export function CitedPath({ cited, roots, font, ink: shade, dense = false, children }: { cited: string; roots: PathRoots; font: string; ink: string; dense?: boolean; children?: ReactNode }) {
  const file = citedFileOf(cited, roots.own, roots.linked);
  if (!file || !roots.hostId) return <span className={cn("[overflow-wrap:anywhere]", font, shade)}>{cited}</span>;
  return (
    <FileLink target={{ kind: "host", hostId: roots.hostId, path: file.path }} location={file.location} className={cn(dense ? INLINE_LINK : LINK, font, "[overflow-wrap:anywhere]")}>
      {children ?? cited}
    </FileLink>
  );
}

/** A web address, or a ticket key: how a source that is no path reads. */
const WEB = /^https?:\/\/\S+$/;
const TICKET = /^[A-Z][A-Z0-9]+-\d+$/;

/**
 * Where something was read, whole, as a phone shows no hover title and a cut source would hide it: a web page as a link,
 * a ticket as its key, a path as a file link, anything else as text. A plain one keeps the letters around it.
 */
export function Source({ source, tickets, roots, dense = false, plain = false }: { source: string; tickets: readonly Ticket[]; roots: PathRoots; dense?: boolean; plain?: boolean }) {
  if (WEB.test(source)) return <ExternalLink url={source} dense={dense}>{source}</ExternalLink>;
  if (TICKET.test(source)) return <TicketKey ticketKey={source} url={ticketUrlOf(tickets, source)} dense={dense} />;
  return <CitedPath cited={source} roots={roots} dense={dense} font={plain ? "" : type.code} ink={plain ? "" : ink[3]} />;
}
