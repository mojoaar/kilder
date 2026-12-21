import { bingNewsScraper } from './bing-news';

export const reutersworldeurope = bingNewsScraper({
  key: 'reutersworldeurope',
  name: 'Reuters (Europe)',
  site: 'reuters.com',
  query: 'site%3Areuters.com+Europe&qft=sortbydate%3d%221%22',
  homeUrl: 'https://www.reuters.com/world/europe/',
});
