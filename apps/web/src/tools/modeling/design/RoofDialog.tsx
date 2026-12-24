import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  act,
  baseFor,
  difference,
  facingOf,
  mirroredPlace,
  newBases,
  nextBase,
  pileUnder,
  roofBases,
  roofOn,
  usualRoof,
  vec,
  warmRoof,
  type Group,
  type RoofChoice,
  type RoofShape,
} from '@buildkit/framing';
import { Switch } from '@/components/ui/switch';
import { useUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { find, useProject } from '@/project/store';
import { useAlong } from './along';
import { useTrial } from './attempt';
import { HeatLine } from '../heat/HeatLine';
import { Coats } from './Coats';
import { Choice, FormDialog, Len, Mat, Num, Part } from './form';
import { autoOf, choiceOf, pickFree, useWorkedOut, without, type Around, type Safe } from './worked';
import { ByHandLine } from './ByHandLine';
import { useByHand } from './byhand';
import { AutoChip, WorkedLine } from './WorkedLine';
import { baseName, selectMade } from './selection';

type Spec = RoofChoice & Safe & { readonly ground?: number | null };

const OPPOSITE = { back: 'front', front: 'back' } as const;

/** Several things could carry the roof, and none is selected. */
const UNSAID = '';

/** What was chosen for the last roof, so changing one number does not mean typing them all again. */
let remembered: { preset: unknown; said: Partial<Spec>; auto: readonly string[] } | null = null;

/** A new roof, or with `group` another one in place of one made here. */
export function RoofDialog({ group, onClose }: { group?: Group; onClose: () => void }) {
  const { t } = useTranslation('framing');
  const tried = useTrial();
  const u = useUnits();
  const model = useProject((s) => s.model);
  const { preset } = model;
  const usual = useMemo(() => usualRoof(model, find), [model]);
  const bases = useMemo(
    () => [
      ...roofBases(model).map((b) => ({ ...b, name: baseName(t, b) })),
      ...newBases(vec(0, 0, 0)).map((b) => ({
        ...b,
        name: t('roof.newContainer', { type: b.type, height: t(`container.heights.${b.height}`) }),
      })),
    ],
    [model, t],
  );
  const madeOn = (key: string) => (group ?? model.groups.find((g) => g.id === `roof-${key}`))?.made;
  const [baseKey, setBaseKey] = useState(() => {
    if (group) return group.made!.with.on as string;
    const next = nextBase(model, useEditor.getState().selection);
    return next?.key ?? (roofBases(model).length ? UNSAID : 'new:20-standard');
  });
  const [kept] = useState(() => (remembered?.preset === preset ? remembered : null));
  const [there] = useState(() => madeOn(baseKey));
  const [chosen, setChosen] = useState<Spec>(() => (there ? (choiceOf(there) as Spec) : { ...usual, ...kept?.said }));
  const isUnsaid = baseKey === UNSAID;
  const base = bases.find((b) => b.key === baseKey) ?? bases[0]!;
  const old = group || isUnsaid ? undefined : model.groups.find((g) => g.id === `roof-${base.key}`);
  const [replace, setReplace] = useState(true);
  const instead = group?.id ?? (replace ? old?.id : undefined);
  const around = useMemo((): Around | null => {
    const at = isUnsaid ? null : baseFor(model, find, baseKey, () => 'new');
    return at && { ...at, ...(instead && { instead }) };
  }, [model, baseKey, isUnsaid, instead]);
  const w = useWorkedOut('roof', chosen, around, there ? autoOf(there) : kept?.auto, group?.made);
  const byHand = useByHand(group);
  const spec = w.shown;
  const stands = facingOf(spec.place);
  const isAbout = stands.turn === 2;
  /** Its back is over the front of what it is on, and its right over the left. */
  const isFlipped = stands.mirror !== isAbout;
  const other = spec.right ?? spec.sides;
  const [left, right] = isAbout ? [other, spec.sides] : [spec.sides, other];
  const put = (patch: Partial<Spec>) => setChosen((s) => ({ ...s, ...patch }));
  /** What somebody chooses stays as it is chosen. */
  const set = (patch: Partial<Spec>) => {
    put(patch);
    w.setAuto(without(w.auto, patch));
  };
  const setEdges = (l: number, r: number) => {
    const [sides, end] = isAbout ? [r, l] : [l, r];
    set({ sides, right: end === sides ? null : end });
  };
  const chip = (field: string) => <AutoChip w={w} field={field} onFix={set} />;

  const full = roofOn(base, spec, spec.ground);
  const mounted = !!base.clampable;
  const beside = mounted && spec.mountBy === 'posts';
  const name = t('roof.name', { name: base.name });
  // rooms can only go up to the roof of a house, and then there is no ceiling between them
  const house = model.groups.find((g) => g.id === base.key && g.made?.by === 'house');
  const isWarm = !!spec.inside?.length;
  const opened = house && isWarm && house.made!.with.ceiling ? [act('remake', house.id, { ceiling: null })] : [];
  const setWarm = (next: boolean) => put(next ? warmRoof(model) : { inside: [], insulation: usual.insulation });
  const command = group
    ? act('remake', group.id, {
        ...difference(group.made!.with, spec),
        ...(!spec.place && !!group.made!.with.place && { place: null }),
        ...w.said,
        ...byHand.said,
      })
    : act('roof', { on: base.key, name, ...difference(usual, spec), ...w.said, ...(old && !replace && { keep: true }) });
  const { made, model: next, error } = isUnsaid ? { made: null, model: null, error: t('roof.sayBase') } : tried(...opened, command);

  const commands = [...opened, command];
  const along = useAlong(commands, w);
  const create = () => {
    if (!made) return;
    if (!group) remembered = { preset, said: difference(usual, chosen), auto: w.auto };
    useProject.getState().do(along.along?.commands ?? commands);
    if (group) selectMade(group.id);
    else useEditor.getState().select([]);
    useEditor.getState().patch({ notes: made.notes });
    onClose();
  };

  const none = t('none');
  const named = (id: string | null | undefined) => (id ? u.name(find(id)!) : none);
  const single = spec.shape !== 'gable';
  const canopy = spec.shape === 'canopy';
  const pile = spec.piles ?? null;
  return (
    <FormDialog
      title={group ? group.name : t('roof.title')}
      description={t(group ? 'add.remake' : 'roof.description')}
      error={error}
      submit={t(group ? 'add.change' : 'roof.submit')}
      isReady={!w.isWorking && !along.isWorking}
      onSubmit={create}
      onClose={onClose}
    >
      <Part title={t('roof.part.shape')}>
        {!group && (
          <Choice
            id="r-base"
            label={t('roof.base')}
            value={baseKey}
            onValue={setBaseKey}
            options={[
              ...(isUnsaid ? [{ value: UNSAID, label: t('roof.choose') }] : []),
              ...bases.map((b) => ({ value: b.key, label: b.name })),
            ]}
          />
        )}
        <Choice<RoofShape>
          id="r-shape"
          label={t('roof.shape')}
          value={spec.shape}
          onValue={(shape) => set({ shape })}
          options={(['canopy', 'mono', 'gable'] as const).map((s) => ({ value: s, label: t(`roof.shapes.${s}`) }))}
        />
        {base.clampable && (
          <div className="sm:col-span-2">
            <Choice
              id="r-mount"
              label={t('roof.mount')}
              value={spec.mountBy}
              onValue={(mountBy) => set({ mountBy })}
              options={(['top', 'posts'] as const).map((v) => ({ value: v, label: t(`roof.mounts.${v}`) }))}
            />
          </div>
        )}
        <Num id="r-pitch" label={t('roof.pitch')} value={spec.pitch} min={1} max={60} onValue={(pitch) => set({ pitch })} />
        <Len id="r-raise" label={t('roof.raise')} value={spec.raise ?? 0} max={10_000} onValue={(raise) => set({ raise })} />
        {canopy && stands.turn % 2 === 0 && (
          <Choice
            id="r-canopy-side"
            label={t('roof.canopySide')}
            value={isFlipped ? 'front' : 'back'}
            onValue={(side) => (side === 'front') !== isFlipped && set({ place: mirroredPlace(spec.place) })}
            options={(['back', 'front'] as const).map((s) => ({ value: s, label: t(`roof.canopySides.${s}`) }))}
          />
        )}
        {single && (
          <Choice
            id="r-fall"
            label={t('roof.fall')}
            value={!canopy && isFlipped ? OPPOSITE[spec.fall] : spec.fall}
            onValue={(fall) => set({ fall: !canopy && isFlipped ? OPPOSITE[fall] : fall })}
            options={(['back', 'front'] as const).map((f) => ({ value: f, label: t(`roof.falls.${canopy ? 'canopy' : 'mono'}.${f}`) }))}
          />
        )}
        {spec.shape === 'canopy' && (
          <Len
            id="r-span"
            label={t('roof.canopySpan')}
            value={spec.canopySpan}
            min={300}
            max={12_000}
            onValue={(canopySpan) => set({ canopySpan })}
          />
        )}
      </Part>
      {(!!spec.place?.shift || stands.turn % 2 > 0) && (
        <p className="text-sm text-muted-foreground">
          {t('roof.moved')}{' '}
          <button
            type="button"
            className="font-medium text-foreground underline underline-offset-2"
            onClick={() => set({ place: undefined })}
          >
            {t('roof.putBack')}
          </button>
        </p>
      )}
      <WorkedLine
        by="roof"
        w={w}
        around={around}
        drawn={next}
        along={along}
        onSafety={(safety) => put({ safety })}
        onTake={(choice) => set(pickFree(choice, w.auto))}
      />
      <ByHandLine kept={byHand} isApart={!!around && w.canWork && w.auto.length > 0} />
      {house && (
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm font-medium">
            <Switch checked={isWarm} onCheckedChange={setWarm} /> {t('roof.warm')}
          </label>
          {opened.length > 0 && <p className="text-xs text-muted-foreground">{t('roof.warmHint')}</p>}
          {isWarm && <HeatLine model={next} house={house.id} />}
        </div>
      )}
      <Part title={t('roof.part.edges')} note={[left, right, spec.eaves].map((v) => u.len(v)).join(', ')}>
        <Len id="r-left" label={t('roof.left')} value={left} max={2000} onValue={(v) => setEdges(v, right)} />
        <Len id="r-right" label={t('roof.right')} value={right} max={2000} onValue={(v) => setEdges(left, v)} />
        <Len id="r-eaves" label={t('roof.eaves')} value={spec.eaves} max={2000} onValue={(eaves) => set({ eaves })} />
      </Part>
      <Part title={t('roof.part.frame')} note={named(spec.rafter)}>
        <Mat
          id="r-rafter"
          label={t('roof.rafter')}
          kinds={['stick']}
          value={spec.rafter}
          onValue={(v) => v && set({ rafter: v })}
          aside={chip('rafter')}
        />
        <Len
          id="r-rafter-step"
          label={t('roof.rafterSpacing')}
          value={spec.rafterSpacing}
          min={100}
          max={3000}
          onValue={(rafterSpacing) => set({ rafterSpacing })}
          aside={chip('rafterSpacing')}
        />
        <Mat
          id="r-beam"
          label={t('roof.beam')}
          kinds={['stick']}
          value={full.beam}
          none={canopy || mounted ? undefined : t('roof.noBeam')}
          onValue={(beam) => set({ beam })}
          aside={chip('beam')}
        />
        <Mat
          id="r-post"
          label={t(beside ? 'roof.longPost' : 'roof.post')}
          kinds={['stick']}
          value={full.post}
          onValue={(v) => v && set(beside ? { longPost: v } : { post: v })}
          aside={chip(beside ? 'longPost' : 'post')}
        />
        <Len
          id="r-post-step"
          label={t('roof.postSpacing')}
          value={spec.postSpacing}
          min={200}
          max={12_000}
          onValue={(postSpacing) => set({ postSpacing })}
          aside={chip('postSpacing')}
        />
        {!mounted && (
          <Len
            id="r-inset"
            label={t('roof.inset')}
            value={spec.inset ?? (find(spec.beam ?? spec.rafter) as { width: number }).width / 2}
            max={3000}
            onValue={(inset) => set({ inset })}
          />
        )}
        {spec.shape === 'canopy' && (
          <Choice
            id="r-run"
            label={t('roof.rafterRun')}
            value={spec.rafterRun}
            onValue={(rafterRun) => set({ rafterRun })}
            options={(['continuous', 'split'] as const).map((v) => ({ value: v, label: t(`roof.rafterRuns.${v}`) }))}
          />
        )}
        {spec.shape === 'gable' && (
          <>
            <Mat
              id="r-ridge"
              label={t('roof.ridge')}
              kinds={['stick']}
              value={spec.ridge}
              none={none}
              onValue={(ridge) => set({ ridge })}
            />
            <Mat id="r-tie" label={t('roof.tie')} kinds={['stick']} value={spec.tie} none={none} onValue={(tie) => set({ tie })} />
          </>
        )}
      </Part>
      {(beside || canopy) && (
        <Part title={t('roof.part.ground')} note={named(pile?.material)}>
          <Len
            id="r-ground"
            label={t('roof.ground')}
            value={full.ground}
            min={-100_000}
            max={100_000}
            onValue={(ground) => set({ ground })}
          />
          <Mat
            id="r-pile"
            label={t('roof.piles')}
            kinds={['stick']}
            piles
            value={pile?.material ?? null}
            none={t('none')}
            onValue={(id) => set({ piles: id ? pileUnder(model, find, id) : null })}
            aside={chip('piles')}
          />
          {pile && (
            <Len
              id="r-pile-length"
              label={t('roof.pileLength')}
              value={pile.length}
              min={300}
              max={60_000}
              onValue={(length) => set({ piles: { ...pile, length } })}
            />
          )}
        </Part>
      )}
      <Part title={t('roof.part.layers')} note={named(spec.covering)}>
        <Mat
          id="r-covering"
          label={t('roof.covering')}
          kinds={['cover', 'roll']}
          value={spec.covering}
          none={none}
          onValue={(covering) => set({ covering })}
        />
        <Mat
          id="r-fascia"
          label={t('roof.fascia')}
          kinds={['stick']}
          value={spec.fascia}
          none={none}
          onValue={(fascia) => set({ fascia })}
        />
        <Mat
          id="r-batten"
          label={t('roof.batten')}
          kinds={['stick']}
          value={spec.batten}
          none={none}
          onValue={(batten) => set({ batten })}
          aside={chip('batten')}
        />
        <Len
          id="r-batten-step"
          label={t('roof.battenSpacing')}
          value={spec.battenSpacing}
          min={50}
          max={2000}
          onValue={(battenSpacing) => set({ battenSpacing })}
        />
        <Mat
          id="r-counter"
          label={t('roof.counterBatten')}
          kinds={['stick']}
          value={spec.counterBatten}
          none={none}
          onValue={(counterBatten) => set({ counterBatten })}
        />
        <Mat
          id="r-membrane"
          label={t('roof.membrane')}
          kinds={['roll']}
          value={spec.membrane}
          none={none}
          onValue={(membrane) => set({ membrane })}
        />
        <Mat
          id="r-sheathing"
          label={t('roof.sheathing')}
          kinds={['sheet']}
          value={spec.sheathing}
          none={none}
          onValue={(sheathing) => set({ sheathing })}
        />
        <Mat
          id="r-insulation"
          label={t('roof.insulation')}
          kinds={['slab']}
          value={spec.insulation}
          none={none}
          onValue={(insulation) => set({ insulation })}
        />
        {isWarm && <Coats title={t('roof.inside')} coats={spec.inside} onValue={(inside) => set({ inside })} />}
      </Part>
      {old && (
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={replace} onCheckedChange={setReplace} /> {t('roof.replace', { name: old.name })}
        </label>
      )}
    </FormDialog>
  );
}
