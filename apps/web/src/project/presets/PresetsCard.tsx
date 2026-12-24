import {
  ArrowDownToLine,
  BookmarkPlus,
  Car,
  Container,
  Download,
  Eraser,
  Fence,
  FileCode2,
  Hammer,
  Heater,
  House,
  MoreVertical,
  Package,
  Pencil,
  Plus,
  Replace,
  TextCursorInput,
  Trash2,
  Triangle,
  Upload,
  Warehouse,
  type LucideIcon,
} from 'lucide-react';
import { lazy, Suspense, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { FileError } from '@buildkit/framing';
import { useAuth } from '@/app/backend/auth';
import { useLibrary } from '@/app/sketches';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useProject } from '../store';
import type { View } from './built-in';
import { builtIns, exportPreset, importPreset, loadPreset, ownPresets, removePreset, type OwnEntry } from './collection';
import { useCounted } from './trial';
import { clearDrawing, kitHere, putObjectsIn, usePresetDialog } from './open';
import type { OwnForms } from './PresetDialogs';

// forms bring the materials and their texts along
const PresetDialogs = lazy(() => import('./PresetDialogs'));

const ICONS: Readonly<Record<string, LucideIcon>> = {
  roof: Triangle,
  house: House,
  container: Container,
  piles: ArrowDownToLine,
  loop: Heater,
  terrace: Fence,
  shelter: Warehouse,
  workbench: Hammer,
  car: Car,
};
const NO_FORMS: OwnForms = {};

interface Props {
  readonly view: View;
  /** How many things are selected in this view. */
  readonly selected: number;
  /** What the selected things are called, to begin the name of a preset with. */
  readonly selectedName?: string;
  readonly forms?: OwnForms;
  /** What is to be said about an entry here: "over House". */
  readonly about?: (id: string) => string | undefined;
  readonly children?: ReactNode;
}

/** Everything ready-made there is to put in: of the app and the user's own, kept or generated. */
export function PresetsCard({ view, selected, selectedName = '', forms = NO_FORMS, about, children }: Props) {
  const { t, i18n } = useTranslation('project');
  const { open, show } = usePresetDialog();
  const account = useAuth((s) => s.account);
  const revision = useLibrary((s) => s.revision);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- re-read when the library or the account changes
  const own = useMemo(() => ownPresets(view), [view, revision, account]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- their names are in the language of the app
  const ready = useMemo(() => builtIns(view), [view, i18n.language]);
  const [problem, setProblem] = useState<string | null>(null);

  const use = (id: string, instead = false) => {
    setProblem(null);
    const preset = loadPreset(id);
    if (!preset) {
      setProblem(t('presets.unreadable'));
      return;
    }
    if (preset.makes.kind === 'objects') putObjectsIn(preset.makes.objects, instead);
    else show({ do: 'make', id });
  };
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 text-card-foreground shadow-sm" aria-label={t('presets.title')}>
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{t('presets.title')}</h2>
        <NewMenu view={view} selected={selected} selectedName={selectedName} onProblem={setProblem} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {ready.map(({ id, name }) => {
          const Icon = ICONS[id] ?? Package;
          const said = about?.(id);
          return (
            // as high with a line about the selected thing as without, so that nothing below moves
            <Button key={id} variant="outline" className="h-auto min-h-24 min-w-0 flex-col py-3 whitespace-normal" onClick={() => use(id)}>
              <Icon /> {name}
              {said && <span className="max-w-full truncate text-xs font-normal text-muted-foreground">{said}</span>}
            </Button>
          );
        })}
      </div>
      {own.length > 0 && (
        <div>
          <h3 className="mb-1 text-xs font-medium text-muted-foreground">{t('presets.mine')}</h3>
          <ul className="divide-y" aria-label={t('presets.mine')}>
            {own.map((e) => (
              <OwnRow key={e.id} entry={e} view={view} onUse={(instead) => use(e.id, instead)} />
            ))}
          </ul>
        </div>
      )}
      {problem && (
        <p role="alert" className="text-sm text-err">
          {problem}
        </p>
      )}
      {children}
      {open && (
        <Suspense>
          <PresetDialogs open={open} view={view} forms={forms} onClose={() => show(null)} />
        </Suspense>
      )}
    </section>
  );
}

function OwnRow({ entry: { id, name, kind, counts }, view, onUse }: { entry: OwnEntry; view: View; onUse: (instead?: boolean) => void }) {
  const { t } = useTranslation('project');
  const counted = useCounted();
  const { show } = usePresetDialog();
  const isScript = kind === 'script';
  const Icon = isScript ? FileCode2 : Package;
  const edit = () => {
    const preset = loadPreset(id);
    if (preset) show({ do: 'write', preset });
  };
  const save = () => {
    const preset = loadPreset(id);
    if (preset) exportPreset(preset);
  };
  return (
    <li className="flex items-center gap-1">
      <button
        type="button"
        className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-2 text-left hover:bg-muted"
        aria-label={t('presets.addNamed', { name })}
        onClick={() => onUse()}
      >
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{name}</span>
          {counts && <span className="block truncate text-xs text-muted-foreground">{counted(counts)}</span>}
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-8 shrink-0 text-muted-foreground" aria-label={t('presets.more', { name })}>
            <MoreVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {view === '2d' && !isScript && (
            <DropdownMenuItem onSelect={() => onUse(true)}>
              <Replace /> {t('presets.instead')}
            </DropdownMenuItem>
          )}
          {isScript && (
            <DropdownMenuItem onSelect={edit}>
              <Pencil /> {t('presets.edit')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => show({ do: 'rename', id, name })}>
            <TextCursorInput /> {t('presets.rename')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={save}>
            <Download /> {t('menu.saveFile')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => confirm(t('presets.confirmDelete', { name })) && removePreset(id)}>
            <Trash2 /> {t('presets.delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

/** Where presets come from: what is on the screen, a script, a file. */
function NewMenu(p: { view: View; selected: number; selectedName: string; onProblem: (said: string | null) => void }) {
  const { t } = useTranslation('project');
  const { show } = usePresetDialog();
  const file = useRef<HTMLInputElement>(null);
  const isEmpty = useProject(({ design: d, model: m }) =>
    p.view === '2d' ? !d.doc.points.length && !d.backgrounds.length : !m.items.length,
  );
  const keep = () => {
    const kit = kitHere(p.view, p.selected > 0);
    if (kit) show({ do: 'keep', kit, name: p.selected ? p.selectedName : useProject.getState().name });
  };
  const read = async (f: File) => {
    p.onProblem(null);
    try {
      importPreset(await f.text());
    } catch (e) {
      if (!(e instanceof FileError)) throw e;
      p.onProblem(t(`presets.file.${e.problem}`, { file: f.name }));
    }
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" className="size-8" aria-label={t('presets.new')}>
            <Plus />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem disabled={isEmpty} onSelect={keep}>
            <BookmarkPlus /> {t(p.selected ? 'presets.keepSelected' : p.view === '2d' ? 'presets.keepDrawing' : 'presets.keepAll')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => show({ do: 'write' })}>
            <FileCode2 /> {t('presets.write')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => file.current?.click()}>
            <Upload /> {t('presets.open')}
          </DropdownMenuItem>
          {p.view === '2d' && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={isEmpty} onSelect={clearDrawing}>
                <Eraser /> {t('presets.clear')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={file}
        type="file"
        accept=".json"
        hidden
        aria-label={t('presets.open')}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void read(f);
        }}
      />
    </>
  );
}
