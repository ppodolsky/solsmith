import { ArrowDownToLine, Container, House, Triangle } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Note } from '@buildkit/framing';
import { Fold } from '@/components/fold';
import { Button } from '@/components/ui/button';
import { useUnits } from '../model/derived';
import { Section } from '../ui';
import { ContainerDialog } from './ContainerDialog';
import { HouseDialog } from './HouseDialog';
import { PilesDialog } from './PilesDialog';
import { RoofDialog } from './RoofDialog';

/** Ready-made starts: a container to build on, a roof, a house frame, piles. */
export function PresetsCard() {
  const { t } = useTranslation('framing');
  const [open, setOpen] = useState<'container' | 'roof' | 'house' | 'piles' | null>(null);
  const [notes, setNotes] = useState<readonly Note[]>([]);
  const u = useUnits();
  const close = () => setOpen(null);
  return (
    <Section title={t('add.title')}>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" className="h-auto flex-col py-3" onClick={() => setOpen('roof')}>
          <Triangle /> {t('add.roof')}
        </Button>
        <Button variant="outline" className="h-auto flex-col py-3" onClick={() => setOpen('house')}>
          <House /> {t('add.house')}
        </Button>
        <Button variant="outline" className="h-auto flex-col py-3" onClick={() => setOpen('container')}>
          <Container /> {t('add.container')}
        </Button>
        <Button variant="outline" className="h-auto flex-col py-3" onClick={() => setOpen('piles')}>
          <ArrowDownToLine /> {t('add.piles')}
        </Button>
      </div>
      {notes.length > 0 && (
        <Fold title={t('note.label')} note={String(notes.length)}>
          <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
            {notes.map((n) => (
              <li key={n.code}>{t(`note.${n.code}`, { value: u.len(n.value ?? 0) })}</li>
            ))}
          </ul>
        </Fold>
      )}
      {open === 'container' && <ContainerDialog onClose={close} />}
      {open === 'piles' && <PilesDialog onClose={close} />}
      {open === 'roof' && <RoofDialog onClose={close} onNotes={setNotes} />}
      {open === 'house' && <HouseDialog onClose={close} onNotes={setNotes} />}
    </Section>
  );
}
