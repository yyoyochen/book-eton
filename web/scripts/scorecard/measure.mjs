// Runs inside the page (page.evaluate serialises it): keep it self-contained.
export function measure() {
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const clippedAway = (el) => {
    // visually hidden: a 1px clipped box, on the element or anything around it
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      if ((r.width <= 1 || r.height <= 1) && cs.overflow !== 'visible') return true;
      if (/inset\(\s*(50|100)%/.test(cs.clipPath)) return true;
      if (/rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)/.test(cs.clip)) return true;
    }
    return false;
  };
  const visible = (el) => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return false;
    if (r.right <= 0 || r.left >= vw || r.bottom + window.scrollY <= 0) return false;
    return !clippedAway(el);
  };
  const name = (el) => {
    const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : '';
    const label = el.getAttribute('aria-label') || el.getAttribute('title') || '';
    return el.tagName.toLowerCase() + cls + (el.tagName === 'INPUT' ? `[type=${el.type}]` : '') + (label ? ` "${label.slice(0, 30)}"` : '');
  };
  const all = [...document.body.querySelectorAll('*')].filter((el) => !(el instanceof SVGElement && el.tagName !== 'svg'));
  const shown = all.filter(visible);

  // ---- tap targets
  const CONTROL = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=switch], [role=tab], [role=link], [tabindex]:not([tabindex="-1"])';
  /** A ::before/::after that takes pointer events enlarges the hit area. */
  const pseudoRect = (el, which) => {
    const cs = getComputedStyle(el, which), own = getComputedStyle(el);
    if (cs.content === 'none' || cs.content === 'normal' || cs.display === 'none' || cs.visibility === 'hidden') return null;
    if (cs.pointerEvents === 'none' || cs.position !== 'absolute' || own.position === 'static') return null;
    const r = el.getBoundingClientRect();
    const n = (v) => parseFloat(v) || 0;
    let w = n(cs.width), h = n(cs.height);
    if (cs.boxSizing !== 'border-box') {
      w += n(cs.paddingLeft) + n(cs.paddingRight) + n(cs.borderLeftWidth) + n(cs.borderRightWidth);
      h += n(cs.paddingTop) + n(cs.paddingBottom) + n(cs.borderTopWidth) + n(cs.borderBottomWidth);
    }
    const x = r.left + n(own.borderLeftWidth) + n(cs.left) + n(cs.marginLeft);
    const y = r.top + n(own.borderTopWidth) + n(cs.top) + n(cs.marginTop);
    return { left: x, top: y, right: x + w, bottom: y + h };
  };
  const controls = shown.filter((el) => el.matches(CONTROL) && getComputedStyle(el).pointerEvents !== 'none' && !el.closest('[inert]'));
  const small = [];
  for (const el of controls) {
    const boxes = [el.getBoundingClientRect(), pseudoRect(el, '::before'), pseudoRect(el, '::after'),
      ...[...(el.labels ?? [])].filter(visible).map((l) => l.getBoundingClientRect())].filter(Boolean);
    const w = Math.max(...boxes.map((b) => b.right)) - Math.min(...boxes.map((b) => b.left));
    const h = Math.max(...boxes.map((b) => b.bottom)) - Math.min(...boxes.map((b) => b.top));
    if (w < 43.5 || h < 43.5) small.push({ el: name(el), width: Math.round(w * 10) / 10, height: Math.round(h * 10) / 10 });
  }

  // ---- type and shape
  const fontSizes = new Set(), radii = new Set();
  const radiusOf = (cs) => {
    const c = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius];
    if (c.every((v) => v === '0px')) return null;
    return c.every((v) => v === c[0]) ? c[0] : c.join(' / ');
  };
  for (const el of shown) {
    const cs = getComputedStyle(el);
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const field = el.matches('textarea, select, input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range])');
    if (hasText || field) fontSizes.add(cs.fontSize);
    for (const style of [cs, ...['::before', '::after'].map((p) => getComputedStyle(el, p)).filter((s) => s.content !== 'none' && s.content !== 'normal')]) {
      const r = radiusOf(style);
      if (r) radii.add(r);
    }
  }

  // ---- filled primary buttons: .primary, or filled with the ink colour
  const probe = document.body.appendChild(document.createElement('div'));
  probe.style.color = 'var(--ink)';
  const ink = getComputedStyle(probe).color;
  probe.remove();
  const primary = shown.filter((el) => el.matches('button, a[href], [role=button]') && !el.hasAttribute('aria-pressed') &&
    (el.classList.contains('primary') || getComputedStyle(el).backgroundColor === ink)).map(name);

  // ---- horizontal overflow
  const root = document.scrollingElement;
  const overflowPx = Math.max(0, root.scrollWidth - vw);
  const contained = (el) => {
    for (let e = el.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement)
      if (getComputedStyle(e).overflowX !== 'visible') return true;
    return false;
  };
  const past = shown.filter((el) => { const r = el.getBoundingClientRect(); return (r.right > vw + 0.5 || r.left < -0.5) && !contained(el); });
  const pastEdge = past.filter((el) => !past.includes(el.parentElement)).map(name);

  // ---- height taken by fixed or sticky bars
  const bars = shown.filter((el) => {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    return (cs.position === 'fixed' || cs.position === 'sticky') && !el.classList.contains('toast') &&
      r.width >= vw * 0.5 && r.height <= vh * 0.5 && r.bottom > 0 && r.top < vh;
  }).map((el) => { const r = el.getBoundingClientRect(); return { el: name(el), top: Math.max(0, r.top), bottom: Math.min(vh, r.bottom) }; });
  let covered = 0, reach = 0;
  for (const b of [...bars].sort((a, b) => a.top - b.top)) {
    covered += Math.max(0, b.bottom - Math.max(b.top, reach));
    reach = Math.max(reach, b.bottom);
  }

  const etonEl = document.querySelector('[aria-label=Eton]');
  let eton = null;
  if (etonEl && visible(etonEl)) {
    const r = etonEl.getBoundingClientRect(), half = (v) => Math.round(v * 2) / 2;
    eton = { x: half(r.x), y: half(r.y), width: half(r.width), height: half(r.height) };
  }
  const bySize = (a, b) => parseFloat(a) - parseFloat(b);
  return {
    controls: controls.length,
    smallTargets: small,
    fontSizes: [...fontSizes].sort(bySize),
    radii: [...radii].sort(bySize),
    primary,
    overflowPx,
    pastEdge,
    barShare: Math.round((covered / vh) * 1000) / 1000,
    bars: bars.map((b) => ({ el: b.el, top: Math.round(b.top), bottom: Math.round(b.bottom) })),
    eton,
  };
}
