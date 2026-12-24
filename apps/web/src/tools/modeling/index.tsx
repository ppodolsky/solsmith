import { lazy } from 'react';
import { Box, ClipboardList, DraftingCompass, Fan, Hammer, Mountain, Printer, Thermometer, Wind } from 'lucide-react';
import type { ToolDescriptor } from '@/app/registry';
import { ProjectMenu } from '@/project/menu';

/** 3D modeling: draw anything from sticks and sheets, start from roof, house and container presets, order the material, see what loads building codes put on it. */
export const modelingTool: ToolDescriptor = {
  id: 'modeling',
  formerIds: ['framing'],
  twin: 'drawing',
  name: '3D modeling',
  icon: Box,
  description: 'Models from standard materials, with presets for roofs, houses and containers; volumes, an order list and 3D printing.',
  modes: [
    { id: 'design', name: 'Design', icon: DraftingCompass, element: lazy(() => import('./design/DesignMode')) },
    { id: 'site', name: 'Site', icon: Mountain, element: lazy(() => import('./site/SiteMode')) },
    { id: 'assembly', name: 'Assembly', icon: Hammer, element: lazy(() => import('./assembly/AssemblyMode')) },
    { id: 'order', name: 'Order', icon: ClipboardList, element: lazy(() => import('./order/OrderMode')) },
    { id: 'loads', name: 'Loads', icon: Wind, element: lazy(() => import('./loads/LoadsMode')) },
    { id: 'heat', name: 'Heat', icon: Thermometer, element: lazy(() => import('./heat/HeatMode')) },
    { id: 'air', name: 'Air', icon: Fan, element: lazy(() => import('./air/AirMode')) },
    { id: 'print', name: '3D print', icon: Printer, element: lazy(() => import('./print/PrintMode')) },
  ],
  ProjectMenu,
};
