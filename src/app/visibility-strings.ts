/**
 * Words for a sheet's private parts (visibility.ts) and the party's house rule about them: English
 * and Italian. They ship with the sheet's page and the party page, not in the first download.
 */
import { addStrings } from './i18n/i18n';

export const VIS_EN: Record<string, string> = {
  'vis.hidden.owner': 'Hidden: only this character’s player and the game master see this part.',
  'vis.hidden.gm': 'For the game master only.',
  'vis.open.owner': 'Private: only you (this character’s player) and the game master see this part. Other players don’t.',
  'vis.open.gm': 'For the game master only: the players don’t see this part.',
  'vis.open.master': 'Private: only this character’s player and you, the game master, see this part.',
  'vis.shared.owner': 'Shared with everyone at the table (this table’s house rule).',
  'vis.shared.gm': 'For the game master only: the players don’t see this part.',
  // the party page: the master's house rule
  'vis.house.title': 'Private parts of the sheets',
  'vis.house.lede': 'Some parts of a {game} sheet are private: {fields}. By default only the character’s player and you (the game master) see them.',
  'vis.house.owner': 'Only the player and the game master (the rules as written)',
  'vis.house.table': 'Everyone at the table (a house rule: open secrets)',
  'vis.house.saved': 'House rule saved.',
  'vis.house.failed': 'Couldn’t save the house rule. Try again.',
  'vis.house.player.owner': 'At this table the private parts of the sheets ({fields}) stay between each player and the game master.',
  'vis.house.player.table': 'House rule: at this table everyone sees the private parts of the sheets ({fields}).',
};

export const VIS_IT: Record<string, string> = {
  'vis.hidden.owner': 'Nascosto: solo chi gioca questo personaggio e il master vedono questa parte.',
  'vis.hidden.gm': 'Solo per il master.',
  'vis.open.owner': 'Privato: solo tu (chi gioca questo personaggio) e il master vedete questa parte. Gli altri giocatori no.',
  'vis.open.gm': 'Solo per il master: i giocatori non vedono questa parte.',
  'vis.open.master': 'Privato: solo chi gioca questo personaggio e tu, il master, vedete questa parte.',
  'vis.shared.owner': 'Condiviso con tutto il tavolo (regola della casa di questo tavolo).',
  'vis.shared.gm': 'Solo per il master: i giocatori non vedono questa parte.',
  'vis.house.title': 'Parti private delle schede',
  'vis.house.lede': 'Alcune parti di una scheda di {game} sono private: {fields}. Di norma le vedono solo chi gioca il personaggio e tu (il master).',
  'vis.house.owner': 'Solo chi gioca e il master (le regole come sono scritte)',
  'vis.house.table': 'Tutto il tavolo (una regola della casa: segreti aperti)',
  'vis.house.saved': 'Regola della casa salvata.',
  'vis.house.failed': 'Non è stato possibile salvare la regola della casa. Riprova.',
  'vis.house.player.owner': 'A questo tavolo le parti private delle schede ({fields}) restano tra ogni giocatore e il master.',
  'vis.house.player.table': 'Regola della casa: a questo tavolo tutti vedono le parti private delle schede ({fields}).',
};

addStrings({ en: VIS_EN, it: VIS_IT });
