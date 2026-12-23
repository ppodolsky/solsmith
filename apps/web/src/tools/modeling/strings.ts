import i18n from '@/i18n';
import { framing as enFraming } from '@/i18n/locales/en/framing';
import { print as enPrint } from '@/i18n/locales/en/print';
import { framing as ruFraming } from '@/i18n/locales/ru/framing';
import { print as ruPrint } from '@/i18n/locales/ru/print';

/** Texts of this tool, loaded with it, so that the other tools do not carry them. */
export const STRINGS = {
  en: { framing: enFraming, print: enPrint },
  ru: { framing: ruFraming, print: ruPrint },
} as const;

for (const [lang, spaces] of Object.entries(STRINGS))
  for (const [ns, texts] of Object.entries(spaces)) i18n.addResourceBundle(lang, ns, texts);
