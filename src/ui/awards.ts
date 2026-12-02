import { create } from './dom';

const SHOW_TIME = 3500;
/** More at once are only counted. */
const MANY = 3;

/** Tells about earned achievements one after another, over any screen. */
export class Awards {
  private readonly root: HTMLElement;
  private queue: string[] = [];

  constructor(root: HTMLElement) {
    this.root = root;
  }

  announce(titles: readonly string[]): void {
    if (titles.length === 0) return;
    this.queue.push(...(titles.length > MANY ? [`${titles[0]} i ${titles.length - 1} innych`] : titles));
    if (this.root.hidden) this.next();
  }

  private next(): void {
    const title = this.queue.shift();
    this.root.hidden = title === undefined;
    if (title === undefined) return;
    this.root.replaceChildren(create('small', {}, 'Osiągnięcie'), title);
    setTimeout(() => this.next(), SHOW_TIME);
  }
}
