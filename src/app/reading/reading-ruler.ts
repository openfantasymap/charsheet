/**
 * The reading ruler (reading support): a band across the page at the line being read, the rest a
 * little dimmed. It follows the mouse or the finger, and the keyboard's focus (a field being typed
 * in). It never takes a click (pointer-events: none); its look is in /assets/reading/reading.css.
 */
export function startRuler(doc: Document): { stop(): void } {
  const band = doc.createElement('div');
  band.className = 'aotm-rm-ruler';
  band.setAttribute('aria-hidden', 'true');
  band.style.display = 'none';
  doc.body.appendChild(band);

  let frame = 0;
  let y = -1;
  const place = () => {
    frame = 0;
    if (y < 0) { band.style.display = 'none'; return; }
    band.style.display = '';
    band.style.top = `${y}px`;
  };
  const at = (ny: number) => { y = ny; if (!frame) frame = requestAnimationFrame(place); };
  const lineOf = (el: Element | null): number => {
    if (!el) return 0;
    const lh = parseFloat(getComputedStyle(el).lineHeight);
    return Number.isFinite(lh) ? lh : 0;
  };
  // the band is as tall as about a line and a half of what is under it
  const size = (el: Element | null) => {
    const lh = lineOf(el);
    band.style.height = lh ? `${Math.round(Math.min(96, Math.max(28, lh * 1.5)))}px` : '';
  };

  const onMove = (e: PointerEvent) => { size(e.target as Element); at(e.clientY); };
  const onLeave = (e: PointerEvent) => { if (!e.relatedTarget) at(-1); };
  const onFocus = (e: FocusEvent) => {
    const el = e.target as HTMLElement;
    if (!el?.getBoundingClientRect || !el.matches?.('input, textarea, select, [contenteditable], [role="textbox"]')) return;
    const r = el.getBoundingClientRect();
    size(el);
    at(r.top + Math.min(r.height, 40) / 2);
  };
  const opts: AddEventListenerOptions = { passive: true };
  doc.addEventListener('pointermove', onMove, opts);
  doc.addEventListener('pointerdown', onMove, opts);
  doc.addEventListener('pointerout', onLeave, opts);
  doc.addEventListener('focusin', onFocus, opts);

  return {
    stop() {
      doc.removeEventListener('pointermove', onMove);
      doc.removeEventListener('pointerdown', onMove);
      doc.removeEventListener('pointerout', onLeave);
      doc.removeEventListener('focusin', onFocus);
      if (frame) cancelAnimationFrame(frame);
      band.remove();
    },
  };
}
