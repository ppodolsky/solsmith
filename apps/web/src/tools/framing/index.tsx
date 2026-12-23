import { lazy, Suspense } from 'react';
import { Box, ClipboardList, House, Printer } from 'lucide-react';
import type { ToolDescriptor } from '@/app/registry';

// loaded with the tool, so the rest of the app does not carry its catalogue
const LazyMenu = lazy(() => import('./ProjectMenu').then((m) => ({ default: m.ProjectMenu })));

/** Frame and roof: draw or generate a timber frame, and get what to buy for it. */
export const framingTool: ToolDescriptor = {
  id: 'framing',
  name: 'Frame & roof',
  icon: House,
  description: 'Timber frames and roofs from standard materials: draw in 3D, then get volumes, a cutting plan and an order list.',
  modes: [
    { id: 'frame', name: 'Model', icon: Box, element: lazy(() => import('./frame/FrameMode')) },
    { id: 'order', name: 'Order', icon: ClipboardList, element: lazy(() => import('./order/OrderMode')) },
    { id: 'print', name: '3D print', icon: Printer, element: lazy(() => import('./print/PrintMode')) },
  ],
  ProjectMenu: () => (
    <Suspense>
      <LazyMenu />
    </Suspense>
  ),
};
