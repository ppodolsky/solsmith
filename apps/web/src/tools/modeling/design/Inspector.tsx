import { FlipVertical2, RotateCw, Scissors, SlidersHorizontal, Trash2, Ungroup } from 'lucide-react';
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
  piecesOf,
  recipeOf,
  panelArea,
  panelThickness,
  whatOf,
  type Member,
  type Panel,
  type Part,
  type PanelMaterial,
  type StickMaterial,
} from '@buildkit/framing';
import { Field, FieldRow } from '@/components/field';
import { Fold } from '@/components/fold';
import { NumberInput } from '@/components/number-input';
import { Button } from '@/components/ui/button';
import { ShopLink } from '@/tools/shop/ShopLink';
import { JointRows } from '../assembly/JointRows';
import { useFixed } from '../assembly/joints';
import { deleteSelection, setItems, splitInHalf, turnSelection } from '../model/actions';
import { LengthInput } from '../LengthInput';
import { useUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { usePresetDialog } from '@/project/presets/open';
import { doing, findIn, useProject } from '@/project/store';
import { SubjectFields } from '../loads/SubjectFields';
import { MaterialSelect, Section } from '../ui';
import { WoodLine } from '../wood/WoodLine';
import { MadeDialog } from './MadeDialog';
import { alikeIn, useTitle, wholeOf, useGroupName } from './selection';

const PANEL_KINDS = ['sheet', 'cover', 'roll', 'slab'] as const;

/** What is selected, and everything about it that can be typed. */
export function Inspector() {
  const { t } = useTranslation('framing');
  const { t: ta } = useTranslation('assembly');
  const groupName = useGroupName();
  const u = useUnits();
  const model = useProject((s) => s.model);
  const { selection, select } = useEditor();
  const items = useMemo(() => {
    const ids = new Set(selection);
    return model.items.filter((i) => ids.has(i.id));
  }, [model.items, selection]);
  const title = useTitle(items);
  const { show } = usePresetDialog();
  const [remaking, setRemaking] = useState<string | null>(null);
  const find = findIn(model);
  const [first] = items;
  if (!first) return null;

  const ids = items.map((i) => i.id);
  const members = items.filter((i): i is Member => i.kind === 'member');
  const panels = items.filter((i): i is Panel => i.kind === 'panel');
  const same = new Set(items.map(materialOf));
  const material = same.size === 1 ? [...same][0]! : null;
  const piles = members.filter((m) => isPileMaterial(find(m.material)));
  const recipe = recipeOf(model, ids);
  const own = wholeOf(items, model);
  // a group that is all a generator made is that
  const group = own && recipe?.made.groups.some((g) => g.id === own.id && !g.made) ? undefined : own;
  const alike = alikeIn(model.items, first);
  const bounds = boundsOf(items.flatMap((i) => [...itemPoints(i, find)]));

  return (
    <Section
      title={title}
      action={
        <Button variant="ghost" size="icon-sm" className="text-destructive" onClick={deleteSelection} aria-label={t('inspect.delete')}>
          <Trash2 />
        </Button>
      }
    >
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
        <label className="grid gap-1.5 text-sm font-medium">
          {t('draw.material')}
          <MaterialSelect kinds={PANEL_KINDS} value={material} onValue={(id) => id && setItems(ids, { material: id })} />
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
      {members.length > 0 && (
        <Fold title={ta('joints.title')} lazy>
          <JointsOf ids={ids} />
        </Fold>
      )}
      <WoodLine ids={ids} />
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
          <Button variant="outline" size="sm" onClick={() => doing.now('flip', whatOf(model, ids))}>
            <FlipVertical2 /> {t('inspect.flip')}
          </Button>
        )}
        {alike.length > items.length && (
          <Button variant="outline" size="sm" onClick={() => select(alike)} title={material ? u.name(find(material)!) : undefined}>
            {t('inspect.alike', { count: alike.length })}
          </Button>
        )}
        {group && (
          <>
            <Button variant="outline" size="sm" onClick={() => select(group.ids)}>
              {t('inspect.whole', { name: groupName(group) })}
            </Button>
            {group.made && (
              <Button variant="outline" size="sm" onClick={() => setRemaking(group.id)}>
                <SlidersHorizontal /> {t('add.change')}
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => doing.now('ungroup', group.id)}>
              <Ungroup /> {t('inspect.ungroup')}
            </Button>
          </>
        )}
      </div>
      {recipe && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className="max-w-full" onClick={() => select(piecesOf(model, recipe).map((i) => i.id))}>
            <span className="truncate">{t('inspect.whole', { name: recipe.name })}</span>
          </Button>
          <Button variant="outline" size="sm" onClick={() => show({ do: 'remake', recipe })}>
            <SlidersHorizontal /> {t('add.change')}
          </Button>
        </div>
      )}
      {remaking && <MadeDialog id={remaking} onClose={() => setRemaking(null)} />}
    </Section>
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
