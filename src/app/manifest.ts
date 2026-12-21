import type { MetadataRoute } from 'next';
import { brand } from '@/config/brand';
import { translate } from '@/i18n/messages';

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  return {
    name: brand.name,
    short_name: brand.name,
    description: await translate('en', 'seo.description'),
    start_url: '/',
    display: 'standalone',
    background_color: '#0e1620',
    theme_color: '#0e1620',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
