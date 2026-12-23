import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { bounds } from '@buildkit/geometry';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { fmt } from '@/lib/format';
import type { ImportedDesign, PointList } from '@/tools/drawing/model/interop';

interface Props {
  readonly points: { readonly file: string; readonly list: PointList } | null;
  readonly onClose: () => void;
  readonly onOpen: (file: string, design: ImportedDesign) => void;
}

/** A point list doesn't say its unit or column order: ask, with a guess and the resulting field size. */
export function PointListDialog({ points, onClose, onOpen }: Props) {
  return (
    <Dialog open={!!points} onOpenChange={(v) => !v && onClose()}>
      {points && <Choices key={points.file} {...points} onClose={onClose} onOpen={onOpen} />}
    </Dialog>
  );
}

function Choices({ file, list, onClose, onOpen }: { file: string; list: PointList } & Omit<Props, 'points'>) {
  const { t } = useTranslation(['project', 'common']);
  const [as, setAs] = useState(list.guess);
  const design = list.read(as);
  const pts = design.doc.points;
  const box = pts.length ? bounds(pts) : null;
  return (
    <DialogContent className="sm:max-w-sm">
      <DialogHeader>
        <DialogTitle>{t('csv.title', { file })}</DialogTitle>
        <DialogDescription>{t('csv.description')}</DialogDescription>
      </DialogHeader>
      <div className="space-y-1.5">
        <Label>{t('csv.unit')}</Label>
        <ToggleGroup
          type="single"
          variant="outline"
          className="w-full"
          value={as.unit}
          onValueChange={(v) => v && setAs({ ...as, unit: v as typeof as.unit })}
        >
          <ToggleGroupItem value="m" className="flex-1">
            {t('csv.metres')}
          </ToggleGroupItem>
          <ToggleGroupItem value="mm" className="flex-1">
            {t('csv.millimetres')}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div className="space-y-1.5">
        <Label>{t('csv.order')}</Label>
        <ToggleGroup
          type="single"
          variant="outline"
          className="w-full"
          value={as.order}
          onValueChange={(v) => v && setAs({ ...as, order: v as typeof as.order })}
        >
          <ToggleGroupItem value="PENZD" className="h-auto flex-1 py-1.5 text-xs whitespace-normal">
            {t('csv.penzd')}
          </ToggleGroupItem>
          <ToggleGroupItem value="PNEZD" className="h-auto flex-1 py-1.5 text-xs whitespace-normal">
            {t('csv.pnezd')}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      <p className="text-sm font-medium">
        {box
          ? t('csv.size', {
              count: pts.length,
              width: fmt((box.maxX - box.minX) / 1000, 2),
              height: fmt((box.maxY - box.minY) / 1000, 2),
            })
          : t('csv.none')}
      </p>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {t('common:cancel')}
        </Button>
        <Button disabled={!box} onClick={() => onOpen(file, design)}>
          {t('csv.open')}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
