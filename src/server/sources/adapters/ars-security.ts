import { rssFeedAdapter } from './rss-adapter';

export const arssecurity = rssFeedAdapter({
  key: 'arssecurity',
  name: 'Ars Technica (Security)',
  url: 'https://arstechnica.com/security/feed/',
  homeUrl: 'https://arstechnica.com/security/',
});
