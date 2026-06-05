import { describe, expect, it } from 'vitest';
import { statSync } from 'node:fs';
import { join } from 'node:path';

const asset = (name: string) => join(process.cwd(), 'public', 'gatekeepers', name);

describe('Pausey gatekeeper bundled media assets', () => {
  it('ships entry and loop webm assets used by the forced-break overlay', () => {
    const entry = statSync(asset('pausey-entry.webm'));
    const loop = statSync(asset('pausey-loop.webm'));

    expect(entry.size).toBeGreaterThan(10_000);
    expect(loop.size).toBeGreaterThan(10_000);
  });
});
