// The Evaluate view on the task page answers five questions and nothing else: did it do what the user asked (the
// outcome and the decision), how it was done (the approach, the reviews, the diff on a press), how they know (one
// claim per met done-when line with its one strongest proof, the raw detail a press away), what was not verified
// (each line not met, and each that could not run on the laptop), and what Claude and the chief decided on their own
// (with Take it back). The whole report but its pictures and its approach folds under it.
import type { ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { itemKey, recordKindSchema, type BuiltArtifact, type Step } from "../model";
import { claimOf, type Claim } from "../read/proof";
import { Icon } from "@/components/ui/icon";
import { useRead } from "./data";
import { Reading } from "./frame";
import * as ui from "./ui";
import { ChiefLines } from "./ChiefLine";
import { builtSections, DoneMark, Media, type DoneAnswer } from "./BuiltSections";
import { TaskDiff } from "./TaskDiff";
import { doneWhenKey } from "../read/workflow";

type Body = BuiltArtifact["body"];
type Medium = Body["media"][number];

/** A recording, by its file's extension: the label names it so. */
const RECORDING = /\.(gif|mp4|mov|webm)$/i;

/** What kind of evidence the strongest proof is, as its label says. */
const kindOf = (claim: Claim): string | null =>
  claim.strongest?.kind === "picture" ? (RECORDING.test(claim.strongest.medium.file) ? "Recording" : "Screenshot") : claim.strongest?.kind === "printed" ? "Run on the laptop" : null;

/** A command the session ran and what it printed. */
export function Printed({ command, output }: { command: string; output: string }) {
  return (
    <ui.Output>
      <span className={ui.ink[3]}>$ {command}{"\n"}</span>
      {output}
    </ui.Output>
  );
}

/** What backs a claim beyond its strongest proof: an old record's log sentence, the run behind a picture, the tests. */
function RawDetail({ claim, answer }: { claim: Claim; answer: DoneAnswer }) {
  const runs = answer.evidence.filter((each) => (each.kind === "run" && claim.strongest?.kind !== "printed") || each.kind === "test");
  if (!claim.raw && runs.length === 0) return null;
  return (
    <ui.Disclosure label={<span className={ui.ink[2]}>Raw detail</span>}>
      <div className={cn("flex flex-col", ui.space.gap[2])}>
        {claim.raw ? <p className={cn(ui.type.label, ui.ink[2], "[overflow-wrap:anywhere]")}>{claim.raw}</p> : null}
        {runs.map((each, index) => (each.kind === "run" || each.kind === "test" ? <Printed key={index} command={each.command} output={each.output} /> : null))}
      </div>
    </ui.Disclosure>
  );
}

/** pictures: the ones this line cites that no line above it drew, so each picture shows once on the page. */
function ClaimItem({ answer, line, media, pictures, root, threadId }: { answer: DoneAnswer; line: string; media: Body["media"]; pictures: Medium[]; root: string | null; threadId: string }) {
  const claim = claimOf(answer, media);
  const kind = kindOf(claim);
  return (
    <li data-item={doneWhenKey(answer.line)} className={cn("flex flex-col", ui.space.gap[2])}>
      <p className={cn("flex items-start", ui.space.gap[2], ui.type.body, ui.ink[1], "font-medium")}>
        <span className="inline-flex h-[18px] shrink-0 items-center max-md:h-5"><DoneMark answer={answer} /></span>
        <span className="min-w-0">{line}</span>
      </p>
      <div className={cn("flex min-w-0 flex-col", ui.space.gap[2], ui.space.pl[6])}>
        {claim.shown ? <p className={cn(ui.type.body, ui.ink[1])}>{claim.shown}</p> : <p className={cn(ui.type.label, ui.ink[3])}>No plain line recorded.</p>}
        {kind ? <ui.Text as="p" role="label" ink={2}>{kind}</ui.Text> : null}
        {claim.strongest?.kind === "picture" && root && pictures.length > 0 ? <Media threadId={threadId} media={pictures} root={root} /> : null}
        {claim.strongest?.kind === "picture" && pictures.length === 0 ? <p data-picture-elsewhere className={cn(ui.type.label, ui.ink[3])}>Its picture shows under a line above.</p> : null}
        {claim.strongest?.kind === "printed" ? <Printed command={claim.strongest.command} output={claim.strongest.output} /> : null}
        {!claim.strongest && claim.cannot.length === 0 ? <p className={cn(ui.type.label, ui.tone.warn)}>{claim.tests.length > 0 ? "Only a test: no run or picture attached." : "No proof attached."}</p> : null}
        <RawDetail claim={claim} answer={answer} />
      </div>
    </li>
  );
}

/** The pictures no done-when line cites: still evidence, shown once after the lines. */
const uncited = (body: Body): Medium[] => {
  const cited = new Set(body.doneWhen.flatMap((answer) => answer.evidence.flatMap((each) => (each.kind === "seen" ? [each.file] : []))));
  return body.media.filter((item) => !cited.has(item.file));
};

function ClaimList({ threadId, body, done }: { threadId: string; body: Body; done: readonly string[] }) {
  const rpc = useRpc<typeof rpcContract>();
  const pictures = body.media.length > 0;
  const read = useRead(() => (pictures ? rpc.call("storage_root", { threadId }) : Promise.resolve({ root: "" })), [rpc, threadId, pictures]);
  // Each picture draws once, under the first met line that cites it.
  const drawn = new Set<string>();
  const answers = body.doneWhen.filter((answer) => answer.met).map((answer) => {
    const fresh = answer.evidence.flatMap((each) => (each.kind === "seen" ? body.media.filter((item) => item.file === each.file && !drawn.has(item.file)) : []));
    for (const item of fresh) drawn.add(item.file);
    return { answer, fresh };
  });
  const lines = (root: string | null) => (
    <div className={cn("flex flex-col", ui.space.gap[4])}>
      <ol className={cn("flex flex-col", ui.space.gap[6])}>
        {answers.map(({ answer, fresh }) => (
          <ClaimItem key={answer.line} answer={answer} line={done[answer.line - 1] ?? `Line ${answer.line}`} media={body.media} pictures={fresh} root={root} threadId={threadId} />
        ))}
      </ol>
      {root && uncited(body).length > 0 ? <Media threadId={threadId} media={uncited(body)} root={root} /> : null}
    </div>
  );
  return pictures ? <Reading read={read} what="The pictures">{({ root }) => lines(root)}</Reading> : lines(null);
}

/** What was not verified: each line not met, with why, each that could not run on the laptop, and what the session did not see work. */
function NotVerified({ body, done }: { body: Body; done: readonly string[] }) {
  const lines = body.doneWhen.flatMap((answer): { line: string; why: string | null; item: string | null }[] => {
    const line = done[answer.line - 1] ?? `Line ${answer.line}`;
    const claim = claimOf(answer, body.media);
    // A line not met has its item here: the task list's row for it opens it.
    if (!answer.met) return [{ line, why: claim.shown ?? claim.raw ?? "", item: doneWhenKey(answer.line) }];
    return claim.cannot.map((why) => ({ line, why, item: null }));
  });
  const items = [...lines, ...body.unverified.map((line) => ({ line, why: null, item: null }))];
  if (items.length === 0) return null;
  return (
    <ui.Section label="Not verified">
      <ui.Lines>
        {items.map((item, index) => (
          <ui.Line key={index} mark={<Icon name="AlertTriangle" aria-hidden="true" className={cn("size-3.5", ui.tone.warn)} />}>
            <div data-item={item.item ?? undefined}>
              {item.line}
              {item.why === null ? null : <ui.Text role="label" ink={2} className="block">{item.why}</ui.Text>}
            </div>
          </ui.Line>
        ))}
      </ui.Lines>
    </ui.Section>
  );
}

/** What was decided in the user's place: where the work left the plan, with why, and every decision the chief took on this task. */
function DecidedOnItsOwn({ threadId, version, body, draw }: { threadId: string; version: number; body: Body; draw: ReturnType<typeof builtSections> }) {
  return (
    <ui.Section label="Decided on its own">
      <div className={cn("flex flex-col", ui.space.gap[2])}>
        {body.drifts.length > 0 ? draw.drifts() : null}
        <ChiefLines threadId={threadId} kinds={recordKindSchema.options} item={itemKey("built", version)} fallback={body.drifts.length === 0 ? <p className={cn(ui.type.body, ui.ink[2])}>No departure from the plan, and no decision of the chief.</p> : null} />
      </div>
    </ui.Section>
  );
}

/** What is left: the real-system changes not made, the steps after the landing that are not done yet, and the work for later. */
export function leftOf(artifact: BuiltArtifact, steps: readonly Step[]): string[] {
  const pending = artifact.after.filter((title) => !steps.some((step) => step.title === title && step.state === "done"));
  return [...artifact.body.notDone, ...pending.map((title) => `After it lands: ${title}`), ...artifact.body.followUps.map((line) => `Later: ${line}`)];
}

/** How the work did it: the approach in a few lines, what the reviewers said, and the diff on a press. */
function HowItDid({ threadId, body, draw }: { threadId: string; body: Body; draw: ReturnType<typeof builtSections> }) {
  return (
    <ui.Section label="How it did it">
      <div className={cn("flex flex-col", ui.space.gap[3])}>
        {body.approach.length > 0 ? draw.approach() : null}
        {body.reviewedBy.length > 0 ? draw.reviewed() : null}
        <ui.Disclosure label={<span className={ui.ink[1]}>Show diff</span>}>
          <TaskDiff threadId={threadId} />
        </ui.Disclosure>
      </div>
    </ui.Section>
  );
}

export function BuiltPage({ threadId, artifact, done, decision, full }: { threadId: string; artifact: BuiltArtifact; done: readonly string[]; decision: ReactNode; full: ReactNode }) {
  const body = artifact.body;
  const draw = builtSections(threadId, artifact, done);
  const left = body.notDone.length > 0 || artifact.after.length > 0;
  return (
    <div className={cn("flex flex-col", ui.space.gap[8])}>
      <section className={cn("flex flex-col", ui.space.gap[3])}>
        <p className={cn(ui.type.lead, ui.ink[1])}>{body.outcome}</p>
        {decision}
      </section>
      <HowItDid threadId={threadId} body={body} draw={draw} />
      {body.doneWhen.some((answer) => answer.met) ? (
        <ui.Section label="How you know">
          <ClaimList threadId={threadId} body={body} done={done} />
        </ui.Section>
      ) : null}
      <NotVerified body={body} done={done} />
      {left ? (
        <ui.Section label="Not done">
          <div className={cn("flex flex-col", ui.space.gap[2])}>
            {body.notDone.length > 0 ? draw.notDone() : null}
            {artifact.after.length > 0 ? draw.after() : null}
          </div>
        </ui.Section>
      ) : null}
      {body.followUps.length > 0 ? <ui.Section label="For later">{draw.followUps()}</ui.Section> : null}
      <DecidedOnItsOwn threadId={threadId} version={artifact.version} body={body} draw={draw} />
      <ui.Disclosure label={<span className={ui.ink[2]}>The full report</span>}>{full}</ui.Disclosure>
    </div>
  );
}
