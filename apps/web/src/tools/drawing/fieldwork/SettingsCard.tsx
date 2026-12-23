import { useTranslation } from 'react-i18next';
import { fmt } from '@/lib/format';
import { FoldCard } from '@/components/fold';
import { NumberInput } from '@/components/number-input';
import { Label } from '@/components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useFieldwork } from '../model/derived';
import { useProject } from '@/project/store';
import { drawing } from '../model/actions';

/** Tolerance and how set-out piles are handled. */
export function SettingsCard() {
  const { t } = useTranslation(['fieldwork', 'common']);
  const fw = useProject((s) => s.fieldwork);
  const { piles } = useFieldwork();
  const { setTolerance, setParametric } = drawing;
  const params = piles.filter((p) => p.setout === 'derive').length;
  const measuredCount = piles.length - params;
  return (
    <FoldCard title={t('settings.title')} note={`±${fmt(fw.tolerance)} ${t('common:mm')}`}>
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="tol">{t('settings.tolerance')}</Label>
        <NumberInput id="tol" className="w-24" value={fw.tolerance} min={0.5} digits={1} onValue={(v) => v != null && setTolerance(v)} />
      </div>
      {params > 0 && (
        <div className="space-y-1.5">
          <Label>{t('settings.parametric', { n: fmt(params, 0) })}</Label>
          <ToggleGroup
            type="single"
            variant="outline"
            className="w-full"
            value={fw.parametric}
            onValueChange={(v) => v && setParametric(v as 'derived' | 'measured')}
          >
            <ToggleGroupItem value="derived" className="flex-1 text-xs">
              {t('settings.setOutAfter')}
            </ToggleGroupItem>
            <ToggleGroupItem value="measured" className="flex-1 text-xs">
              {t('settings.measure')}
            </ToggleGroupItem>
          </ToggleGroup>
          <p className="text-xs text-muted-foreground">
            {fw.parametric === 'derived'
              ? t('settings.derivedHint', { measured: fmt(measuredCount, 0), min: fmt(Math.max(0, 2 * measuredCount - 3), 0) })
              : t('settings.measuredHint', { min: fmt(Math.max(0, 2 * piles.length - 3), 0) })}
          </p>
        </div>
      )}
    </FoldCard>
  );
}
