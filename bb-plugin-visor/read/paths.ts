// A path a session cites, resolved to a file on the thread's machine: absolute as given, or relative under one of the
// task's repos, with the line or line range it names.

/** A repo a relative path resolves under. */
export interface PathRoot {
  name: string;
  path: string;
}

/** Where a cited path opens: the file's absolute path, and its line or range when the citation names one. */
export interface CitedFile {
  path: string;
  location: { kind: "line"; line: number; column: null } | { kind: "range"; startLine: number; endLine: number } | null;
}

/** A path, absolute or relative, with no space, then a line or a line range: "src/plans.ts:42", "/a/b.md:3-9". */
const CITED = /^(?<path>[^\s:#]+)(?::(?<start>\d+)(?:-(?<end>\d+))?)?$/;
/** A relative path names a folder, or is one file's name with a short lowercase extension ("fees.md", not "v1.2"). */
const RELATIVE = /\/|^[\w.-]+\.[a-z]{1,5}$/;
/** A first part that is a web host ("github.com/x"): a link without its scheme, not a folder. */
const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+\//;
/** A folder ("app/ui/") opens no file. */
const FOLDER = /\/$/;
/** A path from the home folder ("~/.claude"): the panes cannot know which home, so it opens nothing. */
const HOME = /^~/;

function locationOf(start: string | undefined, end: string | undefined): CitedFile["location"] {
  if (!start) return null;
  return end ? { kind: "range", startLine: Number(start), endLine: Number(end) } : { kind: "line", line: Number(start), column: null };
}

/**
 * The file a citation names, null when it names no file or a relative one with no repo to resolve under. A relative
 * path resolves under the linked repo its first part names, else under the thread's own repo.
 */
export function citedFileOf(cited: string, own: PathRoot | null, linked: readonly PathRoot[]): CitedFile | null {
  const match = CITED.exec(cited)?.groups;
  if (!match || FOLDER.test(match.path) || HOME.test(match.path)) return null;
  const location = locationOf(match.start, match.end);
  if (match.path.startsWith("/")) return { path: match.path, location };
  if (!RELATIVE.test(match.path) || HOST.test(match.path)) return null;
  const [first, ...rest] = match.path.split("/");
  const repo = linked.find((each) => each.name === first);
  if (repo) return { path: `${repo.path}/${rest.join("/")}`, location };
  return own ? { path: `${own.path}/${match.path}`, location } : null;
}
