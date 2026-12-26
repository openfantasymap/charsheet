/**
 * Print geometry, in millimetres: the CR80 card (ISO/IEC 7810 ID-1, 85.6 × 54 mm, corners
 * 3.18 mm) and the A4 sheet of eight (two columns, four rows, 8 mm gutters for the crop marks).
 */
export const CR80 = { w: 85.6, h: 54, r: 3.18 };
export const A4 = { w: 210, h: 297 };
export const SHEET = { cols: 2, rows: 4, gap: 8 };

export const SHEET_LEFT = (A4.w - (SHEET.cols * CR80.w + (SHEET.cols - 1) * SHEET.gap)) / 2;
export const SHEET_TOP = (A4.h - (SHEET.rows * CR80.h + (SHEET.rows - 1) * SHEET.gap)) / 2;

export function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

/** Where each card goes on an A4 page; `mirrored` for the backs (long-edge duplex). */
export function a4Slots<T>(cards: T[], mirrored: boolean): { card: T; left: number; top: number }[] {
  return cards.map((card, i) => {
    const row = Math.floor(i / SHEET.cols);
    let col = i % SHEET.cols;
    if (mirrored) col = SHEET.cols - 1 - col;
    return {
      card,
      left: +(SHEET_LEFT + col * (CR80.w + SHEET.gap)).toFixed(2),
      top: +(SHEET_TOP + row * (CR80.h + SHEET.gap)).toFixed(2),
    };
  });
}

/** @page for each layout: exact sizes, no margins (the sheet draws its own). */
export const PAGE_CSS: Record<'card' | 'sheet', string> = {
  card: `@page { size: ${CR80.w}mm ${CR80.h}mm; margin: 0 }`,
  sheet: `@page { size: ${A4.w}mm ${A4.h}mm; margin: 0 }`,
};
