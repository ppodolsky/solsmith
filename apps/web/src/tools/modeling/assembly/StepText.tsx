import { ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  CONNECTOR_FAMILIES,
  connectorOf,
  CUTOUT_KINDS,
  fastenerSize,
  partName,
  PRODUCTS,
  type Fastener,
  type PartId,
  type Step,
} from '@buildkit/framing';
import { DOCS, type Ref } from '@buildkit/norms';
import { Fold } from '@/components/fold';
import { find, useProject } from '@/project/store';
import { useLoadUnits } from '../loads/site';
import { useMaterialLanguage, useUnits } from '../model/derived';
import { deepest } from './joints';
import { factWords, linesOf } from './words';

/** What to do in a step, in the order of work. */
export function StepLines({ step }: { step: Step }) {
  const hasFloor = useProject((s) =>
    s.model.items.some((i) => i.kind !== 'box' && i.kind !== 'part' && (i.role === 'slab' || i.role === 'joist')),
  );
  const { t } = useTranslation('assembly');
  const words = factWords(step.facts, useUnits());
  const how = useHow(step);
  // how to nail hangers says that there are some
  const lines = linesOf(step, hasFloor).filter((line) => line !== 'hang' || !how.some((h) => h.line === 'hanger'));
  return (
    <ol className="list-decimal space-y-1.5 pl-5 text-sm">
      {lines.map((line) => (
        <li key={line}>{t(`do.${step.kind}.${line}` as 'do.other.place', { replace: words })}</li>
      ))}
      {how.map(({ line, ...sizes }) => (
        <li key={line}>{t(`how.${line}`, sizes)}</li>
      ))}
    </ol>
  );
}

/** How the connectors of a step are put on, and what is sawn for its joints: a line for each sort. */
function useHow({ joints }: Step) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const parts = joints.flatMap((f) => connectorOf(f.fixing.part) ?? []);
  /** "Ring nail 4×40, 4×60": each sort by its name once. */
  const named = (all: readonly { readonly what: Fastener; readonly d: number; readonly length: number }[]) => {
    const sorts = new Map<string, Set<string>>();
    for (const n of all) {
      const name = t(`fastener.${n.what as 'nail'}`);
      sorts.set(name, (sorts.get(name) ?? new Set()).add(fastenerSize(n.what, n, u.units)));
    }
    return [...sorts].map(([name, sizes]) => `${name} ${[...sizes].join(', ')}`).join('; ');
  };
  const families = CONNECTOR_FAMILIES.flatMap((line) => {
    const nails = named(parts.filter((c) => c.family === line).map((c) => c.nails));
    return nails ? [{ line, nails, deep: '' }] : [];
  });
  const cuts = CUTOUT_KINDS.flatMap((line) => {
    const cut = deepest(joints.filter((f) => f.cut?.isMade && f.cut.kind === line));
    return cut ? [{ line, nails: '', deep: u.len(Math.round(cut.deep)) }] : [];
  });
  const beside = (['side', 'block'] as const).flatMap((line) => {
    const own = joints.filter(({ joint, fixing }) => joint.kind === 'side' && (fixing.by === 'block') === (line === 'block'));
    const nails = named(own.map(({ fixing: { d, length } }) => ({ what: 'bolt', d, length })));
    return nails ? [{ line, nails, deep: '' }] : [];
  });
  return [...cuts, ...families, ...beside];
}

/** What to have at hand for a step. */
export function StepPieces({ step }: { step: Step }) {
  const u = useUnits();
  const lang = useMaterialLanguage();
  const name = ({ material, part, coat, yard, length, d, d2 }: Step['pieces'][number]) => {
    if (coat) return PRODUCTS[coat].label[lang];
    if (part) return partName({ part: part as PartId, ...(length && { length }), ...(d && { d }), ...(d2 && { d2 }) }, lang, u.units);
    const m = find(material!);
    return [m ? u.name(m) : material, yard?.[lang]].filter(Boolean).join(', ');
  };
  return (
    <ul className="space-y-1 text-sm">
      {step.pieces.map((p) => (
        <li
          key={`${p.material ?? p.part ?? p.coat} ${p.length ?? p.litres ?? 0} ${p.d ?? 0}/${p.d2 ?? 0} ${p.yard?.en ?? ''} ${p.mark ?? ''}`}
          className="flex justify-between gap-3"
        >
          <span className="min-w-0">
            {p.mark && <strong className="mr-1.5 font-mono font-semibold">{p.mark}</strong>}
            {name(p)}
          </span>
          <span className="shrink-0 font-mono">
            {p.material && p.length ? `${u.len(p.length)} × ` : p.litres ? `${u.liquid(p.litres)} × ` : ''}
            <strong className="font-semibold">{p.count}</strong>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Documents behind a step and its joints, each named once. */
export function StepSources({ step }: { step: Step }) {
  const { t } = useTranslation('assembly');
  const { clause } = useLoadUnits();
  const refs = new Map<string, Ref>();
  for (const r of [...step.refs, ...step.joints.flatMap((j) => [j.ref ?? [], (j.cut?.isMade && j.cut.most?.ref) || []].flat())])
    refs.set(`${r.doc} ${r.clause}`, r);
  if (!refs.size) return null;
  return (
    <Fold title={t('sources')}>
      <ul className="space-y-1">
        {[...refs].map(([key, r]) => (
          <li key={key}>
            <a href={DOCS[r.doc].url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:underline">
              {DOCS[r.doc].number}, {clause(r.clause)} <ExternalLink className="size-3.5 shrink-0" />
            </a>
          </li>
        ))}
      </ul>
    </Fold>
  );
}
