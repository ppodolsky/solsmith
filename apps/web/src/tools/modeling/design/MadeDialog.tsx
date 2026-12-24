import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import type { Group, Made } from '@buildkit/framing';
import { useProject } from '@/project/store';
import { HouseDialog } from './HouseDialog';
import { LoopDialog } from './LoopDialog';
import { PilesDialog } from './PilesDialog';
import { RoofDialog } from './RoofDialog';
import { TerraceDialog } from './TerraceDialog';

/** Ducts are changed where the air in them is shown. */
function ToAir({ onClose }: { group?: Group; onClose: () => void }) {
  const go = useNavigate();
  useEffect(() => {
    onClose();
    void go('/modeling/air');
  }, [go, onClose]);
  return null;
}

const DIALOGS = {
  roof: RoofDialog,
  house: HouseDialog,
  piles: PilesDialog,
  loop: LoopDialog,
  terrace: TerraceDialog,
  ducts: ToAir,
} as const satisfies Record<Made['by'], unknown>;

/** The choices something was made with, to change them. */
export function MadeDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const group = useProject((s) => s.model.groups.find((g) => g.id === id));
  const Dialog = group?.made && DIALOGS[group.made.by];
  return Dialog ? <Dialog group={group} onClose={onClose} /> : null;
}
