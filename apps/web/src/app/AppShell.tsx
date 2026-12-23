import { Languages, Monitor, Moon, Sun } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useParams } from 'react-router';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { LANGUAGES, setLanguage, type Language } from '@/i18n';
import { useStorageTrouble } from '@/lib/storage';
import { cn } from '@/lib/utils';
import { AccountMenu } from './AccountMenu';
import type { ToolDescriptor } from './registry';
import { useTheme, type ThemePref } from './theme';
import { toolById, TOOLS } from './tools';

/** Top bar: product, current tool, its modes (Design / Field work …), project menu and theme. */
export function AppShell() {
  const { t, i18n } = useTranslation();
  const { toolId } = useParams();
  const tool = toolById(toolId) ?? TOOLS[0]!;
  const [theme, setTheme] = useTheme();
  const { unsaved } = useStorageTrouble();
  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;
  const ProjectMenu = tool.ProjectMenu;
  const nameOf = (o: ToolDescriptor) => t(`tools.${o.id}.name` as 'tools.drawing.name', { defaultValue: o.name });
  const toolName = nameOf(tool);
  useEffect(() => {
    document.title = `${toolName} — ${t('app')}`;
  }, [toolName, t]);

  const logo = <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" className="size-7 rounded-md" />;
  const themeChoices = (
    <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as ThemePref)}>
      <DropdownMenuRadioItem value="light">{t('theme.light')}</DropdownMenuRadioItem>
      <DropdownMenuRadioItem value="dark">{t('theme.dark')}</DropdownMenuRadioItem>
      <DropdownMenuRadioItem value="system">{t('theme.system')}</DropdownMenuRadioItem>
    </DropdownMenuRadioGroup>
  );

  return (
    <div className="flex h-full flex-col">
      <header className="sticky top-0 z-30 border-b bg-card/85 backdrop-blur supports-[backdrop-filter]:bg-card/70">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-1 px-2 max-[429px]:gap-0 sm:gap-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5 max-sm:shrink-0">
            {/* phones: the sections open from the logo, so the bar has room */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="shrink-0 sm:hidden" aria-label={t('nav.sections')}>
                  {logo}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuLabel className="leading-tight">
                  {t('app')}
                  <span className="block text-xs font-normal text-muted-foreground">{t('company')}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {TOOLS.filter((o) => o.id !== tool.twin).map((o) => (
                  <DropdownMenuItem key={o.id} asChild>
                    <Link to={`/${o.id}`} aria-current={o.id === tool.id ? 'page' : undefined}>
                      <o.icon /> {nameOf(o)}
                    </Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <span className="shrink-0 max-sm:hidden">{logo}</span>
            <div className="hidden min-w-0 leading-tight sm:block">
              <div className="truncate text-sm font-semibold">{toolName}</div>
              <div className="truncate text-xs text-muted-foreground">
                {t('app')}
                <span className="max-xl:hidden"> · {t('company')}</span>
              </div>
            </div>
          </div>

          {tool.modes.length > 1 && (
            <nav className="mx-auto flex rounded-lg bg-muted p-1" aria-label={t('nav.mode')}>
              {tool.modes.map((m) => (
                <NavLink
                  key={m.id}
                  to={`/${tool.id}/${m.id}`}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors',
                      tool.modes.length > 6 ? 'sm:px-2.5 xl:px-3.5' : 'sm:px-3.5',
                      isActive ? 'bg-card text-foreground shadow-sm' : 'hover:text-foreground',
                      tool.modes.length > 5 && 'max-[429px]:px-1.5',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <m.icon className="size-4" />
                      {/* phones and tablets: only the current mode is spelled out, so the bar fits; the more modes, the sooner all are icons */}
                      <span
                        className={cn(
                          isActive
                            ? { 'max-[389px]:sr-only': tool.modes.length > 3, 'max-[519px]:sr-only': tool.modes.length > 5 }
                            : tool.modes.length > 6
                              ? 'max-xl:sr-only'
                              : 'max-lg:sr-only',
                        )}
                      >
                        {t(`modes.${m.id}` as 'modes.design', { defaultValue: m.name })}
                      </span>
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
          )}

          <div className={cn('flex items-center gap-1 max-[429px]:gap-0', tool.modes.length < 2 && 'ml-auto')}>
            <nav className="flex max-sm:hidden" aria-label={t('nav.sections')}>
              {TOOLS.filter((o) => o.id !== tool.id && o.id !== tool.twin).map((o) => (
                <Button key={o.id} asChild variant="ghost" className="max-lg:size-9 max-lg:px-0">
                  <Link to={`/${o.id}`}>
                    <o.icon />
                    <span className="max-lg:sr-only">{nameOf(o)}</span>
                  </Link>
                </Button>
              ))}
            </nav>
            {ProjectMenu && <ProjectMenu />}
            <AccountMenu />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={t('language.label')}>
                  <Languages />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup value={i18n.language} onValueChange={(v) => setLanguage(v as Language)}>
                  {LANGUAGES.map((l) => (
                    <DropdownMenuRadioItem key={l.code} value={l.code} lang={l.code}>
                      {l.name}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
                {/* phones: the theme lives here too, so the bar has room */}
                <div className="sm:hidden">
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>{t('theme.label')}</DropdownMenuLabel>
                  {themeChoices}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="max-sm:hidden" aria-label={t('theme.label')}>
                  <ThemeIcon />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">{themeChoices}</DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      {unsaved && (
        <p role="alert" className="border-b bg-err/10 px-4 py-2 text-center text-sm font-medium text-err">
          {t('unsaved')}
        </p>
      )}
      <main className="min-h-0 flex-1">
        <Outlet />
      </main>
    </div>
  );
}
