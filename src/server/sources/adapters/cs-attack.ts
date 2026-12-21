import { rssFeedAdapter } from './rss-adapter';

export const csattack = rssFeedAdapter({
  key: 'csattack',
  name: 'Cybersecurity News (Cyber Attack)',
  url: 'https://cybersecuritynews.com/category/cyber-attack/feed/',
  homeUrl: 'https://cybersecuritynews.com/category/cyber-attack/',
});
