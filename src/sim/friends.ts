/** Znajomi (docs/Fale-multiplayer.md §13), as the page and the server both see them. */

export const FRIEND_LIMIT = 100;
/** An invitation to a Poczekalnia lasts this long. */
export const GAME_INVITE_TIME = 2 * 60 * 1000;
/** The page says where she is this often; a friend heard of later than ONLINE_TIME ago is offline. */
export const PRESENCE_EVERY = 30 * 1000;
export const ONLINE_TIME = 75 * 1000;
/** In the menus the page asks this often, so an invitation from a Poczekalnia shows soon. */
export const INVITES_EVERY = 5 * 1000;

/** Where she is: no more than that, not whether it is the story or Fale (§13). */
export type Presence = 'menu' | 'game';
export type FriendStatus = Presence | 'offline';

export interface Person {
  id: number;
  /** `Lomdi#4821`. */
  tag: string;
}

export interface FriendList {
  /** Her own tag. */
  me: string;
  incoming: Person[];
  outgoing: Person[];
  friends: (Person & { status: FriendStatus })[];
  /** Whether her friends see her status. */
  visible: boolean;
}

/** What she is to the one looking: a friend, asked already, asking herself, or none of these. */
export type Tie = 'friend' | 'sent' | 'asking' | 'none';

export function tieWith(list: Pick<FriendList, 'friends' | 'outgoing' | 'incoming'>, tag: string): Tie {
  const among = (people: readonly Person[]): boolean => people.some((person) => person.tag === tag);
  return among(list.friends) ? 'friend' : among(list.outgoing) ? 'sent' : among(list.incoming) ? 'asking' : 'none';
}

export interface GameInvite {
  id: number;
  from: string;
  code: string;
  /** ms before it is gone. */
  left: number;
}

export interface PresenceAnswer {
  invites: GameInvite[];
  /** Requests for friendship waiting for her. */
  requests: number;
  /** Whether her account has only Multiplayer now: an admin may change it while she plays. */
  storyLocked: boolean;
}

/** `nick#1234`, with spaces around forgiven; null when it is not one. */
export function parseTag(text: string): { nick: string; tag: number } | null {
  const match = /^\s*([\p{L}\p{N}_-]{3,20})\s*#\s*(\d{4})\s*$/u.exec(text);
  return match ? { nick: match[1]!, tag: Number(match[2]) } : null;
}
