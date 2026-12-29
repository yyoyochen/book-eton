// Parity with the Python prototype on the owner's photos. The photos are
// private (book pages), so they live in git-ignored testdata/private/ and
// this test skips when they're absent.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { detectFlags } from '../src/vision/flags';

const DIR = new URL('../testdata/private/parity/', import.meta.url);
const have = existsSync(new URL('flags.json', DIR));

describe.skipIf(!have)('flag detector matches phase0 (Python)', () => {
  const ref = have ? JSON.parse(readFileSync(new URL('flags.json', DIR), 'utf8')) : {};
  for (const [name, r] of Object.entries<any>(ref)) {
    it(name, () => {
      const data = new Uint8Array(readFileSync(new URL(`${name}.rgb`, DIR)));
      const t0 = performance.now();
      const det = detectFlags({ data, width: r.w, height: r.h, channels: 3 });
      const ms = performance.now() - t0;
      const mine = det.flags.filter((f) => f.owned);
      const theirs = r.flags.filter((f: any) => f.owned);
      console.log(name, `${ms.toFixed(0)} ms`, 'owned', mine.length, 'vs', theirs.length,
        mine.map((f) => f.shape + ' ' + f.hex).join(', '));
      expect(mine.length).toBe(theirs.length);
      for (const f of theirs) {
        const best = Math.min(...mine.map((m) => Math.hypot((m.tip[0] - f.tip[0]) * r.w, (m.tip[1] - f.tip[1]) * r.h)));
        expect(best).toBeLessThan(8);
      }
    });
  }
});
