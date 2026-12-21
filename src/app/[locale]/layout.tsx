import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cookies, headers } from 'next/headers';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { brand } from '@/config/brand';
import { APP_VERSION } from '@/lib/version';
import { parseThemeCookie, THEME_COOKIE } from '@/lib/theme';
import { ThemeScript } from '@/components/theme-script';
import { ThemeToggle } from '@/components/theme-toggle';
import { LocaleSwitcher } from '@/components/locale-switcher';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { getCurrentUser } from '@/server/auth/session';
import '../globals.css';

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: hasLocale(routing.locales, locale) ? locale : 'en', namespace: 'brand' });
  return {
    title: { default: brand.name, template: `%s — ${brand.name}` },
    description: t('tagline'),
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
  const tc = await getTranslations('common');
  const cookieStore = await cookies();
  const initial = parseThemeCookie(cookieStore.get(THEME_COOKIE)?.value);
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const initialMode = initial.mode === 'light' ? 'light' : 'dark';
  const user = await getCurrentUser();

  return (
    <html
      lang={locale}
      data-k-theme={initial.theme}
      data-k-mode={initialMode}
      suppressHydrationWarning
    >
      <body className="flex min-h-screen flex-col">
        <ThemeScript nonce={nonce} />
        <NextIntlClientProvider>
          <header className="border-b border-border">
            <div className="mx-auto flex w-full max-w-5xl items-center gap-4 px-4 py-3">
              <Link href="/" className="font-mono text-sm font-bold tracking-tight">
                <span className="text-accent">~/</span>
                {brand.slug}
              </Link>
              <nav className="ml-auto flex flex-wrap items-center justify-end gap-1 text-sm" aria-label="Main">
                {user ? (
                  <>
                    <Link href="/sources" className="rounded px-2 py-1 text-muted hover:text-text">
                      {t('sources')}
                    </Link>
                    <Link href="/docs" className="rounded px-2 py-1 text-muted hover:text-text">
                      {t('docs')}
                    </Link>
                    {user.role === 'admin' ? (
                      <Link href="/admin" className="rounded px-2 py-1 text-muted hover:text-text">
                        {t('admin')}
                      </Link>
                    ) : null}
                    <Link href="/settings" className="rounded px-2 py-1 text-muted hover:text-text">
                      {t('settings')}
                    </Link>
                    <SignOutButton />
                  </>
                ) : (
                  <>
                    <Link href="/docs" className="rounded px-2 py-1 text-muted hover:text-text">
                      {t('docs')}
                    </Link>
                    <Link href="/login" className="rounded px-2 py-1 text-muted hover:text-text">
                      {t('signIn')}
                    </Link>
                    <Link href="/signup" className="rounded px-2 py-1 text-accent hover:underline">
                      {t('signUp')}
                    </Link>
                  </>
                )}
                <LocaleSwitcher />
                <ThemeToggle />
              </nav>
            </div>
          </header>
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
          <footer className="border-t border-border">
            <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-4 font-mono text-xs text-muted">
              <span>{tf('note')}</span>
              <span>
                {tc('version')} {APP_VERSION}
              </span>
            </div>
          </footer>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
