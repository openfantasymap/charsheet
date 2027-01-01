import { Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, EventEmitter, Input, OnChanges, Output, SimpleChanges, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { defineAgentCard } from '../../agent-card/agent-card';
import type { CardData, Lang } from '../../agent-card/card-core';
import { AdminApi, detailOf } from './admin-api';
import { bytes, reasonOk } from './admin';
import {
  AgencyForm, COLOUR_ROLES, ColourRole, ContrastWarning, LABEL_KEYS, SAMPLE_NAME, ThemeName, changes, checkForm, colourField,
  contrastWarnings, deletable, emptyForm, fieldErrors, formFrom, previewCard, slugFrom, uploadKind,
} from './agencies';
import { AGENCY_EDITOR_CSS } from './agencies.styles';
import { AdminAgencyRanksComponent } from './admin-agency-ranks.component';
import { AdminAgencyOfficersComponent } from './admin-agency-officers.component';

defineAgentCard();

type FontWhich = 'code' | 'readable';
interface Pending { data: string; name: string; size: number }

/**
 * One agency in the editor, or a new one (`slug` = "new"): the names, the words on the card, the
 * seal, the colours with the card drawn live in both themes, the fonts; then (once it exists) its
 * ranks, its officers, and hiding or deleting it. Nothing is sent until "Save", which asks for
 * the reason the trail keeps.
 */
@Component({
  selector: 'app-admin-agency-editor',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  imports: [CommonModule, FormsModule, RouterModule, MatIconModule, MatButtonModule, TranslatePipe,
    AdminAgencyRanksComponent, AdminAgencyOfficersComponent],
  styles: [AGENCY_EDITOR_CSS],
  templateUrl: './admin-agency-editor.component.html',
})
export class AdminAgencyEditorComponent implements OnChanges {
  @Input() slug = '';
  @Input() taken: string[] = [];
  @Input() features = { create: true, edit: true };
  @Output() changed = new EventEmitter<void>();

  readonly roles = COLOUR_ROLES;
  readonly themes: ThemeName[] = ['light', 'dark'];
  readonly labelKeys = LABEL_KEYS;
  readonly langs: Lang[] = ['en', 'it'];
  readonly fontKinds: FontWhich[] = ['code', 'readable'];
  readonly layouts = ['classic', 'profile'] as const;

  detail: any = null;
  form: AgencyForm = emptyForm();
  original: AgencyForm | null = null;
  loadError = '';
  errors: Record<string, string> = {};
  serverErrors: Record<string, string> = {};
  warnings: ContrastWarning[] = [];
  card!: CardData;
  previewLang: Lang = 'en';
  previewRank: number | null = null;
  slugEdited = false;
  reason = '';
  busy = false;
  saveError = '';
  seal: Pending | null = null;
  sealRemove = false;
  fonts: Partial<Record<FontWhich, Pending>> = {};
  fontRemove: Partial<Record<FontWhich, boolean>> = {};
  fileError = '';
  tried = false;
  left = new Set<string>();
  private version = 1;
  // hide / show / delete
  danger: { kind: 'archive' | 'restore' | 'delete'; reason: string; confirm: string; error: string; busy: boolean } | null = null;

  constructor(private api: AdminApi, public i18n: I18nService, private sb: MatSnackBar, private router: Router, private host: ElementRef<HTMLElement>) {
    this.refresh();
  }

  get creating(): boolean { return this.slug === 'new'; }
  get editable(): boolean { return this.creating ? this.features.create : this.features.edit; }

  async ngOnChanges(ch: SimpleChanges) {
    if (!ch['slug']) {      // the list reloaded (taken names, switches): keep what is being edited
      this.refresh();
      return;
    }
    this.reset();
    if (this.creating) {
      this.form = emptyForm();
      this.original = null;
      this.refresh();
      return;
    }
    await this.load();
  }

  private reset() {
    this.detail = null;
    this.loadError = '';
    this.errors = {};
    this.serverErrors = {};
    this.reason = '';
    this.saveError = '';
    this.seal = null;
    this.sealRemove = false;
    this.fonts = {};
    this.fontRemove = {};
    this.fileError = '';
    this.slugEdited = false;
    this.danger = null;
    this.tried = false;
    this.left = new Set();
  }

  async load() {
    try {
      this.take(await this.api.agency(this.slug));
    } catch (e: any) {
      this.loadError = e?.status === 404 ? this.i18n.t('adm.ag.notFound') : this.words(e);
    }
  }

  /** The API's answer becomes the editor's state (after a load or a save). */
  take(d: any) {
    this.detail = d;
    this.form = formFrom(d);
    this.original = formFrom(d);
    this.previewRank = d.ranks?.[0]?.id ?? null;
    this.version++;
    this.refresh();
  }

  // ---- the form, live
  refresh() {
    const taken = this.taken.filter((s) => s !== this.detail?.slug);
    this.errors = checkForm(this.form, { taken });
    for (const w of ['code', 'readable'] as FontWhich[]) {
      const has = this.fonts[w] || (this.detail?.fonts?.[w]?.stored && !this.fontRemove[w]);
      const fam = w === 'code' ? 'code_font_family' : 'readable_font_family';
      const lic = w === 'code' ? 'code_font_licence' : 'readable_font_licence';
      if (has && !String(this.form[fam] || '').trim()) this.errors[fam] = 'adm.ag.err.family';
      if (has && String(this.form[lic] || '').trim().length < 3) this.errors[lic] = 'adm.ag.err.licence';
    }
    this.warnings = contrastWarnings(this.form);
    const rank = this.detail?.ranks?.find((r: any) => r.id === this.previewRank) || null;
    const c = previewCard(this.form, {
      seal: this.sealRemove ? '' : this.seal?.data || this.detail?.seal?.data || '',
      codeFont: this.fontRemove.code ? '' : this.fonts.code?.data || this.detail?.fonts?.code?.data || '',
      readableFont: this.fontRemove.readable ? '' : this.fonts.readable?.data || this.detail?.fonts?.readable?.data || '',
      version: this.version,
    }, rank, this.detail?.defaultLabels);
    c.name = SAMPLE_NAME[this.previewLang];
    this.card = c;
  }

  onName() {
    if (this.creating && !this.slugEdited) this.form.slug = slugFrom(this.form.name);
    this.refresh();
  }

  onSlug() {
    this.slugEdited = true;
    this.refresh();
  }

  setLang(l: Lang) {
    this.previewLang = l;
    this.refresh();
  }

  field(role: ColourRole, theme: ThemeName): string { return colourField(role, theme); }

  /** A field's problem: the server's, or ours once the field was left, was typed in, or "Save" was tried. */
  err(k: string): string {
    if (this.serverErrors[k]) return this.serverErrors[k];
    if (!this.errors[k]) return '';
    const typed = String(this.form[k] ?? '').trim() !== '';
    return this.tried || this.left.has(k) || typed ? this.i18n.t(this.errors[k]) : '';
  }

  leave(ev: Event) {
    const name = (ev.target as HTMLInputElement | null)?.getAttribute?.('name');
    if (name) this.left.add(name);
  }

  /** How many things would be sent by "Save". */
  pendingCount(): number {
    const body = changes(this.form, this.original);
    return Object.keys(body).length + (this.seal ? 1 : 0) + (this.sealRemove ? 1 : 0)
      + Object.keys(this.fonts).length + Object.values(this.fontRemove).filter(Boolean).length;
  }

  dirty(): boolean { return this.creating || this.pendingCount() > 0; }

  canSave(): boolean {
    return this.editable && !this.busy && reasonOk(this.reason) && !Object.keys(this.errors).length && this.dirty();
  }

  /** The button works whenever there is something to send: pressed too early, it shows what is missing. */
  canTry(): boolean { return this.editable && !this.busy && this.dirty(); }

  reasonMissing(): boolean { return this.tried && !reasonOk(this.reason); }

  warnWords(w: ContrastWarning): string {
    return this.i18n.t('adm.ag.contrast', {
      theme: this.i18n.t(`adm.ag.theme.${w.theme}`), text: this.i18n.t(`adm.ag.col.${w.text}`), on: this.i18n.t(`adm.ag.col.${w.on}`),
      ratio: w.ratio.toFixed(1), min: w.min.toFixed(1),
    });
  }

  size(n: number): string { return bytes(n, this.i18n.lang() === 'it' ? 'it-IT' : 'en-GB'); }

  words(e: any): string {
    if (e?.status === 0) return this.i18n.t('adm.offline');
    if (e?.status === 403) return detailOf(e) || this.i18n.t('adm.forbidden');
    if (e?.status === 413) return this.i18n.t('adm.ag.err.tooBig');
    return detailOf(e) || this.i18n.t('adm.failed');
  }

  // ---- files
  pick(ev: Event, kind: 'seal' | FontWhich) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    this.fileError = '';
    if (!file) return;
    const k = uploadKind(file.name, file.type);
    if (kind === 'seal' ? k !== 'seal' : k !== 'font') {
      this.fileError = this.i18n.t(kind === 'seal' ? 'adm.ag.err.sealType' : 'adm.ag.err.fontType');
      return;
    }
    const max = kind === 'seal' ? 4 * 1024 * 1024 : 256 * 1024;
    if (file.size > max) {
      this.fileError = this.i18n.t(kind === 'seal' ? 'adm.ag.err.sealBig' : 'adm.ag.err.fontBig');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      let data = String(reader.result || '');
      if (kind !== 'seal') data = data.replace(/^data:[^;,]*/, 'data:font/woff2');   // browsers give woff2 files odd types
      const p: Pending = { data, name: file.name, size: file.size };
      if (kind === 'seal') { this.seal = p; this.sealRemove = false; }
      else { this.fonts = { ...this.fonts, [kind]: p }; this.fontRemove = { ...this.fontRemove, [kind]: false }; this.version++; }
      this.refresh();
    };
    reader.onerror = () => { this.fileError = this.i18n.t('adm.ag.err.read'); };
    reader.readAsDataURL(file);
  }

  dropSeal() {
    if (this.seal) this.seal = null;
    else this.sealRemove = true;
    this.refresh();
  }

  keepSeal() { this.sealRemove = false; this.refresh(); }

  dropFont(w: FontWhich) {
    if (this.fonts[w]) { const f = { ...this.fonts }; delete f[w]; this.fonts = f; }
    else this.fontRemove = { ...this.fontRemove, [w]: true };
    this.version++;
    this.refresh();
  }

  keepFont(w: FontWhich) { this.fontRemove = { ...this.fontRemove, [w]: false }; this.version++; this.refresh(); }

  // ---- save
  discard() {
    if (this.creating) { void this.router.navigate(['/admin'], { queryParams: { section: 'agencies' } }); return; }
    const d = this.detail;
    this.reset();
    this.take(d);
  }

  async save() {
    this.refresh();
    this.tried = true;
    if (!this.canSave()) {
      this.focusError();
      return;
    }
    this.busy = true;
    this.saveError = '';
    this.serverErrors = {};
    const reason = this.reason.trim();
    const fontFields = (w: FontWhich) => (w === 'code' ? ['code_font_family', 'code_font_licence', 'code_font_decorative'] : ['readable_font_family', 'readable_font_licence']);
    const fontVals = Object.fromEntries((['code', 'readable'] as FontWhich[]).map((w) => [w, {
      family: String(this.form[fontFields(w)[0]] || '').trim(), licence: String(this.form[fontFields(w)[1]] || '').trim(),
      decorative: !!this.form.code_font_decorative }])) as Record<FontWhich, { family: string; licence: string; decorative: boolean }>;
    try {
      let slug = this.detail?.slug;
      const body = changes(this.form, this.original);
      // a font being uploaded takes its family and licence with it
      for (const w of Object.keys(this.fonts) as FontWhich[]) for (const k of fontFields(w)) delete body[k];
      if (this.creating) {
        const made = await this.api.createAgency({ ...body, reason });
        slug = made.slug;
        this.detail = made;
      } else if (Object.keys(body).length) {
        this.take(await this.api.editAgency(slug, { ...body, reason }));
        slug = this.detail.slug;
      }
      if (this.sealRemove && !this.creating) { this.detail = await this.api.agencyAction(slug, 'seal/remove', { reason }); this.sealRemove = false; }
      if (this.seal) { this.detail = await this.api.putSeal(slug, this.seal.data, reason); this.seal = null; }
      for (const w of ['code', 'readable'] as FontWhich[]) {
        if (this.fontRemove[w] && !this.creating) { this.detail = await this.api.agencyAction(slug, `fonts/${w}/remove`, { reason }); this.fontRemove[w] = false; }
        const f = this.fonts[w];
        if (f) {
          this.detail = await this.api.putFont(slug, w, {
            font: f.data, family: fontVals[w].family, licence: fontVals[w].licence,
            ...(w === 'code' ? { decorative: fontVals.code.decorative } : {}), reason,
          });
          const rest = { ...this.fonts };
          delete rest[w];
          this.fonts = rest;
        }
      }
      this.sb.open(this.i18n.t(this.creating ? 'adm.ag.created' : 'adm.ag.saved', { name: this.detail.name }), undefined, { duration: 4000 });
      this.changed.emit();
      if (this.creating || slug !== this.slug) {
        void this.router.navigate(['/admin'], { queryParams: { section: 'agencies', agency: slug } });
      } else {
        this.reason = '';
        this.take(this.detail);
      }
    } catch (e: any) {
      const f = fieldErrors(e);
      this.serverErrors = f;
      this.saveError = Object.keys(f).length ? this.i18n.t('adm.ag.err.fields') : this.words(e);
      if (this.creating && this.detail?.slug) {
        // made, but an upload failed: open it, the upload can be tried again there
        void this.router.navigate(['/admin'], { queryParams: { section: 'agencies', agency: this.detail.slug } });
      }
      this.focusError();
    } finally {
      this.busy = false;
    }
  }

  /** The fields still to fix, by their labels (for the message by the Save button). */
  invalidNames(): string {
    return Object.keys(this.errors).map((k) => {
      const c = /^(band_ink|stamp_ink|band|ink|paper|accent)(_dark)?$/.exec(k);
      if (c) return `${this.i18n.t('adm.ag.col.' + c[1])} (${this.i18n.t(c[2] ? 'adm.ag.theme.dark' : 'adm.ag.theme.light')})`;
      const f = k.replace(/^(code|readable)_font_/, '');
      return this.i18n.t(k.includes('_font_') ? `adm.ag.f.${f}` : `adm.ag.f.${k}`);
    }).join(', ');
  }

  private focusError() {
    setTimeout(() => {
      const el = this.host.nativeElement.querySelector('[aria-invalid="true"]') as HTMLElement | null
        || this.host.nativeElement.querySelector('.ag-save input') as HTMLElement | null;
      // the middle of the screen: the save bar stays at the bottom
      el?.scrollIntoView({ block: 'center' });
      el?.focus({ preventScroll: true });
    });
  }

  // ---- hide, show, delete
  startDanger(kind: 'archive' | 'restore' | 'delete') {
    this.danger = { kind, reason: '', confirm: '', error: '', busy: false };
  }

  canDanger(): boolean {
    const d = this.danger;
    return !!d && !d.busy && reasonOk(d.reason) && (d.kind !== 'delete' || d.confirm.trim() === this.detail?.slug);
  }

  isDeletable(): boolean { return deletable(this.detail); }

  async doDanger() {
    const d = this.danger;
    if (!d || !this.canDanger()) return;
    d.busy = true;
    d.error = '';
    try {
      const out = await this.api.agencyAction(this.detail.slug, d.kind, { reason: d.reason.trim(), confirm: d.confirm.trim() });
      this.changed.emit();
      if (d.kind === 'delete') {
        this.sb.open(this.i18n.t('adm.ag.deleted', { name: this.detail.name }), undefined, { duration: 4000 });
        void this.router.navigate(['/admin'], { queryParams: { section: 'agencies' } });
        return;
      }
      this.sb.open(this.i18n.t(d.kind === 'archive' ? 'adm.ag.archived' : 'adm.ag.restored', { name: out.name }), undefined, { duration: 4000 });
      this.danger = null;
      this.take(out);
    } catch (e) {
      d.error = this.words(e);
    } finally {
      d.busy = false;
    }
  }

  /** The ranks or officers changed: the answer is the agency again. */
  onAgency(d: any) {
    this.detail = d;      // the form keeps what is being edited; "Save" compares it with the new answer
    this.original = formFrom(d);
    this.refresh();
    this.changed.emit();
  }
}
