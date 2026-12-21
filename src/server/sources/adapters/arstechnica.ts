import { rssFeedAdapter } from './rss-adapter';

export const arstechnica = rssFeedAdapter({
  key: 'arstechnica',
  name: 'Ars Technica',
  url: 'https://arstechnica.com/feed/',
  homeUrl: 'https://arstechnica.com/',
});
