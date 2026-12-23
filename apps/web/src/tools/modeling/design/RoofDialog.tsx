import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  containerBox,
  footprintOf,
  generateRoof,
  presetOf,
  type Box,
  type ContainerHeight,
  type Footprint,
  type FramingModel,
  type Note,
  type RoofShape,
  type RoofSpec,
} from '@buildkit/framing';
import { CONTAINER_TYPES, type ContainerType } from '@buildkit/pile-field';
import { Switch } from '@/components/ui/switch';
import { uid } from '@/lib/id';
import { useEditor } from '../model/editor';
import { find, useFraming } from '../model/store';
import { NotStructural } from '../ui';
import { freeSpot, roundFor } from './start';
import { Choice, FormDialog, Len, Mat, Num, Part } from './form';
import { useAttempt } from './attempt';

type Spec = Omit<RoofSpec, 'base' | 'ground'>;

/** Starting values: the preset's usual sections; angles and spans are only a place to start from. */
function startSpec(preset: FramingModel['preset']): Spec {
  const { defaults: d, units } = presetOf(preset);
  const round = roundFor(units);
  return {
    shape: 'canopy',
    pitch: 10,
    fall: 'back',
    canopySpan: 2438, // equal to the span over the container
    inset: null,
    eaves: round(300),
    sides: round(300),
    rafter: d.rafter,
    rafterSpacing: d.rafterSpacing,
    rafterRun: 'continuous',
    beam: d.beam,
    post: d.post,
    postSpacing: round(2100),
    ridge: d.rafter,
    tie: d.rafter,
    counterBatten: d.counterBatten,
    batten: d.batten,
    battenSpacing: d.battenSpacing,
    sheathing: null,
    membrane: d.membrane,
    insulation: null,
    fascia: d.fascia,
    covering: d.covering,
  };
}

/** The last roof made, so changing one number does not mean typing them all again. */
let remembered: { preset: FramingModel['preset']; spec: Spec } | null = null;

interface Base {
  readonly key: string;
  readonly name: string;
  readonly footprint: Footprint;
  /** A container still to be added along with the roof. */
  readonly box?: Box;
}

const NEW = 'new:';

function basesOf(model: FramingModel, newContainer: (type: ContainerType, height: ContainerHeight) => string): Base[] {
  const boxes = model.items.filter((i): i is Box => i.kind === 'box');
  const count = new Map<string, number>();
  const made = [
    ...boxes.map((b) => {
      const n = (count.get(b.name) ?? 0) + 1;
      count.set(b.name, n);
      return { key: b.id, name: n > 1 ? `${b.name} (${n})` : b.name, footprint: footprintOf(b) };
    }),
    ...model.groups.flatMap((g) => (g.footprint ? [{ key: g.id, name: g.name, footprint: g.footprint }] : [])),
  ];
  const spot = freeSpot(model.items);
  const fresh = CONTAINER_TYPES.flatMap((type) =>
    (['standard', 'high'] as const).map((height) => {
      const key = `${NEW}${type}-${height}`;
      const box = containerBox(key, type, height, spot);
      return { key, name: newContainer(type, height), footprint: footprintOf(box), box };
    }),
  );
  return [...made, ...fresh];
}

export function RoofDialog({ onClose, onNotes }: { onClose: () => void; onNotes: (n: readonly Note[]) => void }) {
  const { t } = useTranslation('framing');
  const attempt = useAttempt();
  const model = useFraming((s) => s.model);
  const { preset } = model;
  const [spec, setSpec] = useState<Spec>(() => (remembered?.preset === preset ? remembered.spec : startSpec(preset)));
  const bases = useMemo(
    () => basesOf(model, (type, height) => t('roof.newContainer', { type, height: t(`container.heights.${height}`) })),
    [model, t],
  );
  const [baseKey, setBaseKey] = useState(() => (bases.find((b) => !b.box) ?? bases.find((b) => b.key === `${NEW}20-standard`)!).key);
  const base = bases.find((b) => b.key === baseKey) ?? bases[0]!;
  const old = model.groups.find((g) => g.id === `roof-${base.key}`);
  const [replace, setReplace] = useState(true);
  const set = (patch: Partial<Spec>) => setSpec((s) => ({ ...s, ...patch }));

  const boxId = useMemo(() => uid('b'), []);
  const target = base.box ? boxId : base.key;
  // one roof per base keeps its id, so making it again replaces it
  const group = old && !replace ? uid('roof-') : `roof-${target}`;
  const full: RoofSpec = { ...spec, base: base.footprint, ground: base.footprint.origin.z };
  const made = attempt(() => generateRoof(full, find, group, t('roof.name', { name: base.name })));

  const create = () => {
    if (!made.value) return;
    remembered = { preset, spec };
    const extra = base.box ? [{ ...base.box, id: boxId }] : [];
    const name = base.box ? t('roof.name', { name: base.box.name }) : made.value.group.name;
    useFraming.getState().addGenerated({ ...made.value, group: { ...made.value.group, name } }, extra, old && replace ? old.id : null);
    useEditor.getState().select([]);
    onNotes(made.value.notes);
    onClose();
  };

  const none = t('none');
  const single = spec.shape !== 'gable';
  const canopy = spec.shape === 'canopy';
  return (
    <FormDialog
      title={t('roof.title')}
      description={t('roof.description')}
      error={made.error}
      submit={t('roof.submit')}
      onSubmit={create}
      onClose={onClose}
    >
      <Part title={t('roof.part.shape')}>
        <Choice
          id="r-base"
          label={t('roof.base')}
          value={base.key}
          onValue={setBaseKey}
          options={bases.map((b) => ({ value: b.key, label: b.name }))}
        />
        <Choice<RoofShape>
          id="r-shape"
          label={t('roof.shape')}
          value={spec.shape}
          onValue={(shape) => set({ shape })}
          options={(['canopy', 'mono', 'gable'] as const).map((s) => ({ value: s, label: t(`roof.shapes.${s}`) }))}
        />
        <Num id="r-pitch" label={t('roof.pitch')} value={spec.pitch} min={1} max={60} onValue={(pitch) => set({ pitch })} />
        {single && (
          <Choice
            id="r-fall"
            label={t('roof.fall')}
            value={spec.fall}
            onValue={(fall) => set({ fall })}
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
        <Len id="r-eaves" label={t('roof.eaves')} value={spec.eaves} max={2000} onValue={(eaves) => set({ eaves })} />
        <Len id="r-sides" label={t('roof.sides')} value={spec.sides} max={2000} onValue={(sides) => set({ sides })} />
      </Part>
      <Part title={t('roof.part.frame')}>
        <Mat id="r-rafter" label={t('roof.rafter')} kinds={['stick']} value={spec.rafter} onValue={(v) => v && set({ rafter: v })} />
        <Len
          id="r-rafter-step"
          label={t('roof.rafterSpacing')}
          value={spec.rafterSpacing}
          min={100}
          max={3000}
          onValue={(rafterSpacing) => set({ rafterSpacing })}
        />
        <Mat
          id="r-beam"
          label={t('roof.beam')}
          kinds={['stick']}
          value={spec.beam}
          none={spec.shape === 'canopy' ? undefined : t('roof.noBeam')}
          onValue={(beam) => set({ beam })}
        />
        <Mat id="r-post" label={t('roof.post')} kinds={['stick']} value={spec.post} onValue={(v) => v && set({ post: v })} />
        <Len
          id="r-post-step"
          label={t('roof.postSpacing')}
          value={spec.postSpacing}
          min={200}
          max={12_000}
          onValue={(postSpacing) => set({ postSpacing })}
        />
        <Len
          id="r-inset"
          label={t('roof.inset')}
          value={spec.inset ?? (find(spec.beam ?? spec.rafter) as { width: number }).width / 2}
          max={3000}
          onValue={(inset) => set({ inset })}
        />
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
      <Part title={t('roof.part.layers')}>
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
      </Part>
      {old && (
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={replace} onCheckedChange={setReplace} /> {t('roof.replace', { name: old.name })}
        </label>
      )}
      <NotStructural />
    </FormDialog>
  );
}
