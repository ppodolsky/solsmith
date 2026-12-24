import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  act,
  difference,
  footOf,
  freeOf,
  freeSpot,
  HOUSE_FEET,
  layersFrom,
  presetOf,
  roundHouse,
  usualHouse,
  WALL_KINDS,
  warmed,
  warmHouse,
  withLines,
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
import { CeilingPart, FloorPart, LayersPart, MiddlePart, UnitFields, WallsPart } from './HouseParts';
import { Openings } from './Openings';
import { autoOf, choiceOf, pickFree, useWorkedOut, without, type Around, type Safe } from './worked';
import { ByHandLine } from './ByHandLine';
import { useByHand } from './byhand';
import { AutoChip, WorkedLine } from './WorkedLine';
import { selectMade } from './selection';

/** A house as it is being chosen: `warm` has all of its layers, else it is a frame of studs. */
interface Draft {
  readonly warm: boolean;
  readonly spec: HouseChoice;
}
const wallOf = (h: HouseChoice): WallKind => h.wall ?? 'frame';
const isWarm = (h: HouseChoice): boolean => !!(h.ceiling ?? h.base) || !!(h.fit || h.outside?.length || h.inside?.length);

/** With the line along the middle, which is only there when the house is wide. */
const lined = (model: FramingModel, h: HouseChoice): HouseChoice => ({ ...h, ...withLines(model, find, h) });
/** A house nothing has been changed in yet. */
const usual = (model: FramingModel, warm: boolean, wall: WallKind, foot: HouseFoot, middle: boolean): HouseChoice => {
  const h = warm ? warmHouse(model, find, wall, foot) : usualHouse(model);
  return middle ? lined(model, h) : h;
};
/** Everything a frame of studs does not have. */
const BARE: Partial<HouseChoice> = {
  ...{ wall: 'frame', window: null, door: null, insulation: null, floorFill: null, base: null, ceiling: null, fit: false },
  ...{ outside: [], inside: [], under: [], over: [] },
};

/** Its layers are for one place only. */
let remembered: { preset: unknown; place: unknown; draft: Draft; auto: readonly string[] } | null = null;

/** All a command has to say for a draft: a new house, or what is different in one that is there. */
function commandFor(model: FramingModel, { warm, spec }: Draft, name: string, group: Group | undefined, worked: object): Command {
  const [wall, foot] = [wallOf(spec), footOf(spec)];
  const { middle = false } = spec;
  if (!group) {
    const asked = { ...(warm && { warm, wall, foot }), ...(middle && { middle }) };
    return act('house', { name, ...asked, ...difference(usual(model, warm, wall, foot, middle), spec), ...worked });
  }
  const old = group.made!.with as unknown as HouseSpec;
  const isOther = wall !== wallOf(old) || foot !== footOf(old);
  // the command puts in the layers of other walls by itself; the rest is said
  const start = { ...old, ...(isOther && warm && layersFrom(model, old, wall, foot)) };
  return act('remake', group.id, { ...(isOther && warm && { wall, foot }), ...difference(start, spec), ...worked });
}

/** A new house, or with `group` another one in place of one made here. */
export function HouseDialog({ group, onClose }: { group?: Group; onClose: () => void }) {
  const { t } = useTranslation('framing');
  const tried = useTrial();
  const model = useProject((s) => s.model);
  const { preset } = model;
  const { units } = presetOf(preset);
  const [kept] = useState(() => (remembered?.preset === preset && remembered.place === model.site?.place ? remembered : null));
  const [{ warm, spec: chosen }, setDraft] = useState<Draft>(() => {
    const old = group && (choiceOf(group.made!) as HouseChoice);
    if (old) return { warm: isWarm(old), spec: old };
    return kept?.draft ?? { warm: true, spec: roundHouse(lined(model, warmHouse(model, find)), units) };
  });
  const isOpen = freeOf('house', { ...chosen }).length > 0;
  const around = useMemo((): Around | null => (isOpen ? { model, ...(group && { instead: group.id }) } : null), [model, isOpen, group]);
  const [spot] = useState(() => freeSpot(model.items, find));
  const placed = useMemo(() => ({ origin: spot, ...chosen }), [spot, chosen]);
  const w = useWorkedOut('house', placed, around, group ? autoOf(group.made) : kept?.auto, group?.made);
  const byHand = useByHand(group);
  const { origin: _origin, ...rest } = w.shown;
  const spec: HouseChoice = group ? w.shown : rest;
  const put = (patch: Partial<HouseChoice> & Safe) => setDraft((d) => ({ ...d, spec: { ...d.spec, ...patch } }));
  /** What somebody chooses stays as it is chosen. */
  const set = (patch: Partial<HouseChoice>) => {
    put(patch);
    w.setAuto(without(w.auto, patch));
  };
  const chip = (field: string) => <AutoChip w={w} field={field} onFix={set} />;
  const [wall, foot] = [wallOf(spec), footOf(spec)];
  const rebuild = (nextWall: WallKind, nextFoot: HouseFoot) =>
    put({ ...roundHouse(layersFrom(model, spec, nextWall, nextFoot), units), ...(spec.ceiling && { ceiling: spec.ceiling }) });
  // another place, chosen here, asks for other layers
  const place = `${model.site?.code} ${model.site?.place}`;
  const [linedFor, setLinedFor] = useState(place);
  if (place !== linedFor) {
    setLinedFor(place);
    if (warm && !group) rebuild(wall, foot);
  }
  const setWarm = (next: boolean) =>
    setDraft({
      warm: next,
      spec: next ? { ...spec, ...roundHouse(warmed(model, spec as HouseSpec, 'frame', foot), units) } : { ...spec, ...BARE },
    });

  const n = model.groups.filter((g) => g.footprint).length + 1;
  const name = n > 1 ? `${t('house.name')} ${n}` : t('house.name');
  const command = commandFor(model, { warm, spec }, name, group, { ...w.said, ...byHand.said });
  const { made, model: next, error } = tried(command);

  const create = () => {
    if (!made) return;
    if (!group) remembered = { preset, place: model.site?.place, draft: { warm, spec: chosen }, auto: w.auto };
    useProject.getState().do([command]);
    if (group) selectMade(group.id);
    else useEditor.getState().select([]);
    useEditor.getState().patch({ notes: made.notes });
    onClose();
  };
  const footprint = made && next?.groups.find((g) => g.id === made.id)?.footprint;
  const hasMiddle = !!footprint?.middle || footprint?.piles?.rows === 3;
  const parts = { spec, set, chip };
  return (
    <FormDialog
      title={group ? group.name : t('house.title')}
      description={t(group ? 'add.remake' : 'house.description')}
      error={error}
      submit={t(group ? 'add.change' : 'house.submit')}
      isReady={!w.isWorking}
      onSubmit={create}
      onClose={onClose}
    >
      <Part title={t('house.part.size')}>
        <Len id="h-length" label={t('house.length')} value={spec.length} min={500} onValue={(length) => set({ length })} />
        <Len id="h-width" label={t('house.width')} value={spec.width} min={500} onValue={(width) => set({ width })} />
        <Len id="h-height" label={t('house.height')} value={spec.height} min={500} max={6000} onValue={(height) => set({ height })} />
      </Part>
      <WorkedLine
        by="house"
        w={w}
        around={around}
        drawn={next}
        onSafety={(safety) => put({ safety })}
        onTake={(choice) => set(pickFree(choice, w.auto))}
      />
      <ByHandLine kept={byHand} isApart={!!around && w.canWork && w.auto.length > 0} />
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
      <MiddlePart {...parts} isThere={hasMiddle} onAsk={(middle) => put(middle && !spec.bay ? lined(model, spec) : { middle })} />
      {warm && <CeilingPart {...parts} usual={roundHouse(warmHouse(model, find), units).ceiling!} />}
    </FormDialog>
  );
}
