import { Redo2, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useHistory } from '../model/history';

export function HistoryButtons({ className }: { className?: string }) {
  const { t } = useTranslation();
  const { undo, redo, canUndo, canRedo } = useHistory();
  return (
    <div className={className}>
      <Button variant="ghost" size="icon" onClick={undo} disabled={!canUndo} aria-label={t('undo')}>
        <Undo2 />
      </Button>
      <Button variant="ghost" size="icon" onClick={redo} disabled={!canRedo} aria-label={t('redo')}>
        <Redo2 />
      </Button>
    </div>
  );
}
