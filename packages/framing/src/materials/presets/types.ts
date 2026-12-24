import type { Localized, Material } from '../materials';
import type { PriceUnit } from '../../model/model';
import type { LengthUnits } from '../units';
import type { ShellDefaults } from './shell';

/** Presets that come with the app. */
export const BUILT_IN = ['ru', 'eu', 'ca', 'us', 'uk', 'au'] as const;
export type BuiltInId = (typeof BUILT_IN)[number];

/** Parts that get a material of their own by default; `null` where the preset has none to suggest. */
export interface PresetDefaults {
  readonly rafter: string;
  readonly beam: string;
  readonly post: string;
  readonly counterBatten: string | null;
  readonly batten: string;
  readonly fascia: string | null;
  readonly covering: string;
  readonly sheathing: string;
  readonly membrane: string;
  readonly insulation: string;
  readonly stud: string;
  readonly plate: string;
  readonly header: string;
  readonly joist: string;
  readonly pile: string;
  /** mm between centres. */
  readonly rafterSpacing: number;
  readonly battenSpacing: number;
  readonly studSpacing: number;
  readonly joistSpacing: number;
}

/**
 * What is sold somewhere and how people there build and talk about it. Sections describe what can
 * be bought, not what is strong enough.
 */
export interface StandardSizes {
  readonly id: string;
  readonly name: Localized;
  readonly materials: readonly Material[];
  readonly defaults: PresetDefaults;
  /** What the layers of a warm house begin with. */
  readonly shell: ShellDefaults;
  /** Usual grade of structural timber, as written on an order. */
  readonly grade: Localized;
  readonly units: LengthUnits;
  readonly currency: string;
  /** How timber is usually priced. */
  readonly priceUnit: PriceUnit;
}

/** A preset of the user's own: a built-in one with changes, so it can always go back. */
export interface OwnPreset {
  readonly id: string;
  readonly name: string;
  readonly base: BuiltInId;
  readonly defaults: Partial<PresetDefaults>;
  /** Sizes of the base that are not offered. */
  readonly hidden: readonly string[];
  readonly added: readonly Material[];
  /** Null: as in the base. */
  readonly grade: string | null;
  readonly units: LengthUnits;
  readonly currency: string;
  readonly priceUnit: PriceUnit;
}
