import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { workOf, type SawPlan } from '@buildkit/framing';
import { useProject } from '@/project/store';
import { useUnits } from '../model/derived';
import { HowToSaw, StickLines } from './CuttingMap';
import { PieceSheet } from './PieceDrawing';
import { StickBar } from './StickBar';
import { useSawWords } from './words';

/** The cutting map on paper, black on white: every stick with a box to tick, then every piece. Asks the browser to print. */
export function PrintedMap({ plans, onDone }: { plans: readonly SawPlan[]; onDone: () => void }) {
  const { t } = useTranslation('sawing');
  const { t: tp } = useTranslation('project');
  const name = useProject((s) => s.name);
  const u = useUnits();
  const words = useSawWords();
  useEffect(() => {
    window.addEventListener('afterprint', onDone);
    window.print();
    return () => window.removeEventListener('afterprint', onDone);
  }, [onDone]);
  return createPortal(
    <article className="print-sheet space-y-5 bg-white text-black">
      <header className="space-y-2">
        <h1 className="text-xl font-semibold">
          {t('title')}. {name || tp('untitled')}
        </h1>
        <HowToSaw />
        <p className="text-xs">{t('scale')}</p>
      </header>
      {plans.map((p) => {
        const longest = Math.max(...p.sticks.map((s) => s.stock));
        return (
          <section key={p.material.id} className="space-y-3">
            <div className="break-inside-avoid break-after-avoid">
              <h2 className="text-base font-semibold">{u.name(p.material)}</h2>
              <p className="text-xs">{words.work(workOf(p)).join(' · ')}</p>
            </div>
            {p.sticks.map((s) => (
              <div key={s.key} className="break-inside-avoid space-y-1">
                <p className="flex items-center gap-1.5 font-mono text-sm">
                  {u.long(s.stock)} × {s.ids.length}
                  {s.ids.length <= BOXES &&
                    s.ids.map((ids) => <span key={ids.join()} className="inline-block size-3.5 border border-black" />)}
                </p>
                <StickBar stick={s} high={p.material.height} longest={longest} label={words.marksIn(s)} />
                <StickLines stick={s} longest={longest} />
              </div>
            ))}
            <p className="font-mono text-sm">
              {p.kinds.filter(words.isPlain).map((k) => (
                <span key={k.key} className="mr-5 inline-block">
                  <strong>{k.mark}</strong> {u.mark(k.blank.length)} × {k.ids.length}
                </span>
              ))}
            </p>
            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
              {p.kinds
                .filter((k) => !words.isPlain(k))
                .map((k) => (
                  <div key={k.key} className="break-inside-avoid space-y-1">
                    <p className="font-mono text-sm">
                      <strong>{k.mark}</strong> {u.mark(k.blank.length)} × {k.ids.length}
                    </p>
                    <PieceSheet kind={k} isPrinted />
                  </div>
                ))}
            </div>
          </section>
        );
      })}
    </article>,
    document.body,
  );
}
/** More boxes to tick than this do not fit in a line. */
const BOXES = 24;
