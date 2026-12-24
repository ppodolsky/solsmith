import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { inches } from '@buildkit/geometry/units';
import { act, at, baseAmong, difference, pileUnder, takesCap, usualPiles, type Group, type PileFieldSpec } from '@buildkit/framing';
import { useUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { find, useProject } from '@/project/store';
import { useTrial } from './attempt';
import { Choice, FormDialog, Len, Mat, Num, Part } from './form';

/** Piles in rows: which, how long, how far apart; with `group` other ones in place of those made here. */
export function PilesDialog({ group, onClose }: { group?: Group; onClose: () => void }) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const tried = useTrial();
  const model = useProject((s) => s.model);
  const usual = (group?.made?.with as PileFieldSpec | undefined) ?? usualPiles(model, find);
  const caps = CAPS[u.units];
  const [spec, setSpec] = useState(() => (group ? usual : usualPiles(model, find, baseAmong(model, useEditor.getState().selection))));
  const set = (patch: Partial<PileFieldSpec>) => setSpec((s) => ({ ...s, ...patch }));
  const steel = takesCap(find(spec.material));
  const { origin, ...said } = difference(usual, spec);
  const options = { ...said, ...(origin !== undefined && { at: at(spec.origin) }) };
  const command = group ? act('remake', group.id, options) : act('piles', { name: t('piles.name'), ...options });
  const { made, error } = tried(command);
  const add = () => {
    if (!made) return;
    useProject.getState().do([command]);
    useEditor.getState().select([]);
    onClose();
  };
  return (
    <FormDialog
      title={group ? group.name : t('piles.title')}
      description={t(group ? 'add.remake' : 'piles.description')}
      error={error}
      submit={t(group ? 'add.change' : 'add.submit')}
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
          onValue={(material) => material && set(pileUnder(model, find, material, spec.origin.z))}
        />
        <Len id="f-length" label={t('inspect.length')} value={spec.length} min={300} max={60_000} onValue={(length) => set({ length })} />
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
      </Part>
      <Part title={t('piles.more')} note="">
        {steel && (
          <Choice
            id="f-cap"
            label={t('piles.cap')}
            value={String(spec.cap ?? 0)}
            onValue={(v) => set({ cap: Number(v) || null })}
            options={[0, ...new Set([...caps, ...(spec.cap ? [spec.cap] : [])])].map((c) => ({
              value: String(c),
              label: c ? `${u.bare(c)}×${u.bare(c)}` : t('none'),
            }))}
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
    </FormDialog>
  );
}

/** Sides of the plates sold for the heads of piles, mm. */
const CAPS = { mm: [200, 250, 300], ftin: [8, 10, 12].map(inches) };
