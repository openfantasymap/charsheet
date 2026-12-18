/**
 * The generic dark pass of a sheet (rules.json `sheetDark: "auto"`), without touching pictures.
 *
 * The sheet itself is not filtered. A lens lies over it (`.sheet-night-lens`, a sibling of
 * #rollcontainer in the same stage) with `backdrop-filter: invert(1) hue-rotate(180deg)
 * contrast(.86)`: everything under it, paper, text, borders, textures, hover states, turns dark.
 * The lens has a hole (its mask is clear) over each character image, so a photo is never filtered at all: not
 * inverted and turned back (a filter that clips colours can't be undone), just left as it is.
 *
 * What is a character image: every `img`, `picture`, `video`, `canvas` and `iframe`, any element
 * marked `.sheet-photo` or `.keep-colors`, and a CSS background picture sized to cover or contain
 * (a portrait drawn as a background). File names don't matter. Only line art marked
 * `.sheet-line-art` (a black logo or icon on transparency, which needs turning over to show on the
 * dark paper) and the portrait placeholder (which charsheet-image marks) stay under the lens.
 *
 * The geometry is pure (Node tests); `NightLens` is the DOM part (CharViewComponent).
 */

/** Elements that are pictures unless they are marked as line art. */
export const PHOTO_SELECTOR = 'img, picture, video, canvas, iframe, .sheet-photo, .keep-colors';
/** Line art: stays under the lens (turned over with the page). */
export const LINE_ART_SELECTOR = '.sheet-line-art';

export type Pt = [number, number];

/** A hole in the lens: a rectangle (with corner radii) or a quadrilateral (a rotated picture). */
export interface Hole {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Corner radii: top-left, top-right, bottom-right, bottom-left. */
  r?: [number, number, number, number];
  /** Four corners, clockwise, when the picture is rotated or skewed (x, y, w, h: its bounds). */
  quad?: Pt[];
}

const f = (n: number) => String(Math.round(n * 100) / 100);

/** A rectangle's path with its corner radii (each kept within half the side). */
export function roundedRectPath(x: number, y: number, w: number, h: number, r: [number, number, number, number] = [0, 0, 0, 0]): string {
  const k = (v: number) => Math.max(0, Math.min(v || 0, w / 2, h / 2));
  const [tl, tr, br, bl] = r.map(k);
  let d = `M${f(x + tl)} ${f(y)}H${f(x + w - tr)}`;
  if (tr) d += `A${f(tr)} ${f(tr)} 0 0 1 ${f(x + w)} ${f(y + tr)}`;
  d += `V${f(y + h - br)}`;
  if (br) d += `A${f(br)} ${f(br)} 0 0 1 ${f(x + w - br)} ${f(y + h)}`;
  d += `H${f(x + bl)}`;
  if (bl) d += `A${f(bl)} ${f(bl)} 0 0 1 ${f(x)} ${f(y + h - bl)}`;
  d += `V${f(y + tl)}`;
  if (tl) d += `A${f(tl)} ${f(tl)} 0 0 1 ${f(x + tl)} ${f(y)}`;
  return d + 'Z';
}

/** The intersection of two rectangles (null when they don't meet). */
export function intersect(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

/**
 * The lens's outline for a lens of `width` × `height` with these holes, as an SVG path (even-odd:
 * the whole lens, minus each hole), or '' when there is no hole. Holes are kept inside the lens;
 * empty ones are dropped.
 */
export function lensPath(width: number, height: number, holes: Hole[]): string {
  const box = { x: 0, y: 0, w: width, h: height };
  const parts: string[] = [];
  for (const hole of holes) {
    if (!(hole.w > 0 && hole.h > 0)) continue;
    if (hole.quad && hole.quad.length === 4) {
      const q = hole.quad.map(([x, y]) => [Math.max(0, Math.min(width, x)), Math.max(0, Math.min(height, y))] as Pt);
      parts.push(`M${q.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`);
      continue;
    }
    const r = intersect(box, hole);
    if (!r) continue;
    // A clipped hole loses the rounding of the sides it lost.
    const whole = r.x === hole.x && r.y === hole.y && r.w === hole.w && r.h === hole.h;
    parts.push(roundedRectPath(r.x, r.y, r.w, r.h, whole ? hole.r : [0, 0, 0, 0]));
  }
  if (!parts.length) return '';
  return `M0 0H${f(width)}V${f(height)}H0Z ${parts.join(' ')}`;
}

/**
 * The lens's `mask-image`: an SVG of its size, opaque where it turns the sheet over and clear over
 * each picture; `none` (the whole lens) when there is no hole. (A mask, not a `clip-path: path()`:
 * Chrome does not clip a backdrop filter to a path everywhere; it always masks it.)
 */
export function lensMask(width: number, height: number, holes: Hole[]): string {
  const d = lensPath(width, height, holes);
  if (!d) return 'none';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${f(width)}" height="${f(height)}" viewBox="0 0 ${f(width)} ${f(height)}"><path fill="#000" fill-rule="evenodd" d="${d}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/**
 * The corners of a box of `w` × `h` transformed by the 2D matrix (a b c d) about the centre of its
 * on-screen bounds (`cx`, `cy`): where a rotated picture really is.
 */
export function transformedQuad(cx: number, cy: number, w: number, h: number, [a, b, c, d]: [number, number, number, number]): Pt[] {
  return ([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]] as Pt[]).map(([x, y]) => [cx + a * x + c * y, cy + b * x + d * y] as Pt);
}

/** A computed `transform` (`matrix(a, b, c, d, e, f)`) as its linear part, or null for none or 3D. */
export function matrix2d(transform: string | null | undefined): [number, number, number, number] | null {
  const m = /^matrix\(([^)]+)\)$/.exec(String(transform || '').trim());
  if (!m) return null;
  const v = m[1].split(',').map(Number);
  if (v.length !== 6 || v.some((x) => !Number.isFinite(x))) return null;
  if (v[0] === 1 && v[1] === 0 && v[2] === 0 && v[3] === 1) return null;
  return [v[0], v[1], v[2], v[3]];
}

/** A CSS background that is a picture to keep: a url() sized to cover or contain. */
export function isBackgroundPhoto(backgroundImage: string, backgroundSize: string): boolean {
  return /url\(/i.test(backgroundImage || '') && /\b(cover|contain)\b/.test(backgroundSize || '');
}

/** A computed corner radius ("12px", "50%", "8px 4px") in pixels, for a side of `size`. */
export function radiusPx(v: string, size: number): number {
  const first = String(v || '0').trim().split(/\s+/)[0];
  const n = parseFloat(first);
  if (!Number.isFinite(n)) return 0;
  return first.endsWith('%') ? (n / 100) * size : n;
}

/**
 * The DOM part: keeps the lens's holes over the sheet's pictures while the sheet changes (its
 * content, its size, pictures loading). Start it when the sheet takes the generic dark pass, stop
 * it when it doesn't.
 */
export class NightLens {
  private ro?: ResizeObserver;
  private mo?: MutationObserver;
  private frame = 0;
  private timer?: ReturnType<typeof setInterval>;
  private watched = new Set<Element>();
  /** The sheet's pictures, found again when the sheet changes (not at every check). */
  private list?: HTMLElement[];
  private onLoad = () => this.schedule();
  private onChange = () => { this.list = undefined; this.schedule(); };

  constructor(private sheet: HTMLElement, private lens: HTMLElement) {}

  /** Whether this browser can draw the lens (else the stylesheet's filter fallback applies). */
  static supported(): boolean {
    try {
      return typeof CSS !== 'undefined' && (CSS.supports('backdrop-filter', 'invert(1)') || CSS.supports('-webkit-backdrop-filter', 'invert(1)'));
    } catch {
      return false;
    }
  }

  start() {
    this.ro = new ResizeObserver(() => this.schedule());
    this.ro.observe(this.sheet);
    this.mo = new MutationObserver(this.onChange);
    this.mo.observe(this.sheet, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'srcset', 'class', 'style', 'hidden', 'open'] });
    this.sheet.addEventListener('load', this.onLoad, true);
    this.sheet.addEventListener('scroll', this.onLoad, true);
    this.sheet.addEventListener('transitionend', this.onLoad, true);
    window.addEventListener('resize', this.onLoad);
    (document as any).fonts?.addEventListener?.('loadingdone', this.onLoad);
    // Pictures can move without anything resizing (a font arriving, a sibling growing): look again
    // now and then; the mask changes only when a hole moved.
    this.timer = setInterval(() => this.update(), 600);
    this.update();
  }

  stop() {
    cancelAnimationFrame(this.frame);
    clearInterval(this.timer);
    window.removeEventListener('resize', this.onLoad);
    (document as any).fonts?.removeEventListener?.('loadingdone', this.onLoad);
    this.ro?.disconnect();
    this.mo?.disconnect();
    this.sheet.removeEventListener('load', this.onLoad, true);
    this.sheet.removeEventListener('scroll', this.onLoad, true);
    this.sheet.removeEventListener('transitionend', this.onLoad, true);
    this.watched.clear();
    this.setMask('none');
    Object.assign(this.lens.style, { width: '', height: '', right: '', bottom: '' });
  }

  private schedule() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.update());
  }

  /** The pictures in the sheet now (see PHOTO_SELECTOR), line art left out. */
  photos(): HTMLElement[] {
    const out = new Set<HTMLElement>();
    this.sheet.querySelectorAll<HTMLElement>(PHOTO_SELECTOR).forEach((el) => out.add(el));
    // Background pictures (a portrait drawn as a CSS background).
    this.sheet.querySelectorAll<HTMLElement>('*').forEach((el) => {
      if (out.has(el)) return;
      const cs = getComputedStyle(el);
      if (isBackgroundPhoto(cs.backgroundImage, cs.backgroundSize)) out.add(el);
    });
    // A picture inside another kept picture needs no hole of its own; line art keeps none.
    return [...out].filter((el) => !el.closest(LINE_ART_SELECTOR) && ![...out].some((o) => o !== el && o.contains(el)));
  }

  update() {
    // The lens covers what the sheet draws, also what overflows it (a sheet laid out as `fixed` on
    // phones: the dark pass makes the sheet their containing block, as the old filter did).
    const w = Math.max(this.sheet.offsetWidth, this.sheet.scrollWidth);
    const h = Math.max(this.sheet.offsetHeight, this.sheet.scrollHeight);
    const grow = w > this.sheet.offsetWidth + 1 || h > this.sheet.offsetHeight + 1;
    const size = grow ? [`${w}px`, `${h}px`] : ['', ''];
    if (this.lens.style.width !== size[0] || this.lens.style.height !== size[1]) {
      Object.assign(this.lens.style, { width: size[0], height: size[1], right: grow ? 'auto' : '', bottom: grow ? 'auto' : '' });
    }
    const lensBox = this.lens.getBoundingClientRect();
    if (!lensBox.width || !lensBox.height) return;
    const holes: Hole[] = [];
    this.list ??= this.photos();
    for (const el of this.list) {
      if (!this.watched.has(el)) { this.watched.add(el); this.ro?.observe(el); }
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      const box = { x: b.left - lensBox.left, y: b.top - lensBox.top, w: b.width, h: b.height };
      const m = matrix2d(cs.transform);
      if (m) {
        holes.push({ ...box, quad: transformedQuad(box.x + box.w / 2, box.y + box.h / 2, el.offsetWidth || box.w, el.offsetHeight || box.h, m) });
        continue;
      }
      // Clipped by a scrolling or overflow-hidden parent: only what shows.
      let clip: { x: number; y: number; w: number; h: number } | null = box;
      for (let p = el.parentElement; p && clip && p !== this.sheet.parentElement; p = p.parentElement) {
        const pcs = getComputedStyle(p);
        if (pcs.overflowX !== 'visible' || pcs.overflowY !== 'visible') {
          const pb = p.getBoundingClientRect();
          clip = intersect(clip, { x: pb.left - lensBox.left, y: pb.top - lensBox.top, w: pb.width, h: pb.height });
        }
      }
      if (!clip) continue;
      const r: [number, number, number, number] = [
        radiusPx(cs.borderTopLeftRadius, box.w), radiusPx(cs.borderTopRightRadius, box.w),
        radiusPx(cs.borderBottomRightRadius, box.w), radiusPx(cs.borderBottomLeftRadius, box.w),
      ];
      holes.push({ ...clip, r: clip === box ? r : undefined });
    }
    this.setMask(lensMask(lensBox.width, lensBox.height, holes));
  }

  private setMask(mask: string) {
    const st = this.lens.style as CSSStyleDeclaration & { webkitMaskImage: string; webkitMaskSize: string; webkitMaskRepeat: string };
    const v = mask === 'none' ? '' : mask;
    if (st.maskImage === v) return;
    st.maskImage = v; st.webkitMaskImage = v;
    st.maskSize = v ? '100% 100%' : ''; st.webkitMaskSize = st.maskSize;
    st.maskRepeat = v ? 'no-repeat' : ''; st.webkitMaskRepeat = st.maskRepeat;
  }
}
