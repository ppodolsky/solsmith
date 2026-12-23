import { Box, ChevronDown, Eye, EyeOff, LandPlot, Lock, LockOpen, PencilRuler, Square, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isPile } from '@buildkit/pile-field';
import type { BackgroundDrawing } from '@buildkit/cad';
import { Field, FieldRow } from '@/components/field';
import { NumberInput } from '@/components/number-input';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useDesign, useHasModel } from '../model/derived';
import { useProject } from '@/project/store';
import { drawing } from '../model/actions';

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button size="icon" variant="ghost" className="size-7" aria-label={label} title={label} onClick={onClick}>
      {children}
    </Button>
  );
}
function EyeButton({ name, visible, onClick }: { name: string; visible: boolean; onClick: () => void }) {
  const { t } = useTranslation('design');
  return (
    <IconButton label={t(visible ? 'layers.hide' : 'layers.show', { name })} onClick={onClick}>
      {visible ? <Eye /> : <EyeOff />}
    </IconButton>
  );
}

/** Posts, beams and rafters of the 3D model, seen from above. */
function ModelRow() {
  const { t } = useTranslation('common');
  const visible = useProject((s) => s.view.showModel);
  return (
    <li className="flex items-center gap-1.5 py-1.5">
      <Box className={cn('size-3.5 shrink-0 text-muted-foreground', !visible && 'opacity-40')} />
      <span className={cn('flex-1 text-sm', !visible && 'text-muted-foreground')}>{t('view.model')}</span>
      <EyeButton name={t('view.model')} visible={visible} onClick={() => drawing.setView({ showModel: !visible })} />
    </li>
  );
}

function BackgroundRow({ d }: { d: BackgroundDrawing }) {
  const { t } = useTranslation('design');
  const [open, setOpen] = useState(false);
  const { updateBackground, removeBackground } = drawing;
  return (
    <li className="py-1.5">
      <div className="flex items-center gap-1.5">
        <Square className={cn('size-3.5 shrink-0 text-muted-foreground', !d.visible && 'opacity-40')} />
        <button
          className="flex min-w-0 flex-1 items-center gap-1 text-left text-sm"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label={t('layers.edit', { name: d.name })}
        >
          <span className={cn('truncate', !d.visible && 'text-muted-foreground')}>{d.name}</span>
          <ChevronDown className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
        </button>
        <EyeButton name={d.name} visible={d.visible} onClick={() => updateBackground(d.id, { visible: !d.visible })} />
        <IconButton
          label={t(d.locked ? 'layers.unlock' : 'layers.lock', { name: d.name })}
          onClick={() => updateBackground(d.id, { locked: !d.locked })}
        >
          {d.locked ? <Lock /> : <LockOpen />}
        </IconButton>
        <IconButton label={t('layers.remove', { name: d.name })} onClick={() => removeBackground(d.id)}>
          <Trash2 />
        </IconButton>
      </div>
      {open && (
        <div className="mt-2 space-y-2 pl-5">
          <Field label={t('layers.name')}>
            <Input value={d.name} onChange={(e) => updateBackground(d.id, { name: e.target.value })} />
          </Field>
          <FieldRow cols={3}>
            <Field label={t('layers.x')}>
              <NumberInput
                value={d.offset.x}
                disabled={d.locked}
                onValue={(x) => x != null && updateBackground(d.id, { offset: { ...d.offset, x } })}
              />
            </Field>
            <Field label={t('layers.y')}>
              <NumberInput
                value={d.offset.y}
                disabled={d.locked}
                onValue={(y) => y != null && updateBackground(d.id, { offset: { ...d.offset, y } })}
              />
            </Field>
            <Field label={t('layers.rotation')}>
              <NumberInput
                value={d.rotation}
                disabled={d.locked}
                digits={3}
                onValue={(r) => r != null && updateBackground(d.id, { rotation: r })}
              />
            </Field>
          </FieldRow>
        </div>
      )}
    </li>
  );
}

/** What the design is made of: the drawing, its piles, and background drawings (show / lock / place / remove). */
export function LayersCard() {
  const { t } = useTranslation('design');
  const { piles, doc } = useDesign();
  const shapes = doc.lines.length + doc.elements.filter((e) => !isPile(e)).length;
  const backgrounds = useProject((s) => s.design.backgrounds);
  const hasModel = useHasModel();
  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4">
        <CardTitle>{t('layers.title')}</CardTitle>
      </CardHeader>
      <CardContent className="px-4">
        <ul className="divide-y">
          <li className="flex items-center gap-1.5 py-1.5 text-sm">
            <PencilRuler className="size-3.5 text-primary" />
            <span className="flex-1 font-medium">{t('layers.drawing')}</span>
            <span className="text-xs text-muted-foreground">{t('layers.shapes', { count: shapes })}</span>
          </li>
          {piles.length > 0 && (
            <li className="flex items-center gap-1.5 py-1.5 text-sm">
              <LandPlot className="size-3.5 text-primary" />
              <span className="flex-1 font-medium">{t('layers.pileField')}</span>
              <span className="text-xs text-muted-foreground">{t('layers.piles', { count: piles.length })}</span>
            </li>
          )}
          {hasModel && <ModelRow />}
          {backgrounds.map((d) => (
            <BackgroundRow key={d.id} d={d} />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
