// A task's tickets, in Jira through acli or in Trello through trelly: read, taken, moved and commented.
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { jiraUrl, PARENT, type CheckItem, type HostHandlers, type TicketAttachment, type TicketComment } from "../model/index.js";
import { run, MAX } from "./run.js";

/**
 * One call to Trello through trelly: its JSON envelope, and never its cache
 * of reads, which would hide a card someone just moved. When Trello refuses,
 * trelly exits non-zero with the envelope still printed: the refusal is
 * Trello's own words.
 */
async function trello(command: string, path: string, method = "GET", query: Record<string, string> = {}, body?: Record<string, string>): Promise<unknown> {
  const pairs = Object.entries(query).flatMap(([name, value]) => ["--query", `${name}=${value}`]);
  const sent = body ? ["--body", JSON.stringify(body)] : [];
  const printed = await run(command, ["--json", "--fresh", "api", "-X", method, "--path", path, ...pairs, ...sent], { maxBuffer: MAX }).then(
    (done) => done.stdout,
    (cause: { stdout?: string }) => {
      if (!cause.stdout) throw cause;
      return cause.stdout;
    },
  );
  const envelope = JSON.parse(printed) as { ok?: boolean; data?: unknown; error?: string; details?: unknown };
  const details = typeof envelope.details === "string" ? envelope.details : JSON.stringify(envelope.details);
  if (!envelope.ok) throw new Error([envelope.error ?? "trelly refused without saying why", details].filter(Boolean).join(": "));
  return envelope.data;
}

/** A key's number is the card's number on the board: a route Trello does not document, read the same way since before bb. */
const cardPath = (board: string, key: string) => `/boards/${board}/cards/${key.slice(key.lastIndexOf("-") + 1)}`;

/** The list a card moves to when it is taken: the board's first open list named for work in progress. */
export const inProgressList = (lists: readonly { id: string; name: string }[]) => lists.find((list) => /progress|doing/i.test(list.name)) ?? null;

/** A Trello card made the user's and in progress, as takeTicket asks. */
async function takeCard(command: string, board: string, key: string): Promise<{ taken: boolean; note: string }> {
  const me = (await trello(command, "/members/me")) as { id: string };
  const card = (await trello(command, cardPath(board, key))) as { id: string; idList: string; idMembers: string[] };
  if (card.idMembers.length > 0 && !card.idMembers.includes(me.id)) {
    const members = (await trello(command, `/cards/${card.id}/members`)) as { fullName?: string }[];
    return { taken: false, note: `Not taken: ${members.map((member) => member.fullName ?? "a member").join(", ")} holds the card.` };
  }
  const lists = (await trello(command, `/boards/${board}/lists`)) as { id: string; name: string }[];
  const target = inProgressList(lists);
  if (!target) throw new Error(`No list on the board is named for work in progress: ${lists.map((list) => list.name).join(", ")}`);
  // Lists come in the board's order: a card already at or past the target is never moved back.
  const move = lists.findIndex((list) => list.id === card.idList) < lists.indexOf(target);
  if (!card.idMembers.includes(me.id)) await trello(command, `/cards/${card.id}/idMembers`, "POST", { value: me.id });
  if (move) await trello(command, `/cards/${card.id}`, "PUT", { idList: target.id });
  const after = (await trello(command, `/cards/${card.id}`)) as { idList: string; idMembers: string[] };
  if (!after.idMembers.includes(me.id)) throw new Error("Trello does not show you on the card after the write");
  if (move && after.idList !== target.id) throw new Error(`Trello does not show the card in ${target.name} after the write`);
  return { taken: true, note: move ? `Yours, moved to ${target.name}.` : "Yours." };
}

/** A Trello card moved forward to the board's list named done (any case), never back, and read back. */
async function doneCard(command: string, board: string, key: string, done: string): Promise<{ moved: boolean; note: string }> {
  const lists = (await trello(command, `/boards/${board}/lists`)) as { id: string; name: string }[];
  const target = lists.find((list) => list.name.toLowerCase() === done.trim().toLowerCase());
  if (!target) throw new Error(`No list on the board is named ${done}: ${lists.map((list) => list.name).join(", ")}`);
  const card = (await trello(command, cardPath(board, key))) as { id: string; idList: string };
  // Lists come in the board's order: a card already at or past the target is never moved back.
  if (lists.findIndex((list) => list.id === card.idList) >= lists.indexOf(target)) return { moved: false, note: `Already at or past ${target.name}.` };
  await trello(command, `/cards/${card.id}`, "PUT", { idList: target.id });
  const after = (await trello(command, `/cards/${card.id}`)) as { idList: string };
  if (after.idList !== target.id) throw new Error(`Trello does not show the card in ${target.name} after the write`);
  return { moved: true, note: `Moved to ${target.name}.` };
}

/** A comment posted on a Trello card, read back. */
async function commentCard(command: string, board: string, key: string, text: string): Promise<{ posted: boolean }> {
  const card = (await trello(command, cardPath(board, key))) as { id: string };
  const action = (await trello(command, `/cards/${card.id}/actions/comments`, "POST", {}, { text })) as { id: string };
  const after = (await trello(command, `/actions/${action.id}`)) as { data?: { text?: string } };
  if (after.data?.text !== text) throw new Error("Trello does not show the comment after the write");
  return { posted: true };
}

/**
 * A card created in the open list named list (any case), or the board's first, with desc when given, then named
 * with its key once Trello gave it a number. A list the board does not hold fails, naming the board's lists.
 */
async function createCard(command: string, board: string, prefix: string, title: string, list?: string, desc?: string): Promise<{ key: string; url: string | null }> {
  const lists = (await trello(command, `/boards/${board}/lists`)) as { id: string; name: string }[];
  const target = list === undefined ? lists[0] : lists.find((each) => each.name.toLowerCase() === list.trim().toLowerCase());
  if (!target) throw new Error(list === undefined ? "The board has no open list to create the card in" : `No list on the board is named ${list}: ${lists.map((each) => each.name).join(", ")}`);
  const card = (await trello(command, "/cards", "POST", { idList: target.id, name: title, ...(desc ? { desc } : {}) })) as { id: string; idShort: number };
  const key = `${prefix}-${card.idShort}`;
  const name = `[${key}] ${title}`;
  await trello(command, `/cards/${card.id}`, "PUT", { name });
  const after = (await trello(command, `/cards/${card.id}`)) as { name: string; shortUrl?: string };
  if (after.name !== name) throw new Error(`Trello names the card "${after.name}", not "${name}", after the write`);
  return { key, url: after.shortUrl ?? null };
}

/**
 * A card's description written, only over an empty one or over last, the text the plugin wrote before, and read
 * back. A description someone else wrote stays as it is. The text goes in the request's body, as a long
 * description does not fit a query.
 */
async function describeCard(command: string, board: string, key: string, text: string, last: string | null): Promise<{ written: boolean; text: string }> {
  const card = (await trello(command, cardPath(board, key))) as { id: string; desc?: string };
  const held = card.desc ?? "";
  // A write that timed out may have applied: a card that already holds the text is written.
  if (held === text) return { written: true, text: held };
  if (held !== "" && held !== last) return { written: false, text: held };
  await trello(command, `/cards/${card.id}`, "PUT", {}, { desc: text });
  const after = (await trello(command, `/cards/${card.id}`)) as { desc?: string };
  if (after.desc !== text) throw new Error("Trello does not show the description on the card after the write");
  return { written: true, text: after.desc };
}

/** The name of the checklist on a task's own card that mirrors its steps. */
const STEPS = "Steps";

interface TrelloChecklist {
  id: string;
  checkItems: { id: string; name: string; state: string; pos: number }[];
}
const COMPLETE = "complete";
const INCOMPLETE = "incomplete";
/** A checklist's items in the order Trello shows them. */
const itemsOf = (list: TrelloChecklist): (CheckItem & { id: string })[] =>
  [...list.checkItems].sort((a, b) => a.pos - b.pos).map((item) => ({ id: item.id, name: item.name, done: item.state === COMPLETE }));

/**
 * The Steps checklist on a card made to hold items, in order, then read back. The item at each position is
 * renamed and ticked to match, items past the end are added, and items past the wanted count are deleted.
 * A recorded checklist the card no longer holds is never looked for by name: a new Steps is created. Once the
 * checklist exists, a failed write answers its id with the problem, so the next write fills that one.
 */
async function checklistCard(command: string, board: string, key: string, recorded: string | null, items: readonly CheckItem[]): Promise<{ checklist: string; items: CheckItem[]; problem: string | null }> {
  const card = (await trello(command, cardPath(board, key))) as { id: string };
  const lists = (await trello(command, `/cards/${card.id}/checklists`)) as TrelloChecklist[];
  const list = lists.find((each) => each.id === recorded) ?? ((await trello(command, "/checklists", "POST", { idCard: card.id }, { name: STEPS })) as TrelloChecklist);
  try {
    return { checklist: list.id, items: await fillChecklist(command, card.id, list, items), problem: null };
  } catch (cause) {
    return { checklist: list.id, items: [], problem: cause instanceof Error ? cause.message : String(cause) };
  }
}

/** A checklist's items written to match items, position by position, and read back. */
async function fillChecklist(command: string, cardId: string, list: TrelloChecklist, items: readonly CheckItem[]): Promise<CheckItem[]> {
  const held = itemsOf(list);
  for (const [at, want] of items.entries()) {
    const have = held[at];
    const state = want.done ? COMPLETE : INCOMPLETE;
    if (!have) await trello(command, `/checklists/${list.id}/checkItems`, "POST", { checked: String(want.done) }, { name: want.name });
    else if (have.name !== want.name || have.done !== want.done) await trello(command, `/cards/${cardId}/checkItem/${have.id}`, "PUT", { state }, { name: want.name });
  }
  for (const extra of held.slice(items.length)) await trello(command, `/checklists/${list.id}/checkItems/${extra.id}`, "DELETE");
  const after = itemsOf((await trello(command, `/checklists/${list.id}`)) as TrelloChecklist).map(({ name, done }) => ({ name, done }));
  if (JSON.stringify(after) !== JSON.stringify(items)) throw new Error(`Trello does not show the ${STEPS} checklist as written: it holds ${JSON.stringify(after)}`);
  return after;
}

/**
 * acli's signed-in Jira account: its site, its id, its email, and the API token
 * it keeps in the login keychain. A write runs as that account, so it must be
 * the one on the tracker's site.
 */
async function acliAccount(site: string | undefined) {
  const config = await readFile(join(homedir(), ".config", "acli", "jira_config.yaml"), "utf8");
  const current = /^current_profile:\s*(\S+)/m.exec(config)?.[1];
  const profiles = config
    .split(/^\s*- /m)
    .slice(1)
    .map((block) => Object.fromEntries([...block.matchAll(/^\s*(\w+):\s*(.+?)\s*$/gm)].map((field) => [field[1], field[2]])) as Record<string, string>);
  const profile = profiles.find((each) => `${each.cloud_id}:${each.account_id}` === current);
  if (!current || !profile?.site || !profile.account_id || !profile.email) throw new Error("acli is signed in to no Jira account: run acli jira auth login");
  if (site && profile.site !== site) throw new Error(`acli is signed in to ${profile.site}, not ${site}`);
  const secret = (await run("security", ["find-generic-password", "-s", "acli", "-a", `jira:${current}`, "-w"])).stdout.trim();
  const KEYRING = "go-keyring-base64:";
  const token = secret.startsWith(KEYRING) ? Buffer.from(secret.slice(KEYRING.length), "base64").toString("utf8") : secret;
  return { site: profile.site, accountId: profile.account_id, email: profile.email, token };
}
type JiraAccount = Awaited<ReturnType<typeof acliAccount>>;

/** The header that signs a call to Jira's REST API in as acli's account. */
const jiraAuth = (account: JiraAccount) => `Basic ${Buffer.from(`${account.email}:${account.token}`).toString("base64")}`;

/** One read of Jira's REST API as acli's account: acli itself lists no transitions. */
async function jiraRead(account: JiraAccount, path: string): Promise<unknown> {
  const response = await fetch(`https://${account.site}/rest/api/3${path}`, {
    headers: { Accept: "application/json", Authorization: jiraAuth(account) },
  });
  if (!response.ok) throw new Error(`Jira answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
  return response.json();
}

interface Transition {
  to: { name: string; statusCategory: { key: string } };
}
/** The status a ticket's transitions lead to for work in progress: one named so, else the first Jira puts in its In Progress category. */
export function inProgressStatus(transitions: readonly Transition[]): string | null {
  const into = transitions.filter((each) => each.to.statusCategory.key === "indeterminate");
  return (into.find((each) => /progress/i.test(each.to.name)) ?? into[0])?.to.name ?? null;
}

/** A Jira ticket made the user's and in progress, as takeTicket asks: written through acli, read through Jira's API. */
async function takeJiraTicket(command: string, site: string | undefined, key: string): Promise<{ taken: boolean; note: string }> {
  const account = await acliAccount(site);
  type Issue = { fields: { assignee: { accountId: string; displayName?: string } | null; status: { name: string; statusCategory: { key: string } } } };
  const read = async () => (await jiraRead(account, `/issue/${encodeURIComponent(key)}?fields=assignee,status`)) as Issue;
  const before = await read();
  const holder = before.fields.assignee;
  if (holder && holder.accountId !== account.accountId) return { taken: false, note: `Not taken: assigned to ${holder.displayName ?? "someone else"}.` };
  // Only a ticket not started yet moves: one in progress, in review or done is never moved back.
  let target: string | null = null;
  if (before.fields.status.statusCategory.key === "new") {
    const { transitions } = (await jiraRead(account, `/issue/${encodeURIComponent(key)}/transitions`)) as { transitions: Transition[] };
    target = inProgressStatus(transitions);
    if (!target) throw new Error(`No transition from ${before.fields.status.name} leads to work in progress`);
  }
  if (!holder) await run(command, ["jira", "workitem", "assign", "--key", key, "--assignee", account.email, "--yes"], { maxBuffer: MAX });
  if (target) await run(command, ["jira", "workitem", "transition", "--key", key, "--status", target, "--yes"], { maxBuffer: MAX });
  const after = await read();
  if (after.fields.assignee?.accountId !== account.accountId) throw new Error(`Jira shows ${after.fields.assignee?.displayName ?? "no one"} as the assignee after the write`);
  if (target && after.fields.status.name !== target) throw new Error(`Jira shows ${after.fields.status.name}, not ${target}, after the write`);
  return { taken: true, note: target ? `Yours, moved to ${target}.` : "Yours." };
}

/** A node of Jira's Atlassian Document Format, as acli returns a description. */
interface AdfNode {
  type: string;
  text?: string;
  attrs?: { text?: string; url?: string; timestamp?: string };
  marks?: { type: string; attrs?: { href?: string } }[];
  content?: AdfNode[];
}
/** The nodes whose children are inline text, joined on one line; every other node puts each child on its own line. */
const ADF_LINES = new Set(["paragraph", "heading", "codeBlock"]);
/** A Jira description as plain text: one line per paragraph, heading, code block or list item's paragraph. */
export function adfText(node: AdfNode | null | undefined): string {
  if (!node) return "";
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  // A date Jira shows as a chip: its day, from the milliseconds it holds.
  if (node.type === "date" && node.attrs?.timestamp) return new Date(Number(node.attrs.timestamp)).toISOString().split("T")[0] ?? "";
  const children = (node.content ?? []).map(adfText);
  if (children.length === 0) return node.attrs?.text ?? "";
  return ADF_LINES.has(node.type) ? children.join("") : children.filter(Boolean).join("\n");
}

/** Every web address a Jira description links to: a text's link mark, or a link shown as a card, in order. */
export function adfUrls(node: AdfNode | null | undefined): string[] {
  if (!node) return [];
  const own = [...(node.marks ?? []).flatMap((mark) => (mark.type === "link" && mark.attrs?.href ? [mark.attrs.href] : [])), ...(node.attrs?.url ? [node.attrs.url] : [])];
  return [...own, ...(node.content ?? []).flatMap(adfUrls)];
}

interface JiraLinked {
  key: string;
  fields?: { summary?: string };
}
interface JiraFields {
  summary?: string;
  status?: { name?: string };
  description?: AdfNode | null;
  issuelinks?: { type: { inward: string; outward: string }; inwardIssue?: JiraLinked; outwardIssue?: JiraLinked }[];
  parent?: JiraLinked | null;
  comment?: { comments: { author?: { displayName?: string }; created: string; body?: AdfNode | null }[]; total: number };
  attachment?: { id: string; filename: string; content: string }[];
}
/** A Jira ticket's links, each named from its own side, then its parent. */
function jiraLinks(fields: JiraFields): { key: string; summary: string; relation: string }[] {
  const links = (fields.issuelinks ?? []).map((link) => {
    const other = link.outwardIssue ?? link.inwardIssue;
    if (!other) throw new Error(`Jira returned a link with no ticket on either side: ${JSON.stringify(link)}`);
    return { key: other.key, summary: other.fields?.summary ?? "", relation: link.outwardIssue ? link.type.outward : link.type.inward };
  });
  const parent = fields.parent ? [{ key: fields.parent.key, summary: fields.parent.fields?.summary ?? "", relation: PARENT }] : [];
  return [...links, ...parent];
}

/** A Jira ticket's comments, oldest first, as plain text. A ticket with more comments than acli returned fails, so none goes unseen. */
function jiraComments(fields: JiraFields): TicketComment[] {
  const comment = fields.comment;
  if (!comment) return [];
  if (comment.total > comment.comments.length) throw new Error(`Jira returned ${comment.comments.length} of the ticket's ${comment.total} comments`);
  return comment.comments.map((each) => ({ author: each.author?.displayName ?? "", at: each.created, text: adfText(each.body), urls: adfUrls(each.body) }));
}

/** An attachment the read lists with no copy: a link, or an upload of a ticket whose files the read does not copy. */
const NO_COPY = { file: null, problem: null };

/** Where the laptop keeps its copies of a ticket's uploaded files. */
const attachmentsDir = (key: string) => join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "work-attachments", key);

/**
 * The laptop's copy of a ticket's uploaded file, fetched only once: an attachment's id never changes, so a copy
 * already there is the file. The copy is written beside its place, under a name of its own as two reads can overlap,
 * and renamed in, so a fetch cut short leaves no file that a later read takes for the whole one. A file that cannot
 * be copied has no path, and says why, so one file never fails the ticket's read.
 */
async function keepFile(key: string, id: string, name: string, fetchFile: () => Promise<Response>): Promise<{ file: string | null; problem: string | null }> {
  const path = join(attachmentsDir(key), `${id}-${name.replaceAll("/", "_")}`);
  const kept = await stat(path).then(() => true, () => false);
  if (kept) return { file: path, problem: null };
  try {
    const response = await fetchFile();
    if (!response.ok) throw new Error(`the tracker answered ${response.status}`);
    await mkdir(attachmentsDir(key), { recursive: true });
    const part = `${path}.${randomUUID()}.part`;
    await writeFile(part, Buffer.from(await response.arrayBuffer()));
    await rename(part, path);
    return { file: path, problem: null };
  } catch (cause) {
    return { file: null, problem: `Not copied: ${cause instanceof Error ? cause.message : String(cause)}` };
  }
}

/**
 * A Jira ticket's attachments, each with the laptop's copy of its file. The file is fetched from acli's own site by
 * the attachment's id, never from the address Jira wrote, so acli's token goes to no other host. acli's account is
 * read only when a file is not kept yet.
 */
async function jiraAttachments(site: string | undefined, key: string, attachments: NonNullable<JiraFields["attachment"]>, copyFiles: boolean): Promise<TicketAttachment[]> {
  let account: Promise<JiraAccount> | null = null;
  const fetchOf = (id: string) => async () => {
    const signedIn = await (account ??= acliAccount(site));
    return fetch(`https://${signedIn.site}/rest/api/3/attachment/content/${encodeURIComponent(id)}`, { headers: { Authorization: jiraAuth(signedIn) } });
  };
  return Promise.all(attachments.map(async (each) => ({ name: each.filename, url: each.content, ...(copyFiles ? await keepFile(key, each.id, each.filename, fetchOf(each.id)) : NO_COPY) })));
}

/**
 * The Trello key and token trelly calls with, found as trelly finds them: TRELLO_API_KEY and TRELLO_TOKEN, unless
 * TRELLO_PROFILE names a profile, else that profile or the default one in trelly's config.
 */
async function trellyAccount(): Promise<{ apiKey: string; token: string }> {
  const { TRELLO_API_KEY: apiKey, TRELLO_TOKEN: token, TRELLO_PROFILE: named } = process.env;
  if (apiKey && token && !named) return { apiKey, token };
  const config = JSON.parse(await readFile(join(homedir(), ".config", "trelly", "config.json"), "utf8")) as { defaultProfile: string; profiles: Record<string, { apiKey: string; token: string }> };
  const profile = config.profiles[named ?? config.defaultProfile];
  if (!profile) throw new Error(`trelly holds no profile ${named ?? config.defaultProfile}: run trelly auth login`);
  return profile;
}

/** Trello returns at most this many of a card's actions in one read (Trello's REST reference, GET /cards/{id}/actions, limit). */
const TRELLO_ACTIONS_MAX = 1000;

/** A Trello card's comments, oldest first. A card with as many comments as one read returns fails, so none goes unseen. */
async function trelloComments(command: string, cardId: string): Promise<TicketComment[]> {
  type Action = { date: string; memberCreator?: { fullName?: string }; data: { text: string } };
  const actions = (await trello(command, `/cards/${cardId}/actions`, "GET", { filter: "commentCard", limit: String(TRELLO_ACTIONS_MAX) })) as Action[];
  if (actions.length >= TRELLO_ACTIONS_MAX) throw new Error(`Trello returned ${actions.length} comments, as many as one read holds: some may be missing`);
  return actions.reverse().map((each) => ({ author: each.memberCreator?.fullName ?? "", at: each.date, text: each.data.text, urls: [] }));
}

/**
 * A Trello card's attachments, each uploaded file with the laptop's copy of it; a link has no copy. The file is fetched
 * from Trello's API by the card's and the attachment's ids, never from the address Trello wrote, so trelly's token goes
 * to no other host. trelly's account is read only when a file is not kept yet.
 */
async function trelloAttachments(command: string, key: string, cardId: string, copyFiles: boolean): Promise<TicketAttachment[]> {
  type Attachment = { id: string; name: string; fileName?: string; url: string; isUpload: boolean };
  const attachments = (await trello(command, `/cards/${cardId}/attachments`)) as Attachment[];
  let account: Promise<{ apiKey: string; token: string }> | null = null;
  const fetchOf = (each: Attachment) => async () => {
    const signedIn = await (account ??= trellyAccount());
    const address = `https://api.trello.com/1/cards/${cardId}/attachments/${each.id}/download/${encodeURIComponent(each.fileName ?? each.name)}`;
    return fetch(address, { headers: { Authorization: `OAuth oauth_consumer_key="${signedIn.apiKey}", oauth_token="${signedIn.token}"` } });
  };
  return Promise.all(attachments.map(async (each) => ({ name: each.name, url: each.url, ...(copyFiles && each.isUpload ? await keepFile(key, each.id, each.name, fetchOf(each)) : NO_COPY) })));
}

export const ticketHandlers: Pick<HostHandlers, "ticketRead" | "ticketTake" | "ticketDone" | "ticketCreate" | "ticketDescribe" | "ticketChecklist" | "ticketMove" | "ticketComment"> = {
  ticketRead: async ({ key, tracker, copyFiles }) => {
    if (tracker.kind === "trello") {
      const card = (await trello(tracker.command, cardPath(tracker.board, key))) as {
        id: string; name?: string; idList?: string; shortUrl?: string; desc?: string;
      };
      const list = (await trello(tracker.command, `/lists/${card.idList}`)) as { name?: string };
      // A card's name starts with its key, as Trello's phone app shows no number (createCard): the summary is the title past it.
      const name = card.name ?? "";
      const keyed = `[${key}] `;
      return {
        summary: name.startsWith(keyed) ? name.slice(keyed.length) : name,
        status: list.name ?? "",
        url: card.shortUrl ?? null,
        text: card.desc ?? "",
        urls: [],
        links: [],
        comments: await trelloComments(tracker.command, card.id),
        attachments: await trelloAttachments(tracker.command, key, card.id, copyFiles),
      };
    }
    const out = (await run(tracker.command, ["jira", "workitem", "view", key, "--json", "--fields", "summary,status,description,issuelinks,parent,comment,attachment"], { maxBuffer: MAX })).stdout;
    const ticket = JSON.parse(out) as { fields?: JiraFields };
    return {
      summary: ticket.fields?.summary ?? "",
      status: ticket.fields?.status?.name ?? "",
      url: tracker.site ? jiraUrl(tracker.site, key) : null,
      text: adfText(ticket.fields?.description),
      urls: adfUrls(ticket.fields?.description),
      links: jiraLinks(ticket.fields ?? {}),
      comments: jiraComments(ticket.fields ?? {}),
      attachments: await jiraAttachments(tracker.site, key, ticket.fields?.attachment ?? [], copyFiles),
    };
  },

  ticketTake: async ({ key, tracker }) =>
    tracker.kind === "trello" ? takeCard(tracker.command, tracker.board, key) : takeJiraTicket(tracker.command, tracker.site, key),

  ticketDone: async ({ key, tracker }) => {
    if (tracker.kind !== "trello") throw new Error("A card moves to done only on a Trello tracker");
    if (!tracker.done) throw new Error("The project's Trello tracker names no done list: set done in its tracker setting");
    return doneCard(tracker.command, tracker.board, key, tracker.done);
  },

  ticketCreate: async ({ title, tracker, list, desc }) => {
    if (tracker.kind !== "trello" || !tracker.prefix) throw new Error("A card is created only on a Trello tracker with a prefix");
    return createCard(tracker.command, tracker.board, tracker.prefix, title, list, desc);
  },

  ticketDescribe: async ({ key, tracker, text, last }) => {
    if (tracker.kind !== "trello") throw new Error("A description is written only on a Trello card");
    return describeCard(tracker.command, tracker.board, key, text, last);
  },

  ticketChecklist: async ({ key, tracker, checklist, items }) => {
    if (tracker.kind !== "trello") throw new Error("A checklist is written only on a Trello card");
    return checklistCard(tracker.command, tracker.board, key, checklist, items);
  },

  ticketMove: async ({ key, status, acli }) => {
    await run(acli, ["jira", "workitem", "transition", "--key", key, "--status", status, "--yes"], { maxBuffer: MAX });
    return { moved: true };
  },

  ticketComment: async ({ key, body, tracker }) => {
    if (tracker.kind === "trello") return commentCard(tracker.command, tracker.board, key, body);
    const folder = await mkdtemp(join(tmpdir(), "work-ticket-"));
    try {
      const file = join(folder, "comment.txt");
      await writeFile(file, body, "utf8");
      await run(tracker.command, ["jira", "workitem", "comment", "create", "--key", key, "--body-file", file], { maxBuffer: MAX });
      return { posted: true };
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  },
};
