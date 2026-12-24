import { useTranslation } from 'react-i18next';
import type { SizeChange } from '@buildkit/framing';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useUnits } from '../model/derived';

/** Asks what happens to parts already drawn, showing every size that would change. */
export function SwapDialog({
  name,
  changes,
  onClose,
  onChoose,
}: {
  name: string;
  changes: readonly SizeChange[];
  onClose: () => void;
  onChoose: (swap: boolean) => void;
}) {
  const { t } = useTranslation(['framing', 'common']);
  const u = useUnits('mm'); // millimetres on both sides, so the sizes compare
  const smaller = changes.some((c) => c.smaller);
  return (
    <AlertDialog open onOpenChange={(v) => !v && onClose()}>
      <AlertDialogContent className="flex max-h-[92dvh] flex-col">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('swap.title', { name })}</AlertDialogTitle>
          <AlertDialogDescription>{t('swap.text')}</AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="min-h-0 divide-y overflow-y-auto rounded-lg border text-xs" aria-label={t('swap.list')}>
          {changes.map((c) => (
            <li key={c.from.id} className="px-3 py-2">
              {u.name(c.from)} → <span className="font-medium">{u.name(c.to)}</span>{' '}
              <span className="text-muted-foreground">{t('swap.parts', { count: c.count })}</span>
              {c.smaller && <span className="ml-1 font-medium text-err">{t('swap.smaller')}</span>}
            </li>
          ))}
        </ul>
        {smaller && (
          <p role="alert" className="text-xs font-medium text-err">
            {t('swap.warning')}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>{t('common:cancel')}</AlertDialogCancel>
          <Button variant="outline" onClick={() => onChoose(true)}>
            {t('swap.all')}
          </Button>
          <AlertDialogAction onClick={() => onChoose(false)}>{t('swap.newOnly')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
