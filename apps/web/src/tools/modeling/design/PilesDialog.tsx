import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { inches } from '@buildkit/geometry/units';
import {
  act,
  at,
  baseOfMade,
  difference,
  nextToCarry,
  pileUnder,
  takesCap,
  usualPiles,
  type Group,
  type PileFieldSpec,
} from '@buildkit/framing';
import { useUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { find, useProject } from '@/project/store';
import { useTrial } from './attempt';
import { Choice, FormDialog, Len, Mat, Num, Part } from './form';
import { autoOf, choiceOf, pickFree, useWorkedOut, without, type Around, type Safe } from './worked';
import { ByHandLine } from './ByHandLine';
import { useByHand } from './byhand';
import { AutoChip, WorkedLine } from './WorkedLine';
import { baseName, selectMade } from './selection';

/** Piles in rows: which, how long, how far apart; with `group` other ones in place of those made here. */
export function PilesDialog({ group, onClose }: { group?: Group; onClose: () => void }) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const tried = useTrial();
  const model = useProject((s) => s.model);
  const [base] = useState(() => (group ? baseOfMade(model, group.made!) : nextToCarry(model, useEditor.getState().selection)) ?? null);
  const usual = useMemo(() => (group ? (choiceOf(group.made!) as PileFieldSpec) : usualPiles(model, find, base)), [group, model, base]);
  const caps = CAPS[u.units];
  const [chosen, setChosen] = useState<PileFieldSpec & Safe>(usual);
  // only what a container brings to its corners is known
  const around = useMemo(
    (): Around | null => (base?.isBox ? { model, base, ...(group && { instead: group.id }) } : null),
    [model, base, group],
  );
  const w = useWorkedOut('piles', chosen, around, group && autoOf(group.made), group?.made);
  const byHand = useByHand(group);
  const spec = w.shown;
  const set = (patch: Partial<PileFieldSpec>) => {
    setChosen((s) => ({ ...s, ...patch }));
    w.setAuto(without(w.auto, patch));
  };
  const chip = (field: string) => <AutoChip w={w} field={field} onFix={set} />;
  const steel = takesCap(find(spec.material));
  const { origin, ...said } = difference(usual, spec);
  const options = { ...said, ...(origin !== undefined && { at: at(spec.origin) }), ...w.said };
  const command = group
    ? act('remake', group.id, { ...options, ...byHand.said })
    : act('piles', { name: t('piles.name'), ...(base && { under: base.key }), ...options });
  const { made, model: next, error } = tried(command);
  const add = () => {
    if (!made) return;
    useProject.getState().do([command]);
    if (group) selectMade(group.id);
    else useEditor.getState().select([]);
    onClose();
  };
  return (
    <FormDialog
      title={group ? group.name : base ? t('piles.under', { name: baseName(t, base) }) : t('piles.title')}
      description={t(group ? 'add.remake' : 'piles.description')}
      error={error}
      submit={t(group ? 'add.change' : 'add.submit')}
      isReady={!w.isWorking}
      onSubmit={add}
      onClose={onClose}
    >
      <WorkedLine
        by="piles"
        w={w}
        around={around}
        drawn={next}
        onSafety={(safety) => setChosen((s) => ({ ...s, safety }))}
        onTake={(choice) => set(pickFree(choice, w.auto))}
      />
      <ByHandLine kept={byHand} isApart={!!around && w.canWork && w.auto.length > 0} />
      <Part title={t('piles.pile')}>
        <Mat
          id="f-pile"
          label={t('piles.material')}
          kinds={['stick']}
          piles
          value={spec.material}
          onValue={(material) => material && set(pileUnder(model, find, material, spec.origin.z))}
          aside={chip('material')}
        />
        <Len
          id="f-length"
          label={t('inspect.length')}
          value={spec.length}
          min={300}
          max={60_000}
          onValue={(length) => set({ length })}
          aside={chip('length')}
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
          aside={chip('columns')}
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
