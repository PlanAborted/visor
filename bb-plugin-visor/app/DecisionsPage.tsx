// The Decisions page: every answer the user gave in a pane, across tasks,
// newest first. One line says what was asked; the next says what was chosen,
// by whom, and on which task.
import { useEffect, useMemo, useState } from "react";
import { useBbNavigate } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { DecisionRecord, RecordKind, Ticket } from "../model";
import { useAllTasks, useRecords } from "./data";
import { KeyedTitle } from "./KeyedTitle";
import { ReadFailed } from "./frame";
import { Box, EmptyState, Field, ink, line, radius, Section, space, surface, Text, TextLink, Toggle, tone, type } from "./ui";

const GROUPS: { id: string; label: string; kinds: RecordKind[] }[] = [
  { id: "all", label: "All", kinds: [] },
  { id: "questions", label: "Questions", kinds: ["question", "intent", "plan-choice"] },
  { id: "plans", label: "Plans", kinds: ["plan"] },
  { id: "built", label: "Evaluate", kinds: ["built", "drift"] },
  { id: "answers", label: "Answers", kinds: ["answer"] },
  { id: "pulls", label: "Pull requests", kinds: ["pulls"] },
  { id: "replies", label: "Replies", kinds: ["replies", "reply"] },
  { id: "messages", label: "Messages", kinds: ["outgoing"] },
];

export const KIND_WORD: Record<RecordKind, string> = {
  question: "Question",
  intent: "Intent",
  "plan-choice": "Plan choice",
  plan: "Plan",
  built: "Evaluate",
  answer: "Answer",
  drift: "Departure",
  pulls: "Land",
  replies: "Replies",
  reply: "Reply",
  outgoing: "Message",
};

const dayOf = (at: number) =>
  new Date(at).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });

/** How often the chief's guess was the user's answer, per kind: the evidence for letting it decide. */
export function matchRates(records: readonly DecisionRecord[]) {
  const rates = new Map<RecordKind, { guessed: number; matched: number }>();
  for (const record of records) {
    if (record.by !== "user" || record.guess === null) continue;
    const rate = rates.get(record.kind) ?? { guessed: 0, matched: 0 };
    rate.guessed += 1;
    if (record.guess.trim().toLowerCase() === record.choice.trim().toLowerCase()) rate.matched += 1;
    rates.set(record.kind, rate);
  }
  return [...rates.entries()].map(([kind, rate]) => ({ kind, ...rate }));
}

export function RecordRow({ record, tickets }: { record: DecisionRecord; tickets: readonly Ticket[] }) {
  const navigate = useBbNavigate();
  return (
    <li className={cn("flex flex-col last:border-b-0", space.py[3], space.gap[1], line.bottom)}>
      <div className={cn("flex items-start", space.gap[2])}>
        <p className={cn("min-w-0 flex-1 [overflow-wrap:anywhere]", type.ask, ink[1], record.overruled && "line-through opacity-60")}>
          {record.question}
        </p>
        <Text role="label" ink={3} className="shrink-0">
          {KIND_WORD[record.kind]}
        </Text>
      </div>
      <div className={cn("flex flex-wrap items-center", space.gapX[2], space.gapY[1], type.body)}>
        <span className={cn("font-medium [overflow-wrap:anywhere]", space.px[2], radius.box, surface.raised, line.all, ink[1])}>{record.choice}</span>
        {record.recommended === false ? (
          <span className={tone.warn}>not the recommended option</span>
        ) : record.recommended === true && record.options.length > 0 ? (
          <span className={ink[2]}>the recommended option</span>
        ) : null}
        <span className={record.by === "chief" ? tone.you : ink[2]}>
          {record.by === "chief" ? (record.overruled ? "Chief, taken back by you" : "Chief, in your place") : "You"}
        </span>
        {record.threadId ? (
          <span className="[overflow-wrap:anywhere]">
            <KeyedTitle
              title={record.task}
              keys={record.keys}
              tickets={tickets}
              rest={(text) => <TextLink onClick={() => navigate.toThread(record.threadId ?? "")}>{text || "Open the task"}</TextLink>}
            />
          </span>
        ) : record.task ? (
          <span className={ink[2]}>{record.task}</span>
        ) : null}
      </div>
      {record.options.length > 0 ? <Fact ink={3}>Offered: {record.options.join(" · ")}</Fact> : null}
      {record.note ? <Fact ink={2}>Your note: {record.note}</Fact> : null}
      {record.reason ? <Fact ink={2}>Why: {record.reason}</Fact> : null}
      {record.guess !== null && record.by === "user" ? (
        <Fact ink={3}>
          The chief would have chosen: {record.guess}
          {record.guess === record.choice ? " (same)" : " (different)"}
        </Fact>
      ) : null}
      {record.source ? <Fact ink={4}>From {record.source}</Fact> : null}
    </li>
  );
}

/** One fact under a record: wrapped whole, never cut, as a path or a long note must read in full. */
function Fact({ ink: level, children }: { ink: 2 | 3 | 4; children: React.ReactNode }) {
  return (
    <Text as="p" role="label" ink={level} className="[overflow-wrap:anywhere]">
      {children}
    </Text>
  );
}

export function DecisionsPage() {
  const { records, failed, retry } = useRecords();
  const { tasks, readClosed } = useAllTasks();
  // A record's task may be closed: its tickets, which give its keys their links, come from a read of its own.
  const recordThreads = [...new Set((records ?? []).flatMap((record) => record.threadId ?? []))].join(" ");
  useEffect(() => {
    for (const threadId of recordThreads.split(" ").filter(Boolean)) readClosed(threadId);
  }, [recordThreads, readClosed]);
  const [group, setGroup] = useState("all");
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const kinds = GROUPS.find((each) => each.id === group)?.kinds ?? [];
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return (records ?? []).filter((record) => {
      if (kinds.length > 0 && !kinds.includes(record.kind)) return false;
      const text = [record.question, record.choice, record.note ?? "", record.task, record.options.join(" ")]
        .join(" ")
        .toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [records, group, query]);
  const days = useMemo(() => {
    const byDay = new Map<string, DecisionRecord[]>();
    for (const record of shown) {
      const day = dayOf(record.at);
      byDay.set(day, [...(byDay.get(day) ?? []), record]);
    }
    return [...byDay.entries()];
  }, [shown]);
  const rates = useMemo(() => matchRates(records ?? []), [records]);
  if (records === null) {
    return failed ? (
      <ReadFailed what="The decisions" why={failed} onRetry={retry} className={space.m[6]} />
    ) : (
      <EmptyState className={space.m[6]}>Reading the decisions…</EmptyState>
    );
  }
  const yours = records.filter((record) => record.by === "user").length;
  const chiefs = records.length - yours;
  return (
    <div className={cn("mx-auto flex h-full w-full max-w-3xl flex-col overflow-y-auto", space.page, space.gap[4])}>
      <header className={cn("flex flex-col", space.gap[1])}>
        <h1 className={cn(type.goal, ink[1])}>Decisions</h1>
        <Text as="p" ink={2}>
          {yours} taken by you{chiefs > 0 ? `, ${chiefs} by the chief in your place` : ""}. Sessions and the chief search
          this before they ask you again.
        </Text>
      </header>
      {failed ? <ReadFailed what="The latest decisions" why={failed} onRetry={retry} /> : null}
      {rates.length > 0 ? (
        <Box title="How often the chief guessed your answer" padded>
          <ul className={cn("flex flex-wrap", space.gapX[5], space.gapY[1])}>
            {rates.map((rate) => (
              <li key={rate.kind} className={cn(type.body, ink[1])}>
                {KIND_WORD[rate.kind]}{" "}
                <span className={cn(type.mono, ink[2])}>
                  {rate.matched} of {rate.guessed}
                </span>
              </li>
            ))}
          </ul>
        </Box>
      ) : null}
      <div className={cn("flex flex-col", space.gap[2])}>
        <Field
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search what you decided"
          aria-label="Search the decisions"
        />
        <div role="radiogroup" aria-label="Kind" className={cn("flex flex-wrap", space.gap[1])}>
          {GROUPS.map((each) => (
            <Toggle key={each.id} chosen={group === each.id} onClick={() => setGroup(each.id)}>
              {each.label}
            </Toggle>
          ))}
        </div>
      </div>
      {days.length === 0 ? (
        <EmptyState className={space.py[6]}>
          {records.length === 0 ? "No decision yet. Each answer you give in a pane lands here." : "Nothing matches."}
        </EmptyState>
      ) : (
        days.map(([day, list]) => (
          <Section key={day} label={day} trailing={list.length}>
            <ul className="flex flex-col">
              {list.map((record) => (
                <RecordRow key={record.id} record={record} tickets={record.threadId ? (tasks?.[record.threadId]?.tickets ?? []) : []} />
              ))}
            </ul>
          </Section>
        ))
      )}
    </div>
  );
}
