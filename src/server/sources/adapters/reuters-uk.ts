import { bingNewsScraper } from './bing-news';

export const reutersuk = bingNewsScraper({
  key: 'reutersuk',
  name: 'Reuters (UK)',
  site: 'reuters.com',
  query: 'site%3Areuters.com+UK&qft=sortbydate%3d%221%22',
  homeUrl: 'https://www.reuters.com/world/uk/',
});
