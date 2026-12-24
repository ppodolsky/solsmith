import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { landSize, shifted } from '@buildkit/terrain';
import { placeOf } from '@buildkit/framing';
import { Workbench } from '@/components/workbench';
import { HistoryButtons } from '@/project/HistoryButtons';
import { useHistoryKeys } from '@/project/historyKeys';
import { doing, findIn, useProject } from '@/project/store';
import type { Stage, TapEvent } from '@/stage/Stage';
import { StageView } from '@/stage/StageView';
import { shapesOf } from '../design/scene';
import { useEditor, type Layer } from '../model/editor';
import { LandCard } from './LandCard';
import { PlaceCard } from './PlaceCard';
import { StandsCard } from './StandsCard';
import { zeroOf } from './land';

const NOTHING_HIDDEN: readonly Layer[] = [];
const FLAT = { min: { x: -4000, y: -4000 }, max: { x: 12_000, y: 10_000 }, level: 0, step: 1000 };

/** The land under the project: where the building stands on it, what reaches the ground, and what digging it takes. */
export default function SiteMode() {
  const { t } = useTranslation('site');
  const model = useProject((s) => s.model);
  const seen = useProject((s) => s.seen);
  const selection = useEditor((s) => s.selection);
  const [placing, setPlacing] = useState(false);
  useHistoryKeys();
  const { land } = model;
  const shapes = useMemo(() => shapesOf(model, selection, NOTHING_HIDDEN), [model, selection]);

  const onTap = useCallback(
    (e: TapEvent, stage: Stage) => {
      if (!placing || !land) {
        const hit = stage.hit(e.clientX, e.clientY);
        useEditor.getState().select(hit ? [hit.id] : []);
        return;
      }
      const spot = stage.surface(e.clientX, e.clientY);
      if (!spot) return;
      const { min, max } = placeOf(model, findIn(model));
      const { at } = shifted(land, { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2 }, spot);
      doing.now('land', { at, zero: zeroOf(model) });
      setPlacing(false);
    },
    [placing, land, model],
  );
  const size = land && landSize(land);

  return (
    <div className="touch-targets h-full">
      <Workbench
        className="h-[62vh] min-h-[360px]"
        tools={
          <div className="flex items-center gap-2">
            <HistoryButtons />
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {t(placing ? 'hint.place' : land ? 'hint.land' : 'hint.none')}
            </p>
          </div>
        }
        stage={
          <StageView
            label={t('stage')}
            shapes={shapes}
            grid={land ? null : FLAT}
            onTap={onTap}
            // another land is another view; the building moving over it is not
            fitKey={`${seen}/${size?.x}/${size?.y}`}
          />
        }
        panel={
          <>
            <LandCard placing={placing} setPlacing={setPlacing} />
            <StandsCard />
            {land && <PlaceCard land={land} />}
          </>
        }
      />
    </div>
  );
}
