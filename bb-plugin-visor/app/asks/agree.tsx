// An answer task's answer on the sheet: the user's own question, the answer right under it, then what nobody could find
// out and what the answer rests on. Each press says what follows it: Build it makes this task a change task, Close the
// task ends it, and a reply sends the answer back to Claude.
import type { ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import { userPhaseSince } from "../../read/overview";
import type { AnswerArtifact, Task } from "../../model";
import { doneLines } from "../../read/interview";
import { askedOf } from "../../read/sheets";
import { Document, Shown } from "../AnswerParts";
import { Source, usePathRoots } from "../CitedPath";
import { useDraft } from "../draft";
import { ShowBack } from "../ShowAction";
import { Button, ClaimRow, Claims, Disclosure, Sheet, SheetBar, SheetPart, sheetInk, sheetType, space, useAct } from "../ui";
import { OwnWords, useQuietLine, WordForWord } from "./parts";
import type { AskSheet } from "./sheet";

/** A done-when line of the agreed intent by its number, or its number alone when the intent no longer holds it. */
const lineOf = (done: readonly string[], line: number) => done[line - 1] ?? `Line ${line}`;

/** What the answer lacks, right under it: the user's lines it does not meet, then what nobody could find out. Null when it lacks nothing. */
function missingPart(body: AnswerArtifact["body"], done: readonly string[]): ReactNode {
  const unmet = body.doneWhen.filter((each) => !each.met);
  if (unmet.length + body.unknowns.length === 0) return null;
  return (
    <div className={space.pt[3]}>
      <SheetPart label="What is missing">
        <Claims>
          {unmet.map((each) => <ClaimRow key={each.line} state="unmet" claim={lineOf(done, each.line)} proof={each.proof} />)}
          {body.unknowns.map((each, index) => <ClaimRow key={`unknown-${index}`} state="unchecked" claim={each} proof="Claude could not find it out." />)}
        </Claims>
      </SheetPart>
    </div>
  );
}

function AnswerProof({ threadId, task, artifact, done, whole }: { threadId: string; task: Task; artifact: AnswerArtifact; done: readonly string[]; whole: string | null }) {
  const roots = usePathRoots(threadId);
  const { body, version } = artifact;
  const met = body.doneWhen.filter((each) => each.met);
  return (
    <>
      {body.findings.length > 0 ? (
        <SheetPart label="What it rests on">
          <Claims>
            {body.findings.map((finding, index) => (
              <ClaimRow key={index} claim={finding.text} proof={<Source source={finding.source} tickets={task.tickets} roots={roots} dense />} />
            ))}
          </Claims>
        </SheetPart>
      ) : null}
      {body.mockups.length + body.media.length > 0 ? (
        <SheetPart label="How it looks">
          <Shown threadId={threadId} artifact={artifact} />
        </SheetPart>
      ) : null}
      {met.length > 0 ? (
        <SheetPart label="It is done when">
          <Claims>
            {met.map((each) => <ClaimRow key={each.line} claim={lineOf(done, each.line)} proof={each.proof} />)}
          </Claims>
        </SheetPart>
      ) : null}
      {body.document ? (
        <SheetPart label="In full">
          {/* A new version may rewrite the same file: keyed by it, the document reads again. */}
          <Document key={version} threadId={threadId} />
        </SheetPart>
      ) : null}
      <div className="flex flex-col">
        <Disclosure label={<span className={cn(sheetType.aside, sheetInk[2])}>What Claude read</span>}>
          <Claims>
            {body.read.map((each, index) => <ClaimRow key={index} claim={each} />)}
          </Claims>
        </Disclosure>
        {whole ? (
          <WordForWord label="Your ask, word for word">{whole}</WordForWord>
        ) : null}
      </div>
    </>
  );
}

const BUILD = "build";
const CLOSE = "close";
const REPLY = "reply";

const BUILDS = "Build it: Claude plans that change in this task.";
const CLOSES = "Close the task: it closes, unless files it changed are left. The answer stays here to read.";
const REPLIES = "Your reply goes to Claude, which answers again here.";

function AnswerSheet({ threadId, task, artifact }: { threadId: string; task: Task; artifact: AnswerArtifact }) {
  const rpc = useRpc<typeof rpcContract>();
  const press = useAct();
  // An unsent reply stays on this device, by the version it replies to.
  const [note, setNote, forgetNote] = useDraft(`work.reply.${threadId}.${artifact.version}`);
  const { body, version } = artifact;
  const { question, whole } = askedOf(task);
  const typed = note.trim();
  const decide = (decision: "approve" | "send-back", words: string | null, showId?: string) =>
    rpc.call("answer_decide", { threadId, version, decision, note: words, ...(showId ? { showId } : {}) });
  const taken = press.pending || [BUILD, CLOSE, REPLY].some((key) => press.doneOn(key));
  const working = (key: string) => press.pendingOn(key) || press.doneOn(key);
  const build = () => press.run(() => rpc.call("answer_build", { threadId, version }), { key: BUILD, keep: true });
  const close = () => press.run(() => decide("approve", null), { key: CLOSE, keep: true });
  const reply = () => {
    if (typed !== "" && !taken) press.run(() => decide("send-back", typed).then(forgetNote), { key: REPLY, keep: true });
  };
  const quiet = useQuietLine("The answer to your question", userPhaseSince(task));
  const done = doneLines(task);
  const closePress = (
    <Button key={CLOSE} kind={body.change ? "secondary" : "primary"} pending={working(CLOSE)} disabled={taken} onClick={close}>
      Close the task
    </Button>
  );
  return (
    <Sheet
      quiet={quiet}
      question={question}
      why={<span className={sheetInk[1]}>{body.answer}</span>}
      unchecked={missingPart(body, done)}
      proof={<AnswerProof threadId={threadId} task={task} artifact={artifact} done={done} whole={whole} />}
      choice={
        <div className={cn("flex flex-col", space.gap[3])}>
          {body.change ? (
            <SheetPart label="The change it leads to">
              <p className={cn("[overflow-wrap:anywhere]", sheetType.body, sheetInk[1])}>{body.change}</p>
            </SheetPart>
          ) : null}
          <Disclosure defaultOpen={typed !== ""} label={<span className={cn(sheetType.aside, sheetInk[2])}>Ask something else about it</span>}>
            <OwnWords
              value={note}
              onChange={setNote}
              onSend={reply}
              placeholder="What to change, or what to answer next"
              label="Your reply"
              disabled={taken}
              beside={<ShowBack threadId={threadId} note={typed} clearNote={() => setNote("")} sendBack={(words, showId) => decide("send-back", words, showId)} disabled={taken} />}
            />
          </Disclosure>
        </div>
      }
      bar={
        <SheetBar
          lines={[body.change ? <span key={BUILD}>{BUILDS}<br />{CLOSES}</span> : CLOSES, REPLIES]}
          shown={typed === "" ? 0 : 1}
          error={press.error}
          quiet={typed === "" && body.change ? closePress : null}
        >
          {/* A reply only ever goes back to Claude: while one is typed, no press can end the task without it. */}
          {typed !== "" ? (
            <Button key={REPLY} kind="primary" pending={working(REPLY)} disabled={taken} onClick={reply}>
              Send the reply
            </Button>
          ) : body.change ? (
            <Button key={BUILD} kind="primary" pending={working(BUILD)} disabled={taken} onClick={build}>
              Build it
            </Button>
          ) : (
            closePress
          )}
        </SheetBar>
      }
    />
  );
}

/** The answer that waits, one version at a time: a new one is mounted anew, so no press or reply carries to it. */
export const agree: AskSheet = ({ threadId, task }) =>
  task.answer?.status === "waiting" ? <AnswerSheet key={task.answer.version} threadId={threadId} task={task} artifact={task.answer} /> : null;
