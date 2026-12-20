import { Worker } from 'node:worker_threads';

/** Runs in its own thread: a stuck main thread could not notice anything itself. Writes straight to stderr, whose usual way goes through the main thread. */
const GUARD = `
import { workerData } from 'node:worker_threads';
import { writeSync } from 'node:fs';
const beats = new Int32Array(workerData.shared);
setInterval(() => {
  const silent = Date.now() - workerData.start - Atomics.load(beats, 0) * 1000;
  if (silent < workerData.limit) return;
  writeSync(2, workerData.name + ': stuck for ' + Math.round(silent / 1000) + ' s, ended so that Docker starts it again\\n');
  process.kill(process.pid, 'SIGKILL');
}, 1000);
`;

/**
 * Ends the process when its event loop has not run for `limit` ms, e.g. a simulation caught in an endless loop:
 * Docker restarts a process that ends, but does nothing about one that hangs (its healthcheck only marks it).
 */
export function startWatchdog(name: string, limit = 30_000): void {
  const shared = new SharedArrayBuffer(4);
  const beats = new Int32Array(shared);
  const start = Date.now();
  // Seconds since the start: an Int32 lasts for 68 years of uptime.
  const beat = (): void => void Atomics.store(beats, 0, Math.floor((Date.now() - start) / 1000));
  beat();
  setInterval(beat, 1000).unref();
  new Worker(GUARD, { eval: true, workerData: { shared, start, limit, name } }).unref();
}
