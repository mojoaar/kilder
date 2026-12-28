import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { cookies, headers } from 'next/headers';
import { Menu } from 'lucide-react';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { siteSlug } from '@/lib/site';
import { APP_VERSION } from '@/lib/version';
import { parseWidth } from '@/lib/layout';
import { chooseInitialAppearance, THEME_COOKIE } from '@/lib/theme';
import { env } from '@/server/env';
import { ThemeScript } from '@/components/theme-script';
import { ThemeToggle } from '@/components/theme-toggle';
import { LocaleSwitcher } from '@/components/locale-switcher';
import { SeasonalEffect } from '@/components/seasonal/seasonal-effect';
import { SeasonalToggle } from '@/components/seasonal/seasonal-toggle';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { ServiceWorker } from '@/components/service-worker';
import { UserMenu } from '@/components/user-menu';
import { UserAvatar } from '@/components/user-avatar';
import { getCurrentUser } from '@/server/auth/session';
import { getRequestSettings } from '@/server/settings/service';
import '../globals.css';

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0e1620' },
    { media: '(prefers-color-scheme: light)', color: '#dbe3ea' },
  ],
};

type NavLabels = {
  sources: string;
  docs: string;
  admin: string;
  settings: string;
  signIn: string;
  signUp: string;
};

function NavLinks({
  signedIn,
  isAdmin,
  registrationOpen,
  labels,
}: {
  signedIn: boolean;
  isAdmin: boolean;
  registrationOpen: boolean;
  labels: NavLabels;
}) {
  const linkClass = 'rounded px-2 py-1 text-muted hover:text-text';
  return (
    <>
      {signedIn ? (
        <>
          <Link href="/sources" className={linkClass}>
            {labels.sources}
          </Link>
          <Link href="/docs" target="_blank" rel="noopener noreferrer" className={linkClass}>
            {labels.docs}
          </Link>
          {isAdmin ? (
            <Link href="/admin" className={linkClass}>
              {labels.admin}
            </Link>
          ) : null}
        </>
      ) : (
        <>
          <Link href="/docs" target="_blank" rel="noopener noreferrer" className={linkClass}>
            {labels.docs}
          </Link>
          <Link href="/login" className={linkClass}>
            {labels.signIn}
          </Link>
          {registrationOpen ? (
            <Link href="/signup" className="rounded px-2 py-1 text-accent hover:underline">
              {labels.signUp}
            </Link>
          ) : null}
        </>
      )}
    </>
  );
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getRequestSettings();
  return {
    metadataBase: new URL(env.APP_URL),
    title: { default: settings.siteName, template: `%s - ${settings.siteName}` },
    description: settings.siteDescription,
    applicationName: settings.siteName,
    manifest: '/manifest.webmanifest',
    appleWebApp: { capable: true, title: settings.siteName, statusBarStyle: 'black-translucent' },
    icons: {
      icon: [{ url: '/icon.svg', type: 'image/svg+xml' }, { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      apple: [{ url: '/icons/apple-icon.png', sizes: '180x180' }],
    },
    openGraph: { siteName: settings.siteName, type: 'website' },
    twitter: { card: 'summary_large_image' },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations('nav');
  const tf = await getTranslations('footer');
  const cookieStore = await cookies();
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const user = await getCurrentUser();
  const settings = await getRequestSettings();
  const { defaultTheme } = settings;
  const initial = chooseInitialAppearance({
    cookie: cookieStore.get(THEME_COOKIE)?.value,
    preferred: user ? { theme: user.theme, mode: user.themeMode } : null,
    siteDefaultTheme: defaultTheme,
  });
  const initialMode = initial.mode === 'light' ? 'light' : 'dark';
  const width = parseWidth((user as { width?: string | null } | null)?.width, settings.defaultWidth);
  const userImage = (user as { image?: string | null } | null)?.image ?? null;
  const labels: NavLabels = {
    sources: t('sources'),
    docs: t('docs'),
    admin: t('admin'),
    settings: t('settings'),
    signIn: t('signIn'),
    signUp: t('signUp'),
  };

  return (
    <html
      lang={locale}
      data-k-theme={initial.theme}
      data-k-mode={initialMode}
      data-k-width={width}
      suppressHydrationWarning
    >
      <body className="flex min-h-screen flex-col">
        <ThemeScript nonce={nonce} />
        {env.UMAMI_SCRIPT_URL && env.UMAMI_WEBSITE_ID ? (
          <script
            defer
            src={env.UMAMI_SCRIPT_URL}
            data-website-id={env.UMAMI_WEBSITE_ID}
            nonce={nonce}
          />
        ) : null}
        <ServiceWorker />
        <NextIntlClientProvider>
          <SeasonalEffect siteEnabled={settings.seasonalEffects} />
          <header className="border-b border-border">
            <div className="k-shell mx-auto flex w-full max-w-5xl items-center gap-2 px-4 py-3">
              <Link href="/" className="font-mono text-sm font-bold tracking-tight">
                <span className="text-accent">~/</span>
                {siteSlug(settings.siteName)}
              </Link>
              <nav className="ml-auto hidden items-center gap-1 text-sm md:flex" aria-label="Main">
                <NavLinks signedIn={Boolean(user)} isAdmin={user?.role === 'admin'} registrationOpen={settings.registrationOpen} labels={labels} />
              </nav>
              <div className="ml-auto flex items-center gap-1 md:ml-0">
                <SeasonalToggle siteEnabled={settings.seasonalEffects} />
                <LocaleSwitcher />
                <ThemeToggle />
                {user ? (
                  <div className="hidden md:block">
                    <UserMenu name={user.name} image={userImage} />
                  </div>
                ) : null}
                <details className="relative md:hidden">
                  <summary
                    className="k-btn-ghost flex cursor-pointer list-none items-center px-2 py-1"
                    aria-label={t('menu')}
                  >
                    <Menu className="h-4 w-4" aria-hidden />
                  </summary>
                  <div
                    className="k-card absolute right-0 z-50 mt-2 flex w-48 flex-col items-stretch gap-1 text-sm"
                    style={{ padding: '0.5rem' }}
                  >
                    {user ? (
                      <Link
                        href="/settings"
                        className="flex items-center gap-2 rounded px-2 py-1 font-mono text-sm hover:text-accent"
                      >
                        <UserAvatar name={user.name} image={userImage} size="sm" />
                        <span className="truncate">{user.name}</span>
                      </Link>
                    ) : null}
                    <NavLinks signedIn={Boolean(user)} isAdmin={user?.role === 'admin'} registrationOpen={settings.registrationOpen} labels={labels} />
                    {user ? (
                      <>
                        <Link href="/settings" className="rounded px-2 py-1 text-sm text-muted hover:text-text">
                          {labels.settings}
                        </Link>
                        <div className="px-2 py-1 text-sm">
                          <SignOutButton />
                        </div>
                      </>
                    ) : null}
                  </div>
                </details>
              </div>
            </div>
          </header>
          <main className="k-shell mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
          <footer className="border-t border-border">
            <div className="k-shell mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-4 font-mono text-xs text-muted">
              <span>{tf('note')}</span>
              <span>
                {tf('builtWith')}{' '}
                <a
                  href="https://johansen.foo"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-accent"
                >
                  Morten Johansen
                </a>{' '}
                (
                <a
                  href="https://github.com/mojoaar/kilder"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-accent"
                >
                  v{APP_VERSION}
                </a>
                ){' · '}
                <Link href="/privacy" className="hover:text-accent">
                  {tf('privacy')}
                </Link>
              </span>
            </div>
          </footer>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
