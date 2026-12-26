/** When the page tells the server where she is (docs/Fale-multiplayer.md §13), apart from the page itself. */
import { INVITES_EVERY, PRESENCE_EVERY, type Presence } from '../sim/friends';

export interface HeartbeatParts {
  status: () => Presence;
  /** The page is not looked at. */
  hidden: () => boolean;
  /** Tells the server; rejects when it did not hear. */
  tell: (status: Presence) => Promise<void>;
}

export class Heartbeat {
  private readonly parts: HeartbeatParts;
  private at = 0;
  /** The server did not hear the last one. */
  private failed = false;
  private reported: Presence | null = null;
  private started = false;

  constructor(parts: HeartbeatParts) {
    this.parts = parts;
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.beat();
    setInterval(() => {
      const status = this.parts.status();
      // In the menus more often, for the invitations; and soon again after one that did not get through.
      const wait = this.failed || (status === 'menu' && !this.parts.hidden()) ? INVITES_EVERY : PRESENCE_EVERY;
      if (status !== this.reported || Date.now() - this.at >= wait) this.beat();
    }, 1000);
  }

  /** The page is looked at again, or the network is back: said at once, but once. */
  wake(): void {
    if (this.started && (this.failed || Date.now() - this.at >= 1000)) this.beat();
  }

  private beat(): void {
    this.at = Date.now();
    this.failed = false;
    const at = this.at;
    const status = this.parts.status();
    this.reported = status;
    this.parts.tell(status).catch(() => {
      // An old answer says nothing of a newer message.
      if (at === this.at) this.failed = true;
    });
  }
}
