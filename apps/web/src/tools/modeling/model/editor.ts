import { inches } from '@buildkit/geometry/units';
import { create } from 'zustand';
import { presetOf, type Axis, type Note, type FramingModel, type Role, type Snap, type Vec3 } from '@buildkit/framing';
import { useProject } from '@/project/store';

export type FrameTool = 'select' | 'stick' | 'surface' | 'move' | 'copy';

/** Parts of the drawing that can be hidden to see what is under them. */
export const LAYERS = [
  'existing',
  'frame',
  'windows',
  'finish',
  'insulation',
  'sheathing',
  'battens',
  'roofing',
  'base',
  'pipes',
  'piles',
  'fixings',
  'land',
] as const;
export type Layer = (typeof LAYERS)[number];

export function layerOf(role: Role | 'box' | 'part'): Layer {
  switch (role) {
    case 'box':
      return 'existing';
    case 'part':
      return 'fixings';
    case 'pile':
      return 'piles';
    case 'batten':
    case 'counterBatten':
      return 'battens';
    case 'covering':
      return 'roofing';
    case 'sheathing':
    case 'surface':
      return 'sheathing';
    case 'window':
    case 'door':
      return 'windows';
    case 'cladding':
    case 'lining':
    case 'furring':
      return 'finish';
    case 'slab':
    case 'cushion':
    case 'rebar':
      return 'base';
    case 'pipe':
    case 'probe':
      return 'pipes';
    case 'membrane':
    case 'vapour':
    case 'insulation':
      return 'insulation';
    default:
      return 'frame';
  }
}

/** Where the picked line runs in the section of a new stick. */
export type StickAlign = 'bottom' | 'centre' | 'top';

/** What the dialogs of the presets make. */
export type Preset = 'container' | 'roof' | 'house' | 'piles' | 'loop';

interface EditorState {
  readonly tool: FrameTool;
  readonly selection: readonly string[];
  /** Taps add to the selection (phones have no Shift). */
  readonly multi: boolean;
  /** Points picked so far with the current tool. */
  readonly picked: readonly Vec3[];
  readonly hover: Snap | null;
  readonly lock: Axis | null;
  readonly level: number;
  readonly grid: number;
  readonly align: StickAlign;
  readonly copies: number;
  /** Materials to draw with. */
  readonly stick: string;
  readonly surface: string;
  readonly hidden: readonly Layer[];
  readonly message: string | null;
  /** What there is to know about the last thing made from a preset. */
  readonly notes: readonly Note[];
  /** The preset whose dialog is open. */
  readonly making: Preset | null;
  setTool(tool: FrameTool): void;
  select(ids: readonly string[]): void;
  patch(
    p: Partial<
      Pick<
        EditorState,
        'multi' | 'hover' | 'lock' | 'level' | 'grid' | 'align' | 'copies' | 'stick' | 'surface' | 'picked' | 'message' | 'notes' | 'making'
      >
    >,
  ): void;
  toggleLayer(layer: Layer): void;
}

/** What to draw with to begin with: the preset's stud and sheathing, on a grid in its units. */
export function drawWith(preset: FramingModel['preset']): Pick<EditorState, 'stick' | 'surface' | 'grid'> {
  const { units, defaults } = presetOf(preset);
  return { stick: defaults.stud, surface: defaults.sheathing, grid: units === 'mm' ? 50 : inches(2) };
}

/** What the user is doing in the 3D view; not saved. */
export const useEditor = create<EditorState>()((set) => ({
  tool: 'select',
  selection: [],
  multi: false,
  picked: [],
  hover: null,
  lock: null,
  level: 0,
  align: 'bottom',
  copies: 1,
  ...drawWith(useProject.getState().model.preset),
  hidden: [],
  message: null,
  notes: [],
  making: null,
  setTool: (tool) => set({ tool, picked: [], hover: null, lock: null, message: null }),
  select: (selection) => set({ selection }),
  patch: (p) => set(p),
  toggleLayer: (layer) => set((s) => ({ hidden: s.hidden.includes(layer) ? s.hidden.filter((l) => l !== layer) : [...s.hidden, layer] })),
}));
