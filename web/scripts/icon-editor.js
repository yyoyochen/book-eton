(() => {
  const editor = document.querySelector('#icon-editor');
  const chooser = editor.querySelector('#icon-choice');
  const source = editor.querySelector('#icon-source');
  const variantPicker = editor.querySelector('#variant-picker');
  const variant = editor.querySelector('#icon-variant');
  const variants = {
    library: [['current', 'Current open book'], ['closed', 'Closed book'], ['stack', 'Stacked books']],
    tabs: [['current', 'Current flag'], ['quote-soft', 'Rounded quotation marks'], ['quote-bold', 'Bold quotation marks'], ['bookmark', 'Bookmark']],
  };
  const message = editor.querySelector('#icon-message');
  const preview = editor.querySelector('#draft-preview');
  const saveButton = editor.querySelector('#save-icon');
  const conceptHelp = editor.querySelector('#concept-save-help');
  const applyMessage = editor.querySelector('#apply-message');
  const served = ['http:', 'https:'].includes(location.protocol);
  const iconAPI = '/api/capture/icons';
  const channel = served && typeof BroadcastChannel === 'function' ? new BroadcastChannel('book-scan.applied-icons') : null;
  const applied = new Map();
  let saving = false;
  editor.querySelector('#file-save-help').hidden = served;
  const download = editor.querySelector('#download-icon');
  const weightRows = [...editor.querySelectorAll('[data-weight-group]')];
  const darkBackground = editor.querySelector('#weight-dark');
  let weightRow;

  function updateWeightPreview(draft) {
    if (!weightRow) return;
    weightRow.classList.toggle('on-dark', darkBackground.checked);
    const sample = weightRow.querySelector('[data-weight-draft] .weight-sample');
    sample.replaceChildren(...(draft ? [draft.cloneNode(true)] : []));
  }
  const sliders = [...editor.querySelectorAll('input[type="range"]')];
  const shapeFields = [...editor.querySelectorAll('[data-icon-shape]')];
  const shapeHelp = editor.querySelector('#shape-help');
  const variantFields = [...editor.querySelectorAll('[data-variant-shape]')];
  const exactValues = new Map([...editor.querySelectorAll('[data-range]')].map((input) => [input.dataset.range, input]));
  const storageKey = 'book-scan.icon-editor.drafts.v1';
  const drafts = new Map();
  const builtIcons = new Map([...document.querySelectorAll('main article')].map((card) => [
    card.id, card.querySelector('svg.icon'),
  ]));
  const built = new Map([...builtIcons].map(([name, svg]) => [name, svg.innerHTML]));
  const shippedTabTransform = document.querySelector('#tabs .icon > g')?.getAttribute('transform');

  try {
    for (const [name, draft] of Object.entries(JSON.parse(localStorage.getItem(storageKey) || '{}'))) {
      if (!built.has(name) || typeof draft?.source !== 'string' || !draft.values) continue;
      const values = Array.isArray(draft.values)
        ? Object.fromEntries(['size', 'angle', 'x', 'y'].map((id, i) => [id, draft.values[i]]))
        : draft.values;
      drafts.set(name, { source: draft.source, values, variant: draft.variant });
    }
  } catch {
    // A blocked local-file storage area still permits session editing and downloads.
  }

  function saveDrafts() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(drafts)));
      return true;
    } catch {
      return false;
    }
  }

  // Build the same 24-unit artwork for both the live preview and SVG download.
  function draw(shapes, { size, width, length, angle, x, y }) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '24');
    svg.setAttribute('height', '24');
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('fill-rule', 'evenodd');
    const group = document.createElementNS(svg.namespaceURI, 'g');
    group.setAttribute('transform',
      'translate(' + (12 + x) + ' ' + (12 + y) + ') rotate(' + angle + ') scale(' + size * width / 10000 + ' ' + size * length / 10000 + ') translate(-12 -12)');
    group.append(...shapes.map((shape) => document.importNode(shape, true)));
    svg.append(group);
    return svg;
  }

  function tabMarkup(values) {
    const corner = values.corner;
    const depth = values['tip-depth'];
    const shoulder = Math.min(values.shoulder, depth / 3);
    const roundness = Math.min(values['tip-roundness'], depth / 1.5);
    const start = 20.2 - depth;
    const number = (n) => Number(n.toFixed(3));
    const shoulderRadius = number(shoulder * 4 / 1.45);
    const shoulderEnd = number(start + shoulder * 3.08 / 1.45);
    const tipX = roundness * 1.78 / 2.76;
    const tipY = number(20.2 - roundness * .65 / 2.76);
    const path = `M${number(5 + corner)} 3H${number(19 - corner)}
      A${corner} ${corner} 0 0 1 19 ${number(3 + corner)}V${number(start)}
      A${shoulderRadius} ${shoulderRadius} 0 0 1 ${number(19 - shoulder)} ${shoulderEnd}
      L${number(12 + tipX)} ${tipY}
      A${number(roundness)} ${number(roundness)} 0 0 1 ${number(12 - tipX)} ${tipY}
      L${number(5 + shoulder)} ${shoulderEnd}
      A${shoulderRadius} ${shoulderRadius} 0 0 1 5 ${number(start)}
      V${number(3 + corner)}A${corner} ${corner} 0 0 1 ${number(5 + corner)} 3Z`;
    const shape = '<path d="' + path.replace(/\s+/g, ' ') + '"/>';
    return shippedTabTransform ? '<g transform="' + shippedTabTransform + '">' + shape + '</g>' : shape;
  }

  const number = (n) => Number(n.toFixed(3));
  const circleHole = (x, y, r) => {
    const diameter = number(2 * r);
    return `M${number(x - r)} ${y}a${r} ${r} 0 1 0 ${diameter} 0a${r} ${r} 0 1 0 -${diameter} 0Z`;
  };

  function gearMarkup(v) {
    const count = v['gear-teeth'];
    const width = v['gear-width'];
    const reach = v['gear-reach'];
    const radius = v['gear-body'];
    const roundness = Math.min(width / 2, v['gear-roundness']);
    const hole = v['gear-hole'];
    const depth = reach - Math.max(hole, radius - 2.4);
    const ring = circleHole(12, 12, radius) + circleHole(12, 12, hole);
    const teeth = Array.from({ length: count }, (_, i) =>
      `<rect x="${number(12 - width / 2)}" y="${number(12 - reach)}" width="${width}" height="${number(depth)}" rx="${roundness}" transform="rotate(${number(360 * i / count)} 12 12)"/>`);
    return `<path d="${ring}"/>${teeth.join('')}`;
  }

  // List rows: a rounded square and a bar, centred on each row, sharing a 24-unit box.
  function listMarkup(v) {
    const size = v['list-square'];
    const corner = number(Math.min(v['list-corner'], size / 2));
    const weight = v['list-weight'];
    const lineStart = 3 + size + v['list-gap'];
    const lineEnd = Math.max(v['list-end'], lineStart + weight);
    const radius = number(weight / 2 * v['list-round'] / 100);
    return [12 - v['list-rows'] / 2, 12 + v['list-rows'] / 2].map((y) =>
      `<rect x="3" y="${number(y - size / 2)}" width="${size}" height="${size}" rx="${corner}"/>`
      + `<rect x="${number(lineStart)}" y="${number(y - weight / 2)}" width="${number(lineEnd - lineStart)}" height="${weight}" rx="${radius}"/>`).join('');
  }

  // An evenly spaced grid of rounded tiles filling 3 to 21 on both axes.
  function tilesMarkup(v) {
    const count = v['tiles-count'];
    const gap = v['tiles-gap'];
    const size = Math.max(.5, (18 - gap * (count - 1)) / count);
    const corner = number(Math.min(v['tiles-corner'], size / 2));
    const tiles = [];
    for (let row = 0; row < count; row++) for (let col = 0; col < count; col++) {
      tiles.push(`<rect x="${number(3 + col * (size + gap))}" y="${number(3 + row * (size + gap))}" width="${number(size)}" height="${number(size)}" rx="${corner}"/>`);
    }
    return tiles.join('');
  }

  const editShape = {
    camera(svg, v) {
      const path = svg.firstElementChild;
      const body = path.getAttribute('d').split('ZM12 9')[0] + 'Z';
      path.setAttribute('d', body + circleHole(12, v['camera-lens-y'], v['camera-lens']));
    },
    library(svg, v) {
      const offset = v['page-gap'] - .65;
      const spread = v['page-spread'] / 105;
      svg.querySelectorAll('path').forEach((path, i) => {
        const center = i ? 12.9 : 11.1;
        const original = path.getAttribute('transform');
        path.setAttribute('transform', `translate(${i ? offset : -offset} 0) translate(${center} 0) scale(${spread} 1) translate(${-center} 0) ${original}`);
      });
    },
    photo(svg, v) {
      const path = svg.querySelector('path');
      const mountains = path.getAttribute('d').split('Zm-.2 7.8')[1];
      const c = v['photo-corners'];
      const frame = `M2 ${3 + c}a${c} ${c} 0 0 1 ${c} ${-c}h${20 - 2 * c}a${c} ${c} 0 0 1 ${c} ${c}v${18 - 2 * c}a${c} ${c} 0 0 1 ${-c} ${c}H${2 + c}a${c} ${c} 0 0 1 ${-c} ${-c}Z`;
      path.setAttribute('d', frame + circleHole(v['photo-sun-x'], 9, v['photo-sun']) + 'M6.3 16.8' + mountains);
    },
    light(svg, v) {
      const path = svg.firstElementChild;
      path.setAttribute('transform', `translate(12 12) skewX(${v['bolt-lean']}) translate(-12 -12)`);
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-linejoin', 'round');
      path.setAttribute('stroke-width', v['bolt-weight']);
    },
    back(svg, v) {
      const path = svg.firstElementChild;
      path.setAttribute('transform', `translate(0 12) scale(1 ${v['back-opening'] / 100}) translate(0 -12)`);
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-linejoin', 'round');
      path.setAttribute('stroke-width', v['back-weight']);
    },
    more(svg, v) {
      [...svg.children].forEach((dot, i) => {
        dot.setAttribute('r', v['dot-size']);
        dot.setAttribute('cx', 12 + (i - 1) * v['dot-spacing']);
      });
    },
    close(svg, v) {
      const path = svg.firstElementChild;
      const arm = v['close-span'];
      path.setAttribute('d', `M${12 - arm} ${12 - arm}L${12 + arm} ${12 + arm}M${12 + arm} ${12 - arm}L${12 - arm} ${12 + arm}`);
      path.setAttribute('stroke-width', v['close-weight']);
    },
    saved(svg, v) {
      const path = svg.firstElementChild;
      const tail = v['check-tail'];
      const reach = v['check-reach'];
      path.setAttribute('d', `M${number(9.6 - tail)} ${number(16.7 - tail * 4.7 / 4.8)}L9.6 16.7l${reach} ${-reach}`);
      path.setAttribute('stroke-width', v['check-weight']);
    },
    shutter(svg, v) {
      const [ring, center] = svg.children;
      const radius = v['ring-radius'];
      const weight = v['ring-weight'];
      ring.setAttribute('r', radius);
      ring.setAttribute('stroke-width', weight);
      center.setAttribute('r', number(radius - weight / 2 - v['ring-gap']));
    },
  };

  // Upgrade only drafts produced by the earlier closed-book generator.
  function oldClosedBook(v) {
    const c = v['closed-round'], line = v['closed-spine'], gap = v['closed-page'];
    return `<path d="M4 6 Q4 ${number(2.5 + c)} 7 2.5 Q8.2 2.5 9.5 3.3 L20 8.8 Q21 9.3 21 10.5 V19.5 Q21 21 19.8 21 Q${number(21-line)} 21 ${number(21-line)} 19.5 V${number(10.7 + gap)} L${number(4 + gap)} ${number(6 + gap)} V19 Q4 20 5 20.7 L15 22 Q16.5 22.5 16.5 21 V11 L4 4.8 Z"/>`;
  }

  function variationMarkup(kind, v) {
    if (kind === 'closed') {
      const c = v['closed-round'];
      const line = v['closed-spine'];
      const gap = v['closed-page'];
      const top = 6 + gap;
      const r = Math.min(c, 2);
      // Separate the cover and spine so the page gap remains open on any background.
      return `<path d="M4 ${number(top)} L15.5 ${number(top + 5.7)}
        Q16.5 ${number(top + 6.2)} 16.5 ${number(top + 7.2)}
        V${number(21.5 - r)} Q16.5 22.5 ${number(16.5 - r)} ${number(22.5 - r * .35)}
        L${number(4 + r)} ${number(16.5 + r * .35)} Q4 16.5 4 ${number(16.5 - r)} Z"/>
        <path d="M4.3 6 Q6.5 ${number(2.5 - r * .15)} 8.8 3.5 L19.8 9.3 Q20.2 9.5 20.2 10 V19"
        fill="none" stroke="currentColor" stroke-width="${line}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    if (kind === 'stack') {
      const gap = v['stack-gap'], radius = v['stack-round'], line = v['stack-line'];
      return [number(7 - gap / 2), number(14 + gap / 2)].map((y, i) => {
        const x = i ? 4 : 2;
        const corner = Math.min(radius, 2.8);
        return `<path d="M${x + corner} ${y - 3}h${16 - 2 * corner}q${corner} 0 ${corner} ${corner}v${number(6 - 2 * corner)}q0 ${corner} -${corner} ${corner}h-${16 - 2 * corner}q-${corner} 0 -${corner} -${corner}v-${number(6 - 2 * corner)}q0 -${corner} ${corner} -${corner}Z M${x + 3} ${number(y - line / 2)}h10v${line}h-10Z"/>`;
      }).join('');
    }
    if (kind === 'bookmark') {
      const w = v['bookmark-width'], x = number(12 - w / 2), right = number(12 + w / 2);
      const c = Math.min(v['bookmark-corner'], w / 3), d = v['bookmark-notch'], tip = v['bookmark-tip'];
      return `<path d="M${number(x+c)} 2.5 H${number(right-c)} Q${right} 2.5 ${right} ${number(2.5+c)} V20.5 Q${right} ${number(21.5+tip/4)} ${number(right-tip)} ${number(20.5+tip/4)} L12 ${number(21-d)} L${number(x+tip)} ${number(20.5+tip/4)} Q${x} ${number(21.5+tip/4)} ${x} 20.5 V${number(2.5+c)} Q${x} 2.5 ${number(x+c)} 2.5Z"/>`;
    }
    const prefix = kind === 'quote-soft' ? 'soft' : 'bold';
    const gap = v[prefix + '-gap'], r = v[prefix + '-body'], reach = v[prefix + '-tip'];
    const positions = [number(12 - gap / 2 - r), number(12 + gap / 2 + r)];
    return positions.map((x) => kind === 'quote-soft'
      ? `<path d="M${number(x+r*.9)} ${number(3.5-reach*.25)} Q${number(x+r*1.35)} ${number(3.5-reach*.15)} ${number(x+r*1.15)} ${number(4.5+reach*.15)} Q${number(x-r*.2)} 7 ${number(x-r*.2)} 10 Q${number(x+r)} 10 ${number(x+r)} 15 A${r} ${r} 0 1 1 ${number(x-r)} 15 Q${number(x-r*1.1)} 8 ${number(x+r*.9)} ${number(3.5-reach*.25)}Z"/>`
      : `<path d="M${number(x+r*.9)} ${number(3.5-reach*.25)} V${number(5.5+reach*.2)} Q${number(x)} 6.4 ${number(x-r*.12)} 10 Q${number(x+r)} 10 ${number(x+r)} 15 A${r} ${r} 0 1 1 ${number(x-r)} 15 Q${number(x-r*1.15)} 5.5 ${number(x+r*.9)} ${number(3.5-reach*.25)}Z"/>`).join('');
  }

  function shapeMarkup(name, values) {
    if (variant.value && variant.value !== 'current') return variationMarkup(variant.value, values);
    if (name === 'tabs') return tabMarkup(values);
    if (name === 'settings') return gearMarkup(values);
    if (name === 'list') return listMarkup(values);
    if (name === 'tiles') return tilesMarkup(values);
    const svg = builtIcons.get(name).cloneNode(true);
    editShape[name](svg, values);
    return svg.innerHTML;
  }

  const readValues = () => Object.fromEntries(sliders.map((slider) => [slider.id, +slider.value]));

  let artwork;
  function refresh(save = false) {
    const values = readValues();
    const name = chooser.value;
    const shapeEditable = source.value === built.get(name) || source.value === shapeMarkup(name, values);
    for (const field of shapeFields) {
      field.hidden = field.dataset.iconShape !== name || variant.value !== 'current';
      field.disabled = !shapeEditable;
    }
    for (const field of variantFields) {
      field.hidden = field.dataset.variantShape !== variant.value;
      field.disabled = !shapeEditable;
    }
    shapeHelp.hidden = shapeEditable;
    for (const slider of sliders) exactValues.get(slider.id).value = slider.value;
    if (save) {
      drafts.set(chooser.value, { source: source.value, values, variant: variant.value });
    }
    const stored = save ? saveDrafts() : true;
    try {
      artwork = draw(parseIconShapes(source.value), values);
      preview.querySelectorAll('.draft-sample').forEach((sample) => sample.replaceChildren(artwork.cloneNode(true)));
      message.textContent = save ? stored ? 'Draft saved in this browser.' : 'Draft kept for this session. Download to keep a copy.' : '';
    } catch (error) {
      artwork = null;
      message.textContent = error.message;
    }
    updateWeightPreview(artwork);
    download.disabled = !artwork;
    conceptHelp.hidden = name !== 'camera';
    saveButton.disabled = !served || !artwork || saving || name === 'camera';
    source.setAttribute('aria-invalid', String(!artwork));
  }

  function select(name, useApplied = true) {
    chooser.value = name;
    for (const row of weightRows) {
      row.hidden = !row.dataset.weightGroup.split(' ').includes(name);
      if (!row.hidden) weightRow = row;
    }
    darkBackground.checked = weightRow.dataset.weightGroup.startsWith('camera') || name === 'shutter';
    const draft = drafts.get(name);
    const options = variants[name] || [['current', 'Current']];
    variant.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
    variant.value = options.some(([value]) => value === draft?.variant) ? draft.variant : 'current';
    variantPicker.hidden = !variants[name];
    source.value = draft?.source ?? (useApplied ? applied.get(name) : undefined) ?? built.get(name);
    sliders.forEach((slider) => {
      const value = draft?.values[slider.id];
      slider.value = Number.isFinite(value) ? value : slider.defaultValue;
    });
    if (name === 'library' && variant.value === 'closed' && source.value === oldClosedBook(readValues())) {
      source.value = variationMarkup('closed', readValues());
      drafts.set(name, { source: source.value, values: readValues(), variant: 'closed' });
      saveDrafts();
    }
    preview.classList.toggle('draft-shutter', name === 'shutter');
    preview.querySelectorAll('.draft-sample').forEach((sample) => sample.replaceChildren());
    refresh();
  }

  darkBackground.addEventListener('change', () => updateWeightPreview(artwork));
  chooser.addEventListener('change', () => select(chooser.value));
  variant.addEventListener('change', () => {
    source.value = variant.value === 'current' ? built.get(chooser.value) : shapeMarkup(chooser.value, readValues());
    refresh(true);
  });
  function adjust(slider) {
    if (slider.closest('[data-icon-shape], [data-variant-shape]')) source.value = shapeMarkup(chooser.value, readValues());
    refresh(true);
  }

  for (const slider of sliders) {
    slider.addEventListener('input', () => adjust(slider));
    exactValues.get(slider.id).addEventListener('change', (event) => {
      const value = event.target.valueAsNumber;
      if (Number.isFinite(value)) {
        slider.value = value;
        adjust(slider);
      } else {
        event.target.value = slider.value;
      }
    });
  }
  source.addEventListener('input', () => refresh(true));
  editor.querySelector('#reset-icon').addEventListener('click', () => {
    drafts.delete(chooser.value);
    saveDrafts();
    select(chooser.value, false);
    message.textContent = 'Restored the icon from this build.';
  });
  saveButton.addEventListener('click', async () => {
    if (!served || !artwork || saving || chooser.value === 'camera') return;
    const name = chooser.value;
    const values = readValues();
    const reset = source.value === built.get(name) && ['size', 'width', 'length', 'angle', 'x', 'y']
      .every((id) => values[id] === Number(editor.querySelector('#' + id).defaultValue));
    const markup = reset ? null : artwork.innerHTML;
    saving = true;
    saveButton.disabled = true;
    applyMessage.textContent = 'Saving to the app…';
    try {
      const response = await fetch(iconAPI, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, markup }),
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) throw new Error('Save failed');
      if (markup === null) applied.delete(name);
      else applied.set(name, markup);
      channel?.postMessage('saved');
      applyMessage.textContent = 'Saved to the app.';
    } catch {
      applyMessage.textContent = 'Could not save to the app. Your draft is still here. Check that Bookshelf is running and try again.';
    } finally {
      saving = false;
      saveButton.disabled = !artwork || chooser.value === 'camera';
    }
  });

  async function loadAppliedIcons() {
    try {
      const response = await fetch(iconAPI, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (!response.ok || saving) return;
      const payload = await response.json();
      for (const [name, markup] of Object.entries(payload.icons || {})) {
        if (!built.has(name) || typeof markup !== 'string') continue;
        try {
          parseIconShapes(markup);
          applied.set(name, markup);
        } catch {
          // Leave the shipped icon in the editor.
        }
      }
      if (!drafts.has(chooser.value) && applied.has(chooser.value)) select(chooser.value);
    } catch {
      // Drafts remain editable and exportable when the server is offline.
    }
  }

  download.addEventListener('click', () => {
    if (!artwork) return;
    const svg = artwork.cloneNode(true);
    svg.querySelectorAll('.shutter-fill').forEach((shape) => shape.setAttribute('fill-opacity', '.45'));
    const file = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'book-scan-' + chooser.value + '.svg';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  document.querySelectorAll('[data-edit-icon]').forEach((button) => {
    button.addEventListener('click', () => {
      select(button.dataset.editIcon);
      chooser.focus();
      editor.scrollIntoView({ block: 'start' });
    });
  });
  const target = location.hash.slice(1);
  select(built.has(target) ? target : chooser.value);
  if (served) void loadAppliedIcons();
})();
