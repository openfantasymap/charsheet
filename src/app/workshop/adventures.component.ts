import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { LocalDatePipe, TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { has } from '../i18n/i18n';
import { ConfirmDialog } from '../ui/confirm.dialog';
import { AotmService } from '../aotm.service';
import { AdventureItem, AdventurePreset } from './gm-central';
import { GmCentralService } from './gm-central.service';
import { AttachDialog } from './attach.dialog';
import { ImportProblem, readImport, titleOf } from './importer';
import { problem } from './strings';

const LANGS = ['en', 'it'];

/**
 * The GM's adventures (gm-central's `GET /adventures`): their own, the ones they bought, the open
 * ones; and "New adventure": blank, from a template, a copy of a catalogue adventure, or an import
 * (ofm-adventure/1, gm-central's graph JSON, an OpenIzakaya module). Each entry: open in the
 * workshop, rename, language, delete, attach to a party.
 */
@Component({
  selector: 'app-adventures',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, MatMenuModule, MatDialogModule, MatSnackBarModule, TranslatePipe, LocalDatePipe],
  templateUrl: './adventures.component.html',
})
export class AdventuresComponent implements OnInit {
  readonly langs = LANGS;
  list: AdventureItem[] | null = null;
  presets: AdventurePreset[] = [];
  error = '';
  busy = '';
  formError = '';
  showNew = false;
  /** The party to attach a new adventure to ('' = none); from ?party= (the live table's link). */
  partyId = '';
  parties: { id: string; name: string }[] = [];
  blankTitle = '';
  blankLang: string;
  importError = '';

  constructor(
    private gmc: GmCentralService,
    private aotm: AotmService,
    private i18n: I18nService,
    private router: Router,
    private dialog: MatDialog,
    private snack: MatSnackBar,
    route: ActivatedRoute,
  ) {
    this.partyId = route.snapshot.queryParamMap.get('party') || '';
    this.showNew = route.snapshot.queryParamMap.has('new');
    this.blankLang = i18n.lang() === 'it' ? 'it' : 'en';
  }

  get enabled() { return this.gmc.enabled; }
  get templates() {
    const order = ['template-mystery', 'template-heist', 'template-tavern-evening', 'template-dungeon-delve'];
    const rank = (id: string) => (order.indexOf(id) + 1) || 99;
    return this.presets.filter((p) => p.kind === 'template').sort((a, b) => rank(a.id) - rank(b.id));
  }
  get catalogue() { return this.presets.filter((p) => p.kind === 'adventure'); }
  group(access: string) { return (this.list || []).filter((a) => a.access === access); }

  ngOnInit() {
    if (!this.enabled) return;
    this.load();
    firstValueFrom(this.aotm.getParties()).then((ps: any[]) => {
      this.parties = ps.filter((p) => p.role === 'master').map((p) => ({ id: String(p.id), name: p.name }));
      if (this.partyId && !this.parties.some((p) => p.id === this.partyId)) this.partyId = '';
    }).catch(() => { /* attaching is optional */ });
  }

  async load() {
    this.error = '';
    this.list = null;
    try {
      const [list, presets] = await Promise.all([this.gmc.adventures(), this.gmc.presets().catch(() => [] as AdventurePreset[])]);
      this.list = list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      this.presets = presets;
      if (!this.list.some((a) => a.access === 'own')) this.showNew = true;
    } catch (e) {
      this.error = problem(e);
    }
  }

  partyName(id: string) { return this.parties.find((p) => p.id === id)?.name || ''; }

  /** A template's name and line in the language in use (gm-central gives one language). */
  tplTitle(p: AdventurePreset) { const k = `tpl.${p.id}.title`; return has(k) ? this.i18n.t(k) : p.title; }
  tplText(p: AdventurePreset) { const k = `tpl.${p.id}.text`; return has(k) ? this.i18n.t(k) : p.description || ''; }
  tplIcon(p: AdventurePreset) { return ({ 'template-mystery': 'search', 'template-heist': 'diamond', 'template-tavern-evening': 'local_bar', 'template-dungeon-delve': 'castle' } as any)[p.id] || 'auto_stories'; }
  langName(l: string) { return has(`lang.${l}`) ? this.i18n.t(`lang.${l}`) : l.toUpperCase(); }
  langNames(ls: string[]) { return (ls || []).map((l) => this.langName(l)).join(' · '); }
  /** A catalogue adventure that came from a purchase is attached as it is, never copied. */
  bought(p: AdventurePreset) { return p.tier === 'entitled' || p.licence === 'commercial'; }
  originText(a: AdventureItem): string {
    const o = a.origin || {};
    if (o.template) return this.i18n.t('adv.fromTemplate', { name: this.tplTitle({ id: `template-${o.template}`, title: o.template } as any) });
    if (o.import) return this.i18n.t('adv.imported', { what: o.import });
    if (o.copiedFrom) return this.i18n.t('adv.copiedFrom', { name: o.copiedFrom });
    if (o.blank) return this.i18n.t('adv.blank');
    return '';
  }

  private async make(body: any, label: string) {
    this.busy = label;
    this.formError = '';
    try {
      const out = await this.gmc.create({ ...body, ...(this.partyId ? { partyId: this.partyId } : {}) });
      const id = out.adventure.id;
      if (out.attached) this.snack.open(this.i18n.t('adv.madeAttached', { party: this.partyName(this.partyId) }), undefined, { duration: 4000 });
      this.router.navigate(['/adventures', id], { queryParams: this.partyId ? { party: this.partyId } : {} });
    } catch (e) {
      this.formError = problem(e);
    } finally {
      this.busy = '';
    }
  }

  createBlank() {
    this.make({ from: 'blank', title: this.blankTitle.trim() || this.i18n.t('adv.untitled'), lang: this.blankLang }, 'blank');
  }

  async fromPreset(p: AdventurePreset) {
    const lang = (p.languages || []).includes(this.i18n.lang()) ? this.i18n.lang() : undefined;
    let title: string | undefined;
    if (p.kind === 'template') {
      title = await firstValueFrom(this.dialog.open(ConfirmDialog, {
        data: { title: this.i18n.t('tplName.title'), text: this.i18n.t('tplName.text', { name: this.tplTitle(p) }), confirm: this.i18n.t('tplName.confirm'),
          input: { label: this.i18n.t('adv.nameLabel'), value: this.i18n.t('adv.newFromTemplate', { name: this.tplTitle(p) }), maxlength: 200 } },
      }).afterClosed());
      if (!title) return;
    }
    this.make({ from: 'preset', presetId: p.id, lang, ...(title ? { title } : {}) }, p.id);
  }

  async importFiles(input: HTMLInputElement) {
    const files = Array.from(input.files || []);
    input.value = '';
    if (!files.length) return;
    this.importError = '';
    try {
      const spec = await readImport(files);
      const title = titleOf(spec, this.i18n.lang()) || undefined;
      await this.make({ from: 'import', import: spec, title, lang: this.blankLang }, 'import');
    } catch (e) {
      this.importError = e instanceof ImportProblem ? this.i18n.t(e.key, e.params) : problem(e);
    }
  }

  // ------------------------------------------------------------ an entry's actions
  async rename(a: AdventureItem) {
    const value = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('adv.renameTitle'), confirm: this.i18n.t('adv.rename'), input: { label: this.i18n.t('adv.nameLabel'), value: a.title, maxlength: 200 } },
    }).afterClosed());
    if (!value || value === a.title) return;
    await this.change(a, { title: value });
  }

  async setLang(a: AdventureItem, lang: string) {
    if (a.languages?.[0] === lang) return;
    await this.change(a, { lang });
  }

  private async change(a: AdventureItem, body: any) {
    this.busy = a.id;
    try {
      const rec = await this.gmc.patch(a.id, body);
      Object.assign(a, { title: rec.title ?? a.title, languages: rec.languages ?? a.languages });
      this.snack.open(this.i18n.t('adv.changed'), undefined, { duration: 2500 });
    } catch (e) {
      this.snack.open(problem(e), this.i18n.t('action.dismiss'), { duration: 8000 });
    } finally {
      this.busy = '';
    }
  }

  async remove(a: AdventureItem) {
    const ok = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('adv.deleteTitle', { name: a.title }), text: this.i18n.t('adv.deleteText'), confirm: this.i18n.t('adv.delete'), danger: true },
    }).afterClosed());
    if (!ok) return;
    this.busy = a.id;
    try {
      await this.gmc.remove(a.id);
      this.list = (this.list || []).filter((x) => x !== a);
    } catch (e) {
      this.snack.open(problem(e), this.i18n.t('action.dismiss'), { duration: 8000 });
    } finally {
      this.busy = '';
    }
  }

  async attach(a: { id: string; title: string }) {
    const r = await firstValueFrom(this.dialog.open(AttachDialog, { data: { adventureId: a.id, title: a.title, party: this.partyId }, maxWidth: '95vw', width: '520px' }).afterClosed());
    if (r?.partyId) {
      const ref = this.snack.open(this.i18n.t('attach.done', { party: r.name }), this.i18n.t('attach.openTable'), { duration: 6000 });
      ref.onAction().subscribe(() => this.router.navigate(['/parties', r.partyId, 'master']));
    }
  }
}
