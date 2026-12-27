import { MATCH_PATH, packInput, PROTOCOL_VERSION, type ClientMessage, type ServerMessage } from '../sim/protocol';

/** What the server says, and `closed` when the line is gone. */
export type FaleMessage = ServerMessage | { type: 'closed' };
type Handler = (message: FaleMessage) => void;

/** Until the server greets, in ms: on a poor network a socket may otherwise stay connecting for a long time. */
export const OPEN_TIMEOUT = 8000;

/** The socket to the match process (ADR 0006): greets it, answers its pings, and hands on everything else. */
export class FaleConnection {
  private socket: WebSocket | null = null;
  private handlers = new Set<Handler>();
  private ready: Promise<boolean> | null = null;
  private greeted = false;
  /** Why it closed, for the screen to say. */
  closed: 'update' | 'lost' | null = null;
  /**
   * The number of the last input, over every match of this page. The server takes only inputs newer than the last one:
   * were they counted anew after coming back, one sent late by the scene before would block her for as long as she had played.
   */
  private inputs = 0;
  /** performance.now() of the last message from the server. */
  heardAt = 0;

  /** True once the server has greeted; false when it cannot be reached or wants a newer game. */
  open(): Promise<boolean> {
    if (this.ready && this.socket && this.socket.readyState <= WebSocket.OPEN) return this.ready;
    this.closed = null;
    this.greeted = false;
    const url = new URL(MATCH_PATH.slice(1), location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url);
    this.socket = socket;
    this.ready = new Promise<boolean>((resolve) => {
      // Closed, it ends as any lost line does: below.
      const late = setTimeout(() => socket.close(), OPEN_TIMEOUT);
      socket.addEventListener('open', () => this.send({ type: 'hello', version: PROTOCOL_VERSION }));
      socket.addEventListener('message', ({ data }) => {
        this.heardAt = performance.now();
        let message: ServerMessage;
        try {
          message = JSON.parse(String(data)) as ServerMessage;
        } catch {
          return;
        }
        if (message.type === 'hi' || message.type === 'update') clearTimeout(late);
        if (message.type === 'hi') {
          if (this.socket === socket) this.greeted = true;
          resolve(true);
        } else if (message.type === 'update') {
          this.closed = 'update';
          resolve(false);
        } else if (message.type === 'ping') this.send({ type: 'pong', time: message.time });
        for (const handler of [...this.handlers]) handler(message);
      });
      socket.addEventListener('close', () => {
        clearTimeout(late);
        if (this.socket !== socket) return;
        this.closed ??= 'lost';
        this.socket = null;
        resolve(false);
        for (const handler of [...this.handlers]) handler({ type: 'closed' });
      });
    });
    return this.ready;
  }

  /** The server has greeted it, and no one has said it is gone. */
  get connected(): boolean {
    return this.greeted && this.socket?.readyState === WebSocket.OPEN;
  }

  /** Asks for any answer at all: the line of a phone that slept may be dead with no word of it. */
  probe(): void {
    this.send({ type: 'hello', version: PROTOCOL_VERSION });
  }

  send(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message.type === 'input' ? packInput(message.frame, message) : message));
  }

  /** The number for the next input. */
  nextInput(): number {
    return ++this.inputs;
  }

  /** Returns the way to stop listening. */
  listen(handler: Handler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  close(): void {
    const socket = this.socket;
    this.socket = null;
    this.ready = null;
    socket?.close();
  }
}
