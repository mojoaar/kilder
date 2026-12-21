import { ImageResponse } from 'next/og';
import { brand } from '@/config/brand';
import { translate } from '@/i18n/messages';
import { siteSlug } from '@/lib/site';
import { toLocale } from '@/i18n/routing';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = brand.name;

export default async function OpenGraphImage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const { getSettings } = await import('@/server/settings/service');
  const settings = await getSettings();
  const tagline = settings.siteDescription;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '96px',
          background: '#0e1620',
          color: '#e6edf3',
          fontFamily: 'monospace',
        }}
      >
        <div style={{ display: 'flex', fontSize: 36, color: '#52a6af' }}>{'// sources'}</div>
        <div style={{ display: 'flex', fontSize: 120, fontWeight: 700, marginTop: 16 }}>
          <span style={{ color: '#52a6af' }}>~/</span>
          <span>{siteSlug(settings.siteName)}</span>
        </div>
        <div style={{ display: 'flex', fontSize: 40, color: '#9fb0c0', marginTop: 24 }}>{tagline}</div>
      </div>
    ),
    size,
  );
}
