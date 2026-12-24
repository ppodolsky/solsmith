import { useTranslation } from 'react-i18next';
import type { KeptByHand } from './byhand';

/** `isApart`: what is said above was worked out without them. */
export function ByHandLine({ kept: { count, isKept, setKept }, isApart }: { kept: KeptByHand; isApart: boolean }) {
  const { t } = useTranslation('framing');
  if (!count) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {t(isKept ? 'byHand.stays' : 'byHand.goes', { count })}
      {isKept && isApart && t('byHand.apart')}.{' '}
      <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={() => setKept(!isKept)}>
        {t(isKept ? 'byHand.drop' : 'byHand.keep')}
      </button>
    </p>
  );
}
