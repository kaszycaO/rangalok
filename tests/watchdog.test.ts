import { spawn } from 'node:child_process';
import { describe, expect, it } from 'vitest';

/** Runs a script in its own Node process; resolves with how it ended. */
function run(script: string): Promise<{ signal: NodeJS.Signals | null; code: number | null; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { cwd: process.cwd() });
    let stderr = '';
    child.stderr.on('data', (chunk) => (stderr += String(chunk)));
    child.on('exit', (code, signal) => resolve({ code, signal, stderr }));
  });
}

describe('the watchdog', () => {
  it('ends a process whose event loop is stuck, so that Docker starts it again', async () => {
    const ended = await run(`
      import { startWatchdog } from './server/watchdog.ts';
      startWatchdog('Matches', 1500);
      setTimeout(() => { for (;;); }, 100);
    `);
    expect(ended.signal).toBe('SIGKILL');
    expect(ended.stderr).toMatch(/Matches: stuck for \d+ s/);
  }, 10_000);

  it('leaves a working process alone, and does not keep it alive', async () => {
    const ended = await run(`
      import { startWatchdog } from './server/watchdog.ts';
      startWatchdog('Matches', 1500);
      const until = Date.now() + 3000;
      const work = setInterval(() => { if (Date.now() > until) clearInterval(work); }, 50);
    `);
    expect(ended).toEqual({ code: 0, signal: null, stderr: '' });
  }, 10_000);
});
