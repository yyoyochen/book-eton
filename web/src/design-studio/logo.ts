import { color, download, fieldControl, get, isFieldValue, range, readDraft, saveDraft } from './fields';

const storageKey = 'book-scan.design-studio.logo.v1';
const fields = [
  color('logo-background', 'Background'), color('logo-ink', 'Mark'), color('logo-detail', 'Letter and tabs'),
  range('logo-scale', 'Mark size', 50, 140, 1, '%'), range('logo-x', 'Left / right', -20, 20, 1),
  range('logo-y', 'Up / down', -20, 20, 1),
];

export async function initLogo() {
  const status = get('logo-status');
  const controls = get('logo-fields');
  const reset = get<HTMLButtonElement>('reset-logo');
  const exportLogo = get<HTMLButtonElement>('export-logo');
  const format = get<HTMLSelectElement>('logo-format');
  const logoUrl = new URL('./favicon.svg', location.href);
  let source: Element;
  try {
    const response = await fetch(logoUrl);
    if (!response.ok) throw new Error('Missing favicon');
    source = new DOMParser().parseFromString(await response.text(), 'image/svg+xml').documentElement;
    if (source.localName !== 'svg' || !source.querySelector('rect') || !source.querySelector('polygon') || !source.querySelector('path')) {
      throw new Error('Invalid logo source');
    }
  } catch {
    status.textContent = 'The shipped logo could not be loaded. Reload the page to try again.';
    return;
  }

  const background = source.querySelector('rect')!;
  const polygon = source.querySelector('polygon')!;
  const detail = source.querySelector('path')!;
  const initial: Record<string, string> = {
    'logo-background': background.getAttribute('fill')!,
    'logo-ink': polygon.getAttribute('fill')!,
    'logo-detail': detail.getAttribute('fill')!,
    'logo-scale': '100%', 'logo-x': '0', 'logo-y': '0',
  };
  const values = { ...initial };
  const stored = readDraft(storageKey);
  for (const field of fields) {
    const value = stored[field.key];
    if (isFieldValue(field, value)) values[field.key] = value;
  }

  function svg(maskable: boolean) {
    const image = source.cloneNode(true) as Element;
    // A modified SVG no longer matches the signature in the shipped asset.
    image.querySelector('metadata')?.remove();
    image.removeAttribute('xmlns:c2pa');
    const backdrop = image.querySelector('rect')!;
    backdrop.setAttribute('fill', values['logo-background']);
    const mark = image.querySelector('g')!;
    const body = mark.querySelector('polygon')!;
    body.setAttribute('fill', values['logo-ink']);
    body.setAttribute('stroke', values['logo-ink']);
    for (const shape of mark.querySelectorAll('path, rect')) shape.setAttribute('fill', values['logo-detail']);

    const x = Number(values['logo-x']);
    const y = Number(values['logo-y']);
    const scale = parseFloat(values['logo-scale']) / 100;
    // The current mark fits inside a 44-unit circle. A maskable tile has a 40-unit safe radius.
    const fit = maskable ? Math.min(1, 39.5 / (44 * scale + Math.hypot(x, y))) : 1;
    const transform = `translate(${50 + x * fit} ${50 + y * fit}) scale(${scale * fit}) translate(-50 -50)`;
    mark.setAttribute('transform', transform + ' ' + (mark.getAttribute('transform') ?? ''));
    return new XMLSerializer().serializeToString(image);
  }
  const svgUrl = (code: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(code);
  function render() {
    const urls = { regular: svgUrl(svg(false)), maskable: svgUrl(svg(true)) };
    for (const img of document.querySelectorAll<HTMLImageElement>('img[data-logo]')) {
      img.src = img.dataset.logo === 'maskable' ? urls.maskable : urls.regular;
    }
  }
  function renderControls() {
    controls.replaceChildren();
    controls.className = 'control-group';
    for (const field of fields) controls.append(fieldControl(field, values[field.key], initial[field.key], (value) => {
      values[field.key] = value;
      render();
      saveDraft(storageKey, values, status);
    }));
  }
  reset.onclick = () => {
    Object.assign(values, initial);
    renderControls();
    render();
    saveDraft(storageKey, values, status);
  };
  exportLogo.onclick = async () => {
    const selected = format.value;
    const maskable = selected === 'maskable';
    const code = svg(maskable);
    if (selected === 'svg') {
      download(new Blob([code], { type: 'image/svg+xml' }), 'favicon.svg');
    } else {
      exportLogo.disabled = true;
      try {
        const img = new Image();
        img.src = svgUrl(code);
        await img.decode();
        const size = maskable ? 512 : Number(selected);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        canvas.getContext('2d')!.drawImage(img, 0, 0, size, size);
        const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (!png) throw new Error('PNG encoding failed');
        const filename = maskable ? 'icon-maskable-512.png' : size === 32 ? 'favicon-32.png' : size === 180 ? 'apple-touch-icon-180.png' : `icon-${size}.png`;
        download(png, filename);
      } catch {
        status.textContent = 'Could not export the PNG. Try downloading the SVG.';
        return;
      } finally {
        exportLogo.disabled = false;
      }
    }
    status.textContent = 'Downloaded the logo draft.';
  };
  renderControls();
  render();
  exportLogo.disabled = reset.disabled = false;
  status.textContent = Object.keys(stored).length ? 'Restored the logo draft from this browser.' : 'Logo drafts are saved in this browser.';
}
