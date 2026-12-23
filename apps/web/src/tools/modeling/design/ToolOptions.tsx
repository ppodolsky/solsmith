import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Axis } from '@buildkit/framing';
import { NumberInput } from '@/components/number-input';
import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { LengthInput } from '../LengthInput';
import { applyLength } from '../model/actions';
import { useEditor, type StickAlign } from '../model/editor';
import { MaterialSelect } from '../ui';
import { isCarrying } from './tools';

/** Options of the drawing tool in use: material, locked axis, typed length, working level. */
export function ToolOptions({ onCloseSurface }: { onCloseSurface: () => void }) {
  const { t } = useTranslation('framing');
  const { tool, picked, lock, hover, level, grid, align, copies, stick, surface, selection, patch } = useEditor();
  const [length, setLength] = useState<number | null>(null);
  if (tool === 'select') return null;

  const typed = tool !== 'surface';
  const ready =
    !!length &&
    (!isCarrying(tool) || selection.length > 0) &&
    (lock ? tool !== 'stick' || picked.length > 0 : !!hover && picked.length > 0);
  const apply = () => {
    if (length && applyLength(length)) setLength(null);
  };

  return (
    <div
      className="flex flex-wrap items-center gap-1.5 p-1.5 lg:absolute lg:bottom-1.5 lg:left-1.5 lg:z-10 lg:rounded-lg lg:border lg:bg-card/90 lg:shadow-sm lg:backdrop-blur"
      role="group"
      aria-label={t('draw.options')}
    >
      {tool === 'stick' && (
        <>
          <div className="w-48 max-sm:w-full">
            <MaterialSelect kinds={['stick']} value={stick} onValue={(id) => id && patch({ stick: id })} aria-label={t('draw.material')} />
          </div>
          <NativeSelect
            className="w-32 [&>select]:font-sans"
            value={align}
            onChange={(e) => patch({ align: e.target.value as StickAlign })}
            aria-label={t('draw.align')}
          >
            {(['bottom', 'centre', 'top'] as const).map((a) => (
              <option key={a} value={a}>
                {t(`draw.alignTo.${a}`)}
              </option>
            ))}
          </NativeSelect>
        </>
      )}
      {tool === 'surface' && (
        <>
          <div className="w-56 max-sm:w-full">
            <MaterialSelect
              kinds={['sheet', 'cover', 'roll', 'slab']}
              value={surface}
              onValue={(id) => id && patch({ surface: id })}
              aria-label={t('draw.material')}
            />
          </div>
          <Button size="sm" className="h-9" disabled={picked.length < 3} onClick={onCloseSurface}>
            <Check /> {t('draw.close')}
          </Button>
        </>
      )}
      <ToggleGroup
        type="single"
        variant="outline"
        value={lock ?? ''}
        onValueChange={(v) => patch({ lock: (v || null) as Axis | null })}
        aria-label={t('draw.axis')}
      >
        {(['x', 'y', 'z'] as const).map((a) => (
          <ToggleGroupItem
            key={a}
            value={a}
            className="px-3 font-mono font-semibold"
            aria-label={t('draw.alongAxis', { axis: a.toUpperCase() })}
          >
            {a.toUpperCase()}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {typed && (
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
        >
          <LengthInput
            className="w-24"
            value={length}
            onValue={setLength}
            allowEmpty
            digits={1}
            placeholder={t('draw.length')}
            aria-label={t('draw.length')}
          />
          <Button type="submit" size="icon" variant="outline" disabled={!ready} aria-label={t('draw.apply')}>
            <Check />
          </Button>
        </form>
      )}
      {tool === 'copy' && (
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {t('draw.copies')}
          <NumberInput
            className="w-16"
            value={copies}
            min={1}
            max={200}
            digits={0}
            onValue={(v) => v && patch({ copies: Math.round(v) })}
          />
        </label>
      )}
      {!isCarrying(tool) && (
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {t('draw.level')}
          <LengthInput className="w-16 text-foreground" value={level} digits={1} onValue={(v) => v != null && patch({ level: v })} />
        </label>
      )}
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {t('draw.grid')}
        <LengthInput
          className="w-14 text-foreground"
          value={grid}
          min={0}
          max={5000}
          digits={1}
          onValue={(v) => v != null && patch({ grid: v })}
        />
      </label>
      {picked.length > 0 && (
        <Button size="sm" variant="ghost" className="h-9" onClick={() => patch({ picked: [], hover: null })}>
          <X /> {t('draw.cancel')}
        </Button>
      )}
    </div>
  );
}
