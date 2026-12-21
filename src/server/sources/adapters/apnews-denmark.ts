import { bingNewsScraper } from './bing-news';

export const apdenmark = bingNewsScraper({
  key: 'apdenmark',
  name: 'AP News (Denmark)',
  site: 'apnews.com',
  query: 'site%3Aapnews.com+denmark&qft=sortbydate%3d%221%22',
  homeUrl: 'https://apnews.com/hub/denmark',
});
