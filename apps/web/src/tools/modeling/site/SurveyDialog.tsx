import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FOOT, SURVEY_FOOT } from '@buildkit/geometry/units';
import { landSize, levelRange, LONGEST, makeLand, swapped, type Land } from '@buildkit/terrain';
import { Field } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { fmt } from '@/lib/format';
import { useUnits } from '../model/derived';
import type { OpenedSurvey } from './LandCard';

/** mm in what surveys are measured in. */
const UNITS = { m: 1000, cm: 10, mm: 1, ft: FOOT, usft: SURVEY_FOOT } as const;
type Unit = keyof typeof UNITS;
const ALL = Object.keys(UNITS) as Unit[];
const nearest = (mm: number): Unit => ALL.reduce((best, u) => (Math.abs(UNITS[u] - mm) < Math.abs(UNITS[best] - mm) ? u : best));

/** Says how big the land comes out, so that a wrong unit or swapped columns are seen before it is used. */
export function SurveyDialog({
  opened,
  onClose,
  onLand,
  onWrong,
}: {
  opened: OpenedSurvey;
  onClose: () => void;
  onLand: (land: Land) => void;
  onWrong: (e: unknown) => void;
}) {
  const { t } = useTranslation(['site', 'common']);
  const u = useUnits();
  const [unit, setUnit] = useState(() => nearest(opened.unit));
  const [swap, setSwap] = useState(false);
  const survey = useMemo(() => (swap ? swapped(opened.survey) : opened.survey), [opened, swap]);
  const made = useMemo((): { land: Land } | { error: unknown } => {
    try {
      return { land: makeLand(survey, { name: opened.name, unit: UNITS[unit] }) };
    } catch (error) {
      return { error };
    }
  }, [opened.name, survey, unit]);
  const isTooBig = 'error' in made && (made.error as { code?: string }).code === 'huge';
  // no unit makes a land of it
  useEffect(() => {
    if ('error' in made && !isTooBig) onWrong(made.error);
  }, [made, isTooBig, onWrong]);
  if ('error' in made && !isTooBig) return null;

  const land = 'land' in made ? made.land : null;
  const size = land && landSize(land);
  const levels = land && levelRange(land);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t('survey.title')}</DialogTitle>
          <DialogDescription>{opened.name}</DialogDescription>
        </DialogHeader>
        <p className="text-lg font-semibold" aria-live="polite">
          {size && levels
            ? t('survey.size', {
                x: u.level(size.x / 1000),
                y: u.level(size.y / 1000),
                min: u.level(levels.min / 1000),
                max: u.level(levels.max / 1000),
              })
            : t('wrong.huge', { most: u.far(LONGEST / 1e6) })}
        </p>
        <p className="text-sm text-muted-foreground">
          {t('survey.first', { east: fmt(survey.points[0]!, 2), north: fmt(survey.points[1]!, 2), height: fmt(survey.points[2]!, 2) })}
          {opened.oneOf && ` ${t('survey.oneOf', opened.oneOf)}`}
        </p>
        <Field label={t('survey.unit')} htmlFor="survey-unit">
          <NativeSelect id="survey-unit" className="[&>select]:font-sans" value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
            {ALL.map((u) => (
              <option key={u} value={u}>
                {t(`survey.units.${u}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="survey-swap">{t('survey.swap')}</Label>
          <Switch id="survey-swap" checked={swap} onCheckedChange={setSwap} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('common:cancel')}
          </Button>
          <Button disabled={!land} onClick={() => land && onLand(land)}>
            {t('survey.use')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
