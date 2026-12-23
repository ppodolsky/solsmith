import { Download, FilePlus2, FolderOpen, MoreVertical, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FORMATS, type FormatId } from '@buildkit/interop/formats';
import { useLibrary } from '@/app/sketches';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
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
import { download, fileBase } from '@/lib/file';
import { warningText } from '@/i18n/interop';
import { LibrarySheet } from './LibrarySheet';
import { PointListDialog } from './PointListDialog';
import type { ImportedDesign, PointList } from './model/interop';
import { openAsNew, startAutosave, startNew } from './model/library';
import { parseProject } from './model/parse';
import { newProject } from './model/project';
import { newIdentity, useProject } from './model/store';

const FILE_KIND = 'buildkit.pile-field';
const baseName = (file: string) => file.replace(/\.[^.]+$/, '');

// the converters are only needed once a file is opened or exported
const interop = () => import('./model/interop');

/** Project actions: sketches, new, export to native / CAD formats, open files. Saved automatically. */
export function ProjectMenu() {
  const { t } = useTranslation(['project', 'common']);
  const [confirm, setConfirm] = useState(false);
  const [library, setLibrary] = useState(false);
  const [notice, setNotice] = useState<{ title: string; lines: string[] } | null>(null);
  const [points, setPoints] = useState<{ file: string; list: PointList } | null>(null);
  const conflict = useLibrary((s) => s.conflict);
  const name = useProject((s) => s.sketch.name);
  useEffect(() => startAutosave(), []);
  const file = useRef<HTMLInputElement>(null);

  const exportNative = () => {
    const { design, fieldwork, view, sketch } = useProject.getState();
    const json = JSON.stringify({ kind: FILE_KIND, version: 5, name: sketch.name, design, fieldwork, view }, null, 2);
    download(new Blob([json], { type: 'application/json' }), `${fileBase(sketch.name, 'pile-field')}.json`);
  };

  const exportCad = async (format: FormatId) => {
    const { design, sketch } = useProject.getState();
    const out = (await interop()).exportDesign(design.doc, sketch.name, format);
    download(out.blob, out.filename);
    if (out.warnings.length) setNotice({ title: t('menu.saved', { file: out.filename }), lines: out.warnings.map(warningText) });
  };

  const openImported = (file: string, r: ImportedDesign) => {
    const base = newProject();
    // an imported plan comes without background drawings
    openAsNew(newIdentity(baseName(file)), { ...base, design: { ...base.design, backgrounds: [], doc: r.doc } });
    if (r.warnings.length) setNotice({ title: t('menu.opened', { file }), lines: r.warnings.map(warningText) });
  };

  const openFile = async (f: File) => {
    try {
      if (/\.json$/i.test(f.name)) {
        const d = JSON.parse(await f.text());
        if (d?.kind !== FILE_KIND) throw new Error(t('menu.notPileField'));
        const data = parseProject(d);
        if (!data) throw new Error(t('menu.unreadable'));
        openAsNew(newIdentity(typeof d.name === 'string' ? d.name : baseName(f.name)), data);
      } else {
        const r = await (await interop()).importDesign(f, { head: useProject.getState().design.defaults.head });
        if (!r) throw new Error(t('menu.unsupported'));
        if ('guess' in r) setPoints({ file: f.name, list: r });
        else openImported(f.name, r);
      }
    } catch (e) {
      const lines = [e instanceof SyntaxError ? t('menu.unreadable') : warningText((e as Error).message)];
      setNotice({ title: t('menu.openFailed', { file: f.name }), lines });
    }
  };

  const unreadable = (sketch: string) => setNotice({ title: t('menu.openFailed', { file: sketch }), lines: [t('menu.unreadable')] });
  const importable = FORMATS.filter((x) => x.canImport).flatMap((x) => x.extensions.map((e) => `.${e}`));

  return (
    <>
      <button
        className="hidden max-w-40 truncate rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground md:block"
        onClick={() => setLibrary(true)}
        title={t('menu.sketchesTitle')}
      >
        {name || t('sketch.untitledShort')}
      </button>
      <LibrarySheet open={library} onOpenChange={setLibrary} onUnreadable={unreadable} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={t('menu.label')}>
            <MoreVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t('menu.savedOnDevice')}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setLibrary(true)}>
            <FolderOpen /> {t('menu.sketches')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setConfirm(true)}>
            <FilePlus2 /> {t('sketch.newSketch')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Download /> {t('menu.exportAs')}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-64">
              <DropdownMenuItem onSelect={exportNative}>
                {t('menu.nativeFormat')}
                <span className="ml-auto text-xs text-muted-foreground">{t('menu.everything')}</span>
              </DropdownMenuItem>
              {FORMATS.filter((x) => x.canExport).map((x) => (
                <DropdownMenuItem key={x.id} onSelect={() => void exportCad(x.id)}>
                  {x.name} (.{x.extensions[0]})
                  <span className="ml-auto text-xs text-muted-foreground">
                    {x.keepsConstraints ? t('menu.parametric') : t('menu.geometry')}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuItem onSelect={() => file.current?.click()}>
            <Upload /> {t('menu.openFile')}{' '}
            <span className="ml-auto text-xs text-muted-foreground">json, {importable.map((e) => e.slice(1)).join(', ')}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={file}
        type="file"
        accept={['.json', 'application/json', ...importable].join(',')}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void openFile(f);
        }}
      />
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('newSketchDialog.title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('newSketchDialog.description')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common:cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={startNew}>{t('sketch.newSketch')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <PointListDialog
        points={points}
        onClose={() => setPoints(null)}
        onOpen={(file, r) => {
          setPoints(null);
          openImported(file, r);
        }}
      />
      <AlertDialog open={!!conflict} onOpenChange={(v) => !v && useLibrary.setState({ conflict: null })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('menu.conflictTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('menu.conflict', { name: conflict ?? '' })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction>{t('common:ok')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!notice} onOpenChange={(v) => !v && setNotice(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{notice?.title}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <ul className="list-disc space-y-1 pl-5 text-left">
                {notice?.lines.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setNotice(null)}>{t('common:ok')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
