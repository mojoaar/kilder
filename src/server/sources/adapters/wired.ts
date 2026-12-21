import { rssFeedAdapter } from './rss-adapter';

export const wired = rssFeedAdapter({
  key: 'wired',
  name: 'Wired',
  url: 'https://www.wired.com/feed/rss',
  homeUrl: 'https://www.wired.com/',
});
