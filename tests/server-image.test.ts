import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** The folders of public/ the servers read, from their code. */
const READ = [...new Set(readdirSync('server').filter((file) => file.endsWith('.ts')).flatMap((file) => [...readFileSync(`server/${file}`, 'utf8').matchAll(/\$\{publicDir\}([\w-]+)\//g)].map(([, folder]) => folder!)))];

describe('the image of the servers', () => {
  it('has every folder of public/ that they read', () => {
    expect(READ).toEqual(expect.arrayContaining(['waves', 'districts', 'lands']));
    const image = readFileSync('server/Dockerfile', 'utf8');
    const context = readFileSync('.dockerignore', 'utf8').split('\n');
    for (const folder of READ) {
      expect(image).toContain(`COPY public/${folder} public/${folder}/`);
      expect(context).toContain(`!public/${folder}/`);
    }
  });
});
