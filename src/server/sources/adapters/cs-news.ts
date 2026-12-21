import { rssFeedAdapter } from './rss-adapter';

export const csnews = rssFeedAdapter({
  key: 'csnews',
  name: 'Cybersecurity News',
  url: 'https://cybersecuritynews.com/feed/',
  homeUrl: 'https://cybersecuritynews.com/',
});
