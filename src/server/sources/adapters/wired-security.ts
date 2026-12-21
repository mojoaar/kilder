import { rssFeedAdapter } from './rss-adapter';

export const wiredsecurity = rssFeedAdapter({
  key: 'wiredsecurity',
  name: 'Wired (Security)',
  url: 'https://www.wired.com/feed/category/security/latest/rss',
  homeUrl: 'https://www.wired.com/category/security/',
});
