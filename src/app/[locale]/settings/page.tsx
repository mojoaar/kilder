import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';
import { AppearanceForm } from '@/components/settings/appearance-form';
import { ChangeEmailForm } from '@/components/settings/change-email-form';
import { ApiTokens, type TokenRow } from '@/components/settings/api-tokens';
import { FeedsSection } from '@/components/settings/feeds-section';
import { OpmlPanel } from '@/components/settings/opml-panel';
import { MfaSection } from '@/components/settings/mfa-section';
import { PasswordForm } from '@/components/settings/password-form';
import { ProfileForm } from '@/components/settings/profile-form';
import { DangerZone } from '@/components/settings/danger-zone';
import { PushNotifications } from '@/components/settings/push-notifications';
import { env } from '@/server/env';
import { feedUrls, getFeedToken } from '@/server/feeds/tokens';
import { listApiTokens } from '@/server/api/token';
import { requireUser } from '@/server/auth/guard';
import { isMode, isTheme } from '@/lib/theme';
import { parseColumns, parseWidth } from '@/lib/layout';
import { getRequestSettings } from '@/server/settings/service';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'settings' });
  return buildPageMetadata({ locale, path: '/settings', title: t('title'), description: t('lead'), private: true });
}


export default async function SettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requireUser();
  const t = await getTranslations('settings');
  const [tokens, feedToken, settings] = await Promise.all([
    listApiTokens(user.id),
    getFeedToken(user.id),
    getRequestSettings(),
  ]);
  const urls = feedUrls(feedToken);
  const rows: TokenRow[] = tokens.map((token) => ({
    id: token.id,
    name: token.name,
    prefix: token.prefix,
    scopes: token.scopes,
    createdAt: token.createdAt.toISOString(),
    lastUsedAt: token.lastUsedAt ? token.lastUsedAt.toISOString() : null,
    revokedAt: token.revokedAt ? token.revokedAt.toISOString() : null,
  }));
  const theme = isTheme(user.theme) ? user.theme : 'fjord';
  const mode = isMode(user.themeMode) ? user.themeMode : 'system';
  const mfaEnabled = Boolean((user as { twoFactorEnabled?: boolean }).twoFactorEnabled);

  const sections = [
    {
      key: 'profile',
      title: t('profile.title'),
      body: <ProfileForm name={user.name} image={(user as { image?: string | null }).image ?? null} />,
    },
    {
      key: 'email',
      title: t('email.title'),
      body: <ChangeEmailForm currentEmail={user.email} />,
    },
    { key: 'password', title: t('password.title'), body: <PasswordForm /> },
    {
      key: 'mfa',
      title: t('mfa.title'),
      lead: t('mfa.lead'),
      body: <MfaSection enabled={mfaEnabled} />,
    },
    { key: 'tokens', title: t('tokens.title'), lead: t('tokens.lead'), body: <ApiTokens tokens={rows} /> },
    { key: 'feeds', title: t('feeds.title'), lead: t('feeds.lead'), body: <FeedsSection rss={urls.rss} atom={urls.atom} /> },
    { key: 'opml', title: t('opml.title'), lead: t('opml.lead'), body: <OpmlPanel /> },
    {
      key: 'appearance',
      title: t('appearance.title'),
      lead: t('appearance.lead'),
      body: <AppearanceForm
          theme={theme}
          mode={mode}
          columns={parseColumns((user as { columns?: string | null }).columns)}
          width={parseWidth((user as { width?: string | null }).width, settings.defaultWidth)}
        />,
    },
    {
      key: 'notifications',
      title: t('push.title'),
      lead: t('push.lead'),
      body: (
        <PushNotifications
          publicKey={env.VAPID_PUBLIC_KEY ?? null}
          quietStart={(user as { pushQuietStart?: number | null }).pushQuietStart ?? null}
          quietEnd={(user as { pushQuietEnd?: number | null }).pushQuietEnd ?? null}
          timeZone={process.env.TZ?.trim() || 'UTC'}
        />
      ),
    },
    { key: 'danger', title: t('danger.title'), lead: t('danger.lead'), body: <DangerZone /> },
  ];

  return (
    <section>
      <p className="k-eyebrow">{"// "}{t('eyebrow')}</p>
      <h1 className="mt-2 font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
      <p className="mt-2 max-w-prose text-sm text-muted">{t('lead')}</p>
      <div className="mt-6 space-y-5">
        {sections.map((section) => (
          <article key={section.key} id={section.key} className="k-card space-y-3">
            <header>
              <h2 className="font-mono text-base font-bold">{section.title}</h2>
              {section.lead ? <p className="mt-1 max-w-prose text-sm text-muted">{section.lead}</p> : null}
            </header>
            {section.body}
          </article>
        ))}
      </div>
    </section>
  );
}
