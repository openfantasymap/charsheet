/**
 * The shape of a 5e edition's level tables (character/data/levels.json for the 2024 rules, SRD 5.2;
 * character/data-2014/levels.json for the 2014 rules, SRD 5.1), as the level-up wizard reads them.
 * Written by scripts/gen-dnd5e-creation.mjs (SRD 5.2) and scripts/gen-dnd5e-srd51.mjs (SRD 5.1).
 * Words are `{en, it}` objects (localised when loaded). Pure types: no Angular.
 */

/** Words in English and Italian (a plain string once localised). */
export type Words = { en: string; it: string } | string;

/** One option of a choice (a fighting style, an invocation, a metamagic option, a subclass's pick). */
export interface LevelOption {
  key: string;
  label: Words;
  text?: Words;
  /** Lowest class level it can be taken at (an invocation's "Level 5+ Warlock"). */
  minLevel?: number;
  /** What it needs besides the level: another option taken earlier (`Pact of the Blade`), a cantrip known. */
  requires?: { option?: string; cantrip?: string; text?: Words };
  /** Can be taken more than once (Agonizing Blast, Lessons of the First Ones). */
  repeatable?: boolean;
  /** Items it adds to the sheet (a feat item, spells always prepared). */
  items?: any[];
  /** Spells it lets you choose (Blessed Warrior: two Cleric cantrips): `count` of `level` from the `list` class's spells. */
  spells?: { count: number; level: number; list: string };
}

/** A choice a level asks for, besides the ones the wizard works out (ASI, subclass, spells, mastery, invocations). */
export interface LevelChoice {
  /** Unique within the class. */
  id: string;
  /**
   * `fightingStyle`: options from LevelsData.fightingStyles. `expertise`: skills you are proficient in, `count` of them
   * (`options` narrows the list: Scholar's six). `languages`: `count` languages. `skills`: `count` skills (`options` or any).
   * `metamagic`: options from LevelsData.metamagic. `choose`: its own `options`. `spells`: `count` spells of `spellLevel`
   * (or up to `maxSpellLevel`) from the `list` class's spells (`any`: every list).
   */
  kind: 'fightingStyle' | 'expertise' | 'languages' | 'skills' | 'metamagic' | 'choose' | 'spells';
  label: Words;
  help?: Words;
  count: number;
  options?: LevelOption[] | string[];
  /** The feature it belongs to (the feat item the choice's words go on): "Fighting Style", "Hunter's Prey". */
  feature?: string;
  spellLevel?: number;
  maxSpellLevel?: number;
  list?: string;
  /** Only with this subclass (a subclass feature's choice). */
  subclass?: string;
}

/** A class level's row of the class's table. */
export interface LevelRow {
  level: number;
  /** The proficiency bonus column (the character's level decides it when multiclassed). */
  pb: number;
  /** The Class Features column, by name ("Ability Score Improvement", "Fighter Subclass", "Subclass feature" …). */
  features: string[];
  cantrips?: number;
  /** 2024: Prepared Spells; 2014: Spells Known for bards, sorcerers, warlocks and rangers. */
  prepared?: number;
  known?: number;
  /** The class's own slots by spell level (index 0 = level 1), single-classed. */
  slots: number[];
  /** Pact Magic: [slots, slot level]. */
  pact?: [number, number];
  /** The class's other columns ("Rages": 3, "Weapon Mastery": 3, "Eldritch Invocations": 5, "Sneak Attack": "3d6"). */
  cols: Record<string, string | number>;
}

export interface ClassLevels {
  name: string;
  /** Hit die sides (12, 10, 8, 6). */
  hd: number;
  progression: 'none' | 'full' | 'half' | 'pact';
  /** Spellcasting ability ('' for none). */
  ability: '' | 'int' | 'wis' | 'cha';
  /** Multiclassing: a score of 13 in these (`primaryAny`: in one of them, else in all). */
  primary: string[];
  primaryAny: boolean;
  /** What a first level in this class gives a multiclassed character. */
  multiclass: { text: Words; armor: string[]; weapons?: Words; skills?: { count: number; options: string[] }; tools?: { count: number; options: string[] } };
  /** The level the subclass comes at, and the SRD's one subclass (its features by level). */
  subclassLevel: number;
  subclass: {
    name: string; text?: Words; features: Record<string, string[]>; items?: any[];
    /** Spells always prepared from a class level on ("3": ["Aid", "Bless" …]): a domain's or an oath's spells. */
    spells?: Record<string, string[]>;
  };
  /**
   * How spells are counted: `prepared` (the table's Prepared Spells, 2024), `known` (the table's Spells Known, 2014),
   * `formula` (2014 clerics, druids, paladins and wizards: the ability modifier plus the level, or half of it), `none`.
   */
  spells: 'prepared' | 'known' | 'formula' | 'none';
  formula?: { half: boolean; min: number };
  /** A wizard: two spells added to the spellbook at every level after 1. */
  spellbook: boolean;
  /** Names of the class-specific columns, in the table's order. */
  cols: string[];
  /** rows[0] is level 1 … rows[19] level 20. */
  rows: LevelRow[];
  /** Choices by class level ("2": [...]): see LevelChoice. */
  choices: Record<string, LevelChoice[]>;
}

/** A feat the ASI step offers (SRD only), with what it adds. */
export interface LevelFeat {
  name: string;
  category: 'Origin' | 'General' | 'Fighting Style' | 'Epic Boon';
  text: Words;
  /** Lowest character level (4 for General feats, 19 for Epic Boons). */
  minLevel?: number;
  /** A score of 13+ in one of these (Grappler: Strength or Dexterity). */
  abilities13?: string[];
  /** Needs the Spellcasting or Pact Magic feature. */
  spellcasting?: boolean;
  repeatable?: boolean;
  /** +N to one of these abilities, up to `cap` (Epic Boons: 30). */
  increase?: { options: string[]; amount: number; cap: number };
  /** Skilled: three skills. */
  skills?: number;
  /** Magic Initiate: a spell list among `lists`, then `picks` (2 cantrips, 1 level 1 spell) from it. */
  spells?: { lists: string[]; picks: { count: number; level: number }[] };
}

export interface LevelsData {
  edition: '2024' | '2014';
  /** "SRD 5.2" / "SRD 5.1". */
  source: string;
  /** Experience points to reach each level (index 0 = level 1). */
  xp: number[];
  /** Proficiency bonus by character level. */
  pb: number[];
  /** The Multiclass Spellcaster table: slots by spell level for each caster level 1–20. */
  multiclassSlots: number[][];
  classes: ClassLevels[];
  feats: LevelFeat[];
  fightingStyles: LevelOption[];
  metamagic: LevelOption[];
  invocations: LevelOption[];
  /** Weapon kinds for Weapon Mastery (2024; empty for 2014): key = weapon name, text = its mastery. */
  weapons: LevelOption[];
  /** Standard languages (and the exotic ones, 2014). */
  languages: string[];
}
