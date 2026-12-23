import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { act, at, difference, LOOP_KINDS, type Group, type LoopKind, type LoopSpec } from '@buildkit/framing';
import { Button } from '@/components/ui/button';
import { fmt } from '@/lib/format';
import { find, history, useProject } from '@/project/store';
import { heatIn, useHeatUnits } from '../heat/report';
import { useEditor } from '../model/editor';
import { useTrial } from './attempt';
import { Choice, FormDialog, Len, Mat, Num, Part } from './form';

/** What the command makes when only the kind is said: as long as the house needs. */
const usualOf = (kind: LoopKind): LoopSpec => {
  const { state } = history.do(useProject.getState().log, [act('loop', { kind })]);
  return state.model.groups.find((g) => g.made?.by === 'loop')!.made!.with as unknown as LoopSpec;
};

/** Pipes in the ground for a heat pump; with `group` other ones in place of those that are there. */
export function LoopDialog({ group, onClose }: { group?: Group; onClose: () => void }) {
  const { t } = useTranslation('framing');
  const tried = useTrial();
  const [spec, setSpec] = useState<LoopSpec>(() => (group?.made?.with as unknown as LoopSpec | undefined) ?? usualOf('holes'));
  const set = (patch: Partial<LoopSpec>) => setSpec((s) => ({ ...s, ...patch }));
  const refit = (kind: LoopKind) => setSpec({ ...usualOf(kind), origin: spec.origin });
  const { origin, ...said } = difference(usualOf(spec.kind), spec) as Partial<LoopSpec>;
  const command = act('loop', {
    kind: spec.kind,
    name: group?.name ?? t('loop.title'),
    ...said,
    ...(origin && { at: at(origin) }),
  });
  const { made, model, error } = tried(command);
  const r = model && heatIn(model);
  const heat = r && typeof r !== 'string' ? r : null;
  const units = useHeatUnits(heat?.code ?? null);
  const add = () => {
    if (!made) return;
    useProject.getState().do([command]);
    useEditor.getState().select([]);
    onClose();
  };
  const len = (k: 'deep' | 'apart' | 'length' | 'width' | 'step' | 'depth', min: number, max: number) => (
    <Len id={`g-${k}`} label={t(`loop.${k}`)} value={spec[k]} min={min} max={max} onValue={(v) => set({ [k]: v })} />
  );
  return (
    <FormDialog
      title={group ? group.name : t('loop.title')}
      description={t(group ? 'add.remake' : 'loop.description')}
      error={error}
      submit={t(group ? 'add.change' : 'add.submit')}
      onSubmit={add}
      onClose={onClose}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Choice
          id="g-kind"
          label={t('loop.kind')}
          value={spec.kind}
          onValue={refit}
          options={LOOP_KINDS.map((k) => ({ value: k, label: t(`loop.kinds.${k}`) }))}
        />
        {spec.kind === 'holes' ? (
          <>
            <Num
              id="g-holes"
              label={t('loop.holes')}
              value={spec.holes}
              min={1}
              max={60}
              digits={0}
              onValue={(v) => set({ holes: Math.round(v) })}
            />
            {len('deep', 10_000, 300_000)}
            {len('apart', 3000, 50_000)}
          </>
        ) : (
          <>
            {len('length', 2000, 200_000)}
            {len('width', 1000, 200_000)}
            {len('step', 300, 5000)}
          </>
        )}
        {len('depth', 300, 5000)}
      </div>
      {heat?.ground && (
        <div className="flex flex-wrap items-center gap-3">
          <p className={`min-w-0 flex-1 text-sm ${heat.ground.ok ? '' : 'font-medium text-err'}`} aria-live="polite">
            {t('loop.result', {
              factor: fmt(heat.ground.last.whole, 1),
              coldest: units.temp(heat.ground.coldest),
              least: units.temp(heat.ground.least),
            })}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => refit(spec.kind)}>
            {t('loop.fit')}
          </Button>
        </div>
      )}
      <Part title={t('loop.more')} note="">
        <Mat
          id="g-pipe"
          label={t('loop.pipe')}
          kinds={['stick']}
          only={(m) => m.kind === 'stick' && !!m.coil && m.width >= 25}
          value={spec.pipe}
          onValue={(pipe) => pipe && find(pipe) && set({ pipe })}
        />
        {(['x', 'y'] as const).map((k) => (
          <Len
            key={k}
            id={`g-${k}`}
            label={t('loop.at', { axis: k.toUpperCase() })}
            value={spec.origin[k]}
            min={-500_000}
            max={500_000}
            onValue={(v) => set({ origin: { ...spec.origin, [k]: v } })}
          />
        ))}
      </Part>
    </FormDialog>
  );
}
