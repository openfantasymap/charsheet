/**
 * Dark character sheets, the pure part (no Angular): the user's choice, each system's mode
 * (rules.json `sheetDark`) and the class a sheet gets. ThemeService keeps the choice; the
 * styles are in styles/_sheet-dark.scss and each tuned system's sheet.css.
 */

/** How character sheets look: their light paper, dark, or whatever the app uses now. */
export type SheetThemeChoice = 'paper' | 'dark' | 'app';
/** A system's dark sheet (rules.json `sheetDark`): hand-tuned, the generic pass, or paper only. */
export type SheetDarkMode = 'tuned' | 'auto' | 'off';

/** The menus' sheet choices, in order. */
export const SHEET_THEMES = [
  { id: 'app', icon: 'contrast', label: 'sheetTheme.app' },
  { id: 'paper', icon: 'description', label: 'sheetTheme.paper' },
  { id: 'dark', icon: 'dark_mode', label: 'sheetTheme.dark' },
] as const;

/** Whether sheets are dark for this choice while the app is (or isn't) dark. */
export function sheetIsDark(choice: SheetThemeChoice, appDark: boolean): boolean {
  return choice === 'dark' || (choice === 'app' && appDark);
}

/** A system's dark-sheet mode from its rules.json; systems that don't say keep paper. */
export function sheetDarkMode(rules: any): SheetDarkMode {
  const v = rules?.sheetDark;
  return v === 'tuned' || v === 'auto' ? v : 'off';
}

/**
 * The classes a sheet gets: `sheet-dark` (the sheet's own dark palette, in its sheet.css) or
 * `sheet-auto-dark` (the generic pass in styles/_sheet-dark.scss); none on paper.
 */
export function sheetDarkClass(dark: boolean, mode: SheetDarkMode): '' | 'sheet-dark' | 'sheet-auto-dark' {
  if (!dark || mode === 'off') return '';
  return mode === 'tuned' ? 'sheet-dark' : 'sheet-auto-dark';
}
