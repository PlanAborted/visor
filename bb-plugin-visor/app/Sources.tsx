// What a task's session and its helper agents receive (task_sources), each file opening in bb's
// own preview, drawn from app/ui's sections and lines and grouped by how each source arrives.
import { experimental_FileLink as FileLink, useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import type { Source, Sources } from "../model";
import { useRead } from "./data";
import { Reading } from "./frame";
import { ink, Line, Lines, LINK, Section, space, type } from "./ui";

/** Each way a source reaches the session, in the order the session meets them. */
const HOW: { how: Source["how"]; label: string }[] = [
  { how: "start", label: "Loaded by Claude Code at start" },
  { how: "later", label: "Loaded by Claude Code when it reads a file there" },
  { how: "handed", label: "Handed whole by the visor plugin" },
  { how: "pointer", label: "Named by the visor plugin, read when its moment comes" },
  { how: "skill", label: "The run-task skill, a stage at a time" },
];

/** A file's last two parts: enough to tell CLAUDE.md files apart, the whole path on hover. */
const shortName = (path: string) => path.split("/").filter(Boolean).slice(-2).join("/");

function SourceLine({ hostId, source }: { hostId: string; source: Source }) {
  return (
    <Line>
      <FileLink target={{ kind: "host", hostId, path: source.path }} title={source.path} className={cn(LINK, "block truncate max-md:block")}>
        {shortName(source.path)}
      </FileLink>
      {source.when ? <span className={cn("block", type.label, ink[2])}>{source.when}</span> : null}
    </Line>
  );
}

export function TaskSources({ threadId }: { threadId: string }) {
  const rpc = useRpc<typeof rpcContract>();
  const read = useRead(() => rpc.call("task_sources", { threadId }), [rpc, threadId]);
  return <Reading read={read} what="What Claude was given">{(sources) => <SourceList sources={sources} />}</Reading>;
}

function SourceList({ sources }: { sources: Sources }) {
  return (
    <div className={cn("flex flex-col", space.gap[4])}>
      {HOW.map(({ how, label }) => {
        const rows = sources.session.filter((source) => source.how === how);
        return rows.length === 0 ? null : (
          <Section key={how} label={label}>
            <Lines>
              {rows.map((source) => (
                <SourceLine key={source.path} hostId={sources.hostId} source={source} />
              ))}
            </Lines>
          </Section>
        );
      })}
      {sources.agents.map((agent) => (
        <Section key={agent.name} label={`${agent.name}, ${agent.when}. It also loads what Claude Code loads at start.`}>
          <Lines>
            {agent.reads.map((source) => (
              <SourceLine key={source.path} hostId={sources.hostId} source={source} />
            ))}
          </Lines>
        </Section>
      ))}
    </div>
  );
}
