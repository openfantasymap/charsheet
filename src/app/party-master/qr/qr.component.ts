import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { QRCodeModule } from 'angularx-qrcode';
import { TranslatePipe } from '../../i18n/t.pipe';
import { I18nService } from '../../i18n/i18n.service';

/** "Invite players": the join link as a QR code, Copy link, Share and Close. */
@Component({
  selector: 'app-qr',
  standalone: true,
  imports: [CommonModule, QRCodeModule, MatDialogModule, MatButtonModule, MatIconModule, TranslatePipe],
  templateUrl: './qr.component.html',
  styles: [`
    .qr-wrap { display: flex; flex-direction: column; align-items: center; gap: 10px; }
    .qr-wrap qrcode { background: #fff; padding: 8px; border-radius: 8px; border: 1px solid var(--line); }
    .qr-url { font-family: var(--font-type); font-size: 14px; overflow-wrap: anywhere; word-break: break-all; background: var(--paper-sunk);
      padding: 8px 10px; border-radius: 6px; max-width: 100%; box-sizing: border-box; user-select: all; }
    .qr-copied { color: var(--ok); font-weight: 600; min-height: 1.5em; }
  `],
})
export class QrComponent {
  readonly data = inject<{ url: string; name?: string }>(MAT_DIALOG_DATA);
  private i18n = inject(I18nService);
  copied = false;
  readonly canShare = typeof navigator !== 'undefined' && !!navigator.share;

  copy() {
    navigator.clipboard?.writeText(this.data.url).then(() => (this.copied = true), () => (this.copied = false));
  }

  share() {
    navigator.share?.({ title: this.data.name || 'AOTM', text: this.i18n.t('qr.shareText', { name: this.data.name || '' }), url: this.data.url }).catch(() => {});
  }
}
