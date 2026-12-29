// Show in bb's composer, in every thread the chief's included: a button in the composer's action row and a command
// with its own shortcut. Only the Mac that runs bb records its screen, so neither shows on the phone or in a browser elsewhere.
import { useEffect } from "react";
import {
  experimental_showErrorToast,
  experimental_useServers,
  useBbContext,
  useComposer,
  useRpc,
  type ExperimentalComposerCommandRegistration,
  type PluginComposerApi,
  type PluginRpcClient,
} from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import type { rpcContract } from "../server";
import { PagePart, pageThreadOf, partOfPage } from "../read/page";
import { useOpenChat } from "./data";
import { runShow, ShowPhase, useShow } from "./show";
import { cn } from "@/lib/utils";
import { Button, fill, Labels, radius, TellPress, useLateSign } from "./ui";

/** What a press needs from bb, kept by ShowContext, which is always mounted: a command runs outside any component. */
let live: { rpc: PluginRpcClient<typeof rpcContract>; openChat: (threadId: string) => void; shown: string | null; onMac: boolean } | null = null;

/** The names a page has only in a browser on the machine that serves it. */
const THIS_MACHINE = ["127.0.0.1", "localhost"];

/** Whether this client is on the Mac whose screen show-tell records: bb Desktop there, or a browser that opened bb by the machine's own address. */
function useOnMac(): boolean {
  const local = experimental_useServers()?.servers.some((server) => server.active && server.kind === "local") ?? false;
  return local || THIS_MACHINE.includes(window.location.hostname);
}

/** Keeps what a press needs from bb as it changes: the rpc, the way to a chat, the thread bb shows, and whether this is the Mac. */
export function ShowContext() {
  const rpc = useRpc<typeof rpcContract>();
  const openChat = useOpenChat();
  const { threadId, experimental_pluginPanel: panel } = useBbContext();
  // A task's chat stands on its page, where bb's route names no thread.
  const shown = threadId ?? (panel && partOfPage(panel.subPath) === PagePart.chat ? pageThreadOf(panel) : null);
  const onMac = useOnMac();
  useEffect(() => {
    live = { rpc, openChat, shown, onMac };
  }, [rpc, openChat, shown, onMac]);
  return null;
}

const failedToast = (error: string) => experimental_showErrorToast({ error: new Error(error), fallbackMessage: "The show failed." });

function press(composer: PluginComposerApi): void {
  if (!live || composer.scope.kind !== "thread") return;
  const { rpc } = live;
  void runShow(composer.scope.threadId, {
    start: (threadId) => rpc.call("show_start", { threadId }),
    wait: (threadId, showId) => rpc.call("show_wait", { threadId, showId }),
    send: (threadId, showId, note) => rpc.call("show_send", { threadId, showId, note }),
    draft: { text: () => composer.text, clear: () => composer.replace({ text: "", mentions: [] }) },
    shownThread: () => live?.shown ?? null,
    openThread: (threadId) => live?.openChat(threadId),
    failed: failedToast,
  });
}

/** The phase a press says: a send says so only once it lasts, and the press says until then what it said before. */
function useSaidPhase(phase: ShowPhase | null): ShowPhase | null {
  if (useLateSign(phase === ShowPhase.sending) === "waiting") return ShowPhase.sending;
  return phase === ShowPhase.sending ? ShowPhase.recording : phase;
}

const LABEL = { idle: "Show what to change", [ShowPhase.recording]: "Showing: press Escape to send", [ShowPhase.sending]: "Sending the show" };

export function ShowAction() {
  const composer = useComposer();
  const show = useShow();
  const phase = useSaidPhase(show?.phase ?? null);
  const onMac = useOnMac();
  if (!onMac || composer.scope.kind !== "thread") return null;
  const label = LABEL[phase ?? "idle"];
  return (
    <Button kind="quiet" iconOnly aria-label={label} title={label} disabled={show !== null} onClick={() => press(composer)}>
      <ShowMark phase={phase} />
    </Button>
  );
}

function ShowMark({ phase }: { phase: ShowPhase | null }) {
  if (phase === ShowPhase.sending) return <Icon name="Spinner" aria-hidden="true" className="size-3.5 animate-spin" />;
  if (phase === ShowPhase.recording) return <span aria-hidden="true" className={cn("size-2.5 shrink-0", radius.dot, fill.bad)} />;
  return <Icon name="Eye" aria-hidden="true" className="size-3.5" />;
}

export const showCommand: ExperimentalComposerCommandRegistration = {
  id: "show",
  title: "Show what to change",
  scopes: ["thread"],
  defaultShortcut: { key: "s", mod: true, alt: true },
  isAvailable: () => live?.onMac ?? false,
  run: ({ composer }) => press(composer),
};

/** Send a show to a thread as the user's message, after the words typed with it (domains/show/'s show_send). */
export function useShowSend(threadId: string): (note: string | null, showId: string) => Promise<unknown> {
  const rpc = useRpc<typeof rpcContract>();
  return (note, showId) => rpc.call("show_send", { threadId, showId, note });
}

/** A row's show press reads one short word for each state; its tooltip carries the long one. */
const SHORT = { idle: "Show", [ShowPhase.recording]: "Showing", [ShowPhase.sending]: "Sending" };
/** The states in the order a row's press lays their labels, each its mark and its word, so the shown one centres. */
const PHASES = [null, ShowPhase.recording, ShowPhase.sending] as const;
const ROW_LABELS = PHASES.map((phase) => (
  <>
    <ShowMark phase={phase} />
    {SHORT[phase ?? "idle"]}
  </>
));
const HINT = { ...LABEL, idle: "Show what to change: record the screen and your voice, then press Escape to send it back" };

/**
 * Show beside a press that sends an ask back: it records a show for the task's thread, then sends back with the note and
 * the show (domains/show/ adds its words and frames). The pane stays where it was: bb comes back to it on its own. In a
 * row it is a labelled press the width of its neighbours; given `square`, the class of a composer's Send, it is a mark
 * alone in that square.
 */
export function ShowBack({ threadId, note, clearNote, sendBack, disabled, square, words }: {
  threadId: string;
  note: string;
  clearNote: () => void;
  sendBack: (note: string | null, showId: string) => Promise<unknown>;
  disabled: boolean;
  square?: string;
  /** Drawn as quiet words, with this label at rest: the box under a task's list. */
  words?: string;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const show = useShow();
  const phase = useSaidPhase(show?.phase ?? null);
  const onMac = useOnMac();
  if (!onMac) return null;
  const hint = HINT[phase ?? "idle"];
  const Press = words === undefined ? Button : TellPress;
  return (
    <Press
      {...(words === undefined ? { iconOnly: square !== undefined, className: square } : {})}
      aria-label={hint}
      title={hint}
      disabled={disabled || show !== null}
      onClick={() =>
        void runShow(threadId, {
          start: (id) => rpc.call("show_start", { threadId: id }),
          wait: (id, showId) => rpc.call("show_wait", { threadId: id, showId }),
          send: async (_id, showId, typed) => (await sendBack(typed, showId), null),
          draft: { text: () => note, clear: clearNote },
          shownThread: () => threadId,
          openThread: () => {},
          failed: failedToast,
        })
      }
    >
      {words !== undefined ? (
        <>
          {phase === null ? <Icon name="Target" aria-hidden="true" className="size-3.5" /> : <ShowMark phase={phase} />}
          {phase === null ? words : SHORT[phase]}
        </>
      ) : square === undefined ? (
        <Labels items={ROW_LABELS} shown={PHASES.indexOf(phase)} />
      ) : (
        <ShowMark phase={phase} />
      )}
    </Press>
  );
}
