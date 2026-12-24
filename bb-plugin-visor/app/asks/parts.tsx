// What more than one kind of ask draws on its sheet: the field for the user's own words, the facts a question rests on,
// and the question as Claude wrote it.
import { useId, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { Rest } from "../../read/grounding";
import { useMinute } from "../data";
import { ago } from "../frame";
import { SourceProof } from "../Grounding";
import { ClaimRow, Claims, Disclosure, NoteField, SheetPart, sheetInk, sheetType, space, tone } from "../ui";

/**
 * The quiet line a sheet opens with: the kind of ask, since when, then what the kind adds. `since` is when a question was
 * asked, or for an artifact when its task began to wait on the user, which an earlier ask can have started. A null part
 * draws nothing. The time is counted again each minute.
 */
export function useQuietLine(kind: string, since: number | null, ...rest: ReactNode[]): ReactNode[] {
  useMinute();
  return [kind, since === null ? null : `${ago(since)} ago`, ...rest].filter((part) => part !== null);
}

/** What a revert does not undo, with its warning mark, as bright as the question. */
export function Warned({ children = "Cannot be undone" }: { children?: ReactNode }) {
  return (
    <>
      <Icon name="AlertTriangle" aria-hidden="true" className={cn("size-3.5 shrink-0", tone.warn)} />
      <span className={sheetInk[1]}>{children}</span>
    </>
  );
}

/** What the press sends is read by others at once. */
export function OthersSee({ many = false }: { many?: boolean }) {
  return (
    <>
      <Icon name="Eye" aria-hidden="true" className="size-3.5" />
      <span className={sheetInk[1]}>Others see {many ? "them" : "it"} at once</span>
    </>
  );
}

/** The field of own words that a press elsewhere on the sheet opens. `pressed`: the press opened it, so it takes the focus. */
export interface WordsField {
  id: string;
  open: boolean;
  pressed: boolean;
  toggle: () => void;
  shut: () => void;
}

/** Whether the field shows: shut, open on a draft kept from before, or open by the press. */
export function useWordsField(hasDraft: boolean): WordsField {
  const id = useId();
  const [shown, setShown] = useState<"shut" | "kept" | "pressed">(hasDraft ? "kept" : "shut");
  const open = shown !== "shut";
  return { id, open, pressed: shown === "pressed", toggle: () => setShown(open ? "shut" : "pressed"), shut: () => setShown("shut") };
}

/** The field for the user's own words, with what stands beside it (Show, on the Mac). Command and Enter sends. */
export function OwnWords({ field, value, onChange, onSend, placeholder, label, disabled, beside }: {
  field?: Pick<WordsField, "id" | "pressed">;
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  placeholder: string;
  label: string;
  disabled: boolean;
  beside: ReactNode;
}) {
  return (
    <div id={field?.id} className={cn("flex items-start", space.gap[2])}>
      <NoteField
        autoFocus={field?.pressed}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) onSend();
        }}
        placeholder={placeholder}
        aria-label={label}
        disabled={disabled}
      />
      {beside}
    </div>
  );
}

/** The facts a question rests on, each beside where it was read; null when it names none. */
export function restsPart(threadId: string, rests: readonly Rest[]): ReactNode {
  if (rests.length === 0) return null;
  return (
    <SheetPart label="What it rests on">
      <Claims>
        {rests.map((each) => (
          <ClaimRow key={each.id} claim={each.claim} proof={<SourceProof threadId={threadId} claim={each.claim} sources={each.sources} />} />
        ))}
      </Claims>
    </SheetPart>
  );
}

/** A text word for word, one press away. */
export function WordForWord({ label, children }: { label: string; children: string }) {
  return (
    <Disclosure label={<span className={cn(sheetType.aside, sheetInk[2])}>{label}</span>}>
      <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", sheetType.body, sheetInk[1])}>{children}</p>
    </Disclosure>
  );
}
