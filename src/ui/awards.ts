import { create } from './dom';

const SHOW_TIME = 3500;
/** More at once are only counted. */
const MANY = 3;

export interface Award {
  label: string;
  title: string;
}

/** Tells about earned achievements one after another, over any screen. */
export class Awards {
  private readonly root: HTMLElement;
  private queue: Award[] = [];

  /** In a match the plate would cover it: the match tells the news its own way and returns true. */
  instead: (award: Award) => boolean = () => false;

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
    if (this.instead(award)) {
      this.root.hidden = true;
      this.next();
      return;
    }
    this.root.replaceChildren(create('small', {}, award.label), award.title);
    setTimeout(() => this.next(), SHOW_TIME);
  }
}
