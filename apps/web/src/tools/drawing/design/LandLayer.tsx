import { useMemo } from 'react';
import { contourInterval, landMesh } from '@buildkit/terrain';
import { toScreen, useView } from '@/drawing';
import { useProject } from '@/project/store';

/** Lines of equal level of the land, under the drawing. */
export function LandLayer() {
  const v = useView();
  const land = useProject((s) => (s.view.showModel ? s.model.land : undefined));
  const lines = useMemo(() => land && landMesh(land, contourInterval(land)).contours, [land]);
  if (!lines) return null;
  let path = '';
  for (let i = 0; i < lines.length; i += 6) {
    const [a, b] = [toScreen(v, { x: lines[i]!, y: lines[i + 1]! }), toScreen(v, { x: lines[i + 3]!, y: lines[i + 4]! })];
    path += `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
  }
  return <path d={path} fill="none" stroke="var(--draw-muted)" strokeWidth={1} opacity={0.5} pointerEvents="none" />;
}
