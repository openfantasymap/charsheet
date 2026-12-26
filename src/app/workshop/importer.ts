/**
 * What "Import" accepts, read in the browser and sent to gm-central as `POST /adventures
 * {from: import, import}` (AdventureImport):
 *   - an ofm-adventure/1 JSON file           → {format: "ofm-adventure/1", document}
 *   - gm-central's graph JSON ({nodes, edges}) → {format: "gm-central", graph}
 *   - an OpenIzakaya module, as a folder or a zip → {format: "openizakaya", module: {path: content}}
 *     (only module.json, data/**.json and CREDITS.md, LICENSE, README.md: what gm-central reads).
 */
import { unzip, utf8 } from './zip';

export type ImportSpec =
  | { format: 'ofm-adventure/1'; document: any }
  | { format: 'gm-central'; graph: any }
  | { format: 'openizakaya'; module: Record<string, any> };

export class ImportProblem extends Error {
  constructor(readonly key: string, readonly params: Record<string, any> = {}) { super(key); }
}

const MODULE_TEXT = ['CREDITS.md', 'LICENSE', 'README.md'];
const MAX_FILES = 400;

/** A parsed JSON file as an import, or a problem (with an i18n key). */
export function fromJson(obj: any): ImportSpec {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new ImportProblem('imp.notAdventure');
  if (obj.format === 'ofm-adventure/1') return { format: 'ofm-adventure/1', document: obj };
  if (typeof obj.format === 'string' && obj.format.startsWith('openizakaya')) throw new ImportProblem('imp.moduleAlone');
  if (Array.isArray(obj.nodes) && Array.isArray(obj.edges)) return { format: 'gm-central', graph: obj };
  if (obj.id && (obj.title || obj.name) && !obj.nodes) throw new ImportProblem('imp.moduleAlone');
  throw new ImportProblem('imp.notAdventure');
}

/** An OpenIzakaya module from files keyed by their path (a folder's webkitRelativePath, or a zip's names). */
export function moduleFromFiles(files: Record<string, string>): ImportSpec {
  const paths = Object.keys(files).map((p) => p.replace(/\\/g, '/'));
  const mod = paths.filter((p) => p === 'module.json' || p.endsWith('/module.json')).sort((a, b) => a.length - b.length)[0];
  if (!mod) throw new ImportProblem('imp.noModuleJson');
  const prefix = mod.slice(0, mod.length - 'module.json'.length);
  const module: Record<string, any> = {};
  let n = 0;
  for (const [raw, content] of Object.entries(files)) {
    const p = raw.replace(/\\/g, '/');
    if (!p.startsWith(prefix)) continue;
    const rel = p.slice(prefix.length);
    if (rel.split('/').some((s) => s === '..' || s === '' || s.startsWith('.'))) continue;
    const json = rel === 'module.json' || (rel.startsWith('data/') && rel.endsWith('.json'));
    if (!json && !MODULE_TEXT.includes(rel)) continue;
    if (++n > MAX_FILES) throw new ImportProblem('imp.tooMany', { n: MAX_FILES });
    if (json) {
      try { module[rel] = JSON.parse(content); } catch { throw new ImportProblem('imp.badJson', { name: rel }); }
    } else module[rel] = content;
  }
  if (!module['CREDITS.md']) throw new ImportProblem('imp.noCredits');
  return { format: 'openizakaya', module };
}

/** A title for the new adventure out of the import, when it has one. */
export function titleOf(spec: ImportSpec, lang = 'en'): string {
  const pick = (v: any) => (v && typeof v === 'object' ? v[lang] || v.en || Object.values(v)[0] : v) || '';
  if (spec.format === 'ofm-adventure/1') return String(pick(spec.document?.adventure?.title));
  if (spec.format === 'openizakaya') return String(pick(spec.module['module.json']?.title) || pick(spec.module['module.json']?.name));
  return '';
}

/** Reads what the GM picked: one JSON file, one zip, or a folder's files. */
export async function readImport(picked: File[]): Promise<ImportSpec> {
  if (!picked.length) throw new ImportProblem('imp.nothing');
  const rel = (f: File) => (f as any).webkitRelativePath || f.name;
  if (picked.length === 1 && !(picked[0] as any).webkitRelativePath) {
    const f = picked[0];
    if (/\.zip$/i.test(f.name) || f.type === 'application/zip') {
      let entries: Record<string, Uint8Array>;
      try { entries = await unzip(await f.arrayBuffer()); } catch (e: any) { throw new ImportProblem('imp.badZip', { why: e?.message || '' }); }
      const texts: Record<string, string> = {};
      for (const [p, b] of Object.entries(entries)) if (/\.(json|md)$|LICENSE$/.test(p)) texts[p] = utf8(b);
      return moduleFromFiles(texts);
    }
    let obj: any;
    try { obj = JSON.parse(await f.text()); } catch { throw new ImportProblem('imp.badJson', { name: f.name }); }
    return fromJson(obj);
  }
  const texts: Record<string, string> = {};
  for (const f of picked) if (/\.(json|md)$|LICENSE$/.test(rel(f))) texts[rel(f)] = await f.text();
  return moduleFromFiles(texts);
}
