import { bingNewsScraper } from './bing-news';

export const apnews = bingNewsScraper({
  key: 'apnews',
  name: 'AP News (Europe)',
  site: 'apnews.com',
  query: 'site%3Aapnews.com+europe&qft=sortbydate%3d%221%22',
  homeUrl: 'https://apnews.com/hub/europe',
});
