// "Ask for changes" on a sheet: its press opens a note in the bar, in place of the presses that act, and the note, or a
// show of the screen with it, sends the draft back to Claude.
import { useState } from "react";
import { ShowBack } from "../ShowAction";
import { Button, NoteField, SheetBar, type useAct } from "../ui";

export function ChangesBar({ threadId, press, sendBack, onClose }: {
  threadId: string;
  press: ReturnType<typeof useAct>;
  sendBack: (note: string | null, showId?: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const typed = note.trim();
  return (
    <SheetBar
      target={<NoteField autoFocus value={note} onChange={(event) => setNote(event.target.value)} placeholder="What to change" aria-label="What to change" />}
      error={press.error}
      quiet={
        <>
          <Button kind="quiet" disabled={press.pending} onClick={onClose}>
            Never mind
          </Button>
          <ShowBack threadId={threadId} note={typed} clearNote={() => setNote("")} sendBack={sendBack} disabled={press.pending} />
        </>
      }
    >
      <Button kind="primary" pending={press.pending} disabled={press.pending || typed === ""} onClick={() => press.run(() => sendBack(typed))}>
        Send it back
      </Button>
    </SheetBar>
  );
}
