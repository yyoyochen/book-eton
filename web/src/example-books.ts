// Three public-domain books a new visitor can try the app with (public build). They are marked as examples,
// stay out of backups and go in one tap. Quotes are word for word from Project Gutenberg's texts:
// The Prince #1232 (W. K. Marriott, 1908), Thoughts of Marcus Aurelius #15877 (George Long, 1862), Walden #205 (1854).
import type { Book, Passage } from './db';

type Quote = [place: string, text: string];
export const EXAMPLES: { id: string; title: string; author: string; about: string; thickness: number; quotes: Quote[] }[] = [
  { id: 'prince', title: 'The Prince', author: 'Niccolò Machiavelli', about: 'Translated by W. K. Marriott, 1908. In the public domain.', thickness: 14, quotes: [
    ['Chapter VI', 'And it ought to be remembered that there is nothing more difficult to take in hand, more perilous to conduct, or more uncertain in its success, than to take the lead in the introduction of a new order of things, because the innovator has for enemies all those who have done well under the old conditions, and lukewarm defenders in those who may do well under the new.'],
    ['Chapter XVII', 'It may be answered that one should wish to be both, but, because it is difficult to unite them in one person, it is much safer to be feared than loved, when, of the two, either must be dispensed with.'],
    ['Chapter XXV', 'Nevertheless, not to extinguish our free will, I hold it to be true that Fortune is the arbiter of one-half of our actions, but that she still leaves us to direct the other half, or perhaps a little less.'],
  ] },
  { id: 'meditations', title: 'Meditations', author: 'Marcus Aurelius', about: 'Translated by George Long, 1862. In the public domain.', thickness: 18, quotes: [
    ['Book IV, 7', 'Take away thy opinion, and then there is taken away the complaint, "I have been harmed." Take away the complaint, "I have been harmed," and the harm is taken away.'],
    ['Book VI, 19', 'If a thing is difficult to be accomplished by thyself, do not think that it is impossible for man: but if anything is possible for man and conformable to his nature, think that this can be attained by thyself too.'],
    ['Book VII, 28', 'Retire into thyself. The rational principle which rules has this nature, that it is content with itself when it does what is just, and so secures tranquillity.'],
    ['Book VII, 61', 'The art of life is more like the wrestler\'s art than the dancer\'s, in respect of this, that it should stand ready and firm to meet onsets which are sudden and unexpected.'],
    ['Book VIII, 36', 'Do not disturb thyself by thinking of the whole of thy life. Let not thy thoughts at once embrace all the various troubles which thou mayest expect to befall thee: but on every occasion ask thyself, What is there in this which is intolerable and past bearing? for thou wilt be ashamed to confess.'],
    ['Book XII, 6', 'Practise thyself even in the things which thou despairest of accomplishing. For even the left hand, which is ineffectual for all other things for want of practice, holds the bridle more vigorously than the right hand; for it has been practised in this.'],
  ] },
  { id: 'walden', title: 'Walden', author: 'Henry David Thoreau', about: 'First published in 1854. In the public domain.', thickness: 22, quotes: [
    ['Where I Lived, and What I Lived For', 'Our life is frittered away by detail.'],
    ['Reading', 'Books must be read as deliberately and reservedly as they were written.'],
    ['Conclusion', 'If you have built castles in the air, your work need not be lost; that is where they should be. Now put the foundations under them.'],
  ] },
];

/** What belongs to the reader: no example quotes, and an example book only if they saved something in it. */
export function ownData(books: Book[], passages: Passage[]) {
  const mine = passages.filter((p) => !p.example);
  const used = new Set(mine.map((p) => p.isbn13));
  return { passages: mine, books: books.filter((b) => !b.example || used.has(b.isbn13)).map(({ example: _, ...b }) => b) };
}
