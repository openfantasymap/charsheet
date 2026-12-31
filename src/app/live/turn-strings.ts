/**
 * Words for whose turn it is, on a player's page during a combat (live-player) and the master's
 * (English and Italian); they ship with those pages (i18n.ts `addStrings`).
 */
import { addStrings } from '../i18n/i18n';

addStrings({
  en: {
    'turn.round': 'Round {n}',
    'turn.of': '{name}’s turn',
    'turn.yours': 'Your turn!',
    'turn.yoursNow': 'Your turn!',
    'turn.notYet': 'The first turn has not started yet',
    'turn.order': 'Turn order',
    'turn.init': 'initiative {n}',
    'turn.initTip': 'Initiative roll',
  },
  it: {
    'turn.round': 'Round {n}',
    'turn.of': 'Tocca a {name}',
    'turn.yours': 'Tocca a te!',
    'turn.yoursNow': 'Tocca a te!',
    'turn.notYet': 'Il primo turno non è ancora iniziato',
    'turn.order': 'Ordine dei turni',
    'turn.init': 'iniziativa {n}',
    'turn.initTip': 'Tiro di iniziativa',
  },
});
