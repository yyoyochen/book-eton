// Drag to move a photo, pinch to zoom it. Shared by Review and Edit quote.

export interface PhotoView {
  /** Put the photo somewhere: `x`, `y` in px of the frame, `scale` 1 = as wide as the frame. */
  set(x: number, y: number, scale: number, glide?: boolean): void;
  /** Bring one part (fractions of the photo) to the middle of the frame. */
  focus(box: [number, number, number, number], glide?: boolean): void;
  /** Keep the photo inside its frame after the frame changed size. */
  settle(): void;
  readonly fingers: number;
  /** This touch moved the photo, so lifting the finger is not a tap. */
  readonly moving: boolean;
  /** Moved by hand since the last set(): don't move it back under the owner's finger. */
  readonly byHand: boolean;
}

const MAX = 6;

export function photoView(frame: HTMLElement, pic: HTMLElement, options: {
  ratio: () => number;                 // height / width of the photo
  drag?: () => boolean;                // one finger moves it (else one finger is for something else)
  onPinch?: () => void;                // two fingers are down
}): PhotoView {
  const at = { x: 0, y: 0, scale: 1 };
  const down = new Map<number, { x: number; y: number }>();
  let moving = false, byHand = false, start = { x: 0, y: 0 };
  const room = () => ({ W: frame.clientWidth, H: frame.clientHeight });
  const least = () => { const { W, H } = room(); return Math.min(1, H / (W * options.ratio())); };
  function paint(glide = false) {
    const { W, H } = room();
    if (!W || !H) return;
    const inside = (v: number, size: number, space: number) => size <= space ? (space - size) / 2 : Math.min(0, Math.max(space - size, v));
    at.x = inside(at.x, W * at.scale, W); at.y = inside(at.y, W * options.ratio() * at.scale, H);
    pic.classList.toggle('glide', glide);
    pic.style.transform = `translate(${at.x}px, ${at.y}px) scale(${at.scale})`;
  }
  const middle = () => { const p = [...down.values()]; return { x: p.reduce((s, q) => s + q.x, 0) / p.length, y: p.reduce((s, q) => s + q.y, 0) / p.length }; };
  const spread = () => { const [a, b] = [...down.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };

  frame.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button') || (e.pointerType === 'mouse' && e.button)) return;
    if (!down.size) { moving = false; start = { x: e.clientX, y: e.clientY }; }
    down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { pic.setPointerCapture(e.pointerId); } catch { /* already gone */ }
    if (down.size === 2) { moving = true; options.onPinch?.(); }
  });
  frame.addEventListener('pointermove', (e) => {
    if (!down.has(e.pointerId)) return;
    const from = middle(), gap = down.size > 1 ? spread() : 0;
    down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (down.size === 1) {
      if (!moving && !(options.drag?.() ?? true)) return;
      if (!moving && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8) return;
    }
    moving = true; byHand = true;
    const to = middle(), edge = frame.getBoundingClientRect();
    if (gap) {
      const next = Math.min(MAX, Math.max(least(), at.scale * spread() / gap)), k = next / at.scale;
      // the spot under the fingers stays under them
      at.x = from.x - edge.left - (from.x - edge.left - at.x) * k; at.y = from.y - edge.top - (from.y - edge.top - at.y) * k;
      at.scale = next;
    }
    at.x += to.x - from.x; at.y += to.y - from.y;
    paint();
  });
  const lift = (e: PointerEvent) => { down.delete(e.pointerId); };
  frame.addEventListener('pointerup', lift);
  frame.addEventListener('pointercancel', lift);
  return {
    set(x, y, scale, glide = false) { Object.assign(at, { x, y, scale }); byHand = false; paint(glide); },
    focus(box, glide = false) {
      const { W, H } = room(), full = W * options.ratio();
      const scale = Math.max(1, Math.min(2.4, 1 / Math.max(.2, (box[2] - box[0]) * 1.06)));   // a tall quote shows its start
      const tall = (box[3] - box[1]) * full * scale > H * .8;
      this.set(W / 2 - (box[0] + box[2]) / 2 * W * scale, tall ? 16 - box[1] * full * scale : H * .46 - (box[1] + box[3]) / 2 * full * scale, scale, glide);
    },
    settle: () => paint(),
    get fingers() { return down.size; },
    get moving() { return moving; },
    get byHand() { return byHand; },
  };
}
