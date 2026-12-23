// The parts of an answer that its pane and its sheet both draw: its mockups and pictures, and its draft or report whole.
import { useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import type { AnswerArtifact } from "../model";
import { useRead } from "./data";
import { Reading } from "./frame";
import * as ui from "./ui";
import { Seen } from "./BuiltSections";

/**
 * The mockups and pictures of what the answer found or proposes, drawn first. A mockup is an HTML page in the thread's
 * storage folder, drawn by bb's inline-vis directive as in the chat: bb renders a directive only for the message it
 * belongs to, so the answer stands in as that message. Several mockups take one numbered tab each, with the chosen one's caption under the tabs.
 */
export function Shown({ threadId, artifact }: { threadId: string; artifact: AnswerArtifact }) {
  const { mockups, media } = artifact.body;
  return (
    <div className={cn("flex flex-col", ui.space.gap[4])}>
      {/* A new version may name other mockups: keyed by it, the first tab shows again. */}
      {mockups.length > 0 ? <Mockups key={artifact.version} threadId={threadId} artifact={artifact} /> : null}
      {media.length > 0 ? <Seen threadId={threadId} media={media} /> : null}
    </div>
  );
}

function Mockups({ threadId, artifact }: { threadId: string; artifact: AnswerArtifact }) {
  const mockups = artifact.body.mockups;
  const [chosen, setChosen] = useState(0);
  const mockup = mockups[chosen]!;
  return (
    <figure data-mockup className={cn("flex flex-col", ui.space.gap[2])}>
      {mockups.length > 1 ? (
        <div role="radiogroup" aria-label="Mockups" className={cn("flex flex-wrap", ui.space.gap[1])}>
          {mockups.map((each, index) => (
            <ui.Toggle key={index} chosen={index === chosen} onClick={() => setChosen(index)}>
              Mockup {index + 1}
            </ui.Toggle>
          ))}
        </div>
      ) : null}
      <figcaption className={cn(ui.type.body, ui.ink[1])}>{mockup.caption}</figcaption>
      <ui.Markdown
        key={mockup.file}
        content={`::inline-vis{source="thread-storage" file="${mockup.file}"}`}
        experimental_message={{ id: `answer-${threadId}-v${artifact.version}`, threadId, turnId: null, projectId: null }}
      />
    </figure>
  );
}

/** The draft or the report, a Markdown file in the thread's storage folder, drawn whole by bb's own renderer. */
export function Document({ threadId }: { threadId: string }) {
  const rpc = useRpc<typeof rpcContract>();
  const read = useRead(() => rpc.call("answer_document", { threadId }), [rpc, threadId]);
  return <Reading read={read} what="The draft">{(document) => <DocumentText threadId={threadId} read={document} />}</Reading>;
}

function DocumentText({ threadId, read }: { threadId: string; read: { root: string; file: string; text: string } }) {
  return (
    <div className={cn("[&_img]:max-w-full", ui.space.px[3], ui.space.py[2], ui.radius.box, ui.line.all, ui.surface.box)}>
      <ui.Markdown
        content={read.text}
        experimental_document={{ threadId, rootPath: read.root, target: { kind: "thread-storage", threadId, path: read.file } }}
      />
    </div>
  );
}
