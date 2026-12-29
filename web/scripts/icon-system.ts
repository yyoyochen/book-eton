import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { glyphs, iconMarkup } from '../src/icons.ts';

const labels: Record<keyof typeof glyphs, string> = {
  camera: 'Camera',
  library: 'Library',
  tabs: 'Quotes',
  settings: 'Settings',
  photo: 'Use a photo',
  light: 'Light',
  back: 'Back / Retake',
  list: 'List view',
  tiles: 'Tile view',
  more: 'Book actions',
  close: 'Close',
  saved: 'Saved',
  shutter: 'Read page',
};

function control(id: string, label: string, min: number, max: number, step: number, value: number, unit = '') {
  const limits = `min="${min}" max="${max}" step="${step}" value="${value}"`;
  return `<div class="control">
    <label for="${id}">${label}</label>
    <input id="${id}" type="range" ${limits}>
    <div class="exact-value"><input type="number" ${limits} data-range="${id}" aria-label="${label} value">${unit}</div>
  </div>`;
}

type ShapeControl = [id: string, label: string, min: number, max: number, step: number, value: number];
const shapes: Record<keyof typeof glyphs, ShapeControl[]> = {
  camera: [
    ['camera-lens', 'Lens radius', 2.5, 5.5, .1, 4.5],
    ['camera-lens-y', 'Lens position', 12, 14.5, .1, 13.5],
  ],
  library: [
    ['page-gap', 'Page gap', 0, 1.8, .05, .65],
    ['page-spread', 'Page spread', 65, 108, 1, 105],
  ],
  tabs: [
    ['corner', 'Top corners', 0, 6, .1, 2],
    ['shoulder', 'Shoulders', 0, 3, .05, 1.15],
    ['tip-depth', 'Tip depth', 3, 10, .1, 6.9],
    ['tip-roundness', 'Tip roundness', 0, 4, .01, 1.33],
  ],
  settings: [
    ['gear-teeth', 'Teeth', 4, 10, 1, 6],
    ['gear-width', 'Tooth width', 2, 7.5, .1, 5.4],
    ['gear-reach', 'Tooth reach', 8.7, 11.8, .1, 10.5],
    ['gear-roundness', 'Tooth roundness', 0, 3.5, .05, 2.35],
    ['gear-body', 'Body radius', 6.4, 9.4, .1, 8.4],
    ['gear-hole', 'Hole radius', 1.4, 5.8, .1, 2.9],
  ],
  photo: [
    ['photo-corners', 'Frame corners', 0, 5, .1, 3],
    ['photo-sun', 'Sun size', .5, 2.8, .1, 2],
    ['photo-sun-x', 'Sun position', 6.5, 15.5, .1, 8.5],
  ],
  light: [
    ['bolt-weight', 'Bolt weight', 0, 2.5, .1, 1.4],
    ['bolt-lean', 'Bolt lean', -15, 15, .5, 0],
  ],
  back: [
    ['back-weight', 'Chevron weight', 0, 1.8, .1, .8],
    ['back-opening', 'Chevron opening', 60, 125, 1, 100],
  ],
  list: [
    ['list-square', 'Square size', 3, 8, .1, 5],
    ['list-corner', 'Square corners', 0, 4, .05, 1.5],
    ['list-gap', 'Square to line gap', 0, 6, .05, .8],
    ['list-end', 'Line end', 14, 23, .1, 22.2],
    ['list-weight', 'Line thickness', .8, 5, .05, 2.4],
    ['list-round', 'Line roundness', 0, 100, 1, 100],
    ['list-rows', 'Row spacing', 6, 15, .1, 11],
  ],
  tiles: [
    ['tiles-count', 'Tiles per row', 2, 3, 1, 2],
    ['tiles-gap', 'Tile gap', .5, 8, .05, 4],
    ['tiles-corner', 'Tile corners', 0, 4.5, .05, 1.5],
  ],
  more: [
    ['dot-size', 'Dot radius', .75, 3.5, .05, 2.35],
    ['dot-spacing', 'Dot spacing', 4, 8.5, .1, 7],
  ],
  close: [
    ['close-weight', 'Stroke width', 1, 5.5, .1, 2.9],
    ['close-span', 'Arm length', 3, 8, .1, 5.4],
  ],
  saved: [
    ['check-weight', 'Stroke width', 1, 5.5, .1, 3.4],
    ['check-tail', 'Short arm', 2, 7, .1, 4.8],
    ['check-reach', 'Long arm', 5, 11.5, .1, 9.5],
  ],
  shutter: [
    ['ring-radius', 'Outer ring radius', 8, 11.2, .05, 10.7],
    ['ring-weight', 'Ring thickness', .5, 2.5, .05, 1.25],
    ['ring-gap', 'Center gap', 0, 3, .025, .625],
  ],
};

// Compare icons that actually share a surface. The shutter and saved check
// have separate roles and keep their in-app rendering sizes.
const peers: (keyof typeof glyphs)[][] = [
  ['camera', 'library', 'tabs', 'settings', 'photo', 'light'],
  ['back', 'more', 'close'],
  ['list', 'tiles'],
  ['saved'],
  ['shutter'],
];

function iconSystemPage(version: string) {
  const names = Object.keys(glyphs) as (keyof typeof glyphs)[];
  const options = names.map((name) => `<option value="${name}">${labels[name]}</option>`);
  const parser = readFileSync(new URL('../src/icon-shapes.js', import.meta.url), 'utf8').replace('export function', 'function');
  const editor = readFileSync(new URL('./icon-editor.js', import.meta.url), 'utf8');
  const comparisons = peers.map((group) => `<div class="weight-row" data-weight-group="${group.join(' ')}" hidden>
    <figure class="weight-item" data-weight-draft><div class="weight-sample"></div><figcaption>Draft</figcaption></figure>
    ${group.map((name) => `<figure class="weight-item" data-weight-icon="${name}"><div class="weight-sample">${iconMarkup(name)}</div><figcaption>${labels[name]}</figcaption></figure>`).join('')}
  </div>`);
  const cards = names.map((name) => {
    const glyph = iconMarkup(name);
    const samples = name === 'shutter'
      ? `<span class="shutter" aria-label="Normal">${glyph}</span><span class="shutter ready" aria-label="Flag detected">${glyph}</span>`
      : `<span class="light">${glyph}</span><span class="dark">${glyph}</span>`;
    const detail = name === 'camera' ? '<p class="detail">Persistent navigation concept</p>' : name === 'tabs' ? '<p class="detail">Rounded, downward-pointing adhesive flag</p>' : '';
    return `<article id="${name}"><div class="samples">${samples}</div><h2>${labels[name]}</h2>${detail}<button type="button" class="edit-icon" data-edit-icon="${name}" aria-label="Edit ${labels[name]}">Edit</button></article>`;
  });
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>book-scan icon system</title>
<style>
  * { box-sizing: border-box; }
  body { max-width: 960px; margin: auto; padding: 24px; background: #ecebe4; color: #1a1a18; font: 16px system-ui; }
  header { display: flex; gap: 14px; align-items: center; margin-bottom: 22px; }
  h1 { margin: 0; font-size: clamp(22px, 5vw, 34px); }
  p { margin: 3px 0 0; color: #55554f; }
  main { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 155px), 1fr)); gap: 12px; }
  article { padding: 10px; border: 1px solid #d5d3c8; border-radius: 8px; background: #fffdf8; }
  article:target { outline: 2px solid #55554f; outline-offset: 2px; }
  .detail { margin: 0 2px; font-size: 13px; }
  h2 { margin: 8px 2px 2px; font-size: 15px; }
  .samples { height: 80px; display: flex; gap: 8px; justify-content: center; align-items: center; background: #ecebe4; border-radius: 5px; }
  .samples span { width: 44px; height: 44px; display: grid; place-items: center; border-radius: 50%; }
  .light { background: #fffdf8; border: 1px solid #d5d3c8; }
  .dark, .shutter { background: #1a1a18; color: white; }
  .samples .shutter { width: 52px; height: 52px; border-radius: 5px; }
  .shutter .icon { width: 44px; height: 44px; }
  .shutter-fill { fill-opacity: .45; }
  .ready .shutter-fill { fill-opacity: 1; }
  button, select, textarea { font: inherit; color: inherit; }
  button, select { min-height: 40px; border: 1px solid #b6b1a6; border-radius: 6px; background: #fffdf8; padding: 6px 12px; }
  button { cursor: pointer; }
  button:disabled { opacity: .5; cursor: default; }
  .edit-icon { margin-top: 6px; min-height: 32px; font-size: 13px; }
  #icon-editor { margin-bottom: 24px; padding: 16px; border: 1px solid #d5d3c8; border-radius: 8px; background: #fffdf8; }
  #icon-editor h2 { margin: 0 0 12px; font-size: 20px; }
  .editor-layout { display: grid; grid-template-columns: minmax(180px, 1fr) minmax(0, 2fr); gap: 16px; }
  .editor-label { display: block; font-size: 14px; font-weight: 600; margin: 0 0 5px; }
  #icon-choice { width: 100%; }
  #draft-preview { margin-top: 10px; }
  #draft-preview { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; height: auto; padding: 10px; justify-items: center; }
  #draft-preview .draft-large { grid-column: 1 / -1; width: 100%; max-width: 210px; height: auto; aspect-ratio: 1; border-radius: 20%; }
  #draft-preview .draft-large svg { width: 60%; height: 60%; }
  .draft-shutter .draft-sample { background: #1a1a18; color: #fff; }
  fieldset.adjustments { min-width: 0; margin: 0 0 14px; padding: 5px 12px 10px; border: 1px solid #d5d3c8; border-radius: 6px; }
  .adjustments legend { padding: 0 6px; font-size: 14px; font-weight: 600; }
  .control { display: grid; grid-template-columns: minmax(75px, 1fr) minmax(45px, 2fr) 82px; align-items: center; gap: 8px; min-height: 36px; }
  .control label { font-size: 14px; }
  .control input[type="range"] { width: 100%; margin: 0; accent-color: #1a1a18; }
  .exact-value { display: grid; grid-template-columns: 1fr 10px; gap: 3px; align-items: center; color: #55554f; font-size: 13px; }
  .exact-value input { width: 100%; min-width: 0; padding: 4px; border: 1px solid #b6b1a6; border-radius: 4px; font: inherit; font-variant-numeric: tabular-nums; color: #1a1a18; background: #fffdf8; }
  [hidden] { display: none !important; }
  #icon-source { width: 100%; min-height: 110px; resize: vertical; border: 1px solid #b6b1a6; border-radius: 6px; padding: 8px; font: 13px/1.5 ui-monospace, monospace; }
  #icon-source[aria-invalid="true"] { border-color: #9d2d21; }
  .weight-check { margin-top: 14px; }
  .weight-heading { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px; }
  #icon-editor .weight-heading h3 { margin: 0; font-size: 15px; }
  .weight-heading label { font-size: 13px; }
  .weight-row { display: flex; flex-wrap: wrap; gap: 8px; padding: 10px; margin-top: 6px; border-radius: 5px; background: #ecebe4; color: #1a1a18; }
  .weight-row.on-dark { background: #1a1a18; color: #fff; }
  .weight-item { margin: 0; min-width: 54px; text-align: center; font-size: 11px; }
  .weight-item figcaption { margin-top: 4px; }
  .weight-sample { width: 44px; height: 44px; margin: auto; display: grid; place-items: center; border: 1px solid #7775; border-radius: 50%; }
  [data-weight-draft] .weight-sample { outline: 1px dashed currentColor; outline-offset: 2px; }
  [data-weight-group="saved"] .weight-sample svg { width: 16px; height: 16px; }
  [data-weight-group="shutter"] .weight-sample, [data-weight-group="shutter"] .weight-sample svg { width: 76px; height: 76px; }
  .editor-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
  #save-icon { background: #1a1a18; border-color: #1a1a18; color: #fff; }
  #icon-message { min-height: 1.4em; margin-top: 6px; font-size: 13px; }
  @media (max-width: 540px) {
    body { padding: 14px; }
    .editor-layout { grid-template-columns: minmax(0, 1fr); }
  }
</style>
<header><img src="./favicon.svg" width="60" height="60" alt="Book-scan favicon">
<div><h1>book-scan icon system</h1><p>Build ${version}</p></div></header>
<section id="icon-editor" aria-labelledby="editor-heading">
<h2 id="editor-heading">Icon editor</h2>
<div class="editor-layout">
  <div>
    <label class="editor-label" for="icon-choice">Icon</label>
    <select id="icon-choice">${options.join('')}</select>
    <div id="variant-picker" hidden>
      <label class="editor-label" for="icon-variant">Variation</label>
      <select id="icon-variant"></select>
    </div>
    <div class="samples" id="draft-preview" aria-label="Draft preview">
      <span class="light draft-sample draft-large" aria-label="Enlarged preview"></span>
      <span class="light draft-sample" aria-label="On light background"></span>
      <span class="dark draft-sample ready" aria-label="On dark background"></span>
    </div>
    <section class="weight-check" aria-labelledby="weight-heading">
      <div class="weight-heading"><h3 id="weight-heading">Visual weight</h3>
        <label><input type="checkbox" id="weight-dark"> Dark background</label>
      </div>
      ${comparisons.join('')}
    </section>
  </div>
  <div>
    <fieldset class="adjustments">
      <legend>Size and position</legend>
      ${control('size', 'Overall size', 25, 175, 1, 100, '%')}
      ${control('width', 'Width', 25, 175, .5, 100, '%')}
      ${control('length', 'Length', 25, 175, .5, 100, '%')}
      ${control('angle', 'Rotation', -180, 180, .5, 0, '°')}
      ${control('x', 'Left / right', -8, 8, .05, 0)}
      ${control('y', 'Up / down', -8, 8, .05, 0)}
    </fieldset>
    <div id="icon-shapes">
      ${names.map((name) => `<fieldset class="adjustments" data-icon-shape="${name}" hidden>
        <legend>${labels[name]} shape</legend>
        ${shapes[name].map((setting) => control(...setting)).join('')}
      </fieldset>`).join('')}
      <fieldset class="adjustments" data-variant-shape="closed" hidden>
        <legend>Closed book shape</legend>
        ${control('closed-spine', 'Spine thickness', 1, 4, .1, 2)}
        ${control('closed-round', 'Corner roundness', .2, 3, .1, 1.5)}
        ${control('closed-page', 'Page gap', 1, 4, .1, 2.4)}
      </fieldset>
      <fieldset class="adjustments" data-variant-shape="stack" hidden>
        <legend>Stacked books shape</legend>
        ${control('stack-gap', 'Gap', 1, 5, .1, 2.2)}
        ${control('stack-round', 'Corners', 0, 3, .1, 1.5)}
        ${control('stack-line', 'Page line', 1, 3, .1, 1.4)}
      </fieldset>
      <fieldset class="adjustments" data-variant-shape="quote-soft" hidden>
        <legend>Rounded quotation marks</legend>
        ${control('soft-gap', 'Mark spacing', 0, 5, .1, 2)}
        ${control('soft-body', 'Body fullness', 2.3, 4.8, .1, 3.6)}
        ${control('soft-tip', 'Stem reach', 1, 5, .1, 3)}
      </fieldset>
      <fieldset class="adjustments" data-variant-shape="quote-bold" hidden>
        <legend>Bold quotation marks</legend>
        ${control('bold-gap', 'Mark spacing', 0, 5, .1, 2)}
        ${control('bold-body', 'Body fullness', 2.3, 4.8, .1, 3.6)}
        ${control('bold-tip', 'Stem reach', 1, 5, .1, 3)}
      </fieldset>
      <fieldset class="adjustments" data-variant-shape="bookmark" hidden>
        <legend>Bookmark shape</legend>
        ${control('bookmark-width', 'Width', 8, 18, .1, 13)}
        ${control('bookmark-corner', 'Corner roundness', 0, 3, .1, 1.2)}
        ${control('bookmark-notch', 'Notch depth', 1, 8, .1, 4)}
        ${control('bookmark-tip', 'Tip roundness', 0, 2, .1, .7)}
      </fieldset>
      <p class="detail" id="shape-help" hidden>Shape sliders are paused for custom SVG. Reset to build to use them again.</p>
    </div>
    <label class="editor-label" for="icon-source">SVG shapes</label>
    <textarea id="icon-source" spellcheck="false" aria-describedby="editor-help"></textarea>
    <p id="editor-help" class="detail">Edit shapes on the 24 × 24 grid. Save to app applies your draft; Download SVG keeps a separate copy.</p>
    <div class="editor-actions">
      <button type="button" id="save-icon">Save to app</button>
      <button type="button" id="download-icon">Download SVG</button>
      <button type="button" id="reset-icon">Reset to build</button>
    </div>
    <p id="icon-message" role="status"></p>
    <p id="apply-message" role="status"></p>
    <p id="concept-save-help" class="detail" hidden>The Camera shortcut is available in the navigation preview. You can edit and export its icon here.</p>
    <p id="file-save-help" hidden><a href="http://127.0.0.1:8420/capture/icon-system.html#icon-editor">Open the served icon editor</a> to save to the app.</p>
  </div>
</div>
</section>
<main aria-label="Icons in this build">${cards.join('\n')}</main>
<script>${parser}
${editor}</script>
</html>`;
}

export function iconSystem(version: string): Plugin {
  return {
    name: 'book-scan-icon-system',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== '/icon-system.html') return next();
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(iconSystemPage(version));
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'icon-system.html', source: iconSystemPage(version) });
    },
  };
}
