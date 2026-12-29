// The TS passage rule must give the same proposal as phase0/passage.py on the
// same OCR lines (private page text: testdata/private/detections.json).
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { propose, type Line } from '../src/passage';

const F = new URL('../testdata/private/detections.json', import.meta.url);
const have = existsSync(F);

describe.skipIf(!have)('passage proposal matches phase0 (Python)', () => {
  const det = have ? JSON.parse(readFileSync(F, 'utf8')) : {};
  for (const [name, d] of Object.entries<any>(det)) {
    const lines: Line[] = d.lines.map((l: any) => ({
      text: l.text, conf: l.conf,
      box: [l.rbox[0], l.rbox[1], l.rbox[0] + l.rbox[2], l.rbox[1] + l.rbox[3]],
      first: l.rfirst ?? undefined,
    }));
    d.flags.filter((f: any) => f.owned && f.proposal).forEach((f: any, k: number) => {
      it(`${name} #${k + 1}`, () => {
        const p = propose(lines, f.line_idx)!;
        expect(p.start).toEqual(f.proposal.start);
        expect(p.end).toEqual(f.proposal.end);
        expect(p.text).toBe(f.proposal.text);
      });
    });
  }
});

describe('passage rule', () => {
  const L = (text: string, y: number, x1 = 0.9): Line => ({ text, conf: 0.9, box: [0.1, y, x1, y + 0.02] });
  it('starts at a sentence beginning on the flag line, not the run-up above', () => {
    const lines = [
      L('The run-up sentence starts here and', 0.1),
      L('keeps going for a while longer than', 0.13),
      L('you think. The flagged idea begins', 0.16),
      L('right here and ends now. After that', 0.19),
    ];
    expect(propose(lines, 2)!.text).toBe('The flagged idea begins right here and ends now.');
  });
  it('keeps a sentence that began on the line just above', () => {
    const lines = [L('Earlier stuff ends. A thought', 0.1), L('that finishes here. More text', 0.13), L('follows on and on.', 0.16)];
    expect(propose(lines, 1)!.text).toBe('A thought that finishes here. More text follows on and on.');
  });
  it('joins Chinese without spaces and splits on 。', () => {
    const lines = [L('這 是 重 點', 0.1), L('的 句 子 。 後 面 還 有', 0.13)];
    expect(propose(lines, 0)!.text).toBe('這是重點的句子。');
  });
});
