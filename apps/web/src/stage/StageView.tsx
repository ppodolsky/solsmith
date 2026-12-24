import { Box, Maximize } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Stage, type Carry, type Grid, type GuideLine, type Point3, type Shape, type TapEvent, type ViewName } from './Stage';

export interface StageViewProps {
  readonly label: string;
  readonly shapes: readonly Shape[];
  readonly grid: Grid | null;
  readonly guides?: readonly GuideLine[];
  readonly marker?: Point3 | null;
  readonly onTap?: (e: TapEvent, stage: Stage) => void;
  readonly onHover?: (e: TapEvent | null, stage: Stage) => void;
  /** The right button, or a finger held still. */
  readonly onMenu?: (e: TapEvent, stage: Stage) => void;
  /** Says whether a drag from here takes hold of something instead of turning the view. */
  readonly onGrab?: (e: TapEvent, stage: Stage) => boolean;
  readonly onDrag?: (e: TapEvent, stage: Stage) => void;
  readonly onDrop?: (e: TapEvent | null) => void;
  readonly carry?: Carry | null;
  /** The view is fitted again whenever this changes. */
  readonly fitKey?: string | number;
  /** What lies over the picture and follows the view. */
  readonly over?: (stage: Stage) => ReactNode;
}

const NO_GUIDES: readonly GuideLine[] = [];
const VIEWS: readonly ViewName[] = ['iso', 'top', 'front', 'side'];

/** The 3D view with its view buttons. */
export function StageView({
  label,
  shapes,
  grid,
  guides = NO_GUIDES,
  marker = null,
  carry = null,
  onTap,
  onHover,
  onMenu,
  onGrab,
  onDrag,
  onDrop,
  fitKey,
  over,
}: StageViewProps) {
  const { t } = useTranslation('framing');
  const host = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let s: Stage;
    try {
      s = new Stage(host.current!, label);
    } catch {
      setFailed(true); // no WebGL
      return;
    }
    setStage(s);
    return () => {
      setStage(null);
      s.dispose();
    };
  }, [label]);

  useEffect(() => stage?.setGrid(grid), [stage, grid]);
  useEffect(() => stage?.setShapes(shapes), [stage, shapes]);
  useEffect(() => stage?.setCarry(carry), [stage, carry]);
  useEffect(() => stage?.setGuides(guides, marker), [stage, guides, marker]);
  useEffect(() => {
    if (!stage) return;
    stage.onTap = onTap ? (e) => onTap(e, stage) : null;
    stage.onHover = onHover ? (e) => onHover(e, stage) : null;
    stage.onMenu = onMenu ? (e) => onMenu(e, stage) : null;
    stage.onGrab = onGrab ? (e) => onGrab(e, stage) : null;
    stage.onDrag = onDrag ? (e) => onDrag(e, stage) : null;
    stage.onDrop = onDrop ?? null;
  }, [stage, onTap, onHover, onMenu, onGrab, onDrag, onDrop]);
  useEffect(() => stage?.view('iso'), [stage, fitKey]);

  if (failed)
    return <div className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">{t('stage.noWebgl')}</div>;
  return (
    <div className="relative h-full min-h-0 w-full overflow-hidden rounded-lg">
      <div ref={host} className="absolute inset-0" />
      {stage && over?.(stage)}
      <div
        className="absolute top-1.5 right-1.5 flex gap-1 rounded-md bg-card/80 p-0.5 backdrop-blur"
        role="group"
        aria-label={t('stage.views')}
      >
        {VIEWS.map((v) => (
          <Button
            key={v}
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => stage?.view(v)}
            aria-label={t(`stage.view.${v}`)}
          >
            {v === 'iso' ? <Box /> : t(`stage.view.${v}`)}
          </Button>
        ))}
        <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => stage?.fit()} aria-label={t('stage.fit')}>
          <Maximize />
        </Button>
      </div>
    </div>
  );
}
