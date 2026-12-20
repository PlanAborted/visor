// The Figma frames a task's tickets name, and whether its grounding cites each one as a screenshot the session
// took of the live file. Only a project that lists figmaEpics asks for it (domains/intent/).
import type { GroundingSource } from "../model/index.js";

/** A Figma frame: the file it lives in and its node, as Figma's API names it ("2696:32674"). */
export interface FigmaFrame {
  file: string;
  node: string;
  url: string;
}

/** A Figma design address: figma.com/design/<file>/... or figma.com/file/<file>/... */
const FIGMA_FILE = /^\/(?:design|file)\/([A-Za-z0-9]+)(?:\/|$)/;
/** A node id as a link gives it, "2696-32674" or "2696:32674", the second once URLSearchParams decoded "%3A". */
const NODE_ID = /^(\d+)[-:](\d+)$/;

/** The frame a web address opens, or null when it is no Figma address or opens a whole file. */
export function figmaFrame(address: string): FigmaFrame | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (url.hostname !== "figma.com" && !url.hostname.endsWith(".figma.com")) return null;
  const file = FIGMA_FILE.exec(url.pathname)?.[1];
  const node = NODE_ID.exec(url.searchParams.get("node-id") ?? "");
  return file && node ? { file, node: `${node[1]}:${node[2]}`, url: address } : null;
}

/** The distinct frames a list of web addresses opens. */
export function figmaFrames(addresses: readonly string[]): FigmaFrame[] {
  const frames = new Map<string, FigmaFrame>();
  for (const frame of addresses.map(figmaFrame)) if (frame && !frames.has(frameId(frame))) frames.set(frameId(frame), frame);
  return [...frames.values()];
}

const frameId = (frame: FigmaFrame) => `${frame.file}/${frame.node}`;

/**
 * Why a grounding under a Figma epic cannot stand, or null when it holds: it cites at least one Figma frame as a
 * page, each frame the tickets name among them, and each screenshot of one sits in the thread's storage, so it
 * was taken of the live file in this task and is no older export (a grooming folder's screenshots).
 */
export function figmaRefusal(named: readonly FigmaFrame[], sources: readonly GroundingSource[], storageRoot: string): string | null {
  const pages = sources.flatMap((source) => {
    const frame = source.kind === "page" ? figmaFrame(source.ref) : null;
    return frame ? [{ frame, image: source.image ?? "" }] : [];
  });
  const outside = pages.filter((page) => !page.image.startsWith(`${storageRoot}/`)).map((page) => page.image);
  const cited = new Set(pages.map((page) => frameId(page.frame)));
  const missing = named.filter((frame) => !cited.has(frameId(frame)));
  if (pages.length > 0 && missing.length === 0 && outside.length === 0) return null;

  const problems = ["This task's ticket sits under a Figma epic: its grounding cites the live Figma frames as page sources."];
  if (pages.length === 0) problems.push("It cites no Figma frame.");
  if (missing.length > 0) problems.push(`The linked tickets name these frames, which it does not cite: ${missing.map((frame) => frame.url).join(", ")}.`);
  if (outside.length > 0) problems.push(`A frame's screenshot lies outside the thread's storage (${storageRoot}): ${outside.join(", ")}. A grooming folder's screenshots are older exports: never cite them.`);
  problems.push(
    "Open each frame live with the Figma MCP, save its screenshot in the thread's storage, and cite it as a page source with that image. Open the frames beside it in the same section too, and cite each one the work uses. A frame that no longer opens: save what Figma shows for it, cite that as its page, and tell the user which.",
  );
  return problems.join("\n");
}
