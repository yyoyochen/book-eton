import { getBook, getPassage, putBook, putPhoto, savePassage, type Book } from '../db';
import type { Line } from '../passage';
import type { PageResult } from '../pipeline';

const isbn13 = '9780000000002';
const title = 'A Place to Return';
const slug = 'a-place-to-return';
const colour = { hex: '#d38a9c', name: 'pink' };
const linesOfText = [
  'The room was quiet in the early light.',
  'A folded corner held the page open.',
  '',
  'A flag marks where a thought begins.',
  'When we return, we can start again.',
  '書籤標記思緒開始的地方。',
  'I read those lines a second time.',
  'The book felt familiar in my hands.',
  'The words still had room to surprise.',
];
const quote = linesOfText.slice(3, 6).join(' ');
const flagLine = 3;
const page = 42;
const photoId = 'design-studio-sample';
const sampleBarcode = [[385, 512], [500, 512], [500, 550], [385, 550]] as const;

function canvas(width: number, height: number) {
  const el = document.createElement('canvas');
  el.width = width;
  el.height = height;
  return el.getContext('2d')!;
}

function coverArt(first = 'A Place', second = 'to Return', author = 'Meredith Lin', color = '#304633') {
  const g = canvas(230, 328);
  g.fillStyle = color;
  g.fillRect(0, 0, 230, 328);
  g.strokeStyle = '#ced9ac';
  g.strokeRect(17, 17, 196, 294);
  g.fillStyle = '#fff5d6';
  g.font = '28px Georgia';
  g.fillText(first, 39, 112);
  g.fillText(second, 39, 146);
  g.font = '16px system-ui';
  g.fillText(author, 39, 254);
  return g.canvas.toDataURL();
}

function samplePage() {
  const g = canvas(560, 620);
  const { width, height } = g.canvas;
  g.fillStyle = '#e6dbc4';
  g.fillRect(0, 0, width, height);
  g.fillStyle = '#faf2df';
  g.fillRect(15, 16, width - 30, height - 32);
  g.fillStyle = '#302b25';
  g.font = 'bold 30px Georgia';
  g.fillText(title, 40, 92);
  g.font = '23px Georgia';
  const lines: Line[] = [];
  for (const [index, text] of linesOfText.entries()) {
    if (!text) continue;
    const y = 135 + index * 37;
    let x = 40;
    const words: NonNullable<Line['words']> = [];
    for (const word of text.split(' ')) {
      g.fillText(word, x, y);
      const end = x + g.measureText(word).width;
      words.push({ text: word, conf: word === 'surprise.' ? .5 : .99, box: [x / width, (y - 22) / height, end / width, (y + 4) / height] });
      x = end + g.measureText(' ').width;
    }
    lines.push({ text, words, conf: .99, block: 0, box: [40 / width, (y - 22) / height, words.at(-1)!.box[2], (y + 4) / height] });
  }
  g.fillText(String(page), 40, 558);
  const targetLine = lines.findIndex((line) => line.text === linesOfText[flagLine]);
  const [,, end, bottom] = lines[targetLine].box;
  const x = end * width - 7, y = bottom * height - 12;
  g.fillStyle = colour.hex;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + 24, y - 12);
  g.lineTo(width, y - 12);
  g.lineTo(width, y + 12);
  g.lineTo(x + 24, y + 12);
  g.closePath();
  g.fill();
  const photo = g.getImageData(0, 0, width, height);
  const result: PageResult = {
    upright: photo, view: photo, quarter: 0, lines, pages: [page], page, ocrConf: .99,
    targets: [{
      flag: { tip: [x / width, y / height], axis: [-1, 0], area: (width - x - 12) * 24,
        width: 24, owned: true, hue: 345, hex: colour.hex, bbox: [x, y - 12, width, y + 12], shape: 'arrow' },
      colour, lineIdx: targetLine, page,
      proposal: { column: lines.map((_, index) => index), start: [targetLine, 0],
        end: [targetLine + 2, lines[targetLine + 2].words!.length - 1], text: quote },
    }],
  };

  // The camera's production barcode painter traces these corners on the sample poster.
  const [[left, top], [right], , [, bottomY]] = sampleBarcode;
  g.fillStyle = '#fff';
  g.fillRect(left, top, right - left, bottomY - top);
  g.fillStyle = '#282522';
  for (let x = left + 5, i = 0; x < right - 7; x += 5, i++) {
    g.fillRect(x, top + 5, i % 3 === 0 ? 3 : 1, bottomY - top - 10);
  }
  return { result, photo: { data: photo.data, width, height, channels: 4 as const }, poster: g.canvas.toDataURL() };
}

export async function loadPreviewSample() {
  const sample = samplePage();
  const book: Book = {
    isbn13, title, author: 'Meredith Lin 林美', cover: coverArt(), lang: 'eng', slug, source: 'manual',
    scannedAt: '2026-12-14T00:00:00Z', exported: false, dims: { height: 208, width: 138, thickness: 18 },
  };
  if (!(await getBook(isbn13))) await putBook(book);
  // Isolated sample groups for trying the Library filters without personal books.
  for (const [isbn, first, second, author, color, tags] of [
    ['9780000000019', 'Field', 'Notes', 'Ada Yu', '#884028', ['Nature', 'Essays']],
    ['9780000000026', 'The Tidal', 'Garden', 'Ren Park', '#285268', ['Nature']],
    ['9780000000033', 'Small', 'Hours', 'Leo Bell', '#463961', ['Essays']],
  ] as const) {
    if (!(await getBook(isbn))) await putBook({
      ...book, isbn13: isbn, title: first + ' ' + second, author, slug: first.toLowerCase().replace(' ', '-'),
      cover: coverArt(first, second, author, color), dims: undefined, tags: [...tags], scannedAt: '2026-12-12T00:00:00Z',
    });
  }
  const id = slug + '-p42-01';
  if ((await getPassage(id))?.quote !== quote) {
    const { upright } = sample.result;
    const g = canvas(upright.width, upright.height);
    g.putImageData(new ImageData(upright.data, upright.width, upright.height), 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => g.canvas.toBlob(resolve, 'image/jpeg'));
    if (blob) await putPhoto({ id: photoId, isbn13, page, blob, exported: false });
    await savePassage({
      id, isbn13, page, quote, pointsAt: linesOfText[flagLine], flagType: 'arrow-overlay', colour,
      countOnPage: 1, confidence: .99, rationale: 'Design Studio sample', photoId,
      savedAt: '2026-12-14T00:01:00Z', exported: false,
    });
  }
  return {
    ...sample, book,
    corners: sampleBarcode.map(([x, y]) => ({ x: x / sample.photo.width, y: y / sample.photo.height })),
  };
}

export type PreviewSample = Awaited<ReturnType<typeof loadPreviewSample>>;
