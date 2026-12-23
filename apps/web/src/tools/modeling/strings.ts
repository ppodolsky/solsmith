import i18n from '@/i18n';
import { framing as enFraming } from '@/i18n/locales/en/framing';
import { loads as enLoads } from '@/i18n/locales/en/loads';
import { print as enPrint } from '@/i18n/locales/en/print';
import { site as enSite } from '@/i18n/locales/en/site';
import { framing as ruFraming } from '@/i18n/locales/ru/framing';
import { loads as ruLoads } from '@/i18n/locales/ru/loads';
import { print as ruPrint } from '@/i18n/locales/ru/print';
import { site as ruSite } from '@/i18n/locales/ru/site';

/** Texts of this tool, loaded with it, so that the other tools do not carry them. */
export const STRINGS = {
  en: { framing: enFraming, loads: enLoads, print: enPrint, site: enSite },
  ru: { framing: ruFraming, loads: ruLoads, print: ruPrint, site: ruSite },
} as const;

for (const [lang, spaces] of Object.entries(STRINGS))
  for (const [ns, texts] of Object.entries(spaces)) i18n.addResourceBundle(lang, ns, texts);
