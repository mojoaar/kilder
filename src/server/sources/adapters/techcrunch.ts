import { rssFeedAdapter } from './rss-adapter';

export const techcrunch = rssFeedAdapter({
  key: 'techcrunch',
  name: 'TechCrunch (Latest)',
  url: 'https://techcrunch.com/feed/',
  homeUrl: 'https://techcrunch.com/latest/',
});
