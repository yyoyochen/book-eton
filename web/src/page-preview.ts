import './book-fonts';
import './fonts.css';
import './styles.css';
import './page-preview.css';
import { bookMotion, coverSides, paperLeaves, paperSegments } from './screens/book-motion';
import { h } from './ui';
import { drawPageText } from './screens/page-text';

type Treatment = 'text' | 'checks' | 'lines';
const root = document.getElementById('preview')!;

function texture(kind: Treatment, contrast: number, size: number): string {
  const canvas = h('canvas', { width: 360, height: 540 });
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#f2f1eb';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = `rgba(54, 48, 42, ${contrast / 100})`;

  if (kind === 'checks') {
    for (let y = 0; y < canvas.height; y += size) {
      for (let x = 0; x < canvas.width; x += size) {
        if ((x / size + y / size) % 2 === 0) context.fillRect(x, y, size, size);
      }
    }
  } else if (kind === 'text') {
    drawPageText(context, size);
  } else {
    const rows = [12, 10, 11];
    let y = 67;
    for (const [group, count] of rows.entries()) {
      for (let i = 0; i < count; i++) {
        const inset = i === 0 ? 14 : 0;
        const length = i === count - 1 ? [142, 188, 112][group] : 255;
        context.fillRect(50 + inset, y, length - inset, size);
        y += 10;
      }
      y += 22;
    }
  }
  return `url("${canvas.toDataURL()}")`;
}

function treatment(label: string, kind: Treatment, initialContrast: number, initialSize: number) {
  const model = h('div', { class: 'book-model' });
  model.style.setProperty('--page-strips', String(paperSegments));
  const stage = h('div', { class: 'book-stage', 'data-binding': 'hardcover', 'aria-hidden': 'true' }, model);
  model.append(h('div', { class: 'book-face book-face-spine' }));
  for (const side of coverSides) {
    const face = h('div', { class: 'book-face book-face-' + side });
    if (side === 'front') face.append(h('strong', { class: 'preview-cover-title' }, 'A book', h('small', {}, 'Eton')));
    model.append(h('div', { class: 'book-cover-hinge book-side-' + side }, face,
      h('div', { class: 'book-cover-lining' }),
      ['head', 'tail', 'fore', 'spine'].map((edge) => h('div', { class: 'book-board-edge book-board-' + edge }))));
  }
  model.append(h('div', { class: 'book-paper-block' },
    ['front', 'back', 'fore', 'head', 'tail'].map((edge) => h('div', { class: 'book-paper-face book-paper-' + edge }))));
  for (const side of coverSides) {
    for (let i = paperLeaves.length - 1; i >= 0; i--) {
      const leaf = h('div', { class: 'book-leaf book-side-' + side, 'data-leaf': i,
        style: `--leaf-angle:var(--leaf-${side}-${i});--leaf-curl:var(--curl-${side}-${i});--leaf-index:${i};--leaf-depth:${paperLeaves[i].depth}` });
      let parent = leaf;
      for (let n = 0; n < paperSegments; n++) {
        const strip = h('div', { class: 'book-leaf-strip', style: `--strip-index:${n}` });
        parent.append(strip);
        parent = strip;
      }
      model.append(leaf);
    }
  }
  const motion = bookMotion(stage, model, 24, () => {});
  const sizeName = kind === 'text' ? 'Text size' : kind === 'checks' ? 'Square size' : 'Line thickness';
  const contrast = h('input', { type: 'range', min: 4, max: 70, value: initialContrast, 'aria-label': label + ' contrast' });
  const size = h('input', { type: 'range', min: kind === 'text' ? 8 : 1, max: kind === 'text' ? 22 : kind === 'checks' ? 24 : 8,
    value: initialSize, 'aria-label': label + ' ' + sizeName.toLowerCase() });
  const contrastValue = h('output', {}, initialContrast + '%');
  const sizeValue = h('output', {}, String(initialSize));
  function paint() {
    contrastValue.value = contrast.value + '%';
    sizeValue.value = size.value;
    model.style.setProperty('--preview-print', texture(kind, Number(contrast.value), Number(size.value)));
  }
  contrast.addEventListener('input', paint);
  size.addEventListener('input', paint);
  paint();
  return h('section', { class: 'preview-option' },
    h('h2', {}, label),
    stage,
    h('div', { class: 'preview-actions' },
      h('button', { onclick: () => motion.flip('front') }, 'Flip page'),
      h('button', { onclick: () => motion.face(24) }, 'Close')),
    h('label', { class: 'preview-slider' }, h('span', {}, 'Contrast', contrastValue), contrast),
    h('label', { class: 'preview-slider' }, h('span', {}, sizeName, sizeValue), size));
}

root.append(
  h('header', { class: 'preview-header' },
    h('a', { href: './' }, '← Eton'),
    h('h1', {}, 'Inside the book'),
    h('p', {}, 'Compare page treatments. Drag a book to turn it, and adjust each texture.')),
  h('div', { class: 'preview-grid' },
    treatment('Faint text', 'text', 29, 12),
    treatment('Checkerboard', 'checks', 24, 7),
    treatment('Faint lines', 'lines', 25, 2)));
