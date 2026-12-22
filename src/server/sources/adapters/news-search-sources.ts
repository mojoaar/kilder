import type { SourceAdapter } from '../types';
import { bingNewsScraper } from './bing-news';
import { googleNewsScraper } from './google-news';

const BING_NEWS_ADAPTERS: SourceAdapter[] = [
  {
    key: 'aftonbladet',
    name: 'Aftonbladet',
    site: 'aftonbladet.se',
    query: 'site%3Aaftonbladet.se&qft=sortbydate%3d%221%22',
    homeUrl: 'https://www.aftonbladet.se/',
  },
  {
    key: 'apai',
    name: 'AP News (AI)',
    site: 'apnews.com',
    query: 'site%3Aapnews.com+%22artificial+intelligence%22&qft=sortbydate%3d%221%22',
    homeUrl: 'https://apnews.com/hub/artificial-intelligence',
  },
  {
    key: 'apdenmark',
    name: 'AP News (Denmark)',
    site: 'apnews.com',
    query: 'site%3Aapnews.com+denmark&qft=sortbydate%3d%221%22',
    homeUrl: 'https://apnews.com/hub/denmark',
  },
  {
    key: 'apnews',
    name: 'AP News (Europe)',
    site: 'apnews.com',
    query: 'site%3Aapnews.com+europe&qft=sortbydate%3d%221%22',
    homeUrl: 'https://apnews.com/hub/europe',
  },
  {
    key: 'apus',
    name: 'AP News (US)',
    site: 'apnews.com',
    query: 'site%3Aapnews.com+politics&qft=sortbydate%3d%221%22',
    homeUrl: 'https://apnews.com/us-news',
  },
  {
    key: 'apworld',
    name: 'AP News (World)',
    site: 'apnews.com',
    query: 'site%3Aapnews.com+%22world+news%22',
    homeUrl: 'https://apnews.com/world-news',
  },
  {
    key: 'reutersai',
    name: 'Reuters (AI)',
    site: 'reuters.com',
    query: 'site%3Areuters.com+%22artificial+intelligence%22&qft=sortbydate%3d%221%22',
    homeUrl: 'https://www.reuters.com/technology/artificial-intelligence/',
  },
  {
    key: 'reuterstech',
    name: 'Reuters (Technology)',
    site: 'reuters.com',
    query: 'site%3Areuters.com+technology&qft=sortbydate%3d%221%22',
    homeUrl: 'https://www.reuters.com/technology/',
  },
  {
    key: 'reutersuk',
    name: 'Reuters (UK)',
    site: 'reuters.com',
    query: 'site%3Areuters.com+UK&qft=sortbydate%3d%221%22',
    homeUrl: 'https://www.reuters.com/world/uk/',
  },
  {
    key: 'reutersworld',
    name: 'Reuters (World)',
    site: 'reuters.com',
    query: 'site%3Areuters.com+world&qft=sortbydate%3d%221%22',
    homeUrl: 'https://www.reuters.com/world/',
  },
  {
    key: 'reutersworldeurope',
    name: 'Reuters (Europe)',
    site: 'reuters.com',
    query: 'site%3Areuters.com+Europe&qft=sortbydate%3d%221%22',
    homeUrl: 'https://www.reuters.com/world/europe/',
  },
].map((cfg) => bingNewsScraper(cfg));

export const NEWS_SEARCH_ADAPTERS: SourceAdapter[] = [
  ...BING_NEWS_ADAPTERS,
  googleNewsScraper({
    key: 'reuters',
    name: 'Reuters',
    site: 'reuters.com',
    sourceSuffix: 'Reuters',
    hl: 'en-US',
    gl: 'US',
    ceid: 'US:en',
  }),
];
