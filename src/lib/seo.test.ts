import { describe, expect, it } from 'vitest';
import { buildPageMetadata } from './seo';

const BASE = 'http://localhost:3000';

describe('buildPageMetadata', () => {
  it('builds canonical and alternates for a Danish docs page', () => {
    const meta = buildPageMetadata({
      locale: 'da',
      path: '/docs',
      title: 'Dokumentation',
      description: 'Alt om Kilder.',
    });

    expect(meta.alternates?.canonical).toBe(`${BASE}/da/docs`);
    expect(meta.alternates?.languages).toEqual({
      en: '/docs',
      da: '/da/docs',
      de: '/de/docs',
      es: '/es/docs',
      it: '/it/docs',
      fr: '/fr/docs',
      sv: '/sv/docs',
      no: '/no/docs',
    });
    expect(meta.openGraph?.url).toBe(`${BASE}/da/docs`);
    expect(meta.title).toBe('Dokumentation');
  });

  it('uses the root path for the English landing page', () => {
    const meta = buildPageMetadata({
      locale: 'en',
      path: '/',
      title: 'Kilder',
      description: 'News, one place.',
    });

    expect(meta.alternates?.canonical).toBe(`${BASE}/`);
    expect(meta.alternates?.languages).toEqual({
      en: '/',
      da: '/da',
      de: '/de',
      es: '/es',
      it: '/it',
      fr: '/fr',
      sv: '/sv',
      no: '/no',
    });
  });

  it('maps Open Graph locales for all supported languages', () => {
    expect(
      buildPageMetadata({ locale: 'de', path: '/', title: 'Kilder', description: 'News' }).openGraph
        ?.locale,
    ).toBe('de_DE');
    expect(
      buildPageMetadata({ locale: 'no', path: '/', title: 'Kilder', description: 'News' }).openGraph
        ?.locale,
    ).toBe('nb_NO');
    expect(
      buildPageMetadata({ locale: 'sv', path: '/', title: 'Kilder', description: 'News' }).openGraph
        ?.locale,
    ).toBe('sv_SE');
  });

  it('marks private pages noindex', () => {
    const meta = buildPageMetadata({
      locale: 'en',
      path: '/settings',
      title: 'Settings',
      description: 'Manage settings.',
      private: true,
    });

    expect(meta.robots).toEqual({ index: false, follow: false });
  });

  it('leaves public pages indexable', () => {
    const meta = buildPageMetadata({
      locale: 'en',
      path: '/docs',
      title: 'Docs',
      description: 'Docs.',
    });

    expect(meta.robots).toBeUndefined();
  });
});
