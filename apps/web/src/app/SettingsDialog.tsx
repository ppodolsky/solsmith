import { lazy, Suspense, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { LANGUAGES, setLanguage, type Language } from '@/i18n';
import { SETTINGS, useSettings, type SettingsTab } from './settings';
import type { ThemePref } from './theme';

// it brings the materials and the building codes along
const Environment = lazy(() => import('@/tools/modeling/environment/Environment'));
const THEMES = ['light', 'dark', 'system'] as const satisfies readonly ThemePref[];

/** Everything that holds for more than one thing: what the project is built in, and how the app looks. */
export function SettingsDialog({ theme, onTheme }: { theme: ThemePref; onTheme: (t: ThemePref) => void }) {
  const { t, i18n } = useTranslation();
  const { tab, show } = useSettings();
  return (
    <Dialog open={tab !== null} onOpenChange={(open) => !open && show(null)}>
      <DialogContent
        className="touch-targets flex h-[92dvh] max-h-[46rem] flex-col gap-4 p-4 sm:max-w-xl sm:p-6"
        // the first field is no button: a phone would open its list or its keyboard
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="max-sm:px-6">{t('settings.title')}</DialogTitle>
          <DialogDescription className="sr-only">{t('settings.description')}</DialogDescription>
        </DialogHeader>
        <Choices<SettingsTab>
          label={t('settings.title')}
          value={tab ?? 'environment'}
          onValue={show}
          options={SETTINGS.map((id) => ({ value: id, label: t(`settings.${id}`) }))}
        />
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-1">
          {(tab === 'environment' || tab === 'project') && (
            <Suspense fallback={<p className="text-sm text-muted-foreground">{t('loading')}</p>}>
              <Environment of={tab === 'project' ? 'project' : 'defaults'} />
            </Suspense>
          )}
          {tab === 'app' && (
            <div className="space-y-4">
              <Labelled label={t('language.label')}>
                <Choices<Language>
                  label={t('language.label')}
                  value={i18n.language as Language}
                  onValue={setLanguage}
                  options={LANGUAGES.map((l) => ({ value: l.code, label: l.name }))}
                />
              </Labelled>
              <Labelled label={t('theme.label')}>
                <Choices<ThemePref>
                  label={t('theme.label')}
                  value={theme}
                  onValue={onTheme}
                  options={THEMES.map((id) => ({ value: id, label: t(`theme.${id}`) }))}
                />
              </Labelled>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

const Labelled = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="space-y-1.5">
    <p className="text-sm font-medium">{label}</p>
    {children}
  </div>
);

/** One of a few, all in sight. */
function Choices<T extends string>({
  label,
  value,
  onValue,
  options,
}: {
  label: string;
  value: T;
  onValue: (v: T) => void;
  options: readonly { readonly value: T; readonly label: string }[];
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      className="w-full"
      value={value}
      onValueChange={(v) => v && onValue(v as T)}
      aria-label={label}
    >
      {options.map((o) => (
        <ToggleGroupItem key={o.value} value={o.value} className="flex-1 max-sm:px-1.5">
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
