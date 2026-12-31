// What a report holds beside its requirements, each drawn on a sheet or in a fold of one: the project's check, the
// reviews, how to try it, the choices with their reasons, the pictures and what a command printed.
import type { ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { CheckingState, noCheckSaid, runsNoCheck, shortCommit, type BuiltArtifact, type Checking, type Ran } from "../model";
import { checkKey } from "../read/workflow";
import { useRead } from "./data";
import { subChecks } from "./fold";
import { ago, ReadFailed } from "./frame";
import { ownChecks } from "./sections";
import { TaskPicture } from "./TaskPicture";
import * as ui from "./ui";

/** Past this many, the sub-checks that passed are counted and not named. */
const PASSED_IN_VIEW = 6;

export function Printed({ command, output }: { command: string; output: string }) {
  return <ui.SheetCode>{`$ ${command}\n${output}`}</ui.SheetCode>;
}

/** The project's check: whether it passed, and which sub-checks did. Its command and what it printed show only on a failure: a pass has nothing to read. */
function CheckRun({ check, repo, item }: { check: Ran; repo: string | null; item?: string }) {
  const none = runsNoCheck(check.command);
  const passed = check.exit === 0;
  const { checks: subs, cut } = subChecks(check.output);
  const names = subs.filter((sub) => sub.passed).map((sub) => sub.name);
  // A cut output names only the sub-checks near its end: the line says so rather than pass for all of them.
  const inPart = cut ? " in the end of its output" : "";
  const said = [
    names.length === 0 ? null : names.length > PASSED_IN_VIEW ? `${names.length} sub-checks passed${inPart}.` : `Passed${inPart}: ${names.join(", ")}.`,
    ...subs.filter((sub) => !sub.passed).map((sub) => `Failed: ${sub.name}.`),
  ].filter((each) => each !== null);
  return (
    <ui.ClaimRow
      item={item}
      state={none ? "unchecked" : passed ? "seen" : "unmet"}
      claim={`${none ? noCheckSaid(check.command) : passed ? "The project's check passed" : "The project's check failed"}${repo ? `, in ${repo}` : ""}${check.commit ? `, at ${shortCommit(check.commit)}` : ""}`}
      proof={
        said.length > 0 || !(passed || none) ? (
          <div className={cn("flex flex-col", ui.space.gap[2])}>
            {said.map((line) => <p key={line}>{line}</p>)}
            {passed || none ? null : <Printed command={check.command} output={check.output || "(no output)"} />}
          </div>
        ) : null
      }
    />
  );
}

export function CheckRuns({ ran, listed = false, children }: { ran: readonly Ran[]; /** The rows are the items of the task list's rows for them, one for each check that ran. */ listed?: boolean; children?: ReactNode }) {
  return (
    <ui.Claims>
      {ran.map((check, index) => listed && runsNoCheck(check.command) ? null : <CheckRun key={index} check={check} repo={ran.length > 1 ? check.repo : null} item={listed ? checkKey(index) : undefined} />)}
      {children}
    </ui.Claims>
  );
}

/** The plugin's run of each project's check, then what the session ran beyond it: one list. */
export function Checks({ artifact }: { artifact: BuiltArtifact }) {
  return (
    <CheckRuns ran={artifact.ran} listed>
      {ownChecks(artifact.body).map((check, index) => <ui.ClaimRow key={`also-${index}`} state={check.passed ? "seen" : "unmet"} claim={<>{check.command}</>} proof={<>{check.saw}</>} />)}
    </CheckRuns>
  );
}

/**
 * The last report's check: while it runs, what runs on which commit and since when; once it ended, each repo's run. A
 * report refused before any check ran shows why.
 */
export function LastCheck({ checking }: { checking: Checking }) {
  if (checking.ran.length > 0) return <CheckRuns ran={checking.ran} />;
  if (checking.state !== CheckingState.running) return <ui.SheetCode>{checking.outcome}</ui.SheetCode>;
  return (
    <ui.Claims>
      {checking.commits.map((each) => (
        <ui.ClaimRow
          key={each.repo}
          mark={<ui.Mark name="work" />}
          claim={runsNoCheck(each.command) ? noCheckSaid(each.command) : `The check runs${checking.commits.length > 1 ? `, in ${each.repo}` : ""}`}
          proof={`Started ${ago(checking.at)} ago${each.commit ? `, at ${shortCommit(each.commit)}` : ""}.`}
        />
      ))}
    </ui.Claims>
  );
}

/** The review each of visor's own agents makes, by the agent's name; any other agent stands under its own. */
const REVIEWS: Readonly<Record<string, string>> = {
  "correctness-critic": "The review of the code",
  "verification-skeptic": "The review against what you asked",
  "security-reviewer": "The security review",
};

export function Reviewed({ body }: { body: BuiltArtifact["body"] }) {
  return <ui.Claims>{body.reviewedBy.map((review, index) => <ui.ClaimRow key={index} state="known" claim={`${REVIEWS[review.agent] ?? review.agent}${review.finished ? ", on the finished code" : ""}`} proof={review.verdict} />)}</ui.Claims>;
}

export function TryIt({ actions }: { actions: readonly string[] }) {
  return <ui.Claims>{actions.map((action, index) => <ui.ClaimRow key={index} mark={<ui.RowNumber>{index + 1}</ui.RowNumber>} claim={action} />)}</ui.Claims>;
}

export function Choices({ items }: { items: readonly { text: string; why: string }[] }) {
  return <ui.Claims>{items.map((item, index) => <ui.ClaimRow key={index} state="said" claim={item.text} proof={item.why} />)}</ui.Claims>;
}

/**
 * The pictures and recordings the session took, each under the words that say what it shows. They are files in the
 * thread's storage folder, drawn by bb's own renderer, so a press opens one at full size.
 */
export function Seen({ threadId, media }: { threadId: string; media: BuiltArtifact["body"]["media"] }) {
  const rpc = useRpc<typeof rpcContract>();
  const read = useRead(() => rpc.call("storage_root", { threadId }), [rpc, threadId]);
  if (read.at === "failed") return <ReadFailed what="The pictures and recordings" why={read.why} onRetry={read.retry} />;
  return <Media threadId={threadId} media={media} root={read.at === "ready" ? read.data.root : null} />;
}

/** `root` is null while it is read: each picture then has its room alone. `bare`: beside a claim that already says what the picture shows, so its words are for a reader who cannot see it, and a pair stays side by side. */
export function Media({ threadId, media, root, bare = false, captioned = !bare }: { threadId: string; media: BuiltArtifact["body"]["media"]; root: string | null; bare?: boolean; captioned?: boolean }) {
  const shown = (file: string, caption: string) => <TaskPicture key={file} threadId={threadId} root={root} file={file} caption={caption} />;
  const quiet = cn(ui.sheetType.aside, ui.sheetInk[2]);
  const side = (label: string, file: string, caption: string) => (
    <div className={cn("flex min-w-0 flex-col", ui.space.gap[1])}>
      <span className={quiet}>{label}</span>
      {shown(file, caption)}
    </div>
  );
  return (
    <div className={cn("flex flex-col", ui.space.gap[4])}>
      {media.map((item) => (
        <figure key={item.file} data-picture className={cn("flex flex-col", ui.space.gap[2])}>
          <figcaption className={captioned ? quiet : "sr-only"}>{item.caption}{item.new ? " (new)" : null}</figcaption>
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
