import { BookmarkPlus, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BUILT_IN, ownPresetFrom, PRESETS, sizeChanges, type BuiltInId, type OwnPreset, type SizeChange } from '@buildkit/framing';
import { Fold } from '@/components/fold';
import { NativeSelect } from '@/components/native-select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { uid } from '@/lib/id';
import { useCurrency, useMaterialLanguage, usePreset, useUnits } from '../model/derived';
import { drawWith, useEditor } from '../model/editor';
import { idOf, nameOf, presetById, startPreset, usePresets } from '../model/presets';
import { doing, useProject } from '@/project/store';
import { Section } from '../ui';
import { Materials } from './Materials';
import { PresetDialog } from './PresetDialog';

type Ref = BuiltInId | OwnPreset;

/** Whose standard sizes the project uses: a country's, or the user's own version of one. */
export function SizesCard() {
  const { t } = useTranslation('framing');
  const lang = useMaterialLanguage();
  const model = useProject((s) => s.model);
  const { own, standard, setStandard, save, remove } = usePresets();
  const preset = usePreset();
  const currency = useCurrency();
  const [asked, setAsked] = useState<{ to: Ref; changes: SizeChange[] } | null>(null);
  const [editing, setEditing] = useState<OwnPreset | null>(null);

  const current = model.preset;
  const mine = typeof current === 'string' ? null : current;
  // the project may carry a preset this device does not have, or an older copy of one
  const listed = mine && !own.some((p) => p.id === mine.id) ? [...own, mine] : own;

  const apply = (to: Ref, swap: boolean) => {
    // the first choice, made on an empty project, is also the one for the next projects
    if (!model.items.length) setStandard(idOf(to));
    doing.now('sizes', to, ...(swap ? [{ swap }] : []));
    useEditor.getState().patch(drawWith(to));
    setAsked(null);
  };
  const pick = (id: string) => {
    const to = presetById(id) ?? mine;
    if (!to) return;
    const changes = sizeChanges(model, to);
    if (changes.length) setAsked({ to, changes });
    else apply(to, false);
  };
  const saveOwn = (p: OwnPreset) => {
    save(p);
    apply(p, false);
    setEditing(null);
  };
  const drop = (p: OwnPreset) => {
    if (!confirm(t('preset.confirmDelete', { name: p.name }))) return;
    remove(p.id);
    if (!model.items.length) apply(p.base, false);
  };
  const isStandard = (standard ?? idOf(startPreset())) === idOf(current);

  return (
    <Section title={t('preset.title')}>
      <NativeSelect
        className="[&>select]:font-sans"
        value={idOf(current)}
        onChange={(e) => pick(e.target.value)}
        aria-label={t('preset.title')}
      >
        <optgroup label={t('preset.builtIn')}>
          {BUILT_IN.map((id) => (
            <option key={id} value={id}>
              {PRESETS[id].name[lang]}
            </option>
          ))}
        </optgroup>
        {listed.length > 0 && (
          <optgroup label={t('preset.mine')}>
            {listed.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </optgroup>
        )}
      </NativeSelect>
      <Fold title={t('preset.more')}>
        <p className="text-xs text-muted-foreground">
          {[
            ...(mine ? [t('preset.basedOn', { name: PRESETS[mine.base].name[lang] })] : []),
            `${t('preset.grade')}: ${preset.grade[lang]}`,
            t(`preset.units.${preset.units}`),
            currency,
          ].join(' · ')}
        </p>
        <div className="flex flex-wrap gap-2">
          {mine && (
            <Button variant="outline" size="sm" onClick={() => setEditing(mine)}>
              <Pencil /> {t('preset.edit')}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setEditing(ownPresetFrom(current, uid('p-'), t('preset.copyName', { name: nameOf(current, lang) }), model.customMaterials))
            }
          >
            <BookmarkPlus /> {t('preset.saveAs')}
          </Button>
          {mine && own.some((p) => p.id === mine.id) && (
            <Button variant="ghost" size="sm" className="text-destructive" onClick={() => drop(mine)}>
              <Trash2 /> {t('preset.delete')}
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {isStandard ? (
            t('preset.isDefault')
          ) : (
            <Button variant="link" size="sm" className="h-auto p-0 text-xs whitespace-normal" onClick={() => setStandard(idOf(current))}>
              {t('preset.makeDefault')}
            </Button>
          )}
        </p>
        <Materials />
      </Fold>
      {editing && <PresetDialog key={editing.id} initial={editing} onClose={() => setEditing(null)} onSave={saveOwn} />}
      {asked && (
        <SwapDialog
          name={nameOf(asked.to, lang)}
          changes={asked.changes}
          onClose={() => setAsked(null)}
          onChoose={(swap) => apply(asked.to, swap)}
        />
      )}
    </Section>
  );
}

/** Asks what happens to parts already drawn, showing every size that would change. */
function SwapDialog({
  name,
  changes,
  onClose,
  onChoose,
}: {
  name: string;
  changes: readonly SizeChange[];
  onClose: () => void;
  onChoose: (swap: boolean) => void;
}) {
  const { t } = useTranslation(['framing', 'common']);
  const u = useUnits('mm'); // millimetres on both sides, so the sizes compare
  const smaller = changes.some((c) => c.smaller);
  return (
    <AlertDialog open onOpenChange={(v) => !v && onClose()}>
      <AlertDialogContent className="flex max-h-[92dvh] flex-col">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('swap.title', { name })}</AlertDialogTitle>
          <AlertDialogDescription>{t('swap.text')}</AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="min-h-0 divide-y overflow-y-auto rounded-lg border text-xs" aria-label={t('swap.list')}>
          {changes.map((c) => (
            <li key={c.from.id} className="px-3 py-2">
              {u.name(c.from)} → <span className="font-medium">{u.name(c.to)}</span>{' '}
              <span className="text-muted-foreground">{t('swap.parts', { count: c.count })}</span>
              {c.smaller && <span className="ml-1 font-medium text-err">{t('swap.smaller')}</span>}
            </li>
          ))}
        </ul>
        {smaller && (
          <p role="alert" className="text-xs font-medium text-err">
            {t('swap.warning')}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>{t('common:cancel')}</AlertDialogCancel>
          <Button variant="outline" onClick={() => onChoose(true)}>
            {t('swap.all')}
          </Button>
          <AlertDialogAction onClick={() => onChoose(false)}>{t('swap.newOnly')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
