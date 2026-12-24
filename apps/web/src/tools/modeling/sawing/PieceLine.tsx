import { useTranslation } from 'react-i18next';
import { Fold } from '@/components/fold';
import { PieceSheet } from './PieceDrawing';
import { useKindOf } from './plans';

/** What the selected sticks are called on the cutting map, and their drawing. */
export function PieceLine({ ids }: { ids: readonly string[] }) {
  const { t } = useTranslation('sawing');
  const kind = useKindOf(ids);
  if (!kind) return null;
  return (
    <Fold title={t('drawing.title', { mark: kind.mark })} lazy>
      <PieceSheet kind={kind} />
    </Fold>
  );
}
