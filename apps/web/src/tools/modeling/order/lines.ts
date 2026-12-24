import { useTranslation } from 'react-i18next';
import { countFixings, orderLines, STRAP, sumOf, withFixings, withPrices, workLines, type Cost, type CostLine } from '@buildkit/framing';
import { findIn, useProject } from '@/project/store';
import { fixedOf } from '../assembly/fixed';
import { takeoffOf, useMaterialLanguage, usePreset } from '../model/derived';

/** What to buy with the screws, nails and bolts of every joint, the work of putting it up, and what it all comes to. */
export function useOrder(): { readonly goods: readonly CostLine[]; readonly work: readonly CostLine[]; readonly cost: Cost } {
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
    block: t('fastener.block'),
    clip: t('fastener.clip'),
    ringNail: t('fastener.ringNail'),
    plateScrew: t('fastener.plateScrew'),
    staples: t('fastener.staples'),
  };
  const all = withFixings(takeoffOf(model), model.settings.fasteners ? countFixings(fixedOf(model)) : []);
  const words = { stick: t('order.work.stick'), pile: t('order.work.pile'), pad: t('order.work.pad') };
  const find = findIn(model);
  const goods = withPrices(orderLines(all, lang, { fastener }, {}, units), model, find);
  const work = withPrices(workLines(all, words, lang, units), model, find);
  return { goods, work, cost: sumOf([...goods, ...work]) };
}
