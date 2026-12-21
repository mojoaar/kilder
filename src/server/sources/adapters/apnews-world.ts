import { bingNewsScraper } from './bing-news';

export const apworld = bingNewsScraper({
  key: 'apworld',
  name: 'AP News (World)',
  site: 'apnews.com',
  query: 'site%3Aapnews.com+%22world+news%22',
  homeUrl: 'https://apnews.com/world-news',
});
