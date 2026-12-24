import { CircleCheck, CircleHelp, CircleX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Fixed, JointWay, JointWays as Ways } from '@buildkit/framing';
import { cn } from '@/lib/utils';
import { useMoney } from '../design/said';
import { useJudged } from '../loads/site';
import { setJoint, useFixingWords } from './joints';

/** The ways to make a kind of joint, to choose from: what each takes, whether it holds and what it comes to. */
export function JointWays({ ways: { kind, ways, now, best, why }, like }: { ways: Ways; like: Fixed }) {
  const { t } = useTranslation('assembly');
  const words = useFixingWords();
  const money = useMoney();
  const chosen = ways.find((w) => isSame(w, now)) ?? ways.find((w) => w.by === now.by);
  const isForced = ways.some((w) => w.joints.some((f) => f.force));
  // the joint that is shown, made that way
  const fixing = (w: JointWay) => ((w === chosen ? now : w).joints.find((f) => f.joint.id === like.joint.id) ?? w.joints[0]!).fixing;
  if (ways.length < 2) return null;
  return (
    <fieldset className="space-y-1.5">
      <legend className="sr-only">{t('joints.by')}</legend>
      {ways.map((w) => {
        const { bad, price, joints } = w === chosen ? now : w;
        return (
          <label
            key={w.by}
            className="flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2 text-sm has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
          >
            <input
              type="radio"
              name={`joint-${kind}`}
              className="mt-0.5 size-4 shrink-0 accent-primary"
              checked={w === chosen}
              onChange={() => setJoint(kind, Object.keys(w.spec).length ? w.spec : null)}
            />
            <span className="min-w-0 flex-1">
              <span className="block font-medium first-letter:uppercase">{words(fixing(w))}</span>
              {w === best && <span className="block text-xs text-muted-foreground">{t(`joints.why.${why}`)}</span>}
            </span>
            <span className="flex shrink-0 flex-col items-end gap-0.5 text-xs">
              {price !== null && <span className="font-mono">{money({ total: price, isAbout: true })}</span>}
              <Verdict bad={bad} all={joints} isForced={isForced} />
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

const isSame = (a: JointWay, b: JointWay): boolean => JSON.stringify(a.spec) === JSON.stringify(b.spec);

/** Whether a way holds, in a word. */
function Verdict({ bad, all, isForced }: { bad: number; all: readonly Fixed[]; isForced: boolean }) {
  const { t } = useTranslation('assembly');
  const isJudged = useJudged().length > 0;
  const isUncounted = all.every((f) => f.holds === null);
  if (!bad && (!isForced || !isJudged)) return null;
  const [Icon, tone, word] = !bad
    ? ([CircleCheck, 'text-ok', t('joints.verdict.holds')] as const)
    : isUncounted
      ? ([CircleHelp, 'text-warn', t('joints.verdict.uncounted')] as const)
      : bad === all.length
        ? ([CircleX, 'text-err', t('joints.verdict.weak')] as const)
        : ([CircleX, 'text-err', t('joints.verdict.some', { bad: String(bad), all: String(all.length) })] as const);
  return (
    <span className={cn('inline-flex items-center gap-1', tone)}>
      <Icon className="size-3.5" aria-hidden /> {word}
    </span>
  );
}
