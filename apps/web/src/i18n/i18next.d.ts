import 'i18next';
import type { STRINGS } from '@/tools/modeling/strings';
import type { en } from './locales/en';

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common';
    resources: typeof en & (typeof STRINGS)['en'];
    returnNull: false;
  }
}
