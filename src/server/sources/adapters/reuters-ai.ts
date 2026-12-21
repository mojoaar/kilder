import { bingNewsScraper } from './bing-news';

export const reutersai = bingNewsScraper({
  key: 'reutersai',
  name: 'Reuters (AI)',
  site: 'reuters.com',
  query: 'site%3Areuters.com+%22artificial+intelligence%22&qft=sortbydate%3d%221%22',
  homeUrl: 'https://www.reuters.com/technology/artificial-intelligence/',
});
