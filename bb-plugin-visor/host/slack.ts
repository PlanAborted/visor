// The Slack Web API, as the user's own app (docs/adr/0002-slack-bridge.md). The tokens are read here from the login
// keychain and never leave this file: a call returns what Slack answered, never the token it ran with.
import { SLACK_REFUSED, slackLinkSchema, type HostHandlers, type SlackLink, type SlackMessage, type SlackPerson, type SlackPost } from "../model/index.js";
import { run } from "./run.js";

/** The keychain service that holds both tokens, one account each. */
const SERVICE = "bb-work-slack";
const Token = {
  /** The app-level token (xapp-), which opens a Socket Mode link. */
  App: "app-token",
  /** The user token (xoxp-), for every read and post as the user. */
  User: "user-token",
} as const;
type Token = (typeof Token)[keyof typeof Token];
const API = "https://slack.com/api";

/** The exit code of security find-generic-password when the keychain holds no such item. */
const NOT_FOUND = 44;

async function token(account: Token): Promise<string> {
  const found = await run("security", ["find-generic-password", "-s", SERVICE, "-a", account, "-w"]).catch((cause: { code?: number }) => {
    if (cause.code === NOT_FOUND) return null;
    throw cause;
  });
  const value = found?.stdout.trim();
  if (!value) throw new Error(`No Slack ${account} in the login keychain: store it as service ${SERVICE}, account ${account}`);
  return value;
}

/** One Web API call; Slack answers 200 with ok false on a refusal, which fails here with Slack's own error code. */
async function slack(account: Token, method: string, params: Record<string, string> = {}): Promise<Record<string, unknown>> {
  const response = await fetch(`${API}/${method}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await token(account)}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const body = (await response.json()) as Record<string, unknown>;
  if (body.ok !== true) throw new Error(`Slack ${method} ${SLACK_REFUSED}: ${String(body.error ?? response.status)}`);
  return body;
}

async function connect(): Promise<SlackLink> {
  const { url } = await slack(Token.App, "apps.connections.open");
  const { user_id: user } = await slack(Token.User, "auth.test");
  const { usergroups } = await slack(Token.User, "usergroups.list", { include_users: "true" });
  const groups = (usergroups as { id: string; users?: string[] }[]).filter((group) => group.users?.includes(String(user))).map((group) => group.id);
  return slackLinkSchema.parse({ url, user, groups });
}

/** The most a page of a Slack list holds (conversations.replies and search.messages). */
const PAGE = "100";
/** A page of users.list: Slack's own advice is 200 at most per page. */
const USERS_PAGE = "200";
/**
 * How many top-level posts the plugin reads above a colleague's post: the routing rule needs only the colleague's own
 * burst and the user's posts right above it. A longer burst hides those posts, so the post goes to the chief, which
 * still reads the day's tasks of the conversation.
 */
const HISTORY_POSTS = "20";
/** Slackbot's user id, which users.list holds as a person. */
const SLACKBOT = "USLACKBOT";
const MS_PER_SECOND = 1000;
/** How far before the last message seen a catch-up search starts: Slack's after: takes a whole day in the user's time zone, so two days cover any zone. */
const SEARCH_MARGIN_MS = 172_800_000;

/** A person as users.info and users.list give them. */
interface Member {
  id: string;
  name: string;
  team_id?: string;
  real_name?: string;
  deleted?: boolean;
  is_bot?: boolean;
  profile?: { display_name?: string };
}
/** A person as the user tells them apart: the name they show, their handle, and their real name. */
const personOf = (member: Member): SlackPerson => ({
  id: member.id,
  name: member.profile?.display_name || member.real_name || member.name,
  handle: member.name,
  realName: member.real_name ?? "",
});
const isPerson = (member: Member) => !member.deleted && !member.is_bot && member.id !== SLACKBOT;

/** A person's Slack name, as Slack shows it. */
async function nameOf(user: string): Promise<string> {
  const { user: info } = (await slack(Token.User, "users.info", { user })) as { user: Member };
  return personOf(info).name;
}

/** A colleague a new DM can go to: an active person of the user's own workspace, never a bot or someone outside it. */
async function person(user: string): Promise<SlackPerson> {
  const { user: info } = (await slack(Token.User, "users.info", { user })) as { user: Member };
  const { team_id: team } = await slack(Token.User, "auth.test");
  if (!isPerson(info)) throw new Error(`${user} is not an active person: a new DM goes only to a colleague`);
  if (info.team_id !== team) throw new Error(`${user} is not in the user's workspace: a new DM goes only to a colleague of it`);
  return personOf(info);
}

/** Whether an author's profile is a bot's, an app's or Slackbot's. */
async function bot(user: string): Promise<{ bot: boolean }> {
  const { user: info } = (await slack(Token.User, "users.info", { user })) as { user: Member };
  return { bot: Boolean(info.is_bot) || info.id === SLACKBOT };
}

/** Each author's Slack name, read once per thread. */
async function names(users: readonly string[]): Promise<Map<string, string>> {
  const named = new Map<string, string>();
  for (const user of new Set(users)) named.set(user, await nameOf(user));
  return named;
}

/** The user's DM with a person, opened or resumed: a write, run only after the user's presses. */
async function open(user: string): Promise<{ channel: string }> {
  const { channel } = (await slack(Token.User, "conversations.open", { users: user })) as { channel: { id: string } };
  return { channel: channel.id };
}

/** A thread's every message, oldest first, from its root's ts. */
async function thread(channel: string, ts: string): Promise<SlackPost[]> {
  const read: { user?: string; bot_id?: string; text?: string; ts: string }[] = [];
  let cursor = "";
  do {
    const page = await slack(Token.User, "conversations.replies", { channel, ts, limit: PAGE, ...(cursor && { cursor }) });
    read.push(...(page.messages as typeof read));
    cursor = (page.response_metadata as { next_cursor?: string } | undefined)?.next_cursor ?? "";
  } while (cursor);
  const named = await names(read.flatMap((each) => (each.user ? [each.user] : [])));
  return read.map(postOf(named));
}

/** A message as the plugin reads it: its author's id and Slack name, and a bot's or an app's marked so. */
const postOf =
  (named: ReadonlyMap<string, string>) =>
  (each: { user?: string; bot_id?: string; text?: string; ts: string; reply_count?: number }): SlackPost => ({
    user: each.user ?? each.bot_id ?? "",
    name: (each.user && named.get(each.user)) || "a bot",
    text: each.text ?? "",
    ts: each.ts,
    ...((each.bot_id || each.user === SLACKBOT) && { bot: true }),
    ...(each.reply_count && { replies: each.reply_count }),
  });

/**
 * A conversation's top-level posts before a ts, else the newest, and after one when after is given, oldest first:
 * Slack's history answers the newest first, so a limit keeps the posts nearest before.
 */
async function history(channel: string, before?: string, after?: string, limit = HISTORY_POSTS): Promise<SlackPost[]> {
  const page = await slack(Token.User, "conversations.history", { channel, inclusive: "false", limit, ...(before && { latest: before }), ...(after && { oldest: after }) });
  const read = (page.messages as { user?: string; bot_id?: string; text?: string; ts: string; reply_count?: number }[]).reverse();
  const named = await names(read.flatMap((each) => (each.user ? [each.user] : [])));
  return read.map(postOf(named));
}

interface Match {
  channel: { id: string; is_im?: boolean; is_mpim?: boolean; is_private?: boolean };
  user?: string | null;
  text?: string;
  ts: string;
  permalink: string;
}
const channelType = (channel: Match["channel"]) => (channel.is_im ? "im" : channel.is_mpim ? "mpim" : channel.is_private ? "group" : "channel");

/** Every message the user can read that Slack's search holds after a ts, oldest first, as the events would carry it. */
async function since(after: string): Promise<SlackMessage[]> {
  const day = new Date(Number(after) * MS_PER_SECOND - SEARCH_MARGIN_MS).toISOString().slice(0, "YYYY-MM-DD".length);
  const found: SlackMessage[] = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const { messages } = (await slack(Token.User, "search.messages", { query: `after:${day}`, sort: "timestamp", sort_dir: "desc", count: PAGE, page: String(page) })) as {
      messages: { matches: Match[]; paging: { pages: number } };
    };
    pages = messages.paging.pages;
    const newer = messages.matches.filter((match) => Number(match.ts) > Number(after));
    for (const match of newer) {
      const threadTs = new URL(match.permalink).searchParams.get("thread_ts") ?? undefined;
      found.push({ type: "message", channel: match.channel.id, channel_type: channelType(match.channel), user: match.user ?? undefined, text: match.text ?? "", ts: match.ts, thread_ts: threadTs });
    }
    if (newer.length < messages.matches.length) break;
  }
  return found.reverse();
}

/** Post a message as the user, in a thread or as a new message, and give back its ts. */
async function post(channel: string, thread: string | null, text: string): Promise<{ ts: string }> {
  const { ts } = await slack(Token.User, "chat.postMessage", { channel, text, ...(thread && { thread_ts: thread }) });
  return { ts: String(ts) };
}

/** Every active person of the workspace, a page of users.list at a time. */
async function people(): Promise<SlackPerson[]> {
  const found: SlackPerson[] = [];
  let cursor = "";
  do {
    const page = (await slack(Token.User, "users.list", { limit: USERS_PAGE, ...(cursor && { cursor }) })) as { members: Member[]; response_metadata?: { next_cursor?: string } };
    found.push(...page.members.filter(isPerson).map(personOf));
    cursor = page.response_metadata?.next_cursor ?? "";
  } while (cursor);
  return found;
}

export const slackHandlers: Pick<HostHandlers, "slackConnect" | "slackThread" | "slackHistory" | "slackSince" | "slackPost" | "slackOpen" | "slackPeople" | "slackPerson" | "slackBot"> = {
  slackBot: ({ user }) => bot(user),
  slackPerson: ({ user }) => person(user),
  slackPeople: () => people(),
  slackOpen: ({ user }) => open(user),
  slackPost: ({ channel, thread, text }) => post(channel, thread, text),
  slackConnect: () => connect(),
  slackThread: ({ channel, ts }) => thread(channel, ts),
  slackHistory: ({ channel, before, after, limit }) => history(channel, before, after, limit === undefined ? undefined : String(limit)),
  slackSince: ({ after }) => since(after),
};
