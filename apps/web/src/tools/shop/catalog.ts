import type { PartId } from '@buildkit/framing';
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
  /** What it is in a 3D model: the part there links to the product. */
  readonly part?: PartId;
  readonly images: readonly ('main' | 'parts' | 'dimensions' | 'example')[];
}

/** Everything in the shop, in display order. */
export const PRODUCTS: readonly Product[] = [
  { id: 'dc20', price: 8900, availability: 'preorder', part: 'corner-clamp', images: ['main', 'example', 'parts', 'dimensions'] },
];

/** The product a part of the 3D model is, if we make it. */
export const productFor = (part: string): Product | undefined => PRODUCTS.find((p) => p.part === part);

export const imageUrl = (p: Product, image: Product['images'][number], lang: Language): string =>
  `${import.meta.env.BASE_URL}shop/${p.id}/${image}-${lang}.jpg`;
