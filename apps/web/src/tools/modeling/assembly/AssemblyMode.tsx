import { ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { jointRows, type StepKind } from '@buildkit/framing';
import { Fold } from '@/components/fold';
import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { Workbench } from '@/components/workbench';
import { useAssistant } from '@/project/assistant';
import { useHistoryKeys } from '@/project/historyKeys';
import { useProject } from '@/project/store';
import { StageView } from '@/stage/StageView';
import { VerdictLink } from '../loads/VerdictBlock';
import { useEditor } from '../model/editor';
import { NotStructural, Section } from '../ui';
import { JointRows } from './JointRows';
import { betterIn, joinBest, rowKey, useGuide, useHasSteelJoints } from './joints';
import { picturesOf } from './pictures';
import { PrintedGuide } from './PrintedGuide';
import { stepShapes } from './scene';
import { StepLines, StepPieces, StepSources } from './StepText';

/** One tap for all joints that something better is known for. */
function Better() {
  const { t } = useTranslation('assembly');
  const count = betterIn(useProject((s) => s.model)).length;
  if (!count) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted px-3 py-2 text-sm">
      <span>{t('joints.better', { count })}</span>
      <Button size="sm" onClick={joinBest}>
        {t('joints.best')}
      </Button>
    </div>
  );
}

const selectedIds = () => useEditor.getState().selection;

/** How to build it: one step at a time, what to take, what to do, and how the wood is fastened. */
export default function AssemblyMode() {
  const { t } = useTranslation('assembly');
  const model = useProject((s) => s.model);
  const steps = useGuide();
  const hasSteel = useHasSteelJoints();
  const [chosen, setChosen] = useState<StepKind | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [pictures, setPictures] = useState<readonly string[] | null>(null);
  useHistoryKeys();
  useAssistant(selectedIds);

  // a step can go when the model changes
  const at = Math.max(0, steps.findIndex((s) => s.kind === chosen)); // prettier-ignore
  const step = steps[at];
  const shown = useMemo(() => {
    if (!step || !open) return null;
    return jointRows(step.joints).find((r) => rowKey(r) === open)?.joints ?? null;
  }, [step, open]);
  const shapes = useMemo(() => (steps.length ? stepShapes(model, steps, at, shown) : []), [model, steps, at, shown]);
  const onPrinted = useCallback(() => setPictures(null), []);

  if (!step)
    return (
      <div className="mx-auto max-w-xl space-y-3 p-6 text-center">
        <p className="text-sm text-muted-foreground">{t('empty')}</p>
        <Button asChild>
          <Link to="/modeling/design">{t('toModel')}</Link>
        </Button>
      </div>
    );

  const go = (i: number) => {
    setChosen(steps[i]!.kind);
    setOpen(null);
  };
  const pieces = step.pieces.reduce((s, p) => s + p.count, 0);
  return (
    <div className="touch-targets h-full">
      <Workbench
        className="h-[52vh] min-h-[340px]"
        tools={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" disabled={at === 0} onClick={() => go(at - 1)} aria-label={t('previous')}>
              <ChevronLeft />
            </Button>
            <NativeSelect
              className="min-w-0 flex-1 sm:max-w-72 [&>select]:font-sans"
              aria-label={t('steps')}
              value={step.kind}
              onChange={(e) => go(steps.findIndex((s) => s.kind === e.target.value))}
            >
              {steps.map((s, i) => (
                <option key={s.kind} value={s.kind}>
                  {i + 1}. {t(`step.${s.kind}`)}
                </option>
              ))}
            </NativeSelect>
            <Button
              variant={at === steps.length - 1 ? 'outline' : 'default'}
              size="icon"
              disabled={at === steps.length - 1}
              onClick={() => go(at + 1)}
              aria-label={t('next')}
            >
              <ChevronRight />
            </Button>
            <Button
              variant="outline"
              className="ml-auto max-sm:size-9 max-sm:px-0"
              onClick={() => setPictures(picturesOf(model, steps))}
              aria-label={t('print')}
            >
              <Printer /> <span className="max-sm:sr-only">{t('print')}</span>
            </Button>
          </div>
        }
        stage={<StageView label={t('view')} shapes={shapes} grid={null} fitKey={step.kind} />}
        panel={
          <>
            <Section
              title={t(`step.${step.kind}`)}
              action={
                <span className="text-xs text-muted-foreground" aria-live="polite">
                  {t('stepOf', { n: String(at + 1), all: String(steps.length) })}
                </span>
              }
            >
              <StepLines step={step} />
              {pieces > 0 && (
                <Fold title={t('pieces')} note={pieces}>
                  <StepPieces step={step} />
                </Fold>
              )}
              <StepSources step={step} />
            </Section>
            {step.joints.length > 0 && (
              <Section title={t('joints.title')}>
                <Better />
                <JointRows fixed={step.joints} open={open} onOpen={setOpen} />
              </Section>
            )}
            {hasSteel && <p className="px-4 text-sm text-muted-foreground">{t('joints.steel')}</p>}
            <VerdictLink />
            <NotStructural />
          </>
        }
      />
      {pictures && <PrintedGuide steps={steps} pictures={pictures} onDone={onPrinted} />}
    </div>
  );
}
