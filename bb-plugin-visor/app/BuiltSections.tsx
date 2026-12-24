// How each section of a Built report draws, under its decision: the done-when lines with their proof, the pictures,
// the checks, the diagrams, how to try it, the diff and the reviews (BUILT_SECTIONS).
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { useContext, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { count, noCheckSaid, runsNoCheck, type BuiltArtifact, type Evidence, type Ran } from "../model";
import { checkKey, doneWhenKey, DRIFTS_KEY } from "../read/workflow";
import { useRead } from "./data";
import { RowSelector } from "./panel";
import { Reading } from "./frame";
import { subChecks } from "./fold";
import * as ui from "./ui";
import { ownChecks, type BuiltSection } from "./sections";
import { Diagrams } from "./Structure";
import { TaskDiff } from "./TaskDiff";

/** Past this many, the sub-checks that passed fold into one line. */
const PASSED_IN_VIEW = 6;

/**
 * The project's check as built: whether it passed, which sub-checks passed and which failed. Its command shows only on a failure, and what it
 * printed only behind a press: a pass has nothing to read.
 */
export function CheckRun({ check, repo, item }: { check: Ran; repo: string | null; item?: string }) {
  const none = runsNoCheck(check.command);
  const passed = check.exit === 0;
  const { checks: subs, cut } = subChecks(check.output);
  const failed = subs.filter((sub) => !sub.passed);
  const passedNames = subs.filter((sub) => sub.passed).map((sub) => sub.name);
  // A cut output names only the sub-checks near its end: the count says so rather than pass for all of them.
  const counted = cut ? `${passedNames.length} sub-checks passed in the end of its output` : `${passedNames.length} sub-checks passed`;
  const names = (list: readonly string[]) => <span className={cn(ui.type.label, ui.ink[2], "[overflow-wrap:anywhere]")}>{list.join(" · ")}</span>;
  return (
    <li data-item={item} className={cn("flex items-start", ui.space.gap[3])}>
      <span className="inline-flex h-[18px] w-4 shrink-0 items-center justify-center max-md:h-5">
        {none ? (
          <Icon name="Minus" aria-hidden="true" className={cn("size-3.5", ui.ink[3])} />
        ) : passed ? (
          <Icon name="CircleCheck" aria-hidden="true" className={cn("size-3.5", ui.tone.ok)} />
        ) : (
          <Icon name="CircleX" aria-hidden="true" className={cn("size-3.5", ui.tone.bad)} />
        )}
      </span>
      <div className={cn("flex min-w-0 flex-1 flex-col", ui.space.gap[1])}>
        <p className={cn(ui.type.body, ui.ink[1])}>
          {none ? noCheckSaid(check.command) : passed ? "Check passed" : "Check failed"}
          {check.commit ? <span className={cn(ui.type.mono, ui.ink[2])}> at {check.commit.slice(0, 7)}</span> : null}
          {repo ? <span className={cn(ui.space.ml[2], ui.type.label, ui.ink[3])}>{repo}</span> : null}
        </p>
        {passed || none ? null : <p className={cn("[overflow-wrap:anywhere]", ui.type.code, ui.ink[3])}>{check.command}</p>}
        {failed.map((sub) => (
          <p key={sub.name} className={cn(ui.type.body, ui.tone.bad, "[overflow-wrap:anywhere]")}>
            Failed: {sub.name}
          </p>
        ))}
        {passedNames.length === 0 ? null : passedNames.length <= PASSED_IN_VIEW ? (
          <p className={cn(ui.type.label, ui.ink[2])}>{cut ? "Passed, in the end of its output: " : "Passed: "}{names(passedNames)}</p>
        ) : (
          <ui.Disclosure label={<span className={cn(ui.type.label, ui.ink[2])}>{counted}</span>}>{names(passedNames)}</ui.Disclosure>
        )}
        {passed || none ? null : (
          <ui.Disclosure label={<span className={cn(ui.type.label, ui.ink[2])}>What it printed</span>}>
            <ui.Output>{check.output || "(no output)"}</ui.Output>
          </ui.Disclosure>
        )}
      </div>
    </li>
  );
}

/** What a run or a test printed: one line, which opens on the output. */
function Printed({ label, command, output, muted }: { label: string; command: string; output: string; muted: boolean }) {
  return (
    <ui.Disclosure
      label={
        <span className={cn("min-w-0 [overflow-wrap:anywhere]", ui.type.label, muted ? ui.ink[3] : ui.ink[2])}>
          {label}: <span className={ui.type.mono}>{command}</span>
        </span>
      }
    >
      <ui.Output>{output}</ui.Output>
    </ui.Disclosure>
  );
}

/** One piece of evidence under a done-when line. A picture it cites is named here and drawn once, open, under Seen working. */
function EvidenceLine({ evidence, media }: { evidence: Evidence; media: BuiltArtifact["body"]["media"] }) {
  switch (evidence.kind) {
    case "run":
      return <Printed label="Ran" command={evidence.command} output={evidence.output} muted={false} />;
    case "test":
      return <Printed label="Test" command={evidence.command} output={evidence.output} muted />;
    case "seen": {
      const caption = media.find((each) => each.file === evidence.file)?.caption ?? evidence.file;
      return <span className={cn(ui.type.label, ui.ink[2])}>Seen, under Seen working: {caption}</span>;
    }
    case "cannot":
      return <span className={cn(ui.type.label, ui.tone.warn)}>Not run on the laptop: {evidence.why}</span>;
  }
}

export type DoneAnswer = BuiltArtifact["body"]["doneWhen"][number];

/** Why a line's proof did not run on the laptop, from its evidence; null when all of it ran. */
export const notRunOf = (answer: DoneAnswer): string | null => answer.evidence.find((evidence) => evidence.kind === "cannot")?.why ?? null;

/** One line for every done-when line that did not run on the laptop: the reason once when they share it. */
function NotRun({ answers }: { answers: readonly DoneAnswer[] }) {
  const reasons = answers.map(notRunOf).filter((why): why is string => why !== null);
  if (reasons.length === 0) return null;
  const shared = reasons.every((why) => why === reasons[0]) ? reasons[0] : null;
  const counted = `${count(reasons.length, "line")} not run on the laptop`;
  return <p className={cn(ui.type.label, ui.tone.warn)}>{shared ? `${counted}: ${shared}` : `${counted}: each line says why on its press.`}</p>;
}

/** A done-when line's mark: met, met with proof that did not run on the laptop, or not met. */
export function DoneMark({ answer }: { answer: DoneAnswer }) {
  const [name, tone, label] = !answer.met
    ? (["CircleX", ui.tone.bad, "Not met"] as const)
    : notRunOf(answer)
      ? (["Clock", ui.tone.warn, "Not run on the laptop"] as const)
      : (["CircleCheck", ui.tone.ok, "Met"] as const);
  return <Icon name={name} aria-label={label} className={cn("size-3.5", tone)} />;
}

/** Each of the user's done-when lines on one line with its mark, its proof and evidence on a press, and what did not run summed under them. */
function DoneWhen({ built, done }: { built: BuiltArtifact["body"]; done: readonly string[] }) {
  // The line the list selected shows its proof: its fold mounts again, open.
  const selected = useContext(RowSelector)?.selected ?? null;
  return (
    <div className={cn("flex flex-col", ui.space.gap[2])}>
      <ol className={cn("flex flex-col", ui.space.gap[1])}>
        {[...built.doneWhen].sort((a, b) => Number(a.met) - Number(b.met)).map((answer) => (
          <li key={answer.line} data-item={doneWhenKey(answer.line)}>
            <ui.Disclosure
              key={selected === doneWhenKey(answer.line) ? "selected" : "shut"}
              defaultOpen={selected === doneWhenKey(answer.line)}
              label={
                <span className={cn("flex min-w-0 items-start", ui.space.gap[2])}>
                  <span className="inline-flex h-[18px] shrink-0 items-center max-md:h-5"><DoneMark answer={answer} /></span>
                  <span className="min-w-0">{done[answer.line - 1] ?? `Line ${answer.line}`}</span>
                </span>
              }
            >
              <span className={cn("flex min-w-0 flex-col", ui.space.gap[1], ui.space.pl[11])}>
                {answer.met ? <span className={cn(ui.type.label, ui.ink[2])}>{answer.proof}</span> : null}
                {answer.evidence.map((evidence, index) => (
                  <EvidenceLine key={index} evidence={evidence} media={built.media} />
                ))}
              </span>
            </ui.Disclosure>
            {/* Why a line is not met is what Accept weighs: it stays in view. */}
            {answer.met ? null : <p className={cn(ui.type.label, ui.tone.bad, ui.space.pl[11])}>{answer.proof}</p>}
          </li>
        ))}
      </ol>
      <NotRun answers={built.doneWhen} />
    </div>
  );
}

/**
 * The pictures and recordings the session took, each under the words that
 * say what it shows. They are files in the thread's storage folder, drawn by
 * bb's own renderer, so a press opens one at full size.
 */
export function Seen({ threadId, media }: { threadId: string; media: BuiltArtifact["body"]["media"] }) {
  const rpc = useRpc<typeof rpcContract>();
  const read = useRead(() => rpc.call("storage_root", { threadId }), [rpc, threadId]);
  return <Reading read={read} what="The pictures and recordings">{({ root }) => <Media threadId={threadId} media={media} root={root} />}</Reading>;
}

/** `bare`: beside a claim that already says what the picture shows, so its words are for a reader who cannot see it, and a pair stays side by side. */
export function Media({ threadId, media, root, bare = false }: { threadId: string; media: BuiltArtifact["body"]["media"]; root: string; bare?: boolean }) {
  const shown = (file: string, caption: string) => <ui.Picture key={file} threadId={threadId} root={root} file={file} caption={caption} />;
  const side = (label: string, file: string, caption: string) => (
    <div className={cn("flex min-w-0 flex-col", ui.space.gap[1])}>
      <span className={cn(ui.type.label, ui.ink[2])}>{label}</span>
      {shown(file, caption)}
    </div>
  );
  return (
    <div className={cn("flex flex-col", ui.space.gap[4])}>
      {media.map((item) => (
        <figure key={item.file} data-picture className={cn("flex flex-col", ui.space.gap[2])}>
          <figcaption className={bare ? "sr-only" : cn(ui.type.body, ui.ink[1])}>
            {item.caption}
            {item.new ? (
              <span className={ui.space.ml[2]}>
                <ui.Tag tone="other">New</ui.Tag>
              </span>
            ) : null}
          </figcaption>
          {/* Before and after side by side at a desk, so the eye moves across; one over the other on a phone. */}
          {item.before ? (
            <div className={cn("grid grid-cols-2", bare ? ui.space.gap[2] : cn("max-md:grid-cols-1", ui.space.gap[3]))}>
              {side("Before", item.before, `${item.caption}, before`)}
              {side("After", item.file, item.caption)}
            </div>
          ) : (
            shown(item.file, item.caption)
          )}
        </figure>
      ))}
    </div>
  );
}

/** Departures or internal choices, each with why. */
export function Choices({ items }: { items: readonly { text: string; why: string }[] }) {
  return (
    <ui.Lines>
      {items.map((item, index) => (
        <ui.Line key={index} mark={<Icon name="GitBranch" aria-hidden="true" className={cn("size-3.5", ui.ink[3])} />}>
          {item.text}
          <ui.Text role="label" ink={2} className="block">Why: {item.why}</ui.Text>
        </ui.Line>
      ))}
    </ui.Lines>
  );
}

/** Lines of what is left, each read and none decided. */
function Left({ items }: { items: readonly string[] }) {
  return (
    <ui.Lines>
      {items.map((item, index) => (
        <ui.Line key={index} mark={<Icon name="Minus" aria-hidden="true" className={cn("size-3.5", ui.ink[3])} />}>
          <span className={ui.ink[2]}>{item}</span>
        </ui.Line>
      ))}
    </ui.Lines>
  );
}

/** The keys of the task list's rows whose items each section of the report draws. */
export const builtItems = (artifact: BuiltArtifact): Partial<Record<BuiltSection, readonly string[]>> => ({
  doneWhen: artifact.body.doneWhen.map((answer) => doneWhenKey(answer.line)),
  drifts: [DRIFTS_KEY],
  checks: artifact.ran.map((_, index) => checkKey(index)),
});

/** Each section of the report, drawn for the Evaluate tab. */
export function builtSections(threadId: string, artifact: BuiltArtifact, done: readonly string[]): Record<BuiltSection, () => ReactNode> {
  const built = artifact.body;
  return {
    doneWhen: () => <DoneWhen built={built} done={done} />,
    diagrams: () => <Diagrams body={built} />,
    seen: () => <Seen threadId={threadId} media={built.media} />,
    tryIt: () => (
      <ol className={cn("flex flex-col", ui.space.gap[1])}>
        {built.tryIt.map((action, index) => (
          <li key={index} className={cn("flex items-start", ui.space.gap[3])}>
            <span className={cn("inline-flex h-[18px] w-4 shrink-0 items-center justify-end max-md:h-5", ui.type.label, ui.type.mono, ui.ink[3])}>
              {index + 1}
            </span>
            <span className={cn("min-w-0 flex-1", ui.type.body, ui.ink[1])}>{action}</span>
          </li>
        ))}
      </ol>
    ),
    // The plugin's run of each project's check, then what the session ran beyond it: one checklist.
    checks: () => (
      <ul className={cn("flex flex-col", ui.space.gap[2])}>
        {artifact.ran.map((check, index) => (
          <CheckRun key={index} check={check} repo={artifact.ran.length > 1 ? check.repo : null} item={checkKey(index)} />
        ))}
        {ownChecks(built).map((check, index) => (
          <ui.Line key={`also-${index}`} mark={<Icon name={check.passed ? "CircleCheck" : "CircleX"} aria-hidden="true" className={cn("size-3.5", check.passed ? ui.tone.ok : ui.tone.bad)} />}>
            <span className={cn(ui.type.code, ui.ink[2])}>{check.command}: </span>
            {check.saw}
          </ui.Line>
        ))}
      </ul>
    ),
    diff: () => <TaskDiff threadId={threadId} />,
    reviewed: () => (
      <ui.Lines>
        {built.reviewedBy.map((review, index) => (
          <ui.Line key={index} mark={<Icon name="Check" aria-hidden="true" className={cn("size-3.5", ui.ink[3])} />}>
            <span className={cn(ui.type.code, ui.ink[2])}>{review.agent}{review.finished ? ", on the finished code" : ""}: </span>
            {review.verdict}
          </ui.Line>
        ))}
      </ui.Lines>
    ),
    after: () => (
      <ui.Lines>
        {artifact.after.map((title, index) => (
          <ui.Line key={index} mark={<Icon name="Clock" aria-hidden="true" className={cn("size-3.5", ui.ink[3])} />}>
            {title}
          </ui.Line>
        ))}
      </ui.Lines>
    ),
    approach: () => (
      <ui.Lines>
        {built.approach.map((text, index) => (
          <ui.Line key={index} mark={<Icon name="ChevronRight" aria-hidden="true" className={cn("size-3.5", ui.ink[3])} />}>
            {text}
          </ui.Line>
        ))}
      </ui.Lines>
    ),
    drifts: () => <div data-item={DRIFTS_KEY}><Choices items={built.drifts} /></div>,
    internals: () => <Choices items={built.internals} />,
    notDone: () => <Left items={built.notDone} />,
    unverified: () => <Left items={built.unverified} />,
    followUps: () => <Left items={built.followUps} />,
  };
}
