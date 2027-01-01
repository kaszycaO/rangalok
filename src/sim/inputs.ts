import { NO_INPUT, type PlayerInput } from './player.ts';

/** More waiting inputs than this (100 ms) and the oldest are folded into the next, so lag does not pile up. */
const MOST_WAITING = 6;
/** No input for this many steps (250 ms), e.g. a hidden tab: she lets go of every button. */
const SILENCE = 15;
/** Inputs gathered before they are used, at the start and after running out: the network's jitter does not show. */
const BUFFER = 2;

/**
 * The inputs of one player on the server, one used in every step (§11.1). The client sends one per step; the queue
 * evens out the network, and `ack` tells the client which of them the state it gets has used.
 */
export class InputQueue {
  private waiting: { frame: number; input: PlayerInput }[] = [];
  private last = 0;
  private silent = 0;
  private buffering = true;
  /** The last frame used. */
  ack = 0;
  current: PlayerInput = NO_INPUT;

  /** False for an input late or sent twice. */
  push(frame: number, input: PlayerInput): boolean {
    if (frame <= this.last) return false;
    this.last = frame;
    this.waiting.push({ frame, input: { ...input } });
    while (this.waiting.length > MOST_WAITING) {
      const dropped = this.waiting.shift()!;
      const next = this.waiting[0]!.input;
      // A press in a folded input still counts.
      next.jump ||= dropped.input.jump;
      next.dash ||= dropped.input.dash;
      next.breath ||= dropped.input.breath;
      next.vanish ||= dropped.input.vanish ?? false;
      next.swap ||= dropped.input.swap ?? false;
      next.block ||= dropped.input.block ?? false;
    }
    return true;
  }

  /** The input for the next step: the next one sent, or the last again while none has come. */
  next(): PlayerInput {
    if (this.waiting.length >= BUFFER) this.buffering = false;
    const item = this.buffering ? undefined : this.waiting.shift();
    if (item) {
      this.current = item.input;
      this.ack = item.frame;
      this.silent = 0;
    } else {
      this.buffering = true;
      if (++this.silent >= SILENCE) this.current = NO_INPUT;
    }
    return this.current;
  }

  /** After coming back: the client counts its frames anew. */
  reset(): void {
    this.waiting = [];
    this.buffering = true;
    this.last = 0;
    this.ack = 0;
    this.current = NO_INPUT;
  }
}
