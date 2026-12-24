import { CircleCheck, CircleHelp, CircleX, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  choices,
  FREE,
  freeOf,
  holds,
  safetyAsked,
  safetyOf,
  worked,
  type Choice,
  type Design,
  type FramingModel,
  type Made,
  type Merit,
} from '@buildkit/framing';
import { Fold } from '@/components/fold';
import { Button } from '@/components/ui/button';
import { inTurns } from '@/lib/turns';
import { cn } from '@/lib/utils';
import { useMoney, useProblem, useSummary, upper } from './said';
import { findIn } from '@/project/store';
import { useUnits } from '../model/derived';
import { SiteLine } from '../loads/SiteCard';
import { SafetyField } from '../SafetyField';
import { useGroupName } from './selection';
import type { Along } from './along';
import type { Around, Safe, WorkedOut } from './worked';

/** The first thing a dialog says: where it will stand, the cheapest that holds and what it comes to, or why nothing does. */
export function WorkedLine<S>({
  by,
  w,
  around,
  drawn,
  along,
  onSafety,
  onTake,
}: {
  by: Made['by'];
  w: WorkedOut<S>;
  around: Around | null;
  /** The model with it, as far as it can be made. */
  drawn: FramingModel | null;
  /** What else is made stronger with it, and whether that is still being looked for. */
  along?: { readonly isWorking: boolean; readonly along: Along | null };
  /** Undefined takes that of the project. */
  onSafety: (safety: number | undefined) => void;
  onTake: (choice: Choice) => void;
}) {
  if (!around) return null;
  const least = safetyOf(around.model.site);
  const own = (w.shown as Safe).safety;
  return (
    <div className="space-y-2">
      <SiteLine model={drawn ?? around.model} />
      {w.canWork && (
        <>
          <SafetyField
            id={`${by}-safety`}
            value={safetyAsked(around.model.site, own)}
            least={least}
            onValue={(v) => onSafety(v > least ? v : undefined)}
          />
          <Answer
            by={by}
            w={along?.isWorking ? { ...w, isWorking: true } : w}
            around={around}
            along={along?.along ?? null}
            onTake={onTake}
          />
          <Chosen by={by} w={w} />
        </>
      )}
    </div>
  );
}

/** Codes know nothing about such soil, and all that can be checked without it holds. */
const isSoilUnknown = ({ problems }: Pick<Design<Choice>, 'problems'>) => {
  const open = problems.filter((p) => p.code !== 'joint');
  return open.length > 0 && open.every((p) => p.code === 'doubt' && p.what === 'soil');
};

function Answer<S>({
  by,
  w,
  around,
  along,
  onTake,
}: {
  by: Made['by'];
  w: WorkedOut<S>;
  around: Around;
  along: Along | null;
  onTake: (choice: Choice) => void;
}) {
  const { t } = useTranslation('framing');
  const money = useMoney();
  const summary = useSummary();
  const problem = useProblem();
  if (!w.auto.length)
    return (
      <Button type="button" variant="outline" size="sm" onClick={() => w.setAuto(FREE[by])}>
        {t('worked.all')}
      </Button>
    );
  if (w.isWorking)
    return (
      <p role="status" className="flex min-h-16 items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm">
        <Loader2 className="size-4 animate-spin" /> {t('worked.working')}
      </p>
    );
  if (!w.best)
    return (
      <p role="status" className="min-h-16 rounded-lg bg-muted/60 px-3 py-2 text-sm">
        {t(by === 'piles' ? 'worked.unloaded' : 'specError.other')}
      </p>
    );
  const { best } = w;
  if (isSoilUnknown(best)) {
    const hasPiles = best.items.some((i) => i.kind === 'member' && i.role === 'pile');
    return (
      <div role="status" className="flex min-h-16 gap-2 rounded-lg border border-warn/50 bg-warn/10 px-3 py-2">
        <CircleHelp className="mt-0.5 size-4 shrink-0 text-warn" />
        <div className="min-w-0 text-sm">
          <p className="font-semibold">{t(hasPiles ? 'worked.noPiles' : 'worked.noSoil')}</p>
          <p>
            {t(hasPiles ? 'worked.guessed' : 'worked.survey')} {summary(best)}
          </p>
        </div>
      </div>
    );
  }
  const isGood = holds(best) || !!along;
  const Icon = isGood ? CircleCheck : CircleX;
  return (
    <div className="space-y-1">
      <div
        role="status"
        className={cn('flex min-h-16 gap-2 rounded-lg border px-3 py-2', isGood ? 'border-ok/50 bg-ok/10' : 'border-err/50 bg-err/10')}
      >
        <Icon className={cn('mt-0.5 size-4 shrink-0', isGood ? 'text-ok' : 'text-err')} />
        <div className="min-w-0 text-sm">
          <p className="font-semibold">{isGood ? t('worked.holds', { value: money(best.cost) }) : t('worked.nothing')}</p>
          <p>{isGood ? summary(best) : problem(best.problems)}</p>
          {along && <Stronger along={along} model={around.model} />}
          {isGood && best.problems.some((p) => p.code === 'joint') && <p>{t('worked.joints')}</p>}
        </div>
      </div>
      {isGood && (
        <Fold title={t('worked.others')} lazy>
          <Others key={JSON.stringify(w.shown)} by={by} w={w} around={around} onTake={onTake} />
        </Fold>
      )}
    </div>
  );
}

function Stronger({ along: { ids, more }, model }: { along: Along; model: FramingModel }) {
  const { t } = useTranslation('framing');
  const money = useMoney();
  const nameOf = useGroupName();
  const names = model.groups.filter((g) => ids.includes(g.id)).map(nameOf);
  return <p className="font-medium">{t('worked.along', { names: names.join(', '), value: money(more) })}</p>;
}

/** Sizes somebody has chosen are never swapped for cheaper ones: that is said, with the way out of it. */
function Chosen<S>({ by, w }: { by: Made['by']; w: WorkedOut<S> }) {
  const { t } = useTranslation('framing');
  const shown = w.shown as Choice;
  const count = freeOf(by, shown).filter((f) => shown[f] != null && !w.auto.includes(f)).length;
  if (!count || !w.auto.length) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {t('worked.chosen', { count })}{' '}
      <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={() => w.setAuto(FREE[by])}>
        {t('worked.allToo')}
      </button>
    </p>
  );
}

type Other = ReturnType<typeof choices<Choice>>[number];

/** A few other ways to make it, looked for once somebody asks. */
function Others<S>({ by, w, around, onTake }: { by: Made['by']; w: WorkedOut<S>; around: Around; onTake: (choice: Choice) => void }) {
  const { t } = useTranslation('framing');
  const money = useMoney();
  const u = useUnits();
  const [list, setList] = useState<readonly Other[] | null>(null);
  useEffect(() => {
    let isOver = false;
    const { model, base, instead } = around;
    const wish = { by, choice: w.shown as Choice, auto: w.auto, ...(base && { base }), ...(instead && { instead }) };
    const look = async () => {
      const found = await inTurns(worked(wish, model, findIn(model), { all: true }), () => isOver);
      if (!isOver) setList(choices(found?.all ?? []));
    };
    void look();
    return () => {
      isOver = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- another design is another one of these
  }, []);
  if (!list)
    return (
      <p role="status" className="text-muted-foreground">
        {t('worked.working')}
      </p>
    );
  if (list.length === 1) return <p>{t('worked.only')}</p>;
  return (
    <>
      <ul className="divide-y">
        {list.map(({ design: d, merits }) => (
          <li key={merits.join()} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <span className="min-w-0 flex-1">
              <span className="font-medium">{upper(merits.map((m: Merit) => t(`worked.merit.${m}`)).join(', '))}</span>
              <br />
              <span className="text-muted-foreground">
                {[money(d.cost), t('worked.pieces', { count: d.pieces }), u.mass(d.mass)].join(' · ')}
              </span>
            </span>
            {!merits.includes('cheapest') && (
              <Button type="button" variant="outline" size="sm" onClick={() => onTake(d.choice)}>
                {t('worked.take')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{t('worked.prices')}</p>
    </>
  );
}

/** Beside the label of a field that can be worked out: whether it is, and the way back to that. */
export function AutoChip<S>({ w, field, onFix }: { w: WorkedOut<S>; field: string; onFix: (patch: Choice) => void }) {
  const { t } = useTranslation('framing');
  if (!w.canWork) return null;
  const isOn = w.auto.includes(field);
  // nobody can work them out in such soil: these are only the usual ones
  const isGuess = isOn && field === 'piles' && !!w.best && isSoilUnknown(w.best);
  const toggle = () => {
    if (isOn) onFix({ [field]: (w.shown as Choice)[field] });
    else w.setAuto([...w.auto, field]);
  };
  const title = t(isGuess ? 'worked.noPiles' : isOn ? 'worked.isAuto' : 'worked.makeAuto');
  return <Chip isOn={isOn} isGuess={isGuess} title={title} onToggle={toggle} />;
}

/** Says that a field is filled in by itself, or lets it be. */
export function Chip({
  isOn,
  isGuess = false,
  title,
  onToggle,
}: {
  isOn: boolean;
  isGuess?: boolean;
  title: string;
  onToggle: () => void;
}) {
  const { t } = useTranslation('framing');
  return (
    <button
      type="button"
      aria-pressed={isOn}
      title={title}
      onClick={onToggle}
      className={cn(
        'shrink-0 rounded-full border px-2 py-0.5 text-xs leading-none font-medium',
        isGuess ? 'border-warn/50 bg-warn/10' : isOn ? 'border-ok/50 bg-ok/10' : 'text-muted-foreground hover:bg-accent',
      )}
    >
      {t(isGuess ? 'worked.guess' : 'worked.auto')}
    </button>
  );
}
