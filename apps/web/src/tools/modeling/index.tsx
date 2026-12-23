import { lazy, Suspense } from 'react';
import { Box, ClipboardList, DraftingCompass, Printer } from 'lucide-react';
import type { ToolDescriptor } from '@/app/registry';

// loaded with the tool, so the rest of the app does not carry its catalogue
const LazyMenu = lazy(() => import('./ProjectMenu').then((m) => ({ default: m.ProjectMenu })));

/** 3D modeling: draw anything from sticks and sheets, start from roof, house and container presets, order the material. */
export const modelingTool: ToolDescriptor = {
  id: 'modeling',
  formerIds: ['framing'],
  twin: 'drawing',
  name: '3D modeling',
  icon: Box,
  description: 'Models from standard materials, with presets for roofs, houses and containers; volumes, an order list and 3D printing.',
  modes: [
    { id: 'design', name: 'Design', icon: DraftingCompass, element: lazy(() => import('./design/DesignMode')) },
    { id: 'order', name: 'Order', icon: ClipboardList, element: lazy(() => import('./order/OrderMode')) },
    { id: 'print', name: '3D print', icon: Printer, element: lazy(() => import('./print/PrintMode')) },
  ],
  ProjectMenu: () => (
    <Suspense>
      <LazyMenu />
    </Suspense>
  ),
};
