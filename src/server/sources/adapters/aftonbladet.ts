import { bingNewsScraper } from './bing-news';

export const aftonbladet = bingNewsScraper({
  key: 'aftonbladet',
  name: 'Aftonbladet',
  site: 'aftonbladet.se',
  query: 'site%3Aaftonbladet.se&qft=sortbydate%3d%221%22',
  homeUrl: 'https://www.aftonbladet.se/',
});
