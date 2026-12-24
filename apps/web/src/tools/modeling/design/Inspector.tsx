import { FlipVertical2, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  cutLength,
  isPileMaterial,
  massPerMetre,
  materialOf,
  substanceOf,
  itemPoints,
  boundsOf,
  memberLength,
  memberVolume,
  panelArea,
  panelThickness,
  whatOf,
  type Item,
  type Member,
  type Panel,
  type Part,
  type PanelMaterial,
  type StickMaterial,
} from '@buildkit/framing';
import { ActionButtons } from '@/components/actions';
import { Field, FieldRow } from '@/components/field';
import { Fold } from '@/components/fold';
import { NumberInput } from '@/components/number-input';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { ShopLink } from '@/tools/shop/ShopLink';
import { JointRows } from '../assembly/JointRows';
import { useFixed } from '../assembly/joints';
import { setItems } from '../model/actions';
import { LengthInput } from '../LengthInput';
import { useUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { doing, findIn, useProject } from '@/project/store';
import { SubjectFields } from '../loads/SubjectFields';
import { PieceLine } from '../sawing/PieceLine';
import { MaterialSelect } from '../ui';
import { WoodLine } from '../wood/WoodLine';
import { useItemActions } from './itemActions';
import { useLevelName, useLevels } from './selection';

const PANEL_KINDS = ['sheet', 'cover', 'roll', 'slab'] as const;

/**
 * What is selected: which of what it belongs to, what can be done with it, and what can be typed about
 * it. The first two are always the same and in the same place, whatever is selected.
 */
export function Inspector() {
  const { t } = useTranslation('framing');
  const model = useProject((s) => s.model);
  const { selection, select } = useEditor();
  const { levels, now } = useLevels();
  const nameOf = useLevelName();
  const actions = useItemActions();
  const items = useMemo(() => {
    const ids = new Set(selection);
    return model.items.filter((i) => ids.has(i.id));
  }, [model.items, selection]);
  if (!items.length || !now) return null;
  const [remove, others] = [actions.find((a) => a.isDestructive)!, actions.filter((a) => !a.isDestructive)];
  const title = nameOf(now);
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 text-card-foreground shadow-sm" aria-label={t('inspect.title')}>
      <div className="flex h-9 items-center gap-2 pointer-coarse:h-11">
        <h2 className={cn('min-w-0 flex-1 truncate text-sm font-semibold', levels.length > 1 && 'sr-only')}>{title}</h2>
        {levels.length > 1 && (
          <ToggleGroup
            type="single"
            variant="outline"
            className="min-w-0 flex-1"
            value={now.kind}
            onValueChange={(kind) => {
              const next = levels.find((l) => l.kind === kind);
              if (next) select(next.ids, levels[0]!.ids);
            }}
            aria-label={t('inspect.scope')}
          >
            {levels.map((l) => (
              <ToggleGroupItem
                key={l.kind}
                value={l.kind}
                title={nameOf(l)}
                // the names of wholes are long, and give way
                className={cn('px-2.5 text-xs', l.group || l.recipe ? 'min-w-0 shrink' : 'max-w-32')}
              >
                <span className="truncate">{nameOf(l)}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
        <Button variant="ghost" size="icon" className="shrink-0 text-destructive" onClick={remove.run} aria-label={t('inspect.delete')}>
          <Trash2 />
        </Button>
      </div>
      <ActionButtons actions={others} label={t('inspect.actions')} />
      <Properties items={items} />
    </section>
  );
}

/** All that is known of what is selected, and can be typed. */
function Properties({ items }: { items: readonly Item[] }) {
  const { t } = useTranslation('framing');
  const { t: ta } = useTranslation('assembly');
  const u = useUnits();
  const model = useProject((s) => s.model);
  const find = findIn(model);
  const first = items[0]!;
  const ids = items.map((i) => i.id);
  const members = items.filter((i): i is Member => i.kind === 'member');
  const panels = items.filter((i): i is Panel => i.kind === 'panel');
  const same = new Set(items.map(materialOf));
  const material = same.size === 1 ? [...same][0]! : null;
  const piles = members.filter((m) => isPileMaterial(find(m.material)));
  const bounds = boundsOf(items.flatMap((i) => [...itemPoints(i, find)]));
  return (
    <>
      {first.kind === 'part' && items.every((i) => i.kind === 'part' && i.part === first.part) && (
        <ShopLink part={first.part} sets={items.length} />
      )}
      {members.length === items.length && (piles.length === 0 || piles.length === items.length) && (
        <label className="grid gap-1.5 text-sm font-medium">
          {t('draw.material')}
          <MaterialSelect
            kinds={['stick']}
            piles={piles.length > 0}
            value={material}
            onValue={(id) => id && setItems(ids, { material: id })}
          />
        </label>
      )}
      {panels.length === items.length && (
        <div className="flex items-end gap-2">
          <label className="grid min-w-0 flex-1 gap-1.5 text-sm font-medium">
            {t('draw.material')}
            <MaterialSelect kinds={PANEL_KINDS} value={material} onValue={(id) => id && setItems(ids, { material: id })} />
          </label>
          <Button variant="outline" className="h-9 shrink-0" onClick={() => doing.now('flip', whatOf(model, ids))}>
            <FlipVertical2 /> {t('inspect.flip')}
          </Button>
        </div>
      )}
      {panels.length > 0 && <SubjectFields panels={panels} />}
      {items.length === 1 && first.kind === 'member' && <MemberFields m={first} mat={find(first.material) as StickMaterial | undefined} />}
      {items.length === 1 && first.kind === 'part' && first.length != null && <BoltFields p={first} length={first.length} />}
      {items.length === 1 && first.kind === 'panel' && <PanelFields p={first} mat={find(first.material) as PanelMaterial | undefined} />}
      {bounds && (
        <p className="text-xs text-muted-foreground">
          {items.length > 1 && `${t('inspect.many', { count: items.length })} · `}
          {t('inspect.size')}{' '}
          <span className="font-mono">{(['x', 'y', 'z'] as const).map((k) => u.bare(bounds.max[k] - bounds.min[k])).join(' × ')}</span>
        </p>
      )}
      {members.length === items.length && <PieceLine ids={ids} />}
      {members.length > 0 && (
        <Fold title={ta('joints.title')} lazy>
          <JointsOf ids={ids} />
        </Fold>
      )}
      <WoodLine ids={ids} />
    </>
  );
}

/** How the selected sticks are fastened to others. */
function JointsOf({ ids }: { ids: readonly string[] }) {
  const { t } = useTranslation('assembly');
  const [open, setOpen] = useState<string | null>(null);
  const picked = new Set(ids);
  const mine = useFixed().filter(({ joint: { first, second } }) => picked.has(first.id) || (second && picked.has(second.id)));
  if (!mine.length) return <p className="text-muted-foreground">{t('joints.none')}</p>;
  return <JointRows fixed={mine} open={open} onOpen={setOpen} />;
}

function MemberFields({ m, mat }: { m: Member; mat: StickMaterial | undefined }) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const set = (patch: Partial<Record<'length' | 'roll' | 'cap' | 'cutStart' | 'cutEnd', number | null>>) => setItems([m.id], patch);
  const cut = mat ? cutLength(m, mat) : 0;
  const kg = mat && massPerMetre(mat);
  const longest = mat ? Math.max(...mat.stock) : 0;
  return (
    <>
      <FieldRow cols={2}>
        <Field label={u.units === 'mm' ? `${t('inspect.length')}, ${t('mm')}` : t('inspect.length')} htmlFor="m-length">
          <LengthInput id="m-length" value={memberLength(m)} min={1} max={100_000} digits={1} onValue={(v) => v && set({ length: v })} />
        </Field>
        <Field label={t('inspect.roll')} htmlFor="m-roll">
          <NumberInput id="m-roll" value={m.roll} min={-360} max={360} digits={2} onValue={(v) => v != null && set({ roll: v })} />
        </Field>
      </FieldRow>
      {mat?.pile && substanceOf(mat) === 'steel' && (
        <Field label={u.units === 'mm' ? `${t('piles.cap')}, ${t('mm')}` : t('piles.cap')} htmlFor="m-cap">
          <LengthInput id="m-cap" value={m.cap ?? 0} min={0} max={2000} digits={1} onValue={(v) => set({ cap: v || null })} />
        </Field>
      )}
      {!mat?.pile && (
        <FieldRow cols={2}>
          <Field label={t('inspect.cutStart')} htmlFor="m-cut-a">
            <NumberInput id="m-cut-a" value={m.cutStart} min={-80} max={80} digits={2} onValue={(v) => v != null && set({ cutStart: v })} />
          </Field>
          <Field label={t('inspect.cutEnd')} htmlFor="m-cut-b">
            <NumberInput id="m-cut-b" value={m.cutEnd} min={-80} max={80} digits={2} onValue={(v) => v != null && set({ cutEnd: v })} />
          </Field>
        </FieldRow>
      )}
      {mat && (
        <p className="text-xs text-muted-foreground">
          {t('inspect.blank')} <span className="font-mono">{u.len(cut)}</span> ·{' '}
          <span className="font-mono">{kg == null ? u.volume(memberVolume(m, mat) / 1e9) : u.mass((kg * memberLength(m)) / 1000)}</span>
        </p>
      )}
      {cut > longest + 0.01 && longest > 0 && (
        <p className="text-xs font-medium text-err">{t('inspect.tooLong', { max: u.len(longest) })}</p>
      )}
    </>
  );
}

function BoltFields({ p, length }: { p: Part; length: number }) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  return (
    <Field label={u.units === 'mm' ? `${t('inspect.length')}, ${t('mm')}` : t('inspect.length')} htmlFor="b-length">
      <LengthInput id="b-length" value={length} min={10} max={1000} digits={0} onValue={(v) => v && setItems([p.id], { length: v })} />
    </Field>
  );
}

function PanelFields({ p, mat }: { p: Panel; mat: PanelMaterial | undefined }) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  return (
    <p className="text-xs text-muted-foreground">
      {t('inspect.area')} <span className="font-mono">{u.area(panelArea(p) / 1e6)}</span>
      {mat && (
        <>
          {' '}
          · {t('inspect.thickness')} <span className="font-mono">{u.thick(panelThickness(p, mat))}</span>
        </>
      )}
    </p>
  );
}
