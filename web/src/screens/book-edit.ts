import { updateBook, type Book } from '../db';
import { h } from '../ui';
import { currentBook, setBook } from '../state';
import { getBook } from '../db';

export function bookEditor(book: Book, onSave: () => void) {
  const dialog = h('dialog', { class: 'book-editor', 'aria-labelledby': 'edit-book-title' });
  const title = h('input', { value: book.title, required: true, maxLength: 300 });
  const author = h('input', { value: book.author, maxLength: 300 });
  const publisher = h('input', { value: book.publisher ?? '', maxLength: 200 });
  const pages = h('input', { type: 'number', inputMode: 'numeric', min: 1, max: 100000, value: book.pageCount ?? '' });
  const dimensions = (['height', 'width', 'thickness'] as const).map((key) =>
    h('input', { type: 'number', inputMode: 'decimal', min: 1, max: 1000, step: 'any',
      value: book.dims?.[key] ?? '', 'aria-label': key[0].toUpperCase() + key.slice(1) + ' in millimetres' }));
  const summary = h('textarea', { rows: 4, maxLength: 4000, value: book.summary ?? '' });
  const format = h('select', { 'aria-label': 'Binding' },
    h('option', { value: '', selected: !book.format }, 'Unknown'),
    h('option', { value: 'hardcover', selected: book.format === 'hardcover' }, 'Hardcover'),
    h('option', { value: 'paperback', selected: book.format === 'paperback' }, 'Paperback'));
  const error = h('p', { role: 'alert', class: 'warn small' });
  const save = h('button', { class: 'primary', type: 'submit' }, 'Save');
  const label = (name: string, input: HTMLElement) => h('label', {}, h('span', {}, name), input);
  const form = h('form', { onsubmit: async (event: Event) => {
    event.preventDefault();
    if (!title.value.trim()) { error.textContent = 'Enter a title.'; title.focus(); return; }
    const numbers = dimensions.map((input) => input.value === '' ? undefined : Number(input.value));
    if (numbers.some((n) => n !== undefined) && numbers.some((n) => n === undefined)) {
      error.textContent = 'Enter all three dimensions, or leave them all empty.';
      return;
    }
    save.disabled = true;
    error.textContent = '';
    try {
      const [height, width, thickness] = numbers;
      const dims = height !== undefined && width !== undefined && thickness !== undefined ? { height, width, thickness } : undefined;
      const saved = await updateBook(book.isbn13, (current) => ({
        ...current, title: title.value.trim(), author: author.value.trim(),
        publisher: publisher.value.trim() || undefined, pageCount: pages.value ? Number(pages.value) : undefined,
        summary: summary.value.trim() || undefined, dims,
        dimensionsEdited: JSON.stringify(dims) !== JSON.stringify(book.dims) ? true : current.dimensionsEdited,
        format: format.value === 'hardcover' || format.value === 'paperback' ? format.value : undefined,
      }));
      if (!saved) throw new Error('Book not found');
      if ((await currentBook())?.isbn13 === book.isbn13) {
        const updated = await getBook(book.isbn13);
        if (updated) setBook(updated);
      }
      dialog.close();
      onSave();
    } catch {
      error.textContent = 'Couldn’t save changes. Try again.';
      save.disabled = false;
    }
  } },
  h('header', {}, h('h2', { id: 'edit-book-title' }, 'Edit book'),
    h('button', { type: 'button', class: 'link', onclick: () => dialog.close() }, 'Cancel')),
  label('Title', title), label('Author', author), label('Publisher', publisher),
  label('Pages', pages), label('Binding', format),
  h('fieldset', {}, h('legend', {}, 'Dimensions (mm)'), h('div', { class: 'edit-dimensions' },
    ...dimensions.map((input, i) => label(['Height', 'Width', 'Thickness'][i], input)))),
  label('Summary', summary), error, save);
  dialog.append(form);
  return dialog;
}
