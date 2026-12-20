// One Socket Mode link to Slack: it acknowledges each envelope Slack sends, hands on each event, and ends when Slack
// asks it to reconnect, the socket closes or its signal aborts. An abort ends it at once and leaves the socket to close
// in the background: Slack's close handshake can take longer than bb gives a service to stop. A socket error rejects:
// the holder opens the link again when the machine's sleep cut it, and otherwise bb restarts the service with its backoff.
import type { SlackLink } from "../../model/index.js";

/** The envelope kinds the link acts on (Slack's Socket Mode envelope types). */
const Envelope = { Events: "events_api", Disconnect: "disconnect" } as const;

/** Hold one link until it ends: each events_api envelope's event goes to onEvent, after Slack has its acknowledgement. */
export function holdLink(link: SlackLink, signal: AbortSignal, onEvent: (event: unknown) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(link.url);
    const stop = () => {
      resolve();
      socket.close();
    };
    if (signal.aborted) stop();
    signal.addEventListener("abort", stop, { once: true });
    socket.addEventListener("message", (message) => {
      const envelope = JSON.parse(String(message.data)) as { type?: string; envelope_id?: string; payload?: { event?: unknown } };
      if (envelope.envelope_id) socket.send(JSON.stringify({ envelope_id: envelope.envelope_id }));
      if (envelope.type === Envelope.Disconnect) socket.close();
      if (envelope.type === Envelope.Events) onEvent(envelope.payload?.event);
    });
    socket.addEventListener("error", () => reject(new Error("The Slack link's socket failed")));
    socket.addEventListener("close", () => {
      signal.removeEventListener("abort", stop);
      resolve();
    });
  });
}
