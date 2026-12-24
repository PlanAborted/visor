// An answer task's answer on the sheet: the answer in one line over the user's own question, then what was found beside
// where it was seen, what nobody could find out first. Its two presses weigh the same: End the task, or build the change
// the answer leads to, which makes this task a change task. A reply sends the answer back to Claude.
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import { userPhaseSince } from "../../read/overview";
import { count, type AnswerArtifact, type Task } from "../../model";
import { doneLines } from "../../read/interview";
import { askedOf } from "../../read/sheets";
import { Document, Shown } from "../AnswerParts";
import { Source, usePathRoots } from "../CitedPath";
import { useDraft } from "../draft";
import { ShowBack } from "../ShowAction";
import { Button, ClaimRow, Claims, OwnWordsPress, PressOver, Sheet, SheetBar, SheetPart, space, useAct, Words, type FoldPart } from "../ui";
import { OwnWords, undone, useQuietLine, useWordsField, wordForWord } from "./parts";
import type { AskSheet } from "./sheet";

/** A done-when line of the agreed intent by its number, or its number alone when the intent no longer holds it. */
const lineOf = (done: readonly string[], line: number) => done[line - 1] ?? `Line ${line}`;

/** The mockups and pictures of the answer: with several mockups, each caption is the press that shows its own. */
function LookPart({ threadId, artifact }: { threadId: string; artifact: AnswerArtifact }) {
  if (artifact.body.mockups.length + artifact.body.media.length === 0) return null;
  return (
    <SheetPart label="How it would look">
      <Shown threadId={threadId} artifact={artifact} />
    </SheetPart>
  );
}

/** What was found, each beside where it was seen: the user's lines it does not meet first; over it, what nobody could find out. */
function FoundPart({ threadId, task, artifact, done }: { threadId: string; task: Task; artifact: AnswerArtifact; done: readonly string[] }) {
  const roots = usePathRoots(threadId);
  const { body } = artifact;
  const unmet = body.doneWhen.filter((each) => !each.met);
  const found = unmet.length + body.findings.length > 0;
  return (
    <>
    {body.unknowns.length > 0 ? <SheetPart label="What Claude could not find out"><Claims>{body.unknowns.map((each, index) => <ClaimRow key={index} state="unchecked" claim={each} />)}</Claims></SheetPart> : null}
    {found ? (
    <SheetPart table label="What was found" seen="Where it was seen">
      <Claims>
        {unmet.map((each) => <ClaimRow key={each.line} state="unmet" claim={lineOf(done, each.line)} proof={each.proof} />)}
        {body.findings.map((finding, index) => (
          <ClaimRow key={`found-${index}`} claim={finding.text} proof={<Source source={finding.source} tickets={task.tickets} roots={roots} dense plain />} />
        ))}
      </Claims>
    </SheetPart>
    ) : null}
    </>
  );
}

/** What an answer shows on its sheet: what was found, then how it would look. `done` holds the requirements' words. */
export function AnswerProof({ threadId, task, artifact, done }: { threadId: string; task: Task; artifact: AnswerArtifact; done: readonly string[] }) {
  return (
    <>
      <FoundPart threadId={threadId} task={task} artifact={artifact} done={done} />
      <LookPart threadId={threadId} artifact={artifact} />
    </>
  );
}

/** What stands behind an answer. */
export function answerParts(threadId: string, task: Task, { body, version }: AnswerArtifact, done: readonly string[] = doneLines(task)): readonly (FoldPart | null)[] {
  const met = body.doneWhen.filter((each) => each.met);
  const { whole } = askedOf(task);
  return [
    // A new version may rewrite the same file: keyed by it, the document reads again.
    body.document ? { title: "The whole report", body: <Document key={version} threadId={threadId} /> } : null,
    met.length > 0
      ? {
          title: "What you asked for",
          holds: `${count(met.length, "requirement")} met`,
          body: <Claims>{met.map((each) => <ClaimRow key={each.line} claim={lineOf(done, each.line)} proof={each.proof} />)}</Claims>,
        }
      : null,
    body.read.length > 0
      ? {
          title: "What Claude read",
          holds: count(body.read.length, "source"),
          body: <Claims>{body.read.map((each, index) => <ClaimRow key={index} state="known" claim={each} />)}</Claims>,
        }
      : null,
    whole ? wordForWord("Your ask, word for word", whole) : null,
  ];
}

const BUILD = "build";
const CLOSE = "close";
const REPLY = "reply";

const STAYS = "The answer stays readable under Done";
/** The most letters of a change that its press carries: a longer one is written over the two presses. */
const PRESS_MAX = 28;

function AnswerSheet({ threadId, task, artifact }: { threadId: string; task: Task; artifact: AnswerArtifact }) {
  const rpc = useRpc<typeof rpcContract>();
  const press = useAct();
  // An unsent reply stays on this device, by the version it replies to.
  const [note, setNote, forgetNote] = useDraft(`work.reply.${threadId}.${artifact.version}`);
  const typed = note.trim();
  const field = useWordsField(typed !== "");
  const { body, version } = artifact;
  const { question } = askedOf(task);
  const decide = (decision: "approve" | "send-back", words: string | null, showId?: string) =>
    rpc.call("answer_decide", { threadId, version, decision, note: words, ...(showId ? { showId } : {}) });
  const taken = press.pending || [BUILD, CLOSE, REPLY].some((key) => press.doneOn(key));
  const working = (key: string) => press.pendingOn(key) || press.doneOn(key);
  const build = () => press.run(() => rpc.call("answer_build", { threadId, version }), { key: BUILD, keep: true });
  const close = () => press.run(() => decide("approve", null), { key: CLOSE, keep: true });
  const reply = () => {
    if (typed !== "" && !taken) press.run(() => decide("send-back", typed).then(forgetNote), { key: REPLY, keep: true });
  };
  const quiet = useQuietLine("Answer to your question", userPhaseSince(task), undone("Nothing was changed"));
  const { change } = body;
  const short = change !== null && change.length <= PRESS_MAX;
  const said = (key: string, label: string) => (working(key) ? "Working…" : label);
  // A reply only ever goes back to Claude: while one is typed, no press can end the task without it.
  const bar =
    typed !== "" ? (
      <SheetBar lines={["Your words go to Claude, which answers again here."]} error={press.error}>
        <Button key={REPLY} kind="primary" pending={working(REPLY)} disabled={taken} onClick={reply}>
          Send it to Claude
        </Button>
      </SheetBar>
    ) : change === null ? (
      <SheetBar lines={[`${STAYS}.`]} error={press.error}>
        <Button key={CLOSE} kind="primary" pending={working(CLOSE)} disabled={taken} onClick={close}>
          End the task
        </Button>
      </SheetBar>
    ) : (
      <SheetBar both error={press.error}>
        <Button key={CLOSE} disabled={taken} onClick={close}>
          <PressOver label={said(CLOSE, "End the task")} follows={STAYS} />
        </Button>
        <Button key={BUILD} disabled={taken} onClick={build}>
          <PressOver label={said(BUILD, short ? change.replace(/\.$/, "") : "Build it")} follows="Claude plans it and starts" />
        </Button>
      </SheetBar>
    );
  return (
    <Sheet
      quiet={quiet}
      question={body.answer}
      why={`You asked: ${question}`}
      proof={
        <>
          <AnswerProof threadId={threadId} task={task} artifact={artifact} done={doneLines(task)} />
          {change !== null && !short ? (
            <SheetPart label="The change it leads to"><Words>{change}</Words></SheetPart>
          ) : null}
          <div className={cn("flex flex-col", space.gap[3])}>
            {field.open ? (
              <OwnWords
                field={field}
                value={note}
                onChange={setNote}
                onSend={reply}
                placeholder="What to change, or what to answer next"
                label="Ask something else about it"
                disabled={taken}
                beside={<ShowBack threadId={threadId} note={typed} clearNote={() => setNote("")} sendBack={(words, showId) => decide("send-back", words, showId)} disabled={taken} />}
              />
            ) : null}
            {typed ? null : <OwnWordsPress disabled={taken} onClick={field.toggle}>{field.open ? "Never mind" : "Ask something else about it"}</OwnWordsPress>}
          </div>
        </>
      }
      behind={answerParts(threadId, task, artifact)}
      bar={bar}
    />
  );
}

/** The answer that waits, one version at a time: a new one is mounted anew, so no press or reply carries to it. */
export const agree: AskSheet = ({ threadId, task }) =>
  task.answer?.status === "waiting" ? <AnswerSheet key={task.answer.version} threadId={threadId} task={task} artifact={task.answer} /> : null;
