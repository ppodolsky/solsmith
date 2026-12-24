import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { fillFor, footOf, type BaseSpec, type CeilingSpec, type HouseChoice, type Material, type UnitMaterial } from '@buildkit/framing';
import { SDPWS } from '@buildkit/norms';
import { Switch } from '@/components/ui/switch';
import { find, useProject } from '@/project/store';
import { useUnits } from '../model/derived';
import { Coats } from './Coats';
import { Choice, Len, Mat, Num, Part } from './form';

/** Parts of the house dialog: each shows only what the chosen kind of wall or foundation has. */
interface PartProps {
  readonly spec: HouseChoice;
  readonly set: (patch: Partial<HouseChoice>) => void;
  /** Says that a size is worked out, see `AutoChip`. */
  readonly chip: (field: string) => ReactNode;
}
const NAILED = SDPWS.nailed.value.map(([every]) => every).reverse();
const BOARDS = ['slab'] as const;
const FILLS = ['slab', 'bulk'] as const;

const useNamed = () => {
  const { t } = useTranslation('framing');
  const u = useUnits();
  return (id: string | null | undefined) => (id ? u.name(find(id)!) : t('none'));
};
const opens = (what: UnitMaterial['opening']) => (m: Material) => m.kind === 'unit' && m.opening === what;

/** What carries the walls. */
export function WallsPart({ spec, set, chip }: PartProps) {
  const { t } = useTranslation('framing');
  const named = useNamed();
  const u = useUnits();
  const model = useProject((s) => s.model);
  const kind = spec.wall ?? 'frame';
  const block = kind === 'masonry' ? find(spec.block!) : undefined;
  if (kind === 'timber')
    return (
      <Part title={t('house.part.walls')} note={named(spec.log)}>
        <Mat
          id="h-log"
          label={t('house.log')}
          kinds={['stick']}
          value={spec.log ?? null}
          only={(m) => m.kind === 'stick' && m.width >= 95}
          onValue={(log) => log && set({ log })}
        />
      </Part>
    );
  if (kind === 'masonry')
    return (
      <Part title={t('house.part.walls')} note={named(spec.block)}>
        <Mat
          id="h-block"
          label={t('house.block')}
          kinds={['block']}
          value={spec.block ?? null}
          onValue={(id) => {
            const m = id ? find(id) : undefined;
            if (m?.kind === 'block') set({ block: m.id, thick: m.walls[0] ?? m.width });
          }}
        />
        <Len
          id="h-thick"
          label={t('house.thick')}
          value={spec.thick ?? (block?.kind === 'block' ? block.width : 200)}
          min={50}
          max={1200}
          onValue={(thick) => set({ thick })}
        />
        <Mat
          id="h-lintel"
          label={t('house.lintel')}
          kinds={['stick']}
          value={spec.lintel ?? null}
          onValue={(v) => v && set({ lintel: v })}
        />
        <Len id="h-ring" label={t('house.ring')} value={spec.ring ?? 0} max={600} onValue={(ring) => set({ ring })} />
      </Part>
    );
  return (
    <Part title={t('house.part.walls')} note={named(spec.stud)}>
      <Mat
        id="h-stud"
        label={t('house.stud')}
        kinds={['stick']}
        value={spec.stud}
        onValue={(stud) =>
          stud &&
          set({
            stud,
            ...(spec.plate === spec.stud && { plate: stud }),
            // what fills one stud does not fit another
            ...(spec.insulation && { insulation: fillFor(model, find, stud) }),
          })
        }
        aside={chip('stud')}
      />
      <Len
        id="h-stud-step"
        label={t('house.studSpacing')}
        value={spec.studSpacing}
        min={150}
        max={1500}
        onValue={(studSpacing) => set({ studSpacing })}
        aside={chip('studSpacing')}
      />
      <Choice
        id="h-plates"
        label={t('house.topPlates')}
        value={spec.topPlates === 2 ? '2' : '1'}
        onValue={(v) => set({ topPlates: v === '2' ? 2 : 1 })}
        options={[
          { value: '1', label: t('house.plates.single') },
          { value: '2', label: t('house.plates.double') },
        ]}
      />
      <Mat id="h-plate" label={t('house.plate')} kinds={['stick']} value={spec.plate} onValue={(v) => v && set({ plate: v })} />
      <Mat
        id="h-header"
        label={t('house.header')}
        kinds={['stick']}
        value={spec.header}
        onValue={(v) => v && set({ header: v })}
        aside={chip('header')}
      />
      <Mat
        id="h-sheathing"
        label={t('house.sheathing')}
        kinds={['sheet']}
        value={spec.sheathing}
        none={t('none')}
        onValue={(sheathing) => set({ sheathing })}
      />
      {spec.sheathing && (
        <Choice
          id="h-nailing"
          label={t('house.nailing')}
          value={String(spec.nailing ?? NAILED[0])}
          onValue={(v) => set({ nailing: Number(v) })}
          options={NAILED.map((every) => ({ value: String(every), label: t('house.nailed', { value: u.about(every) }) }))}
          aside={chip('nailing')}
        />
      )}
      <Mat
        id="h-insulation"
        label={t('house.insulation')}
        kinds={BOARDS}
        value={spec.insulation}
        none={t('none')}
        onValue={(insulation) => set({ insulation })}
      />
    </Part>
  );
}

/** What goes on the walls, both ways, and what closes their openings. */
export function LayersPart({ spec, set }: PartProps) {
  const { t } = useTranslation('framing');
  const [outside, inside] = [spec.outside ?? [], spec.inside ?? []];
  return (
    <Part title={t('house.layers')} note={String(outside.length + inside.length)}>
      <Coats title={t('house.outside')} coats={outside} onValue={(v) => set({ outside: v })} />
      <Coats title={t('house.inside')} coats={inside} onValue={(v) => set({ inside: v })} />
    </Part>
  );
}

export function UnitFields({ spec, set }: PartProps) {
  const { t } = useTranslation('framing');
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Mat
        id="h-window"
        label={t('house.window')}
        kinds={['unit']}
        only={opens('window')}
        value={spec.window ?? null}
        none={t('none')}
        onValue={(window) => set({ window })}
      />
      <Mat
        id="h-door"
        label={t('house.door')}
        kinds={['unit']}
        only={opens('door')}
        value={spec.door ?? null}
        none={t('none')}
        onValue={(door) => set({ door })}
      />
    </div>
  );
}

/** Joists with a subfloor, or a foundation with the floor on it. */
export function FloorPart({ spec, set, chip, isWarm }: PartProps & { isWarm: boolean }) {
  const { t } = useTranslation('framing');
  const named = useNamed();
  const none = t('none');
  if (spec.base)
    return (
      <Part title={t('house.part.foundation')} note={t(`house.feet.${footOf(spec)}`)}>
        <BaseFields base={spec.base} set={(patch) => set({ base: { ...spec.base!, ...patch } })} />
      </Part>
    );
  return (
    <Part title={t('house.part.floor')} note={named(spec.joist)}>
      <Mat
        id="h-joist"
        label={t('house.joist')}
        kinds={['stick']}
        value={spec.joist}
        none={none}
        onValue={(joist) => set({ joist })}
        aside={spec.joist && chip('joist')}
      />
      {spec.joist && (
        <>
          <Len
            id="h-joist-step"
            label={t('house.joistSpacing')}
            value={spec.joistSpacing}
            min={150}
            max={1500}
            onValue={(joistSpacing) => set({ joistSpacing })}
            aside={chip('joistSpacing')}
          />
          <Plies id="h-rims" label={t('house.rims')} value={spec.rims ?? 1} onValue={(rims) => set({ rims })} aside={chip('rims')} />
          <Mat
            id="h-subfloor"
            label={t('house.subfloor')}
            kinds={['sheet']}
            value={spec.subfloor}
            none={none}
            onValue={(subfloor) => set({ subfloor })}
          />
          {isWarm && (
            <>
              <Mat
                id="h-floor-fill"
                label={t('house.floorFill')}
                kinds={FILLS}
                value={spec.floorFill ?? null}
                none={none}
                onValue={(floorFill) => set({ floorFill })}
              />
              <Coats title={t('house.under')} coats={spec.under ?? []} onValue={(under) => set({ under })} />
              <Coats title={t('house.over')} coats={spec.over ?? []} onValue={(over) => set({ over })} />
            </>
          )}
        </>
      )}
    </Part>
  );
}

const Plies = (p: { id: string; label: string; value: number; onValue: (v: number) => void; aside: ReactNode }) => (
  <Num {...p} min={1} max={4} digits={0} onValue={(v) => p.onValue(Math.round(v))} />
);

/** What bears a wide house along its middle; `onAsk` brings usual sizes of it. */
export function MiddlePart({ spec, set, chip, isThere, onAsk }: PartProps & { isThere: boolean; onAsk: (middle: boolean) => void }) {
  const { t } = useTranslation('framing');
  const named = useNamed();
  const isOnPiles = !!spec.joist && !spec.base;
  return (
    <Part title={t('house.part.middle')} note={!spec.middle ? t('none') : isThere ? named(spec.beam) : t('house.middle.narrow')}>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <Switch checked={!!spec.middle} onCheckedChange={onAsk} /> {t('house.middle.ask')}
      </label>
      {spec.middle && isThere && (
        <>
          <Len
            id="h-bay"
            label={t(isOnPiles ? 'house.middle.bay' : 'house.middle.baySlab')}
            value={spec.bay ?? 0}
            min={600}
            max={6000}
            onValue={(bay) => set({ bay })}
            aside={isOnPiles && chip('bay')}
          />
          {isOnPiles && (
            <Plies
              id="h-girders"
              label={t('house.middle.girders')}
              value={spec.girders ?? 1}
              onValue={(girders) => set({ girders })}
              aside={chip('girders')}
            />
          )}
          <Mat
            id="h-beam"
            label={t('house.middle.beam')}
            kinds={['stick']}
            value={spec.beam ?? null}
            onValue={(beam) => beam && set({ beam })}
            aside={chip('beam')}
          />
          <Plies
            id="h-beams"
            label={t('house.middle.beams')}
            value={spec.beams ?? 1}
            onValue={(beams) => set({ beams })}
            aside={chip('beams')}
          />
          <Mat
            id="h-post"
            label={t('house.middle.post')}
            kinds={['stick']}
            value={spec.post ?? null}
            onValue={(post) => post && set({ post })}
            aside={chip('post')}
          />
        </>
      )}
    </Part>
  );
}

function BaseFields({ base: b, set }: { base: BaseSpec; set: (patch: Partial<BaseSpec>) => void }) {
  const { t } = useTranslation('framing');
  const none = t('none');
  const len = (k: 'plinth' | 'slab' | 'skirtWidth' | 'cushionDepth' | 'meshStep' | 'pipeStep' | 'stemWidth' | 'footingWidth' | 'footingHeight' | 'depth', max: number) => (
    <Len id={`h-b-${k}`} label={t(`house.base.${k}`)} value={b[k]} max={max} onValue={(v) => set({ [k]: v })} />
  ); // prettier-ignore
  return (
    <>
      {len('plinth', 2000)}
      {len('slab', 500)}
      <Mat id="h-b-foam" label={t('house.base.foam')} kinds={BOARDS} value={b.foam} onValue={(v) => v && set({ foam: v })} />
      <Num
        id="h-b-foam-layers"
        label={t('house.base.foamLayers')}
        value={b.foamLayers}
        min={1}
        max={6}
        digits={0}
        onValue={(v) => set({ foamLayers: Math.round(v) })}
      />
      <Mat id="h-b-edge" label={t('house.base.edge')} kinds={BOARDS} value={b.edge} none={none} onValue={(edge) => set({ edge })} />
      <Mat id="h-b-skirt" label={t('house.base.skirt')} kinds={BOARDS} value={b.skirt} none={none} onValue={(skirt) => set({ skirt })} />
      {b.skirt && len('skirtWidth', 3000)}
      {len('cushionDepth', 2000)}
      {b.kind === 'finnish' && (
        <>
          <Mat id="h-b-stem" label={t('house.base.stem')} kinds={['block', 'bulk']} value={b.stem} onValue={(v) => v && set({ stem: v })} />
          {len('stemWidth', 800)}
          {len('footingWidth', 2000)}
          {len('footingHeight', 1000)}
          {len('depth', 4000)}
        </>
      )}
      <Mat
        id="h-b-mesh"
        label={t('house.base.mesh')}
        kinds={['stick']}
        only={(m) => m.kind === 'stick' && m.profile?.shape === 'round' && m.width <= 20}
        value={b.mesh}
        none={none}
        onValue={(mesh) => set({ mesh })}
      />
      {b.mesh && len('meshStep', 500)}
      <Mat
        id="h-b-pipe"
        label={t('house.base.pipe')}
        kinds={['stick']}
        only={(m) => m.kind === 'stick' && !!m.coil && m.width <= 25}
        value={b.pipe}
        none={none}
        onValue={(pipe) => set({ pipe })}
      />
      {b.pipe && len('pipeStep', 500)}
    </>
  );
}

/** What is over the rooms, when they do not go up to the roof. */
export function CeilingPart({ spec, set, usual }: PartProps & { usual: CeilingSpec }) {
  const { t } = useTranslation('framing');
  const c = spec.ceiling ?? null;
  const put = (patch: Partial<CeilingSpec>) => set({ ceiling: { ...(c ?? usual), ...patch } });
  const over = c?.above.reduce((s, x) => s + (x.thickness ?? 0), 0) ?? 0;
  const u = useUnits();
  return (
    <Part
      title={t('house.ceiling')}
      note={c ? [u.name(find(c.joist)!), over ? `+ ${u.len(over)}` : ''].filter(Boolean).join(' ') : t('none')}
    >
      <Mat
        id="h-ceiling"
        label={t('house.ceilingJoist')}
        kinds={['stick']}
        value={c?.joist ?? null}
        none={t('house.noCeiling')}
        onValue={(joist) => (joist ? put({ joist }) : set({ ceiling: null }))}
      />
      {c && (
        <>
          <Len
            id="h-ceiling-step"
            label={t('house.joistSpacing')}
            value={c.spacing}
            min={150}
            max={1500}
            onValue={(spacing) => put({ spacing })}
          />
          <Mat
            id="h-ceiling-fill"
            label={t('house.fill')}
            kinds={FILLS}
            value={c.fill}
            none={t('none')}
            onValue={(fill) => put({ fill })}
          />
          <Coats title={t('house.above')} coats={c.above} onValue={(above) => put({ above })} />
          <Coats title={t('house.below')} coats={c.below} onValue={(below) => put({ below })} />
        </>
      )}
    </Part>
  );
}
