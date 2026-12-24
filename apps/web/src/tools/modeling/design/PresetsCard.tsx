import { ArrowDownToLine, Container, Heater, House, Triangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Fold } from '@/components/fold';
import { Button } from '@/components/ui/button';
import { baseAmong, BOLT_EDGE, loopOf } from '@buildkit/framing';
import { useProject } from '@/project/store';
import { useUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { Section } from '../ui';
import { ContainerDialog } from './ContainerDialog';
import { HouseDialog } from './HouseDialog';
import { LoopDialog } from './LoopDialog';
import { PilesDialog } from './PilesDialog';
import { RoofDialog } from './RoofDialog';
import { baseName } from './selection';

const PRESETS = [
  { id: 'roof', icon: Triangle },
  { id: 'house', icon: House },
  { id: 'container', icon: Container },
  { id: 'piles', icon: ArrowDownToLine },
  { id: 'loop', icon: Heater },
] as const;

/** Ready-made starts: a container to build on, a roof, a house frame, piles. A roof and piles go to the container or house that is selected. */
export function PresetsCard() {
  const { t } = useTranslation('framing');
  const { notes, making, selection, patch } = useEditor();
  const model = useProject((s) => s.model);
  const u = useUnits();
  const base = baseAmong(model, selection);
  // there is one for a project
  const loop = loopOf(model);
  const close = () => patch({ making: null });
  return (
    <Section title={t('add.title')}>
      <div className="grid grid-cols-2 gap-2">
        {PRESETS.map(({ id, icon: Icon }) => (
          <Button key={id} variant="outline" className="h-auto min-w-0 flex-col py-3" onClick={() => patch({ making: id })}>
            <Icon /> {t(`add.${id}`)}
            {base && (id === 'roof' || id === 'piles') && (
              <span className="max-w-full truncate text-xs font-normal text-muted-foreground">
                {t(`add.to.${id}`, { name: baseName(t, base) })}
              </span>
            )}
          </Button>
        ))}
      </div>
      {notes.length > 0 && (
        <Fold title={t('note.label')} note={String(notes.length)}>
          <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
            {notes.map((n) => (
              <li key={n.code}>{t(`note.${n.code}`, { value: u.len(n.value ?? 0), least: u.about(BOLT_EDGE) })}</li>
            ))}
          </ul>
        </Fold>
      )}
      {making === 'container' && <ContainerDialog onClose={close} />}
      {making === 'piles' && <PilesDialog onClose={close} />}
      {making === 'roof' && <RoofDialog onClose={close} />}
      {making === 'loop' && <LoopDialog {...(loop && { group: loop })} onClose={close} />}
      {making === 'house' && <HouseDialog onClose={close} />}
    </Section>
  );
}
