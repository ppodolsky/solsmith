import { BookmarkPlus, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  containerShapes,
  GRID_COUNT_RANGE,
  GRID_MAX_PILES,
  GRID_SPACING_RANGE,
  HEAD_RANGE,
  INSET_RANGE,
  isValidGrid,
  type PileGridSpec,
} from '@buildkit/pile-field';
import { bounds } from '@buildkit/geometry';
import { useAuth } from '@/app/backend/auth';
import { useLibrary } from '@/app/sketches';
import { Field, FieldRow } from '@/components/field';
import { NumberInput } from '@/components/number-input';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useCadEditor } from '@/cad';
import { useProject } from '../model/store';
import {
  builtInTemplates,
  deleteTemplate,
  instantiate,
  saveAsTemplate,
  userTemplates,
  type PresetOptions,
  type TemplateEntry,
} from '../model/templates';

const GRID: Omit<PileGridSpec, 'head'> = { columns: 3, rows: 2, dx: 3000, dy: 2500 };
/** Presets with something to choose before they are made. */
const hasOptions = (e: TemplateEntry) => e.kind === 'builtin' || e.kind === 'grid';

/** A tiny picture of a preset. */
function Preview({ entry }: { entry: TemplateEntry }) {
  if (entry.kind === 'grid')
    return (
      <svg width={64} height={18} viewBox="0 0 64 18" aria-hidden className="shrink-0">
        {[3, 13].flatMap((y) =>
          [10, 30, 50].map((x) => <rect key={`${x} ${y}`} x={x} y={y - 2} width={5} height={5} fill="var(--primary)" />),
        )}
      </svg>
    );
  if (entry.kind !== 'builtin') return <span className="block h-6 w-16 rounded-sm border border-dashed" />;
  const outlines = containerShapes(entry.containers).filter((s) => s.kind === 'rect' && s.style === 'outline');
  const b = bounds(
    outlines.flatMap((s) =>
      s.kind === 'rect'
        ? [
            { x: s.x, y: s.y },
            { x: s.x + s.w, y: s.y + s.h },
          ]
        : [],
    ),
  );
  // at most 64 px long and 14 px high, so every template reads as the same kind of strip
  const k = Math.min(64 / Math.max(b.maxX - b.minX, 1), 14 / Math.max(b.maxY - b.minY, 1));
  const H = Math.max(6, (b.maxY - b.minY) * k);
  return (
    <svg width={64} height={H} viewBox={`0 0 64 ${H}`} aria-hidden className="shrink-0">
      {outlines.map((s, i) =>
        s.kind === 'rect' ? (
          <rect
            key={i}
            x={(s.x - b.minX) * k + 0.5}
            y={0.5}
            width={s.w * k - 1}
            height={H - 1}
            fill="var(--draw-container)"
            stroke="var(--draw-container-stroke)"
          />
        ) : null,
      )}
    </svg>
  );
}

/** Ready-made starts: a blank sheet, containers, a pile grid and the user's own; use one or add it alongside. */
export function PresetsCard() {
  const { t } = useTranslation(['design', 'common']);
  const defaults = useProject((s) => s.design.defaults);
  const account = useAuth((s) => s.account);
  const revision = useLibrary((s) => s.revision);

  const mine = useMemo(userTemplates, [revision, account]);
  const [pending, setPending] = useState<{ entry: TemplateEntry; mode: 'use' | 'add' } | null>(null);
  const initial = (): PresetOptions => ({ piles: true, inset: defaults.inset, grid: { ...GRID, head: defaults.head } });
  const [options, setOptions] = useState(initial);
  const setGrid = (patch: Partial<PileGridSpec>) => setOptions((o) => ({ ...o, grid: { ...o.grid, ...patch } }));
  const [saveName, setSaveName] = useState('');
  const [note, setNote] = useState<string | null>(null);

  const run = (entry: TemplateEntry, mode: 'use' | 'add') => {
    const content = instantiate(entry, options);
    if (!content) return;
    const store = useProject.getState();
    // the sizes just chosen are the ones to go on with
    const used =
      entry.kind === 'grid'
        ? { ...defaults, head: options.grid.head }
        : entry.kind === 'builtin' && options.piles
          ? { ...defaults, head: options.grid.head, inset: options.inset }
          : defaults;
    if (mode === 'use') store.useTemplate(content, used);
    else {
      store.addTemplate(content);
      store.setDefaults(used);
    }
    useCadEditor.getState().restart();
    setPending(null);
  };
  const row = (entry: TemplateEntry) => (
    <li key={entry.id} className="flex items-center gap-2 py-1.5">
      <Preview entry={entry} />
      <span className="min-w-0 flex-1 truncate text-sm font-medium">{entry.name}</span>
      <Button
        size="sm"
        variant="outline"
        className="h-7 px-2 text-xs"
        aria-label={t('presets.useName', { name: entry.name })}
        onClick={() => (setOptions(initial()), setPending({ entry, mode: 'use' }))}
      >
        {t('presets.use')}
      </Button>
      {entry.kind !== 'blank' && (
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-xs"
          aria-label={t('presets.addName', { name: entry.name })}
          onClick={() => (hasOptions(entry) ? (setOptions(initial()), setPending({ entry, mode: 'add' })) : run(entry, 'add'))}
        >
          <Plus className="size-3.5" /> {t('presets.add')}
        </Button>
      )}
      {entry.kind === 'user' && (
        <Button
          size="icon"
          variant="ghost"
          className="size-7 text-muted-foreground hover:text-destructive"
          aria-label={t('presets.delete', { name: entry.name })}
          onClick={() => confirm(t('presets.deleteConfirm', { name: entry.name })) && deleteTemplate(entry.id)}
        >
          <Trash2 />
        </Button>
      )}
    </li>
  );

  const group = (title: string, entries: TemplateEntry[]) => (
    <div>
      <div className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</div>
      <ul className="divide-y">{entries.map(row)}</ul>
    </div>
  );
  const headField = (
    <Field label={t('presets.head')} htmlFor="tpl-head">
      <NumberInput
        id="tpl-head"
        value={options.grid.head}
        min={HEAD_RANGE[0]}
        max={HEAD_RANGE[1]}
        onValue={(head) => head != null && setGrid({ head })}
      />
    </Field>
  );
  const tooMany = pending?.entry.kind === 'grid' && !isValidGrid(options.grid);

  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4">
        <CardTitle>{t('presets.title')}</CardTitle>
        <CardDescription>{t('presets.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 px-4">
        <ul>{row({ kind: 'blank', id: 'blank', name: t('presets.blank') })}</ul>
        {group(t('presets.containers'), builtInTemplates())}
        {group(t('presets.pileFields'), [{ kind: 'grid', id: 'grid', name: t('presets.grid') }])}
        <div>
          <div className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t('presets.mine')}</div>
          {mine.length ? (
            <ul className="divide-y">{mine.map(row)}</ul>
          ) : (
            <p className="text-xs text-muted-foreground">{t('presets.empty')}</p>
          )}
        </div>
        <form
          className="flex gap-2 border-t pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!saveName.trim()) return;
            saveAsTemplate(saveName.trim());
            setNote(t('presets.saved', { name: saveName.trim() }));
            setSaveName('');
          }}
        >
          <Input
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            placeholder={t('presets.saveName')}
            aria-label={t('presets.saveName')}
            className="h-8"
          />
          <Button size="sm" type="submit" variant="outline" disabled={!saveName.trim()} title={t('presets.saveAs')}>
            <BookmarkPlus /> {t('presets.save')}
          </Button>
        </form>
        {note && <p className="text-xs text-ok">{note}</p>}
      </CardContent>

      <Dialog open={!!pending} onOpenChange={(v) => !v && setPending(null)}>
        <DialogContent className="sm:max-w-sm">
          {pending && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {t(pending.mode === 'use' ? 'presets.useTitle' : 'presets.addTitle', { name: pending.entry.name })}
                </DialogTitle>
                <DialogDescription>{pending.mode === 'use' ? t('presets.useWarning') : t('presets.addHint')}</DialogDescription>
              </DialogHeader>
              {pending.entry.kind === 'builtin' && (
                <>
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={options.piles} onCheckedChange={(piles) => setOptions({ ...options, piles })} />{' '}
                    {t('presets.withPiles')}
                  </label>
                  {options.piles && (
                    <>
                      <FieldRow cols={2}>
                        {headField}
                        <Field label={t('presets.inset')} htmlFor="tpl-inset">
                          <NumberInput
                            id="tpl-inset"
                            value={options.inset}
                            min={INSET_RANGE[0]}
                            max={INSET_RANGE[1]}
                            onValue={(inset) => inset != null && setOptions({ ...options, inset })}
                          />
                        </Field>
                      </FieldRow>
                      <p className="text-xs text-muted-foreground">{t('presets.insetHelp')}</p>
                    </>
                  )}
                </>
              )}
              {pending.entry.kind === 'grid' && (
                <>
                  <FieldRow cols={2}>
                    {(['columns', 'rows'] as const).map((key) => (
                      <Field key={key} label={t(`presets.${key}`)} htmlFor={`tpl-${key}`}>
                        <NumberInput
                          id={`tpl-${key}`}
                          value={options.grid[key]}
                          min={GRID_COUNT_RANGE[0]}
                          max={GRID_COUNT_RANGE[1]}
                          onValue={(v) => v != null && setGrid({ [key]: Math.round(v) })}
                        />
                      </Field>
                    ))}
                    {(['dx', 'dy'] as const).map((key) => (
                      <Field key={key} label={t(`presets.${key}`)} htmlFor={`tpl-${key}`}>
                        <NumberInput
                          id={`tpl-${key}`}
                          value={options.grid[key]}
                          min={GRID_SPACING_RANGE[0]}
                          max={GRID_SPACING_RANGE[1]}
                          onValue={(v) => v != null && setGrid({ [key]: v })}
                        />
                      </Field>
                    ))}
                    {headField}
                  </FieldRow>
                  <p className={tooMany ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
                    {t('presets.gridLimit', { limit: String(GRID_MAX_PILES), n: String(options.grid.columns * options.grid.rows) })}
                  </p>
                </>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={() => setPending(null)}>
                  {t('common:cancel')}
                </Button>
                <Button disabled={tooMany} onClick={() => run(pending.entry, pending.mode)}>
                  {pending.mode === 'use' ? t('presets.use') : t('presets.add')}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
