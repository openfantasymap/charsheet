/**
 * Words of the printed agent cards (/agent/print): English and Italian. They join the app's
 * dictionaries when the print page loads (i18n.ts `addStrings`), so the first bundle stays small.
 */
import { addStrings } from '../i18n/i18n';

export const PRINT_EN: Record<string, string> = {
  'print.partyPaper': 'A party prints on A4 sheets, eight cards a page.',
  'print.hintMine': 'Your own card prints everything on it, also what your public card hides.',
  'print.hintParty': 'Each player’s public card, as anyone sees it; other agents’ codes print only in the agency’s glyphs. A player who holds no card of this agency gets their AOTM card.',
  'print.title': 'Print the ID card',
  'print.lede': 'Credit-card size (85.6 × 54 mm), front and back. The back has your agent code and a QR code to your public card.',
  'print.agency': 'Agency',
  'print.whose': 'Whose cards',
  'print.justMe': 'Just mine',
  'print.partyOption': 'Everyone in {name}',
  'print.layout': 'Paper',
  'print.layoutCard': 'Card printer: one card per page (85.6 × 54 mm)',
  'print.layoutSheet': 'A4 sheet with crop marks: eight cards a page',
  'print.print': 'Print',
  'print.back': 'Back to my card',
  'print.hintCard': 'For card printers. Print at 100% (in the print dialog: scale 100% or “actual size”, margins none): each card has its own front and back page.',
  'print.hintSheet': 'Print at 100% (scale 100% or “actual size”, margins none) on both sides, flipping on the long edge, then cut along the crop marks (the short lines at the corners).',
  'print.preview': '{n, plural, one {# card} other {# cards}} to print',
  'print.front': 'Front',
  'print.backSide': 'Back',
  'print.qrAlt': 'QR code to the public card',
  'print.fronts': 'Fronts',
  'print.backs': 'Backs',
  'print.sheetFronts': 'Fronts: print both sides, flip on the long edge, cut along the marks.',
  'print.sheetBacks': 'Backs (mirrored, to match the fronts).',
};

export const PRINT_IT: Record<string, string> = {
  'print.partyPaper': 'Un gruppo si stampa su fogli A4, otto tesserini per pagina.',
  'print.hintMine': 'Il tuo tesserino stampa tutto ciò che c’è sopra, anche quello che il tesserino pubblico nasconde.',
  'print.hintParty': 'Il tesserino pubblico di ogni giocatore, come lo vede chiunque; i codici degli altri agenti si stampano solo nei glifi dell’agenzia. Chi non ha un tesserino di questa agenzia riceve il suo tesserino AOTM.',
  'print.title': 'Stampa il tesserino',
  'print.lede': 'Formato carta di credito (85,6 × 54 mm), fronte e retro. Sul retro ci sono il tuo codice agente e un QR code verso il tuo tesserino pubblico.',
  'print.agency': 'Agenzia',
  'print.whose': 'Di chi',
  'print.justMe': 'Solo il mio',
  'print.partyOption': 'Tutti in {name}',
  'print.layout': 'Carta',
  'print.layoutCard': 'Stampante per tessere: un tesserino per pagina (85,6 × 54 mm)',
  'print.layoutSheet': 'Foglio A4 con crocini di taglio: otto tesserini per pagina',
  'print.print': 'Stampa',
  'print.back': 'Torna al tesserino',
  'print.hintCard': 'Per stampanti di tessere. Stampa al 100% (nella finestra di stampa: scala 100% o «dimensioni reali», margini nessuno): ogni tesserino ha la sua pagina di fronte e di retro.',
  'print.hintSheet': 'Stampa al 100% (scala 100% o «dimensioni reali», margini nessuno) fronte-retro, girando sul lato lungo, poi taglia lungo i crocini (le linee corte agli angoli).',
  'print.preview': '{n, plural, one {# tesserino} other {# tesserini}} da stampare',
  'print.front': 'Fronte',
  'print.backSide': 'Retro',
  'print.qrAlt': 'QR code verso il tesserino pubblico',
  'print.fronts': 'Fronti',
  'print.backs': 'Retri',
  'print.sheetFronts': 'Fronti: stampa fronte-retro, gira sul lato lungo, taglia lungo i crocini.',
  'print.sheetBacks': 'Retri (specchiati, per combaciare con i fronti).',
};

addStrings({ en: PRINT_EN, it: PRINT_IT });
