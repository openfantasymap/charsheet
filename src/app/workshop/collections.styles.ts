/**
 * The looks of collections, loaded with the pages that show them (lazy chunks), not in the first
 * bundle: the mission lists, the cards, the master's box, the editors' rows. Tokens only, so dark
 * mode follows. Used with `encapsulation: ViewEncapsulation.None` (the class names are `col-*`;
 * nothing ad-like). Split so each component stays under the 3 kB component-style budget.
 */
export const MISSIONS_CSS = `
.col-badges { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.col-missions { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; counter-reset: none; }
.col-missions li { display: flex; gap: 10px; align-items: baseline; padding: 6px 8px; border-radius: var(--radius); border: 1px solid transparent; }
.col-missions li:nth-child(odd) { background: var(--paper-sunk); }
.col-missions li.current { border-color: var(--gold-deep); background: var(--gold-wash); }
.col-pos { flex: none; min-width: 1.6em; font-weight: 700; color: var(--gold-ink); text-align: right; font-variant-numeric: tabular-nums; }
.col-m-text { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.col-m-text a { color: var(--gold-ink); font-weight: 600; }
.col-m-sec { display: block; color: var(--ink-3); font-size: 12.5px; }
.col-m-actions { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; flex: none; }
.col-status { color: var(--ink-3); }
.col-status.on { color: var(--gold-ink); font-weight: 700; }
.col-status.done { color: var(--ok); font-weight: 600; }
.col-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.col-note { margin: 0; }
@media (max-width: 640px) {
  .col-missions li { flex-wrap: wrap; }
  .col-m-text { flex: 1 1 0; }
  .col-m-actions { flex: 1 1 100%; justify-content: flex-start; padding-left: 2.2em; }
}
`;
export const CARD_CSS = `
.col-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 14px; margin-top: 10px; }
.col-card.col-wide { grid-column: 1 / -1; }
.col-card { display: flex; flex-direction: column; gap: 10px; }
.col-head { display: flex; gap: 12px; align-items: flex-start; }
.col-head > .mat-icon { color: var(--gold-deep); font-size: 30px; width: 30px; height: 30px; flex: none; }
.col-title-text { min-width: 0; }
.col-head h3 { margin: 4px 0 2px; font-size: 19px; overflow-wrap: anywhere; }
.col-head p { margin: 0; }
`;
export const PARTY_CSS = `
.col-next { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; margin: 10px 0; padding: 10px 12px;
  border: 1px solid var(--gold-border); border-radius: var(--radius-lg); background: var(--gold-wash); font-weight: 600; }
.col-next > .mat-icon { color: var(--gold-deep); }
.col-next > span { flex: 1 1 200px; }
.col-party-head { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.col-party-name { font-size: 18px; margin-right: 8px; }
.col-party-pick { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 10px; align-items: end; margin-top: 8px; }
`;
export const EDIT_CSS = `
.col-new { display: flex; flex-direction: column; gap: 10px; }
.col-new .wk-pick { max-height: 320px; overflow-y: auto; }
.col-kinds { border: 0; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); gap: 8px; }
.col-kinds label { display: flex; gap: 8px; align-items: flex-start; padding: 10px 12px; border: 1px solid var(--line); border-radius: var(--radius); cursor: pointer; }
.col-kinds label.on { border-color: var(--gold-deep); background: var(--gold-wash); }
.col-kinds small { display: block; color: var(--ink-3); }
.col-rows { list-style: none; margin: 8px 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.col-row { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 8px 12px; align-items: start; padding: 10px 12px;
  border: 1px solid var(--line); border-radius: var(--radius); background: var(--paper-raised); }
.col-row.off { opacity: .62; background: var(--paper-sunk); }
.col-row-fields { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 2fr) 90px 100px; gap: 8px; }
.col-row-fields .wide { grid-column: 1 / -1; }
.col-row-tools { display: flex; flex-direction: column; gap: 2px; }
.col-row-from { grid-column: 2 / 3; margin: 0; color: var(--ink-3); font-size: 13px; }
.col-row input[type=checkbox] { width: 20px; height: 20px; margin-top: 30px; }
.col-summary { margin: 10px 0; padding: 10px 12px; border-left: 4px solid var(--gold-deep); background: var(--gold-wash); border-radius: var(--radius); }
@media (max-width: 640px) { .col-row-fields { grid-template-columns: minmax(0, 1fr); } }
`;
export const LIB_CSS = `
.lib-book-cols { margin: 6px 0 0; display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; }
.lib-book-cols > span { font-weight: 600; color: var(--ink-2); }
.lib-book-cols a { color: var(--gold-ink); font-weight: 600; }
`;
