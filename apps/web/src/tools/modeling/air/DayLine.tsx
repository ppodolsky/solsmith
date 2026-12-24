import { useTranslation } from 'react-i18next';
import type { AirDay, AirReport, Flows } from '@buildkit/framing';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { fmt } from '@/lib/format';
import { useUnits } from '../model/derived';
import { isOneSided, windFrom } from './report';

/** The one choice of the picture: the weather the arrows are for. */
export function DayPicker({ r, day, onDay }: { r: AirReport; day: AirDay; onDay: (d: AirDay) => void }) {
  const { t } = useTranslation('air');
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      className="w-full sm:w-auto"
      aria-label={t('day.label')}
      value={day}
      onValueChange={(v) => v && onDay(v as AirDay)}
    >
      {r.days.map((d) => (
        <ToggleGroupItem key={d.day} value={d.day} className="flex-1 px-2 sm:px-4">
          {t(`day.${d.day}`)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** What it is like on that day, and how much air there is then. */
export function DayLine({ r, f }: { r: AirReport; f: Flows }) {
  const { t } = useTranslation('air');
  const u = useUnits();
  const from = f.from === null ? null : t(`from.${windFrom(f.from)}`);
  const how = from === null ? 'still' : r.isBox ? 'store' : f.windows === 'open' ? 'open' : 'wind';
  return (
    <div className="space-y-0.5 text-sm" aria-live="polite">
      <p className="font-medium">
        {f.converged
          ? t('now.fresh', { flow: u.flow(f.fresh), times: fmt(f.changes, f.changes < 0.1 ? 2 : f.changes < 10 ? 1 : 0) })
          : t('now.unsolved')}
      </p>
      <p className="text-muted-foreground">
        {t(`now.${how}`, { out: u.temp(f.outside), wind: u.speed(f.wind), from: from ?? '' })}.
        {from !== null && ` ${t(r.isBox ? 'now.along' : 'now.worst')}`}
      </p>
      {f.day === 'summer' && isOneSided(f) && <p>{t('now.oneSide')}</p>}
    </div>
  );
}
