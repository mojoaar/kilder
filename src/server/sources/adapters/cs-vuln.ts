import { rssFeedAdapter } from './rss-adapter';

export const csvuln = rssFeedAdapter({
  key: 'csvuln',
  name: 'Cybersecurity News (Vulnerability)',
  url: 'https://cybersecuritynews.com/category/vulnerability/feed/',
  homeUrl: 'https://cybersecuritynews.com/category/vulnerability/',
});
