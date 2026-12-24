import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { depthFor, memberLength, planElementId, planLinkOf, standsOf, type Stand } from '@buildkit/framing';
import { Field } from '@/components/field';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { doing, findIn, useProject } from '@/project/store';
import { LengthInput } from '../LengthInput';
import { useUnits } from '../model/derived';
import { useEditor } from '../model/editor';

const OFF = 5; // mm that a post may hang over the ground or be in it

/** Piles and posts one by one: the ground at each, how far it is out of it and how deep in it. */
export function StandsCard() {
  const { t } = useTranslation('site');
  const u = useUnits();
  const model = useProject((s) => s.model);
  const elements = useProject((s) => s.design.doc.elements);
  const selection = useEditor((s) => s.selection);
  const [depth, setDepth] = useState<number | null>(null);
  const [short, setShort] = useState(0);
  const rows = useMemo(() => {
    const find = findIn(model);
    const sheet = planLinkOf(model)?.sheet;
    const labels = new Map(elements.map((e) => [e.id, e.label]));
    return standsOf(model, find).map((s) => {
      const needs = s.kind === 'pile' ? (depth ?? depthFor(model, find(s.item.material))) : 0;
      const isOff = s.kind === 'pile' ? s.depth - s.fill < needs - 1 : Math.abs(s.above) > OFF;
      const label = sheet === undefined ? undefined : labels.get(planElementId(sheet, s.item.id));
      return { ...s, needs, isOff: isOff || s.above < -OFF, label };
    });
  }, [model, elements, depth]);
  const piles = rows.filter((r) => r.kind === 'pile');
  const wrong = rows.filter((r) => r.isOff).length;
  if (!rows.length) return null;

  const fit = () => setShort((doing.now('fitToGround', 'all', ...(depth === null ? [] : [{ depth }])) as readonly unknown[]).length);
  const name = (r: Stand & { label?: string }, i: number) => r.label || `${t(`stands.${r.kind}`)} ${i + 1}`;
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 text-card-foreground shadow-sm">
      <h2 className="text-sm font-semibold">{t('stands.title')}</h2>
      <p className={cn('text-sm font-medium', wrong ? 'text-err' : 'text-ok')}>
        {wrong ? t('stands.wrong', { count: wrong, all: String(rows.length) }) : t('stands.fine')}
      </p>
      {piles.length > 0 && (
        <Field label={t('stands.depth')} htmlFor="stands-depth">
          <LengthInput id="stands-depth" value={depth ?? piles[0]!.needs} min={100} max={60_000} onValue={(v) => setDepth(v)} />
        </Field>
      )}
      <Button className="w-full" variant={wrong ? 'default' : 'outline'} onClick={fit}>
        {t('stands.fit')}
      </Button>
      {short > 0 && wrong > 0 && <p className="text-sm text-warn">{t('stands.short', { count: short })}</p>}
      {rows.some((r) => r.fill > 1) && <p className="text-xs text-muted-foreground">{t('stands.fill')}</p>}
      <div className="max-h-72 overflow-auto">
        <table className="w-full text-right font-mono text-xs">
          <thead className="font-sans text-muted-foreground">
            <tr>
              <th className="py-1 text-left font-normal">{t('stands.name')}</th>
              <th className="font-normal">{t('stands.ground')}</th>
              <th className="font-normal">{t('stands.above')}</th>
              <th className="font-normal">{t('stands.deep')}</th>
              <th className="pl-2 font-normal">{t('stands.length')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.item.id} className={cn('border-t', selection.includes(r.item.id) && 'bg-accent/60')}>
                <td className="py-1.5 text-left font-sans">
                  <button type="button" className="hover:underline" onClick={() => useEditor.getState().select([r.item.id])}>
                    {name(r, i)}
                  </button>
                </td>
                <td>{u.bare(r.ground)}</td>
                <td className={cn((r.above < -OFF || (r.kind === 'post' && r.isOff)) && 'text-err')}>{u.bare(r.above)}</td>
                <td className={cn(r.kind === 'pile' && r.isOff && 'text-err')}>{r.kind === 'pile' ? u.bare(r.depth) : '—'}</td>
                <td>{u.bare(memberLength(r.item))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
