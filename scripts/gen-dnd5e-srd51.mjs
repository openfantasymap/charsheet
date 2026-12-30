#!/usr/bin/env node
// Writes the 5e 2014-rules data (src/assets/templates/dnd5e/character/data-2014/*.json) for the guided creation and
// the level-up wizard from the official System Reference Document 5.1 (CC BY 4.0), and AOTM's own short texts below
// (one-liners, "what it plays like" lines, Italian). Only SRD 5.1 content: its 12 classes (one subclass each), the
// Acolyte background, 9 races with their one subrace, the Grappler feat, its spells, weapons, armour and gear.
//
// The PDF is not in the repository: download it from Wizards of the Coast,
//   https://media.wizards.com/2023/downloads/dnd/SRD_CC_v5.1.pdf   (sha256 below)
// and run, with poppler's `pdftotext` on the PATH (Node 16+):
//   node scripts/gen-dnd5e-srd51.mjs [path/to/SRD_CC_v5.1.pdf]   (default $SRD51_PDF)
//   node scripts/gen-dnd5e-srd51.mjs --check [path]                (the files are up to date)
// The PDF is read as data only: its words and their positions (pdftotext -bbox). Class tables are rebuilt from the
// words' coordinates; prose (traits, features, spells) from the reading order of the two columns. Where AOTM states
// a structure (trait lists, packages, choices), every SRD name in it is checked against the SRD's text.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const SHA256 = '2504d2a0abb0a4d491a939be4f17910a2dde0312570ab8d208080225ccf0a1f0';
const args = process.argv.slice(2);
const check = args.includes('--check');
const dbg = args.indexOf('--debug');
const pdf = args.find((a, i) => !a.startsWith('--') && (dbg < 0 || i <= dbg)) || process.env.SRD51_PDF || '/tmp/claude-0/-srv-games/b27c1801-0468-4650-b959-639833601324/scratchpad/srd51-dl/SRD_CC_v5.1.pdf';
const out = new URL('../src/assets/templates/dnd5e/character/data-2014/', import.meta.url).pathname;
const clone = (x) => JSON.parse(JSON.stringify(x));
const L = (en, it) => ({ en, it: it ?? en });
const fail = (m) => { throw new Error(`SRD 5.1: ${m}`); };

const bytes = readFileSync(pdf);
const sum = createHash('sha256').update(bytes).digest('hex');
if (sum !== SHA256) fail(`${pdf} is not the SRD 5.1 (CC BY 4.0) PDF this script knows (sha256 ${sum})`);

// ------------------------------------------------------------------------------- words, lines, columns

const xml = execFileSync('pdftotext', ['-bbox', pdf, '-'], { maxBuffer: 256 * 1024 * 1024 }).toString('utf8');
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const cleanWord = (t) => t.replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e] ?? m))
  .replace(/[­‑]/g, '').replace(/‐/g, '-').replace(/[ \t\r\n]/g, ' ').replace(/-{2,}/g, '-').replace(/ +/g, ' ').trim();
const pages = xml.split('<page ').slice(1).map((pg) => {
  const ws = [];
  for (const m of pg.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([\s\S]*?)<\/word>/g)) {
    const t = cleanWord(m[5]);
    if (t) ws.push({ x: +m[1], y: +m[2], x2: +m[3], y2: +m[4], t });
  }
  return ws;
});
if (pages.length !== 403) fail(`expected 403 pages, found ${pages.length}`);

/** The words of a page between x0 and x1 grouped in lines (same y), left to right. */
function lines(ws, x0 = 0, x1 = 999, y0 = -1, y1 = 9999) {
  const sel = ws.filter((w) => w.x >= x0 && w.x < x1 && w.y >= y0 && w.y < y1).sort((a, b) => a.y - b.y || a.x - b.x);
  const outL = [];
  for (const w of sel) {
    const last = outL[outL.length - 1];
    if (last && Math.abs(last.y - w.y) < 2.5) last.ws.push(w);
    else outL.push({ y: w.y, ws: [w] });
  }
  for (const l of outL) { l.ws.sort((a, b) => a.x - b.x); l.h = Math.round(Math.max(...l.ws.map((w) => w.y2 - w.y)) * 10) / 10; l.x = l.ws[0].x; l.text = l.ws.map((w) => w.t).join(' '); }
  return outL;
}

const ORD = /^(\d+)(st|nd|rd|th)$/;
const DASH = /^[̶—–—-]$/;
const num = (s) => (DASH.test(String(s).trim()) || String(s).trim() === '' ? 0 : Number(String(s).replace(/[^\d]/g, '')));

/** The class tables that span both columns (their spell slots). */
const FULL = new Set(['Bard', 'Cleric', 'Druid', 'Sorcerer', 'Warlock', 'Wizard', 'Monk', 'Paladin', 'Ranger']);
/** Full-width bands of a page (a class table across both columns): [y0, y1]. */
const bands = new Map();

/** A class table ("The Fighter"): its header words, and its 20 rows as cells under the header's columns. */
function classTable(cls) {
  const title = `The ${cls}`;
  let pi = -1;
  let tw;
  for (let i = 0; i < pages.length && pi < 0; i++) {
    tw = pages[i].find((w) => w.t === title && w.y2 - w.y > 13);
    if (tw) pi = i;
  }
  if (pi < 0) fail(`no table "${title}"`);
  const full = FULL.has(cls);
  const ls = lines(pages[pi], 0, full ? 999 : 300).filter((l) => l.y > tw.y + 3);
  const header = [];
  for (const l of ls) { if (ORD.test(l.ws[0].t)) break; header.push(l); }
  const cols = header[header.length - 1].ws.map((w) => ({ x: w.x, t: w.t }));
  const base = cols[0].x;
  const fi = cols.findIndex((c) => c.t === 'Features');
  const rows = [];
  const order = [];
  for (let p = pi; p < Math.min(pi + 3, pages.length); p++) {
    if (full) order.push([p, lines(pages[p])]);
    else { order.push([p, lines(pages[p], 0, 300)]); order.push([p, lines(pages[p], 300, 999)]); }
  }
  let lastY = 0;
  outer: for (const [p, pl] of order) {
    for (const l of pl) {
      if (p === pi && l.y <= tw.y + 3 && (full || l.x < 300)) continue;
      const m = ORD.exec(l.ws[0].t);
      if (m) {
        const n = Number(m[1]);
        if (n !== rows.length + 1) continue;
        const off = l.ws[0].x - base + (n >= 10 ? 3.5 : 0);
        const cells = cols.map(() => '');
        for (const w of l.ws) {
          const x = w.x - off;
          let ci = 0;
          cols.forEach((c, i) => { if (c.x <= x + 8) ci = i; });
          cells[ci] = `${cells[ci]} ${w.t}`.trim();
        }
        rows.push({ cells, p, y: l.y, off });
        lastY = l.y;
        if (full) { const b = bands.get(p) || [9999, 0]; bands.set(p, [Math.min(b[0], p === pi ? tw.y - 2 : l.y - 2), Math.max(b[1], l.y + 8)]); }
        if (rows.length === 20) break outer;
      } else if (rows.length && fi >= 0 && rows[rows.length - 1].p === p && l.y - lastY < 13 && Math.abs(l.ws[0].x - rows[rows.length - 1].off - cols[fi].x) < 6) {
        rows[rows.length - 1].cells[fi] += ` ${l.text}`;
        lastY = l.y;
      }
    }
  }
  if (rows.length !== 20) fail(`${title}: ${rows.length} rows`);
  if (full) { const b = bands.get(pi); bands.set(pi, [Math.min(b[0], tw.y - 2), b[1]]); }
  return { cols: cols.map((c) => c.t), upper: header.slice(0, -1).map((l) => l.text), rows: rows.map((r) => r.cells) };
}

const CLASSES = ['Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk', 'Paladin', 'Ranger', 'Rogue', 'Sorcerer', 'Warlock', 'Wizard'];
const tables = Object.fromEntries(CLASSES.map((c) => [c, classTable(c)]));

/**
 * The reading order: each page's left column, then its right one (on a page with a full-width class table: the
 * columns above it, then the columns below it; the table itself is left out). Each line keeps its height (headings
 * are taller: 30.9 a chapter, 21.5 a section, 16.6 and 14.3 subsections, 14.7 a table's title, 10.8 a table's row).
 */
const stream = [];
pages.forEach((ws, p) => {
  const b = bands.get(p);
  const parts = b ? [[-1, b[0]], [b[1], 9999]] : [[-1, 9999]];
  for (const [y0, y1] of parts) for (const [x0, x1] of [[0, 300], [300, 999]]) for (const l of lines(ws, x0, x1, y0, y1)) {
    if (/^System Reference Document 5\.1/.test(l.text) || (l.h < 14 && /^\d+$/.test(l.text) && l.y > 740)) continue;
    stream.push({ p, y: l.y, h: l.h, x: l.x, text: l.text });
  }
});
const near = (a, b) => Math.abs(a - b) < 0.15;
/** The index of a heading of height `h` (any when absent) after `from`. */
function head(text, h, from = 0) {
  for (let k = from; k < stream.length; k++) if (stream[k].text === text && (h === undefined || near(stream[k].h, h))) return k;
  return fail(`no heading "${text}"${h ? ` (${h})` : ''} after line ${from}`);
}
/** A heading's prose: up to the next heading as tall or taller (table titles and rows left out). */
function section(k) {
  const h = stream[k].h;
  const outS = [];
  for (const s of stream.slice(k + 1)) {
    if (s.h >= 14 && s.h >= h - 0.05 && !near(s.h, 14.7)) break;
    if (s.h < 11 || near(s.h, 14.7)) continue;
    outS.push(s.text);
  }
  return outS.join(' ').replace(/ +/g, ' ');
}
/** The lines under a heading (all heights), up to the next heading as tall or taller. */
function sectionLines(k) {
  const h = stream[k].h;
  const outS = [];
  for (const s of stream.slice(k + 1)) { if (s.h >= 14 && s.h >= h - 0.05 && !near(s.h, 14.7)) break; outS.push(s); }
  return outS;
}
/** The text from a heading to the next one of height >= `h`, headings included (a whole chapter or class). */
function chapter(k, h = stream[k].h) {
  const outS = [];
  for (const s of stream.slice(k + 1)) { if (s.h >= h - 0.05) break; outS.push(s.text); }
  return outS.join(' ').replace(/ +/g, ' ');
}
const norm = (s) => String(s).toLowerCase().replace(/[’ʼ']/g, "'").replace(/\s+/g, ' ');
/** Throws unless `name` is in `text` (case, apostrophes and spaces aside). */
function must(text, name, where) {
  if (!norm(text).includes(norm(name))) fail(`"${name}" not found in ${where}`);
  return name;
}
const apos = (s) => String(s).replace(/[’ʼ]/g, "'");

const legal = lines(pages[0]).map((l) => l.text).join(' ');
const ATTRIBUTION = 'This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.';
if (!legal.replace(/\s+/g, ' ').includes(ATTRIBUTION)) fail('the attribution statement differs from the Legal Information page');


// ------------------------------------------------------------------------------- spells

const SCHOOL = { abjuration: ['abj', 'Abjuration', 'Abiurazione'], conjuration: ['con', 'Conjuration', 'Evocazione'], divination: ['div', 'Divination', 'Divinazione'], enchantment: ['enc', 'Enchantment', 'Ammaliamento'],
  evocation: ['evo', 'Evocation', 'Invocazione'], illusion: ['ill', 'Illusion', 'Illusione'], necromancy: ['nec', 'Necromancy', 'Necromanzia'], transmutation: ['trs', 'Transmutation', 'Trasmutazione'] };
const TIME_IT = { '1 action': 'Azione', '1 bonus action': 'Azione bonus', '1 reaction': 'Reazione' };
const itWords = (x) => String(x ?? '').replace(/\bInstantaneous\b/, 'Istantanea').replace(/^Self\b/, 'Personale').replace(/^Touch\b/, 'Contatto').replace(/\bfeet\b/, 'piedi').replace(/\bfoot\b/, 'piedi')
  .replace(/\bConcentration, up to\b/, 'Concentrazione, fino a').replace(/\bUntil dispelled\b/, 'Finché non dissolto').replace(/\b(\d+) hours?\b/, (m, n) => `${n} ${n === '1' ? 'ora' : 'ore'}`)
  .replace(/\b(\d+) minutes?\b/, (m, n) => `${n} ${n === '1' ? 'minuto' : 'minuti'}`).replace(/\b(\d+) days?\b/, (m, n) => `${n} ${n === '1' ? 'giorno' : 'giorni'}`).replace(/\b(\d+) rounds?\b/i, (m, n) => `${n} round`)
  .replace(/\b(\d+) actions?\b/, (m, n) => `${n} ${n === '1' ? 'azione' : 'azioni'}`).replace(/\bSpecial\b/, 'Speciale').replace(/\bSight\b/, 'Vista').replace(/\bUnlimited\b/, 'Illimitata').replace(/\bmiles?\b/, 'miglia');
const titleCase = (s) => s.replace(/\b([a-z])/g, (m, c, i) => (i > 0 && /^(of|the|and|or|from|with|to|into|on|in|a)\b/.test(s.slice(i)) && s[i - 1] === ' ' ? c : c.toUpperCase()));
const spellAll = [];
{
  const k0 = head('Spell Descriptions', 21.5);
  let k = k0 + 1;
  for (; k < stream.length; k++) {
    const s = stream[k];
    if (s.h >= 21 && k > k0 + 1) break;
    if (!near(s.h, 14.3)) continue;
    const kind = stream[k + 1]?.text || '';
    const m = /^(?:(\d)(?:st|nd|rd|th)-level (\w+)|(\w+) cantrip)(?: \((ritual)\))?$/i.exec(kind);
    if (!m) continue;
    const name = apos(s.text);
    const level = m[1] ? Number(m[1]) : 0;
    const school = (m[2] || m[3]).toLowerCase();
    if (!SCHOOL[school]) fail(`spell ${name}: school ${school}`);
    const facts = {};
    let key = '';
    for (let j = k + 2; j < k + 14 && j < stream.length; j++) {
      const t = stream[j].text;
      const f = /^(Casting Time|Range|Components?|Duration):\s*(.*)$/.exec(t);
      if (f) { key = f[1] === "Component" ? "Components" : f[1]; facts[key] = f[2]; if (key === 'Duration') break; continue; }
      if (key === 'Components' && !facts.Duration) facts.Components += ` ${t}`;
    }
    if (!facts['Casting Time'] || !facts.Range || !facts.Components || !facts.Duration) fail(`spell ${name}: ${JSON.stringify(facts)}`);
    spellAll.push({ name, level, school, ritual: !!m[4], time: facts['Casting Time'], range: facts.Range, components: facts.Components, duration: facts.Duration });
  }
}
if (spellAll.length < 300) fail(`only ${spellAll.length} spells`);
/** The class spell lists ("Bard Spells": Cantrips (0 Level), 1st Level …). */
const spellLists = {};
{
  const k0 = head('Spell Lists', 21.5);
  let cls = '';
  let lv = -1;
  for (let k = k0 + 1; k < stream.length; k++) {
    const s = stream[k];
    if (s.text === 'Spell Descriptions') break;
    const c = /^(\w+) Spells$/.exec(s.text);
    if (c && s.h > 16) { cls = c[1]; spellLists[cls] = []; continue; }
    const l = /^(?:Cantrips \(0 Level\)|(\d)(?:st|nd|rd|th) Level)$/.exec(s.text);
    if (l && s.h > 14) { lv = l[1] ? Number(l[1]) : 0; continue; }
    if (cls && s.h < 12 && s.h > 11) spellLists[cls].push({ name: apos(s.text), level: lv });
  }
}
const byName = new Map(spellAll.map((s) => [norm(s.name), s]));
for (const [cls, list] of Object.entries(spellLists)) for (const e of list) {
  const sp = byName.get(norm(e.name));
  if (!sp) fail(`${cls} list: no spell "${e.name}"`);
  if (sp.level !== e.level) fail(`${cls} list: ${e.name} is level ${sp.level}, listed at ${e.level}`);
  (sp.classes ??= []).push(cls);
}

if (args.includes('--debug')) {
  const what = args[args.indexOf('--debug') + 1];
  if (what === 'tables') for (const c of CLASSES) { console.log(c, tables[c].cols, tables[c].upper); tables[c].rows.forEach((r) => console.log(' ', r.join(' | '))); }
  if (what === 'spells') { console.log(spellAll.length, Object.fromEntries(Object.entries(spellLists).map(([c, l]) => [c, l.length]))); for (const x of spellAll) console.log(JSON.stringify(x)); }
  if (what === 'heads') for (const s of stream) if (s.h >= 14) console.log(s.p, s.h, s.text);
  if (what === 'section') console.log(section(head(args[args.indexOf('--debug') + 2])));
  process.exit(0);
}


// ------------------------------------------------------------------------------- words

const ABIL = { str: L('Strength', 'Forza'), dex: L('Dexterity', 'Destrezza'), con: L('Constitution', 'Costituzione'), int: L('Intelligence', 'Intelligenza'), wis: L('Wisdom', 'Saggezza'), cha: L('Charisma', 'Carisma') };
const ABIL_KEY = { strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', wisdom: 'wis', charisma: 'cha' };
const ABIL_ORDER = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const SKILL = {
  acr: ['Acrobatics', 'Acrobazia'], ani: ['Animal Handling', 'Addestrare Animali'], arc: ['Arcana', 'Arcano'], ath: ['Athletics', 'Atletica'],
  dec: ['Deception', 'Inganno'], his: ['History', 'Storia'], ins: ['Insight', 'Intuizione'], itm: ['Intimidation', 'Intimidire'],
  inv: ['Investigation', 'Indagare'], med: ['Medicine', 'Medicina'], nat: ['Nature', 'Natura'], prc: ['Perception', 'Percezione'],
  prf: ['Performance', 'Intrattenere'], per: ['Persuasion', 'Persuasione'], rel: ['Religion', 'Religione'], slt: ['Sleight of Hand', 'Rapidità di Mano'],
  ste: ['Stealth', 'Furtività'], sur: ['Survival', 'Sopravvivenza'],
};
const SKILL_KEY = Object.fromEntries(Object.entries(SKILL).map(([k, [en]]) => [en.toLowerCase(), k]));
const ALL_SKILLS = Object.keys(SKILL);
const joinL = (keys, table, sep = { en: ', ', it: ', ' }) => L(keys.map((k) => table[k].en ?? table[k][0]).join(sep.en), keys.map((k) => table[k].it ?? table[k][1]).join(sep.it));
const skillL = Object.fromEntries(Object.entries(SKILL).map(([k, [en, it]]) => [k, L(en, it)]));
const ORDINAL = (n) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

// ------------------------------------------------------------------------------- spell items

const spellItem = (sp) => {
  const [school, schoolEn, schoolIt] = SCHOOL[sp.school];
  const comps = sp.components.split(/,\s*/).map((c) => c.trim().charAt(0)).filter((c) => /[VSM]/.test(c));
  const conc = /^Concentration/.test(sp.duration);
  const time = sp.time.replace(/^1 action$/, 'Action').replace(/^1 bonus action$/, 'Bonus Action').replace(/^1 reaction.*$/, 'Reaction');
  const facts = [schoolEn, time, sp.range, comps.join(', '), sp.duration].join(' · ') + (sp.ritual ? ' · Ritual' : '');
  const factsIt = [schoolIt, TIME_IT[sp.time] || (/^1 reaction/.test(sp.time) ? 'Reazione' : itWords(sp.time)), itWords(sp.range), comps.join(', '), itWords(sp.duration)].join(' · ') + (sp.ritual ? ' · Rituale' : '');
  return {
    type: 'spell', name: sp.name, text: L(facts, factsIt),
    system: {
      level: sp.level, school, activation: { type: /bonus/.test(sp.time) ? 'bonus' : /reaction/.test(sp.time) ? 'reaction' : /action/.test(sp.time) ? 'action' : sp.time },
      ritual: sp.ritual, concentration: conc, components: comps, range: { text: sp.range }, duration: { text: sp.duration },
      preparation: { mode: sp.level === 0 ? 'atwill' : 'prepared', prepared: true }, description: { value: L(facts, factsIt) },
      source: { rules: '2014' }, aotm: { classes: [...(sp.classes || [])] },
    },
  };
};
/** The Fiend's expanded spells: the warlock may choose them (marked "The Fiend" in the item's lists). */
const FIEND = {};
{
  const k = head('Fiend Expanded Spells', 14.7);
  for (const s of stream.slice(k + 2, k + 7)) {
    const m = /^(\d)(?:st|nd|rd|th) (.*)$/.exec(s.text);
    if (!m) fail(`Fiend Expanded Spells: ${s.text}`);
    for (const n of m[2].split(/,\s*/)) FIEND[norm(n)] = Number(m[1]);
  }
  for (const [n, lv] of Object.entries(FIEND)) { const sp = byName.get(n); if (!sp || sp.level !== lv) fail(`Fiend spell ${n}`); sp.classes.push('The Fiend'); }
}
const spells = spellAll.map(spellItem).sort((a, b) => a.system.level - b.system.level || a.name.localeCompare(b.name));
const spellRef = (name, mode) => {
  const s = spells.find((x) => norm(x.name) === norm(name));
  if (!s) fail(`no spell "${name}"`);
  const c = clone(s);
  delete c.text;
  delete c.system.aotm;
  if (mode) c.system.preparation = { mode, prepared: true };
  return c;
};
const spellName = (n) => { const s = spells.find((x) => norm(x.name) === norm(n)); if (!s) fail(`no spell "${n}"`); return s.name; };

// ------------------------------------------------------------------------------- weapons, armour, gear

const WEAPONS = {};
{
  let cat = '';
  for (const p of [64, 65]) for (const l of lines(pages[p])) {
    const c = /^(Simple|Martial) (Melee|Ranged) Weapons$/.exec(l.text);
    if (c) { cat = `${c[1] === 'Simple' ? 'simple' : 'martial'}${c[2] === 'Melee' ? 'M' : 'R'}`; continue; }
    if (!cat || l.ws.length < 4 || !/^\d+(,\d+)? (cp|sp|gp)$/.test(l.ws[1].t)) continue;
    const [name, , dmg, , props = '—'] = l.ws.map((w) => w.t);
    WEAPONS[norm(name)] = { name, cat, dmg, props: props === '—' ? [] : props.split(/,\s*(?![^()]*\))/) };
  }
  if (Object.keys(WEAPONS).length !== 37) fail(`weapons: ${Object.keys(WEAPONS).length}`);
}
const ARMOR = {};
{
  let cat = '';
  for (const p of [62, 63]) for (const l of lines(pages[p])) {
    const c = /^(Light|Medium|Heavy) Armor$/.exec(l.text);
    if (c && l.ws.length <= 2) { cat = c[1].toLowerCase(); continue; }
    if (!cat || l.ws.length < 5 || !/^\d+(,\d+)? gp$/.test(l.ws[1].t)) continue;
    const [name, , ac, str, stealth] = l.ws.map((w) => w.t);
    ARMOR[norm(name)] = { name, cat: name === 'Shield' ? 'shield' : cat, ac, str, stealth };
  }
  if (Object.keys(ARMOR).length !== 13) fail(`armor: ${Object.keys(ARMOR).length}`);
}
const PROP = { finesse: 'fin', light: 'lgt', thrown: 'thr', versatile: 'ver', heavy: 'hvy', 'two-handed': 'two', ammunition: 'amm', reach: 'rch', loading: 'lod', special: 'spc' };
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** "Crossbow, light" → "Light Crossbow"; "Light hammer" → "Light Hammer". */
const itemName = (n) => (/,/.test(n) ? n.split(/,\s*/).reverse().join(' ') : n).split(' ').map(cap1).join(' ');
function weaponItem(name, qty = 1, as) {
  const w = WEAPONS[norm(name)] || Object.values(WEAPONS).find((x) => norm(itemName(x.name)) === norm(name));
  if (!w) fail(`no weapon "${name}"`);
  const [n, d] = /d/.test(w.dmg) ? w.dmg.split(' ')[0].split('d').map(Number) : [Number(w.dmg.split(' ')[0]) || 1, 1];
  const type = w.dmg.split(' ')[1] || '';
  const props = w.props.map((p) => PROP[p.toLowerCase().split(/[\s(]/)[0]]).filter(Boolean);
  const ver = w.props.find((p) => /^versatile/i.test(p));
  const vm = ver && /(\d+)d(\d+)/.exec(ver);
  const range = w.props.map((p) => /range (\d+)\/(\d+)/.exec(p)).find(Boolean);
  const label = itemName(w.name);
  const cat = w.cat.startsWith('simple') ? 'Simple' : 'Martial';
  return {
    type: 'weapon', name: as || label,
    system: {
      type: { value: w.cat, baseItem: label.toLowerCase().replace(/[^a-z]+/g, '') },
      damage: { base: { number: n, denomination: d, types: type ? [type] : [] }, ...(vm ? { versatile: { number: Number(vm[1]), denomination: Number(vm[2]) } } : {}) },
      properties: props, quantity: qty, equipped: true,
      ...(range ? { range: { value: Number(range[1]), long: Number(range[2]), units: 'ft' } } : {}),
      description: { value: `${cat} ${w.cat.endsWith('M') ? 'melee' : 'ranged'} weapon · ${w.dmg}${w.props.length ? ` · ${w.props.join(', ')}` : ''}` },
      source: { rules: '2014' },
    },
  };
}
function armorItem(name) {
  const a = ARMOR[norm(name)];
  if (!a) fail(`no armor "${name}"`);
  const ac = Number(/\d+/.exec(a.ac)[0]);
  const dex = a.cat === 'light' ? null : a.cat === 'medium' ? 2 : 0;
  return {
    type: 'equipment', name: itemName(a.name) + (a.cat === 'shield' || / armor$/i.test(a.name) || /mail|plate|splint|breastplate|shirt/i.test(a.name) ? '' : ' Armor'),
    system: {
      type: { value: a.cat }, armor: { value: ac, ...(a.cat === 'shield' ? {} : { dex }) }, equipped: true, quantity: 1,
      ...(/Str (\d+)/.test(a.str) ? { strength: Number(/Str (\d+)/.exec(a.str)[1]) } : {}), ...(a.stealth === 'Disadvantage' ? { properties: ['stealthDisadvantage'] } : {}),
      description: { value: `${cap1(a.cat)}${a.cat === 'shield' ? '' : ' armor'} · AC ${a.ac}${/Str/.test(a.str) ? ` · needs ${a.str}` : ''}${a.stealth === 'Disadvantage' ? ' · Stealth disadvantage' : ''}` },
      source: { rules: '2014' },
    },
  };
}
const equipText = chapter(head('Equipment', 30.9), 30);
function gearItem(name, qty = 1, srd = name, type = 'loot') {
  must(equipText, srd, 'the Equipment chapter');
  return { type, name, system: { quantity: qty, source: { rules: '2014' } } };
}
const tool = (name, srd = name) => gearItem(name, 1, srd, 'tool');
/** A package: entries [kind, name, qty, srd name] — w weapon, a armour, g gear, t tool — and its words. */
function pkg(key, entries, text, gp = 0) {
  const items = entries.map(([k, name, qty = 1, srd]) => (k === 'w' ? weaponItem(name, qty) : k === 'a' ? armorItem(name) : k === 't' ? tool(name, srd || name) : gearItem(name, qty, srd || name)));
  return { key, label: L(`Package ${key}`, `Pacchetto ${key}`), text, items, ...(gp ? { add: { 'system.currency.gp': gp } } : {}) };
}

// ------------------------------------------------------------------------------- feats, styles, metamagic, invocations

const feat = (name, kind, text, req) => ({ type: 'feat', name, system: { type: { value: kind }, ...(req ? { requirements: req } : {}), description: { value: text }, source: { rules: '2014' } } });
const fighterText = chapter(head('Fighter', 30.9), 30);
const STYLES = {
  Archery: L('+2 to attack rolls with ranged weapons.', '+2 ai tiri per colpire con le armi a distanza.'),
  Defense: L('+1 to Armor Class while you wear armour.', '+1 alla Classe Armatura mentre indossi un’armatura.'),
  Dueling: L('+2 damage with a melee weapon held in one hand when you hold no other weapon.', '+2 ai danni con un’arma da mischia in una mano, se non impugni altre armi.'),
  'Great Weapon Fighting': L('With a two-handed or versatile weapon in both hands, reroll a 1 or 2 on a damage die (once).', 'Con un’arma a due mani o versatile impugnata a due mani, ritira un 1 o 2 su un dado di danno (una volta).'),
  Protection: L('With a shield, your reaction gives Disadvantage to an attack on a creature next to you.', 'Con uno scudo, con la reazione dai Svantaggio a un attacco contro una creatura accanto a te.'),
  'Two-Weapon Fighting': L('Add your ability modifier to the damage of the second (off-hand) attack.', 'Aggiungi il modificatore di caratteristica al danno del secondo attacco (mano secondaria).'),
};
for (const n of Object.keys(STYLES)) head(n, 14.3, head('Fighting Style', 16.6, head('Fighter', 30.9)));
const style = (name) => ({ key: name, label: L(name), text: STYLES[name], items: [feat(name, 'feat', STYLES[name], 'Fighting Style')] });
const fightingStyles = Object.keys(STYLES).map(style);

const MM = {
  'Careful Spell': ['1 SP: up to your Charisma modifier of creatures automatically succeed on the spell’s save.', '1 PS: fino al tuo modificatore di Carisma di creature superano da sole il tiro salvezza.'],
  'Distant Spell': ['1 SP: double the spell’s range (a Touch spell reaches 30 ft).', '1 PS: raddoppi la gittata (un incantesimo a contatto arriva a 9 m).'],
  'Empowered Spell': ['1 SP: reroll up to your Charisma modifier of the damage dice.', '1 PS: ritiri fino al tuo modificatore di Carisma di dadi di danno.'],
  'Extended Spell': ['1 SP: double a duration of 1 minute or more (up to 24 hours).', '1 PS: raddoppi una durata di almeno 1 minuto (fino a 24 ore).'],
  'Heightened Spell': ['3 SP: one target has Disadvantage on its first save against the spell.', '3 PS: un bersaglio ha Svantaggio al primo tiro salvezza contro l’incantesimo.'],
  'Quickened Spell': ['2 SP: a spell of 1 action is cast as a bonus action.', '2 PS: un incantesimo da 1 azione si lancia come azione bonus.'],
  'Subtle Spell': ['1 SP: cast without verbal or somatic components.', '1 PS: lanci senza componenti verbali o somatiche.'],
  'Twinned Spell': ['SP equal to the spell’s level (1 for a cantrip): a single-target spell targets a second creature.', 'PS pari al livello (1 per un trucchetto): un incantesimo a bersaglio singolo colpisce una seconda creatura.'],
};
const sorcererK = head('Sorcerer', 30.9);
for (const n of Object.keys(MM)) head(n, 14.3, sorcererK);
const metamagic = Object.entries(MM).map(([k, [en, it]]) => ({ key: k, label: L(k), text: L(en, it), items: [feat(k, 'class', L(en, it), 'Metamagic')] }));

const INV = {
  'Agonizing Blast': ['Add your Charisma modifier to Eldritch Blast’s damage.', 'Aggiungi il modificatore di Carisma ai danni di Deflagrazione occulta.'],
  'Armor of Shadows': ['Cast Mage Armor on yourself at will, without a slot.', 'Lanci Armatura magica su di te a volontà, senza slot.'],
  'Ascendant Step': ['Cast Levitate on yourself at will.', 'Lanci Levitazione su di te a volontà.'],
  'Beast Speech': ['Cast Speak with Animals at will.', 'Lanci Parlare con gli animali a volontà.'],
  'Beguiling Influence': ['Proficiency in Deception and Persuasion.', 'Competenza in Inganno e Persuasione.'],
  'Bewitching Whispers': ['Cast Compulsion once per long rest with a warlock slot.', 'Lanci Costrizione una volta per riposo lungo con uno slot da warlock.'],
  'Book of Ancient Secrets': ['Your Book of Shadows holds two 1st-level rituals; add more as you find them.', 'Il tuo Libro delle Ombre contiene due rituali di 1° livello; ne aggiungi altri quando li trovi.'],
  'Chains of Carceri': ['Cast Hold Monster at will on a celestial, fiend or elemental.', 'Lanci Bloccare mostri a volontà su un celestiale, un immondo o un elementale.'],
  'Devil’s Sight': ['See normally in darkness, magical or not, to 120 ft.', 'Vedi normalmente nell’oscurità, magica o no, fino a 36 m.'],
  'Dreadful Word': ['Cast Confusion once per long rest with a warlock slot.', 'Lanci Confusione una volta per riposo lungo con uno slot da warlock.'],
  'Eldritch Sight': ['Cast Detect Magic at will.', 'Lanci Individuazione del magico a volontà.'],
  'Eldritch Spear': ['Eldritch Blast reaches 300 ft.', 'Deflagrazione occulta arriva a 90 m.'],
  'Eyes of the Rune Keeper': ['You can read all writing.', 'Sai leggere qualsiasi scrittura.'],
  'Fiendish Vigor': ['Cast False Life on yourself at will as a 1st-level spell.', 'Lanci Vita falsata su di te a volontà come incantesimo di 1° livello.'],
  'Gaze of Two Minds': ['Touch a willing humanoid and see and hear through its senses.', 'Tocchi un umanoide consenziente e vedi e senti con i suoi sensi.'],
  Lifedrinker: ['Your pact weapon deals extra necrotic damage equal to your Charisma modifier.', 'La tua arma del patto infligge danni necrotici extra pari al modificatore di Carisma.'],
  'Mask of Many Faces': ['Cast Disguise Self at will.', 'Lanci Camuffare se stessi a volontà.'],
  'Master of Myriad Forms': ['Cast Alter Self at will.', 'Lanci Alterare se stessi a volontà.'],
  'Minions of Chaos': ['Cast Conjure Elemental once per long rest with a warlock slot.', 'Lanci Evocare elementali una volta per riposo lungo con uno slot da warlock.'],
  'Mire the Mind': ['Cast Slow once per long rest with a warlock slot.', 'Lanci Lentezza una volta per riposo lungo con uno slot da warlock.'],
  'Misty Visions': ['Cast Silent Image at will.', 'Lanci Immagine silenziosa a volontà.'],
  'One with Shadows': ['In dim light or darkness, your action makes you invisible until you move or act.', 'In luce fioca o oscurità, con un’azione diventi invisibile finché non ti muovi o agisci.'],
  'Otherworldly Leap': ['Cast Jump on yourself at will.', 'Lanci Saltare su di te a volontà.'],
  'Repelling Blast': ['Eldritch Blast pushes a creature it hits 10 ft away.', 'Deflagrazione occulta spinge via di 3 m la creatura colpita.'],
  'Sculptor of Flesh': ['Cast Polymorph once per long rest with a warlock slot.', 'Lanci Metamorfosi una volta per riposo lungo con uno slot da warlock.'],
  'Sign of Ill Omen': ['Cast Bestow Curse once per long rest with a warlock slot.', 'Lanci Scagliare maledizione una volta per riposo lungo con uno slot da warlock.'],
  'Thief of Five Fates': ['Cast Bane once per long rest with a warlock slot.', 'Lanci Anatema una volta per riposo lungo con uno slot da warlock.'],
  'Thirsting Blade': ['Attack twice with your pact weapon when you take the Attack action.', 'Attacchi due volte con l’arma del patto quando compi l’azione di Attacco.'],
  'Visions of Distant Realms': ['Cast Arcane Eye at will.', 'Lanci Occhio arcano a volontà.'],
  'Voice of the Chain Master': ['Talk telepathically with your familiar and use its senses.', 'Parli telepaticamente con il tuo famiglio e usi i suoi sensi.'],
  'Whispers of the Grave': ['Cast Speak with Dead at will.', 'Lanci Parlare con i morti a volontà.'],
  'Witch Sight': ['See the true form of shapechangers and illusions within 30 ft.', 'Vedi la vera forma di mutaforma e illusioni entro 9 m.'],
};
const invK = head('Eldritch Invocations', 21.5);
const invocations = Object.entries(INV).map(([name, [en, it]]) => {
  const k = head(name.replace(/'/g, '’'), 14.3, invK);
  const t = section(k);
  const pre = /^Prerequisite: (.*?)(?= (?:You|When|As|Your|While|Once|The)\b)/.exec(t);
  const o = { key: apos(name), label: L(apos(name)), text: L(en, it), items: [feat(apos(name), 'class', L(en, it), 'Eldritch Invocation')] };
  if (pre) {
    const lv = /(\d+)(?:st|nd|rd|th) level/.exec(pre[1]);
    if (lv) o.minLevel = Number(lv[1]);
    const pact = /(Pact of the \w+) feature/.exec(pre[1]);
    const cantrip = /eldritch blast cantrip/i.test(pre[1]);
    if (pact || cantrip) o.requires = { ...(pact ? { option: pact[1] } : {}), ...(cantrip ? { cantrip: 'Eldritch Blast' } : {}), text: pact ? L(pact[1], pact[1]) : L('the Eldritch Blast cantrip', 'il trucchetto Deflagrazione occulta') };
  }
  return o;
});
if (invocations.length !== 32) fail('invocations');

const featsText = chapter(head('Feats', 30.9), 30);
must(featsText, 'Prerequisite: Strength 13 or higher', 'Grappler');
const feats = [{ name: 'Grappler', category: 'General', text: L('Advantage on attacks against a creature you grapple; your action can pin it (both restrained).', 'Vantaggio agli attacchi contro una creatura che stai afferrando; con un’azione puoi immobilizzarla (entrambi trattenuti).'), abilities13: ['str'] }];

// ------------------------------------------------------------------------------- races (each with its one subrace)

const T = (name, en, it) => feat(name, 'race', L(en, it));
const RACES = {
  'Hill Dwarf': { race: 'Dwarf', sub: 'Hill Dwarf', text: L('Stout, tough folk of stone and hill: hard to poison, slow but steady, keen senses.', 'Gente robusta di pietra e colline: difficile da avvelenare, lenta ma salda, sensi acuti.'),
    traits: [['Darkvision', 'You see in dim light within 60 ft as if it were bright, and in darkness as if it were dim (no colours).', 'Vedi nella luce fioca entro 18 m come in piena luce e nell’oscurità come in luce fioca (senza colori).'],
      ['Dwarven Resilience', 'Advantage on saves against poison; resistance to poison damage.', 'Vantaggio ai TS contro il veleno; resistenza ai danni da veleno.'],
      ['Dwarven Combat Training', 'Proficiency with the battleaxe, handaxe, light hammer and warhammer.', 'Competenza con ascia da battaglia, ascia, martello leggero e martello da guerra.'],
      ['Stonecunning', 'History checks about stonework: proficient, with double your proficiency bonus.', 'Prove di Storia sulla lavorazione della pietra: competente, con il doppio del bonus di competenza.'],
      ['Dwarven Toughness', '+1 hit point maximum, and +1 more every level.', '+1 al massimo dei punti ferita, e +1 a ogni livello.']],
    languages: ['Common', 'Dwarvish'], speedNote: L('heavy armour doesn’t slow you', 'l’armatura pesante non ti rallenta'),
    toolChoice: { count: 1, label: L('Tool Proficiency (Dwarf): one artisan’s tool', 'Competenza negli strumenti (Nano): uno strumento da artigiano'), options: [["Smith's Tools", 'smith’s tools'], ["Brewer's Supplies", 'brewer’s supplies'], ["Mason's Tools", 'mason’s tools']] },
    training: { weapons: L('Battleaxe, handaxe, light hammer, warhammer', 'Ascia da battaglia, ascia, martello leggero, martello da guerra') } },
  'High Elf': { race: 'Elf', sub: 'High Elf', text: L('Graceful, long-lived folk with keen senses and a gift for magic: a wizard cantrip and elven blades and bows.', 'Gente aggraziata e longeva con sensi acuti e un dono per la magia: un trucchetto da mago e le lame e gli archi elfici.'),
    traits: [['Darkvision', 'You see in dim light within 60 ft as if it were bright, and in darkness as if it were dim (no colours).', 'Vedi nella luce fioca entro 18 m come in piena luce e nell’oscurità come in luce fioca (senza colori).'],
      ['Keen Senses', 'Proficiency in Perception.', 'Competenza in Percezione.'], ['Fey Ancestry', 'Advantage on saves against being charmed; magic can’t put you to sleep.', 'Vantaggio ai TS contro l’essere affascinato; la magia non può addormentarti.'],
      ['Trance', 'You don’t sleep: 4 hours of meditation give the rest of 8 hours of sleep.', 'Non dormi: 4 ore di meditazione valgono 8 ore di sonno.'],
      ['Elf Weapon Training', 'Proficiency with the longsword, shortsword, shortbow and longbow.', 'Competenza con spada lunga, spada corta, arco corto e arco lungo.']],
    languages: ['Common', 'Elvish'], extraLanguages: 1, skills: ['prc'], castsSpells: 1, spellAbility: 'int', cantripList: 'Wizard',
    training: { weapons: L('Longsword, shortsword, shortbow, longbow', 'Spada lunga, spada corta, arco corto, arco lungo') } },
  'Lightfoot Halfling': { race: 'Halfling', sub: 'Lightfoot', text: L('Small, cheerful and lucky folk who slip out of sight behind bigger people.', 'Gente piccola, allegra e fortunata che sparisce dietro a chi è più grande.'),
    traits: [['Lucky', 'When you roll a 1 on an attack roll, ability check or saving throw, reroll the die and use the new roll.', 'Quando ottieni 1 a un tiro per colpire, una prova o un tiro salvezza, ritira il dado e usa il nuovo risultato.'],
      ['Brave', 'Advantage on saves against being frightened.', 'Vantaggio ai TS contro lo spavento.'], ['Halfling Nimbleness', 'Move through the space of any creature larger than you.', 'Attraversi lo spazio di qualsiasi creatura più grande di te.'],
      ['Naturally Stealthy', 'You can try to hide even behind a creature one size larger than you.', 'Puoi provare a nasconderti anche dietro una creatura di una taglia più grande.']],
    languages: ['Common', 'Halfling'] },
  Human: { race: 'Human', text: L('Adaptable and ambitious: +1 to every ability score and one more language.', 'Adattabili e ambiziosi: +1 a ogni punteggio di caratteristica e una lingua in più.'), traits: [], languages: ['Common'], extraLanguages: 1 },
  Dragonborn: { race: 'Dragonborn', text: L('Proud folk with dragon blood: a breath weapon and a resistance from your draconic ancestor.', 'Gente fiera con sangue di drago: un soffio e una resistenza dal tuo antenato draconico.'),
    traits: [['Breath Weapon', 'Your action: exhale your ancestry’s energy (save DC 8 + Constitution + proficiency bonus): 2d6 damage, more at levels 6, 11 and 16. Once per short or long rest.', 'Con un’azione soffi l’energia del tuo antenato (CD 8 + Costituzione + bonus di competenza): 2d6 danni, di più ai livelli 6, 11 e 16. Una volta per riposo breve o lungo.'],
      ['Damage Resistance', 'Resistance to your ancestry’s damage type.', 'Resistenza al tipo di danno del tuo antenato.']],
    languages: ['Common', 'Draconic'], ancestry: true },
  'Rock Gnome': { race: 'Gnome', sub: 'Rock Gnome', text: L('Small, curious and clever folk: hard to fool with magic, handy with tiny clockwork devices.', 'Gente piccola, curiosa e ingegnosa: difficile da ingannare con la magia, abile con piccoli congegni a orologeria.'),
    traits: [['Darkvision', 'You see in dim light within 60 ft as if it were bright, and in darkness as if it were dim (no colours).', 'Vedi nella luce fioca entro 18 m come in piena luce e nell’oscurità come in luce fioca (senza colori).'],
      ['Gnome Cunning', 'Advantage on Intelligence, Wisdom and Charisma saves against magic.', 'Vantaggio ai TS su Intelligenza, Saggezza e Carisma contro la magia.'],
      ["Artificer's Lore", 'History checks about magic items, alchemy or technology: double your proficiency bonus.', 'Prove di Storia su oggetti magici, alchimia o tecnologia: il doppio del bonus di competenza.'],
      ['Tinker', 'Proficiency with tinker’s tools; you can build tiny clockwork devices.', 'Competenza con gli attrezzi da inventore; puoi costruire piccoli congegni a orologeria.']],
    languages: ['Common', 'Gnomish'], fixedTools: ["Tinker's Tools"] },
  'Half-Elf': { race: 'Half-Elf', text: L('Between two peoples: charming, with elven senses, two skills of your choice and two more ability increases.', 'Tra due popoli: affascinanti, con sensi elfici, due abilità a scelta e due aumenti in più.'),
    traits: [['Darkvision', 'You see in dim light within 60 ft as if it were bright, and in darkness as if it were dim (no colours).', 'Vedi nella luce fioca entro 18 m come in piena luce e nell’oscurità come in luce fioca (senza colori).'],
      ['Fey Ancestry', 'Advantage on saves against being charmed; magic can’t put you to sleep.', 'Vantaggio ai TS contro l’essere affascinato; la magia non può addormentarti.'],
      ['Skill Versatility', 'Proficiency in two skills of your choice.', 'Competenza in due abilità a scelta.']],
    languages: ['Common', 'Elvish'], extraLanguages: 1, skillChoice: 2 },
  'Half-Orc': { race: 'Half-Orc', text: L('Strong and fierce: frightening to foes, hard to put down, brutal on a critical hit.', 'Forti e feroci: spaventano i nemici, sono duri da abbattere, brutali con un colpo critico.'),
    traits: [['Darkvision', 'You see in dim light within 60 ft as if it were bright, and in darkness as if it were dim (no colours).', 'Vedi nella luce fioca entro 18 m come in piena luce e nell’oscurità come in luce fioca (senza colori).'],
      ['Menacing', 'Proficiency in Intimidation.', 'Competenza in Intimidire.'], ['Relentless Endurance', 'Once per long rest, drop to 1 hit point instead of 0.', 'Una volta per riposo lungo scendi a 1 punto ferita invece che a 0.'],
      ['Savage Attacks', 'On a melee weapon critical hit, roll one weapon damage die once more and add it.', 'Con un colpo critico in mischia tiri un dado di danno dell’arma in più e lo aggiungi.']],
    languages: ['Common', 'Orc'], skills: ['itm'] },
  Tiefling: { race: 'Tiefling', text: L('Folk with an infernal heritage: resistance to fire and a little hellish magic.', 'Gente con un’eredità infernale: resistenza al fuoco e un po’ di magia infernale.'),
    traits: [['Darkvision', 'You see in dim light within 60 ft as if it were bright, and in darkness as if it were dim (no colours).', 'Vedi nella luce fioca entro 18 m come in piena luce e nell’oscurità come in luce fioca (senza colori).'],
      ['Hellish Resistance', 'Resistance to fire damage.', 'Resistenza ai danni da fuoco.'],
      ['Infernal Legacy', 'You know Thaumaturgy; Hellish Rebuke once a day from level 3, Darkness from level 5 (Charisma).', 'Conosci Taumaturgia; Rimprovero infernale una volta al giorno dal 3° livello, Oscurità dal 5° (Carisma).']],
    languages: ['Common', 'Infernal'], castsSpells: 1, spellAbility: 'cha', grantsSpells: ['Thaumaturgy'] },
};
const ancestry = [];
{
  const k = head('Draconic Ancestry', 14.7, head('Dragonborn', 21.5));
  for (const s of stream.slice(k + 2, k + 12)) {
    const m = /^(\w+) (\w+) (.*)$/.exec(s.text);
    if (!m) fail(`Draconic Ancestry row ${s.text}`);
    ancestry.push({ color: m[1], type: m[2], breath: m[3] });
  }
}
const species = Object.entries(RACES).map(([name, d]) => {
  const k = head(d.race, 21.5, head('Races', 30.9));
  const text = chapter(k, 21);
  if (d.sub) head(d.sub, 14.3, k);
  for (const [t] of d.traits) must(text, `${t.replace(/'/g, '’')}.`, `the ${d.race} traits`);
  // the ability score increases, parsed (race and subrace)
  const bonus = {};
  let choice;
  if (/Your ability scores each increase by 1/.test(text)) for (const a of ABIL_ORDER) bonus[a] = 1;
  for (const m of text.matchAll(/your (\w+) score increases by (\d)/gi)) { const a = ABIL_KEY[m[1].toLowerCase()]; if (a) bonus[a] = (bonus[a] || 0) + Number(m[2]); }
  if (/two other ability scores of your choice increase by 1/.test(text)) choice = { count: 2, amount: 1, options: ABIL_ORDER.filter((a) => !bonus[a]) };
  if (!Object.keys(bonus).length) fail(`${name}: no ability score increase`);
  const speed = Number((/Your base walking speed is (\d+) feet/.exec(text) || fail(`${name} speed`))[1]);
  const size = /your size is Small/i.test(text) ? 'sm' : /your size is Medium/i.test(text) ? 'med' : fail(`${name} size`);
  const dark = d.traits.some(([t]) => t === 'Darkvision') ? Number(/Darkvision\. .*?within (\d+) feet/.exec(text)[1]) : 0;
  for (const l of d.languages) must(text, l, `${d.race} languages`);
  const bonusText = Object.keys(bonus).length === 6 ? L('+1 to every ability score', '+1 a ogni punteggio di caratteristica') : joinL(Object.keys(bonus), Object.fromEntries(Object.entries(bonus).map(([a, n]) => [a, L(`${ABIL[a].en} +${n}`, `${ABIL[a].it} +${n}`)])));
  const choiceText = choice ? L(' and +1 to two others of your choice', ' e +1 ad altre due a scelta') : L('', '');
  const opts = [];
  if (d.ancestry) opts.push({ id: 'ancestry', label: L('Draconic Ancestry', 'Antenato draconico'), help: L('Your dragon ancestor sets your breath weapon’s damage and shape and your resistance.', 'Il tuo antenato drago stabilisce danno e forma del soffio e la tua resistenza.'), count: 1,
    options: ancestry.map((a) => ({ key: a.color, label: L(`${a.color} dragon`), text: L(`${a.type} · ${a.breath}`), items: [feat(`Draconic Ancestry: ${a.color} (${a.type})`, 'race', L(`Breath weapon and resistance: ${a.type.toLowerCase()} (${a.breath}).`))] })) });
  if (d.cantripList) opts.push({ id: 'cantrip', label: L('Cantrip (High Elf): one Wizard cantrip', 'Trucchetto (Alto elfo): un trucchetto da mago'), help: L('You know one cantrip from the Wizard list; Intelligence is its spellcasting ability.', 'Conosci un trucchetto della lista del mago; la sua caratteristica da incantatore è l’Intelligenza.'), count: 1,
    options: spells.filter((s) => s.system.level === 0 && s.system.aotm.classes.includes('Wizard')).map((s) => ({ key: s.name, label: L(s.name), text: s.text, items: [{ ...spellRef(s.name, 'innate'), system: { ...spellRef(s.name, 'innate').system, aotm: { source: 'High Elf' } } }] })) });
  while (opts.length < 2) opts.push({ count: 0, options: [] });
  const sizeText = size === 'sm' ? L('Small', 'Piccola') : L('Medium', 'Media');
  return {
    type: 'race', name,
    system: {
      type: { value: 'humanoid' }, movement: { walk: speed, units: 'ft' }, senses: { darkvision: dark, units: 'ft' }, description: { value: d.text }, source: { rules: '2014' },
      aotm: {
        text: d.text, race: d.race, subrace: d.sub || '', size, sizeText,
        speedText: L(`${speed} ft${d.speedNote ? ` (${d.speedNote.en})` : ''}`, `${speed} ft (${Math.round(speed * 0.3 * 10) / 10} m)${d.speedNote ? `, ${d.speedNote.it}` : ''}`),
        darkText: dark ? L(`Darkvision ${dark} ft`, `Scurovisione ${dark} ft`) : L('—'),
        traitsText: L(d.traits.map(([t]) => t).join(', ') || '—'),
        abilityBonus: bonus, abilityBonusText: L(bonusText.en + choiceText.en, bonusText.it + choiceText.it),
        abilityChoice: choice ? { count: choice.count, options: choice.options } : { count: 0, options: [] },
        languages: d.languages, extraLanguages: d.extraLanguages || 0,
        languagesText: L(d.languages.join(', ') + (d.extraLanguages ? ` + ${d.extraLanguages} of your choice` : ''), d.languages.join(', ') + (d.extraLanguages ? ` + ${d.extraLanguages} a scelta` : '')),
        skills: d.skills || [], skillChoice: d.skillChoice ? { count: d.skillChoice, options: ALL_SKILLS } : { count: 0, options: [] },
        toolChoice: d.toolChoice ? { count: 1, label: d.toolChoice.label, options: d.toolChoice.options.map(([t, srd]) => { must(text, srd, `${d.race} tools`); return { key: t, label: L(t) }; }) } : { count: 0, options: [] },
        fixedTools: d.fixedTools || [], castsSpells: d.castsSpells || 0, spellAbility: d.spellAbility || '',
        ...(d.training ? { training: d.training } : {}),
        options: opts,
        grants: [...d.traits.map(([t, en, it]) => T(t, en, it)), ...(d.grantsSpells || []).map((sp) => ({ ...spellRef(sp, 'innate'), system: { ...spellRef(sp, 'innate').system, aotm: { source: name } } }))],
      },
    },
  };
});
if (species.length !== 9) fail('races');

// ------------------------------------------------------------------------------- backgrounds

const acolyteK = head('Acolyte', 16.6);
const acolyte = section(acolyteK) + ' ' + section(head('Feature: Shelter of the Faithful', 14.3, acolyteK));
must(acolyte, 'Skill Proficiencies: Insight, Religion', 'Acolyte');
must(acolyte, 'Languages: Two of your choice', 'Acolyte');
for (const g of ['holy symbol', 'prayer book', 'incense', 'vestments', 'common clothes', 'pouch containing 15 gp']) must(acolyte, g, 'Acolyte equipment');
must(section(head('Customizing a Background', 14.3)), 'choose any two skills, and choose a total of two tool proficiencies or languages', 'Customizing a Background');
const backgrounds = [
  { type: 'background', name: 'Acolyte', system: { description: { value: L('You served in a temple: rites, prayers and the respect of the faithful.', 'Hai servito in un tempio: riti, preghiere e il rispetto dei fedeli.') }, source: { rules: '2014' },
    aotm: { text: L('You served in a temple: rites, prayers and the respect of the faithful.', 'Hai servito in un tempio: riti, preghiere e il rispetto dei fedeli.'), custom: false,
      skills: ['ins', 'rel'], skillsText: L('Insight and Religion', 'Intuizione e Religione'), skillCount: 0, extraLanguages: 2, languagesText: L('two of your choice', 'due a scelta'), toolText: L('—'),
      featureText: L('Shelter of the Faithful: temples of your faith give you and your companions healing and a place to stay.', 'Rifugio dei fedeli: i templi della tua fede danno cure e ospitalità a te e ai tuoi compagni.'),
      equipment: [pkg('A', [['g', 'Holy Symbol', 1, 'holy symbol'], ['g', 'Prayer Book', 1, 'book'], ['g', 'Incense (stick)', 5, 'incense'], ['g', 'Vestments', 1, 'vestments'], ['g', 'Common Clothes', 1, 'clothes, common'], ['g', 'Pouch', 1, 'pouch']],
        L('Holy symbol, prayer book, 5 sticks of incense, vestments, common clothes, a pouch with 15 gp', 'Simbolo sacro, libro di preghiere, 5 bastoncini d’incenso, paramenti, abiti comuni, una borsa con 15 mo'), 15)],
      grants: [feat('Shelter of the Faithful', 'background', L('Temples of your faith give you and your companions free healing and care; you can call on the priests there for help.', 'I templi della tua fede danno a te e ai compagni cure gratuite; puoi chiedere aiuto ai loro sacerdoti.'), 'Acolyte')] } } },
  { type: 'background', name: 'Custom background', system: { description: { value: L('Your own background, made with your GM: what you did before adventuring.', 'Il tuo background, creato con il tuo GM: che cosa facevi prima di avventurarti.') }, source: { rules: '2014' },
    aotm: { text: L('The SRD 5.1 has only the Acolyte. With your GM you can make your own: any two skills, and two tools or languages (any mix).', 'L’SRD 5.1 contiene solo l’Accolito. Con il tuo GM puoi crearne uno tuo: due abilità qualsiasi e due strumenti o lingue (in qualsiasi combinazione).'), custom: true,
      skills: [], skillsText: L('any two (you choose them in the Skills step)', 'due a scelta (le scegli nel passo Abilità)'), skillCount: 2, extraLanguages: 0, languagesText: L('two tools or languages, any mix', 'due strumenti o lingue, in qualsiasi combinazione'), toolText: L('see languages', 'vedi lingue'),
      featureText: L('Your GM and you agree on a feature (or take the Acolyte’s).', 'Tu e il GM concordate un privilegio (o prendete quello dell’Accolito).'),
      equipment: [pkg('A', [['g', 'Holy Symbol', 1, 'holy symbol'], ['g', 'Prayer Book', 1, 'book'], ['g', 'Incense (stick)', 5, 'incense'], ['g', 'Vestments', 1, 'vestments'], ['g', 'Common Clothes', 1, 'clothes, common'], ['g', 'Pouch', 1, 'pouch']],
        L('The Acolyte’s package (the only one in the SRD 5.1): holy symbol, prayer book, 5 sticks of incense, vestments, common clothes, a pouch with 15 gp', 'Il pacchetto dell’Accolito (l’unico nell’SRD 5.1): simbolo sacro, libro di preghiere, 5 bastoncini d’incenso, paramenti, abiti comuni, una borsa con 15 mo'), 15)],
      grants: [] } } },
];

// ------------------------------------------------------------------------------- classes

const ARTISAN = ["Alchemist's Supplies", "Brewer's Supplies", "Calligrapher's Supplies", "Carpenter's Tools", "Cartographer's Tools", "Cobbler's Tools", "Cook's Utensils", "Glassblower's Tools", "Jeweler's Tools", "Leatherworker's Tools", "Mason's Tools", "Painter's Supplies", "Potter's Tools", "Smith's Tools", "Tinker's Tools", "Weaver's Tools", "Woodcarver's Tools"];
const INSTRUMENTS = ['Bagpipes', 'Drum', 'Dulcimer', 'Flute', 'Lute', 'Lyre', 'Horn', 'Pan Flute', 'Shawm', 'Viol'];
const OTHER_TOOLS = ['Disguise Kit', 'Forgery Kit', 'Herbalism Kit', "Navigator's Tools", "Poisoner's Kit", "Thieves' Tools", 'Dice Set', 'Playing Card Set'];
for (const t of [...ARTISAN, ...INSTRUMENTS, ...OTHER_TOOLS]) must(equipText, t.replace(/'/g, '’'), 'the Tools table');
const toolOpts = (list) => list.map((t) => ({ key: t, label: t }));

const SPELLCASTING = { Bard: ['full', 'cha'], Cleric: ['full', 'wis'], Druid: ['full', 'wis'], Paladin: ['half', 'cha'], Ranger: ['half', 'wis'], Sorcerer: ['full', 'cha'], Warlock: ['pact', 'cha'], Wizard: ['full', 'int'] };
const SPELL_MODE = { Bard: 'known', Sorcerer: 'known', Warlock: 'known', Ranger: 'known', Cleric: 'formula', Druid: 'formula', Wizard: 'formula', Paladin: 'formula' };
/** The subclass's name in the table's features, at the level it's chosen and after. */
const PLACEHOLDER = { Barbarian: ['Primal Path', 'Path feature'], Bard: ['Bard College', 'Bard College feature'], Cleric: ['Divine Domain', 'Divine Domain feature'], Druid: ['Druid Circle', 'Druid Circle feature'],
  Fighter: ['Martial Archetype', 'Martial Archetype feature'], Monk: ['Monastic Tradition', 'Monastic Tradition feature'], Paladin: ['Sacred Oath', 'Sacred Oath feature'], Ranger: ['Ranger Archetype', 'Ranger Archetype feature'],
  Rogue: ['Roguish Archetype', 'Roguish Archetype feature'], Sorcerer: ['Sorcerous Origin', 'Sorcerous Origin feature'], Warlock: ['Otherworldly Patron', 'Otherworldly Patron feature'], Wizard: ['Arcane Tradition', 'Arcane Tradition feature'] };
const SUBCLASS = { Barbarian: 'Path of the Berserker', Bard: 'College of Lore', Cleric: 'Life Domain', Druid: 'Circle of the Land', Fighter: 'Champion', Monk: 'Way of the Open Hand', Paladin: 'Oath of Devotion', Ranger: 'Hunter', Rogue: 'Thief', Sorcerer: 'Draconic Bloodline', Warlock: 'The Fiend', Wizard: 'School of Evocation' };
/** Subclass features whose first lines name no level (or another one): their level. */
const SUB_LEVEL = { 'Circle Spells': 2, 'Tenets of Devotion': 3, 'Oath Spells': 3, 'Expanded Spell List': 1 };
/** Table cells the PDF wraps across a column: fixed here, checked. */
const CELL_FIX = { 'Barbarian 20': ['Primal Unlimited', 'Primal Champion', { Rages: 'Unlimited' }], 'Rogue 10': ['Ability Score', 'Ability Score Improvement'] };
/** Each table's columns: the parsed header's last line, and the names AOTM gives them. */
const COLNAMES = {
  Barbarian: ['Level', 'Proficiency Bonus', 'Features', 'Rages', 'Rage Damage'], Bard: ['Level', 'Proficiency Bonus', 'Features', 'Cantrips Known', 'Spells Known', ...'123456789'.split('')],
  Cleric: ['Level', 'Proficiency Bonus', 'Features', 'Cantrips Known', ...'123456789'.split('')], Druid: ['Level', 'Proficiency Bonus', 'Features', 'Cantrips Known', ...'123456789'.split('')],
  Fighter: ['Level', 'Proficiency Bonus', 'Features'], Monk: ['Level', 'Proficiency Bonus', 'Martial Arts', 'Ki Points', 'Unarmored Movement', 'Features'],
  Paladin: ['Level', 'Proficiency Bonus', 'Features', ...'12345'.split('')], Ranger: ['Level', 'Proficiency Bonus', 'Features', 'Spells Known', ...'12345'.split('')],
  Rogue: ['Level', 'Proficiency Bonus', 'Sneak Attack', 'Features'], Sorcerer: ['Level', 'Proficiency Bonus', 'Sorcery Points', 'Features', 'Cantrips Known', 'Spells Known', ...'123456789'.split('')],
  Warlock: ['Level', 'Proficiency Bonus', 'Features', 'Cantrips Known', 'Spells Known', 'Spell Slots', 'Slot Level', 'Invocations Known'], Wizard: ['Level', 'Proficiency Bonus', 'Features', 'Cantrips Known', ...'123456789'.split('')],
};
const OWN_COLS = { Barbarian: ['Rages', 'Rage Damage'], Monk: ['Martial Arts', 'Ki Points', 'Unarmored Movement'], Rogue: ['Sneak Attack'], Sorcerer: ['Sorcery Points'], Warlock: ['Invocations Known'] };

const prereqRows = {};
{
  const k = head('Multiclassing Prerequisites', 14.7);
  for (const s of stream.slice(k + 2, k + 14)) {
    const m = /^(\w+) (.*)$/.exec(s.text);
    const abil = [...m[2].matchAll(/(\w+) 13/g)].map((x) => ABIL_KEY[x[1].toLowerCase()]);
    prereqRows[m[1]] = { primary: abil, any: / or /.test(m[2]) };
  }
}
const mcRows = {};
{
  const k = head('Multiclassing Proficiencies', 14.7);
  let cur = '';
  for (const s of stream.slice(k + 2, k + 24)) {
    if (s.h >= 14) break;
    const m = /^(\w+) (.*)$/.exec(s.text);
    if (m && CLASSES.includes(m[1])) { cur = m[1]; mcRows[cur] = m[2]; } else if (cur) mcRows[cur] += ` ${s.text}`;
  }
  for (const c of CLASSES) if (!mcRows[c]) fail(`multiclassing proficiencies: ${c}`);
}
const MC_IT = { Barbarian: 'Scudi, armi semplici, armi da guerra', Bard: 'Armature leggere, un’abilità a scelta, uno strumento musicale a scelta', Cleric: 'Armature leggere e medie, scudi', Druid: 'Armature leggere e medie, scudi (non di metallo)',
  Fighter: 'Armature leggere e medie, scudi, armi semplici e da guerra', Monk: 'Armi semplici, spade corte', Paladin: 'Armature leggere e medie, scudi, armi semplici e da guerra',
  Ranger: 'Armature leggere e medie, scudi, armi semplici e da guerra, un’abilità della lista della classe', Rogue: 'Armature leggere, un’abilità della lista della classe, arnesi da scasso', Sorcerer: '—', Warlock: 'Armature leggere, armi semplici', Wizard: '—' };

const TR_IT = (s) => String(s).replace(/All armor/i, 'Tutte le armature').replace(/Light armor/i, 'Armature leggere').replace(/medium armor/i, 'armature medie').replace(/shields/i, 'scudi')
  .replace(/Simple weapons/i, 'Armi semplici').replace(/martial weapons/i, 'armi da guerra').replace(/^None$/, 'Nessuna').replace(/\(druids will not wear armor or use shields made of metal\)/, '(niente metallo per i druidi)');

const CLASS_DATA = {
  Barbarian: { gloss: 'Barbaro', ac: 'unarmoredBarb',
    plays: L('A furious front-line warrior: you shrug off blows, hit hard while raging, and fight best without heavy armour.', 'Un guerriero furioso in prima linea: incassi i colpi, colpisci forte in ira e combatti meglio senza armatura pesante.'),
    features: [['Rage', 'A bonus action: advantage on Strength checks and saves, +2 melee damage with Strength, resistance to bludgeoning, piercing and slashing. 2 rages per long rest.', 'Azione bonus: vantaggio a prove e TS di Forza, +2 ai danni in mischia con la Forza, resistenza a danni contundenti, perforanti e taglienti. 2 ire per riposo lungo.'],
      ['Unarmored Defense', 'Without armour, your AC is 10 + Dexterity + Constitution modifiers (a shield still adds).', 'Senza armatura la tua CA è 10 + modificatori di Destrezza e Costituzione (lo scudo si aggiunge).']],
    equipment: [pkg('A', [['w', 'Greataxe'], ['w', 'Handaxe', 2], ['g', "Explorer's Pack", 1, 'explorer’s pack'], ['w', 'Javelin', 4]], L("Greataxe, 2 handaxes, explorer's pack, 4 javelins", 'Ascia bipenne, 2 asce, dotazione da esploratore, 4 giavellotti')),
      pkg('B', [['w', 'Battleaxe'], ['w', 'Spear'], ['g', "Explorer's Pack", 1, 'explorer’s pack'], ['w', 'Javelin', 4]], L("Battleaxe (a martial melee weapon), spear (a simple weapon), explorer's pack, 4 javelins", 'Ascia da battaglia (un’arma da guerra da mischia), lancia (un’arma semplice), dotazione da esploratore, 4 giavellotti'))] },
  Bard: { gloss: 'Bardo', tools: { count: 3, options: INSTRUMENTS, label: L('Three musical instruments', 'Tre strumenti musicali') },
    plays: L('A performer whose music and words are magic: you inspire allies, know many spells by heart, and cast with Charisma.', 'Un artista la cui musica e le cui parole sono magia: ispiri gli alleati, conosci molti incantesimi a memoria e lanci con il Carisma.'),
    features: [['Spellcasting', 'You know bard spells and cast them with Charisma.', 'Conosci incantesimi da bardo e li lanci con il Carisma.'],
      ['Bardic Inspiration', 'A bonus action: give a creature a d6 to add to one ability check, attack or save. Uses: your Charisma modifier per long rest.', 'Azione bonus: dai a una creatura un d6 da aggiungere a una prova, un attacco o un TS. Usi: il tuo modificatore di Carisma per riposo lungo.']],
    equipment: [pkg('A', [['w', 'Rapier'], ['g', "Diplomat's Pack", 1, 'diplomat’s pack'], ['t', 'Lute'], ['a', 'Leather'], ['w', 'Dagger']], L("Rapier, diplomat's pack, lute, leather armour, dagger", 'Stocco, dotazione da diplomatico, liuto, armatura di cuoio, pugnale')),
      pkg('B', [['w', 'Longsword'], ['g', "Entertainer's Pack", 1, 'entertainer’s pack'], ['t', 'Flute'], ['a', 'Leather'], ['w', 'Dagger']], L("Longsword, entertainer's pack, flute, leather armour, dagger", 'Spada lunga, dotazione da intrattenitore, flauto, armatura di cuoio, pugnale'))] },
  Cleric: { gloss: 'Chierico',
    plays: L('A champion of a god: you heal and protect your friends, wear armour, and prepare divine spells with Wisdom.', 'Un campione di una divinità: curi e proteggi gli amici, indossi armature e prepari incantesimi divini con la Saggezza.'),
    features: [['Spellcasting', 'You prepare cleric spells each day (Wisdom modifier + cleric level) and cast them with Wisdom.', 'Ogni giorno prepari incantesimi da chierico (modificatore di Saggezza + livello) e li lanci con la Saggezza.'],
      ['Divine Domain', 'The domain of your god (the SRD: Life) gives spells and features from level 1.', 'Il dominio del tuo dio (nell’SRD: Vita) dà incantesimi e privilegi dal 1° livello.']],
    equipment: [pkg('A', [['w', 'Mace'], ['a', 'Scale mail'], ['w', 'Crossbow, light'], ['g', 'Crossbow Bolts', 20, 'crossbow bolts'], ['g', "Priest's Pack", 1, 'priest’s pack'], ['a', 'Shield'], ['g', 'Holy Symbol', 1, 'holy symbol']], L("Mace, scale mail, light crossbow and 20 bolts, priest's pack, shield, holy symbol", 'Mazza, corazza di scaglie, balestra leggera e 20 quadrelli, dotazione da sacerdote, scudo, simbolo sacro')),
      pkg('B', [['w', 'Mace'], ['a', 'Chain mail'], ['w', 'Spear'], ['g', "Explorer's Pack", 1, 'explorer’s pack'], ['a', 'Shield'], ['g', 'Holy Symbol', 1, 'holy symbol']], L("Mace, chain mail (Life Domain: heavy armour), spear (a simple weapon), explorer's pack, shield, holy symbol", 'Mazza, cotta di maglia (dominio della Vita: armature pesanti), lancia (un’arma semplice), dotazione da esploratore, scudo, simbolo sacro'))] },
  Druid: { gloss: 'Druido', languages: ['Druidic'], fixedTools: ['Herbalism Kit'],
    plays: L('A keeper of the wild: you prepare nature’s spells with Wisdom and from level 2 take animal shapes.', 'Un custode della natura: prepari gli incantesimi della natura con la Saggezza e dal 2° livello assumi forme animali.'),
    features: [['Druidic', 'You know Druidic, the secret language of druids.', 'Conosci il druidico, la lingua segreta dei druidi.'],
      ['Spellcasting', 'You prepare druid spells each day (Wisdom modifier + druid level) and cast them with Wisdom.', 'Ogni giorno prepari incantesimi da druido (modificatore di Saggezza + livello) e li lanci con la Saggezza.']],
    equipment: [pkg('A', [['a', 'Shield'], ['w', 'Scimitar'], ['a', 'Leather'], ['g', "Explorer's Pack", 1, 'explorer’s pack'], ['g', 'Druidic Focus', 1, 'druidic focus']], L("Wooden shield, scimitar, leather armour, explorer's pack, druidic focus", 'Scudo di legno, scimitarra, armatura di cuoio, dotazione da esploratore, focus druidico')),
      pkg('B', [['w', 'Quarterstaff'], ['w', 'Sickle'], ['a', 'Leather'], ['g', "Explorer's Pack", 1, 'explorer’s pack'], ['g', 'Druidic Focus', 1, 'druidic focus']], L("Quarterstaff (a simple weapon), sickle (a simple melee weapon), leather armour, explorer's pack, druidic focus", 'Bastone (un’arma semplice), falcetto (un’arma semplice da mischia), armatura di cuoio, dotazione da esploratore, focus druidico'))] },
  Fighter: { gloss: 'Guerriero',
    plays: L('A master of weapons and armour: the simplest class to start with, tough, with a fighting style and more attacks as you level.', 'Un maestro di armi e armature: la classe più semplice per iniziare, resistente, con uno stile di combattimento e più attacchi salendo di livello.'),
    features: [['Fighting Style', 'A fighting style of your choice (Defense is a good start).', 'Uno stile di combattimento a scelta (Difesa è un buon inizio).'],
      ['Second Wind', 'A bonus action: regain 1d10 + your fighter level hit points. Once per short or long rest.', 'Azione bonus: recuperi 1d10 + il tuo livello da guerriero in punti ferita. Una volta per riposo breve o lungo.']],
    option: { id: 'Fighting Style', label: L('Fighting Style', 'Stile di combattimento'), help: L('How you fight. Defense is recommended for a first character.', 'Come combatti. Difesa è consigliato per un primo personaggio.'), options: fightingStyles },
    equipment: [pkg('A', [['a', 'Chain mail'], ['w', 'Longsword'], ['a', 'Shield'], ['w', 'Crossbow, light'], ['g', 'Crossbow Bolts', 20, 'crossbow bolts'], ['g', "Dungeoneer's Pack", 1, 'dungeoneer’s pack']], L("Chain mail, longsword and shield, light crossbow and 20 bolts, dungeoneer's pack", 'Cotta di maglia, spada lunga e scudo, balestra leggera e 20 quadrelli, dotazione da avventuriero')),
      pkg('B', [['a', 'Leather'], ['w', 'Longbow'], ['g', 'Arrows', 20, 'arrows'], ['w', 'Scimitar'], ['w', 'Shortsword'], ['w', 'Handaxe', 2], ['g', "Explorer's Pack", 1, 'explorer’s pack']], L("Leather armour, longbow and 20 arrows, scimitar and shortsword (two martial weapons), 2 handaxes, explorer's pack", 'Armatura di cuoio, arco lungo e 20 frecce, scimitarra e spada corta (due armi da guerra), 2 asce, dotazione da esploratore'))] },
  Monk: { gloss: 'Monaco', ac: 'unarmoredMonk', tools: { count: 1, options: [...ARTISAN, ...INSTRUMENTS], label: L("One artisan's tool or musical instrument", 'Uno strumento da artigiano o musicale') },
    plays: L('A fast unarmed fighter: you strike with fists and simple weapons using Dexterity, and dodge instead of wearing armour.', 'Un combattente rapido a mani nude: colpisci con pugni e armi semplici usando la Destrezza, e schivi invece di indossare armature.'),
    features: [['Unarmored Defense', 'Without armour or a shield, your AC is 10 + Dexterity + Wisdom modifiers.', 'Senza armatura né scudo la tua CA è 10 + modificatori di Destrezza e Saggezza.'],
      ['Martial Arts', 'Unarmed strikes and monk weapons can use Dexterity and deal 1d4; an extra unarmed strike as a bonus action.', 'Colpi senz’armi e armi da monaco possono usare la Destrezza e fanno 1d4; un colpo senz’armi extra come azione bonus.']],
    equipment: [pkg('A', [['w', 'Shortsword'], ['g', "Dungeoneer's Pack", 1, 'dungeoneer’s pack'], ['w', 'Dart', 10]], L("Shortsword, dungeoneer's pack, 10 darts", 'Spada corta, dotazione da avventuriero, 10 dardi')),
      pkg('B', [['w', 'Spear'], ['g', "Explorer's Pack", 1, 'explorer’s pack'], ['w', 'Dart', 10]], L("Spear (a simple weapon), explorer's pack, 10 darts", 'Lancia (un’arma semplice), dotazione da esploratore, 10 dardi'))] },
  Paladin: { gloss: 'Paladino',
    plays: L('A holy knight bound by an oath: heavy armour, strong blows, healing by touch; spells from level 2.', 'Un cavaliere sacro legato a un giuramento: armatura pesante, colpi potenti, guarigione al tocco; incantesimi dal 2° livello.'),
    features: [['Divine Sense', 'Your action: sense celestials, fiends and undead within 60 ft. Uses: 1 + Charisma modifier per long rest.', 'Con un’azione percepisci celestiali, immondi e non morti entro 18 m. Usi: 1 + modificatore di Carisma per riposo lungo.'],
      ['Lay on Hands', 'A pool of 5 × your paladin level hit points to heal by touch (an action); refills on a long rest.', 'Una riserva di 5 × il tuo livello da paladino punti ferita da curare al tocco (un’azione); si riempie con un riposo lungo.']],
    equipment: [pkg('A', [['w', 'Longsword'], ['a', 'Shield'], ['w', 'Javelin', 5], ['g', "Priest's Pack", 1, 'priest’s pack'], ['a', 'Chain mail'], ['g', 'Holy Symbol', 1, 'holy symbol']], L("Longsword and shield, 5 javelins, priest's pack, chain mail, holy symbol", 'Spada lunga e scudo, 5 giavellotti, dotazione da sacerdote, cotta di maglia, simbolo sacro')),
      pkg('B', [['w', 'Greatsword'], ['w', 'Warhammer'], ['w', 'Mace'], ['g', "Explorer's Pack", 1, 'explorer’s pack'], ['a', 'Chain mail'], ['g', 'Holy Symbol', 1, 'holy symbol']], L("Greatsword and warhammer (two martial weapons), mace (a simple melee weapon), explorer's pack, chain mail, holy symbol", 'Spadone e martello da guerra (due armi da guerra), mazza (un’arma semplice da mischia), dotazione da esploratore, cotta di maglia, simbolo sacro'))] },
  Ranger: { gloss: 'Ranger', extraLanguages: 1,
    plays: L('A hunter and scout of the wilds: bow or blades, a favoured enemy and terrain; nature spells from level 2.', 'Un cacciatore ed esploratore delle terre selvagge: arco o lame, un nemico e un terreno prescelti; incantesimi della natura dal 2° livello.'),
    features: [['Favored Enemy', 'Advantage to track and recall lore about your favoured enemy; you learn one of its languages.', 'Vantaggio per seguire le tracce e ricordare informazioni sul tuo nemico prescelto; impari una sua lingua.'],
      ['Natural Explorer', 'Your favoured terrain (choose it on the sheet’s notes): double proficiency on checks about it and easy travel there.', 'Il tuo terreno prescelto (scrivilo nelle note della scheda): competenza doppia nelle prove che lo riguardano e viaggi facili.']],
    equipment: [pkg('A', [['a', 'Scale mail'], ['w', 'Shortsword', 2], ['g', "Dungeoneer's Pack", 1, 'dungeoneer’s pack'], ['w', 'Longbow'], ['g', 'Quiver', 1, 'quiver'], ['g', 'Arrows', 20, 'arrows']], L("Scale mail, 2 shortswords, dungeoneer's pack, longbow, quiver of 20 arrows", 'Corazza di scaglie, 2 spade corte, dotazione da avventuriero, arco lungo, faretra con 20 frecce')),
      pkg('B', [['a', 'Leather'], ['w', 'Handaxe', 2], ['g', "Explorer's Pack", 1, 'explorer’s pack'], ['w', 'Longbow'], ['g', 'Quiver', 1, 'quiver'], ['g', 'Arrows', 20, 'arrows']], L("Leather armour, 2 handaxes (two simple melee weapons), explorer's pack, longbow, quiver of 20 arrows", 'Armatura di cuoio, 2 asce (due armi semplici da mischia), dotazione da esploratore, arco lungo, faretra con 20 frecce'))] },
  Rogue: { gloss: 'Ladro', languages: ["Thieves' Cant"], fixedTools: ["Thieves' Tools"], expertise: 2,
    plays: L('A sneaky expert: stealth, locks and traps, many skills, and one big Sneak Attack each turn.', 'Un esperto furtivo: furtività, serrature e trappole, molte abilità e un grande Attacco furtivo a ogni turno.'),
    features: [['Expertise', 'Double your proficiency bonus for two skills you are proficient in (or one and thieves’ tools).', 'Raddoppi il bonus di competenza in due abilità in cui sei competente (o una e gli arnesi da scasso).'],
      ['Sneak Attack', 'Once per turn, +1d6 damage with a finesse or ranged weapon when you have advantage (or an ally is next to the target).', 'Una volta per turno, +1d6 danni con un’arma accurata o a distanza quando hai vantaggio (o un alleato è vicino al bersaglio).'],
      ["Thieves' Cant", "You know thieves' cant, a secret code of words and signs.", 'Conosci il gergo dei ladri, un codice segreto di parole e segni.']],
    equipment: [pkg('A', [['w', 'Rapier'], ['w', 'Shortbow'], ['g', 'Quiver', 1, 'quiver'], ['g', 'Arrows', 20, 'arrows'], ['g', "Burglar's Pack", 1, 'burglar’s pack'], ['a', 'Leather'], ['w', 'Dagger', 2], ['t', "Thieves' Tools", 1, 'thieves’ tools']], L("Rapier, shortbow and quiver of 20 arrows, burglar's pack, leather armour, 2 daggers, thieves' tools", 'Stocco, arco corto e faretra con 20 frecce, dotazione da scassinatore, armatura di cuoio, 2 pugnali, arnesi da scasso')),
      pkg('B', [['w', 'Shortsword', 2], ['g', "Dungeoneer's Pack", 1, 'dungeoneer’s pack'], ['a', 'Leather'], ['w', 'Dagger', 2], ['t', "Thieves' Tools", 1, 'thieves’ tools']], L("2 shortswords, dungeoneer's pack, leather armour, 2 daggers, thieves' tools", '2 spade corte, dotazione da avventuriero, armatura di cuoio, 2 pugnali, arnesi da scasso'))] },
  Sorcerer: { gloss: 'Stregone',
    plays: L('Magic is in your blood: few spells known but cast with power, using Charisma; dragon blood makes you tougher.', 'La magia è nel tuo sangue: pochi incantesimi conosciuti ma lanciati con forza, con il Carisma; il sangue di drago ti rende più resistente.'),
    features: [['Spellcasting', 'You know sorcerer spells and cast them with Charisma.', 'Conosci incantesimi da stregone e li lanci con il Carisma.'],
      ['Sorcerous Origin', 'The source of your magic (the SRD: Draconic Bloodline) gives features from level 1.', 'L’origine della tua magia (nell’SRD: Stirpe draconica) dà privilegi dal 1° livello.']],
    equipment: [pkg('A', [['w', 'Crossbow, light'], ['g', 'Crossbow Bolts', 20, 'crossbow bolts'], ['g', 'Component Pouch', 1, 'component pouch'], ['g', "Dungeoneer's Pack", 1, 'dungeoneer’s pack'], ['w', 'Dagger', 2]], L("Light crossbow and 20 bolts, component pouch, dungeoneer's pack, 2 daggers", 'Balestra leggera e 20 quadrelli, borsa delle componenti, dotazione da avventuriero, 2 pugnali')),
      pkg('B', [['w', 'Quarterstaff'], ['g', 'Arcane Focus (crystal)', 1, 'crystal'], ['g', "Explorer's Pack", 1, 'explorer’s pack'], ['w', 'Dagger', 2]], L("Quarterstaff (a simple weapon), arcane focus (crystal), explorer's pack, 2 daggers", 'Bastone (un’arma semplice), focus arcano (cristallo), dotazione da esploratore, 2 pugnali'))] },
  Warlock: { gloss: 'Warlock',
    plays: L('You made a pact with a powerful being: a few spell slots that come back on a short rest, with Charisma; invocations from level 2.', 'Hai stretto un patto con un essere potente: pochi slot che tornano con un riposo breve, con il Carisma; suppliche dal 2° livello.'),
    features: [['Otherworldly Patron', 'Your patron (the SRD: the Fiend) gives features from level 1.', 'Il tuo patrono (nell’SRD: l’Immondo) dà privilegi dal 1° livello.'],
      ['Pact Magic', 'You know warlock spells and cast them with Charisma; your slots come back after a short or long rest.', 'Conosci incantesimi da warlock e li lanci con il Carisma; gli slot tornano dopo un riposo breve o lungo.']],
    equipment: [pkg('A', [['w', 'Crossbow, light'], ['g', 'Crossbow Bolts', 20, 'crossbow bolts'], ['g', 'Component Pouch', 1, 'component pouch'], ['g', "Scholar's Pack", 1, 'scholar’s pack'], ['a', 'Leather'], ['w', 'Sickle'], ['w', 'Dagger', 2]], L("Light crossbow and 20 bolts, component pouch, scholar's pack, leather armour, sickle (a simple weapon), 2 daggers", 'Balestra leggera e 20 quadrelli, borsa delle componenti, dotazione da studioso, armatura di cuoio, falcetto (un’arma semplice), 2 pugnali')),
      pkg('B', [['w', 'Quarterstaff'], ['g', 'Arcane Focus (orb)', 1, 'orb'], ['g', "Dungeoneer's Pack", 1, 'dungeoneer’s pack'], ['a', 'Leather'], ['w', 'Spear'], ['w', 'Dagger', 2]], L("Quarterstaff, arcane focus (orb), dungeoneer's pack, leather armour, spear (a simple weapon), 2 daggers", 'Bastone, focus arcano (globo), dotazione da avventuriero, armatura di cuoio, lancia (un’arma semplice), 2 pugnali'))] },
  Wizard: { gloss: 'Mago', spellbook: true,
    plays: L('A scholar of arcane magic: the widest choice of spells, kept in a spellbook, prepared each day and cast with Intelligence; fragile up close.', 'Uno studioso della magia arcana: la scelta più ampia di incantesimi, in un libro, preparati ogni giorno e lanciati con l’Intelligenza; fragile da vicino.'),
    features: [['Spellcasting', 'Six 1st-level spells in your spellbook; each day you prepare Intelligence modifier + wizard level of them.', 'Sei incantesimi di 1° livello nel tuo libro; ogni giorno ne prepari modificatore di Intelligenza + livello da mago.'],
      ['Arcane Recovery', 'Once a day after a short rest, regain spent slots of total level up to half your wizard level (rounded up).', 'Una volta al giorno dopo un riposo breve recuperi slot spesi di livello totale fino a metà del tuo livello da mago (per eccesso).']],
    equipment: [pkg('A', [['w', 'Quarterstaff'], ['g', 'Component Pouch', 1, 'component pouch'], ['g', "Scholar's Pack", 1, 'scholar’s pack'], ['g', 'Spellbook', 1, 'spellbook']], L("Quarterstaff, component pouch, scholar's pack, spellbook", 'Bastone, borsa delle componenti, dotazione da studioso, libro degli incantesimi')),
      pkg('B', [['w', 'Dagger'], ['g', 'Arcane Focus (wand)', 1, 'wand'], ['g', "Explorer's Pack", 1, 'explorer’s pack'], ['g', 'Spellbook', 1, 'spellbook']], L("Dagger, arcane focus (wand), explorer's pack, spellbook", 'Pugnale, focus arcano (bacchetta), dotazione da esploratore, libro degli incantesimi'))] },
};
const STANDARD_BY_CLASS = {
  Barbarian: [15, 13, 14, 10, 12, 8], Bard: [8, 14, 12, 13, 10, 15], Cleric: [14, 8, 13, 10, 15, 12], Druid: [8, 12, 14, 13, 15, 10],
  Fighter: [15, 14, 13, 8, 10, 12], Monk: [12, 15, 13, 10, 14, 8], Paladin: [15, 10, 13, 8, 12, 14], Ranger: [12, 15, 13, 8, 14, 10],
  Rogue: [12, 15, 13, 14, 10, 8], Sorcerer: [10, 13, 14, 8, 12, 15], Warlock: [8, 14, 13, 12, 10, 15], Wizard: [8, 12, 13, 15, 14, 10],
};
const subItem = (cls) => ({ type: 'subclass', name: SUBCLASS[cls], system: { classIdentifier: cls.toLowerCase(), source: { rules: '2014' } } });
/** Level 1 subclasses (cleric, sorcerer, warlock) as the class's one option. */
const LEVEL1_SUB = {
  Cleric: { id: 'Divine Domain', label: L('Divine Domain', 'Dominio divino'), help: L('The SRD 5.1 has one domain: Life. Others may come from your GM’s books.', 'L’SRD 5.1 ha un solo dominio: la Vita. Altri possono venire dai manuali del tuo GM.'),
    options: [{ key: 'Life Domain', label: L('Life Domain', 'Dominio della Vita'), text: L('Heavy armour; your healing spells heal 2 + the spell’s level more; Bless and Cure Wounds always prepared.', 'Armature pesanti; i tuoi incantesimi di cura curano 2 + il livello dell’incantesimo in più; Benedizione e Cura ferite sempre preparati.'),
      set: { 'system.details.subclass': 'Life Domain' },
      items: [subItem('Cleric'), feat('Bonus Proficiency', 'class', L('Proficiency with heavy armour.', 'Competenza nelle armature pesanti.'), 'Life Domain 1'),
        feat('Disciple of Life', 'class', L('A healing spell of 1st level or higher heals 2 + the spell’s level more.', 'Un incantesimo di cura di 1° livello o più cura 2 + il livello dell’incantesimo in più.'), 'Life Domain 1')],
      // its domain spells (Bless, Cure Wounds) are given by the spells step, always prepared
      domainSpells: ['Bless', 'Cure Wounds'].map(spellName) }] },
  Sorcerer: { id: 'Sorcerous Origin', label: L('Draconic Bloodline: your dragon ancestor', 'Stirpe draconica: il tuo antenato drago'), help: L('The SRD 5.1 origin is the Draconic Bloodline: choose the dragon in your blood (its damage type matters from level 6). You speak Draconic; +1 hit point per level; unarmoured AC 13 + Dexterity.', 'L’origine dell’SRD 5.1 è la Stirpe draconica: scegli il drago nel tuo sangue (il suo tipo di danno conta dal 6° livello). Parli il draconico; +1 punto ferita per livello; CA senza armatura 13 + Destrezza.'),
    options: [] },
  Warlock: { id: 'Otherworldly Patron', label: L('Otherworldly Patron', 'Patrono ultraterreno'), help: L('The SRD 5.1 has one patron: the Fiend.', 'L’SRD 5.1 ha un solo patrono: l’Immondo.'),
    options: [{ key: 'The Fiend', label: L('The Fiend', 'L’Immondo'), text: L('Temporary hit points (Charisma + warlock level) when you drop a foe to 0; Burning Hands and Command join your spell choices.', 'Punti ferita temporanei (Carisma + livello da warlock) quando porti un nemico a 0; Mani brucianti e Comando si aggiungono alle tue scelte.'),
      set: { 'system.details.subclass': 'The Fiend' },
      items: [subItem('Warlock'), feat('Dark One’s Blessing', 'class', L('When you reduce a hostile creature to 0 hit points: temporary hit points equal to Charisma modifier + warlock level (at least 1).', 'Quando porti una creatura ostile a 0 punti ferita: punti ferita temporanei pari a modificatore di Carisma + livello da warlock (almeno 1).'), 'The Fiend 1'),
        feat('Expanded Spell List', 'class', L('The Fiend’s spells are warlock spells for you: Burning Hands, Command (1st), Blindness/Deafness, Scorching Ray (2nd), Fireball, Stinking Cloud (3rd), Fire Shield, Wall of Fire (4th), Flame Strike, Hallow (5th).', 'Gli incantesimi dell’Immondo sono da warlock per te: Mani brucianti, Comando (1°), Cecità/Sordità, Raggio rovente (2°), Palla di fuoco, Nube maleodorante (3°), Scudo di fuoco, Muro di fuoco (4°), Colpo infuocato, Santificare (5°).'), 'The Fiend 1')] }] },
};
LEVEL1_SUB.Sorcerer.options = ancestry.map((a) => ({ key: a.color, label: L(`${a.color} dragon (${a.type.toLowerCase()})`), text: L(`Draconic Bloodline, ${a.color.toLowerCase()} ancestor: ${a.type.toLowerCase()} damage for Elemental Affinity.`, `Stirpe draconica, antenato ${a.color.toLowerCase()}: danni da ${a.type.toLowerCase()} per Affinità elementale.`),
  set: { 'system.details.subclass': 'Draconic Bloodline' },
  items: [subItem('Sorcerer'), feat(`Dragon Ancestor: ${a.color} (${a.type})`, 'class', L(`Your ancestor is a ${a.color.toLowerCase()} dragon (${a.type.toLowerCase()}). You speak Draconic; double proficiency on Charisma checks with dragons.`), 'Draconic Bloodline 1'),
    feat('Draconic Resilience', 'class', L('+1 hit point maximum per sorcerer level; without armour your AC is 13 + your Dexterity modifier.', '+1 al massimo dei punti ferita per livello da stregone; senza armatura la tua CA è 13 + il modificatore di Destrezza.'), 'Draconic Bloodline 1')] }));
for (const c of ['Cleric', 'Sorcerer', 'Warlock']) CLASS_DATA[c].option = LEVEL1_SUB[c];
CLASS_DATA.Sorcerer.languages = [];
const FAVORED = ['aberrations', 'beasts', 'celestials', 'constructs', 'dragons', 'elementals', 'fey', 'fiends', 'giants', 'monstrosities', 'oozes', 'plants', 'undead'];
const FAV_IT = { aberrations: 'aberrazioni', beasts: 'bestie', celestials: 'celestiali', constructs: 'costrutti', dragons: 'draghi', elementals: 'elementali', fey: 'folletti', fiends: 'immondi', giants: 'giganti', monstrosities: 'mostruosità', oozes: 'melme', plants: 'vegetali', undead: 'non morti' };
const favText = section(head('Favored Enemy', 16.6, head('Ranger', 30.9)));
for (const f of FAVORED) must(favText, f, 'Favored Enemy');
must(favText, 'two races of humanoid', 'Favored Enemy');
const favoredOptions = [...FAVORED.map((f) => ({ key: cap1(f), label: L(cap1(f), cap1(FAV_IT[f])), items: [feat(`Favored Enemy: ${cap1(f)}`, 'class', L(`Your favoured enemy: ${f}.`, `Il tuo nemico prescelto: ${FAV_IT[f]}.`), 'Ranger')] })),
  { key: 'Two humanoid races', label: L('Two humanoid races (such as gnolls and orcs)', 'Due razze umanoidi (per esempio gnoll e orchi)'), items: [feat('Favored Enemy: two humanoid races', 'class', L('Your favoured enemies: two races of humanoid (write them in the notes).', 'I tuoi nemici prescelti: due razze di umanoidi (scrivile nelle note).'), 'Ranger')] }];
CLASS_DATA.Ranger.option = { id: 'Favored Enemy', label: L('Favored Enemy', 'Nemico prescelto'), help: L('The kind of creature you know best: advantage to track it and recall what you know about it.', 'Il tipo di creatura che conosci meglio: vantaggio per seguirne le tracce e ricordare ciò che sai.'), options: favoredOptions };
const TERRAIN = ['arctic', 'coast', 'desert', 'forest', 'grassland', 'mountain', 'swamp'];
const TERRAIN_IT = { arctic: 'artico', coast: 'costa', desert: 'deserto', forest: 'foresta', grassland: 'prateria', mountain: 'montagna', swamp: 'palude' };
const terrainText = section(head('Natural Explorer', 16.6));
for (const t of TERRAIN) must(terrainText, t, 'Natural Explorer');
const terrainOptions = TERRAIN.map((t) => ({ key: cap1(t), label: L(cap1(t), cap1(TERRAIN_IT[t])), items: [feat(`Favored Terrain: ${cap1(t)}`, 'class', L(`Your favoured terrain: ${t}.`, `Il tuo terreno prescelto: ${TERRAIN_IT[t]}.`), 'Ranger')] }));

// ------------------------------------------------------------------------------- level tables

const levelRows = {};
for (const name of CLASSES) {
  const t = tables[name];
  const want = COLNAMES[name];
  if (t.cols.length !== want.length) fail(`${name} table: ${t.cols.length} columns (${t.cols})`);
  t.cols.forEach((c, i) => { const w = want[i]; if (!(w === c || w.endsWith(c) || ORDINAL(Number(w)) === c)) fail(`${name} table column ${i}: ${c} ≠ ${w}`); });
  const at = (row, col) => row[want.indexOf(col)];
  const [ph1, ph2] = PLACEHOLDER[name];
  levelRows[name] = t.rows.map((row, i) => {
    const level = i + 1;
    let feats = at(row, 'Features');
    const cols = {};
    const fix = CELL_FIX[`${name} ${level}`];
    if (fix) { if (feats !== fix[0]) fail(`${name} ${level}: "${feats}"`); feats = fix[1]; Object.assign(cols, fix[2] || {}); }
    if (Number(String(at(row, 'Level')).replace(/\D/g, '')) !== level) fail(`${name} row ${level}`);
    const features = DASH.test(feats.trim()) ? [] : feats.split(/,\s*/).map((f) => apos(f.trim())).map((f) => (f === ph1 ? `${name} Subclass` : f === ph2 ? 'Subclass feature' : f));
    const slots = [];
    for (let s = 1; s <= 9; s++) if (want.includes(String(s))) slots.push(num(at(row, String(s))));
    while (slots.length && !slots[slots.length - 1]) slots.pop();
    const r = { level, pb: Number(at(row, 'Proficiency Bonus').replace('+', '')), features };
    if (want.includes('Cantrips Known')) r.cantrips = num(at(row, 'Cantrips Known'));
    if (want.includes('Spells Known')) r.known = num(at(row, 'Spells Known'));
    r.slots = slots;
    if (name === 'Warlock') r.pact = [num(at(row, 'Spell Slots')), num(at(row, 'Slot Level'))];
    for (const c of OWN_COLS[name] || []) {
      if (c in cols) continue;
      const v = at(row, c);
      cols[c] = DASH.test(String(v).trim()) || v === '' ? 0 : /^\d+$/.test(v) ? Number(v) : v;
    }
    r.cols = cols;
    if (r.pb !== Math.ceil(level / 4) + 1) fail(`${name} ${level}: proficiency bonus ${r.pb}`);
    return r;
  });
}
// the class chapters name every feature of their tables
for (const name of CLASSES) {
  const text = chapter(head(name, 30.9), 30);
  for (const r of levelRows[name]) for (const f of r.features) {
    if (/Subclass/.test(f)) continue;
    const base = f.replace(/\s*\(.*\)$/, '').replace(/ improvements?$/, '').replace(/^Aura$/, 'Aura of Protection').replace(/ and Natural Explorer$/, '');
    must(text, base === 'Relentless' ? 'Relentless Rage' : base, `the ${name} chapter`);
  }
}

const SPELL_LISTS = (lv) => Object.fromEntries(Object.entries(lv).map(([k, v]) => [k, v.map(spellName)]));
const subFeatures = {};
const subSpells = {
  'Life Domain': SPELL_LISTS({ 1: ['Bless', 'Cure Wounds'], 3: ['Lesser Restoration', 'Spiritual Weapon'], 5: ['Beacon of Hope', 'Revivify'], 7: ['Death Ward', 'Guardian of Faith'], 9: ['Mass Cure Wounds', 'Raise Dead'] }),
  'Oath of Devotion': SPELL_LISTS({ 3: ['Protection from Evil and Good', 'Sanctuary'], 5: ['Lesser Restoration', 'Zone of Truth'], 9: ['Beacon of Hope', 'Dispel Magic'], 13: ['Freedom of Movement', 'Guardian of Faith'], 17: ['Commune', 'Flame Strike'] }),
};
for (const [sub, tableTitle] of [['Life Domain', 'Life Domain Spells'], ['Oath of Devotion', 'Oath of Devotion Spells']]) {
  const k = head(tableTitle, 14.7);
  const rows = stream.slice(k + 1, k + 9).map((s) => /^(\d+)(?:st|nd|rd|th) (.*)$/.exec(s.text)).filter(Boolean);
  const parsed = Object.fromEntries(rows.map((m) => [m[1], m[2].split(/,\s*/).map(spellName)]));
  if (JSON.stringify(parsed) !== JSON.stringify(subSpells[sub])) fail(`${tableTitle}: ${JSON.stringify(parsed)}`);
}
for (const name of CLASSES) {
  const sub = SUBCLASS[name];
  const k = head(sub, 16.6);
  const feats = {};
  for (let j = k + 1; j < stream.length && stream[j].h < 16.5; j++) {
    if (!near(stream[j].h, 14.3)) continue;
    const fname = apos(stream[j].text);
    const t = section(j);
    const m = /(\d+)(?:st|nd|rd|th) level/.exec(t);
    const lv = SUB_LEVEL[fname] ?? (m ? Number(m[1]) : fail(`${sub}: ${fname} has no level`));
    (feats[lv] ??= []).push(fname);
  }
  subFeatures[name] = feats;
  const subLevel = levelRows[name].findIndex((r) => r.features.includes(`${name} Subclass`)) + 1;
  if (!subLevel) fail(`${name}: no subclass level`);
  for (const lv of Object.keys(feats).map(Number)) if (lv !== subLevel && !levelRows[name][lv - 1].features.includes('Subclass feature')) fail(`${sub}: features at ${lv}, the table has none`);
  for (const r of levelRows[name]) if (r.features.includes('Subclass feature') && !feats[r.level]) fail(`${name} ${r.level}: a subclass feature the subclass doesn't name`);
}

// choices by class level (AOTM's), every option checked in the SRD's text
const ch = (id, kind, count, label, help, extra = {}) => ({ id, kind, count, label, ...(help ? { help } : {}), ...extra });
const opt = (key, en, it, where, item = 'class') => { must(where, key, 'the SRD 5.1'); return { key, label: L(key), text: L(en, it), items: [feat(key, item, L(en, it), undefined)] }; };
const hunterK = head('Hunter', 16.6, head('Ranger', 30.9));
const hunterText = chapter(hunterK, 16.5);
const HUNTER = {
  3: ['huntersPrey', "Hunter's Prey", 'Preda del cacciatore', [['Colossus Slayer', '+1d8 damage once per turn to a creature below its hit point maximum.', '+1d8 danni una volta per turno a una creatura sotto il suo massimo di punti ferita.'], ['Giant Killer', 'Your reaction: attack a Large or larger creature that attacks you.', 'Con la reazione attacchi una creatura Grande o più grande che ti attacca.'], ['Horde Breaker', 'Once per turn, an extra attack on another creature next to your target.', 'Una volta per turno, un attacco in più contro un’altra creatura vicina al bersaglio.']]],
  7: ['defensiveTactics', 'Defensive Tactics', 'Tattiche difensive', [['Escape the Horde', 'Opportunity attacks against you have disadvantage.', 'Gli attacchi di opportunità contro di te hanno svantaggio.'], ['Multiattack Defense', '+4 AC against a creature’s later attacks in the turn after it hits you.', '+4 alla CA contro gli attacchi successivi di una creatura nel turno in cui ti colpisce.'], ['Steel Will', 'Advantage on saves against being frightened.', 'Vantaggio ai TS contro lo spavento.']]],
  11: ['multiattack', 'Multiattack', 'Attacco multiplo', [['Volley', 'Your action: a ranged attack against any number of creatures within 10 ft of a point.', 'Con un’azione, un attacco a distanza contro quante creature vuoi entro 3 m da un punto.'], ['Whirlwind Attack', 'Your action: a melee attack against every creature within 5 ft.', 'Con un’azione, un attacco in mischia contro ogni creatura entro 1,5 m.']]],
  15: ['superiorDefense', "Superior Hunter's Defense", 'Difesa superiore del cacciatore', [['Evasion', 'No damage on a successful Dexterity save for half; half on a failure.', 'Nessun danno con un TS su Destrezza riuscito per dimezzare; metà se fallisce.'], ['Stand Against the Tide', 'Your reaction: a creature that misses you attacks another creature instead.', 'Con la reazione, una creatura che ti manca attacca un’altra creatura.'], ['Uncanny Dodge', 'Your reaction: halve an attack’s damage against you.', 'Con la reazione dimezzi i danni di un attacco contro di te.']]],
};
const landText = chapter(head('Circle of the Land', 16.6), 16.5);
const LAND_IT = { Arctic: 'Artico', Coast: 'Costa', Desert: 'Deserto', Forest: 'Foresta', Grassland: 'Prateria', Mountain: 'Montagna', Swamp: 'Palude' };
const lands = Object.keys(LAND_IT).map((land) => {
  const k = head(land, 14.7, head('Circle of the Land', 16.6));
  const rows = [];
  for (const s of stream.slice(k + 2, k + 9)) { const m = /^(\d)(?:st|nd|rd|th) (.*)$/.exec(s.text); if (m) rows.push([m[1], m[2]]); else if (rows.length && s.h < 11 && !/Level/.test(s.text)) rows[rows.length - 1][1] += ` ${s.text}`; else if (rows.length) break; }
  const list = rows.map(([lv, sp]) => `${lv}: ${sp.split(/,\s*/).map(spellName).join(', ')}`).join('; ');
  return { key: land, label: L(land, LAND_IT[land]), text: L(`Circle spells always prepared (druid level ${list}).`, `Incantesimi del circolo sempre preparati (livello da druido ${list}).`), items: [feat(`Circle of the Land: ${land}`, 'class', L(`Circle spells (always prepared) by druid level — ${list}.`, `Incantesimi del circolo (sempre preparati) per livello da druido — ${list}.`), 'Circle of the Land 2')] };
});
must(section(head('Metamagic', 16.6, sorcererK)), 'At 3rd level, you gain the ability to twist your spells', 'Metamagic');
must(section(head('Metamagic', 16.6, sorcererK)), 'You gain another one at 10th and 17th level', 'Metamagic');
must(section(head('Expertise', 16.6, head('Bard', 30.9))), 'At 10th level, you can choose another two', 'Bard Expertise');
must(section(head('Expertise', 16.6, head('Rogue', 30.9))), 'At 6th level, you can choose two more', 'Rogue Expertise');
const pactK = head('Pact Boon', 16.6);
const PACT = [['Pact of the Chain', 'You learn Find Familiar; your familiar can be an imp, pseudodragon, quasit or sprite and attack for you.', 'Impari Trova famiglio; il famiglio può essere un imp, uno pseudodrago, un quasit o uno spiritello e attaccare per te.'],
  ['Pact of the Blade', 'Your action: conjure a pact weapon you are proficient with.', 'Con un’azione evochi un’arma del patto in cui sei competente.'],
  ['Pact of the Tome', 'A Book of Shadows with three cantrips from any class’s list.', 'Un Libro delle Ombre con tre trucchetti dalle liste di qualsiasi classe.']];
for (const [p] of PACT) head(p, 14.3, pactK);
const bardHighest = (lv) => levelRows.Bard[lv - 1].slots.length;
const CHOICES = {
  Bard: { 3: [ch('expertise3', 'expertise', 2, L('Expertise', 'Maestria'), L('Two skills you are proficient in: your proficiency bonus counts double for them.', 'Due abilità in cui sei competente: per loro il bonus di competenza conta doppio.'), { feature: 'Expertise' }),
      ch('loreSkills', 'skills', 3, L('Bonus Proficiencies (College of Lore): three skills', 'Competenze bonus (Collegio della Sapienza): tre abilità'), null, { subclass: 'College of Lore', feature: 'Bonus Proficiencies' })],
    6: [ch('loreSecrets', 'spells', 2, L('Additional Magical Secrets: two spells from any class', 'Segreti magici aggiuntivi: due incantesimi di qualsiasi classe'), L('They count as bard spells for you.', 'Per te contano come incantesimi da bardo.'), { subclass: 'College of Lore', feature: 'Additional Magical Secrets', list: 'any', maxSpellLevel: bardHighest(6) })],
    10: [ch('expertise10', 'expertise', 2, L('Expertise', 'Maestria'), L('Two more skills you are proficient in.', 'Altre due abilità in cui sei competente.'), { feature: 'Expertise' }),
      ch('secrets10', 'spells', 2, L('Magical Secrets: two spells from any class', 'Segreti magici: due incantesimi di qualsiasi classe'), L('They count as bard spells for you (and towards your spells known).', 'Per te contano come incantesimi da bardo (e tra quelli conosciuti).'), { feature: 'Magical Secrets', list: 'any', maxSpellLevel: bardHighest(10) })],
    14: [ch('secrets14', 'spells', 2, L('Magical Secrets: two spells from any class', 'Segreti magici: due incantesimi di qualsiasi classe'), null, { feature: 'Magical Secrets', list: 'any', maxSpellLevel: bardHighest(14) })],
    18: [ch('secrets18', 'spells', 2, L('Magical Secrets: two spells from any class', 'Segreti magici: due incantesimi di qualsiasi classe'), null, { feature: 'Magical Secrets', list: 'any', maxSpellLevel: bardHighest(18) })] },
  Druid: { 2: [ch('land', 'choose', 1, L('Circle of the Land: your land', 'Circolo della Terra: la tua terra'), L('The land where you were initiated: its circle spells are always prepared.', 'La terra dove sei stato iniziato: i suoi incantesimi del circolo sono sempre preparati.'), { subclass: 'Circle of the Land', feature: 'Circle Spells', options: lands }),
    ch('landCantrip', 'spells', 1, L('Bonus Cantrip: one more druid cantrip', 'Trucchetto bonus: un trucchetto da druido in più'), null, { subclass: 'Circle of the Land', feature: 'Bonus Cantrip', list: 'Druid', spellLevel: 0 })] },
  Fighter: { 10: [ch('additionalStyle', 'fightingStyle', 1, L('Additional Fighting Style', 'Stile di combattimento aggiuntivo'), L('A second fighting style, one you don’t have.', 'Un secondo stile di combattimento, che non hai già.'), { subclass: 'Champion', feature: 'Additional Fighting Style' })] },
  Paladin: { 2: [ch('fightingStyle', 'fightingStyle', 1, L('Fighting Style', 'Stile di combattimento'), null, { feature: 'Fighting Style', options: ['Defense', 'Dueling', 'Great Weapon Fighting', 'Protection'].map((s) => { head(s, 14.3, head('Paladin', 30.9)); return s; }) })] },
  Ranger: { 2: [ch('fightingStyle', 'fightingStyle', 1, L('Fighting Style', 'Stile di combattimento'), null, { feature: 'Fighting Style', options: ['Archery', 'Defense', 'Dueling', 'Two-Weapon Fighting'].map((s) => { head(s, 14.3, head('Ranger', 30.9)); return s; }) })],
    6: [ch('favored6', 'choose', 1, L('Favored Enemy: one more', 'Nemico prescelto: un altro'), L('And a language it speaks.', 'E una lingua che parla.'), { feature: 'Favored Enemy', options: favoredOptions }),
      ch('terrain6', 'choose', 1, L('Natural Explorer: one more favoured terrain', 'Esploratore nato: un altro terreno prescelto'), null, { feature: 'Natural Explorer', options: terrainOptions })],
    10: [ch('terrain10', 'choose', 1, L('Natural Explorer: one more favoured terrain', 'Esploratore nato: un altro terreno prescelto'), null, { feature: 'Natural Explorer', options: terrainOptions })],
    14: [ch('favored14', 'choose', 1, L('Favored Enemy: one more', 'Nemico prescelto: un altro'), L('And a language it speaks.', 'E una lingua che parla.'), { feature: 'Favored Enemy', options: favoredOptions })] },
  Rogue: { 6: [ch('expertise6', 'expertise', 2, L('Expertise', 'Maestria'), L('Two more skills (or thieves’ tools): your proficiency bonus counts double.', 'Altre due abilità (o gli arnesi da scasso): il bonus di competenza conta doppio.'), { feature: 'Expertise' })] },
  Sorcerer: { 3: [ch('metamagic3', 'metamagic', 2, L('Metamagic: two options', 'Metamagia: due opzioni'), L('Ways to bend your spells with sorcery points.', 'Modi di piegare gli incantesimi con i punti stregoneria.'), { feature: 'Metamagic' })],
    10: [ch('metamagic10', 'metamagic', 1, L('Metamagic: one more option', 'Metamagia: un’altra opzione'), null, { feature: 'Metamagic' })],
    17: [ch('metamagic17', 'metamagic', 1, L('Metamagic: one more option', 'Metamagia: un’altra opzione'), null, { feature: 'Metamagic' })] },
  Warlock: { 3: [ch('pactBoon', 'choose', 1, L('Pact Boon', 'Dono del patto'), L('Your patron’s gift: a familiar, a weapon or a book.', 'Il dono del tuo patrono: un famiglio, un’arma o un libro.'), { feature: 'Pact Boon', options: PACT.map(([k, en, it]) => ({ key: k, label: L(k), text: L(en, it), items: [feat(k, 'class', L(en, it), 'Pact Boon')] })) })],
    ...Object.fromEntries([[11, 6], [13, 7], [15, 8], [17, 9]].map(([lv, sl]) => [lv, [ch(`arcanum${sl}`, 'spells', 1, L(`Mystic Arcanum: one ${ORDINAL(sl)}-level warlock spell`, `Arcano mistico: un incantesimo da warlock di ${sl}° livello`), L('Cast it once per long rest without a slot.', 'Lo lanci una volta per riposo lungo senza slot.'), { feature: `Mystic Arcanum (${ORDINAL(sl)} level)`, list: 'Warlock', spellLevel: sl })]])) },
};
for (const [lv, [id, en, it, opts]] of Object.entries(HUNTER)) {
  (CHOICES.Ranger[lv] ??= []).push(ch(id, 'choose', 1, L(en, it), L('One of the following, your choice.', 'Una delle seguenti, a scelta.'), { subclass: 'Hunter', feature: en, options: opts.map(([k, e, i]) => opt(k, e, i, hunterText)) }));
}

const levelsClasses = CLASSES.map((name) => {
  const sc = SPELLCASTING[name];
  const rows = levelRows[name];
  const subLevel = rows.findIndex((r) => r.features.includes(`${name} Subclass`)) + 1;
  const mc = mcRows[name];
  const armor = [/light armor/i.test(mc) && 'light', /medium armor/i.test(mc) && 'medium', /shields/i.test(mc) && 'shield'].filter(Boolean);
  const weapons = [/simple weapons/i.test(mc) && 'Simple weapons', /martial weapons/i.test(mc) && 'martial weapons', /shortswords/i.test(mc) && 'shortswords'].filter(Boolean).join(', ');
  const sub = SUBCLASS[name];
  return {
    name, hd: Number(/Hit Dice: 1d(\d+)/.exec(chapter(head(name, 30.9), 30))[1]), progression: sc ? sc[0] : 'none', ability: sc ? sc[1] : '',
    primary: prereqRows[name].primary, primaryAny: prereqRows[name].any,
    multiclass: {
      text: L(mc, MC_IT[name]), armor, ...(weapons ? { weapons: L(cap1(weapons), TR_IT(cap1(weapons)).replace('shortswords', 'spade corte')) } : {}),
      ...(/one skill of your choice/.test(mc) ? { skills: { count: 1, options: ALL_SKILLS } } : /one skill from the class/.test(mc) ? { skills: { count: 1, options: classes_skillOptions(name) } } : {}),
      ...(/musical instrument/.test(mc) ? { tools: { count: 1, options: INSTRUMENTS } } : /thieves’ tools/.test(mc) ? { tools: { count: 1, options: ["Thieves' Tools"] } } : {}),
    },
    subclassLevel: subLevel,
    subclass: { name: sub, features: subFeatures[name], ...(subSpells[sub] ? { spells: subSpells[sub] } : {}), ...(name === 'Warlock' ? { text: L('The Fiend’s expanded spells (Burning Hands, Command; Blindness/Deafness, Scorching Ray; Fireball, Stinking Cloud; Fire Shield, Wall of Fire; Flame Strike, Hallow) are warlock spells for you.', 'Gli incantesimi ampliati dell’Immondo (Mani brucianti, Comando; Cecità/Sordità, Raggio rovente; Palla di fuoco, Nube maleodorante; Scudo di fuoco, Muro di fuoco; Colpo infuocato, Santificare) sono da warlock per te.') } : {}),
      items: [subItem(name)] },
    spells: SPELL_MODE[name] || 'none',
    ...(SPELL_MODE[name] === 'formula' ? { formula: { half: name === 'Paladin', min: 1 } } : {}),
    spellbook: name === 'Wizard',
    cols: OWN_COLS[name] || [],
    rows,
    choices: CHOICES[name] || {},
  };
});
function classes_skillOptions(name) {
  const text = chapter(head(name, 30.9), 30);
  const m = /Skills: Choose (\w+)(?: skills)? from (.*)$/.exec(text);
  const out = [];
  let rest = m[2];
  for (;;) { rest = rest.replace(/^(,\s*)?(and\s+)?/, ''); const hit = Object.keys(SKILL_KEY).find((sk) => rest.toLowerCase().startsWith(sk)); if (!hit) break; out.push(SKILL_KEY[hit]); rest = rest.slice(hit.length); }
  return out;
}

const classes = CLASSES.map((name) => {
  const d = CLASS_DATA[name];
  const k = head(name, 30.9);
  const text = chapter(k, 30);
  const hd = Number((/Hit Dice: 1d(\d+) per/.exec(text) || fail(`${name} hit dice`))[1]);
  const pm = /Armor: (.*?) Weapons: (.*?) Tools: (.*?) Saving Throws: (\w+), (\w+) Skills: (.*)$/.exec(text) || fail(`${name} proficiencies`);
  const [, armor, weapons, tools, s1, s2, skillsRaw] = pm;
  const saves = [ABIL_KEY[s1.toLowerCase()], ABIL_KEY[s2.toLowerCase()]];
  const any = /^Choose any (\w+)/.exec(skillsRaw);
  const NUM = { two: 2, three: 3, four: 4 };
  let skillCount;
  let skillOptions;
  if (any) { skillCount = NUM[any[1]]; skillOptions = ALL_SKILLS; } else {
    const m = /^Choose (\w+)(?: skills)? from (.*)$/.exec(skillsRaw) || fail(`${name} skills`);
    skillCount = NUM[m[1]];
    skillOptions = [];
    let rest = m[2];
    for (;;) {
      rest = rest.replace(/^(,\s*)?(and\s+)?/, '');
      const hit = Object.keys(SKILL_KEY).find((sk) => rest.toLowerCase().startsWith(sk));
      if (!hit) break;
      skillOptions.push(SKILL_KEY[hit]);
      rest = rest.slice(hit.length);
    }
    if (skillOptions.length < skillCount + 1) fail(`${name} skills: ${skillOptions}`);
  }
  const t = tables[name];
  const row1 = t.rows[0][t.cols.indexOf('Features')].split(/,\s*/).map((f) => apos(f.replace(/\s*\(.*\)$/, '')));
  for (const [f] of d.features) if (!row1.includes(apos(f))) fail(`${name}: ${f} is not a 1st-level feature (${row1})`);
  const featureItems = d.features.map(([f, en, it]) => feat(apos(f), 'class', L(en, it), `${name} 1`));
  const sc = SPELLCASTING[name];
  const r1 = levelRows[name][0];
  const cantrips = r1.cantrips || 0;
  const known = r1.known || 0;
  const formula = SPELL_MODE[name] === 'formula' && !d.spellbook;
  const abilityWords = sc ? ABIL[sc[1]] : null;
  const spellText = !sc ? L('No spells', 'Nessun incantesimo')
    : name === 'Paladin' || name === 'Ranger' ? L(`From level 2 (${abilityWords.en})`, `Dal 2° livello (${abilityWords.it})`)
    : d.spellbook ? L(`${cantrips} cantrips, 6 1st-level spells in your spellbook (prepare Intelligence modifier + 1); 2 slots`, `${cantrips} trucchetti, 6 incantesimi di 1° livello nel libro (ne prepari modificatore di Intelligenza + 1); 2 slot`)
    : formula ? L(`${cantrips} cantrips; prepare ${abilityWords.en} modifier + 1 1st-level spells; 2 slots`, `${cantrips} trucchetti; prepari modificatore di ${abilityWords.it} + 1 incantesimi di 1° livello; 2 slot`)
    : L(`${cantrips} cantrips, ${known} 1st-level spells known; ${name === 'Warlock' ? '1 slot (back on a short rest)' : '2 slots'} · ${abilityWords.en}`, `${cantrips} trucchetti, ${known} incantesimi di 1° livello conosciuti; ${name === 'Warlock' ? '1 slot (torna con un riposo breve)' : '2 slot'} · ${abilityWords.it}`);
  const standard = Object.fromEntries(ABIL_ORDER.map((a, i) => [a, STANDARD_BY_CLASS[name][i]]));
  const option = d.option ? { id: 'classOption', label: d.option.label, help: d.option.help, count: 1, options: d.option.options } : { count: 0 };
  const subLevel = levelsClasses.find((c) => c.name === name).subclassLevel;
  const primary = prereqRows[name].primary;
  return {
    type: 'class', name,
    system: {
      levels: 1, hd: { denomination: `d${hd}`, spent: 0 }, hitDice: `d${hd}`, saves, primaryAbility: { value: primary },
      spellcasting: sc ? { progression: sc[0], ability: sc[1] } : { progression: 'none', ability: '' },
      description: { value: d.plays }, source: { rules: '2014' },
      aotm: {
        gloss: L('', d.gloss), plays: d.plays,
        hdText: L(`d${hd} (${hd} + Constitution at level 1)`, `d${hd} (${hd} + Costituzione al 1° livello)`),
        primaryText: joinL(primary, ABIL, prereqRows[name].any ? { en: ' or ', it: ' o ' } : { en: ' and ', it: ' e ' }), savesText: joinL(saves, ABIL, { en: ' and ', it: ' e ' }),
        skills: { count: skillCount, options: skillOptions },
        skillsText: any ? L(`any ${skillCount}`, `${skillCount} a scelta`) : L(`${skillCount} of ${skillOptions.map((x) => SKILL[x][0]).join(', ')}`, `${skillCount} tra ${skillOptions.map((x) => SKILL[x][1]).join(', ')}`),
        armorText: L(armor, TR_IT(armor)), weaponsText: L(weapons, TR_IT(weapons)),
        featuresText: L(d.features.map(([f]) => apos(f)).join(', ')),
        subclass: { level: subLevel, name: SUBCLASS[name] },
        subclassText: subLevel === 1 ? L(`At level 1 (in the SRD: ${SUBCLASS[name]}): you choose it in the Choices step.`, `Al 1° livello (nell’SRD: ${SUBCLASS[name]}): la scegli nel passo Scelte.`) : L(`At level ${subLevel}: a subclass (in the SRD: ${SUBCLASS[name]}).`, `Al ${subLevel}° livello: una sottoclasse (nell’SRD: ${SUBCLASS[name]}).`),
        spellText, cantrips, spellsL1: d.spellbook ? 6 : known, spellbook: !!d.spellbook, spellsFormula: formula,
        spellLists: name === 'Warlock' ? ['Warlock', 'The Fiend'] : sc ? [name] : [], alwaysPrepared: [],
        standardArray: standard, ac: d.ac || '',
        languages: d.languages || [], extraLanguages: d.extraLanguages || 0, fixedTools: d.fixedTools || [],
        tools: d.tools ? { count: d.tools.count, label: d.tools.label, options: toolOpts(d.tools.options) } : { count: 0, options: [] },
        toolsWords: L(tools, tools === 'None' ? 'Nessuno' : tools),
        expertise: d.expertise || 0, mastery: { count: 0, options: [] },
        option, equipment: d.equipment, grants: featureItems,
        training: { armor: L(armor, TR_IT(armor)), weapons: L(weapons, TR_IT(weapons)) },
      },
    },
  };
});


// ------------------------------------------------------------------------------- advancement, languages, write

const xp = [];
const pb = [];
{
  const k = head('Character Advancement', 14.7);
  for (const s of stream.slice(k + 2, k + 30)) {
    const m = /^([\d,]+) (\d+) \+(\d)$/.exec(s.text);
    if (!m) continue;
    if (Number(m[2]) !== xp.length + 1) fail(`Character Advancement row ${s.text}`);
    xp.push(Number(m[1].replace(/,/g, ''))); pb.push(Number(m[3]));
    if (xp.length === 20) break;
  }
  if (xp.length !== 20) fail('Character Advancement');
}
const multiclassSlots = [];
{
  const k = head('Spell Slots per Spell Level', 14.7, head('Multiclass Spellcaster:', 14.7));
  for (const s of stream.slice(k + 1, k + 30)) {
    const m = ORD.exec(s.text.split(' ')[0]);
    if (!m) continue;
    const cells = s.text.split(' ').slice(1).map(num);
    while (cells.length && !cells[cells.length - 1]) cells.pop();
    multiclassSlots.push(cells);
    if (multiclassSlots.length === 20) break;
  }
  if (multiclassSlots.length !== 20) fail(`Multiclass Spellcaster: ${multiclassSlots.length} rows`);
}
const langRows = (title) => { const k = head(title, 14.7); return stream.slice(k + 2, k + 12).filter((s) => s.h < 11).map((s) => s.text.split(' ')[0] === 'Deep' ? 'Deep Speech' : s.text.split(' ')[0]); };
const standardLanguages = langRows('Standard Languages').filter((l) => l !== 'Common' && l !== 'Language');
const exoticLanguages = langRows('Exotic Languages').filter((l) => l !== 'Language');
if (standardLanguages.length !== 7 || exoticLanguages.length !== 8) fail(`languages ${standardLanguages} / ${exoticLanguages}`);

const levels = {
  edition: '2014', source: 'SRD 5.1', xp, pb, multiclassSlots, classes: levelsClasses, feats, fightingStyles, metamagic, invocations, weapons: [],
  languages: [...standardLanguages, ...exoticLanguages],
};
const lowSpells = spells.filter((s) => s.system.level <= 1);
const highSpells = spells.filter((s) => s.system.level >= 2);
const files = {
  'classes.json': classes, 'backgrounds.json': backgrounds, 'species.json': species, 'spells.json': lowSpells, 'spells-high.json': highSpells,
  'lists.json': { standardLanguages, exoticLanguages, instruments: INSTRUMENTS, artisanTools: ARTISAN, otherTools: OTHER_TOOLS }, 'levels.json': levels,
};
let stale = 0;
if (!check && !existsSync(out)) mkdirSync(out, { recursive: true });
for (const [f, data] of Object.entries(files)) {
  const text = JSON.stringify(data) + '\n';
  const path = join(out, f);
  if (check) {
    if (!existsSync(path) || readFileSync(path, 'utf8') !== text) { console.error(`${f} is out of date: run node scripts/gen-dnd5e-srd51.mjs`); stale++; }
  } else writeFileSync(path, text);
}
if (stale) process.exit(1);
console.log(`${check ? 'checked' : 'wrote'} ${classes.length} classes, ${backgrounds.length} backgrounds, ${species.length} races, ${lowSpells.length} + ${highSpells.length} spells, ${invocations.length} invocations (SRD 5.1)`);
