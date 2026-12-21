import { bingNewsScraper } from './bing-news';

export const apus = bingNewsScraper({
  key: 'apus',
  name: 'AP News (US)',
  site: 'apnews.com',
  query: 'site%3Aapnews.com+politics&qft=sortbydate%3d%221%22',
  homeUrl: 'https://apnews.com/us-news',
});
