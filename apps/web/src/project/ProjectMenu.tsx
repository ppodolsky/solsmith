import { Box, Download, MapPin, FilePlus2, FolderOpen, MoreVertical, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileError } from '@buildkit/framing';
import { FORMATS, type FormatId } from '@buildkit/interop/formats';
import type { MeshFormat } from '@buildkit/mesh';
import { useSettings } from '@/app/settings';
import { useLibrary } from '@/app/sketches';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { warningText } from '@/i18n/interop';
import { download, fileBase } from '@/lib/file';
import type { ImportedDesign, PointList } from '@/tools/drawing/model/interop';
import { blankProject } from '@/tools/drawing/model/project';
import { startModel } from '@/tools/modeling/model/presets';
import { joined, readFile, writeProject } from './language';
import { openAsNew, startAutosave, startNew } from './library';
import { LibrarySheet } from './LibrarySheet';
import { PointListDialog } from './PointListDialog';
import { useProject } from './store';

const FORMATS_2D = FORMATS.filter((x) => x.canExport);
const FORMATS_3D: readonly MeshFormat[] = ['3mf', 'stl', 'obj'];
const OPENED = ['json', ...FORMATS.filter((x) => x.canImport).flatMap((x) => x.extensions)];

const baseName = (file: string) => file.replace(/\.[^.]+$/, '');

// the converters are only needed once a file is opened or exported
const interop = () => import('@/tools/drawing/model/interop');

/** Projects: new, saved ones, files of this and other programs. Everything is saved automatically. */
export function ProjectMenu() {
  const { t } = useTranslation(['project', 'common']);
  const [library, setLibrary] = useState(false);
  const [notice, setNotice] = useState<{ title: string; lines: string[] } | null>(null);
  const [points, setPoints] = useState<{ file: string; list: PointList } | null>(null);
  const conflict = useLibrary((s) => s.conflict);
  const name = useProject((s) => s.name);
  const isEmpty3d = useProject((s) => !s.model.items.length);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => startAutosave(), []);

  const saveFile = () => {
    const p = useProject.getState();
    download(new Blob([writeProject(p)], { type: 'application/json' }), `${fileBase(p.name, 'project')}.json`);
  };
  const saveDrawing = async (format: FormatId) => {
    const p = useProject.getState();
    const out = (await interop()).exportDesign(p.design.doc, p.name, format);
    download(out.blob, out.filename);
    if (out.warnings.length) setNotice({ title: t('menu.saved', { file: out.filename }), lines: out.warnings.map(warningText) });
  };
  const save3d = async (format: MeshFormat) => {
    const { exportDrawing } = await import('@/tools/modeling/model/export3d');
    const p = useProject.getState();
    download(await exportDrawing(p.model, format, p.name), `${fileBase(p.name, 'model')}.${format}`);
  };

  const openDrawing = (from: string, { doc, warnings }: ImportedDesign) => {
    const sheet = blankProject();
    openAsNew(joined({ name: baseName(from), model: startModel() }, { ...sheet, design: { ...sheet.design, doc } }));
    if (warnings.length) setNotice({ title: t('menu.opened', { file: from }), lines: warnings.map(warningText) });
  };
  const openFile = async (f: File) => {
    try {
      if (/\.json$/i.test(f.name)) {
        const project = readFile(await f.text(), startModel());
        openAsNew({ ...project, name: project.name || baseName(f.name) });
      } else {
        const r = await (await interop()).importDesign(f, { head: useProject.getState().design.defaults.head });
        if (!r) throw new Error(t('menu.unsupported'));
        if ('guess' in r) setPoints({ file: f.name, list: r });
        else openDrawing(f.name, r);
      }
    } catch (e) {
      const line = e instanceof FileError ? t(`file.${e.problem}`) : warningText((e as Error).message);
      setNotice({ title: t('menu.openFailed', { file: f.name }), lines: [line] });
    }
  };

  return (
    <>
      <button
        className="hidden max-w-40 truncate rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground md:block"
        onClick={() => setLibrary(true)}
        title={t('library.title')}
      >
        {name || t('untitled')}
      </button>
      <LibrarySheet
        open={library}
        onOpenChange={setLibrary}
        onUnreadable={(project) => setNotice({ title: t('menu.openFailed', { file: project }), lines: [t('file.damaged')] })}
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={t('menu.label')}>
            <MoreVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t('menu.savedOnDevice')}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setLibrary(true)}>
            <FolderOpen /> {t('library.title')}…
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={startNew}>
            <FilePlus2 /> {t('new')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => useSettings.getState().show('project')}>
            <MapPin /> {t('menu.environment')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => file.current?.click()}>
            <Upload /> {t('menu.openFile')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={saveFile}>
            <Download /> {t('menu.saveFile')}
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Download /> {t('menu.saveDrawing')}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-60">
              {FORMATS_2D.map((x) => (
                <DropdownMenuItem key={x.id} onSelect={() => void saveDrawing(x.id)}>
                  {x.name} (.{x.extensions[0]})
                  <span className="ml-auto text-xs text-muted-foreground">
                    {x.keepsConstraints ? t('menu.parametric') : t('menu.geometry')}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger disabled={isEmpty3d} className="data-disabled:opacity-50">
              <Box /> {t('menu.save3d')}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-60">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t('menu.lifeSize')}</DropdownMenuLabel>
              {FORMATS_3D.map((f) => (
                <DropdownMenuItem key={f} onSelect={() => void save3d(f)}>
                  {f.toUpperCase()}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={file}
        type="file"
        accept={OPENED.map((x) => `.${x}`).join(',')}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void openFile(f);
        }}
      />
      <PointListDialog
        points={points}
        onClose={() => setPoints(null)}
        onOpen={(from, r) => {
          setPoints(null);
          openDrawing(from, r);
        }}
      />
      <Notice title={t('menu.conflictTitle')} open={!!conflict} onClose={() => useLibrary.setState({ conflict: null })}>
        <p>{t('menu.conflict', { name: conflict ?? '' })}</p>
      </Notice>
      <Notice title={notice?.title} open={!!notice} onClose={() => setNotice(null)}>
        <ul className="list-disc space-y-1 pl-5 text-left">
          {notice?.lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      </Notice>
    </>
  );
}

function Notice(p: { title: string | undefined; open: boolean; onClose: () => void; children: React.ReactNode }) {
  const { t } = useTranslation('common');
  return (
    <AlertDialog open={p.open} onOpenChange={(v) => !v && p.onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{p.title}</AlertDialogTitle>
          <AlertDialogDescription asChild>{p.children}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction>{t('ok')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
