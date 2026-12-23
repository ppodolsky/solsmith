import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { presetOf, roundFor, WALLS, type Opening } from '@buildkit/framing';
import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { uid } from '@/lib/id';
import { useProject } from '@/project/store';
import { LengthInput } from '../LengthInput';

/** Doors and windows of a house, by the wall they are in. */
export function Openings({ openings, onValue }: { openings: readonly Opening[]; onValue: (openings: readonly Opening[]) => void }) {
  const { t } = useTranslation('framing');
  const round = roundFor(presetOf(useProject((s) => s.model.preset)).units);
  const newWindow = { offset: round(1000), width: round(1000), height: round(1200), sill: round(900) };
  const put = (id: string, patch: Partial<Opening>) => onValue(openings.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  return (
    <>
      <p className="text-xs text-muted-foreground">{t('house.openingsHint')}</p>
      {openings.map((o, i) => (
        <div
          key={o.id}
          className="grid grid-cols-2 gap-2 rounded-lg border p-2 sm:grid-cols-4"
          role="group"
          aria-label={`${t(`house.kind.${o.kind}`)} ${i + 1}`}
        >
          <NativeSelect
            value={o.kind}
            onChange={(e) => put(o.id, { kind: e.target.value as Opening['kind'] })}
            aria-label={t('house.opening.kind')}
          >
            <option value="door">{t('house.kind.door')}</option>
            <option value="window">{t('house.kind.window')}</option>
          </NativeSelect>
          <NativeSelect
            value={o.wall}
            onChange={(e) => put(o.id, { wall: e.target.value as Opening['wall'] })}
            aria-label={t('house.opening.wall')}
          >
            {WALLS.map((w) => (
              <option key={w} value={w}>
                {t(`house.wall.${w}`)}
              </option>
            ))}
          </NativeSelect>
          {(['offset', 'width', 'height', 'sill'] as const)
            .filter((k) => k !== 'sill' || o.kind === 'window')
            .map((k) => (
              <label key={k} className="space-y-1 text-xs text-muted-foreground">
                {t(`house.opening.${k}`)}
                <LengthInput
                  className="text-foreground"
                  value={o[k]}
                  min={0}
                  max={50_000}
                  digits={1}
                  onValue={(v) => v != null && put(o.id, { [k]: v })}
                />
              </label>
            ))}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="self-end justify-self-end text-destructive sm:col-start-4"
            onClick={() => onValue(openings.filter((x) => x.id !== o.id))}
            aria-label={t('house.opening.remove')}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onValue([...openings, { id: uid('o'), wall: 'back', kind: 'window', ...newWindow }])}
      >
        <Plus /> {t('house.opening.add')}
      </Button>
    </>
  );
}
