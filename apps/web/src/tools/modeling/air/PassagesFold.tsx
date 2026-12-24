import { useTranslation } from 'react-i18next';
import type { Flows, Passage } from '@buildkit/framing';
import { FoldCard } from '@/components/fold';
import { NumberTable } from '../heat/NumberTable';
import { useUnits } from '../model/derived';
import { sideOf } from './report';

/** Every arrow of the picture in numbers, those alike on one side together. */
export function PassagesFold({ f }: { f: Flows }) {
  const { t } = useTranslation('air');
  const u = useUnits();
  const rows = new Map<string, { by: Passage['by']; side: ReturnType<typeof sideOf>; in: number; out: number }>();
  for (const p of f.passages) {
    const side = sideOf(p.way);
    const old = rows.get(`${p.by} ${side}`) ?? { by: p.by, side, in: 0, out: 0 };
    rows.set(`${p.by} ${side}`, { ...old, in: old.in + p.in, out: old.out + p.out });
  }
  const seen = [...rows.values()].filter((r) => r.in + r.out >= 0.5).sort((a, b) => b.in + b.out - a.in - a.out);
  const flow = (v: number) => (v < 0.5 ? '' : u.flow(v));
  return (
    <FoldCard title={t('table.title')} note={t(`day.${f.day}`).toLowerCase()} lazy>
      <NumberTable
        head={['', t('table.in'), t('table.out')]}
        rows={seen.map((r) => ({
          name: t('table.place', { what: t(`table.of.${r.by}`), side: t(`table.side.${r.side}`) }),
          cells: [flow(r.in), flow(r.out)],
        }))}
      />
    </FoldCard>
  );
}
