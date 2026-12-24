import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  act,
  baseFor,
  anyBase,
  difference,
  newBases,
  nextBase,
  placeTerrace,
  lengthOf,
  roofBases,
  SpecError,
  usualTerrace,
  vec,
  wantsOf,
  type FramingModel,
  type PlacedTerrace,
  type Group,
  type Base,
} from '@buildkit/framing';
import { find, useProject } from '@/project/store';
import { useEditor } from '../model/editor';
import { useAlong } from './along';
import { useTrial } from './attempt';
import { useByHand } from './byhand';
import { ByHandLine } from './ByHandLine';
import { Choice, FormDialog } from './form';
import { baseName, selectMade, useGroupName, wholeOf } from './selection';
import { autoOf, choiceOf, pickFree, useWorkedOut, without, type Around } from './worked';
import { TerraceFrame, TerraceMore, TerracePiles, TerracePlace, type TerraceSpec as Spec } from './TerraceParts';
import { WorkedLine } from './WorkedLine';

/** Beside nothing. */
const ALONE = '';
const NEW = 'new:20-standard';

/** Where its boards come out, if they can be anywhere. */
function placedAt(model: FramingModel, base: Base | null, spec: Spec, id: string): PlacedTerrace | null {
  try {
    return placeTerrace(model, find, base, spec, id);
  } catch (e) {
    if (e instanceof SpecError) return null;
    throw e;
  }
}

/** What it is beside: what is selected at first, or another choice. */
function useSpot(group: Group | undefined) {
  const { t } = useTranslation('framing');
  const groupName = useGroupName();
  const model = useProject((s) => s.model);
  const [picked] = useState(() => {
    const { selection } = useEditor.getState();
    const next = nextBase(model, selection);
    if (next) return next;
    // anything else that is selected as a whole will do as well
    const items = model.items.filter((i) => selection.includes(i.id));
    const whole = wholeOf(items, model);
    const base = whole && !whole.made && anyBase(model, find, whole.id);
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
    const there = anyBase(model, find, baseKey);
    const at = there ? { model, base: there } : baseFor(model, find, baseKey, () => 'new');
    return at && { ...at, ...instead };
  }, [model, baseKey, group]);
  return { baseKey, setBaseKey, bases, around };
}

/** A new terrace, by itself or beside something, or with `group` another one in place of one made here. */
export function TerraceDialog({ group, onClose }: { group?: Group; onClose: () => void }) {
  const { t } = useTranslation('framing');
  const tried = useTrial();
  const model = useProject((s) => s.model);
  const { baseKey, setBaseKey, bases, around } = useSpot(group);
  const base = around?.base ?? null;
  const usual = useMemo(() => usualTerrace(model, find, !!base), [model, base]);
  const [said, setSaid] = useState<Partial<Spec>>(() => (group ? choiceOf(group.made!) : {}));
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

  const beside = (key: string) => {
    setBaseKey(key);
    put({ startGap: 0, endGap: 0 });
  };

  const options = { ...difference(usual, spec), ...w.said };
  const command = group
    ? act('remake', group.id, { ...difference(group.made!.with, spec), ...w.said, ...byHand.said })
    : act('terrace', {
        ...(base && { around: baseKey }),
        name: base ? t('terrace.nameAt', { name: baseKey === NEW ? t('role.box', { name: base.name }) : baseLabel(bases, baseKey) }) : t('terrace.name'),
        ...options,
      }); // prettier-ignore
  const { made, model: next, error } = tried(command);
  const commands = [command];
  const along = useAlong(commands, w);
  const create = () => {
    if (!made) return;
    useProject.getState().do(along.along?.commands ?? commands);
    if (group) selectMade(group.id);
    else useEditor.getState().select([]);
    useEditor.getState().patch({ notes: made.notes });
    onClose();
  };

  const wants = base && around ? wantsOf(around.model, find, base) : null;
  const own = group?.id ?? 'terrace';
  const height = spec.height ?? (around && placedAt(around.model, base, spec, own)?.height) ?? 0;
  // how long it is from corner to corner
  const whole = base && around ? placedAt(around.model, base, { ...spec, startGap: 0, endGap: 0 }, own) : null;
  return (
    <FormDialog
      title={group ? group.name : t('terrace.title')}
      description={t(group ? 'add.remake' : 'terrace.description')}
      error={error}
      submit={t(group ? 'add.change' : 'terrace.submit')}
      isReady={!w.isWorking && !along.isWorking}
      onSubmit={create}
      onClose={onClose}
    >
      <TerracePlace spec={spec} onValue={put} wants={wants} height={height} whole={whole && lengthOf(whole)}>
        {!group && <Choice id="t-around" label={t('terrace.around')} value={baseKey} onValue={beside} options={bases} />}
      </TerracePlace>
      <WorkedLine
        by="terrace"
        w={w}
        around={around}
        drawn={next}
        along={along}
        onSafety={(safety) => put({ safety })}
        onTake={(choice) => set(pickFree(choice, w.auto))}
      />
      <ByHandLine kept={byHand} isApart={!!around && w.canWork && w.auto.length > 0} />
      <TerraceMore spec={spec} onValue={put} />
      <TerraceFrame spec={spec} onValue={set} w={w} />
      <TerracePiles spec={spec} onValue={set} w={w} height={height} />
    </FormDialog>
  );
}
const baseLabel = (all: readonly { readonly value: string; readonly label: string }[], key: string): string =>
  all.find((b) => b.value === key)?.label ?? '';
