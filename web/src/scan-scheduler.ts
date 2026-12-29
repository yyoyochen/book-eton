/** A single OCR pipeline at a time: workers share state and decoded images are large. */
let previous: Promise<unknown> = Promise.resolve();
export function scheduleScan<T>(task: () => Promise<T>): Promise<T> {
  const next = previous.catch(() => {}).then(task);
  previous = next;
  return next;
}
