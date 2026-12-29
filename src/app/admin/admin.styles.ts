/**
 * The administration panel's looks, loaded with the panel (a lazy chunk), not in the first bundle.
 * Tokens only, so dark mode follows. Used with `encapsulation: ViewEncapsulation.None`; the class
 * names are `cp-*` (control panel: nothing ad-like). Split so each component stays under the 3 kB
 * component-style budget.
 */
export const SHELL_CSS = `
.cp-page { max-width: 1120px; }
.cp-tabs { display: flex; gap: 4px; flex-wrap: wrap; border-bottom: 1px solid var(--line-strong); margin: -8px 0 20px; }
.cp-tabs a { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 14px; text-decoration: none; color: var(--ink-2);
  font-weight: 600; border-bottom: 3px solid transparent; margin-bottom: -1px; }
.cp-tabs a:hover { color: var(--ink); }
.cp-tabs a.active { color: var(--ink); border-bottom-color: var(--gold-deep); }
.cp-tabs .mat-icon { font-size: 20px; width: 20px; height: 20px; }
.cp-pill { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; font-weight: 700; padding: 2px 10px 2px 6px; border-radius: 999px;
  border: 1px solid transparent; white-space: nowrap; }
.cp-pill .mat-icon { font-size: 18px; width: 18px; height: 18px; }
.cp-ok { background: var(--ok-wash); color: var(--ok); }
.cp-warn { background: var(--warn-wash); color: var(--warn); border-color: var(--warn-border); }
.cp-down { background: var(--stamp-wash); color: var(--stamp); border-color: var(--stamp-border); }
.cp-off, .cp-loading { background: var(--paper-sunk); color: var(--ink-2); }
.cp-chip { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; padding: 1px 8px; border-radius: 999px; background: var(--paper-sunk);
  color: var(--ink-2); white-space: nowrap; }
.cp-chip .mat-icon { font-size: 16px; width: 16px; height: 16px; }
.cp-chip.gold { background: var(--gold-wash); color: var(--gold-ink); }
.cp-chips { display: flex; flex-wrap: wrap; gap: 4px 6px; align-items: center; }
.cp-facts { display: flex; flex-wrap: wrap; gap: 2px 14px; color: var(--ink-2); font-size: 14px; margin: 4px 0 0; padding: 0; list-style: none; }
.cp-code { font-family: var(--font-mono, ui-monospace, monospace); font-size: 13px; letter-spacing: .02em; overflow-wrap: anywhere; }
.cp-input, .cp-select { min-height: 40px; padding: 6px 10px; border: 1px solid var(--line-strong); border-radius: var(--radius); background: var(--paper-raised);
  color: var(--ink); font: inherit; box-sizing: border-box; max-width: 100%; }
.cp-input:focus-visible, .cp-select:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; }
.cp-field { display: grid; gap: 4px; min-width: 0; }
.cp-field > span { font-weight: 600; font-size: 14px; }
.cp-linkbtn { background: none; border: 0; padding: 0 4px; min-height: 32px; color: var(--gold-ink); font: inherit; font-size: 13px; cursor: pointer; text-decoration: underline; }
.cp-h2 { display: flex; align-items: center; gap: 8px; margin: 0 0 4px; }
@media (max-width: 599px) { .cp-tabs a { flex: 1 1 0; justify-content: center; padding: 0 6px; } .cp-tabs .cp-tab-word { font-size: 14px; } }
`;

export const STATUS_CSS = `
.cp-summary { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 12px 14px; border-radius: var(--radius-lg); margin-bottom: 16px;
  border: 1px solid var(--line); background: var(--paper-raised); }
.cp-summary .mat-icon { font-size: 28px; width: 28px; height: 28px; }
.cp-summary.cp-ok .mat-icon { color: var(--ok); } .cp-summary.cp-warn .mat-icon, .cp-summary.cp-down .mat-icon { color: inherit; }
.cp-summary p { margin: 0; flex: 1 1 240px; font-weight: 600; }
.cp-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 14px; }
.cp-card { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.cp-card.cp-is-down { border-color: var(--stamp-border); }
.cp-card.cp-is-warn { border-color: var(--warn-border); }
.cp-card-head { display: flex; align-items: flex-start; gap: 8px; justify-content: space-between; }
.cp-card-head h3 { margin: 0; font-size: 18px; }
.cp-card-sub { margin: 0; color: var(--ink-3); font-size: 14px; }
.cp-card-body { margin: 4px 0 0; padding: 0; list-style: none; display: grid; gap: 4px; font-size: 15px; }
.cp-card-body li { overflow-wrap: anywhere; min-width: 0; }
.cp-card-foot { margin-top: auto; display: flex; align-items: center; gap: 6px; justify-content: space-between; color: var(--ink-3); font-size: 13px; }
.cp-fix { background: var(--stamp-wash); border: 1px solid var(--stamp-border); border-radius: var(--radius); padding: 8px 10px; font-size: 14px; }
.cp-repos { margin: 0; padding-left: 18px; font-size: 14px; }
.cp-cmd { margin: 6px 0 0; padding: 6px 8px; background: var(--paper-raised); border-radius: var(--radius); overflow-x: auto; white-space: pre; font-size: 13px; max-width: 100%; box-sizing: border-box; }
.cp-impact, .cp-warn-text { color: var(--warn); }
.cp-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr)); gap: 14px; }
.cp-mini { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
.cp-mini li { display: flex; flex-wrap: wrap; gap: 2px 12px; justify-content: space-between; padding: 8px 2px; border-bottom: 1px solid var(--line); font-size: 15px; }
.cp-mini .cp-name { font-weight: 600; overflow-wrap: anywhere; min-width: 0; }
`;

export const PEOPLE_CSS = `
.cp-roles { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 330px), 1fr)); gap: 14px; }
.cp-role h3 { display: flex; align-items: center; gap: 8px; margin: 0; }
.cp-role > p { margin: 4px 0 8px; color: var(--ink-2); font-size: 14px; }
.cp-holders { list-style: none; margin: 0 0 8px; padding: 0; border-top: 1px solid var(--line); }
.cp-holders li { padding: 8px 2px; border-bottom: 1px solid var(--line); display: grid; gap: 2px; }
.cp-holder-top { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; justify-content: space-between; }
.cp-who { font-weight: 600; overflow-wrap: anywhere; }
.cp-holders .cp-chip { white-space: normal; }
.cp-why { color: var(--ink-2); font-size: 14px; overflow-wrap: anywhere; }
.cp-form { display: grid; gap: 10px; padding: 12px; margin: 8px 0; border: 1px solid var(--gold-border); background: var(--gold-wash); border-radius: var(--radius); }
.cp-form.danger { border-color: var(--stamp-border); background: var(--stamp-wash); }
.cp-form-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.cp-picks { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.cp-picks button { width: 100%; text-align: left; min-height: 44px; padding: 6px 10px; border: 1px solid var(--line); border-radius: var(--radius);
  background: var(--paper-raised); color: var(--ink); font: inherit; cursor: pointer; display: grid; }
.cp-picks button:hover, .cp-picks button:focus-visible { border-color: var(--gold-deep); }
.cp-picked { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.cp-search { display: flex; gap: 8px; flex-wrap: wrap; align-items: end; margin-bottom: 8px; }
.cp-search .cp-field { flex: 1 1 280px; }
.cp-person { display: grid; gap: 4px; padding: 10px 2px; border-bottom: 1px solid var(--line); }
.cp-person-top { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; }
.cp-trail li { font-size: 14px; }
`;

export const CATALOGUE_CSS = `
.cp-counts { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 16px; padding: 0; list-style: none; }
.cp-counts li { background: var(--paper-raised); border: 1px solid var(--line); border-radius: var(--radius); padding: 8px 12px; min-width: 110px; }
.cp-counts b { display: block; font-size: 22px; font-variant-numeric: tabular-nums; }
.cp-counts span { color: var(--ink-2); font-size: 14px; }
.cp-filters { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: end; margin-bottom: 8px; }
.cp-filters .cp-field:first-child { flex: 1 1 240px; }
.cp-jump { display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; margin: 0 0 8px; }
.cp-jump a { color: var(--gold-ink); min-height: 32px; display: inline-flex; align-items: center; }
.cp-work { display: grid; gap: 2px; padding: 10px 2px; border-bottom: 1px solid var(--line); }
.cp-work-top { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; justify-content: space-between; }
.cp-work a.cp-title { font-weight: 600; color: var(--gold-ink); overflow-wrap: anywhere; }
.cp-more { margin-top: 10px; }
`;
