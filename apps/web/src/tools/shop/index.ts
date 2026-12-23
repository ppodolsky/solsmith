import { lazy } from 'react';
import { ShoppingBag, Store } from 'lucide-react';
import type { ToolDescriptor } from '@/app/registry';

/** Shop: a catalog of parts for container sites. Requests only — no cart, payments or stored data. */
export const shopTool: ToolDescriptor = {
  id: 'shop',
  name: 'Shop',
  icon: Store,
  description: 'Parts for container sites.',
  modes: [{ id: 'catalog', name: 'Catalog', icon: ShoppingBag, element: lazy(() => import('./ShopMode')) }],
  reopen: false,
};
