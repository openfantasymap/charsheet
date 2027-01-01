/**
 * The agency editor's looks (its own lazy chunk). Tokens only, so dark mode follows; class names
 * `ag-*` (agency: nothing ad-like). With `ViewEncapsulation.None` these are global once loaded, so
 * the pieces every screen of the editor needs live with the list (the parent, always there), and
 * each component stays under the 3 kB component-style budget.
 */
export const AGENCY_LIST_CSS = `
.ag-head { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: flex-start; justify-content: space-between; }
.ag-head h2 { margin: 0 0 4px; }
.ag-list { list-style: none; margin: 8px 0 0; padding: 0; border-top: 1px solid var(--line); }
.ag-row { display: flex; gap: 12px; align-items: center; padding: 12px 2px; border-bottom: 1px solid var(--line); flex-wrap: wrap; }
.ag-swatch { width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; font-weight: 800; flex: none; border: 1px solid var(--line); }
.ag-main { flex: 1 1 240px; display: grid; gap: 4px; min-width: 0; }
.ag-name { font-weight: 700; font-size: 17px; color: var(--ink); overflow-wrap: anywhere; }
.ag-meta { color: var(--ink-2); font-size: 14px; }
.ag-back { display: inline-flex; align-items: center; gap: 4px; min-height: 40px; color: var(--gold-ink); margin-bottom: 4px; }
.ag-sec { display: grid; gap: 10px; margin: 0 0 14px; min-width: 0; }
.ag-sec h3 { display: flex; align-items: center; gap: 8px; margin: 0; }
.ag-sec > .hint, .ag-sec > p { margin: 0; }
.ag-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); gap: 12px 14px; }
.ag-wide { grid-column: 1 / -1; }
.ag-check { display: flex; gap: 10px; align-items: flex-start; min-height: 44px; cursor: pointer; }
.ag-check input { width: 20px; height: 20px; margin: 2px 0 0; flex: none; accent-color: var(--gold-deep); }
.ag-check > span { display: grid; gap: 2px; min-width: 0; }
.ag-err { color: var(--stamp); font-size: 13px; font-weight: 600; }
.ag-form fieldset, fieldset.ag-layouts, fieldset.ag-theme { margin: 0; min-width: 0; }
.ag-form > fieldset { border: 0; padding: 0; }
.cp-input[aria-invalid=true] { border-color: var(--stamp); }
.ag-upload { position: relative; display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 16px; border: 1px solid var(--line-strong);
  border-radius: 999px; cursor: pointer; font-weight: 600; color: var(--gold-ink); background: var(--paper-raised); }
.ag-upload input { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; }
.ag-upload:focus-within { outline: 2px solid var(--focus); outline-offset: 2px; }
.ag-title { display: grid; gap: 6px; margin-bottom: 12px; } .ag-title h2 { margin: 0; overflow-wrap: anywhere; }
.ag-danger { border-color: var(--stamp-border); }
.ag-inline { font-size: 16px; width: 16px; height: 16px; vertical-align: -3px; }
`;

export const AGENCY_EDITOR_CSS = `
.ag-edit { display: grid; grid-template-columns: minmax(0, 1fr) minmax(300px, 380px); gap: 20px; align-items: start; }
.ag-form { order: 1; min-width: 0; }
.ag-preview { order: 2; position: sticky; top: 72px; display: grid; gap: 8px; min-width: 0; }
.ag-preview-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; } .ag-preview h3 { margin: 0; }
.ag-fig { margin: 0; } .ag-fig figcaption { font-size: 13px; color: var(--ink-2); margin-bottom: 4px; }
.ag-preview agent-card { display: block; max-width: 100%; }
.ag-seg { display: inline-flex; border: 1px solid var(--line-strong); border-radius: 999px; overflow: hidden; }
.ag-seg button { min-height: 36px; min-width: 44px; border: 0; background: transparent; color: var(--ink-2); font: inherit; font-weight: 700; cursor: pointer; }
.ag-seg button[aria-pressed=true] { background: var(--gold-wash); color: var(--gold-ink); }
.ag-contrast { border: 1px solid var(--warn-border); background: var(--warn-wash); color: var(--warn); border-radius: var(--radius); padding: 8px 10px; font-size: 14px; }
.ag-contrast b { display: flex; gap: 6px; align-items: center; } .ag-contrast ul { margin: 4px 0 0; padding-left: 18px; }
fieldset.ag-layouts, fieldset.ag-theme { border: 1px solid var(--line); border-radius: var(--radius); padding: 8px 12px; }
.ag-layouts legend, .ag-theme legend { font-weight: 700; padding: 0 4px; }
.ag-colours { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr)); gap: 12px; }
.ag-colour { display: grid; grid-template-columns: 44px minmax(0, 1fr); gap: 2px 10px; align-items: end; margin: 6px 0; }
.ag-colour input[type=color] { width: 44px; height: 40px; padding: 2px; border: 1px solid var(--line-strong); border-radius: var(--radius); background: var(--paper-raised); cursor: pointer; }
.ag-colour .ag-err { grid-column: 2; }
.ag-label-row { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1fr); gap: 6px 8px; align-items: center; margin: 4px 0; }
.ag-label-head { font-size: 13px; color: var(--ink-2); font-weight: 700; }
.ag-labels summary { cursor: pointer; min-height: 36px; font-weight: 600; }
.ag-file { display: flex; gap: 14px; align-items: flex-start; flex-wrap: wrap; }
.ag-seal-box { width: 96px; height: 96px; border: 1px dashed var(--line-strong); border-radius: 50%; display: grid; place-items: center;
  background: var(--paper-sunk); overflow: hidden; flex: none; color: var(--ink-3); }
.ag-seal-box img { max-width: 100%; max-height: 100%; }
.ag-file-main { flex: 1 1 220px; display: grid; gap: 6px; min-width: 0; } .ag-file-state { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
.ag-font { display: grid; gap: 8px; padding: 10px 0 0; border-top: 1px solid var(--line); } .ag-font h4 { margin: 0; }
.ag-save { margin-top: 4px; display: grid; gap: 8px; padding: 12px 14px; background: var(--paper-raised);
  border: 1px solid var(--gold-border); border-radius: var(--radius-lg); box-shadow: 0 -4px 16px rgb(0 0 0 / .1); }
.ag-save-state { margin: 0; font-weight: 700; } .ag-save.ag-live { position: sticky; bottom: 0; z-index: 2; }
@media (max-width: 959px) { .ag-edit { grid-template-columns: minmax(0, 1fr); } .ag-preview { position: static; order: 0; } }
@media (max-width: 599px) { .ag-label-row { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .ag-label-key { grid-column: 1 / -1; } .ag-label-head { display: none; } }
`;

export const AGENCY_RANKS_CSS = `
.ag-ranks { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
.ag-ranks > li { padding: 8px 12px; border-bottom: 1px solid var(--line); display: grid; gap: 6px; }
.ag-rk-top { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; }
.ag-rk-no { display: inline-grid; place-items: center; min-width: 28px; height: 28px; border-radius: 50%; background: var(--gold-wash); color: var(--gold-ink);
  font-weight: 800; font-variant-numeric: tabular-nums; }
.ag-rk-icon { width: 28px; height: 28px; object-fit: contain; }
.ag-rk-name { flex: 1 1 180px; min-width: 0; overflow-wrap: anywhere; }
.ag-rk-actions { display: inline-flex; flex-wrap: wrap; gap: 2px; align-items: center; margin-left: auto; }
.ag-rk-reason { max-width: 560px; }
`;
