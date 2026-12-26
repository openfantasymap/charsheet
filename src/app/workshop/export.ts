/**
 * Exports, through gm-central's `GET /adventures/{id}/render/{kind}` (the library's renderers):
 * a Foundry VTT Adventure document, an Obsidian vault (zipped here) and the ofm-adventure/1 JSON.
 */
import { GmCentral } from './gm-central';
import { zipFiles } from './zip';

export type ExportKind = 'foundry' | 'vault' | 'json';

export interface ExportFile { name: string; type: string; data: BlobPart; count?: number }

const slug = (s: string) => String(s || 'adventure').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'adventure';

export async function exportFile(gmc: Pick<GmCentral, 'render'>, id: string, kind: ExportKind, lang?: string): Promise<ExportFile> {
  const base = slug(id) + (lang ? `.${lang}` : '');
  if (kind === 'foundry') {
    const doc = await gmc.render(id, 'foundry', { lang, audience: 'gm' });
    return { name: `${base}.foundry-adventure.json`, type: 'application/json', data: JSON.stringify(doc, null, 1) };
  }
  if (kind === 'vault') {
    const files = await gmc.render(id, 'vault', { lang, audience: 'gm' });
    const md: Record<string, string> = {};
    for (const [p, text] of Object.entries(files || {})) if (typeof text === 'string') md[`${slug(id)}/${p}`] = text;
    return { name: `${base}.obsidian-vault.zip`, type: 'application/zip', data: zipFiles(md) as BlobPart, count: Object.keys(md).length };
  }
  const doc = await gmc.render(id, 'json', { audience: 'gm' });
  return { name: `${slug(id)}.ofm-adventure.json`, type: 'application/json', data: JSON.stringify(doc, null, 1) + '\n' };
}

/** Hands a file to the browser to save. */
export function save(f: ExportFile): void {
  const blob = new Blob([f.data], { type: f.type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = f.name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
