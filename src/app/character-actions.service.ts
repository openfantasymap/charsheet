import { Injectable } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { AotmService } from './aotm.service';
import { ConfirmData, ConfirmDialog } from './ui/confirm.dialog';
import { t } from './i18n/i18n';

/** What a dossier's ⋮ menu does: rename, duplicate, export as JSON, delete (with a confirm). */
@Injectable({ providedIn: 'root' })
export class CharacterActionsService {
  constructor(private aotm: AotmService, private dialog: MatDialog, private sb: MatSnackBar) {}

  private ask<T>(data: ConfirmData): Promise<T | undefined> {
    return firstValueFrom(this.dialog.open(ConfirmDialog, { data, autoFocus: 'first-tabbable' }).afterClosed());
  }

  private full(id: string): Promise<any> {
    return firstValueFrom(this.aotm.getCharacters(id));
  }

  private fail(e: any) {
    const msg = e?.status === 409 ? t('dossier.seatedCantDelete') : e?.status === 403 ? t('error.forbidden') : t('error.generic');
    this.sb.open(msg, t('action.ok'), { duration: 6000 });
  }

  /** Resolves to true when the list should reload. */
  async rename(c: { id: string; name: string }): Promise<boolean> {
    const name = await this.ask<string>({ title: t('dossier.renameTitle'), confirm: t('action.rename'), input: { label: t('dossier.nameLabel'), value: c.name, maxlength: 300 } });
    if (!name || name === c.name) return false;
    try {
      const data = await this.full(c.id);
      data.name = name;
      if (data.prototypeToken) data.prototypeToken.name = name;
      await firstValueFrom(this.aotm.saveCharacter(c.id, data));
      this.sb.open(t('dossier.renamed', { name }), t('action.ok'), { duration: 3000 });
      return true;
    } catch (e) {
      this.fail(e);
      return false;
    }
  }

  async duplicate(c: { id: string; name: string }): Promise<boolean> {
    try {
      const data = await this.full(c.id);
      delete data.aotm;
      delete data._tabula;
      data.name = t('dossier.copyName', { name: c.name });
      await firstValueFrom(this.aotm.createCharacter(data));
      this.sb.open(t('dossier.duplicated', { name: data.name }), t('action.ok'), { duration: 3000 });
      return true;
    } catch (e) {
      this.fail(e);
      return false;
    }
  }

  async export(c: { id: string; name: string }): Promise<void> {
    try {
      const data = await this.full(c.id);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${String(c.name || 'character').replace(/[^\p{L}\p{N} _.-]+/gu, '').trim() || 'character'}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) {
      this.fail(e);
    }
  }

  async delete(c: { id: string; name: string }): Promise<boolean> {
    const ok = await this.ask<boolean>({ title: t('dossier.deleteTitle', { name: c.name }), text: t('dossier.deleteText'), confirm: t('action.delete'), danger: true });
    if (!ok) return false;
    try {
      await firstValueFrom(this.aotm.deleteCharacter(c.id));
      this.sb.open(t('dossier.deleted', { name: c.name }), t('action.ok'), { duration: 3000 });
      return true;
    } catch (e) {
      this.fail(e);
      return false;
    }
  }
}
