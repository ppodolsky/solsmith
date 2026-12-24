import { ArrowDownToLine, Copy, FlipHorizontal2, Layers, Merge, Minus, RotateCw, Split, SquaresIntersect } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { INCH } from '@buildkit/geometry/units';
import {
  about,
  centreOf,
  dropToBed,
  factorsForSize,
  fitsBed,
  flipFaces,
  isEmpty,
  joinBounds,
  moveMesh,
  rotation,
  scaling,
  sizeOfBounds,
  splitShells,
  transformMesh,
  weld,
  type AxisIndex,
  type Body,
  type Matrix,
  type Mesh,
  type Triple,
} from '@buildkit/mesh';
import type { BooleanOp, KernelError } from '@buildkit/mesh/kernel';
import { Fold } from '@/components/fold';
import { NativeSelect } from '@/components/native-select';
import { NumberInput } from '@/components/number-input';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { fmt } from '@/lib/format';
import { uid } from '@/lib/id';
import { cn } from '@/lib/utils';
import { Section } from '../ui';
import { checkOf } from './checks';
import { kernel } from './kernel';
import { usePrint } from './store';

const AXES = ['X', 'Y', 'Z'] as const;

/** Everything that can be done to the selected bodies. */
export function BodyCard({
  ids,
  onSelect,
  onMessage,
}: {
  ids: readonly string[];
  onSelect: (ids: readonly string[]) => void;
  onMessage: (text: string | null) => void;
}) {
  const { t } = useTranslation('print');
  const { bodies, bed, set } = usePrint();
  // in the order they were picked: the first is what the others are taken from
  const picked = ids.flatMap((id) => bodies.find((b) => b.id === id) ?? []);
  const [uniform, setUniform] = useState(true);
  const [step, setStep] = useState(10);
  const [angle, setAngle] = useState(90);
  const [percent, setPercent] = useState(100);
  const [plane, setPlane] = useState<{ axis: AxisIndex; at: number | null }>({ axis: 2, at: null });
  const [busy, setBusy] = useState(false);
  const bounds = joinBounds(picked.map((b) => checkOf(b).bounds));
  if (!bounds) return null;
  const size = sizeOfBounds(bounds);
  const centre = centreOf(bounds);
  const one = picked.length === 1 ? picked[0]! : null;

  const change = (f: (m: Mesh) => Mesh) => set(bodies.map((b) => (ids.includes(b.id) ? { ...b, mesh: f(b.mesh) } : b)));
  /** Turns and mirrors about the middle of the whole selection, so its parts stay together. */
  const apply = (m: Matrix) => change((mesh) => transformMesh(mesh, about(centre, m)));
  /** Grows or shrinks upwards from the bottom: a model standing on the bed stays on it. */
  const scale = (k: Triple) => change((mesh) => transformMesh(mesh, about([centre[0], centre[1], bounds.min[2]], scaling(k))));
  const move = (axis: AxisIndex, by: number) =>
    change((m) => moveMesh(m, [0, 1, 2].map((k) => (k === axis ? by : 0)) as unknown as Triple));
  const replace = (fresh: readonly Body[]) => {
    const at = bodies.findIndex((b) => ids.includes(b.id));
    const rest = bodies.filter((b) => !ids.includes(b.id));
    set([...rest.slice(0, at), ...fresh, ...rest.slice(at)]);
    onSelect(fresh.map((b) => b.id));
  };

  const resize = (axis: AxisIndex, to: number) => {
    const box: Mesh = { positions: Float64Array.from([...bounds.min, ...bounds.max]), triangles: new Uint32Array() };
    const k = factorsForSize(box, axis, to, uniform);
    if (k) scale(k);
  };

  const solid = async (work: () => Promise<void>) => {
    setBusy(true);
    onMessage(null);
    try {
      await work();
    } catch (e) {
      const code = (e as Partial<KernelError>).code;
      onMessage(t(`kernelError.${code && ['input', 'empty', 'apart', 'failed'].includes(code) ? code : 'load'}`));
    }
    setBusy(false);
  };
  const combine = (op: BooleanOp) =>
    solid(async () => {
      const mesh = (await kernel()).boolean(
        op,
        picked.map((b) => b.mesh),
      );
      replace([{ id: uid('m'), name: picked[0]!.name, mesh }]);
    });
  const cut = () =>
    solid(async () => {
      const k = await kernel();
      const at = plane.at ?? centre[plane.axis];
      const normal = [0, 1, 2].map((i) => Number(i === plane.axis)) as unknown as Triple;
      const parts = picked.flatMap((b) => {
        const { above, below } = k.cut(b.mesh, normal, at);
        // a body wholly on one side stays as it is
        if (isEmpty(above) || isEmpty(below)) return [b];
        return [
          { id: uid('m'), name: `${b.name} A`, mesh: below },
          { id: uid('m'), name: `${b.name} B`, mesh: above },
        ];
      });
      if (parts.length === picked.length) onMessage(t('cut.missed'));
      else replace(parts);
    });
  const separate = () => {
    const parts = picked.flatMap((b) => {
      const shells = splitShells(b.mesh);
      return shells.length > 1 ? shells.map((mesh, i) => ({ id: uid('m'), name: `${b.name} ${i + 1}`, mesh })) : [b];
    });
    if (parts.length === picked.length) onMessage(t('split.single'));
    else replace(parts);
  };
  const duplicate = () => {
    const by = Math.ceil(size[0] + 5);
    const fresh = picked.map((b) => ({ id: uid('m'), name: b.name, mesh: moveMesh(b.mesh, [by, 0, 0]) }));
    set([...bodies, ...fresh]);
    onSelect(fresh.map((b) => b.id));
  };

  return (
    <Section title={one ? <span className="break-all">{one.name}</span> : t('selected', { count: picked.length })}>
      <Check bodies={picked} />
      <p className={cn('text-xs font-medium', fitsBed(size, bed) === 'tooBig' ? 'text-err' : 'text-ok')}>
        {t(`fit.${fitsBed(size, bed)}`)}
      </p>

      {picked.length > 1 && (
        <div role="group" aria-label={t('combine.title')} className="space-y-2">
          <p className="text-xs text-muted-foreground">{t('combine.first', { name: picked[0]!.name })}</p>
          <div className="flex flex-wrap gap-1.5">
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void combine('union')}>
              <Merge /> {t('combine.union')}
            </Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void combine('subtract')}>
              <Minus /> {t('combine.subtract')}
            </Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void combine('intersect')}>
              <SquaresIntersect /> {t('combine.intersect')}
            </Button>
          </div>
        </div>
      )}
      <div role="group" aria-label={t('size.title')} className="space-y-2">
        <h3 className="text-sm font-medium">{t('size.title')}</h3>
        <div className="grid grid-cols-3 gap-2">
          {AXES.map((a, k) => (
            <Typed key={a} label={a} value={size[k as AxisIndex]} min={0.01} onCommit={(v) => resize(k as AxisIndex, v)} />
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs">
          <Switch checked={uniform} onCheckedChange={setUniform} /> {t('size.uniform')}
        </label>
        <div className="flex items-center gap-2">
          <NumberInput
            className="w-20"
            value={percent}
            min={0.01}
            max={100_000}
            onValue={(v) => v && setPercent(v)}
            aria-label={t('size.percent')}
          />
          <span className="text-xs">%</span>
          <Button variant="outline" size="sm" onClick={() => scale([percent / 100, percent / 100, percent / 100])}>
            {t('size.scale')}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => scale([INCH, INCH, INCH])} title={t('size.inchHint')}>
            {t('size.inch')}
          </Button>
        </div>
      </div>

      <Group label={t('move.title')}>
        <div className="grid grid-cols-3 gap-2">
          {AXES.map((a, k) => (
            <Typed
              key={a}
              label={`${a} min`}
              value={bounds.min[k as AxisIndex]}
              onCommit={(v) => move(k as AxisIndex, v - bounds.min[k as AxisIndex])}
            />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <NumberInput className="w-20" value={step} min={0.01} max={5000} onValue={(v) => v && setStep(v)} aria-label={t('move.step')} />
          {AXES.map((a, k) => (
            <span key={a} className="flex">
              <Button
                variant="outline"
                size="sm"
                className="rounded-r-none px-2"
                onClick={() => move(k as AxisIndex, -step)}
                aria-label={t('move.minus', { axis: a })}
              >
                −
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="-ml-px rounded-l-none px-2"
                onClick={() => move(k as AxisIndex, step)}
                aria-label={t('move.plus', { axis: a })}
              >
                {a}+
              </Button>
            </span>
          ))}
          <Button variant="outline" size="sm" onClick={() => change(dropToBed)}>
            <ArrowDownToLine /> {t('move.drop')}
          </Button>
        </div>
      </Group>

      <Group label={t('turn.title')}>
        <div className="flex flex-wrap items-center gap-1.5">
          <NumberInput
            className="w-20"
            value={angle}
            min={-360}
            max={360}
            onValue={(v) => v != null && setAngle(v)}
            aria-label={t('turn.angle')}
          />
          <span className="text-xs">°</span>
          {AXES.map((a, k) => (
            <Button
              key={a}
              variant="outline"
              size="sm"
              className="px-2.5"
              onClick={() => apply(rotation(k as AxisIndex, angle))}
              aria-label={t('turn.about', { axis: a })}
            >
              <RotateCw /> {a}
            </Button>
          ))}
          {AXES.map((a, k) => (
            <Button
              key={`m${a}`}
              variant="outline"
              size="sm"
              className="px-2.5"
              onClick={() => apply(scaling([0, 1, 2].map((i) => (i === k ? -1 : 1)) as unknown as Triple))}
              aria-label={t('turn.mirror', { axis: a })}
            >
              <FlipHorizontal2 /> {a}
            </Button>
          ))}
        </div>
      </Group>

      <Group label={t('cut.title')}>
        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect
            className="w-20"
            value={plane.axis}
            onChange={(e) => setPlane({ axis: Number(e.target.value) as AxisIndex, at: null })}
            aria-label={t('cut.axis')}
          >
            {AXES.map((a, k) => (
              <option key={a} value={k}>
                {a}
              </option>
            ))}
          </NativeSelect>
          <NumberInput
            className="w-24"
            value={plane.at ?? centre[plane.axis]}
            onValue={(at) => at != null && setPlane({ ...plane, at })}
            aria-label={t('cut.at')}
          />
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void cut()}>
            <Layers /> {t('cut.button')}
          </Button>
        </div>
      </Group>

      <div className="flex flex-wrap gap-1.5">
        <Button variant="outline" size="sm" onClick={duplicate}>
          <Copy /> {t('duplicate')}
        </Button>
        <Button variant="outline" size="sm" onClick={separate}>
          <Split /> {t('split.button')}
        </Button>
        {picked.some((b) => checkOf(b).insideOut) && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => set(bodies.map((b) => (ids.includes(b.id) && checkOf(b).insideOut ? { ...b, mesh: flipFaces(b.mesh) } : b)))}
          >
            {t('repair.flip')}
          </Button>
        )}
        {picked.some((b) => checkOf(b).openEdges) && (
          <Button variant="outline" size="sm" onClick={() => change((m) => weld(m, 0.01))}>
            {t('repair.weld')}
          </Button>
        )}
      </div>
    </Section>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="border-t pt-2">
      <Fold title={label}>{children}</Fold>
    </div>
  );
}

/** A number that takes effect on Enter or on leaving the field: scaling at every keystroke would run away. */
function Typed({ label, value, min, onCommit }: { label: string; value: number; min?: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null);
  const commit = () => {
    if (draft != null && Math.abs(draft - value) > 1e-6) onCommit(draft);
    setDraft(null);
  };
  return (
    <label className="space-y-1 text-xs text-muted-foreground">
      {label}
      <NumberInput
        className="text-foreground"
        value={value}
        min={min}
        digits={3}
        onValue={setDraft}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
    </label>
  );
}

/** What is wrong with the meshes, or that nothing is; and their volume. */
function Check({ bodies }: { bodies: readonly Body[] }) {
  const { t } = useTranslation('print');
  const checks = bodies.map(checkOf);
  const sum = (f: (c: (typeof checks)[number]) => number) => checks.reduce((s, c) => s + f(c), 0);
  const [open, flipped, crowded, inside] = [
    sum((c) => c.openEdges),
    sum((c) => c.flippedEdges),
    sum((c) => c.crowdedEdges),
    sum((c) => Number(c.insideOut)),
  ];
  const closed = checks.every((c) => c.watertight);
  const problems = [
    open ? t('check.open', { count: open }) : '',
    flipped ? t('check.flipped', { count: flipped }) : '',
    inside ? t('check.insideOut') : '',
    crowded ? t('check.crowded', { count: crowded }) : '',
  ].filter(Boolean);
  return (
    <div className="space-y-1 text-xs">
      <p className={cn('font-medium', closed && !inside ? 'text-ok' : 'text-err')}>{t(closed ? 'check.closed' : 'check.notClosed')}</p>
      {problems.map((p) => (
        <p key={p} className="text-muted-foreground">
          {p}
        </p>
      ))}
      <p className="text-muted-foreground">
        {closed ? (
          <>
            {t('check.volume')} <span className="font-mono">{fmt(sum((c) => Math.abs(c.volume)) / 1000, 2)}</span> {t('cm3')} ·{' '}
          </>
        ) : (
          `${t('check.noVolume')} · `
        )}
        {t('check.triangles', { count: sum((c) => c.triangles) })}
      </p>
    </div>
  );
}
