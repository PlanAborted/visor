// The @ tag for people in bb's message box: the user picks a colleague, from the people list first, then from the
// Slack workspace, and the session gets, hidden from the user's message, who that is and how a message to them is
// drafted. The tag carries no message text: only the person, their role and the tasks that hold a conversation with them.
import type { BbPluginApi, PluginMentionItem } from "@get-bb/plugin-sdk";
import { NOT_LISTED, type SlackColleague, type SlackPerson } from "../../model/index.js";
import { nameHolds } from "../../read/slack.js";

/** The most people the menu offers: a name narrows to a few, and bb's menu shows about eight rows. */
const MAX_ITEMS = 8;

export interface MentionDeps {
  /** Whether the link runs on this laptop: only there is a colleague tagged, as only there a message can go out. */
  enabled(): Promise<boolean>;
  colleagues(): Promise<SlackColleague[]>;
  /** The workspace's people, read once a day at most. */
  workspace(): Promise<SlackPerson[]>;
  /** One person of the workspace, by Slack id, read from Slack. */
  person(id: string): Promise<SlackPerson>;
  /** The open tasks that hold a Slack conversation this person wrote in or was sent. */
  tasksWith(id: string): Promise<{ threadId: string; title: string }[]>;
}

/** A tagged colleague, as the session reads it: who they are, where the user talks with them, and how to draft to them. */
export function tagContext(person: { id: string; name: string; handle: string | null; realName: string | null }, listed: SlackColleague | null, tasks: readonly { threadId: string; title: string }[]): string {
  const slackName = [person.handle ? `@${person.handle}` : null, person.realName && person.realName !== person.name ? person.realName : null].filter(Boolean).join(", ");
  return [
    `${person.name} is the Slack user ${person.id}${slackName ? ` (${slackName})` : ""}, ${listed ? `whose role is ${listed.role}` : NOT_LISTED}.`,
    tasks.length > 0
      ? `Open tasks with a Slack conversation with them: ${tasks.map((task) => `${task.title} (${task.threadId})`).join("; ")}.`
      : "No open task holds a Slack conversation with them.",
    `A task's session drafts a message to them with visor_propose_message: person ${person.id} for a new DM, or the channel and thread of a conversation the task holds. The user sends it with two presses; nothing goes to Slack otherwise.`,
    "The chief cannot draft: it files a request to write to them with the task it is about (visor_chief_tell), starts one on the user's word, or brings it to the user.",
  ].join("\n");
}

export function registerPeopleMention(bb: BbPluginApi, deps: MentionDeps): void {
  bb.ui.registerMentionProvider({
    id: "people",
    label: "People",
    async search({ query }) {
      if (!(await deps.enabled())) return [];
      const words = query.trim();
      const holds = (...fields: string[]) => nameHolds(words, ...fields);
      const listed = await deps.colleagues();
      const first = listed.filter((person) => holds(person.name, person.role)).map((person): PluginMentionItem => ({ id: person.id, title: person.name, subtitle: person.role, icon: "UserRound" }));
      // The workspace only once a name is typed: the list alone is who the user usually means.
      const ids = new Set(listed.map((person) => person.id));
      const rest =
        words === ""
          ? []
          : (await deps.workspace())
              .filter((person) => !ids.has(person.id) && holds(person.name, person.handle, person.realName))
              .map((person): PluginMentionItem => ({ id: person.id, title: person.name, subtitle: `@${person.handle}, ${NOT_LISTED}`, icon: "UserRound" }));
      return [...first, ...rest].slice(0, MAX_ITEMS);
    },
    async resolve(id) {
      const listed = (await deps.colleagues()).find((person) => person.id === id) ?? null;
      const known = (await deps.workspace()).find((person) => person.id === id) ?? (await deps.person(id));
      return { context: tagContext({ id, name: listed?.name ?? known.name, handle: known.handle, realName: known.realName }, listed, await deps.tasksWith(id)) };
    },
  });
}
