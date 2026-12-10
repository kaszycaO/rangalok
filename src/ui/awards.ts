import { create } from './dom';

const SHOW_TIME = 3500;
/** More at once are only counted. */
const MANY = 3;

/** Tells about earned achievements one after another, over any screen. */
export class Awards {
  private readonly root: HTMLElement;
  private queue: { label: string; title: string }[] = [];

  constructor(root: HTMLElement) {
    this.root = root;
  }

  announce(titles: readonly string[], label = 'Osiągnięcie'): void {
    if (titles.length === 0) return;
    this.queue.push(...(titles.length > MANY ? [`${titles[0]} i ${titles.length - 1} innych`] : titles).map((title) => ({ label, title })));
    if (this.root.hidden) this.next();
  }

  private next(): void {
    const award = this.queue.shift();
    this.root.hidden = award === undefined;
    if (award === undefined) return;
    this.root.replaceChildren(create('small', {}, award.label), award.title);
    setTimeout(() => this.next(), SHOW_TIME);
  }
}
