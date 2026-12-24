import type { Language } from '../materials/materials';
import { materialName } from '../materials/materials';
import { markText, type LengthUnits } from '../materials/units';
import { csvOf } from '../order/order';
import { pieceFacts, type CutoutFacts } from './drawing';
import type { SawPlan } from './map';

export interface PiecesCsv {
  readonly headers: readonly string[];
  readonly lang: Language;
  readonly decimal: string;
  readonly in: LengthUnits;
  /** A cutout in words. */
  cutout: (c: CutoutFacts) => string;
}
/** The pieces to saw. Columns: mark, material, count, length from tip to tip, near edge, far edge, angle at the start and at the end, what is sawn out. */
export function piecesCsv(plans: readonly SawPlan[], o: PiecesCsv): string {
  const text = (mm: number) => (o.in === 'mm' ? markText(mm, 'mm').replace('.', o.decimal) : markText(mm, 'ftin'));
  const rows = plans.flatMap(({ material, kinds }) =>
    kinds.map((k) => {
      const f = pieceFacts(k);
      return [
        k.mark,
        materialName(material, o.lang, o.in),
        String(k.ids.length),
        ...[f.length, f.near, f.far].map(text),
        ...k.angles.map((a) => String(a).replace('.', o.decimal)),
        f.cutouts.map(o.cutout).join('; '),
      ];
    }),
  );
  return csvOf([o.headers, ...rows], o.decimal);
}
