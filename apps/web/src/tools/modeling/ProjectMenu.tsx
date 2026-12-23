import './strings';
import { Copy, Download, FilePlus2, FolderOpen, MoreVertical, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileError, fromFile, toFile } from '@buildkit/framing';
import type { MeshFormat } from '@buildkit/mesh';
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
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { currentLocale } from '@/i18n';
import { download, fileBase } from '@/lib/file';
import { cn } from '@/lib/utils';
import { duplicateProject, listProjects, openAsNew, openProject, removeProject, startAutosave, startNew } from './model/library';
import { doing, useFraming } from './model/store';

/** Projects of the frame tool: new, saved ones, files, and the model as a 3D file. */
export function ProjectMenu() {
  const { t } = useTranslation(['framing', 'project', 'common']);
  const [library, setLibrary] = useState(false);
  const [notice, setNotice] = useState<{ title: string; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const name = useFraming((s) => s.name);
  const empty = useFraming((s) => !s.model.items.length);
  useEffect(() => startAutosave(), []);

  const saveFile = () => {
    const s = useFraming.getState();
    download(new Blob([toFile(s.name, s.model)], { type: 'application/json' }), `${fileBase(s.name, 'frame')}.json`);
  };

  const save3d = async (format: MeshFormat) => {
    // the converter comes only when it is used
    const { exportDrawing } = await import('./model/export3d');
    const s = useFraming.getState();
    download(await exportDrawing(s.model, format, s.name), `${fileBase(s.name, 'frame')}.${format}`);
  };

  const openFile = async (f: File) => {
    try {
      const p = fromFile(await f.text());
      openAsNew(p.name || f.name.replace(/\.[^.]+$/, ''), p.model);
    } catch (e) {
      setNotice({
        title: t('project:menu.openFailed', { file: f.name }),
        text: t(`file.${e instanceof FileError ? e.problem : 'damaged'}`),
      });
    }
  };

  return (
    <>
      <button
        className="hidden max-w-40 truncate rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground md:block"
        onClick={() => setLibrary(true)}
        title={t('file.projects')}
      >
        {name || t('project:sketch.untitledShort')}
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={t('project:menu.label')}>
            <MoreVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t('project:menu.savedOnDevice')}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setLibrary(true)}>
            <FolderOpen /> {t('file.projects')}…
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={startNew}>
            <FilePlus2 /> {t('file.new')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={saveFile}>
            <Download /> {t('file.asFile')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => file.current?.click()}>
            <Upload /> {t('project:menu.openFile')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t('file.as3d')}</DropdownMenuLabel>
          {(['3mf', 'stl', 'obj'] as const).map((f) => (
            <DropdownMenuItem key={f} disabled={empty} onSelect={() => void save3d(f)}>
              <Download /> {f.toUpperCase()}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void openFile(f);
        }}
      />
      <Projects
        open={library}
        onOpenChange={setLibrary}
        onUnreadable={(project) => setNotice({ title: t('project:menu.openFailed', { file: project }), text: t('file.damaged') })}
      />
      <AlertDialog open={!!notice} onOpenChange={(v) => !v && setNotice(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{notice?.title}</AlertDialogTitle>
            <AlertDialogDescription>{notice?.text}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction>{t('common:ok')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Projects({
  open,
  onOpenChange,
  onUnreadable,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onUnreadable: (name: string) => void;
}) {
  const { t } = useTranslation(['framing', 'project']);
  const { id, name } = useFraming();
  const [, refresh] = useState(0);
  const items = open ? listProjects() : [];
  const change = (work: () => void) => {
    work();
    refresh((n) => n + 1);
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{t('file.projects')}</SheetTitle>
          <SheetDescription>{t('file.onDevice')}</SheetDescription>
        </SheetHeader>
        <div className="space-y-4 overflow-y-auto px-4 pb-6">
          <label className="grid gap-1.5 text-sm font-medium">
            {t('file.name')}
            <Input value={name} onChange={(e) => doing.typed('rename', e.target.value)} />
          </label>
          <Button variant="outline" className="w-full" onClick={() => change(startNew)}>
            <FilePlus2 /> {t('file.new')}
          </Button>
          <ul className={cn('divide-y rounded-lg border', !items.length && 'hidden')}>
            {items.map((m) => {
              const label = m.name || t('project:sketch.untitledShort');
              const count = Number(m.summary) || 0;
              return (
                <li key={m.id} className={cn('flex items-center gap-1 p-2.5', m.id === id && 'bg-accent/60')}>
                  <button
                    className="min-w-0 flex-1 text-left"
                    aria-label={t('project:library.open', { name: label })}
                    onClick={() => {
                      onOpenChange(false);
                      if (m.id !== id && !openProject(m.id)) onUnreadable(label);
                    }}
                  >
                    <div className="truncate text-sm font-medium">{label}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {t('file.pieces', { count })} ·{' '}
                      {new Date(m.updatedAt).toLocaleString(currentLocale(), { dateStyle: 'medium', timeStyle: 'short' })}
                    </div>
                  </button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={t('project:library.duplicate', { name: label })}
                    onClick={() => change(() => duplicateProject(m.id))}
                  >
                    <Copy />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={m.id === id}
                    aria-label={t('project:library.delete', { name: label })}
                    onClick={() => confirm(t('project:library.confirmDelete', { name: label })) && change(() => removeProject(m.id))}
                  >
                    <Trash2 />
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      </SheetContent>
    </Sheet>
  );
}
