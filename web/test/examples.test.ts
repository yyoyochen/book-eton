import { expect, test } from 'vitest';
import type { Book, Passage } from '../src/db';
import { EXAMPLES, ownData } from '../src/example-books';

const book = (isbn13: string, example?: true) => ({ isbn13, title: isbn13, example }) as Book;
const quote = (id: string, isbn13: string, example?: string) => ({ id, isbn13, example }) as Passage;

test('examples stay out of a backup, but nothing the reader saved does', () => {
  const books = [book('mine'), book('example-a', true), book('example-b', true)];
  const own = ownData(books, [quote('1', 'mine'), quote('2', 'example-a', 'Chapter I'), quote('3', 'example-b', 'Chapter I'), quote('4', 'example-b')]);
  expect(own.passages.map((p) => p.id)).toEqual(['1', '4']);
  expect(own.books.map((b) => b.isbn13)).toEqual(['mine', 'example-b']);
  expect(own.books[1]).not.toHaveProperty('example');
});
test('each example is short and says where its quotes come from', () => {
  for (const e of EXAMPLES) {
    expect(e.about).toContain('public domain');
    for (const [place, text] of e.quotes) { expect(place).not.toBe(''); expect(text.length).toBeLessThan(400); }
  }
});
