import { ChevronDown, CircleHelp, CircleX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DOCS } from '@buildkit/norms';
import {
  fastenerSize,
  fitting,
  isToed,
  jointRows,
  NAILS_SOLD,
  SCREW_SIZES,
  SCREWS_SOLD,
  usualCode,
  type Fixed,
  type Fixing,
  type JointKind,
  type JointRow,
  type JointSpec,
} from '@buildkit/framing';
import { Fold } from '@/components/fold';
import { Field, FieldRow } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
import { NumberInput } from '@/components/number-input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { find, findIn, useProject } from '@/project/store';
import { LengthInput } from '../LengthInput';
import { useJudged, useLoadUnits } from '../loads/site';
import { useMaterialLanguage, useUnits } from '../model/derived';
import { deepest, rowKey, setJoint, useFixingWords, useWays } from './joints';
import { JointWays } from './JointWays';
import { JointPicture } from './JointPicture';

/** Joints, the same ones together; the open one shows where its screws go and lets them be changed. */
export function JointRows({ fixed, open, onOpen }: { fixed: readonly Fixed[]; open: string | null; onOpen: (key: string | null) => void }) {
  const { t } = useTranslation('assembly');
  const words = useFixingWords();
  return (
    <ul className="divide-y" aria-label={t('joints.title')}>
      {jointRows(fixed).map((r) => {
        const key = rowKey(r);
        const isOpen = open === key;
        const [one] = r.joints;
        const isBad = one!.state === 'weak' || one!.state === 'short';
        const Bad = isBad ? CircleX : one!.state === 'uncounted' ? CircleHelp : null;
        return (
          <li key={key}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => onOpen(isOpen ? null : key)}
              className="flex w-full items-center gap-2 rounded-md py-2 text-left text-sm hover:bg-muted/50"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{t(`joints.kind.${r.kind}`)}</span>
                <span className="block text-xs text-muted-foreground">
                  {words(r.fixing)} · {t('joints.places', { count: r.joints.length })}
                </span>
              </span>
              {Bad && <Bad className={cn('size-4 shrink-0', isBad ? 'text-err' : 'text-warn')} />}
              <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-180')} />
            </button>
            {isOpen && <Editor row={r} />}
          </li>
        );
      })}
    </ul>
  );
}

function Editor({ row: { kind, fixing: f, joints } }: { row: JointRow }) {
  const { t } = useTranslation('assembly');
  const { t: tf } = useTranslation('framing');
  const u = useUnits();
  const ways = useWays(kind);
  const [one] = joints;
  const { first, second } = one!.joint;
  const stick = (m: typeof first) => {
    const material = find(m.material);
    return `${tf(`role.${m.role}` as 'role.stick')}${material ? ` ${u.name(material).replace(/^\D+(?=\d)/, '')}` : ''}`;
  };
  return (
    <div className="space-y-3 pb-3">
      <JointPicture fixed={one!} label={t(`joints.kind.${kind}`)} />
      <p className="text-xs text-muted-foreground">
        {stick(first)}
        {second && ` → ${stick(second)}`}
        {isToed(one!) && ` · ${t('joints.slanted')}`}
      </p>
      <State fixed={one!} />
      {ways && <JointWays ways={ways} like={one!} />}
      <Sawn kind={kind} joints={joints} />
      <Details kind={kind} fixing={f} joint={one!} />
    </div>
  );
}

/** What is sawn out for the joint, and whether it is to be. */
function Sawn({ kind, joints }: Pick<JointRow, 'kind' | 'joints'>) {
  const { t } = useTranslation('assembly');
  const u = useUnits();
  const { clause } = useLoadUnits();
  const own = useProject((s) => s.model.joints?.[kind]);
  const cut = deepest(joints);
  if (!cut) return null;
  const { most, isOver, isMade } = cut;
  const limit = most && { most: u.len(Math.floor(most.value)), by: `${DOCS[most.ref.doc].number}, ${clause(most.ref.clause)}` };
  const id = `joint-${kind}-cut`;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={id}>{t(`joints.cut.${cut.kind}`, { deep: u.len(Math.round(cut.deep)) })}</Label>
        <Switch id={id} checked={isMade} onCheckedChange={(is) => setJoint(kind, withCut(own, is === !isOver ? undefined : is))} />
      </div>
      {limit && (
        <p className={cn('text-xs', isOver ? 'text-err' : 'text-muted-foreground')}>
          {t(isOver ? 'joints.cut.over' : 'joints.cut.within', limit)}
        </p>
      )}
      {!isMade && <p className="text-xs text-muted-foreground">{t('joints.cut.without')}</p>}
    </div>
  );
}
/** What is said about a kind of joint with another word about its cut; null when nothing is left to say. */
function withCut(own: JointSpec | undefined, cut: boolean | undefined): JointSpec | null {
  const { cut: _, ...rest } = own ?? {};
  const spec = cut === undefined ? rest : { ...rest, cut };
  return Object.keys(spec).length ? spec : null;
}

/** How many and how long, for those who know better. */
function Details({ kind, fixing: f, joint }: { kind: JointKind; fixing: Fixing; joint: Fixed }) {
  const { t } = useTranslation('assembly');
  const own = useProject((s) => s.model.joints?.[kind]);
  const set = (patch: JointSpec) => setJoint(kind, { ...own, ...patch });
  const isRow = f.every !== undefined;
  const id = `joint-${kind}`;
  return (
    <Fold title={t('joints.details')}>
      <FieldRow cols={2}>
        <Field label={t(isRow ? 'joints.spacing' : 'joints.count')} htmlFor={`${id}-count`}>
          {isRow ? (
            <LengthInput id={`${id}-count`} value={f.every} min={50} max={2000} digits={0} onValue={(v) => v && set({ every: v })} />
          ) : (
            <NumberInput
              id={`${id}-count`}
              value={f.count}
              min={1}
              max={40}
              digits={0}
              onValue={(v) => v && set({ count: Math.round(v) })}
            />
          )}
        </Field>
        {(f.by === 'screws' || f.by === 'nails') && (
          <Field label={t('joints.size')} htmlFor={`${id}-size`}>
            <SizeSelect id={`${id}-size`} by={f.by} d={f.d} length={f.length} onSize={([d, length]) => set({ d, length })} />
          </Field>
        )}
        {f.part && (
          <Field label={t('joints.size')} htmlFor={`${id}-part`}>
            <PartSelect id={`${id}-part`} joint={joint} part={f.part} onPart={(part) => set({ by: 'connector', part })} />
          </Field>
        )}
      </FieldRow>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{t('joints.all')}</p>
        {own && (
          <Button variant="outline" size="sm" onClick={() => setJoint(kind, null)}>
            {t('joints.usual')}
          </Button>
        )}
      </div>
    </Fold>
  );
}

/** The connectors that fit here. */
function PartSelect({ id, joint, part, onPart }: { id: string; joint: Fixed; part: string; onPart: (part: string) => void }) {
  const model = useProject((s) => s.model);
  const lang = useMaterialLanguage();
  const all = fitting(joint.joint, model.site?.code ?? usualCode(model.preset), findIn(model));
  return (
    <NativeSelect id={id} className="[&>select]:font-sans" value={part} onChange={(e) => onPart(e.target.value)}>
      {all.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name[lang]}
        </option>
      ))}
    </NativeSelect>
  );
}

function SizeSelect({
  id,
  by,
  d,
  length,
  onSize,
}: {
  id: string;
  by: 'screws' | 'nails';
  d: number;
  length: number;
  onSize: (size: [d: number, length: number]) => void;
}) {
  const { t } = useTranslation('assembly');
  const u = useUnits();
  const sold: (readonly [d: number, length: number])[] =
    by === 'nails'
      ? NAILS_SOLD.map(([l, thick]) => [thick, l])
      : SCREW_SIZES.flatMap((x) => SCREWS_SOLD[x]!.lengths.map((l) => [x, l] as const));
  // nails of a code are not always in the list of what shops here have
  const all = sold.some(([x, l]) => x === d && l === length) ? sold : [[d, length] as const, ...sold];
  const options = (list: typeof all) =>
    list.map(([x, l]) => (
      <option key={`${x}x${l}`} value={`${x}x${l}`}>
        {fastenerSize(by, { d: x, length: l }, u.units)}
      </option>
    ));
  return (
    <NativeSelect id={id} value={`${d}x${length}`} onChange={(e) => onSize(e.target.value.split('x').map(Number) as [number, number])}>
      {by === 'nails'
        ? options(all)
        : SCREW_SIZES.map((x) => (
            <optgroup key={x} label={t('joints.diameter', { d: u.thick(x) })}>
              {options(all.filter(([thick]) => thick === x))}
            </optgroup>
          ))}
    </NativeSelect>
  );
}

/** Whether a joint holds what pulls at it, or what is missing to say so. */
function State({ fixed: one }: { fixed: Fixed }) {
  const { state, force, holds } = one;
  const { t } = useTranslation('assembly');
  const { force: kN, clause } = useLoadUnits();
  const isJudged = useJudged().some((j) => j.v?.state === 'go' || j.v?.state === 'no');
  if (state === 'usual' && !isJudged) return null; // the link to snow and wind stands below
  const colour = { holds: 'text-ok', weak: 'text-err', short: 'text-err', uncounted: 'text-warn', usual: 'text-muted-foreground' }[state];
  const said = state !== 'uncounted' ? state : one.joint.kind === 'hung' ? 'hangs' : one.joint.kind === 'side' ? 'side' : state;
  const by = one.ref ? ` (${DOCS[one.ref.doc].number}, ${clause(one.ref.clause)})` : '';
  const cut = one.cut?.isMade && one.cut.isOver;
  if (cut) return <p className="text-sm text-err">{t('joints.cut.deep')}</p>;
  return <p className={cn('text-sm', colour)}>{t(`joints.state.${said}`, { by, force: kN(force ?? 0), holds: kN(holds ?? 0) })}</p>;
}
