import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CodeBlock } from '@/components/docs/code-block';
import { buildPageMetadata } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'docs.selfHosting' });
  return buildPageMetadata({ locale, path: '/docs/self-hosting', title: t('title'), description: t('lead') });
}

const ENV_KEYS = [
  'DATABASE_URL',
  'BETTER_AUTH_SECRET',
  'APP_URL',
  'APP_PORT',
  'APP_NAME',
  'POSTGRES_PASSWORD',
  'DB_PORT',
  'KILDER_VERSION',
  'ADMIN_EMAIL',
  'RESEND_API_KEY',
  'EMAIL_FROM',
  'EMAIL_TRANSPORT',
  'MAIL_DIR',
  'MEDIA_DIR',
  'TZ',
  'UMAMI_SCRIPT_URL',
  'UMAMI_WEBSITE_ID',
  'CORS_ORIGINS',
  'METRICS_TOKEN',
  'LOG_LEVEL',
  'VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
  'VAPID_SUBJECT',
] as const;

const COMPOSE = `git clone https://github.com/mojoaar/kilder.git
cd kilder
cp .env.example .env
# edit .env, then:
docker compose up -d`;

export default async function DocsSelfHostingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('docs.selfHosting');

  return (
    <article className="space-y-6">
      <header>
        <p className="k-eyebrow">{"// "}docs/self-hosting</p>
        <h1 className="mt-2 font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
        <p className="mt-2 max-w-prose text-sm text-muted">{t('lead')}</p>
      </header>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('composeTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('composeNote')}</p>
        <CodeBlock code={COMPOSE} language="bash" label="bash" />
      </section>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('envTitle')}</h2>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <tbody>
              {ENV_KEYS.map((key) => (
                <tr key={key} className="border-t border-border align-top first:border-t-0">
                  <td className="py-2 pr-4 font-mono text-xs text-accent whitespace-nowrap">{key}</td>
                  <td className="py-2 text-muted">{t(`env.${key}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('workerTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('workerBody')}</p>
      </section>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('volumesTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('volumesBody')}</p>
      </section>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('upgradeTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('upgradeBody')}</p>
      </section>
    </article>
  );
}
