import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  act,
  baseFor,
  baseNamed,
  difference,
  newBases,
  nextBase,
  pileUnder,
  placed,
  roofBases,
  SIDES,
  SpecError,
  usualTerrace,
  vec,
  wantsOf,
  type FramingModel,
  type Group,
  type Material,
  type RoofBase,
  type Side,
  type TerraceChoice,
} from '@buildkit/framing';
import { Field } from '@/components/field';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { find, useProject } from '@/project/store';
import { useUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { useTrial } from './attempt';
import { useByHand } from './byhand';
import { ByHandLine } from './ByHandLine';
import { Choice, FormDialog, Len, Mat, Num, Part } from './form';
import { baseName, selectMade, useGroupName, wholeOf } from './selection';
import { autoOf, choiceOf, pickFree, useWorkedOut, without, type Around, type Safe } from './worked';
import { AutoChip, Chip, WorkedLine } from './WorkedLine';

type Spec = TerraceChoice & Safe;

/** Beside nothing. */
const ALONE = '';
const NEW = 'new:20-standard';
const isBoard = (m: Material) => m.kind === 'stick' && !!m.deck;

/** How high its boards come out over the ground, if they can be anywhere. */
function heightOf(model: FramingModel, base: RoofBase | null, spec: Spec, id: string): number | null {
  try {
    return placed(model, find, base, spec, id).height;
  } catch (e) {
    if (e instanceof SpecError) return null;
    throw e;
  }
}

/** A new terrace, by itself or beside something, or with `group` another one in place of one made here. */
export function TerraceDialog({ group, onClose }: { group?: Group; onClose: () => void }) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const tried = useTrial();
  const groupName = useGroupName();
  const model = useProject((s) => s.model);
  const [picked] = useState(() => {
    const { selection } = useEditor.getState();
    const next = nextBase(model, selection);
    if (next) return next;
    // anything else that is selected as a whole will do as well
    const items = model.items.filter((i) => selection.includes(i.id));
    const whole = wholeOf(items, model);
    const base = whole && !whole.made && baseNamed(model, find, whole.id);
    return base ? { ...base, name: groupName(whole) } : undefined;
  });
  const [baseKey, setBaseKey] = useState(() => (group ? ((group.made!.with.on as string | undefined) ?? ALONE) : (picked?.key ?? ALONE)));
  const bases = useMemo(() => {
    const known = roofBases(model).map((b) => ({ value: b.key, label: baseName(t, b) }));
    const other = picked && !known.some((b) => b.value === picked.key) ? [{ value: picked.key, label: picked.name }] : [];
    const fresh = newBases(vec(0, 0, 0)).some((b) => b.key === NEW) ? [{ value: NEW, label: t('terrace.newContainer') }] : [];
    return [{ value: ALONE, label: t('terrace.alone') }, ...other, ...known, ...fresh];
  }, [model, picked, t]);

  const around = useMemo((): Around | null => {
    const instead = group ? { instead: group.id } : {};
    if (baseKey === ALONE) return { model, ...instead };
    const there = baseNamed(model, find, baseKey);
    const at = there ? { model, base: there } : baseFor(model, find, baseKey, () => 'new');
    return at && { ...at, ...instead };
  }, [model, baseKey, group]);
  const base = around?.base ?? null;
  const usual = useMemo(() => usualTerrace(model, find, !!base), [model, base]);
  const [said, setSaid] = useState<Partial<Spec>>(() => (group ? choiceOf<Spec>(group.made!) : {}));
  const chosen: Spec = { ...usual, ...said };
  const w = useWorkedOut('terrace', chosen, around, group && autoOf(group.made), group?.made);
  const byHand = useByHand(group);
  const spec = w.shown;
  const put = (patch: Partial<Spec>) => setSaid((s) => ({ ...s, ...patch }));
  /** What somebody chooses stays as it is chosen. */
  const set = (patch: Partial<Spec>) => {
    put(patch);
    w.setAuto(without(w.auto, patch));
  };
  const chip = (field: string) => <AutoChip w={w} field={field} onFix={set} />;

  const options = { ...difference(usual, spec), ...w.said };
  const command = group
    ? act('remake', group.id, { ...difference(group.made!.with, spec), ...w.said, ...byHand.said })
    : act('terrace', {
        ...(base && { around: baseKey }),
        name: base ? t('terrace.nameAt', { name: baseKey === NEW ? t('role.box', { name: base.name }) : baseLabel(bases, baseKey) }) : t('terrace.name'),
        ...options,
      }); // prettier-ignore
  const { made, model: next, error } = tried(command);
  const create = () => {
    if (!made) return;
    useProject.getState().do([command]);
    if (group) selectMade(group.id);
    else useEditor.getState().select([]);
    useEditor.getState().patch({ notes: made.notes });
    onClose();
  };

  // the doorstep says how high it is, unless somebody does
  const wants = base && around ? wantsOf(around.model, find, base) : null;
  const isAtDoor = spec.height === null;
  const height = spec.height ?? (around && heightOf(around.model, base, spec, group?.id ?? 'terrace')) ?? 0;
  const name = (id: string) => u.name(find(id)!);
  const { piles, railing, steps } = spec;
  return (
    <FormDialog
      title={group ? group.name : t('terrace.title')}
      description={t(group ? 'add.remake' : 'terrace.description')}
      error={error}
      submit={t(group ? 'add.change' : 'terrace.submit')}
      isReady={!w.isWorking}
      onSubmit={create}
      onClose={onClose}
    >
      <Part title={t('terrace.place')}>
        {!group && <Choice id="t-around" label={t('terrace.around')} value={baseKey} onValue={setBaseKey} options={bases} />}
        {base ? (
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
                  {s === 'right' && !!wants?.free.length && (
                    <span className="text-[0.625rem] font-normal text-muted-foreground">{t('terrace.doors')}</span>
                  )}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Field>
        ) : (
          !spec.outline && (
            <Len
              id="t-length"
              label={t('terrace.length')}
              value={spec.length}
              min={600}
              max={60_000}
              onValue={(length) => put({ length })}
            />
          )
        )}
        {!(spec.outline && !base) && (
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
      <WorkedLine
        by="terrace"
        w={w}
        around={around}
        drawn={next}
        onSafety={(safety) => put({ safety })}
        onTake={(choice) => set(pickFree(choice, w.auto))}
      />
      <ByHandLine kept={byHand} isApart={!!around && w.canWork && w.auto.length > 0} />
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
      <Part title={t('terrace.frame')} note={name(spec.joist)}>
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
        <Len
          id="t-bay"
          label={t('terrace.bay')}
          value={spec.bay}
          min={300}
          max={6000}
          onValue={(bay) => set({ bay })}
          aside={chip('bay')}
        />
      </Part>
      <Part title={t('terrace.pile')} note={name(piles.material)}>
        <Mat
          id="t-pile"
          label={t('terrace.pile')}
          kinds={['stick']}
          piles
          value={piles.material}
          onValue={(id) => id && set({ piles: pileUnder(model, find, id, height) })}
          aside={chip('piles')}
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
    </FormDialog>
  );
}
const baseLabel = (all: readonly { readonly value: string; readonly label: string }[], key: string): string =>
  all.find((b) => b.value === key)?.label ?? '';
