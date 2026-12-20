// A WebSocket server for tests, on node:http alone: it sends text frames, reads what the client sends (text frames,
// unmasked here), and answers a close frame with its own. It speaks only the RFC 6455 frames a Socket Mode test needs.
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { Duplex } from "node:stream";
import type { TestContext } from "node:test";

const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const FIN = 0x80;
const TEXT = 0x1;
const CLOSE = 0x8;
const OPCODE = 0x0f;
const LENGTH = 0x7f;
const MASKED = 0x80;
/** An opcode RFC 6455 reserves for later non-control frames: a client fails the connection on it. */
const RESERVED = 0x3;
const EXTENDED_16 = 126;
const MASK_BYTES = 4;
const SHORT_HEADER = 2;
const LONG_HEADER = 4;

export interface TestSocket {
  /** Send a text frame. */
  send(text: string): void;
  /** Close from the server's side. */
  close(): void;
  /**
   * Fail the link with a frame of a reserved opcode: the client must fail the connection, which fires its error event
   * (RFC 6455 5.2, WHATWG WebSockets). A cut TCP connection may close it with no error, so it cannot stand in for one.
   */
  fail(): void;
  /** Every text the client sent, in order. */
  readonly received: string[];
}

function frame(opcode: number, payload: Buffer): Buffer {
  const header = payload.length < EXTENDED_16 ? Buffer.from([FIN | opcode, payload.length]) : Buffer.from([FIN | opcode, EXTENDED_16, payload.length >> 8, payload.length & 0xff]);
  return Buffer.concat([header, payload]);
}

/** The frames whole in a buffer, and what is left of it. */
function frames(buffer: Buffer): { done: { opcode: number; payload: Buffer }[]; rest: Buffer } {
  const done: { opcode: number; payload: Buffer }[] = [];
  let at = 0;
  while (buffer.length - at >= SHORT_HEADER) {
    const opcode = buffer[at]! & OPCODE;
    const short = buffer[at + 1]! & LENGTH;
    const header = short === EXTENDED_16 ? LONG_HEADER : SHORT_HEADER;
    const length = short === EXTENDED_16 ? buffer.readUInt16BE(at + SHORT_HEADER) : short;
    const masked = (buffer[at + 1]! & MASKED) !== 0;
    const end = at + header + (masked ? MASK_BYTES : 0) + length;
    if (buffer.length < end) break;
    const mask = buffer.subarray(at + header, at + header + MASK_BYTES);
    const payload = Buffer.from(buffer.subarray(end - length, end));
    if (masked) for (let i = 0; i < payload.length; i++) payload[i] = payload[i]! ^ mask[i % MASK_BYTES]!;
    done.push({ opcode, payload });
    at = end;
  }
  return { done, rest: buffer.subarray(at) };
}

/**
 * A server on a free local port; each connection becomes a TestSocket, given to onSocket. Closed after the test.
 * answersClose false leaves a client's close frame unanswered, as a peer that never finishes the close handshake.
 */
export async function socketServer(t: TestContext, onSocket: (socket: TestSocket) => void, { answersClose = true } = {}): Promise<{ url: string }> {
  const server: Server = createServer();
  const open = new Set<Duplex>();
  // A connection the server accepted before its close can still upgrade after it: closed at once, or the close waits on it.
  let closing = false;
  server.on("upgrade", (request, stream: Duplex) => {
    if (closing) {
      stream.destroy();
      return;
    }
    open.add(stream);
    const accept = createHash("sha1").update(`${request.headers["sec-websocket-key"]}${GUID}`).digest("base64");
    stream.write(["HTTP/1.1 101 Switching Protocols", "Upgrade: websocket", "Connection: Upgrade", `Sec-WebSocket-Accept: ${accept}`, "", ""].join("\r\n"));
    const received: string[] = [];
    let buffer: Buffer = Buffer.alloc(0);
    const close = () => {
      stream.end(frame(CLOSE, Buffer.alloc(0)));
      open.delete(stream);
    };
    stream.on("data", (chunk: Buffer) => {
      const read = frames(Buffer.concat([buffer, chunk]));
      buffer = read.rest;
      for (const each of read.done) {
        if (each.opcode === TEXT) received.push(each.payload.toString("utf8"));
        if (each.opcode === CLOSE && answersClose) close();
      }
    });
    stream.on("error", () => open.delete(stream));
    onSocket({ send: (text) => stream.write(frame(TEXT, Buffer.from(text, "utf8"))), close, fail: () => stream.write(frame(RESERVED, Buffer.alloc(0))), received });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    closing = true;
    for (const stream of open) stream.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const address = server.address() as { port: number };
  return { url: `ws://127.0.0.1:${address.port}/link` };
}
