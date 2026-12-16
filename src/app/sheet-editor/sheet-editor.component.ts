import { AfterViewInit, Component } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import createStudioEditor from '@grapesjs/studio-sdk';
import '@grapesjs/studio-sdk/dist/style.css';
import { AotmService } from '../aotm.service';
import { ConfigService } from '../config.service';

/**
 * GrapesJS Studio editor for a ruleset's sheet template (backend Template model).
 * Saving requires a CanEdit grant for the ruleset; the API returns 403 otherwise.
 * The Studio licence key comes from runtime config (AOTM_GRAPES_LICENSE_KEY).
 */
@Component({
  selector: 'app-sheet-editor',
  standalone: true,
  imports: [MatSnackBarModule],
  templateUrl: './sheet-editor.component.html',
  styleUrl: './sheet-editor.component.scss'
})
export class SheetEditorComponent implements AfterViewInit {
  ruleset!: string;
  sheet_type!: string;

  constructor(
    ar: ActivatedRoute,
    private aotm: AotmService,
    private config: ConfigService,
    private sb: MatSnackBar,
  ) {
    this.ruleset = ar.snapshot.paramMap.get('game')!;
    this.sheet_type = ar.snapshot.paramMap.get('ttype')!;
  }

  ngAfterViewInit() {
    this.aotm.getTemplateProject(this.ruleset, this.sheet_type).subscribe({
      next: (data) => this.open(data),
      error: () => this.sb.open('No template found for ' + this.ruleset + '/' + this.sheet_type, 'OK'),
    });
  }

  private open(data: any) {
    createStudioEditor({
      root: '#studio-editor',
      licenseKey: this.config.config.grapesLicenseKey,
      project: data.project,
      pages: {
        remove: false,
        add: false,
        duplicate: false,
        settings: false,
      },
      dataSources: {
        blocks: true,
        globalData: data.data,
      },
      storage: {
        type: 'self',
        onSave: async ({ editor }) => {
          try {
            await firstValueFrom(this.aotm.saveTemplate(this.ruleset, this.sheet_type, editor.getHtml(), editor.getCss() ?? ''));
          } catch (e: any) {
            this.sb.open(e?.status === 403 ? 'You are not allowed to edit this template' : 'Could not save the template', 'OK', { duration: 5000 });
            throw e;
          }
        },
        autosaveChanges: 100,
        autosaveIntervalMs: 10000,
      },
    });
  }
}
