// What works on a row at work, at the top of its view on the task page: Claude's last line, what its turn runs, the
// background work that still runs, and its lines before that (read/now.ts). For the check the plugin runs on a report,
// what it runs and the last line it printed. It shows only while the row is at work: a finished row's view is as it was.
import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { TurnState, type Checking, type Now, type Running, type SaidLine as Said } from "../model";
import { agoAt, lastedFor } from "../read/time";
import { Disclosure, ink, Line, Lines, RowMark, Section, space, type } from "./ui";

/** The lines before the last one that show without a press. */
const EARLIER_OPEN = 3;
/** A commit's short id, as git shortens it. */
const SHORT_COMMIT = 7;
/** Text split on backticks alternates words and code, words first. */
const EVERY_OTHER = 2;
const isCode = (index: number) => index % EVERY_OTHER === 1;

/** A line's words, with what it sets in backticks drawn as code. */
function Words({ text }: { text: string }) {
  return (
    <>
      {text.split("`").map((part, index) => (
        <Fragment key={index}>{isCode(index) ? <code className={type.code}>{part}</code> : part}</Fragment>
      ))}
    </>
  );
}

const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

function Age({ children }: { children: ReactNode }) {
  return <span className={cn("whitespace-nowrap", type.label, type.mono, ink[3])}>{children}</span>;
}

/** One thing that runs: its words, its command on a line of its own, and for how long. */
function Runs({ running, now, background }: { running: Running; now: number; background: boolean }) {
  const words = background ? (running.what === "helper" ? `A helper agent works: ${running.label}` : running.code ? "A command runs in the background" : `Runs in the background: ${running.label}`) : running.label;
  return (
    <Line mark={<RowMark state="working" live />} trailing={<Age>{lastedFor(now - running.since)}</Age>}>
      {words}
      {running.code ? <span className={cn("block truncate", type.code, ink[3])}>{running.code}</span> : null}
    </Line>
  );
}

function Earlier({ lines }: { lines: readonly Said[] }) {
  return (
    <Lines>
      {lines.map((line) => (
        <Line key={line.at} ink={2} trailing={<Age>{clock(line.at)}</Age>}>
          <Words text={line.text} />
        </Line>
      ))}
    </Lines>
  );
}

/** What Claude does now, on the thread of a row at work. */
export function ClaudeNow({ live, now }: { live: Now; now: number }) {
  const open = live.earlier.slice(0, EARLIER_OPEN);
  const folded = live.earlier.slice(EARLIER_OPEN);
  return (
    <div data-now="claude" className={cn("flex flex-col", space.gap[4])}>
      <Section label={live.turn === TurnState.running ? "What Claude does now" : live.jobs.length > 0 ? "Claude rests while its work runs" : "Claude rests"}>
        <div className={cn("flex flex-col", space.gap[2])}>
          {live.said ? (
            <p className={cn(type.body, ink[1], "[overflow-wrap:anywhere]")}>
              <Words text={live.said.text} /> <Age>{agoAt(live.said.at, now)} ago</Age>
            </p>
          ) : null}
          {live.doing || live.jobs.length > 0 ? (
            <Lines>
              {live.doing ? <Runs running={live.doing} now={now} background={false} /> : null}
              {live.jobs.map((job) => (
                <Runs key={`${job.since} ${job.label}`} running={job} now={now} background />
              ))}
            </Lines>
          ) : null}
        </div>
      </Section>
      {open.length > 0 ? (
        <Section label="Before that">
          <div className={cn("flex flex-col", space.gap[2])}>
            <Earlier lines={open} />
            {folded.length > 0 ? (
              <Disclosure label={<span className={ink[2]}>{folded.length} earlier {folded.length === 1 ? "line" : "lines"}</span>}>
                <Earlier lines={folded} />
              </Disclosure>
            ) : null}
          </div>
        </Section>
      ) : null}
    </div>
  );
}

/** What the plugin runs now on a report: its check, on which commit, for how long, and the last line it printed. */
export function CheckNow({ checking, line, now }: { checking: Checking; line: string | null; now: number }) {
  return (
    <div data-now="plugin" className={cn("flex flex-col", space.gap[4])}>
      <Section label="What the plugin runs now">
        <Lines>
          {checking.commits.map((each) => (
            <Line key={each.repo} mark={<RowMark state="working" live />} trailing={<Age>{lastedFor(now - checking.at)}</Age>}>
              The check of the report, in {each.repo}
              <span className={cn("block truncate", type.code, ink[3])}>
                {each.command} at {each.commit.slice(0, SHORT_COMMIT)}
              </span>
            </Line>
          ))}
        </Lines>
      </Section>
      {line ? (
        <Section label="Its last line">
          <p className={cn("truncate", type.code, ink[2])}>{line}</p>
        </Section>
      ) : null}
    </div>
  );
}
