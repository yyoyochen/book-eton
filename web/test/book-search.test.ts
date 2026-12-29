import { describe, expect, it } from 'vitest';
import { bookKey, matchScore, near, rankHits } from '../src/books';
import { spotOf } from '../src/quote-photo';

const hit = (title: string, author: string, isbn13 = title + author) => ({ isbn13, title, author });
describe('finding a book by name', () => {
  it('puts the book before books about it, once per book', () => {
    const got = rankHits('inside the box epstein', [hit('Summary of David Epstein’s Inside the Box', 'Someone'), hit('Inside the Box', 'David Epstein', 'a'), hit('Inside the Box: How Constraints Make Us Better', 'David Epstein', 'b'), hit('Unrelated', 'Nobody')]);
    expect(got[0].isbn13).toBe('a');
    expect(got.filter((x) => /^Inside/.test(x.title))).toHaveLength(1);
    expect(got.some((x) => x.title === 'Unrelated')).toBe(false);
  });
  it('forgives one slip and an unfinished word', () => {
    expect(near('epstien', 'epstein')).toBe(true); expect(near('epst', 'epstein')).toBe(true);
    expect(near('range', 'orange')).toBe(true); expect(near('box', 'fox')).toBe(false);
    expect(matchScore('原子習慣', '原子習慣：細微改變帶來巨大成就', '詹姆斯')).toBe(1);
  });
  it('knows one book under two editions', () => expect(bookKey('Range', 'David Epstein')).toBe(bookKey('Range: Why Generalists Triumph', 'David J. Epstein')));
});
describe('finding a saved quote on its photo', () => {
  const line = (text: string, y: number, x = 0.3) => ({ text, conf: 1, box: [x, y, x + 0.5, y + 0.02] as [number, number, number, number] });
  it('boxes only the lines it came from', () => {
    const box = spotOf([line('an earlier line about other things', 0.1), line('before that. Seven green kettles were lined up', 0.2), line('along the garden wall beside the old', 0.23), line('bicycle. Something else follows here now', 0.26), line('a later line with other words', 0.5)] as never, 'Seven green kettles were lined up along the garden wall beside the old bicycle.');
    expect(box?.[1]).toBeCloseTo(0.2); expect(box![3]).toBeLessThan(0.3);
  });
  it('gives nothing when the text is not there', () => expect(spotOf([line('nothing of the kind on this page', 0.1)] as never, 'Seven green kettles')).toBeNull());
});
