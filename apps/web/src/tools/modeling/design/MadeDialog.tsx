import type { Made } from '@buildkit/framing';
import { useProject } from '@/project/store';
import { HouseDialog } from './HouseDialog';
import { LoopDialog } from './LoopDialog';
import { PilesDialog } from './PilesDialog';
import { RoofDialog } from './RoofDialog';
import { TerraceDialog } from './TerraceDialog';

const DIALOGS = {
  roof: RoofDialog,
  house: HouseDialog,
  piles: PilesDialog,
  loop: LoopDialog,
  terrace: TerraceDialog,
} as const satisfies Record<Made['by'], unknown>;

/** The choices something was made with, to change them. */
export function MadeDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const group = useProject((s) => s.model.groups.find((g) => g.id === id));
  const Dialog = group?.made && DIALOGS[group.made.by];
  return Dialog ? <Dialog group={group} onClose={onClose} /> : null;
}
