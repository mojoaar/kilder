import { rssFeedAdapter } from './rss-adapter';

export const techcrunchai = rssFeedAdapter({
  key: 'techcrunchai',
  name: 'TechCrunch (AI)',
  url: 'https://techcrunch.com/category/artificial-intelligence/feed/',
  homeUrl: 'https://techcrunch.com/category/artificial-intelligence/',
});
