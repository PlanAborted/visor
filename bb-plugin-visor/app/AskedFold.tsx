// What the task was started on, folded at the foot of its list: the user's words as they typed them (a "#" of theirs is
// no heading), and the ask the chief wrote for the session, drawn as a document (read/asked.ts). It is the list's, as a mechanic task has no Intent tab to hold it.
import { cn } from "@/lib/utils";
import type { Task } from "../model";
import { CHIEF_STARTED, CHIEFS_ASK, recordOf, WHAT_WAS_ASKED, YOUR_WORDS } from "../read/asked";
import { Disclosure, Section, space, Text, Written } from "./ui";

/** A text drawn as it was typed, its line breaks too. */
function Typed({ children }: { children: string }) {
  return <Text as="p" className="whitespace-pre-wrap [overflow-wrap:anywhere]">{children}</Text>;
}

export function AskedFold({ task }: { task: Task }) {
  const record = recordOf(task);
  if (!record) return null;
  return (
    <Disclosure label={WHAT_WAS_ASKED}>
      <div className={cn("flex flex-col", space.gap[4])}>
        {record.words ? (
          <Section label={YOUR_WORDS}>
            <Typed>{record.words}</Typed>
          </Section>
        ) : null}
        {record.ask ? (
          <Section label={record.words ? CHIEFS_ASK : CHIEF_STARTED}>
            <Written>{record.ask}</Written>
          </Section>
        ) : null}
      </div>
    </Disclosure>
  );
}
