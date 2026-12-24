import { useTranslation } from 'react-i18next';
import { baseAmong, BOLT_EDGE, loopOf } from '@buildkit/framing';
import { Fold } from '@/components/fold';
import type { OwnForms } from '@/project/presets/PresetDialogs';
import { PresetsCard as Presets } from '@/project/presets/PresetsCard';
import { useProject } from '@/project/store';
import { useUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { ContainerDialog } from './ContainerDialog';
import { HouseDialog } from './HouseDialog';
import { LoopDialog } from './LoopDialog';
import { PilesDialog } from './PilesDialog';
import { RoofDialog } from './RoofDialog';
import { TerraceDialog } from './TerraceDialog';
import { baseName, useGroupName, wholeOf } from './selection';

/** There is one loop for a project: another one takes its place. */
function OnlyLoopDialog({ onClose }: { onClose: () => void }) {
  const loop = useProject((s) => loopOf(s.model));
  return <LoopDialog {...(loop && { group: loop })} onClose={onClose} />;
}
/** Generators whose form says and shows more than their questions would. */
const FORMS: OwnForms = {
  roof: RoofDialog,
  house: HouseDialog,
  container: ContainerDialog,
  piles: PilesDialog,
  loop: OnlyLoopDialog,
  terrace: TerraceDialog,
};

/** The presets in 3D. A roof, piles and a terrace go to the container or house that is selected. */
export function PresetsCard() {
  const { t } = useTranslation('framing');
  const { notes, selection } = useEditor();
  const model = useProject((s) => s.model);
  const u = useUnits();
  const groupName = useGroupName();
  const base = baseAmong(model, selection);
  const whole = wholeOf(
    model.items.filter((i) => selection.includes(i.id)),
    model,
  );
  const about = (id: string) =>
    base && (id === 'roof' || id === 'piles' || id === 'terrace') ? t(`add.to.${id}`, { name: baseName(t, base) }) : undefined;
  return (
    <Presets view="3d" selected={selection.length} selectedName={whole && groupName(whole)} forms={FORMS} about={about}>
      {notes.length > 0 && (
        <Fold title={t('note.label')} note={String(notes.length)}>
          <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
            {notes.map((n) => (
              <li key={n.code}>{t(`note.${n.code}`, { value: u.len(n.value ?? 0), count: n.value ?? 0, least: u.about(BOLT_EDGE) })}</li>
            ))}
          </ul>
        </Fold>
      )}
    </Presets>
  );
}
