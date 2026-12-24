import i18n from '@/i18n';
import { air as enAir } from '@/i18n/locales/en/air';
import { assembly as enAssembly } from '@/i18n/locales/en/assembly';
import { framing as enFraming } from '@/i18n/locales/en/framing';
import { heat as enHeat } from '@/i18n/locales/en/heat';
import { loads as enLoads } from '@/i18n/locales/en/loads';
import { print as enPrint } from '@/i18n/locales/en/print';
import { sawing as enSawing } from '@/i18n/locales/en/sawing';
import { site as enSite } from '@/i18n/locales/en/site';
import { units as enUnits } from '@/i18n/locales/en/units';
import { wood as enWood } from '@/i18n/locales/en/wood';
import { air as ruAir } from '@/i18n/locales/ru/air';
import { assembly as ruAssembly } from '@/i18n/locales/ru/assembly';
import { framing as ruFraming } from '@/i18n/locales/ru/framing';
import { heat as ruHeat } from '@/i18n/locales/ru/heat';
import { loads as ruLoads } from '@/i18n/locales/ru/loads';
import { print as ruPrint } from '@/i18n/locales/ru/print';
import { sawing as ruSawing } from '@/i18n/locales/ru/sawing';
import { site as ruSite } from '@/i18n/locales/ru/site';
import { units as ruUnits } from '@/i18n/locales/ru/units';
import { wood as ruWood } from '@/i18n/locales/ru/wood';

/** Texts of this tool, loaded with it, so that the other tools do not carry them. */
export const STRINGS = {
  en: { air: enAir, assembly: enAssembly, framing: enFraming, heat: enHeat, loads: enLoads, print: enPrint, sawing: enSawing, site: enSite, units: enUnits, wood: enWood }, // prettier-ignore
  ru: { air: ruAir, assembly: ruAssembly, framing: ruFraming, heat: ruHeat, loads: ruLoads, print: ruPrint, sawing: ruSawing, site: ruSite, units: ruUnits, wood: ruWood }, // prettier-ignore
} as const;

for (const [lang, spaces] of Object.entries(STRINGS))
  for (const [ns, texts] of Object.entries(spaces)) i18n.addResourceBundle(lang, ns, texts);
