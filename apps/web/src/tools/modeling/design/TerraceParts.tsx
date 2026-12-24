import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { pileUnder, SIDES, type Material, type Side, type TerraceChoice, type Wants } from '@buildkit/framing';
import { Field } from '@/components/field';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { find, useProject } from '@/project/store';
import { useUnits } from '../model/derived';
import { Choice, Len, Mat, Num, Part } from './form';
import type { Safe, WorkedOut } from './worked';
import { AutoChip, Chip } from './WorkedLine';

export type TerraceSpec = TerraceChoice & Safe;
interface Chosen {
  readonly spec: TerraceSpec;
  readonly onValue: (patch: Partial<TerraceSpec>) => void;
}
/** Of sizes that can be worked out. */
interface Sized extends Chosen {
  readonly w: WorkedOut<TerraceSpec>;
}

const isBoard = (m: Material) => m.kind === 'stick' && !!m.deck;

/** Where it is and how large, with `wants` of what it goes round, if of anything. */
export function TerracePlace({
  spec,
  onValue: put,
  wants,
  height,
  children,
}: Chosen & { wants: Wants | null; height: number; children: ReactNode }) {
  const { t } = useTranslation('framing');
  // the doorstep says how high it is, unless somebody does
  const isAtDoor = spec.height === null;
  return (
    <Part title={t('terrace.place')}>
      {children}
      {wants ? (
        <Field label={t('terrace.sides')}>
          <ToggleGroup
            type="multiple"
            variant="outline"
            className="w-full"
            aria-label={t('terrace.sides')}
            value={[...spec.sides]}
            onValueChange={(on) => put({ sides: SIDES.filter((s) => on.includes(s)) })}
          >
            {SIDES.map((s: Side) => (
              <ToggleGroupItem key={s} value={s} className="min-w-0 flex-1 flex-col gap-0 px-1 leading-tight">
                {t(`terrace.side.${s}`)}
                {s === 'right' && wants.free.length > 0 && (
                  <span className="text-[0.625rem] font-normal text-muted-foreground">{t('terrace.doors')}</span>
                )}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>
      ) : (
        !spec.outline && (
          <Len id="t-length" label={t('terrace.length')} value={spec.length} min={600} max={60_000} onValue={(length) => put({ length })} />
        )
      )}
      {(!!wants || !spec.outline) && (
        <Len id="t-width" label={t('terrace.width')} value={spec.width} min={600} max={20_000} onValue={(width) => put({ width })} />
      )}
      <Len
        id="t-height"
        label={t('terrace.height')}
        value={height}
        min={100}
        max={6000}
        onValue={(v) => Math.abs(v - height) > 0.5 && put({ height: v })}
        aside={
          wants?.level !== undefined && (
            <Chip
              isOn={isAtDoor}
              title={t(isAtDoor ? 'terrace.isLevel' : 'terrace.makeLevel')}
              onToggle={() => put({ height: isAtDoor ? height : null })}
            />
          )
        }
      />
      <Mat
        id="t-decking"
        label={t('terrace.decking')}
        kinds={['stick']}
        only={isBoard}
        value={spec.decking}
        onValue={(decking) => decking && put({ decking })}
      />
    </Part>
  );
}

/** Stairs and a railing. */
export function TerraceMore({ spec: { railing, steps }, onValue: put }: Chosen) {
  const { t } = useTranslation('framing');
  return (
    <Part
      title={t('terrace.more')}
      note={[t(`terrace.railings.${railing === null ? 'auto' : railing ? 'yes' : 'no'}`), typeof steps === 'string' ? t(`terrace.side.${steps}`) : t(`terrace.stairs.${steps === false ? 'no' : 'auto'}`)].join(' · ')} // prettier-ignore
    >
      <Choice
        id="t-railing"
        label={t('terrace.railing')}
        value={railing === null ? 'auto' : railing ? 'yes' : 'no'}
        onValue={(v) => put({ railing: v === 'auto' ? null : v === 'yes' })}
        options={(['auto', 'yes', 'no'] as const).map((v) => ({ value: v, label: t(`terrace.railings.${v}`) }))}
      />
      <Choice<Side | 'auto' | 'no'>
        id="t-steps"
        label={t('terrace.steps')}
        value={typeof steps === 'string' ? steps : steps === false ? 'no' : 'auto'}
        onValue={(v) => put({ steps: v === 'auto' ? null : v === 'no' ? false : v })}
        options={[
          { value: 'auto', label: t('terrace.stairs.auto') },
          ...SIDES.map((s) => ({ value: s, label: t(`terrace.side.${s}`) })),
          { value: 'no', label: t('terrace.stairs.no') },
        ]}
      />
    </Part>
  );
}

export function TerraceFrame({ spec, onValue: set, w }: Sized) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const chip = (field: string) => <AutoChip w={w} field={field} onFix={set} />;
  return (
    <Part title={t('terrace.frame')} note={u.name(find(spec.joist)!)}>
      <Mat
        id="t-joist"
        label={t('terrace.joist')}
        kinds={['stick']}
        value={spec.joist}
        onValue={(v) => v && set({ joist: v })}
        aside={chip('joist')}
      />
      <Len
        id="t-joist-step"
        label={t('terrace.joistSpacing')}
        value={spec.joistSpacing}
        min={100}
        max={1000}
        onValue={(joistSpacing) => set({ joistSpacing })}
        aside={chip('joistSpacing')}
      />
      <Mat
        id="t-beam"
        label={t('terrace.beam')}
        kinds={['stick']}
        value={spec.beam}
        onValue={(v) => v && set({ beam: v })}
        aside={chip('beam')}
      />
      <Num
        id="t-plies"
        label={t('terrace.plies')}
        value={spec.plies}
        min={1}
        max={4}
        digits={0}
        onValue={(plies) => set({ plies })}
        aside={chip('plies')}
      />
      <Num
        id="t-beams"
        label={t('terrace.beams')}
        value={spec.beams}
        min={2}
        max={40}
        digits={0}
        onValue={(beams) => set({ beams })}
        aside={chip('beams')}
      />
      <Len id="t-bay" label={t('terrace.bay')} value={spec.bay} min={300} max={6000} onValue={(bay) => set({ bay })} aside={chip('bay')} />
    </Part>
  );
}

export function TerracePiles({ spec: { piles }, onValue: set, w, height }: Sized & { height: number }) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const model = useProject((s) => s.model);
  return (
    <Part title={t('terrace.pile')} note={u.name(find(piles.material)!)}>
      <Mat
        id="t-pile"
        label={t('terrace.pile')}
        kinds={['stick']}
        piles
        value={piles.material}
        onValue={(id) => id && set({ piles: pileUnder(model, find, id, height) })}
        aside={<AutoChip w={w} field="piles" onFix={set} />}
      />
      <Len
        id="t-pile-length"
        label={t('terrace.pileLength')}
        value={piles.length}
        min={300}
        max={60_000}
        onValue={(length) => set({ piles: { ...piles, length } })}
      />
    </Part>
  );
}
