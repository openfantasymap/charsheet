/**
 * Words for official SRD references (gm-central §7.19): the line on the compendium page and the
 * editors' field. English and Italian.
 */
import { addStrings } from '../i18n/i18n';

export const SRD_EN: Record<string, string> = {
  'srd.label.srd': 'Official SRD',
  'srd.label.licence': 'Official open licence',
  'srd.inCompendium': 'its rules are already in this compendium',
  'srd.linkOnly': 'only a link: its rules are not copied into this compendium',
  'srd.from': 'the one every {base} game uses',
  'srd.title': 'Official SRD',
  'srd.what': 'SRD: a System Reference Document, the free text of a game’s rules that its publisher offers',
  'srd.help': 'A link to the publisher’s System Reference Document (the free rules text) and its licence. Players see it on the compendium page. It is only a link: nothing is copied. If its rules are already loaded in the compendium (an open dataset built from it), pick that dataset so the page says so.',
  'srd.inherited': 'This ruleset has none of its own: it shows {title}, from {base}. Fill the form to give it its own.',
  'srd.type': 'What it is',
  'srd.typeSrd': 'An SRD (System Reference Document)',
  'srd.typeLicence': 'An open licence, no SRD (the books are the open text)',
  'srd.titleEn': 'Title (English)',
  'srd.titleIt': 'Title (Italian, optional)',
  'srd.url': 'Link',
  'srd.licence': 'Licence',
  'srd.licencePh': 'e.g. CC BY 4.0',
  'srd.licenceUrl': 'Licence link',
  'srd.noteEn': 'Note (English, optional)',
  'srd.noteIt': 'Note (Italian, optional)',
  'srd.dataset': 'Already in the compendium as',
  'srd.noDataset': 'Not in the compendium (a link only)',
  'srd.save': 'Save the reference',
  'srd.remove': 'Remove the reference',
  'srd.needTitle': 'Give the reference a title.',
  'srd.needUrl': 'The link must start with https:// or http://.',
  'srd.badLicenceUrl': 'The licence link must start with https:// or http://.',
};

export const SRD_IT: Record<string, string> = {
  'srd.label.srd': 'SRD ufficiale',
  'srd.label.licence': 'Licenza aperta ufficiale',
  'srd.inCompendium': 'le sue regole sono già in questo compendio',
  'srd.linkOnly': 'solo un link: le sue regole non sono copiate in questo compendio',
  'srd.from': 'quello che usano tutti i giochi {base}',
  'srd.title': 'SRD ufficiale',
  'srd.what': 'SRD: un System Reference Document, il testo gratuito delle regole di un gioco offerto dal suo editore',
  'srd.help': 'Un link al System Reference Document dell’editore (il testo gratuito delle regole) e alla sua licenza. I giocatori lo vedono nella pagina del compendio. È solo un link: non si copia nulla. Se le sue regole sono già caricate nel compendio (un dataset aperto costruito da esso), scegli quel dataset: la pagina lo dirà.',
  'srd.inherited': 'Questo regolamento non ne ha uno proprio: mostra {title}, da {base}. Compila il modulo per dargliene uno.',
  'srd.type': 'Che cos’è',
  'srd.typeSrd': 'Un SRD (System Reference Document)',
  'srd.typeLicence': 'Una licenza aperta, senza SRD (il testo aperto sono i manuali)',
  'srd.titleEn': 'Titolo (inglese)',
  'srd.titleIt': 'Titolo (italiano, facoltativo)',
  'srd.url': 'Link',
  'srd.licence': 'Licenza',
  'srd.licencePh': 'es. CC BY 4.0',
  'srd.licenceUrl': 'Link alla licenza',
  'srd.noteEn': 'Nota (inglese, facoltativa)',
  'srd.noteIt': 'Nota (italiano, facoltativa)',
  'srd.dataset': 'Già nel compendio come',
  'srd.noDataset': 'Non nel compendio (solo un link)',
  'srd.save': 'Salva il riferimento',
  'srd.remove': 'Togli il riferimento',
  'srd.needTitle': 'Dai un titolo al riferimento.',
  'srd.needUrl': 'Il link deve iniziare con https:// o http://.',
  'srd.badLicenceUrl': 'Il link alla licenza deve iniziare con https:// o http://.',
};

addStrings({ en: SRD_EN, it: SRD_IT });
