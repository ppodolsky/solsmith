import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  act,
  difference,
  footOf,
  HOUSE_FEET,
  layersFrom,
  presetOf,
  roundHouse,
  usualHouse,
  WALL_KINDS,
  warmed,
  warmHouse,
  type FramingModel,
  type Group,
  type HouseChoice,
  type HouseFoot,
  type HouseSpec,
  type WallKind,
} from '@buildkit/framing';
import type { Command } from '@buildkit/script';
import { Fold } from '@/components/fold';
import { Switch } from '@/components/ui/switch';
import { find, useProject } from '@/project/store';
import { HeatLine } from '../heat/HeatLine';
import { useEditor } from '../model/editor';
import { useTrial } from './attempt';
import { Choice, FormDialog, Len, Part } from './form';
import { CeilingPart, FloorPart, LayersPart, UnitFields, WallsPart } from './HouseParts';
import { Openings } from './Openings';

/** A house as it is being chosen: `warm` has all of its layers, else it is a frame of studs. */
interface Draft {
  readonly warm: boolean;
  readonly spec: HouseChoice;
}
const wallOf = (h: HouseChoice): WallKind => h.wall ?? 'frame';
const isWarm = (h: HouseChoice): boolean => !!(h.ceiling || h.base || h.fit || h.outside?.length || h.inside?.length);

/** A house nothing has been changed in yet. */
const usual = (model: FramingModel, warm: boolean, wall: WallKind, foot: HouseFoot): HouseChoice =>
  warm ? warmHouse(model, find, wall, foot) : usualHouse(model);
/** Everything a frame of studs does not have. */
const BARE: Partial<HouseChoice> = {
  ...{ wall: 'frame', window: null, door: null, insulation: null, floorFill: null, base: null, ceiling: null, fit: false },
  ...{ outside: [], inside: [], under: [], over: [] },
};

/** Its layers are for one place only. */
let remembered: { preset: unknown; place: unknown; draft: Draft } | null = null;

/** All a command has to say for a draft: a new house, or what is different in one that is there. */
function commandFor(model: FramingModel, { warm, spec }: Draft, name: string, group: Group | undefined): Command {
  const [wall, foot] = [wallOf(spec), footOf(spec)];
  if (!group) return act('house', { name, ...(warm && { warm, wall, foot }), ...difference(usual(model, warm, wall, foot), spec) });
  const old = group.made!.with as unknown as HouseSpec;
  const isOther = wall !== wallOf(old) || foot !== footOf(old);
  // the command puts in the layers of other walls by itself; the rest is said
  const start = { ...old, ...(isOther && warm && layersFrom(model, old, wall, foot)) };
  return act('remake', group.id, { ...(isOther && warm && { wall, foot }), ...difference(start, spec) });
}

/** A new house, or with `group` another one in place of one made here. */
export function HouseDialog({ group, onClose }: { group?: Group; onClose: () => void }) {
  const { t } = useTranslation('framing');
  const tried = useTrial();
  const model = useProject((s) => s.model);
  const { preset } = model;
  const { units } = presetOf(preset);
  const [{ warm, spec }, setDraft] = useState<Draft>(() => {
    const old = group?.made?.with as HouseChoice | undefined;
    if (old) return { warm: isWarm(old), spec: old };
    return remembered?.preset === preset && remembered.place === model.site?.place
      ? remembered.draft
      : { warm: true, spec: roundHouse(warmHouse(model, find), units) };
  });
  const draft = { warm, spec };
  const set = (patch: Partial<HouseChoice>) => setDraft((d) => ({ ...d, spec: { ...d.spec, ...patch } }));
  const [wall, foot] = [wallOf(spec), footOf(spec)];
  const rebuild = (nextWall: WallKind, nextFoot: HouseFoot) =>
    set({ ...roundHouse(layersFrom(model, spec, nextWall, nextFoot), units), ...(spec.ceiling && { ceiling: spec.ceiling }) });
  const setWarm = (next: boolean) =>
    setDraft({
      warm: next,
      spec: next ? { ...spec, ...roundHouse(warmed(model, spec as HouseSpec, 'frame', foot), units) } : { ...spec, ...BARE },
    });

  const n = model.groups.filter((g) => g.footprint).length + 1;
  const name = n > 1 ? `${t('house.name')} ${n}` : t('house.name');
  const command = commandFor(model, draft, name, group);
  const { made, model: next, error } = tried(command);

  const create = () => {
    if (!made) return;
    if (!group) remembered = { preset, place: model.site?.place, draft };
    useProject.getState().do([command]);
    useEditor.getState().select([]);
    useEditor.getState().patch({ notes: made.notes });
    onClose();
  };
  const parts = { spec, set };
  return (
    <FormDialog
      title={group ? group.name : t('house.title')}
      description={t(group ? 'add.remake' : 'house.description')}
      error={error}
      submit={t(group ? 'add.change' : 'house.submit')}
      onSubmit={create}
      onClose={onClose}
    >
      <Part title={t('house.part.size')}>
        <Len id="h-length" label={t('house.length')} value={spec.length} min={500} onValue={(length) => set({ length })} />
        <Len id="h-width" label={t('house.width')} value={spec.width} min={500} onValue={(width) => set({ width })} />
        <Len id="h-height" label={t('house.height')} value={spec.height} min={500} max={6000} onValue={(height) => set({ height })} />
      </Part>
      <label className="flex items-center gap-2 text-sm font-medium">
        <Switch checked={warm} onCheckedChange={setWarm} /> {t('house.warm')}
      </label>
      {warm && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Choice
              id="h-wall"
              label={t('house.kindOf')}
              value={wall}
              onValue={(v) => rebuild(v, foot)}
              options={WALL_KINDS.map((k) => ({ value: k, label: t(`house.kinds.${k}`) }))}
            />
            <Choice
              id="h-foot"
              label={t('house.foot')}
              value={foot}
              onValue={(v) => rebuild(wall, v)}
              options={HOUSE_FEET.map((k) => ({ value: k, label: t(`house.feet.${k}`) }))}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={!!spec.fit} onCheckedChange={(fit) => set({ fit })} /> {t('house.fit')}
          </label>
          <HeatLine model={next} house={made?.id} />
        </>
      )}
      <div role="group" aria-label={t('house.part.openings')} className="border-t pt-2">
        <Fold title={t('house.part.openings')} note={String(spec.openings.length)}>
          {warm && <UnitFields {...parts} />}
          <Openings openings={spec.openings} onValue={(openings) => set({ openings })} />
        </Fold>
      </div>
      <WallsPart {...parts} />
      {warm && <LayersPart {...parts} />}
      <FloorPart {...parts} isWarm={warm} />
      {warm && <CeilingPart {...parts} usual={roundHouse(warmHouse(model, find), units).ceiling!} />}
    </FormDialog>
  );
}
