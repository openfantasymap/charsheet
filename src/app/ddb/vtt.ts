/**
 * AOTM as a Beyond20 character sheet site: a roll made on an AOTM sheet, sent on to the player's
 * VTT (Roll20, Foundry VTT, another custom domain) through the Beyond20 browser extension
 * (kakaroto/Beyond20, GPL-3.0: nothing of its code is here, only its documented formats, docs/api.md
 * "The DOM API" and "Message API").
 *
 * A custom domain sends `Beyond20_SendMessage` with one request in `detail`; Beyond20's generic-site
 * content script passes on `roll`, `rendered-roll`, `hp-update`, `conditions-update` and
 * `update-combat` (src/generic-site/content-script.js sendMessageToBeyond20), and its background
 * dispatches it to the Roll20 tab, the Foundry tabs and every custom-domain tab (this one too:
 * src/extension/background.js onMessage). AOTM sends `rendered-roll`: the dice are already rolled
 * on the sheet, so the VTT shows AOTM's dice and total, it rolls nothing itself.
 *
 * - Roll20 (src/roll20/content-script.js handleRenderedRoll) builds a chat table from the fields:
 *   the character's name as its title, `title` → the primary rolls (`attack_rolls`, each an inline
 *   roll of its total, formula and dice), every `roll_info` row, every `damage_rolls` row; with the
 *   5e OGL sheet and its templates, the same in the OGL "simple"/"atkdmg" templates. It reads
 *   `request.request` (`type`, `damages`, `range`, `to-hit`, `character.type` and, for a
 *   `Character`, `character.settings`: given empty here).
 * - Foundry (src/fvtt/page-script.js handleRenderedRoll → FVTTDisplayer.postHTML) posts `html` as
 *   the chat message's content, speaking as the actor named `character`, and turns the rolls'
 *   `parts` into Foundry dice terms (so Dice So Nice and the roll tooltip show AOTM's faces).
 *
 * `roll_info` carries the outcome in words; `html` is AOTM's own small card (escaped). Nothing is
 * whispered (AOTM's sheet rolls are public); `whisper: 1` only for a roll that is itself a whisper.
 * Each message is marked (`request.aotm`, `character.source: "AOTM"`), so the copy Beyond20 hands
 * back to this page (and to any other AOTM tab) is known as AOTM's own and never logged again
 * (hub.ts): the live table already has the roll.
 *
 * A result without its dice (a notation and a total) is shown as that total. Only a roll with no
 * dice and no total (a bare notation) falls back to a `roll` of type `custom` (`name`, `roll`: the
 * formula), which the VTT rolls itself.
 */
import { describe, RollRule } from '../roll-eval';
import { t } from '../i18n/i18n';
import { AOTM_SOURCE } from './beyond20';
import './vtt-strings';

export { AOTM_SOURCE } from './beyond20';

/** One die: its face, its sides; dropped (the lower d20 with advantage); a Hunger die, a bonus die. */
export interface VttDie { v: number; sides: number; dropped?: boolean; tag?: 'hunger' | 'bonus' }

/** A roll as Beyond20 shows it: the dice, a flat number added, the total (or successes), its marks. */
export interface VttPart { dice: VttDie[]; mod: number; total: number; critical: boolean; fumble: boolean; discarded: boolean; formula?: string }

/** A sheet roll, ready to be told to a VTT. */
export interface VttRoll {
  /** What was rolled ("Athletics", "Pilot + Engines"). */
  title: string;
  /** The check's rolls (Beyond20's `attack_rolls`): one, or two for advantage (the other discarded). */
  primary: VttPart[];
  /** Damage or healing rows, each with its kind. */
  damages: (VttPart & { type: string })[];
  /** Rows of words (Beyond20's `roll_info`): the outcome first. */
  info: [string, string][];
  /** Beyond20's RollType of the check: 0 normal, 3 advantage, 4 disadvantage. */
  advantage: 0 | 3 | 4;
  /** The roll is a whisper (to the master only): AOTM's sheet rolls never are. */
  whisper?: boolean;
  /** No dice to show, only a formula: sent as a `roll` the VTT rolls. */
  formula?: string;
}

/** Who rolled: the sheet's character. */
export interface VttWho { name: string; cid: string; url: string }

const MAX_DICE = 60;
const int = (x: unknown): number | undefined => { const n = Number(x); return Number.isFinite(n) ? Math.trunc(n) : undefined; };
/** Words from a sheet or a dialog: one line, no markup, no control characters, at most `max` characters. */
export function plain(x: unknown, max = 300): string {
  if (typeof x !== 'string' && typeof x !== 'number') return '';
  return String(x).replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
}
/**
 * Words safe in Roll20's chat (its default template `{{key=value}}`, inline rolls `[[…]]`, attribute
 * and ability calls `@{…}`/`%{…}`, queries `?{…}`): the markers broken, so a sheet's words are shown,
 * never run. `key`: also no `=` (the words name a row).
 */
export function chatSafe(s: string, key = false): string {
  const out = s.replace(/\{\{|\}\}|\[\[|\]\]/g, (m) => `${m[0]} ${m[1]}`).replace(/([@%?&])\{/g, '$1 {');
  return key ? out.replace(/=/g, '–') : out;
}
const signed = (n: number) => (n === 0 ? '' : n > 0 ? `+${n}` : `${n}`);

/** "system.skills.athletics.value" → "Athletics" (the sheet field's own name when no words were given). */
export function titleOfField(field: unknown): string {
  const parts = String(field || '').split(/[.\[\]]+/).filter((p) => p && !/^(value|total|mod|current|max|system|attributes|skills|stats|abilities|\d+)$/i.test(p) && !p.startsWith('@'));
  const last = (parts[parts.length - 1] || String(field || '').replace(/^@/, '')).replace(/[_-]+/g, ' ').trim();
  return plain(last ? last[0].toUpperCase() + last.slice(1) : '', 80);
}

/** The outcome word of a roll ("success", "messy critical") in the page's language, or the code itself. */
export function outcomeWord(code: unknown): string {
  const c = plain(code, 40);
  if (!c) return '';
  const k = `vtt.out.${c}`;
  const w = t(k);
  return w === k ? c.replace(/-/g, ' ') : w;
}

/** The dice of a dice-box result (`rolls: [{value, sides, hunger?, bonus?}]`), or one die from a notation and a value (a Rouse check). */
function diceOfBox(res: any): VttDie[] {
  const sidesOf = /^\s*\d*d(\d+)/i.exec(String(res?.notation ?? ''));
  const dflt = sidesOf ? Number(sidesOf[1]) : undefined;
  const out: VttDie[] = [];
  for (const r of Array.isArray(res?.rolls) ? res.rolls.slice(0, MAX_DICE) : []) {
    const v = int(r?.value); const sides = int(r?.sides) ?? dflt;
    if (v === undefined || !sides || sides < 1 || sides > 1000 || v < 0 || v > 1000) continue;
    out.push({ v, sides, ...(r.hunger ? { tag: 'hunger' as const } : r.bonus ? { tag: 'bonus' as const } : {}) });
  }
  if (!out.length && dflt && /^\s*1d\d+\s*$/i.test(String(res?.notation)) && int(res?.value) !== undefined) {
    const v = int(res.value)!;
    if (v >= 1 && v <= dflt) out.push({ v, sides: dflt });
  }
  return out;
}

const part = (dice: VttDie[], total: number, o: Partial<VttPart> = {}): VttPart => ({ dice, mod: 0, total, critical: false, fumble: false, discarded: false, ...o });
const sum = (dice: VttDie[]) => dice.filter((d) => !d.dropped).reduce((a, d) => a + d.v, 0);

/**
 * A roll made on a sheet (DiceTowerService.rolled: `{field, label?, damage?, result}`, the result a
 * dice-box result the game's rule judged, `result.results`), as a VTT roll, or null (nothing rolled).
 * Every mode: a d20 test (advantage: both dice, the other one discarded), a 2d20 test, V5 pools
 * (Hunger dice), dice pools (Year Zero, a push included), Forged in the Dark, d100 roll-under (bonus
 * and penalty dice), dice against a target each, a damage roll, a plain total.
 */
export function fromSheetRoll(e: { field?: string; label?: string; damage?: boolean; result: any }, rule: RollRule = {}): VttRoll | null {
  const res = e?.result;
  if (!res || typeof res !== 'object') return null;
  const r = res.results && typeof res.results === 'object' ? res.results : {};
  const dice = diceOfBox(res);
  // the button's words when they say something (not only its number: "+5")
  const lab = plain(e.label, 120);
  const title = chatSafe((/\p{L}/u.test(lab) ? lab : '') || titleOfField(e.field) || t('vtt.aRoll'), true);
  const said = chatSafe(plain(res.line, 400));
  const words = said || chatSafe(plain(safeDescribe(rule, res), 400));
  const out: VttRoll = { title, primary: [], damages: [], info: [], advantage: 0 };
  const info = (w: string) => { if (w) out.info.push([t('vtt.result'), w]); };

  if (!dice.length) {
    const f = plain(res.notation, 40);
    if (!/^\d*d\d+([+-]\d+)?$/i.test(f)) return null;
    // the total without its dice: shown as it is (the VTT rolls nothing)
    const v = int(r.total) ?? int(res.value);
    if (v !== undefined) out.primary.push(part([], v, { mod: v, formula: f }));
    else out.formula = f;
    info(words);
    return out;
  }
  if (e.damage) {
    const mod = int(res.modifier) ?? 0;
    const total = int(r.total) ?? int(res.value) ?? sum(dice) + mod;
    out.damages.push({ ...part(dice, total, { mod: total - sum(dice) }), type: t('vtt.damage') });
    info(said || t('vtt.w.total', { n: total }));
    return out;
  }
  const mode = rule.mode;
  const outcome = typeof r.outcome === 'string' ? r.outcome : '';
  // a rolled result the game's rule didn't judge (a Rouse check: one face): its dice and their sum
  const judged = !!res.results && typeof res.results === 'object';
  const d20 = (mode === 'd20' || r.natural !== undefined) && judged && dice[0].sides === 20 && (dice.length === 1 || typeof res.keep === 'string');
  if (judged && !d20 && (mode === 'd20' || r.natural !== undefined)) {
    // other dice in a d20 game (2d6 on a button): all of them, with the number the rule added
    const add = (int(r.total) ?? 0) - (int(r.natural) ?? 0);
    out.primary.push(part(dice, sum(dice) + add, { mod: add }));
    info(words);
    return out;
  }
  if (d20) {
    const natural = int(r.natural) ?? dice[0].v;
    const total = int(r.total) ?? natural;
    const mod = total - natural;
    const crit = { critical: natural === 20, fumble: natural === 1 };
    if (typeof res.keep === 'string' && dice.length >= 2) {
      // advantage or disadvantage: the kept die first (rollable.component sorts them), the other one discarded
      out.advantage = /^advantage/.test(res.keep) ? 3 : 4;
      out.primary.push(part([dice[0]], total, { mod, ...crit }));
      for (const d of dice.slice(1, 3)) out.primary.push(part([d], d.v + mod, { mod, discarded: true, critical: d.v === 20, fumble: d.v === 1 }));
    } else out.primary.push(part([dice[0]], total, { mod, ...crit }));
    info(words);
    return out;
  }
  let total: number;
  let critical = false; let fumble = false;
  if (!judged) {
    total = int(res.value) ?? sum(dice);
    out.primary.push(part(dice, total, { mod: total - sum(dice) }));
    info(words);
    return out;
  } else if (r.critAt !== undefined || mode === '2d20') {
    total = int(r.successes) ?? 0;
    critical = (int(r.criticals) ?? 0) > 0;
  } else if (mode === 'v5' || r.hunger !== undefined) {
    total = int(r.successes) ?? 0;
    critical = !!r.critical || outcome === 'critical' || outcome === 'messy-critical';
    fumble = !!r.bestial || outcome === 'bestial-failure';
  } else if (r.successes !== undefined) {
    total = int(r.successes) ?? 0;
    critical = !!r.critical;
  } else if (r.highest !== undefined) {
    total = int(r.highest) ?? 0;
    critical = !!r.critical;
  } else if (mode === 'percentile' || r.roll !== undefined) {
    total = int(r.roll) ?? int(res.value) ?? dice[0].v;
    critical = outcome === 'critical';
    fumble = outcome === 'fumble';
    // the d100 and its extra tens dice: none of them adds up, the total is the roll read
  } else if (r.success !== undefined && r.insuccess !== undefined) {
    total = int(r.success) ?? 0;
  } else {
    total = int(r.total) ?? int(res.value) ?? sum(dice);
    const mod = total - sum(dice);
    out.primary.push(part(dice, total, { mod }));
    info(words);
    return out;
  }
  out.primary.push(part(dice, total, { critical, fumble }));
  info(words);
  return out;
}

function safeDescribe(rule: RollRule, res: any): string {
  try {
    return describe(rule, res) + (res?.keep ? ` (${res.keep})` : '');
  } catch {
    return '';
  }
}

/** A roll the live table took (live-player's roll.result: a requested roll, a team sheet's roll, a push). */
export interface TableRolled { dice: string; results: number[]; value: number; total: number; read: string; target?: number; critical?: boolean; complications?: number; outcome: string }

/**
 * A roll of the live table's shape (a roll the master asked for, a team sheet's roll), as a VTT
 * roll: its dice from the notation (`1d20+5`, `3d6`, `1d100+1d10`), its total or successes, its
 * outcome, target, complications and `extra` words (a push) in words.
 */
export function fromTableRoll(o: TableRolled, title: string, extra = ''): VttRoll | null {
  if (!o || typeof o !== 'object' || !Array.isArray(o.results)) return null;
  const groups = [...String(o.dice || '').matchAll(/(\d+)d(\d+)/gi)].map((m) => ({ n: Number(m[1]), sides: Number(m[2]) }));
  if (!groups.length) return null;
  const dice: VttDie[] = [];
  let k = 0;
  for (const [gi, g] of groups.entries()) {
    for (let i = 0; i < g.n && k < o.results.length && dice.length < MAX_DICE; i++, k++) {
      const v = int(o.results[k]);
      if (v !== undefined && g.sides >= 1 && g.sides <= 1000) dice.push({ v, sides: g.sides, ...(gi > 0 && o.read === 'lowest' ? { tag: 'bonus' as const } : {}) });
    }
  }
  if (!dice.length) return null;
  const total = int(o.total) ?? int(o.value) ?? 0;
  const out: VttRoll = { title: chatSafe(plain(title, 120) || t('vtt.aRoll'), true), primary: [], damages: [], info: [], advantage: 0 };
  const natural20 = groups.length === 1 && groups[0].sides === 20 && groups[0].n === 1;
  const sumRead = o.read === 'sum';
  out.primary.push(part(dice, total, {
    mod: sumRead ? total - sum(dice) : 0,
    critical: !!o.critical || o.outcome === 'critical' || o.outcome === 'critical-success',
    fumble: (sumRead && natural20 && dice[0].v === 1) || o.outcome === 'fumble' || o.outcome === 'critical-failure',
  }));
  const words = [
    outcomeWord(o.outcome),
    o.read === 'successes' ? t('vtt.w.successes', { n: int(o.value) ?? 0 }) : '',
    o.target !== undefined ? t('vtt.w.target', { n: o.target }) : '',
    o.complications ? t('vtt.w.complications', { n: o.complications }) : '',
    chatSafe(plain(extra, 300)),
  ].filter(Boolean).join(' · ');
  if (words) out.info.push([t('vtt.result'), words]);
  return out;
}

// ------------------------------------------------------------------------------- Beyond20's shapes

/** The formula of a part: "1d20 + 5", "3d10 + 2d10" (Hunger dice), "1d100 + 1d10". */
export function formulaOf(p: Pick<VttPart, 'dice' | 'mod' | 'formula'>): string {
  if (p.formula) return p.formula;
  const groups: { n: number; sides: number; tag?: string }[] = [];
  for (const d of p.dice) {
    const g = groups[groups.length - 1];
    if (g && g.sides === d.sides && g.tag === d.tag) g.n++;
    else groups.push({ n: 1, sides: d.sides, tag: d.tag });
  }
  const f = groups.map((g) => `${g.n}d${g.sides}`).join(' + ');
  return p.mod ? `${f} ${p.mod > 0 ? '+' : '-'} ${Math.abs(p.mod)}` : f;
}

/** A part as a Beyond20 Roll (src/common/dice.js toJSON: formula, parts with their dice, the marks, the total). */
export function rollJson(p: VttPart, type: string): any {
  const parts: any[] = [];
  let run: VttDie[] = [];
  const flush = () => {
    if (!run.length) return;
    if (parts.length) parts.push('+');
    parts.push({
      formula: `${run.length}d${run[0].sides}`, amount: run.length, faces: run[0].sides, total: sum(run), modifiers: '',
      rolls: run.map((d) => (d.dropped ? { roll: d.v, discarded: true } : { roll: d.v })),
    });
    run = [];
  };
  for (const d of p.dice) {
    if (run.length && (run[0].sides !== d.sides || run[0].tag !== d.tag)) flush();
    run.push(d);
  }
  flush();
  if (!parts.length) parts.push(p.mod);
  else if (p.mod) parts.push(p.mod > 0 ? '+' : '-', Math.abs(p.mod));
  return {
    formula: formulaOf(p), parts, 'fail-limit': null, 'critical-limit': null,
    'critical-failure': !!p.fumble, 'critical-success': !!p.critical, discarded: !!p.discarded, type, total: p.total,
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** AOTM's card for a VTT that shows html (Foundry): the title, each roll with its dice, the words. All text escaped. */
export function htmlOf(r: VttRoll, who: VttWho): string {
  const dice = (p: VttPart) => p.dice.map((d) => `${d.v}${d.tag === 'hunger' ? 'ʜ' : ''}`).join(', ');
  const cls = (p: VttPart) => `beyond20-roll-value ${p.critical ? 'beyond20-roll-detail-crit' : p.fumble ? 'beyond20-roll-detail-fail' : 'beyond20-roll-detail-normal'}${p.discarded ? ' beyond20-roll-detail-discarded' : ''}`;
  const row = (label: string, p: VttPart) => `<div class="beyond20-roll-result"><b>${esc(label)}: </b><span class="${cls(p)}">${p.total}</span> <span class="aotm-vtt-dice">(${esc(formulaOf(p))}: ${esc(dice(p))})</span></div>`;
  let h = `<div class="beyond20-message aotm-vtt-roll"><div class="beyond20-header"><span class="beyond20-title">${esc(r.title)}</span></div>`;
  for (const [i, p] of r.primary.entries()) h += row(i === 0 ? r.title : t('vtt.otherDie'), p);
  for (const d of r.damages) h += row(d.type, d);
  for (const [k, v] of r.info) h += `<div class="beyond20-roll-result"><b>${esc(k)}: </b><span>${esc(v)}</span></div>`;
  h += `<div class="beyond20-roll-result"><i>${esc(t('vtt.fromAotm', { name: who.name }))}</i></div></div>`;
  return h;
}

/** The Beyond20 character of an AOTM sheet: its name, AOTM as its source, the sheet's address (no portrait, no numbers). */
export function characterOf(who: VttWho): any {
  return { name: plain(who.name, 120) || t('vtt.aCharacter'), source: AOTM_SOURCE, type: 'Character', id: `aotm-${who.cid}`, url: who.url, settings: {} };
}

/** The roll as a Beyond20 `rendered-roll` request (docs/api.md "rendered-roll"), marked as AOTM's (`request.aotm.id` = `id`). */
export function renderedRollMessage(r: VttRoll, who: VttWho, id: string): any {
  const character = characterOf(who);
  const whisper = r.whisper ? 1 : 0;
  const first = r.primary[0] || r.damages[0];
  const request = {
    action: 'roll', type: 'custom', name: r.title, character, roll: first ? formulaOf(first).replace(/\s+/g, '') : r.formula || '0',
    advantage: r.advantage, whisper, aotm: { sheet: who.cid, id },
  };
  return {
    action: 'rendered-roll',
    request,
    title: r.title,
    html: htmlOf(r, who),
    character: character.name,
    whisper,
    play_sound: true,
    source: '',
    attributes: {},
    description: '',
    attack_rolls: r.primary.map((p) => rollJson(p, 'custom')),
    roll_info: r.info.map(([k, v]) => [k, v]),
    damage_rolls: r.damages.map((d) => [d.type, rollJson(d, 'damage'), 1]),
    total_damages: {},
    open: false,
  };
}

/** The fallback (a roll without dice to show): a `roll` of type `custom`, the formula for the VTT to roll. */
export function customRollMessage(r: VttRoll, who: VttWho, id: string): any {
  return {
    action: 'roll', type: 'custom', name: r.title, character: characterOf(who), roll: (r.formula || '1d20').replace(/\s+/g, ''),
    advantage: 0, whisper: r.whisper ? 1 : 0, description: r.info.map(([, v]) => v).join(' · ').slice(0, 300), aotm: { sheet: who.cid, id },
  };
}

/** What to send for a roll: `rendered-roll` with AOTM's dice, or the `roll` fallback when there are none. */
export function messageFor(r: VttRoll, who: VttWho, id: string): any {
  return r.primary.length || r.damages.length ? renderedRollMessage(r, who, id) : customRollMessage(r, who, id);
}

/** A one-line summary of a roll for the sheet's confirmation ("Athletics 17"). */
export function shortOf(r: VttRoll): string {
  const p = r.primary.find((x) => !x.discarded) || r.damages[0];
  return p ? `${r.title} — ${p.total}` : r.title;
}

// ------------------------------------------------------------------------------- the switch

const KEY = (cid: string) => `aotm:b20-send:${cid}`;

/** Whether this character's rolls go to the VTT through Beyond20 in this browser (off unless turned on). */
export function sendOn(cid: string): boolean {
  try { return !!cid && localStorage.getItem(KEY(cid)) === '1'; } catch { return false; }
}

export function setSendOn(cid: string, on: boolean): void {
  try { if (on) localStorage.setItem(KEY(cid), '1'); else localStorage.removeItem(KEY(cid)); } catch { /* private mode: off */ }
}
