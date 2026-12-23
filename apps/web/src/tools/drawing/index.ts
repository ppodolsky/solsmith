import { lazy } from 'react';
import { DraftingCompass, HardHat, PencilRuler } from 'lucide-react';
import type { ToolDescriptor } from '@/app/registry';
import { ProjectMenu } from '@/project/menu';

/** 2D drawing: draw anything to size, start from container and pile presets, set the piles out on site. */
export const drawingTool: ToolDescriptor = {
  id: 'drawing',
  formerIds: ['piles'],
  twin: 'modeling',
  name: '2D drawing',
  icon: PencilRuler,
  description: 'Drawings to size, with presets for containers and piles; set the piles out on site with a tape.',
  modes: [
    { id: 'design', name: 'Design', icon: DraftingCompass, element: lazy(() => import('./design/DesignMode')) },
    { id: 'fieldwork', name: 'Field work', icon: HardHat, element: lazy(() => import('./fieldwork/FieldworkMode')) },
  ],
  ProjectMenu,
};
