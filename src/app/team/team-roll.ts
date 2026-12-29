import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { getPath } from '../field-path';
import { t } from '../i18n/i18n';
import { open2d20, Rolled2d20 } from '../rollable/roll-2d20.dialog';
import { kindOf } from './team';
import { TeamApiService } from './team-api.service';
import './team-strings';

/**
 * A roll with a team sheet the master asked of the table (roll.request `team.<sheet>`): the sheet
 * is read now (everyone seated may), and its kind's roll (rules.json `teams.<kind>.roll`, a ship's
 * System + Department, 1d20 by default) goes through the same 2d20 dialog as the player's own
 * rolls; `onRolled` sends the result to the table.
 */
export async function openTeamRoll(dialog: MatDialog, api: TeamApiService, sheetId: string,
                                   o: { title: string; difficulty?: number; onRolled: (r: Rolled2d20) => void }): Promise<void> {
  const sheet = await firstValueFrom(api.sheet(sheetId));
  const rules = await firstValueFrom(api.rules(String(sheet?.game || ''))).catch(() => ({}));
  const kind = kindOf(rules, String(sheet?.type || ''));
  const pick = kind?.roll?.pick;
  if (!pick) throw new Error(t('team.noRule'));
  open2d20(dialog, {
    pick, extra: kind?.roll?.['extra'], get: (p) => getPath(sheet, p), send: true, title: o.title,
    ...(o.difficulty !== undefined ? { difficulty: o.difficulty } : {}), onRolled: o.onRolled,
  });
}
