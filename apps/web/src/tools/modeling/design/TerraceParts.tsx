import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { isPad, pileUnder, regionOf, SIDES, usualPad, type Material, type Side, type TerraceChoice, type Wants } from '@buildkit/framing';
import { Field } from '@/components/field';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { find, useProject } from '@/project/store';
import { usePreset, useUnits } from '../model/derived';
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
  whole,
  children,
}: Chosen & {
  wants: Wants | null;
  height: number;
  /** From corner to corner, where it is on one side. */ whole: number | null;
  children: ReactNode;
}) {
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
            onValueChange={(on) => put({ sides: SIDES.filter((s) => on.includes(s)), startGap: 0, endGap: 0 })}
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
      {!!wants && whole !== null && <PartOfSide spec={spec} onValue={put} side={spec.sides[0]!} whole={whole} />}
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
      <TerraceStands spec={spec} onValue={put} height={height} />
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

/** The sides at both ends of one, as they are read from left to right, and whether a deck begins at the first of them. */
const ENDS = {
  front: { ends: ['left', 'right'], isBegun: true },
  back: { ends: ['left', 'right'], isBegun: false },
  right: { ends: ['front', 'back'], isBegun: true },
  left: { ends: ['front', 'back'], isBegun: false },
} as const satisfies Record<Side, { readonly ends: readonly [Side, Side]; readonly isBegun: boolean }>;
type Where = Side | 'middle';

/** How much of a side it takes and, when that is not all of it, where. */
function PartOfSide({ spec, onValue: put, side, whole }: Chosen & { side: Side; whole: number }) {
  const { t } = useTranslation('framing');
  const { ends, isBegun } = ENDS[side];
  const gaps = [spec.startGap ?? 0, spec.endGap ?? 0];
  const [low, high] = (isBegun ? gaps : [...gaps].reverse()) as [number, number];
  const left = low + high;
  const isWhole = Math.abs(left) < 1;
  const at: Where | '' = Math.abs(low) < 1 ? ends[0] : Math.abs(high) < 1 ? ends[1] : Math.abs(low - high) < 1 ? 'middle' : '';
  const set = (first: number, second: number) => {
    const [startGap, endGap] = isBegun ? [first, second] : [second, first];
    put({ startGap, endGap });
  };
  /** As much of it left over, at the other end, at both, or where it is by hand. */
  const leave = (over: number, where: Where | '') => {
    if (where === ends[1]) set(over, 0);
    else if (where === 'middle') set(over / 2, over / 2);
    else if (where) set(0, over);
    else set(low, over - low);
  };
  return (
    <>
      <Len
        id="t-length"
        label={t('terrace.length')}
        value={whole - left}
        min={600}
        max={whole + 10_000}
        onValue={(length) => Math.abs(length - whole + left) > 0.5 && leave(whole - length, at)}
      />
      {!isWhole && (
        <Field label={t('terrace.where')}>
          <ToggleGroup
            type="single"
            variant="outline"
            className="w-full"
            aria-label={t('terrace.where')}
            value={at}
            onValueChange={(v) => v && leave(left, v as Where)}
          >
            {[ends[0], 'middle' as const, ends[1]].map((v) => (
              <ToggleGroupItem key={v} value={v} className="min-w-0 flex-1 px-1">
                {v === 'middle' ? t('terrace.middle') : t(`terrace.side.${v}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>
      )}
    </>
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

/** Piles in the ground, or slabs that lie on it. */
export function TerraceStands({ spec: { piles }, onValue: put, height }: Chosen & { height: number }) {
  const { t } = useTranslation('framing');
  const model = useProject((s) => s.model);
  const { defaults } = usePreset();
  const now = isPad(find(piles.material)) ? 'pads' : 'piles';
  const take = (v: string) => {
    if (v && v !== now) put({ piles: pileUnder(model, find, v === 'pads' ? usualPad(regionOf(model)) : defaults.pile, height) });
  };
  return (
    <Field label={t('terrace.standsOn')}>
      <ToggleGroup type="single" variant="outline" className="w-full" aria-label={t('terrace.standsOn')} value={now} onValueChange={take}>
        {(['piles', 'pads'] as const).map((v) => (
          <ToggleGroupItem key={v} value={v} className="min-w-0 flex-1 px-1">
            {t(`terrace.on.${v}`)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Field>
  );
}

export function TerracePiles({ spec: { piles }, onValue: set, w, height }: Sized & { height: number }) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const model = useProject((s) => s.model);
  const material = find(piles.material)!;
  const label = t(isPad(material) ? 'terrace.pad' : 'terrace.pile');
  return (
    <Part title={label} note={u.name(material)}>
      <Mat
        id="t-pile"
        label={label}
        kinds={['stick']}
        piles
        value={piles.material}
        onValue={(id) => id && set({ piles: pileUnder(model, find, id, height) })}
        aside={<AutoChip w={w} field="piles" onFix={set} />}
      />
      {!isPad(material) && (
        <Len
          id="t-pile-length"
          label={t('terrace.pileLength')}
          value={piles.length}
          min={300}
          max={60_000}
          onValue={(length) => set({ piles: { ...piles, length } })}
        />
      )}
    </Part>
  );
}
