import { FOOT, FT2, inches } from '@buildkit/geometry/units';
import { PROFILE_SHAPES, type Profile, type ProfileShape } from '@buildkit/physics';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invalidFields, parseFeetInches, type Material } from '@buildkit/framing';
import { Field } from '@/components/field';
import { Input } from '@/components/ui/input';
import { parseNum } from '@/lib/format';
import { uid } from '@/lib/id';
import { useUnits } from '../model/derived';
import { QuantityInput } from '../QuantityInput';
import { Choice, FormDialog, Len, Part } from '../design/form';

/** What can be typed in; blocks, windows and what is poured come from the catalogue. */
const KINDS = ['stick', 'metal', 'sheet', 'cover', 'roll', 'slab'] as const;
type Kind = (typeof KINDS)[number];

/** What the fields begin with, round in either units; mm and m². */
// prettier-ignore
const START = {
  mm: { width: 50, height: 150, length: 2500, sheetWidth: 1250, thickness: 12, coverWidth: 1000, maxLength: 6000, area: 75, across: 60, up: 60, wall: 3, flange: 5 },
  ftin: { width: inches(1.5), height: inches(5.5), length: 8 * FOOT, sheetWidth: 4 * FOOT, thickness: inches(1 / 2), coverWidth: 3 * FOOT, maxLength: 20 * FOOT, area: 1000 * FT2, across: inches(2), up: inches(2), wall: inches(1 / 8), flange: inches(1 / 4) },
};

/** A material that is not in the catalogue, typed in by the user. */
export function MaterialDialog({ onClose, onAdd }: { onClose: () => void; onAdd: (m: Material) => void }) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const { units } = u;
  const [kind, setKind] = useState<Kind>('stick');
  const [shape, setShape] = useState<ProfileShape | 'flat'>('tube');
  const [id] = useState(() => uid('own-'));
  const [name, setName] = useState('');
  const [stock, setStock] = useState(units === 'mm' ? '3000 6000' : "8' 12' 16'");
  const [size, setSize] = useState(START[units]);
  const set = (patch: Partial<typeof size>) => setSize({ ...size, ...patch });

  // spaces or semicolons between lengths: a comma may be a decimal one
  const lengths = stock
    .split(/[\s;]+/)
    .filter(Boolean)
    .map((s) => (units === 'mm' ? parseNum(s) : parseFeetInches(s)) ?? NaN)
    .sort((a, b) => a - b);
  const long = kind === 'stick' || kind === 'metal';
  const round = shape === 'pipe' || shape === 'round';
  const badStock = long && (!lengths.length || lengths.some((l) => !(l > 0 && l <= 30_000)));
  const make = (): Material => {
    const base = { id, label: { en: name.trim(), ru: name.trim() }, basis: 'custom' as const };
    const { width, height, length, sheetWidth, thickness, coverWidth, maxLength, area, across, up, wall, flange } = size;
    if (kind === 'stick') return { ...base, kind, width: Math.min(width, height), height: Math.max(width, height), stock: lengths };
    if (kind === 'metal') {
      const profile: Profile | undefined =
        shape === 'flat'
          ? undefined
          : shape === 'round'
            ? { shape }
            : shape === 'channel' || shape === 'beam'
              ? { shape, web: wall, flange }
              : { shape, wall };
      const steel = { ...base, kind: 'stick', substance: 'steel', stock: lengths, ...(profile ? { profile } : {}) } as const;
      return { ...steel, width: across, height: round ? across : up };
    }
    if (kind === 'cover') return { ...base, kind, coverWidth, thickness, maxLength };
    if (kind === 'roll') return { ...base, kind, area, unit: 'roll', thickness };
    return { ...base, kind, length, width: sheetWidth, thickness };
  };
  const badSize = kind === 'metal' && !badStock && invalidFields(make()).length > 0;
  const error = !name.trim() ? t('custom.needsName') : badStock ? t('custom.badStock') : badSize ? t('custom.badSection') : null;
  const stockField = (
    <Field label={units === 'mm' ? `${t('custom.stock')}, ${t('mm')}` : t('custom.stock')} htmlFor="x-stock">
      <Input id="x-stock" className="font-mono" value={stock} onChange={(e) => setStock(e.target.value)} />
    </Field>
  );

  return (
    <FormDialog
      title={t('custom.title')}
      description={t('custom.description')}
      error={error}
      submit={t('add.submit')}
      onSubmit={() => onAdd(make())}
      onClose={onClose}
    >
      <Part title={t('custom.what')}>
        <Choice
          id="x-kind"
          label={t('custom.kind')}
          value={kind}
          onValue={setKind}
          options={KINDS.map((k) => ({ value: k, label: t(`kind.${k}`) }))}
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
            {stockField}
          </>
        )}
        {kind === 'metal' && (
          <>
            <Choice
              id="x-shape"
              label={t('custom.shape')}
              value={shape}
              onValue={setShape}
              options={([...PROFILE_SHAPES, 'flat'] as const).map((s) => ({ value: s, label: t(`custom.shapes.${s}`) }))}
            />
            {!round && (
              <Len
                id="x-up"
                label={t(shape === 'flat' ? 'custom.thickness' : 'custom.sectionHeight')}
                value={size.up}
                min={1}
                max={2000}
                onValue={(up) => set({ up })}
              />
            )}
            <Len
              id="x-across"
              label={t(round ? 'custom.diameter' : 'custom.sectionWidth')}
              value={size.across}
              min={1}
              max={2000}
              onValue={(across) => set({ across })}
            />
            {shape !== 'round' && shape !== 'flat' && (
              <Len id="x-wall" label={t('custom.wall')} value={size.wall} min={0.1} max={200} onValue={(wall) => set({ wall })} />
            )}
            {(shape === 'channel' || shape === 'beam') && (
              <Len id="x-flange" label={t('custom.flange')} value={size.flange} min={0.1} max={200} onValue={(flange) => set({ flange })} />
            )}
            {stockField}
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
          <Field label={`${t('custom.area')}, ${u.field('area').unit}`} htmlFor="x-a">
            <QuantityInput
              id="x-a"
              quantity="area"
              value={size.area}
              min={0.1}
              max={1000}
              onValue={(area) => area != null && set({ area })}
            />
          </Field>
        )}
        {!long && (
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
