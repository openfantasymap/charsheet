import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { getPath } from '../field-path';
import { t } from '../i18n/i18n';
import { open2d20 } from '../rollable/roll-2d20.dialog';
import { liveOutcome } from '../roll-2d20';
import { kindOf, stationPath } from './team';
import { TeamApiService } from './team-api.service';
import { isPoolRoll, stationKey } from './team-pool';
import './team-strings';

/** What a team roll sends to the table (the live table's roll.result, as live/slots.ts rollSlot gives it). */
export type TeamRolled = { dice: string; results: number[]; value: number; total: number; read: string; target?: number; critical?: boolean; complications?: number; outcome: string };

/**
 * A roll with a team sheet the master asked of the table (roll.request `team.<sheet>`): the sheet
 * is read now (everyone seated may), and its kind's roll (rules.json `teams.<kind>.roll`) opens:
 * a starship's System + Department (1d20 by default) in the same 2d20 dialog as the player's own
 * rolls; a Coriolis ship's post or a crew's tier in the dice-pool dialog (team-pool.dialog.ts),
 * with the post the player's character holds (`character`) picked. `onRolled` sends the result,
 * and again after a Year Zero push (`info.what`: the post or tier rolled; `info.line`: the push, for the log).
 */
export async function openTeamRoll(dialog: MatDialog, api: TeamApiService, sheetId: string,
                                   o: { title: string; difficulty?: number; character?: string; onRolled: (r: TeamRolled, info?: { what?: string; line?: string }) => void }): Promise<void> {
  const sheet = await firstValueFrom(api.sheet(sheetId));
  const rules = await firstValueFrom(api.rules(String(sheet?.game || ''))).catch(() => ({}));
  const kind = kindOf(rules, String(sheet?.type || ''));
  const rule = kind?.roll;
  if (isPoolRoll(rule)) {
    const { openTeamPool } = await import('./team-pool.dialog');
    const held = o.character ? getPath(sheet, stationPath(o.character)) : '';
    // the master's view adds the push's Darkness point when the ship says so (team/darkness.ts)
    const { autoOn, keepsDarkness } = await import('./darkness');
    openTeamPool(dialog, { title: o.title, rule: rule as any, sheet, mine: stationKey(kind, typeof held === 'string' ? held : ''), autoDarkness: keepsDarkness(kind) && autoOn(sheet), onRolled: o.onRolled });
    return;
  }
  const pick = rule?.pick;
  if (!pick) throw new Error(t('team.noRule'));
  open2d20(dialog, {
    pick, extra: rule?.['extra'], get: (p) => getPath(sheet, p), send: true, title: o.title,
    ...(o.difficulty !== undefined ? { difficulty: o.difficulty } : {}), onRolled: (r) => o.onRolled(liveOutcome(r.result)),
  });
}
