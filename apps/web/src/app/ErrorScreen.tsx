import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouteError } from 'react-router';
import { Button } from '@/components/ui/button';
import { download } from '@/lib/file';

/** Everything this app keeps in the browser, as one file — for when the app itself can't export. */
function downloadBackup(): void {
  const saved = Object.fromEntries(
    Object.entries(localStorage).filter(([k]) => (k.startsWith('buildkit/') || k.startsWith('pile-setout/')) && !k.includes('auth')),
  );
  download(new Blob([JSON.stringify(saved, null, 2)], { type: 'application/json' }), 'buildkit-backup.json');
}

/** Shown instead of a screen that crashed: what happened, a way on, and the user's data. */
export function ErrorScreen() {
  const { t } = useTranslation();
  const error = useRouteError();
  useEffect(() => console.error(error), [error]);
  return (
    <div role="alert" className="mx-auto max-w-lg space-y-4 p-6">
      <h1 className="text-lg font-semibold">{t('error.title')}</h1>
      <p className="text-sm text-muted-foreground">{t('error.description')}</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => window.location.reload()}>{t('error.retry')}</Button>
        <Button variant="outline" onClick={downloadBackup}>
          {t('error.backup')}
        </Button>
      </div>
      <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs whitespace-pre-wrap text-muted-foreground">
        {error instanceof Error ? error.message : String(error)}
      </pre>
    </div>
  );
}
