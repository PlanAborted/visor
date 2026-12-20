// A live probe of the Slack link, run by hand on the laptop whose keychain holds the tokens: it opens one Socket Mode
// link through the host's own calls and prints, for each message event, only its channel type, what the counting rules
// make of it and, for a counted one, the ticket keys its thread names, where it would go and how many of its authors are
// the user, known or strangers. It never prints a message's text, a name, a channel or a token. It runs until Ctrl-C.
//
//   node --import ./test/support/ts-resolve.mjs test/live/slack-probe.ts [--task <thread id>:<KEY>]... [--since <minutes>]
//
// --task names a live task and a ticket key it holds; --since first runs the catch-up over that many minutes back.
import { parseArgs } from "node:util";
import entry from "../../host.js";
import { count, threadKey, threadOf, Verdict } from "../../domains/slack/count.js";
import { holdLink } from "../../domains/slack/link.js";
import { routeOf, type LiveTask } from "../../domains/slack/route.js";
import { slackMessageSchema, TICKET_KEYS, type SlackLink, type SlackMessage, type SlackPost } from "../../model/index.js";

const handlers = entry.handlers as unknown as {
  slackConnect(input: object): Promise<SlackLink>;
  slackThread(input: { channel: string; ts: string }): Promise<SlackPost[]>;
  slackSince(input: { after: string }): Promise<SlackMessage[]>;
};
const { values } = parseArgs({ options: { task: { type: "string", multiple: true, default: [] }, since: { type: "string" } } });
const live: LiveTask[] = values.task.map((each) => {
  const [threadId, key] = each.split(":");
  return { threadId: threadId!, keys: [key!] };
});
const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;
const stop = new AbortController();
process.on("SIGINT", () => stop.abort());
const wroteIn = new Set<string>();

async function probe(event: unknown, link: SlackLink, source: string): Promise<void> {
  const parsed = slackMessageSchema.safeParse(event);
  if (!parsed.success) return void console.log(`${source} event ${String((event as { type?: string })?.type)}: not a message`);
  const message = parsed.data;
  const verdict = count(message, { user: link.user, groups: link.groups, mute: [], wroteIn, followed: new Set() });
  const thread = threadOf(message);
  if (verdict === Verdict.Own) wroteIn.add(thread ?? threadKey(message.channel, message.ts));
  const kind = message.subtype ? `${message.channel_type}/${message.subtype}` : message.channel_type;
  const head = `${new Date().toISOString()} ${source} ${kind}${thread ? " reply" : ""}`;
  if (verdict === Verdict.Dropped || verdict === Verdict.Own) return void console.log(`${head}: ${verdict}`);
  const posts = await handlers.slackThread({ channel: message.channel, ts: message.thread_ts ?? message.ts });
  const destination = routeOf(posts, null, live);
  const authors = new Set(posts.map((post) => post.user));
  const where = "threadId" in destination ? `${destination.route} ${destination.threadId}` : destination.route;
  const keys = [...new Set(posts.flatMap((post) => post.text.match(TICKET_KEYS) ?? []))];
  console.log(`${head}: counted (${verdict}); keys [${keys.join(" ")}]; thread of ${posts.length} messages, ${authors.size} authors (${authors.has(link.user) ? "the user among them" : "not the user"}); goes to ${where}`);
}

let first = true;
while (!stop.signal.aborted) {
  const link = await handlers.slackConnect({});
  console.log(`link open; the user is in ${link.groups.length} user groups`);
  const holding = holdLink(link, stop.signal, (event) => void probe(event, link, "live").catch((cause) => console.log(`live: ${String(cause)}`)));
  if (first && values.since) {
    const after = String(Date.now() / MS_PER_SECOND - Number(values.since) * SECONDS_PER_MINUTE);
    const missed = await handlers.slackSince({ after });
    console.log(`catch-up: ${missed.length} messages in the last ${values.since} minutes`);
    for (const message of missed) await probe(message, link, "catch-up");
  }
  first = false;
  await holding;
  console.log("link closed");
}
