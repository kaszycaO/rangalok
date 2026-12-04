/** The file the build writes next to index.html; its `build` names the published version. */
export const VERSION_FILE = 'version.json';
const CHECK_EVERY = 60_000;

/** Reads the published build; null when it cannot be known now. */
export async function fetchBuild(url = VERSION_FILE): Promise<string | null> {
  try {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) return null;
    const { build } = (await response.json()) as { build?: unknown };
    return typeof build === 'string' ? build : null;
  } catch {
    return null;
  }
}

/** Notices that a newer build has been published than the one running. */
export class UpdateWatch {
  private readonly running: string;
  private readonly fetchBuild: () => Promise<string | null>;
  private readonly onReady: () => void;
  private found = false;

  constructor(running: string, fetch: () => Promise<string | null>, onReady: () => void) {
    this.running = running;
    this.fetchBuild = fetch;
    this.onReady = onReady;
  }

  get ready(): boolean {
    return this.found;
  }

  async check(): Promise<boolean> {
    if (this.found) return true;
    const published = await this.fetchBuild();
    if (published === null || published === this.running) return false;
    this.found = true;
    this.onReady();
    return true;
  }

  /** Looks every minute and whenever the player comes back to the tab. */
  start(target: Window = window): void {
    const check = (): void => void this.check();
    const timer = target.setInterval(() => {
      if (this.found) target.clearInterval(timer);
      else check();
    }, CHECK_EVERY);
    target.document.addEventListener('visibilitychange', () => {
      if (!target.document.hidden) check();
    });
  }
}

/** "596c467 · 04.12 11:25": the commit and when it was built, from an id made by vite.config.ts. */
export function describeBuild(build: string): string {
  const at = build.lastIndexOf('-');
  const time = at < 0 ? NaN : parseInt(build.slice(at + 1), 36);
  if (Number.isNaN(time)) return build;
  const date = new Date(time);
  const two = (value: number): string => String(value).padStart(2, '0');
  return `${build.slice(0, at)} · ${two(date.getDate())}.${two(date.getMonth() + 1)} ${two(date.getHours())}:${two(date.getMinutes())}`;
}
