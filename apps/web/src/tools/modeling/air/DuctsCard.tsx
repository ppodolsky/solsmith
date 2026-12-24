import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  act,
  airedBases,
  DUCT_ROUTES,
  spaceOf,
  THROUGH,
  type AirReport,
  type DuctOutlet,
  type DuctSpec,
  type Ducts,
  type Space,
} from '@buildkit/framing';
import { Field, FieldRow } from '@/components/field';
import { FoldCard } from '@/components/fold';
import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { doing, findIn, useProject } from '@/project/store';
import { useTrial } from '../design/attempt';
import { Figure } from '../heat/AnswerCard';
import { NumberTable } from '../heat/NumberTable';
import { useUnits } from '../model/derived';
import { DuctPlan } from './DuctPlan';
import { valvesOf } from './valves';

const ENDS = ['left', 'right'] as const;

/** The ducts as they are laid: what the fans have to do, how each room gets its air, and where to move them. */
export function DuctsCard({ r }: { r: AirReport }) {
  const { t } = useTranslation('air');
  const u = useUnits();
  const model = useProject((s) => s.model);
  const space = useMemo(() => {
    const base = airedBases(model).find((b) => b.key === r.key);
    return base ? spaceOf(model, base, findIn(model)) : null;
  }, [model, r.key]);
  const group = model.groups.find((g) => g.id === r.group);
  if (r.drawn === 'none' || !space) return null;
  const spec = group?.made ? (group.made.with as unknown as DuctSpec) : null;
  const own = model.items.filter((i) => i.group === r.group);
  const { ducts } = r;
  const valves = spec ? valvesOf(spec, space, own) : [];
  const rooms = new Map(valves.flatMap((v, i) => (v && spec ? [[v.id, spec.outlets[i]!.room] as const] : [])));
  const vents = spec?.vents.filter((v) => v.up >= 0).length ?? 0;
  return (
    <FoldCard
      title={t(r.isBox ? 'ducts.grilles' : 'ducts.title')}
      note={ducts?.metres ? t('ducts.note', { metres: u.run(ducts.metres) }) : ''}
    >
      {ducts && <Fans ducts={ducts} rooms={rooms} />}
      {vents > 0 && <p>{t('ducts.inlets', { count: vents })}</p>}
      {spec && group && spec.outlets.length > 0 && <DuctPlan group={group.id} spec={spec} space={space} items={own} valves={valves} />}
      {spec && group && spec.kind !== 'natural' && <Ways group={group.id} spec={spec} space={space} />}
      <Holes r={r} />
      {group && (
        <Button variant="outline" size="sm" onClick={() => doing.now('remove', group.id)}>
          {t('do.remove')}
        </Button>
      )}
    </FoldCard>
  );
}

function Fans({ ducts, rooms }: { ducts: Ducts; rooms: ReadonlyMap<string, DuctOutlet['room']> }) {
  const { t } = useTranslation('air');
  const u = useUnits();
  const { risers, drives } = ducts;
  const known = new Map<string, number>();
  /** "Bedroom", "Bedroom 2". */
  const named = (room: string) => {
    const n = (known.get(room) ?? 0) + 1;
    known.set(room, n);
    return n > 1 ? `${room} ${n}` : room;
  };
  return (
    <>
      {risers.length > 0 && <p>{t('ducts.riser', { n: String(risers.length), duct: `Ø${u.len(risers[0]!.d)}` })}</p>}
      {drives.length > 0 && (
        <>
          <dl className="grid grid-cols-2 gap-3">
            {drives.map((d) => (
              <Figure
                key={d.way}
                name={t('ducts.fan', { way: t(`ducts.way.${d.way}`) })}
                value={u.flow(d.flow)}
                more={t('ducts.fanMore', { pressure: u.draught(d.pressure), watts: u.electric(d.watts) })}
              />
            ))}
          </dl>
          <NumberTable
            head={[t('ducts.col.room'), t('ducts.col.flow'), t('ducts.col.duct'), t('ducts.col.damper')]}
            rows={drives.flatMap((d) => {
              return d.outlets.map((o, i) => {
                const room = rooms.get(o.id);
                const name = room ? named(t(`ducts.room.${room}`)) : String(i + 1);
                return { name: `${name}, ${t(`ducts.way.${d.way}`)}`, cells: [u.flow(o.flow), `Ø${u.len(o.d)}`, u.draught(o.damper)] };
              });
            })}
          />
        </>
      )}
    </>
  );
}

function Ways({ group, spec, space }: { group: string; spec: DuctSpec; space: Space }) {
  const { t } = useTranslation('air');
  const attempt = useTrial();
  const [error, setError] = useState<string | null>(null);
  const change = (choice: Partial<Pick<DuctSpec, 'route' | 'end'>>) => {
    const trial = attempt(act('remake', group, { ...choice }));
    setError(trial.error);
    if (!trial.error) doing.now('remake', group, { ...choice });
  };
  return (
    <>
      <FieldRow cols={2}>
        {space.attic !== null && (
          <Field label={t('ducts.route')} htmlFor="w-route">
            <NativeSelect
              id="w-route"
              className="[&>select]:font-sans"
              value={spec.route}
              onChange={(e) => change({ route: DUCT_ROUTES.find((x) => x === e.target.value) ?? 'ceiling' })}
            >
              {DUCT_ROUTES.map((x) => (
                <option key={x} value={x}>
                  {t(`ducts.routes.${x}`)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
        <Field label={t('ducts.end')} htmlFor="w-end">
          <NativeSelect
            id="w-end"
            className="[&>select]:font-sans"
            value={spec.end}
            onChange={(e) => change({ end: ENDS.find((x) => x === e.target.value) ?? 'left' })}
          >
            {ENDS.map((x) => (
              <option key={x} value={x}>
                {t(`ducts.ends.${x}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </FieldRow>
      {spec.route === 'attic' && <p>{t('ducts.wrap')}</p>}
      {error && (
        <p role="alert" className="text-err">
          {error}
        </p>
      )}
    </>
  );
}

/** What has to be cut for them, by what it is cut in. */
function Holes({ r }: { r: AirReport }) {
  const { t } = useTranslation('air');
  if (!r.holes.length) return null;
  const list = THROUGH.flatMap((through) => {
    const n = r.holes.filter((h) => h.through === through).length;
    return n ? [t('ducts.hole', { name: t(`ducts.through.${through}`), n: String(n) })] : [];
  });
  return (
    <p>
      {t('ducts.holes')} {list.join(', ')}.
    </p>
  );
}
