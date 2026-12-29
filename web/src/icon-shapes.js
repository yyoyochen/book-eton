const tags = new Set(['g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
const numbers = /^(?:[-+0-9.eE%,\s]+)$/;
const numericAttributes = new Set(['x', 'y', 'x1', 'x2', 'y1', 'y2', 'cx', 'cy', 'r', 'rx', 'ry',
  'width', 'height', 'points', 'stroke-width', 'opacity', 'fill-opacity', 'stroke-opacity', 'stroke-miterlimit']);
const choices = {
  fill: /^(?:none|currentColor|#[0-9a-fA-F]{3,8})$/,
  stroke: /^(?:none|currentColor|#[0-9a-fA-F]{3,8})$/,
  'fill-rule': /^(?:evenodd|nonzero)$/,
  'stroke-linecap': /^(?:round|butt|square)$/,
  'stroke-linejoin': /^(?:round|miter|bevel)$/,
  class: /^shutter-fill$/,
  d: /^[-+0-9.,\sMmZzLlHhVvCcSsQqTtAaEe]+$/,
  transform: /^(?:(?:translate|rotate|scale|matrix|skewX|skewY)\([-+0-9.eE,\s]+\)\s*)+$/,
};

export function parseIconShapes(markup) {
  if (markup.length > 16000) throw new Error('Use up to 16,000 characters of SVG.');
  const document = new DOMParser().parseFromString(
    '<svg xmlns="http://www.w3.org/2000/svg">' + markup + '</svg>', 'image/svg+xml',
  );
  const root = document.documentElement;
  if (document.querySelector('parsererror') || !root.children.length) {
    throw new Error('Enter valid SVG shapes, such as a path, inside the editor.');
  }
  for (const element of root.querySelectorAll('*')) {
    if (!tags.has(element.localName) || element.namespaceURI !== root.namespaceURI) {
      throw new Error('Use SVG shapes and groups, without embedded files or scripts.');
    }
    for (const attr of element.attributes) {
      const rule = numericAttributes.has(attr.name) ? numbers :
        Object.hasOwn(choices, attr.name) ? choices[attr.name] : undefined;
      if (!rule?.test(attr.value)) throw new Error('Unsupported SVG attribute or value: ' + attr.name + '.');
    }
  }
  return [...root.children];
}
