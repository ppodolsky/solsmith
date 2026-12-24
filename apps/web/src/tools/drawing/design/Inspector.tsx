import { CircleCheck, CircleDashed, LandPlot, Trash2 } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { isCircle, isText } from '@buildkit/cad';
import { constraintPoints } from '@buildkit/sketch';
import { ConstraintRow, useCadEditor, type CadOps } from '@/cad';
import { Fold } from '@/components/fold';
import { Field, FieldRow } from '@/components/field';
import { NumberInput } from '@/components/number-input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { fmt } from '@/lib/format';
import { useCoarsePointer } from '@/lib/pointer';
import { useDesign } from '../model/derived';
import { useProject } from '@/project/store';
import { drawing } from '../model/actions';

/** mm: what nobody means to type. */
const MOST = { plate: 5000, depth: 60_000, away: 10_000_000 } as const;

const PileSelect = lazy(() => import('./PileTypeCard').then((m) => ({ default: m.PileSelect })));

/** Properties of the selection — point (with its pile, circles and texts) or line, and their constraints — or of a constraint. */
export function Inspector({ ops }: { ops: CadOps }) {
  const { t } = useTranslation(['design', 'common', 'cad']);
  const touch = useCoarsePointer();
  const { doc, piles, status, labelOf } = useDesign();
  const { selection, constraint, select } = useCadEditor();
  const { updatePile, addPileOn, updateElement, updateLine } = drawing;
  const row = (c: (typeof doc.constraints)[number]) => (
    <ConstraintRow key={c.id} c={c} points={doc.points} labelOf={labelOf} ops={ops} conflict={status.conflicts.has(c.id)} />
  );

  const picked = constraint ? doc.constraints.find((c) => c.id === constraint) : undefined;
  if (!selection.length && picked)
    return (
      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle>{t('inspector.constraint')}</CardTitle>
        </CardHeader>
        <CardContent className="px-3">
          <ul>{row(picked)}</ul>
        </CardContent>
      </Card>
    );

  if (!selection.length)
    return (
      <Card className="gap-2 py-4">
        <CardHeader className="px-4">
          <CardTitle className="flex items-center gap-2">
            {t('inspector.plan')}
            {status.conflicts.size ? (
              <Badge variant="destructive">{t('inspector.conflicting', { count: status.conflicts.size })}</Badge>
            ) : status.dof === 0 ? (
              <Badge className="bg-ok/15 text-ok">{t('inspector.fullyConstrained')}</Badge>
            ) : (
              <Badge className="bg-[color-mix(in_oklch,var(--draw-free)_15%,transparent)] text-[var(--draw-free)]">
                {t('inspector.free', { count: status.dof })}
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4">
          <Fold title={t('inspector.how')}>
            <p className="text-muted-foreground">{t(touch ? 'inspector.planHelpTouch' : 'inspector.planHelp')}</p>
          </Fold>
        </CardContent>
      </Card>
    );

  const pointIds = selection.filter((r) => r.kind === 'point').map((r) => r.id);
  const lineIds = selection.filter((r) => r.kind === 'line').map((r) => r.id);
  const touched = new Set([...pointIds, ...doc.lines.filter((l) => lineIds.includes(l.id)).flatMap((l) => [l.a, l.b])]);
  const related = doc.constraints.filter((c) => {
    const pts = constraintPoints(c);
    if (c.via?.some((v) => lineIds.includes(v))) return true;
    return selection.length === 1 && pointIds.length === 1 ? pts.includes(pointIds[0]!) : pts.every((p) => touched.has(p));
  });
  const onePoint = selection.length === 1 && pointIds.length === 1 ? doc.points.find((p) => p.id === pointIds[0]) : undefined;
  const oneLine = selection.length === 1 && lineIds.length === 1 ? doc.lines.find((l) => l.id === lineIds[0]) : undefined;
  const pile = onePoint ? piles.find((p) => p.point === onePoint.id) : undefined;
  const circles = onePoint ? doc.elements.filter(isCircle).filter((e) => e.point === onePoint.id) : [];
  const texts = onePoint ? doc.elements.filter(isText).filter((e) => e.point === onePoint.id) : [];
  /** Removes one thing from its point; the point goes too if nothing else needs it. */
  const removeElement = (id: string) => {
    ops.remove({ elements: [id] });
    if (!useProject.getState().design.doc.points.some((p) => p.id === onePoint?.id)) select([]);
  };
  const removeButton = (id: string, label: string) => (
    <Button
      size="icon"
      variant="ghost"
      className="text-muted-foreground hover:text-destructive"
      aria-label={label}
      title={label}
      onClick={() => removeElement(id)}
    >
      <Trash2 />
    </Button>
  );
  const helper = (on: boolean | undefined, change: (on: boolean) => void) => (
    <label className="flex items-center gap-2 text-sm">
      <Switch checked={!!on} onCheckedChange={change} /> {t('inspector.helper')}
    </label>
  );
  const title = pile
    ? t('inspector.pile', { label: pile.label })
    : onePoint
      ? circles.length
        ? t('inspector.circle')
        : texts.length
          ? t('inspector.text')
          : t('inspector.point')
      : oneLine
        ? t('inspector.line')
        : t('inspector.selected', { n: String(selection.length) });
  const removeLabel =
    selection.length > 1
      ? t('inspector.deleteItems', { count: selection.length })
      : t(pile ? 'inspector.deletePile' : onePoint ? 'inspector.deletePoint' : 'inspector.deleteLine');
  const pointName = (id: string) => labelOf(id) || t('inspector.pointItem');

  return (
    <Card className="gap-4 py-4">
      <CardHeader className="relative px-4 pr-14">
        <Button
          variant="ghost"
          size="icon"
          className="absolute -top-2 right-3 text-destructive"
          aria-label={removeLabel}
          title={removeLabel}
          onClick={() => {
            const elements = piles.filter((p) => pointIds.includes(p.point)).map((p) => p.id);
            ops.remove({ points: pointIds, lines: lineIds, elements });
            select([]);
          }}
        >
          <Trash2 />
        </Button>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {title}
          {pile?.shared && <Badge variant="secondary">{t('inspector.sharedJoint')}</Badge>}
          {onePoint &&
            (status.determined.has(onePoint.id) ? (
              <span className="flex items-center gap-1 text-xs font-normal text-ok">
                <CircleCheck className="size-3.5" /> {t('inspector.fullyConstrained')}
              </span>
            ) : (
              <span className="flex items-center gap-1 text-xs font-normal text-[var(--draw-free)]">
                <CircleDashed className="size-3.5" /> {t('inspector.canStillMove')}
              </span>
            ))}
        </CardTitle>
        {selection.length > 1 && (
          <CardDescription>
            {t('inspector.pickedOrder', {
              list: selection.map((r) => (r.kind === 'point' ? pointName(r.id) : t('inspector.lineItem'))).join(', '),
            })}
          </CardDescription>
        )}
        {oneLine && (
          <CardDescription className="font-mono">
            {pointName(oneLine.a)} → {pointName(oneLine.b)} ·{' '}
            {fmt(
              Math.hypot(
                ...(['x', 'y'] as const).map(
                  (k) => doc.points.find((p) => p.id === oneLine.b)![k] - doc.points.find((p) => p.id === oneLine.a)![k],
                ),
              ),
              0,
            )}{' '}
            {t('common:mm')}
          </CardDescription>
        )}
      </CardHeader>
      <CardContent className="space-y-4 px-4">
        {onePoint && !pile && (
          <Button variant="outline" size="sm" className="w-full" onClick={() => addPileOn(onePoint.id)}>
            <LandPlot /> {t('inspector.putPile')}
          </Button>
        )}
        {onePoint && (
          <FieldRow cols={pile ? 3 : 2}>
            {pile && (
              <Field label={t('inspector.label')} htmlFor="pile-label">
                <Input
                  id="pile-label"
                  value={pile.label}
                  className="font-mono"
                  onChange={(e) => updatePile(pile.id, { label: e.target.value })}
                />
              </Field>
            )}
            <Field label={t('inspector.x')}>
              <NumberInput
                value={onePoint.x}
                min={-MOST.away}
                max={MOST.away}
                onValue={(x) => x != null && ops.setPointPosition(onePoint.id, { x, y: onePoint.y })}
              />
            </Field>
            <Field label={t('inspector.y')}>
              <NumberInput
                value={onePoint.y}
                min={-MOST.away}
                max={MOST.away}
                onValue={(y) => y != null && ops.setPointPosition(onePoint.id, { x: onePoint.x, y })}
              />
            </Field>
          </FieldRow>
        )}
        {pile && (
          <>
            <FieldRow cols={3}>
              <Field label={t('inspector.head')}>
                <NumberInput
                  value={pile.head}
                  min={10}
                  max={MOST.plate}
                  onValue={(head) => head != null && updatePile(pile.id, { head })}
                />
              </Field>
              <Field label={t('inspector.diameter')}>
                <NumberInput
                  value={pile.diameter ?? null}
                  allowEmpty
                  min={1}
                  max={MOST.plate}
                  placeholder="—"
                  onValue={(d) => updatePile(pile.id, { diameter: d ?? undefined })}
                />
              </Field>
              <Field label={t('inspector.depth')}>
                <NumberInput
                  value={pile.depth ?? null}
                  allowEmpty
                  min={1}
                  max={MOST.depth}
                  placeholder="—"
                  onValue={(d) => updatePile(pile.id, { depth: d ?? undefined })}
                />
              </Field>
            </FieldRow>
            <Field label={t('inspector.model')} htmlFor="pile-model">
              <Suspense fallback={<div className="h-9" />}>
                <PileSelect
                  id="pile-model"
                  value={pile.model ?? ''}
                  usual={t('inspector.modelUsual')}
                  onValue={(id) => updatePile(pile.id, { model: id || undefined })}
                />
              </Suspense>
            </Field>
            <div className="space-y-1.5">
              <Label>{t('inspector.inFieldWork')}</Label>
              <ToggleGroup
                type="single"
                variant="outline"
                className="w-full"
                value={pile.setout}
                onValueChange={(v) => v && updatePile(pile.id, { setout: v as 'measure' | 'derive' })}
              >
                <ToggleGroupItem value="measure" className="flex-1 text-xs">
                  {t('inspector.measure')}
                </ToggleGroupItem>
                <ToggleGroupItem value="derive" className="flex-1 text-xs">
                  {t('inspector.derive')}
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          </>
        )}
        {circles.map((c) => (
          <div key={c.id} className="space-y-2">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <FieldRow cols={2}>
                  <Field label={t('inspector.radius')}>
                    <NumberInput
                      value={c.r}
                      min={0.1}
                      aria-label={t('inspector.radius')}
                      onValue={(r) => r != null && updateElement(c.id, { r })}
                    />
                  </Field>
                  <Field label={t('inspector.diameter')}>
                    <NumberInput
                      value={2 * c.r}
                      min={0.2}
                      max={MOST.away}
                      onValue={(d) => d != null && updateElement(c.id, { r: d / 2 })}
                    />
                  </Field>
                </FieldRow>
              </div>
              {removeButton(c.id, t('inspector.deleteCircle'))}
            </div>
            {helper(c.construction, (construction) => updateElement(c.id, { construction }))}
          </div>
        ))}
        {texts.map((e) => (
          <div key={e.id} className="flex items-end gap-2">
            <div className="flex-1">
              <FieldRow cols={2}>
                <Field label={t('inspector.text')} htmlFor={`text-${e.id}`}>
                  <Input
                    id={`text-${e.id}`}
                    autoFocus={e.label === t('cad:newText')}
                    onFocus={(ev) => ev.target.select()}

                    value={e.label}
                    maxLength={200}
                    onChange={(ev) => updateElement(e.id, { label: ev.target.value })}
                  />
                </Field>
                <Field label={t('inspector.textHeight')}>
                  <NumberInput
                    value={e.height}
                    min={1}
                    max={MOST.away}
                    onValue={(height) => height != null && updateElement(e.id, { height })}
                  />
                </Field>
              </FieldRow>
            </div>
            {removeButton(e.id, t('inspector.deleteText'))}
          </div>
        ))}
        {oneLine && helper(oneLine.construction, (construction) => updateLine(oneLine.id, { construction }))}
        <div className="space-y-1.5">
          <Label>
            {selection.length > 1
              ? t('inspector.constraintsBetween', { count: related.length })
              : t('inspector.constraints', { count: related.length })}
          </Label>
          {related.length ? (
            <ul className="space-y-1">{related.map(row)}</ul>
          ) : (
            <p className="text-xs text-muted-foreground">{t('inspector.noConstraints')}</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
