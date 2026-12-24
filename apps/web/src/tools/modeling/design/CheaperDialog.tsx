import { ArrowRight, CircleCheck, CircleX, Info, Loader2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  cheaper,
  hasLoads,
  safetyAsked,
  safetyOf,
  sizeOf,
  wholeOf,
  type Cheaper,
  type FramingModel,
  type Swap,
  type SwapSize,
} from '@buildkit/framing';
import { inTurns } from '@/lib/turns';
import { cn } from '@/lib/utils';
import { find, useProject } from '@/project/store';
import { SiteLine } from '../loads/SiteCard';
import { useUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { SafetyField } from '../SafetyField';
import { FormDialog } from './form';
import { useMoney, useProblem } from './said';

/** Typing goes on for a moment before all is worked out again. */
const PAUSE = 200; // ms

/** The cheapest sizes that hold for some things, whatever they are; null until they are found. */
function useCheaper(model: FramingModel, ids: readonly string[], safety: number | undefined): Cheaper | null {
  const [found, setFound] = useState<{ readonly model: FramingModel; readonly key: string; readonly out: Cheaper | null } | null>(null);
  const key = JSON.stringify([ids, safety]);
  useEffect(() => {
    let isOver = false;
    const work = async () => {
      const out = await inTurns(cheaper(model, ids, { safety }), () => isOver);
      if (!isOver) setFound({ model, key, out });
    };
    const timer = setTimeout(() => void work(), found ? PAUSE : 0);
    return () => {
      isOver = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` says all that matters of the rest
  }, [model, key]);
  return found?.model === model && found.key === key ? found.out : null;
}

/** Makes things cheaper that are there already, drawn by hand or made: what they come to, before and after, and what is swapped. */
export function CheaperDialog({ ids, onClose }: { ids: readonly string[]; onClose: () => void }) {
  const { t } = useTranslation('framing');
  const model = useProject((s) => s.model);
  const [safety, setSafety] = useState<number | undefined>(undefined);
  const found = useCheaper(model, ids, safety);
  const least = safetyOf(model.site);
  const isThere = hasLoads(model);
  const apply = () => {
    if (!found?.commands.length) return;
    useProject.getState().do(found.commands);
    useEditor.getState().select(found.ids);
    onClose();
  };
  return (
    <FormDialog
      title={t('cheaper.title')}
      description={t('cheaper.description')}
      error={null}
      submit={t('cheaper.replace')}
      isReady={!!found?.commands.length}
      onSubmit={apply}
      onClose={onClose}
    >
      <SiteLine model={model} />
      {isThere && (
        <>
          <SafetyField
            id="cheaper-safety"
            value={safety ?? askedOf(model, ids)}
            least={least}
            onValue={(v) => setSafety(v > least ? v : least)}
          />
          {found ? <Answer found={found} count={countIn(model, ids)} /> : <Working />}
        </>
      )}
    </FormDialog>
  );
}

/** The highest margin of safety that was asked for any of them. */
function askedOf(model: FramingModel, ids: readonly string[]): number {
  const own = wholeOf(model, ids);
  const groups = new Set(model.items.flatMap((i) => (i.group && own.has(i.id) ? [i.group] : [])));
  return Math.max(...[undefined, ...model.groups.filter((g) => groups.has(g.id)).map((g) => g.made?.with.safety)].map((s) => safetyAsked(model.site, s))); // prettier-ignore
}
const countIn = (model: FramingModel, ids: readonly string[]) => {
  const own = wholeOf(model, ids);
  return model.items.filter((i) => i.kind === 'member' && own.has(i.id)).length;
};

function Working() {
  const { t } = useTranslation('framing');
  return (
    <p role="status" className="flex min-h-16 items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm">
      <Loader2 className="size-4 animate-spin" /> {t('worked.working')}
    </p>
  );
}

/** `count`: how many sticks there are to look at. */
function Answer({ found, count }: { found: Cheaper; count: number }) {
  const { t } = useTranslation('framing');
  const money = useMoney();
  const problem = useProblem();
  const { before, after, held, holds, swaps, left } = found;
  const { unloaded, long, pile, slight } = left;
  const isUnknown = unloaded.length + slight.length > 0;
  const others =
    <Left lines={[unloaded.length && t('cheaper.unloaded', { count: unloaded.length }), long.length && t('cheaper.long', { count: long.length }), pile.length && t('cheaper.piles', { count: pile.length })]} />; // prettier-ignore
  if (!found.commands.length) {
    if (unloaded.length + long.length + pile.length + slight.length >= count)
      return (
        <Box tone="none">
          <p className="font-semibold">{t(isUnknown ? 'cheaper.nothing' : 'cheaper.onlyPiles')}</p>
          {isUnknown && <p>{t('cheaper.nothingHint')}</p>}
        </Box>
      );
    return (
      <>
        <Box tone={held ? 'good' : 'bad'}>
          <p className="font-semibold">{held ? t('cheaper.already', { value: money(before.cost) }) : t('worked.nothing')}</p>
          {!held && <p>{problem(before.problems)}</p>}
        </Box>
        {others}
      </>
    );
  }
  const saved = before.cost.total - after.cost.total;
  const by = money({ total: Math.abs(saved), isAbout: before.cost.isAbout || after.cost.isAbout });
  return (
    <>
      <Box tone={holds ? 'good' : 'bad'}>
        <p className="flex flex-wrap items-center gap-x-2 text-base font-semibold">
          <span className="sr-only">{t('cheaper.was')}</span>
          <span className="font-normal text-muted-foreground line-through">{money(before.cost)}</span>
          <ArrowRight aria-hidden className="size-4 shrink-0" />
          <span className="sr-only">{t('cheaper.becomes')}</span>
          {money(after.cost)}
        </p>
        <p>
          {t(saved >= 0 ? 'cheaper.less' : 'cheaper.more', { value: by })}{' '}
          {holds ? t(held ? 'cheaper.holds' : 'cheaper.mends') : problem(after.problems)}
        </p>
      </Box>
      <Swaps swaps={swaps} />
      {others}
    </>
  );
}

const TONES = {
  good: { box: 'border-ok/50 bg-ok/10', icon: 'text-ok', Icon: CircleCheck },
  bad: { box: 'border-err/50 bg-err/10', icon: 'text-err', Icon: CircleX },
  none: { box: 'bg-muted/60', icon: 'text-muted-foreground', Icon: Info },
} as const;
function Box({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  const { box, icon, Icon } = TONES[tone];
  return (
    <div role="status" className={cn('flex min-h-16 gap-2 rounded-lg border px-3 py-2', box)}>
      <Icon className={cn('mt-1 size-4 shrink-0', icon)} />
      <div className="min-w-0 text-sm">{children}</div>
    </div>
  );
}

const isOther = ({ from, to }: Swap) => from?.material !== to?.material || from?.length !== to?.length;
/** What is swapped for what. That there are fewer battens of the same size says little beside that. */
function Swaps({ swaps }: { swaps: readonly Swap[] }) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const told = swaps.some(isOther) ? swaps.filter(isOther) : swaps;
  const size = (s: SwapSize) => {
    const m = find(s.material);
    const name = m ? sizeOf(m, u.units).replace(/ \(.*\)$/, '') : s.material;
    return s.length ? `${name}, ${u.len(s.length)}` : name;
  };
  if (!told.length) return null;
  return (
    <ul className="divide-y text-sm">
      {told.map((s) => (
        <li key={JSON.stringify(s)} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5">
          <span>
            {t(`role.${s.role as 'beam'}`)}{' '}
            <span className="text-muted-foreground tabular-nums">
              {s.was === s.count ? '' : `${s.was} → `}
              {t('qty.pcs', { count: s.count, n: String(s.count) })}
            </span>
          </span>
          <span className="flex flex-wrap items-center gap-x-1.5">
            {s.from && <span className="text-muted-foreground">{size(s.from)}</span>}
            {s.from && s.to && isOther(s) && <ArrowRight aria-hidden className="size-3.5 shrink-0" />}
            {s.to && isOther(s) && <span className="font-medium">{size(s.to)}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Left({ lines }: { lines: readonly (string | 0)[] }) {
  const said = lines.filter(Boolean).join(' ');
  return said ? <p className="text-sm text-muted-foreground">{said}</p> : null;
}
