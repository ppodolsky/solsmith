import type { FramingModel, Step } from '@buildkit/framing';
import { Stage } from '@/stage/Stage';
import { stepShapes } from './scene';

/** A picture of every step for the printed guide; none where the browser cannot draw in 3D. */
export function picturesOf(model: FramingModel, steps: readonly Step[]): string[] {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-9999px;width:960px;height:600px';
  document.body.append(host);
  let stage: Stage | undefined;
  try {
    stage = new Stage(host, '');
    return steps.map((_, i) => {
      stage!.setShapes(stepShapes(model, steps, i, null));
      stage!.view('iso');
      return stage!.picture();
    });
  } catch {
    return []; // no WebGL
  } finally {
    stage?.dispose();
    host.remove();
  }
}
