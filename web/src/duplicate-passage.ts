// Compare words in order, treating each CJK character as a token so the same
// check also works when a passage has no spaces between words.
function terms(text: string): string[] {
  return text.normalize('NFKC').toLocaleLowerCase().match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}]+/gu) ?? [];
}

export function passageSimilarity(left: string, right: string): number {
  const a = terms(left), b = terms(right);
  if (!a.length || !b.length) return 0;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(row[j - 1] + 1, previous[j] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = row;
  }
  const distance = previous[b.length];
  const length = Math.max(a.length, b.length);
  // Short quotes need an exact match; otherwise a few generic words can
  // accidentally make two different quotes look alike.
  if (length < 5 && distance) return 0;
  return 1 - distance / length;
}

export function findSimilarPassage<T extends { quote: string }>(quote: string, passages: T[]): T | undefined {
  let best: T | undefined, score = 0.8;
  for (const passage of passages) {
    const similarity = passageSimilarity(quote, passage.quote);
    if (similarity >= score) { best = passage; score = similarity; }
  }
  return best;
}
