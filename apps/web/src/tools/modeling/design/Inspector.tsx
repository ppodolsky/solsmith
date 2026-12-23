import { FlipVertical2, RotateCw, Scissors, Trash2, Ungroup } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  cutLength,
  isPileMaterial,
  massPerMetre,
  materialOf,
  partName,
  substanceOf,
  itemPoints,
  boundsOf,
  memberLength,
  memberVolume,
  panelArea,
  withLength,
  type Item,
  type Member,
  type Panel,
  type Part,
  type PanelMaterial,
  type StickMaterial,
} from '@buildkit/framing';
import { Field, FieldRow } from '@/components/field';
import { NumberInput } from '@/components/number-input';
import { Button } from '@/components/ui/button';
import { fmt } from '@/lib/format';
import { deleteSelection, splitInHalf, turnSelection, updateItems } from '../model/actions';
import { LengthInput } from '../LengthInput';
import { useMaterialLanguage, useUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { findIn, useFraming } from '../model/store';
import { SubjectFields } from '../loads/SubjectFields';
import { MaterialSelect, Section } from '../ui';

const PANEL_KINDS = ['sheet', 'cover', 'roll', 'slab'] as const;

/** What is selected, and everything about it that can be typed. */
export function Inspector() {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const lang = useMaterialLanguage();
  const model = useFraming((s) => s.model);
  const { selection, select } = useEditor();
  const items = useMemo(() => {
    const ids = new Set(selection);
    return model.items.filter((i) => ids.has(i.id));
  }, [model.items, selection]);
  const find = findIn(model);
  const [first] = items;
  if (!first) return null;

  const ids = items.map((i) => i.id);
  const update = (change: (i: Item) => Item) => updateItems(ids, change);
  const members = items.filter((i): i is Member => i.kind === 'member');
  const panels = items.filter((i): i is Panel => i.kind === 'panel');
  const same = new Set(items.map(materialOf));
  const material = same.size === 1 ? [...same][0]! : null;
  const piles = members.filter((m) => isPileMaterial(find(m.material)));
  const group = first.group && items.every((i) => i.group === first.group) ? model.groups.find((g) => g.id === first.group) : undefined;
  const isAlike = (i: Item): boolean => {
    if (first.kind === 'part') return i.kind === 'part' && i.part === first.part && i.length === first.length;
    if (first.kind === 'box' || i.kind !== first.kind) return false;
    return i.role === first.role && i.material === first.material;
  };
  const alike = model.items.filter(isAlike);
  const bounds = boundsOf(items.flatMap((i) => [...itemPoints(i, find)]));

  const title =
    items.length > 1
      ? t('inspect.many', { count: items.length })
      : first.kind === 'box'
        ? t('role.box', { name: first.name })
        : first.kind === 'part'
          ? partName(first.part, lang, first.length)
          : t(`role.${first.role}`);

  return (
    <Section
      title={title}
      action={
        <Button variant="ghost" size="icon-sm" className="text-destructive" onClick={deleteSelection} aria-label={t('inspect.delete')}>
          <Trash2 />
        </Button>
      }
    >
      {members.length === items.length && (piles.length === 0 || piles.length === items.length) && (
        <label className="block space-y-1.5 text-sm font-medium">
          {t('draw.material')}
          <MaterialSelect
            kinds={['stick']}
            piles={piles.length > 0}
            value={material}
            onValue={(id) => id && update((i) => (i.kind === 'member' ? { ...i, material: id } : i))}
          />
        </label>
      )}
      {panels.length === items.length && (
        <label className="block space-y-1.5 text-sm font-medium">
          {t('draw.material')}
          <MaterialSelect
            kinds={PANEL_KINDS}
            value={material}
            onValue={(id) => id && update((i) => (i.kind === 'panel' ? { ...i, material: id } : i))}
          />
        </label>
      )}
      {panels.length > 0 && <SubjectFields panels={panels} />}
      {items.length === 1 && first.kind === 'member' && <MemberFields m={first} mat={find(first.material) as StickMaterial | undefined} />}
      {items.length === 1 && first.kind === 'part' && first.length != null && <BoltFields p={first} length={first.length} />}
      {items.length === 1 && first.kind === 'panel' && <PanelFields p={first} mat={find(first.material) as PanelMaterial | undefined} />}
      {bounds && (
        <p className="text-xs text-muted-foreground">
          {t('inspect.size')}{' '}
          <span className="font-mono">{(['x', 'y', 'z'] as const).map((k) => u.bare(bounds.max[k] - bounds.min[k])).join(' × ')}</span>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={turnSelection}>
          <RotateCw /> {t('inspect.turn')}
        </Button>
        {items.length === 1 && first.kind === 'member' && !piles.length && (
          <Button variant="outline" size="sm" onClick={() => splitInHalf(first.id)}>
            <Scissors /> {t('inspect.split')}
          </Button>
        )}
        {panels.length > 0 && panels.length === items.length && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => update((i) => (i.kind === 'panel' ? { ...i, points: [...i.points].reverse() } : i))}
          >
            <FlipVertical2 /> {t('inspect.flip')}
          </Button>
        )}
        {alike.length > items.length && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => select(alike.map((i) => i.id))}
            title={material ? u.name(find(material)!) : undefined}
          >
            {t('inspect.alike', { count: alike.length })}
          </Button>
        )}
        {group && (
          <>
            <Button variant="outline" size="sm" onClick={() => select(model.items.filter((i) => i.group === group.id).map((i) => i.id))}>
              {t('inspect.whole', { name: group.name })}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                updateItems(
                  model.items.filter((i) => i.group === group.id).map((i) => i.id),
                  (i) => ({ ...i, group: undefined }),
                )
              }
            >
              <Ungroup /> {t('inspect.ungroup')}
            </Button>
          </>
        )}
      </div>
    </Section>
  );
}

function MemberFields({ m, mat }: { m: Member; mat: StickMaterial | undefined }) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const set = (patch: Partial<Member>) => updateItems([m.id], (i) => (i.kind === 'member' ? { ...i, ...patch } : i));
  const cut = mat ? cutLength(m, mat) : 0;
  const kg = mat && massPerMetre(mat);
  const longest = mat ? Math.max(...mat.stock) : 0;
  return (
    <>
      <FieldRow cols={2}>
        <Field label={u.units === 'mm' ? `${t('inspect.length')}, ${t('mm')}` : t('inspect.length')} htmlFor="m-length">
          <LengthInput id="m-length" value={memberLength(m)} min={1} max={100_000} digits={1} onValue={(v) => v && set(withLength(m, v))} />
        </Field>
        <Field label={t('inspect.roll')} htmlFor="m-roll">
          <NumberInput id="m-roll" value={m.roll} min={-360} max={360} digits={2} onValue={(v) => v != null && set({ roll: v })} />
        </Field>
      </FieldRow>
      {mat?.pile && substanceOf(mat) === 'steel' && (
        <Field label={u.units === 'mm' ? `${t('piles.cap')}, ${t('mm')}` : t('piles.cap')} htmlFor="m-cap">
          <LengthInput id="m-cap" value={m.cap ?? 0} min={0} max={2000} digits={1} onValue={(v) => set({ cap: v || undefined })} />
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
          <span className="font-mono">{kg == null ? u.volume(memberVolume(m, mat) / 1e9, 4) : u.mass((kg * memberLength(m)) / 1000)}</span>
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
      <LengthInput
        id="b-length"
        value={length}
        min={10}
        max={1000}
        digits={0}
        onValue={(v) => v && updateItems([p.id], (i) => (i.kind === 'part' ? { ...i, length: v } : i))}
      />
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
          · {t('inspect.thickness')}{' '}
          <span className="font-mono">{u.units === 'mm' ? `${fmt(mat.thickness, 1)} ${t('mm')}` : u.len(mat.thickness)}</span>
        </>
      )}
    </p>
  );
}
