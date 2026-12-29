// Draw the preview's faint, full-page text once and reuse it across sheets.
export function drawPageText(context: CanvasRenderingContext2D, size: number) {
const paragraphs = [
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Nunc porttitor, lacus eu interdum malesuada, erat velit feugiat erat, sed feugiat lorem libero quis lacus.',
  'Vestibulum ante ipsum primis in faucibus orci luctus et ultrices posuere cubilia curae. Donec tempus quam vitae quam varius, vel mollis augue facilisis.',
  'Aliquam erat volutpat. Curabitur congue sapien a urna feugiat, a dignissim lorem congue. Morbi interdum, enim at posuere rhoncus, orci velit consequat.',
];
context.font = `${size}px Georgia, serif`;
context.textBaseline = 'top';
let y = 46;
let paragraphIndex = 0;
while (y + size <= 490) {
  const paragraph = paragraphs[paragraphIndex % paragraphs.length];
  paragraphIndex++;
  let line = '';
  for (const word of paragraph.split(' ')) {
    const next = line ? line + ' ' + word : word;
    if (context.measureText(next).width > 260) {
      context.fillText(line, 48, y);
      y += size * 1.35;
      line = word;
      if (y + size > 490) break;
    } else line = next;
  }
  if (y + size > 490) break;
  context.fillText(line, 48, y);
  y += size * 1.85;
}
}
