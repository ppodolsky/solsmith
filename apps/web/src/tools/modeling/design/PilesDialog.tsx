import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePiles, isPileMaterial, presetOf, substanceOf } from '@buildkit/framing';
import { uid } from '@/lib/id';
import { useEditor } from '../model/editor';
import { find, useFraming } from '../model/store';
import { NotStructural } from '../ui';
import { useAttempt } from './attempt';
import { Choice, FormDialog, Len, Mat, Num, Part } from './form';
import { freeSpot, PILE_CAP, pileLength, roundFor } from './start';

/** Piles in rows: which, how long, how far apart. */
export function PilesDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('framing');
  const attempt = useAttempt();
  const [spec, setSpec] = useState(() => {
    const { model } = useFraming.getState();
    const { defaults, units } = presetOf(model.preset);
    const round = roundFor(units);
    return {
      material: defaults.pile,
      length: pileLength(find(defaults.pile), 2500),
      cap: PILE_CAP as number | null,
      columns: 3,
      rows: 2,
      stepX: round(2000),
      stepY: round(2000),
      origin: { ...freeSpot(model.items), z: round(300) },
    };
  });
  const set = (patch: Partial<typeof spec>) => setSpec((s) => ({ ...s, ...patch }));
  const steel = isSteel(spec.material);
  const [group] = useState(() => uid('g'));
  const made = attempt(() => generatePiles({ ...spec, cap: steel ? spec.cap : null }, find, group, t('piles.name')));
  const add = () => {
    if (!made.value) return;
    useFraming.getState().addGenerated(made.value);
    useEditor.getState().select([]);
    onClose();
  };
  return (
    <FormDialog
      title={t('piles.title')}
      description={t('piles.description')}
      error={made.error}
      submit={t('add.submit')}
      onSubmit={add}
      onClose={onClose}
    >
      <Part title={t('piles.pile')}>
        <Mat
          id="f-pile"
          label={t('piles.material')}
          kinds={['stick']}
          piles
          value={spec.material}
          onValue={(material) => material && set({ material, length: pileLength(find(material), spec.length) })}
        />
        <Len id="f-length" label={t('inspect.length')} value={spec.length} min={300} max={60_000} onValue={(length) => set({ length })} />
        {steel && (
          <Choice
            id="f-cap"
            label={t('piles.cap')}
            value={String(spec.cap ?? 0)}
            onValue={(v) => set({ cap: Number(v) || null })}
            options={CAPS.map((c) => ({ value: String(c), label: c ? `${c}×${c}` : t('none') }))}
          />
        )}
        <Len
          id="f-z"
          label={t('piles.top')}
          value={spec.origin.z}
          min={-100_000}
          max={100_000}
          onValue={(z) => set({ origin: { ...spec.origin, z } })}
        />
      </Part>
      <Part title={t('piles.field')}>
        <Num
          id="f-columns"
          label={t('piles.columns')}
          value={spec.columns}
          min={1}
          max={100}
          digits={0}
          onValue={(columns) => set({ columns })}
        />
        <Num id="f-rows" label={t('piles.rows')} value={spec.rows} min={1} max={100} digits={0} onValue={(rows) => set({ rows })} />
        <Len id="f-step-x" label={t('piles.stepX')} value={spec.stepX} min={100} onValue={(stepX) => set({ stepX })} />
        <Len id="f-step-y" label={t('piles.stepY')} value={spec.stepY} min={100} onValue={(stepY) => set({ stepY })} />
        {(['x', 'y'] as const).map((k) => (
          <Len
            key={k}
            id={`f-${k}`}
            label={t('piles.first', { axis: k.toUpperCase() })}
            value={spec.origin[k]}
            min={-100_000}
            max={100_000}
            onValue={(v) => set({ origin: { ...spec.origin, [k]: v } })}
          />
        ))}
      </Part>
      <NotStructural />
    </FormDialog>
  );
}

const CAPS = [0, 200, 250, 300];
const isSteel = (id: string) => {
  const m = find(id);
  return isPileMaterial(m) && substanceOf(m) === 'steel';
};
