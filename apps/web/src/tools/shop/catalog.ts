import type { Language } from '@/i18n';

/** `preorder`: collecting requests, nothing in stock yet. `available`: can be ordered now. */
export type Availability = 'preorder' | 'available';

/**
 * A product. Its texts are in the `shop` translations under `products.<id>`; its images are
 * `public/shop/<id>/<image>-<language>.jpg` (4:3), the first one is the cover.
 */
export interface Product {
  readonly id: 'dc20';
  /** Roubles for one set. */
  readonly price: number;
  readonly availability: Availability;
  readonly images: readonly ('main' | 'parts' | 'dimensions' | 'example')[];
}

/** Everything in the shop, in display order. */
export const PRODUCTS: readonly Product[] = [
  { id: 'dc20', price: 8900, availability: 'preorder', images: ['main', 'example', 'parts', 'dimensions'] },
];

export const imageUrl = (p: Product, image: Product['images'][number], lang: Language): string =>
  `${import.meta.env.BASE_URL}shop/${p.id}/${image}-${lang}.jpg`;
