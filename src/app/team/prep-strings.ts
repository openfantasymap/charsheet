/**
 * Words for prepared ships and crews (team/prep.ts): "New ship or crew", the sheet page's frame
 * and "Give it to a party", the party page's offers and "Bring one of mine", the new party's
 * "Also add the party's ship". English and Italian, typographic apostrophes. They ship with the
 * pages that use them, not in the first download.
 */
import { addStrings } from '../i18n/i18n';

export const PREP_EN: Record<string, string> = {
  // ------------------------------------------------------------ "New character"
  'prep.titleTeams': 'New ship or crew',
  'prep.ledeTeams': 'A ship or a crew for a party: make it now, fill it in, and bring it to the party when you’re ready. Until then it’s yours, in your archive.',
  'prep.newKind': 'New {kind}',
  'prep.cardHint': '{kind}: one sheet the whole party shares. Make it here and give it to a party you run, or offer it to one you play in.',
  'prep.showAll': 'Show every game and character',
  'prep.onlyTeams': 'Only ships and crews',

  // ------------------------------------------------------------ the archive and the sheet page
  'prep.notInParty': 'Not with a party yet',
  'prep.eyebrow': '{kind} · yours',
  'prep.frame': 'This {kind} is yours for now: only you see it and edit it. Give it to a party and it becomes the party’s sheet: everyone seated there sees it.',
  'prep.give': 'Give it to a party…',
  'prep.offeredTo': 'Offered to {party}: waiting for the game master to accept it.',
  'prep.withdraw': 'Withdraw the offer',
  'prep.withdrawn': 'Offer withdrawn: {name} stays in your archive',

  // ------------------------------------------------------------ "Give it to a party"
  'prep.giveTitle': 'Give {name} to a party',
  'prep.giveLede': 'It moves into the party with everything on it, and can come back to you later. In a party you run it goes in at once; in one you play in, the game master accepts it first (until then you can withdraw the offer).',
  'prep.youRun': 'You run it: it goes in at once',
  'prep.youPlay': 'You play in it: the game master accepts it',
  'prep.bringIn': 'Give it to this party',
  'prep.offer': 'Offer it (the game master accepts)',
  'prep.offeredHere': 'Offered: waiting for the game master',
  'prep.noParty': 'None of your parties plays {game} yet.',
  'prep.newParty': 'Create a party with it',
  'prep.broughtIn': '{name} is the sheet of {party} now',
  'prep.offered': '{name} offered to {party}: the game master will answer',
  'prep.loading': 'Looking at your parties…',

  // ------------------------------------------------------------ the party page
  'prep.calloutTitle': 'This game has a sheet for the whole party',
  'prep.calloutPlain': 'One sheet the whole party shares: everyone seated sees it.',
  'prep.bringMine': 'Use {name} from your archive',
  'prep.offersTitle': 'Offered by the players',
  'prep.offersLede': 'A player prepared it and offers it to the party. Accept it and it becomes the party’s sheet (you edit it from then on, and can give it back later); decline it and it stays in their archive.',
  'prep.offerRow': '{kind} · offered by {by}',
  'prep.accept': 'Accept',
  'prep.decline': 'Decline',
  'prep.declineNamed': 'Decline {name}',
  'prep.accepted': '{name} is the party’s sheet now',
  'prep.declined': '{name} declined: it stays with its player',
  'prep.yourOffer': '{kind} · you offered it: waiting for the game master. If accepted, it moves into the party; the game master can give it back to you later.',
  'prep.offerMine': 'Offer {name} to the party',
  'prep.offerNote': 'If the game master accepts it, it moves into the party: the game master edits it (and the players, if allowed), and can give it back to you later.',
  'prep.prepareHint': 'Want to propose the party’s {kind}? Prepare one and offer it here: the game master decides.',
  'prep.prepare': 'Prepare one',
  'prep.giveBack': 'Give it back to {name}',
  'prep.giveBackText': '{name} brought it: you can also give it back to them, with everything on it.',
  'prep.givenBack': '{name} is back in the archive of {who}',
  'team.change.brought': '{who} brought it to the party',

  // ------------------------------------------------------------ a new party
  'prep.partyLegend': 'The party’s sheet',
  'prep.partyHint': 'One sheet the whole party shares (its {kind}): everyone seated sees it. You can also add it later, on the party’s page.',
  'prep.alsoCreate': 'Also create the party’s {kind}',
  'prep.nameLabel': 'Its name',
  'prep.bringOne': 'Use {name} from your archive',
  'prep.partyTeamFailed': 'The party is ready, but its sheet isn’t: {why}. Add it from the party’s page.',

  // ------------------------------------------------------------ the importer
  'prep.imported': '{kind}: open it and give it to a party',
};

export const PREP_IT: Record<string, string> = {
  'prep.titleTeams': 'Nuova nave o banda',
  'prep.ledeTeams': 'Una nave o una banda per un gruppo: creala adesso, compilala e portala nel gruppo quando vuoi. Fino ad allora è tua, nel tuo archivio.',
  'prep.newKind': 'Nuova scheda: {kind}',
  'prep.cardHint': '{kind}: una scheda che tutto il gruppo condivide. Creala qui e dalla a un gruppo che conduci, o offrila a uno in cui giochi.',
  'prep.showAll': 'Mostra tutti i giochi e i personaggi',
  'prep.onlyTeams': 'Solo navi e bande',

  'prep.notInParty': 'Non ancora in un gruppo',
  'prep.eyebrow': '{kind} · tua',
  'prep.frame': 'Per ora questa {kind} è tua: solo tu la vedi e la modifichi. Dalla a un gruppo e diventa la scheda del gruppo: la vede chi è seduto al tavolo.',
  'prep.give': 'Dalla a un gruppo…',
  'prep.offeredTo': 'Offerta a {party}: il master deve accettarla.',
  'prep.withdraw': 'Ritira l’offerta',
  'prep.withdrawn': 'Offerta ritirata: {name} resta nel tuo archivio',

  'prep.giveTitle': 'Dai {name} a un gruppo',
  'prep.giveLede': 'Passa al gruppo con tutto quello che c’è scritto, e potrà tornare a te più avanti. In un gruppo che conduci entra subito; in uno in cui giochi, prima la accetta il master (fino ad allora puoi ritirare l’offerta).',
  'prep.youRun': 'Lo conduci tu: entra subito',
  'prep.youPlay': 'Ci giochi: la accetta il master',
  'prep.bringIn': 'Dalla a questo gruppo',
  'prep.offer': 'Offrila (la accetta il master)',
  'prep.offeredHere': 'Offerta: in attesa del master',
  'prep.noParty': 'Nessuno dei tuoi gruppi gioca ancora a {game}.',
  'prep.newParty': 'Crea un gruppo con questa scheda',
  'prep.broughtIn': '{name} ora è la scheda di {party}',
  'prep.offered': '{name} offerta a {party}: risponderà il master',
  'prep.loading': 'Guardo i tuoi gruppi…',

  'prep.calloutTitle': 'Questo gioco ha una scheda per tutto il gruppo',
  'prep.calloutPlain': 'Una scheda che tutto il gruppo condivide: la vede chi è seduto al tavolo.',
  'prep.bringMine': 'Usa {name} dal tuo archivio',
  'prep.offersTitle': 'Offerte dai giocatori',
  'prep.offersLede': 'Un giocatore l’ha preparata e la offre al gruppo. Accettala e diventa la scheda del gruppo (da allora la modifichi tu, e puoi restituirgliela); rifiutala e resta nel suo archivio.',
  'prep.offerRow': '{kind} · offerta da {by}',
  'prep.accept': 'Accetta',
  'prep.decline': 'Rifiuta',
  'prep.declineNamed': 'Rifiuta {name}',
  'prep.accepted': '{name} ora è la scheda del gruppo',
  'prep.declined': '{name} rifiutata: resta al suo giocatore',
  'prep.yourOffer': '{kind} · l’hai offerta tu: in attesa del master. Se la accetta, passa al gruppo; il master può restituirtela più avanti.',
  'prep.offerMine': 'Offri {name} al gruppo',
  'prep.offerNote': 'Se il master la accetta, passa al gruppo: la modifica il master (e i giocatori, se lo consente), che può anche restituirtela più avanti.',
  'prep.prepareHint': 'Vuoi proporre la scheda del gruppo ({kind})? Preparala e offrila qui: decide il master.',
  'prep.prepare': 'Preparala',
  'prep.giveBack': 'Restituiscila a {name}',
  'prep.giveBackText': 'L’ha portata {name}: puoi anche restituirgliela, con tutto quello che c’è scritto.',
  'prep.givenBack': '{name} è tornata nell’archivio di {who}',
  'team.change.brought': '{who} l’ha portata nel gruppo',

  'prep.partyLegend': 'La scheda del gruppo',
  'prep.partyHint': 'Una scheda che tutto il gruppo condivide ({kind}): la vede chi è seduto al tavolo. Puoi aggiungerla anche dopo, nella pagina del gruppo.',
  'prep.alsoCreate': 'Crea anche la scheda del gruppo: {kind}',
  'prep.nameLabel': 'Il suo nome',
  'prep.bringOne': 'Usa {name} dal tuo archivio',
  'prep.partyTeamFailed': 'Il gruppo è pronto, ma la sua scheda no: {why}. Aggiungila dalla pagina del gruppo.',

  'prep.imported': '{kind}: aprila e dalla a un gruppo',
};

addStrings({ en: PREP_EN, it: PREP_IT });
