import { rssFeedAdapter } from './rss-adapter';

export const csthreats = rssFeedAdapter({
  key: 'csthreats',
  name: 'Cybersecurity News (Threats)',
  url: 'https://cybersecuritynews.com/category/threats/feed/',
  homeUrl: 'https://cybersecuritynews.com/category/threats/',
});
