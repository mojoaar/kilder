import { rssFeedAdapter } from './rss-adapter';

export const csbreaches = rssFeedAdapter({
  key: 'csbreaches',
  name: 'Cybersecurity News (Data Breaches)',
  url: 'https://cybersecuritynews.com/category/data-breaches/feed/',
  homeUrl: 'https://cybersecuritynews.com/category/data-breaches/',
});
