import { rssFeedAdapter } from './rss-adapter';

export const thn = rssFeedAdapter({
  key: 'thn',
  name: 'The Hacker News',
  url: 'https://thehackernews.com/feeds/posts/default?alt=rss',
  homeUrl: 'https://thehackernews.com/',
});
