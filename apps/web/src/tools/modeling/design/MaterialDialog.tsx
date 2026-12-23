import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { parseFeetInches, type Material, type MaterialKind } from '@buildkit/framing';
import { Field } from '@/components/field';
import { Input } from '@/components/ui/input';
import { parseNum } from '@/lib/format';
import { uid } from '@/lib/id';
import { usePreset } from '../model/derived';
import { Choice, FormDialog, Len, Num, Part } from './form';

/** A material that is not in the catalogue, typed in by the user. */
export function MaterialDialog({ onClose, onAdd }: { onClose: () => void; onAdd: (m: Material) => void }) {
  const { t } = useTranslation('framing');
  const { units } = usePreset();
  const [kind, setKind] = useState<MaterialKind>('stick');
  const [name, setName] = useState('');
  const [stock, setStock] = useState(units === 'mm' ? '3000 6000' : "8' 12' 16'");
  const [size, setSize] = useState({
    width: 50,
    height: 150,
    length: 2500,
    sheetWidth: 1250,
    thickness: 12,
    coverWidth: 1000,
    maxLength: 6000,
    area: 75,
  });
  const set = (patch: Partial<typeof size>) => setSize({ ...size, ...patch });

  // spaces or semicolons between lengths: a comma may be a decimal one
  const lengths = stock
    .split(/[\s;]+/)
    .filter(Boolean)
    .map((s) => (units === 'mm' ? parseNum(s) : parseFeetInches(s)) ?? NaN)
    .sort((a, b) => a - b);
  const badStock = kind === 'stick' && (!lengths.length || lengths.some((l) => !(l > 0 && l <= 30_000)));
  const error = !name.trim() ? t('custom.needsName') : badStock ? t('custom.badStock') : null;

  const add = () => {
    const base = { id: uid('own-'), label: { en: name.trim(), ru: name.trim() }, basis: 'custom' as const };
    const { width, height, length, sheetWidth, thickness, coverWidth, maxLength, area } = size;
    if (kind === 'stick') onAdd({ ...base, kind, width: Math.min(width, height), height: Math.max(width, height), stock: lengths });
    else if (kind === 'cover') onAdd({ ...base, kind, coverWidth, thickness, maxLength });
    else if (kind === 'roll') onAdd({ ...base, kind, area, unit: 'roll', thickness });
    else onAdd({ ...base, kind, length, width: sheetWidth, thickness });
  };

  return (
    <FormDialog
      title={t('custom.title')}
      description={t('custom.description')}
      error={error}
      submit={t('add.submit')}
      onSubmit={add}
      onClose={onClose}
    >
      <Part title={t('custom.what')}>
        <Choice
          id="x-kind"
          label={t('custom.kind')}
          value={kind}
          onValue={setKind}
          options={(['stick', 'sheet', 'cover', 'roll', 'slab'] as const).map((k) => ({ value: k, label: t(`kind.${k}`) }))}
        />
        <Field label={t('custom.name')} htmlFor="x-name">
          <Input id="x-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </Field>
      </Part>
      <Part title={t('custom.size')}>
        {kind === 'stick' && (
          <>
            <Len id="x-w" label={t('custom.width')} value={size.width} min={1} max={2000} onValue={(width) => set({ width })} />
            <Len id="x-h" label={t('custom.height')} value={size.height} min={1} max={2000} onValue={(height) => set({ height })} />
            <Field label={units === 'mm' ? `${t('custom.stock')}, ${t('mm')}` : t('custom.stock')} htmlFor="x-stock">
              <Input id="x-stock" className="font-mono" value={stock} onChange={(e) => setStock(e.target.value)} />
            </Field>
          </>
        )}
        {(kind === 'sheet' || kind === 'slab') && (
          <>
            <Len id="x-l" label={t('custom.length')} value={size.length} min={1} onValue={(length) => set({ length })} />
            <Len id="x-sw" label={t('custom.sheetWidth')} value={size.sheetWidth} min={1} onValue={(sheetWidth) => set({ sheetWidth })} />
          </>
        )}
        {kind === 'cover' && (
          <>
            <Len
              id="x-cw"
              label={t('custom.coverWidth')}
              value={size.coverWidth}
              min={1}
              max={5000}
              onValue={(coverWidth) => set({ coverWidth })}
            />
            <Len id="x-ml" label={t('custom.maxLength')} value={size.maxLength} min={1} onValue={(maxLength) => set({ maxLength })} />
          </>
        )}
        {kind === 'roll' && (
          <Num
            id="x-a"
            label={`${t('custom.area')}, ${t('unit.m2')}`}
            value={size.area}
            min={0.1}
            max={1000}
            onValue={(area) => set({ area })}
          />
        )}
        {kind !== 'stick' && (
          <Len
            id="x-t"
            label={t('custom.thickness')}
            value={size.thickness}
            min={0.1}
            max={1000}
            onValue={(thickness) => set({ thickness })}
          />
        )}
      </Part>
    </FormDialog>
  );
}
