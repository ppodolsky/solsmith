import { ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isFree, presetOf, type Coat } from '@buildkit/framing';
import { Button } from '@/components/ui/button';
import { find, useProject } from '@/project/store';
import { LengthInput } from '../LengthInput';
import { useUnits } from '../model/derived';
import { MaterialSelect } from '../ui';

const LAID = ['sheet', 'roll', 'slab', 'cover', 'block', 'bulk'] as const;
const GAP = 25; // mm of air with nothing to hold it off
const NO_BATTENS = '';

/** Layers one after another: each a material, or air behind battens. */
export function Coats({ title, coats, onValue }: { title: string; coats: readonly Coat[]; onValue: (coats: readonly Coat[]) => void }) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const { shell } = presetOf(useProject((s) => s.model.preset));
  const put = (i: number, coat: Coat) => onValue(coats.map((c, k) => (k === i ? coat : c)));
  return (
    <div role="group" aria-label={title} className="space-y-1.5 sm:col-span-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {!coats.length && <p className="text-xs text-muted-foreground">{t('coats.none')}</p>}
      <ol className="space-y-1.5">
        {coats.map((c, i) => {
          const m = c.material === null ? undefined : find(c.material);
          const name = t('coats.layer', { n: String(i + 1) });
          const pours = isFree(m);
          return (
            <li key={i} className="flex items-start gap-1.5">
              <div className="grid min-w-0 flex-1 gap-1.5 sm:grid-cols-[minmax(0,1fr)_10rem]">
                <MaterialSelect
                  aria-label={name}
                  kinds={LAID}
                  value={c.material}
                  none={t('coats.air')}
                  onValue={(id) => put(i, coatOf(id, c, shell.furring))}
                />
                {pours || (!m && !c.batten) ? (
                  <LengthInput
                    aria-label={`${t('coats.thickness')}, ${name}`}
                    value={c.thickness ?? (m && 'layers' in m ? (m.layers[0] ?? null) : m && 'walls' in m ? (m.walls[0] ?? null) : GAP)}
                    min={1}
                    max={2000}
                    digits={1}
                    onValue={(v) => v != null && put(i, { ...c, thickness: v })}
                  />
                ) : m?.kind === 'slab' || !m ? (
                  <MaterialSelect
                    aria-label={`${t('coats.battens')}, ${name}`}
                    kinds={['stick']}
                    only={(s) => s.kind === 'stick' && s.height <= 160 && !s.profile}
                    value={c.batten ?? NO_BATTENS}
                    none={t('coats.noBattens')}
                    onValue={(id) => put(i, battened(c, id))}
                  />
                ) : (
                  <span className="hidden self-center text-xs text-muted-foreground sm:block">
                    {m.kind === 'roll' ? '' : 'thickness' in m && m.thickness ? u.thick(m.thickness) : ''}
                  </span>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="max-sm:hidden"
                disabled={i === 0}
                aria-label={`${t('coats.up')}: ${name}`}
                onClick={() => onValue(coats.map((x, k) => (k === i - 1 ? c : k === i ? coats[i - 1]! : x)))}
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="text-destructive"
                aria-label={`${t('coats.remove')}: ${name}`}
                onClick={() => onValue(coats.filter((_, k) => k !== i))}
              >
                <Trash2 />
              </Button>
            </li>
          );
        })}
      </ol>
      <Button type="button" variant="outline" size="sm" onClick={() => onValue([...coats, { material: shell.firm }])}>
        <Plus /> {t('coats.add')}
      </Button>
    </div>
  );
}

/** Another material in place of one: air needs battens to hold it open, what is poured a thickness. */
function coatOf(id: string | null, old: Coat, furring: string): Coat {
  if (id === null) return { material: null, batten: old.batten ?? furring };
  const m = find(id);
  if (isFree(m)) return { material: id, thickness: old.thickness ?? (m.kind === 'bulk' ? m.layers[0] : m.walls[0]) ?? 100 };
  return { material: id, ...(old.batten && old.material !== null && m?.kind === 'slab' && { batten: old.batten }) };
}
function battened({ batten: _, ...rest }: Coat, id: string | null): Coat {
  if (id) return { ...rest, batten: id };
  return rest.material === null ? { ...rest, thickness: rest.thickness ?? GAP } : rest;
}
