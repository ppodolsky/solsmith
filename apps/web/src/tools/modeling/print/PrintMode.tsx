import { Download, Import, Redo2, Trash2, Undo2, Upload } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import {
  ImportError,
  isSound,
  joinBounds,
  meshBounds,
  moveMesh,
  centreOf,
  readMeshFile,
  sizeOfBounds,
  triangleCount,
  type Body,
  type Mesh,
  type ImportNote,
} from '@buildkit/mesh';
import { Button } from '@/components/ui/button';
import { Workbench } from '@/components/workbench';
import { fmt } from '@/lib/format';
import { uid } from '@/lib/id';
import { cn } from '@/lib/utils';
import type { Shape, Stage, TapEvent } from '@/stage/Stage';
import { StageView } from '@/stage/StageView';
import { Section } from '../ui';
import { BedCard } from './BedCard';
import { BodyCard } from './BodyCard';
import { checkOf } from './checks';
import { ExportDialog } from './ExportDialog';
import { FromDrawing } from './FromDrawing';
import { startPrintStorage, usePrint } from './store';

/** Models for 3D printing: open, check, change and save. */
export default function PrintMode() {
  const { t } = useTranslation('print');
  const { bodies, bed, ready, set } = usePrint();
  const { undo, redo, pastStates, futureStates } = useStore(usePrint.temporal);
  const [selection, setSelection] = useState<readonly string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [fit, setFit] = useState(0);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => void startPrintStorage().then(() => setFit((n) => n + 1)), []);

  const selected = useMemo(() => selection.filter((id) => bodies.some((b) => b.id === id)), [selection, bodies]);
  const toggle = useCallback((id: string) => setSelection((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])), []);

  const shapes = useMemo<Shape[]>(
    () =>
      bodies.map((b) => ({
        id: b.id,
        source: b.mesh,
        geometry: () => b.mesh,
        color: isSound(checkOf(b)) ? '--mat-print' : '--err',
        edges: triangleCount(b.mesh) < 4000,
        selected: selected.includes(b.id),
      })),
    [bodies, selected],
  );
  // the bed stands with its corner at the origin, as slicers have it
  const grid = useMemo(
    () => ({
      min: { x: 0, y: 0 },
      max: { x: bed[0], y: bed[1] },
      level: 0,
      step: Math.max(5, Math.round(Math.max(bed[0], bed[1]) / 25 / 5) * 5),
    }),
    [bed],
  );
  const onTap = useCallback(
    (e: TapEvent, stage: Stage) => {
      const id = stage.hit(e.clientX, e.clientY, e.touch ? 14 : 5)?.id;
      if (!id) setSelection([]);
      else if (e.additive) toggle(id);
      else setSelection([id]);
    },
    [toggle],
  );

  /** Puts new bodies on the bed: files that lie elsewhere are brought to its middle, keeping their arrangement. */
  const add = (made: readonly { name: string; mesh: Body['mesh'] }[], replace = false) => {
    const b = joinBounds(made.map((m) => meshBounds(m.mesh)));
    if (!b) return;
    const size = sizeOfBounds(b);
    const inside =
      b.min[0] >= -1e-3 && b.min[1] >= -1e-3 && b.max[0] <= bed[0] + 1e-3 && b.max[1] <= bed[1] + 1e-3 && Math.abs(b.min[2]) < 1e-3;
    const c = centreOf(b);
    const by = [bed[0] / 2 - c[0], bed[1] / 2 - c[1], -b.min[2]] as const;
    const fresh = made.map((m) => ({ id: uid('m'), name: m.name, mesh: inside || !size[0] ? m.mesh : moveMesh(m.mesh, by) }));
    set(replace ? fresh : [...usePrint.getState().bodies, ...fresh]);
    setSelection(fresh.length === 1 ? [fresh[0]!.id] : []);
    setFit((n) => n + 1);
  };

  /** A new shape stands in the middle of the selected models, ready to be taken from them. */
  const addShape = (name: string, mesh: Mesh) => {
    const picked = usePrint.getState().bodies.filter((b) => selected.includes(b.id));
    const at = joinBounds(picked.map((b) => meshBounds(b.mesh)));
    if (!at) {
      add([{ name, mesh }]);
      return;
    }
    const [to, from] = [centreOf(at), centreOf(meshBounds(mesh)!)];
    const id = uid('m');
    set([...usePrint.getState().bodies, { id, name, mesh: moveMesh(mesh, [to[0] - from[0], to[1] - from[1], 0]) }]);
    setSelection([id]);
  };

  const openFiles = async (files: readonly File[]) => {
    setBusy(true);
    setMessage(null);
    const lines: string[] = [];
    for (const f of files) {
      try {
        const r = await readMeshFile(f.name, new Uint8Array(await f.arrayBuffer()));
        add(r.bodies);
        if (!usePrint.getState().name) usePrint.setState({ name: f.name.replace(/\.[^.]+$/, '') });
        lines.push(t('opened', { file: f.name, count: r.bodies.length }), ...r.notes.map((n: ImportNote) => t(`note.${n}`)));
      } catch (e) {
        lines.push(t('openFailed', { file: f.name, why: t(`importError.${e instanceof ImportError ? e.code : 'damaged'}`) }));
      }
    }
    setMessage(lines.join(' '));
    setBusy(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && (key === 'z' || key === 'y')) {
        e.preventDefault();
        (key === 'y' || e.shiftKey ? redo : undo)();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected.length)
        set(usePrint.getState().bodies.filter((b) => !selected.includes(b.id)));
      else if (e.key === 'Escape') setSelection([]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo, selected, set]);

  return (
    <div className="touch-targets h-full">
      <Workbench
        className="h-[66vh] min-h-[380px]"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void openFiles([...e.dataTransfer.files]);
        }}
        tools={
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => file.current?.click()} disabled={busy || !ready}>
                <Upload /> {t('open')}
              </Button>
              <FromDrawing onAdd={add} onMessage={setMessage}>
                <Button variant="outline">
                  <Import /> <span className="max-sm:sr-only">{t('drawing.button')}</span>
                </Button>
              </FromDrawing>
              <Button variant="outline" onClick={() => setExporting(true)} disabled={!bodies.length}>
                <Download /> {t('export.button')}
              </Button>
              <div className="flex">
                <Button variant="ghost" size="icon" onClick={() => undo()} disabled={!pastStates.length} aria-label={t('undo')}>
                  <Undo2 />
                </Button>
                <Button variant="ghost" size="icon" onClick={() => redo()} disabled={!futureStates.length} aria-label={t('redo')}>
                  <Redo2 />
                </Button>
              </div>
              <input
                ref={file}
                type="file"
                multiple
                hidden
                accept=".stl,.obj,.3mf"
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])];
                  e.target.value = '';
                  if (files.length) void openFiles(files);
                }}
              />
            </div>
            <p className="min-h-4 text-xs text-muted-foreground" aria-live="polite">
              {busy ? t('reading') : (message ?? t(bodies.length ? 'hint' : 'hintEmpty'))}
            </p>
          </>
        }
        stage={<StageView label={t('stage')} shapes={shapes} grid={grid} onTap={onTap} fitKey={fit} />}
        panel={
          <>
            {bodies.length > 0 && (
              <Section
                title={t('bodies', { count: bodies.length })}
                action={
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelection(selected.length === bodies.length ? [] : bodies.map((b) => b.id))}
                  >
                    {t(selected.length === bodies.length ? 'selectNone' : 'selectAll')}
                  </Button>
                }
              >
                <ul className="max-h-64 divide-y overflow-y-auto">
                  {bodies.map((b) => {
                    const c = checkOf(b);
                    return (
                      <li key={b.id} className={cn('flex items-center gap-2 px-1 py-1.5', selected.includes(b.id) && 'bg-accent/60')}>
                        <input
                          type="checkbox"
                          className="size-4 accent-primary"
                          checked={selected.includes(b.id)}
                          onChange={() => toggle(b.id)}
                          aria-label={t('select', { name: b.name })}
                        />
                        <button className="min-w-0 flex-1 text-left" onClick={() => setSelection([b.id])}>
                          <span className="block truncate text-sm">{b.name}</span>
                          <span className="block font-mono text-xs text-muted-foreground">
                            {c.bounds &&
                              sizeOfBounds(c.bounds)
                                .map((v) => fmt(v, 1))
                                .join(' × ')}
                          </span>
                        </button>
                        <span className={cn('text-xs font-medium', isSound(c) ? 'text-ok' : 'text-err')}>
                          {t(isSound(c) ? 'sound' : 'broken')}
                        </span>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t('delete', { name: b.name })}
                          onClick={() => set(bodies.filter((x) => x.id !== b.id))}
                        >
                          <Trash2 />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </Section>
            )}
            {selected.length > 0 && <BodyCard key={selected.join()} ids={selected} onSelect={setSelection} onMessage={setMessage} />}
            <BedCard onAdd={addShape} />
          </>
        }
      />
      {exporting && <ExportDialog ids={selected} onClose={() => setExporting(false)} />}
    </div>
  );
}
