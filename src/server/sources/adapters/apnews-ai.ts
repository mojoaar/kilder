import { bingNewsScraper } from './bing-news';

export const apai = bingNewsScraper({
  key: 'apai',
  name: 'AP News (AI)',
  site: 'apnews.com',
  query: 'site%3Aapnews.com+%22artificial+intelligence%22&qft=sortbydate%3d%221%22',
  homeUrl: 'https://apnews.com/hub/artificial-intelligence',
});
