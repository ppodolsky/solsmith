import { Redo2, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { redo, undo, useProject } from './store';

export function HistoryButtons({ className = 'flex' }: { className?: string }) {
  const { t } = useTranslation();
  const canUndo = useProject((s) => s.log.at > 0);
  const canRedo = useProject((s) => s.log.at < s.log.steps.length);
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
