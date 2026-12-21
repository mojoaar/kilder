import { rssFeedAdapter } from './rss-adapter';

export const thnthreat = rssFeedAdapter({
  key: 'thnthreat',
  name: 'The Hacker News (Threat Intelligence)',
  url: 'https://thehackernews.com/feeds/posts/default/-/Threat%20Intelligence?alt=rss',
  homeUrl: 'https://thehackernews.com/search/label/Threat%20Intelligence',
});
