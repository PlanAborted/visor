// Where a counted Slack thread goes: the task its root already went to, else the one open task its ticket key names,
// else the task of a colleague's post right before it in the same burst, else the task whose posts sit right above a
// colleague's top-level answer, else the chief. A task takes it only while it is live: open, not held and not set aside.
import { YOU } from "../../read/slack.js";
import { FOLLOWING, NOT_LISTED, SlackHow, TICKET_KEYS, type SlackColleague, type SlackPerson, type SlackPost, type SlackRoute, type SlackTalk } from "../../model/index.js";

export const Route = {
  /** The thread's root already went to a live task. */
  Followed: "followed",
  /** The thread names a ticket key that one live task holds. */
  Key: "key",
  /** A colleague's top-level post right after their own post that went to one live task. */
  Burst: "burst",
  /** A colleague's top-level answer, posted right below one live task's posts in the same conversation. */
  Below: "below",
  /** Its thread went to no task: it stays in its conversation. */
  None: "none",
  /** No live task takes it. */
  Chief: "chief",
} as const;
export type Route = (typeof Route)[keyof typeof Route];

export type Destination = { route: typeof Route.Followed | typeof Route.Key | typeof Route.Burst | typeof Route.Below; threadId: string; why: string } | { route: typeof Route.Chief; why: string } | { route: typeof Route.None; why: string };

/** A live task: its thread and the ticket keys it holds. */
export interface LiveTask {
  threadId: string;
  keys: readonly string[];
}

/**
 * How long after a task's post a colleague's top-level post still reads as its answer: a working day, as a colleague
 * answers a message within a day or picks the matter up again as a new one.
 */
export const ANSWER_WINDOW_S = 24 * 60 * 60;

/**
 * How long after a colleague's top-level post their next one still continues it: one sitting of typing, as a colleague
 * splits one answer over a few posts within minutes and comes back to a new matter later.
 */
export const BURST_S = 10 * 60;

/** The top-level posts above a colleague's post in its conversation, oldest first, and the task each went to. */
export interface Above {
  /** The user's Slack id: their posts are the ones a task sends. */
  user: string;
  before: readonly SlackPost[];
  /** The task that sent or took each top-level post of the conversation by a person's choice, by its ts. */
  sentBy: Readonly<Record<string, string>>;
  /** The task each top-level post of the conversation went to, by any route, by its ts. */
  routed: Readonly<Record<string, string>>;
}

/** The posts above a post in a conversation, with where each top-level post of it went (SlackTalk's roots). */
export function aboveOf(roots: Readonly<Record<string, SlackRoute>>, before: readonly SlackPost[], user: string): Above {
  const tasks = (keep: (route: SlackRoute) => boolean) =>
    Object.fromEntries(Object.entries(roots).flatMap(([ts, route]) => (route.task && keep(route) ? [[ts, route.task]] : [])));
  return { user, before, sentBy: tasks((route) => FOLLOWING.has(route.how)), routed: tasks(() => true) };
}

/**
 * The live task of a colleague's post right before this one, within BURST_S, with no one else's post between. A post
 * after one that went to no task gets no burst: a return to a task's subject must still reach the chief.
 */
function burstOf(root: SlackPost, above: Above, isLive: (threadId: string) => boolean): string | null {
  const previous = above.before.at(-1);
  if (!previous || previous.user !== root.user || root.user === above.user) return null;
  if (Number(root.ts) - Number(previous.ts) > BURST_S) return null;
  const task = above.routed[previous.ts];
  return task && isLive(task) ? task : null;
}

type Below = { threadId: string } | { why: string } | null;

/**
 * The task a colleague's top-level post answers: the user's posts right above it, past the colleague's own earlier
 * posts within ANSWER_WINDOW_S before it, all sent by one live task. Anyone else's post in between leaves it to no task. A run
 * of the user's posts that holds a task's post but fails the rule names that task for the chief.
 */
function belowOf(root: SlackPost, above: Above, isLive: (threadId: string) => boolean): Below {
  if (root.user === above.user) return null;
  const newestFirst = [...above.before].reverse();
  const start = newestFirst.findIndex((post) => post.user !== root.user);
  const rest = start === -1 ? [] : newestFirst.slice(start);
  const end = rest.findIndex((post) => post.user !== above.user);
  const run = end === -1 ? rest : rest.slice(0, end);
  const senderOf = (post: SlackPost): string | null => above.sentBy[post.ts] ?? null;
  const stale = run.findIndex((post) => Number(root.ts) - Number(post.ts) > ANSWER_WINDOW_S);
  const recent = stale === -1 ? run : run.slice(0, stale);
  const newest = run[0] && senderOf(run[0]);
  if (recent.length === 0) return newest ? { why: `Right above it the user wrote a post of ${newest}, but it is more than a day older than this post.` } : null;
  const senders = recent.map(senderOf);
  const candidates = [...new Set(senders.filter((sender): sender is string => sender !== null))];
  if (candidates.length === 0) return null;
  const fail = (why: string) => ({ why: `Right above it the user wrote posts of ${candidates.join(", ")}, but ${why}.` });
  if (candidates.length > 1) return fail("they come from more than one task");
  if (senders.includes(null)) return fail("the user also wrote a post there that no task sent");
  if (!isLive(candidates[0]!)) return fail("that task is closed, held or set aside");
  return { threadId: candidates[0]! };
}

/**
 * The live tasks that hold a thread of the conversation started within ANSWER_WINDOW_S before a post, newest first, named so the chief
 * can file it by its subject.
 */
function recentOf(root: SlackPost, above: Above, isLive: (threadId: string) => boolean): string[] {
  const age = (ts: string) => Number(root.ts) - Number(ts);
  const recent = Object.entries(above.sentBy)
    .filter(([ts, threadId]) => age(ts) > 0 && age(ts) <= ANSWER_WINDOW_S && isLive(threadId))
    .sort(([a], [b]) => Number(b) - Number(a));
  const tasks = [...new Set(recent.map(([, threadId]) => threadId))];
  return tasks.length > 0 ? [`Tasks that hold a thread of this conversation from the day before it: ${tasks.join(", ")}. File it with the one whose subject it continues.`] : [];
}

/** Why a thread whose root already went to a task goes there again, by how it went. */
const FOLLOWED_WHY: Readonly<Record<SlackHow, string>> = {
  [SlackHow.Sent]: "It is a reply in the Slack thread this task started.",
  [SlackHow.Filed]: "It is in a Slack thread the chief filed with this task.",
  [SlackHow.Moved]: "It is in a Slack thread the user moved to this task.",
  [SlackHow.Key]: "It is in a Slack thread that came to this task by its ticket key.",
  [SlackHow.Burst]: "It is in a Slack thread that came to this task with the colleague's post before it.",
  [SlackHow.Below]: "It is in a Slack thread that came to this task as an answer below its message.",
  [SlackHow.Chief]: "",
  [SlackHow.None]: "",
};

/**
 * Where a thread goes. rooted is where its root went before, to a live task or not; live lists the live tasks; above
 * holds the posts above a top-level post that went nowhere yet, or null when there is none to read.
 */
export function routeOf(posts: readonly SlackPost[], rooted: SlackRoute | null, live: readonly LiveTask[], above: Above | null = null): Destination {
  const isLive = (threadId: string) => live.some((task) => task.threadId === threadId);
  const followedBy = rooted?.task ?? null;
  if (rooted && followedBy && isLive(followedBy)) return { route: Route.Followed, threadId: followedBy, why: FOLLOWED_WHY[rooted.how] };
  const keys = [...new Set(posts.flatMap((post) => post.text.match(TICKET_KEYS) ?? []))];
  const holders = [...new Set(keys.flatMap((key) => live.filter((task) => task.keys.includes(key)).map((task) => task.threadId)))];
  if (holders.length === 1) return { route: Route.Key, threadId: holders[0]!, why: `It names ${keys.join(", ")}, which this task holds.` };
  if (rooted?.how === SlackHow.None) return { route: Route.None, why: "It is in a Slack thread that went to no task." };
  const burst = above && posts[0] ? burstOf(posts[0], above, isLive) : null;
  if (burst) return { route: Route.Burst, threadId: burst, why: "It is the colleague's next post, right after their own post that went to this task." };
  const below = above && posts[0] ? belowOf(posts[0], above, isLive) : null;
  if (below && "threadId" in below) return { route: Route.Below, threadId: below.threadId, why: "It is a colleague's answer posted right below this task's message, outside its thread." };
  const reasons = [
    ...(followedBy ? [`The task this thread went to (${followedBy}) is closed, held or set aside.`] : []),
    ...(holders.length > 1 ? [`It names ${keys.join(", ")}, which ${holders.length} open tasks hold (${holders.join(", ")}).`] : []),
    ...(holders.length === 0 && keys.length > 0 ? [`It names ${keys.join(", ")}, which no live task holds.`] : []),
    ...(below ? [below.why] : []),
    ...(above && posts[0] ? recentOf(posts[0], above, isLive) : []),
  ];
  return { route: Route.Chief, why: reasons.join(" ") || "It names no ticket key, and no task started its thread." };
}

/** An author as the task reads them: the user, someone from the people list with their role, or a stranger named so. */
export function authorOf(post: SlackPost, me: string, people: readonly SlackColleague[]): string {
  return post.user === me ? YOU : colleagueLabel(post.user, post.name, people);
}

/** A colleague as the plugin labels them: from the people list with their role, or by their Slack name as not in it. */
export function colleagueLabel(id: string, slackName: string, people: readonly SlackColleague[]): string {
  const person = people.find((each) => each.id === id);
  return person ? `${person.name} (${person.role})` : `${slackName} (${NOT_LISTED})`;
}

/** A conversation's people as the plugin labels them now, each once, the user left out. */
export function labelsOf(talk: Pick<SlackTalk, "members" | "people">, people: readonly SlackColleague[]): string[] {
  const members = Object.entries(talk.members).map(([id, name]) => colleagueLabel(id, name, people));
  return [...new Set([...members, ...talk.people.filter((each) => each !== YOU)])];
}

/** A label of a colleague in one of its kept forms (colleagueLabel, or with their @handle), with its name and what follows. */
const LABEL = /^(?<name>.*) \((?<rest>.*)\)$/;

/**
 * The one person a label a conversation kept names, with the name Slack shows: by their @handle, by their Slack name
 * when the label says they were not on the people list, else by their name on it. Null when no one, or several, match.
 */
export function memberOf(label: string, people: readonly SlackColleague[], workspace: readonly SlackPerson[]): { id: string; name: string } | null {
  const parts = LABEL.exec(label)?.groups;
  if (!parts) return null;
  const { name, rest } = parts as { name: string; rest: string };
  const only = <T,>(found: T[]) => (found.length === 1 ? found[0]! : null);
  const slackName = (id: string) => workspace.find((person) => person.id === id)?.name ?? name;
  if (rest.startsWith("@")) {
    const handle = rest.slice(1).split(",")[0];
    const person = only(workspace.filter((each) => each.handle === handle));
    return person && { id: person.id, name: person.name };
  }
  if (rest === NOT_LISTED) {
    const person = only(workspace.filter((each) => each.name === name));
    return person && { id: person.id, name: person.name };
  }
  const listed = only(people.filter((each) => each.name === name));
  return listed && { id: listed.id, name: slackName(listed.id) };
}
