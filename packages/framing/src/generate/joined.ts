import type { Flat } from '@buildkit/geometry';
import type { Axes } from './axes';
import type { Frame, Line } from './around';
import { overlap, rectOf, type Rect } from './region';

/** One part of a deck: its axes and its frame. */
export interface Framed {
  readonly a: Axes;
  readonly frame: Frame;
}
interface Between {
  /** Width of a beam. */
  readonly beam: number;
  /** From the end of one beam to the side of another at most, mm. */
  readonly most: number;
  /** What stands where beams are. */
  readonly inWay: readonly Rect[];
}

/**
 * The parts of a deck with their frames joined at corners: a beam that ends just short of one that
 * crosses its way in the next part goes on to that and hangs on it, and two piles are not driven side
 * by side there. A beam that carries another does not hang itself, so that no two hold each other up.
 */
export function joined<T extends Framed>(parts: readonly T[], by: Between): T[] {
  const [carries, hangs] = [new Set<Line>(), new Set<Line>()];
  return parts.map((p) => {
    const beams = p.frame.beams.map((line) => {
      let now = line;
      for (const end of ['from', 'to'] as const) {
        if (carries.has(line)) continue;
        const next = parts.flatMap((q) => (q === p ? [] : reached(p.a, now, end, q, by))).filter((x) => !hangs.has(x.on));
        if (!next.length) continue;
        const { on, gap } = next.reduce((a, b) => (b.gap < a.gap ? b : a));
        const at = end === 'to' ? now.to + gap : now.from - gap;
        carries.add(on);
        hangs.add(line);
        now = { ...now, [end]: at, props: [...(now.props ?? []), at].sort((a, b) => a - b) };
      }
      return now;
    });
    return { ...p, frame: { ...p.frame, beams } };
  });
}

/** The beams of another part that one comes to when it goes on past its end, and how far off they are. */
function reached(a: Axes, line: Line, end: 'from' | 'to', { a: other, frame }: Framed, { beam, most, inWay }: Between) {
  const flat = (u: number, v = line.at): Flat => {
    const p = a.at(u, v, 0);
    return [p.x, p.y];
  };
  const out = end === 'to' ? 1 : -1;
  const from = line[end];
  const [here, there] = [other.back(flat(from)), other.back(flat(from + out))];
  const way = there[1] - here[1];
  // it runs along those of the other part, and meets none
  if (Math.abs(way) < 0.5) return [];
  return frame.beams.flatMap((on) => {
    const gap = (on.at - here[1]) * way - beam / 2;
    if (gap < -1 || gap > most || on.from > here[0] - beam / 2 || on.to < here[0] + beam / 2) return [];
    const strip = rectOf([flat(from, line.at - beam / 2), flat(from + out * gap, line.at + beam / 2)]);
    return inWay.some((r) => overlap(r, strip)) ? [] : [{ on, gap: Math.max(0, gap) }];
  });
}
