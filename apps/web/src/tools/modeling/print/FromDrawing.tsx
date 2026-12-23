import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { joinMeshes, scaleMesh, type Mesh } from '@buildkit/mesh';
import { NumberInput } from '@/components/number-input';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { useEditor } from '../model/editor';
import { drawingMeshes } from '../model/export3d';
import { itemLayer } from '../design/scene';
import { useProject } from '@/project/store';
import { kernel } from './kernel';

/** Brings the drawn frame to the print bed as a scale model. */
export function FromDrawing({
  onAdd,
  onMessage,
  children,
}: {
  onAdd: (bodies: { name: string; mesh: Mesh }[]) => void;
  onMessage: (text: string | null) => void;
  children: ReactNode;
}) {
  const { t } = useTranslation(['print', 'common']);
  const [open, setOpen] = useState(false);
  const [scale, setScale] = useState(50);
  const [merge, setMerge] = useState(true);
  const [busy, setBusy] = useState(false);
  const model = useProject((s) => s.model);
  const name = useProject((s) => s.name);
  const hidden = useEditor((s) => s.hidden);
  const items = model.items.filter((i) => i.kind !== 'box' && !hidden.includes(itemLayer(i)));

  const add = async () => {
    setBusy(true);
    onMessage(null);
    const k = 1 / scale;
    const parts = drawingMeshes(model, items).map((p) => ({ ...p, mesh: scaleMesh(p.mesh, [k, k, k], [0, 0, 0]) }));
    let made = parts;
    if (merge && parts.length > 1) {
      const meshes = parts.map((p) => p.mesh);
      const label = name || t('drawing.name');
      try {
        made = [{ name: label, mesh: (await kernel()).boolean('union', meshes) }];
      } catch {
        made = [{ name: label, mesh: joinMeshes(meshes) }];
        onMessage(t('drawing.notMerged'));
      }
    }
    onAdd(made);
    setBusy(false);
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('drawing.title')}</DialogTitle>
          <DialogDescription>{t('drawing.description')}</DialogDescription>
        </DialogHeader>
        <label className="flex items-center gap-2 text-sm font-medium">
          {t('drawing.scale')} 1 :
          <NumberInput className="w-24" value={scale} min={1} max={1000} onValue={(v) => v && setScale(v)} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={merge} onCheckedChange={setMerge} /> {t('drawing.merge')}
        </label>
        <p className="text-xs text-muted-foreground">{t('drawing.thin')}</p>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t('common:cancel')}
          </Button>
          <Button disabled={busy || !items.length} onClick={() => void add()}>
            {t(items.length ? 'drawing.add' : 'drawing.empty')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
