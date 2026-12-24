import { useTranslation } from 'react-i18next';
import { countFixings, orderLines, STRAP, withFixings, type OrderLine } from '@buildkit/framing';
import { useProject } from '@/project/store';
import { fixedOf } from '../assembly/joints';
import { takeoffOf, useMaterialLanguage, usePreset } from '../model/derived';

/** What to buy, with the screws, nails and bolts of every joint. */
export function useOrderLines(): OrderLine[] {
  const { t } = useTranslation('framing');
  const model = useProject((s) => s.model);
  const lang = useMaterialLanguage();
  const { units } = usePreset();
  const fastener = {
    roofScrews: t('fastener.roofScrews'),
    sheetScrews: t('fastener.sheetScrews'),
    screw: t('fastener.screw'),
    nail: t('fastener.nail'),
    bolt: t('fastener.bolt'),
    strap: t('fastener.strap', { size: STRAP.sold[units] }),
    staples: t('fastener.staples'),
  };
  const all = withFixings(takeoffOf(model), model.settings.fasteners ? countFixings(fixedOf(model)) : []);
  return orderLines(all, lang, { fastener }, model.settings.prices, units);
}
