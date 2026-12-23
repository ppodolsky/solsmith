import { Copy, FilePlus2, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/app/backend/auth';
import { useLibrary } from '@/app/sketches';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { currentLocale } from '@/i18n';
import { cn } from '@/lib/utils';
import { countsIn, duplicateProject, listProjects, openProject, removeProject, startNew } from './library';
import { doing, useProject } from './store';

const when = (t: number) => new Date(t).toLocaleString(currentLocale(), { dateStyle: 'medium', timeStyle: 'short' });

/** Every saved project: rename the open one, open, copy or delete others, start a new one. */
export function LibrarySheet({
  open,
  onOpenChange,
  onUnreadable,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onUnreadable: (name: string) => void;
}) {
  const { t } = useTranslation('project');
  const id = useProject((s) => s.id);
  const name = useProject((s) => s.name);
  const account = useAuth((s) => s.account);
  const revision = useLibrary((s) => s.revision);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- re-read when the library or the account changes
  const items = useMemo(() => (open ? listProjects() : []), [open, revision, account]);
  /** The two things that say most about it: "6 piles · 40 parts". */
  const about = (summary: string | undefined) => {
    const counts = countsIn(summary);
    const said = (['piles', 'pieces', 'readings', 'shapes'] as const).filter((k) => counts[k]);
    return said.slice(0, 2).map((k) => t(`count.${k}`, { count: counts[k] }));
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{t('library.title')}</SheetTitle>
          <SheetDescription>{account ? t('library.synced', { email: account.email }) : t('library.local')}</SheetDescription>
        </SheetHeader>
        <div className="space-y-4 overflow-y-auto px-4 pb-6">
          <label className="grid gap-1.5 text-sm font-medium">
            {t('library.name')}
            <Input value={name} onChange={(e) => doing.typed('rename', e.target.value)} />
          </label>
          <Button variant="outline" className="w-full" onClick={startNew}>
            <FilePlus2 /> {t('new')}
          </Button>
          <ul className={cn('divide-y rounded-lg border', !items.length && 'hidden')}>
            {items.map((m) => {
              const label = m.name || t('untitled');
              const isOpen = m.id === id;
              return (
                <li key={m.id} className={cn('flex items-center gap-1 p-2.5', isOpen && 'bg-accent/60')}>
                  <button
                    className="min-w-0 flex-1 text-left"
                    aria-label={t('library.open', { name: label })}
                    onClick={() => {
                      onOpenChange(false);
                      if (!isOpen && !openProject(m.id)) onUnreadable(label);
                    }}
                  >
                    <div className="truncate text-sm font-medium">
                      {label} {isOpen && <span className="text-xs font-normal text-muted-foreground">{t('library.current')}</span>}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">{[...about(m.summary), when(m.updatedAt)].join(' · ')}</div>
                  </button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={t('library.duplicate', { name: label })}
                    onClick={() => duplicateProject(m.id)}
                  >
                    <Copy />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive"
                    disabled={isOpen}
                    aria-label={t('library.delete', { name: label })}
                    onClick={() => confirm(t('library.confirmDelete', { name: label })) && removeProject(m.id)}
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
