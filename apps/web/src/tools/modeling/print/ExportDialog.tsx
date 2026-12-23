import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isSound, MESH_FORMATS, writeMeshFile, type MeshFormat } from '@buildkit/mesh';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { download, fileBase } from '@/lib/file';
import { checkOf } from './checks';
import { usePrint } from './store';

/** Saves the bed (or the selection) and says first when something on it is broken. */
export function ExportDialog({ ids, onClose }: { ids: readonly string[]; onClose: () => void }) {
  const { t } = useTranslation(['print', 'common']);
  const { bodies, name } = usePrint();
  const [format, setFormat] = useState<MeshFormat>('3mf');
  const [only, setOnly] = useState(ids.length > 0 && ids.length < bodies.length);
  const chosen = only ? bodies.filter((b) => ids.includes(b.id)) : bodies;
  const broken = chosen.filter((b) => !isSound(checkOf(b)));

  const save = async () => {
    const data = await writeMeshFile(format, chosen, name);
    download(
      new Blob([data as Uint8Array<ArrayBuffer>], { type: format === '3mf' ? 'model/3mf' : 'application/octet-stream' }),
      `${fileBase(name, 'model')}.${format}`,
    );
    onClose();
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('export.title')}</DialogTitle>
          <DialogDescription>{t(`export.about.${format}`)}</DialogDescription>
        </DialogHeader>
        <label className="space-y-1.5 text-sm font-medium">
          {t('export.name')}
          <Input value={name} placeholder="model" onChange={(e) => usePrint.setState({ name: e.target.value })} />
        </label>
        <ToggleGroup
          type="single"
          variant="outline"
          value={format}
          onValueChange={(v) => v && setFormat(v as MeshFormat)}
          aria-label={t('export.format')}
        >
          {MESH_FORMATS.map((f) => (
            <ToggleGroupItem key={f} value={f} className="px-4">
              {f.toUpperCase()}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {ids.length > 0 && ids.length < bodies.length && (
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={only} onCheckedChange={setOnly} /> {t('export.only', { count: ids.length })}
          </label>
        )}
        {broken.length > 0 && (
          <div role="alert" className="rounded-lg border border-err/50 bg-err/10 px-3 py-2 text-xs leading-relaxed">
            {t('export.broken', { count: broken.length, names: broken.map((b) => b.name).join(', ') })}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('common:cancel')}
          </Button>
          <Button variant={broken.length ? 'destructive' : 'default'} onClick={() => void save()}>
            {t(broken.length ? 'export.anyway' : 'export.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
