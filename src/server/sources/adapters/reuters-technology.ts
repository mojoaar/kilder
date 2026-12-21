import { bingNewsScraper } from './bing-news';

export const reuterstech = bingNewsScraper({
  key: 'reuterstech',
  name: 'Reuters (Technology)',
  site: 'reuters.com',
  query: 'site%3Areuters.com+technology&qft=sortbydate%3d%221%22',
  homeUrl: 'https://www.reuters.com/technology/',
});
