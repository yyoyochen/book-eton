import { openLayer } from '../layers';
import { updateBook, type Book } from '../db';
import { t } from '../i18n';
import { icon } from '../icons';
import { shelfArtwork } from '../sync';
import { h } from '../ui';
import { drawPageText } from './page-text';
import { bookMotion, coverSides, paperLeaves, paperSegments } from './book-motion';

const faces = ['front', 'spine', 'back'] as const;
type Face = typeof faces[number];
const labels = { front: 'Front', spine: 'Spine', back: 'Back' };
const addLabels = { front: 'Add front cover photo', spine: 'Add spine photo', back: 'Add back cover photo' };
const angles = { front: 24, spine: 90, back: 180 };

export function bookModel(book: Book) {
  const urls = new Map<Face, string>();
  const panels = new Map<Face, HTMLElement>();
  const switches = new Map<Face, HTMLButtonElement>();
  const availableFaces = new Set<Face>();
  const shelfFaces: Partial<Record<Face, string>> = {};
  const model = h('div', { class: 'book-model' });
  model.style.setProperty('--page-strips', String(paperSegments));
  const paperCanvas = h('canvas', { width: 360, height: 540 });
  const paperContext = paperCanvas.getContext('2d');
  if (paperContext) {
    paperContext.fillStyle = 'rgba(54, 48, 42, .29)';
    drawPageText(paperContext, 12);
    model.style.setProperty('--page-print', `url("${paperCanvas.toDataURL()}")`);
  }
  const stage = h('div', { class: 'book-stage', 'aria-hidden': 'true' }, model);
  const picker = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
  const message = h('p', { class: 'book-model-message muted', role: 'status' });
  let selected: Face = 'front';
  let photoFace: Face = 'front';
  const action = h('button', { class: 'link book-photo-action', onclick: () => {
    photoFace = selected;
    picker.click();
  } });
  const hint = h('p', { class: 'book-model-hint muted' });
  let saving = false;
  let disposed = false;
  let checkingShelf = true;
  let dims = book.dims;
  stage.style.setProperty('--height', '220px');
  const motion = bookMotion(stage, model, angles.front, (yaw) => {
    const distance = (target: number) => Math.abs(((yaw - target) % 360 + 540) % 360 - 180);
    const nearest = faces.reduce((closest, face) => distance(angles[face]) < distance(angles[closest]) ? face : closest);
    if (nearest !== selected) {
      selected = nearest;
      refreshControls();
    }
  });

  function select(face: Face) {
    selected = face;
    motion.face(angles[face]);
    message.textContent = '';
    refreshControls();
  }

  function refreshControls() {
    for (const [face, button] of switches) {
      const missing = !checkingShelf && !availableFaces.has(face);
      button.setAttribute('aria-pressed', String(face === selected));
      button.setAttribute('aria-label', missing ? t('{face}, photo missing', { face: t(labels[face]) }) : t(labels[face]));
      button.dataset.missing = String(missing);
    }
    const available = availableFaces.has(selected);
    const checking = checkingShelf && !available;
    action.textContent = saving ? t('Saving photo…') : checking ? t('Checking for a photo…')
      : available ? t('Replace photo') : t(addLabels[selected]);
    action.disabled = saving || checking;
    hint.textContent = available || checking ? t('Drag to turn the book.') : t('Hold the book upright and fill the frame.');
  }

  function setFace(face: Face) {
    const panel = panels.get(face)!;
    const fallback = face === 'front'
      ? h('strong', { class: 'book-cover-title' }, book.title)
      : h('span', {}, face === 'spine' ? book.title : t('Back cover'));
    panel.replaceChildren(fallback);
    const old = urls.get(face);
    if (old) URL.revokeObjectURL(old);
    const photo = book.coverPhotos?.[face];
    if (photo) urls.set(face, URL.createObjectURL(photo));
    else urls.delete(face);
    const shelfSrc = shelfFaces[face];
    const sources = [...new Set([urls.get(face), shelfSrc, face === 'front' ? book.cover : undefined])].filter(Boolean);
    function tryNext() {
      const src = sources.shift();
      if (!src) {
        availableFaces.delete(face);
        return;
      }
      availableFaces.add(face);
      const image = h('img', { class: src === shelfSrc ? 'shelf-artwork' : '', alt: '', draggable: false });
      image.addEventListener('load', () => {
        if (!disposed && image.parentNode === panel && face === 'front' && !dims?.width && image.naturalHeight) {
          stage.style.setProperty('--width-ratio', String(clamp(image.naturalWidth / image.naturalHeight, .35, 1.5)));
        }
      });
      image.addEventListener('error', () => {
        if (disposed || image.parentNode !== panel) return;
        image.remove();
        tryNext();
        refreshControls();
      });
      image.src = src;
      panel.append(image);
    }
    tryNext();
  }

  function sizeBook() {
    if (!dims || dims.height <= 0) return;
    if (dims.width > 0) stage.style.setProperty('--width-ratio', String(clamp(dims.width / dims.height, .35, 1.5)));
    if (dims.thickness > 0) stage.style.setProperty('--depth-ratio', String(clamp(dims.thickness / dims.height, .025, .45)));
  }
  sizeBook();
  stage.dataset.binding = book.format ?? '';
  if (book.color && /^#[0-9a-f]{6}$/i.test(book.color)) stage.style.setProperty('--cover-color', book.color);

  for (const face of faces) {
    const panel = h('div', { class: 'book-face book-face-' + face });
    panels.set(face, panel);
    if (face === 'spine') model.append(panel);
    else model.append(h('div', { class: 'book-cover-hinge book-side-' + face },
      panel, h('div', { class: 'book-cover-lining' }),
      ['head', 'tail', 'fore', 'spine'].map((edge) => h('div', { class: 'book-board-edge book-board-' + edge }))));
    setFace(face);
    switches.set(face, h('button', { class: 'seg', onclick: () => {
      const alreadySelected = selected === face;
      select(face);
      if (alreadySelected && !checkingShelf && !availableFaces.has(face) && !saving) {
        photoFace = face;
        picker.click();
      }
    } }, t(labels[face])));
  }
  model.append(h('div', { class: 'book-paper-block' },
    ['front', 'back', 'fore', 'head', 'tail'].map((edge) => h('div', { class: 'book-paper-face book-paper-' + edge }))));
  for (const side of coverSides) {
    for (let i = paperLeaves.length - 1; i >= 0; i--) {
      const leaf = h('div', {
        class: 'book-leaf book-side-' + side, 'data-leaf': i,
        style: `--leaf-angle:var(--leaf-${side}-${i});--leaf-curl:var(--curl-${side}-${i});--leaf-index:${i};--leaf-depth:${paperLeaves[i].depth}`,
      });
      let hinge = leaf;
      for (let segment = 0; segment < paperSegments; segment++) {
        const strip = h('div', { class: 'book-leaf-strip', style: `--strip-index:${segment}` });
        hinge.append(strip);
        hinge = strip;
      }
      model.append(leaf);
    }
  }

  picker.addEventListener('change', async () => {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file || saving) return;
    const face = photoFace;
    saving = true;
    message.textContent = '';
    refreshControls();
    try {
      const photo = await resizePhoto(file);
      const saved = await updateBook(book.isbn13, (current) => ({
        ...current, coverPhotos: { ...current.coverPhotos, [face]: photo },
        ...(face === 'front' ? { color: undefined } : {}),   // read again from the new cover
      }));
      if (!saved) throw new Error('Missing book');
      if (!disposed) {
        book.coverPhotos = { ...book.coverPhotos, [face]: photo };
        setFace(face);
        message.textContent = t('Photo saved.');
      }
    } catch {
      if (!disposed) message.textContent = t('Couldn’t save this photo. Try taking it again.');
    } finally {
      saving = false;
      if (!disposed) refreshControls();
    }
  });

  refreshControls();
  void shelfArtwork(book.isbn13).then((artwork) => {
    if (disposed) return;
    checkingShelf = false;
    if (artwork) {
      dims ??= artwork.dimensions_mm;
      if (!book.format && (artwork.format === 'hardcover' || artwork.format === 'paperback')) {
        stage.dataset.binding = artwork.format;
        if (book.format !== artwork.format) {
          const format = artwork.format;
          void updateBook(book.isbn13, (current) => ({ ...current, format })).catch(() => {});
        }
      }
      sizeBook();
      Object.assign(shelfFaces, {
        front: artwork.cover_image, spine: artwork.spine_image, back: artwork.back_cover_image,
      });
      for (const face of faces) {
        if (shelfFaces[face] && !book.coverPhotos?.[face]) setFace(face);
      }
    }
    refreshControls();
  });
  const sheet = h('dialog', { class: 'book-photo-sheet', 'aria-label': t('Book photos') },
    h('header', {}, h('strong', {}, t('Book photos')), h('button', { class: 'round', 'aria-label': t('Close'), onclick: () => sheet.close() }, icon('close'))),
    h('div', { class: 'segs book-face-switch', role: 'group', 'aria-label': t('Book faces') }, [...switches.values()]),
    action, hint, message);
  const element = h('section', { class: 'book-viewer', 'aria-label': t('3D book') }, stage,
    h('button', { class: 'round book-photos', 'aria-label': t('Book photos'), onclick: () => { if (sheet.open) { sheet.close(); return; } sheet.show(); sheet.addEventListener('close', openLayer(() => sheet.close()), { once: true }); } }, icon('photo')),
    picker, sheet);
  return { element, dispose: () => {
    disposed = true;
    motion.dispose();
    for (const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
  } };
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

async function resizePhoto(file: File): Promise<Blob> {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const canvas = document.createElement('canvas');
  try {
    const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  } finally {
    image.close();
  }
  return new Promise((resolve, reject) => canvas.toBlob((blob) => {
    if (blob) resolve(blob);
    else reject(new Error('Photo encoding failed'));
  }, 'image/jpeg', .88));
}
