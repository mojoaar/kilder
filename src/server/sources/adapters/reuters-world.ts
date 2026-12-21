import { bingNewsScraper } from './bing-news';

export const reutersworld = bingNewsScraper({
  key: 'reutersworld',
  name: 'Reuters (World)',
  site: 'reuters.com',
  query: 'site%3Areuters.com+world&qft=sortbydate%3d%221%22',
  homeUrl: 'https://www.reuters.com/world/',
});
