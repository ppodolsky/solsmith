import { useTranslation } from 'react-i18next';
import {
  inTwelve,
  pieceFacts,
  SAW_TURNS,
  type CutoutFacts,
  type PieceKind,
  type SawLine,
  type SawnStick,
  type SawWork,
} from '@buildkit/framing';
import { fmt } from '@/lib/format';
import { useUnits } from '../model/derived';

/** Everything about sawing that is said in words, the same on the screen, on paper and in a file. */
export function useSawWords() {
  const { t } = useTranslation('sawing');
  const u = useUnits();
  const angle = (deg: number) => `${fmt(Math.abs(deg), 1)}°`;
  /** Which way a cut leans, as it is seen from the near edge. */
  const leaning = (deg: number) => (deg ? `${deg > 0 ? '/' : '\\'}${angle(deg)}` : '');
  /** As a slope, where people say it so and it is one. */
  const slope = (deg: number) => {
    const n = inTwelve(deg);
    const isIt = Math.abs((Math.atan(n / 12) * 180) / Math.PI - Math.abs(deg)) < 0.1;
    return u.units === 'ftin' && isIt ? ` (${t('drawing.twelve', { value: fmt(n, 2) })})` : '';
  };
  const cutout = (c: CutoutFacts): string => {
    const isWide = c.cutout.face === 'wide';
    const where = c.edge === null ? 'hole' : isWide ? c.edge : c.edge === 'near' ? 'front' : 'back';
    const size = { from: u.bare(c.from), to: u.bare(c.to), deep: u.bare(c.deep) };
    const corners = c.isSquare ? [] : c.corners.map((p) => t('cutout.corner', { along: u.bare(p.along), deep: u.bare(p.deep) }));
    const ways = c.isSquare ? [] : c.sides.flatMap((s) => (s.way ? [t(`cutout.${s.way}`, { value: u.bare(s.length) })] : []));
    return [`${t(`cutout.${c.cutout.kind}`)}: ${t(`cutout.${where}`, size)}`, ...corners, ...ways].join('; ');
  };
  return {
    angle,
    leaning,
    cutout,
    line: (l: SawLine) => {
      const at = `${u.mark(l.at)}${l.angle ? ` ${leaning(l.angle)}` : ''}`;
      return l.side === 'before' ? t('start', { at }) : at;
    },
    /** Nothing to draw: its length says it all. */
    isPlain: (k: PieceKind) => !k.cutouts.length && k.angles.every((a) => a === 0),
    marksIn: (s: SawnStick) => {
      const rows: { mark: string; count: number }[] = [];
      for (const { kind } of s.pieces)
        if (rows.at(-1)?.mark === kind.mark) rows.at(-1)!.count++;
        else rows.push({ mark: kind.mark, count: 1 });
      return rows.map((r) => (r.count > 1 ? `${r.count} × ${r.mark}` : r.mark)).join(' + ');
    },
    /** Everything but the drawing, one fact to a line. */
    piece: (k: PieceKind): string[] => {
      const f = pieceFacts(k);
      const isSquare = k.angles.every((a) => a === 0);
      const alike = Math.abs(f.near - f.far) < 0.6;
      const edges = alike ? t('drawing.edge', { value: u.bare(f.near) }) : t('drawing.edges', { near: u.bare(f.near), far: u.bare(f.far) });
      const slant = (a: number) => {
        const lean = u.bare(k.material.height * Math.tan((Math.abs(a) * Math.PI) / 180));
        const text = `${t('drawing.slant', { angle: angle(a), lean })}${slope(a)}`;
        return Math.abs(a) > SAW_TURNS ? `${text}; ${t('drawing.steep')}` : text;
      };
      const [a, b] = k.angles;
      const ends =
        a && Math.abs(a) === Math.abs(b)
          ? [`${t('drawing.both')}: ${slant(a)}`]
          : [...(a ? [`${t('drawing.start')}: ${slant(a)}`] : []), ...(b ? [`${t('drawing.end')}: ${slant(b)}`] : [])];
      return [
        ...(isSquare ? [t('drawing.square')] : [`${t('drawing.tip', { value: u.mark(f.length) })}; ${edges}`]),
        ...ends,
        ...f.cutouts.map(cutout),
      ];
    },
    work: (w: SawWork): string[] => [
      ...w.settings.map((s) => {
        const cuts = t('work.cuts', { angle: angle(s.angle), count: s.cuts });
        const text = s.angle ? `${cuts} (${s.marks.join(', ')})` : cuts;
        return s.angle > SAW_TURNS ? `${text}, ${t('work.byHand')}` : text;
      }),
      ...(w.blocks.length
        ? [t('work.blocks', { list: w.blocks.map((b) => `${u.mark(b.length)} (${b.marks.join(', ')})`).join(', ') })]
        : []),
    ],
  };
}
