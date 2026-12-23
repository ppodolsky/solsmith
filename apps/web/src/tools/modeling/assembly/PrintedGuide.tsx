import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { jointRows, type Step } from '@buildkit/framing';
import { useProject } from '@/project/store';
import { JointPicture } from './JointPicture';
import { rowKey, useFixingWords } from './joints';
import { StepLines, StepPieces } from './StepText';

/** The whole guide on paper, a picture to every step. Asks the browser to print as soon as it is drawn. */
export function PrintedGuide({ steps, pictures, onDone }: { steps: readonly Step[]; pictures: readonly string[]; onDone: () => void }) {
  const { t } = useTranslation('assembly');
  const { t: tf } = useTranslation('framing');
  const { t: tp } = useTranslation('project');
  const name = useProject((s) => s.name);
  const words = useFixingWords();
  useEffect(() => {
    let isGone = false;
    window.addEventListener('afterprint', onDone);
    const images = [...document.querySelectorAll<HTMLImageElement>('.print-sheet img')];
    void Promise.allSettled(images.map((i) => i.decode())).then(() => isGone || window.print());
    return () => {
      isGone = true;
      window.removeEventListener('afterprint', onDone);
    };
  }, [onDone]);
  return createPortal(
    <article className="print-sheet space-y-6 bg-white text-black">
      <header>
        <h1 className="text-xl font-semibold">{name || tp('untitled')}</h1>
        <p className="text-sm">{tf('notStructural')}</p>
      </header>
      {steps.map((s, i) => (
        <section key={s.kind} className="space-y-3">
          <div className="break-inside-avoid space-y-3">
            <h2 className="text-base font-semibold">
              {i + 1}. {t(`step.${s.kind}`)}
            </h2>
            {pictures[i] && <img src={pictures[i]} alt="" className="h-72 w-full object-contain" />}
            <StepLines step={s} />
          </div>
          {s.pieces.length > 0 && <StepPieces step={s} />}
          {jointRows(s.joints).map((r) => (
            <div key={rowKey(r)} className="flex break-inside-avoid items-center gap-4 text-sm">
              <div className="w-56 shrink-0">
                <JointPicture fixed={r.joints[0]!} label="" />
              </div>
              <p>
                <strong>{t(`joints.kind.${r.kind}`)}</strong>
                <br />
                {words(r.fixing)}, {t('joints.places', { count: r.joints.length })}
              </p>
            </div>
          ))}
        </section>
      ))}
    </article>,
    document.body,
  );
}
