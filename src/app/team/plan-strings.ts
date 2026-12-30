/**
 * Words for a ship's deck plan on its sheet page (team/ship-plan.ts, the shipyard's dialog). English
 * and Italian, typographic apostrophes. They ship with the pages that use them, not in the first download.
 */
import { addStrings } from '../i18n/i18n';

export const PLAN_EN: Record<string, string> = {
  'plan.title': 'Deck plan',
  'plan.draw': 'Draw the ship',
  'plan.edit': 'Edit the plan',
  'plan.view': 'View the plan (read only)',
  'plan.lede': 'Draw the ship’s decks: choose a hull, place the modules, weapons and posts of this sheet on it. The plan becomes the ship’s picture.',
  'plan.counts': '{parts} parts on {decks} decks',
  'plan.counts1': '{parts} parts on one deck',
  'plan.follow': 'Names come from the sheet: rename a module on the sheet below and the plan follows.',
  'plan.deck': 'Deck',
  'plan.dialog': 'Shipyard: the deck plan of {name}',
  'plan.loading': 'Opening the shipyard…',
  'plan.closeX': 'Close the shipyard',
  'plan.saved': 'Deck plan saved',
  'plan.savedPortrait': 'Deck plan saved; it is the ship’s picture now',
  'plan.failed': 'The plan was not saved: {why}',
  'plan.portraitAsk': 'This sheet already has a picture of its own.',
  'plan.portraitHow': 'Keep it, or show the deck plan as the ship’s picture? (Change it any time by saving the plan again.)',
  'plan.keepMine': 'Keep my picture',
  'plan.mine': 'The sheet’s picture now',
  'plan.thePlan': 'The deck plan',
  'plan.usePlan': 'Use the plan',
  'plan.noRender': 'The picture of the plan could not be shown.',
  'plan.forbidden': 'only who may edit this sheet can change its plan',
};

export const PLAN_IT: Record<string, string> = {
  'plan.title': 'Pianta dei ponti',
  'plan.draw': 'Disegna la nave',
  'plan.edit': 'Modifica la pianta',
  'plan.view': 'Guarda la pianta (sola lettura)',
  'plan.lede': 'Disegna i ponti della nave: scegli uno scafo, piazzaci sopra i moduli, le armi e le postazioni di questa scheda. La pianta diventa l’immagine della nave.',
  'plan.counts': '{parts} parti su {decks} ponti',
  'plan.counts1': '{parts} parti su un ponte',
  'plan.follow': 'I nomi vengono dalla scheda: rinomina un modulo sulla scheda qui sotto e la pianta lo segue.',
  'plan.deck': 'Ponte',
  'plan.dialog': 'Cantiere: la pianta dei ponti di {name}',
  'plan.loading': 'Apertura del cantiere…',
  'plan.closeX': 'Chiudi il cantiere',
  'plan.saved': 'Pianta dei ponti salvata',
  'plan.savedPortrait': 'Pianta dei ponti salvata; ora è l’immagine della nave',
  'plan.failed': 'La pianta non è stata salvata: {why}',
  'plan.portraitAsk': 'Questa scheda ha già un’immagine sua.',
  'plan.portraitHow': 'Tenerla, o mostrare la pianta come immagine della nave? (Puoi cambiare idea salvando di nuovo la pianta.)',
  'plan.keepMine': 'Tieni la mia immagine',
  'plan.mine': 'L’immagine attuale della scheda',
  'plan.thePlan': 'La pianta dei ponti',
  'plan.usePlan': 'Usa la pianta',
  'plan.noRender': 'Non è stato possibile mostrare l’immagine della pianta.',
  'plan.forbidden': 'solo chi può modificare questa scheda ne cambia la pianta',
};

addStrings({ en: PLAN_EN, it: PLAN_IT });
