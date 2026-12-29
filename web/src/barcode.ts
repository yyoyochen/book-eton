// EAN-13 reading: Chrome's built-in BarcodeDetector when the phone has it,
// otherwise the ZXing WebAssembly ponyfill, served from this site.
export interface Barcode {
  rawValue: string;
  cornerPoints: { x: number; y: number }[];
}

type Detector = { detect(src: ImageBitmapSource): Promise<Barcode[]> };

let det: Promise<Detector> | null = null;

export function barcodeDetector(): Promise<Detector> {
  det ??= (async () => {
    const Native = (globalThis as any).BarcodeDetector;
    if (Native) {
      try {
        const formats: string[] = await Native.getSupportedFormats();
        if (formats.includes('ean_13')) return new Native({ formats: ['ean_13'] });
      } catch { /* fall through */ }
    }
    const mod = await import('barcode-detector/ponyfill');
    mod.prepareZXingModule({
      overrides: {
        locateFile: (path: string, prefix: string) =>
          path.endsWith('.wasm') ? new URL(`zxing/${path}`, document.baseURI).href : prefix + path,
      },
    });
    return new mod.BarcodeDetector({ formats: ['ean_13'] }) as unknown as Detector;
  })();
  return det;
}
